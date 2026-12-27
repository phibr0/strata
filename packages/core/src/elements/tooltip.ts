import { LISTED, type ActiveEntry } from '../chart/active.ts';
import { formatPlace, formatValue } from '../chart/describe.ts';
import { inside, position, type Scale } from '../scale/scale.ts';
import { toCss } from './color.ts';
import { TOOLTIP } from './markup/tooltip.ts';
import type { Color } from '../render/protocol.ts';
import { ChartPart, colorOf, find, paintSwatch, shadowOf, show, write, type ChartFrame } from './part.ts';
import type { ChartSeries } from './series.ts';

/** The elements that describe one series. They are reused, because the tooltip changes with every pointer move. */
interface Row {
  readonly swatch: HTMLElement;
  readonly value: HTMLElement;
  readonly name: HTMLElement;
  readonly dot: HTMLElement;
  series: ChartSeries | null;
  color: Color | null;
}

/**
 * Shows the active data. Script only moves an anchor point; placement, edge
 * flipping and fading are CSS. The anchor lives in this shadow root because
 * anchor names do not cross into sibling shadow roots.
 */
export class ChartTooltip extends ChartPart {
  readonly #layer: HTMLElement;
  readonly #heading: HTMLElement;
  readonly #list: HTMLElement;
  readonly #more: HTMLElement;
  readonly #dots: HTMLElement;
  readonly #anchor: HTMLElement;
  readonly #crosshair: HTMLElement;
  readonly #rows: Row[] = [];

  constructor() {
    super();
    const shadow = shadowOf(this, this.attachInternals(), () => TOOLTIP);
    this.#layer = find(shadow, '#layer');
    this.#heading = find(shadow, '#heading');
    this.#list = find(shadow, 'dl');
    this.#more = find(shadow, '#more');
    this.#dots = find(shadow, '#dots');
    this.#anchor = find(shadow, '#anchor');
    this.#crosshair = find(shadow, '#crosshair');
  }

  override render(frame: ChartFrame): void {
    for (const row of this.#rows) row.series = null;
    this.renderActive(frame);
  }

  override renderActive({ model, active, x, values, horizontal, width, height }: ChartFrame): void {
    const [lead] = active;
    const isOpen = this.#layer.matches(':popover-open');
    if (lead && !isOpen) {
      // Escape closes a hint, but browsers show only one of them, so charts that follow another cannot use it.
      this.#layer.popover = this.chart!.plot.matches(':hover, :focus') ? 'hint' : 'manual';
      this.#layer.togglePopover(true);
    } else if (!lead && isOpen) {
      this.#layer.togglePopover(false);
    }
    show(
      this.#crosshair,
      active.some(({ series: { input } }) => input.spec.snap === 'column' && !input.spec.highlights),
    );
    if (!model || !lead) {
      for (const { dot } of this.#rows) show(dot, false);
      return;
    }
    const scaleOf = ({ series }: ActiveEntry): Scale => model.values[series.axis]!.scale;
    /** CSS pixels from the left and the top of the plot. */
    const place = (entry: ActiveEntry): readonly [number, number] => {
      const { spot } = entry.series.input.spec;
      const [along, up] = spot
        ? spot(entry, horizontal ? height : width, horizontal ? width : height)
        : [
            position(entry.x, x, model.x.scale),
            position(entry.top, values[entry.series.axis]!, scaleOf(entry)),
          ];
      return horizontal ? [up * width, along * height] : [along * width, (1 - up) * height];
    };
    const [left, top] = place(lead);
    this.#crosshair.className = horizontal ? 'across' : '';
    // Browsers apply these few properties without looking for matching rules, unlike custom ones.
    this.#crosshair.style.translate = horizontal ? `0 ${top}px` : `${left}px`;
    this.#anchor.style.left = `${Math.min(width, Math.max(0, left || 0))}px`;
    this.#anchor.style.top = `${Math.min(height, Math.max(0, top || 0))}px`;
    write(this.#heading, formatPlace(model, lead));

    const more = Math.max(0, active.length - LISTED);
    show(this.#more, more > 0);
    write(this.#more, more ? model.locale.number({ signDisplay: 'always' }).format(more) : '');
    const listed = active.slice(0, LISTED);
    while (this.#rows.length < listed.length) {
      const [swatch, value, name, dot] = ['i', 'dd', 'dt', 'i'].map((tag) => document.createElement(tag)) as [
        HTMLElement,
        HTMLElement,
        HTMLElement,
        HTMLElement,
      ];
      this.#list.append(swatch, value, name);
      dot.className = 'dot';
      this.#dots.append(dot);
      this.#rows.push({ swatch, value, name, dot, series: null, color: null });
    }
    this.#rows.forEach((shown, i) => {
      const { swatch, value, name, dot } = shown;
      const entry = listed[i];
      for (const element of [swatch, value, name]) show(element, !!entry);
      show(
        dot,
        !!entry &&
          !entry.series.input.spec.highlights &&
          inside(entry.x, x) &&
          inside(entry.top, values[entry.series.axis]!),
      );
      if (!entry) return;
      const { series, row } = entry;
      const { input } = series;
      const color = colorOf(model, series, row);
      if (shown.series !== input || shown.color !== color) {
        [shown.series, shown.color] = [input, color];
        paintSwatch(swatch, input, color);
        write(name, input.label);
        dot.style.backgroundColor = toCss(input.color);
      }
      write(value, formatValue(model, series, row));
      const [left, top] = place(entry);
      dot.style.translate = `${left}px ${top}px`;
    });
  }
}
