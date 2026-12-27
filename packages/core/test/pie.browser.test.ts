import { beforeEach, describe, expect, test } from 'vite-plus/test';
import { server, userEvent } from 'vite-plus/test/browser';
import { exportImage, Table, type ChartRoot, type ColumnInput } from '../src/entries/all.ts';
import { renderChart } from '../src/entries/ssr.ts';
import { drawn, mount, nextFrame, Pixels } from './harness.ts';

const PIE = '<chart-pie-series x="shop" y="sales" label="Sales"></chart-pie-series>';
const SHOPS = { shop: ['Online', 'Mitte', 'Nord'], sales: [50, 25, 25] };

async function show(
  content: string,
  data: Record<string, ColumnInput> = SHOPS,
  attributes = '',
): Promise<[ChartRoot, Pixels]> {
  const chart = mount(
    `<chart-root lang="en-US" unit="EUR" ${attributes}>${content}</chart-root>`,
    'width: 300px; height: 300px',
  );
  chart.data = Table.create(data as Record<string, number[]>);
  return [chart, await drawn(chart)];
}

const inside = (chart: ChartRoot, tag: string, selector: string): HTMLElement[] => [
  ...chart.querySelector(tag)!.shadowRoot!.querySelectorAll<HTMLElement>(selector),
];
const texts = (elements: readonly HTMLElement[]): string[] =>
  elements.filter(({ hidden }) => !hidden).map(({ textContent }) => textContent);
const hover = async (chart: ChartRoot, x: number, y: number): Promise<void> => {
  const { width, height } = chart.plot.getBoundingClientRect();
  await userEvent.hover(chart.plot, { position: { x: x * width, y: y * height } });
  await nextFrame();
  await nextFrame();
};
const tooltip = (chart: ChartRoot): string => texts(inside(chart, 'chart-tooltip', '#heading, dd')).join(' ');

function sliceIn(pixels: Pixels, x: number, y: number): string {
  const [red, green, blue, alpha] = pixels.color(x, y);
  if (alpha! < 200) return 'none';
  if (blue! > red! && blue! > green!) return 'Online';
  return red! > green! ? 'Mitte' : 'Nord';
}

// Next to the charts, because a pointer that rests on one competes with the keyboard.
beforeEach(() => userEvent.hover(document.documentElement, { position: { x: 380, y: 2 } }));

