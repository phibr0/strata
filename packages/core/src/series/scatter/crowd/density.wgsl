@group(0) @binding(2) var<storage, read> cells: array<u32>;
@group(0) @binding(4) var<storage, read> crowding: array<f32>;
override LAYERS: f32;

@vertex fn vertex(@builtin(vertex_index) index: u32, @builtin(instance_index) instance: u32) -> @builtin(position) vec4f {
  let across = u32(ceil(series.viewport.x / TILE));
  let tile = vec2f(vec2u(instance % across, instance / across)) * TILE;
  if (is_empty(tile)) { return vec4f(2, 2, 2, 1); }
  return clip(min(tile + vec2f(f32(index & 1), f32(index >> 1)) * TILE, series.viewport));
}

// Whether no dot reaches into a tile. Looks at whole segments, so it may miss that a tile beside dots is empty.
fn is_empty(tile: vec2f) -> bool {
  let size = grid_size();
  let reach = vec2u((tile + TILE + 2 * series.to.params.x) / cell_size()) + 1;
  let first = vec2u(tile / cell_size());
  for (var line = max(first.y, 1) - 1; line <= min(reach.y, size.y - 1); line++) {
    for (var x = (max(first.x, 1) - 1) / SEGMENT * SEGMENT; x <= min(reach.x, size.x - 1); x += SEGMENT) {
      if (cells[line * size.x + min(x + SEGMENT, size.x) - 1] > 0) { return false; }
    }
  }
  return true;
}

// Dots between two places of a line, with a share of those in the first and the last cell.
fn span(line: u32, ends: vec2f) -> f32 {
  let width = grid_size().x;
  let first = line * width;
  let cell = vec2u(clamp(ends, vec2f(), vec2f(f32(width - 1))));
  // Totals within the segments of both cells, before each of them and including it.
  let before = select(
    vec2u(), vec2u(cells[first + max(cell.x, 1) - 1], cells[first + max(cell.y, 1) - 1]), cell % SEGMENT > vec2u(),
  );
  let own = vec2u(cells[first + cell.x], cells[first + cell.y]) - before;
  let segment = cell / SEGMENT;
  var whole = before.y;
  if (segment.x != segment.y) { whole += cells[first + (segment.x + 1) * SEGMENT - 1]; }
  let share = vec2f(own) * saturate(ends - vec2f(cell));
  return f32(whole - before.x) + share.y - share.x;
}

@fragment fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let turned = vec2f(position.y, series.viewport.y - position.x);
  let pixel = select(position.xy, turned, (series.flags & 1) != 0);
  let center = (pixel + series.to.params.x) / cell_size();
  let radius = series.to.params.x / cell_size();
  var dots = 0.0;
  let last = min(u32(center.y + radius + 0.5), grid_size().y - 1);
  for (var line = u32(max(center.y - radius - 0.5, 0)); line <= last; line++) {
    let rise = f32(line) + 0.5 - center.y;
    let reach = sqrt(max(radius * radius - rise * rise, 0.25));
    dots += span(line, center.x + vec2f(-reach, reach)) * saturate(radius + 0.5 - abs(rise));
  }
  let count = max(dots, 1);
  // Beyond the handover, a single dot gets paler and only many of them reach the full color.
  let pale = 0.35 + 0.65 / sqrt(max(crowding[0], 1));
  let strength = mix(pale, 1, saturate(log2(count) / log2(8 * LAYERS * max(crowding[0], 1))));
  let alpha = min(dots, 1) * (1 - pow(max(1 - series.color.a, 1e-6), count)) * strength;
  return vec4f(series.color.rgb * alpha, alpha);
}
