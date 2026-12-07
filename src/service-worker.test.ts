import { execFileSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));
const { DEV: _dev, PROD: _prod, MODE: _mode, ...env } = process.env;
let outDir = '';
let workerSource = '';
let revisionsByUrl: ReadonlyMap<string, string> = new Map();

beforeAll(async () => {
  outDir = await mkdtemp(join(tmpdir(), 'malath-'));
  execFileSync(join(root, 'node_modules/.bin/astro'), ['build', '--outDir', outDir], {
    cwd: root,
    env,
    stdio: 'ignore',
  });
  workerSource = await readFile(join(outDir, 'sw.js'), 'utf8');
  revisionsByUrl = new Map(
    [...workerSource.matchAll(/url:`([^`]+)`,revision:(?:`([^`]+)`|null)/gu)].map(
      ([, url, revision]) => [url ?? '', revision ?? '']
    )
  );
}, 120_000);

afterAll(async () => {
  await rm(outDir, { recursive: true, force: true });
});

describe('the service worker', () => {
  it('registers under the name the page asks for', async () => {
    const sessionSource = await readFile(join(root, 'src/scripts/session.ts'), 'utf8');
    expect(sessionSource).toContain("register('/sw.js')");
    expect(workerSource).toContain('skipWaiting');
  });

  it('keeps the page, the manifest, and every icon, each with a revision', () => {
    const files = [
      '/',
      'site.webmanifest',
      'favicon.ico',
      'favicon-16x16.png',
      'favicon-32x32.png',
      'apple-touch-icon.png',
      'android-chrome-192x192.png',
      'android-chrome-512x512.png',
      'maskable-icon-512x512.png',
    ];
    const unrevised = files.filter((url) => !/^[0-9a-f]{32}$/u.test(revisionsByUrl.get(url) ?? ''));
    expect(unrevised).toEqual([]);
  });

  it('keeps every script and stylesheet the build wrote, and the two fonts the page uses', async () => {
    const assets = await readdir(join(outDir, '_astro'));
    const kept = assets.filter(
      (file) => /\.(?:js|css)$/u.test(file) || /-(?:arabic|latin)-wght-/u.test(file)
    );
    expect(kept.length).toBeGreaterThan(3);
    expect(kept.filter((file) => !revisionsByUrl.has(`_astro/${file}`))).toEqual([]);
  });

  it('leaves out the Open Graph image', () => {
    expect(revisionsByUrl.has('og-image.png')).toBe(false);
  });

  it('answers an unknown page from the network, so the 404 page still shows', () => {
    expect(workerSource).not.toMatch(/new [A-Za-z]+\(/u);
  });

  it('drops the caches of earlier deploys', () => {
    expect(workerSource).toMatch(/\}\),[A-Za-z]+\(\);\s*$/u);
  });
});
