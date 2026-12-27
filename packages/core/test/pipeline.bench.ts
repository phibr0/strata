import { load } from '@strata/wasm';
import { describe, test } from 'vite-plus/test';
import { pick } from '../src/chart/active.ts';
import { resolveModel } from '../src/chart/model.ts';
import { Table } from '../src/data/table.ts';
import type { ChartFrame } from '../src/elements/part.ts';
import { Locale } from '../src/locale/locale.ts';
import { bucketsOf, WindowReducer } from '../src/render/window.ts';
import { line } from '../src/series/line/spec.ts';
import { drawn, mount } from './harness.ts';

const locale = Locale.of('en-US', 'UTC');
const ROWS = 1_000_000;
const x = Float64Array.from({ length: ROWS }, (_, i) => 1.79e12 + i * 1000);
const y = Float32Array.from({ length: ROWS }, (_, i) => Math.sin(i / 5000) * 100 + (i % 97));
const table = Table.create({ x, y });
const [xColumn, yColumn] = [table.column('x'), table.column('y')];
const model = resolveModel([{ spec: line, table, x: 'x', columns: ['y'], label: 'y' }], {
  view: null,
  follow: null,
  locale,
})!;
const plot = { x: model.x.domain, values: [model.values[0]!.domain], length: 1000, height: 400 };

describe('wasm', async () => {
  const reducer = new WindowReducer(await load());
  const request = {
    x: xColumn,
    low: yColumn,
    high: yColumn,
    tile: { ...bucketsOf(table.rows, table.rows, 2000), from: 0, until: ROWS },
    step: 1000,
    frame: { x: model.x.domain, y: model.values[0]!.domain },
  };
  test('reduce', async ({ bench }) => {
    await bench('copy and reduce 1M rows to a line', () => void reducer.reduce('line', request)).run();
    await bench('copy and reduce 1M rows to bars', () => void reducer.reduce('bar', request)).run();
  });
});

test('data', async ({ bench }) => {
  const batch = { x: x.subarray(0, 1000), y: y.subarray(0, 1000) };
  await bench('append 1,000 rows', () => table.append(batch)).run();
  await bench('extent of 1M rows', () => void yColumn.extent(table.rows)).run();
  // One lookup is faster than the browser's timer can resolve.
  await bench('1,000 hover lookups in 1M rows', () => {
    for (let left = 0; left < 1000; left++) pick(model, plot, left, 200, () => null);
  }).run();
});

test('dom', async ({ bench }) => {
  const chart = mount(`<chart-root>
    <chart-axis side="bottom"></chart-axis><chart-axis side="left" grid></chart-axis>
    <chart-line-series x="x" y="y"></chart-line-series></chart-root>`);
  chart.data = Table.create({ x: [0, 1, 2], y: [0, 5, 10] });
  await drawn(chart);
  const axes = [...chart.querySelectorAll('chart-axis')];
  let shift = 0;
  await bench('update both axes and lay out', () => {
    shift = (shift + 0.01) % 1;
    const frame = {
      model,
      locale,
      x: [plot.x[0] + shift, plot.x[1]],
      values: plot.values,
      horizontal: false,
      width: 400,
      height: 300,
      active: [],
    };
    for (const axis of axes) axis.render(frame as unknown as ChartFrame);
    chart.getBoundingClientRect();
  }).run();
});
