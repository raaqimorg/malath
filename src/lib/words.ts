import type { StepKind } from './patterns';

export const STEP_WORDS: Readonly<Record<StepKind, string>> = {
  inhale: 'شهيق',
  hold: 'احبس',
  exhale: 'زفير',
};

export const STEP_ANNOUNCEMENTS: Readonly<Record<StepKind, string>> = {
  inhale: 'شهيق',
  hold: 'احبس نفسك',
  exhale: 'زفير',
};

export const REST_WORD = 'ابدأ';
