import { escapeHtml, PATTERNED } from './shared.ts';

export const LEGEND = /* html */ `<style>
  :host { grid-area: header-start / left-start / top-start / right-end; display: flex; flex-wrap: wrap; gap: 0.25rem 1rem; padding-block-end: 0.75rem !important; }
  :host([side='bottom']) { grid-area: overview-end / left-start / legend-end / right-end; padding-block: 0.75rem 0 !important; }
  :host(:dir(rtl)) { direction: rtl; }
  :host([hidden]) { display: none; }
  button { all: unset; display: inline-flex; align-items: center; gap: 0.375rem; min-block-size: 1.5rem; cursor: pointer; color: var(--chart-ink-muted); }
  button:focus-visible { outline: 2px solid var(--chart-focus); outline-offset: 2px; border-radius: 2px; }
  button:hover { color: var(--chart-ink); }
  button[aria-pressed='false'] { opacity: 0.5; text-decoration: line-through; }
  i { display: block; background: var(--pattern, var(--swatch)); inline-size: 0.625rem; block-size: 0.625rem; border-radius: 2px; }
  .line { inline-size: 1rem; block-size: 2px; border-radius: 1px; }
  .dot { border-radius: 50%; }
  /* A scale of colors: the name, then the lowest value, the colors and the highest value. */
  .low { order: 1; }
  button:has(.low) i { inline-size: 6rem; order: 2; }
  .high { order: 3; }
  ${PATTERNED}
</style>`;

/** Lowest and highest value of a color scale. Screen readers find them in the chart's summary. */
export const rampMarkup = ({ low, high }: { readonly low: string; readonly high: string }): string =>
  `<span class="low" aria-hidden="true">${escapeHtml(low)}</span><span class="high" aria-hidden="true">${escapeHtml(high)}</span>`;
