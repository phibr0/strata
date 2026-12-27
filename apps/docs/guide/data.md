# Data

A chart reads named columns from a `Table`:

```js
import { Table } from '@strata/core';

const table = Table.create({
  day: [Temporal.PlainDate.from('2026-03-01'), Temporal.PlainDate.from('2026-03-02')],
  visitors: [310, 420],
});

chart.data = table;
```

Series pick their columns with `x`, `y` and so on. A table given to the chart serves all of its series. A series can also have its own: `series.data = otherTable`.

## What a column can hold

| Values                                             | Shown as                                            |
| -------------------------------------------------- | --------------------------------------------------- |
| `number[]`, `Float64Array`, `Float32Array`         | Numbers. `NaN` leaves a gap                         |
| `string[]`                                         | Categories, in order of appearance                  |
| `Temporal.PlainDate[]`, `Temporal.PlainDateTime[]` | The same date and time for every reader             |
| `Temporal.Instant[]`                               | Exact moments, in the reader's or chart's time zone |

**Dates** are [`Temporal`](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Temporal) values. Use a plain date for a day that is the same everywhere, such as a holiday, and an instant for a moment, such as a payment. A `Date` is refused, because it cannot tell the two apart; convert it with `date.toTemporalInstant()`. TypeScript needs `esnext.temporal` in `lib`.

**Order matters for most series.** They need rows with ascending `x`. Scatter plots, heatmaps, histograms and pies take any order.

## Missing values

`NaN` is a missing value. It leaves a gap instead of a line to zero.

@example Missing values

## Large data

`Table.create` copies the columns into shared memory once. After that, nothing is copied again, however many charts use them.

- **Typed arrays copy fastest.** A `Float32Array` also takes half the memory, and its seven digits are enough for most values.
- **Times as numbers.** Creating a million `Temporal` objects is slow. Start the column with a single one, and append the rest as epoch milliseconds:

```js
const table = Table.create({ time: [start], value: [first] }, { capacity: 1_000_000 });

table.append({
  time: Float64Array.from({ length: 999_999 }, (_, i) => start.epochMilliseconds + (i + 1) * 1000),
  value: measurements,
});
```

`capacity` is the number of rows to keep room for. See [Live data](/guide/live-data) for tables that keep growing.

## When something is wrong

A chart says what to fix, in its own place and as a [`chart-error`](/reference/javascript#events) event.

@example When something is wrong
