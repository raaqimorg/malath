import { Match } from 'effect';

const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export const toArabicDigits = (n: number): string =>
  String(n).replaceAll(/\d/gu, (digit) => ARABIC_INDIC_DIGITS.charAt(Number(digit)));

type CountForm = 'one' | 'two' | 'few' | 'many' | 'other';

type CountForms = Readonly<Record<CountForm, string>>;

const countFormOf = (n: number): CountForm => {
  const lastTwoDigits = n % 100;
  return Match.value(n).pipe(
    Match.when(1, (): CountForm => 'one'),
    Match.when(2, (): CountForm => 'two'),
    Match.when(
      () => lastTwoDigits >= 3 && lastTwoDigits <= 10,
      (): CountForm => 'few'
    ),
    Match.when(
      () => lastTwoDigits >= 11,
      (): CountForm => 'many'
    ),
    Match.orElse((): CountForm => 'other')
  );
};

const formatCount = (n: number, forms: CountForms): string => {
  const form = countFormOf(n);
  return form === 'one' || form === 'two' ? forms[form] : `${toArabicDigits(n)} ${forms[form]}`;
};

const BREATH_FORMS: CountForms = {
  one: 'نفس واحد',
  two: 'نفسان',
  few: 'أنفاس',
  many: 'نفسا',
  other: 'نفس',
};

const MINUTE_FORMS: CountForms = {
  one: 'دقيقة',
  two: 'دقيقتان',
  few: 'دقائق',
  many: 'دقيقة',
  other: 'دقيقة',
};

export const formatBreaths = (n: number): string => formatCount(n, BREATH_FORMS);

export const formatMinutes = (n: number): string => formatCount(n, MINUTE_FORMS);
