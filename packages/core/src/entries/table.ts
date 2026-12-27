import './index.ts';
import { ChartTable } from '../elements/table.ts';
import { define } from '../elements/part.ts';

export { ChartTable };

declare global {
  interface HTMLElementTagNameMap {
    'chart-table': ChartTable;
  }
}

define('chart-table', ChartTable);
