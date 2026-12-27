fn fill(at: vec2f, edge: f32, extra: f32) -> vec4f {
  return series.palette[min(u32(extra), 7)];
}
