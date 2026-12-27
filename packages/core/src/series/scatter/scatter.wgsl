@group(0) @binding(1) var<storage, read> points: array<vec2f>;
// How close the dots are to becoming a picture of their density, from 0 to 1. See crowd.ts.
@group(0) @binding(3) var<storage, read> crowding: array<f32>;

fn mark(i: u32, part: u32, space: Space) -> Mark {
  let point = points[i];
  if (is_gap(point.y)) { return HIDDEN; }
  let center = place(space, point);
  let radius = space.params.x;
  let ring = min(space.params.y, radius / 2) * (1 - smoothstep(0.25, 1, crowding[0]));
  return Mark(center, center, radius, radius, vec2f(radius), ring, 0, 0);
}
