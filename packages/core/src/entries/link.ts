import './index.ts';
import { ChartLink } from '../elements/link.ts';
import { define } from '../elements/part.ts';

export { ChartLink };

declare global {
  interface HTMLElementTagNameMap {
    'chart-link': ChartLink;
  }
}

define('chart-link', ChartLink);
