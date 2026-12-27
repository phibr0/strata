import { Table } from '@strata/core';
import '@strata/core/axis';
import '@strata/core/line';
import '@strata/core/scatter';
import '@strata/core/theme.css';
import '@strata/core/tooltip';
import { COLOR, RADIUS, STREAMED, type Columns, type Library } from '../library.ts';

const element = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Record<string, string> = {},
): HTMLElementTagNameMap[K] => {
  const created = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) created.setAttribute(name, value);
  return created;
};

export default {
  prepare: (columns) => columns,
  mount(container, kind, columns) {
    // Copying into shared memory is strata's own work, so it counts.
    const table = Table.create({ x: columns.x, y: columns.y }, { capacity: columns.x.length + STREAMED });
    const chart = element('chart-root', {
      label: 'Comparison',
      style: `block-size: 100%; --chart-series-1: ${COLOR}`,
    });
    chart.append(
      element('chart-axis', { side: 'bottom' }),
      element('chart-axis', { side: 'left', grid: '' }),
      element(`chart-${kind}-series`, {
        x: 'x',
        y: 'y',
        ...(kind === 'scatter' && { radius: `${RADIUS}`, ring: '0' }),
      }),
      element('chart-tooltip'),
    );
    chart.profile = true;
    chart.data = table;
    let frames = 0;
    chart.addEventListener('chart-sample', () => frames++);
    container.append(chart);
    return {
      view: (start, end) => (chart.view = [start, end]),
      append: ({ x, y }) => table.append({ x, y }),
      remove: () => chart.remove(),
      frames: () => frames,
    };
  },
} satisfies Library<Columns>;
