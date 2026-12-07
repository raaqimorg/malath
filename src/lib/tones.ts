import { Array as Arr, Match, Option } from 'effect';
import { BEAT_MS, type Breath } from './breath';
import { type StepKind, stepsOf, type Timing, type Voice } from './patterns';

export type Cue = {
  readonly kind: StepKind;
  readonly isFull: boolean;
  readonly beat: number;
  readonly beats: number;
};

export type Partial = readonly [ratio: number, level: number, decayScale: number];

export type Noise = {
  readonly filter: 'bandpass' | 'lowpass';
  readonly ratio: number;
  readonly q: number;
  readonly level: number;
  readonly decaySeconds: number;
};

export type Instrument = {
  readonly partials: Arr.NonEmptyReadonlyArray<Partial>;
  readonly attackSeconds: number;
  readonly decaySeconds: number;
  readonly pitch: { readonly from: number; readonly to: number; readonly seconds: number };
  readonly noise: Option.Option<Noise>;
  readonly room: number;
  readonly isDamped: boolean;
  readonly isSung: boolean;
};

export type Strike = {
  readonly hz: number;
  readonly level: number;
  readonly delaySeconds: number;
};

const NOTE = {
  A3: 220,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  Fs4: 369.99,
  G4: 392,
  A4: 440,
  B4: 493.88,
  C5: 523.25,
  D5: 587.33,
  E5: 659.26,
  Fs5: 739.99,
  G5: 783.99,
  A5: 880,
  B5: 987.77,
  D6: 1174.66,
} as const;

const STEADY = { from: 1, to: 1, seconds: 0 };

export const INSTRUMENTS: Readonly<Record<Voice, Instrument>> = {
  softRing: {
    partials: [
      [1, 1, 1],
      [2, 0.12, 0.6],
    ],
    attackSeconds: 0.045,
    decaySeconds: 0.95,
    pitch: STEADY,
    noise: Option.none(),
    room: 0.15,
    isDamped: true,
    isSung: false,
  },
  rinBell: {
    partials: [
      [1, 1, 1],
      [2.71, 0.42, 0.55],
      [5.15, 0.15, 0.32],
      [8.17, 0.05, 0.2],
    ],
    attackSeconds: 0.003,
    decaySeconds: 2.6,
    pitch: STEADY,
    noise: Option.some({ filter: 'bandpass', ratio: 4, q: 0.9, level: 0.25, decaySeconds: 0.007 }),
    room: 0.175,
    isDamped: true,
    isSung: false,
  },
  singingBowl: {
    partials: [
      [1, 1, 1],
      [2.71, 0.5, 0.6],
      [5.15, 0.14, 0.35],
    ],
    attackSeconds: 0.012,
    decaySeconds: 3.4,
    pitch: STEADY,
    noise: Option.none(),
    room: 0.2,
    isDamped: true,
    isSung: true,
  },
  handpan: {
    partials: [
      [1, 1, 1.7],
      [2, 0.55, 1.1],
      [3, 0.16, 0.6],
    ],
    attackSeconds: 0.008,
    decaySeconds: 1,
    pitch: { from: 1.004, to: 1, seconds: 0.09 },
    noise: Option.some({ filter: 'lowpass', ratio: 1.15, q: 0.7, level: 0.5, decaySeconds: 0.015 }),
    room: 0.2,
    isDamped: true,
    isSung: false,
  },
  woodBlock: {
    partials: [[1, 1, 1]],
    attackSeconds: 0.004,
    decaySeconds: 0.015,
    pitch: { from: 1, to: 0.8, seconds: 0.09 },
    noise: Option.some({ filter: 'bandpass', ratio: 1.6, q: 6, level: 2.25, decaySeconds: 0.012 }),
    room: 0,
    isDamped: false,
    isSung: false,
  },
  risingNotes: {
    partials: [
      [1, 1, 1],
      [2, 0.16, 0.5],
      [3, 0.05, 0.3],
    ],
    attackSeconds: 0.005,
    decaySeconds: 1.4,
    pitch: STEADY,
    noise: Option.none(),
    room: 0.2,
    isDamped: false,
    isSung: false,
  },
  beatTaps: {
    partials: [
      [1, 1, 1],
      [3.93, 0.1, 0.3],
    ],
    attackSeconds: 0.003,
    decaySeconds: 0.075,
    pitch: STEADY,
    noise: Option.some({ filter: 'lowpass', ratio: 2.4, q: 0.7, level: 0.27, decaySeconds: 0.006 }),
    room: 0.1,
    isDamped: false,
    isSung: false,
  },
};

