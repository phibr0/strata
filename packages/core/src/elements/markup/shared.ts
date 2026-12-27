import type { Attributes, SeriesSpec } from '../../series/spec.ts';

/**
 * Fires `transitionrun` when an element's color changes for any reason, from a
 * theme switch to a page rule. The transition runs on a pseudo-element because
 * a color read in mid-transition comes back in another color space.
 */
export const WATCH_COLOR = (selector: string): string =>
  /* css */ `${selector}::before { content: ''; position: absolute; transition: color 1ms step-start; }`;

export const PATTERNED = /* css */ `i.patterned { outline: 1px solid var(--swatch); outline-offset: -1px; }`;

export const swatchClass = ({ swatch, patterns }: SeriesSpec, background: string): string =>
  [swatch, background && swatch === 'box' && 'filled', background && patterns && 'patterned']
    .filter(Boolean)
    .join(' ');

export function swatchMarkup(spec: SeriesSpec, color: string, attribute: Attributes): string {
  const background = spec.background?.(attribute) ?? '';
  const style = ['--swatch: ' + color, background && '--pattern: ' + background].filter(Boolean).join('; ');
  return `<i class="${swatchClass(spec, background)}" style="${escapeHtml(style)}"></i>`;
}

const ENTITIES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (character) => ENTITIES[character]!);
}
