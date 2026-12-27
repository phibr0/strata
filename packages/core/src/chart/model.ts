import type { Column, RowRange, Table } from '../data/table.ts';
import { Locale } from '../locale/locale.ts';
import { band } from '../scale/band.ts';
import { linear, linearStep, matchDomains } from '../scale/linear.ts';
import { scaleNamed } from '../scale/named.ts';
import { union, type Interval, type Scale } from '../scale/scale.ts';
import { time } from '../scale/time.ts';
import type { SeriesSpec } from '../series/spec.ts';

export interface SeriesInput {
  readonly spec: SeriesSpec;
  readonly table: Table;
  readonly x: string;
  /** Value columns, in the order the spec declares them. */
  readonly columns: readonly string[];
  readonly label: string;
  readonly secondary?: boolean;
  /** Series with the same name here stand on top of each other. */
  readonly stack?: string;
  /** Option values in the order the spec declares them, for types that compute their own table. */
  readonly params?: readonly number[];
  readonly omitted?: ReadonlySet<string>;
}

export interface AxisInput {
  readonly scale?: string | null;
  readonly unit?: string | null;
  readonly min?: number | null;
  readonly max?: number | null;
  readonly ticks?: number | null;
}

export interface ViewInput {
  /** Visible x range, or null for everything. */
  readonly view: Interval | null;
  /** Keeps the view on the newest data, this many x units wide. */
  readonly follow: number | null;
  readonly locale: Locale;
  /** Unit of the values; see {@link linear}. */
  readonly unit?: string | null;
  readonly xAxis?: AxisInput;
  readonly valueAxes?: readonly AxisInput[];
  readonly include?: readonly (readonly [axis: number, value: number])[];
}

export interface SeriesModel<Input extends SeriesInput = SeriesInput> {
  readonly input: Input;
  /** Where the tooltip and the table read. Row numbers match `drawn`. */
  readonly table: Table;
  readonly x: Column;
  /** What the tooltip, the table and the hover marker show. */
  readonly y: Column;
  readonly columns: readonly Column[];
  /** What the marks show, starting with their lowest and highest values if those differ. */
  readonly drawn: {
    readonly table: Table;
    readonly x: string;
    readonly columns: readonly string[];
    /** The first and the second of these columns, or the same one twice. */
    readonly ends: readonly [low: Column, high: Column];
    /** In a stack: whether other segments stand on its positive values, and hang below its negative ones. */
    readonly covered?: readonly [above: boolean, below: boolean];
  };
  /** Rows inside the view, plus one neighbour on each side. */
  readonly rows: RowRange;
  /** Typical distance between neighbouring x values. */
  readonly step: number;
  /** The same for y, in grids. */
  readonly rise: number;
  /** Position among visible series of the same kind, for marks that sit side by side. */
  readonly slot: { readonly index: number; readonly count: number };
  /** Index of its value axis in {@link ChartModel.values}. */
  readonly axis: number;
}

export interface Dimension {
  readonly scale: Scale;
  readonly domain: Interval;
  /** Distance between ticks, where another axis depends on it. */
  readonly step?: number;
  /** How values read, which for shares of a stack is not how the axis reads. */
  readonly format: (value: number) => string;
}

export interface ChartModel<Input extends SeriesInput = SeriesInput> {
  readonly locale: Locale;
  readonly x: Dimension;
  readonly values: readonly Dimension[];
  /** The x domain with no zoom applied. */
  readonly full: Interval;
  /** Visible series, in document order. */
  readonly series: readonly SeriesModel<Input>[];
  /** Whether rows are still being computed, so the next frame shows more. */
  readonly pending: boolean;
}

/** Ticks requested when rounding the y domain; axes default to the same count. */
export const Y_TICKS = 5;
export const X_TICKS = 8;

type Source<Input> = Pick<SeriesModel, 'table'> & {
  readonly drawn: Omit<SeriesModel['drawn'], 'ends'>;
  readonly input: Input;
  readonly columns: readonly string[];
  readonly pending: boolean;
  readonly step?: number;
};

