import { beforeEach, expect, test } from 'vite-plus/test';
import { page, userEvent } from 'vite-plus/test/browser';
import { Table, type ChartRoot } from '../src/entries/all.ts';
import { renderChart } from '../src/entries/ssr.ts';
import { drawn, emulate, mount } from './harness.ts';

/** Reference images live next to this file. Update them with `vp run test:visual:update`. */

const SIZE = 'width: 600px; height: 320px; padding: 16px; background: var(--chart-surface)';
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];
const budget = Table.create({
  month: months,
  revenue: [42_000, 31_000, 48_000, 53_000, 50_000, 61_000],
  cost: [35_000, 34_000, 36_000, 38_000, 37_000, 41_000],
  target: [40_000, 42_000, 44_000, 46_000, 48_000, 50_000],
});
const BUDGET = `
  <chart-legend></chart-legend>
  <chart-axis side="bottom"></chart-axis><chart-axis side="left" grid></chart-axis>
  <chart-bar-series x="month" y="revenue" label="Revenue"></chart-bar-series>
  <chart-bar-series x="month" y="cost" label="Cost"></chart-bar-series>
  <chart-line-series x="month" y="target" label="Target"></chart-line-series>
  <chart-tooltip></chart-tooltip>`;

async function show(html: string, data: Table, size = SIZE): Promise<ChartRoot> {
  const chart = mount(html, size);
  chart.data = data;
  await drawn(chart);
  return chart;
}

const frame = (chart: ChartRoot) => page.elementLocator(chart.closest('[style]:not(chart-root)')!);

beforeEach(async () => {
  document.documentElement.style.colorScheme = '';
  document.body.style.margin = '0';
  // Otherwise text is bolder or thinner depending on a setting of the Mac.
  document.documentElement.style.setProperty('-webkit-font-smoothing', 'antialiased');
  await userEvent.unhover(document.body);
});

test.each(['light', 'dark'])('bars and a line, %s', async (scheme) => {
  await emulate('colorScheme', scheme);
  document.documentElement.style.colorScheme = scheme;
  const chart = await show(`<chart-root lang="en-US" unit="EUR">${BUDGET}</chart-root>`, budget);
  await expect(frame(chart)).toMatchScreenshot(`bars-and-line-${scheme}`);
});

test.each(['light', 'dark'])('pattern fills, %s', async (scheme) => {
  document.documentElement.style.colorScheme = scheme;
  const patterns = ['stripes', 'stripes-back', 'cross', 'dots', ''];
  const series = patterns.map((name) => {
    const pattern = name && ` pattern="${name}"`;
    return `<chart-bar-series x="x" y="${name || 'solid'}"${pattern}></chart-bar-series>`;
  });
  const chart = await show(
    `<chart-root lang="en-US"><chart-legend></chart-legend>${series.join('')}
    <chart-axis side="left" grid></chart-axis><chart-tooltip></chart-tooltip></chart-root>`,
    Table.create({
      x: ['a', 'b'],
      ...Object.fromEntries(patterns.map((name, i) => [name || 'solid', [6 + i, -4 - i]])),
    }),
  );
  await expect(frame(chart)).toMatchScreenshot(`patterns-${scheme}`);
});

test.each([
  ['forced-colors', 'forcedColors', 'active'],
  ['prefers-contrast', 'contrast', 'more'],
] as const)('high contrast through %s', async (name, feature, value) => {
  await emulate(feature, value);
  const chart = await show(`<chart-root lang="en-US" unit="EUR">${BUDGET}</chart-root>`, budget);
  await expect(frame(chart)).toMatchScreenshot(name);
});

test('right to left, in Arabic', async () => {
  const chart = await show(
    `<div dir="rtl" lang="ar-EG" style="height: 100%"><chart-root unit="EUR">${BUDGET.replace(
      'Revenue',
      'الإيرادات',
    )
      .replace('Cost', 'التكلفة')
      .replace('Target', 'الهدف')}</chart-root></div>`,
    Table.create({
      month: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو'],
      revenue: [42_000, 31_000, 48_000, 53_000, 50_000, 61_000],
      cost: [35_000, 34_000, 36_000, 38_000, 37_000, 41_000],
      target: [40_000, 42_000, 44_000, 46_000, 48_000, 50_000],
    }),
  );
  await expect(page.elementLocator(chart.parentElement!.parentElement!)).toMatchScreenshot('right-to-left');
});

test('tooltip and marker on a German time series', async () => {
  const start = Temporal.Instant.from('2026-03-01T00:00Z');
  const chart = await show(
    `<chart-root lang="de-DE" timezone="Europe/Berlin" unit="celsius">
      <chart-axis side="bottom"></chart-axis><chart-axis side="left" grid></chart-axis>
      <chart-line-series x="time" y="inside" label="Innen"></chart-line-series>
      <chart-line-series x="time" y="outside" label="Außen"></chart-line-series>
      <chart-tooltip></chart-tooltip></chart-root>`,
    Table.create({
      time: Array.from({ length: 97 }, (_, i) => start.add({ minutes: i * 15 })),
      inside: Array.from({ length: 97 }, (_, i) => 21 + Math.sin(i / 9)),
      outside: Array.from({ length: 97 }, (_, i) => 6 - 5 * Math.cos((i / 96) * 2 * Math.PI)),
    }),
  );
  await userEvent.hover(chart.plot, { position: { x: 200, y: 100 } });
  await expect.poll(() => chart.active.length).toBe(2);
  await expect(frame(chart)).toMatchScreenshot('time-series-de');
});

test('overlapping scatter series', async () => {
  const points = (cx: number, cy: number) =>
    Array.from({ length: 80 }, (_, i) => {
      const [radius, angle] = [Math.sqrt(i / 80) * 3, i * 2.4];
      return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)] as const;
    });
  const [a, b] = [points(0, 0), points(3, 1)];
  const chart = await show(
    `<chart-root lang="en-US"><chart-legend side="bottom"></chart-legend>
      <chart-axis side="bottom" label="Length"></chart-axis><chart-axis side="left" label="Width" grid></chart-axis>
      <chart-scatter-series x="ax" y="ay" label="First"></chart-scatter-series>
      <chart-scatter-series x="bx" y="by" label="Second"></chart-scatter-series></chart-root>`,
    Table.create({
      ax: a.map(([x]) => x),
      ay: a.map(([, y]) => y),
      bx: b.map(([x]) => x),
      by: b.map(([, y]) => y),
    }),
  );
  await expect(frame(chart)).toMatchScreenshot('scatter');
});

test('a narrow container', async () => {
  const size = SIZE.replace('600px', '260px');
  const chart = await show(`<chart-root lang="en-US" unit="EUR">${BUDGET}</chart-root>`, budget, size);
  await expect(frame(chart)).toMatchScreenshot('narrow');
});

test('server output before any data or script', async () => {
  const chart = mount(
    renderChart({
      label: 'Budget',
      data: budget,
      unit: 'EUR',
      series: [
        { kind: 'bar', x: 'month', y: 'revenue', label: 'Revenue' },
        { kind: 'line', x: 'month', y: 'target', label: 'Target' },
      ],
      axes: [{ side: 'bottom' }, { side: 'left', grid: true }],
      legend: true,
    }),
    SIZE,
  );
  await expect(frame(chart)).toMatchScreenshot('server-output');
});
