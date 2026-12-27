import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import { grow, growing, type GrowingColumns } from '../growing.ts';
import { COLOR, SIZE, type Library } from '../library.ts';

const dataOf = ({ x, y, rows }: GrowingColumns): uPlot.AlignedData => [
  x.subarray(0, rows),
  y.subarray(0, rows),
];

/** Lines only. Its scatter plots are a demo with drawing code of its own. */
export default {
  prepare(columns, kind) {
    if (kind === 'scatter') throw new Error('uPlot has no scatter plots');
    return growing(columns);
  },
  mount(container, _kind, columns) {
    // Its legend shows the values under the pointer, so it takes the place of a tooltip.
    const chart = new uPlot(
      {
        ...SIZE,
        height: SIZE.height - 32,
        scales: { x: { time: false } },
        series: [{}, { stroke: COLOR, width: 2, label: 'y' }],
      },
      dataOf(columns),
      container,
    );
    return {
      view: (min, max) => chart.setScale('x', { min, max }),
      append(more) {
        grow(columns, more);
        chart.setData(dataOf(columns));
      },
      remove: () => chart.destroy(),
    };
  },
} satisfies Library<GrowingColumns>;
