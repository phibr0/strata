import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { build } from 'vite-plus';
import { minifyEmbedded } from '../../tools/minify.ts';

/** Builds one page per library, so each holds only that library, and reports what a visitor downloads. */
const root = import.meta.dirname;
export const libraries = readdirSync(join(root, 'libraries')).map((file) => file.replace(/\.ts$/, ''));

export interface Size {
  readonly raw: number;
  readonly gzip: number;
  readonly brotli: number;
}

const sum = (sizes: readonly Size[]): Size => ({
  raw: sizes.reduce((total, { raw }) => total + raw, 0),
  gzip: sizes.reduce((total, { gzip }) => total + gzip, 0),
  brotli: sizes.reduce((total, { brotli }) => total + brotli, 0),
});

async function measure(library: string): Promise<[string, Record<string, Size>]> {
  const outDir = join(root, 'dist', library);
  await build({
    root,
    configFile: false,
    logLevel: 'warn',
    base: './',
    plugins: [minifyEmbedded()],
    resolve: { alias: { 'virtual:library': join(root, 'libraries', `${library}.ts`) } },
    worker: { format: 'es', plugins: () => [minifyEmbedded()] },
    build: { target: 'esnext', outDir, emptyOutDir: true, reportCompressedSize: false },
  });
  const assets = readdirSync(join(outDir, 'assets')).map((name): [string, Size] => {
    const bytes = readFileSync(join(outDir, 'assets', name));
    const size = {
      raw: bytes.length,
      gzip: gzipSync(bytes, { level: 9 }).length,
      brotli: brotliCompressSync(bytes).length,
    };
    return [name, size];
  });
  return [library, { ...Object.fromEntries(assets), total: sum(assets.map(([, size]) => size)) }];
}

const sizes = Object.fromEntries(await Promise.all(libraries.map(measure)));
mkdirSync(join(root, 'results'), { recursive: true });
writeFileSync(join(root, 'results/sizes.json'), JSON.stringify(sizes, null, 2));
const page = sizes['none']!['total']!;
console.table(
  Object.fromEntries(
    Object.entries(sizes)
      .filter(([library]) => library !== 'none')
      .map(([library, { total }]) => [
        library,
        Object.fromEntries(
          Object.entries(total!).map(([format, bytes]) => [
            `${format} kB`,
            Number(((bytes - page[format as keyof Size]) / 1000).toFixed(1)),
          ]),
        ),
      ]),
  ),
);
