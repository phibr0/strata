import { defineChart, dot, lineY } from '@tanstack/charts';
import { mountCanvasChart } from '@tanstack/charts/canvas';
import { scaleLinear } from '@tanstack/charts/scales/linear';
import { tooltip } from '@tanstack/charts/tooltip';
import { toPoints, type Point } from './envelope.ts';
import { COLOR, RADIUS, SIZE, type Library } from './library.ts';

/** Draws on canvas, which its large data guide suggests for many marks. */
export const tanstack = (
  reduce: (points: readonly Point[], start?: number, end?: number) => readonly Point[],
): Library<Point[]> => ({
  prepare: toPoints,
  mount(container, kind, points) {
    const options = (domain?: [number, number]) => {
      const shown = kind === 'line' ? reduce(points, ...(domain ?? [])) : points;
      const channels = { x: 'x', y: 'y' } as const;
      return {
        ...SIZE,
        ariaLabel: 'Comparison',
        definition: defineChart({
          marks: [
            kind === 'line'
              ? lineY(shown, { ...channels, stroke: COLOR, strokeWidth: 2 })
              : dot(shown, { ...channels, fill: COLOR, r: RADIUS }),
          ],
          scales: {
            x: { scale: domain ? scaleLinear().domain(domain) : scaleLinear },
            y: { scale: scaleLinear, nice: true, grid: true },
          },
          clip: true,
          tooltip,
        }),
      };
    };
    const host = mountCanvasChart(container, options());
    return {
      view: (start, end) => host.update(options([start, end])),
      append(columns) {
        points.push(...toPoints(columns));
        host.update(options());
      },
      remove: () => host.destroy(),
    };
  },
});
