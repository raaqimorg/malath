import { Data, Option } from 'effect';
import { type BreathCount, planSession, type SessionPlan, SETTLE_MS } from './breath';
import type { Minutes, Timing, TimingField } from './patterns';

export type Settings = {
  readonly timing: Timing;
  readonly minutes: Minutes;
  readonly isSoundOn: boolean;
};

export type Session = {
  readonly startedAt: number;
  readonly timing: Timing;
  readonly minutes: Minutes;
  readonly plan: SessionPlan;
};

export type PageState = Data.TaggedEnum<{
  Resting: { readonly settings: Settings; readonly announcement: Option.Option<string> };
  Running: { readonly settings: Settings; readonly session: Session };
  Done: { readonly settings: Settings; readonly breaths: BreathCount; readonly minutes: Minutes };
}>;

export const {
  Resting,
  Running,
  Done,
  $match: matchPageState,
  $is: isPageState,
} = Data.taggedEnum<PageState>();

export type PageEvent = Data.TaggedEnum<{
  Press: { readonly control: 'stage' | 'escape'; readonly at: number };
  ChooseBeats: { readonly field: TimingField; readonly beats: number };
  ChooseMinutes: { readonly minutes: Minutes };
  ChooseSound: { readonly isSoundOn: boolean };
  Finish: { readonly startedAt: number };
}>;

export const {
  Press,
  ChooseBeats,
  ChooseMinutes,
  ChooseSound,
  Finish,
  $match: matchPageEvent,
} = Data.taggedEnum<PageEvent>();

export type Command = Data.TaggedEnum<{
  Start: { readonly session: Session; readonly isSoundOn: boolean };
  Stop: { readonly session: Session };
  Save: { readonly settings: Settings };
  SetSound: { readonly isSoundOn: boolean };
}>;

export const { Start, Stop, Save, SetSound, $match: matchCommand } = Data.taggedEnum<Command>();

export type Transition = readonly [PageState, readonly Command[]];

export const STOPPED_ANNOUNCEMENT = 'توقف';

const stay = (state: PageState): Transition => [state, []];

export type Phase = 'resting' | 'running' | 'done';

export const phaseOf = (state: PageState): Phase =>
  matchPageState(state, {
    Resting: (): Phase => 'resting',
    Running: (): Phase => 'running',
    Done: (): Phase => 'done',
  });

export const settingsOf = (state: PageState): Settings =>
  matchPageState(state, {
    Resting: ({ settings }) => settings,
    Running: ({ settings }) => settings,
    Done: ({ settings }) => settings,
  });

const start = (settings: Settings, at: number): Transition => {
  const session: Session = {
    startedAt: at + SETTLE_MS,
    timing: settings.timing,
    minutes: settings.minutes,
    plan: planSession(settings.timing, settings.minutes),
  };
  return [Running({ settings, session }), [Start({ session, isSoundOn: settings.isSoundOn })]];
};

const press = (state: PageState, control: 'stage' | 'escape', at: number): Transition =>
  matchPageState(state, {
    Running: ({ settings, session }): Transition => [
      Resting({ settings, announcement: Option.some(STOPPED_ANNOUNCEMENT) }),
      [Stop({ session })],
    ],
    Resting: ({ settings }): Transition =>
      control === 'stage' ? start(settings, at) : stay(state),
    Done: ({ settings }): Transition => (control === 'stage' ? start(settings, at) : stay(state)),
  });

const choose = (
  state: PageState,
  change: (settings: Settings) => Settings,
  extra: (settings: Settings) => readonly Command[] = () => []
): Transition =>
  matchPageState(state, {
    Running: () => stay(state),
    Resting: ({ settings }): Transition => {
      const next = change(settings);
      return [
        Resting({ settings: next, announcement: Option.none() }),
        [Save({ settings: next }), ...extra(next)],
      ];
    },
    Done: ({ settings, breaths, minutes }): Transition => {
      const next = change(settings);
      return [
        Done({ settings: next, breaths, minutes }),
        [Save({ settings: next }), ...extra(next)],
      ];
    },
  });

const finish = (state: PageState, startedAt: number): Transition =>
  matchPageState(state, {
    Running: ({ settings, session }): Transition =>
      session.startedAt === startedAt
        ? [Done({ settings, breaths: session.plan.breaths, minutes: session.minutes }), []]
        : stay(state),
    Resting: () => stay(state),
    Done: () => stay(state),
  });

export const transition = (state: PageState, event: PageEvent): Transition =>
  matchPageEvent(event, {
    Press: ({ control, at }) => press(state, control, at),
    ChooseBeats: ({ field, beats }) =>
      choose(state, (settings) => ({
        ...settings,
        timing: { ...settings.timing, [field]: beats },
      })),
    ChooseMinutes: ({ minutes }) => choose(state, (settings) => ({ ...settings, minutes })),
    ChooseSound: ({ isSoundOn }) =>
      choose(
        state,
        (settings) => ({ ...settings, isSoundOn }),
        (settings) => [SetSound({ isSoundOn: settings.isSoundOn })]
      ),
    Finish: ({ startedAt }) => finish(state, startedAt),
  });

export const isCurrentSession = (state: PageState, session: Session): boolean =>
  matchPageState(state, {
    Running: (running) => running.session.startedAt === session.startedAt,
    Resting: () => false,
    Done: () => false,
  });
