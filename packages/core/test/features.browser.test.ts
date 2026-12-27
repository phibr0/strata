import { describe, expect, test } from 'vite-plus/test';
import { userEvent } from 'vite-plus/test/browser';
import { Table, type ChartRoot } from '../src/entries/all.ts';
import { bugs } from './bugs.ts';
import { drawn, mount, nextFrame, Pixels } from './harness.ts';

type Data = Record<string, readonly (number | string)[]>;
const range = (count: number, at: (i: number) => number = (i) => i): number[] =>
  Array.from({ length: count }, (_, i) => at(i));

async function show(content: string, data: Data, attributes = ''): Promise<[ChartRoot, Pixels]> {
  const chart = mount(`<chart-root lang="en-US" ${attributes}>${content}</chart-root>`);
  chart.data = Table.create(data as Record<string, number[]>);
  return [chart, await drawn(chart)];
}

/** Middle of the painted pixels in a column, as a fraction of the height. */
function middle(pixels: Pixels, x: number): number {
  const rows = pixels.painted(x);
  return rows.reduce((a, b) => a + b, 0) / rows.length;
}

const hover = (chart: ChartRoot, x: number, y: number): Promise<void> => {
  const { width, height } = chart.plot.getBoundingClientRect();
  return userEvent.hover(chart.plot, { position: { x: x * width, y: y * height } });
};
const tooltip = (chart: ChartRoot): string => {
  const panel = chart.querySelector('chart-tooltip')!.shadowRoot!.querySelector('#panel')!;
  const shown = [...panel.querySelectorAll<HTMLElement>('#heading, dd, dt')].filter(({ hidden }) => !hidden);
  return shown.map(({ textContent }) => textContent).join(' ');
};
const ticks = (chart: ChartRoot, side: string): string[] =>
  [...chart.querySelector(`chart-axis[side=${side}]`)!.shadowRoot!.querySelectorAll('.tick')].map(
    ({ textContent }) => textContent,
  );

