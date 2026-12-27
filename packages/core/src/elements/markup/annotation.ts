import type { PlacedAnnotation } from '../../chart/annotation.ts';
import { escapeHtml } from './shared.ts';

const ANNOTATION = /* css */ `
  /* Not a layer of its own, so that bands go behind the marks and everything else in front of them. */
  :host { grid-area: plot-start / plot-start / plot-end / plot-end; position: relative; pointer-events: none; color: var(--chart-ink-muted); }
  :host([hidden]) { display: none; }
  #mark { position: absolute; z-index: 2; anchor-name: --mark; }
  .across { border-block-start: 1px solid; translate: 0 -50%; }
  .down { border-inline-start: 1px solid; translate: -50%; }
  #mark.band { z-index: 0; min-inline-size: 1px; min-block-size: 1px; background: color-mix(in oklab, currentcolor 14%, transparent); }
  #mark.point { inline-size: 0.5rem; block-size: 0.5rem; margin: calc(-0.25rem - 2px); border: 2px solid; border-radius: 50%; background: var(--chart-surface); }
  #label {
    position: absolute; z-index: 2; position-anchor: --mark; padding: 0.125rem 0.25rem; white-space: nowrap; unicode-bidi: plaintext;
    color: var(--chart-ink); background: color-mix(in oklab, var(--chart-surface) 80%, transparent); border-radius: 2px;
  }
  /* The browser moves a label to the other side where it would leave the plot. */
  .across + #label { inset-inline-end: 0; inset-block-end: anchor(top); position-try-fallbacks: flip-block; }
  .down + #label { inset-block-start: 0; inset-inline-start: anchor(right); position-try-fallbacks: flip-inline; }
  .point + #label { inset-block-end: anchor(top); justify-self: anchor-center; position-try-fallbacks: flip-block; }
  .band + #label { inset-block-start: anchor(top); justify-self: anchor-center; background: none; }
  .band.wide + #label { justify-self: auto; inset-inline-end: 0; }
  span span { position: absolute; clip-path: inset(50%); }`;

export const annotationMarkup = (content: string): string =>
  `<style>${ANNOTATION}</style><div style="display: contents">${content}</div>`;

/** The value is for screen readers. Everyone else sees it on the axis. */
export function annotationContent(placed: PlacedAnnotation | null, label: string): string {
  if (!placed) return '';
  const { shape, inset, value } = placed;
  const wide = shape === 'band' && inset[1] === 0 && inset[3] === 0 ? ' wide' : '';
  const place = inset.map(percent);
  // A point has a size of its own.
  if (shape === 'point') place[1] = place[2] = 'auto';
  return `<div id="mark" part="mark" class="${shape}${wide}" style="inset: ${place.join(' ')}"></div>
<span id="label" part="label"${label ? '' : ' style="padding: 0"'}>${escapeHtml(label)}<span>${escapeHtml(`: ${value}`)}</span></span>`;
}

const percent = (fraction: number): string => `${+(fraction * 100).toFixed(3)}%`;
