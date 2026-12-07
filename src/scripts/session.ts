import { Effect, FiberHandle, Match, Option, Ref, type Scope, Stream } from 'effect';
import { formatBreaths, formatMinutes, toArabicDigits } from '../lib/arabic';
import {
  type Breath,
  EMPTY,
  FULL,
  type Fullness,
  matchMoment,
  momentAt,
  SETTLE_MS,
} from '../lib/breath';
import {
  ChooseMinutes,
  ChooseBeats,
  ChooseSound,
  type Command,
  Finish,
  isCurrentSession,
  matchCommand,
  matchPageState,
  type PageEvent,
  type PageState,
  phaseOf,
  Press,
  Resting,
  type Session,
  type Settings,
  settingsOf,
  transition,
} from '../lib/page';
import {
  decodeSound,
  decodeTiming,
  DEFAULT_MINUTES,
  DEFAULT_SOUND,
  DEFAULT_TIMING,
  findMinutes,
  findBeats,
  findSound,
  findTimingInput,
  type Minutes,
  type Sound,
  SOUND_NAMES,
  TIMING_INPUTS,
  type Voice,
  voiceOf,
} from '../lib/patterns';
import { loadSetting, saveSetting, STORAGE_KEYS } from '../lib/storage';
import { cueOf } from '../lib/tones';
import { REST_WORD, STEP_ANNOUNCEMENTS, STEP_WORDS } from '../lib/words';
import { makeMixer, makePlayer, type Mixer, type Player, playSample } from './voices';

type Page = {
  readonly state: Ref.Ref<PageState>;
  readonly mixer: Ref.Ref<Option.Option<Mixer>>;
  readonly sessions: FiberHandle.FiberHandle<void>;
  readonly samples: FiberHandle.FiberHandle<void>;
};

const getElement = <T extends Element>(selector: string, elementType: new () => T): T => {
  const element = document.querySelector(selector);
  if (!(element instanceof elementType)) throw new TypeError(`Missing ${selector}`);
  return element;
};

const root = document.documentElement;
const stage = getElement('[data-stage]', HTMLElement);
const toggleButton = getElement('[data-toggle]', HTMLButtonElement);
const controlsForm = getElement('[data-controls]', HTMLFormElement);
const announcer = getElement('[data-announce]', HTMLElement);
const wordLabels = document.querySelectorAll<HTMLElement>('[data-word]');
const soundNames = document.querySelectorAll<HTMLElement>('[data-sound-name]');
const soundIcon = getElement('[data-sound-icon]', HTMLElement);
const countLabels = document.querySelectorAll<HTMLElement>('[data-count]');

const setText = (elements: NodeListOf<HTMLElement>, text: string): void => {
  for (const element of elements) element.textContent = text;
};

const setFullness = (value: Fullness): void => {
  stage.style.setProperty('--fullness', value.toFixed(4));
};

const pick = (name: string, value: number | string, text: string): void => {
  const option = controlsForm.querySelector<HTMLInputElement>(
    `input[name="${name}"][value="${value}"]`
  );
  if (option !== null) option.checked = true;
  const chip = controlsForm.querySelector<HTMLElement>(`[data-chip="${name}"]`);
  if (chip !== null) chip.textContent = text;
};

const showSettings = (settings: Settings): void => {
  for (const { field } of TIMING_INPUTS) {
    pick(field, settings.timing[field], toArabicDigits(settings.timing[field]));
  }
  pick('minutes', settings.minutes, formatMinutes(settings.minutes));
  pick('sound', settings.sound, SOUND_NAMES[settings.sound]);
  setText(soundNames, SOUND_NAMES[settings.sound]);
  const icon = controlsForm.querySelector(`[data-sounds] [data-icon="${settings.sound}"]`);
  if (icon !== null) soundIcon.replaceChildren(icon.cloneNode(true));
  for (const sheet of controlsForm.querySelectorAll<HTMLElement>(
    '.sheet:popover-open:not([data-stays-open])'
  )) {
    sheet.hidePopover();
  }
};

const showResting = (announcement: Option.Option<string>): Effect.Effect<void> =>
  Effect.sync(() => {
    setFullness(FULL);
    setText(wordLabels, REST_WORD);
    setText(countLabels, '');
    if (Option.isSome(announcement)) announcer.textContent = announcement.value;
  });

