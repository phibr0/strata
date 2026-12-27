import { expect, test } from 'vite-plus/test';
import { Table } from '../src/entries/data.ts';
import { renderChart } from '../src/entries/ssr.ts';

const data = Table.create({ month: ['Jan', 'Feb', 'Mar'], revenue: [120, 80, 200] });

test('every import loads on a server, where frameworks run components too', async () => {
  await expect(import('../src/entries/all.ts')).resolves.toHaveProperty('exportImage');
});

test('renders ticks and layout as Declarative Shadow DOM', () => {
  const html = renderChart({
    label: 'Revenue',
    data,
    series: [{ kind: 'bar', x: 'month', y: 'revenue', label: 'Revenue' }],
    axes: [{ side: 'bottom' }, { side: 'left', grid: true }],
    legend: true,
  });
  expect(html).toContain(
    '<chart-root label="Revenue" lang="en-US" timezone="UTC"><template shadowrootmode="open">',
  );
  expect(html).toMatch(/<span class="tick" part="tick" data-p="0.5"[^>]*>Feb<\/span>/);
  expect(html).toMatch(/<i class="rule" data-p="1"><\/i>/);
  expect(html).toContain('<chart-bar-series x="month" y="revenue" label="Revenue">');
});

test('shows patterns in the legend before any script runs', () => {
  const series = [
    { kind: 'bar', x: 'month', y: 'revenue', attributes: { pattern: 'dots' } },
    { kind: 'line', x: 'month', y: 'revenue', attributes: { pattern: 'dots' } },
  ] as const;
  const html = renderChart({ label: 'Revenue', data, series, legend: true });
  expect(html).toContain(
    '<i class="box filled patterned" style="--swatch: var(--chart-series-1); --pattern: radial-gradient(',
  );
  expect(html).toContain('<i class="line" style="--swatch: var(--chart-series-2)"></i>');
});

test('explains missing marks to readers without scripts, in their language', () => {
  const chart = { label: 'Revenue', data, series: [] };
  expect(renderChart(chart)).toContain(
    'part="status">This chart needs JavaScript to draw its data.</noscript>',
  );
});

test('escapes labels', () => {
  const hostile = Table.create({ x: ['<img onerror=alert(1)>'], y: [1] });
  const html = renderChart({
    label: '"><script>',
    data: hostile,
    series: [{ kind: 'bar', x: 'x', y: 'y', label: '<b>' }],
    axes: [{ side: 'bottom', label: '<i>' }],
    legend: true,
  });
  expect(html).not.toContain('<img');
  expect(html).not.toContain('<script>');
  expect(html).not.toContain('<b>');
});

test('writes labels for the given language, time zone and unit', () => {
  const html = renderChart({
    label: 'Umsatz',
    data: Table.create({
      day: ['2026-02-28T23:00Z', '2026-03-01T23:00Z'].map((day) => Temporal.Instant.from(day)),
      sales: [0, 4000],
    }),
    series: [{ kind: 'line', x: 'day', y: 'sales', attributes: { width: '3' } }],
    axes: [{ side: 'bottom', ticks: 1 }, { side: 'left' }],
    lang: 'de-DE',
    timeZone: 'Europe/Berlin',
    unit: 'EUR',
  });
  expect(html).toContain('lang="de-DE" timezone="Europe/Berlin" unit="EUR"');
  expect(html).toMatch(/>1\. März<.*>2\. März</);
  expect(html).toMatch(/>4\.000\s€</);
  expect(html).toContain('<chart-line-series width="3" x="day"');
});

test('puts the legend below the plot on request', () => {
  const options = { label: 'Revenue', data, series: [{ kind: 'bar', x: 'month', y: 'revenue' }] } as const;
  expect(renderChart({ ...options, legend: 'bottom' })).toContain('<chart-legend side="bottom">');
  expect(renderChart({ ...options, legend: true })).toContain('<chart-legend>');
});

test('leaves out hidden series, and says so in the legend', () => {
  const values = Table.create({ month: ['Jan', 'Feb'], small: [1, 9], large: [100, 900] });
  const html = renderChart({
    label: 'Revenue',
    data: values,
    series: [
      { kind: 'bar', x: 'month', y: 'small' },
      { kind: 'bar', x: 'month', y: 'large', hidden: true },
    ],
    axes: [{ side: 'left' }],
    legend: true,
  });
  expect(html).toMatch(/<button part="item" aria-pressed="false">.{0,200}large/);
  expect(html).toMatch(/<chart-bar-series[^>]* hidden="">/);
  expect(html).toContain('>10</span>');
  expect(html).not.toMatch(/>\d{3,}<\/span>/);
});

test('clamps palette tokens past eight series and ignores unsafe attribute names', () => {
  const many = Array.from({ length: 10 }, () => ({ kind: 'line' as const, x: 'month', y: 'revenue' }));
  const html = renderChart({
    label: 'Many',
    data,
    series: many,
    legend: true,
    attributes: { 'data-ok': '1', 'x onclick=alert(1)': 'bad' },
  });
  expect(html).not.toContain('--chart-series-9');
  expect(html).toContain('--chart-series-8');
  expect(html).toContain('data-ok="1"');
  expect(html).not.toContain('onclick');
});
