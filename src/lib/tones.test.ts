import { Array as Arr } from 'effect';
import { describe, expect, it } from 'vitest';
import { BEAT_MS, breathAt } from './breath';
import { SOUND_OPTIONS, type Voice } from './patterns';
import {
  type Cue,
  cueOf,
  humFor,
  INSTRUMENTS,
  pinkNoise,
  roomEcho,
  ROOM_SECONDS,
  SAMPLE_CUE,
  strikesFor,
} from './tones';

const VOICES = SOUND_OPTIONS.filter((sound): sound is Voice => sound !== 'silence');

const cue = (kind: Cue['kind'], beat: number, beats: number, isFull = false): Cue => ({
  kind,
  isFull,
  beat,
  beats,
});

const seeded = (): (() => number) => {
  let seed = 1;
  return () => {
    seed = (seed * 16_807) % 2_147_483_647;
    return seed / 2_147_483_647;
  };
};

describe('cueOf', () => {
  it('counts the beats of each step from 0, and tells a full hold from an empty one', () => {
    const timing = { inhale: 4, holdIn: 7, exhale: 8, holdOut: 2 };
    expect(cueOf(timing, breathAt(timing, 0))).toEqual(cue('inhale', 0, 4, false));
    expect(cueOf(timing, breathAt(timing, 3 * BEAT_MS))).toEqual(cue('inhale', 3, 4, false));
    expect(cueOf(timing, breathAt(timing, 4 * BEAT_MS))).toEqual(cue('hold', 0, 7, true));
    expect(cueOf(timing, breathAt(timing, 19 * BEAT_MS))).toEqual(cue('hold', 0, 2, false));
  });
});

describe('strikesFor', () => {
  it('gives every sound an audible pitch and a level below full scale', () => {
    for (const voice of VOICES) {
      for (const kind of ['inhale', 'hold', 'exhale'] as const) {
        for (const strike of strikesFor(voice, cue(kind, 0, 4))) {
          expect(strike.hz).toBeGreaterThan(100);
          expect(strike.level).toBeGreaterThan(0);
          expect(strike.level).toBeLessThan(0.5);
        }
      }
    }
  });

  it('strikes once a step for the bells, the bowl, the handpan, the ring, and the wood block', () => {
    for (const voice of ['softRing', 'rinBell', 'singingBowl', 'handpan', 'woodBlock'] as const) {
      expect(strikesFor(voice, cue('inhale', 0, 4)).length).toBeGreaterThan(0);
      expect(strikesFor(voice, cue('inhale', 1, 4))).toEqual([]);
    }
  });

  it('taps every beat, the first beat of a step loudest', () => {
    const first = strikesFor('beatTaps', cue('exhale', 0, 4));
    const later = strikesFor('beatTaps', cue('exhale', 2, 4));
    expect(first).toHaveLength(1);
    expect(later).toHaveLength(1);
    expect(later[0]?.level).toBeLessThan(first[0]?.level ?? 0);
  });

  it('climbs while breathing in and falls while breathing out, over any length', () => {
    for (const beats of [2, 4, 10]) {
      const pitches = (kind: 'inhale' | 'exhale'): number[] =>
        Arr.makeBy(beats, (beat) => strikesFor('risingNotes', cue(kind, beat, beats))[0]?.hz ?? 0);
      const rising = pitches('inhale');
      const falling = pitches('exhale');
      expect(rising).toEqual(rising.toSorted((a, b) => a - b));
      expect(falling).toEqual(falling.toSorted((a, b) => b - a));
      expect(rising[0]).toBe(falling.at(-1));
      expect(rising.at(-1)).toBe(falling[0]);
    }
  });

  it('marks a hold once, higher when full than when empty', () => {
    for (const voice of ['softRing', 'rinBell', 'risingNotes'] as const) {
      const full = strikesFor(voice, cue('hold', 0, 4, true))[0]?.hz ?? 0;
      const empty = strikesFor(voice, cue('hold', 0, 4, false))[0]?.hz ?? 0;
      expect(full).toBeGreaterThan(empty);
    }
    expect(strikesFor('risingNotes', cue('hold', 2, 4, true))).toEqual([]);
  });

  it('describes every instrument with partials that fade', () => {
    for (const voice of VOICES) {
      const instrument = INSTRUMENTS[voice];
      expect(instrument.decaySeconds).toBeGreaterThan(0);
      expect(instrument.attackSeconds).toBeLessThan(0.1);
      expect(instrument.room).toBeLessThan(0.5);
    }
  });
});

describe('humFor', () => {
  it('swells over the breath in and fades over the breath out', () => {
    const swell = humFor(cue('inhale', 0, 4), 0);
    expect(swell.levels[0]).toBe(0);
    expect(swell.levels.at(-1)).toBeCloseTo(1, 5);
    const fade = humFor(cue('exhale', 0, 4), 0.35);
    expect(fade.levels[0]).toBeCloseTo(0.35, 5);
    expect(fade.levels.at(-1)).toBeCloseTo(0, 5);
    expect(swell.hz).toBeGreaterThan(fade.hz);
  });

  it('settles low while full and goes quiet while empty', () => {
    expect(humFor(cue('hold', 0, 7, true), 1).levels.at(-1)).toBeCloseTo(0.35, 1);
    expect(humFor(cue('hold', 0, 4, false), 0).levels.every((level) => level === 0)).toBe(true);
  });

  it('covers the whole step', () => {
    const hum = humFor(cue('inhale', 0, 4), 0);
    expect((hum.levels.length - 1) * 0.05).toBeGreaterThanOrEqual((4 * BEAT_MS) / 1000 - 1e-9);
  });
});

describe('SAMPLE_CUE', () => {
  it('is the start of a breath in, which every sound marks', () => {
    expect(SAMPLE_CUE).toEqual(cue('inhale', 0, 1));
    for (const voice of VOICES) expect(strikesFor(voice, SAMPLE_CUE).length).toBeGreaterThan(0);
  });
});

describe('pinkNoise', () => {
  it('gives the length asked for, within full scale', () => {
    const samples = pinkNoise(48_000, seeded());
    expect(samples).toHaveLength(48_000);
    expect(samples.every((sample) => Math.abs(sample) < 1)).toBe(true);
    expect(samples.some((sample) => sample !== 0)).toBe(true);
  });

  it('is silent when the input is silent', () => {
    expect(pinkNoise(4, () => 0.5).every((sample) => sample === 0)).toBe(true);
  });
});

describe('roomEcho', () => {
  it('starts silent, then dies away over the room length', () => {
    const echo = roomEcho(48_000, seeded());
    expect(echo).toHaveLength(ROOM_SECONDS * 48_000);
    expect(echo.slice(0, 600).every((sample) => sample === 0)).toBe(true);
    const loudness = (from: number, to: number): number =>
      echo.slice(from, to).reduce((sum, sample) => sum + Math.abs(sample), 0);
    expect(loudness(48_000, 52_800)).toBeLessThan(loudness(1_000, 5_800));
  });
});
