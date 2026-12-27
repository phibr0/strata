import { beforeEach, describe, expect, onTestFinished, test } from 'vite-plus/test';
import { cdp, page, server, userEvent } from 'vite-plus/test/browser';
import { Table, type ChartRoot } from '../src/entries/all.ts';
import { renderChart } from '../src/entries/ssr.ts';
import { bugs } from './bugs.ts';
import { drawn, emulate, mount, nextFrame } from './harness.ts';

const data = Table.create({
  month: ['Jan', 'Feb', 'Mar', 'Apr'],
  revenue: [120, 80, 200, 160],
  cost: [60, 70, 90, 80],
});
const FULL = `<chart-root label="Revenue and cost">
  <chart-legend></chart-legend>
  <chart-axis side="bottom"></chart-axis><chart-axis side="left" grid></chart-axis>
  <chart-bar-series x="month" y="revenue" label="Revenue"></chart-bar-series>
  <chart-line-series x="month" y="cost" label="Cost"></chart-line-series>
  <chart-tooltip></chart-tooltip><chart-table></chart-table><chart-zoom></chart-zoom>
</chart-root>`;

const shadow = (host: Element, selector: string) => host.shadowRoot!.querySelector<HTMLElement>(selector)!;
const box = (element: Element) => element.getBoundingClientRect();

interface AXNode {
  readonly ignored: boolean;
  readonly role?: { readonly value: string };
  readonly name?: { readonly value: string };
}

/** Chromium's own tree, because locators cannot see roles set by ElementInternals. */
async function accessibilityTree(): Promise<string[]> {
  const session = cdp() as unknown as { send(method: string, params?: object): Promise<any> };
  const { frameTree } = await session.send('Page.getFrameTree');
  const frames = [frameTree.frame, ...(frameTree.childFrames ?? []).map((child: any) => child.frame)];
  const trees = await Promise.all(
    frames.map(({ id }) => session.send('Accessibility.getFullAXTree', { frameId: id })),
  );
  return trees
    .flatMap(({ nodes }) => nodes as AXNode[])
    .filter(({ ignored }) => !ignored)
    .map(({ role, name }) => `${role?.value}: ${name?.value}`);
}

beforeEach(() => userEvent.unhover(document.body));

describe('layout', () => {
  test('ticks line up with the plot', async () => {
    const chart = mount(FULL);
    chart.data = data;
    await drawn(chart);
    const plot = box(chart.plot);
    const ticks = [...chart.querySelector('[side=bottom]')!.shadowRoot!.querySelectorAll('.tick')];
    expect(ticks.map((tick) => tick.textContent)).toEqual(['Jan', 'Feb', 'Mar', 'Apr']);
    ticks.forEach((tick, i) => {
      const { left, width, top } = box(tick);
      expect(left + width / 2).toBeCloseTo(plot.left + (plot.width * (i + 0.5)) / 4, 0);
      expect(top).toBeGreaterThanOrEqual(plot.bottom);
    });
    const zero = [...chart.querySelector('[side=left]')!.shadowRoot!.querySelectorAll('.tick')].find(
      (tick) => tick.textContent === '0',
    )!;
    expect(box(zero).top + box(zero).height / 2).toBeCloseTo(plot.bottom, 0);
    expect(box(zero).right).toBeLessThanOrEqual(plot.left);
  });

  describe('labels along the bottom', () => {
    const start = Date.UTC(2026, 11, 22, 8);
    const seconds = Table.create(
      { time: [Temporal.Instant.fromEpochMilliseconds(start)], value: [1] },
      { capacity: 2000 },
    );
    seconds.append({
      time: Float64Array.from({ length: 1999 }, (_, i) => start + (i + 1) * 1000),
      value: new Float32Array(1999),
    });
    const visible = (chart: ChartRoot) =>
      [...chart.querySelector('chart-axis')!.shadowRoot!.querySelectorAll('.tick')].filter(
        (tick) => box(tick).width > 1,
      );
    async function show(width: number, from: number): Promise<ChartRoot> {
      const chart = mount(
        `<chart-root lang="en-US" timezone="UTC"><chart-axis side="bottom"></chart-axis><chart-axis side="left"></chart-axis>
        <chart-line-series x="time" y="value"></chart-line-series></chart-root>`,
        `width: ${width}px; height: 200px`,
      );
      [chart.data, chart.view] = [seconds, [start + from * 1000, start + (from + 40) * 1000]];
      await drawn(chart);
      return chart;
    }

    test.each([220, 360, 520, 900])('stay inside a %ipx wide chart without touching', async (width) => {
      const chart = await show(width, 100);
      for (let from = 100; from < 112; from++) {
        chart.view = [start + from * 1000, start + (from + 40) * 1000];
        await nextFrame();
        const boxes = visible(chart).map(box);
        expect(boxes.length).toBeGreaterThan(0);
        expect(boxes.at(-1)!.right).toBeLessThanOrEqual(box(chart).right + 0.5);
        boxes.slice(1).forEach(({ left }, i) => expect(left).toBeGreaterThan(boxes[i]!.right));
      }
    });

    test('keep showing the same times while the view moves', async () => {
      const chart = await show(360, 100);
      const before = visible(chart).map(({ textContent }) => textContent);
      // One tick has left on the left, so every other one now has a new place in the list.
      chart.view = [start + 111_000, start + 151_000];
      await nextFrame();
      const after = visible(chart).map(({ textContent }) => textContent);
      expect(before.length).toBeGreaterThan(1);
      expect(after).toEqual(expect.arrayContaining(before.slice(1)));
    });
  });

  test('the canvas follows its container at full device resolution', async () => {
    const chart = mount(FULL);
    chart.data = data;
    await drawn(chart);
    chart.parentElement!.style.width = '640px';
    await drawn(chart);
    const canvas = shadow(chart, 'canvas') as HTMLCanvasElement;
    expect(canvas.width).toBe(Math.round(box(chart.plot).width * devicePixelRatio));
  });
});

