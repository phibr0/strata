import { SIZE } from './library.ts';

export interface Point {
  x: number;
  y: number;
}

/** Keeps the first, lowest, highest and last point per pixel, as TanStack's large data guide suggests. */
export function envelope(points: readonly Point[], start = -Infinity, end = Infinity): Point[] {
  const at = (x: number): number => {
    let [low, high] = [0, points.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (points[middle]!.x < x) low = middle + 1;
      else high = middle;
    }
    return low;
  };
  const [from, to] = [Math.max(0, at(start) - 1), Math.min(points.length, at(end) + 1)];
  if (to - from <= SIZE.width * 4) return points.slice(from, to);
  const result: Point[] = [];
  for (let pixel = 0; pixel < SIZE.width; pixel++) {
    const first = from + Math.floor(((to - from) * pixel) / SIZE.width);
    const last = from + Math.floor(((to - from) * (pixel + 1)) / SIZE.width) - 1;
    let [lowest, highest] = [first, first];
    for (let i = first; i <= last; i++) {
      if (points[i]!.y < points[lowest]!.y) lowest = i;
      if (points[i]!.y > points[highest]!.y) highest = i;
    }
    const kept = [...new Set([first, lowest, highest, last])].sort((a, b) => a - b);
    result.push(...kept.map((i) => points[i]!));
  }
  return result;
}

export const toPoints = ({ x, y }: { x: Float64Array; y: Float32Array }): Point[] =>
  Array.from(x, (value, i) => ({ x: value, y: y[i]! }));
