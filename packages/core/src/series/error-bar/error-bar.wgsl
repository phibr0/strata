// Center, width, lowest and highest value.
@group(0) @binding(1) var<storage, read> points: array<vec4f>;

fn mark(i: u32, part: u32, space: Space) -> Mark {
  let bar = points[i];
  if (is_gap(bar.w) || is_gap(bar.z)) { return HIDDEN; }
  let left = place(space, vec2f(bar.x - bar.y / 2, bar.w));
  let right = place(space, vec2f(bar.x + bar.y / 2, bar.z));
  let own = slot_of(left.x, right.x, space.params.x, space.params.z, space);
  let width = own.x;
  let x = own.y;
  let half = min(space.params.w, width) / 2;
  let lift = f32(series.focus.x >= 0 && series.focus.x > min(left.x, right.x) && series.focus.x < max(left.x, right.x));
  if (part == 0) { return Mark(vec2f(x, right.y), vec2f(x, left.y), half, 0, vec2f(), 0, lift, 0); }
  let y = select(left.y, right.y, part == 1);
  let reach = min(space.params.y, width) / 2;
  if (reach < 1e-3) { return HIDDEN; }
  return Mark(vec2f(x - reach, y), vec2f(x + reach, y), half, 0, vec2f(), 0, lift, 0);
}
