import { Option } from 'effect';
import { describe, expect, it } from 'vitest';
import { planSession, SETTLE_MS } from './breath';
import {
  type Command,
  ChooseMinutes,
  ChooseBeats,
  ChooseSound,
  Done,
  Finish,
  isCurrentSession,
  matchCommand,
  type PageEvent,
  type PageState,
  phaseOf,
  Press,
  Resting,
  Running,
  Save,
  type Session,
  type Settings,
  settingsOf,
  SetSound,
  Start,
  Stop,
  STOPPED_ANNOUNCEMENT,
  transition,
} from './page';
import { DEFAULT_TIMING } from './patterns';

const settings: Settings = { timing: DEFAULT_TIMING, minutes: 1, sound: 'silence' };
const resting = Resting({ settings, announcement: Option.none() });
const sessionAt = (startedAt: number, from: Settings = settings): Session => ({
  startedAt,
  timing: from.timing,
  minutes: from.minutes,
  plan: planSession(from.timing, from.minutes),
});
const running = Running({ settings, session: sessionAt(100) });

describe('transition', () => {
  it('starts a session on a tap, from rest or from the end of a session, once the circle settles', () => {
    const session = sessionAt(100 + SETTLE_MS);
    expect(transition(resting, Press({ control: 'stage', at: 100 }))).toEqual([
      Running({ settings, session }),
      [Start({ session, sound: 'silence' })],
    ]);
    const done = Done({ settings, breaths: session.plan.breaths, minutes: 1 });
    expect(transition(done, Press({ control: 'stage', at: 100 }))[0]).toEqual(
      Running({ settings, session })
    );
  });

  it('stops a running session on a tap or Escape, and says so', () => {
    for (const control of ['stage', 'escape'] as const) {
      expect(transition(running, Press({ control, at: 200 }))).toEqual([
        Resting({ settings, announcement: Option.some(STOPPED_ANNOUNCEMENT) }),
        [Stop({ session: sessionAt(100) })],
      ]);
    }
  });

  it('ignores Escape when nothing is running', () => {
    expect(transition(resting, Press({ control: 'escape', at: 1 }))).toEqual([resting, []]);
  });

  it('keeps the settings of a running session', () => {
    for (const event of [
      ChooseBeats({ field: 'exhale', beats: 8 }),
      ChooseMinutes({ minutes: 5 }),
      ChooseSound({ sound: 'handpan' }),
    ]) {
      expect(transition(running, event)).toEqual([running, []]);
    }
  });

  it('changes and saves the settings between sessions', () => {
    const next = { ...settings, minutes: 3 };
    expect(transition(resting, ChooseMinutes({ minutes: 3 }))).toEqual([
      Resting({ settings: next, announcement: Option.none() }),
      [Save({ settings: next })],
    ]);
    const withSound = { ...settings, sound: 'handpan' as const };
    expect(transition(resting, ChooseSound({ sound: 'handpan' }))[1]).toEqual([
      Save({ settings: withSound }),
      SetSound({ sound: 'handpan' }),
    ]);
  });

  it('changes one step and keeps the others', () => {
    const [next, commands] = transition(resting, ChooseBeats({ field: 'holdIn', beats: 2 }));
    const timing = { ...DEFAULT_TIMING, holdIn: 2 };
    expect(next).toEqual(
      Resting({ settings: { ...settings, timing }, announcement: Option.none() })
    );
    expect(commands).toEqual([Save({ settings: { ...settings, timing } })]);
  });

  it('keeps the summary of a finished session when the length changes', () => {
    const done = Done({ settings, breaths: sessionAt(1).plan.breaths, minutes: 1 });
    const [next] = transition(done, ChooseMinutes({ minutes: 5 }));
    expect(next).toEqual(
      Done({
        settings: { ...settings, minutes: 5 },
        breaths: sessionAt(1).plan.breaths,
        minutes: 1,
      })
    );
  });

  it('finishes only the session that is running', () => {
    const session = sessionAt(100);
    expect(transition(running, Finish({ startedAt: 100 }))).toEqual([
      Done({ settings, breaths: session.plan.breaths, minutes: 1 }),
      [],
    ]);
    expect(transition(running, Finish({ startedAt: 50 }))).toEqual([running, []]);
    expect(transition(resting, Finish({ startedAt: 100 }))).toEqual([resting, []]);
  });
});