describe('axes', () => {
  test('each series follows its own value axis', async () => {
    const [chart, pixels] = await show(
      `<chart-axis side="left" grid></chart-axis><chart-axis side="right"></chart-axis>
      <chart-line-series x="x" y="a"></chart-line-series>
      <chart-line-series x="x" y="b" axis="right"></chart-line-series>`,
      { x: [0, 1, 2], a: [0, 0, 100], b: [5000, 5000, 0] },
    );
    const rows = pixels.painted(0.25);
    expect(Math.min(...rows)).toBeLessThan(0.02);
    expect(Math.max(...rows)).toBeGreaterThan(0.98);
    expect(ticks(chart, 'left')).toHaveLength(ticks(chart, 'right').length);
    expect(ticks(chart, 'right').at(-1)).toBe('5,000');
    const swatches = (side: string) =>
      chart.querySelector(`chart-axis[side=${side}]`)!.shadowRoot!.querySelectorAll('.title i').length;
    expect([swatches('left'), swatches('right')]).toEqual([1, 1]);

    chart.querySelector<HTMLElement>('[axis=right]')!.hidden = true;
    await expect.poll(() => ticks(chart, 'right').at(-1)).toBe('100');
    expect(swatches('left')).toBe(0);
  });

  test.each(['line', 'bar', 'scatter'])('a logarithmic axis places %s marks', async (kind) => {
    const [chart, pixels] = await show(
      `<chart-axis side="left" scale="log" min="1" max="10000"></chart-axis>
      <chart-${kind}-series x="x" y="y"></chart-${kind}-series>`,
      { x: [0, 1, 2], y: [10, 100, 1000] },
    );
    const tops = kind === 'bar' ? [1 / 6, 0.5, 5 / 6] : [0.005, 0.5, 0.995];
    const height = (x: number) => (kind === 'bar' ? Math.min(...pixels.painted(x)) : middle(pixels, x));
    for (const [i, x] of tops.entries()) expect(height(x)).toBeCloseTo(0.75 - i / 4, 1);
    expect(ticks(chart, 'left')).toEqual(['1', '10', '100', '1,000', '10K']);
  });

  test('a logarithmic x axis keeps detail at both ends', async () => {
    const wave = (power: number) => 5 + 4 * Math.sin(power * 8);
    const [, pixels] = await show(
      `<chart-axis side="bottom" scale="log" max="100000"></chart-axis>
      <chart-axis side="left" min="0" max="10"></chart-axis><chart-line-series x="x" y="y"></chart-line-series>`,
      { x: range(200_000, (i) => 1 + i), y: range(200_000, (i) => wave(Math.log10(1 + i))) },
    );
    for (const x of [0.21, 0.35, 0.5, 0.7, 0.9]) {
      expect(Math.abs(middle(pixels, x) - (1 - wave(x * 5) / 10))).toBeLessThan(0.06);
    }
  });

  test('zooming works on a logarithmic x axis', async () => {
    const [chart] = await show(
      `<chart-axis side="bottom" scale="log"></chart-axis><chart-line-series x="x" y="y"></chart-line-series>`,
      { x: range(1000, (i) => 1 + i), y: range(1000) },
    );
    chart.view = [10, 100];
    await expect.poll(() => ticks(chart, 'bottom')).toEqual(['10', '20', '50', '100']);
  });

  test('horizontal charts run downwards', async () => {
    const [chart, pixels] = await show(
      `<chart-axis side="left"></chart-axis><chart-axis side="bottom"></chart-axis>
      <chart-bar-series x="x" y="y"></chart-bar-series><chart-tooltip></chart-tooltip>`,
      { x: ['first', 'second'], y: [10, 5] },
      'horizontal',
    );
    const reach = (y: number) =>
      range(100, (i) => i / 100).filter((x) => pixels.alpha(x, y) > 127).length / 100;
    expect([reach(0.25), reach(0.75)].map((share) => Math.round(share * 10) / 10)).toEqual([1, 0.5]);
    expect([pixels.alpha(0.02, 0.75), pixels.alpha(0.98, 0.75)]).toEqual([255, 0]);
    expect(ticks(chart, 'left')).toEqual(['first', 'second']);
    expect(ticks(chart, 'bottom').at(-1)).toBe('10');

    await hover(chart, 0.2, 0.75);
    await expect.poll(() => tooltip(chart)).toBe('second 5 y');
    chart.plot.focus();
    await userEvent.keyboard('{ArrowUp}');
    await expect.poll(() => tooltip(chart)).toBe('first 10 y');
  });

  test('a horizontal chart scrolls and zooms along its height', async () => {
    const [chart] = await show(
      `<chart-axis side="left"></chart-axis><chart-bar-series x="x" y="y"></chart-bar-series><chart-zoom></chart-zoom>`,
      { x: range(100), y: range(100) },
      'horizontal',
    );
    chart.view = [20, 30];
    await nextFrame();
    await nextFrame();
    const scroller = [...chart.plot.querySelectorAll<HTMLElement>('div')].find((div) => div.tabIndex === -1)!;
    const { clientHeight } = scroller;
    scroller.scrollTop += clientHeight;
    await expect.poll(() => chart.domain![0]).toBeCloseTo(30, 0);
    expect(scroller.scrollLeft).toBe(0);
  });
});

describe('lines', () => {
  const five = { x: range(5), y: [0, 10, 0, 10, 0] };

  test.each([
    ['step', [0.05, 1], [0.2, 0]],
    ['step-before', [0.02, 0], [0.27, 1]],
    ['step-after', [0.23, 1], [0.27, 0]],
  ] as const)('%s changes its value where it should', async (curve, first, second) => {
    const [, pixels] = await show(
      `<chart-line-series x="x" y="y" curve="${curve}"></chart-line-series>`,
      five,
    );
    for (const [x, y] of [first, second]) expect(middle(pixels, x)).toBeCloseTo(y, 1);
  });

  test('a smooth line meets its points and never leaves their range', async () => {
    const [, pixels] = await show(
      `<chart-axis side="left" min="0" max="20"></chart-axis>
      <chart-line-series x="x" y="y" curve="smooth"></chart-line-series>`,
      { x: range(5), y: [5, 5, 15, 15, 5] },
    );
    expect(middle(pixels, 0.375)).toBeCloseTo(0.5, 1);
    // A straight line would be at 0.62 here.
    expect(middle(pixels, 0.3)).toBeGreaterThan(0.66);
    const all = range(100, (i) => i / 100).flatMap((x) => pixels.painted(x));
    expect(Math.min(...all)).toBeGreaterThan(0.235);
    expect(Math.max(...all)).toBeLessThan(0.765);
  });

  test('dashes have the asked lengths, and stay in place while panning', async () => {
    const [chart, pixels] = await show(
      '<chart-line-series x="x" y="y" dash="12 8" width="4"></chart-line-series>',
      { x: range(1001), y: range(1001, () => 1) },
    );
    const starts = (from: Pixels) => {
      const lit = range(from.width, (i) => Number(from.alpha(i / (from.width - 1), 0.5) > 127));
      return lit.flatMap((on, i) => (on && i > 0 && !lit[i - 1] ? [i] : []));
    };
    const before = starts(pixels);
    const gaps = before.slice(1).map((start, i) => start - before[i]!);
    expect(gaps.every((gap) => Math.abs(gap - 20) <= 1)).toBe(true);

    chart.view = [200, 700];
    const zoomed = starts(await drawn(chart));
    // 7 of 500 units are 5.6 of 400 pixels.
    chart.view = [207, 707];
    const moved = starts(await drawn(chart));
    const shift = (((zoomed[3]! - moved[3]!) % 20) + 20) % 20;
    expect(Math.abs(shift - 5.6)).toBeLessThan(1.5);
  });
});

