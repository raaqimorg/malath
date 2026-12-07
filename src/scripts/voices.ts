import { Array as Arr, Option } from 'effect';
import type { Voice } from '../lib/patterns';
import {
  type Cue,
  HUM_PARTIALS,
  HUM_POINT_SECONDS,
  humFor,
  INSTRUMENTS,
  type Instrument,
  pinkNoise,
  roomEcho,
  SAMPLE_CUE,
  type Strike,
  strikesFor,
} from '../lib/tones';

export type Mixer = {
  readonly context: AudioContext;
  readonly noise: AudioBuffer;
  readonly room: ConvolverNode;
  readonly output: GainNode;
};

export type Player = {
  readonly play: (cue: Cue, at: number) => void;
  readonly release: () => void;
};

type AudioSessionHost = {
  readonly audioSession?: { type: string };
};

type Hum = {
  readonly gain: GainNode;
  readonly oscillators: readonly OscillatorNode[];
};

const NOISE_SECONDS = 4;
const OUTPUT_LEVEL = 0.64;
const DAMP_SECONDS = 0.28;
const RELEASE_SECONDS = 0.15;
const GLIDE_SECONDS = 0.03;
const SAMPLE_DELAY_SECONDS = 0.05;

export const makeMixer = (): Mixer => {
  const { audioSession }: Navigator & AudioSessionHost = navigator;
  if (audioSession !== undefined) audioSession.type = 'playback';
  const context = new AudioContext();
  const output = context.createGain();
  output.gain.value = OUTPUT_LEVEL;
  output.connect(context.destination);
  const noise = context.createBuffer(1, context.sampleRate * NOISE_SECONDS, context.sampleRate);
  noise.getChannelData(0).set(pinkNoise(noise.length, Math.random));
  const echo = roomEcho(context.sampleRate, Math.random);
  const echoBuffer = context.createBuffer(2, echo.length, context.sampleRate);
  echoBuffer.getChannelData(0).set(echo);
  echoBuffer.getChannelData(1).set(roomEcho(context.sampleRate, Math.random));
  const room = context.createConvolver();
  room.buffer = echoBuffer;
  room.connect(output);
  return { context, noise, room, output };
};

const strikeAt = (
  mixer: Mixer,
  destination: AudioNode,
  instrument: Instrument,
  strike: Strike,
  at: number
): GainNode => {
  const { context } = mixer;
  const out = context.createGain();
  out.connect(destination);
  for (const [ratio, level, decayScale] of instrument.partials) {
    const decaySeconds = instrument.decaySeconds * decayScale;
    const hz = strike.hz * ratio;
    const oscillator = context.createOscillator();
    oscillator.frequency.setValueAtTime(hz * instrument.pitch.from, at);
    if (instrument.pitch.from !== instrument.pitch.to) {
      oscillator.frequency.exponentialRampToValueAtTime(
        hz * instrument.pitch.to,
        at + instrument.pitch.seconds
      );
    }
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(strike.level * level, at + instrument.attackSeconds);
    gain.gain.setTargetAtTime(0, at + instrument.attackSeconds, decaySeconds);
    oscillator.connect(gain).connect(out);
    oscillator.start(at);
    oscillator.stop(at + instrument.attackSeconds + decaySeconds * 9);
  }
  Option.map(instrument.noise, (noise) => {
    const source = context.createBufferSource();
    source.buffer = mixer.noise;
    const filter = context.createBiquadFilter();
    filter.type = noise.filter;
    filter.frequency.value = strike.hz * noise.ratio;
    filter.Q.value = noise.q;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(strike.level * noise.level, at + 0.0015);
    gain.gain.setTargetAtTime(0, at + 0.0015, noise.decaySeconds);
    source.connect(filter).connect(gain).connect(out);
    source.start(at, Math.random() * (NOISE_SECONDS - 1));
    source.stop(at + 0.0015 + noise.decaySeconds * 9);
  });
  return out;
};

const startHum = (mixer: Mixer, destination: AudioNode, hz: number, at: number): Hum => {
  const { context } = mixer;
  const gain = context.createGain();
  gain.gain.value = 0;
  gain.connect(destination);
  const oscillators = HUM_PARTIALS.map(([ratio, level]) => {
    const oscillator = context.createOscillator();
    oscillator.frequency.value = hz * ratio;
    const partial = context.createGain();
    partial.gain.value = level;
    oscillator.connect(partial).connect(gain);
    oscillator.start(at);
    return oscillator;
  });
  return { gain, oscillators };
};

export const makePlayer = (
  mixer: Mixer,
  voice: Voice,
  isSung = INSTRUMENTS[voice].isSung
): Player => {
  const { context } = mixer;
  const instrument = INSTRUMENTS[voice];
  const bus = context.createGain();
  bus.connect(mixer.output);
  const send = context.createGain();
  send.gain.value = instrument.room;
  bus.connect(send).connect(mixer.room);
  let ringing: GainNode[] = [];
  let hum: Option.Option<Hum> = Option.none();
  let humLevel = 0;

  const sing = (cue: Cue, at: number): void => {
    const plan = humFor(cue, humLevel);
    const current = Option.getOrElse(hum, () => startHum(mixer, bus, plan.hz, at));
    hum = Option.some(current);
    for (const [index, oscillator] of current.oscillators.entries()) {
      const ratio = HUM_PARTIALS[index]?.[0] ?? 1;
      oscillator.frequency.setTargetAtTime(plan.hz * ratio, at, GLIDE_SECONDS);
    }
    const [first, ...rest] = plan.levels;
    current.gain.gain.cancelScheduledValues(at);
    current.gain.gain.setValueAtTime(first, at);
    for (const [index, level] of rest.entries()) {
      current.gain.gain.linearRampToValueAtTime(level, at + (index + 1) * HUM_POINT_SECONDS);
    }
    humLevel = Arr.lastNonEmpty(plan.levels);
  };

  const play = (cue: Cue, at: number): void => {
    if (instrument.isDamped && cue.beat === 0) {
      for (const out of ringing) {
        out.gain.setValueAtTime(1, at);
        out.gain.setTargetAtTime(0, at, DAMP_SECONDS);
      }
      ringing = [];
    }
    for (const strike of strikesFor(voice, cue)) {
      const out = strikeAt(mixer, bus, instrument, strike, at + strike.delaySeconds);
      if (instrument.isDamped) ringing.push(out);
    }
    if (isSung && cue.beat === 0) sing(cue, at);
  };

  const release = (): void => {
    const at = context.currentTime;
    bus.gain.cancelScheduledValues(at);
    bus.gain.setValueAtTime(bus.gain.value, at);
    bus.gain.setTargetAtTime(0, at, RELEASE_SECONDS);
    Option.map(hum, ({ oscillators }) => {
      for (const oscillator of oscillators) oscillator.stop(at + RELEASE_SECONDS * 9);
    });
  };

  return { play, release };
};

export const playSample = (mixer: Mixer, voice: Voice): Player => {
  const player = makePlayer(mixer, voice, false);
  player.play(SAMPLE_CUE, mixer.context.currentTime + SAMPLE_DELAY_SECONDS);
  return player;
};
