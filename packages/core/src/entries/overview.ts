import './index.ts';
import { ChartOverview } from '../elements/overview.ts';
import { define } from '../elements/part.ts';

export { ChartOverview };

declare global {
  interface HTMLElementTagNameMap {
    'chart-overview': ChartOverview;
  }
}

define('chart-overview', ChartOverview);
