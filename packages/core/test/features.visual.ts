import { beforeEach, expect, test } from 'vite-plus/test';
import { page, userEvent } from 'vite-plus/test/browser';
import { exportImage, Table, type ChartRoot, type ColumnInput } from '../src/entries/all.ts';
import { drawn, emulate, mount } from './harness.ts';

/** One picture per feature in light and dark. Update them with `vp run test:visual:update`. */

const SIZE = 'width: 600px; height: 320px; padding: 16px; background: var(--chart-surface)';
const AXES = '<chart-axis side="bottom"></chart-axis><chart-axis side="left" grid></chart-axis>';
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug'];
const wave = (count: number, at: (i: number) => number): number[] =>
  Array.from({ length: count }, (_, i) => at(i));

const sales = {
  month: months,
  online: [32, 38, 45, 41, 52, 60, 58, 71],
  shops: [54, 50, 52, 47, 44, 46, 41, 38],
  partners: [12, 15, 11, 18, 22, 20, 27, 30],
  returns: [-6, -8, -5, -9, -7, -11, -8, -12],
  margin: [18, 21, 19, 24, 23, 27, 26, 31],
};
const days = wave(60, (i) => i);
const walk = wave(60, (i) => 100 + 14 * Math.sin(i / 6) + 5 * Math.sin(i * 1.7) + i / 3);

