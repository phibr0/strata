// Slope of a curve through b that never leaves the range of its neighbours (Steffen 1990).
fn slope(a: vec2f, b: vec2f, c: vec2f) -> f32 {
  let left = (b - a) / max(b.x - a.x, 1e-6);
  let right = (c - b) / max(c.x - b.x, 1e-6);
  let middle = (left.y * (c.x - b.x) + right.y * (b.x - a.x)) / max(c.x - a.x, 1e-6);
  return (sign(left.y) + sign(right.y)) * min(min(abs(left.y), abs(right.y)), abs(middle) / 2);
}

// Knot of a line from b to c, with a and d as its neighbours. The choices are straight, smooth,
// and steps in the middle, before and after a point; see curve.ts.
fn trace(a: vec2f, b: vec2f, c: vec2f, d: vec2f, knot: u32, space: Space) -> vec2f {
  if (knot == 0) { return b; }
  if (knot >= space.parts) { return c; }
  if (space.choice == 1) {
    let t = f32(knot) / f32(space.parts);
    let run = c.x - b.x;
    let from = select(slope(a, b, c), (c.y - b.y) / max(run, 1e-6), a.x == b.x);
    let to = select(slope(b, c, d), (c.y - b.y) / max(run, 1e-6), c.x == d.x);
    let s = 1 - t;
    let y = s * s * (1 + 2 * t) * b.y + s * s * t * run * from + t * t * (3 - 2 * t) * c.y - t * t * s * run * to;
    return vec2f(b.x + t * run, y);
  }
  let turn = select(select(c.x, b.x, space.choice == 3), (b.x + c.x) / 2, space.choice == 2);
  return vec2f(turn, select(b.y, c.y, knot == 2));
}
