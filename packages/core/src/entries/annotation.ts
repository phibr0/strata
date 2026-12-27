import './index.ts';
import { ChartAnnotation } from '../elements/annotation.ts';
import { define } from '../elements/part.ts';

export { ChartAnnotation };

declare global {
  interface HTMLElementTagNameMap {
    'chart-annotation': ChartAnnotation;
  }
}

define('chart-annotation', ChartAnnotation);