const showDone = (breaths: number, minutes: Minutes): Effect.Effect<void> =>
  Effect.sync(() => {
    const summary = `${formatBreaths(breaths)} في ${formatMinutes(minutes)}`;
    setFullness(FULL);
    setText(wordLabels, 'أحسنت');
    setText(countLabels, summary);
    announcer.textContent = `أحسنت، ${summary}`;
  });

const showPhase = (state: PageState): Effect.Effect<void> =>
  Effect.gen(function* () {
    const isRunning = phaseOf(state) === 'running';
    root.dataset['state'] = phaseOf(state);
    toggleButton.setAttribute('aria-pressed', String(isRunning));
    toggleButton.setAttribute('aria-label', isRunning ? 'أوقف التنفس' : 'ابدأ التنفس');
    yield* matchPageState(state, {
      Resting: ({ announcement }) => showResting(announcement),
      Running: () => Effect.void,
      Done: ({ breaths, minutes }) => showDone(breaths, minutes),
    });
  });

const resumeAudio = (page: Page): Effect.Effect<Mixer> =>
  Effect.gen(function* () {
    const mixer = Option.getOrElse(yield* Ref.get(page.mixer), makeMixer);
    yield* Ref.set(page.mixer, Option.some(mixer));
    void mixer.context.resume();
    return mixer;
  });

const suspendAudio = (page: Page): Effect.Effect<void> =>
  Effect.map(Ref.get(page.mixer), (mixer) => {
    if (Option.isSome(mixer)) void mixer.value.context.suspend();
  });

const usePlayer = (make: () => Player): Effect.Effect<Player, never, Scope.Scope> =>
  Effect.acquireRelease(Effect.sync(make), (player) => Effect.sync(player.release));

const SAMPLE_MS = 3000;

const playSampleOf = (mixer: Mixer, voice: Voice): Effect.Effect<void> =>
  Effect.andThen(
    usePlayer(() => playSample(mixer, voice)),
    Effect.sleep(SAMPLE_MS)
  ).pipe(Effect.scoped);

const stopSampleOnClose = (page: Page): Effect.Effect<void, never, Scope.Scope> => {
  const sheet = getElement('#sheet-sound', HTMLElement);
  const listener = (event: Event): void => {
    if (event instanceof ToggleEvent && event.newState === 'closed') {
      Effect.runFork(FiberHandle.clear(page.samples));
    }
  };
  return Effect.acquireRelease(
    Effect.sync(() => {
      sheet.addEventListener('toggle', listener);
    }),
    () =>
      Effect.sync(() => {
        sheet.removeEventListener('toggle', listener);
      })
  );
};

type Cueing = (breath: Breath) => void;

const playerFor = (
  page: Page,
  session: Session,
  voice: Voice
): Effect.Effect<Cueing, never, Scope.Scope> =>
  Effect.gen(function* () {
    const mixer = yield* resumeAudio(page);
    const player = yield* usePlayer(() => makePlayer(mixer, voice));
    return (breath: Breath) => {
      player.play(cueOf(session.timing, breath), mixer.context.currentTime);
    };
  });

const requestWakeLock: Effect.Effect<void, never, Scope.Scope> = Effect.acquireRelease(
  Effect.tryPromise(() => navigator.wakeLock.request('screen')),
  (wakeLock) => Effect.ignore(Effect.tryPromise(() => wakeLock.release()))
).pipe(Effect.ignore);

const holdWakeLock: Effect.Effect<void, never, Scope.Scope> =
  'wakeLock' in navigator
    ? Effect.gen(function* () {
        yield* Effect.forkScoped(requestWakeLock);
        yield* Stream.fromEventListener(document, 'visibilitychange').pipe(
          Stream.filter(() => document.visibilityState === 'visible'),
          Stream.runForEach(() => requestWakeLock),
          Effect.forkScoped
        );
      })
    : Effect.void;

const nextFrame: Effect.Effect<number> = Effect.callback<number>((resume) => {
  const frameId = requestAnimationFrame((now) => {
    resume(Effect.succeed(now));
  });
  return Effect.sync(() => {
    cancelAnimationFrame(frameId);
  });
});

const hasChanged = (
  previous: Option.Option<Breath>,
  next: Breath,
  read: (breath: Breath) => number
): boolean =>
  Option.match(previous, {
    onNone: () => true,
    onSome: (breath) => read(breath) !== read(next),
  });

