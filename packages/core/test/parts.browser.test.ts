import { describe, expect, test } from 'vite-plus/test';
import { commands, userEvent } from 'vite-plus/test/browser';
import { Table, type ChartRoot, type ColumnInput } from '../src/entries/all.ts';
import { renderChart, type ChartOptions } from '../src/entries/ssr.ts';
import { bugs } from './bugs.ts';
import { drawn, locate, mount, nextFrame, Pixels } from './harness.ts';

const range = (count: number, at: (i: number) => number = (i) => i): number[] =>
  Array.from({ length: count }, (_, i) => at(i));
const LINE = '<chart-line-series x="x" y="y"></chart-line-series>';
const TEN = { x: range(11), y: range(11) };

async function show(
  content: string,
  data: Record<string, ColumnInput>,
  attributes = '',
): Promise<[ChartRoot, Pixels]> {
  const chart = mount(
    `<chart-root lang="en-US" ${attributes}>${content}</chart-root>`,
    'width: 400px; height: 340px',
  );
  chart.data = Table.create(data as Record<string, number[]>);
  return [chart, await drawn(chart)];
}

/** Position inside the plot as fractions of its size. */
function placeOf(element: Element, chart: ChartRoot): Record<'left' | 'right' | 'top' | 'bottom', number> {
  const [own, plot] = [element.getBoundingClientRect(), chart.plot.getBoundingClientRect()];
  return {
    left: (own.left - plot.left) / plot.width,
    right: (own.right - plot.left) / plot.width,
    top: (own.top - plot.top) / plot.height,
    bottom: (own.bottom - plot.top) / plot.height,
  };
}

const inside = (chart: ChartRoot, tag: string, selector: string): HTMLElement[] =>
  [...chart.querySelectorAll(tag)].flatMap((part) => [
    ...part.shadowRoot!.querySelectorAll<HTMLElement>(selector),
  ]);

