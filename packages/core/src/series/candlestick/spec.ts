import type { SeriesSpec } from '../spec.ts';

export const candlestick = {
  kind: 'candlestick',
  columns: ['open', 'high', 'low', 'close'],
  lanes: [2, 1, 0, 3],
  options: { thickness: 1e5, radius: 1, gap: 2, width: 1.5 },
  choice: { name: 'variant', values: ['candle', 'ohlc'] },
  baseline: null,
  padded: true,
  snap: 'column',
  highlights: true,
  swatch: 'box',
  // The two halves of the swatch look like a rising and a falling candle.
  background: () =>
    'linear-gradient(90deg, var(--chart-rise) 2px, var(--chart-surface) 0 3px, var(--chart-rise) 0 5px, #0000 0 6px, var(--chart-fall) 0)',
  palette: ['--chart-rise', '--chart-fall'],
} as const satisfies SeriesSpec;
