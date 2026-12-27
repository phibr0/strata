// Dashes along a line. The second and third option are their length and the gap between them.
fn fill(at: vec2f, edge: f32, extra: f32) -> vec4f {
  let dash = series.to.params.y;
  let period = dash + series.to.params.z;
  if (period <= dash || period <= 0) { return series.color; }
  let along = extra + at.y;
  let x = along - floor(along / period) * period;
  let coverage = saturate(0.5 + max(min(x, dash - x), x - period));
  return vec4f(series.color.rgb, series.color.a * coverage);
}
