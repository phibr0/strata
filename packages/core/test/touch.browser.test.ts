import { describe, expect, onTestFinished, test } from 'vite-plus/test';
import { cdp, commands, server } from 'vite-plus/test/browser';
import { Table, type ChartRoot } from '../src/entries/all.ts';
import { drawn, locate, mount, nextFrame } from './harness.ts';

const send = (method: string, params: object): Promise<unknown> =>
  (cdp() as unknown as { send(method: string, params: object): Promise<unknown> }).send(method, params);

const touch = (type: string, points: readonly { x: number; y: number }[], timestamp = Date.now() / 1000) =>
  send('Input.dispatchTouchEvent', {
    type,
    timestamp,
    touchPoints: points.map((point, id) => ({ ...point, id })),
  });

const point = (chart: ChartRoot, x: number) => {
  const at = locate(chart, x);
  return commands.mouse('move', at.x, at.y);
};

async function chartToTouch(): Promise<ChartRoot> {
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
  onTestFinished(async () => {
    await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  });
  const chart = mount(`<chart-root><chart-line-series x="x" y="y"></chart-line-series>
    <chart-tooltip></chart-tooltip><chart-zoom></chart-zoom></chart-root>`);
  const x = Array.from({ length: 1001 }, (_, i) => i);
  chart.data = Table.create({ x, y: x.map((i) => Math.sin(i / 50)) });
  await drawn(chart);
  return chart;
}

// Only Chromium can be told to act as if it was touched.
describe.runIf(server.browser === 'chromium')('touch', () => {
  test('a tap shows the data under the finger', async () => {
    const chart = await chartToTouch();
    await touch('touchStart', [locate(chart, 0.25)]);
    await touch('touchEnd', []);
    await expect.poll(() => chart.active[0]?.x).toBeCloseTo(250, -1);
  });

  test('two fingers zoom around the point between them', async () => {
    const chart = await chartToTouch();
    await touch('touchStart', [locate(chart, 0.4), locate(chart, 0.6)]);
    for (const spread of [0.12, 0.16, 0.2]) {
      await touch('touchMove', [locate(chart, 0.5 - spread), locate(chart, 0.5 + spread)]);
      await nextFrame();
    }
    await touch('touchEnd', []);
    const [start, end] = chart.view!;
    expect(end - start).toBeCloseTo(500, -2);
    expect((start + end) / 2).toBeCloseTo(500, -2);
  });

  test('a flick keeps moving after the finger is gone', async () => {
    const chart = await chartToTouch();
    chart.view = [400, 500];
    await drawn(chart);
    // Timestamps keep the finger equally fast on slow machines.
    const start = Date.now() / 1000;
    await touch('touchStart', [locate(chart, 0.7)], start);
    for (const step of [1, 2, 3, 4, 5]) {
      await touch('touchMove', [locate(chart, 0.7 - step / 10)], start + step / 60);
    }
    await touch('touchEnd', [], start + 5 / 60);
    // The finger itself moves half a plot, which is 50 of the 100 units in view.
    await expect.poll(() => chart.view![0]).toBeGreaterThan(455);
  });
});

describe('scrolling sideways', () => {
  test('pans by exactly that distance, also between single rows of ten million', async () => {
    const rows = 10_000_000;
    const chart = mount(`<chart-root><chart-line-series x="x" y="y"></chart-line-series>
      <chart-zoom></chart-zoom></chart-root>`);
    const x = Float64Array.from({ length: rows }, (_, i) => i);
    chart.data = Table.create({ x, y: Float32Array.from(x, (i) => i % 7) });
    // Twenty rows across the plot would need a scroll container 200 million pixels wide.
    for (const start of [0, 5_000_000, rows - 60]) {
      chart.view = [start, start + 20];
      await drawn(chart);
      await point(chart, 0.7);
      await commands.mouse('wheel', 200, 0);
      await expect.poll(() => chart.view![0] - start).toBeCloseTo((200 / chart.plot.clientWidth) * 20, 0);
      expect(chart.view[1] - chart.view[0]).toBeCloseTo(20, 6);
    }
  });

  test('leaves a view set by a script alone', async () => {
    const chart = mount(`<chart-root><chart-line-series x="x" y="y"></chart-line-series>
      <chart-zoom></chart-zoom></chart-root>`);
    const x = Array.from({ length: 1000 }, (_, i) => i);
    chart.data = Table.create({ x, y: x });
    await drawn(chart);
    const views: unknown[] = [];
    chart.addEventListener('chart-view', ({ detail }) => views.push(detail));
    for (const view of [[100, 200.3], [700.7, 703], null, [500, 900]] as const) {
      chart.view = view;
      for (let i = 0; i < 4; i++) await nextFrame();
      expect(chart.view).toBe(view);
    }
    expect(views).toHaveLength(4);
  });
});

test('hover finds the data under the pointer in a scaled chart', async () => {
  const chart = mount('<chart-root><chart-line-series x="x" y="y"></chart-line-series></chart-root>');
  chart.parentElement!.style.scale = '0.5';
  const x = Array.from({ length: 101 }, (_, i) => i);
  chart.data = Table.create({ x, y: x });
  await drawn(chart);
  await point(chart, 0.8);
  await expect.poll(() => chart.active[0]?.x).toBe(80);
});
