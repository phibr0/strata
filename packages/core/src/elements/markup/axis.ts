import {
  characterRoom,
  isVertical,
  labelGap,
  survives,
  type PlacedTick,
  type Side,
} from '../../chart/ticks.ts';
import { escapeHtml } from './shared.ts';

const AXIS_STYLE = /* css */ `
  :host { display: grid; pointer-events: none; color: var(--chart-ink-muted); font-variant-numeric: tabular-nums; }
  :host([hidden]) { display: none; }
  :host([side='bottom']) { grid-area: plot-start / plot-start / bottom-end / plot-end; grid-template: subgrid / 100%; }
  :host([side='top']) { grid-area: top-start / plot-start / plot-end / plot-end; grid-template: subgrid / 100%; }
  :host([side='left']) { grid-area: plot-start / left-start / plot-end / plot-end; grid-template: 100% / subgrid; }
  :host([side='right']) { grid-area: plot-start / plot-start / plot-end / right-end; grid-template: 100% / subgrid; }
  :host([side='top']) .labels, :host([side='left']) .labels { order: -1; }
  .rules, .labels { display: grid; position: relative; min-inline-size: 0; }
  .tick, .rule { --p: attr(data-p type(<number>)); }
  .tick { grid-area: 1 / 1; white-space: nowrap; --s: attr(data-survives type(<number>)); }
  .tick, .title { unicode-bidi: plaintext; }
  .rule { position: absolute; background: var(--chart-grid); }
  .title i { display: inline-block; inline-size: 0.5rem; block-size: 0.5rem; margin-inline: 0.25rem; border-radius: 2px; background: var(--pattern, var(--swatch)); }

  /* The line that marks stand on belongs to the x axis, wherever that is. */
  .horizontal {
    &.x .rules { border-block-end: 1px solid var(--chart-axis); }
    .rules, .labels { container-type: inline-size; }
    .labels { padding-block: 0.375rem 0; }
    .tick {
      justify-self: start; overflow: clip;
      /* Centered on its position, but never beyond the ends of the plot. Moving by translation spares a layout per frame. */
      translate: clamp(0px, var(--p) * 100cqi - 50%, 100cqi - 100%) 0;
      /* Labels thin out when they get too long for the plot: either their full width or none. */
      max-inline-size: clamp(0px, (100cqi * var(--room) * var(--s) - 1ch) * 1e5, 100cqi);
    }
    .rule { inset-block: 0; inset-inline-start: 0; inline-size: 1px; translate: calc(var(--p) * 100cqi); }
    .title { grid-area: 2 / 1; justify-self: center; padding-block-start: 0.25rem; }
  }
  .vertical {
    &.x .rules { border-inline-start: 1px solid var(--chart-axis); }
    &.x .tick {
      max-block-size: clamp(0px, (100% * var(--room) * var(--s) - 1lh) * 1e5, 1lh);
      max-inline-size: 40cqi; overflow: clip; text-overflow: ellipsis;
    }
    .labels { padding-inline: var(--align, 0px) 0.5rem; }
    .tick, .rule { inset-block-start: calc((1 - var(--p)) * 100%); }
    .tick { align-self: start; justify-self: end; position: relative; translate: 0 -50%; }
    .rule { inset-inline: 0; block-size: 1px; }
    .title { grid-area: 1 / 1; writing-mode: vertical-rl; rotate: 180deg; place-self: center start; }
    .title ~ .tick { padding-inline-start: 1.5rem; }
  }
  :host([side='top']) .labels { padding-block: 0 0.375rem; }
  :host([side='top']) .title { grid-row: 1; padding-block: 0 0.25rem; }
  :host([side='top']) .title ~ .tick { grid-row: 2; }
  :host([side='right']) .labels { grid-column: 3; padding-inline: 0.5rem var(--align, 0px); }
  :host([side='right']) .tick { justify-self: start; }
  :host([side='right']) .title { justify-self: end; }
  :host([side='right']) .title ~ .tick { padding-inline: 0 1.5rem; }`;

interface AxisMarkup {
  readonly side: Side;
  readonly title: string;
  readonly grid: boolean;
  readonly ticks: readonly PlacedTick[];
  readonly isX: boolean;
  readonly labelRoom?: number;
  readonly swatches?: readonly string[];
}

/** X runs downwards in a horizontal chart, while values always grow upwards. */
export const placeOf = ({ position }: PlacedTick, side: Side, isX: boolean): number =>
  isX && isVertical(side) ? 1 - position : position;

export const axisClass = (side: Side, isX: boolean): string =>
  (isVertical(side) ? 'vertical' : 'horizontal') + (isX ? ' x' : '');

/** Share of the plot that a label may take up: one character of it, or one line on a vertical axis. */
export const roomOf = (ticks: readonly PlacedTick[], side: Side, labelRoom: number): string =>
  isVertical(side) ? labelGap(ticks).toPrecision(3) : characterRoom(ticks, labelRoom);

export function axisMarkup({
  side,
  title,
  grid,
  ticks,
  isX,
  labelRoom = 1,
  swatches = [],
}: AxisMarkup): string {
  const place = (tick: PlacedTick): string => `data-p="${placeOf(tick, side, isX)}"`;
  const rules = grid ? ticks.map((tick) => `<i class="rule" ${place(tick)}></i>`) : [];
  const labels = ticks.map(
    (tick) =>
      `<span class="tick" part="tick" ${place(tick)} data-survives="${survives(tick)}">${escapeHtml(tick.label)}</span>`,
  );
  const heading =
    title || swatches.length > 0
      ? `<b class="title" part="title" style="font-weight: inherit"><span>${escapeHtml(title)}</span>${swatches.join('')}</b>`
      : '';
  return /* html */ `<style>${AXIS_STYLE}</style>
<div class="${axisClass(side, isX)}" style="display: contents" aria-hidden="true"><div class="rules">${rules.join('')}</div><div class="labels" style="--room: ${roomOf(ticks, side, labelRoom)}">${heading}${labels.join('')}</div></div>`;
}
