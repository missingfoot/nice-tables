// Cell renderers: how a value shows in a table cell (and in a card). The built-in column types are made with these,
// and a column's own `render` works the same way, so custom cells are equal to the built-in ones.
// A renderer returns trusted HTML (a string), or a DOM node to put in the cell. Escape anything from the data:
// html`` escapes everything put into it, and escape() escapes one value.

import type { Column, Row, Value } from './engine';
import type { Labels } from './labels';

export type CellContext = {
  /** The column being drawn (for a card's hooks, the title column) */
  column: Column;
  /** In a table row or a card */
  where: 'row' | 'card';
  /** The table's locale, for Intl formatting */
  locale: string;
  /** The table's words, like labels.yes */
  labels: Labels;
  /** A value's colour, from the config's `tone`: blue, green, yellow, orange, red, purple or grey */
  tone: (value: string) => string;
  /** Runs when this cell is redrawn or the table is removed, to tidy up anything the renderer started */
  onCleanup: (fn: () => void) => void;
  /** The table's today (config.date.today), for relative dates; Date.now() if it has none */
  today?: number;
};

/** Trusted HTML (escape the data in it), a DOM node, or nothing */
export type CellContent = string | Node | null | undefined;
export type CellRenderer = (value: Value, row: Row, ctx: CellContext) => CellContent;

/** Escapes a value for HTML: & < > " and ' */
export const escape = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** A tagged template that escapes every value put into it: html`<b>${name}</b>`. Arrays are joined, unescaped
 *  only if they came from html`` too (which returns a Trusted string) */
export function html(strings: TemplateStringsArray, ...values: unknown[]): string {
  const part = (v: unknown): string => (v instanceof Trusted ? v.html : Array.isArray(v) ? v.map(part).join('') : escape(v));
  return new Trusted(strings.reduce((out, s, i) => out + s + (i < values.length ? part(values[i]) : ''), '')) as unknown as string;
}
/** What html`` (and every built-in cell) returns: a string that's already safe, so putting one inside html`` doesn't
 *  escape it twice. It works anywhere a string does (`${x}`, x + '', innerHTML), though typeof says 'object' */
class Trusted extends String {
  constructor(readonly html: string) { super(html); }
}
const trust = (s: string) => new Trusted(s) as unknown as string;

