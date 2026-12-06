import { Effect, Option } from 'effect';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadSetting, saveSetting, STORAGE_KEYS } from './storage';

const fakeStorage = (): Pick<Storage, 'getItem' | 'setItem'> => {
  const valuesByKey = new Map<string, string>();
  return {
    getItem: (key) => valuesByKey.get(key) ?? null,
    setItem: (key, value) => {
      valuesByKey.set(key, value);
    },
  };
};

const blockedStorage: Pick<Storage, 'getItem' | 'setItem'> = {
  getItem: () => {
    throw new DOMException('blocked', 'SecurityError');
  },
  setItem: () => {
    throw new DOMException('blocked', 'SecurityError');
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('settings', () => {
  it('reads back what was saved', () => {
    vi.stubGlobal('localStorage', fakeStorage());
    Effect.runSync(saveSetting(STORAGE_KEYS.minutes, '7'));
    expect(Effect.runSync(loadSetting(STORAGE_KEYS.minutes))).toEqual(Option.some('7'));
    expect(Effect.runSync(loadSetting(STORAGE_KEYS.timing))).toEqual(Option.none());
  });

  it('reads nothing and saves quietly when the browser blocks storage', () => {
    vi.stubGlobal('localStorage', blockedStorage);
    expect(() => {
      Effect.runSync(saveSetting(STORAGE_KEYS.sound, 'on'));
    }).not.toThrow();
    expect(Effect.runSync(loadSetting(STORAGE_KEYS.sound))).toEqual(Option.none());
  });
});
