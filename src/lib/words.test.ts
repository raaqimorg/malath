import { describe, expect, it } from 'vitest';
import { REST_WORD, STEP_ANNOUNCEMENTS, STEP_WORDS } from './words';

describe('words', () => {
  it('name every step, shown and announced, and one word at rest', () => {
    for (const kind of ['inhale', 'hold', 'exhale'] as const) {
      expect(STEP_WORDS[kind]).not.toBe('');
      expect(STEP_ANNOUNCEMENTS[kind]).not.toBe('');
    }
    expect(REST_WORD).toBe('ابدأ');
  });
});
