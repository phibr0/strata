import { PATTERNED } from './shared.ts';

export const TOOLTIP = /* html */ `<style>
  /* Containment keeps a moving marker from laying out the whole chart. */
  :host { grid-area: plot-start / plot-start / plot-end / plot-end; position: relative; z-index: 2; pointer-events: none; contain: size layout; }
  :host([hidden]) { display: none; }
  #anchor, #crosshair, .dot { position: absolute; }
  #anchor { inline-size: 1px; block-size: 1px; anchor-name: --data; }
  #crosshair { inset: 0 auto 0 0; inline-size: 1px; background: var(--chart-axis); }
  #crosshair.across { inset: 0 0 auto; inline-size: auto; block-size: 1px; }
  .dot { inset: 0 auto auto 0; margin: -4px; inline-size: 8px; block-size: 8px; border-radius: 50%; box-shadow: 0 0 0 2px var(--chart-surface); }
  /* Browsers style and place an anchored popover twice per move, but not what is inside one. */
  #layer {
    position: fixed; inset: 0; inline-size: auto; block-size: auto; margin: 0; padding: 0; border: 0; overflow: visible;
    background: none; pointer-events: none;
  }
  @media (prefers-reduced-motion: no-preference) {
    #layer { opacity: 0; transition: opacity 120ms, overlay 120ms allow-discrete, display 120ms allow-discrete; }
    #layer:popover-open { opacity: 1; }
    @starting-style { #layer:popover-open { opacity: 0; } }
  }
  #panel {
    margin: 0 0.75rem; inset: auto; position: fixed; position-anchor: --data; position-area: inline-end;
    position-try-fallbacks: flip-inline, block-start, block-end;
    padding: 0.5rem 0.75rem; border: 1px solid var(--chart-border); border-radius: 0.5rem;
    background: var(--chart-surface); color: var(--chart-ink); box-shadow: 0 4px 16px rgb(0 0 0 / 0.12);
    font: 0.75rem / 1.4 var(--chart-font, system-ui, sans-serif); white-space: nowrap;
  }
  :host(:dir(rtl)) #panel { direction: rtl; }
  #heading, #more, dt { color: var(--chart-ink-muted); }
  dl { display: grid; grid-template-columns: auto auto 1fr; align-items: center; gap: 0.125rem 0.5rem; margin: 0.25rem 0 0; }
  dl i { inline-size: 0.75rem; block-size: 2px; border-radius: 1px; background: var(--pattern, var(--swatch)); }
  ${PATTERNED}
  dl i.filled { block-size: 0.75rem; border-radius: 2px; }
  dd { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; }
  [hidden] { display: none; }
</style>
<div id="crosshair" part="crosshair" hidden></div><div id="dots"></div><div id="anchor"></div>
<div id="layer" popover="manual" aria-hidden="true"><div id="panel" part="panel"><div id="heading" part="heading"></div><dl></dl><div id="more" hidden></div></div></div>`;