describe('annotations', () => {
  test.each([
    ['y="4"', '', 'across', { left: 0, right: 1, top: 0.6, bottom: 0.6 }],
    ['x="2"', '', 'down', { left: 0.2, right: 0.2, top: 0, bottom: 1 }],
    ['x="2" x2="5"', '', 'band', { left: 0.2, right: 0.5, top: 0, bottom: 1 }],
    ['y="9" y2="6"', '', 'band wide', { left: 0, right: 1, top: 0.1, bottom: 0.4 }],
    ['x="2" x2="5" y="0" y2="5"', '', 'band', { left: 0.2, right: 0.5, top: 0.5, bottom: 1 }],
    ['x="5" y="5"', '', 'point', { left: 0.5, right: 0.5, top: 0.5, bottom: 0.5 }],
    ['y="4"', 'horizontal', 'down', { left: 0.4, right: 0.4, top: 0, bottom: 1 }],
    ['x="2" x2="5"', 'horizontal', 'band wide', { left: 0, right: 1, top: 0.2, bottom: 0.5 }],
  ] as const)('%s %s', async (values, attributes, shape, expected) => {
    const [chart] = await show(
      `${LINE}<chart-annotation ${values} label="Here"></chart-annotation>`,
      TEN,
      attributes,
    );
    const [mark] = inside(chart, 'chart-annotation', '#mark');
    expect(mark!.className).toBe(shape);
    const place = placeOf(mark!, chart);
    for (const [side, value] of Object.entries(expected)) {
      expect(Math.abs(place[side as 'left'] - value), side).toBeLessThan(0.025);
    }
  });

  test('accepts dates in the time zone of the chart, and categories', async () => {
    const day = (hours: number) => Temporal.Instant.from('2026-03-01T00:00Z').add({ hours });
    const [chart] = await show(
      `${LINE}<chart-annotation x="2026-03-01T12:00"></chart-annotation>
      <chart-annotation x="2026-03-01T12:00Z"></chart-annotation>
      <chart-annotation x="yesterday"></chart-annotation>`,
      { x: [day(0), day(24)], y: [0, 1] },
      'timezone="Asia/Tokyo"',
    );
    const marks = inside(chart, 'chart-annotation', '#mark');
    expect(marks).toHaveLength(2);
    expect(placeOf(marks[0]!, chart).left).toBeCloseTo(3 / 24, 1);
    expect(placeOf(marks[1]!, chart).left).toBeCloseTo(12 / 24, 1);

    const [named] = await show(
      '<chart-bar-series x="x" y="y"></chart-bar-series><chart-annotation x="b" x2="c"></chart-annotation>',
      { x: ['a', 'b', 'c', 'd'], y: [1, 2, 3, 4] },
    );
    const { left, right } = placeOf(inside(named, 'chart-annotation', '#mark')[0]!, named);
    expect([left, right]).toEqual([expect.closeTo(0.25, 1), expect.closeTo(0.75, 1)]);
  });

  test('its value axis makes room for it, and says its value to screen readers', async () => {
    const [chart] = await show(
      `<chart-axis side="right"></chart-axis>${LINE}<chart-line-series x="x" y="z" axis="right"></chart-line-series>
      <chart-annotation axis="right" y="5000" label="Goal"></chart-annotation>`,
      { ...TEN, z: range(11, (i) => i * 100) },
    );
    expect(inside(chart, 'chart-axis', '.tick').at(-1)!.textContent).toBe('5,000');
    const [label] = inside(chart, 'chart-annotation', '#label');
    expect(label!.textContent).toBe('Goal: 5,000');
    chart.querySelector('chart-annotation')!.y = '20000';
    await expect.poll(() => inside(chart, 'chart-axis', '.tick').at(-1)!.textContent).toBe('25K');
  });

  test('a label stays inside the plot at every edge', async () => {
    const [chart] = await show(
      `${LINE}<chart-annotation y="10" label="Highest value"></chart-annotation>
      <chart-annotation y="0" label="Lowest value"></chart-annotation>
      <chart-annotation x="9.9" label="Latest value"></chart-annotation>
      <chart-annotation x="10" y="10" label="Best value"></chart-annotation>
      <chart-annotation x="9.8" x2="10" label="Last hour"></chart-annotation>`,
      TEN,
    );
    const labels = inside(chart, 'chart-annotation', '#label');
    expect(labels).toHaveLength(5);
    for (const label of labels) {
      const place = placeOf(label, chart);
      const edges = [place.left, 1 - place.right, place.top, 1 - place.bottom];
      expect(Math.min(...edges), label.textContent).toBeGreaterThan(-0.005);
    }
  });

  test('disappears when zoomed out of view, and a range keeps its visible part', async () => {
    const [chart] = await show(
      `${LINE}<chart-annotation x="2"></chart-annotation><chart-annotation x="3" x2="7"></chart-annotation>`,
      TEN,
    );
    chart.view = [5, 10];
    await nextFrame();
    await nextFrame();
    const marks = inside(chart, 'chart-annotation', '#mark');
    expect(marks).toHaveLength(1);
    const { left, right } = placeOf(marks[0]!, chart);
    expect([left, right]).toEqual([expect.closeTo(0, 1), expect.closeTo(0.4, 1)]);
  });
});

