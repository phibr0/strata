import { Table, type ChartRoot } from '@strata/core/all';
import * as library from '@strata/core/all';
import '@strata/core/theme.css';
import { describe, expect, onTestFinished, test } from 'vite-plus/test';
import { specs } from '../../../packages/core/src/series/specs.ts';
import { bugs } from '../../../packages/core/test/bugs.ts';
import { parseCsv } from '../examples/csv.ts';
import { sections, type Preset } from '../examples/presets.ts';
import { run } from '../examples/run.ts';
import { renderOnServer } from '../examples/server.ts';

const text = (files: Record<string, string>): string => Object.values(files).join('\n');
const presets = Object.values(sections).flat();
const pages = text(import.meta.glob<string>('../**/*.md', { eager: true, import: 'default', query: '?raw' }));
const components = text(
  import.meta.glob<string>('../.vitepress/theme/*.vue', { eager: true, import: 'default', query: '?raw' }),
);
const sources = text(
  import.meta.glob<string>(['../examples/**/*.ts', '../.vitepress/theme/*.ts'], {
    eager: true,
    import: 'default',
    query: '?raw',
  }),
);
const markup = [
  components.replaceAll(/<template.*?>|<\/template>/g, ''),
  ...presets.map((preset) => preset.markup),
  ...[...pages.matchAll(/^```html\n(.*?)^```/gms)].map(([, code]) => code),
].join('\n');

describe('the docs show', () => {
  const attributesOf = (name: string): readonly string[] =>
    (customElements.get(name) as { observedAttributes?: readonly string[] }).observedAttributes ?? [];
  const parts = Object.values<unknown>(library).flatMap((value) => {
    const isElement = typeof value === 'function' && value.prototype instanceof HTMLElement;
    return (isElement && customElements.getName(value as CustomElementConstructor)) || [];
  });
  const series = Object.keys(specs).map((kind) => `chart-${kind}-series`);
  const template = document.createElement('template');
  template.innerHTML = markup;
  const find = (selector: string): Element | null => template.content.querySelector(selector);

  test('every element and its attributes', () => {
    expect(parts.length).toBeGreaterThan(9);
    const shared = ['x', 'label', 'hidden', 'pattern', 'axis', 'stack'];
    const missing = [
      ...[...parts, ...series].flatMap((name) => [
        name,
        ...attributesOf(name)
          .filter((attribute) => !(series.includes(name) && shared.includes(attribute)))
          .map((attribute) => `${name}[${attribute}]`),
      ]),
      ...shared.map((attribute) => `:is(${series.join()})[${attribute}]`),
    ].filter((selector) => !find(selector));
    expect(missing).toEqual([]);
  });

  test('every value of an attribute with fixed values', () => {
    const wanted = Object.values(specs).flatMap((spec) => {
      const { choice, patterns } = spec as (typeof specs)['area'];
      return [
        ...(choice ? choice.values.map((value) => `[${choice.name}=${value}]`) : []),
        ...(patterns ? [...patterns.keys()].map((name) => `[pattern=${name}]`) : []),
      ];
    });
    const sides = ['top', 'right', 'bottom', 'left'].map((side) => `chart-axis[side=${side}]`);
    const others = [...sides, '[scale=log]', '[scale=percent]', 'chart-legend[side=bottom]'];
    // A candle is the default, so its example does not name it.
    const missing = [...wanted, ...others].filter((selector) => !find(selector));
    expect(missing).toEqual(['[variant=candle]']);
  });

  test('methods, events and what else scripts can do', () => {
    const wanted = [
      'chart-active',
      'chart-view',
      'chart-sample',
      'defineMessages',
      'defineSeries',
      'ChartPart',
      'exportImage',
      'Table.open',
      '.append(',
      '.point(',
      '.zoom(',
      '.pan(',
      '.view = ',
      '.format = ',
      'fullDomain',
      'series.data',
      'capacity',
      '.handle',
    ];
    expect(wanted.filter((text) => !sources.includes(text))).toEqual([]);
  });

  test('every script', () => {
    const files = Object.keys(import.meta.glob('../examples/scripts/*.ts'));
    const used = presets.flatMap(({ script }) => (script ? `../examples/scripts/${script}.ts` : []));
    expect(new Set(used)).toEqual(new Set(files));
  });

  test('every example on a page, and every attribute in the reference', () => {
    const shown = [...pages.matchAll(/^@example (.+)$/gm)].map(([, title]) => title);
    expect(new Set(shown)).toEqual(new Set(presets.map(({ title }) => title)));
    const reference = import.meta.glob<string>('../reference/elements.md', {
      eager: true,
      import: 'default',
      query: '?raw',
    })['../reference/elements.md']!;
    const missing = [...parts, ...series].flatMap((name) => [
      ...(reference.includes(`<${name}>`) ? [] : [name]),
      // Those of a series are in one row, except for the ones all of them share.
      ...attributesOf(name)
        .filter((attribute) => !new RegExp(`\`${attribute}(\`|=)`).test(reference))
        .map((attribute) => `${name}[${attribute}]`),
    ]);
    expect(missing).toEqual([]);
  });
});

