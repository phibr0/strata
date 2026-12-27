import './index.ts';
import { ChartLabels } from '../elements/labels.ts';
import { define } from '../elements/part.ts';

export { ChartLabels };

declare global {
  interface HTMLElementTagNameMap {
    'chart-labels': ChartLabels;
  }
}

define('chart-labels', ChartLabels);
