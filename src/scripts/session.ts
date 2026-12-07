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
  decodeTiming,
  DEFAULT_IS_SOUND_ON,
  DEFAULT_MINUTES,
  DEFAULT_TIMING,
  findMinutes,
  findBeats,
  findTimingInput,
  type Minutes,
  type StepKind,
  TIMING_INPUTS,
} from '../lib/patterns';
import { loadSetting, saveSetting, STORAGE_KEYS } from '../lib/storage';
import { knockFor, pinkNoise } from '../lib/tones';
import { REST_WORD, STEP_ANNOUNCEMENTS, STEP_WORDS } from '../lib/words';

type Sound = {
  readonly context: AudioContext;
  readonly noise: AudioBuffer;
};

type Page = {
  readonly state: Ref.Ref<PageState>;
  readonly sound: Ref.Ref<Option.Option<Sound>>;
  readonly sessions: FiberHandle.FiberHandle<void>;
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
const countLabels = document.querySelectorAll<HTMLElement>('[data-count]');

const setText = (elements: NodeListOf<HTMLElement>, text: string): void => {
  for (const element of elements) element.textContent = text;
};

const setFullness = (value: Fullness): void => {
  stage.style.setProperty('--fullness', value.toFixed(4));
};

const pick = (name: string, value: number, text: string): void => {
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
  const soundInput = controlsForm.querySelector<HTMLInputElement>('input[name="sound"]');
  if (soundInput !== null) soundInput.checked = settings.isSoundOn;
  for (const sheet of controlsForm.querySelectorAll<HTMLElement>(':popover-open')) {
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

const NOISE_SECONDS = 4;

const makeSound = (): Sound => {
  const context = new AudioContext();
  const noise = context.createBuffer(1, context.sampleRate * NOISE_SECONDS, context.sampleRate);
  noise.getChannelData(0).set(pinkNoise(noise.length, Math.random));
  return { context, noise };
};

const resumeAudio = (page: Page): Effect.Effect<void> =>
  Effect.gen(function* () {
    const sound = Option.getOrElse(yield* Ref.get(page.sound), makeSound);
    yield* Ref.set(page.sound, Option.some(sound));
    void sound.context.resume();
  });

const suspendAudio = (page: Page): Effect.Effect<void> =>
  Effect.map(Ref.get(page.sound), (sound) => {
    if (Option.isSome(sound)) void sound.value.context.suspend();
  });

const envelope = (
  gain: GainNode,
  at: number,
  peak: number,
  riseSeconds: number,
  endSeconds: number
): void => {
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + riseSeconds);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + endSeconds);
};

const playKnock = (page: Page, kind: StepKind): Effect.Effect<void> =>
  Effect.map(Ref.get(page.sound), (sound) => {
    if (Option.isNone(sound)) return;
    const { context, noise } = sound.value;
    const { hz, volume } = knockFor(kind);
    const at = context.currentTime + 0.01;

    const click = context.createBufferSource();
    click.buffer = noise;
    const band = context.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = hz * 1.6;
    band.Q.value = 6;
    const clickGain = context.createGain();
    envelope(clickGain, at, 0.45 * volume, 0.003, 0.07);
    click.connect(band).connect(clickGain).connect(context.destination);
    click.start(at, Math.random() * (NOISE_SECONDS - 1));
    click.stop(at + 0.1);

    const body = context.createOscillator();
    body.frequency.setValueAtTime(hz, at);
    body.frequency.exponentialRampToValueAtTime(hz * 0.8, at + 0.09);
    const bodyGain = context.createGain();
    envelope(bodyGain, at, 0.2 * volume, 0.004, 0.12);
    body.connect(bodyGain).connect(context.destination);
    body.start(at);
    body.stop(at + 0.15);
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
  page: Page,
  breath: Breath,
  previous: Option.Option<Breath>,
  isSoundOn: boolean
): Effect.Effect<void, never, Scope.Scope> =>
  Effect.gen(function* () {
    setFullness(breath.fullness);
    const isNewStep = hasChanged(previous, breath, (shown) => shown.stepIndex);
    if (isNewStep) {
      yield* Effect.forkScoped(
        swapText(wordLabels, STEP_WORDS[breath.kind], Option.isSome(previous), STEP_FADE)
      );
      announcer.textContent = STEP_ANNOUNCEMENTS[breath.kind];
      if (isSoundOn) yield* playKnock(page, breath.kind);
    }
    if (hasChanged(previous, breath, (shown) => shown.beatsLeft)) {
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
  isSoundOn: boolean,
  previous: Option.Option<Breath>
): Effect.Effect<void, never, Scope.Scope> =>
  Effect.gen(function* () {
    const now = yield* nextFrame;
    if (!isCurrentSession(yield* Ref.get(page.state), session)) return;
    yield* matchMoment(momentAt(session.timing, session.plan, now - session.startedAt), {
      Finished: () => Effect.void,
      Breathing: ({ breath }) =>
        Effect.andThen(showBreath(page, breath, previous, isSoundOn), () =>
          breathe(page, session, isSoundOn, Option.some(breath))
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

const runSession = (page: Page, session: Session, isSoundOn: boolean): Effect.Effect<void> =>
  Effect.gen(function* () {
    yield* holdWakeLock;
    yield* settle;
    yield* breathe(page, session, isSoundOn, Option.none());
    yield* dispatch(page, Finish({ startedAt: session.startedAt }));
  }).pipe(Effect.scoped);

const saveSettings = (settings: Settings): Effect.Effect<void> =>
  Effect.all(
    [
      saveSetting(STORAGE_KEYS.timing, JSON.stringify(settings.timing)),
      saveSetting(STORAGE_KEYS.minutes, String(settings.minutes)),
      saveSetting(STORAGE_KEYS.sound, settings.isSoundOn ? 'on' : 'off'),
    ],
    { discard: true }
  );

const runCommand = (page: Page, command: Command): Effect.Effect<void> =>
  matchCommand(command, {
    Start: ({ session, isSoundOn }) =>
      Effect.gen(function* () {
        if (isSoundOn) yield* resumeAudio(page);
        yield* FiberHandle.run(page.sessions, runSession(page, session, isSoundOn));
      }),
    Stop: () => FiberHandle.clear(page.sessions),
    Save: ({ settings }) => saveSettings(settings),
    SetSound: ({ isSoundOn }) => (isSoundOn ? resumeAudio(page) : suspendAudio(page)),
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
    Match.when('sound', () => Option.some(ChooseSound({ isSoundOn: control.checked }))),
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

const eventFor = (event: Event): Option.Option<PageEvent> => {
  if (event.type === 'touchstart') return Option.none();
  if (event.type === 'click')
    return Option.some(Press({ control: 'stage', at: performance.now() }));
  if (event instanceof KeyboardEvent) {
    return event.key === 'Escape'
      ? Option.some(Press({ control: 'escape', at: performance.now() }))
      : Option.none();
  }
  return event.target instanceof HTMLInputElement ? choiceFor(event.target) : Option.none();
};

const listen = (
  page: Page,
  target: EventTarget,
  type: 'click' | 'change' | 'keydown' | 'touchstart'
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
    if (event.target instanceof Element && event.target.closest('.option') !== null) return;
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
    isSoundOn: Option.match(savedSound, {
      onNone: () => DEFAULT_IS_SOUND_ON,
      onSome: (sound) => sound === 'on',
    }),
  };
});

const main: Effect.Effect<never, never, Scope.Scope> = Effect.gen(function* () {
  const initial = Resting({ settings: yield* loadSettings, announcement: Option.none() });
  const page: Page = {
    state: yield* Ref.make<PageState>(initial),
    sound: yield* Ref.make(Option.none<Sound>()),
    sessions: yield* FiberHandle.make<void>(),
  };
  showSettings(settingsOf(initial));
  yield* showPhase(initial);
  yield* listen(page, toggleButton, 'click');
  yield* listen(page, controlsForm, 'change');
  yield* listen(page, document, 'keydown');
  yield* listen(page, document, 'touchstart');
  for (const panel of controlsForm.querySelectorAll<HTMLElement>('.sheet-panel')) {
    yield* dragToClose(panel);
  }

  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    yield* Effect.ignore(Effect.tryPromise(() => navigator.serviceWorker.register('/sw.js')));
  }
  return yield* Effect.never;
});

Effect.runFork(Effect.scoped(main));
