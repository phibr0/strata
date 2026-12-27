import { position } from '../scale/scale.ts';
import type { Frame, GeometrySource } from './geometry.ts';

/** Distances along a line, and one of its points to recognize it by in the next frame. */
export interface Trail {
  readonly lengths: Float32Array<ArrayBuffer>;
  readonly anchor: { readonly x: number; readonly length: number };
}

/**
 * How many pixels a line has run at each of its points. Dashes would crawl
 * while panning if they started at the edge of the view, so a point both
 * frames share keeps its distance.
 */
export function dashLengths(
  points: Float32Array,
  { x, y }: Frame,
  { series, scene }: GeometrySource,
  last: Trail | null,
): Trail {
  const count = points.length / 2;
  const lengths = new Float32Array(count);
  if (count === 0) return { lengths, anchor: { x: 0, length: 0 } };
  const valueOf = (i: number): number => x[0] + points[i * 2]! * (x[1] - x[0]);
  const place = (i: number): readonly [number, number] => [
    position(valueOf(i), scene.x, { log: series.log[0] }) * scene.width,
    position(y[0] + points[i * 2 + 1]! * (y[1] - y[0]), series.y, { log: series.log[1] }) * scene.height,
  ];
  const isStepped = series.choice > 1;
  let total = 0;
  let before = place(0);
  for (let i = 1; i < count; i++) {
    const point = place(i);
    const [across, up] = [point[0] - before[0], point[1] - before[1]];
    const distance = isStepped ? Math.abs(across) + Math.abs(up) : Math.hypot(across, up);
    // Gaps are far outside the plot.
    total += distance < 1e6 ? distance : 0;
    lengths[i] = total;
    before = point;
  }
  const tolerance = ((scene.x[1] - scene.x[0]) / scene.width) * 1e-2;
  let shared = Math.floor(count / 2);
  let shift = 0;
  for (let i = 0; last && i < count; i++) {
    if (Math.abs(valueOf(i) - last.anchor.x) > tolerance) continue;
    [shared, shift] = [i, last.anchor.length - lengths[i]!];
    break;
  }
  if (shift !== 0) for (let i = 0; i < count; i++) lengths[i]! += shift;
  // Once the shared point nears an edge, the one in the middle takes over.
  const nearEdge = shared < count / 4 || shared > (count * 3) / 4;
  const next = nearEdge ? Math.floor(count / 2) : shared;
  return { lengths, anchor: { x: valueOf(next), length: lengths[next]! } };
}
