import { LISTED, type Active, type ActiveEntry } from './active.ts';
import type { ChartModel, SeriesInput, SeriesModel } from './model.ts';

export function summarize(model: ChartModel): string {
  const { x, values, series, locale } = model;
  const { messages } = locale;
  const [from, to] = x.domain;
  const band = series[0]?.x.kind === 'category';
  const start = x.format(band ? Math.ceil(from - 1e-9) : from) || x.format(from + 0.5);
  const end = x.format(band ? Math.floor(to + 1e-9) : to) || x.format(to - 0.5);
  const lines = series.map(({ input: { label, spec }, columns, rows, axis }) => {
    const { format } = values[axis]!;
    const extents = columns.slice(spec.grid ? 1 : 0).flatMap((column) => column.extent(rows) ?? []);
    const count = rows[1] - rows[0];
    const points = messages.points(count, locale.number().format(count));
    const name = messages.kinds[spec.kind] ?? spec.kind.replaceAll('-', ' ');
    return extents.length > 0
      ? messages.seriesValues(label, name, points, format(Math.min(...extents)), format(Math.max(...extents)))
      : messages.series(label, name, points);
  });
  return [messages.range(start, end), ...lines].join(' ');
}

export function describeActive(model: ChartModel, active: Active): string {
  const [lead] = active;
  if (!lead) return model.locale.messages.explore;
  const values = active
    .slice(0, LISTED)
    .map(({ series, row }) => `${series.input.label} ${formatValue(model, series, row)}`);
  return `${formatPlace(model, lead)}: ${model.locale.list(values)}`;
}

export function rampEnds(model: ChartModel | null, input: SeriesInput): { low: string; high: string } | null {
  const series = input.spec.grid && model?.series.find((item) => item.input === input);
  const range = series && series.columns[1]!.extent(series.rows);
  if (!range) return null;
  const [low, high] = range.map(model!.values[series.axis]!.format);
  return { low: low!, high: high! };
}

export function formatPlace(
  { x, values }: ChartModel,
  { series, x: at, y }: Pick<ActiveEntry, 'series' | 'x' | 'y'>,
): string {
  const { spec } = series.input;
  if (spec.interval) return `${x.format(at - series.step / 2)} – ${x.format(at + series.step / 2)}`;
  return spec.grid ? `${x.format(at)}, ${values[series.axis]!.scale.format(y)}` : x.format(at);
}

export function formatValue(
  { locale, values }: ChartModel,
  { input, columns, axis, drawn: { ends } }: SeriesModel,
  row: number,
): string {
  const { spec } = input;
  const { format } = values[axis]!;
  const numbers = columns.slice(spec.grid ? 1 : 0).map((column) => column.at(row));
  if (numbers.some(Number.isNaN)) return locale.messages.noValue;
  if (spec.slices) {
    const share = locale.number({ style: 'percent', maximumFractionDigits: 1 });
    return `${format(numbers[0]!)} · ${share.format(ends[1].at(row) - ends[0].at(row))}`;
  }
  if (numbers.length < 3) return numbers.map(format).join(' – ');
  const names = spec.columns.slice(spec.grid ? 1 : 0).map((name) => locale.messages.columns[name] ?? name);
  return numbers.map((number, i) => `${names[i]} ${format(number)}`).join(' · ');
}
