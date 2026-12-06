import { Array as Arr, type Option, Schema } from 'effect';

export const StepKindSchema = Schema.Literals(['inhale', 'hold', 'exhale']);
export type StepKind = typeof StepKindSchema.Type;

export const MAX_SECONDS = 10;
export const MAX_MINUTES = 10;

export const BreathSecondsSchema = Schema.Int.check(
  Schema.isBetween({ minimum: 1, maximum: MAX_SECONDS })
);

export const HoldSecondsSchema = Schema.Int.check(
  Schema.isBetween({ minimum: 0, maximum: MAX_SECONDS })
);

export const TimingSchema = Schema.Struct({
  inhale: BreathSecondsSchema,
  holdIn: HoldSecondsSchema,
  exhale: BreathSecondsSchema,
  holdOut: HoldSecondsSchema,
});
export type Timing = typeof TimingSchema.Type;
export type TimingField = keyof Timing;

export const MinutesSchema = Schema.Int.check(
  Schema.isBetween({ minimum: 1, maximum: MAX_MINUTES })
);
export type Minutes = typeof MinutesSchema.Type;

export type Step = {
  readonly kind: StepKind;
  readonly seconds: number;
};

export type TimingInput = {
  readonly field: TimingField;
  readonly kind: StepKind;
  readonly name: string;
  readonly options: Arr.NonEmptyReadonlyArray<number>;
};

const BREATH_OPTIONS = Arr.range(1, MAX_SECONDS);
const HOLD_OPTIONS = Arr.range(0, MAX_SECONDS);

export const TIMING_INPUTS: Arr.NonEmptyReadonlyArray<TimingInput> = [
  { field: 'inhale', kind: 'inhale', name: 'الشهيق', options: BREATH_OPTIONS },
  { field: 'holdIn', kind: 'hold', name: 'الحبس بعد الشهيق', options: HOLD_OPTIONS },
  { field: 'exhale', kind: 'exhale', name: 'الزفير', options: BREATH_OPTIONS },
  { field: 'holdOut', kind: 'hold', name: 'الحبس بعد الزفير', options: HOLD_OPTIONS },
];

export const MINUTE_OPTIONS: Arr.NonEmptyReadonlyArray<Minutes> = Arr.range(1, MAX_MINUTES);

export const DEFAULT_TIMING: Timing = Schema.decodeSync(TimingSchema)({
  inhale: 4,
  holdIn: 0,
  exhale: 6,
  holdOut: 0,
});

export const DEFAULT_MINUTES: Minutes = 5;

export const stepsOf = (timing: Timing): Arr.NonEmptyReadonlyArray<Step> => {
  const [first, ...rest] = TIMING_INPUTS;
  return [
    { kind: first.kind, seconds: timing[first.field] },
    ...rest
      .filter((input) => timing[input.field] > 0)
      .map((input): Step => ({ kind: input.kind, seconds: timing[input.field] })),
  ];
};

export const findTimingInput = (field: unknown): Option.Option<TimingInput> =>
  Arr.findFirst(TIMING_INPUTS, (input) => input.field === field);

export const findSeconds = (input: TimingInput, value: unknown): Option.Option<number> =>
  Arr.findFirst(input.options, (seconds) => String(seconds) === value);

export const findMinutes = (value: unknown): Option.Option<Minutes> =>
  Arr.findFirst(MINUTE_OPTIONS, (minutes) => String(minutes) === value);

export const decodeTiming = Schema.decodeUnknownOption(Schema.fromJsonString(TimingSchema));
