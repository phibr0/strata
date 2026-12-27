// Slices lie one after the other, from 0 to 1. The first buffer has their starts, the other one their ends.
@group(0) @binding(1) var<storage, read> starts: array<vec2f>;
@group(0) @binding(3) var<storage, read> ends: array<vec2f>;

fn mark(i: u32, part: u32, space: Space) -> Mark {
  let at = place(space, starts[i]);
  let start = 1 - at.y / series.viewport.y;
  let end = ends[i].y * space.range.x + space.range.y;
  let outer = max(min(series.viewport.x, series.viewport.y) / 2 - 1, 0);
  let half = (end - start) * TURN / 2;
  // The first option is a share, not a length, so it must not grow with the density of the display.
  let inner = select(-1, space.params.x / series.unit * outer, space.params.x > 0);
  let hovered = series.focus.x >= 0 && abs(series.focus.x - at.x) < 1;
  // Very thin slices would otherwise be all gap.
  let gap = min(space.params.y, half * outer);
  let slice = (i + space.last + 1 - series.first) % (space.last + 1);
  return Mark((start + end) * TURN / 2, half, vec2f(inner, outer), gap, f32(hovered), f32(slice));
}
