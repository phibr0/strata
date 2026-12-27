import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { CartesianGrid, Line, LineChart, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts';
import { toPoints, type Point } from './envelope.ts';
import { COLOR, RADIUS, SIZE, type Kind, type Library } from './library.ts';

const FULL = ['dataMin', 'dataMax'] as const;
const dot = ({ cx, cy }: { cx?: number | undefined; cy?: number | undefined }) => (
  <circle cx={cx} cy={cy} r={RADIUS} fill={COLOR} />
);

interface PlotProps {
  readonly kind: Kind;
  readonly points: readonly Point[];
  readonly domain: readonly [number, number] | typeof FULL;
}

function Plot({ kind, points, domain }: PlotProps) {
  const guides = (
    <>
      <CartesianGrid vertical={false} />
      <XAxis type="number" dataKey="x" domain={domain} allowDataOverflow />
      <YAxis type="number" dataKey="y" domain={['auto', 'auto']} />
      <Tooltip isAnimationActive={false} />
    </>
  );
  return kind === 'line' ? (
    <LineChart {...SIZE} data={points}>
      {guides}
      <Line type="linear" dataKey="y" stroke={COLOR} strokeWidth={2} dot={false} isAnimationActive={false} />
    </LineChart>
  ) : (
    <ScatterChart {...SIZE}>
      {guides}
      <Scatter data={points} shape={dot} isAnimationActive={false} />
    </ScatterChart>
  );
}

export const recharts = (
  reduce: (points: readonly Point[], start?: number, end?: number) => readonly Point[],
): Library<Point[]> => ({
  prepare: toPoints,
  mount(container, kind, points) {
    const root = createRoot(container);
    let all = points;
    const render = (domain?: [number, number]): void => {
      const shown = kind === 'line' ? reduce(all, ...(domain ?? [])) : all;
      flushSync(() => root.render(<Plot kind={kind} points={shown} domain={domain ?? FULL} />));
    };
    render();
    return {
      view: (start, end) => render([start, end]),
      append(columns) {
        // React only sees a change when the array is a new one.
        all = all.concat(toPoints(columns));
        render();
      },
      remove: () => root.unmount(),
    };
  },
});