/** Pure, so the server runs it too. */
export function resolveModel<Input extends SeriesInput>(
  inputs: readonly Input[],
  { view, follow, locale, unit, xAxis = {}, valueAxes = [], include = [] }: ViewInput,
): ChartModel<Input> | null {
  const visible = inputs.filter(({ table }) => table.rows[1] > table.rows[0]);
  if (visible.length === 0) return null;
  const isSplit = new Set(visible.map(({ secondary = false }) => secondary)).size === 2;
  const axisOf = ({ secondary = false }: SeriesInput): number => Number(isSplit && secondary);
  const single = visible[0]!.secondary && valueAxes[1] ? 1 : 0;
  const activeAxes = isSplit ? valueAxes : [valueAxes[single] ?? {}];
  const stacks = new Map<string, Stack>();

  const sources = visible.map((input) =>
    sourceOf(input, visible, activeAxes[axisOf(input)] ?? {}, locale, stacks),
  );
  const isLogX = xAxis.scale === 'log';
  const spaced = sources.map((source) => {
    const { input, table, drawn } = source;
    const x = table.column(drawn.x);
    const rows = rowsOf(source);
    const ends: Interval = [x.at(rows[0]), x.at(rows[1] - 1)];
    // Searching a long column takes a while, and these are in order.
    const isKnown = input.spec.snap === 'column' && x.kind !== 'category' && !isLogX && ends[0] <= ends[1];
    const extent = isKnown ? ends : (x.extent(rows, isLogX ? 0 : undefined) ?? (isLogX ? [1, 10] : [0, 0]));
    return {
      ...source,
      x,
      all: rows,
      extent,
      step: source.step ?? (input.spec.grid?.(x, rows) || stepOf(x, extent, rows)),
    };
  });
  const extents = union(
    spaced.map(({ input, extent, step }) => {
      const single = extent[0] === extent[1];
      return pad(extent, !isLogX && (single || input.spec.padded) ? step / 2 : 0);
    }),
  )!;
  const full: Interval = [xAxis.min ?? extents[0], xAxis.max ?? extents[1]];
  const scale = xAxis.scale
    ? scaleNamed(xAxis.scale)(locale, xAxis.unit)
    : scaleFor(spaced[0]!.x, locale, xAxis.unit);
  const domain: Interval =
    view ??
    (follow !== null && follow > 0
      ? [scale.log ? Math.max(full[0], full[1] - follow) : full[1] - follow, full[1]]
      : full);

  const slots = slotsOf(visible);
  const series = spaced.map(
    ({ input, table, drawn, columns: names, x, all, step }, i): SeriesModel<Input> => {
      const columns = names.map((name) => table.column(name));
      const rows = visibleRows(input.spec, x, domain, all);
      const y = columns[0]!;
      const rise = input.spec.grid?.(y, rows) || 1;
      // The values of a grid are colors, not heights.
      const [low, high = low] = input.spec.grid ? [y] : drawn.columns.map((name) => drawn.table.column(name));
      return {
        input,
        table,
        x,
        y,
        columns,
        rows,
        step,
        rise,
        slot: slots[i]!,
        axis: axisOf(input),
        drawn: {
          ...drawn,
          ends: [low!, high!],
        },
      };
    },
  );
  return {
    locale,
    x: { scale, domain, format: scale.format },
    values: valueDimensions(series, isSplit ? 2 : 1, activeAxes, include, locale, unit),
    full,
    series,
    pending: sources.some(({ pending }) => pending),
  };
}

function sourceOf<Input extends SeriesInput>(
  input: Input,
  visible: readonly Input[],
  axis: AxisInput,
  locale: Locale,
  stacks: Map<string, Stack>,
): Source<Input> {
  const { spec, table, x, columns } = input;
  if (spec.derive) {
    const { table: own, x: at, columns: shown, drawn, step, pending } = spec.derive(input, locale);
    return { input, table: own, columns: shown, drawn: { table: own, x: at, columns: drawn }, step, pending };
  }
  if (spec.stack && input.stack) {
    const key = stackOf(input);
    const stack = stacks.get(key) ?? stackedBy(key, input, visible, axis);
    stacks.set(key, stack);
    const drawn = {
      table: stack.table,
      x,
      columns: spec.stackLanes!(columns[0]!),
      covered: stack.covered.get(input)!,
    };
    return { input, table, columns, drawn, pending: stack.table.rows[1] < table.rows[1] };
  }
  const lanes = (spec.lanes ?? [...columns.keys()]).map((index) => columns[index]!);
  return { input, table, columns, drawn: { table, x, columns: lanes }, pending: false };
}

const stackOf = ({ stack, secondary }: SeriesInput): string => `${stack}\0${Boolean(secondary)}`;

interface Stack {
  readonly table: Table;
  readonly covered: ReadonlyMap<SeriesInput, readonly [above: boolean, below: boolean]>;
}

function stackedBy(
  key: string,
  { spec, table, x, stack }: SeriesInput,
  visible: readonly SeriesInput[],
  axis: AxisInput,
): Stack {
  const peers = visible.filter((other) => other.spec.stack && other.stack && stackOf(other) === key);
  if (peers.some((other) => other.table !== table || other.x !== x)) {
    throw new Error(`Series in the stack "${stack}" need the same data and x column`);
  }
  const names = peers.map(({ columns: [name] }) => name!);
  const covered = new Map<SeriesInput, readonly [boolean, boolean]>();
  let [above, below] = [false, false];
  for (const peer of peers.toReversed()) {
    covered.set(peer, [above, below]);
    const [low, high] = table.column(peer.columns[0]!).extent(table.rows) ?? [0, 0];
    [above, below] = [above || high > 0, below || low < 0];
  }
  return { table: spec.stack!(table, x, names, axis.scale === 'percent'), covered };
}

function rowsOf({ table, drawn }: Source<SeriesInput>): RowRange {
  const [a, b] = [table.rows, drawn.table.rows];
  const start = Math.max(a[0], b[0]);
  return [start, Math.max(start, Math.min(a[1], b[1]))];
}

