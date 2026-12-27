# Candlesticks

`<chart-candlestick-series>` shows how a price moved in each period, from the four columns `open`, `high`, `low` and `close`.

@example Candlesticks

`import '@strata/core/candlestick'`

| Attribute   | Default  | What it does                   |
| ----------- | -------- | ------------------------------ |
| `variant`   | `candle` | `candle` or `ohlc`             |
| `width`     | `1.5`    | Width of the lines             |
| `radius`    | `1`      | Rounding of the corners        |
| `gap`       | `2`      | Smallest space between candles |
| `thickness` |          | Largest width in pixels        |

Candles fill four fifths of their period, so they get wider as you zoom in. The colors are `--chart-rise` and `--chart-fall`. Zoomed out, neighboring periods are combined into one, with the first opening, the last closing and the extremes in between.

## Ticks instead of candles

@example Open, high, low, close
