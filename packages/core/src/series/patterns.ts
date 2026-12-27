const line = 'var(--swatch) 0 1px, #0000 0 3px';
const stripes = `repeating-linear-gradient(135deg, ${line})`;
const back = `repeating-linear-gradient(45deg, ${line})`;
const pale = 'color-mix(in srgb, var(--swatch) 20%, var(--chart-surface))';

/** Fill patterns by name with the CSS background of their swatch, in the order patterned.wgsl counts them. */
export const patterns: ReadonlyMap<string, string> = /* @__PURE__ */ new Map([
  ['stripes', `${stripes}, ${pale}`],
  ['stripes-back', `${back}, ${pale}`],
  ['cross', `${stripes}, ${back}, ${pale}`],
  ['dots', `radial-gradient(circle, var(--swatch) 1px, #0000 0) 50% / 4px 4px, ${pale}`],
]);
