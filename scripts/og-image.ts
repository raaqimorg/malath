import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const WIDTH = 1200;
const HEIGHT = 630;
const CIRCLE_PX = 420;
const root = fileURLToPath(new URL('..', import.meta.url));
const outputPath = join(root, 'public/og-image.png');

const BROWSER_PATHS = [
  process.env['CHROME'],
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
];

const browserPath = BROWSER_PATHS.find((path) => path !== undefined && existsSync(path));
if (browserPath === undefined) {
  process.stderr.write('No Chromium-based browser found. Set CHROME to one.\n');
  process.exit(1);
}

const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
:root {
  --ground: #0c0a0b;
  --pink: #dba3bd;
}
* { margin: 0; box-sizing: border-box; }
html, body { width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; }
body {
  display: grid;
  place-items: center;
  background: radial-gradient(120% 80% at 50% 30%, #151113 0%, #0a0809 70%) var(--ground);
}
.circle {
  width: ${CIRCLE_PX}px;
  height: ${CIRCLE_PX}px;
  border: 3px solid color-mix(in srgb, var(--pink) 55%, var(--ground));
  border-radius: 50%;
  background: radial-gradient(
    circle,
    color-mix(in srgb, var(--pink) 22%, transparent) 0%,
    color-mix(in srgb, var(--pink) 6%, transparent) 72%
  );
  box-shadow: 0 0 120px color-mix(in srgb, var(--pink) 6%, transparent);
}
</style>
</head>
<body>
<div class="circle"></div>
</body>
</html>
`;

const tempDir = mkdtempSync(join(tmpdir(), 'malath-og-image-'));
try {
  const pagePath = join(tempDir, 'og-image.html');
  writeFileSync(pagePath, html);
  execFileSync(
    browserPath,
    [
      '--headless',
      '--disable-gpu',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      `--window-size=${WIDTH},${HEIGHT}`,
      '--no-sandbox',
      `--screenshot=${outputPath}`,
      pathToFileURL(pagePath).href,
    ],
    { stdio: 'ignore', timeout: 60_000 }
  );
  process.stdout.write(`Wrote ${outputPath.slice(root.length)}\n`);
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
