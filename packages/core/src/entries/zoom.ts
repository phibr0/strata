import './index.ts';
import { ChartZoom } from '../elements/zoom.ts';
import { define } from '../elements/part.ts';

export { ChartZoom };

declare global {
  interface HTMLElementTagNameMap {
    'chart-zoom': ChartZoom;
  }
}

define('chart-zoom', ChartZoom);
