# Your own types and parts

## A chart type

`defineSeries()` registers a new element. This one draws lollipops:

@example Your own chart type

A type has two halves:

- **`spec`** describes it: the columns it reads, its options with their defaults, whether its axis includes zero, and how the pointer finds a mark. From this follow the element, its attributes, tooltip, legend and keyboard.
- **`renderer`** draws it. `geometry` prepares the data, and a function in [WGSL](https://www.w3.org/TR/WGSL/) turns one element of it into a mark.

| `geometry` | One element is                                        | `points[i]` holds                       |
| ---------- | ----------------------------------------------------- | --------------------------------------- |
| `line`     | A step between two points, reduced to what is visible | `x`, `y`                                |
| `bar`      | A value, or a group of them where they get too narrow | Center, width, lowest and highest value |
| `candle`   | The same for four columns                             | Center, width, lowest and highest value |
| `rows`     | Every single row, kept on the graphics card           | `x`, `y`                                |

The first three keep any chart fast, because they never draw much more than one mark per pixel.

**The mark** is what your function returns. The built-in `box` is a rounded box around a line from `a` to `b`, which is enough for lines, bars, dots and stems:

```wgsl
struct Mark {
  a: vec2f,
  b: vec2f,
  half_width: f32,
  cap: f32,         // how far the box extends past a and b
  corners: vec2f,   // corner radius at the a end and the b end
  ring: f32,        // width of the outline in the surface color
  lift: f32,        // 1 when hovered
  extra: f32,       // for your own fill
}
```

`place(space, point)` turns values into pixels, on any scale. `space.params` holds your options, already multiplied for the screen. `is_gap(value)` is true for missing values. Because all types share these marks, a chart can morph from any of them into yours.

## A part

Extend `ChartPart` for anything that belongs to a chart and is drawn with HTML:

@example Your own part

`render(frame)` runs at most once per frame, and only when something changed. The frame has everything the chart knows: the series and their columns, the ranges in view, the size and the data at the pointer.
