import type {} from '@vitest/browser-playwright';
import type { BrowserCommand } from 'vite-plus/test/node';

type Page = Parameters<BrowserCommand<[]>>[0]['page'];
export type Media = NonNullable<Parameters<Page['emulateMedia']>[0]>;

/** Real input from outside the page. Positions count from the corner of the browser window. */
const mouse: BrowserCommand<[action: 'move' | 'down' | 'up' | 'wheel', x?: number, y?: number]> = (
  { page },
  action,
  x = 0,
  y = 0,
) => (action === 'move' || action === 'wheel' ? page.mouse[action](x, y) : page.mouse[action]());

const emulateMedia: BrowserCommand<[media: Media]> = ({ page }, media) => page.emulateMedia(media);

export const commands = { mouse, emulateMedia };

type Remote<Command> =
  Command extends BrowserCommand<infer Arguments> ? (...args: Arguments) => Promise<void> : never;

declare module 'vite-plus/test/browser' {
  interface BrowserCommands {
    mouse: Remote<typeof mouse>;
    emulateMedia: Remote<typeof emulateMedia>;
  }
}
