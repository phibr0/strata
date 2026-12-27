// The hovered cell comes with 2 added to its shade. Two rings in both end colors of the ramp mark it:
// one of them stands out on every color, and the color itself stays as the legend shows it.
fn fill(at: vec2f, edge: f32, extra: f32) -> vec4f {
  let hovered = extra > 1.5;
  let step = (extra - select(0., 2., hovered)) * 4;
  let below = min(u32(step), 3);
  let color = mix(series.palette[below], series.palette[below + 1], step - f32(below));
  if (!hovered) { return color; }
  let rings = saturate(edge + vec2f(3, 1.5) * series.unit + 0.5);
  return mix(mix(color, series.palette[0], rings.x), series.palette[4], rings.y);
}
