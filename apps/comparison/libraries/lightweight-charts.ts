import { createChart, LineSeries, type LineData, type UTCTimestamp } from 'lightweight-charts';
import { COLOR, SIZE, type Columns, type Library } from '../library.ts';

const toRows = ({ x, y }: Columns): LineData<UTCTimestamp>[] =>
  Array.from(x, (time, i) => ({ time: time as UTCTimestamp, value: y[i]! }));

/** Lines only, over time. */
export default {
  prepare(columns, kind) {
    if (kind === 'scatter') throw new Error('Lightweight Charts has no scatter plots');
    return toRows(columns);
  },
  mount(container, _kind, rows) {
    const chart = createChart(container, {
      ...SIZE,
      // Its limit of half a pixel per row would hide most of a long line.
      timeScale: { minBarSpacing: 1e-4, enableConflation: true, precomputeConflationOnInit: true },
    });
    const line = chart.addSeries(LineSeries, { color: COLOR, lineWidth: 2 });
    line.setData(rows);
    chart.timeScale().fitContent();
    return {
      view: (from, to) => chart.timeScale().setVisibleLogicalRange({ from, to }),
      append(columns) {
        rows.push(...toRows(columns));
        // Its update() takes one row and several milliseconds, so for a batch this is faster.
        line.setData(rows);
        chart.timeScale().fitContent();
      },
      remove: () => chart.remove(),
    };
  },
} satisfies Library<LineData<UTCTimestamp>[]>;
