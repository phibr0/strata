import { load } from '@strata/wasm';
import { describe, expect, test } from 'vite-plus/test';
import { Table } from '../src/entries/all.ts';
import { bugs } from './bugs.ts';
import { drawn, emulate, mount, nextFrame, Pixels, sample } from './harness.ts';
import { bucketsOf, tilesOf, WindowReducer } from '../src/render/window.ts';

const five = () => Table.create({ x: [0, 1, 2, 3, 4], y: [0, 5, 10, 5, 0] });

test('the page is cross-origin isolated and WebGPU works', async () => {
  expect(crossOriginIsolated).toBe(true);
  expect(await navigator.gpu.requestAdapter()).not.toBeNull();
});

describe('marks land where the data says', () => {
  test('bars grow from the baseline to their value', async () => {
    const chart = mount('<chart-root><chart-bar-series x="x" y="y"></chart-bar-series></chart-root>');
    chart.data = five();
    const pixels = await drawn(chart);
    const heights = [0, 1, 2, 3, 4].map((i) => pixels.painted((i + 0.5) / 5).length / pixels.height);
    expect(heights.map((height) => Math.round(height * 20) / 20)).toEqual([0, 0.5, 1, 0.5, 0]);
    expect(pixels.alpha(0.2, 0.9)).toBe(0);
  });

  test('negative bars hang below zero', async () => {
    const chart = mount('<chart-root><chart-bar-series x="x" y="y"></chart-bar-series></chart-root>');
    chart.data = Table.create({ x: [0, 1], y: [10, -10] });
    const pixels = await drawn(chart);
    expect([pixels.alpha(0.25, 0.25), pixels.alpha(0.25, 0.75)]).toEqual([255, 0]);
    expect([pixels.alpha(0.75, 0.25), pixels.alpha(0.75, 0.75)]).toEqual([0, 255]);
  });

  test('patterns alternate inside a bar and keep its outline', bugs.paleColors, async () => {
    const chart = mount(`<chart-root><chart-bar-series x="x" y="y" pattern="stripes"
      style="color: rgb(200 0 0)"></chart-bar-series></chart-root>`);
    chart.data = Table.create({ x: [0], y: [10] });
    const greens = (pixels: Pixels, x: number) =>
      Array.from({ length: 60 }, (_, i) => pixels.color(x, 0.4 + i / pixels.height)[1]!);
    const [middle, edge] = [0.5, (pixels: Pixels) => 0.5 - 11.5 / pixels.width];

    const striped = await drawn(chart);
    const inside = greens(striped, middle);
    expect(Math.min(...inside)).toBeLessThan(60);
    expect(Math.max(...inside)).toBeGreaterThan(150);
    expect(Math.max(...greens(striped, edge(striped)))).toBeLessThan(60);

    chart.querySelector('chart-bar-series')!.pattern = '';
    await expect.poll(async () => Math.max(...greens(await drawn(chart), middle))).toBeLessThan(10);
  });

  test('a line passes through its points', async () => {
    const chart = mount('<chart-root><chart-line-series x="x" y="y"></chart-line-series></chart-root>');
    chart.data = five();
    const pixels = await drawn(chart);
    for (const [x, y] of [
      [0.125, 0.75],
      [0.25, 0.5],
      [0.75, 0.5],
    ] as const) {
      const rows = pixels.painted(x);
      expect(rows.length).toBeGreaterThan(1);
      expect(rows.reduce((a, b) => a + b) / rows.length).toBeCloseTo(y, 1);
    }
  });

  test('missing values break the line', async () => {
    const chart = mount('<chart-root><chart-line-series x="x" y="y"></chart-line-series></chart-root>');
    chart.data = Table.create({ x: [0, 1, 2, 3, 4], y: [1, 2, Number.NaN, 2, 1] });
    const pixels = await drawn(chart);
    expect(pixels.painted(0.5)).toEqual([]);
    expect(pixels.painted(0.1)).not.toEqual([]);
  });

  test('scatter draws one dot per row', async () => {
    const chart = mount(
      '<chart-root><chart-scatter-series x="x" y="y" radius="6"></chart-scatter-series></chart-root>',
    );
    chart.data = Table.create({ x: [0, 1, 2], y: [0, 5, 10] });
    const pixels = await drawn(chart);
    expect(pixels.alpha(0.5, 0.5)).toBe(255);
    expect(pixels.alpha(0.5, 0.25)).toBe(0);
    const area = pixels.coverage * pixels.width * pixels.height;
    expect(area).toBeGreaterThan(Math.PI * 36);
    expect(area).toBeLessThan(Math.PI * 36 * 3);
  });
});

