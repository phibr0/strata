// A slice of a ring in the middle of the plot. Angles go clockwise from the top.
struct Mark {
  middle: f32,
  half: f32,        // half of its angle
  radii: vec2f,     // inner and outer
  gap: f32,         // distance to the next slice
  lift: f32,        // 1 when hovered
  extra: f32,
}

const HIDDEN = Mark(0, 0, vec2f(), 0, 0, 0);
const TURN = 6.2831853;

struct Varyings {
  @builtin(position) position: vec4f,
  @location(0) at: vec2f,
  @location(1) @interpolate(flat) middle: vec2f, // directions, as sine and cosine
  @location(2) @interpolate(flat) half: vec2f,
  @location(3) @interpolate(flat) radii: vec2f,
  @location(4) @interpolate(flat) other: vec3f,
}

@vertex fn vertex(@builtin(vertex_index) index: u32, @builtin(instance_index) instance: u32) -> Varyings {
  let mark = resolve(instance + index / 4);
  let size = select(0, mark.radii.y + 1, mark.half > 0);
  let at = (vec2f(f32(index & 1), f32((index >> 1) & 1)) * 2 - 1) * size;
  // A full circle has no sides, so its gap is too far inside to show.
  let gap = select(mark.gap, -4 * mark.radii.y, mark.half > 3.1415);
  return Varyings(
    clip(series.viewport / 2 + at), at, vec2f(sin(mark.middle), cos(mark.middle)),
    vec2f(sin(mark.half), cos(mark.half)), mark.radii, vec3f(gap, mark.lift, mark.extra),
  );
}

@fragment fn fragment(in: Varyings) -> @location(0) vec4f {
  let radius = length(in.at);
  // Mirrored onto one half of the slice, whose middle points up. Angles themselves would not do:
  // atan2 may return either sign where the other coordinate is zero.
  let own = vec2f(
    abs(in.at.x * in.middle.y + in.at.y * in.middle.x),
    in.at.x * in.middle.x - in.at.y * in.middle.y,
  );
  let beyond = own.x * in.half.y - own.y * in.half.x;
  let along = own.x * in.half.x + own.y * in.half.y;
  // Behind the center, the center itself is the closest point of the side.
  let side = select(select(-radius, radius, beyond > 0), beyond, along > 0) + in.other.x / 2;
  let edge = max(max(radius - in.radii.y, in.radii.x - radius), side);
  let paint = fill(in.at, edge, in.other.z);
  let alpha = paint.a * saturate(0.5 - edge);
  return vec4f(mix(paint.rgb, vec3f(1), 0.2 * in.other.y) * alpha, alpha);
}
