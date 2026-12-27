export type Interval = readonly [start: number, end: number];

export interface Tick {
  readonly value: number;
  readonly label: string;
  /** Counts steps from a fixed origin, so a tick keeps its number while the view moves. */
  readonly index: number;
}

export interface Scale {
  /** Space each label needs, in multiples of its width. */
  readonly labelRoom: number;
  readonly log?: boolean;
  /** Widens a range of values to a domain with readable ends. */
  readonly domain?: (values: Interval, target: number) => Interval;
  /** `step` overrides the distance between ticks. */
  readonly ticks: (domain: Interval, target: number, step?: number) => Tick[];
  /** Full-precision label for tooltips, tables and screen readers. */
  readonly format: (value: number) => string;
}

/** Labels that can slide to the edge of the plot move inwards there by up to half their width. */
export const SLIDING_LABELS = 1.5;

/** Where `value` falls in `domain`, as 0 to 1 when inside it. */
export function position(value: number, [start, end]: Interval, { log }: Pick<Scale, 'log'> = {}): number {
  if (end === start) return value === start ? 0.5 : value < start ? -Infinity : Infinity;
  if (log) return (Math.log(value) - Math.log(start)) / (Math.log(end) - Math.log(start));
  return (value - start) / (end - start);
}

/** Whether `value` is in `domain`, allowing for rounding at its ends. */
export function inside(value: number, domain: Interval, scale?: Pick<Scale, 'log'>): boolean {
  return Math.abs(position(value, domain, scale) - 0.5) <= 0.5 + 1e-6;
}

export function valueAt(fraction: number, [start, end]: Interval, { log }: Pick<Scale, 'log'> = {}): number {
  return log ? start * (end / start) ** fraction : start + fraction * (end - start);
}

export function union(intervals: Iterable<Interval | null>): Interval | null {
  let result: Interval | null = null;
  for (const interval of intervals) {
    if (!interval || !Number.isFinite(interval[0]) || !Number.isFinite(interval[1])) continue;
    result = result ? [Math.min(result[0], interval[0]), Math.max(result[1], interval[1])] : interval;
  }
  return result;
}