test('a single spike survives a million rows', async () => {
  const rows = 1_000_000;
  const y = new Float32Array(rows);
  y[300_000] = 100;
  const chart = mount('<chart-root><chart-line-series x="x" y="y"></chart-line-series></chart-root>');
  chart.data = Table.create({ x: Float64Array.from({ length: rows }, (_, i) => i), y });
  const pixels = await drawn(chart);
  expect(pixels.painted(0.3).length / pixels.height).toBeGreaterThan(0.9);
  expect((await sample(chart)).marks).toBeLessThan(5000);
});

test('a spike also survives above the raw row limit, where summaries take over', async () => {
  const rows = 3_000_000;
  const y = new Float32Array(rows);
  y[900_000] = 100;
  const chart = mount('<chart-root><chart-line-series x="x" y="y"></chart-line-series></chart-root>');
  chart.data = Table.create({ x: Float64Array.from({ length: rows }, (_, i) => i), y });
  const pixels = await drawn(chart);
  expect(pixels.painted(0.3).length / pixels.height).toBeGreaterThan(0.9);
});

test('a plot without height draws nothing, and draws once it has some', async () => {
  const chart = mount('<chart-root><chart-bar-series x="x" y="y"></chart-bar-series></chart-root>');
  const errors: string[] = [];
  chart.addEventListener('chart-error', ({ detail }) => errors.push(detail));
  chart.data = Table.create({ x: [0, 1], y: [1, 1] });
  await drawn(chart);
  chart.parentElement!.style.height = '0';
  for (let i = 0; i < 5; i++) await nextFrame();
  chart.parentElement!.style.height = '200px';
  expect((await drawn(chart)).alpha(0.25, 0.5)).toBe(255);
  expect(errors).toEqual([]);
});

test('appending from a table redraws and slides old rows out', async () => {
  const chart = mount('<chart-root><chart-bar-series x="x" y="y"></chart-bar-series></chart-root>');
  const table = Table.create({ x: [0, 1, 2, 3], y: [10, 0, 0, 0] });
  chart.data = table;
  expect((await drawn(chart)).alpha(0.125, 0.5)).toBe(255);
  table.append({ x: [4], y: [10] });
  await expect.poll(async () => (await Pixels.read(chart)).alpha(0.875, 0.5)).toBe(255);
  expect((await Pixels.read(chart)).alpha(0.125, 0.5)).toBe(0);
  expect(chart.domain).toEqual([0.5, 4.5]);
});

test("appending to a series' own table redraws too", async () => {
  const chart = mount('<chart-root><chart-line-series x="x" y="y"></chart-line-series></chart-root>');
  const own = Table.create({ x: [0, 1], y: [0, 1] }, { capacity: 10 });
  chart.series[0]!.data = own;
  await drawn(chart);
  own.append({ x: [2, 3], y: [2, 3] });
  await expect.poll(() => chart.fullDomain).toEqual([0, 3]);
});

test('a chart off screen updates about once a second, and at once when it returns', async () => {
  const chart = mount('<chart-root><chart-line-series x="x" y="y"></chart-line-series></chart-root>');
  const table = Table.create({ x: [0, 1], y: [0, 1] }, { capacity: 1000 });
  chart.data = table;
  await drawn(chart);
  let frames = 0;
  chart.addEventListener('chart-sample', () => frames++);
  const stream = async (count: number) => {
    for (let i = 0; i < count; i++) {
      table.append({ x: [table.rows[1]], y: [i % 5] });
      await nextFrame();
    }
  };
  await stream(60);
  expect(frames).toBeGreaterThan(10);

  const host = chart.parentElement!;
  host.style.cssText += '; position: absolute; top: 5000px';
  await stream(5);
  frames = 0;
  const start = performance.now();
  await stream(60);
  // Without a graphics card, 60 frames can take several seconds.
  expect(frames).toBeLessThan((performance.now() - start) / 1000 + 2);

  host.style.top = '0';
  await expect.poll(() => chart.fullDomain![1], { timeout: 500 }).toBe(table.rows[1] - 1);
});

test('swapping a bar series for a line morphs through intermediate shapes', async () => {
  const chart = mount('<chart-root><chart-bar-series x="x" y="y"></chart-bar-series></chart-root>');
  chart.data = five();
  const bars = (await drawn(chart)).coverage;
  chart.querySelector('chart-bar-series')!.remove();
  chart.insertAdjacentHTML('beforeend', '<chart-line-series x="x" y="y"></chart-line-series>');
  await sample(chart);
  const seen: number[] = [];
  // A morph takes 450 ms, in however many frames.
  for (const end = performance.now() + 450; performance.now() < end;)
    seen.push((await Pixels.read(chart)).coverage);
  const line = (await drawn(chart)).coverage;
  expect(line).toBeLessThan(bars);
  expect(seen.some((coverage) => coverage > line * 1.05 && coverage < bars * 0.95)).toBe(true);
});

