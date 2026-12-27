import { formatPlace, formatValue } from '../../chart/describe.ts';
import type { ChartModel } from '../../chart/model.ts';
import type { Messages } from '../../locale/messages.ts';
import { escapeHtml } from './shared.ts';

export const tableMarkup = ({ table, openTable }: Messages, content = ''): string => /* html */ `<style>
  :host { grid-area: legend-end / left-start / footer-end / right-end; padding-block-start: 0.75rem !important; color: var(--chart-ink); }
  :host(:dir(rtl)) { direction: rtl; }
  :host([hidden]) { display: none; }
  summary { cursor: pointer; color: var(--chart-ink-muted); inline-size: fit-content; }
  div { max-block-size: 14rem; overflow: auto; margin-block-start: 0.5rem; }
  table { border-collapse: collapse; inline-size: 100%; font-variant-numeric: tabular-nums; }
  th, td { padding: 0.25rem 0.75rem 0.25rem 0; text-align: end; border-block-end: 1px solid var(--chart-grid); font-weight: inherit; }
  th:first-child { text-align: start; }
  thead th { position: sticky; inset-block-start: 0; background: var(--chart-surface); color: var(--chart-ink-muted); }
  caption { text-align: start; color: var(--chart-ink-muted); padding-block-end: 0.25rem; }
</style>
<details><summary>${escapeHtml(openTable)}</summary><div tabindex="0" role="region" aria-label="${escapeHtml(table)}"><table>${content}</table></div></details>`;

export const TABLE_ROWS = 100;

export function tableContent(model: ChartModel, limit: number): string {
  const { series, values, locale } = model;
  const { messages } = locale;
  const [lead] = series;
  if (!lead) return '';
  // One table can only share an x column; other tables would need their own rows.
  const columns = series
    .filter(({ table, x }) => table === lead.table && x === lead.x)
    .flatMap((item) => {
      const { input, columns: own, axis } = item;
      const { label, spec } = input;
      const { format } = values[axis]!;
      // Where y is a place on a grid, it stands next to x.
      return own.slice(spec.grid ? 1 : 0).map((column, i, { length }) => {
        const name = spec.columns[i] ?? '';
        return {
          title: length > 1 ? `${label} (${messages.columns[name] ?? name})` : label,
          text: (row: number): string => {
            if (Number.isNaN(column.at(row))) return messages.noValue;
            return spec.slices ? formatValue(model, item, row) : format(column.at(row));
          },
        };
      });
    });
  const [start, end] = lead.rows;
  const total = end - start;
  const stride = Math.max(1, Math.ceil(total / limit));
  const { spec, x, columns: names } = lead.input;
  const head = [spec.grid ? `${x}, ${names[0]}` : x, ...columns.map(({ title }) => title)];
  const body = Array.from({ length: Math.ceil(total / stride) }, (_, i) => {
    const row = start + i * stride;
    const place = formatPlace(model, { series: lead, x: lead.x.at(row), y: lead.y.at(row) });
    const cells = columns.map(({ text }) => `<td>${escapeHtml(text(row))}</td>`);
    return `<tr><th scope="row">${escapeHtml(place)}</th>${cells.join('')}</tr>`;
  });
  const [shown, all] = [body.length, total].map((count) => locale.number().format(count));
  const caption = stride === 1 ? messages.rows(total, all!) : messages.sampledRows(shown!, all!);
  const titles = head.map((title) => `<th scope="col">${escapeHtml(title)}</th>`);
  return `<caption>${escapeHtml(caption)}</caption><thead><tr>${titles.join('')}</tr></thead><tbody>${body.join('')}</tbody>`;
}
