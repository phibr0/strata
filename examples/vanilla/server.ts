/**
 * No framework and no bundler: Node renders the chart to HTML, and the browser
 * loads the published modules as they are.
 */
import { createReadStream, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Table } from '@strata/core/data';
import { renderChart } from '@strata/core/ssr';

const library = fileURLToPath(new URL('../dist/', import.meta.resolve('@strata/core')));
const columns = { month: ['Jan', 'Feb', 'Mar', 'Apr'], revenue: [42, 31, 48, 53], cost: [35, 34, 36, 38] };

const chart = renderChart({
  label: 'Revenue and cost, in thousand euros',
  data: Table.create(columns),
  series: [
    { kind: 'bar', x: 'month', y: 'revenue', label: 'Revenue' },
    { kind: 'line', x: 'month', y: 'cost', label: 'Cost' },
  ],
  axes: [{ side: 'bottom' }, { side: 'left', grid: true }],
  legend: true,
  tooltip: true,
});

const page = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Strata without a framework</title>
    <link rel="icon" href="data:," />
    <link rel="stylesheet" href="/strata/theme.css" />
    <style>:root { color-scheme: light dark; background: Canvas; } body { max-width: 40rem; margin: 2rem auto; }</style>
    <script type="module">
      import { Table } from '/strata/index.js';
      import '/strata/axis.js';
      import '/strata/bar.js';
      import '/strata/legend.js';
      import '/strata/line.js';
      import '/strata/tooltip.js';
      document.querySelector('chart-root').data = Table.create(${JSON.stringify(columns)});
    </script>
  </head>
  <body>${chart}</body>
</html>`;

const TYPES: Readonly<Record<string, string>> = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
};

const server = createServer((request, response) => {
  response.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  response.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  const { pathname } = new URL(request.url ?? '/', 'http://localhost');
  if (pathname === '/') return response.setHeader('Content-Type', 'text/html').end(page);
  // Normalizing an absolute path removes any "..", which keeps requests inside the library.
  const file = join(library, normalize(pathname).replace(/^\/strata\//, '/'));
  const type = TYPES[extname(file)];
  if (!type || !existsSync(file)) return response.writeHead(404).end();
  createReadStream(file).pipe(response.setHeader('Content-Type', type));
});

server.listen(Number(process.env['PORT'] ?? 5180), () => {
  console.log(`http://localhost:${(server.address() as { port: number }).port}`);
});