test('reduced motion switches chart types without a morph', async () => {
  await emulate('reducedMotion', 'reduce');
  const chart = mount('<chart-root><chart-bar-series x="x" y="y"></chart-bar-series></chart-root>');
  chart.data = five();
  await drawn(chart);
  let frames = 0;
  chart.addEventListener('chart-sample', () => frames++);
  chart.querySelector('chart-bar-series')!.remove();
  chart.insertAdjacentHTML('beforeend', '<chart-line-series x="x" y="y"></chart-line-series>');
  const first = (await drawn(chart)).coverage;
  // A morph would redraw for 450 ms.
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(frames).toBeLessThanOrEqual(3);
  expect((await Pixels.read(chart)).coverage).toBe(first);
});

test('a chart keeps working after moving in the document', async () => {
  const chart = mount('<chart-root><chart-bar-series x="x" y="y"></chart-bar-series></chart-root>');
  chart.data = five();
  const before = (await drawn(chart)).coverage;
  chart.parentElement!.append(chart);
  await nextFrame();
  expect((await drawn(chart)).coverage).toBeCloseTo(before, 2);
});

test('charts that change together are drawn together', async () => {
  const chart = '<chart-root profile><chart-line-series x="x" y="y"></chart-line-series></chart-root>';
  const charts = [mount(chart), mount(chart), mount(chart)];
  const table = Table.create({ x: [0, 1], y: [0, 1] }, { capacity: 100 });
  for (const each of charts) each.data = table;
  await Promise.all(charts.map(drawn));
  const times = charts.map(() => [] as number[]);
  charts.forEach((each, i) =>
    each.addEventListener('chart-sample', ({ detail }) => times[i]!.push(detail.time)),
  );
  for (let x = 2; x < 12; x++) {
    table.append({ x: [x], y: [x] });
    await nextFrame();
  }
  await expect.poll(() => times[0]!.length).toBeGreaterThan(5);
  // One submission stamps all its charts with the same time.
  const [first, ...others] = times.map((each) => each.slice(0, 5));
  for (const other of others) expect(other).toEqual(first);
});

test('many charts share one worker', async () => {
  const charts = Array.from({ length: 12 }, () =>
    mount(
      '<chart-root><chart-bar-series x="x" y="y"></chart-bar-series></chart-root>',
      'width: 100px; height: 60px',
    ),
  );
  for (const chart of charts) chart.data = five();
  for (const chart of charts) expect((await drawn(chart)).coverage).toBeGreaterThan(0.1);
  expect(
    performance.getEntriesByType('resource').filter(({ name }) => name.includes('engine.worker')).length,
  ).toBeLessThanOrEqual(1);
});

test('a line keeps its peaks where tiles meet, wherever the view starts', async () => {
  // Every bucket has one peak, up and down in turns. Everything else is flat.
  const [size, rows] = [16, 16 * 1000];
  const table = Table.create({
    x: Float64Array.from({ length: rows }, (_, i) => i),
    y: Float32Array.from({ length: rows }, (_, i) =>
      i % size === (i >> 4) % 7 ? ((i >> 4) % 2 ? -1 : 1) : 0,
    ),
  });
  const reducer = new WindowReducer(await load());
  const [x, y] = [table.column('x'), table.column('y')];
  const heightsOf = (from: number, to: number): number[] => {
    const buckets = bucketsOf(table.rows, [from, to], (to - from) / size);
    expect(buckets.size).toBe(size);
    return tilesOf(buckets, table.rows).flatMap((tile) => {
      const frame = { x: [0, 1], y: [0, 1] } as const;
      const marks = reducer.reduce('line', { x, low: y, high: y, tile, step: 1, frame });
      return [...marks].filter((_, i) => i % 2);
    });
  };
  const all = heightsOf(0, rows);
  const sides = all.slice(1, -1);
  expect(sides.every((height, i) => i === 0 || height * sides[i - 1]! <= 0)).toBe(true);
  expect(sides.filter((height) => height === 0).length).toBeLessThanOrEqual(8);
  // Tiles lie at fixed rows, so a part of the data gets the same marks.
  const part = heightsOf(5000, 9000);
  const first = all.findIndex((_, i) => part.every((height, k) => height === all[i + k]));
  expect(first).toBeGreaterThan(0);
});
