@group(0) @binding(2) var<storage, read_write> cells: array<u32>;

// Turns each segment of the grid into running totals, so a pixel can count a whole span of dots with a few reads.
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) id: vec3u, @builtin(local_invocation_index) local: u32) {
  let size = grid_size();
  let line = id.y * 64 + local;
  if (line >= size.y) { return; }
  let first = line * size.x;
  let end = first + min((id.x + 1) * SEGMENT, size.x);
  var total = 0u;
  for (var i = first + id.x * SEGMENT; i < end; i++) {
    total += cells[i];
    cells[i] = total;
  }
}