describe('server rendering', () => {
  const html = () =>
    renderChart({
      label: 'Revenue',
      data,
      series: [{ kind: 'bar', x: 'month', y: 'revenue' }],
      axes: [{ side: 'bottom' }, { side: 'left', grid: true }],
    });

  test('axes are positioned before any script runs', () => {
    const inert = document.implementation.createHTMLDocument();
    expect(inert.defaultView).toBeNull();
    const frame = document.body.appendChild(document.createElement('iframe'));
    frame.sandbox.add('allow-same-origin');
    frame.srcdoc = '';
    const styles = [...document.querySelectorAll('style')].map((style) => style.outerHTML).join('');
    return new Promise<void>((resolve) => {
      frame.addEventListener('load', () => {
        const doc = frame.contentDocument!;
        const plot = box(doc.querySelector('chart-root')!.shadowRoot!.querySelector('#plot')!);
        const ticks = [...doc.querySelector('[side=bottom]')!.shadowRoot!.querySelectorAll('.tick')];
        expect(ticks.map((tick) => tick.textContent)).toEqual(['Jan', 'Feb', 'Mar', 'Apr']);
        expect(plot.width).toBeGreaterThan(100);
        const [first] = ticks.map(box);
        expect(first!.left + first!.width / 2).toBeCloseTo(plot.left + plot.width / 8, 0);
        frame.remove();
        resolve();
      });
      frame.srcdoc = `<!doctype html>${styles}<div style="width:400px">${html()}</div>`;
    });
  });

  test('hydration reuses the shadow roots and keeps ticks in place', async () => {
    const chart = mount(html());
    const axis = chart.querySelector('[side=bottom]')!;
    const tick = shadow(axis, '.tick');
    const before = box(tick).left;
    chart.data = data;
    await drawn(chart);
    expect(shadow(axis, '.tick')).toBe(tick);
    expect(box(tick).left).toBeCloseTo(before, 0);
  });
});

