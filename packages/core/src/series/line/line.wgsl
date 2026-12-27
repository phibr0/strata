@group(0) @binding(1) var<storage, read> points: array<vec2f>;
// Distance along the line up to each point, for dashes.
@group(0) @binding(3) var<storage, read> lengths: array<f32>;

// Each element joins one point with the next, in several parts where the line bends.
fn mark(i: u32, part: u32, space: Space) -> Mark {
  let next = min(i + 1, space.last);
  let start = points[i];
  var end = points[next];
  if (is_gap(start.y)) { return HIDDEN; }
  let lone = i == space.last || is_gap(end.y);
  if (part > 0 && lone) { return HIDDEN; }
  // A point beside a gap still shows, as a dot.
  if (lone) { end = start; }
  let b = place(space, start);
  let c = place(space, end);
  let radius = space.params.x / 2;
  let is_dashed = space.params.z > 0;
  var from = b;
  var to = c;
  var along = select(0, lengths[i], is_dashed);
  if (space.parts > 1 && !lone) {
    var before = points[max(i, 1) - 1];
    var after = points[min(i + 2, space.last)];
    if (is_gap(before.y)) { before = start; }
    if (is_gap(after.y)) { after = end; }
    let a = place(space, before);
    let d = place(space, after);
    from = trace(a, b, c, d, part, space);
    to = trace(a, b, c, d, part + 1, space);
    if (is_dashed && part > 0) {
      var done = 0.0;
      var total = 0.0;
      var last = b;
      for (var knot = 1u; knot <= space.parts; knot++) {
        let point = trace(a, b, c, d, knot, space);
        total += distance(last, point);
        if (knot == part) { done = total; }
        last = point;
      }
      along += done / max(total, 1e-6) * (lengths[next] - lengths[i]);
    }
  }
  return Mark(from, to, radius, radius, vec2f(radius), 0, 0, along);
}
