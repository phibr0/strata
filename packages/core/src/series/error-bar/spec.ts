import type { SeriesSpec } from '../spec.ts';

export const errorBar = {
  kind: 'error-bar',
  columns: ['low', 'high'],
  // The first and third are those of the bars it sits on.
  options: { thickness: 24, cap: 8, gap: 2, width: 1.5 },
  baseline: null,
  padded: true,
  snap: 'column',
  highlights: true,
  swatch: 'line',
  ink: '--chart-ink',
  follows: true,
} as const satisfies SeriesSpec;
