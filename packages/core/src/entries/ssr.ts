import { placeAnnotation, reachOf, type AnnotationInput } from '../chart/annotation.ts';
import { rampEnds } from '../chart/describe.ts';
import { barLabels, endLabels } from '../chart/labels.ts';
import { resolveModel, X_TICKS, Y_TICKS, type SeriesInput, type ViewInput } from '../chart/model.ts';
import { isSecondary, placeTicks, showsValues, type Side } from '../chart/ticks.ts';
import type { Table } from '../data/table.ts';
import { annotationContent, annotationMarkup } from '../elements/markup/annotation.ts';
import { axisMarkup } from '../elements/markup/axis.ts';
import { labelsContent, labelsMarkup } from '../elements/markup/labels.ts';
import { LEGEND, rampMarkup } from '../elements/markup/legend.ts';
import { overviewMarkup } from '../elements/markup/overview.ts';
import { rootMarkup, SERIES } from '../elements/markup/root.ts';
import { escapeHtml, swatchMarkup } from '../elements/markup/shared.ts';
import { TABLE_ROWS, tableContent, tableMarkup } from '../elements/markup/table.ts';
import { TOOLTIP } from '../elements/markup/tooltip.ts';
import { Locale } from '../locale/locale.ts';
import { log } from '../scale/log.ts';
import { defineScale } from '../scale/named.ts';
import { paramsOf } from '../series/options.ts';
import type { Attributes, SeriesSpec } from '../series/spec.ts';
import { specs, type SeriesKind } from '../series/specs.ts';

// Nothing is downloaded on a server, so every scale is there.
defineScale('log', log);

/** Height of a label as a share of the plot, at the default size. Scripts later use the real one. */
const LABEL_SHARE = 0.065;

export { defineMessages, type Messages } from '../locale/messages.ts';

export type { SeriesKind };

interface CommonSeriesOptions {
  readonly x: string;
  readonly label?: string;
  /** `right` is the second value axis, or `top` in a horizontal chart. */
  readonly axis?: Side;
  /** Series with the same name here stand on top of each other. */
  readonly stack?: string;
  /** Leaves it out until the reader adds it in the legend. */
  readonly hidden?: boolean;
  /** Extra attributes for the element, such as `width` or `style`. */
  readonly attributes?: Readonly<Record<string, string>>;
}

/** What each chart type needs: `y` for most, or `low` and `high` for ranges. */
export type SeriesOptions = {
  [Kind in SeriesKind]: CommonSeriesOptions & { readonly kind: Kind } & {
    readonly [Column in (typeof specs)[Kind]['columns'][number]]: string;
  };
}[SeriesKind];

export interface AxisOptions {
  readonly side: Side;
  readonly label?: string;
  readonly grid?: boolean;
  /** Roughly how many ticks to show. */
  readonly ticks?: number;
  /** Unit of its values, if it differs from the chart's. */
  readonly unit?: string;
  readonly min?: number;
  readonly max?: number;
  readonly scale?: 'linear' | 'percent' | 'log';
}

/** `y` or `x` alone gives a line, with `y2` or `x2` a range, and `x` with `y` a point. */
export interface AnnotationOptions extends AnnotationInput {
  readonly label?: string;
  readonly axis?: Side;
}

export interface ChartOptions {
  readonly label: string;
  readonly data: Table;
  /** Language of labels. Written to the element, so the browser formats them the same way. */
  readonly lang?: string;
  /** Time zone of dates. Also written to the element, because the server cannot know the reader's. */
  readonly timeZone?: string;
  /** Unit of the y values, such as `EUR` or `celsius`. */
  readonly unit?: string;
  /** Lets x run from top to bottom, which suits bars with long names. */
  readonly horizontal?: boolean;
  readonly series: readonly SeriesOptions[];
  readonly axes?: readonly AxisOptions[];
  /** `true` places it at the top. */
  readonly legend?: boolean | 'bottom';
  readonly annotations?: readonly AnnotationOptions[];
  /** Values at bars and at the end of lines. `names` adds the names of the lines. */
  readonly labels?: boolean | 'names';
  /** A strip with all data and a window over the visible part. */
  readonly overview?: boolean;
  readonly tooltip?: boolean;
  readonly table?: boolean;
  readonly zoom?: boolean;
  /** Group of charts that share hover and zoom. */
  readonly link?: string;
  /** Extra attributes for `<chart-root>`, such as an id. */
  readonly attributes?: Readonly<Record<string, string>>;
}

