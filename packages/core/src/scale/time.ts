import type { Locale } from '../locale/locale.ts';
import { linearStep } from './linear.ts';
import { SLIDING_LABELS, type Interval, type Scale, type Tick } from './scale.ts';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MONTH = 30.44 * DAY;

const CLOCK_STEPS = [
  1,
  2,
  5,
  10,
  20,
  50,
  100,
  200,
  500,
  ...[SECOND, MINUTE].flatMap((unit) => [1, 2, 5, 10, 15, 30].map((n) => n * unit)),
  ...[1, 2, 3, 6, 12].map((n) => n * HOUR),
];
const DAY_STEPS = [1, 2, 7, 14];
const MONTH_STEPS = [1, 3, 6];

const MAX_EPOCH_MS = 8.64e15;

export function time(locale: Locale): Scale {
  return {
    labelRoom: SLIDING_LABELS,

    ticks(domain, target) {
      const [start, end] = domain;
      if (!(start <= end && Math.abs(start) <= MAX_EPOCH_MS && Math.abs(end) <= MAX_EPOCH_MS)) return [];
      const rough = (end - start) / Math.max(1, target);
      const clock = CLOCK_STEPS.find((step) => step >= rough);
      if (clock) return clockTicks(domain, clock, locale);
      const days = DAY_STEPS.find((step) => step * DAY >= rough);
      if (days) return calendarTicks(domain, { days }, locale);
      const months = MONTH_STEPS.find((step) => step * MONTH >= rough);
      const years = (end - start) / (12 * MONTH);
      return calendarTicks(
        domain,
        { months: months ?? 12 * Math.max(1, linearStep([0, years], target)) },
        locale,
      );
    },

    format(value) {
      if (!(Math.abs(value) <= MAX_EPOCH_MS)) return '';
      const instant = Math.floor(value);
      const options: Intl.DateTimeFormatOptions =
        instant % SECOND !== 0
          ? { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', ...clockLabel(1, false) }
          : zoned(instant, locale).toPlainTime().equals('00:00')
            ? { dateStyle: 'medium' }
            : { dateStyle: 'medium', timeStyle: 'medium' };
      return locale.date(options).format(instant);
    },
  };
}

function zoned(value: number, { timeZone }: Locale): Temporal.ZonedDateTime {
  return Temporal.Instant.fromEpochMilliseconds(Math.floor(value)).toZonedDateTimeISO(timeZone);
}

/**
 * Steps shorter than a day. When clocks change inside the domain, each side is
 * stepped with its own offset from UTC, so the repeated hour is labelled twice
 * and the skipped one not at all.
 */
function clockTicks([start, end]: Interval, step: number, locale: Locale): Tick[] {
  const offsetAt = (value: number): number => zoned(value, locale).offsetNanoseconds / 1e6;
  const offsets = new Set([offsetAt(start), offsetAt(end)]);
  const regular = locale.date(clockLabel(step, false));
  const midnight = step >= MINUTE ? locale.date(clockLabel(step, true)) : regular;
  const ticks = [...offsets].flatMap((offset) => {
    const first = Math.ceil((start + offset) / step);
    const count = Math.min(1000, Math.max(0, Math.floor((end + offset) / step) - first + 1));
    const list: Tick[] = [];
    for (let i = 0; i < count; i++) {
      const index = first + i;
      const value = index * step - offset;
      if (offsets.size > 1 && offsetAt(value) !== offset) continue;
      const format = (value + offset) % DAY === 0 ? midnight : regular;
      list.push({ value, index, label: format.format(value) });
    }
    return list;
  });
  return offsets.size > 1 ? ticks.toSorted((a, b) => a.value - b.value) : ticks;
}

function clockLabel(step: number, midnight: boolean): Intl.DateTimeFormatOptions {
  if (step < SECOND) return { minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3 };
  if (step < MINUTE) return { timeStyle: 'medium' };
  return midnight ? { month: 'short', day: 'numeric' } : { timeStyle: 'short' };
}

/** Steps of days or months, each starting when that date begins in the time zone. */
function calendarTicks(
  [start, end]: Interval,
  step: { days: number } | { months: number },
  locale: Locale,
): Tick[] {
  const ticks: Tick[] = [];
  const isMonths = 'months' in step;
  const main = locale.date(isMonths ? { month: 'short' } : { month: 'short', day: 'numeric' });
  const year = isMonths ? locale.date({ year: 'numeric' }) : main;
  for (
    let date = floor(zoned(start, locale).toPlainDate(), step, locale);
    ticks.length < 1000;
    date = date.add(step)
  ) {
    const value = date.toZonedDateTime(locale.timeZone).epochMilliseconds;
    if (value > end) return ticks;
    if (value < start) continue;
    const elapsed = isMonths ? monthsSince(date) / step.months : EPOCH.until(date).days / step.days;
    const format = isMonths && (date.month === 1 || step.months >= 12) ? year : main;
    ticks.push({ value, index: Math.floor(elapsed), label: format.format(value) });
  }
  return ticks;
}

const EPOCH = Temporal.PlainDate.from('1970-01-01');
const monthsSince = ({ year, month }: Temporal.PlainDate): number => year * 12 + month - 1;

/** The last multiple of the step on or before a date, so panning never shifts the ticks. */
function floor(
  date: Temporal.PlainDate,
  step: { days: number } | { months: number },
  { firstDay }: Locale,
): Temporal.PlainDate {
  if ('months' in step) {
    return date.with({ day: 1 }).subtract({ months: modulo(monthsSince(date), step.months) });
  }
  // Weeks count from the locale's first day of the week.
  const origin = step.days % 7 === 0 ? modulo(firstDay - EPOCH.dayOfWeek, 7) : 0;
  return date.subtract({ days: modulo(EPOCH.until(date).days - origin, step.days) });
}

function modulo(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}
