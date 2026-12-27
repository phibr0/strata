import { describe, expect, test } from 'vite-plus/test';
import { atColumn, move, pick, type Move } from '../src/chart/active.ts';
import { describeActive } from '../src/chart/describe.ts';
import { placeTicks } from '../src/chart/ticks.ts';
import { resolveModel, type SeriesInput, type ViewInput } from '../src/chart/model.ts';
import { Table } from '../src/data/table.ts';
import '../src/entries/ssr.ts';
import { Locale } from '../src/locale/locale.ts';
import { matchDomains } from '../src/scale/linear.ts';
import { log } from '../src/scale/log.ts';
import { position, valueAt } from '../src/scale/scale.ts';
import { bin } from '../src/series/histogram/bins.ts';
import { specs, type SeriesKind } from '../src/series/specs.ts';
import { lanesOf, stack } from '../src/series/stack.ts';

const locale = Locale.of('en-US', 'UTC');
const everything: ViewInput = { view: null, follow: null, locale };
const series = (
  kind: SeriesKind,
  table: Table,
  columns: string[],
  more: Partial<SeriesInput> = {},
): SeriesInput => ({ spec: specs[kind], table, x: 'x', columns, label: columns[0] ?? 'x', ...more });
const labels = (domain: readonly [number, number], target = 5) =>
  log(locale)
    .ticks(domain, target)
    .map(({ label }) => label);

describe('logarithmic scale', () => {
  test('gives equal ratios equal space', () => {
    const scale = log(locale);
    expect(position(10, [1, 100], scale)).toBeCloseTo(0.5);
    expect(valueAt(0.5, [1, 100], scale)).toBeCloseTo(10);
  });

  test('ticks at powers of ten, denser where there are few', () => {
    expect(labels([1, 100_000])).toEqual(['1', '10', '100', '1,000', '10K', '100K']);
    expect(labels([1, 100])).toEqual(['1', '3', '10', '30', '100']);
    expect(labels([0.001, 1])).toEqual(['0.001', '0.01', '0.1', '1']);
    expect(labels([20, 60])).toEqual(['20', '30', '40', '50', '60']);
    expect(labels([1, 1e12], 4)).toEqual(['1', '1K', '1M', '1B', '1T'].with(1, '1,000'));
  });

  test('leaves out what a logarithm cannot show', () => {
    const table = Table.create({ x: [0, 1, 2, 3], y: [0, -5, 20, 700] });
    const axes = [{ scale: 'log' }];
    const domain = (kind: SeriesKind) =>
      resolveModel([series(kind, table, ['y'])], { ...everything, valueAxes: axes })!.values[0]!.domain;
    expect(domain('line')).toEqual([10, 1000]);
    const powers = Table.create({ x: [0, 1], y: [10, 1000] });
    const bars = resolveModel([series('bar', powers, ['y'])], { ...everything, valueAxes: axes })!;
    expect(bars.values[0]!.domain).toEqual([1, 1000]);
    const neg = Table.create({ x: [0, 1], y: [-5, 0] });
    expect(
      resolveModel([series('line', neg, ['y'])], { ...everything, valueAxes: axes })!.values[0]!.domain,
    ).toEqual([1, 10]);
  });
});

test('a value axis has a tick at both ends', () => {
  for (const [low, high] of [
    [-140, 105],
    [-3.1, 2.4],
    [0.7, 98.2],
    [1201, 2399],
    [-9, -1],
  ]) {
    const table = Table.create({ x: [0, 1], y: [low!, high!] });
    const [values] = resolveModel([series('line', table, ['y'])], everything)!.values;
    const ticks = placeTicks(values!, values!.domain, 5);
    expect([ticks[0]!.position, ticks.at(-1)!.position]).toEqual([0, 1]);
    expect(ticks.length).toBeLessThanOrEqual(8);
  }
});

