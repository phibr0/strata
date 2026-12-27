@group(0) @binding(3) var<storage, read_write> groups: array<u32>;
@group(0) @binding(4) var<storage, read_write> decision: array<u32>;
override LAYERS: f32;

// Chooses between single dots and a picture of their density by how much the visible dots overlap.
@compute @workgroup_size(1) fn main() {
  let count = (series.count + GROUP - 1) / GROUP;
  var total = 0u;
  for (var span = 0u; span * SPAN < count; span++) {
    let own = groups[span];
    groups[span] = total;
    total += own;
  }
  let radius = series.to.params.x;
  let layers = f32(total) * 3.1416 * radius * radius / (series.viewport.x * series.viewport.y);
  let crowded = layers > LAYERS;
  decision[0] = bitcast<u32>(layers / LAYERS);
  // Arguments of the draws for the dots and for the density, then of the dispatches that list the dots and
  // that sum up the grid.
  decision[1] = 4;
  decision[2] = select(total, 0, crowded);
  decision[5] = 4;
  let tiles = vec2u(ceil(series.viewport / TILE));
  decision[6] = select(0, tiles.x * tiles.y, crowded);
  decision[9] = select(min(count, ACROSS), 0, crowded);
  decision[10] = (count + ACROSS - 1) / ACROSS;
  decision[11] = 1;
  decision[12] = select(0, (grid_size().x + SEGMENT - 1) / SEGMENT, crowded);
  decision[13] = (grid_size().y + 63) / 64;
  decision[14] = 1;
}
