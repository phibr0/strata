// Center, width, lowest and highest value.
@group(0) @binding(1) var<storage, read> points: array<vec4f>;

fn mark(i: u32, part: u32, space: Space) -> Mark {
  let bar = points[i];
  if (is_gap(bar.w)) { return HIDDEN; }
  // Pixels grow downwards, so the highest value has the smallest y.
  let left = place(space, vec2f(bar.x - bar.y / 2, bar.w));
  let right = place(space, vec2f(bar.x + bar.y / 2, bar.z));
  let own = slot_of(left.x, right.x, space.params.x, space.params.z, space);
  let width = own.x;
  let x = own.y;
  var top = left.y;
  var bottom = select(right.y, space.baseline, is_gap(bar.z));
  if (!is_floating()) {
    top = min(top, space.baseline);
    bottom = max(bottom, space.baseline);
  }
  let negative = bottom - space.baseline > space.baseline - top;
  // A segment leaves a gap to the one it stands on, so its own end stays exact.
  let stands = is_floating() && abs(select(bottom, top, negative) - space.baseline) > 0.5;
  let slit = select(0, min(space.params.z, (bottom - top) / 2), stands);
  let base = vec2f(x, select(bottom - slit, top + slit, negative));
  let end = vec2f(x, select(top, bottom, negative));
  if (abs(base.y - end.y) < 1e-3) { return HIDDEN; }
  let radius = select(min(space.params.y, min(width, abs(base.y - end.y)) / 2), 0, (series.flags & select(4u, 8u, negative)) != 0);
  let hovered = series.focus.x >= 0 && series.focus.x > min(left.x, right.x) && series.focus.x < max(left.x, right.x);
  return Mark(base, end, width / 2, 0, vec2f(0, radius), 0, f32(hovered), 0);
}
