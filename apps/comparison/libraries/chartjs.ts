import {
  Chart,
  Decimation,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  ScatterController,
  Tooltip,
} from 'chart.js';
import { toPoints, type Point } from '../envelope.ts';
import { COLOR, RADIUS, SIZE, type Library } from '../library.ts';

Chart.register(
  Decimation,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  ScatterController,
  Tooltip,
);

export default {
  // Without parsing, Chart.js relies on points in ascending order of x.
  prepare: (columns, kind) =>
    kind === 'line' ? toPoints(columns) : toPoints(columns).sort((a, b) => a.x - b.x),
  mount(container, kind, points) {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [SIZE.width, SIZE.height];
    container.append(canvas);
    const line = kind === 'line';
    const chart = new Chart(canvas, {
      type: kind,
      data: {
        datasets: [
          {
            data: points,
            borderColor: COLOR,
            backgroundColor: COLOR,
            borderWidth: line ? 2 : 0,
            pointRadius: line ? 0 : RADIUS,
          },
        ],
      },
      options: {
        responsive: false,
        animation: false,
        parsing: false,
        normalized: true,
        spanGaps: true,
        interaction: line
          ? { mode: 'nearest', axis: 'x', intersect: false }
          : { mode: 'nearest', intersect: true },
        scales: { x: { type: 'linear', ticks: { maxRotation: 0 } }, y: { type: 'linear' } },
        plugins: { decimation: { enabled: line } },
      },
    });
    return {
      view(start, end) {
        Object.assign(chart.options.scales!['x']!, { min: start, max: end });
        chart.update('none');
      },
      append(columns) {
        const more = toPoints(columns);
        let last = points.length - 1;
        points.push(...more);
        // Dots have to stay in order of x, or it shows only some of them.
        if (!line) {
          more.sort((a, b) => a.x - b.x);
          for (let end = points.length - 1; more.length > 0; end--) {
            points[end] = last >= 0 && points[last]!.x > more.at(-1)!.x ? points[last--]! : more.pop()!;
          }
        }
        chart.update('none');
      },
      remove() {
        chart.destroy();
        canvas.remove();
      },
    };
  },
} satisfies Library<Point[]>;