describe('areas and stacks', () => {
  test('an area fills down to zero and stops at gaps', async () => {
    const [, pixels] = await show(
      '<chart-area-series x="x" y="y" style="color: rgb(0 0 200)"></chart-area-series>',
      { x: range(5), y: [10, 10, Number.NaN, 5, 5] },
    );
    const [fill, gap] = [pixels.alpha(0.1, 0.9), pixels.alpha(0.5, 0.9)];
    expect(fill).toBeGreaterThan(30);
    expect(fill).toBeLessThan(80);
    expect(gap).toBe(0);
    expect(pixels.alpha(0.9, 0.3)).toBe(0);
  });

  test('a filled area has no seams between its segments', async () => {
    const [, pixels] = await show('<chart-area-series x="x" y="y"></chart-area-series>', {
      x: range(37),
      y: range(37, (i) => 10 + (i % 3)),
    });
    const row = range(pixels.width - 4, (i) => pixels.alpha((i + 2) / (pixels.width - 1), 0.8));
    expect(new Set(row).size).toBe(1);
  });

  test.each(['bar', 'area'])('stacked %ss add up, and hover shows their own values', async (kind) => {
    const [chart, pixels] = await show(
      `<chart-${kind}-series x="x" y="a" stack="s" style="color: rgb(200 0 0)"></chart-${kind}-series>
      <chart-${kind}-series x="x" y="b" stack="s" style="color: rgb(0 0 200)"></chart-${kind}-series>
      <chart-tooltip></chart-tooltip>`,
      { x: [0, 1, 2], a: [4, 4, 4], b: [6, 6, 6] },
    );
    const [red, blue] = [pixels.color(0.5, 0.8), pixels.color(0.5, 0.3)];
    expect(red[0]).toBeGreaterThan(150);
    expect(blue[2]).toBeGreaterThan(150);
    // The gap between two segments.
    expect(range(20, (i) => pixels.alpha(0.5, 0.57 + i / 300)).some((alpha) => alpha < 200)).toBe(true);
    await hover(chart, 0.5, 0.3);
    await expect.poll(() => tooltip(chart)).toBe('1 4 a 6 b');
  });

  test('stacks grow with streamed data', async () => {
    const [chart] = await show(
      `<chart-axis side="left"></chart-axis><chart-bar-series x="x" y="a" stack="s"></chart-bar-series>
      <chart-bar-series x="x" y="b" stack="s"></chart-bar-series>`,
      { x: [0, 1], a: [1, 1], b: [1, 1] },
    );
    const data = Table.create({ x: [0, 1], a: [1, 1], b: [1, 1] }, { capacity: 10 });
    chart.data = data;
    await drawn(chart);
    data.append({ x: [2], a: [50], b: [50] });
    await expect.poll(() => ticks(chart, 'left').at(-1)).toBe('100');
  });

  test('a percent axis shows shares', async () => {
    const [chart, pixels] = await show(
      `<chart-axis side="left" scale="percent"></chart-axis><chart-tooltip></chart-tooltip>
      <chart-bar-series x="x" y="a" stack="s"></chart-bar-series>
      <chart-bar-series x="x" y="b" stack="s"></chart-bar-series>`,
      { x: [0, 1], a: [1, 900], b: [3, 100] },
    );
    expect(ticks(chart, 'left')).toEqual(['0%', '20%', '40%', '60%', '80%', '100%']);
    expect([pixels.alpha(0.25, 0.02), pixels.alpha(0.75, 0.02)]).toEqual([255, 255]);
    await hover(chart, 0.75, 0.5);
    await expect.poll(() => tooltip(chart)).toBe('1 900 a 100 b');
  });

  test('a range lies between its two columns', async () => {
    const [chart, pixels] = await show(
      `<chart-axis side="left" min="0" max="10"></chart-axis><chart-tooltip></chart-tooltip>
      <chart-range-series x="x" low="low" high="high" label="Span"></chart-range-series>`,
      { x: [0, 1, 2], low: [2, 2, 2], high: [6, 6, 6] },
    );
    const rows = range(100, (i) => i / 100).filter((y) => pixels.alpha(0.3, y) > 40);
    expect([rows[0], rows.at(-1)]).toEqual([expect.closeTo(0.4, 1), expect.closeTo(0.8, 1)]);
    await hover(chart, 0.5, 0.5);
    await expect.poll(() => tooltip(chart)).toBe('1 2 – 6 Span');
  });
});

