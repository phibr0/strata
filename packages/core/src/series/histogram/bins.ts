import { Table, type RowRange } from '../../data/table.ts';
import { linearStep } from '../../scale/linear.ts';
import type { Interval } from '../../scale/scale.ts';
import type { SeriesInput } from '../../chart/model.ts';
import type { Derived } from '../spec.ts';

/** Rows counted at once, before the page gets to draw a frame. Takes about 5 ms. */
const BATCH = 1 << 21;
const [FEWEST, MOST] = [10, 60];

interface Bins {
  readonly step: number;
  readonly first: number;
  readonly centers: Float64Array;
  readonly counts: Float64Array;
  readonly table: Table;
  counted: RowRange;
}

const known = new WeakMap<Table, Map<string, Bins>>();

/** The ranges start at round numbers, and stay while new rows still fit in. */
export function bin({ table, x, params: [, , , wanted = 0] = [] }: SeriesInput, batch = BATCH): Derived {
  const column = table.column(x);
  if (column.kind !== 'number')
    throw new Error(`A histogram counts numbers, but "${x}" holds something else.`);
  const target = wanted > 0 ? Math.min(1000, Math.floor(wanted)) : 0;
  const key = `${x}\0${target}`;
  const cache = known.get(table) ?? new Map<string, Bins>();
  known.set(table, cache);
  const { rows } = table;
  const extent = column.extent(rows) ?? [0, 0];
  let bins = cache.get(key);
  const bucketOf = (value: number, step: number): number => Math.floor(value / step + 1e-9);
  const isOutside = (range: Interval, { first, step, counts }: Bins): boolean =>
    bucketOf(range[0], step) < first || bucketOf(range[1], step) >= first + counts.length;
  if (!bins || isOutside(extent, bins)) bins = start(extent, target || suggested(rows), rows);
  cache.set(key, bins);

  const { step, first, centers, counts } = bins;
  const add = (from: number, to: number, amount: number): void => {
    for (let row = from; row < to; row++) {
      const index = bucketOf(column.at(row), step) - first;
      // Missing values have no index.
      if (index >= 0 && index < counts.length) counts[index]! += amount;
    }
  };
  const [oldest, newest] = bins.counted;
  const stop = Math.min(rows[1], newest + batch);
  if (stop === newest) return describe(bins, rows);
  // Rows the table has dropped stay readable until new ones take their place.
  if (rows[1] - oldest <= table.ring) {
    add(oldest, Math.min(rows[0], newest), -1);
    add(Math.max(rows[0], newest), stop, 1);
    bins.counted = [rows[0], Math.max(rows[0], stop)];
  } else {
    counts.fill(0);
    const until = Math.min(rows[1], rows[0] + batch);
    add(rows[0], until, 1);
    bins.counted = [rows[0], until];
  }
  bins.table.append({ [x]: centers, count: counts });
  return describe(bins, rows);

  function describe({ table: binned, counted }: Bins, [, end]: RowRange): Derived {
    return { table: binned, x, columns: ['count'], drawn: ['count'], step, pending: counted[1] < end };
  }

  function start([low, high]: Interval, count: number, [from]: RowRange): Bins {
    const size = low === high ? 1 : linearStep([low, high], count);
    const lowest = bucketOf(low, size);
    const length = Math.max(1, bucketOf(high, size) - lowest + 1);
    const centers = Float64Array.from({ length }, (_, i) => (lowest + i + 0.5) * size);
    const empty = { [x]: new Float64Array(), count: new Float64Array() };
    return {
      step: size,
      first: lowest,
      centers,
      counts: new Float64Array(length),
      table: Table.create(empty, { capacity: length }),
      counted: [from, from],
    };
  }
}

/** The Rice rule, within what stays readable. */
function suggested([start, end]: RowRange): number {
  return Math.min(MOST, Math.max(FEWEST, Math.round(2 * Math.cbrt(end - start))));
}