describe('two value axes', () => {
  test('get the same number of steps and one zero line', () => {
    const [left, right] = matchDomains(
      [
        [0, 71],
        [-3, 12],
      ],
      5,
      [false, false],
    )!;
    const steps = ({ domain, step }: { domain: readonly [number, number]; step: number }) =>
      domain.map((end) => Math.round(end / step));
    expect(steps(left!)).toEqual(steps(right!));
    expect(right!.domain[0]).toBeLessThanOrEqual(-3);
  });

  test('a fixed axis keeps its ends and the other adapts', () => {
    const matched = matchDomains(
      [
        [0, 71],
        [0, 100],
      ],
      5,
      [false, true],
    )!;
    expect(matched[1]!.domain).toEqual([0, 100]);
    expect(matched[0]!.domain[1]).toBeGreaterThanOrEqual(71);
    expect(
      matchDomains(
        [
          [0, 1],
          [0, 2],
        ],
        5,
        [true, true],
      ),
    ).toBeNull();
  });

  test('exist only while series need both', () => {
    const table = Table.create({ x: [0, 1], a: [1, 2], b: [100, 900] });
    const count = (...secondary: boolean[]) =>
      resolveModel(
        secondary.map((is, i) => series('line', table, [i ? 'b' : 'a'], { secondary: is })),
        everything,
      )!.values.length;
    expect([count(false, false), count(false, true), count(true, true)]).toEqual([1, 2, 1]);
  });

  test('hover reads each series off its own axis', () => {
    const table = Table.create({ x: [0, 1], a: [1, 2], b: [100, 900] });
    const model = resolveModel(
      [series('scatter', table, ['a']), series('scatter', table, ['b'], { secondary: true })],
      everything,
    )!;
    const plot = {
      x: model.x.domain,
      values: model.values.map(({ domain }) => domain),
      length: 400,
      height: 400,
    };
    const down = (axis: number, value: number) => (1 - position(value, plot.values[axis]!)) * 400;
    expect(pick(model, plot, 400, down(1, 900), () => null)[0]?.y).toBe(900);
    expect(pick(model, plot, 0, down(0, 1), () => null)[0]?.y).toBe(1);
  });

  test('min, max and ticks belong to the axis', () => {
    const table = Table.create({ x: [0, 1], y: [12, 47] });
    const domain = (axis: object) =>
      resolveModel([series('line', table, ['y'])], { ...everything, valueAxes: [axis] })!.values[0]!.domain;
    expect(domain({ min: 0, max: 50 })).toEqual([0, 50]);
    expect(domain({ min: 0 })).toEqual([0, 50]);
    expect(domain({ ticks: 2 })).toEqual([0, 60]);
  });
});

describe('stacking', () => {
  const table = Table.create({ x: [0, 1, 2], a: [3, -2, 1], b: [4, 5, Number.NaN], c: [1, -1, 2] });
  const read = (stacked: Table, name: string) =>
    lanesOf(name).map((lane) => [0, 1, 2].map((row) => stacked.column(lane).at(row)));

  test('adds up positive and negative values apart, and skips missing ones', () => {
    const stacked = stack(table, 'x', ['a', 'b', 'c'], false);
    expect(read(stacked, 'a')).toEqual([
      [0, -2, 0],
      [3, 0, 1],
    ]);
    expect(read(stacked, 'b')).toEqual([
      [3, 0, Number.NaN],
      [7, 5, Number.NaN],
    ]);
    expect(read(stacked, 'c')).toEqual([
      [7, -3, 1],
      [8, -2, 3],
    ]);
  });

  test('shares add up to one', () => {
    const [low, high] = read(stack(table, 'x', ['a', 'b', 'c'], true), 'c');
    expect(low![0]).toBeCloseTo(7 / 8);
    expect(high![0]).toBeCloseTo(1);
  });

  test('continues with new rows, and in batches', () => {
    const growing = Table.create({ x: [0, 1, 2, 3], y: [1, 2, 3, 4] }, { capacity: 8 });
    expect(stack(growing, 'x', ['y'], false, 3).rows).toEqual([0, 3]);
    expect(stack(growing, 'x', ['y'], false, 3).rows).toEqual([0, 4]);
    growing.append({ x: [4, 5, 6, 7, 8, 9], y: [5, 6, 7, 8, 9, 10] });
    const stacked = stack(growing, 'x', ['y'], false);
    expect(stacked.rows).toEqual([2, 10]);
    expect(stacked.column('y/high').at(9)).toBe(10);
  });

  test('bars of one stack share a slot, and the domain covers the sum', () => {
    const bars = ['a', 'b', 'c'].map((name) => series('bar', table, [name], { stack: 's' }));
    const model = resolveModel([...bars, series('bar', table, ['a'])], everything)!;
    expect(model.series.map(({ slot }) => slot.index)).toEqual([0, 0, 0, 1]);
    expect(model.values[0]!.domain).toEqual([-5, 10]);
  });

  test('the tooltip shows own values, and the marker sits where the segment ends', () => {
    const areas = ['a', 'b'].map((name) => series('area', table, [name], { stack: 's' }));
    const model = resolveModel(areas, everything)!;
    const active = atColumn(model, 0, 0.5);
    expect(active.map(({ y, top }) => [y, top])).toEqual([
      [3, 3],
      [4, 7],
    ]);
    expect(describeActive(model, active)).toBe('0: a 3, b 4');
  });
});