const charts: Record<string, readonly [html: string, data: Record<string, ColumnInput>]> = {
  'two-axes': [
    `<chart-root lang="en-US" unit="EUR"><chart-legend></chart-legend>
      <chart-axis side="bottom"></chart-axis><chart-axis side="left" grid label="Sales"></chart-axis>
      <chart-axis side="right" unit="percent" label="Margin"></chart-axis>
      <chart-bar-series x="month" y="online" label="Online"></chart-bar-series>
      <chart-bar-series x="month" y="shops" label="Shops"></chart-bar-series>
      <chart-line-series x="month" y="margin" label="Margin" axis="right"></chart-line-series></chart-root>`,
    sales,
  ],
  'log-axis': [
    `<chart-root lang="en-US"><chart-axis side="bottom"></chart-axis><chart-axis side="left" grid scale="log"></chart-axis>
      <chart-line-series x="x" y="fast"></chart-line-series><chart-line-series x="x" y="slow"></chart-line-series>
      <chart-scatter-series x="x" y="dots"></chart-scatter-series></chart-root>`,
    {
      x: days,
      fast: wave(60, (i) => 10 ** (i / 12)),
      slow: wave(60, (i) => 3 + i * i),
      dots: wave(60, (i) => 20 * 1.1 ** i),
    },
  ],
  'log-log': [
    `<chart-root lang="en-US"><chart-axis side="bottom" scale="log" grid></chart-axis><chart-axis side="left" grid scale="log"></chart-axis>
      <chart-line-series x="x" y="y"></chart-line-series></chart-root>`,
    { x: wave(5000, (i) => 1 + i * 4), y: wave(5000, (i) => 1e6 / (1 + i * 4) ** 1.5) },
  ],
  'other-sides': [
    `<chart-root lang="en-US" unit="meter"><chart-axis side="top" label="Day"></chart-axis>
      <chart-axis side="right" label="Level" grid></chart-axis>
      <chart-line-series x="x" y="y"></chart-line-series></chart-root>`,
    { x: days, y: walk },
  ],
  horizontal: [
    `<chart-root lang="en-US" horizontal unit="EUR"><chart-legend></chart-legend>
      <chart-axis side="left"></chart-axis><chart-axis side="bottom" grid></chart-axis>
      <chart-bar-series x="name" y="a" label="This year"></chart-bar-series>
      <chart-bar-series x="name" y="b" label="Last year"></chart-bar-series></chart-root>`,
    {
      name: ['Office furniture', 'Software licences', 'Travel', 'Training', 'Events and conferences'],
      a: [42_000, 61_000, 18_000, 9_000, 27_000],
      b: [38_000, 52_000, 24_000, 12_000, 21_000],
    },
  ],
  curves: [
    `<chart-root lang="en-US"><chart-legend></chart-legend>${AXES}
      ${['straight', 'smooth', 'step', 'step-before', 'step-after']
        .map((curve) => `<chart-line-series x="x" y="${curve}" curve="${curve}"></chart-line-series>`)
        .join('')}</chart-root>`,
    {
      x: wave(9, (i) => i),
      ...Object.fromEntries(
        ['straight', 'smooth', 'step', 'step-before', 'step-after'].map((name, n) => [
          name,
          [3, 7, 4, 4, 9, 2, 5, 8, 6].map((value) => value + (4 - n) * 9),
        ]),
      ),
    },
  ],
  dashes: [
    `<chart-root lang="en-US"><chart-legend></chart-legend>${AXES}
      <chart-line-series x="x" y="a" dash="6 4"></chart-line-series>
      <chart-line-series x="x" y="b" dash="2 3"></chart-line-series>
      <chart-line-series x="x" y="c" dash="12 4" curve="smooth" width="3"></chart-line-series></chart-root>`,
    { x: days, a: walk, b: walk.map((y) => y + 20), c: walk.map((y) => y + 45) },
  ],
  area: [
    `<chart-root lang="en-US"><chart-legend></chart-legend>${AXES}
      <chart-area-series x="x" y="a" curve="smooth"></chart-area-series>
      <chart-area-series x="x" y="b" pattern="stripes"></chart-area-series></chart-root>`,
    { x: days, a: walk, b: walk.map((y, i) => (i > 24 && i < 30 ? Number.NaN : y / 2 - 30)) },
  ],
  range: [
    `<chart-root lang="en-US"><chart-legend></chart-legend>${AXES}
      <chart-range-series x="x" low="low" high="high" label="Range"></chart-range-series>
      <chart-line-series x="x" y="y" label="Average"></chart-line-series></chart-root>`,
    { x: days, y: walk, low: walk.map((y, i) => y - 4 - i / 6), high: walk.map((y, i) => y + 4 + i / 6) },
  ],
  'stacked-areas': [
    `<chart-root lang="en-US" unit="EUR"><chart-legend></chart-legend>${AXES}
      <chart-area-series x="month" y="online" stack="sales"></chart-area-series>
      <chart-area-series x="month" y="shops" stack="sales"></chart-area-series>
      <chart-area-series x="month" y="partners" stack="sales" pattern="stripes"></chart-area-series></chart-root>`,
    sales,
  ],
  'stacked-bars': [
    `<chart-root lang="en-US" unit="EUR"><chart-legend></chart-legend>${AXES}
      <chart-bar-series x="month" y="online" stack="sales"></chart-bar-series>
      <chart-bar-series x="month" y="shops" stack="sales"></chart-bar-series>
      <chart-bar-series x="month" y="partners" stack="sales"></chart-bar-series>
      <chart-bar-series x="month" y="returns" stack="sales"></chart-bar-series></chart-root>`,
    sales,
  ],
  shares: [
    `<chart-root lang="en-US"><chart-legend></chart-legend>
      <chart-axis side="bottom"></chart-axis><chart-axis side="left" grid scale="percent"></chart-axis>
      <chart-bar-series x="month" y="online" stack="sales"></chart-bar-series>
      <chart-bar-series x="month" y="shops" stack="sales"></chart-bar-series>
      <chart-bar-series x="month" y="partners" stack="sales"></chart-bar-series></chart-root>`,
    sales,
  ],
  'error-bars': [
    `<chart-root lang="en-US"><chart-legend></chart-legend>${AXES}
      <chart-bar-series x="month" y="online"></chart-bar-series>
      <chart-error-bar-series x="month" low="low" high="high" label="Uncertainty"></chart-error-bar-series></chart-root>`,
    { ...sales, low: sales.online.map((y) => y - 5), high: sales.online.map((y) => y + 7) },
  ],
  candlestick: [
    `<chart-root lang="en-US" unit="USD"><chart-legend></chart-legend>${AXES}
      <chart-candlestick-series x="x" open="open" high="high" low="low" close="close" label="Share price"></chart-candlestick-series></chart-root>`,
    candles(),
  ],
  ohlc: [
    `<chart-root lang="en-US" unit="USD">${AXES}
      <chart-candlestick-series x="x" open="open" high="high" low="low" close="close" variant="ohlc"></chart-candlestick-series></chart-root>`,
    candles(),
  ],
  pie: [
    `<chart-root lang="en-US" unit="EUR"><chart-legend></chart-legend>
      <chart-pie-series x="month" y="partners"></chart-pie-series></chart-root>`,
    sales,
  ],
  donut: [
    `<chart-root lang="en-US" unit="EUR"><chart-legend side="bottom"></chart-legend>
      <chart-pie-series x="name" y="y" inner="0.65"></chart-pie-series></chart-root>`,
    { name: wave(14, (i) => 14 - i).map((i) => `Shop ${15 - i}`), y: wave(14, (i) => 400 / (i + 1)) },
  ],
  annotations: [
    `<chart-root lang="en-US" unit="EUR" timezone="UTC">${AXES}
      <chart-line-series x="day" y="y"></chart-line-series>
      <chart-annotation y="150" label="Goal"></chart-annotation>
      <chart-annotation x="2026-01-20" x2="2026-01-27" label="Sale"></chart-annotation>
      <chart-annotation y="80" y2="90" label="Expected"></chart-annotation>
      <chart-annotation x="2026-02-03" label="Launch"></chart-annotation>
      <chart-annotation x="2026-02-24" label="Close to the edge"></chart-annotation>
      <chart-annotation x="2026-01-13" y="121.7" label="Peak"></chart-annotation></chart-root>`,
    { day: days.map((day) => Temporal.PlainDate.from('2026-01-01').add({ days: day })), y: walk },
  ],
  labels: [
    `<chart-root lang="en-US" unit="EUR"><chart-labels names></chart-labels>
      <chart-axis side="bottom"></chart-axis><chart-axis side="left" grid></chart-axis><chart-axis side="right" unit="percent"></chart-axis>
      <chart-bar-series x="month" y="shops" label="Shops"></chart-bar-series>
      <chart-line-series x="month" y="online" label="Online"></chart-line-series>
      <chart-line-series x="month" y="partners" label="Partners"></chart-line-series>
      <chart-line-series x="month" y="margin" label="Margin" axis="right"></chart-line-series></chart-root>`,
    sales,
  ],
  'labels-stacked': [
    `<chart-root lang="en-US" unit="EUR"><chart-labels></chart-labels><chart-legend></chart-legend>${AXES}
      <chart-bar-series x="month" y="online" stack="sales"></chart-bar-series>
      <chart-bar-series x="month" y="shops" stack="sales"></chart-bar-series>
      <chart-bar-series x="month" y="returns" stack="sales"></chart-bar-series></chart-root>`,
    sales,
  ],
  'labels-horizontal': [
    `<chart-root lang="en-US" horizontal><chart-labels></chart-labels>
      <chart-axis side="left"></chart-axis><chart-axis side="bottom" grid></chart-axis>
      <chart-bar-series x="month" y="shops"></chart-bar-series>
      <chart-bar-series x="month" y="returns"></chart-bar-series></chart-root>`,
    Object.fromEntries(Object.entries(sales).map(([name, values]) => [name, values.slice(0, 4)])),
  ],
  overview: [
    `<chart-root lang="en-US"><chart-legend side="bottom"></chart-legend>${AXES}<chart-overview></chart-overview>
      <chart-area-series x="x" y="a"></chart-area-series><chart-line-series x="x" y="b"></chart-line-series></chart-root>`,
    {
      x: wave(600, (i) => i),
      a: wave(600, (i) => 100 + 40 * Math.sin(i / 40) + 9 * Math.sin(i / 3)),
      b: wave(600, (i) => 60 + i / 10),
    },
  ],
  heatmap: [
    `<chart-root lang="en-US"><chart-legend></chart-legend>
      <chart-axis side="bottom"></chart-axis><chart-axis side="left"></chart-axis>
      <chart-heatmap-series x="hour" y="day" value="visits" label="Visits"></chart-heatmap-series></chart-root>`,
    {
      hour: wave(7 * 24, (i) => i % 24),
      day: wave(7 * 24, (i) => i).map(
        (i) => ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][Math.floor(i / 24)]!,
      ),
      visits: wave(
        7 * 24,
        (i) => Math.max(0, Math.sin(((i % 24) - 6) / 4) * 80 * (Math.floor(i / 24) > 4 ? 0.4 : 1)) + (i % 5),
      ),
    },
  ],
  histogram: [
    `<chart-root lang="en-US"><chart-axis side="bottom" unit="millisecond"></chart-axis><chart-axis side="left" grid></chart-axis>
      <chart-histogram-series x="time"></chart-histogram-series></chart-root>`,
    { time: wave(5000, (i) => 120 + 30 * Math.sqrt(-2 * Math.log((i + 0.5) / 5000)) * Math.cos(i * 2.4)) },
  ],
};

