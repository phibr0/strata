@group(0) @binding(1) var<storage, read> points: array<vec2f>;
@group(0) @binding(2) var<storage, read_write> cells: array<atomic<u32>>;
@group(0) @binding(3) var<storage, read_write> groups: array<atomic<u32>>;
var<workgroup> found: atomic<u32>;

@compute @workgroup_size(256) fn main(@builtin(workgroup_id) id: vec3u, @builtin(local_invocation_index) local: u32) {
  let group = id.y * ACROSS + id.x;
  let n = group * GROUP + local;
  if (n < series.count) {
    let point = points[ring_index(n)];
    let cell = cell_of(point);
    if (!is_gap(point.y) && is_inside(cell)) {
      atomicAdd(&cells[u32(cell.y) * grid_size().x + u32(cell.x)], 1);
      atomicAdd(&found, 1);
    }
  }
  workgroupBarrier();
  if (local == 0) {
    let count = atomicLoad(&found);
    atomicStore(&groups[SPANS + group], count);
    atomicAdd(&groups[group / SPAN], count);
  }
}
