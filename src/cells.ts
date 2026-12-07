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
const list = (v: Value): string[] => (Array.isArray(v) ? v : v === null || v === undefined || v === '' ? [] : String(v).split(',').map((s) => s.trim()).filter(Boolean));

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
 *  NaN for no date. A date is only:
 *  - a finite number within the range a Date can hold (±8.64e15), as a timestamp in milliseconds;
 *  - a Date with a valid time (from any window or frame);
 *  - an object with a numeric valueOf and a toISOString (or toISO) function, as dayjs, moment and Luxon make: its
 *    valueOf is the timestamp;
 *  - an ISO 8601 string: '2025-03-01', '2025-03-01T09:30', '2025-03-01 09:30', '2025-03-01T09:30:00.5Z' or with an
 *    offset ('+01:00', '+0100'). Without an offset it's read as UTC, never local time.
 *  Anything else is no date: strings of digits, '2025/03/01', '03/04/2025', 'March 1, 2025', 'Week 12'. The same in
 *  every browser and time zone */
const isoDate = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z|[+-]\d{2}:?\d{2})?)?$/;
const isDateObject = (v: unknown) => Object.prototype.toString.call(v) === '[object Date]';
/** A Date, or a dayjs / moment / Luxon-style date: something to show as a date, not as its String() */
export const isDateLike = (v: unknown): boolean => isDateObject(v) || (!!v && typeof v === 'object' && typeof (v as { valueOf: unknown }).valueOf === 'function'
  && (typeof (v as { toISOString?: unknown }).toISOString === 'function' || typeof (v as { toISO?: unknown }).toISO === 'function'));
export const dateOf = (v: unknown): number => {
  let t = NaN;
  try {
    if (typeof v === 'number') t = v;
    else if (isDateObject(v)) t = Date.prototype.getTime.call(v);
    else if (isDateLike(v)) { const n = (v as { valueOf(): unknown }).valueOf(); t = typeof n === 'number' ? n : NaN; }
    else if (typeof v === 'string') {
      const m = isoDate.exec(v.trim());
      if (m) {
        const [, day, time = '00:00', zone = 'Z'] = m;
        t = Date.parse(`${day}T${time}${zone.length === 5 ? `${zone.slice(0, 3)}:${zone.slice(3)}` : zone}`);
      }
    }
  } catch { t = NaN; }
  return Number.isFinite(t) && Math.abs(t) <= 8.64e15 ? t : NaN;
};
/** A date as text: YYYY-MM-DD, or the full ISO form when it has a time of day (always UTC) */
export const isoText = (t: number): string => {
  const s = new Date(t).toISOString();
  return s.endsWith('T00:00:00.000Z') ? s.slice(0, 10) : s;
};
/** A value as text, for search, filters, cells and export: a Date (or a date-like object) as its ISO date rather than
 *  its long String(), an invalid one as nothing; lists joined with `join`; nothing as '' */
export const textOfValue = (v: unknown, join = ' '): string => {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.map((x) => textOfValue(x)).join(join);
  if (isDateLike(v)) { const t = dateOf(v); return Number.isFinite(t) ? isoText(t) : ''; }
  return String(v);
};
/** Nothing to show: no value, or an empty one. Number cells show a dash for it rather than 0 */
const blank = (v: Value) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);
const dash = () => trust('<span class="dt-dim">–</span>');

/** The built-in cells. Each returns a renderer, to use as a column's `render`; the column `type`s use them too */
export const cells = {
  /** The value as text, through the column's `format` if it has one */
  text: (): CellRenderer => (v, r, ctx) => trust(escape(ctx.column.format ? ctx.column.format(v, r) : textOfValue(v, ', '))),

  /** The value on a coloured pill, its colour from the config's `tone` */
  badge: (): CellRenderer => (v, _r, ctx) => trust(`<span class="dt-badge" data-tone="${escape(ctx.tone(textOfValue(v)))}">${escape(textOfValue(v))}</span>`),

  /** A date (see dateOf: a timestamp, a Date, a dayjs-style date or an ISO string), like "27 Nov" (or `options` for
   *  Intl.DateTimeFormat; always UTC). Text that isn't a date is shown as it is */
  date: (options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }): CellRenderer => (v, _r, ctx) => {
    if (blank(v)) return dash();
    const d = dateOf(v);
    if (Number.isFinite(d)) return trust(escape(formatter<Intl.DateTimeFormat>('d', ctx.locale, { ...options, timeZone: 'UTC' }).format(d)));
    // Text that isn't a date is shown as it is ('TBC'); anything else (NaN, an invalid Date) as nothing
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
    return trust(`<img class="dt-img" src="${escape(url)}" alt="${escape(options.alt?.(r) ?? '')}" loading="lazy" decoding="async" width="${w}" height="${h}" data-shape="${options.shape ?? 'rounded'}" style="width:${w}px;height:${h}px;object-fit:${options.fit ?? 'cover'}" />`);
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
