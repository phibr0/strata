import { curve } from '../curve.ts';
import { patterns } from '../patterns.ts';
import type { SeriesSpec } from '../spec.ts';

export const range = {
  kind: 'range',
  columns: ['low', 'high'],
  options: {},
  choice: curve,
  baseline: null,
  padded: false,
  snap: 'column',
  highlights: false,
  swatch: 'box',
  patterns,
  background: (attribute) =>
    patterns.get(attribute('pattern') ?? '') ?? 'color-mix(in srgb, var(--swatch) 30%, transparent)',
} as const satisfies SeriesSpec;