function candles(): Record<string, number[]> {
  const close = walk.slice(0, 40);
  const open = close.map((y, i) => close[i - 1] ?? y - 2);
  return {
    x: days.slice(0, 40),
    open,
    close,
    high: close.map((y, i) => Math.max(y, open[i]!) + 1 + (i % 4)),
    low: close.map((y, i) => Math.min(y, open[i]!) - 1 - (i % 3)),
  };
}

async function show(name: string): Promise<ChartRoot> {
  const [html, data] = charts[name]!;
  const chart = mount(html, SIZE);
  chart.data = Table.create(data as Record<string, number[]>);
  await drawn(chart);
  return chart;
}

beforeEach(async () => {
  document.body.style.margin = '0';
  // Otherwise text is bolder or thinner depending on a setting of the Mac.
  document.documentElement.style.setProperty('-webkit-font-smoothing', 'antialiased');
  document.documentElement.style.colorScheme = 'light';
  await userEvent.unhover(document.body);
});

test.each(Object.keys(charts).flatMap((name) => [`${name}-light`, `${name}-dark`]))('%s', async (title) => {
  const scheme = title.endsWith('-dark') ? 'dark' : 'light';
  document.documentElement.style.colorScheme = scheme;
  const chart = await show(title.slice(0, -scheme.length - 1));
  await expect(page.elementLocator(chart.closest('[style]:not(chart-root)')!)).toMatchScreenshot(title);
});

