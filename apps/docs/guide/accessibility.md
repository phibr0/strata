# Accessibility

Give every chart and series a `label`, and add a `<chart-table>` where the exact numbers matter. The rest works by itself.

## Keyboard

The plot takes the focus with Tab. From there:

| Key                    | Does                                                    |
| ---------------------- | ------------------------------------------------------- |
| `←` `→`                | Previous or next value                                  |
| `↑` `↓`                | Another series, or the cell above or below in a heatmap |
| `Page up`, `Page down` | A tenth of the data further or back                     |
| `Home`, `End`          | First or last value                                     |
| `+`, `-`, `0`          | Zoom in, zoom out, show everything                      |

In a horizontal chart, the arrows follow the turned axes. Legend, overview and table are reached with Tab as well.

## Screen readers

A chart introduces itself with its label and a summary: which series there are, of what kind, how many points and between which values. Each step with the keyboard reads out the data at the cursor. The words are [translated](/guide/languages) where you provide them.

## Color and contrast

- The default colors stay apart for common kinds of color blindness, and [patterns](/guide/colors#patterns) or [names at the lines](/guide/labels#names-instead-of-a-legend) make a chart independent of color.
- With `prefers-contrast: more`, all series colors reach a contrast of at least 4.5 to 1.
- In forced colors mode, such as the contrast themes of Windows, charts use the colors of the system.

## Motion

Morphing, gliding and easing stop under `prefers-reduced-motion`. New data still appears.