test('a new chart is laid out right after the script that adds it', async () => {
  let frames = 0;
  requestAnimationFrame(() => frames++);
  const charts = [mount(FULL), mount(FULL)];
  for (const chart of charts) chart.data = data;
  await Promise.resolve();
  for (const chart of charts) {
    const ticks = chart.querySelector('[side=bottom]')!.shadowRoot!.querySelectorAll('.tick');
    expect([...ticks].map(({ textContent }) => textContent)).toEqual(['Jan', 'Feb', 'Mar', 'Apr']);
  }
  expect(frames).toBe(0);
  for (const chart of charts) expect((await drawn(chart)).coverage).toBeGreaterThan(0.05);
});

test('server-rendered axes stay until data arrives', async () => {
  const chart = mount(
    renderChart({
      label: '',
      data,
      series: [{ kind: 'bar', x: 'month', y: 'revenue' }],
      axes: [{ side: 'bottom' }],
    }),
  );
  await nextFrame();
  await nextFrame();
  const labels = () => chart.querySelector('chart-axis')!.shadowRoot!.querySelectorAll('.tick').length;
  expect(labels()).toBe(4);
  chart.data = data;
  await drawn(chart);
  chart.data = null;
  await expect.poll(labels).toBe(0);
});

describe('interaction', () => {
  test('panning the active point out of view removes its marker', async () => {
    const chart = mount(`<chart-root><chart-line-series x="x" y="y"></chart-line-series>
      <chart-tooltip></chart-tooltip><chart-zoom></chart-zoom></chart-root>`);
    chart.data = Table.create({ x: [0, 1, 2, 3, 4, 5, 6, 7, 8], y: [1, 5, 2, 4, 3, 5, 1, 4, 2] });
    chart.view = [2, 6];
    await drawn(chart);
    const { width, height } = box(chart.plot);
    await userEvent.hover(chart.plot, { position: { x: width * 0.25, y: height / 2 } });
    const tooltip = chart.querySelector('chart-tooltip')!;
    const dots = () => [...tooltip.shadowRoot!.querySelectorAll('.dot:not([hidden])')];
    await expect.poll(() => dots().length).toBe(1);
    const changes: number[] = [];
    chart.addEventListener('chart-active', ({ detail }) => changes.push(detail.length));
    chart.querySelector('chart-zoom')!.pan(0.5);
    await expect.poll(() => dots().length).toBe(0);
    expect(shadow(tooltip, '#crosshair').hidden).toBe(true);
    expect(shadow(tooltip, '#layer').matches(':popover-open')).toBe(false);
    expect(changes).toEqual([0]);
  });

  test('hover shows one tooltip with every series', async () => {
    const chart = mount(FULL);
    chart.data = data;
    await drawn(chart);
    const { width, height } = box(chart.plot);
    await userEvent.hover(chart.plot, { position: { x: width * 0.375, y: height / 2 } });
    const panel = shadow(chart.querySelector('chart-tooltip')!, '#panel');
    await expect.poll(() => panel.parentElement!.matches(':popover-open')).toBe(true);
    expect(panel.textContent).toBe('Feb80Revenue70Cost');
    expect(box(panel).left).toBeGreaterThan(box(chart.plot).left + width * 0.35);
  });

  test('hovering lines moves the tooltip without drawing the chart again', async () => {
    const chart = mount(FULL);
    chart.data = data;
    chart.profile = true;
    const { width, height, left, top } = box(chart.plot);
    const hover = (fraction: number) =>
      chart.plot.dispatchEvent(
        new PointerEvent('pointermove', {
          clientX: left + fraction * width,
          clientY: top + height / 2,
          bubbles: true,
        }),
      );
    let frames = 0;
    chart.addEventListener('chart-sample', () => frames++);
    const heading = () => shadow(chart.querySelector('chart-tooltip')!, '#heading').textContent;
    const sweep = async () => {
      for (const [i, month] of ['Jan', 'Feb', 'Mar', 'Apr'].entries()) {
        hover((i + 0.5) / 4);
        await nextFrame();
        expect(heading()).toBe(month);
      }
    };
    await drawn(chart);
    await expect.poll(() => frames).toBeGreaterThan(0);

    // The hovered bar lights up, so bars need the canvas.
    frames = 0;
    await sweep();
    await expect.poll(() => frames).toBeGreaterThanOrEqual(3);

    chart.querySelector('chart-bar-series')!.remove();
    await drawn(chart);
    await new Promise((resolve) => setTimeout(resolve, 600));
    frames = 0;
    await sweep();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(frames).toBe(0);
  });

  test('with many series the tooltip lists the ones closest to the pointer', async () => {
    const lines = Array.from({ length: 40 }, (_, i) => i);
    const chart = mount(
      `<chart-root lang="en-US">${lines.map((i) => `<chart-line-series x="x" y="y${i}"></chart-line-series>`).join('')}
      <chart-tooltip></chart-tooltip></chart-root>`,
    );
    chart.data = Table.create({
      x: [0, 1, 2],
      ...Object.fromEntries(lines.map((i) => [`y${i}`, [i, i, i]])),
    });
    await drawn(chart);
    const { left, bottom, width, height } = box(chart.plot);
    const tooltip = chart.querySelector('chart-tooltip')!;
    const expectAround = (line: number): void => {
      const names = [...tooltip.shadowRoot!.querySelectorAll('dt:not([hidden])')].map(
        (name) => name.textContent,
      );
      expect(names[0]).toBe(`y${line}`);
      for (const name of names) expect(Math.abs(Number(name.slice(1)) - line)).toBeLessThanOrEqual(5);
      expect(names).toHaveLength(10);
      expect(shadow(tooltip, '#more').textContent).toBe('+30');
    };
    for (const line of [20, 8]) {
      chart.plot.dispatchEvent(
        new PointerEvent('pointermove', {
          clientX: left + width / 2,
          clientY: bottom - (height * line) / 40,
          bubbles: true,
        }),
      );
      await nextFrame();
      expectAround(line);
      chart.view = [0.5, 1.5 + line / 100];
      await nextFrame();
      await nextFrame();
      expectAround(line);
    }
  });

  test('the tooltip flips to stay on screen', async () => {
    const chart = mount(FULL, 'position: fixed; right: 0; top: 0; width: 400px; height: 300px');
    chart.data = data;
    await drawn(chart);
    const { width, height } = box(chart.plot);
    await userEvent.hover(chart.plot, { position: { x: width * 0.95, y: height / 2 } });
    const panel = shadow(chart.querySelector('chart-tooltip')!, '#panel');
    await expect.poll(() => panel.parentElement!.matches(':popover-open')).toBe(true);
    await nextFrame();
    expect(box(panel).right).toBeLessThanOrEqual(innerWidth);
    expect(box(panel).right).toBeLessThan(box(chart.plot).left + width * 0.95);
  });

  test('the slider tells what the mouse points at once it has the focus', async () => {
    const chart = mount(FULL);
    chart.data = data;
    await drawn(chart);
    const { width, height } = box(chart.plot);
    const before = chart.plot.ariaValueText;
    await userEvent.hover(chart.plot, { position: { x: width * 0.625, y: height / 2 } });
    await nextFrame();
    expect(chart.plot.ariaValueText).toBe(before);
    chart.plot.focus();
    expect(chart.plot.ariaValueText).toBe('Mar: Revenue 200, Cost 90');
    expect(chart.plot.ariaValueNow).toBe('3');
    chart.plot.blur();
    expect(chart.plot.ariaValueText).toBe(before);
  });

  test('arrow keys announce each point and Escape clears it', async () => {
    const chart = mount(FULL);
    chart.data = data;
    await drawn(chart);
    chart.plot.focus();
    await userEvent.keyboard('{ArrowRight}{ArrowRight}');
    await expect.poll(() => chart.plot.ariaValueText).toBe('Feb: Revenue 80, Cost 70');
    expect(chart.plot.ariaValueNow).toBe('2');
    await userEvent.keyboard('{End}');
    await expect.poll(() => chart.plot.ariaValueText).toContain('Apr');
    await userEvent.keyboard('{Escape}');
    await expect.poll(() => chart.active.length).toBe(0);
  });

  test('the legend hides a series and the others keep their colors', async () => {
    const chart = mount(FULL);
    chart.data = data;
    await drawn(chart);
    const cost = chart.querySelector('chart-line-series')!;
    const color = getComputedStyle(cost).color;
    await page.getByRole('button', { name: 'Revenue' }).click();
    await drawn(chart);
    expect(chart.querySelector('chart-bar-series')!.hidden).toBe(true);
    expect(getComputedStyle(cost).color).toBe(color);
  });

  test('zoom narrows the view, pan moves it, and 0 resets it', async () => {
    const chart = mount(FULL);
    chart.data = data;
    await drawn(chart);
    chart.plot.focus();
    await userEvent.keyboard('+');
    expect(chart.view).toEqual([0.5, 2.5]);
    await drawn(chart);
    chart.querySelector('chart-zoom')!.pan(0.25);
    expect(chart.view).toEqual([1, 3]);
    await userEvent.keyboard('0');
    expect(chart.view).toBeNull();
  });

  test('the table view lists the values', async () => {
    const chart = mount(FULL);
    chart.data = data;
    await drawn(chart);
    await page.getByText('View as table').click();
    const table = chart.querySelector('chart-table')!.shadowRoot!;
    await expect.poll(() => table.querySelectorAll('tbody tr').length).toBe(4);
    expect(table.querySelector('tbody tr')!.textContent).toBe('Jan12060');
  });
});

