import type { SeriesSpec } from '../spec.ts';
import { middleOf, slice, sliceAt } from './slices.ts';

export const pie = {
  kind: 'pie',
  columns: ['y'],
  // Radius of the hole as a share of the whole, and the distance between slices in pixels.
  options: { inner: 0, gap: 2 },
  baseline: null,
  padded: true,
  snap: 'point',
  hit: sliceAt,
  spot: middleOf,
  highlights: true,
  swatch: 'box',
  slices: true,
  // For the slice that stands for all others.
  ink: '--chart-ink-muted',
  palette: [
    '--chart-series-1',
    '--chart-series-2',
    '--chart-series-3',
    '--chart-series-4',
    '--chart-series-5',
    '--chart-series-6',
    '--chart-series-7',
    '--chart-series-8',
  ],
  derive: slice,
} as const satisfies SeriesSpec;
