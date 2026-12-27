# Exploring

## Tooltip

`<chart-tooltip>` shows the data at the pointer, at the finger or at the keyboard cursor. Lines and bars show all values at the same `x`, dots and cells the one that is meant.

## Zoom

`<chart-zoom>` lets readers move along `x`:

| Input    | Pan            | Zoom                 | Show everything |
| -------- | -------------- | -------------------- | --------------- |
| Mouse    | Drag           | Ctrl or ⌘ and scroll | Double-click    |
| Trackpad | Swipe sideways | Pinch                | Double-click    |
| Touch    | Swipe sideways | Pinch                | Pinch           |
| Keyboard | With the strip | `+` and `-`          | `0`             |

Scrolling up and down still moves the page.

The strip is `<chart-overview>`. It shows all the data, with a window over the part in view that can be dragged or moved by keyboard.

@example Zoom and overview

## Linked charts

Charts whose `<chart-link>` names the same `group` share what is pointed at and what is in view. Their plots line up as well.

@example Linked charts

## Leaving series out

A click in the legend hides a series. `hidden` leaves it out from the start, and the reader can add it.

@example Hidden at first