const TEXT_OUT: Keyframe[] = [
  { opacity: 1, filter: 'blur(0)' },
  { opacity: 0, filter: 'blur(4px)' },
];

const TEXT_IN: Keyframe[] = [
  { opacity: 0, filter: 'blur(4px)' },
  { opacity: 1, filter: 'blur(0)' },
];

type Fade = { readonly outMs: number; readonly inMs: number };

const STEP_FADE: Fade = { outMs: 300, inMs: 700 };

const BEAT_FADE: Fade = { outMs: 120, inMs: 240 };

const animateAll = (
  labels: NodeListOf<HTMLElement>,
  keyframes: Keyframe[],
  timing: KeyframeAnimationOptions
): Animation[] => Array.from(labels, (label) => label.animate(keyframes, timing));

const cancelAll = (animations: ReadonlyArray<Animation>): Effect.Effect<void> =>
  Effect.sync(() => {
    for (const animation of animations) animation.cancel();
  });

const swapText = (
  labels: NodeListOf<HTMLElement>,
  text: string,
  isTextShown: boolean,
  fade: Fade
): Effect.Effect<void> =>
  Effect.acquireUseRelease(
    Effect.sync(() =>
      isTextShown
        ? animateAll(labels, TEXT_OUT, {
            duration: fade.outMs,
            easing: 'ease-in',
            fill: 'forwards',
          })
        : []
    ),
    (animations) =>
      Effect.gen(function* () {
        if (isTextShown) yield* Effect.sleep(fade.outMs);
        setText(labels, text);
        animations.push(
          ...animateAll(labels, TEXT_IN, {
            duration: fade.inMs,
            easing: 'ease-out',
            fill: 'forwards',
          })
        );
        yield* Effect.sleep(fade.inMs);
      }),
    cancelAll
  );

const showBreath = (
  breath: Breath,
  previous: Option.Option<Breath>,
  cue: Cueing
): Effect.Effect<void, never, Scope.Scope> =>
  Effect.gen(function* () {
    setFullness(breath.fullness);
    const isNewStep = hasChanged(previous, breath, (shown) => shown.stepIndex);
    const isNewBeat = hasChanged(previous, breath, (shown) => shown.beatsLeft);
    if (isNewStep || isNewBeat) cue(breath);
    if (isNewStep) {
      yield* Effect.forkScoped(
        swapText(wordLabels, STEP_WORDS[breath.kind], Option.isSome(previous), STEP_FADE)
      );
      announcer.textContent = STEP_ANNOUNCEMENTS[breath.kind];
    }
    if (isNewBeat) {
      yield* Effect.forkScoped(
        swapText(
          countLabels,
          toArabicDigits(breath.beatsLeft),
          Option.isSome(previous),
          isNewStep ? STEP_FADE : BEAT_FADE
        )
      );
    }
  });

const breathe = (
  page: Page,
  session: Session,
  cue: Cueing,
  previous: Option.Option<Breath>
): Effect.Effect<void, never, Scope.Scope> =>
  Effect.gen(function* () {
    const now = yield* nextFrame;
    if (!isCurrentSession(yield* Ref.get(page.state), session)) return;
    yield* matchMoment(momentAt(session.timing, session.plan, now - session.startedAt), {
      Finished: () => Effect.void,
      Breathing: ({ breath }) =>
        Effect.andThen(showBreath(breath, previous, cue), () =>
          breathe(page, session, cue, Option.some(breath))
        ),
    });
  });

const SETTLE: Keyframe[] = [{ '--fullness': FULL }, { '--fullness': EMPTY }];

const SETTLE_TIMING: KeyframeAnimationOptions = {
  duration: SETTLE_MS,
  easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
};

const SETTLE_TEXT_TIMING: KeyframeAnimationOptions = {
  duration: SETTLE_MS / 2,
  easing: 'ease-out',
  fill: 'forwards',
};

