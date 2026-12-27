import { ChartGPU, createPipelineCache, type ChartGPUOptions } from 'chartgpu';
import { grow, growing, type GrowingColumns } from '../growing.ts';
import { COLOR, RADIUS, type Kind, type Library } from '../library.ts';

/** Shared by all charts as its documentation suggests, and set up while the page loads. */
const context = (async () => {
  const adapter = (await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }))!;
  const device = await adapter.requestDevice();
  return { adapter, device, pipelineCache: createPipelineCache(device) };
})();

function optionsFor(kind: Kind, { x, y, rows }: GrowingColumns): ChartGPUOptions {
  const data = { x: x.subarray(0, rows), y: y.subarray(0, rows) };
  return {
    theme: 'light',
    animation: false,
    xAxis: { type: 'value' },
    yAxis: { type: 'value' },
    dataZoom: [{ type: 'inside' }],
    legend: { show: false },
    tooltip: { trigger: kind === 'line' ? 'axis' : 'item' },
    // Drawing every point pans a million rows at twice the frame rate of its default sampling.
    series: [
      kind === 'line'
        ? { type: 'line', data, color: COLOR, lineStyle: { width: 2 }, sampling: 'none' }
        : { type: 'scatter', data, color: COLOR, symbolSize: RADIUS, sampling: 'none' },
    ],
  };
}

export default {
  prepare(columns) {
    // Zoom is a share of the range of x.
    let [low, high] = [Infinity, -Infinity];
    for (const value of columns.x) [low, high] = [Math.min(low, value), Math.max(high, value)];
    return { columns: growing(columns), low, high };
  },
  async mount(container, kind, { columns, low, high }) {
    const chart = await ChartGPU.create(container, optionsFor(kind, columns), await context);
    let frames = 0;
    chart.onPerformanceUpdate(() => frames++);
    const share = (value: number): number => ((value - low) / (high - low)) * 100;
    return {
      view: (from, to) => chart.setZoomRange(share(from), share(to)),
      append(more) {
        if (kind === 'line') return chart.appendData(0, { x: more.x, y: more.y });
        // Version 0.4.0 draws only some of the dots that were appended, however it is told to.
        grow(columns, more);
        chart.setOption(optionsFor(kind, columns));
      },
      remove: () => chart.dispose(),
      frames: () => frames,
    };
  },
} satisfies Library<{ columns: GrowingColumns; low: number; high: number }>;
