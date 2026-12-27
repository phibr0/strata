import { afterAll, expect, test } from 'vite-plus/test';
import { commands } from 'vite-plus/test/browser';
import { Table, type ChartRoot, type FrameSample } from '../src/entries/all.ts';
import { mount, nextFrame, sample } from './harness.ts';

/** Two seconds at 60 Hz, enough for a stable median. */
const FRAMES = 120;
const results: Record<string, number> = {};

const percentile = (values: readonly number[], fraction: number): number =>
  values.toSorted((a, b) => a - b)[Math.floor((values.length - 1) * fraction)]!;

function cloud(rows: number, random = Math.random): Table {
  const x = new Float32Array(rows);
  const y = new Float32Array(rows);
  for (let i = 0; i < rows; i++) {
    const [radius, angle] = [Math.sqrt(-2 * Math.log(1 - random())), 2 * Math.PI * random()];
    x[i] = radius * Math.cos(angle);
    y[i] = radius * Math.sin(angle);
  }
  return Table.create({ x, y });
}

function walk(rows: number): Table {
  let value = 0;
  return Table.create({
    x: Float64Array.from({ length: rows }, (_, i) => i),
    y: Float32Array.from({ length: rows }, () => (value += Math.random() - 0.5)),
  });
}

async function measure(name: string, chart: ChartRoot, step: (frame: number) => void): Promise<void> {
  const samples: FrameSample[] = [];
  await sample(chart, ({ marks }) => marks > 0);
  chart.addEventListener('chart-sample', ({ detail }) => samples.push(detail));
  for (let frame = 0; frame < FRAMES; frame++) {
    step(frame);
    await nextFrame();
  }
  await expect.poll(() => samples.length).toBeGreaterThan(FRAMES * 0.5);
  const settled = samples.slice(5);
  const intervals = settled.slice(1).map(({ time }, i) => time - settled[i]!.time);
  const gpu = settled.flatMap(({ gpu: time }) => (time === null ? [] : [time]));
  results[`${name}: worker`] = percentile(
    settled.map(({ cpu }) => cpu),
    0.5,
  );
  results[`${name}: gpu`] = percentile(gpu, 0.5);
  results[`${name}: frame interval`] = percentile(intervals, 0.5);
  // Without GPU timestamps the numbers above would silently mean nothing.
  expect(gpu.length).toBeGreaterThan(FRAMES * 0.4);
}

const SIZE = 'width: 1000px; height: 500px';
const chartWith = (kind: string, options = '') =>
  mount(
    `<chart-root><chart-axis side="bottom"></chart-axis><chart-axis side="left"></chart-axis>
    <chart-${kind}-series x="x" y="y" ${options}></chart-${kind}-series></chart-root>`,
    SIZE,
  );

/** Sweeps half the range back and forth, so every frame reduces a new window. */
const pan =
  (chart: ChartRoot, [start, end]: readonly [number, number]) =>
  (frame: number) => {
    const shift = (Math.sin(frame / 20) + 1) / 4;
    chart.view = [start + (end - start) * shift, start + (end - start) * (shift + 0.5)];
  };

test.each([1_000_000, 10_000_000])('panning a line over %i rows', async (rows) => {
  const chart = chartWith('line');
  chart.data = walk(rows);
  await measure(`pan line ${rows / 1e6}M`, chart, pan(chart, [0, rows]));
});

test.each([100_000, 1_000_000, 10_000_000])('panning a scatter of %i points', async (rows) => {
  const chart = chartWith('scatter', 'radius="1" ring="0"');
  chart.data = cloud(rows);
  await measure(`pan scatter ${rows / 1e6}M`, chart, pan(chart, [-4, 4]));
});

test('streaming into a full table of 10M rows', async () => {
  const chart = chartWith('line');
  const table = walk(10_000_000);
  chart.data = table;
  const y = Float32Array.from({ length: 2000 }, () => Math.random());
  await measure('stream 2,000 rows/frame into 10M', chart, () => {
    const [, end] = table.rows;
    table.append({ x: Float64Array.from(y, (_, i) => end + i), y });
  });
});

afterAll(() => commands.writeFile('.bench/gpu.json', JSON.stringify(results, null, 2)));