describe('right to left', () => {
  const rtl = (html: string) => {
    const chart = mount(`<div dir="rtl" style="height: 100%">${html}</div>`);
    return chart;
  };

  test('labels stay under their own marks', async () => {
    const chart = rtl(FULL);
    chart.data = Table.create({ month: ['أ', 'ب', 'ج', 'د'], revenue: [10, 0, 0, 0], cost: [1, 1, 1, 1] });
    const pixels = await drawn(chart);
    expect(pixels.painted(0.125).length).toBeGreaterThan(pixels.height * 0.9);
    const [first] = chart.querySelector('[side=bottom]')!.shadowRoot!.querySelectorAll('.tick');
    const plot = box(chart.plot);
    expect(box(first!).left + box(first!).width / 2).toBeCloseTo(plot.left + plot.width / 8, 0);
    const [zero] = chart.querySelector('[side=left]')!.shadowRoot!.querySelectorAll('.tick');
    expect(box(zero!).right).toBeLessThanOrEqual(plot.left);
  });

  test('text follows the direction of the page', async () => {
    const chart = rtl(FULL);
    chart.data = data;
    await drawn(chart);
    const [first, second] = chart.querySelector('chart-legend')!.shadowRoot!.querySelectorAll('button');
    expect(box(first!).left).toBeGreaterThan(box(second!).left);
    expect(getComputedStyle(shadow(chart.querySelector('chart-tooltip')!, '#panel')).direction).toBe('rtl');
    expect(getComputedStyle(chart.querySelector('chart-table')!).direction).toBe('rtl');
  });
});

