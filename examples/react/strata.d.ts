import type { ChartEventMap } from '@strata/core';
import type { DetailedHTMLProps, HTMLAttributes } from 'react';

type Charts = Pick<HTMLElementTagNameMap, Extract<keyof HTMLElementTagNameMap, `chart-${string}`>>;

/** React sets known properties directly and passes `on…` props as listeners. */
type Props<E> = DetailedHTMLProps<HTMLAttributes<E>, E> &
  Partial<Omit<E, keyof HTMLElement>> & {
    [K in keyof ChartEventMap as `on${K}`]?: (event: ChartEventMap[K]) => void;
  };

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements extends ChartElements {}
  }
}

type ChartElements = { [Tag in keyof Charts]: Props<Charts[Tag]> };
