import type { ChartModel, Dimension, SeriesInput, SeriesModel } from './model.ts';
import type { PointGrid } from './grid.ts';
import { inside, position, valueAt, type Interval } from '../scale/scale.ts';

/** Most series a tooltip lists. Beyond that, the ones closest to the cursor are chosen. */
export const LISTED = 10;

export interface ActiveEntry<Input extends SeriesInput = SeriesInput> {
  readonly series: SeriesModel<Input>;
  readonly row: number;
  readonly x: number;
  readonly y: number;
  /** Where its mark ends on the value axis, which in a stack is not its own value. */
  readonly top: number;
}

/** The data under the pointer or keyboard cursor. The first entry leads. */
export type Active<Input extends SeriesInput = SeriesInput> = readonly ActiveEntry<Input>[];

export interface Plot {
  readonly x: Interval;
  readonly values: readonly Interval[];
  /** Lengths of the x and the value axis in CSS pixels. */
  readonly length: number;
  readonly height: number;
}

/** The position is in CSS pixels along the x axis and down from the top of the value axis. */
export function pick<Input extends SeriesInput>(
  model: ChartModel<Input>,
  plot: Plot,
  along: number,
  down: number,
  gridFor: (series: SeriesModel<Input>) => PointGrid | null,
): Active<Input> {
  const { length, height } = plot;
  if (length <= 0 || height <= 0) return [];
  const [x, up] = [along / length, 1 - down / height];
  let best: ActiveEntry<Input> | null = null;
  let least = Infinity;
  for (const series of model.series) {
    const scales = [model.x.scale, model.values[series.axis]!.scale] as const;
    const domains = [plot.x, plot.values[series.axis]!] as const;
    const hit = series.input.spec.hit?.(series, {
      x,
      up,
      length,
      height,
      domains,
      scales,
      grid: () => gridFor(series),
    });
    if (hit && hit.distance < least) [best, least] = [entry(series, hit.row), hit.distance];
  }
  return best ? [best] : atColumn(model, valueAt(x, plot.x, model.x.scale), up, plot.values);
}

/** The nearest row of every column-snapping series. When there are too many to list, those closest to `up` lead, a fraction of the value axes. */
export function atColumn<Input extends SeriesInput>(
  model: ChartModel<Input>,
  x: number,
  up: number,
  axes: readonly Interval[] = model.values.map(({ domain }) => domain),
): Active<Input> {
  const { scale } = model.x;
  const entries: ActiveEntry<Input>[] = [];
  let closest = Infinity;
  for (const series of model.series) {
    if (series.input.spec.snap !== 'column' || series.rows[1] <= series.rows[0]) continue;
    const item = entry(series, nearestRow(series, x, model.x));
    entries.push(item);
    closest = Math.min(closest, xDistance(item.x, x, scale));
  }
  const crowded = entries.length > LISTED;
  const gap = (item: ActiveEntry): number =>
    Number.isNaN(item.y) ? Number.MAX_VALUE : Math.abs(heightOf(model, item, axes) - up);
  return entries.toSorted(
    (a, b) =>
      Number(xDistance(a.x, x, scale) !== closest) - Number(xDistance(b.x, x, scale) !== closest) ||
      (crowded ? gap(a) - gap(b) : 0),
  );
}

function heightOf({ values }: ChartModel, { series, top }: ActiveEntry, axes: readonly Interval[]): number {
  return position(top, axes[series.axis]!, values[series.axis]!.scale);
}

export function ledBy<Input extends SeriesInput>(
  model: ChartModel<Input>,
  series: SeriesModel<Input>,
  row: number,
): Active<Input> {
  const lead = entry(series, row);
  if (series.input.spec.snap === 'point') return [lead];
  const axes = model.values.map(({ domain }) => domain);
  const others = atColumn(model, lead.x, heightOf(model, lead, axes), axes);
  return [lead, ...others.filter((other) => other.series !== series)];
}

/** The data at an x value that another chart points to, or nothing where this chart's data does not reach. */
export function atValue<Input extends SeriesInput>(
  model: ChartModel<Input>,
  x: number | string,
): Active<Input> {
  const lead = model.series[0]?.x;
  const value = typeof x === 'string' ? (lead?.kind === 'category' ? lead.categories.indexOf(x) : -1) : x;
  if (typeof x === 'string' && value < 0) return [];
  const reaches = model.series.some(
    ({ x: column, rows: [start, end], step }) =>
      end > start && value >= column.at(start) - step / 2 && value <= column.at(end - 1) + step / 2,
  );
  if (!reaches || !inside(value, model.x.domain, model.x.scale)) return [];
  return atColumn(model, value, 0.5);
}

