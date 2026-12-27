import type { Table } from '@strata/core';
import type { Side } from '@strata/core/axis';
import { renderChart, type AnnotationOptions, type SeriesOptions } from '@strata/core/ssr';

// Examples are flat and well-formed, so a few patterns read them on a server without a DOM, too.
const CHART = /<chart-root((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/chart-root>/g;
const PART = /<([a-z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
const ATTRIBUTE = /([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

const attributesOf = (text: string): Record<string, string> =>
  Object.fromEntries(
    [...text.matchAll(ATTRIBUTE)].map(([, name, double, single, plain]) => [
      name!,
      double ?? single ?? plain ?? '',
    ]),
  );

function withNumbers(
  attributes: Record<string, string>,
  names: readonly string[],
): Record<string, string | number> {
  const given = names.filter((name) => attributes[name]);
  return { ...attributes, ...Object.fromEntries(given.map((name) => [name, Number(attributes[name])])) };
}

/** Renders every chart in some markup as a server would, from its attributes alone. */
export function renderOnServer(markup: string, data: Table, lang: string, zone: string): string {
  return markup
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(CHART, (_, attributes: string, content: string) =>
      render(attributesOf(attributes), content, data, lang, zone),
    );
}

function render(
  root: Record<string, string>,
  content: string,
  data: Table,
  pageLang: string,
  zone: string,
): string {
  const { label = 'Chart', lang = pageLang, timezone = zone, unit, horizontal, ...attributes } = root;
  const parts = [...content.matchAll(PART)].map(([, tag, text]) => ({
    tag: tag!,
    attributes: attributesOf(text!),
  }));
  const all = (tag: string): Record<string, string>[] =>
    parts.filter((part) => part.tag === tag).map((part) => part.attributes);
  const has = (tag: string): boolean => all(tag).length > 0;
  const [legend] = all('chart-legend');
  const [labels] = all('chart-labels');
  const [table] = all('chart-table');
  const [link] = all('chart-link');
  return renderChart({
    label,
    data,
    lang,
    timeZone: timezone,
    ...(unit && { unit }),
    horizontal: horizontal !== undefined,
    series: parts.flatMap(({ tag, attributes: { x = '', label: name, axis, stack, hidden, ...rest } }) => {
      const kind = /^chart-(.+)-series$/.exec(tag)?.[1];
      const given = Object.entries({ label: name, axis, stack }).filter(([, value]) => value);
      // Column names are attributes too, and which ones there are depends on the kind.
      const series = {
        ...rest,
        kind,
        x,
        hidden: hidden !== undefined,
        attributes: rest,
        ...Object.fromEntries(given),
      };
      return kind ? [series as unknown as SeriesOptions] : [];
    }),
    axes: all('chart-axis').map(({ side = 'bottom', grid, ...rest }) => ({
      ...withNumbers(rest, ['ticks', 'min', 'max']),
      side: side as Side,
      grid: grid !== undefined,
    })),
    annotations: all('chart-annotation') as AnnotationOptions[],
    labels: labels ? labels['names'] === undefined || 'names' : false,
    legend: legend ? legend['side'] !== 'bottom' || 'bottom' : false,
    overview: has('chart-overview'),
    tooltip: has('chart-tooltip'),
    table: table !== undefined,
    zoom: has('chart-zoom'),
    ...(link && { link: link['group'] ?? '' }),
    attributes,
  });
}
