import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';

export const LIBRARIES =
  'strata,chartgpu,chartjs,echarts,lightweight-charts,plotly,uplot,tanstack-envelope,recharts-envelope';

const types: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
};

export async function serve(): Promise<{ origin: string; close(): void }> {
  const server = createServer(({ url = '/' }, response) => {
    const path = join(import.meta.dirname, 'dist', new URL(url, 'http://localhost').pathname);
    try {
      const body = readFileSync(path);
      response.writeHead(200, {
        'Content-Type': types[extname(path)] ?? 'application/octet-stream',
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
      });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  return { origin: `http://127.0.0.1:${port}`, close: () => server.close() };
}

/** A real 2x display. Playwright's own setting only pretends, and strata would draw too few pixels. */
export const launch = (): Promise<Browser> =>
  chromium.launch({
    channel: 'chromium',
    args: ['--force-device-scale-factor=2', '--window-size=1000,600'],
  });

/** Nobody animates here: the others through their options, strata through this preference. */
export async function openTab(browser: Browser): Promise<{ context: BrowserContext; tab: Page }> {
  const context = await browser.newContext({ viewport: null, reducedMotion: 'reduce' });
  return { context, tab: await context.newPage() };
}