const strike = (hz: number, level: number, delaySeconds = 0): Strike => ({
  hz,
  level,
  delaySeconds,
});

type StepNotes = {
  readonly inhale: readonly Strike[];
  readonly full: readonly Strike[];
  readonly exhale: readonly Strike[];
  readonly empty: readonly Strike[];
};

const onStep =
  (notes: StepNotes) =>
  (cue: Cue): readonly Strike[] => {
    if (cue.beat > 0) return [];
    return Match.value(cue.kind).pipe(
      Match.when('inhale', () => notes.inhale),
      Match.when('exhale', () => notes.exhale),
      Match.when('hold', () => (cue.isFull ? notes.full : notes.empty)),
      Match.exhaustive
    );
  };

const RISING_SCALE = [
  NOTE.D4,
  NOTE.E4,
  NOTE.Fs4,
  NOTE.A4,
  NOTE.B4,
  NOTE.D5,
  NOTE.E5,
  NOTE.Fs5,
  NOTE.A5,
  NOTE.B5,
] as const;

const RISING_LEVEL = 0.133;

const risingNote = (cue: Cue): readonly Strike[] => {
  if (cue.kind === 'hold') {
    return cue.beat === 0 ? [strike(cue.isFull ? NOTE.D6 : NOTE.D4, 0.084)] : [];
  }
  const level = cue.beat === 0 ? RISING_LEVEL * 1.15 : RISING_LEVEL;
  if (cue.beats === 1) return [strike(cue.kind === 'inhale' ? NOTE.Fs5 : NOTE.Fs4, level)];
  const position = cue.beat / (cue.beats - 1);
  const height = cue.kind === 'inhale' ? position : 1 - position;
  const index = Math.round(height * (RISING_SCALE.length - 1));
  return [strike(RISING_SCALE[index] ?? NOTE.D4, level)];
};

const TAP_NOTES: Readonly<Record<'inhale' | 'full' | 'exhale' | 'empty', Strike>> = {
  inhale: strike(NOTE.D5, 0.3),
  full: strike(NOTE.Fs5, 0.114),
  exhale: strike(NOTE.A4, 0.3),
  empty: strike(NOTE.Fs4, 0.114),
};

const beatTap = (cue: Cue): readonly Strike[] => {
  const note = Match.value(cue.kind).pipe(
    Match.when('inhale', () => TAP_NOTES.inhale),
    Match.when('exhale', () => TAP_NOTES.exhale),
    Match.when('hold', () => (cue.isFull ? TAP_NOTES.full : TAP_NOTES.empty)),
    Match.exhaustive
  );
  return [{ ...note, level: note.level * (cue.beat === 0 ? 1 : 0.6) }];
};

const STRIKES: Readonly<Record<Voice, (cue: Cue) => readonly Strike[]>> = {
  softRing: onStep({
    inhale: [strike(NOTE.E5, 0.26)],
    full: [strike(NOTE.G5, 0.156)],
    exhale: [strike(NOTE.C5, 0.26)],
    empty: [strike(NOTE.A4, 0.156)],
  }),
  rinBell: onStep({
    inhale: [strike(NOTE.E5, 0.2)],
    full: [strike(NOTE.G5, 0.09)],
    exhale: [strike(NOTE.B4, 0.19)],
    empty: [strike(NOTE.G4, 0.09)],
  }),
  singingBowl: onStep({
    inhale: [strike(NOTE.A4, 0.153)],
    full: [strike(NOTE.A4, 0.063)],
    exhale: [strike(NOTE.E4, 0.153)],
    empty: [strike(NOTE.E4, 0.063)],
  }),
  handpan: onStep({
    inhale: [strike(NOTE.F4, 0.12), strike(NOTE.A4, 0.15, 0.16)],
    full: [strike(NOTE.C5, 0.0675)],
    exhale: [strike(NOTE.A4, 0.15), strike(NOTE.D4, 0.135, 0.16)],
    empty: [strike(NOTE.A3, 0.075)],
  }),
  woodBlock: onStep({
    inhale: [strike(980, 0.2)],
    full: [strike(820, 0.12)],
    exhale: [strike(660, 0.2)],
    empty: [strike(820, 0.12)],
  }),
  risingNotes: risingNote,
  beatTaps: beatTap,
};

