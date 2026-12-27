import type { Column } from '../data/reader.ts';
import type { Locale } from '../locale/locale.ts';
import { position, type Interval } from '../scale/scale.ts';
import type { ChartModel, Dimension } from './model.ts';
import { isSecondary } from './ticks.ts';

/** Numbers, ISO dates or categories, as an element's attributes or the server's options give them. */
export interface AnnotationInput {
  readonly x?: number | string | null;
  readonly y?: number | string | null;
  readonly x2?: number | string | null;
  readonly y2?: number | string | null;
  /** Side of the value axis that `y` belongs to. */
  readonly axis?: string | null;
}

export interface PlacedAnnotation {
  readonly shape: 'across' | 'down' | 'band' | 'point';
  /** Distances from the edges of the plot as fractions, in the order of CSS `inset`. */
  readonly inset: readonly [top: number, right: number, bottom: number, left: number];
  readonly value: string;
}

type Text = number | string | null | undefined;

/** Values the axes have to include for the annotation to be visible. */
export function reachOf({ y, y2, axis }: AnnotationInput): (readonly [axis: number, value: number])[] {
  return [y, y2]
    .map((value) => numberFrom(value))
    .filter(Number.isFinite)
    .map((value) => [Number(isSecondary(axis)), value]);
}

/** Null if it is out of view, or its values do not exist on the axes. */
export function placeAnnotation(
  { x, x2, y, y2, axis }: AnnotationInput,
  model: ChartModel,
  shown: { readonly x: Interval; readonly values: readonly Interval[]; readonly horizontal: boolean },
): PlacedAnnotation | null {
  const { locale, series } = model;
  const index = Math.min(Number(isSecondary(axis)), model.values.length - 1);
  const grid = series.find((item) => item.axis === index && item.input.spec.grid);
  const along = place([x, x2], series[0]!.x, model.x, shown.x, locale);
  const up = place([y, y2], grid?.y, model.values[index]!, shown.values[index]!, locale);
  if (!along || !up || (!along.text && !up.text)) return null;
  const [across, down] = shown.horizontal ? [up, along] : [along, up];
  // Values grow upwards and x runs downwards, but CSS measures both from the top.
  const [start, end] = down.span;
  const [top, bottom] = shown.horizontal ? [start, 1 - end] : [1 - end, start];
  const isBand = [along, up].some(({ isRange }) => isRange);
  return {
    shape: isBand ? 'band' : !across.text ? 'across' : !down.text ? 'down' : 'point',
    inset: [top, 1 - across.span[1], bottom, across.span[0]],
    value: [along.text, up.text].filter(Boolean).join(', '),
  };
}

interface Placed {
  readonly span: Interval;
  readonly isRange: boolean;
  /** Empty where the annotation says nothing about this axis, and so covers all of it. */
  readonly text: string;
}

function place(
  ends: readonly [Text, Text],
  column: Column | undefined,
  { scale }: Dimension,
  shown: Interval,
  locale: Locale,
): Placed | null {
  const given = ends.filter(isGiven);
  if (given.length === 0) return { span: [0, 1], isRange: false, text: '' };
  const values = given.map((end) => valueIn(end, column, locale)).toSorted((a, b) => a - b);
  if (values.some(Number.isNaN)) return null;
  const isRange = values.length === 2;
  // A range of categories includes the whole width of the first and the last one.
  const margin = isRange && column?.kind === 'category' ? 0.5 : 0;
  const [start = 0, end = start] = [values[0]! - margin, values.at(-1)! + margin].map((value) =>
    position(value, shown, scale),
  );
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < -1e-6 || start > 1 + 1e-6) return null;
  const inView = (fraction: number): number => Math.min(1, Math.max(0, fraction));
  return { span: [inView(start), inView(end)], isRange, text: values.map(scale.format).join(' – ') };
}

function valueIn(input: number | string, column: Column | undefined, { timeZone }: Locale): number {
  const number = numberFrom(input);
  if (column?.kind === 'category') {
    const index = column.categories.indexOf(String(input));
    return index < 0 ? Number.NaN : index;
  }
  if (typeof input === 'number' || !Number.isNaN(number)) return number;
  if (column?.kind !== 'instant' && column?.kind !== 'plain') return Number.NaN;
  try {
    if (/[T ].*(Z|[+-]\d\d)/i.test(input)) return Temporal.Instant.from(input).epochMilliseconds;
    const zone = column.kind === 'plain' ? 'UTC' : timeZone;
    return Temporal.PlainDateTime.from(input).toZonedDateTime(zone).epochMilliseconds;
  } catch {
    return Number.NaN;
  }
}

function numberFrom(input: Text): number {
  return isGiven(input) ? Number(input) : Number.NaN;
}

function isGiven(input: Text): input is number | string {
  return typeof input === 'string' ? input.trim() !== '' : input !== null && input !== undefined;
}
