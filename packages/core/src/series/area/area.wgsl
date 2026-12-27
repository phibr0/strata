@group(0) @binding(1) var<storage, read> points: array<vec2f>;

fn mark(i: u32, part: u32, space: Space) -> Mark {
  if (i >= space.last) { return HIDDEN; }
  let start = points[i];
  let end = points[i + 1];
  if (is_gap(start.y) || is_gap(end.y)) { return HIDDEN; }
  let b = place(space, start);
  let c = place(space, end);
  var from = b;
  var to = c;
  if (space.parts > 1) {
    var before = points[max(i, 1) - 1];
    var after = points[min(i + 2, space.last)];
    if (is_gap(before.y)) { before = start; }
    if (is_gap(after.y)) { after = end; }
    let a = place(space, before);
    let d = place(space, after);
    from = trace(a, b, c, d, part, space);
    to = trace(a, b, c, d, part + 1, space);
  }
  return Mark(vec2f(from.x, to.x), vec2f(from.y, to.y), vec2f(space.baseline), 0.2);
}
