import { Effect, Option } from 'effect';

export const STORAGE_KEYS = {
  timing: 'breath.timing',
  minutes: 'breath.minutes',
  sound: 'breath.sound',
} as const;

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];

export const loadSetting = (key: StorageKey): Effect.Effect<Option.Option<string>> =>
  Effect.try(() => localStorage.getItem(key)).pipe(
    Effect.map(Option.fromNullishOr),
    Effect.orElseSucceed(() => Option.none())
  );

export const saveSetting = (key: StorageKey, value: string): Effect.Effect<void> =>
  Effect.try(() => {
    localStorage.setItem(key, value);
  }).pipe(Effect.ignore);
