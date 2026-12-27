import { optionOf } from './options.ts';
import type { Attributes } from './spec.ts';

/** How a line gets from one point to the next, in the order `trace` in curve.wgsl counts them. */
export const curve = {
  name: 'curve',
  values: ['straight', 'smooth', 'step', 'step-before', 'step-after'],
} as const;

/** Most marks per point for each of them. */
export const CURVE_PARTS = [1, 64, 3, 3, 3];

export function dashedSwatch(attribute: Attributes): string | undefined {
  const [dash = 0, gap = 0] = optionOf(attribute, 'dash', [0, 0]);
  return dash > 0 && gap > 0
    ? `repeating-linear-gradient(90deg, var(--swatch) 0 ${dash}px, #0000 0 ${dash + gap}px)`
    : undefined;
}