export type Move = 'previous' | 'next' | 'back' | 'forward' | 'first' | 'last' | 'series-up' | 'series-down';

export function move<Input extends SeriesInput>(
  model: ChartModel<Input>,
  active: Active<Input>,
  direction: Move,
  horizontal = false,
): Active<Input> {
  const { series: grid, row: cell } = active[0] ?? {};
  const step = grid?.input.spec.grid && STEPS[direction];
  if (step) {
    const [axis, sign] = step;
    return [entry(grid, neighbour(grid, cell!, axis, axis === 'y' && horizontal ? -sign : sign))];
  }
  const current = active[0] && model.series.find(({ input }) => input === active[0]!.series.input);
  const switching = direction === 'series-up' ? -1 : direction === 'series-down' ? 1 : 0;
  const index = current ? model.series.indexOf(current) + switching : 0;
  const series = model.series.at(index % model.series.length)!;
  const [first, end] = reachable(series, model.x);
  if (end <= first) return [];
  const row =
    switching && active[0] && series.input.spec.snap === 'column'
      ? nearestRow(series, active[0].x, model.x)
      : (active[0]?.row ?? first);
  const page = Math.max(1, Math.round((end - first) / 10));
  const offsets: Partial<Record<Move, number>> = {
    previous: active[0] ? -1 : 0,
    next: active[0] ? 1 : 0,
    back: -page,
    forward: page,
  };
  const target =
    direction === 'first' ? first : direction === 'last' ? end - 1 : row + (offsets[direction] ?? 0);
  return ledBy(model, series, Math.min(end - 1, Math.max(first, target)));
}

const STEPS: Partial<Record<Move, readonly [axis: 'x' | 'y', sign: number]>> = {
  previous: ['x', -1],
  next: ['x', 1],
  'series-up': ['y', 1],
  'series-down': ['y', -1],
};

function neighbour(series: SeriesModel, from: number, axis: 'x' | 'y', sign: number): number {
  const [along, across] = axis === 'x' ? [series.x, series.y] : [series.y, series.x];
  let [found, closest] = [from, Infinity];
  for (let row = series.rows[0]; row < series.rows[1]; row++) {
    const distance = (along.at(row) - along.at(from)) * sign;
    if (distance > 0 && distance < closest && across.at(row) === across.at(from))
      [found, closest] = [row, distance];
  }
  return found;
}

export function sameActive(a: Active, b: Active): boolean {
  return (
    a.length === b.length &&
    a.every((item, i) => item.row === b[i]!.row && item.series.input === b[i]!.series.input)
  );
}

export function entry<Input extends SeriesInput>(
  series: SeriesModel<Input>,
  row: number,
): ActiveEntry<Input> {
  return { series, row, x: series.x.at(row), y: series.y.at(row), top: topOf(series, row) };
}

/** The far end of a mark: the highest value it shows, or the lowest for a negative one. */
export function topOf({ y, drawn: { ends } }: SeriesModel, row: number): number {
  return ends[y.at(row) < 0 ? 0 : 1].at(row);
}

function xDistance(a: number, b: number, { log }: { readonly log?: boolean }): number {
  return Math.abs(log ? Math.log(a / b) : a - b);
}

function nearestRow(series: SeriesModel, x: number, axis: Dimension): number {
  const { x: column } = series;
  const rows = reachable(series, axis);
  const after = Math.min(rows[1] - 1, column.lowerBound(x, rows));
  const before = Math.max(rows[0], after - 1);
  return xDistance(column.at(before), x, axis.scale) < xDistance(column.at(after), x, axis.scale)
    ? before
    : after;
}

/** Rows strictly inside the view, so the cursor never leaves the plot. */
function reachable(
  { x: column, rows, input }: SeriesModel,
  { domain, scale }: Dimension,
): readonly [number, number] {
  if (input.spec.snap === 'point') return rows;
  const first = rows[1] - rows[0] > 1 && !inside(column.at(rows[0]), domain, scale) ? rows[0] + 1 : rows[0];
  const end = rows[1] - first > 1 && !inside(column.at(rows[1] - 1), domain, scale) ? rows[1] - 1 : rows[1];
  return [first, end];
}
