@group(0) @binding(1) var<storage, read> points: array<vec2f>;
// The same x again, and the value that decides the color.
@group(0) @binding(3) var<storage, read> values: array<vec2f>;

fn mark(i: u32, part: u32, space: Space) -> Mark {
  let value = values[i].y;
  let point = points[i];
  if (value > 1e29 || is_gap(point.y)) { return HIDDEN; }
  let center = place(space, point);
  // For a grid, the slot is the size of a cell in pixels.
  let gap = min(vec2f(space.params.x), space.slot / 4);
  let half = max(space.slot - gap, vec2f(1)) / 2;
  let radius = min(space.params.y, min(half.x, half.y));
  let hovered = series.focus.x >= 0 && all(abs(series.focus - center) < space.slot / 2);
  let shade = saturate(value * space.range.x + space.range.y);
  let up = vec2f(0, half.y);
  return Mark(center + up, center - up, half.x, 0, vec2f(radius), 0, 0, shade + 2 * f32(hovered));
}
