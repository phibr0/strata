import './index.ts';
import { ChartLegend } from '../elements/legend.ts';
import { define } from '../elements/part.ts';

export { ChartLegend };

declare global {
  interface HTMLElementTagNameMap {
    'chart-legend': ChartLegend;
  }
}

define('chart-legend', ChartLegend);