describe('every sequence of six events', () => {
  type Step = (state: PageState, latest: number, older: number, at: number) => PageEvent;
  const steps: readonly Step[] = [
    (_state, _latest, _older, at) => Press({ control: 'stage', at }),
    (_state, _latest, _older, at) => Press({ control: 'escape', at }),
    () => ChooseBeats({ field: 'exhale', beats: 8 }),
    () => ChooseSound({ sound: 'handpan' }),
    (_state, latest) => Finish({ startedAt: latest }),
    (_state, _latest, older) => Finish({ startedAt: older }),
  ];

  const FINISH_LATEST = 4;

  const sequences = (length: number): number[][] =>
    length === 0
      ? [[]]
      : sequences(length - 1).flatMap((rest) => steps.map((_, i) => [i, ...rest]));

  type Walk = {
    readonly state: PageState;
    readonly live: Option.Option<Session>;
    readonly latest: number;
    readonly older: number;
    readonly checked: number;
    readonly broken: readonly string[];
  };

  const start: Walk = {
    state: resting,
    live: Option.none(),
    latest: -1,
    older: -2,
    checked: 0,
    broken: [],
  };

  const runCommand = (walk: Walk, command: Command, next: PageState): Walk =>
    matchCommand(command, {
      Start: ({ session }) => ({
        ...walk,
        live: Option.some(session),
        older: walk.latest,
        latest: session.startedAt,
        broken: Option.isSome(walk.live)
          ? [...walk.broken, 'started a second session']
          : walk.broken,
      }),
      Stop: ({ session }) => ({
        ...walk,
        live: Option.none(),
        broken: Option.exists(walk.live, (current) => current.startedAt === session.startedAt)
          ? walk.broken
          : [...walk.broken, 'stopped a session that was not running'],
      }),
      Save: ({ settings: saved }) =>
        saved === settingsOf(next)
          ? walk
          : { ...walk, broken: [...walk.broken, 'saved other settings'] },
      SetSound: ({ sound }) =>
        sound === settingsOf(next).sound
          ? walk
          : { ...walk, broken: [...walk.broken, 'set the wrong sound'] },
    });

  const check = (walk: Walk, before: PageState): readonly string[] => {
    const wasRunning = phaseOf(before) === 'running';
    const isRunning = phaseOf(walk.state) === 'running';
    return [
      ...(wasRunning && isRunning && settingsOf(walk.state) !== settingsOf(before)
        ? ['changed the settings of a running session']
        : []),
      ...(isRunning === Option.isSome(walk.live)
        ? []
        : ['running without exactly one live session']),
      ...(Option.exists(walk.live, (session) => !isCurrentSession(walk.state, session))
        ? ['the live session is not the current one']
        : []),
    ];
  };

  const takeStep = (walk: Walk, index: number): Walk => {
    const step = steps[index];
    if (step === undefined) return { ...walk, broken: [...walk.broken, 'unknown step'] };
    const event = step(walk.state, walk.latest, walk.older, walk.checked + 1);
    const [next, commands] = transition(walk.state, event);
    const afterCommands = commands.reduce(
      (current: Walk, command) => runCommand(current, command, next),
      walk
    );
    const finished = phaseOf(walk.state) === 'running' && phaseOf(next) === 'done';
    const isOwnFinish =
      index === FINISH_LATEST &&
      Option.exists(walk.live, (session) => session.startedAt === walk.latest);
    const moved: Walk = {
      ...afterCommands,
      state: next,
      live: finished ? Option.none() : afterCommands.live,
      checked: walk.checked + 1,
    };
    const finishedEarly =
      finished && !isOwnFinish ? ['finished a session that is still running'] : [];
    return { ...moved, broken: [...moved.broken, ...finishedEarly, ...check(moved, walk.state)] };
  };

  it('never runs without exactly one live session, nor changes its settings', () => {
    const walks = sequences(6).map((sequence) =>
      sequence.reduce((walk: Walk, index) => takeStep(walk, index), start)
    );
    expect(walks.flatMap((walk) => walk.broken)).toEqual([]);
    expect(walks.reduce((sum, walk) => sum + walk.checked, 0)).toBe(6 ** 6 * 6);
  });
});