describe('error bars', () => {
  test('sit on the bars before them', () => {
    const table = Table.create({ x: [0, 1], a: [1, 2], b: [2, 3], low: [1, 1], high: [4, 4] });
    const inputs = [
      series('bar', table, ['a']),
      series('bar', table, ['b']),
      series('error-bar', table, ['low', 'high']),
    ];
    const model = resolveModel(inputs, everything)!;
    expect(model.series.map(({ slot }) => slot)).toEqual([
      { index: 0, count: 2 },
      { index: 1, count: 2 },
      { index: 1, count: 2 },
    ]);
  });
});

describe('histogram', () => {
  const count = (table: Table, bins: number, batch?: number) => {
    const {
      table: result,
      pending,
      step,
    } = bin(series('histogram', table, [], { params: [0, 0, 0, bins] }), batch);
    const rows = Array.from({ length: result.rows[1] - result.rows[0] }, (_, i) => result.rows[0] + i);
    const read = (name: string) => rows.map((row) => result.column(name).at(row));
    return { x: read('x'), counts: read('count'), pending, step };
  };

  test('counts values in ranges with round ends', () => {
    const table = Table.create({ x: [1, 2, 11, 12, 13, 25, Number.NaN, 39.9] });
    expect(count(table, 4)).toEqual({ x: [5, 15, 25, 35], counts: [2, 3, 1, 1], pending: false, step: 10 });
  });

  test('takes large data in batches and forgets dropped rows', () => {
    const table = Table.create({ x: [1, 1, 2, 2, 3] }, { capacity: 5 });
    expect(count(table, 2, 3).pending).toBe(true);
    expect(count(table, 2, 3).counts.reduce((a, b) => a + b)).toBe(5);
    table.append({ x: [3, 3] });
    const { counts, x } = count(table, 2);
    expect(counts.reduce((a, b) => a + b)).toBe(5);
    expect(counts[x.findIndex((middle) => middle > 3)]).toBe(3);
  });

  test('reads out the range of values', () => {
    const table = Table.create({ x: [1, 2, 11, 12] });
    const model = resolveModel([series('histogram', table, [], { params: [0, 0, 0, 2] })], everything)!;
    expect(describeActive(model, move(model, [], 'first'))).toBe('0 – 10: x 2');
  });

  test('reuses bins cleanly across decimal bounds like 0.3', () => {
    const table = Table.create({ x: [0.3, 0.5, 0.9] });
    const input = series('histogram', table, [], { params: [0, 0, 0, 7] });
    const first = bin(input);
    const second = bin(input);
    expect(second.table).toBe(first.table);
  });
});

test('candles and grids say which value is which', () => {
  const prices = Table.create({ x: [0, 1], o: [1, 2], h: [4, 5], l: [0, 1], c: [3, 1] });
  const candles = resolveModel([series('candlestick', prices, ['o', 'h', 'l', 'c'])], everything)!;
  expect(describeActive(candles, move(candles, [], 'first'))).toBe('0: o Open 1 · High 4 · Low 0 · Close 3');
  expect(candles.values[0]!.domain).toEqual([0, 5]);

  const visits = Table.create({ x: [0, 1, 0, 1], day: ['Mon', 'Mon', 'Tue', 'Tue'], n: [5, 6, 7, 8] });
  const grid = resolveModel([series('heatmap', visits, ['day', 'n'], { label: 'Visits' })], everything)!;
  expect(describeActive(grid, move(grid, [], 'last'))).toBe('1, Tue: Visits 8');
  expect([grid.x.domain, grid.values[0]!.domain]).toEqual([
    [-0.5, 1.5],
    [-0.5, 1.5],
  ]);
});

test('the arrow keys walk a grid cell by cell, in whatever order its rows are', () => {
  const cells = Table.create({
    x: [2, 0, 1, 1, 0, 2, 0],
    y: [0, 1, 0, 1, 0, 1, 2],
    v: [1, 2, 3, 4, 5, 6, 7],
  });
  const grid = resolveModel([series('heatmap', cells, ['y', 'v'])], everything)!;
  const walk = (moves: readonly Move[], horizontal = false) => {
    let active = move(grid, [], 'first');
    return moves.map((direction) => {
      active = move(grid, active, direction, horizontal);
      return [active[0]!.x, active[0]!.y];
    });
  };
  const path = ['previous', 'previous', 'previous', 'series-up', 'series-up', 'series-up', 'next'] as const;
  expect(walk(path)).toEqual([
    [1, 0],
    [0, 0],
    [0, 0],
    [0, 1],
    [0, 2],
    [0, 2],
    [0, 2],
  ]);
  // Turned by a quarter, the arrow that points down on the keyboard's own axis means higher values.
  expect(walk(['series-down', 'series-up', 'next'], true)).toEqual([
    [2, 1],
    [2, 0],
    [2, 0],
  ]);
});