describe('value labels', () => {
  const values = (chart: ChartRoot): HTMLElement[] =>
    inside(chart, 'chart-labels', 'span').filter(({ offsetWidth }) => offsetWidth > 0);

  test('name the latest visible value of each line, without overlapping', async () => {
    const [chart] = await show(
      `<chart-labels names></chart-labels>${LINE}
      <chart-line-series x="x" y="z" label="Other"></chart-line-series>
      <chart-line-series x="x" y="gone" label="Gone"></chart-line-series>`,
      { ...TEN, z: range(11, (i) => i * 0.99), gone: range(11, (i) => (i > 5 ? Number.NaN : 1)) },
    );
    expect(values(chart).map(({ textContent }) => textContent)).toEqual(['Gone 1', 'Other 9.9', 'y 10']);
    const [gone, other, own] = values(chart).map((label) => label.getBoundingClientRect());
    expect(own!.bottom).toBeLessThanOrEqual(other!.top + 1);
    expect(gone!.left).toBeGreaterThanOrEqual(chart.plot.getBoundingClientRect().right);
    chart.view = [0, 4.5];
    await expect.poll(() => values(chart).at(-1)!.textContent).toBe('y 4');
  });

  test.each(['', 'horizontal'])('sit at the end of grouped bars, %s', async (attributes) => {
    const [chart, pixels] = await show(
      `<chart-labels></chart-labels><chart-bar-series x="x" y="a"></chart-bar-series>
      <chart-bar-series x="x" y="b"></chart-bar-series>`,
      { x: ['one', 'two', 'three'], a: [50, 100, 70], b: [-20, -40, 30] },
      attributes,
    );
    expect(values(chart).map(({ textContent }) => textContent)).toEqual([
      '50',
      '100',
      '70',
      '-20',
      '-40',
      '30',
    ]);
    for (const label of values(chart)) {
      const { left, right, top, bottom } = placeOf(label, chart);
      expect(Math.min(left, 1 - right, top, 1 - bottom)).toBeGreaterThan(-0.005);
      const [x, y] = [(left + right) / 2, (top + bottom) / 2];
      const isNegative = label.textContent.startsWith('-');
      // The bar begins right next to its label, on the side of zero.
      const towards = attributes
        ? [isNegative ? right + 0.03 : left - 0.03, y]
        : [x, isNegative ? top - 0.03 : bottom + 0.03];
      expect(pixels.alpha(towards[0]!, towards[1]!), label.textContent).toBe(255);
    }
  });

  test('show the total of a stack, and nothing for shares', async () => {
    const bars = `<chart-axis side="left"></chart-axis><chart-labels></chart-labels>
      <chart-bar-series x="x" y="a" stack="s"></chart-bar-series><chart-bar-series x="x" y="b" stack="s"></chart-bar-series>`;
    const [chart] = await show(bars, { x: ['one', 'two'], a: [10, 20], b: [5, 7] });
    expect(values(chart).map(({ textContent }) => textContent)).toEqual(['15', '27']);
    chart.querySelector('chart-axis')!.scale = 'percent';
    await expect.poll(() => values(chart)).toHaveLength(0);
  });

  test('disappear together once one does not fit', async () => {
    const [chart] = await show(
      '<chart-labels></chart-labels><chart-bar-series x="x" y="y"></chart-bar-series>',
      { x: range(12), y: range(12, (i) => (i === 3 ? 10_000 : 9)) },
    );
    expect(values(chart)).toHaveLength(0);
    chart.parentElement!.style.width = '900px';
    await expect.poll(() => values(chart)).toHaveLength(12);
  });
});