describe('high contrast', () => {
  const contrast = (...colors: [string, string]): number => {
    const context = new OffscreenCanvas(1, 1).getContext('2d')!;
    const [low, high] = colors
      .map((color) => {
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((value) =>
          value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4,
        );
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      })
      .toSorted((a, b) => a - b);
    return (high! + 0.05) / (low! + 0.05);
  };

  test.each([
    ['forcedColors', 'active'],
    ['contrast', 'more'],
  ] as const)('%s: %s keeps every mark and line visible', async (feature, value) => {
    await emulate(feature, value);
    const chart = mount(FULL);
    chart.data = data;
    const pixels = await drawn(chart);
    expect(pixels.coverage).toBeGreaterThan(0.05);
    const surface = getComputedStyle(shadow(chart.querySelector('chart-tooltip')!, '#panel')).backgroundColor;
    for (const series of chart.series) {
      expect(contrast(getComputedStyle(series).color, surface)).toBeGreaterThan(4.4);
    }
    const swatch = shadow(chart.querySelector('chart-legend')!, 'i');
    const [shown, expected] = [
      getComputedStyle(swatch).backgroundColor,
      getComputedStyle(chart.series[0]!).color,
    ];
    expect(contrast(shown, expected)).toBeCloseTo(1, 1);
    expect(contrast(shown, surface)).toBeCloseTo(contrast(expected, surface), 1);
    const rule = shadow(chart.querySelector('[side=left]')!, '.rule');
    expect(contrast(getComputedStyle(rule).backgroundColor, surface)).toBeGreaterThan(1.8);
  });
});

