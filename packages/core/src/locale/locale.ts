import { messagesFor, type Messages } from './messages.ts';

const locales = new Map<string, Locale>();
const CACHE_LIMIT = 64;

function remember<K, V, T extends V>(cache: Map<K, V>, key: K, value: T): T {
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  cache.set(key, value);
  return value;
}

export class Locale {
  readonly language: string;
  readonly timeZone: string;
  /** First day of the week, 1 for Monday to 7 for Sunday. */
  readonly firstDay: number;
  readonly #formatters = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat>();
  #list: Intl.ListFormat | undefined;

  /** Leaving out the language or time zone uses the browser's. */
  static of(language?: string | null, timeZone?: string | null): Locale {
    const raw = `${language ?? ''}\0${timeZone ?? ''}`;
    const hit = locales.get(raw);
    if (hit) return hit;
    const tag =
      (language && guard(() => Intl.getCanonicalLocales(language)[0])) ||
      new Intl.NumberFormat().resolvedOptions().locale;
    const zone =
      (timeZone && guard(() => Temporal.Now.zonedDateTimeISO(timeZone).timeZoneId)) ||
      Temporal.Now.timeZoneId();
    const key = `${tag}/${zone}`;
    const locale = locales.get(key) ?? remember(locales, key, new Locale(tag, zone));
    return remember(locales, raw, locale);
  }

  private constructor(language: string, timeZone: string) {
    this.language = language;
    this.timeZone = timeZone;
    this.firstDay = new Intl.Locale(language).getWeekInfo().firstDay;
  }

  get messages(): Messages {
    return messagesFor(this.language);
  }

  /** Creating a formatter takes longer than using it, so each one is kept. */
  number(options: Intl.NumberFormatOptions = {}): Intl.NumberFormat {
    return this.#formatter('n', options, () => new Intl.NumberFormat(this.language, options));
  }

  date(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
    return this.#formatter(
      'd',
      options,
      () => new Intl.DateTimeFormat(this.language, { ...options, timeZone: this.timeZone }),
    );
  }

  list(items: readonly string[]): string {
    this.#list ??= new Intl.ListFormat(this.language, { type: 'unit' });
    return this.#list.format(items);
  }

  #formatter<F extends Intl.NumberFormat | Intl.DateTimeFormat>(
    kind: 'n' | 'd',
    options: object,
    create: () => F,
  ): F {
    const key = kind + JSON.stringify(options);
    const known = this.#formatters.get(key) as F | undefined;
    return known ?? remember(this.#formatters, key, create());
  }
}

function guard<T>(run: () => T): T | null {
  try {
    return run();
  } catch {
    return null;
  }
}
