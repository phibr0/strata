// Rising bodies are hollow and falling ones solid, so they differ without color too.
fn fill(at: vec2f, edge: f32, extra: f32) -> vec4f {
  let look = u32(extra);
  let paint = series.palette[look & 1];
  let inner = saturate(0.5 - edge - series.to.params.w) * f32(look >> 1);
  return mix(paint, series.surface, inner);
}
