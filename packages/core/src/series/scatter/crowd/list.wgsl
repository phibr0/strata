@group(0) @binding(1) var<storage, read> points: array<vec2f>;
@group(0) @binding(3) var<storage, read_write> groups: array<u32>;
@group(0) @binding(5) var<storage, read_write> list: array<vec2f>;
var<workgroup> start: u32;
var<workgroup> found: array<u32, GROUP>;

// Lists the visible dots in the order of their rows, so none changes places with another it overlaps.
@compute @workgroup_size(256) fn main(@builtin(workgroup_id) id: vec3u, @builtin(local_invocation_index) local: u32) {
  let group = id.y * ACROSS + id.x;
  let n = group * GROUP + local;
  if (local == 0) {
    start = groups[group / SPAN];
    for (var other = group / SPAN * SPAN; other < group; other++) { start += groups[SPANS + other]; }
  }
  let ok = n < series.count;
  let point = points[select(0u, ring_index(n), ok)];
  let visible = ok && !is_gap(point.y) && is_inside(cell_of(point));
  found[local] = u32(visible);
  for (var step = 1u; step < GROUP; step *= 2) {
    workgroupBarrier();
    let add = select(0u, found[local - step], local >= step);
    workgroupBarrier();
    found[local] += add;
  }
  if (visible) { list[start + found[local] - 1] = point; }
}
