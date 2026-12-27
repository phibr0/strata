/**
 * Builds small pages and fails when a visitor would download more than agreed.
 * Every import is measured as what it adds to a plain line chart.
 */
import { globSync } from 'node:fs';
import { basename, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build, type Rolldown } from 'vite-plus';
import { minifyEmbedded } from './minify.ts';

/** In bytes after gzip. If something no longer fits, make it smaller before raising its limit. */
const LIMITS: Readonly<Record<string, number>> = { page: 37_500, wasm: 4_500, import: 2_500 };

const ENTRIES = join(import.meta.dirname, '../packages/core/src/entries');
const PAGE = ['index', 'line', 'axis', 'tooltip', 'zoom'];
/** What a page calls from an import. No chart works without a table. */
const USED: Readonly<Record<string, string>> = { index: 'Table', export: 'exportImage' };
/** Not for pages, or everything at once. */
const SKIPPED = ['all', 'data', 'ssr'];

interface Size {
  readonly total: number;
  readonly wasm: number;
}

async function measure(entries: readonly string[]): Promise<Size> {
  const imports = entries.map((name) => `import '${join(ENTRIES, `${name}.ts`)}';`);
  // Functions that nobody uses would be left out.
  const used = entries.map(
    (name) =>
      USED[name] &&
      `import { ${USED[name]} } from '${join(ENTRIES, `${name}.ts`)}'; self.${name} = ${USED[name]};`,
  );
  const code = [...imports, ...used.filter(Boolean)].join('\n');
  const { output } = (await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      minifyEmbedded(),
      {
        name: 'page',
        resolveId: (id) => (id === 'virtual:page' ? id : null),
        load: (id) => (id === 'virtual:page' ? code : null),
      },
    ],
    worker: { format: 'es', plugins: () => [minifyEmbedded()] },
    build: {
      target: 'esnext',
      write: false,
      modulePreload: false,
      rolldownOptions: { input: 'virtual:page' },
    },
  })) as Rolldown.RolldownOutput;
  const sizes = output.map((file) => {
    const { length } = gzipSync(file.type === 'chunk' ? file.code : file.source, { level: 9 });
    return [file.fileName, length] as const;
  });
  const sum = (files: typeof sizes): number => files.reduce((total, [, size]) => total + size, 0);
  return { total: sum(sizes), wasm: sum(sizes.filter(([name]) => name.endsWith('.wasm'))) };
}

const imports = globSync(join(ENTRIES, '*.ts'))
  .map((path) => basename(path, '.ts'))
  .filter((name) => !PAGE.includes(name) && !SKIPPED.includes(name));

const [page, everything, ...pages] = await Promise.all([
  measure(PAGE),
  measure(['all']),
  ...imports.map((name) => measure([...PAGE, name])),
]);

const results: [string, number, number][] = [
  ['line chart with axes, tooltip and zoom', page.total, LIMITS['page']!],
  ['its WASM', page.wasm, LIMITS['wasm']!],
  ...imports.map((name, i): [string, number, number] => [
    `+ ${name}`,
    pages[i]!.total - page.total,
    LIMITS['import']!,
  ]),
];
for (const [name, size, limit] of results) {
  const mark = size > limit ? '✗' : ' ';
  console.log(
    `${mark} ${name.padEnd(42)} ${size.toLocaleString().padStart(7)} of ${limit.toLocaleString()} B`,
  );
}
console.log(`  ${'everything'.padEnd(42)} ${everything.total.toLocaleString().padStart(7)} B`);
if (results.some(([, size, limit]) => size > limit)) process.exitCode = 1;
