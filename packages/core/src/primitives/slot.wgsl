// Width and center of a mark that shares its step on the x axis with those of other series.
fn slot_of(left: f32, right: f32, thickness: f32, spacing: f32, space: Space) -> vec2f {
  let band = abs(right - left);
  // Marks of one step stay closer to each other than to those of the next.
  let margin = select(0, min(band / 5, 8 * series.unit), space.slot.y > 1);
  let share = (band - margin) / space.slot.y;
  let gap = min(spacing, share / 4);
  let width = clamp(share - gap, 1, max(thickness, 1));
  return vec2f(width, (left + right) / 2 + (space.slot.x - (space.slot.y - 1) / 2) * (width + gap));
}