describe('language', () => {
  const VALUES = `<chart-root unit="EUR"><chart-axis side="left"></chart-axis>
    <chart-line-series x="x" y="y"></chart-line-series></chart-root>`;
  const ticks = (chart: Element) =>
    [...chart.querySelector('chart-axis')!.shadowRoot!.querySelectorAll('.tick')].map((tick) =>
      tick.textContent.replace(/\s/g, ' '),
    );

  test('follows the nearest lang attribute, also when it changes', async () => {
    const chart = mount(VALUES);
    const host = chart.parentElement!;
    host.lang = 'de';
    chart.data = Table.create({ x: [0, 1], y: [0, 2000] });
    await drawn(chart);
    expect(ticks(chart)).toContain('2.000 €');
    host.lang = 'en-US';
    await expect.poll(() => ticks(chart)).toContain('€2,000');
    chart.lang = 'de';
    await expect.poll(() => ticks(chart)).toContain('2.000 €');
  });
});

test('mistakes in the markup show in the chart until they are fixed', async () => {
  const chart = mount('<chart-root><chart-bar-series x="month" y="revenu"></chart-bar-series></chart-root>');
  const errors: string[] = [];
  chart.addEventListener('chart-error', ({ detail }) => errors.push(detail));
  chart.data = data;
  const status = shadow(chart, '#status');
  await expect.poll(() => status.textContent).toContain('Unknown column "revenu"');
  chart.invalidate();
  await nextFrame();
  expect(errors).toHaveLength(1);
  chart.querySelector('chart-bar-series')!.y = 'revenue';
  await drawn(chart);
  expect(status.hidden).toBe(true);
});

test.runIf(server.browser === 'chromium')(
  'exposes a labelled figure, slider and legend to assistive technology',
  async () => {
    const chart = mount(FULL);
    chart.data = data;
    await drawn(chart);
    const nodes = await accessibilityTree();
    expect(nodes).toContain('figure: Revenue and cost');
    expect(nodes).toContain('slider: Data points');
    expect(nodes).toContain('group: Series');
    expect(shadow(chart, '#summary').textContent).toContain('Revenue, bar, 4 points, from 80 to 200.');
  },
);

test('switching to dark mode repaints with the dark palette', async () => {
  const chart = mount('<chart-root><chart-bar-series x="month" y="revenue"></chart-bar-series></chart-root>');
  document.documentElement.style.colorScheme = 'light';
  chart.data = data;
  const light = (await drawn(chart)).color(0.625, 0.5);
  document.documentElement.style.colorScheme = 'dark';
  await expect.poll(async () => (await drawn(chart)).color(0.625, 0.5)).not.toEqual(light);
  document.documentElement.style.colorScheme = '';
});

test('every series is painted in its legend color from the first frame', bugs.paleColors, async () => {
  const chart = mount(`<chart-root><chart-legend></chart-legend>
    ${['a', 'b', 'c'].map((y) => `<chart-bar-series x="x" y="${y}"></chart-bar-series>`).join('')}</chart-root>`);
  chart.data = Table.create({ x: [0], a: [1], b: [1], c: [1] });
  const pixels = await drawn(chart);
  const swatches = [...chart.querySelector('chart-legend')!.shadowRoot!.querySelectorAll('i')];
  const expected = swatches.map((swatch) => {
    const context = new OffscreenCanvas(1, 1).getContext('2d')!;
    context.fillStyle = getComputedStyle(swatch).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    return [...context.getImageData(0, 0, 1, 1).data];
  });
  // Bars are 24 pixels wide with a 2 pixel gap, centered as a group.
  const painted = [-26, 0, 26].map((offset) => pixels.color(0.5 + offset / pixels.width, 0.5));
  painted.flat().forEach((value, i) => expect(Math.abs(value - expected.flat()[i]!)).toBeLessThanOrEqual(3));
});

