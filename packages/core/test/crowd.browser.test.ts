import { describe, expect, test } from 'vite-plus/test';
import { Table, type ChartRoot } from '../src/entries/all.ts';
import { drawn, mount, Pixels } from './harness.ts';

const SIZE = [400, 300] as const;
const SCATTER = '<chart-scatter-series x="x" y="y" style="color: rgb(0 0 200)"></chart-scatter-series>';

function random(seed = 1): () => number {
  let state = seed;
  return () => (state = (state * 48_271) % 2_147_483_647) / 2_147_483_647;
}

/** Evenly spread dots, with two in the corners so the axes always end there. */
function spread(rows: number): { x: Float32Array; y: Float32Array } {
  const next = random();
  const [x, y] = [new Float32Array(rows), new Float32Array(rows)];
  for (let i = 0; i < rows; i++) [x[i], y[i]] = [next(), next()];
  [x[0], y[0], x[1], y[1]] = [0, 0, 1, 1];
  return { x, y };
}

async function show(data: Table, content = SCATTER, attributes = ''): Promise<[ChartRoot, Pixels]> {
  const chart = mount(
    `<chart-root ${attributes}><chart-axis side="left" min="0" max="1" hidden></chart-axis>${content}</chart-root>`,
  );
  chart.data = data;
  return [chart, await drawn(chart)];
}

function difference(a: Pixels, b: Pixels): { mean: number; most: number } {
  let [sum, most] = [0, 0];
  for (let row = 0; row < a.height; row++) {
    for (let column = 0; column < a.width; column++) {
      const [x, y] = [column / (a.width - 1), row / (a.height - 1)];
      const distance = Math.abs(a.alpha(x, y) - b.alpha(x, y));
      sum += distance;
      most = Math.max(most, distance);
    }
  }
  return { mean: sum / (a.width * a.height), most };
}

const rowsFor = (layers: number, radius = 4) =>
  Math.round((layers * SIZE[0] * SIZE[1]) / (Math.PI * radius ** 2));

