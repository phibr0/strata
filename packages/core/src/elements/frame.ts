type Update = (now: number) => void;

let waiting = new Map<object, Update>();

/** All charts share one callback, so what they send to the render worker travels together. */
export function requestUpdate(owner: object, update: Update): void {
  if (waiting.size === 0) requestAnimationFrame(run);
  waiting.set(owner, update);
}

export function cancelUpdate(owner: object): void {
  // The frame still runs, because another chart may ask for it meanwhile.
  waiting.delete(owner);
}

function run(now: number): void {
  const updates = waiting;
  // Updates may ask for the frame after this one.
  waiting = new Map();
  for (const update of updates.values()) {
    try {
      update(now);
    } catch (error) {
      reportError(error);
    }
  }
}

interface Arrival {
  update(): void;
  measure(): void;
}

let arrivals: Arrival[] = [];

/**
 * Shows new charts right after the script that added them, a frame earlier than
 * an animation frame could. All of them update before the first is measured, so
 * the browser lays out the page once and not once per chart.
 */
export function requestArrival(chart: Arrival): void {
  if (arrivals.length === 0) queueMicrotask(arrive);
  arrivals.push(chart);
}

function arrive(): void {
  const charts = arrivals;
  arrivals = [];
  for (const chart of charts) chart.update();
  for (const chart of charts) chart.measure();
}