test('legend and tooltip show the pattern of a bar, and none for lines or unknown names', async () => {
  const chart = mount(`<chart-root><chart-legend></chart-legend><chart-tooltip></chart-tooltip>
    <chart-bar-series x="month" y="revenue" pattern="cross"></chart-bar-series>
    <chart-bar-series x="month" y="cost" pattern="plaid"></chart-bar-series>
    <chart-line-series x="month" y="cost" pattern="cross"></chart-line-series></chart-root>`);
  chart.data = data;
  await drawn(chart);
  await userEvent.hover(chart.plot);
  const patterned = (part: string) =>
    [...chart.querySelector(part)!.shadowRoot!.querySelectorAll('button i, dl i')].map(
      (swatch) => getComputedStyle(swatch).backgroundImage !== 'none',
    );
  await expect.poll(() => patterned('chart-tooltip')).toEqual([true, false, false]);
  expect(patterned('chart-legend')).toEqual([true, false, false]);
});

describe('moving the legend', () => {
  const plotTop = (chart: ChartRoot) => box(chart.plot).top - box(chart).top;

  test('glides to the new layout, even when moved back halfway', async () => {
    const chart = mount(FULL);
    chart.data = data;
    await drawn(chart);
    const legend = chart.querySelector('chart-legend')!;
    const start = plotTop(chart);
    legend.setAttribute('side', 'bottom');
    const tops = [start];
    while (tops.at(-1)! > start / 2) {
      await nextFrame();
      tops.push(plotTop(chart));
    }
    expect(Math.max(...tops)).toBe(start);
    expect(new Set(tops).size).toBeGreaterThan(3);
    const halfway = plotTop(chart);
    legend.setAttribute('side', 'top');
    await nextFrame();
    expect(Math.abs(plotTop(chart) - halfway)).toBeLessThan(start / 4);
    await expect.poll(() => plotTop(chart)).toBe(start);
  });

  test('is immediate for readers who prefer less motion, and leaves the table free', async () => {
    await emulate('reducedMotion', 'reduce');
    const chart = mount(FULL);
    chart.data = data;
    await drawn(chart);
    const legend = chart.querySelector('chart-legend')!;
    legend.setAttribute('side', 'bottom');
    await nextFrame();
    expect(chart.getAnimations()).toEqual([]);
    expect(box(legend).top).toBeGreaterThan(box(chart.plot).bottom);
    expect(box(chart.querySelector('chart-table')!).top).toBeGreaterThanOrEqual(box(legend).bottom);
  });
});

test('colors that changed while the chart was hidden are right once it shows', async () => {
  const chart = mount(FULL);
  chart.data = data;
  await drawn(chart);
  chart.style.display = 'none';
  await nextFrame();
  chart.querySelector('chart-bar-series')!.style.color = 'rgb(255 0 0)';
  await nextFrame();
  chart.style.display = '';
  const [red = 0, green = 255] = (await drawn(chart)).color(0.125, 0.8);
  expect(red).toBeGreaterThan(200);
  expect(green).toBeLessThan(80);
});

test('page styles override a series color', async () => {
  const chart = mount(
    '<chart-root><chart-bar-series x="month" y="revenue" style="color: rgb(255 0 0)"></chart-bar-series></chart-root>',
  );
  chart.data = data;
  const [red, green, blue] = (await drawn(chart)).color(0.625, 0.5);
  expect([red! > 230, green! < 60, blue! < 60]).toEqual([true, true, true]);
});

