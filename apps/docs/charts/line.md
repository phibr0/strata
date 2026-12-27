# Lines and areas

`<chart-line-series>` joins values in the order of `x`. It suits anything that changes over time.

@example Lines over time

`import '@strata/core/line'`

| Attribute | Default    | What it does                                                |
| --------- | ---------- | ----------------------------------------------------------- |
| `width`   | `2`        | Width in pixels                                             |
| `curve`   | `straight` | `straight`, `smooth`, `step`, `step-before` or `step-after` |
| `dash`    |            | Lengths of a dash and a gap in pixels, such as `6 4`        |

[Every series](/reference/elements#every-series) also takes `x`, `label`, `axis` and `hidden`.

## Areas

`<chart-area-series>` from `@strata/core/area` fills the space down to zero. It takes the attributes of a line, and [`pattern`](/guide/colors#patterns) and [`stack`](/charts/stack).

@example Area

## Curves

@example Curves

`smooth` only changes the look. Use `step` for values that stay the same until they change, such as prices or settings.

## Dashes

@example Dashes