function mount(): HTMLElement {
  const host = document.createElement('div');
  host.style.cssText = 'width: 480px';
  document.body.append(host);
  onTestFinished(() => host.remove());
  return host;
}

/** Resolves once every chart has drawn marks, and rejects with what a chart reports instead. */
function drawn(host: HTMLElement): Promise<unknown> {
  const charts = [...host.querySelectorAll('chart-root')];
  expect(charts.length).toBeGreaterThan(0);
  return Promise.all(
    charts.map(
      (chart) =>
        new Promise<void>((resolve, reject) => {
          chart.addEventListener('chart-sample', ({ detail }) => detail.marks > 0 && resolve());
          chart.addEventListener('chart-error', ({ detail }) => reject(new Error(detail)));
          chart.profile = true;
        }),
    ),
  );
}

function look(chart: ChartRoot): string[] {
  const parts = 'chart-axis, chart-legend, chart-labels, chart-annotation, chart-table';
  const { left, top } = chart.getBoundingClientRect();
  return [...chart.querySelectorAll(parts)].flatMap((part) => {
    const walker = document.createTreeWalker(part.shadowRoot!, NodeFilter.SHOW_TEXT);
    const texts: string[] = [];
    while (walker.nextNode()) {
      const { data, parentElement } = walker.currentNode as Text;
      const box = parentElement!.getBoundingClientRect();
      const isShown =
        parentElement!.checkVisibility() && box.width > 0 && parentElement!.localName !== 'style';
      if (!isShown || !data.trim()) continue;
      const place = [box.left - left, box.top - top].map((distance) => Math.round(distance / 4) * 4);
      texts.push(`${part.localName} ${data.trim()} at ${place.join()}`);
    }
    return texts;
  });
}

describe('an example draws', () => {
  const broken = 'When something is wrong';
  const plain = presets.filter(({ script, title }) => !script && title !== broken);

  for (const { title, markup, csv } of plain) {
    test(
      `${title}, as the server rendered it`,
      title === 'Annotations' ? bugs.shiftedLabels : {},
      async () => {
        const host = mount();
        const table = Table.create(parseCsv(csv!));
        host.setHTMLUnsafe(renderOnServer(markup, table, 'en-US', Temporal.Now.timeZoneId()));
        const charts = [...host.querySelectorAll('chart-root')];
        await new Promise(requestAnimationFrame);
        const before = charts.map(look);
        const done = drawn(host);
        for (const chart of charts) chart.data = table;
        await done;
        await new Promise((resolve) => setTimeout(resolve, 50));
        const after = charts.map(look);
        // Linked charts line up their plots, which takes the size of all of them.
        const isLinked = markup.includes('chart-link');
        const textOf = (entry: string): string => entry.replace(/ at \S+$/, '');
        const comparable = (looks: string[][]) =>
          isLinked ? looks.map((entries) => entries.map(textOf)) : looks;
        expect(comparable(after)).toEqual(comparable(before));
      },
    );
  }

  test.each(presets.filter(({ script }) => script).map((preset): [string, Preset] => [preset.title, preset]))(
    '%s, with its script',
    async (_, preset) => {
      const host = mount();
      host.innerHTML = preset.markup;
      run(host, preset);
      await drawn(host);
    },
  );

  test('or says what is wrong', async () => {
    const host = mount();
    const preset = presets.find(({ title }) => title === broken)!;
    host.innerHTML = preset.markup;
    run(host, preset);
    await expect(drawn(host)).rejects.toThrow('onlin');
  });
});
