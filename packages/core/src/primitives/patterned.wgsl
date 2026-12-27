// Stripes and dots over a pale version of the series color. The outline stays solid, so the end of a bar
// stays exact. The order matches patterns.ts.
fn fill(at: vec2f, edge: f32, extra: f32) -> vec4f {
  if (series.pattern == 0) { return series.color; }
  let period = 6 * series.unit;
  let stripes = abs(fract(vec2f(at.x - at.y, at.x + at.y) * 0.7071 / period) - 0.5) * period;
  let dots = (length(fract(at / period) - 0.5) * period) - 0.75 * series.unit;
  let gap = vec4f(stripes, min(stripes.x, stripes.y), dots)[series.pattern - 1] - 0.75 * series.unit;
  let ink = saturate(0.5 + max(-gap, edge + series.unit));
  return vec4f(mix(series.surface.rgb, series.color.rgb, mix(0.2, 1, ink)), series.color.a);
}
