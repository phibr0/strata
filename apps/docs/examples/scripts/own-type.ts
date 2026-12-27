import { box, defineSeries } from '@strata/core';

defineSeries({
  spec: {
    kind: 'lollipop',
    columns: ['y'],
    options: { radius: 7, stem: 2 },
    baseline: 0,
    padded: true,
    snap: 'column',
    labels: 'each',
    highlights: true,
    swatch: 'dot',
  },
  renderer: {
    // One element per value, and two marks for each: the stem and the dot.
    geometry: 'bar',
    parts: [2],
    layers: [
      {
        primitive: box,
        mark: `
          // Center, width, lowest and highest value.
          @group(0) @binding(1) var<storage, read> points: array<vec4f>;

          fn mark(i: u32, part: u32, space: Space) -> Mark {
            let bar = points[i];
            if (is_gap(bar.w)) { return HIDDEN; }
            let top = place(space, vec2f(bar.x, select(bar.z, bar.w, bar.w > 0)));
            let reach = place(space, vec2f(bar.x + bar.y / 2, 0)).x - top.x;
            let hovered = f32(abs(series.focus.x - top.x) < reach);
            let radius = min(space.params.x, reach);
            if (part == 0) {
              let foot = vec2f(top.x, space.baseline);
              return Mark(foot, top, space.params.y / 2, 0, vec2f(), 0, hovered, 0);
            }
            return Mark(top, top, radius, radius, vec2f(radius), 0, hovered, 0);
          }`,
      },
    ],
  },
});

export default function (): void {}
