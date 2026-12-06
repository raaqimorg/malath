import { Match } from 'effect';
import type { StepKind } from './patterns';

export type Knock = {
  readonly hz: number;
  readonly volume: number;
};

export const knockFor: (kind: StepKind) => Knock = Match.type<StepKind>().pipe(
  Match.when('inhale', (): Knock => ({ hz: 980, volume: 1 })),
  Match.when('hold', (): Knock => ({ hz: 820, volume: 0.6 })),
  Match.when('exhale', (): Knock => ({ hz: 660, volume: 1 })),
  Match.exhaustive
);

export const pinkNoise = (length: number, random: () => number): Float32Array => {
  const samples = new Float32Array(length);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < length; i += 1) {
    const white = random() * 2 - 1;
    b0 = 0.998_86 * b0 + white * 0.055_517_9;
    b1 = 0.993_32 * b1 + white * 0.075_075_9;
    b2 = 0.969 * b2 + white * 0.153_852;
    b3 = 0.8665 * b3 + white * 0.310_485_6;
    b4 = 0.55 * b4 + white * 0.532_952_2;
    b5 = -0.7616 * b5 - white * 0.016_898;
    samples[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115_926;
  }
  return samples;
};