describe('pie', () => {
  test('draws slices clockwise from the top, with a gap between them', async () => {
    const [, pixels] = await show(PIE);
    expect(sliceIn(pixels, 0.8, 0.5)).toBe('Online');
    expect(sliceIn(pixels, 0.3, 0.7)).toBe('Mitte');
    expect(sliceIn(pixels, 0.3, 0.3)).toBe('Nord');
    expect(sliceIn(pixels, 0.02, 0.02)).toBe('none');
    // The gap from the center to the left.
    expect(pixels.alpha(0.2, 0.5)).toBeLessThan(140);
    const share = pixels.coverage;
    expect(share).toBeGreaterThan(0.75);
    expect(share).toBeLessThan(Math.PI / 4);
  });

  test('slices keep to their side, also exactly on the lines through the center', async () => {
    const chart = mount(`<chart-root>${PIE}</chart-root>`, 'width: 301px; height: 301px');
    chart.data = Table.create({ shop: SHOPS.shop, sales: [50, 10, 40] });
    const pixels = await drawn(chart);
    for (const offset of [-2, -1, 0, 1, 2]) {
      const near = 0.5 + offset / 300;
      expect(sliceIn(pixels, 0.9, near)).toBe('Online');
      expect(sliceIn(pixels, 0.1, near)).toBe('Nord');
    }
    expect(sliceIn(pixels, 0.52, 0.1)).toBe('Online');
    expect(sliceIn(pixels, 0.48, 0.1)).toBe('Nord');
  });

  test('a slice of almost everything has no line opposite to its gap', async () => {
    const [, pixels] = await show(PIE, { shop: ['All', 'Few'], sales: [2000, 1] });
    for (const y of [0.55, 0.7, 0.9]) expect(pixels.color(0.5, y)).toEqual(pixels.color(0.8, 0.5));
  });

  test('has a hole, and a single slice makes a full ring', async () => {
    const [, pixels] = await show(PIE.replace('label', 'inner="0.6" label'), { shop: ['All'], sales: [3] });
    expect(pixels.alpha(0.5, 0.5)).toBe(0);
    expect(pixels.alpha(0.5, 0.25)).toBe(0);
    for (const [x, y] of [
      [0.5, 0.1],
      [0.5, 0.9],
      [0.1, 0.5],
      [0.9, 0.5],
    ] as const) {
      expect(pixels.alpha(x, y)).toBe(255);
    }
  });

  test('the tooltip points into the slice and shows its value and share', async () => {
    const [chart] = await show(`${PIE.replace('label', 'inner="0.5" label')}<chart-tooltip></chart-tooltip>`);
    await hover(chart, 0.95, 0.5);
    expect(tooltip(chart)).toBe('Online €50 · 50%');
    const anchor = inside(chart, 'chart-tooltip', '#anchor')[0]!.getBoundingClientRect();
    const plot = chart.plot.getBoundingClientRect();
    expect((anchor.left - plot.left) / plot.width).toBeCloseTo(0.875, 1);
    expect((anchor.top - plot.top) / plot.height).toBeCloseTo(0.5, 1);
    const lit = (await Pixels.read(chart)).color(0.95, 0.5);
    await hover(chart, 0.5, 0.5);
    expect(chart.active).toHaveLength(0);
    expect(lit[0]).toBeGreaterThan((await Pixels.read(chart)).color(0.95, 0.5)[0]! + 20);
  });

  test('the keyboard walks from slice to slice', async () => {
    const [chart] = await show(PIE);
    chart.plot.focus();
    await userEvent.keyboard('{ArrowRight}{ArrowRight}');
    await expect.poll(() => chart.plot.ariaValueText).toBe('Mitte: Sales €25 · 25%');
    await userEvent.keyboard('{End}');
    await expect.poll(() => chart.plot.ariaValueText).toBe('Nord: Sales €25 · 25%');
  });

  test('the legend lists slices and leaves them out on a click', async () => {
    const [chart] = await show(`<chart-legend></chart-legend>${PIE}<chart-table></chart-table>`);
    const buttons = () => inside(chart, 'chart-legend', 'button');
    expect(texts(buttons())).toEqual(['Online', 'Mitte', 'Nord']);
    const colors = buttons().map((button) => getComputedStyle(button.firstElementChild!).backgroundColor);
    expect(new Set(colors).size).toBe(3);
    buttons()[0]!.click();
    await expect.poll(async () => sliceIn(await Pixels.read(chart), 0.8, 0.5)).toBe('Mitte');
    expect(buttons().map(({ ariaPressed }) => ariaPressed)).toEqual(['false', 'true', 'true']);
    buttons()[0]!.click();
    await expect.poll(async () => sliceIn(await Pixels.read(chart), 0.8, 0.5)).toBe('Online');
  });

  test('adds up rows of the same category and puts the smallest ones together', async () => {
    const names = 'abcdefghij'.split('');
    const [chart] = await show('<chart-legend></chart-legend><chart-table></chart-table>' + PIE, {
      shop: [...names, 'a'],
      sales: [1, 90, 80, 70, 60, 50, 40, 3, 2, 30, 99],
    });
    expect(texts(inside(chart, 'chart-legend', 'button'))).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e',
      'f',
      'g',
      'Other',
    ]);
    inside(chart, 'chart-table', 'summary')[0]!.click();
    await expect.poll(() => texts(inside(chart, 'chart-table', 'td')).at(-1)).toBe('€35 · 6.7%');
    expect(texts(inside(chart, 'chart-table', 'td'))[0]).toBe('€100 · 19%');
  });

  test('follows new rows, and a hovered slice stays selected', async () => {
    const [chart] = await show(`${PIE}<chart-tooltip></chart-tooltip>`);
    chart.data = Table.create(SHOPS, { capacity: 10 });
    await hover(chart, 0.8, 0.5);
    chart.data.append({ shop: ['Mitte', 'Nord'], sales: [25, 25] });
    await expect.poll(() => tooltip(chart)).toBe('Online €50 · 33.3%');
    expect(sliceIn(await drawn(chart), 0.8, 0.7)).toBe('Mitte');
  });

  test('comes from the server with its legend and table', async () => {
    const data = Table.create(SHOPS);
    const html = renderChart({
      label: 'Sales',
      data,
      unit: 'EUR',
      series: [{ kind: 'pie', x: 'shop', y: 'sales' }],
      legend: true,
      table: true,
    });
    const chart = mount(html, 'width: 300px; height: 300px');
    await nextFrame();
    await nextFrame();
    const look = () => [
      ...texts(inside(chart, 'chart-legend', 'button')),
      ...texts(inside(chart, 'chart-table', 'td')),
      ...inside(chart, 'chart-legend', 'i').map((swatch) =>
        getComputedStyle(swatch).backgroundColor.slice(0, 5),
      ),
    ];
    const before = look();
    expect(before.slice(0, 6)).toEqual(['Online', 'Mitte', 'Nord', '€50 · 50%', '€25 · 25%', '€25 · 25%']);
    chart.data = data;
    await drawn(chart);
    expect(look().slice(0, 6)).toEqual(before.slice(0, 6));
  });
});