/**
 * Renders a chart as HTML with Declarative Shadow DOM. Layout, axes and grid
 * lines show without any script; marks appear once the client sets `data`.
 */
export function renderChart(options: ChartOptions): string {
  const { label, data, series, axes = [], legend, tooltip, table, zoom, link, attributes = {} } = options;
  const { lang = 'en-US', timeZone = 'UTC', unit, horizontal = false } = options;
  const { annotations = [], labels, overview } = options;
  const locale = Locale.of(lang, timeZone);
  let slot = 0;
  const shown = series.map((option) => {
    const { kind, x, axis, stack, hidden = false, attributes: own } = option;
    const spec: SeriesSpec = specs[kind];
    const attribute: Attributes = (name) => own?.[name] ?? null;
    const columns = spec.columns.map((name) => (option as unknown as Record<string, string>)[name]!);
    const input: SeriesInput = {
      spec,
      table: data,
      x,
      columns,
      label: option.label ?? columns[0] ?? x,
      secondary: isSecondary(axis),
      ...(stack && { stack }),
      params: paramsOf(spec, attribute),
    };
    const color = `var(${spec.ink ?? `--chart-series-${Math.min(++slot, 8)}`})`;
    const names = Object.fromEntries(spec.columns.map((name, i) => [name, columns[i]!]));
    const element = {
      ...own,
      x,
      ...names,
      label: input.label,
      ...(axis && { axis }),
      ...(stack && { stack }),
      ...(hidden && { hidden: '' }),
    };
    return { kind, input, hidden, element, swatch: swatchMarkup(spec, color, attribute) };
  });
  const swatchOf = new Map(shown.map(({ input, swatch }) => [input, swatch]));
  const inputs = shown.filter(({ hidden }) => !hidden).map(({ input }) => input);
  const isX = ({ side }: AxisOptions): boolean => !showsValues(side, horizontal);
  const valueAxes = axes.filter((axis) => !isX(axis));
  const second = valueAxes.find(({ side }) => isSecondary(side));
  const first = valueAxes.find(({ side }) => !isSecondary(side)) ?? second;
  const xAxis = axes.find(isX);
  const view: ViewInput = {
    view: null,
    follow: null,
    locale,
    unit: unit ?? null,
    ...(xAxis && { xAxis }),
    valueAxes: [first ?? {}, second ?? {}],
    include: annotations.flatMap(reachOf),
  };
  let model = resolveModel(inputs, view);
  // The page works through large data over several frames, but here it has to be complete.
  while (model?.pending) model = resolveModel(inputs, view);

  const axisElements = axes.map((axis) => {
    const { side, label: title = '', grid = false, ticks: target, unit: own, min, max, scale } = axis;
    const index = Math.min(Number(isSecondary(side)), (model?.values.length ?? 1) - 1);
    const dimension = isX(axis) ? model?.x : model?.values[index];
    const ticks = dimension
      ? placeTicks(dimension, dimension.domain, target ?? (isX(axis) ? X_TICKS : Y_TICKS))
      : [];
    const isShared = isX(axis) || model?.values.length !== 2;
    const swatches = isShared
      ? []
      : model!.series.filter((item) => item.axis === index).map(({ input }) => swatchOf.get(input)!);
    const settings = Object.entries({ ticks: target, unit: own, min, max, scale })
      .filter(([, value]) => value !== undefined)
      .map(([name, value]) => [name, String(value)]);
    return element(
      'chart-axis',
      { side, label: title, ...(grid && { grid: '' }), ...Object.fromEntries(settings) },
      axisMarkup({
        side,
        title,
        grid,
        ticks,
        isX: isX(axis),
        swatches,
        ...(dimension && { labelRoom: dimension.scale.labelRoom }),
      }),
    );
  });
  const frame = {
    x: model?.x.domain ?? ([0, 1] as const),
    values: model?.values.map(({ domain }) => domain) ?? [],
    horizontal,
  };
  const annotationElements = annotations.map((annotation) => {
    const given = Object.entries(annotation).filter(([, value]) => value !== undefined && value !== null);
    return element(
      'chart-annotation',
      Object.fromEntries(given.map(([name, value]) => [name, String(value)])),
      annotationMarkup(
        annotationContent(model && placeAnnotation(annotation, model, frame), annotation.label ?? ''),
      ),
    );
  });
  const values =
    labels && model
      ? labelsContent(
          barLabels(model, frame),
          endLabels(model, frame, horizontal ? 0 : LABEL_SHARE),
          horizontal,
          (input) =>
            swatchOf.get(input)! + (labels === 'names' ? `<bdi>${escapeHtml(input.label)}</bdi> ` : ''),
        )
      : '';
  const legendItems = legend
    ? shown.flatMap(({ swatch, input, hidden }) => {
        const sliced = input.spec.slices && model?.series.find((item) => item.input === input);
        if (sliced) {
          const { x, rows } = sliced;
          return Array.from({ length: rows[1] - rows[0] }, (_, i) => {
            const name = x.categories[x.at(rows[0] + i)]!;
            const { spec } = input;
            const token = name === locale.messages.other ? spec.ink : spec.palette![i];
            return `<button part="item" aria-pressed="true">${swatchMarkup(spec, `var(${token})`, () => null)}<span>${escapeHtml(name)}</span></button>`;
          });
        }
        const ends = rampEnds(model, input);
        return `<button part="item" aria-pressed="${!hidden}">${swatch}<span>${escapeHtml(input.label)}</span>${ends ? rampMarkup(ends) : ''}</button>`;
      })
    : [];
  const parts = [
    ...axisElements,
    ...shown.map(({ kind, element: own }) => element(`chart-${kind}-series`, own, SERIES)),
    ...annotationElements,
    labels && element('chart-labels', labels === 'names' ? { names: '' } : {}, labelsMarkup(values)),
    overview && element('chart-overview', {}, overviewMarkup(locale.messages)),
    legend &&
      element('chart-legend', legend === 'bottom' ? { side: 'bottom' } : {}, LEGEND + legendItems.join('')),
    tooltip && element('chart-tooltip', {}, TOOLTIP),
    table &&
      element('chart-table', {}, tableMarkup(locale.messages, model ? tableContent(model, TABLE_ROWS) : '')),
    zoom && '<chart-zoom></chart-zoom>',
    link && `<chart-link group="${escapeHtml(link)}"></chart-link>`,
  ];
  const own = {
    ...attributes,
    label,
    lang,
    timezone: timeZone,
    ...(unit && { unit }),
    ...(horizontal && { horizontal: '' }),
  };
  const notice = `<noscript class="status" part="status">${escapeHtml(locale.messages.noScript)}</noscript>`;
  return element('chart-root', own, rootMarkup(locale.messages) + notice, parts.filter(Boolean).join('\n'));
}

function element(
  tag: string,
  attributes: Readonly<Record<string, string>>,
  shadow: string,
  content = '',
): string {
  const list = Object.entries(attributes)
    .filter(([name]) => /^[a-z][a-z0-9-]*$/i.test(name))
    .map(([name, value]) => ` ${name}="${escapeHtml(value)}"`);
  return `<${tag}${list.join('')}><template shadowrootmode="open">${shadow}</template>${content}</${tag}>`;
}