describe('overview', () => {
  const OVERVIEW = `${LINE}<chart-overview></chart-overview>`;
  const slider = (chart: ChartRoot, id: string) =>
    chart.querySelector('chart-overview')!.shadowRoot!.querySelector<HTMLInputElement>(`#${id}`)!;
  const long = { x: range(1001), y: range(1001, (i) => i % 100) };

  async function drag(chart: ChartRoot, from: number, to: number): Promise<void> {
    const strip = chart.querySelector('chart-overview')!.shadowRoot!.querySelector('#strip')!;
    const move = (at: number) => {
      const { x, y } = locate(chart, at, 0.5, strip);
      return commands.mouse('move', x, y);
    };
    await move(from);
    await commands.mouse('down');
    for (let step = 1; step <= 4; step++) await move(from + ((to - from) * step) / 4);
    await commands.mouse('up');
  }

  test('its ends and its window can be dragged', async () => {
    const [chart] = await show(OVERVIEW, long);
    await drag(chart, 0, 0.5);
    expect(chart.view![0]).toBeCloseTo(500, -1);
    expect(chart.view![1]).toBeCloseTo(1000, -1);
    await nextFrame();
    await nextFrame();
    await drag(chart, 1, 0.75);
    expect(chart.view![1]).toBeCloseTo(750, -1);
    await nextFrame();
    await nextFrame();
    await drag(chart, 0.625, 0.125);
    expect(chart.view![0]).toBeCloseTo(0, -1);
    expect(chart.view![1]).toBeCloseTo(250, -1);
  });

  test('follows the view, moves by keyboard and speaks its range', async () => {
    const [chart] = await show(OVERVIEW, long);
    chart.view = [200, 400];
    await expect.poll(() => slider(chart, 'start').valueAsNumber).toBeCloseTo(20);
    expect(slider(chart, 'end').valueAsNumber).toBeCloseTo(40);
    expect(slider(chart, 'window').valueAsNumber).toBeCloseTo(25);
    expect(slider(chart, 'window').ariaValueText).toBe('200 – 400');
    expect(slider(chart, 'start').ariaLabel).toBe('Start of the visible range');
    slider(chart, 'window').focus();
    await userEvent.keyboard('{End}');
    expect(chart.view).toEqual([800, 1000]);
    await expect.poll(() => slider(chart, 'end').valueAsNumber).toBe(100);
    slider(chart, 'start').focus();
    await userEvent.keyboard('{Home}');
    expect(chart.view).toBeNull();
  });

  test('its ends cannot cross, not even at the right edge', async () => {
    const [chart] = await show(OVERVIEW, long);
    chart.view = [999, 1000];
    await nextFrame();
    await nextFrame();
    await drag(chart, 1, 0.3);
    expect(chart.view![0]).toBeCloseTo(300, -1);
    expect(chart.view![1]).toBeCloseTo(1000, -1);
    await nextFrame();
    await nextFrame();
    await drag(chart, 0.3, 1.02);
    expect(chart.view![1] - chart.view![0]).toBeGreaterThan(0);
  });

  test('shows everything, and draws it again only when it changes', async () => {
    const [chart] = await show(OVERVIEW, long);
    const canvas = () => chart.querySelector('chart-overview')!.shadowRoot!.querySelector('canvas')!;
    const picture = async (): Promise<string> => {
      await nextFrame();
      await nextFrame();
      await nextFrame();
      const copy = new OffscreenCanvas(200, 48).getContext('2d')!;
      copy.drawImage(canvas(), 0, 0, 200, 48);
      return copy.getImageData(0, 0, 200, 48).data.join();
    };
    await expect.poll(async () => /[1-9]/.test(await picture())).toBe(true);
    const before = await picture();
    chart.view = [0, 10];
    await drawn(chart);
    expect(await picture()).toBe(before);
    chart.querySelector('chart-line-series')!.style.color = 'red';
    await expect.poll(picture).not.toBe(before);
  });
});

test('a heatmap explains its colors in the legend', async () => {
  const [chart] = await show(
    '<chart-legend></chart-legend><chart-heatmap-series x="x" y="y" value="v"></chart-heatmap-series>',
    { x: [0, 1, 0, 1], y: [0, 0, 1, 1], v: [3, 40, 7, 1200] },
  );
  const [button] = inside(chart, 'chart-legend', 'button');
  const ends = () => [...button!.querySelectorAll('.low, .high')].map(({ textContent }) => textContent);
  expect(ends()).toEqual(['3', '1,200']);
  chart.series[0]!.hidden = true;
  await expect.poll(ends).toEqual([]);
});

