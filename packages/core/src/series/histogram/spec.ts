import { patterns } from '../patterns.ts';
import type { SeriesSpec } from '../spec.ts';
import { bin } from './bins.ts';

export const histogram = {
  kind: 'histogram',
  columns: [],
  // As wide as its range of values, unlike the bar it otherwise is.
  options: { thickness: 1e5, radius: 2, gap: 1, bins: 0 },
  baseline: 0,
  padded: true,
  snap: 'column',
  labels: 'each',
  highlights: true,
  swatch: 'box',
  patterns,
  background: (attribute) => patterns.get(attribute('pattern') ?? ''),
  interval: true,
  derive: (input) => bin(input),
} as const satisfies SeriesSpec;
