/**
 * Installs the packed library into copies of the examples outside the
 * workspace, then checks that both draw in a real browser. This catches what
 * workspace links hide: missing files, wrong exports and broken worker URLs.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type Page } from 'playwright';
import { SOFTWARE_GPU } from './software-gpu.ts';

const directory = mkdtempSync(join(tmpdir(), 'strata-verify-'));
const run = (command: string, args: string[], cwd: string): string =>
  execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

run('pnpm', ['pack', '--out', join(directory, 'strata-core.tgz')], resolve('packages/core'));
for (const example of ['vanilla', 'react']) {
  cpSync(`examples/${example}`, join(directory, example), {
    recursive: true,
    filter: (path) => !/node_modules|dist/.test(path),
  });
}
const catalog = readFileSync('pnpm-workspace.yaml', 'utf8').replace(/^packages:[\s\S]*?\n\n/, '');
writeFileSync(
  join(directory, 'pnpm-workspace.yaml'),
  `packages: ['*']\noverrides:\n  '@strata/core': file:${directory}/strata-core.tgz\n${catalog}`,
);
writeFileSync(join(directory, 'package.json'), '{ "private": true }');
run('pnpm', ['install', '--ignore-scripts', '--no-frozen-lockfile'], directory);
run('pnpm', ['exec', 'vp', 'build'], join(directory, 'react'));
// Frameworks load components on the server, too.
run('node', ['--eval', "import('@strata/core/all')"], join(directory, 'vanilla'));

async function serve(
  command: string,
  args: string[],
  example: string,
): Promise<{ url: string; stop(): void }> {
  const child = spawn(command, args, {
    cwd: join(directory, example),
    env: { ...process.env, PORT: '0', NO_COLOR: '1' },
    detached: true,
  });
  const url = await new Promise<string>((found, failed) => {
    let output = '';
    child.stdout.on('data', (chunk) => {
      output += chunk;
      const match = /http:\/\/localhost:\d+/.exec(output);
      if (match) found(match[0]);
    });
    child.on('exit', () => failed(new Error(`${example} server stopped:\n${output}`)));
  });
  return { url, stop: () => process.kill(-child.pid!) };
}

const coverage = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const canvas = document.querySelector('chart-root')!.shadowRoot!.querySelector('canvas')!;
    const { width, height } = canvas;
    const copy = new OffscreenCanvas(width, height).getContext('2d')!;
    copy.drawImage(canvas, 0, 0);
    const { data } = copy.getImageData(0, 0, width, height);
    return data.filter((_, i) => i % 4 === 3).filter((alpha) => alpha > 127).length / (width * height);
  });

async function waitForPaint(page: Page, accept: (share: number) => boolean): Promise<number> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const share = await coverage(page);
    if (accept(share)) return share;
    await page.waitForTimeout(100);
  }
  throw new Error(`Chart never reached the expected state, coverage is ${await coverage(page)}`);
}

const browser = await chromium.launch({
  channel: 'chromium',
  args: process.env['SOFTWARE_GPU'] ? SOFTWARE_GPU : [],
});
const servers = await Promise.all([
  serve('node', ['server.ts'], 'vanilla'),
  serve('pnpm', ['exec', 'vp', 'preview', '--port', '5391'], 'react'),
]);
try {
  const [vanilla, react] = servers.map(({ url }) => url) as [string, string];

  const inert = await browser.newPage({ javaScriptEnabled: false });
  await inert.goto(vanilla);
  assert.deepEqual(await inert.locator('chart-axis[side=bottom] .tick').allTextContents(), [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
  ]);
  console.log('✓ vanilla: axes render without JavaScript');

  const page = await browser.newPage();
  const errors: string[] = [];
  page.on('pageerror', ({ message }) => errors.push(message));
  await page.goto(vanilla);
  await waitForPaint(page, (share) => share > 0.05);
  console.log('✓ vanilla: server-rendered chart hydrates and draws');

  await page.goto(react);
  const bars = await waitForPaint(page, (share) => share > 0.05);
  await page.getByRole('button').click();
  await waitForPaint(page, (share) => share > 0 && share < bars / 2);
  await page.locator('chart-root').hover();
  await page
    .getByText(/^(Mar|Apr)$/)
    .first()
    .waitFor();
  console.log('✓ react: draws in StrictMode, switches type and receives events');
  assert.deepEqual(errors, []);
} finally {
  for (const server of servers) server.stop();
  await browser.close();
  rmSync(directory, { recursive: true });
}
