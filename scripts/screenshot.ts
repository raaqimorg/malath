import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const root = fileURLToPath(new URL('..', import.meta.url));

const BROWSER_PATHS = [
  process.env['CHROME'],
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
];

type Screenshot = {
  html: string;
  width: number;
  height: number;
  outputPath: string;
};

export const screenshot = ({ html, width, height, outputPath }: Screenshot): void => {
  const browserPath = BROWSER_PATHS.find((path) => path !== undefined && existsSync(path));
  if (browserPath === undefined) {
    process.stderr.write('No Chromium-based browser found. Set CHROME to one.\n');
    process.exit(1);
  }
  const tempDir = mkdtempSync(join(tmpdir(), 'malath-screenshot-'));
  try {
    const pagePath = join(tempDir, 'page.html');
    writeFileSync(pagePath, html);
    execFileSync(
      browserPath,
      [
        '--headless',
        '--disable-gpu',
        '--hide-scrollbars',
        '--force-device-scale-factor=1',
        `--window-size=${width},${height}`,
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
};