/** Bars of one stack share a slot. Error bars take the slot of the series right before them. */
function slotsOf(visible: readonly SeriesInput[]): SeriesModel['slot'][] {
  const kinds = new Map<string, Map<unknown, number>>();
  const places: { index: number; peers: ReadonlyMap<unknown, number> }[] = [];
  for (const [i, input] of visible.entries()) {
    const { kind, follows } = input.spec;
    const peers = kinds.get(kind) ?? new Map<unknown, number>();
    kinds.set(kind, peers);
    const slot = input.stack ? stackOf(input) : input;
    if (!peers.has(slot)) peers.set(slot, peers.size);
    places.push((follows && places[i - 1]) || { index: peers.get(slot)!, peers });
  }
  return places.map(({ index, peers }) => ({ index, count: peers.size }));
}

function scaleFor(column: Column, locale: Locale, unit?: string | null): Scale {
  if (column.kind === 'category') return band(column.categories);
  if (column.kind === 'plain') return time(Locale.of(locale.language, 'UTC'));
  return column.kind === 'instant' ? time(locale) : linear(locale, unit);
}

function stepOf(column: Column, [min, max]: Interval, [start, end]: RowRange): number {
  if (column.kind !== 'category' && max > min) return (max - min) / (end - start - 1);
  // A single point in time gets a day around it.
  return column.kind === 'instant' || column.kind === 'plain' ? 86_400_000 : 1;
}

function pad([start, end]: Interval, amount: number): Interval {
  return [start - amount, end + amount];
}

function visibleRows(spec: SeriesSpec, x: Column, [start, end]: Interval, rows: RowRange): RowRange {
  if (spec.snap === 'point') return rows;
  const [low, high] = start <= end ? [start, end] : [end, start];
  const hit = x.lowerBound(high, rows);
  let to = hit;
  while (to < rows[1] && x.at(to) === high) to++;
  return [Math.max(rows[0], x.lowerBound(low, rows) - 1), Math.min(rows[1], to + Number(to === hit))];
}

function valueDimensions(
  series: readonly SeriesModel[],
  count: number,
  axes: readonly AxisInput[],
  include: NonNullable<ViewInput['include']>,
  locale: Locale,
  unit: string | null | undefined,
): Dimension[] {
  const dimensions = Array.from({ length: count }, (_, index) => {
    const own = series.filter(({ axis }) => axis === index);
    const axis = axes[index] ?? {};
    const grid = own.find(({ input }) => input.spec.grid);
    const [style, target] = [axis.unit ?? unit, axis.ticks ?? Y_TICKS];
    const scale = grid ? scaleFor(grid.y, locale, style) : scaleNamed(axis.scale ?? 'linear')(locale, style);
    const extra = include
      .filter(([to, value]) => Math.min(to, count - 1) === index && (!scale.log || value > 0))
      .map(([, value]): Interval => [value, value]);
    const reach =
      union([...own.map((item) => valuesOf(item, scale)), ...extra]) ?? (scale.log ? [1, 10] : [0, 1]);
    const low = axis.min ?? Math.min(reach[0], axis.max ?? Infinity);
    const high = axis.max ?? Math.max(reach[1], low);
    const values: Interval = [low, Math.max(low, high)];
    const domain = grid ? pad(values, grid.rise / 2) : (scale.domain?.(values, target) ?? values);
    const isFixed = axis.min != null && axis.max != null;
    // The rounded domain is wider, so its own step might be larger and leave its ends without a tick.
    const isRounded = !grid && scale.domain && !scale.log && values[1] > values[0];
    // Shares of a stack and cells of a grid show a value the axis does not.
    const format = grid || axis.scale === 'percent' ? linear(locale, style).format : scale.format;
    const [fixedLow, fixedHigh] = [axis.min ?? domain[0], axis.max ?? domain[1]];
    return {
      scale,
      values,
      target,
      isFixed,
      format,
      ...(isRounded && { step: linearStep(values, target) }),
      domain: [fixedLow, Math.max(fixedLow, fixedHigh)] as Interval,
    };
  });
  const [first, second] = dimensions;
  if (!first || !second || dimensions.some(({ scale }) => !scale.domain || scale.log)) return dimensions;
  const matched = matchDomains([first.values, second.values], first.target, [first.isFixed, second.isFixed]);
  const keepsEnds = matched?.every(({ domain }, i) => {
    const { min, max } = axes[i] ?? {};
    return (min ?? domain[0]) === domain[0] && (max ?? domain[1]) === domain[1];
  });
  return keepsEnds ? dimensions.map((dimension, i) => ({ ...dimension, ...matched![i]! })) : dimensions;
}

function valuesOf({ input: { spec }, table, drawn, y, rows }: SeriesModel, { log }: Scale): Interval | null {
  if (spec.grid) return y.extent(table.rows);
  const extent = union(
    drawn.columns.map((name) => drawn.table.column(name).extent(rows, log ? 0 : undefined)),
  );
  if (spec.baseline === null || !extent) return extent;
  // A logarithm has no zero to start from, but its smallest bar still needs a height.
  return log ? [extent[0] * 0.99, extent[1]] : union([extent, [spec.baseline, spec.baseline]]);
}
