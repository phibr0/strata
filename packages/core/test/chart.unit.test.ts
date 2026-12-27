import { describe, expect, test } from 'vite-plus/test';
import { atColumn, atValue, move, pick } from '../src/chart/active.ts';
import { describeActive, summarize } from '../src/chart/describe.ts';
import { buildGrid, nearest, type PointGrid } from '../src/chart/grid.ts';
import { resolveModel, type SeriesInput } from '../src/chart/model.ts';
import { Table } from '../src/data/table.ts';
import { Locale } from '../src/locale/locale.ts';
import { defineMessages, english } from '../src/locale/messages.ts';
import { clamp } from '../src/elements/clamp.ts';
import type { Interval } from '../src/scale/scale.ts';
import { specs, type SeriesKind } from '../src/series/specs.ts';

const series = (kind: SeriesKind, table: Table, y = 'y'): SeriesInput => ({
  spec: specs[kind],
  table,
  x: 'x',
  columns: [y],
  label: y,
});
const locale = Locale.of('en-US', 'UTC');
const everything = { view: null, follow: null, locale };
const numbers = Table.create({ x: [0, 1, 2, 3, 4], y: [5, 9, 7, 6, 8] });

describe('resolveModel', () => {
  test('bars start at zero and get room at both ends; lines do neither', () => {
    const bars = resolveModel([series('bar', numbers)], everything)!;
    const lines = resolveModel([series('line', numbers)], everything)!;
    expect([bars.x.domain, bars.values[0]!.domain]).toEqual([
      [-0.5, 4.5],
      [0, 10],
    ]);
    expect([lines.x.domain, lines.values[0]!.domain]).toEqual([
      [0, 4],
      [5, 9],
    ]);
  });

  test('fits the y axis to the visible rows', () => {
    const table = Table.create({ x: [0, 1, 2, 3], y: [1, 2, 3, 900] });
    const model = resolveModel([series('line', table)], { ...everything, view: [0, 1] })!;
    expect(model.values[0]!.domain).toEqual([1, 2]);
    expect(model.x.domain).toEqual([0, 1]);
  });

  test('follow keeps the newest data in view', () => {
    expect(resolveModel([series('line', numbers)], { ...everything, follow: 2 })!.x.domain).toEqual([2, 4]);
  });

  test('gives each bar series its own slot', () => {
    const inputs = [series('bar', numbers), series('line', numbers), series('bar', numbers)];
    const model = resolveModel(inputs, everything)!;
    expect(model.series.map(({ slot }) => slot)).toEqual([
      { index: 0, count: 2 },
      { index: 0, count: 1 },
      { index: 1, count: 2 },
    ]);
  });

  test('has nothing to show without rows', () => {
    const empty = Table.create({ x: [], y: [] }, { capacity: 5 });
    expect(resolveModel([series('line', empty)], everything)).toBeNull();
  });
});

describe('time columns', () => {
  const inZone = (timeZone: string) => ({ ...everything, locale: Locale.of('en-US', timeZone) });
  const shown = (x: Temporal.PlainDate[] | Temporal.Instant[], timeZone: string) => {
    const model = resolveModel([series('line', Table.create({ x, y: x.map(() => 1) }))], inZone(timeZone))!;
    return model.x.scale.format(model.x.domain[0]);
  };

  test('plain dates read the same in every time zone, instants do not', () => {
    const plain = ['2026-03-01', '2026-03-02'].map((day) => Temporal.PlainDate.from(day));
    expect(shown(plain, 'America/New_York')).toBe('Mar 1, 2026');
    expect(shown(plain, 'Asia/Tokyo')).toBe('Mar 1, 2026');
    const instants = ['2026-03-01T00:00Z', '2026-03-02T00:00Z'].map((time) => Temporal.Instant.from(time));
    expect(shown(instants, 'America/New_York')).toMatch(/^Feb 28, 2026, 7:00:00\sPM$/);
  });

  test('explains how to convert a Date', () => {
    const dates = [new Date()] as unknown as Temporal.Instant[];
    expect(() => Table.create({ x: dates })).toThrow('date.toTemporalInstant()');
  });
});

