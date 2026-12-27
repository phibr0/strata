import { Table } from '@strata/core';
import '@strata/core/axis';
import '@strata/core/bar';
import '@strata/core/line';
import '@strata/core/theme.css';
import '@strata/core/tooltip';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';

const data = Table.create({
  month: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
  revenue: [42, 31, 48, 53, 50, 61],
});

function App() {
  const [kind, setKind] = useState<'bar' | 'line'>('bar');
  const [month, setMonth] = useState('');
  const Series = `chart-${kind}-series` as const;
  return (
    <main style={{ maxWidth: '40rem', margin: '2rem auto', fontFamily: 'system-ui' }}>
      <button type="button" onClick={() => setKind(kind === 'bar' ? 'line' : 'bar')}>
        Show as {kind === 'bar' ? 'line' : 'bars'}
      </button>
      <chart-root
        data={data}
        label="Monthly revenue, in thousand euros"
        onchart-active={({ detail: [lead] }) =>
          setMonth(lead ? (data.column('month').categories[lead.x] ?? '') : '')
        }
      >
        <chart-axis side="bottom" />
        <chart-axis side="left" grid />
        <Series x="month" y="revenue" label="Revenue" />
        <chart-tooltip />
      </chart-root>
      <output>{month || 'Hover a month'}</output>
    </main>
  );
}

createRoot(document.querySelector('#app')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