const svg = (d: string, cls = '') => `<svg${cls ? ` class="${cls}"` : ''} viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const starPath = '<path d="m12 4 2.4 5 5.4.6-4 3.7 1.1 5.3L12 16l-4.9 2.6 1.1-5.3-4-3.7 5.4-.6Z"/>';
const num = (v: Value) => (typeof v === 'number' ? v : Number(v));
// (A tag that can't be turned into text throws, as in 0.2.0, so the cell's guard shows a dash and logs it)
const list = (v: Value): string[] => (Array.isArray(v) ? v.map((x) => toText(x)) : v === null || v === undefined || v === '' ? [] : toText(v).split(',').map((s) => s.trim()).filter(Boolean));

// Intl formatters are slow to make, so each locale and set of options gets one, made once
const made = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat>();
function formatter<T extends Intl.NumberFormat | Intl.DateTimeFormat>(kind: 'n' | 'd', locale: string, options: object): T {
  const key = `${kind}|${locale}|${JSON.stringify(options)}`;
  let f = made.get(key);
  if (!f) made.set(key, (f = kind === 'n' ? new Intl.NumberFormat(locale, options) : new Intl.DateTimeFormat(locale, options)));
  return f as T;
}

export type ImageOptions = {
  /** Width to height, like '4/3' or 0.75 (default 1) */
  ratio?: string | number;
  /** The image's height in pixels (default 32) */
  size?: number;
  shape?: 'circle' | 'rounded' | 'square';
  fit?: 'cover' | 'contain';
  /** The image's URL, if it isn't the cell's value */
  src?: (row: Row) => string | undefined;
  /** Text for screen readers (default none: the image is decoration) */
  alt?: (row: Row) => string;
};

/** Turns '4/3', '16/9' or 0.75 into a number: width over height */
export function ratioOf(r: string | number | undefined, fallback = 1): number {
  if (typeof r === 'number') return r > 0 ? r : fallback;
  if (!r) return fallback;
  const [w, h] = r.split('/').map(Number);
  return w > 0 && h > 0 ? w / h : w > 0 && !h ? w : fallback;
}

/** Links only go to web, mail and phone addresses, or somewhere on the same site: never javascript: or data:.
 *  Browsers ignore control characters and spaces at the start and end, and tabs and line breaks anywhere
 *  ("java\tscript:"), so the scheme is checked with those taken out, as browsers read it. Other spaces inside stay:
 *  "My Doc:v2.pdf" is a relative address, not a scheme */
export const safeHref = (href: string): string => {
  // Check exactly what will be returned: trimming after the check would let "\u00a0javascript:" through
  const out = String(href ?? '').trim();
  const bare = out.replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, '').replace(/[\t\n\r]/g, '');
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(bare)?.[1].toLowerCase();
  return !scheme || ['http', 'https', 'mailto', 'tel'].includes(scheme) ? out : '';
};
/** The one reading of a date, for cells, filters, sorting, search and export. Gives a timestamp in milliseconds, or
 *  NaN for no date. A date is only a finite number within the range a Date can hold (±8.64e15), as a timestamp in
 *  milliseconds, or a Date with a valid time (from any window or frame). Nothing else is a date: not strings of any
 *  kind, not dayjs, moment or Luxon objects. Convert those when the rows are made (Date.parse, .valueOf()) */
const isDate = (v: unknown): v is Date => Object.prototype.toString.call(v) === '[object Date]';
export type DateUnit = 'ms' | 'seconds';
export const dateOf = (v: unknown, unit: DateUnit = 'ms'): number => {
  let t = NaN;
  try {
    if (typeof v === 'number') t = unit === 'seconds' ? v * 1000 : v;
    else if (isDate(v)) t = Date.prototype.getTime.call(v);
  } catch { t = NaN; }
  return Number.isFinite(t) && Math.abs(t) <= 8.64e15 ? t : NaN;
};
/** A date as text: YYYY-MM-DD, or the full ISO form when it has a time of day (always UTC) */
export const isoText = (t: number): string => {
  const s = new Date(t).toISOString();
  // Up to the T, not 10 characters: years past 9999 (or before 0) are written longer, as +012025-03-01
  return s.endsWith('T00:00:00.000Z') ? s.slice(0, s.indexOf('T')) : s;
};

/** Named date formats, to use as a column's `dateFormat` or with cells.date(), by name or by their pattern */
export const dateFormats = {
  ukShort: 'DD/MM/YYYY',
  usShort: 'MM/DD/YYYY',
  iso: 'YYYY-MM-DD',
  dots: 'DD.MM.YYYY',
  dashes: 'DD-MM-YYYY',
  ukShortYear: 'DD/MM/YY',
  usShortYear: 'M/D/YY',
  dayMonthYear: 'D MMM YYYY',
  monthDayYear: 'MMM D, YYYY',
  ukLong: 'D MMMM YYYY',
  usLong: 'MMMM D, YYYY',
  ukFull: 'dddd D MMMM YYYY',
  usFull: 'dddd, MMMM D, YYYY',
  weekdayDayMonth: 'ddd D MMM',
  monthYear: 'MMM YYYY',
  longMonthYear: 'MMMM YYYY',
  monthYearNumbers: 'MM/YY',
  dayMonth: 'D MMM',
  time: 'HH:mm',
  time12: 'h:mm A',
  timeSeconds: 'HH:mm:ss',
  ukDateTime: 'DD/MM/YYYY HH:mm',
  usDateTime: 'MMM D, YYYY h:mm A',
  isoDateTime: 'YYYY-MM-DD HH:mm',
  year: 'YYYY',
  quarter: '[Q]Q YYYY',
} as const;
/** How a date reads: a name from dateFormats, a style that follows the locale ('short', 'medium', 'long' or 'full', as
 *  Intl's dateStyle), 'relative' ("yesterday", "in 2 weeks"), or a pattern like 'DD.MM.YYYY' */
export type DateFormat = keyof typeof dateFormats | 'short' | 'medium' | 'long' | 'full' | 'relative' | (string & {});

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const named = (d: Date, locale: string, options: Intl.DateTimeFormatOptions) => formatter<Intl.DateTimeFormat>('d', locale, { ...options, timeZone: 'UTC' }).format(d);
// A month's name on its own (the stand-alone form), kept per locale, form and month. Patterns put words together as
// written: for a month that changes form next to a day (Polish, Russian, Czech), use a locale style instead. Patterns
// are always in the Gregorian calendar, like their day and year numbers, so the name is the Gregorian month's in
// every locale (for the locale's own calendar, use a locale style)
// The names are kept only where the locale does give the Gregorian calendar when asked (worked out once per locale);
// anywhere else, each date's month is formatted, with the calendar in the locale's tag too ('fa-IR-u-ca-gregory')
const months = new Map<string, string>();
const gregorian = new Map<string, boolean>();
const withGregory = (locale: string) => {
  try { return new Intl.Locale(locale, { calendar: 'gregory' }).toString(); } catch { return locale; }
};
const monthName = (d: Date, locale: string, form: 'long' | 'short') => {
  const key = `${locale}|${form}|${d.getUTCMonth()}`;
  const s = months.get(key);
  if (s !== undefined) return s;
  const f = formatter<Intl.DateTimeFormat>('d', locale, { month: form, calendar: 'gregory', timeZone: 'UTC' });
  let ok = gregorian.get(locale);
  if (ok === undefined) gregorian.set(locale, (ok = f.resolvedOptions().calendar === 'gregory'));
  if (!ok) return formatter<Intl.DateTimeFormat>('d', withGregory(locale), { month: form, calendar: 'gregory', timeZone: 'UTC' }).format(d);
  const name = f.format(d);
  months.set(key, name);
  return name;
};
// Each token, in UTC; month and day names in the table's locale, numbers in Latin digits
const tokens: Record<string, (d: Date, locale: string) => string> = {
  YYYY: (d) => { const y = d.getUTCFullYear(); return y < 0 ? `-${pad(-y, 4)}` : pad(y, 4); },
  YY: (d) => pad(((d.getUTCFullYear() % 100) + 100) % 100),
  Q: (d) => String(Math.floor(d.getUTCMonth() / 3) + 1),
  MMMM: (d, l) => monthName(d, l, 'long'),
  MMM: (d, l) => monthName(d, l, 'short'),
  MM: (d) => pad(d.getUTCMonth() + 1),
  M: (d) => String(d.getUTCMonth() + 1),
  DD: (d) => pad(d.getUTCDate()),
  D: (d) => String(d.getUTCDate()),
  dddd: (d, l) => named(d, l, { weekday: 'long' }),
  ddd: (d, l) => named(d, l, { weekday: 'short' }),
  HH: (d) => pad(d.getUTCHours()),
  H: (d) => String(d.getUTCHours()),
  hh: (d) => pad(d.getUTCHours() % 12 || 12),
  h: (d) => String(d.getUTCHours() % 12 || 12),
  mm: (d) => pad(d.getUTCMinutes()),
  ss: (d) => pad(d.getUTCSeconds()),
  A: (d) => (d.getUTCHours() < 12 ? 'AM' : 'PM'),
};
// The longest token first, so MMMM isn't read as MM twice; [anything] is literal
const tokenRe = /\[([^\]]*)\]|YYYY|YY|Q|MMMM|MMM|MM|M|DD|D|dddd|ddd|HH|H|hh|h|mm|ss|A/g;
// The tokens in a pattern (not what's in brackets)
const tokensIn = (pattern: string) => [...pattern.matchAll(tokenRe)].filter((m) => m[1] === undefined).map((m) => m[0]);
const patterns = new Map<string, (string | ((d: Date, locale: string) => string))[]>();
const compile = (pattern: string) => {
  let parts = patterns.get(pattern);
  if (parts) return parts;
  parts = [];
  let at = 0;
  for (const m of pattern.matchAll(tokenRe)) {
    if (m.index! > at) parts.push(pattern.slice(at, m.index));
    parts.push(m[1] !== undefined ? m[1] : tokens[m[0]]);
    at = m.index! + m[0].length;
  }
  if (at < pattern.length) parts.push(pattern.slice(at));
  patterns.set(pattern, parts);
  return parts;
};
const relatives = new Map<string, Intl.RelativeTimeFormat>();
const relative = (t: number, today: number, locale: string) => {
  let f = relatives.get(locale);
  if (!f) relatives.set(locale, (f = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })));
  // Whole UTC days apart, then weeks, months of 30 days, and years from 12 months on (rounded on the size, so -10 and
  // 10 days are both a week)
  const days = Math.floor(t / 864e5) - Math.floor(today / 864e5);
  const n = Math.abs(days), sign = days < 0 ? -1 : 1;
  if (n < 7) return f.format(days, 'day');
  if (n < 30) return f.format(sign * Math.round(n / 7), 'week');
  const months = Math.round(n / 30);
  if (months < 12) return f.format(sign * months, 'month');
  return f.format(sign * Math.max(1, Math.round(n / 365)), 'year');
};
const patternOf = (format: string): string => (Object.prototype.hasOwnProperty.call(dateFormats, format) ? dateFormats[format as keyof typeof dateFormats] : format);
/** Whether a format shows the day, month and year and no time (the date filter's chip needs that): a locale style,
 *  or a pattern with D or DD, a month and YYYY or YY, and no H, HH, h, hh, mm, ss or A */
export const showsWholeDate = (format: unknown): boolean => {
  if (typeof format !== 'string') return false;
  if (format === 'short' || format === 'medium' || format === 'long' || format === 'full') return true;
  if (format === 'relative') return false;
  const ts = tokensIn(patternOf(format));
  const has = (...names: string[]) => ts.some((t) => names.includes(t));
  return has('D', 'DD') && has('M', 'MM', 'MMM', 'MMMM') && has('YYYY', 'YY') && !has('H', 'HH', 'h', 'hh', 'mm', 'ss', 'A');
};
/** A timestamp as text: in a DateFormat (see dateFormats), with Intl options, or like "2 Dec" with neither. Always UTC */
export const formatDate = (t: number, format?: DateFormat | Intl.DateTimeFormatOptions, locale = 'en-GB', today?: number): string => {
  if (!Number.isFinite(t)) return '';
  // Anything that isn't a format or options (a number, a function, null) is the default
  if (typeof format !== 'string') return named(new Date(t), locale, format !== null && typeof format === 'object' ? format : { day: 'numeric', month: 'short' });
  if (format === 'short' || format === 'medium' || format === 'long' || format === 'full') return named(new Date(t), locale, { dateStyle: format as 'short' });
  if (format === 'relative') return relative(t, today ?? Date.now(), locale);
  const pattern = patternOf(format);
  const d = new Date(t);
  let out = '';
  for (const p of compile(pattern)) out += typeof p === 'string' ? p : p(d, locale);
  return out;
};
/** A value as text, for search, filters, cells and export: a Date as its ISO date rather than its long String(), an
 *  invalid one as nothing; a list's items joined with `join` (a list inside it joined with spaces); nothing as '' */
export const textOfValue = (v: unknown, join = ' '): string => {
  // Never throws: a value that can't be turned into text (an object with no toString, a revoked Proxy) is '', and in a
  // list only that item is
  try { return Array.isArray(v) ? v.map((x) => textOfValue(x)).join(join) : toText(v, join); } catch { return ''; }
};
// The same, but a value that can't be turned into text throws: the text cells use this, so their guard shows a dash
// and the console names the column, as for any other app error
const toText = (v: unknown, join = ' '): string => {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.map((x) => toText(x)).join(join);
  if (isDate(v)) { const t = dateOf(v); return Number.isFinite(t) ? isoText(t) : ''; }
  return String(v);
};
/** Nothing to show: no value, or an empty one. Number cells show a dash for it rather than 0 */
const blank = (v: Value) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);
const dash = () => trust('<span class="dt-dim">–</span>');

/** The built-in cells. Each returns a renderer, to use as a column's `render`; the column `type`s use them too */
export const cells = {
  /** The value as text, through the column's `format` if it has one */
  text: (): CellRenderer => (v, r, ctx) => trust(escape(ctx.column.format ? ctx.column.format(v, r) : toText(v, ', '))),

  /** The value on a coloured pill, its colour from the config's `tone` */
  badge: (): CellRenderer => (v, _r, ctx) => {
    const shown = toText(v, ', ');
    return trust(`<span class="dt-badge" data-tone="${escape(ctx.tone(shown))}">${escape(shown)}</span>`);
  },

  /** A date (see dateOf: a timestamp, in the column's `unit`, or a Date), like "27 Nov" by default, or in a
   *  DateFormat (a name from dateFormats, a style or a pattern) or with Intl.DateTimeFormat options; without either,
   *  in the column's `dateFormat`. Always UTC. A string that isn't a date is shown as it is; anything else, a dash */
  date: (format?: DateFormat | Intl.DateTimeFormatOptions): CellRenderer => (v, _r, ctx) => {
    // A value that throws when looked at (a revoked Proxy) is no date
    try { if (blank(v)) return dash(); } catch { return dash(); }
    const d = dateOf(v, ctx.column.unit);
    if (Number.isFinite(d)) return trust(escape(formatDate(d, format ?? ctx.column.dateFormat, ctx.locale, ctx.today)));
    // Text ('TBC', an ISO string) as it is; anything else that isn't a date (an invalid Date, an object) as nothing
    return typeof v === 'string' ? trust(escape(v)) : dash();
  },

  /** A number, in the table's locale (with Intl.NumberFormat `options`) */
  number: (options: Intl.NumberFormatOptions = {}): CellRenderer => (v, _r, ctx) =>
    blank(v) ? dash() : trust(isFinite(num(v)) ? escape(formatter<Intl.NumberFormat>('n', ctx.locale, options).format(num(v))) : escape(v)),

  /** An amount of money, like £1,200 (whole units unless `options` give fraction digits) */
  currency: (currency = 'GBP', options: Intl.NumberFormatOptions = {}): CellRenderer =>
    cells.number({
      style: 'currency',
      currency,
      ...(options.minimumFractionDigits === undefined && options.maximumFractionDigits === undefined ? { maximumFractionDigits: 0 } : {}),
      ...options,
    }),

  /** Stars for a number from 0 to `max` (default 5), rounded to the nearest whole star */
  rating: ({ max = 5 }: { max?: number } = {}): CellRenderer => (v, _r, ctx) => {
    if (blank(v)) return dash();
    const n = Math.max(0, Math.min(max, Math.round(num(v) || 0)));
    const stars = Array.from({ length: max }, (_, i) => svg(starPath, i < n ? 'is-on' : ''));
    return trust(`<span class="dt-rating" role="img" aria-label="${escape(ctx.labels.outOf(n, max))}">${stars.join('')}</span>`);
  },

  /** A bar filled to the value, from 0 to 100, with the number beside it */
  progress: ({ max = 100, label = true }: { max?: number; label?: boolean } = {}): CellRenderer => (v) => {
    if (blank(v)) return dash();
    const pct = Math.max(0, Math.min(100, (num(v) / max) * 100 || 0));
    return trust(`<span class="dt-meter"><span class="dt-meter-bar" role="img" aria-label="${Math.round(pct)}%"><span style="width:${pct}%"></span></span>${label ? `<span class="dt-meter-n" aria-hidden="true">${Math.round(pct)}%</span>` : ''}</span>`);
  },

  /** A tick for true, a faint dash for false */
  boolean: (): CellRenderer => (v, _r, ctx) => {
    const on = v === true || v === 'true' || v === 1;
    return trust(on
      ? `<span class="dt-bool is-on">${svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>')}<span class="dt-visually-hidden">${escape(ctx.labels.yes)}</span></span>`
      : `<span class="dt-bool">–<span class="dt-visually-hidden">${escape(ctx.labels.no)}</span></span>`);
  },

  /** A picture: the value is its URL (or `src` says where it is), drawn at any ratio and size */
  image: (options: ImageOptions = {}): CellRenderer => (v, r) => {
    const url = options.src ? options.src(r) : typeof v === 'string' ? v : undefined;
    if (!url) return '';
    const h = options.size ?? 32;
    const w = Math.round(h * ratioOf(options.ratio));
    return trust(`<img class="dt-img" src="${escape(url)}" alt="${escape(options.alt?.(r) ?? '')}" loading="lazy" decoding="async" width="${w}" height="${h}" data-shape="${escape(options.shape ?? 'rounded')}" style="width:${w}px;height:${h}px;object-fit:${escape(options.fit ?? 'cover')}" />`);
  },

  /** A link. The value is the address unless `href` gives one, and the text unless `text` does */
  link: ({ href, text, newTab = false }: { href?: (row: Row) => string; text?: (row: Row) => string; newTab?: boolean } = {}): CellRenderer => (v, r) => {
    const url = safeHref(href ? href(r) : String(v ?? ''));
    const label = text ? text(r) : String(v ?? '');
    return trust(url ? `<a class="dt-link" href="${escape(url)}"${newTab ? ' target="_blank" rel="noopener noreferrer"' : ''}>${escape(label)}</a>` : escape(label));
  },

  /** Several values as badges: an array, or a comma-separated string */
  tags: (): CellRenderer => (v, _r, ctx) => trust(`<span class="dt-tags">${list(v).map((t) => `<span class="dt-badge" data-tone="${escape(ctx.tone(t))}">${escape(t)}</span>`).join('')}</span>`),
};

export type CellType = 'text' | 'badge' | 'date' | 'number' | 'currency' | 'rating' | 'progress' | 'boolean' | 'image' | 'link' | 'tags';

/** The renderer for a column `type` */
export const typeRenderer = (type: CellType = 'text'): CellRenderer => (cells[type] as () => CellRenderer)();
