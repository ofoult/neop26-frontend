// Date / time / currency formatting — date helpers ported verbatim from the
// neop HTML reference so output matches the design exactly. `locale` defaults
// to 'en' everywhere so any caller that doesn't pass one keeps the exact same
// (English) output as before locale support was added.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function parseDate(s: string): Date {
  return new Date(s);
}

// Locale-aware weekday/month names, built via Intl rather than a single
// hardcoded English array — kept as small standalone helpers (rather than
// switching fmtDate/fmtDateLong to Intl.DateTimeFormat wholesale) so the
// original fixed layout ("Sun 29 Jul", no locale-dependent reordering/commas)
// stays intact across locales.
function weekdayShort(d: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(d);
}

function monthShort(d: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'short' }).format(d);
}

export function fmtDate(s: string, locale: string = 'en'): string {
  const d = parseDate(s);
  return `${weekdayShort(d, locale)} ${d.getDate()} ${monthShort(d, locale)}`;
}

/**
 * True once an event is clearly over. `date` is the event's naive local start
 * time (no zone), so a full day of margin keeps an evening show in any time
 * zone from flipping to "ended" while it is still on.
 */
export function isPastEvent(date: string, now: number = Date.now()): boolean {
  const start = parseDate(date).getTime();
  if (Number.isNaN(start)) return false;
  return start + 24 * 60 * 60 * 1000 < now;
}

export function fmtDateLong(s: string, locale: string = 'en'): string {
  const d = parseDate(s);
  return `${weekdayShort(d, locale)}, ${monthShort(d, locale)} ${d.getDate()}, ${d.getFullYear()}`;
}

export type RelativeDayBucket =
  | 'today'
  | 'tomorrow'
  | 'thisWeek'
  | 'nextWeek'
  | 'thisMonth'
  | 'nextMonth'
  | 'thisYear'
  | 'nextYear';

/**
 * Coarse "how far out" bucket for a "pastille" badge next to an event's name —
 * today / tomorrow / this week / … / a bare year once it's more than a year
 * out. Compares calendar days (local time), not exact timestamps. Returns a
 * stable key (not display text) so callers can translate it themselves.
 */
export function relativeDayBucket(s: string, now: Date = new Date()): RelativeDayBucket | { year: number } {
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate());
  const today = startOfDay(now);
  const target = startOfDay(parseDate(s));
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86_400_000);

  if (diffDays === 0) return 'today';
  if (diffDays === 1) return 'tomorrow';
  if (diffDays > 1 && diffDays <= 7) return 'thisWeek';
  if (diffDays > 7 && diffDays <= 14) return 'nextWeek';

  if (target.getFullYear() === today.getFullYear() && target.getMonth() === today.getMonth()) {
    return 'thisMonth';
  }
  const nextMonth = new Date(today.getFullYear(), today.getMonth() + 1, 1);
  if (target.getFullYear() === nextMonth.getFullYear() && target.getMonth() === nextMonth.getMonth()) {
    return 'nextMonth';
  }
  if (target.getFullYear() === today.getFullYear()) return 'thisYear';
  if (target.getFullYear() === today.getFullYear() + 1) return 'nextYear';
  return { year: target.getFullYear() };
}

const RELATIVE_DAY_LABELS_EN: Record<RelativeDayBucket, string> = {
  today: 'Today',
  tomorrow: 'Tomorrow',
  thisWeek: 'This week',
  nextWeek: 'Next week',
  thisMonth: 'This month',
  nextMonth: 'Next month',
  thisYear: 'This year',
  nextYear: 'Next year',
};

/** English-only convenience wrapper around {@link relativeDayBucket} for callers that don't translate it. */
export function relativeDayLabel(s: string, now: Date = new Date()): string {
  const bucket = relativeDayBucket(s, now);
  return typeof bucket === 'string' ? RELATIVE_DAY_LABELS_EN[bucket] : String(bucket.year);
}

export function fmtTime(s: string, locale: string = 'en'): string {
  const d = parseDate(s);
  return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(d);
}

export function dayNum(s: string): number {
  return parseDate(s).getDate();
}

export function monStr(s: string): string {
  return MONTHS[parseDate(s).getMonth()].toUpperCase();
}

// ===== currency =====
// The Gigsberg feed carries no currency code, so we infer a display symbol from
// the event country. Defaults to "$".
const EURO_COUNTRIES = new Set([
  'France', 'Germany', 'Spain', 'Italy', 'Netherlands', 'Austria', 'Belgium',
  'Portugal', 'Ireland', 'Greece', 'Finland', 'Croatia', 'Slovakia', 'Slovenia',
  'Estonia', 'Latvia', 'Lithuania', 'Luxembourg', 'Malta', 'Cyprus',
]);

const SYMBOL_BY_COUNTRY: Record<string, string> = {
  'United Kingdom': '£',
  UK: '£',
  Switzerland: 'CHF ',
  Sweden: 'kr ',
  Norway: 'kr ',
  Denmark: 'kr ',
  Poland: 'zł ',
  'Czech Republic': 'Kč ',
  Japan: '¥',
  Israel: '₪',
};

export function currencyFor(country: string | null | undefined): string {
  if (!country) return '$';
  if (SYMBOL_BY_COUNTRY[country]) return SYMBOL_BY_COUNTRY[country];
  if (EURO_COUNTRIES.has(country)) return '€';
  return '$';
}

// ISO 4217 codes for the same country groupings, needed wherever a currency
// code (not a display symbol) is required — e.g. schema.org Offer.priceCurrency.
const ISO_BY_COUNTRY: Record<string, string> = {
  'United Kingdom': 'GBP',
  UK: 'GBP',
  Switzerland: 'CHF',
  Sweden: 'SEK',
  Norway: 'NOK',
  Denmark: 'DKK',
  Poland: 'PLN',
  'Czech Republic': 'CZK',
  Japan: 'JPY',
  Israel: 'ILS',
};

export function isoCurrencyFor(country: string | null | undefined): string {
  if (!country) return 'USD';
  if (ISO_BY_COUNTRY[country]) return ISO_BY_COUNTRY[country];
  if (EURO_COUNTRIES.has(country)) return 'EUR';
  return 'USD';
}

// Listings carry an ISO currency code (e.g. "USD", "EUR"), unlike the event
// feed. Map common codes to a display symbol, falling back to the code itself.
const SYMBOL_BY_CODE: Record<string, string> = {
  USD: '$', CAD: '$', AUD: '$', NZD: '$',
  EUR: '€', GBP: '£', JPY: '¥', ILS: '₪',
  CHF: 'CHF ', SEK: 'kr ', NOK: 'kr ', DKK: 'kr ', PLN: 'zł ', CZK: 'Kč ',
};

export function currencySymbol(code: string | null | undefined, fallback = '$'): string {
  if (!code) return fallback;
  return SYMBOL_BY_CODE[code.toUpperCase()] ?? `${code} `;
}

/** Formats a price with its currency symbol, or a graceful fallback when unknown. */
export function fmtPrice(currency: string, price: number | null): string {
  if (price == null) return 'Price on request';
  return `${currency}${price}`;
}
