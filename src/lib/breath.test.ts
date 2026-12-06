import { describe, expect, it } from 'vitest';
import { breathAt, Breathing, cycleMs, Finished, momentAt, planSession } from './breath';
import { MAX_MINUTES, type Timing } from './patterns';

const calm: Timing = { inhale: 4, holdIn: 0, exhale: 6, holdOut: 0 };
const box: Timing = { inhale: 4, holdIn: 4, exhale: 4, holdOut: 4 };
const even: Timing = { inhale: 5, holdIn: 0, exhale: 5, holdOut: 0 };
const TIMINGS: readonly Timing[] = [calm, box, even];

const at = (seconds: number) => seconds * 1000;

describe('breathAt', () => {
  it('opens on an inhale from an empty shape', () => {
    for (const timing of TIMINGS) {
      expect(breathAt(timing, 0)).toMatchObject({ stepIndex: 0, kind: 'inhale', fullness: 0 });
    }
  });

  it('fills on the inhale and empties on the exhale', () => {
    expect(breathAt(calm, at(0))).toEqual({
      stepIndex: 0,
      kind: 'inhale',
      fullness: 0,
      secondsLeft: 4,
    });
    expect(breathAt(calm, at(2)).fullness).toBeCloseTo(0.5);
    expect(breathAt(calm, at(4))).toEqual({
      stepIndex: 1,
      kind: 'exhale',
      fullness: 1,
      secondsLeft: 6,
    });
    expect(breathAt(calm, at(7)).fullness).toBeCloseTo(0.5);
  });

  it('eases in and out of each breath', () => {
    expect(breathAt(calm, at(1)).fullness).toBeLessThan(0.25);
    expect(breathAt(calm, at(3)).fullness).toBeGreaterThan(0.75);
  });

  it('holds the shape still on a hold', () => {
    expect(breathAt(box, at(5))).toMatchObject({ stepIndex: 1, kind: 'hold', fullness: 1 });
    expect(breathAt(box, at(7.9)).fullness).toBe(1);
    expect(breathAt(box, at(13))).toMatchObject({ stepIndex: 3, kind: 'hold', fullness: 0 });
  });

  it('repeats the timing without end', () => {
    expect(breathAt(box, at(16 * 10 + 9))).toEqual(breathAt(box, at(9)));
    expect(breathAt(even, at(10 * 1000 + 2))).toEqual(breathAt(even, at(2)));
  });

  it('counts down the whole seconds left in the step', () => {
    expect(breathAt(calm, at(0.1)).secondsLeft).toBe(4);
    expect(breathAt(calm, at(1)).secondsLeft).toBe(3);
    expect(breathAt(calm, at(3.9)).secondsLeft).toBe(1);
  });
});

describe('planSession', () => {
  it('fits whole breaths into the minutes chosen', () => {
    expect(planSession(calm, 1)).toEqual({ breaths: 6, endMs: 60_000 });
    expect(planSession(even, 3)).toEqual({ breaths: 18, endMs: 180_000 });
    expect(planSession(box, 1)).toEqual({ breaths: 4, endMs: 64_000 });
    expect(planSession(box, 5)).toEqual({ breaths: 19, endMs: 304_000 });
  });

  it('ends on an empty shape, after the last exhale or hold', () => {
    for (const timing of TIMINGS) {
      const { endMs } = planSession(timing, 1);
      expect(breathAt(timing, endMs - 1).fullness).toBeCloseTo(0, 5);
    }
  });

  it('always gives at least one breath', () => {
    for (const timing of TIMINGS) {
      for (const minutes of [1, 2, MAX_MINUTES]) {
        expect(planSession(timing, minutes).breaths).toBeGreaterThanOrEqual(1);
      }
    }
  });
});

describe('momentAt', () => {
  const plan = planSession(calm, 1);

  it('breathes until the plan ends, then finishes with the breaths taken', () => {
    expect(momentAt(calm, plan, at(2))).toEqual(Breathing({ breath: breathAt(calm, at(2)) }));
    expect(momentAt(calm, plan, plan.endMs - 1)).toEqual(
      Breathing({ breath: breathAt(calm, plan.endMs - 1) })
    );
    expect(momentAt(calm, plan, plan.endMs)).toEqual(Finished({ breaths: plan.breaths }));
    expect(momentAt(calm, plan, plan.endMs * 10)).toEqual(Finished({ breaths: plan.breaths }));
  });

  it('treats a time before the start, or no time at all, as the start', () => {
    expect(momentAt(calm, plan, -500)).toEqual(Breathing({ breath: breathAt(calm, 0) }));
    expect(momentAt(calm, plan, Number.NaN)).toEqual(Breathing({ breath: breathAt(calm, 0) }));
  });
});

describe('custom timing', () => {
  it('skips a hold of zero seconds and keeps the steps in order', () => {
    const timing: Timing = { inhale: 3, holdIn: 2, exhale: 7, holdOut: 0 };
    expect(breathAt(timing, at(2.5))).toMatchObject({ kind: 'inhale', stepIndex: 0 });
    expect(breathAt(timing, at(3))).toMatchObject({ kind: 'hold', stepIndex: 1, fullness: 1 });
    expect(breathAt(timing, at(5))).toMatchObject({ kind: 'exhale', stepIndex: 2, fullness: 1 });
    expect(breathAt(timing, at(12))).toMatchObject({ kind: 'inhale', stepIndex: 0, fullness: 0 });
    expect(cycleMs(timing)).toBe(12_000);
  });

  it('fits whole breaths into any length', () => {
    expect(planSession({ inhale: 3, holdIn: 2, exhale: 7, holdOut: 0 }, 2)).toEqual({
      breaths: 10,
      endMs: 120_000,
    });
    expect(planSession({ inhale: 10, holdIn: 10, exhale: 10, holdOut: 10 }, 1).breaths).toBe(2);
  });
});