export const strikesFor = (voice: Voice, cue: Cue): readonly Strike[] => STRIKES[voice](cue);

export const cueOf = (timing: Timing, breath: Breath): Cue => {
  const beats = Arr.get(stepsOf(timing), breath.stepIndex).pipe(
    Option.match({ onNone: () => breath.beatsLeft, onSome: (step) => step.beats })
  );
  return {
    kind: breath.kind,
    isFull: breath.kind === 'hold' && breath.fullness > 0.5,
    beat: Math.max(0, beats - breath.beatsLeft),
    beats,
  };
};

export const HUM_PARTIALS: Arr.NonEmptyReadonlyArray<readonly [ratio: number, level: number]> = [
  [1, 0.099],
  [2.71, 0.03],
];

export const HUM_POINT_SECONDS = 0.05;

export type Hum = {
  readonly hz: number;
  readonly levels: Arr.NonEmptyReadonlyArray<number>;
};

const ease = (progress: number): number => (1 - Math.cos(Math.PI * Math.min(1, progress))) / 2;

const approach = (from: number, to: number, seconds: number, tau: number): number =>
  to + (from - to) * Math.exp(-seconds / tau);

export const humFor = (cue: Cue, fromLevel: number): Hum => {
  const stepSeconds = (cue.beats * BEAT_MS) / 1000;
  const isHigh = cue.kind === 'inhale' || (cue.kind === 'hold' && cue.isFull);
  const levelAt = (seconds: number): number => {
    const progress = seconds / stepSeconds;
    return Match.value(cue.kind).pipe(
      Match.when('inhale', () => fromLevel + (1 - fromLevel) * ease(progress)),
      Match.when('exhale', () => approach(fromLevel, 0.7, seconds, 0.4) * (1 - ease(progress))),
      Match.when('hold', () =>
        cue.isFull ? approach(fromLevel, 0.35, seconds, 1.2) : approach(fromLevel, 0, seconds, 0.5)
      ),
      Match.exhaustive
    );
  };
  const points = Math.ceil(stepSeconds / HUM_POINT_SECONDS);
  return {
    hz: isHigh ? NOTE.A4 : NOTE.E4,
    levels: [
      levelAt(0),
      ...Arr.makeBy(points, (index) =>
        levelAt(Math.min(stepSeconds, (index + 1) * HUM_POINT_SECONDS))
      ),
    ],
  };
};

export const SAMPLE_CUE: Cue = { kind: 'inhale', isFull: false, beat: 0, beats: 1 };

export const pinkNoise = (length: number, random: () => number): Float32Array => {
  const samples = new Float32Array(length);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < length; i += 1) {
    const white = random() * 2 - 1;
    b0 = 0.998_86 * b0 + white * 0.055_517_9;
    b1 = 0.993_32 * b1 + white * 0.075_075_9;
    b2 = 0.969 * b2 + white * 0.153_852;
    b3 = 0.8665 * b3 + white * 0.310_485_6;
    b4 = 0.55 * b4 + white * 0.532_952_2;
    b5 = -0.7616 * b5 - white * 0.016_898;
    samples[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115_926;
  }
  return samples;
};

export const ROOM_SECONDS = 2.4;

export const roomEcho = (sampleRate: number, random: () => number): Float32Array => {
  const length = Math.floor(ROOM_SECONDS * sampleRate);
  const samples = new Float32Array(length);
  const silentSamples = Math.floor(0.014 * sampleRate);
  const riseSamples = Math.floor(0.01 * sampleRate);
  let smoothed = 0;
  for (let i = 0; i < length; i += 1) {
    const seconds = i / sampleRate;
    const brightness = 0.55 * (1 - 0.75 * (seconds / ROOM_SECONDS));
    smoothed += brightness * (random() * 2 - 1 - smoothed);
    const decay = Math.exp((-6.9 * seconds) / ROOM_SECONDS);
    const gate = i < silentSamples ? 0 : Math.min(1, (i - silentSamples) / riseSamples);
    samples[i] = smoothed * decay * gate;
  }
  return samples;
};