const EVERYTHING = `<chart-legend></chart-legend>${AXES}<chart-axis side="right" unit="percent" label="هامش"></chart-axis>
  <chart-area-series x="month" y="online" label="متجر" stack="s"></chart-area-series>
  <chart-area-series x="month" y="shops" label="فروع" stack="s" pattern="stripes"></chart-area-series>
  <chart-line-series x="month" y="margin" label="هامش" axis="right" dash="6 4"></chart-line-series>
  <chart-annotation y="110" label="الهدف"></chart-annotation>
  <chart-annotation x="Mar" x2="Apr" label="عرض"></chart-annotation>
  <chart-labels names></chart-labels><chart-overview></chart-overview>`;

test('right to left', async () => {
  const chart = mount(
    `<div dir="rtl" lang="ar-EG" style="height: 100%"><chart-root unit="EUR">${EVERYTHING}</chart-root></div>`,
    SIZE,
  );
  chart.data = Table.create(sales);
  await drawn(chart);
  await expect(page.elementLocator(chart.closest('[style*=width]')!)).toMatchScreenshot('right-to-left');
});

test('high contrast', async () => {
  await emulate('forcedColors', 'active');
  const chart = mount(`<chart-root lang="en-US" unit="EUR">${EVERYTHING}</chart-root>`, SIZE);
  chart.data = Table.create(sales);
  await drawn(chart);
  await expect(page.elementLocator(chart.closest('[style*=width]')!)).toMatchScreenshot('high-contrast');
});

test.each(['two-axes', 'annotations', 'labels-horizontal', 'heatmap', 'dashes', 'stacked-areas'])(
  'exported image of %s',
  async (name) => {
    const chart = await show(name);
    const image = new Image();
    image.src = URL.createObjectURL(await exportImage(chart, { scale: 1 }));
    await image.decode();
    chart.parentElement!.replaceWith(image);
    await expect(page.elementLocator(image)).toMatchScreenshot(`export-${name}`);
    image.remove();
  },
);
