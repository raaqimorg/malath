import { Array as Arr, Brand, Data, Match, Option } from 'effect';
import { type Minutes, type StepKind, stepsOf, type Timing } from './patterns';

export type Fullness = Brand.Branded<number, 'Fullness'>;
export type BeatsLeft = Brand.Branded<number, 'BeatsLeft'>;
export type StepIndex = Brand.Branded<number, 'StepIndex'>;
export type BreathCount = Brand.Branded<number, 'BreathCount'>;

const clamp = (n: number, minimum: number, maximum: number): number =>
  Number.isNaN(n) ? minimum : Math.min(maximum, Math.max(minimum, n));

export const toFullness = (n: number): Fullness => Brand.nominal<Fullness>()(clamp(n, 0, 1));

export const toBeatsLeft = (remainingMs: number): BeatsLeft =>
  Brand.nominal<BeatsLeft>()(clamp(Math.ceil(remainingMs / BEAT_MS), 1, Number.MAX_SAFE_INTEGER));

const toBreathCount = (n: number): BreathCount =>
  Brand.nominal<BreathCount>()(clamp(Math.round(n), 1, Number.MAX_SAFE_INTEGER));

const toStepIndex = Brand.nominal<StepIndex>();

export const EMPTY: Fullness = toFullness(0);

export const FULL: Fullness = toFullness(1);

export const BEAT_MS = 1100;

export const SETTLE_MS = 1000;

export type Breath = {
  readonly stepIndex: StepIndex;
  readonly kind: StepKind;
  readonly fullness: Fullness;
  readonly beatsLeft: BeatsLeft;
};

export type SessionPlan = {
  readonly breaths: BreathCount;
  readonly endMs: number;
};

export type Moment = Data.TaggedEnum<{
  Breathing: { readonly breath: Breath };
  Finished: { readonly breaths: BreathCount };
}>;

export const { Breathing, Finished, $match: matchMoment } = Data.taggedEnum<Moment>();

type Segment = {
  readonly stepIndex: StepIndex;
  readonly kind: StepKind;
  readonly startMs: number;
  readonly endMs: number;
  readonly startFullness: Fullness;
  readonly endFullness: Fullness;
};

const ease = (progress: number): number => (1 - Math.cos(Math.PI * progress)) / 2;

const fullnessAfter = (kind: StepKind, fullness: Fullness): Fullness =>
  Match.value(kind).pipe(
    Match.when('inhale', () => FULL),
    Match.when('exhale', () => EMPTY),
    Match.when('hold', () => fullness),
    Match.exhaustive
  );

const toElapsedMs = (elapsedMs: number): number =>
  Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0;

const segmentsOf = (timing: Timing): Arr.NonEmptyReadonlyArray<Segment> =>
  Arr.mapAccum(stepsOf(timing), { startMs: 0, fullness: EMPTY }, (start, step, index) => {
    const endMs = start.startMs + step.beats * BEAT_MS;
    const endFullness = fullnessAfter(step.kind, start.fullness);
    const segment: Segment = {
      stepIndex: toStepIndex(index),
      kind: step.kind,
      startMs: start.startMs,
      endMs,
      startFullness: start.fullness,
      endFullness,
    };
    return [{ startMs: endMs, fullness: endFullness }, segment] as const;
  })[1];

export const cycleMs = (timing: Timing): number => Arr.lastNonEmpty(segmentsOf(timing)).endMs;

export const planSession = (timing: Timing, minutes: Minutes): SessionPlan => {
  const oneCycleMs = cycleMs(timing);
  const breaths = toBreathCount((minutes * 60_000) / oneCycleMs);
  return { breaths, endMs: breaths * oneCycleMs };
};

export const breathAt = (timing: Timing, elapsedMs: number): Breath => {
  const segments = segmentsOf(timing);
  const offsetMs = toElapsedMs(elapsedMs) % Arr.lastNonEmpty(segments).endMs;
  const segment = Arr.findFirst(segments, (candidate) => offsetMs < candidate.endMs).pipe(
    Option.getOrElse(() => Arr.lastNonEmpty(segments))
  );
  const progress = (offsetMs - segment.startMs) / (segment.endMs - segment.startMs);
  return {
    stepIndex: segment.stepIndex,
    kind: segment.kind,
    fullness: toFullness(
      segment.startFullness + (segment.endFullness - segment.startFullness) * ease(progress)
    ),
    beatsLeft: toBeatsLeft(segment.endMs - offsetMs),
  };
};

export const momentAt = (timing: Timing, plan: SessionPlan, elapsedMs: number): Moment =>
  toElapsedMs(elapsedMs) >= plan.endMs
    ? Finished({ breaths: plan.breaths })
    : Breathing({ breath: breathAt(timing, elapsedMs) });