describe('the server renders what the page will show', () => {
  const months = ['Jan', 'Feb', 'Mar', 'Apr'];
  const data = () =>
    Table.create({
      month: months,
      a: [12, 30, 45, 41],
      b: [22, 14, 30, 9],
      c: [-5, -3, -9, -4],
      share: [18, 21, 19, 24],
      big: [3, 40, 700, 9000],
      x: [1, 2, 1, 2],
      y: [1, 1, 2, 2],
    });
  const bars = (stack?: string) =>
    (['a', 'b', 'c'] as const).map((y) => ({ kind: 'bar', x: 'month', y, ...(stack && { stack }) }) as const);
  const axes = [{ side: 'bottom' }, { side: 'left', grid: true }] as const;
  const charts: Record<string, Partial<ChartOptions> & Pick<ChartOptions, 'series'>> = {
    'two axes': {
      series: [
        { kind: 'bar', x: 'month', y: 'a' },
        { kind: 'line', x: 'month', y: 'share', axis: 'right', attributes: { dash: '6 4' } },
      ],
      axes: [...axes, { side: 'right', unit: 'percent', label: 'Share' }],
      labels: 'names',
    },
    'horizontal bars': {
      series: bars(),
      axes: [{ side: 'left' }, { side: 'bottom', grid: true }],
      horizontal: true,
      labels: true,
      annotations: [{ y: 60, label: 'Goal' }],
    },
    'a stack': {
      series: bars('s'),
      axes,
      labels: true,
      annotations: [{ x: 'Feb', x2: 'Mar', label: 'Sale' }],
    },
    shares: { series: bars('s').slice(0, 2), axes: [axes[0], { side: 'left', scale: 'percent' }] },
    'a logarithmic axis': {
      series: [{ kind: 'line', x: 'month', y: 'big' }],
      axes: [axes[0], { side: 'left', scale: 'log', grid: true }],
      annotations: [{ x: 'Feb', y: 40, label: 'Here' }],
      labels: true,
    },
    'a hidden series': { series: [{ ...bars()[0]!, hidden: true }, bars()[1]!], axes, legend: true },
    'a histogram': { series: [{ kind: 'histogram', x: 'big' }], axes, labels: true },
    'a heatmap': { series: [{ kind: 'heatmap', x: 'x', y: 'y', value: 'big' }], axes },
  };

  for (const [name, options] of Object.entries(charts)) {
    test(name, name === 'a logarithmic axis' ? bugs.shiftedLabels : {}, async () => {
      const table = data();
      const html = renderChart({ label: 'Chart', data: table, legend: true, overview: true, ...options });
      const chart = mount(html, 'width: 500px; height: 320px');
      /** Text, position and opacity of everything that is visible, except for what the GPU draws. */
      const look = (): string[] =>
        inside(chart, 'chart-axis, chart-annotation, chart-labels, chart-legend, chart-overview', '*')
          .filter((element) => element.localName !== 'style' && element.localName !== 'canvas')
          .map((element) => {
            const { x, y, width, height } = element.getBoundingClientRect();
            const text = element.childElementCount === 0 ? element.textContent : '';
            const { opacity } = getComputedStyle(element);
            return `${element.localName} ${[x, y, width, height].map(Math.round).join()} ${opacity} ${text}`;
          });
      // Upgrading the elements must not change anything either.
      await nextFrame();
      await nextFrame();
      const before = look();
      expect(before.length).toBeGreaterThan(12);
      chart.data = table;
      await drawn(chart);
      expect(look()).toEqual(before);
    });
  }
});

test('page-wide resets leave the layout alone', async () => {
  const [chart] = await show(
    `<chart-legend></chart-legend>${LINE}<chart-overview></chart-overview><chart-table></chart-table>`,
    { x: [0, 1], y: [1, 2] },
  );
  const layout = (): number[] =>
    [chart.plot, ...chart.querySelectorAll('chart-legend, chart-overview, chart-table')].flatMap(
      (element) => {
        const { top, height } = element.getBoundingClientRect();
        return [Math.round(top - chart.getBoundingClientRect().top), Math.round(height)];
      },
    );
  for (const side of ['top', 'bottom']) {
    chart.querySelector('chart-legend')!.side = side;
    // Long enough for the chart to glide to its new layout.
    await new Promise((resolve) => setTimeout(resolve, 600));
    const before = layout();
    const reset = new CSSStyleSheet();
    reset.replaceSync(
      '*, ::before, ::after { box-sizing: border-box; margin: 0; padding: 0; border: 0 solid }',
    );
    document.adoptedStyleSheets.push(reset);
    const after = layout();
    document.adoptedStyleSheets.pop();
    expect(after).toEqual(before);
  }
});
