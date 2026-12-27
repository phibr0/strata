import type { Library } from '../library.ts';

/** The size of the test page itself. */
export default {
  prepare: () => null,
  mount: () => ({ view() {}, append() {}, remove() {} }),
} satisfies Library<null>;
