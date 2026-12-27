// Center, width, lowest and highest value.
@group(0) @binding(1) var<storage, read> points: array<vec4f>;

// The part of one of its two lines, picked by `lane`: 2 is the lower one.
fn side(i: u32, part: u32, lane: u32, space: Space) -> vec4f {
  let b = place(space, vec2f(points[i].x, points[i][lane]));
  let c = place(space, vec2f(points[i + 1].x, points[i + 1][lane]));
  if (space.parts == 1) { return vec4f(b, c); }
  var knots: array<vec2f, 4>;
  knots[1] = b;
  knots[2] = c;
  for (var n = 0u; n < 4; n += 3) {
    let neighbour = min(max(i + n, 1) - 1, space.last);
    let used = select(neighbour, clamp(neighbour, i, i + 1), is_gap(points[neighbour].w));
    knots[n] = place(space, vec2f(points[used].x, points[used][lane]));
  }
  return vec4f(
    trace(knots[0], knots[1], knots[2], knots[3], part, space),
    trace(knots[0], knots[1], knots[2], knots[3], part + 1, space),
  );
}

fn mark(i: u32, part: u32, space: Space) -> Mark {
  if (i >= space.last || is_gap(points[i].w) || is_gap(points[i + 1].w)) { return HIDDEN; }
  let low = side(i, part, 2, space);
  let high = side(i, part, 3, space);
  let gap = SLIT * series.unit;
  let span = max((low.yw - high.yw) / 2, vec2f());
  // Stacked areas leave a thin line of background to the one they stand on or hang below.
  let pos = select(vec2f(), vec2f(gap), low.yw < vec2f(space.baseline - 0.5));
  let neg = select(vec2f(), vec2f(gap), high.yw > vec2f(space.baseline + 0.5));
  return Mark(high.xz, high.yw + min(neg, span), low.yw - min(pos, span), SHADE);
}
