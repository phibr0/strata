import { extendTraces, newPlot, purge, relayout } from 'plotly.js-gl2d-dist-min';
import { COLOR, RADIUS, SIZE, type Columns, type Library } from '../library.ts';

/** Its smallest build that draws through WebGL. */
export default {
  prepare: (columns) => columns,
  async mount(container, kind, { x, y }) {
    const element = document.createElement('div');
    container.append(element);
    await newPlot(
      element,
      [
        {
          type: 'scattergl',
          x,
          y,
          ...(kind === 'line'
            ? { mode: 'lines', line: { color: COLOR, width: 2 } }
            : { mode: 'markers', marker: { color: COLOR, size: RADIUS * 2 } }),
        },
      ],
      { ...SIZE, margin: { l: 48, r: 16, t: 16, b: 32 }, hovermode: kind === 'line' ? 'x' : 'closest' },
      { displayModeBar: false },
    );
    return {
      view: (start, end) => void relayout(element, { 'xaxis.range': [start, end] }),
      append: (columns) => void extendTraces(element, { x: [columns.x], y: [columns.y] }, [0]),
      remove() {
        purge(element);
        element.remove();
      },
    };
  },
} satisfies Library<Columns>;
