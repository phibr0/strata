import type { Interval } from '../scale/scale.ts';

/** Smallest fraction of the full range the view can show. */
const MIN_SPAN = 1e-6;

/** Returns null, meaning everything, once the view covers all of the data. */
export function clamp([start, end]: Interval, full: Interval): Interval | null {
  const range = full[1] - full[0];
  const span = Math.max(range * MIN_SPAN, end - start);
  if (span >= range) return null;
  const from = Math.min(full[1] - span, Math.max(full[0], start));
  return [from, from + span];
}
