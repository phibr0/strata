import type { BarLabels, EndLabel } from '../../chart/labels.ts';
import type { SeriesInput } from '../../chart/model.ts';
import { escapeHtml } from './shared.ts';

const LABELS = /* css */ `
  :host { grid-area: plot-start / plot-start / plot-end / labels-end; display: grid; grid-template: 100% / subgrid; pointer-events: none; color: var(--chart-ink); font-variant-numeric: tabular-nums; }
  :host([hidden]) { display: none; }
  .each { grid-area: 1 / 1; container-type: size; position: relative; z-index: 2; }
  .ends { grid-area: 1 / 2; display: grid; }
  .ends span { grid-area: 1 / 1; position: relative; inset-block-start: calc((1 - var(--up)) * 100%); translate: 0 -50%; align-self: start; padding-inline: 0.5rem var(--align, 0px); white-space: nowrap; }
  .ends i { display: inline-block; vertical-align: 0.2em; margin-inline-end: 0.375rem; inline-size: 0.75rem; block-size: 2px; border-radius: 1px; background: var(--pattern, var(--swatch)); }
  .ends i.box { vertical-align: -0.05em; block-size: 0.625rem; inline-size: 0.625rem; border-radius: 2px; }
  .ends.turned { grid-area: 1 / 1; z-index: 2; }
  .ends.turned span { inset-block-start: 0; inset-inline-start: calc(var(--up) * 100%); align-self: end; justify-self: start; translate: -50%; padding: 0 0.25rem; }
  .each span, .ends.turned span { background: color-mix(in oklab, var(--chart-surface) 80%, transparent); border-radius: 2px; }

  /* The same sums as in slot.wgsl, so they also hold before any script runs and at every size. */
  .bars {
    --band: calc(var(--step) * 100cqi);
    --margin: calc(min(var(--band) / 5, 8px) * min(var(--count) - 1, 1));
    --share: calc((var(--band) - var(--margin)) / var(--count));
    --space: min(var(--gap) * 1px, var(--share) / 4);
    --slot: calc(clamp(1px, var(--share) - var(--space), var(--thickness) * 1px) + var(--space));
    /* A bar without neighbours in its step leaves all of it to the label. */
    --room: max(var(--slot), var(--band) * (2 - var(--count)));
    --aside: calc((var(--index) - (var(--count) - 1) / 2) * var(--slot));
  }
  .turned .bars { --band: calc(var(--step) * 100cqb); }
  .each span {
    position: absolute; white-space: nowrap; overflow: clip;
    inset-inline-start: calc(var(--at) * 100cqi + var(--aside)); inset-block-start: calc((1 - var(--up)) * 100cqb);
    /* Outside of the bar, but never beyond the plot. */
    translate: -50% max(-100% - 2px, (var(--up) - 1) * 100cqb);
    /* Either all values fit next to each other, or none shows. */
    max-inline-size: clamp(0px, (var(--room) - var(--characters) * 1ch) * 1e5, 100cqi);
  }
  .each span.below { translate: -50% min(2px, var(--up) * 100cqb - 100%); }
  .each.turned span {
    inset-inline-start: calc(var(--up) * 100cqi); inset-block-start: calc(var(--at) * 100cqb + var(--aside));
    translate: min(4px, (1 - var(--up)) * 100cqi - 100%) -50%;
    max-inline-size: none; max-block-size: clamp(0px, (var(--room) - 1em) * 1e5, 1lh);
  }
  .each.turned span.below { translate: max(-100% - 4px, var(--up) * -100cqi) -50%; }`;

export const labelsMarkup = (content: string): string =>
  `<style>${LABELS}</style><div style="display: contents" aria-hidden="true">${content}</div>`;

export function labelsContent<Input extends SeriesInput>(
  bars: readonly BarLabels[],
  ends: readonly EndLabel<Input>[],
  horizontal: boolean,
  /** Text before a value, such as the swatch and name of its series. */
  before: (input: Input) => string,
): string {
  const turned = horizontal ? ' turned' : '';
  const groups = bars.map(({ series: { input, slot }, step, labels }) => {
    const option = (name: string): number =>
      (input.params ?? [])[Object.keys(input.spec.options).indexOf(name)] ?? 0;
    const characters = Math.max(...labels.map(({ text }) => text.length));
    const style = Object.entries({
      step: step.toPrecision(5),
      ...slot,
      thickness: option('thickness'),
      gap: option('gap'),
      characters,
    }).map(([name, value]) => `--${name}: ${value}`);
    const spans = labels.map(
      ({ text, at, up, isNegative }) =>
        `<span part="value"${isNegative ? ' class="below"' : ''} style="--at: ${at.toFixed(5)}; --up: ${up.toFixed(5)}">${escapeHtml(text)}</span>`,
    );
    return `<div class="bars" style="${style.join('; ')}">${spans.join('')}</div>`;
  });
  const latest = ends.map(
    ({ input, text, up }) =>
      `<span part="value" style="--up: ${up.toFixed(5)}">${before(input)}<bdi>${escapeHtml(text)}</bdi></span>`,
  );
  return `<div class="each${turned}">${groups.join('')}</div><div class="ends${turned}">${latest.join('')}</div>`;
}