describe('image export', () => {
  async function pixelsOf(blob: Blob): Promise<{ at: (x: number, y: number) => number[]; size: number[] }> {
    const image = await createImageBitmap(blob);
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
    context.drawImage(image, 0, 0);
    return {
      size: [image.width, image.height],
      at: (x, y) => [
        ...context.getImageData(Math.round(x * (image.width - 1)), Math.round(y * (image.height - 1)), 1, 1)
          .data,
      ],
    };
  }

  test('has the marks and the background, at the size asked for', async () => {
    const [chart] = await show(PIE);
    const once = await pixelsOf(await exportImage(chart, { scale: 1 }));
    expect(once.size).toEqual([332, 332]);
    expect(once.at(0, 0)).toEqual([255, 255, 255, 255]);
    expect(once.at(0.8, 0.5)[2]).toBeGreaterThan(200);
    const thrice = await exportImage(chart, { scale: 3, type: 'image/webp', quality: 0.8 });
    // Safari cannot write WebP.
    expect(thrice.type).toBe(server.browser === 'webkit' ? 'image/png' : 'image/webp');
    expect((await pixelsOf(thrice)).size).toEqual([996, 996]);
    const clear = await pixelsOf(await exportImage(chart, { scale: 1, transparent: true }));
    expect(clear.at(0, 0)[3]).toBe(0);
  });

  test('leaves the chart alone and works while nothing is hovered or everything is hidden', async () => {
    const [chart] = await show(
      '<chart-axis side="left"></chart-axis><chart-bar-series x="shop" y="sales"></chart-bar-series>',
      SHOPS,
      'horizontal',
    );
    const before = (await Pixels.read(chart)).coverage;
    expect((await exportImage(chart)).size).toBeGreaterThan(1000);
    expect((await Pixels.read(chart)).coverage).toBe(before);
    chart.series[0]!.hidden = true;
    await nextFrame();
    expect((await exportImage(chart)).size).toBeGreaterThan(100);
    chart.parentElement!.style.display = 'none';
    await expect(exportImage(chart)).rejects.toThrow('not visible');
  });
});
