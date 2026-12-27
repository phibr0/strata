import type { FrameSample } from '@strata/core/all';

/** Milliseconds that one frame may take at 60 frames per second. */
const BUDGET = 1000 / 60;

const median = (values: readonly number[]): number =>
  values.toSorted((a, b) => a - b)[values.length >> 1] ?? 0;
const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);

// Browsers round GPU timers to 0.1 ms unless started with a developer flag.
const milliseconds = (value: number): string => (value < 0.1 ? '< 0.1 ms' : `${value.toFixed(1)} ms`);

/**
 * Fills `panel` with how fast the charts inside `scope` draw, and with a dot
 * that only moves smoothly while the main thread is free. The charts need the
 * `profile` attribute.
 */
export function showReadouts(panel: HTMLElement, scope: HTMLElement, signal: AbortSignal): void {
  const list = document.createElement('dl');
  const [rate, main, worker, gpu] = ['Frame rate', 'Main thread blocked', 'Worker time', 'GPU time'].map(
    (label) => {
      const [group, name, value] = ['div', 'dt', 'dd'].map((tag) => document.createElement(tag));
      [name!.textContent, value!.textContent] = [label, '–'];
      group!.append(name!, value!);
      list.append(group!);
      return value!;
    },
  ) as [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
  const showTime = (element: HTMLElement, time: number): void => {
    element.textContent = milliseconds(time);
    element.style.setProperty('--share', `${Math.min(1, time / BUDGET) * 100}%`);
  };
  const [track, dot] = [document.createElement('div'), document.createElement('span')];
  track.className = 'track';
  track.append(dot);
  panel.append(list, track);

  const charts = new Map<EventTarget, FrameSample[]>();
  // Listening while capturing covers every chart inside, although the event does not bubble.
  scope.addEventListener(
    'chart-sample',
    (event) => {
      const { target, detail } = event as CustomEvent<FrameSample>;
      charts.getOrInsertComputed(target!, () => []).push(detail);
    },
    true,
  );

  const { matches: still } = matchMedia('(prefers-reduced-motion: reduce)');
  let frames: number[] = [];
  let resting = true;
  let frame = 0;
  let start = 0;
  let moved = 0;
  // A message sent when a frame begins arrives once its scripts, layout and paint are done.
  const { port1: end, port2: begin } = new MessageChannel();
  end.onmessage = () => frames.push(performance.now() - start);
  const measure = (): void => {
    // Asks for the next frame first, so that it also begins before the charts do.
    frame = requestAnimationFrame(measure);
    start = performance.now();
    begin.postMessage(null);
    if (resting || still) return;
    dot.style.insetInlineStart = `${50 - 50 * Math.cos(moved++ / 40)}%`;
  };
  const visibility = new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(frame);
    if (entry!.isIntersecting) measure();
  });
  visibility.observe(panel);

  const timer = setInterval(() => {
    const recent = [...charts.values()];
    const page = frames;
    charts.clear();
    frames = [];
    const [busiest = []] = recent.toSorted((a, b) => b.length - a.length);
    const intervals = busiest.slice(1).map(({ time }, i) => time - busiest[i]!.time);
    // A resting chart draws nothing, so only show a rate while it is busy.
    resting = intervals.length <= 2;
    rate.textContent = resting ? 'Idle' : `${Math.round(1000 / median(intervals))} fps`;
    if (recent.length === 0) return;
    // One frame draws every chart, so their times add up.
    showTime(worker, sum(recent.map((samples) => median(samples.map(({ cpu }) => cpu)))));
    const times = recent.flat().flatMap((sample) => sample.gpu ?? []);
    if (times.length > 0) showTime(gpu, median(times) * recent.length);
    else gpu.textContent = 'Unavailable';
    if (page.length > 0) showTime(main, median(page));
  }, 500);
  signal.addEventListener('abort', () => {
    clearInterval(timer);
    cancelAnimationFrame(frame);
    visibility.disconnect();
    end.close();
  });
}
