import type { Messages } from '../../locale/messages.ts';
import { escapeHtml } from './shared.ts';

const HANDLE = /* css */ `inline-size: 1.5rem; pointer-events: auto; cursor: ew-resize; border: 0;
  background: linear-gradient(var(--chart-ink-muted) 0 0) center / 0.375rem 1.25rem no-repeat; border-radius: 4px;`;

const THUMB = /* css */ `box-sizing: border-box; block-size: 3rem; inline-size: max(1px, (var(--end) - var(--start)) * 100cqi);
  border-inline: 1px solid var(--chart-ink-muted); cursor: grab;`;

const FOCUS = /* css */ `outline: 2px solid var(--chart-focus); outline-offset: -2px; border-radius: 4px;`;

const OVERVIEW = /* css */ `
  :host { grid-area: bottom-end / plot-start / overview-end / plot-end; margin-block-start: 0.75rem !important; color: var(--chart-ink-muted); }
  :host([hidden]) { display: none; }
  #strip { position: relative; block-size: 3rem; container-type: inline-size; --veil: color-mix(in oklab, var(--chart-surface) 65%, transparent); }
  canvas { position: absolute; inset: 0; inline-size: 100%; block-size: 100%; }
  #veil {
    position: absolute; inset: 0; border-radius: 4px; box-shadow: inset 0 0 0 1px var(--chart-grid); pointer-events: none;
    background: linear-gradient(90deg, var(--veil) calc(var(--start) * 100%), #0000 0 calc(var(--end) * 100%), var(--veil) 0);
  }
  /* Three native sliders on top of each other. Clicking next to the window moves it there. */
  input { all: unset; position: absolute; inset: 0; cursor: pointer; }
  /* A thumb stays within its slider, so the sliders of both ends are longer by one thumb. */
  .end { inset-inline: -0.75rem; pointer-events: none; }
  /* Close to the right edge, only the left one can still move, so it goes on top. */
  .end.first { z-index: 1; }
  input::-webkit-slider-thumb { -webkit-appearance: none; ${THUMB} }
  input::-moz-range-thumb { all: unset; ${THUMB} }
  input:active::-webkit-slider-thumb { cursor: grabbing; }
  .end::-webkit-slider-thumb { ${HANDLE} }
  .end::-moz-range-thumb { ${HANDLE} }
  input:focus-visible::-webkit-slider-thumb { ${FOCUS} }
  input:focus-visible::-moz-range-thumb { ${FOCUS} }`;

export function overviewMarkup({ visibleRange, rangeStart, rangeEnd }: Messages): string {
  const slider = (id: string, name: string, value: number): string =>
    `<input type="range" id="${id}" class="${id === 'window' ? '' : 'end'}" min="0" max="100" step="any" value="${value}" aria-label="${escapeHtml(name)}">`;
  return `<style>${OVERVIEW}</style><div id="strip" part="strip" style="--start: 0; --end: 1"><canvas></canvas><div id="veil"></div>${
    slider('window', visibleRange, 0) + slider('start', rangeStart, 0) + slider('end', rangeEnd, 100)
  }</div>`;
}
