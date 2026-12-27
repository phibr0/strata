import { snapshot } from '../render/client.ts';
import { toCss } from './color.ts';
import type { ChartRoot } from './root.ts';
import { drawnSeries, sceneOf } from './scene.ts';

export interface ImageOptions {
  /** Pixels per CSS pixel. */
  readonly scale?: number;
  readonly type?: 'image/png' | 'image/jpeg' | 'image/webp';
  /** 0 to 1, for JPEG and WebP. */
  readonly quality?: number;
  /** Leaves out the background. JPEG has no transparency and turns it black. */
  readonly transparent?: boolean;
}

/** Space around the chart, in CSS pixels. */
const MARGIN = 16;

const TOOLS = 'chart-tooltip, chart-table, chart-overview, chart-zoom, chart-link';

/** What the marks cover. */
const BEHIND = '.rules, .band';

type Context = OffscreenCanvasRenderingContext2D;

/** Turns a chart as it looks now, with its axes, legend and labels, into an image file. */
export async function exportImage(chart: ChartRoot, options: ImageOptions = {}): Promise<Blob> {
  const { scale = 2, type = 'image/png', quality, transparent = false } = options;
  const plot = chart.plot.getBoundingClientRect();
  if (plot.width * plot.height === 0)
    throw new Error('The chart is not visible, so there is nothing to export.');
  const view = { ...chart.look(false), lead: undefined, motion: false, profile: false };
  const size = {
    deviceWidth: Math.round(plot.width * scale),
    deviceHeight: Math.round(plot.height * scale),
    ratio: scale,
  };
  // Everything on the page is read right away, because it may change while the worker draws.
  const behind: Paint[] = [];
  const above: Paint[] = [];
  const box = { left: plot.left, top: plot.top, right: plot.right, bottom: plot.bottom };
  for (const part of chart.children) {
    if (part.matches(TOOLS)) continue;
    collect(part, 1, 0, above, behind, ({ left, top, right, bottom }) => {
      box.left = Math.min(box.left, left);
      box.top = Math.min(box.top, top);
      box.right = Math.max(box.right, right);
      box.bottom = Math.max(box.bottom, bottom);
    });
  }
  const marks = await snapshot(sceneOf(view, size), drawnSeries(view));
  const [width, height] = [box.right - box.left, box.bottom - box.top].map((length) =>
    Math.ceil((length + 2 * MARGIN) * scale),
  );
  const canvas = new OffscreenCanvas(width!, height!);
  const context = canvas.getContext('2d', { colorSpace: 'display-p3' })!;
  if (!transparent) {
    context.fillStyle = toCss(view.surface);
    context.fillRect(0, 0, width!, height!);
  }
  context.scale(scale, scale);
  // Marks stay as sharp as they were drawn if they start at a whole pixel.
  const align = (start: number, first: number): number =>
    Math.round((start - first + MARGIN) * scale) / scale - start;
  context.translate(align(plot.left, box.left), align(plot.top, box.top));
  const paint = (paints: readonly Paint[]): void => {
    for (const draw of paints) {
      context.save();
      draw(context);
      context.restore();
    }
  };
  paint(behind);
  context.drawImage(marks, plot.left, plot.top, size.deviceWidth / scale, size.deviceHeight / scale);
  marks.close();
  paint(above);
  return canvas.convertToBlob({ type, ...(quality !== undefined && { quality }) });
}

type Paint = (context: Context) => void;

function collect(
  element: Element,
  opacity: number,
  angle: number,
  target: Paint[],
  behind: Paint[],
  cover: (box: DOMRect) => void,
): void {
  const style = getComputedStyle(element);
  const box = element.getBoundingClientRect();
  const isCut = style.overflow !== 'visible' && (box.width === 0 || box.height === 0);
  if (style.display === 'none' || style.visibility === 'hidden' || style.clipPath !== 'none' || isCut) return;
  const list = element.matches(BEHIND) ? behind : target;
  const alpha = opacity * Number(style.opacity);
  const turn = angle + (parseFloat(style.rotate) || 0) + (style.writingMode.startsWith('vertical') ? 90 : 0);
  if (style.display !== 'contents') paintBox(style, box, alpha, list);
  for (const node of (element.shadowRoot ?? element).childNodes) {
    if (node instanceof Element) {
      // Children inherit the writing mode, but not the rotation.
      const inherited = angle + (parseFloat(style.rotate) || 0);
      collect(node, alpha, inherited, list, behind, cover);
    } else if (node instanceof Text && node.data.trim()) {
      const range = document.createRange();
      range.selectNodeContents(node);
      const place = range.getBoundingClientRect();
      if (place.width === 0) continue;
      cover(place);
      paintText(node.data.trim(), style, place, turn, alpha, list);
    }
  }
}

