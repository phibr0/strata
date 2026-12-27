// Counts dots per cell of a grid. Cells are at most a pixel wide, except for large dots. See crowd.ts for the steps.
const GROUP = 256u;     // dots per workgroup
const ACROSS = 32768u;  // workgroups in each row of a dispatch, which has a limit of its own
const SPAN = 256u;      // workgroups that share a subtotal
const SPANS = 2048u;
// Cells with running totals of their own. No dot is wider, so it reaches into two at most.
const SEGMENT = 64u;
// Pixels along each side of the tiles that make up the picture. Empty ones are left out.
const TILE = 32.0;

fn cell_size() -> f32 {
  return max(clamp(series.unit / 2, 0.5, 1), floor(series.to.params.x / 12));
}

// Dots outside the plot still reach into it by their radius.
fn grid_size() -> vec2u {
  return vec2u(ceil((series.viewport + 2 * series.to.params.x) / cell_size())) + 1;
}

fn cell_of(point: vec2f) -> vec2f {
  return (place(series.to, point) + series.to.params.x) / cell_size();
}

fn is_inside(cell: vec2f) -> bool {
  return all(cell >= vec2f()) && all(cell < vec2f(grid_size()));
}

fn ring_index(n: u32) -> u32 {
  let i = series.first + n;
  let size = series.to.last + 1;
  return select(i, i - size, i >= size);
}
