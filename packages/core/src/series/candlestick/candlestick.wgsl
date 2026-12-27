// Center, width, lowest and highest value.
@group(0) @binding(1) var<storage, read> points: array<vec4f>;
// Opening and closing value.
@group(0) @binding(3) var<storage, read> ends: array<vec2f>;

// A candle is a wick with a body on top. The other variant is a stem with a tick on each side.
fn mark(i: u32, part: u32, space: Space) -> Mark {
  let bar = points[i];
  let oc = ends[i];
  if (is_gap(bar.w) || is_gap(bar.z) || is_gap(oc.x) || is_gap(oc.y)) { return HIDDEN; }
  let left = place(space, vec2f(bar.x - bar.y / 2, bar.w));
  let right = place(space, vec2f(bar.x + bar.y / 2, bar.z));
  let band = abs(right.x - left.x);
  let x = (left.x + right.x) / 2;
  let open = place(space, vec2f(bar.x, oc.x)).y;
  let close = place(space, vec2f(bar.x, oc.y)).y;
  let falling = f32(oc.y < oc.x);
  let half = max(space.params.w, 1) / 2;
  // Wide candles need more air than the gap to look separate.
  let gap = max(min(space.params.z, band / 4), band / 5);
  let reach = clamp(band - gap, 1, max(space.params.x, 1)) / 2;
  let lift = f32(series.focus.x >= 0 && abs(series.focus.x - x) < band / 2);
  if (part == 0) { return Mark(vec2f(x, right.y), vec2f(x, left.y), min(half, reach), 0, vec2f(), 0, lift, falling); }
  if (space.choice == 1) {
    let y = select(close, open, part == 1);
    let tip = x + select(reach, -reach, part == 1);
    return Mark(vec2f(x, y), vec2f(tip, y), half, 0, vec2f(), 0, lift, falling);
  }
  let middle = (open + close) / 2;
  let tall = vec2f(0, max(abs(open - close) / 2, half));
  let hollow = f32(falling == 0 && reach > 3 * half && abs(open - close) > 2 * half);
  let radius = vec2f(min(space.params.y, min(reach, tall.y)));
  return Mark(vec2f(x, middle) + tall, vec2f(x, middle) - tall, reach, 0, radius, 0, lift, falling + 2 * hollow);
}
