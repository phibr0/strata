# Live data

Append rows, and every chart that shows the table updates by itself:

```js
table.append({ time: [Date.now()], inlet: [62.4], outlet: [48.1] });
```

@example Live data

- **`capacity`** in the options of `Table.create` limits the rows. When it is reached, the oldest make room.
- **`follow`** on the chart keeps the newest data in view: here `follow="30000"`, the last 30,000 milliseconds. Zooming or panning stops it.
- **Each append needs every column**, all with the same number of rows.

You can append as often as you like. Charts draw at most once per frame, and those off screen about once a second.

## From a worker

A table can be filled on another thread, so parsing and computing never hold up the page. Create it there and send its handle, which is small and shares the memory:

::: code-group

```js [worker.js]
import { Table } from '@strata/core/data';

const table = Table.create({ time: [start], price: [first] }, { capacity: 100_000 });
postMessage(table.handle);

socket.onmessage = ({ data }) => table.append(parse(data));
```

```js [page.js]
import { Table } from '@strata/core';

worker.onmessage = ({ data }) => {
  chart.data = Table.open(data);
};
```

:::

`@strata/core/data` is the table without the elements, for places that have no page. Only one thread may append to a table.
