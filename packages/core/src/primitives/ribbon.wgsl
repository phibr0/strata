struct Mark {
  x: vec2f,
  top: vec2f,
  base: vec2f,
  shade: f32,
}

const HIDDEN = Mark(vec2f(), vec2f(), vec2f(), 0);

fn morph(a: Mark, b: Mark, t: f32) -> Mark {
  return Mark(mix(a.x, b.x, t), mix(a.top, b.top, t), mix(a.base, b.base, t), mix(a.shade, b.shade, t));
}

struct Varyings {
  @builtin(position) position: vec4f,
  @location(0) at: vec2f,
  @location(1) @interpolate(flat) x: vec2f,
  @location(2) @interpolate(flat) top: vec2f,
  @location(3) @interpolate(flat) base: vec2f,
  @location(4) @interpolate(flat) shade: f32,
}

@vertex fn vertex(@builtin(vertex_index) index: u32, @builtin(instance_index) instance: u32) -> Varyings {
  let mark = resolve(instance + index / 4);
  let low = min(min(mark.top.x, mark.top.y), min(mark.base.x, mark.base.y)) - 1;
  let high = max(max(mark.top.x, mark.top.y), max(mark.base.x, mark.base.y)) + 1;
  // Neighbours share their edge exactly, so no pixel is painted twice or left out.
  let at = vec2f(select(mark.x.x, mark.x.y, (index & 1) == 1), select(low, high, (index & 2) == 2));
  return Varyings(clip(at), at, mark.x, mark.top, mark.base, mark.shade);
}

@fragment fn fragment(in: Varyings) -> @location(0) vec4f {
  let run = max(in.x.y - in.x.x, 1e-6);
  let t = (in.at.x - in.x.x) / run;
  let ends = vec2f(mix(in.top.x, in.top.y, t), mix(in.base.x, in.base.y, t));
  let slopes = vec2f(in.top.y - in.top.x, in.base.y - in.base.x) / run;
  let away = (in.at.y - ends) / sqrt(1 + slopes * slopes);
  // The two lines may cross, so either can be the upper one.
  let edge = max(-max(away.x, away.y), min(away.x, away.y));
  let thickness = abs(ends.x - ends.y);
  let paint = fill(vec2f(in.at.x - series.to.offset.x + series.to.start.x * series.to.scale.x, series.to.baseline - in.at.y), edge, 0);
  let alpha = paint.a * max(in.shade, f32(min(series.pattern, 1))) * saturate(0.5 - edge) * saturate(thickness);
  return vec4f(paint.rgb * alpha, alpha);
}
