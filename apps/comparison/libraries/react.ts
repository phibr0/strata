import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { Library } from '../library.ts';

/** React without a chart, to tell its size apart from that of Recharts. */
export default {
  prepare: () => null,
  mount(container) {
    const root = createRoot(container);
    flushSync(() => root.render(null));
    return { view() {}, append() {}, remove: () => root.unmount() };
  },
} satisfies Library<null>;
