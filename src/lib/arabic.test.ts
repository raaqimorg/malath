import { describe, expect, it } from 'vitest';
import { formatBreaths, formatMinutes, toArabicDigits } from './arabic';

describe('toArabicDigits', () => {
  it('writes every digit in Arabic-Indic numerals', () => {
    expect(toArabicDigits(0)).toBe('٠');
    expect(toArabicDigits(1234567890)).toBe('١٢٣٤٥٦٧٨٩٠');
  });
});

describe('formatBreaths', () => {
  it('agrees with its number as Arabic counts do', () => {
    expect(formatBreaths(1)).toBe('نفس واحد');
    expect(formatBreaths(2)).toBe('نفسان');
    expect(formatBreaths(3)).toBe('٣ أنفاس');
    expect(formatBreaths(10)).toBe('١٠ أنفاس');
    expect(formatBreaths(11)).toBe('١١ نفسا');
    expect(formatBreaths(30)).toBe('٣٠ نفسا');
    expect(formatBreaths(100)).toBe('١٠٠ نفس');
    expect(formatBreaths(103)).toBe('١٠٣ أنفاس');
  });
});

describe('formatMinutes', () => {
  it('agrees with its number as Arabic counts do', () => {
    expect(formatMinutes(1)).toBe('دقيقة');
    expect(formatMinutes(2)).toBe('دقيقتان');
    expect(formatMinutes(3)).toBe('٣ دقائق');
    expect(formatMinutes(5)).toBe('٥ دقائق');
    expect(formatMinutes(15)).toBe('١٥ دقيقة');
  });
});