const settle: Effect.Effect<void> = Effect.acquireUseRelease(
  Effect.sync(() => {
    setFullness(EMPTY);
    return [
      stage.animate(SETTLE, SETTLE_TIMING),
      ...animateAll(wordLabels, TEXT_OUT, SETTLE_TEXT_TIMING),
      ...animateAll(countLabels, TEXT_OUT, SETTLE_TEXT_TIMING),
    ];
  }),
  () =>
    Effect.andThen(
      Effect.sleep(SETTLE_MS),
      Effect.sync(() => {
        setText(wordLabels, '');
        setText(countLabels, '');
      })
    ),
  cancelAll
);

const SILENT: Cueing = () => {};

const runSession = (page: Page, session: Session, sound: Sound): Effect.Effect<void> =>
  Effect.gen(function* () {
    yield* holdWakeLock;
    const cue = yield* Option.match(voiceOf(sound), {
      onNone: () => Effect.succeed(SILENT),
      onSome: (voice) => playerFor(page, session, voice),
    });
    yield* settle;
    yield* breathe(page, session, cue, Option.none());
    yield* dispatch(page, Finish({ startedAt: session.startedAt }));
  }).pipe(Effect.scoped);

const saveSettings = (settings: Settings): Effect.Effect<void> =>
  Effect.all(
    [
      saveSetting(STORAGE_KEYS.timing, JSON.stringify(settings.timing)),
      saveSetting(STORAGE_KEYS.minutes, String(settings.minutes)),
      saveSetting(STORAGE_KEYS.sound, settings.sound),
    ],
    { discard: true }
  );

const runCommand = (page: Page, command: Command): Effect.Effect<void> =>
  matchCommand(command, {
    Start: ({ session, sound }) =>
      Effect.gen(function* () {
        yield* FiberHandle.clear(page.samples);
        if (Option.isSome(voiceOf(sound))) yield* resumeAudio(page);
        yield* FiberHandle.run(page.sessions, runSession(page, session, sound));
      }),
    Stop: () => FiberHandle.clear(page.sessions),
    Save: ({ settings }) => saveSettings(settings),
    SetSound: ({ sound }) =>
      Option.match(voiceOf(sound), {
        onNone: () => Effect.andThen(FiberHandle.clear(page.samples), suspendAudio(page)),
        onSome: (voice) =>
          Effect.flatMap(resumeAudio(page), (mixer) =>
            FiberHandle.run(page.samples, playSampleOf(mixer, voice))
          ),
      }),
  });

function dispatch(page: Page, event: PageEvent): Effect.Effect<void> {
  return Effect.gen(function* () {
    const [previous, next, commands] = yield* Ref.modify(page.state, (state) => {
      const [nextState, nextCommands] = transition(state, event);
      return [[state, nextState, nextCommands] as const, nextState];
    });
    showSettings(settingsOf(next));
    if (phaseOf(previous) !== phaseOf(next)) yield* showPhase(next);
    yield* Effect.forEach(commands, (command) => runCommand(page, command), { discard: true });
  });
}

const choiceFor = (control: HTMLInputElement): Option.Option<PageEvent> =>
  Match.value(control.name).pipe(
    Match.when('sound', () => Option.none()),
    Match.when('minutes', () =>
      Option.map(findMinutes(control.value), (minutes) => ChooseMinutes({ minutes }))
    ),
    Match.orElse(() =>
      Option.flatMap(findTimingInput(control.name), (input) =>
        Option.map(findBeats(input, control.value), (beats) =>
          ChooseBeats({ field: input.field, beats })
        )
      )
    )
  );

type EventMap = (event: Event) => Option.Option<PageEvent>;

const pressStage: EventMap = () => Option.some(Press({ control: 'stage', at: performance.now() }));

const pressEscape: EventMap = (event) =>
  event instanceof KeyboardEvent && event.key === 'Escape'
    ? Option.some(Press({ control: 'escape', at: performance.now() }))
    : Option.none();

const chooseValue: EventMap = (event) =>
  event.target instanceof HTMLInputElement ? choiceFor(event.target) : Option.none();

const chooseSound: EventMap = (event) =>
  event.target instanceof HTMLInputElement && event.target.name === 'sound'
    ? Option.map(findSound(event.target.value), (sound) => ChooseSound({ sound }))
    : Option.none();

const ignore: EventMap = () => Option.none();

