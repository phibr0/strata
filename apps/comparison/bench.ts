import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BrowserContext, Page } from 'playwright';
import { launch, LIBRARIES, openTab, serve } from './browser.ts';
import type { Kind } from './library.ts';
import type { Page as ComparisonPage } from './page.ts';

/**
 * Measures the built pages one after another in a fresh browser tab each.
 * Usage: node bench.ts <line|scatter> <rows,rows> <library,library> [screenshots|first]
 * With `first`, only the first render is measured.
 */
declare const page: ComparisonPage;

const [kind = 'line', sizes = '1000,100000,1000000', names = LIBRARIES, option] = process.argv.slice(2);
const root = import.meta.dirname;
const TIMEOUT = 30_000;
const MOVES = 40;
/** How long a chart takes depends on where in a frame it starts, so single values say little. */
const MOUNTS = 9;
/** Browsers started to measure the first render, which each of them has only once. */
const STARTS = 3;

const server = await serve();

type Result = Record<string, number | string>;

const median = (values: readonly number[]): number => values.toSorted((a, b) => a - b)[values.length >> 1]!;

/** Gives the steps a browser of their own. A library that hangs its tab must not slow down the next one. */
async function isolated<T>(steps: (tab: Page, context: BrowserContext) => Promise<T>): Promise<T> {
  const browser = await launch();
  const timer = Promise.withResolvers<never>();
  const id = setTimeout(() => timer.reject(new Error('timeout')), TIMEOUT);
  try {
    const { context, tab } = await openTab(browser);
    tab.on('pageerror', timer.reject);
    return await Promise.race([steps(tab, context), timer.promise]);
  } finally {
    clearTimeout(id);
    await browser.close();
  }
}

async function measureFirst(library: string, rows: number, result: Result): Promise<void> {
  const address = `${server.origin}/${library}/index.html`;
  const [atLoad, afterPause]: [number[], number[]] = [[], []];
  for (let i = 0; i < STARTS; i++) {
    atLoad.push(
      await isolated(async (tab) => {
        await tab.goto(`${address}?${kind}=${rows}`);
        return tab.evaluate(() => page.atLoad!);
      }),
    );
    afterPause.push(
      await isolated(async (tab) => {
        await tab.goto(address);
        await tab.evaluate(([name, count]) => page.prepare(name, count), [kind as Kind, rows] as const);
        await tab.waitForTimeout(200);
        return tab.evaluate(() => page.mount());
      }),
    );
  }
  result['load ms'] = median(atLoad);
  result['first ms'] = median(afterPause);
}

async function measureRest(library: string, rows: number, result: Result): Promise<void> {
  await isolated(async (tab, context) => {
    const devtools = await context.newCDPSession(tab);
    await devtools.send('Performance.enable');
    /** Seconds the main thread has worked so far: script, layout, style and paint. */
    const busy = async (): Promise<number> => {
      const { metrics } = await devtools.send('Performance.getMetrics');
      return metrics.find(({ name }) => name === 'TaskDuration')!.value;
    };
    await tab.goto(`${server.origin}/${library}/index.html`);
    await connectMouse(tab);
    const start = [kind as Kind, rows] as const;
    await tab.evaluate(([name, count]) => page.prepare(name, count), start);
    await tab.waitForTimeout(200);
    await tab.evaluate(() => page.mount());
    const later: number[] = [];
    while (later.length < MOUNTS && later.reduce((sum, ms) => sum + ms, 0) < 1000) {
      await tab.evaluate(() => page.remove());
      await tab.waitForTimeout(20 + Math.random() * 16);
      later.push(await tab.evaluate(() => page.mount()));
    }
    result['next ms'] = median(later);
    await tab.waitForTimeout(300);
    if (option === 'screenshots') {
      mkdirSync(join(root, 'results'), { recursive: true });
      await tab.screenshot({ path: join(root, `results/${kind}-${rows}-${library}.png`) });
    }
    const during = async (action: 'pan' | 'stream'): Promise<void> => {
      const before = await busy();
      const { rate, steps: count } = await tab.evaluate((name) => page[name](), action);
      result[`${action} fps`] = rate;
      result[`${action} main ms`] = ((await busy()) - before) * (1000 / count);
    };
    await during('pan');
    const before = await busy();
    for (let i = 0; i < MOVES; i++) await tab.mouse.move(200 + i * 14, 150 + (i % 7) * 12);
    await tab.waitForTimeout(100);
    result['hover main ms'] = ((await busy()) - before) * (1000 / MOVES);
    // Streaming starts from a fresh chart that shows everything.
    await tab.evaluate(([name, count]) => {
      page.remove();
      page.prepare(name, count);
      return page.mount();
    }, start);
    await tab.waitForTimeout(300);
    await during('stream');
  });
}

/**
 * The first time something moves below the mouse, Chromium asks macOS for the pressed keys, which takes
 * 10 to 20 ms once per page. No library can help it, so it happens before anything is measured.
 */
async function connectMouse(tab: Page): Promise<void> {
  await tab.mouse.move(5, 5);
  await tab.evaluate(async () => {
    for (const space of ['1px', '']) {
      document.body.style.paddingTop = space;
      for (let frame = 0; frame < 2; frame++) await new Promise(requestAnimationFrame);
    }
  });
}

const results: Result[] = [];
for (const library of names.split(',')) {
  for (const rows of sizes.split(',').map(Number)) {
    const result: Result = {};
    try {
      await measureFirst(library, rows, result);
      if (option !== 'first') await measureRest(library, rows, result);
    } catch (error) {
      result['error'] = (error as Error).message.split('\n')[0]!.slice(0, 120);
    }
    const rounded = Object.entries(result).map(([name, value]) => [
      name,
      typeof value === 'number' ? Number(value.toFixed(value < 10 ? 2 : 0)) : value,
    ]);
    results.push({ library, rows, ...Object.fromEntries(rounded) });
    console.log(JSON.stringify(results.at(-1)));
  }
}
server.close();
mkdirSync(join(root, 'results'), { recursive: true });
writeFileSync(join(root, `results/${kind}-${Date.now()}.json`), JSON.stringify(results, null, 2));
