// A rounded box around the segment from a to b. Lines, bars and dots differ
// only in these numbers, so any of them can morph into any other.
struct Mark {
  a: vec2f,
  b: vec2f,
  half_width: f32,
  cap: f32,         // how far the box extends past a and b
  corners: vec2f,   // corner radius at the a end and the b end
  ring: f32,        // width of the outline in the surface color
  lift: f32,        // 1 when hovered
  extra: f32,       // for the fill, such as how far along the line a dash pattern has come
}

const HIDDEN = Mark(vec2f(), vec2f(), 0, 0, vec2f(), 0, 0, 0);

fn morph(a: Mark, b: Mark, t: f32) -> Mark {
  return Mark(
    mix(a.a, b.a, t), mix(a.b, b.b, t), mix(a.half_width, b.half_width, t), mix(a.cap, b.cap, t),
    mix(a.corners, b.corners, t), mix(a.ring, b.ring, t), b.lift, b.extra,
  );
}

struct Varyings {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
  @location(1) @interpolate(flat) box: vec4f,  // half_size.xy, corners.xy
  @location(2) @interpolate(flat) info: vec4f, // ring, lift, extra, cap
}

@vertex fn vertex(@builtin(vertex_index) index: u32, @builtin(instance_index) instance: u32) -> Varyings {
  let mark = resolve(instance + index / 4);
  if (mark.half_width <= 0) { return Varyings(vec4f(2, 2, 2, 1), vec2f(), vec4f(), vec4f()); }
  let span = mark.b - mark.a;
  let extent = length(span);
  let along = select(vec2f(1, 0), span / extent, extent > 1e-3);
  let half_size = vec2f(extent / 2 + mark.cap, mark.half_width);
  let corner = vec2f(f32(index & 1), f32((index >> 1) & 1)) * 2 - 1;
  let local = corner * (half_size + 0.5); // the antialiased edge reaches half a pixel further
  let pixel = (mark.a + mark.b) / 2 + along * local.x + vec2f(-along.y, along.x) * local.y;
  return Varyings(clip(pixel), local, vec4f(half_size, mark.corners), vec4f(mark.ring, mark.lift, mark.extra, mark.cap));
}

@fragment fn fragment(in: Varyings) -> @location(0) vec4f {
  let radius = select(in.box.z, in.box.w, in.local.x > 0);
  let q = abs(in.local) - in.box.xy + radius;
  let edge = min(max(q.x, q.y), 0) + length(max(q, vec2f())) - radius;
  let inside = select(1, saturate(0.5 - edge - in.info.x), in.info.x > 0);
  let paint = fill(vec2f(in.local.y, in.local.x + in.box.x - in.info.w), edge, in.info.z);
  let lifted = mix(paint, vec4f(1, 1, 1, paint.a), 0.2 * in.info.y);
  let color = mix(series.surface, lifted, inside);
  let alpha = color.a * saturate(0.5 - edge);
  return vec4f(color.rgb * alpha, alpha);
}
