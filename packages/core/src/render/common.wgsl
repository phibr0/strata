struct Space {
  scale: vec2f,     // geometry units to device pixels, after the logarithm where an axis has one
  offset: vec2f,    // device pixels of `start`
  params: vec4f,    // the spec's options, in device pixels
  slot: vec2f,      // index and count among side-by-side series
  baseline: f32,    // device pixels
  last: u32,        // index of the last element in the geometry
  range: vec2f,     // scale and offset that turn a grid's value into 0 to 1
  choice: u32,      // position of the chosen value in the spec
  parts: u32,       // marks per element
  start: vec2f,     // where the view begins. Subtracting it first keeps positions exact at deep zoom
}

struct Series {
  to: Space,
  origin: Space,    // the chart type being morphed away from
  color: vec4f,
  surface: vec4f,
  palette: array<vec4f, 8>,
  viewport: vec2f,  // lengths of the x and the value axis
  focus: vec2f,     // hovered position in device pixels, negative for none
  log: vec2u,
  morph: f32,       // 0 shows origin, 1 shows to
  unit: f32,        // device pixels per CSS pixel
  first: u32,       // where the rows start in a ring buffer, and how many there are
  count: u32,
  pattern: u32,     // 0 is solid
  // 1: x runs downwards, 2: marks have a lower end of their own,
  // 4 and 8: other segments of a stack stand on positive values, and hang below negative ones
  flags: u32,
}

@group(0) @binding(0) var<uniform> series: Series;

fn place(space: Space, point: vec2f) -> vec2f {
  let ratio = log2(max(point, vec2f(1e-37)));
  return (select(point, ratio, series.log == vec2u(1)) - space.start) * space.scale + space.offset;
}

// Missing values arrive as a huge finite number; see GAP in kernels.rs. A logarithm has no place for zero.
fn is_gap(value: f32) -> bool {
  return value > 1e29 || (series.log.y == 1 && value <= 0);
}

fn is_floating() -> bool {
  return (series.flags & 2) != 0;
}

// The element an instance shows. Morphing into more marks than before starts the extra ones at the last.
fn element(instance: u32, space: Space) -> u32 {
  return min(instance / max(series.to.parts, series.origin.parts), space.last);
}

fn part(instance: u32, space: Space) -> u32 {
  return min(instance % max(series.to.parts, series.origin.parts), space.parts - 1);
}

fn clip(pixel: vec2f) -> vec4f {
  let share = pixel / series.viewport;
  let place = select(share, vec2f(1 - share.y, share.x), (series.flags & 1) != 0);
  return vec4f(place * vec2f(2, -2) + vec2f(-1, 1), 0, 1);
}
