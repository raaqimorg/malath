import { Array as Arr, Option, Schema } from 'effect';

export const StepKindSchema = Schema.Literals(['inhale', 'hold', 'exhale']);
export type StepKind = typeof StepKindSchema.Type;

export const MAX_BEATS = 10;
export const MAX_MINUTES = 10;

export const BreathBeatsSchema = Schema.Int.check(
  Schema.isBetween({ minimum: 1, maximum: MAX_BEATS })
);

export const HoldBeatsSchema = Schema.Int.check(
  Schema.isBetween({ minimum: 0, maximum: MAX_BEATS })
);

export const TimingSchema = Schema.Struct({
  inhale: BreathBeatsSchema,
  holdIn: HoldBeatsSchema,
  exhale: BreathBeatsSchema,
  holdOut: HoldBeatsSchema,
});
export type Timing = typeof TimingSchema.Type;
export type TimingField = keyof Timing;

export const MinutesSchema = Schema.Int.check(
  Schema.isBetween({ minimum: 1, maximum: MAX_MINUTES })
);
export type Minutes = typeof MinutesSchema.Type;

export type Step = {
  readonly kind: StepKind;
  readonly beats: number;
};

export type TimingInput = {
  readonly field: TimingField;
  readonly kind: StepKind;
  readonly name: string;
  readonly options: Arr.NonEmptyReadonlyArray<number>;
};

const BREATH_OPTIONS = Arr.range(1, MAX_BEATS);
const HOLD_OPTIONS = Arr.range(0, MAX_BEATS);

export const TIMING_INPUTS: Arr.NonEmptyReadonlyArray<TimingInput> = [
  { field: 'inhale', kind: 'inhale', name: 'الشهيق', options: BREATH_OPTIONS },
  { field: 'holdIn', kind: 'hold', name: 'الحبس بعد الشهيق', options: HOLD_OPTIONS },
  { field: 'exhale', kind: 'exhale', name: 'الزفير', options: BREATH_OPTIONS },
  { field: 'holdOut', kind: 'hold', name: 'الحبس بعد الزفير', options: HOLD_OPTIONS },
];

export const MINUTE_OPTIONS: Arr.NonEmptyReadonlyArray<Minutes> = Arr.range(1, MAX_MINUTES);

export const DEFAULT_TIMING: Timing = Schema.decodeSync(TimingSchema)({
  inhale: 4,
  holdIn: 7,
  exhale: 8,
  holdOut: 0,
});

export const DEFAULT_MINUTES: Minutes = 10;

export const SoundSchema = Schema.Literals([
  'silence',
  'softRing',
  'rinBell',
  'singingBowl',
  'handpan',
  'woodBlock',
  'risingNotes',
  'beatTaps',
]);
export type Sound = typeof SoundSchema.Type;
export type Voice = Exclude<Sound, 'silence'>;

export const SOUND_OPTIONS: Arr.NonEmptyReadonlyArray<Sound> = SoundSchema.literals;

export const SOUND_NAMES: Readonly<Record<Sound, string>> = {
  silence: 'صمت',
  softRing: 'رنة',
  rinBell: 'جرس',
  singingBowl: 'وعاء',
  handpan: 'بانة',
  woodBlock: 'خشبة',
  risingNotes: 'نغمة',
  beatTaps: 'نقرة',
};

export const DEFAULT_SOUND: Sound = 'softRing';

export const SOUND_TITLE = 'الصوت';

export const stepsOf = (timing: Timing): Arr.NonEmptyReadonlyArray<Step> => {
  const [first, ...rest] = TIMING_INPUTS;
  return [
    { kind: first.kind, beats: timing[first.field] },
    ...rest
      .filter((input) => timing[input.field] > 0)
      .map((input): Step => ({ kind: input.kind, beats: timing[input.field] })),
  ];
};

export const findTimingInput = (field: unknown): Option.Option<TimingInput> =>
  Arr.findFirst(TIMING_INPUTS, (input) => input.field === field);

export const findBeats = (input: TimingInput, value: unknown): Option.Option<number> =>
  Arr.findFirst(input.options, (beats) => String(beats) === value);

export const findMinutes = (value: unknown): Option.Option<Minutes> =>
  Arr.findFirst(MINUTE_OPTIONS, (minutes) => String(minutes) === value);

export const findSound = (value: unknown): Option.Option<Sound> =>
  Arr.findFirst(SOUND_OPTIONS, (sound) => sound === value);

export const voiceOf = (sound: Sound): Option.Option<Voice> =>
  sound === 'silence' ? Option.none() : Option.some(sound);

export const decodeSound = (saved: string): Sound =>
  saved === 'off' ? 'silence' : Option.getOrElse(findSound(saved), () => DEFAULT_SOUND);

export const decodeTiming = Schema.decodeUnknownOption(Schema.fromJsonString(TimingSchema));