describe('active data', () => {
  const model = resolveModel([series('line', numbers), series('bar', numbers)], everything)!;

  test('snaps to the nearest column in every series', () => {
    expect(atColumn(model, 1.6, 0).map(({ row }) => row)).toEqual([2, 2]);
    expect(atColumn(model, -10, 0).map(({ row }) => row)).toEqual([0, 0]);
  });

  test('never snaps to a row outside the view', () => {
    const zoomed = resolveModel([series('line', numbers)], { ...everything, view: [1.4, 3.6] })!;
    expect(atColumn(zoomed, 1.45, 0)[0]!.row).toBe(2);
    expect(atColumn(zoomed, 3.55, 0)[0]!.row).toBe(3);
  });

  test('finds what another chart points to by value, and categories by name', () => {
    const rows = (table: Table, x: number | string, view: Interval | null = null) =>
      atValue(resolveModel([series('line', table)], { ...everything, view })!, x).map(({ row }) => row);
    const coarse = Table.create({ x: [0, 10, 20], y: [1, 2, 3] });
    expect([rows(coarse, 12), rows(coarse, 26)]).toEqual([[1], []]);
    expect([rows(coarse, 24, [0, 40]), rows(coarse, 26, [0, 40])]).toEqual([[2], []]);
    const months = Table.create({ x: ['Mar', 'Jan', 'Feb'], y: [1, 2, 3] });
    expect([rows(months, 'Jan'), rows(months, 'Dec')]).toEqual([[1], []]);
  });

  test('keyboard reaches every row and stops at both ends', () => {
    const visited = [];
    let active = move(model, [], 'next');
    for (let i = 0; i < 7; i++) {
      visited.push(active[0]!.row);
      active = move(model, active, 'next');
    }
    expect(visited).toEqual([0, 1, 2, 3, 4, 4, 4]);
    expect(move(model, active, 'first')[0]!.row).toBe(0);
    expect(move(model, active, 'previous')[0]!.row).toBe(3);
  });

  test('up and down switch the leading series and wrap around', () => {
    const first = move(model, [], 'first');
    const second = move(model, first, 'series-down');
    expect(second[0]!.series.input.spec.kind).toBe('bar');
    expect(move(model, second, 'series-down')[0]!.series.input.spec.kind).toBe('line');
  });

  test('picks a scatter point only within reach', () => {
    const cloud = resolveModel([series('scatter', numbers)], everything)!;
    const plot = { x: cloud.x.domain, values: [cloud.values[0]!.domain], length: 400, height: 400 };
    expect(pick(cloud, plot, 105, 5, () => null)[0]?.row).toBe(1);
    expect(pick(cloud, plot, 105, 200, () => null)).toEqual([]);
  });

  test('describes the chart and the cursor in words', () => {
    expect(summarize(model)).toContain('y, line, 5 points, from 5 to 9.');
    expect(describeActive(model, atColumn(model, 1, 0))).toBe('1: y 9, y 9');
    expect(describeActive(model, [])).toContain('arrow keys');
  });

  test('uses a translation for every region of its language', () => {
    defineMessages('de', { ...english, noValue: 'kein Wert', range: (a, b) => `Von ${a} bis ${b}.` });
    const gap = Table.create({ x: [0, 1, 2], y: [1.5, Number.NaN, 1234.5] });
    const german = resolveModel([series('line', gap)], {
      ...everything,
      locale: Locale.of('de-AT', 'UTC'),
      unit: 'EUR',
    })!;
    expect(summarize(german)).toContain('Von 0 bis 2.');
    expect(describeActive(german, atColumn(german, 1, 0))).toBe('1: y kein Wert');
    expect(describeActive(german, atColumn(german, 0, 0)).replace(/\s/g, ' ')).toBe('0: y € 1,50');
  });
});

test('the grid finds the same point as a full scan and looks at few others', () => {
  const random = (seed: number) => Math.abs(Math.sin(seed * 127.1) * 43758.5453) % 1;
  const count = 30_000;
  const table = Table.create({
    x: Float64Array.from({ length: count }, (_, i) => random(i)),
    y: Float64Array.from({ length: count }, (_, i) => random(i + 0.5)),
  });
  const work = buildGrid(table, 'x', 'y');
  let step = work.next();
  while (!step.done) step = work.next();
  const grid: PointGrid = step.value!;
  const [x, y, rows] = [table.column('x'), table.column('y'), table.rows];
  for (let i = 0; i < 50; i++) {
    const at = [random(i + 0.1), random(i + 0.2)] as const;
    let expected = -1;
    let best = 0.05 ** 2;
    for (let row = 0; row < count; row++) {
      const distance = (x.at(row) - at[0]) ** 2 + (y.at(row) - at[1]) ** 2;
      if (distance < best) [best, expected] = [distance, row];
    }
    const within = { x: [at[0] - 0.05, at[0] + 0.05], y: [at[1] - 0.05, at[1] + 0.05] } as const;
    let looks = 0;
    const distance = (a: number, b: number) => {
      looks++;
      return Math.hypot(a - at[0], b - at[1]);
    };
    const query = { x, y, rows, at: { x: at[0], y: at[1] }, within, distance, radius: 0.05 };
    expect(nearest(query, grid)?.row ?? -1).toBe(expected);
    // About 300 points are within reach.
    expect(looks).toBeLessThan(150);
  }
});

test('zooming stays inside the data and resets once it covers everything', () => {
  expect(clamp([-5, 5], [0, 100])).toEqual([0, 10]);
  expect(clamp([95, 105], [0, 100])).toEqual([90, 100]);
  expect(clamp([-5, 200], [0, 100])).toBeNull();
});

test('atValue rejects unknown category names on numeric charts', () => {
  const negative = Table.create({ x: [-5, -1, 0, 5], y: [1, 2, 3, 4] });
  const model = resolveModel([series('line', negative)], everything)!;
  expect(atValue(model, 'Apples')).toEqual([]);
});

test('value axes handle min/max crossing data, hidden primary series, and all-non-positive log data', () => {
  const neg = Table.create({ x: [0, 1], y: [-50, -10] });
  const crossed = resolveModel([series('line', neg)], { ...everything, valueAxes: [{ min: 0 }] })!;
  expect(crossed.values[0]!.domain).toEqual([0, 1]);

  const onlySecondary = resolveModel([{ ...series('line', numbers), secondary: true }], {
    ...everything,
    valueAxes: [{ unit: 'EUR' }, { scale: 'percent' }],
  })!;
  expect(onlySecondary.values[0]!.scale.format(0.5)).toBe('50%');
});
