<h1 align="center">Malath <sub dir="rtl">ملاذ</sub></h1>

<p align="center" dir="rtl"><b>شكل هادئ يتنفس معك</b></p>
<p align="center">A calm shape that breathes with you, in Arabic</p>

<p align="center">
  <a href="https://malath.raaqim.org"><img alt="Live site" src="https://img.shields.io/website?url=https%3A%2F%2Fmalath.raaqim.org&label=malath.raaqim.org"></a>
  <a href="https://github.com/raaqimorg/malath/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/raaqimorg/malath/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
</p>

Pick the beats for each step and a length, tap the circle, and breathe with it until it says «أحسنت». Use it at [malath.raaqim.org](https://malath.raaqim.org). It has no accounts, no tracking, and no third-party requests.

## What it does

- **Your own timing**, picked from one line of small filled chips under the circle, each named by its step: 1 to 10 beats to breathe in and out, 0 to 10 for each hold, where 0 skips the hold. A beat is 1.1 seconds, a little slower than a clock, so the count never feels rushed. It starts at in 4, hold 7, out 8, for 10 minutes, with a soft ring. A chip opens a dark sheet from the bottom of the screen with each value as a round button, the same on iPhone, Android, and desktop, and never a keyboard. Each sheet has a title and an X button. Tap a value, the X, or outside the sheet, or drag it down, to close it.
- **One to ten minutes**, ten by default, rounded to whole breaths. The session ends with the number of breaths you took.
- **One circle**, a soft pink glow inside a thin ring at the exact center of the screen, that grows as you breathe in and shrinks as you breathe out. It waits full, and settles to empty in one second when you start.
- **Eight sounds to pick from**, so you can follow with your eyes closed: silence, a soft ring (the default), a small bell, a singing bowl that hums louder as you breathe in and fades as you breathe out, a handpan, a wood block, rising notes that climb with each beat in and fall with each beat out, and a tap on every beat. Each marks the in-breath, the out-breath, and a hold differently, and a hold sounds higher when you are full than when you are empty. The sound chip shows the chosen sound's icon with its name under it, and its sheet shows the sounds as two columns of buttons, an icon above each name. A pick plays the sound once, the sheet stays open so you can try several, and closing it stops the sound. On an iPhone the sound plays even with the silent switch on, because you chose it.
- **The circle always moves**, also when the device asks to reduce motion, because the motion is the guide.
- **The screen stays awake** during a session, where the browser supports it.
- **Offline** once you open it, and you can add it to the home screen.
- **Your choices stay on your device.** Nothing leaves the browser.
- **Open source**: the line «ملاذ (قتهب)» at the top center leads to this repo on GitHub.

## How it works

The code is TypeScript written in [Effect](https://effect.website). [`src/lib/patterns.ts`](src/lib/patterns.ts) defines the timing as a schema: breathing in and out last 1 to 10 whole beats, a hold lasts 0 to 10, and a session lasts 1 to 10 minutes. The pickers offer exactly those values, and the script accepts only a value on the list.

[`src/lib/breath.ts`](src/lib/breath.ts) holds the timeline as pure functions. `planSession` turns minutes into whole breaths, and `breathAt` takes the timing and the time since the start and returns the step, how full the circle is, and the beats left. `momentAt` wraps that in one of two states, `Breathing` or `Finished`.

[`src/lib/page.ts`](src/lib/page.ts) is the page's state machine: the page is `Resting`, `Running`, or `Done`, and one pure function, `transition`, decides every change and the commands it needs. Its tests walk every sequence of six events and check that the page runs exactly when one session is live, and that a running session's settings never change.

[`src/scripts/session.ts`](src/scripts/session.ts) turns taps, keys, and choices into events, draws each new state, and runs the commands. A running session is one Effect fiber: stopping interrupts it, and ending it releases the screen wake lock. It calls `momentAt` once a frame and writes the fullness to one CSS variable, `--fullness`, which the circle reads. The label, the countdown, the sound, and the circle all come from that one result, so they never drift apart. The browser makes every sound with the Web Audio API, from sine partials, a little filtered noise, and a synthesized room echo, so the repo ships no sound files. [`src/lib/tones.ts`](src/lib/tones.ts) describes each instrument and what it plays for each beat as plain data, and [`src/scripts/voices.ts`](src/scripts/voices.ts) plays it.

Workbox, through [`@vite-pwa/astro`](https://github.com/vite-pwa/astro), writes the service worker at build time ([`astro.config.ts`](astro.config.ts)). It keeps the page, its script and styles, the two font subsets it draws with, the manifest, and the icons, each under a revision. When a deploy changes any of them, a returning visitor gets the new copy on their next visit, and the worker deletes the old one. [`src/service-worker.test.ts`](src/service-worker.test.ts) builds the site and checks that list.

The page is Arabic only, with Arabic-Indic digits and Arabic number agreement ([`src/lib/arabic.ts`](src/lib/arabic.ts)). It is set in [Playpen Sans Arabic](https://fonts.google.com/specimen/Playpen+Sans+Arabic), served from the site itself.

## Develop

You need [Bun](https://bun.sh) 1.4 or later.

```bash
bun install           # also turns on the git hooks
bun run dev           # http://localhost:4321
bun run ci            # format, lint, types, tests, and build
bun run og-image      # redraw public/og-image.png, the Open Graph image
bun run maskable-icon # redraw public/maskable-icon-512x512.png, the Android app icon
bun run deploy        # the gate, then publish dist to Cloudflare Pages
```

Astro builds two static pages into `dist/`: the app and the 404 page. [Cloudflare Pages](https://pages.cloudflare.com) serves them at malath.raaqim.org ([`wrangler.toml`](wrangler.toml)), with the cache and HSTS headers in [`public/_headers`](public/_headers). `bun run deploy` publishes a new version.

## Contributing

Read [CONTRIBUTING.md](.github/CONTRIBUTING.md). An AI agent follows [AGENTS.md](AGENTS.md).

## License

The code is under the [MIT License](LICENSE). Playpen Sans Arabic is under the SIL Open Font License 1.1.

<br>

<p align="center">Made by <a href="https://raaqim.org">Raaqim</a></p>