describe('linked charts', () => {
  const LINKED = (group: string) => `<chart-root><chart-axis side="bottom"></chart-axis>
    <chart-line-series x="x" y="y"></chart-line-series><chart-tooltip></chart-tooltip>
    <chart-zoom></chart-zoom><chart-link group="${group}"></chart-link></chart-root>`;
  const fine = Table.create({ x: [0, 1, 2, 3, 4, 5, 6, 7, 8], y: [1, 5, 2, 4, 3, 5, 1, 4, 2] });
  const coarse = Table.create({ x: [0, 4, 8], y: [10, 30, 20] });

  async function mountLinked(group: string, table: Table): Promise<ChartRoot> {
    const chart = mount(LINKED(group));
    chart.data = table;
    await drawn(chart);
    return chart;
  }
  const point = (chart: ChartRoot, fraction: number) => {
    const { left, top, width, height } = box(chart.plot);
    const at = { clientX: left + fraction * width, clientY: top + height / 2 };
    chart.plot.dispatchEvent(new PointerEvent('pointermove', at));
  };
  const shown = (chart: ChartRoot) => {
    const tooltip = chart.querySelector('chart-tooltip')!;
    return {
      open: shadow(tooltip, '#layer').matches(':popover-open'),
      text: shadow(tooltip, '#panel').textContent,
      crosshair: !shadow(tooltip, '#crosshair').hidden,
      dots: tooltip.shadowRoot!.querySelectorAll('.dot:not([hidden])').length,
    };
  };

  test('pointing at one shows tooltip, crosshair and dot in all of its group, in the same frame', async () => {
    const [first, second, other] = [
      await mountLinked('a', fine),
      await mountLinked('a', coarse),
      await mountLinked('b', fine),
    ];
    await userEvent.hover(first.plot, { position: { x: box(first.plot).width * 0.51, y: 50 } });
    await nextFrame();
    expect(shown(first)).toEqual({ open: true, text: '43y', crosshair: true, dots: 1 });
    expect(shown(second)).toEqual({ open: true, text: '430y', crosshair: true, dots: 1 });
    expect(shown(other).open).toBe(false);
    first.plot.dispatchEvent(new PointerEvent('pointerleave'));
    await nextFrame();
    expect([shown(first).open, shown(second).open]).toEqual([false, false]);
  });

  test('a chart whose own data moves on does not take the cursor from the one that leads', async () => {
    const [first, second] = [await mountLinked('c', fine), await mountLinked('c', fine)];
    point(first, 0.5);
    await nextFrame();
    expect(shown(second).open).toBe(true);
    second.follow = 2;
    await expect.poll(() => shown(second).open).toBe(false);
    expect([first.active.length, second.active.length]).toEqual([1, 0]);
  });

  test('their plots line up, however long the labels are', async () => {
    const reports: string[] = [];
    const report = ({ message }: ErrorEvent) => reports.push(message);
    window.addEventListener('error', report);
    onTestFinished(() => window.removeEventListener('error', report));
    const wide = LINKED('e').replace(
      '<chart-tooltip>',
      '<chart-axis side="left"></chart-axis><chart-tooltip>',
    );
    const [first, second] = [mount(wide), mount(wide)];
    first.data = fine;
    second.data = Table.create({ x: [0, 8], y: [0, 123_456_000] });
    second.unit = 'EUR';
    await Promise.all([drawn(first), drawn(second)]);
    expect(box(first.plot).left).toBe(box(second.plot).left);
    expect(box(first.plot).width).toBe(box(second.plot).width);
    const aligned = box(first.plot).left;
    second.remove();
    await nextFrame();
    expect(box(first.plot).left).toBeLessThan(aligned);
    expect(reports).toEqual([]);
  });

  test('they zoom together, and one that joins later shows the same range', async () => {
    const [first, second] = [await mountLinked('d', fine), await mountLinked('d', coarse)];
    first.querySelector('chart-zoom')!.zoom(0.5);
    expect(second.view).toEqual([2, 6]);
    const late = await mountLinked('d', fine);
    expect(late.view).toEqual([2, 6]);
    late.view = null;
    expect([first.view, second.view]).toEqual([null, null]);
  });
});

test('without scripts, a server-rendered chart says why it shows no marks', async () => {
  const html = renderChart({ label: 'Revenue', data, series: [{ kind: 'bar', x: 'month', y: 'revenue' }] });
  const notice = async (sandbox: string) => {
    const frame = document.createElement('iframe');
    frame.sandbox.value = sandbox;
    frame.srcdoc = `<!doctype html>${html}`;
    const loaded = new Promise((resolve) => frame.addEventListener('load', resolve));
    document.body.append(frame);
    onTestFinished(() => frame.remove());
    await loaded;
    return shadow(frame.contentDocument!.querySelector('chart-root')!, 'noscript').getClientRects().length;
  };
  expect(await notice('allow-same-origin')).toBe(1);
  expect(await notice('allow-same-origin allow-scripts')).toBe(0);
});
