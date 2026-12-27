/**
 * Compares the latest benchmark medians with a saved baseline.
 *
 *   node tools/compare-benchmarks.ts --save    remember the current results
 *   node tools/compare-benchmarks.ts           fail when something got slower
 *
 * Baselines only mean something on the machine that recorded them, so CI
 * measures both revisions in the same job.
 */
import { globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, relative } from 'node:path';

const BASELINE = '.bench/baseline.json';

/** Slowdowns below this ratio, or this many milliseconds, count as noise. */
const RATIO = 1.25;
const MINIMUM_MS = 0.05;

type Results = Record<string, number>;

const read = (path: string): any => JSON.parse(readFileSync(path, 'utf8'));

function rust(): Results {
  const files = globSync('target/criterion/**/new/estimates.json');
  return Object.fromEntries(
    files.map((path) => {
      const name = relative('target/criterion', dirname(dirname(path)));
      return [`rust: ${name}`, read(path).median.point_estimate / 1e6];
    }),
  );
}

function javascript(): Results {
  const tests = globSync('.bench/js.json').flatMap((path) => read(path).testResults);
  const tasks = tests
    .flatMap(({ assertionResults }) => assertionResults)
    .flatMap(({ benchmarks }) => benchmarks ?? [])
    .flatMap(({ tasks }) => tasks);
  return Object.fromEntries(tasks.map(({ name, latency }) => [`js: ${name}`, latency.p50]));
}

function gpu(): Results {
  const [path] = globSync('.bench/gpu.json');
  const entries = Object.entries<number>(path ? read(path) : {});
  return Object.fromEntries(entries.map(([name, value]) => [`gpu: ${name}`, value]));
}

const current: Results = { ...rust(), ...javascript(), ...gpu() };
if (Object.keys(current).length === 0) throw new Error('No results found. Run "vp run bench" first.');

if (process.argv.includes('--save')) {
  mkdirSync(dirname(BASELINE), { recursive: true });
  writeFileSync(BASELINE, JSON.stringify(current, null, 2));
  console.log(`Saved ${Object.keys(current).length} results to ${basename(BASELINE)}`);
} else {
  const baseline: Results = read(BASELINE);
  const slower = Object.entries(current).filter(([name, value]) => {
    const before = baseline[name];
    const regressed = before !== undefined && value > before * RATIO && value - before > MINIMUM_MS;
    const change = before === undefined ? 'new' : `${((value / before - 1) * 100).toFixed(0)}%`;
    console.log(`${regressed ? '✗' : ' '} ${name.padEnd(56)} ${value.toFixed(3).padStart(9)} ms  ${change}`);
    return regressed;
  });
  // A benchmark that vanished would otherwise look like a pass.
  const missing = Object.keys(baseline).filter((name) => !(name in current));
  for (const name of missing) console.log(`? ${name} has a baseline but no current result`);
  if (slower.length > 0 || missing.length > 0) process.exitCode = 1;
}
