import { server } from 'vite-plus/test/browser';

/** Tests that hit a known browser bug are expected to fail. They turn red once the browser is fixed. */
export const bugs = {
  /** Firefox does not support wide colors on WebGPU. */
  paleColors: { fails: server.browser === 'firefox' },
  /** Safari places the labels of server-rendered annotations a few pixels off. */
  shiftedLabels: { fails: server.browser === 'webkit' },
};
