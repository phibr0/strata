import type { Messages } from '../../locale/messages.ts';
import { escapeHtml, WATCH_COLOR } from './shared.ts';

/*
 * Page-wide resets such as Tailwind's `* { margin: 0; padding: 0 }` win over `:host`.
 * Gaps that keep the parts of a chart apart are therefore important.
 */
export const rootMarkup = ({ plot }: Messages): string => /* html */ `<style>
  :host {
    /* X grows to the right in every language and sides are physical, so only text follows the page's direction. */
    direction: ltr;
    /* The theme maps its tokens to system colors; forcing them would erase grid lines and swatches. */
    forced-color-adjust: none;
    container-type: inline-size;
    display: grid;
    isolation: isolate;
    block-size: 20rem;
    grid-template-columns: [left-start] auto [plot-start] minmax(0, 1fr) [plot-end] auto [labels-end] auto [right-end];
    grid-template-rows:
      [header-start] auto [top-start] auto [plot-start] minmax(0, 1fr) [plot-end] auto [bottom-end] auto [overview-end] auto [legend-end] auto [footer-end];
    font: 0.75rem / 1.25 var(--chart-font, system-ui, sans-serif);
    color: var(--chart-ink);
  }
  :host([hidden]) { display: none; }
  #plot, .status { grid-area: plot-start / plot-start / plot-end / plot-end; }
  #plot { position: relative; z-index: 1; touch-action: pan-y; }
  #plot:focus-visible { outline: 2px solid var(--chart-focus); outline-offset: 2px; border-radius: 2px; }
  canvas { position: absolute; inset: 0; inline-size: 100%; block-size: 100%; }
  @media (prefers-reduced-motion: no-preference) {
    canvas { transition: opacity 200ms; }
    @starting-style { canvas { opacity: 0; } }
  }
  .status {
    z-index: 3; place-self: center; margin: 0;
    max-inline-size: 40ch; padding: 0.75rem 1rem; text-align: center; color: var(--chart-ink-muted);
    background: var(--chart-surface); border-radius: 0.5rem;
  }
  #surface { display: contents; color: color(from var(--chart-surface) display-p3 r g b / alpha); }
  ${WATCH_COLOR('#surface')}
  .visually-hidden { position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; margin: 0; }
</style>
<slot></slot>
<div id="plot" part="plot" role="slider" tabindex="0" aria-label="${escapeHtml(plot)}" aria-describedby="summary"
  aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"><canvas part="canvas"></canvas></div>
<p id="summary" class="visually-hidden"></p>
<p id="status" class="status" part="status" role="alert" hidden></p>
<i id="surface"></i>`;

/** Series draw on the shared canvas; their own shadow root only resolves the color. */
export const SERIES = /* html */ `<style>
  :host { display: contents; color: var(--chart-series-1); }
  i { display: contents; color: color(from var(--token, currentcolor) display-p3 r g b / alpha); }
  ${WATCH_COLOR('i')}
</style><i></i>`;