const listen = (
  page: Page,
  target: EventTarget,
  type: 'click' | 'change' | 'keydown' | 'touchstart',
  eventFor: EventMap
): Effect.Effect<void, never, Scope.Scope> => {
  const listener = (event: Event): void => {
    Option.map(eventFor(event), (pageEvent) => Effect.runFork(dispatch(page, pageEvent)));
  };
  return Effect.acquireRelease(
    Effect.sync(() => {
      target.addEventListener(type, listener);
    }),
    () =>
      Effect.sync(() => {
        target.removeEventListener(type, listener);
      })
  );
};

const DISMISS_DRAG_PX = 80;
const TAP_SLOP_PX = 4;

const dragToClose = (panel: HTMLElement): Effect.Effect<void, never, Scope.Scope> => {
  const sheet = panel.parentElement ?? panel;
  let start: Option.Option<number> = Option.none();
  let travel = 0;
  let wasDragged = false;
  const onDown = (event: PointerEvent): void => {
    wasDragged = false;
    if (event.target instanceof Element && event.target.closest('.option, .sheet-close') !== null)
      return;
    start = Option.some(event.clientY);
    travel = 0;
    panel.setPointerCapture(event.pointerId);
    panel.toggleAttribute('data-dragging', true);
  };
  const onMove = (event: PointerEvent): void => {
    Option.map(start, (startY) => {
      travel = event.clientY - startY;
      panel.style.setProperty('translate', `0 ${Math.max(0, travel)}px`);
    });
  };
  const onUp = (): void => {
    if (Option.isNone(start)) return;
    start = Option.none();
    wasDragged = Math.abs(travel) > TAP_SLOP_PX;
    panel.toggleAttribute('data-dragging', false);
    panel.style.removeProperty('translate');
    if (travel > DISMISS_DRAG_PX) sheet.hidePopover();
  };
  const onClick = (event: MouseEvent): void => {
    if (!wasDragged) return;
    wasDragged = false;
    event.preventDefault();
    event.stopPropagation();
  };
  const panelListeners = [
    ['pointerdown', onDown],
    ['pointermove', onMove],
    ['pointerup', onUp],
    ['pointercancel', onUp],
  ] as const;
  return Effect.acquireRelease(
    Effect.sync(() => {
      for (const [type, listener] of panelListeners) panel.addEventListener(type, listener);
      sheet.addEventListener('click', onClick, true);
    }),
    () =>
      Effect.sync(() => {
        for (const [type, listener] of panelListeners) panel.removeEventListener(type, listener);
        sheet.removeEventListener('click', onClick, true);
      })
  );
};

const loadSettings: Effect.Effect<Settings> = Effect.gen(function* () {
  const savedTiming = yield* loadSetting(STORAGE_KEYS.timing);
  const savedMinutes = yield* loadSetting(STORAGE_KEYS.minutes);
  const savedSound = yield* loadSetting(STORAGE_KEYS.sound);
  return {
    timing: Option.getOrElse(Option.flatMap(savedTiming, decodeTiming), () => DEFAULT_TIMING),
    minutes: Option.getOrElse(Option.flatMap(savedMinutes, findMinutes), () => DEFAULT_MINUTES),
    sound: Option.match(savedSound, { onNone: () => DEFAULT_SOUND, onSome: decodeSound }),
  };
});

const main: Effect.Effect<never, never, Scope.Scope> = Effect.gen(function* () {
  const initial = Resting({ settings: yield* loadSettings, announcement: Option.none() });
  const page: Page = {
    state: yield* Ref.make<PageState>(initial),
    mixer: yield* Ref.make(Option.none<Mixer>()),
    sessions: yield* FiberHandle.make<void>(),
    samples: yield* FiberHandle.make<void>(),
  };
  showSettings(settingsOf(initial));
  yield* showPhase(initial);
  yield* listen(page, toggleButton, 'click', pressStage);
  yield* listen(page, controlsForm, 'change', chooseValue);
  yield* listen(page, getElement('[data-sounds]', HTMLElement), 'click', chooseSound);
  yield* listen(page, document, 'keydown', pressEscape);
  yield* listen(page, document, 'touchstart', ignore);
  yield* stopSampleOnClose(page);
  for (const panel of controlsForm.querySelectorAll<HTMLElement>('.sheet-panel')) {
    yield* dragToClose(panel);
  }

  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    yield* Effect.ignore(Effect.tryPromise(() => navigator.serviceWorker.register('/sw.js')));
  }
  return yield* Effect.never;
});

Effect.runFork(Effect.scoped(main));