function paintBox(style: CSSStyleDeclaration, box: DOMRect, alpha: number, target: Paint[]): void {
  const { backgroundColor, backgroundImage, backgroundSize, outlineStyle, outlineColor } = style;
  const { left, top, width, height } = box;
  const round = Math.min(
    style.borderRadius.endsWith('%') ? Infinity : parseFloat(style.borderRadius),
    width / 2,
    height / 2,
  );
  const outline = (context: Context, inset: number): void => {
    context.globalAlpha = alpha;
    context.beginPath();
    context.roundRect(
      left + inset,
      top + inset,
      width - 2 * inset,
      height - 2 * inset,
      Math.max(0, round - inset),
    );
  };
  if (!/^rgba\(.*, 0\)$/.test(backgroundColor)) {
    target.push((context) => {
      outline(context, 0);
      context.fillStyle = backgroundColor;
      context.fill();
    });
  }
  // The first layer is on top.
  for (const gradient of (backgroundImage.match(GRADIENT) ?? []).toReversed()) {
    target.push((context) => {
      outline(context, 0);
      context.clip();
      paintGradient(context, gradient, box, parseFloat(backgroundSize));
    });
  }
  const sides = (['Top', 'Right', 'Bottom', 'Left'] as const).map((side) => ({
    width: parseFloat(style[`border${side}Width`]),
    color: style[`border${side}Color`],
  }));
  const [first] = sides;
  if (outlineStyle !== 'none' || sides.every((side) => side.width > 0)) {
    const thickness = first!.width || parseFloat(style.outlineWidth);
    target.push((context) => {
      outline(context, thickness / 2);
      context.strokeStyle = first!.width ? first!.color : outlineColor;
      context.lineWidth = thickness;
      context.stroke();
    });
    return;
  }
  sides.forEach(({ width: thickness, color }, side) => {
    if (!thickness) return;
    target.push((context) => {
      context.globalAlpha = alpha;
      context.fillStyle = color;
      if (side % 2) context.fillRect(side === 1 ? box.right - thickness : left, top, thickness, height);
      else context.fillRect(left, side === 2 ? box.bottom - thickness : top, width, thickness);
    });
  });
}

function paintText(
  text: string,
  style: CSSStyleDeclaration,
  { left, top, width, height }: DOMRect,
  angle: number,
  alpha: number,
  target: Paint[],
): void {
  const { color, fontStyle, fontWeight, fontSize, fontFamily } = style;
  target.push((context) => {
    context.globalAlpha = alpha;
    context.fillStyle = color;
    context.font = `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`;
    context.direction = /[\u0590-\u08ff]/.test(text) ? 'rtl' : 'ltr';
    context.textAlign = 'center';
    context.translate(left + width / 2, top + height / 2);
    context.rotate((angle * Math.PI) / 180);
    const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } = context.measureText(text);
    context.fillText(text, 0, (ascent - descent) / 2);
  });
}

/** Gradients whose colors may have brackets themselves. */
const GRADIENT = /[a-z-]+-gradient\((?:[^()]|\([^()]*\))*\)/g;
const COLOR = /[a-z-]+\([^()]*\)/g;

function paintGradient(
  context: Context,
  gradient: string,
  { left, top, width, height }: DOMRect,
  period: number,
): void {
  const inner = gradient.slice(gradient.indexOf('(') + 1, -1);
  const colors = inner.match(COLOR) ?? [];
  const pxOf = (text: string): number[] =>
    text
      .replace(COLOR, '')
      .match(/[\d.]+(?=px)/g)
      ?.map(Number) ?? [];
  const lengths = pxOf(inner);
  context.fillStyle = colors[0] ?? '#0000';
  if (gradient.startsWith('linear')) {
    const ramp = context.createLinearGradient(left, 0, left + width, 0);
    const stops = inner.split(/,(?![^(]*\))/).flatMap((part) => {
      const [color] = part.match(COLOR) ?? [];
      return color ? [[color, pxOf(part)] as const] : [];
    });
    let at = 0;
    stops.forEach(([color, px], i) => {
      if (px.length === 0) return ramp.addColorStop(stops.length > 1 ? i / (stops.length - 1) : 0, color);
      const start = Math.min(1, px.length > 1 ? Math.max(at, px[0]! / width) : at);
      at = Math.min(1, Math.max(start, px.at(-1)! / width));
      ramp.addColorStop(start, color);
      ramp.addColorStop(at, color);
    });
    context.fillStyle = ramp;
    context.fillRect(left, top, width, height);
  } else if (gradient.startsWith('radial')) {
    for (let x = left + ((width % period) - period) / 2; x < left + width + period; x += period) {
      for (let y = top + ((height % period) - period) / 2; y < top + height + period; y += period) {
        context.beginPath();
        context.arc(x, y, lengths[0]!, 0, 2 * Math.PI);
        context.fill();
      }
    }
  } else {
    const [ink, step] = [lengths[1]!, lengths.at(-1)!];
    const angle = parseFloat(/[\d.]+(?=deg)/.exec(gradient)?.[0] ?? '180') - 90;
    const reach = angle ? width + height : width / 2;
    context.translate(left + width / 2, top + height / 2);
    context.rotate((angle * Math.PI) / 180);
    for (let x = -reach; x < reach; x += step)
      context.fillRect(x, -reach - height, ink, 2 * (reach + height));
  }
}
