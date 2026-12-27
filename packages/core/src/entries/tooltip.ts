import './index.ts';
import { ChartTooltip } from '../elements/tooltip.ts';
import { define } from '../elements/part.ts';

export { ChartTooltip };

declare global {
  interface HTMLElementTagNameMap {
    'chart-tooltip': ChartTooltip;
  }
}

define('chart-tooltip', ChartTooltip);
