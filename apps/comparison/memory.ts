import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, LIBRARIES, openTab, serve } from './browser.ts';
import type { Kind } from './library.ts';
import type { Page as ComparisonPage } from './page.ts';

/**
 * Measures how much more memory a page with one chart takes than an empty one,
 * once it has been panned and has come to rest. macOS only.
 * Usage: node memory.ts <line|scatter> <rows> <library,library>
 */
declare const page: ComparisonPage;

const [kind = 'line', rows = '1000000', names = LIBRARIES] = process.argv.slice(2);
/** The browser holds on to memory from its own start for a few seconds. */
const REST = 6000;
const TIMEOUT = 40_000;

const units: Record<string, number> = { KB: 2 ** 10, MB: 2 ** 20, GB: 2 ** 30 };

/** What the system charges a process for, which includes graphics memory. */
function footprint(id: number): number {
  const report = execFileSync('footprint', ['-p', String(id)], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const [, amount, unit] = /Footprint: ([\d.]+) (KB|MB|GB)/.exec(report)!;
  return Number(amount) * units[unit!]!;
}

interface Memory {
  readonly page: number;
  readonly graphics: number;
}

const server = await serve();

async function measure(library: string): Promise<Memory | string> {
  const browser = await launch();
  const { context, tab } = await openTab(browser);
  const steps = async (): Promise<Memory> => {
    await tab.goto(`${server.origin}/${library}/index.html`);
    if (library !== 'none') {
      await tab.evaluate(
        async ([name, count]) => {
          page.prepare(name, count);
          await page.mount();
          await page.pan();
        },
        [kind as Kind, Number(rows)] as const,
      );
    }
    const devtools = await context.newCDPSession(tab);
    await devtools.send('HeapProfiler.collectGarbage');
    await tab.waitForTimeout(REST);
    const system = await browser.newBrowserCDPSession();
    const { processInfo } = await system.send('SystemInfo.getProcessInfo');
    const total = (type: string): number =>
      processInfo.filter((process) => process.type === type).reduce((sum, { id }) => sum + footprint(id), 0);
    return { page: total('renderer'), graphics: total('GPU') };
  };
  const timer = Promise.withResolvers<never>();
  const id = setTimeout(() => timer.reject(new Error('timeout')), TIMEOUT);
  try {
    return await Promise.race([steps(), timer.promise]);
  } catch (error) {
    return (error as Error).message.split('\n')[0]!.slice(0, 120);
  } finally {
    clearTimeout(id);
    await browser.close();
  }
}

const empty = await measure('none');
if (typeof empty === 'string') throw new Error(empty);
const megabytes = (bytes: number): number => Math.round(bytes / 1e6);
const results = [];
// Memory does not depend on how busy the computer is, so a few can run at once.
for (const group of Object.values(Object.groupBy(names.split(','), (_, i) => String(Math.floor(i / 3))))) {
  results.push(
    ...(await Promise.all(
      group!.map(async (library) => {
        const memory = await measure(library);
        if (typeof memory === 'string') return { library, error: memory };
        const [own, graphics] = [memory.page - empty.page, memory.graphics - empty.graphics];
        return {
          library,
          'page MB': megabytes(own),
          'graphics MB': megabytes(graphics),
          'total MB': megabytes(own + graphics),
        };
      }),
    )),
  );
}
server.close();
console.table(results);
mkdirSync(join(import.meta.dirname, 'results'), { recursive: true });
writeFileSync(
  join(import.meta.dirname, `results/memory-${kind}-${Date.now()}.json`),
  JSON.stringify(results, null, 2),
);
