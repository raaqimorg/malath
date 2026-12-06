import { describe, expect, it } from 'vitest';
import { knockFor, pinkNoise } from './tones';

describe('knockFor', () => {
  it('knocks high for the inhale, low for the exhale, and softly for a hold', () => {
    const inhale = knockFor('inhale');
    const hold = knockFor('hold');
    const exhale = knockFor('exhale');
    expect(inhale.hz).toBeGreaterThan(hold.hz);
    expect(hold.hz).toBeGreaterThan(exhale.hz);
    expect(hold.volume).toBeLessThan(inhale.volume);
    expect(inhale.volume).toBe(exhale.volume);
  });
});

describe('pinkNoise', () => {
  it('gives the length asked for, within full scale', () => {
    let seed = 1;
    const random = (): number => {
      seed = (seed * 16_807) % 2_147_483_647;
      return seed / 2_147_483_647;
    };
    const samples = pinkNoise(48_000, random);
    expect(samples).toHaveLength(48_000);
    expect(samples.every((sample) => Math.abs(sample) < 1)).toBe(true);
    expect(samples.some((sample) => sample !== 0)).toBe(true);
  });

  it('is silent when the input is silent', () => {
    expect(pinkNoise(4, () => 0.5).every((sample) => sample === 0)).toBe(true);
  });
});
