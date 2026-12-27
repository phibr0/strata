import './index.ts';
import { ChartAxis } from '../elements/axis.ts';
import { define } from '../elements/part.ts';

export type { Side } from '../chart/ticks.ts';
export { ChartAxis };

declare global {
  interface HTMLElementTagNameMap {
    'chart-axis': ChartAxis;
  }
}

define('chart-axis', ChartAxis);
