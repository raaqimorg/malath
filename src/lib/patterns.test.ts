import { Option } from 'effect';
import { describe, expect, it } from 'vitest';
import { breathAt, cycleMs } from './breath';
import {
  decodeTiming,
  DEFAULT_IS_SOUND_ON,
  DEFAULT_MINUTES,
  DEFAULT_TIMING,
  findMinutes,
  findBeats,
  findTimingInput,
  MINUTE_OPTIONS,
  stepsOf,
  TIMING_INPUTS,
} from './patterns';

describe('defaults', () => {
  it('breathe in for 4, hold for 7, and out for 8, for 10 minutes with sound, ending empty', () => {
    expect(stepsOf(DEFAULT_TIMING)).toEqual([
      { kind: 'inhale', beats: 4 },
      { kind: 'hold', beats: 7 },
      { kind: 'exhale', beats: 8 },
    ]);
    expect(breathAt(DEFAULT_TIMING, cycleMs(DEFAULT_TIMING) - 1).fullness).toBeCloseTo(0, 5);
    expect(DEFAULT_MINUTES).toBe(10);
    expect(DEFAULT_IS_SOUND_ON).toBe(true);
  });
});

describe('stepsOf', () => {
  it('lists the steps in order and leaves out a hold of zero', () => {
    expect(
      stepsOf({ inhale: 4, holdIn: 4, exhale: 4, holdOut: 4 }).map((step) => step.kind)
    ).toEqual(['inhale', 'hold', 'exhale', 'hold']);
    expect(stepsOf({ inhale: 3, holdIn: 0, exhale: 7, holdOut: 2 })).toEqual([
      { kind: 'inhale', beats: 3 },
      { kind: 'exhale', beats: 7 },
      { kind: 'hold', beats: 2 },
    ]);
  });
});

describe('options', () => {
  it('offer 1 to 10 beats to breathe, 0 to 10 to hold, and 1 to 10 minutes', () => {
    expect(
      TIMING_INPUTS.map((input) => [input.field, input.options[0], input.options.at(-1)])
    ).toEqual([
      ['inhale', 1, 10],
      ['holdIn', 0, 10],
      ['exhale', 1, 10],
      ['holdOut', 0, 10],
    ]);
    expect([MINUTE_OPTIONS[0], MINUTE_OPTIONS.at(-1)]).toEqual([1, 10]);
  });

  it('give each input its own spoken name', () => {
    const names = TIMING_INPUTS.map((input) => input.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('take only the values offered', () => {
    const [inhale, holdIn] = TIMING_INPUTS;
    expect(findBeats(inhale, '7')).toEqual(Option.some(7));
    expect(findBeats(inhale, '0')).toEqual(Option.none());
    expect(Option.flatMap(Option.fromNullishOr(holdIn), (input) => findBeats(input, '0'))).toEqual(
      Option.some(0)
    );
    expect(findBeats(inhale, '11')).toEqual(Option.none());
    expect(findMinutes('5')).toEqual(Option.some(5));
    expect(findMinutes('11')).toEqual(Option.none());
    expect(findMinutes(null)).toEqual(Option.none());
  });

  it('finds the input for a field name, and an unknown name finds none', () => {
    expect(Option.map(findTimingInput('exhale'), (input) => input.kind)).toEqual(
      Option.some('exhale')
    );
    expect(findTimingInput('minutes')).toEqual(Option.none());
  });
});

describe('saved timing', () => {
  it('reads back saved timing, and refuses timing out of range', () => {
    expect(decodeTiming(JSON.stringify(DEFAULT_TIMING))).toEqual(Option.some(DEFAULT_TIMING));
    expect(decodeTiming('{"inhale":0,"holdIn":0,"exhale":4,"holdOut":0}')).toEqual(Option.none());
    expect(decodeTiming('{"inhale":4,"holdIn":0,"exhale":11,"holdOut":0}')).toEqual(Option.none());
    expect(decodeTiming('calm')).toEqual(Option.none());
  });
});
