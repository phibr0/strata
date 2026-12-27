import { LineChart, ScatterChart } from 'echarts/charts';
import { DataZoomInsideComponent, GridComponent, TooltipComponent } from 'echarts/components';
import { init, use } from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { COLOR, RADIUS, SIZE, STREAMED, type Columns, type Library } from '../library.ts';

use([CanvasRenderer, DataZoomInsideComponent, GridComponent, LineChart, ScatterChart, TooltipComponent]);

/** Dots per frame, as many as possible. Chromium shows none at all when it gets 200,000 at once. */
const PIECE = 125_000;

/** Pairs of x and y in one typed array, the leanest input it takes. */
interface Pairs {
  readonly values: Float64Array;
  rows: number;
}

function add(pairs: Pairs, { x, y }: Columns): void {
  for (let i = 0; i < x.length; i++) {
    pairs.values[pairs.rows * 2] = x[i]!;
    pairs.values[pairs.rows * 2 + 1] = y[i]!;
    pairs.rows++;
  }
}

export default {
  prepare(columns) {
    const pairs = { values: new Float64Array((columns.x.length + STREAMED) * 2), rows: 0 };
    add(pairs, columns);
    return pairs;
  },
  async mount(container, kind, pairs) {
    const chart = init(container, null, SIZE);
    const data = (): Float64Array => pairs.values.subarray(0, pairs.rows * 2);
    const common = { data: data(), dimensions: ['x', 'y'], animation: false };
    let finished = 0;
    const complete = new Promise<void>((resolve) => {
      chart.on('finished', () => {
        finished++;
        resolve();
      });
    });
    chart.setOption({
      animation: false,
      grid: { left: 48, right: 16, top: 16, bottom: 32 },
      xAxis: { type: 'value', min: 'dataMin', max: 'dataMax' },
      yAxis: { type: 'value', scale: true },
      tooltip: kind === 'line' ? { trigger: 'axis' } : { trigger: 'item' },
      dataZoom: [{ type: 'inside' }],
      color: [COLOR],
      series: [
        kind === 'line'
          ? {
              ...common,
              type: 'line',
              progressive: 0,
              showSymbol: false,
              sampling: 'lttb',
              lineStyle: { width: 2 },
            }
          : {
              ...common,
              type: 'scatter',
              symbolSize: RADIUS * 2,
              large: true,
              progressive: PIECE,
              progressiveThreshold: PIECE,
            },
      ],
    });
    // Large scatter plots appear piece by piece, and only the last one completes the picture.
    if (kind === 'scatter') await complete;
    return {
      ...(kind === 'scatter' && { frames: () => finished }),
      view: (startValue, endValue) => chart.dispatchAction({ type: 'dataZoom', startValue, endValue }),
      append(columns) {
        const before = pairs.rows * 2;
        add(pairs, columns);
        // Its way of adding dots without drawing all of them again. The picture stays complete, so every frame counts.
        if (kind === 'scatter') {
          chart.appendData({ seriesIndex: 0, data: pairs.values.slice(before, pairs.rows * 2) });
          finished++;
        } else chart.setOption({ series: [{ data: data() }] });
      },
      remove: () => chart.dispose(),
    };
  },
} satisfies Library<Pairs>;