describe('scatter with many dots', () => {
  test('looks the same right before and right after it turns into a density', async () => {
    const { x, y } = spread(rowsFor(2.02));
    const before = rowsFor(1.98);
    const [, single] = await show(Table.create({ x: x.subarray(0, before), y: y.subarray(0, before) }));
    const [, density] = await show(Table.create({ x, y }));
    expect(single.coverage).toBeGreaterThan(0.8);
    expect(difference(single, density).mean).toBeLessThan(10);
  });

  test('outlines fade as dots start to overlap', async () => {
    /** Share of the plot that shows an outline, which has the color of the surface. */
    const outlined = async (layers: number): Promise<number> => {
      const [, pixels] = await show(Table.create(spread(rowsFor(layers))));
      let count = 0;
      for (let y = 0; y < 1; y += 0.01) {
        for (let x = 0; x < 1; x += 0.01) {
          const [red, , , alpha] = pixels.color(x, y);
          if (alpha === 255 && red! > 130) count++;
        }
      }
      return count / 10_000;
    };
    const [calm, busy, crowded] = [await outlined(0.4), await outlined(1.2), await outlined(1.95)];
    expect(calm).toBeGreaterThan(0.03);
    expect(busy).toBeGreaterThan(0.01);
    expect(crowded).toBeLessThan(0.002);
  });

  test('draws ordinary dots once few of a million are in view', async () => {
    const { x, y } = spread(1_000_000);
    const [chart] = await show(Table.create({ x, y }));
    chart.view = [0.5, 0.50002];
    const zoomed = await drawn(chart);
    const near = [...x.keys()].filter((row) => Math.abs(x[row]! - 0.50001) < 0.00002);
    expect(near.length).toBeGreaterThan(10);
    const [few] = await show(Table.create({ x: near.map((row) => x[row]!), y: near.map((row) => y[row]!) }));
    few.view = [0.5, 0.50002];
    const plain = await drawn(few);
    expect(plain.coverage).toBeGreaterThan(0.002);
    expect(difference(zoomed, plain).most).toBeLessThan(3);
  });

  test('keeps the order of overlapping dots from frame to frame', async () => {
    const [chart, first] = await show(Table.create(spread(rowsFor(1))));
    for (let i = 0; i < 5; i++) {
      chart.invalidate();
      expect(difference(first, await drawn(chart)).most).toBe(0);
    }
  });

  test('crowded places are stronger than sparse ones, and a lone dot stays visible', async () => {
    const { x, y } = spread(200_000);
    for (let i = 2; i < x.length; i++) [x[i], y[i]] = [x[i]! * 0.4, i % 100 ? y[i]! * 0.4 : y[i]!];
    [x[2], y[2]] = [0.8, 0.5];
    const [, pixels] = await show(Table.create({ x, y }));
    const [crowded, sparse] = [pixels.alpha(0.2, 0.8), pixels.alpha(0.2, 0.3)];
    expect(crowded).toBeGreaterThan(sparse + 40);
    expect(sparse).toBeGreaterThan(80);
    expect(pixels.alpha(0.8, 0.5)).toBeGreaterThan(80);
    expect(pixels.alpha(0.6, 0.5)).toBe(0);
  });

  test.each([
    ['horizontal', 'horizontal', 4, [0.2, 0.8]],
    ['a large radius', '', 30, [0.8, 0.8]],
  ] as const)('dots land in the right place: %s', async (_, attributes, radius, [left, top]) => {
    const rows = 50_000;
    const near = random();
    const data = Table.create({
      x: Float32Array.from({ length: rows }, (_, i) => (i < 2 ? i : 0.8 + 0.001 * near())),
      y: Float32Array.from({ length: rows }, (_, i) => (i < 2 ? i : 0.2 + 0.001 * near())),
    });
    const [, pixels] = await show(data, SCATTER.replace('x="x"', `x="x" radius="${radius}"`), attributes);
    expect(pixels.alpha(left, top)).toBeGreaterThan(200);
    // Large dots are counted in larger cells.
    const [width, cell] = [pixels.width, Math.max(1, Math.floor(radius / 12))];
    expect(pixels.alpha(left + (radius - 2 * cell) / width, top)).toBeGreaterThan(200);
    expect(pixels.alpha(left + (radius + 2.5 * cell) / width, top)).toBeLessThan(20);
  });

  test('streams through the ring buffer', async () => {
    const rows = 60_000;
    const x = Float32Array.from({ length: rows }, (_, i) => i);
    const data = Table.create({ x, y: x.map(() => 0.25) }, { capacity: rows });
    const [chart, before] = await show(data);
    expect([before.alpha(0.3, 0.75), before.alpha(0.3, 0.25)]).toEqual([expect.toSatisfy((a) => a > 80), 0]);
    for (let i = 0; i < 3; i++) {
      data.append({ x: x.map((at) => at + (i + 1) * rows), y: x.map(() => 0.75) });
      await drawn(chart);
    }
    const after = await drawn(chart);
    expect([after.alpha(0.3, 0.75), after.alpha(0.3, 0.25)]).toEqual([0, expect.toSatisfy((a) => a > 80)]);
  });

  test('several clouds of different size share a chart', async () => {
    const [a, b] = [spread(300_000), spread(40_000)];
    const chart = mount(
      `<chart-root>${SCATTER}<chart-scatter-series x="x" y="y" radius="2" style="color: rgb(200 0 0)"></chart-scatter-series></chart-root>`,
    );
    chart.series[0]!.data = Table.create({ x: b.x.map((x) => x / 2), y: b.y });
    chart.series[1]!.data = Table.create({ x: a.x.map((x) => 0.6 + x / 2.5), y: a.y });
    const pixels = await drawn(chart);
    const [left, right] = [pixels.color(0.2, 0.5), pixels.color(0.8, 0.5)];
    expect(left[2]).toBeGreaterThan(100);
    expect(right[0]).toBeGreaterThan(100);
  });
});