describe('more chart types', () => {
  test('candles are hollow when rising and filled when falling', bugs.paleColors, async () => {
    const [chart, pixels] = await show(
      `<chart-axis side="left" min="0" max="10"></chart-axis><chart-tooltip></chart-tooltip>
      <chart-candlestick-series x="x" open="o" high="h" low="l" close="c" thickness="40" width="4" label="Price"></chart-candlestick-series>`,
      { x: [0, 1], o: [3, 8], h: [9, 9], l: [1, 1], c: [8, 3] },
      'style="--chart-surface: rgb(255 255 255); --chart-rise: rgb(0 128 0); --chart-fall: rgb(200 0 0)"',
    );
    const near = (color: number[], other: number[]) =>
      expect(Math.max(...other.map((channel, i) => Math.abs(channel - color[i]!)))).toBeLessThan(12);
    near(pixels.color(0.25, 0.45), [255, 255, 255, 255]);
    near(pixels.color(0.75, 0.45), [200, 0, 0, 255]);
    near(pixels.color(0.25, 0.15), [0, 128, 0, 255]);
    await hover(chart, 0.25, 0.5);
    await expect.poll(() => tooltip(chart)).toBe('0 Open 3 · High 9 · Low 1 · Close 8 Price');
  });

  test('candles get wider as the reader zooms in', async () => {
    const [chart, all] = await show(
      `<chart-axis side="left" min="0" max="10"></chart-axis>
      <chart-candlestick-series x="x" open="high" high="high" low="low" close="low"></chart-candlestick-series>`,
      { x: range(40), high: range(40, () => 8), low: range(40, () => 2) },
    );
    const filled = (pixels: Pixels) =>
      range(500, (i) => (i + 0.5) / 500).filter((x) => pixels.alpha(x, 0.5) > 128).length / 500;
    expect(filled(all)).toBeCloseTo(0.8, 1);
    chart.view = [9.5, 12.5];
    expect(filled(await drawn(chart))).toBeCloseTo(0.8, 1);
  });

  test('reduced candles keep the first opening and the last closing price', async () => {
    const count = 100_000;
    const paint = async (values: number[]) => {
      const [, pixels] = await show(
        `<chart-candlestick-series x="x" open="v" high="v" low="v" close="v"></chart-candlestick-series>`,
        { x: range(count), v: values },
        'style="--chart-rise: rgb(0 128 0); --chart-fall: rgb(200 0 0)"',
      );
      const columns = range(20, (i) => 0.1 + i / 25);
      return columns.flatMap((x) => pixels.painted(x).map((y) => pixels.color(x, y)));
    };
    const [rising, falling] = [await paint(range(count)), await paint(range(count, (i) => -i))];
    expect(Math.min(rising.length, falling.length)).toBeGreaterThan(10);
    expect(rising.every(([red, green]) => green! > red!)).toBe(true);
    expect(falling.every(([red, green]) => red! > green!)).toBe(true);
  });

  test('error bars reach from low to high, on top of their bar', async () => {
    const [, pixels] = await show(
      `<chart-axis side="left" min="0" max="10"></chart-axis>
      <chart-bar-series x="x" y="y" style="color: rgb(0 0 200)"></chart-bar-series>
      <chart-error-bar-series x="x" low="low" high="high" width="3" style="color: rgb(200 0 0)"></chart-error-bar-series>`,
      { x: [0], y: [5], low: [3], high: [8] },
    );
    const red = range(200, (i) => i / 200).filter((y) => pixels.color(0.5, y)[0]! > 150);
    expect([red[0], red.at(-1)]).toEqual([expect.closeTo(0.2, 1), expect.closeTo(0.7, 1)]);
    expect(pixels.color(0.5, 0.9)[2]).toBeGreaterThan(150);
  });

  test('heatmap cells take their color from the ramp, and hover finds the cell', async () => {
    const ramp = range(5, (i) => i + 1).map((i) => `--chart-ramp-${i}: rgb(${(i - 1) * 60} 0 0)`);
    const [chart, pixels] = await show(
      `<chart-heatmap-series x="x" y="y" value="v" gap="0" radius="0" label="Load"></chart-heatmap-series>
      <chart-tooltip></chart-tooltip>`,
      { x: [0, 1, 0, 1], y: ['a', 'a', 'b', 'b'], v: [0, 50, 100, Number.NaN] },
      `style="${ramp.join(';')}"`,
    );
    const reds = [pixels.color(0.25, 0.75), pixels.color(0.75, 0.75), pixels.color(0.25, 0.25)];
    expect(reds.map(([red]) => Math.round(red! / 60))).toEqual([0, 2, 4]);
    expect(pixels.alpha(0.75, 0.25)).toBe(0);
    // Far from the middle of the cell, but inside it.
    await hover(chart, 0.05, 0.05);
    await expect.poll(() => tooltip(chart)).toBe('0, b 100 Load');
  });

  test('the tooltip points at a heatmap cell and an outline marks it, whatever its value', async () => {
    const ramp = range(5, (i) => i + 1).map((i) => `--chart-ramp-${i}: rgb(${(i - 1) * 60} 0 0)`);
    const [chart] = await show(
      `<chart-heatmap-series x="x" y="y" value="v" gap="0" radius="0"></chart-heatmap-series>
      <chart-tooltip></chart-tooltip>`,
      { x: [0, 1, 0, 1], y: ['a', 'a', 'b', 'b'], v: [0, 900, 1000, -1000] },
      `style="${ramp.join(';')}"`,
    );
    for (const [x, y, own] of [
      [0.75, 0.75, 234],
      [0.75, 0.25, 0],
    ] as const) {
      await hover(chart, x, y);
      const anchor = chart.querySelector('chart-tooltip')!.shadowRoot!.querySelector('#anchor')!;
      await expect
        .poll(() => (anchor.getBoundingClientRect().top - chart.plot.getBoundingClientRect().top) / 300)
        .toBeCloseTo(y, 1);
      const pixels = await drawn(chart);
      expect(pixels.color(x, y)[0]! / 60).toBeCloseTo(own / 60, 0);
      // The darkest and the brightest color of the ramp, side by side, show on every cell.
      const rings = range(4, (i) => pixels.color(0.5 + (i + 0.5) / pixels.width, y)[0]!);
      expect(Math.max(...rings)).toBeGreaterThan(200);
      expect(Math.min(...rings)).toBeLessThan(40);
    }
  });

  test('a histogram counts, and keeps counting', async () => {
    const [chart] = await show(
      `<chart-axis side="left"></chart-axis><chart-histogram-series x="x" bins="4"></chart-histogram-series>
      <chart-tooltip></chart-tooltip>`,
      { x: [1] },
    );
    const data = Table.create({ x: [1, 2, 11, 12, 13, 25, 39] }, { capacity: 1000 });
    chart.data = data;
    const pixels = await drawn(chart);
    const heights = range(4, (i) => pixels.painted((i + 0.5) / 4).length / pixels.height);
    expect(heights.map((height) => Math.round(height * 3))).toEqual([2, 3, 1, 1]);
    await hover(chart, 0.4, 0.5);
    await expect.poll(() => tooltip(chart)).toBe('10 – 20 3 x');
    data.append({ x: range(200, () => 25) });
    await expect.poll(() => ticks(chart, 'left').at(-1)).toMatch(/^2\d0$/);
  });
});
