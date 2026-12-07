// The table's engine: one engine, any data. A TableConfig says what the rows are, which columns and filters they
// have, how a card shows them and what you can do to them; fillTable() does the rest: search, nested filters with
// chips, dates, the View menu (layout, frozen columns, columns, density), sorting, selection with bulk actions,
// row menus, saved views, export and paging.
// The markup it fills in is in markup.ts; the styles are tables.css.

import { dateOf, formatDate, isoText, showsWholeDate, type DateFormat, type DateUnit, ratioOf, textOfValue, typeRenderer, type CellContent, type CellContext, type CellRenderer, type CellType } from './cells';
import { defaultLabels, type Labels } from './labels';
import { isPhone, menuIn, menuOut, reducedMotion } from './ui';

/** A cell's value: text, a number (dates are timestamps), true or false, a list (for tags), or nothing */
export type Value = string | number | boolean | null | undefined | string[] | Date;
/** A row's id: unique among the rows, as a number or a string ("7" and 7 count as the same id) */
export type Id = string | number;
export type Row = { id: Id } & Record<string, Value>;

export type Column = {
  key: string;
  label: string;
  /** A built-in way to show the value (default text). Each is one of `cells`, which take options when used as `render` */
  type?: CellType;
  /** A value shown as a dash, like "Unassigned" or an unrated 0 */
  empty?: Value;
  /** How a date column's dates read: a name from dateFormats ('ukShort'), a style that follows the locale ('short',
   *  'medium', 'long', 'full'), 'relative', or a pattern like 'DD.MM.YYYY'. Default "2 Dec" */
  dateFormat?: DateFormat;
  /** What a number in a date column counts: milliseconds (the default) or seconds since 1970 */
  unit?: DateUnit;
  /** How to show the value as text, like "12 h" (for text cells) */
  format?: (v: Value, row: Row) => string;
  /** Draws the cell: trusted HTML (escape the data, with html`` or escape()) or a DOM node. Overrides `type` */
  render?: CellRenderer;
  /** Where the value sits in its cell (numbers and money default to the right) */
  align?: 'left' | 'center' | 'right';
  /** A starting width in pixels; dragging the header's edge still changes it */
  width?: number;
  /** What the column sorts by, if not the value: a number or text */
  sortValue?: (row: Row) => string | number;
  /** What the search box finds in this column, if not the value */
  searchValue?: (row: Row) => string;
  /** What filters match, if not the value: one value or several (any of them can match) */
  filterValue?: (row: Row) => string | string[];
  /** What goes in the CSV export, if not the value */
  exportValue?: (row: Row) => string | number | Date | Value[] | null | undefined;
};

/** What a card's hooks return: text (shown as it is, not as HTML), a DOM node, or nothing */
export type CardContent = string | Node | null | undefined;

/** A filter with a list of values. `options` can be a function that fetches them: it's called the first time they're needed */
export type Filter = { key: string; label: string; options: string[] | (() => Promise<string[]>); dots?: boolean };

export type Action = {
  id: string;
  label: string;
  icon: keyof typeof icon;
  /** Choices that open in a submenu, like who to assign to */
  options?: string[];
  /** Takes the rows away, like Archive (shown last, under a line) */
  removes?: boolean;
  /** Changes the rows (change them in place). Can return a promise: the table waits, then redraws; if it fails, the
   *  table says so and changes nothing. For removes it's optional, and the rows go once it's done */
  apply?: (rows: Row[], option?: string) => void | Promise<void>;
  /** The past tense for the confirmation, like "assigned to Team Beta" */
  done: (option?: string) => string;
  /** Greyed out in a row's menu when it would do nothing */
  disabled?: (r: Row) => boolean;
};

export type AvatarPreset = 'circle' | 'square' | 'cover' | 'photo' | 'none';
export type AvatarConfig = {
  /** Corners: a circle, a rounded square, or square (default circle) */
  shape?: 'circle' | 'rounded' | 'square';
  /** Width to height, like '4/3' or 0.75 (default 1, a square) */
  ratio?: '1/1' | '3/4' | '4/3' | '16/9' | '2/3' | '3/2' | (string & {}) | number;
  /** Heights in pixels: in rows, in compact rows (0 leaves avatars out, the default) and in cards */
  size?: { comfortable?: number; compact?: number; card?: number };
  /** A picture fills its box, cropped (cover, the default), or fits inside it (contain) */
  fit?: 'cover' | 'contain';
  /** The picture for each row. Rows without one, or whose picture fails to load, get the fallback */
  image?: (r: Row) => string | undefined;
  /** The letters, if not the title's initials */
  initials?: (r: Row) => string;
  /** Without a picture: initials (the default), or an empty space */
  fallback?: 'initials' | 'none';
};
/** The old avatar kinds, as configs: each is still accepted as a string */
export const avatarPresets: Record<Exclude<AvatarPreset, 'none'>, AvatarConfig> = {
  circle: { shape: 'circle', ratio: 1, size: { comfortable: 26, compact: 0, card: 40 } },
  square: { shape: 'rounded', ratio: 1, size: { comfortable: 26, compact: 0, card: 40 } },
  cover: { shape: 'rounded', ratio: '2/3', size: { comfortable: 36, compact: 0, card: 72 } },
  photo: { shape: 'rounded', ratio: '4/3', size: { comfortable: 27, compact: 0, card: 48 } },
};

export type Sort = { key: string; dir: 1 | -1 };
export type ViewPreset = { name: string; filters?: Record<string, string[]>; sort?: Sort | Sort[] };

export type TableConfig = {
  /** What the data is called, like "Referrals": names the table for screen readers (and its tab, if it has one and the tab doesn't say otherwise) */
  name?: string;
  /** One and many, like ["referral", "referrals"] */
  noun: [string, string];
  /** The main column: it holds the checkbox and avatar, is always shown, and names the row */
  title: string;
  /** The picture beside each row's name: an AvatarConfig, or a preset: initials on a circle (people, the default) or a
   *  rounded square (things), a portrait picture (cover art) or a landscape one (a photo), or 'none' */
  avatar?: AvatarPreset | AvatarConfig;
  /** The letters on an avatar, if not the title's initials (the same as avatar.initials) */
  initials?: (r: Row) => string;
  /** The picture for each row (the same as avatar.image) */
  image?: (r: Row) => string | undefined;
  /** How the table starts: rows, cards, or rows when wide and cards when narrow (the default) */
  layout?: 'auto' | 'rows' | 'cards';
  /** The rows, all of them: the table searches, filters, sorts and pages them itself. Or give `source` instead */
  rows?: Row[];
  /** Server mode: in place of `rows`, a function that fetches one page for a query (the search, filters, dates, sort
   *  and page). The table does no searching, filtering, sorting or paging of its own */
  source?: (query: TableQuery) => Promise<TablePage>;
  columns: Column[];
  filters: Filter[];
  /** The date column, if there is one, filtered with presets or a custom range up to `today` (any time on the current day) */
  date?: { key: string; label: string; today: number; earliest: number; unit?: DateUnit };
  /** Badge and dot colours by value: blue, green, yellow, orange, red, purple or grey */
  tone: Record<string, string>;
  /** Sort orders for columns that aren't alphabetical, like urgency */
  rank?: Record<string, Record<string, number>>;
  /** Which columns the search box looks in */
  search: string[];
  sort: Sort;
  views: ViewPreset[];
  /** A card's second line and badges, and what goes top right (the date, unless this says otherwise). Strings are text;
   *  a badge string is a value shown with its tone. `render` replaces the card's whole body (beside the checkbox and ⋯) */
  card: {
    sub?: (r: Row, ctx: CellContext) => CardContent;
    badges?: (r: Row, ctx: CellContext) => (string | Node)[] | Node;
    corner?: (r: Row, ctx: CellContext) => CardContent;
    render?: (r: Row, ctx: CellContext) => CellContent;
  };
  actions: Action[];
  /** Export hands the CSV here instead of downloading it as a file. In server mode it also makes the current view and
   *  all rows exportable: for those, csv and rows are empty and request.query says what to fetch */
  onExport?: (csv: string, rows: Row[], request: ExportRequest) => void;
  /** How long to wait after a key is typed in the search box before searching, in milliseconds (default 120, or 250
   *  with a source). 0 searches on every key. Emptying the box always applies at once */
  searchDelay?: number;
  /** Rows on a page (default 25) */
  pageSize?: number;
  /** Page sizes to choose from in the pages menu, like [25, 50, 100]. Left out, there's no choice */
  pageSizes?: number[];
  /** The locale for dates and numbers (default "en-GB") */
  locale?: string;
  /** Any of the table's words, to reword or translate them (see Labels); the rest stay in English */
  labels?: Partial<Labels>;
  /** Saved views to start with, in place of `views` (what onViewsChange gave you last time, say) */
  initialViews?: SavedView[];
  /** After any change to the search, filters, sort, columns, layout, page or view */
  onStateChange?: (state: TableState) => void;
  /** After rows are selected or unselected */
  onSelectionChange?: (ids: Id[], rows: Row[]) => void;
  /** After a view is added, saved, renamed or deleted: keep them somewhere and pass them back as initialViews */
  onViewsChange?: (views: SavedView[]) => void;
  /** A click on a row (or card), anywhere but its checkbox, buttons, links and fields */
  onRowClick?: (row: Row, event: MouseEvent) => void;
};

/** The date filter: a preset ('today', '7d', '30d', 'month', 'lastmonth'), or 'custom' with from and to as YYYY-MM-DD */
export type DateFilter = { preset: string; from: string; to: string };
/** A filter on one column: is or is not any of some values, or contains or doesn't contain some text */
type Op = 'is' | 'not' | 'has' | 'lacks';
export type FilterCondition = { op: Op; values: string[]; text: string };
type Cond = FilterCondition;
type Dates = DateFilter;
/** What a saved view holds: everything about the table but the page */
export type ViewState = {
  search: string;
  filters: Record<string, FilterCondition>;
  dates: DateFilter;
  sort: Sort[];   // sorted by the first, then the next for ties, and so on
  hidden: string[];
  density: 'comfortable' | 'compact';
  frozen: string[];   // frozen columns move to the front, in the order they were frozen, and stay put when scrolling sideways
  layout: 'auto' | 'rows' | 'cards';
  order: string[];   // the columns' order, changed with Move left and Move right
  widths: Record<string, number>;   // columns dragged to a width
};
type State = ViewState;
/** The table as it stands: a view's state, the page (from 0) and page size, and the name of the view it's on */
export type TableState = ViewState & { page: number; pageSize: number; view: string };
/** What setState takes: any part of the state. A filter can be a list of values, short for { op: 'is', values } */
export type TableStateInput = Partial<Omit<TableState, 'filters' | 'dates' | 'sort'>> & {
  filters?: Record<string, Partial<FilterCondition> | string[]>;
  dates?: Partial<DateFilter>;
  sort?: Sort | Sort[];
};
/** A saved view, as getViews() and onViewsChange give them (with the whole state), and initialViews and setViews take
 *  them (any part of the state, filled in from the table's defaults) */
export type SavedView = { name: string; state: Omit<TableStateInput, 'page' | 'pageSize' | 'view'> };

/** What a server-mode table asks its source for */
export type TableQuery = {
  /** The search box, trimmed ('' for none) */
  search: string;
  /** The filters in use, by column */
  filters: Record<string, FilterCondition>;
  /** The date filter as [from, to], both days included, as timestamps of the start of each day (UTC); null for an
   *  open end. Null when there's no date filter */
  dates: [number | null, number | null] | null;
  /** Sort by the first, then the next for ties, and so on */
  sort: Sort[];
  /** The page, from 0 */
  page: number;
  pageSize: number;
  /** Aborted when a newer query replaces this one (or the table is removed): pass it to fetch */
  signal: AbortSignal;
};
/** What a source answers with: one page of rows, and how many rows match the query in all */
export type TablePage = { rows: Row[]; total: number };
/** What's being exported, for onExport */
export type ExportRequest = {
  /** The selected rows, the current page (server mode), the current view, or all rows */
  which: 'selected' | 'page' | 'view' | 'all';
  /** The columns on show, in their order */
  columns: string[];
  /** Server mode, for the current view and all rows: the query to export (every page of it). For all rows, it has no
   *  search, filters or dates */
  query?: Omit<TableQuery, 'signal' | 'page' | 'pageSize'>;
};

/** A mounted table. Call it (or destroy()) to remove it */
export type TableInstance = {
  (): void;
  /** Removes the table and stops it listening to the page */
  destroy(): void;
  /** Replaces the rows, keeping the search, filters, sort, page and the selection of rows that are still there.
   *  In server mode it fetches the page again instead (the rows given are ignored) */
  setRows(rows: Row[]): void;
  /** The rows the table has (in server mode, the page on show) */
  getRows(): Row[];
  getState(): TableState;
  /** Changes any part of the state, as if the visitor had (setting `view` switches to that view first) */
  setState(state: TableStateInput): void;
  /** The selected rows' ids, in the order they were picked */
  getSelection(): Id[];
  getSelectedRows(): Row[];
  setSelection(ids: Id[]): void;
  clearSelection(): void;
  /** The saved views after All */
  getViews(): SavedView[];
  setViews(views: SavedView[]): void;
  /** Draws the table again. Call it after changing rows in place (outside an action), so search and sort see the change.
   *  In server mode it fetches the page again */
  refresh(): void;
  /** The table's root element (the one with class "dt") */
  root: HTMLElement;
};

const day = 86400000;
const esc = (s: Value) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
// A day as YYYY-MM-DD (up to the T, so years past 9999 keep their whole date)
const iso = (t: number) => { const s = new Date(t).toISOString(); return s.slice(0, s.indexOf('T')); };
const parse = (s: string) => (s ? Date.parse(`${s}T00:00:00Z`) : NaN);
const copy = <T,>(s: T): T => JSON.parse(JSON.stringify(s));

const svg = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const icon = {
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  x: svg('<path d="M7 7l10 10M17 7 7 17"/>'),
  right: svg('<path d="m10 6 6 6-6 6"/>'),
  left: svg('<path d="m14 6-6 6 6 6"/>'),
  up: svg('<path d="M12 19V5m-5 5 5-5 5 5"/>'),
  down: svg('<path d="M12 5v14m-5-5 5 5 5-5"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  more: svg('<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>'),
  person: svg('<circle cx="12" cy="8" r="3.5"/><path d="M5 20c1-3.5 3.8-5 7-5s6 1.5 7 5"/>'),
  done: svg('<circle cx="12" cy="12" r="8"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/>'),
  archive: svg('<rect x="4" y="5" width="16" height="4" rx="1"/><path d="M6 9v9a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V9M10 13h4"/>'),
  export: svg('<path d="M12 4v11m-4-4 4 4 4-4M5 19h14"/>'),
  undo: svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  pencil: svg('<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>'),
  trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3"/>'),
  move: svg('<path d="M4 12h14m-5-5 5 5-5 5"/>'),
  star: svg('<path d="m12 4 2.4 5 5.4.6-4 3.7 1.1 5.3L12 16l-4.9 2.6 1.1-5.3-4-3.7 5.4-.6Z"/>'),
  chevron: svg('<path d="m7 10 5 5 5-5"/>'),
  filter: svg('<path d="M4 7h16M7 12h10M10 17h4"/>'),
  pin: svg('<path d="M9 4h6l-1 6 3 3H7l3-3-1-6ZM12 13v7"/>'),
  hide: svg('<path d="M3 3l18 18M10.6 6.1A9.9 9.9 0 0 1 12 6c5 0 8.5 4.5 9.5 6a17 17 0 0 1-3.2 3.6M6.4 7.6A16.6 16.6 0 0 0 2.5 12c1 1.5 4.5 6 9.5 6a9.5 9.5 0 0 0 4.3-1M9.9 9.9a3 3 0 0 0 4.2 4.2"/>'),
  width: svg('<path d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4"/>'),
};

/** A row's id, read once, and its key (the id as text); null when the row isn't an object or its id can't be read
 *  or turned into text */
function idOf(r: unknown): { id: unknown; key: string } | null {
  try {
    if (r === null || typeof r !== 'object') return null;   // objects only, as in server mode
    const id = (r as Row).id;
    return { id, key: String(id) };
  } catch { return null; }
}
/** A row's key: its id as text, or null when the row isn't an object or its id can't be turned into text */
export function rowKey(r: unknown): string | null { return idOf(r)?.key ?? null; }

/** How long a list of rows is: the one rule for rows. 'not an array' for anything else (text, an array-like object),
 *  'unreadable' for an array whose length can't be read (a Proxy that throws) */
function lengthOf(list: unknown): number | 'not an array' | 'unreadable' {
  try { if (!Array.isArray(list)) return 'not an array'; } catch { return 'unreadable'; }   // a revoked Proxy
  try { const n = list.length; return Number.isSafeInteger(n) && n >= 0 ? n : 'unreadable'; } catch { return 'unreadable'; }
}
const sizeOf = (list: unknown) => { const n = lengthOf(list); return typeof n === 'number' ? n : 0; };

/** How many of these rows a table shows: those with a key (see rowKey). Nothing is copied */
export function countRows(list: Row[]): number {
  let n = 0;
  const len = sizeOf(list);
  for (let i = 0; i < len; i++) { let r: unknown; try { r = list[i]; } catch { continue; } if (rowKey(r) !== null) n++; }
  return n;
}

/** Fills in a table's markup and wires it up. Returns a function that stops it listening to the page, for when it's replaced */
export function fillTable(root: HTMLElement, config: TableConfig): TableInstance {
  const stop = new AbortController();
  const { signal } = stop;
  const { noun, title, columns, filters: filterDefs, tone, actions: actionDefs } = config;
  const dateKey = config.date?.key ?? '';
  // Today is any time on the current day: its UTC midnight is what the presets count from
  const today = Math.floor((config.date?.today ?? 0) / day) * day;
  let rows = config.rows ?? [];
  const source = config.source;
  const L: Labels = { ...defaultLabels, ...config.labels };
  const plural = noun[1];
  let pageSize = Math.max(1, config.pageSize ?? 25);
  const searchDelay = Math.max(0, config.searchDelay ?? (source ? 250 : 120));
  let searchTimer = 0;
  // One formatter, made once: building a new one for every cell is slow
  const dayMonth = new Intl.DateTimeFormat(config.locale ?? 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const fmt = (t: number) => dayMonth.format(t);
  // A date column's unit and how its dates read (its dateFormat; "2 Dec" without one). config.date.unit is the date
  // column's unit if the column doesn't say
  const unitOf = (key: string): DateUnit | undefined => colOf(key)?.unit ?? (key === dateKey ? config.date?.unit : undefined);
  const dateAt = (v: unknown, key: string) => dateOf(v, unitOf(key));
  // A dateFormat that throws (bad Intl options) reads as the default rather than breaking the search, card or chip
  const shownDate = (t: number, key: string) => {
    const f = colOf(key)?.dateFormat;
    try { return f === undefined ? fmt(t) : formatDate(t, f, locale, config.date?.today); } catch { return fmt(t); }
  };
  // The date filter's chip shows whole dates without times: the column's dateFormat if it has a day, month and year
  // and no time, the default ("2 Dec") if it has none, and otherwise the locale's 'medium' style ("23 Oct 1989")
  const chipDate = (t: number) => {
    const f = dateKey ? colOf(dateKey)?.dateFormat : undefined;
    if (f === undefined) return fmt(t);
    try { return formatDate(t, showsWholeDate(f) ? f : 'medium', locale); } catch { return fmt(t); }
  };
  const clearX = `<button type="button" class="dt-search-x" data-dt-search-x aria-label="${esc(L.clearSearch)}">${icon.x}</button>`;
  let byKey = new Map<string, Row>();
  // Bumped whenever the rows change, so what's worked out from them (search text, sort order, results) is redone
  let dataVersion = 0;
  // A renderer (or card hook) that throws doesn't break the table: its cell shows a dash, and the console says so, once
  // per column
  const threw = new Set<string>();
  // what can be a function, so the label is only made when something throws
  // instead: what happens in its place, as a whole phrase ('showing a dash', 'sorting it last')
  const guard = <T,>(label: string | (() => string), fn: () => T, fallback: T, instead = 'showing a dash'): T => {
    try { return fn(); } catch (err) {
      const what = typeof label === 'function' ? label() : label;
      if (!threw.has(what)) { threw.add(what); console.error(`nice-tables: ${what} threw; ${instead} instead (said once)`, err); }
      return fallback;
    }
  };
  // Whether a value is a list; a revoked Proxy (which Array.isArray throws on) isn't
  const isList = (v: unknown): v is unknown[] => { try { return Array.isArray(v); } catch { return false; } };
  // Every read of an app's value goes through here (the screen, search, filters, sort, export and the date check): a
  // row whose getter throws (a class, a Proxy) reads as nothing, and the console says so, once per column
  const read = <T = undefined,>(r: Row, key: string, instead?: T): Value | T => {
    try { return r[key]; } catch (err) { return guard(`reading "${key}" from a row`, () => { throw err; }, instead as T, 'treating it as empty'); }
  };
  // What read gives for a value that threw, where that matters (the date check)
  const unreadable = Symbol('unreadable');
  // A row's key, for data attributes and lookups: its id as text, so 7 and "7" are the same row. Worked out once per
  // row each time the rows are indexed (see reindex) and used from then on, so an id that changes or goes bad in place
  // can't give a row a key that clashes with another's. A row that wasn't indexed has none (null): it isn't drawn,
  // picked or taken away
  let keyFor = new Map<Row, string>();
  const keyOf = (r: Row): string | null => keyFor.get(r) ?? null;
  // Whether a row has been taken away (server mode) or is selected, by its key; a row with no key is neither
  const isGone = (r: Row) => { const k = keyOf(r); return k !== null && gone.has(k); };
  const isPicked = (r: Row) => { const k = keyOf(r); return k !== null && selected.has(k); };
  // The rows the table shows, searches, filters, sorts and exports: the app's rows (which the table never copies),
  // less those that aren't objects or whose id can't be turned into text
  let live: Row[] = [];
  // Dates are numbers and Dates only (0.2): a date column that holds text or other objects says so, once per column.
  // Other date columns with a sortValue or filterValue hook are left alone (their placeholders, like 'TBC', are on
  // purpose), but never config.date's column: its filter, card corner and export don't use those hooks. Each time the
  // rows change (setRows, a server page), until it has warned, the first 200 values found in a column are looked at.
  // A value is wrong if it's there (not null, undefined or '') and isn't a date: text, an object, true or false, NaN,
  // an invalid Date or a number out of range. In a column of seconds, a number from 1e11 to 1e14 (a timestamp in
  // milliseconds, surely) gets a warning of its own. Each warning is given once per column
  const dateKeys = [...new Set([dateKey, ...columns.filter((c) => c.type === 'date').map((c) => c.key)])]
    .filter((k) => k && (k === dateKey || !columns.some((c) => c.key === k && (c.sortValue || c.filterValue))));
  const warnedDates = new Set<string>();
  const unitFor = (key: string) => columns.find((c) => c.key === key)?.unit ?? (key === dateKey ? config.date?.unit : undefined);
  // What's wrong with a value: '' if it's a date; 'ms' for a number over 1e11 (the year 5138 in seconds) and up to
  // 1e14 in a column of seconds, which would be a timestamp in milliseconds; else 'not'
  const notDate = (v: unknown, key: string): '' | 'ms' | 'not' => {
    try {
      const unit = unitFor(key);
      if (unit === 'seconds' && typeof v === 'number' && Math.abs(v) > 1e11 && Math.abs(v) <= 1e14) return 'ms';
      return Number.isNaN(dateOf(v, unit)) ? 'not' : '';
    } catch { return 'not'; }   // a value that throws when looked at isn't a date
  };
  const checkDates = () => {
    for (const key of dateKeys) {
      // 'ms' is only looked for in a column of seconds
      const left = (['ms', 'not'] as const).filter((k) => !warnedDates.has(`${key}|${k}`) && (k === 'not' || unitFor(key) === 'seconds'));
      if (!left.length) continue;
      // Up to 200 values, looking through at most 5,000 rows; nothing (null, undefined or '') doesn't count, but NaN
      // (a value that failed to convert) and an invalid Date do
      const seen = new Set<'ms' | 'not'>();
      for (let i = 0, found = 0; i < live.length && i < 5000 && found < 200 && seen.size < left.length; i++) {
        // A getter that throws (logged once) counts as a value that isn't a date
        let v: unknown;
        try { v = live[i][key]; } catch (err) { v = guard(`reading "${key}" for the date check`, () => { throw err; }, unreadable, 'counting it as not a date'); }
        if (v === unreadable) { found++; if (left.includes('not')) seen.add('not'); continue; }
        if (v === null || v === undefined || v === '') continue;
        found++;
        const bad = notDate(v, key);
        if (bad && left.includes(bad)) seen.add(bad);
      }
      for (const bad of seen) {
        warnedDates.add(`${key}|${bad}`);
        console.warn(bad === 'ms'
          ? `nice-tables: column "${key}" has values that look like milliseconds, but its unit is seconds (see README: Dates)`
          : `nice-tables: column "${key}" has values that aren't dates (text, objects, true/false, NaN, invalid Dates or out-of-range numbers); store a timestamp or a Date (see README: Dates)`);
      }
    }
  };
  // Indexing the rows (at mount, setRows, refresh, after an action, a server page): each row's key, once, and the rows
  // with one. Rows left out (null, not an object, an id that can't be text) and ids that two rows share say so, once
  // each time rows are given (at mount and in setRows; a row with no id has the id "undefined"). Then the selection
  // follows: a row that went, or whose id changed, is no longer selected
  let warnedLeftOut = false;
  let warnedTwice = false;
  let warnedNoId = false;
  let warnedNotList = false;
  // keys: a server page's keys, worked out when its answer was checked, so a row is never read differently here.
  // Server mode after an action (before the page comes again): a row keeps the key it had, found by the row itself,
  // while its id is still a string or finite number; a row that wasn't there before, or whose id no longer passes, isn't
  // drawn until then
  let warnedLength = false;
  const reindex = (keys?: string[]) => {
    const before = keyFor;
    keyFor = new Map();
    byKey = new Map();
    live = [];
    let left = 0;
    let noId = 0;
    let twice: string | undefined;
    const length = lengthOf(rows);
    if (length === 'not an array' && !warnedNotList) { warnedNotList = true; console.warn('nice-tables: rows must be an array (see README: Rows)'); }
    if (length === 'unreadable' && !warnedLength) { warnedLength = true; console.warn("nice-tables: rows' length couldn't be read (see README: Rows)"); }
    for (let i = 0, n = typeof length === 'number' ? length : 0; i < n; i++) {
      let r: Row | undefined;
      // A hole in a sparse list isn't a row (and isn't worth a warning)
      try { if (!(i in rows)) continue; r = rows[i]; } catch { left++; continue; }
      let k: string | null;
      if (keys) k = keys[i];   // a server page as its answer was checked: its ids aren't read again
      else if (source) {
        const got = idOf(r), id = got?.id;
        k = got && (typeof id === 'string' || (typeof id === 'number' && Number.isFinite(id))) ? before.get(r!) ?? null : null;
        if (k === null) continue;   // until the page comes again
      } else {
        const got = idOf(r);
        if (!got) { left++; continue; }
        k = got.key;
        // A row with no id is kept, with the key "undefined", as in 0.2.0, but it says so (and isn't a shared id)
        if (got.id === undefined) noId++;
        else if (twice === undefined && byKey.has(k)) twice = k;
      }
      keyFor.set(r!, k);
      byKey.set(k, r!);
      live.push(r!);
    }
    if (left && !warnedLeftOut) {
      warnedLeftOut = true;
      console.warn(`nice-tables: left out ${left} ${left === 1 ? 'row' : 'rows'} that ${left === 1 ? "isn't an object" : "aren't objects"} with an id that can be turned into text (see README: Rows)`);
    }
    if (noId && !warnedNoId) { warnedNoId = true; console.warn(`nice-tables: rows need an id, and ${noId} ${noId === 1 ? 'row has' : 'rows have'} none (see README: Rows)`); }
    if (twice !== undefined && !source && !warnedTwice) { warnedTwice = true; console.warn(`nice-tables: rows share the id "${twice}"; ids must be unique (see README: Rows)`); }
    dataVersion++;
    checkDates();
    // Server mode keeps rows selected on other pages; a page coming in looks after its own (see load). Nothing is
    // selected yet the first time
    if (!source && indexed) repoint();
    indexed = true;
  };
  let indexed = false;
  reindex();

  // Date presets, as [start, end] days, both included
  const startOfMonth = (t: number, back = 0) => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back, 1); };
  const presets: { id: string; label: string; range: () => [number, number] }[] = [
    { id: 'today', label: L.today, range: () => [today, today] },
    { id: '7d', label: L.last7Days, range: () => [today - 6 * day, today] },
    { id: '30d', label: L.last30Days, range: () => [today - 29 * day, today] },
    { id: 'month', label: L.thisMonth, range: () => [startOfMonth(today), today] },
    { id: 'lastmonth', label: L.lastMonth, range: () => [startOfMonth(today, 1), startOfMonth(today) - day] },
  ];

  const fresh = (): State => ({
    search: '',
    filters: {},
    dates: { preset: '', from: '', to: '' },
    sort: [{ ...config.sort }],
    hidden: [],
    density: 'comfortable',
    frozen: [title],
    layout: config.layout ?? 'auto',
    order: columns.map((c) => c.key),
    widths: {},
  });
  const preset = (v: ViewPreset): State => {
    const s = fresh();
    Object.entries(v.filters ?? {}).forEach(([k, values]) => { if (filterable(k)) s.filters[k] = { op: 'is', values: [...values], text: '' }; });
    if (v.sort) s.sort = copy(Array.isArray(v.sort) ? v.sort : [v.sort]);
    return s;
  };
  // Any part of a state from the app (setState, or a kept view) on top of another, made whole and checked: unknown
  // columns are dropped, and every column stays in the order
  const known = (k: string) => columns.some((c) => c.key === k);
  // A filter can be on a column, or on a field with a filter of its own in the config and no column
  const filterable = (k: string) => known(k) || filterDefs.some((f) => f.key === k);
  const ops: Op[] = ['is', 'not', 'has', 'lacks'];
  const normalise = (p: TableStateInput, base: State): State => {
    const s = copy(base);
    if (typeof p.search === 'string') s.search = p.search;
    if (p.filters) {
      // Only columns the table has (or filters it has), and conditions it knows: a filter on a column that's gone would
      // hide every row
      s.filters = {};
      for (const [k, c] of Object.entries(p.filters)) {
        if (!filterable(k) || !c || typeof c !== 'object') continue;
        const cond: Cond = Array.isArray(c) ? { op: 'is', values: c.map(String), text: '' }
          : { op: c.op ?? 'is', values: Array.isArray(c.values) ? c.values.map(String) : [], text: typeof c.text === 'string' ? c.text : '' };
        if (ops.includes(cond.op)) s.filters[k] = cond;
      }
    }
    if (p.dates) s.dates = { preset: '', from: '', to: '', ...p.dates };
    if (p.sort) {
      const levels = (Array.isArray(p.sort) ? p.sort : [p.sort]).filter((x) => known(x.key)).map((x) => ({ key: x.key, dir: x.dir === -1 ? -1 : 1 }) as Sort);
      if (levels.length) s.sort = levels;
    }
    if (p.hidden) s.hidden = p.hidden.filter((k) => known(k) && k !== title);
    if (p.order) {
      const order = [...new Set(p.order.filter(known))];
      s.order = [...order, ...columns.map((c) => c.key).filter((k) => !order.includes(k))];
    }
    if (p.frozen) s.frozen = [...new Set(p.frozen.filter(known))];
    if (p.widths) s.widths = Object.fromEntries(Object.entries(p.widths).filter(([k, w]) => known(k) && w > 0));
    if (p.density === 'comfortable' || p.density === 'compact') s.density = p.density;
    if (p.layout === 'auto' || p.layout === 'rows' || p.layout === 'cards') s.layout = p.layout;
    return s;
  };

  const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const searchInput = $<HTMLInputElement>('[data-dt-search]');
  const head = $('[data-dt-head]');
  const body = $('[data-dt-body]');
  const list = $('[data-dt-list]');
  const chips = $('[data-dt-chips]');
  const bulk = $('[data-dt-bulk]');
  const empty = $('[data-dt-empty]');
  const range = $('[data-dt-range]');
  const pageLabel = $('[data-dt-page-label]');
  const viewsEl = $('[data-dt-views]');
  const toast = $('[data-dt-toast]');
  const menu = $('[data-dt-menu]');
  const scroll = $('[data-dt-scroll]');
  $('[data-dt-empty-text]').textContent = L.noMatch(plural);
  $('[data-dt-search-label]').textContent = L.searchLabel(plural);
  // The skeleton's own words, for markup made before the labels were known (behind a tab, or on the server)
  if (config.labels) {
    const word = (sel: string, text: string, attr?: string) => root.querySelectorAll<HTMLElement>(sel).forEach((e) => (attr ? e.setAttribute(attr, text) : (e.textContent = text)));
    word('[data-dt-search]', L.search, 'placeholder');
    word('.dt-bar [data-dt-search-x]', L.clearSearch, 'aria-label');
    for (const [kind, text] of [['filters', L.filters], ['view', L.view], ['export', L.export]]) {
      word(`[data-dt-open="${kind}"]`, text, 'aria-label');
      word(`[data-dt-open="${kind}"] .dt-btn-label`, text);
    }
    word('[data-dt-empty] [data-dt-clear]', L.clearFilters);
    word('[data-dt-page="prev"]', L.previousPage, 'aria-label');
    word('[data-dt-page="next"]', L.nextPage, 'aria-label');
    word('[data-dt-menu]', L.menu, 'aria-label');
  }
  // The avatar: a preset or a config, merged over the circle's defaults. Its sizes go on the root as custom properties
  const av = (() => {
    const given = config.avatar ?? 'circle';
    const c: AvatarConfig = given === 'none' ? {} : typeof given === 'string' ? avatarPresets[given] : given;
    const ratio = ratioOf(c.ratio);
    const h = c.size?.comfortable ?? 26;
    const ch = c.size?.card ?? Math.round(h * 1.55);
    const xh = c.size?.compact ?? 0;
    return {
      on: given !== 'none', shape: c.shape ?? 'circle', ratio, fit: c.fit ?? 'cover', fallback: c.fallback ?? 'initials',
      image: c.image ?? config.image, initials: c.initials ?? config.initials,
      h, w: Math.round(h * ratio), cardH: ch, cardW: Math.round(ch * ratio), compactH: xh, compactW: Math.round(xh * ratio),
    };
  })();
  root.dataset.avatar = typeof config.avatar === 'string' ? config.avatar : config.avatar ? 'custom' : 'circle';
  root.dataset.avatarShape = av.shape;
  root.toggleAttribute('data-avatar-image', !!av.image);
  root.toggleAttribute('data-avatar-tall', av.cardH >= 60);
  if (av.compactH > 0) delete root.dataset.avatarCompact; else root.dataset.avatarCompact = 'hidden';
  // The initials' sizes follow the box: 11px on 26px, 14px on 40px
  const fontFor = (w: number, h: number, scale: number) => `${Math.max(7, Math.round(Math.min(w, h) * scale * 2) / 2)}px`;
  const avatarVars: Record<string, string> = {
    '--dt-avatar-w': `${av.w}px`, '--dt-avatar-h': `${av.h}px`, '--dt-avatar-font': fontFor(av.w, av.h, 0.42), '--dt-avatar-font-long': fontFor(av.w, av.h, 0.33),
    '--dt-avatar-card-w': `${av.cardW}px`, '--dt-avatar-card-h': `${av.cardH}px`, '--dt-avatar-card-font': fontFor(av.cardW, av.cardH, 0.35), '--dt-avatar-card-font-long': fontFor(av.cardW, av.cardH, 0.3),
    '--dt-avatar-compact-w': `${av.compactW}px`, '--dt-avatar-compact-h': `${av.compactH}px`, '--dt-avatar-compact-font': fontFor(av.compactW, av.compactH, 0.42),
    '--dt-avatar-fit': av.fit,
  };
  for (const [k, v] of Object.entries(avatarVars)) root.style.setProperty(k, v);
  // A picture that fails to load: the row's initials (or a blank) in its place. Errors don't bubble, so this listens on the way down
  root.addEventListener('error', (e) => {
    const img = e.target as HTMLElement;
    if (!img.matches?.('img[data-dt-avatar]')) return;
    const r = byKey.get(img.dataset.dtAvatar!);
    if (r) img.outerHTML = guard('the avatar initials hook', () => initialsHtml(r), '<span class="dt-avatar dt-avatar-blank" aria-hidden="true"></span>', 'showing a blank avatar');
  }, { capture: true, signal });

  let state = fresh();
  let page = 0;
  let pageCount = 1;
  let shownIds: string[] = [];
  const selected = new Map<string, Row>();   // the selected rows, by key, in the order they were picked
  // Server mode: ids selected by the app (setSelection) whose rows haven't come from the source yet. Each has a
  // stand-in { id } in `selected` until its row arrives
  const unseen = new Set<string>();
  // A selected row as it is now: the table's current object for it, else the one kept when it was picked
  const selRow = (k: string) => byKey.get(k) ?? selected.get(k)!;
  const selectedRows = () => [...selected.keys()].filter((k) => !unseen.has(k)).map(selRow);
  // Each selected row's id as the app gave it, even null or undefined (or its key, if the id can't be read now)
  const selectedIds = () => [...selected].map(([k, r]) => guard('reading a selected row\'s id', () => r.id, k as Id, 'giving its key'));
  const unselect = (k: string) => { selected.delete(k); unseen.delete(k); };
  const clearSel = () => { selected.clear(); unseen.clear(); };
  // Server mode: rows an action took away, until the next page comes (the page on show still has them meanwhile)
  const gone = new Set<string>();
  // A row the table has now, and that no action has taken away
  const has = (k: string) => byKey.has(k) && !gone.has(k);
  // Server mode: the page's rows, less any an action has taken away
  const pageRows = () => live.filter((r) => !isGone(r));
  // A row on the page on show (and not taken away): what a row's menu needs
  const onShow = (k: string) => has(k) && shownIds.includes(k);
  // Selects a row the table has; never stores nothing (an id with no row is left alone)
  const pick = (k: string) => { const r = byKey.get(k); if (r && !gone.has(k)) selected.set(k, r); };
  // An action is under way (its apply hasn't finished): its buttons are off, and another can't start
  let busy = false;
  // aria-busy covers both an action under way and (server mode) a page loading, so neither clears the other's
  const showBusy = () => { if (busy || loader) root.setAttribute('aria-busy', 'true'); else root.removeAttribute('aria-busy'); };
  // Saved views: All, then the config's presets, or the views the app kept (initialViews) in their place
  let views = [{ name: L.all, state: fresh() }, ...(config.initialViews
    ? config.initialViews.map((v) => ({ name: v.name, state: normalise(v.state, fresh()) }))
    : config.views.map((v) => ({ name: v.name, state: preset(v) })))];
  let activeView = 0;
  let naming: false | 'new' | number = false;   // naming a new view, or renaming the view at this index

  const many = (n: number) => L.count(n, noun);
  const byId = (key: string) => byKey.get(key)!;
  const nameOf = (r: Row) => { const v = read(r, title); try { return v === null || v === undefined ? '' : String(v); } catch { return ''; } };

  // Shown columns, frozen ones first
  const colOf = (key: string) => columns.find((c) => c.key === key)!;
  const visible = () => {
    const shown = state.order.map(colOf).filter((c) => !state.hidden.includes(c.key));
    const frozen = state.frozen.map((k) => shown.find((c) => c.key === k)).filter((c): c is Column => !!c);
    return [...frozen, ...shown.filter((c) => !state.frozen.includes(c.key))];
  };

  // A value's tone: a string from the tone map, else grey (so 'constructor' or 'toString', which find built-ins, are grey)
  const toneOf = (v: string) => {
    let t: unknown;
    try { t = tone !== null && typeof tone === 'object' ? (tone as Record<string, unknown>)[v] : undefined; } catch { t = undefined; }
    return typeof t === 'string' ? t : 'grey';
  };
  const badge = (v: string) => `<span class="dt-badge" data-tone="${esc(toneOf(v))}">${esc(v)}</span>`;
  // Avatars: initials on a soft colour picked from the name, so the same row always gets the same colour
  const avatarTones = ['blue', 'green', 'yellow', 'orange', 'purple'];
  const initialsHtml = (r: Row) => {
    if (av.fallback === 'none') return '<span class="dt-avatar dt-avatar-blank" aria-hidden="true"></span>';
    const name = nameOf(r);
    const initials = av.initials ? av.initials(r) : name.replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
    // Coloured by the letters when they're given (so every car of one make matches), else by the name
    const key = av.initials ? initials : name;
    const t = avatarTones[[...key].reduce((n, ch) => n + ch.charCodeAt(0), 0) % avatarTones.length];
    return `<span class="dt-avatar" data-tone="${t}"${initials.length > 2 ? ' data-long' : ''} aria-hidden="true">${esc(initials)}</span>`;
  };
  // A picture if the row has one, else initials. A picture that fails to load swaps itself for initials (see 'error' below)
  const avatar = (r: Row) => {
    if (!av.on) return '';
    const blank = '<span class="dt-avatar dt-avatar-blank" aria-hidden="true"></span>';
    const url = guard('the avatar image hook', () => { const u = av.image?.(r); return u ? String(u) : undefined; }, undefined, av.fallback === 'none' ? 'showing a blank avatar' : 'showing initials');
    if (!url) return guard('the avatar initials hook', () => initialsHtml(r), blank, 'showing a blank avatar');
    return url ? `<img class="dt-avatar" src="${esc(url)}" alt="" loading="lazy" decoding="async" width="${av.cardW}" height="${av.cardH}" data-dt-avatar="${esc(keyOf(r) ?? '')}" />` : initialsHtml(r);
  };
  const box = (r: Row) => `<input type="checkbox" class="dt-check" data-dt-select="${esc(keyOf(r) ?? '')}" aria-label="${esc(L.select(nameOf(r)))}"${isPicked(r) ? ' checked' : ''}${isGone(r) ? ' disabled' : ''} />`;
  const rowButton = (r: Row) => `<button type="button" class="dt-more" data-dt-row="${esc(keyOf(r) ?? '')}" aria-haspopup="true" aria-expanded="false" aria-label="${esc(L.actionsFor(nameOf(r)))}"${isGone(r) ? ' disabled' : ''}>${icon.more}</button>`;

  // Drawing cells. A renderer (a column's `render`, or its type's built-in one) returns HTML or a DOM node. Nodes go in
  // once the HTML is set, in place of a placeholder; and whatever a renderer asked to tidy up runs before its cells
  // are drawn again, and when the table is removed
  let nodes: Node[] = [];
  let cleanups: (() => void)[] = [];
  const tidy = () => {
    const fns = cleanups;
    cleanups = [];
    fns.forEach((fn) => { try { fn(); } catch (err) { console.error(err); } });
  };
  const isNode = (x: unknown): x is Node => typeof Node !== 'undefined' && x instanceof Node;
  const put = (out: CellContent): string => {
    if (out === null || out === undefined) return '';
    if (isNode(out)) { nodes.push(out); return `<span data-dt-slot="${nodes.length - 1}"></span>`; }
    return String(out);   // a string, or what html`` returns
  };
  // A card's hooks: strings are text, nodes go in as they are
  const text = (out: CardContent) => (isNode(out) ? put(out) : esc(out ?? ''));
  const placeNodes = (into: HTMLElement) => {
    if (nodes.length) into.querySelectorAll<HTMLElement>('[data-dt-slot]').forEach((s) => s.replaceWith(nodes[Number(s.dataset.dtSlot)]));
  };
  const locale = config.locale ?? 'en-GB';
  const contexts = new Map<string, CellContext>();
  const ctxFor = (column: Column, where: 'row' | 'card') => {
    const id = `${where}:${column.key}`;
    let c = contexts.get(id);
    // The date column takes config.date.unit, unless it has its own
    const col = () => (column.key === dateKey && column.unit === undefined && config.date?.unit ? { ...column, unit: config.date.unit } : column);
    if (!c) contexts.set(id, (c = { column: col(), where, locale, labels: L, tone: toneOf, onCleanup: (fn) => { cleanups.push(fn); }, today: config.date?.today }));
    return c;
  };
  const renderers = new Map<Column, CellRenderer>();
  const rendererOf = (c: Column) => {
    let fn = renderers.get(c);
    if (!fn) renderers.set(c, (fn = c.render ?? typeRenderer(c.type)));
    return fn;
  };
  // The app's searchValue, filterValue, sortValue and format hooks, guarded like renderers
  const insteadOf: Record<string, string> = { sortValue: 'sorting the row last', filterValue: 'using empty text', searchValue: 'finding nothing', format: 'using empty text for search and filters' };
  const hooked = <T,>(c: Column, name: string, fn: () => T, fallback: T): T => guard(() => `the ${name} hook for column "${c.key}"`, fn, fallback, insteadOf[name] ?? 'giving nothing');
  const dashHtml = '<span class="dt-dim">–</span>';
  const show = (c: Column, r: Row) => {
    const v = read(r, c.key);
    if ((c.empty !== undefined && v === c.empty) || (!c.render && (v === null || v === undefined))) return dashHtml;
    return guard(() => `the cell renderer for column "${c.key}"`, () => put(rendererOf(c)(v, r, ctxFor(c, 'row'))), dashHtml);
  };
  const cell = (r: Row, c: Column) =>
    c.key === title ? `<span class="dt-name">${box(r)}${avatar(r)}<span>${c.render ? show(c, r) : esc(nameOf(r))}</span></span>` : show(c, r);
  // A card: the checkbox, avatar, name and corner, the second line and the badges, and the ⋯ button; or the app's own body
  const card = (r: Row) => {
    const cx = ctxFor(colOf(title), 'card');
    const sel = isPicked(r) ? ' is-selected' : '';
    const hook = <T,>(name: string, fn: () => T, fallback: T, instead = 'showing nothing') => guard(`the card's ${name} hook`, fn, fallback, instead);
    if (config.card.render) return `<li class="dt-list-custom${sel}">${box(r)}<div class="dt-list-body">${hook('render', () => put(config.card.render!(r, cx)), dashHtml, 'showing a dash')}</div>${rowButton(r)}</li>`;
    // All of it in the guard, so a result that can't be drawn (no toString, a revoked Proxy) shows nothing
    // A Node goes in as it is; anything else is text, escaped. A list gives a badge per item; a single value (a string,
    // say) is one badge, or none if it has no text
    const one = (x: unknown) => (isNode(x) ? put(x) : badge(textOfValue(x)));
    const badges = hook('badges', () => {
      const b: unknown = config.card.badges?.(r, cx) ?? [];
      return Array.isArray(b) ? b.map(one).join('') : isNode(b) || textOfValue(b) !== '' ? one(b) : '';
    }, '');
    const corner = config.card.corner ? hook('corner', () => text(config.card.corner!(r, cx)), '') : dateKey && Number.isFinite(dateAt(read(r, dateKey), dateKey)) ? esc(shownDate(dateAt(read(r, dateKey), dateKey), dateKey)) : '';
    return `
      <li${sel ? ` class="${sel.trim()}"` : ''}>
        ${box(r)}
        ${avatar(r)}
        <div class="dt-list-top"><span class="dt-list-name">${esc(nameOf(r))}</span><span class="dt-list-date">${corner}</span></div>
        ${rowButton(r)}
        <div class="dt-list-sub">${hook('sub', () => text(config.card.sub?.(r, cx)), '')}</div>
        <div class="dt-list-badges">${badges}</div>
      </li>`;
  };

  function dateRange(d: Dates): [number, number] | null {
    if (d.preset === 'custom') {
      const a = parse(d.from), b = parse(d.to);
      if (isNaN(a) && isNaN(b)) return null;
      return [isNaN(a) ? -Infinity : a, isNaN(b) ? Infinity : b];
    }
    return presets.find((p) => p.id === d.preset)?.range() ?? null;
  }
  function dateLabel(d: Dates) {
    if (d.preset !== 'custom') return presets.find((p) => p.id === d.preset)?.label ?? '';
    const a = parse(d.from), b = parse(d.to);
    const f = chipDate;
    if (!isNaN(a) && !isNaN(b)) return `${f(a)} – ${f(b)}`;
    return !isNaN(a) ? L.fromDate(f(a)) : L.untilDate(f(b));
  }
  // Filters, by column. Columns with a list of values (Filter) can be "is" or "is not" any of them; any column can be
  // "contains" or "doesn't contain" some text
  const defOf = (key: string) => filterDefs.find((f) => f.key === key);
  const labelOf = (key: string) => defOf(key)?.label ?? colOf(key)?.label ?? key;
  const condOf = (key: string): Cond => state.filters[key] ?? { op: defOf(key) ? 'is' : 'has', values: [], text: '' };
  const isOn = (c?: Cond) => !!c && (c.op === 'is' || c.op === 'not' ? c.values.length > 0 : c.text.trim() !== '');
  const activeKeys = () => {
    const keys = Object.keys(state.filters).filter((k) => isOn(state.filters[k]));
    const at = (k: string) => { const i = filterDefs.findIndex((f) => f.key === k); return i < 0 ? 100 + columns.findIndex((c) => c.key === k) : i; };
    return keys.sort((a, b) => at(a) - at(b));
  };
  const condText = (c: Cond) =>
    c.op === 'is' ? c.values.join(', ') : c.op === 'not' ? L.notValues(c.values.join(', ')) : (c.op === 'has' ? L.containsText : L.lacksText)(c.text.trim());
  const opNames: Record<Op, string> = { is: L.is, not: L.isNot, has: L.contains, lacks: L.doesNotContain };
  const anyFilter = () => !!dateRange(state.dates) || activeKeys().length > 0;
  // What "contains" looks in: the value as stored and as shown, like 800 and £800
  // A value as text: lists joined, nothing as nothing
  const valueText = (v: Value) => textOfValue(v);
  // A list's items as text. A list whose items or length can't be read (a throwing index getter, a Proxy) gives each
  // unreadable item as '', or [''] if even its length can't be read
  const listText = (v: unknown[]): string[] => {
    try { return v.map((x) => textOfValue(x)); } catch { /* read each item on its own */ }
    try {
      const out: string[] = [];
      for (let i = 0, n = v.length; i < n; i++) { let x: unknown; try { x = v[i]; } catch { x = ''; } out.push(textOfValue(x)); }
      return out;
    } catch { return ['']; }
  };
  // What a filter matches against: the column's filterValue, or the value (a list matches if any of it does)
  const filterOf = (r: Row, key: string): string[] => {
    const col = colOf(key);
    const v = col?.filterValue ? hooked(col, 'filterValue', () => col.filterValue!(r), '' as string | string[]) : read(r, key);
    return isList(v) ? listText(v) : [textOfValue(v)];
  };
  // 'contains' looks in the same text as the search: on a date column, the date as YYYY-MM-DD and as day and month
  // A hook's result as text, as 0.2.0 wrote it (a template string, so null is 'null'); one that can't be is ''
  const asTemplate = (x: unknown) => { try { return `${x as string}`; } catch { return ''; } };
  const formatted = (col: Column, r: Row) => asTemplate(hooked(col, 'format', () => col.format!(read(r, col.key), r), ''));
  const textOf = (r: Row, key: string) => {
    const col = colOf(key);
    if (isDateCol(key) && !col?.filterValue) return `${dateWords(read(r, key), key)} ${col?.format ? formatted(col, r) : ''}`.toLowerCase();
    return `${filterOf(r, key).join(' ')} ${col?.format && !col.filterValue ? formatted(col, r) : ''}`.toLowerCase();
  };
  const matches = (r: Row, key: string, c: Cond) =>
    c.op === 'is' ? filterOf(r, key).some((v) => c.values.includes(v))
    : c.op === 'not' ? !filterOf(r, key).some((v) => c.values.includes(v))
    : textOf(r, key).includes(c.text.trim().toLowerCase()) === (c.op === 'has');
  // What the search box looks in: each search column's searchValue, or its value
  const searchCols = config.search.map((k) => ({ k, col: columns.find((c) => c.key === k) }));
  // A date column's search text is the date as YYYY-MM-DD and as day and month ("1 Mar"), so either finds it (not
  // a timestamp's digits); a value that isn't a date is its text
  const dateWords = (v: Value, key: string) => {
    const t = dateAt(v, key);
    // Not a date: text is found as it is; anything else (NaN, true, a list, a dayjs object) has nothing to find, as
    // the cell shows a dash for it
    // (only in a column the date cell draws: one with a render of its own, or config.date's column without type
    // 'date', keeps 0.2.0's text)
    if (!Number.isFinite(t)) { const col = colOf(key); return col?.type === 'date' && !col.render ? (typeof v === 'string' ? v : '') : typeof v === 'number' ? '' : valueText(v); }
    // A relative date ("yesterday") is found by its day and month too
    return `${isoText(t)} ${shownDate(t, key)}${colOf(key)?.dateFormat === 'relative' ? ` ${fmt(t)}` : ''}`;
  };
  // A searchValue's result as 0.2.0 joined it (null and undefined as '', anything else through String)
  const asJoined = (x: unknown) => { try { return x === null || x === undefined ? '' : String(x); } catch { return ''; } };
  const searchText = (r: Row) => searchCols.map(({ k, col }) => (col?.searchValue ? asJoined(hooked(col, 'searchValue', () => col.searchValue!(r), ''))
    : col?.type === 'date' || k === dateKey ? dateWords(read(r, k), k) : valueText(read(r, k)))).join(' ').toLowerCase();
  // What a column sorts by: its sortValue, its rank, or its value (lists as text, true after false)
  // As in 0.2.0; a value that throws on the way is nothing to sort by
  const sortable = (v: Value): string | number => {
    try {
      return Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? Number(v) : Object.prototype.toString.call(v) === '[object Date]' ? dateOf(v) : (v as string | number | null | undefined) ?? '';
    } catch { return ''; }
  };
  // A sort key as a number, bigint or text, or null for nothing to sort by. An object becomes what < would compare it
  // as in 0.2.0 (Symbol.toPrimitive, else valueOf, else toString); one that throws or gives no primitive (no valueOf
  // or toString, a revoked Proxy) is nothing, and so are symbols, NaN and invalid Dates. true and false are 1 and 0
  const comparable = (k: unknown): number | bigint | string | null => {
    let p: unknown = k;
    if (k !== null && (typeof k === 'object' || typeof k === 'function')) {
      p = undefined;
      const prim = (x: unknown) => x === null || (typeof x !== 'object' && typeof x !== 'function');
      try {
        const o = k as Record<PropertyKey, unknown>;
        const to = o[Symbol.toPrimitive];
        if (to !== undefined && to !== null) { const x = (to as (h: string) => unknown).call(k, 'number'); if (prim(x)) p = x; }
        else {
          for (const m of ['valueOf', 'toString']) {
            const f = o[m];
            if (typeof f !== 'function') continue;
            const x = f.call(k);
            if (prim(x)) { p = x; break; }
          }
        }
      } catch { return null; }
    }
    if (typeof p === 'boolean') return Number(p);
    if (typeof p === 'number') return Number.isNaN(p) ? null : p;
    return typeof p === 'string' || typeof p === 'bigint' ? p : null;
  };
  // Two sort keys in order: numbers (and bigints) as numbers, text as text. Numbers come before text whichever way
  // the sort runs (like nothing going last), so only the order within a kind flips; see the comparison below. Equal
  // keys are 0, for the next level or the tie-break to decide
  const kindOrder = (x: number | bigint | string, y: number | bigint | string) => (typeof x === 'string' ? 1 : 0) - (typeof y === 'string' ? 1 : 0);
  const compare = (x: number | bigint | string, y: number | bigint | string) => (x < y ? -1 : y < x ? 1 : 0);
  // In a list of keys with numbers in it, text that reads as a number ('1200', ' 30 ') counts as that number, so it
  // sorts among the numbers (as < compared them in 0.2.0); only other text goes after them. Keys that are all text
  // stay text, so '10' and '9' sort as text, as in 0.2.0
  type Key = number | bigint | string | null;
  const asNumbers = (keys: Key[]): Key[] => {
    if (!keys.some((k) => typeof k === 'number' || typeof k === 'bigint')) return keys;
    return keys.map((k) => { if (typeof k !== 'string' || !k.trim()) return k; const n = Number(k); return Number.isFinite(n) ? n : k; });
  };
  // Nothing to sort by (no value, '', [] or not a number) is null: those rows go last, whichever way the sort runs
  const missing = (v: unknown) => v == null || v === '' || (typeof v === 'number' && Number.isNaN(v)) || (isList(v) && emptyList(v));
  const emptyList = (v: unknown[]) => { try { return !v.length; } catch { return false; } };
  const sortKey = (v: string | number) => (missing(v) ? null : v);
  // Dates: see dateOf (in cells.ts) for what counts as one
  const isDateCol = (key: string) => key === dateKey || colOf(key)?.type === 'date';
  const dateSort = (v: unknown, key: string) => { const d = dateAt(v, key); return Number.isFinite(d) ? d : null; };

  // For speed on big tables, a few things are worked out once and kept until the rows change: each row's search text,
  // the rows in sorted order (sorted once per sort, each row's sort keys looked up once), and the last result, so
  // typing more of a search only looks through what matched before
  type Entry = { row: Row; text: string };
  let entries: Entry[] = [];
  let entriesFor = -1;
  const allEntries = () => {
    if (entriesFor !== dataVersion) { entries = live.map((row) => ({ row, text: searchText(row) })); entriesFor = dataVersion; }
    return entries;
  };
  // The last few sort orders are kept, so flipping between two sorts doesn't sort again
  let sortCache = new Map<string, Entry[]>();
  let sortedFor = '';
  function sortedEntries() {
    const key = `${dataVersion}|${JSON.stringify(state.sort)}`;
    sortedFor = key;
    const hit = sortCache.get(key);
    if (hit) return hit;
    if (!sortCache.keys().next().value?.startsWith(`${dataVersion}|`)) sortCache = new Map();
    // Each sort level breaks the ties of the one before; then the newest first (or by id)
    const levels = state.sort.map(({ key, dir }) => {
      // A column's rank map: an object (typeof 'object', inherited keys and Proxies included) found under the column's
      // key, but never under '__proto__', 'constructor' or 'prototype', which find built-ins
      let rank: Record<string, number> | undefined;
      try {
        const all = config.rank, x = all !== null && typeof all === 'object' && !['__proto__', 'constructor', 'prototype'].includes(key) ? all[key] : undefined;
        rank = x !== null && typeof x === 'object' ? x : undefined;
      } catch { rank = undefined; }
      const col = colOf(key);
      // A sortValue that throws is nothing to sort by: the row goes last. Whatever it gives is used as in 0.2.0
      const failed = {};
      const own = (r: Row) => { const x = hooked(col!, 'sortValue', () => col!.sortValue!(r), failed as string | number); return x === failed ? null : sortKey(x); };
      // A rank is looked up by the value's text (String, as in 0.2.0); only a number counts, so a built-in such as
      // 'constructor' (a function) ranks 99
      const ranked = (v: Value) => { let n: unknown; try { n = rank![String(v)]; } catch { return null; } return typeof n === 'number' ? n : 99; };
      return { dir, val: (r: Row) => comparable(col?.sortValue ? own(r) : (() => { const v = read(r, key); return missing(v) ? null : rank ? ranked(v) : isDateCol(key) ? dateSort(v, key) : sortKey(sortable(v)); })()) };
    });
    const list = allEntries();
    const keys = levels.map((l) => asNumbers(list.map((e) => l.val(e.row))));
    const dirs = levels.map((l) => l.dir);
    // No date is null, not 0: those rows go last
    const dates = dateKey ? list.map((e) => dateSort(read(e.row, dateKey), dateKey)) : null;
    const ids = asNumbers(list.map((e) => comparable(read(e.row, 'id'))));
    const order = list.map((_, i) => i).sort((i, j) => {
      for (let l = 0; l < keys.length; l++) {
        const x = keys[l][i], y = keys[l][j];
        if (x === null || y === null) { if (x === y) continue; return x === null ? 1 : -1; }
        const kind = kindOrder(x, y);
        if (kind) return kind;
        const c = compare(x, y);
        if (c) return c * dirs[l];
      }
      if (dates && dates[i] !== dates[j]) {
        const a = dates[i], b = dates[j];
        return a === null ? 1 : b === null ? -1 : b - a;
      }
      const a = ids[i], b = ids[j];
      return a === null || b === null ? (a === b ? 0 : a === null ? 1 : -1) : kindOrder(a, b) || compare(a, b);
    });
    const out = order.map((i) => list[i]);
    if (sortCache.size >= 4) sortCache.delete(sortCache.keys().next().value!);
    sortCache.set(key, out);
    return out;
  }
  let last: { base: string; q: string; found: Entry[]; rows: Row[] } | null = null;
  /** The rows the search, filters and dates let through, in order. Kept between calls: don't change the list */
  function results(): Row[] {
    const q = state.search.trim().toLowerCase();
    const dr = dateRange(state.dates);
    const conds = activeKeys().map((k) => [k, state.filters[k]] as const);
    const from = sortedEntries();
    const base = `${sortedFor}|${dr ? dr.map(String) : ''}|${JSON.stringify(conds)}`;
    if (last && last.base === base && last.q === q) return last.rows;
    let found: Entry[];
    if (last && last.base === base && q.includes(last.q)) {
      // A longer search: only what matched the shorter one can match this
      found = last.found.filter((e) => e.text.includes(q));
    } else {
      found = from.filter((e) => {
        if (q && !e.text.includes(q)) return false;
        const r = e.row;
        // With dates chosen, a row without a date (or with one that isn't a number) is outside them
        // The bounds are the first and last days' starts, both days in: any time on the last day counts
        if (dr && dateKey) { const d = dateAt(read(r, dateKey), dateKey); if (!(d >= dr[0] && d < dr[1] + day)) return false; }
        return conds.every(([k, c]) => matches(r, k, c));
      });
    }
    last = { base, q, found, rows: found.map((e) => e.row) };
    return last.rows;
  }

  // Cards on a narrow table, rows on a wide one, unless the visitor picks
  const layoutNow = () => (state.layout !== 'auto' ? state.layout : root.clientWidth < 560 ? 'cards' : 'rows');

  // Frozen columns: each one sticks at the combined width of the frozen columns before it
  function freezeColumns(cols: Column[]) {
    const last = cols.filter((c) => state.frozen.includes(c.key)).length - 1;
    const ths = [...head.querySelectorAll<HTMLElement>('th')];
    let left = 0;
    const offsets = cols.map((_, i) => { const o = left; left += ths[i]?.offsetWidth ?? 0; return o; });
    // The rows are freshly drawn each time, so only the frozen cells need touching
    root.querySelectorAll<HTMLTableRowElement>('.dt-table tr').forEach((tr) => {
      for (let i = 0; i <= last; i++) {
        const td = tr.children[i] as HTMLElement | undefined;
        if (!td) continue;
        td.classList.add('is-frozen');
        if (i === last) td.classList.add('is-frozen-last');
        td.style.left = `${offsets[i]}px`;
      }
    });
  }

  let shownLayout = '';
  let lastHead = '';
  // What's been changed about the columns and sort since the view was opened, for the reset button in the header's corner
  const parts = [
    { id: 'sort', label: L.resetSort },
    { id: 'order', label: L.resetOrder },
    { id: 'widths', label: L.resetWidths },
    { id: 'hidden', label: L.showHidden },
    { id: 'frozen', label: L.resetFrozen },
  ] as const;
  const changedParts = () => parts.filter((p) => JSON.stringify(state[p.id]) !== JSON.stringify(views[activeView].state[p.id]));
  // Whether the table differs from its view. Saved views' states are never changed in place, so their text is kept
  const keyCache = new WeakMap<object, string>();
  const viewKey = (s: object) => { let k = keyCache.get(s); if (k === undefined) keyCache.set(s, (k = JSON.stringify(s))); return k; };
  let stateKey = '';
  const isDirty = () => stateKey !== viewKey(views[activeView].state);
  // A column dragged to a width (or given one) keeps it, and long values in it end in "…". Numbers and money sit right
  const cellAttr = (c: Column) => {
    const w = state.widths[c.key] ?? c.width;
    const align = c.align ?? (c.type === 'number' || c.type === 'currency' ? 'right' : 'left');
    const cls = `${w ? 'dt-sized' : ''}${align !== 'left' ? ` dt-align-${align}` : ''}`.trim();
    return `${cls ? ` class="${cls}"` : ''}${w ? ` style="width:${w}px;min-width:${w}px;max-width:${w}px"` : ''}`;
  };

  function render() {
    stateKey = JSON.stringify(state);
    if (source) load();
    const all = source ? null : results();
    const count = all ? all.length : total;
    const pages = Math.max(1, Math.ceil(count / pageSize));
    // A source's page is checked against its total once it answers (see load)
    if (all) page = Math.min(page, pages - 1);
    // Only indexed rows are drawn (each with its key): in server mode a row whose id went bad since isn't
    const shown = all ? all.slice(page * pageSize, page * pageSize + pageSize) : failed ? [] : live;
    shownIds = shown.map((r) => keyOf(r)!);
    const cols = visible();

    root.dataset.density = state.density;
    root.dataset.layout = state.layout;

    // Header: a select-all box with the title column, then sortable labels, then the actions column
    // Rows an action took away (still on show until the page comes again) can't be picked
    const pickable = shown.filter((r) => !isGone(r));
    const onPage = pickable.filter(isPicked).length;
    // Each label sorts (shift-click adds it as another sort level), ▾ opens the column's menu, and the right edge drags to resize
    const headHtml = `<tr>${cols.map((c) => {
      const at = state.sort.findIndex((x) => x.key === c.key);
      const lvl = state.sort[at];
      const all = c.key === title ? `<input type="checkbox" class="dt-check" data-dt-select-all aria-label="${esc(L.selectAllOnPage)}"${onPage && onPage === pickable.length ? ' checked' : ''} />` : '';
      const arrow = lvl ? `${lvl.dir === 1 ? icon.up : icon.down}${state.sort.length > 1 ? `<span class="dt-sort-n">${at + 1}</span>` : ''}` : '';
      return `<th scope="col"${cellAttr(c)} aria-sort="${lvl ? (lvl.dir === 1 ? 'ascending' : 'descending') : 'none'}"><span class="dt-name">${all}<button type="button" data-dt-sort="${esc(c.key)}">${c.label}${arrow}</button><button type="button" class="dt-col-menu" data-dt-col-menu="${esc(c.key)}" aria-haspopup="true" aria-expanded="false" aria-label="${esc(L.columnOptions(c.label))}">${icon.chevron}</button></span><span class="dt-resize" data-dt-resize="${esc(c.key)}" aria-hidden="true"></span></th>`;
    }).join('')}<th class="dt-actions">${changedParts().length ? `<button type="button" class="dt-more dt-reset" data-dt-reset-menu aria-haspopup="true" aria-expanded="false" aria-label="${esc(L.resetSortAndColumns)}">${icon.undo}</button>` : `<span class="dt-visually-hidden">${esc(L.actions)}</span>`}</th></tr>`;
    // The header only changes with sorting, columns or selection, not as you type: leave it alone when it's the same
    if (headHtml !== lastHead) { head.innerHTML = headHtml; lastHead = headHtml; }
    const selAll = head.querySelector<HTMLInputElement>('[data-dt-select-all]');
    // From the state on every draw: the header isn't always drawn again, and the box keeps what was clicked
    if (selAll) {
      selAll.checked = onPage > 0 && onPage === pickable.length;
      selAll.indeterminate = onPage > 0 && onPage < pickable.length;
      selAll.disabled = pickable.length === 0;
    }

    // Only the layout on show is drawn: rows or cards, not both
    shownLayout = layoutNow();
    tidy();
    nodes = [];
    body.innerHTML = shownLayout === 'cards' ? '' : shown.map((r) => `<tr${isPicked(r) ? ' class="is-selected"' : ''}>${cols.map((c) => `<td${cellAttr(c)}>${cell(r, c)}</td>`).join('')}<td class="dt-actions">${rowButton(r)}</td></tr>`).join('');
    placeNodes(body);
    nodes = [];
    list.innerHTML = shownLayout === 'rows' ? '' : shown.map(card).join('');
    placeNodes(list);
    nodes = [];
    // Nothing to show: no matches, or (server mode) still loading the first page, or it failed, with a way to try again
    const why = failed ? 'failed' : source && (loadedKey === null || (loader && !shown.length)) ? 'loading' : 'none';
    empty.hidden = shown.length > 0 && !failed;
    if (empty.dataset.why !== why) {
      empty.dataset.why = why;
      empty.innerHTML = why === 'failed' ? `<span data-dt-empty-text>${esc(L.loadFailed(plural))}</span> <button type="button" data-dt-retry>${esc(L.retry)}</button>`
        : why === 'loading' ? `<span data-dt-empty-text>${esc(L.loading)}</span>`
        : `<span data-dt-empty-text>${esc(L.noMatch(plural))}</span> <button type="button" data-dt-clear>${esc(L.clearFilters)}</button>`;
    }
    // In server mode the rows on show may still be the last page's while the next loads: give their range, not the next's
    const from = source ? loadedFrom : page * pageSize;
    const of = source ? loadedTotal : count;
    range.textContent = why === 'loading' ? L.loading : why === 'failed' ? '' : of && shown.length ? L.range(from + 1, from + shown.length, of) : L.noResults;
    pageLabel.textContent = L.page(page + 1, pages);
    pageCount = pages;
    $<HTMLButtonElement>('[data-dt-page="prev"]').disabled = page === 0;
    $<HTMLButtonElement>('[data-dt-page="next"]').disabled = page >= pages - 1;

    // Filter chips: label | values | remove, each editable in place
    const active = activeKeys().map((k) => ({ key: k, label: labelOf(k), value: condText(state.filters[k]) }));
    if (config.date && dateRange(state.dates)) active.push({ key: dateKey, label: config.date.label, value: dateLabel(state.dates) });
    chips.hidden = active.length === 0;
    chips.innerHTML = active.map((f) => `
      <span class="dt-chip">
        <button type="button" class="dt-chip-main" data-dt-chip="${esc(f.key)}" aria-haspopup="true" aria-expanded="false"><span class="dt-chip-label">${f.label}</span><span class="dt-chip-value">${esc(f.value)}</span></button>
        <button type="button" class="dt-chip-x" data-dt-unfilter="${esc(f.key)}" aria-label="${esc(L.removeFilter(f.label))}">${icon.x}</button>
      </span>`).join('') + (active.length ? `<button type="button" class="dt-chip-clear" data-dt-clear>${esc(L.clearAll)}</button>` : '');

    // Bulk actions: the count and Clear on top, the actions below, when anything is selected
    bulk.hidden = selected.size === 0;
    bulk.innerHTML = selected.size ? `
      <div class="dt-bulk-head">
        <span class="dt-bulk-count">${esc(L.selected(selected.size))}</span>
        <span class="dt-bulk-tools">
          ${layoutNow() === 'cards' && onPage < pickable.length ? `<button type="button" class="dt-bulk-clear" data-dt-select-page>${esc(L.selectAll)}</button>` : ''}
          <button type="button" class="dt-bulk-clear" data-dt-deselect>${esc(L.clear)}</button>
        </span>
      </div>
      <div class="dt-bulk-actions">
        ${actionDefs.map((a) => `<button type="button" class="dt-bulk-btn" data-dt-bulk-do="${esc(a.id)}"${a.options ? ' aria-haspopup="true" aria-expanded="false"' : ''}${busy ? ' disabled' : ''}>${icon[a.icon]}${a.label}</button>`).join('')}
      </div>` : '';

    // Saved views: Add view only appears once the table differs from the current view, since there's nothing new to save until then
    const dirty = isDirty();
    const nameForm = (value = '') => `<form class="dt-view-form" data-dt-view-form><input type="text" maxlength="24" placeholder="${esc(L.viewName)}" aria-label="${esc(L.viewName)}" data-dt-view-name value="${esc(value)}" /><button type="submit">${esc(L.save)}</button></form>`;
    viewsEl.innerHTML = views.map((v, i) => naming === i ? nameForm(v.name)
      : `<button type="button" class="dt-view${i === activeView ? ' is-active' : ''}" data-dt-view="${i}" aria-pressed="${i === activeView}"${i === activeView ? ' aria-haspopup="true" aria-expanded="false"' : ''}>${esc(v.name)}${i === activeView && dirty ? `<span class="dt-view-dot" title="${esc(L.changed)}"></span>` : ''}</button>`).join('') +
      (naming === 'new' ? nameForm()
        : !dirty ? ''
        : `<button type="button" class="dt-view-add" data-dt-add-view aria-label="${esc(L.addView)}">${icon.plus}<span class="dt-view-add-label">${esc(L.addView)}</span></button>`);
    if (naming !== false) { const n = viewsEl.querySelector<HTMLInputElement>('[data-dt-view-name]'); n?.focus(); n?.select(); }
    if (shownLayout === 'rows') freezeColumns(cols);
    // A menu whose row, column or filter has gone with this redraw closes
    if (current && !stillThere(current)) closeStale();
    notify();
  }

  // A short message at the bottom of the table
  let toastTimer = 0;
  function say(msg: string) {
    toast.textContent = msg;
    toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('is-on'), 2600);
  }

  // Doing an action to some rows, from a row's menu or the selection bar
  // apply can return a promise: the table waits (busy) and redraws after; if it fails, it says so and changes nothing
  async function act(a: Action, ids: string[], option?: string) {
    // One at a time: a second click (or the row menu opened again) while one is under way does nothing
    if (busy) return;
    ids = ids.filter((id) => !gone.has(id));
    const picked = ids.map((id) => byKey.get(id) ?? selected.get(id)).filter((r): r is Row => !!r);
    closeMenu();
    // Never on no rows: the ones it was for have gone (taken away, or no longer on the page)
    if (!picked.length) return;
    // One row by its name; one with no name, or several, by the count
    const who = (picked.length === 1 && nameOf(picked[0])) || guard('the count label', () => `${many(picked.length)}`, String(picked.length), 'giving the number');
    if (a.apply) {
      busy = true;
      showBusy();
      render();   // the action buttons show as off while it runs
      try {
        await a.apply(picked, option);
        reindex();   // it may have changed the rows in place
      } catch (err) {
        console.error(err);
        say(L.actionFailed(a.label));
        return;
      } finally {
        busy = false;
        showBusy();
        if (!signal.aborted) {
          render();
          // A row's menu opened meanwhile has its items off: draw it again with them on (or close it, if its row went)
          if (current?.kind === 'row' || current?.kind === 'choices') draw();
        }
      }
      if (signal.aborted) return;   // removed while it was busy
    }
    if (a.removes) {
      ids.forEach(unselect);
      // In server mode they stay on the page until it comes again: meanwhile nothing can be done to them
      if (source) ids.forEach((k) => gone.add(k));
      // In server mode the source has taken them away (in apply): asking again shows the page without them
      if (!source) {
        // A new list without them, as in 0.2.0, read the way reindex reads it. A row goes if its key (or, for an
        // object put in since the rows were indexed, its id as text now) is one taken away. Rows with no key at all (a
        // null row, an id that can't be text) weren't the table's to take away, so they stay. Holes are skipped, as
        // filter skips them, and an entry that can't be read at all (a throwing index getter) can't be copied, so it's
        // left behind: it was never shown
        const removed = new Set(ids);
        const kept: Row[] = [];
        for (let i = 0, n = sizeOf(rows); i < n; i++) {
          let r: Row;
          try { if (!(i in rows)) continue; r = rows[i]; } catch { continue; }
          const k = keyOf(r) ?? rowKey(r);
          if (k === null || !removed.has(k)) kept.push(r);
        }
        rows = kept;
        reindex();
      }
    }
    // A done hook that throws: a plain message instead (the actionDone label, else the default one, else the count), and the
    // table carries on whatever happens to the message
    try {
      const said = guard(`the done hook of action "${a.id}"`, () => `${who} ${a.done(option)}`, null, 'using a plain message')
        ?? guard('the actionDone label', () => `${(L.actionDone ?? defaultLabels.actionDone!)(a.label, who)}`, null, 'using the default message')
        ?? guard('the default actionDone message', () => `${defaultLabels.actionDone!(a.label, who)}`, who, "using the row's name or count");
      say(said);
    } finally {
      if (source && (a.apply || a.removes)) load(true);
      render();
    }
  }

  // Server mode: the source gives one page and the total. Each new query aborts the one before, so a slow answer to an
  // old query never replaces a newer one. While it loads, the rows on show stay (dimmed), so nothing jumps
  let total = 0;
  let loadedKey: string | null = null;   // the query the rows on show answer
  let loadedFrom = 0;                    // where they start, and the total then, so the range doesn't run ahead of them
  let loadedTotal = 0;
  let wantedKey = '';                    // the query asked for last
  let loader: AbortController | null = null;
  let failed = false;
  const queryOf = (): Omit<TableQuery, 'signal'> => {
    const dr = dateKey ? dateRange(state.dates) : null;
    return {
      search: state.search.trim(),
      filters: Object.fromEntries(activeKeys().map((k) => [k, copy(state.filters[k])])),
      dates: dr ? [isFinite(dr[0]) ? dr[0] : null, isFinite(dr[1]) ? dr[1] : null] : null,
      sort: copy(state.sort),
      page,
      pageSize,
    };
  };
  // Something to show in a message, whatever it is: JSON if it can be, else its text, else its type
  const describe = (v: unknown): string => {
    try { if (v instanceof Error) return String(v); } catch { /* a getter that throws */ }   // its name and message, not '{}'
    try { const j = JSON.stringify(v); if (j !== undefined) return j; } catch { /* a bigint, or a loop */ }
    try { return String(v); } catch { return typeof v; }
  };
  // A source's answer: { rows, total } with every row an object with an id (a string, or a finite number). Gives the
  // rows and total, or what's wrong with it
  function checkAnswer(res: unknown): { rows: Row[]; keys: string[]; n: number } | string {
    const a = res as { rows?: unknown; total?: unknown } | null | undefined;
    const raw = a?.total;
    const n = typeof raw === 'string' && raw.trim() ? Number(raw) : raw;
    if (!a || typeof a !== 'object' || !Array.isArray(a.rows) || typeof n !== 'number' || !Number.isFinite(n)) {
      const got = a === null || typeof a !== 'object' ? describe(a) : `{ ${Object.keys(a).join(', ')} }`;
      return `nice-tables: the source must resolve to { rows: Row[], total: number }, but it gave ${got}`;
    }
    const list = a.rows as unknown[];
    const keys: string[] = [];
    for (let i = 0; i < list.length; i++) {
      const r = list[i] as { id?: unknown } | null;
      if (!r || typeof r !== 'object') return `nice-tables: each row from the source must be an object with an id (a string or number), but row ${i} is ${describe(r)}`;
      const id = r.id;
      if (!(typeof id === 'string' || (typeof id === 'number' && Number.isFinite(id)))) {
        return `nice-tables: each row from the source must be an object with an id (a string or number), but row ${i}'s id is ${typeof id === 'bigint' ? `a bigint (${String(id)}n)` : describe(id)}`;
      }
      keys.push(String(id));
    }
    return { rows: list as Row[], keys, n };
  }
  function load(again = false) {
    const q = queryOf();
    const key = JSON.stringify(q);
    if (key === wantedKey && !again) return;
    wantedKey = key;
    loader?.abort();
    const ask = (loader = new AbortController());
    root.setAttribute('data-loading', '');
    showBusy();
    const settle = () => {
      if (loader === ask) loader = null;
      root.removeAttribute('data-loading');
      showBusy();
    };
    let answer: Promise<TablePage>;
    try { answer = Promise.resolve(source!({ ...q, signal: ask.signal })); } catch (err) { answer = Promise.reject(err); }
    const fail = (err: unknown) => {
      if (ask.signal.aborted || signal.aborted) return;
      settle();
      console.error(err);
      failed = true;
      rows = [];
      reindex();
      render();
    };
    // Only the source's own failures (and wrong answers) count as a failed load: an error in the app's code that runs
    // on the way (a cell renderer, an event) is its own, and shows in the console as usual
    answer.then((res) => {
      if (ask.signal.aborted || signal.aborted) return;
      // A wrong answer is a failure, with Try again, not a table stuck on Loading. Checking it can't throw past here
      // (an answer with getters that throw, say): that's a wrong answer too
      let checked: { rows: Row[]; keys: string[]; n: number } | string;
      let cause: unknown;
      try { checked = checkAnswer(res); } catch (err) {
        cause = err;   // logged once, with the message below
        checked = `nice-tables: the source's answer couldn't be read (${describe(err)})`;
      }
      if (typeof checked === 'string') { fail(new TypeError(checked, cause === undefined ? undefined : { cause })); return; }
      settle();
      // From here the table is out of Loading, whatever happens: cells and the app's events are guarded, and anything
      // else that goes wrong is logged rather than left as an unhandled rejection
      try {
        failed = false;
        total = Math.max(0, Math.round(checked.n));
        // Past the last page (rows were taken away, say): go to the last page and ask again
        const pages = Math.max(1, Math.ceil(total / pageSize));
        if (page > pages - 1) { page = pages - 1; render(); return; }
        // The new page goes in as one step: rows, index, what's selected and taken away, then one redraw
        rows = checked.rows;
        gone.clear();
        loadedKey = key;
        loadedFrom = page * pageSize;
        loadedTotal = total;
        reindex(checked.keys);
        for (const r of live) { const k = keyOf(r)!; if (selected.has(k)) { selected.set(k, r); unseen.delete(k); } }
        render();
        // Menus that show the page count or the rows on show
        if (current?.kind === 'pages' || current?.kind === 'export') draw();
      } catch (err) { console.error(err); }
    }, fail);
  }

  // Menus: one popover, anchored under whatever opened it
  let opener: HTMLElement | null = null;
  let anim: Animation | null = null;

  // Redrawing the table replaces the button a menu opened from (a header's ▾, a chip, a row's …). Find its new copy
  // by the same data-dt-* attribute, so the menu stays put instead of jumping to the corner
  function refind(old: HTMLElement) {
    const attr = [...old.attributes].find((a) => a.name.startsWith('data-dt-'));
    return attr ? root.querySelector<HTMLElement>(`[${attr.name}="${CSS.escape(attr.value)}"]`) : null;
  }
  function place(anchor: HTMLElement) {
    if (!anchor.isConnected) {
      const again = refind(anchor);
      if (!again) { closeMenu(); return; }
      anchor = opener = again;
      again.setAttribute('aria-expanded', 'true');
    }
    const r = anchor.getBoundingClientRect();
    const b = root.getBoundingClientRect();
    // Menus in the footer open upwards, into the table
    const up = !!anchor.closest('.dt-foot');
    menu.style.top = up ? `${r.top - b.top - menu.offsetHeight - 6}px` : `${r.bottom - b.top + 6}px`;
    const alignRight = anchor.matches('.dt-more, .dt-btn-export');
    const left = alignRight ? r.right - b.left - menu.offsetWidth : r.left - b.left;
    menu.style.left = `${Math.max(8, Math.min(left, b.width - menu.offsetWidth - 8))}px`;
    menu.style.transformOrigin = `${up ? 'bottom' : 'top'} ${alignRight ? 'right' : 'left'}`;
  }

  function openMenu(anchor: HTMLElement) {
    if (opener && opener !== anchor) opener.setAttribute('aria-expanded', 'false');
    const wasOpen = !menu.hidden;
    anim?.cancel();
    menu.hidden = false;
    opener = anchor;
    anchor.setAttribute('aria-expanded', 'true');
    if (!wasOpen && !reducedMotion()) anim = menuIn(menu);
  }

  function closeMenu() {
    current = null;
    delete menu.dataset.dtFor;
    if (menu.hidden || !opener) return;   // already hidden, or already fading out
    opener.setAttribute('aria-expanded', 'false');
    opener = null;
    if (reducedMotion()) { menu.hidden = true; return; }
    // Only hide if this is still the latest animation: a menu opened while this one was fading out must stay open
    const out = (anim = menuOut(menu, () => { if (anim === out) menu.hidden = true; }));
  }

  // A filter's values: a list, or a function that fetches them (once, the first time they're needed). Null while
  // they load; when they arrive, the open menu is drawn again. One that failed tries again the next time a menu opens
  const fetched = new Map<string, string[] | 'loading' | 'failed'>();
  const optionsOf = (f: Filter): string[] | null => {
    if (Array.isArray(f.options)) return f.options;
    const got = fetched.get(f.key);
    if (Array.isArray(got)) return got;
    if (got === 'failed') return [];
    if (got === undefined) {
      fetched.set(f.key, 'loading');
      const arrived = (v: string[] | 'failed') => {
        fetched.set(f.key, v);
        if (signal.aborted || !current) return;
        const typing = document.activeElement instanceof HTMLInputElement && menu.contains(document.activeElement);
        draw();
        if (typing) focusSearch();
      };
      Promise.resolve().then(() => (f.options as () => Promise<string[]>)()).then(
        (list) => arrived((list ?? []).map(String)),
        (err) => { console.error(err); arrived('failed'); });
    }
    return null;
  };

  // The menus' contents
  const optionRow = (f: Filter, o: string) => {
    const on = condOf(f.key).values.includes(o);
    return `<button type="button" class="dt-opt${on ? ' is-on' : ''}" data-dt-toggle="${esc(f.key)}" data-value="${esc(o)}" aria-pressed="${on}">
      ${f.dots ? `<span class="dt-dot" data-tone="${esc(toneOf(o))}"></span>` : ''}<span>${esc(o)}</span>${on ? icon.check : ''}</button>`;
  };
  const back = (label: string) => `<button type="button" class="dt-opt dt-back" data-dt-back>${icon.left}<span>${label}</span></button>`;
  const removeRow = (key: string) => `<div class="dt-menu-rule"></div><button type="button" class="dt-opt" data-dt-unfilter="${esc(key)}">${icon.x}<span>${esc(L.removeThisFilter)}</span></button>`;
  const searchBox = (attr: string, label: string, q: string) => `<div class="dt-menu-search"><input type="search" placeholder="${esc(label)}" aria-label="${esc(label)}" ${attr} value="${esc(q)}" autocomplete="off" />${clearX}</div>`;

  function filtersRoot(q = '') {
    const term = q.trim().toLowerCase();
    const cats = [...filterDefs.map((f) => ({ key: f.key, label: f.label, n: isOn(state.filters[f.key]) ? (condOf(f.key).op === 'is' || condOf(f.key).op === 'not' ? condOf(f.key).values.length : 1) : 0 })), ...(config.date ? [{ key: dateKey, label: config.date.label, n: dateRange(state.dates) ? 1 : 0 }] : [])]
      .filter((c) => !term || c.label.toLowerCase().includes(term));
    const opts = term ? filterDefs.flatMap((f) => (optionsOf(f) ?? []).filter((o) => o.toLowerCase().includes(term)).map((o) => ({ f, o }))) : [];
    return `${searchBox('data-dt-filter-search', L.searchFilters, q)}
      <div class="dt-menu-list" data-dt-filter-list>
        ${cats.map((c) => `<button type="button" class="dt-opt" data-dt-cat="${esc(c.key)}"><span>${c.label}</span>${c.n ? `<span class="dt-count">${c.n}</span>` : ''}${icon.right}</button>`).join('')}
        ${opts.length ? `<p class="dt-menu-heading">${esc(L.values)}</p>${opts.map(({ f, o }) => optionRow(f, o)).join('')}` : ''}
        ${!cats.length && !opts.length ? `<p class="dt-menu-none">${esc(L.noMatchingFilters)}</p>` : ''}
      </div>
      ${anyFilter() ? `<div class="dt-menu-rule"></div><button type="button" class="dt-opt" data-dt-remove-filters>${icon.x}<span>${esc(L.removeAllFilters)}</span></button>` : ''}`;
  }

  // Each filter's values can be searched too
  const subList = (f: Filter, q: string) => {
    const term = q.trim().toLowerCase();
    const all = optionsOf(f);
    if (!all) return `<div class="dt-menu-list" data-dt-sub-list><p class="dt-menu-none">${esc(L.loading)}</p></div>`;
    const opts = all.filter((o) => !term || o.toLowerCase().includes(term));
    const none = fetched.get(f.key) === 'failed' ? L.valuesFailed : L.noMatches;
    return `<div class="dt-menu-list" data-dt-sub-list>${opts.map((o) => optionRow(f, o)).join('') || `<p class="dt-menu-none">${esc(none)}</p>`}</div>`;
  };
  // One column's filter: the condition, then the values to tick or the text to look for
  function filterSub(key: string, fromChip: boolean, q = '') {
    const f = defOf(key);
    const label = labelOf(key);
    const c = condOf(key);
    const ops: Op[] = f ? ['is', 'not', 'has', 'lacks'] : ['has', 'lacks'];
    const picking = c.op === 'is' || c.op === 'not';
    return `${fromChip ? `<p class="dt-menu-heading">${esc(label)}</p>` : back(esc(label))}
      <div class="dt-cond"><select data-dt-op="${esc(key)}" aria-label="${esc(L.condition(label))}">${ops.map((o) => `<option value="${o}"${o === c.op ? ' selected' : ''}>${opNames[o]}</option>`).join('')}</select></div>
      ${picking && f ? `${searchBox('data-dt-sub-search', L.searchValues(f.label), q)}${subList(f, q)}` : ''}
      ${!picking ? `<div class="dt-menu-search"><input type="search" placeholder="${esc(L.typeText)}" aria-label="${esc(label)} ${opNames[c.op]}" data-dt-text="${esc(key)}" value="${esc(c.text)}" autocomplete="off" />${clearX}</div>` : ''}
      ${isOn(state.filters[key]) ? removeRow(key) : ''}`;
  }

  // Date fields have no placeholder of their own (and iPhones show them blank), so an empty one gets a "Pick a date" overlay
  const dateField = (name: string, label: string, value: string) => `<label><span>${label}</span><span class="dt-date-field">
      <input type="date" name="${name}" min="${iso(config.date!.earliest)}" max="${iso(today)}" value="${esc(value)}"${value ? '' : ' data-empty'} />
      <span class="dt-date-ph" aria-hidden="true">${esc(L.pickADate)}</span></span></label>`;

  function dateSub(fromChip: boolean, _fromColumn = false) {
    const d = state.dates;
    const custom = d.preset === 'custom';
    const dr = dateRange(d);
    const label = config.date!.label;
    return `${fromChip ? `<p class="dt-menu-heading">${label}</p>` : back(label)}
      <div class="dt-menu-list">
        ${presets.map((p) => {
          const on = d.preset === p.id;
          return `<button type="button" class="dt-opt${on ? ' is-on' : ''}" data-dt-preset="${p.id}" aria-pressed="${on}"><span>${p.label}</span>${on ? icon.check : ''}</button>`;
        }).join('')}
      </div>
      <div class="dt-menu-rule"></div>
      <p class="dt-menu-heading">${esc(L.customRange)}</p>
      <form class="dt-dates" data-dt-dates>
        ${dateField('from', esc(L.from), custom ? d.from : dr ? iso(dr[0]) : '')}
        ${dateField('to', esc(L.to), custom ? d.to : dr ? iso(dr[1]) : '')}
        <button type="submit">${esc(L.apply)}</button>
      </form>
      ${dr ? removeRow(dateKey) : ''}`;
  }

  function viewMenu() {
    return `<p class="dt-menu-heading">${esc(L.layout)}</p>
      <div class="dt-seg" role="group" aria-label="${esc(L.layout)}">
        ${(['rows', 'cards'] as const).map((l) => `<button type="button" data-dt-layout="${l}" aria-pressed="${layoutNow() === l}">${esc(l === 'rows' ? L.rows : L.cards)}</button>`).join('')}
      </div>
      <button type="button" class="dt-opt" data-dt-sort-menu><span>${esc(L.sort)}</span><span class="dt-opt-note">${esc(state.sort.map((x) => `${colOf(x.key).label} ${x.dir === 1 ? '↑' : '↓'}`).join(', '))}</span>${icon.right}</button>
      <button type="button" class="dt-opt" data-dt-freeze-menu><span>${esc(L.freezeColumns)}</span><span class="dt-opt-note">${state.frozen.length || esc(L.none)}</span>${icon.right}</button>
      <div class="dt-menu-rule"></div>
      <p class="dt-menu-heading">${esc(L.columns)}</p>
      <div class="dt-menu-list">${columns.map((c) => {
        const on = !state.hidden.includes(c.key);
        return c.key === title
          ? `<button type="button" class="dt-opt" disabled><span>${c.label}</span><span class="dt-opt-note">${esc(L.alwaysShown)}</span></button>`
          : `<button type="button" class="dt-opt${on ? ' is-on' : ''}" data-dt-col="${esc(c.key)}" aria-pressed="${on}"><span>${c.label}</span>${on ? icon.check : ''}</button>`;
      }).join('')}</div>
      <div class="dt-menu-rule"></div>
      <p class="dt-menu-heading">${esc(L.density)}</p>
      <div class="dt-seg" role="group" aria-label="${esc(L.density)}">
        ${(['comfortable', 'compact'] as const).map((d) => `<button type="button" data-dt-density="${d}" aria-pressed="${state.density === d}">${esc(d === 'comfortable' ? L.comfortable : L.compact)}</button>`).join('')}
      </div>`;
  }

  // Sort: one or more levels, each a column and a direction; later levels break ties in earlier ones.
  // Saved with the view, and where a header's third click goes back to
  function sortMenu() {
    const rest = columns.filter((c) => !state.sort.some((x) => x.key === c.key));
    return `${back(esc(L.sort))}
      <div class="dt-sort-levels">${state.sort.map((x, i) => `
        <div class="dt-sort-level">
          <span class="dt-sort-n">${i + 1}</span>
          <span class="dt-sort-name">${esc(i ? L.then(colOf(x.key).label) : colOf(x.key).label)}</span>
          <button type="button" class="dt-sort-dir" data-dt-sort-flip="${i}" aria-label="${esc(L.switchDirection(x.dir === 1 ? L.ascending : L.descending))}">${x.dir === 1 ? icon.up : icon.down}${esc(x.dir === 1 ? L.asc : L.desc)}</button>
          <button type="button" class="dt-sort-x" data-dt-sort-remove="${i}" aria-label="${esc(L.removeFromSortNamed(colOf(x.key).label))}"${state.sort.length === 1 ? ' disabled' : ''}>${icon.x}</button>
        </div>`).join('')}</div>
      ${rest.length ? `<div class="dt-menu-rule"></div><p class="dt-menu-heading">${esc(L.thenBy)}</p>
      <div class="dt-menu-list">${rest.map((c) => `<button type="button" class="dt-opt" data-dt-sort-add="${esc(c.key)}">${icon.plus}<span>${c.label}</span></button>`).join('')}</div>` : ''}`;
  }

  // A column's own menu, from ▾ in its header: sort, filter, move, freeze, width and hide
  const groupOf = (key: string) => {
    const shown = visible().map((c) => c.key);
    const frozen = state.frozen.includes(key);
    return shown.filter((k) => state.frozen.includes(k) === frozen);
  };
  function columnMenu(key: string) {
    const c = colOf(key);
    const at = state.sort.findIndex((x) => x.key === key);
    const only = state.sort.length === 1 && at === 0;
    const group = groupOf(key);
    const pos = group.indexOf(key);
    const frozen = state.frozen.includes(key);
    const isDate = key === dateKey && !!config.date;
    const filtered = isDate ? !!dateRange(state.dates) : isOn(state.filters[key]);
    const item = (attr: string, ic: string, label: string, extra = '') => `<button type="button" class="dt-opt" ${attr}>${ic}<span>${esc(label)}</span>${extra}</button>`;
    return `<p class="dt-menu-heading">${esc(c.label)}</p>
      ${item('data-dt-col-sort="1"', icon.up, L.sortAscending, only && state.sort[0].dir === 1 ? icon.check : '')}
      ${item('data-dt-col-sort="-1"', icon.down, L.sortDescending, only && state.sort[0].dir === -1 ? icon.check : '')}
      ${at < 0 ? item('data-dt-col-sort-add', icon.plus, L.addToSort) : state.sort.length > 1 ? item('data-dt-col-sort-remove', icon.x, L.removeFromSort) : ''}
      <div class="dt-menu-rule"></div>
      ${item('data-dt-col-filter', icon.filter, L.filter, `${filtered ? '<span class="dt-count">1</span>' : ''}${icon.right}`)}
      <div class="dt-menu-rule"></div>
      ${item(`data-dt-col-move="-1"${pos <= 0 ? ' disabled' : ''}`, icon.left, L.moveLeft)}
      ${item(`data-dt-col-move="1"${pos >= group.length - 1 ? ' disabled' : ''}`, icon.right, L.moveRight)}
      ${item('data-dt-col-freeze', icon.pin, frozen ? L.unfreezeColumn : L.freezeColumn)}
      ${state.widths[key] ? item('data-dt-col-width', icon.width, L.resetWidth) : ''}
      ${key !== title ? `<div class="dt-menu-rule"></div>${item('data-dt-col-hide', icon.hide, L.hideColumn)}` : ''}`;
  }

  // Freeze columns: tick any column and it moves to the front and stays put
  function freezeMenu() {
    return `${back(esc(L.freezeColumns))}
      <div class="dt-menu-list">${columns.filter((c) => !state.hidden.includes(c.key)).map((c) => {
        const on = state.frozen.includes(c.key);
        return `<button type="button" class="dt-opt${on ? ' is-on' : ''}" data-dt-freeze="${esc(c.key)}" aria-pressed="${on}"><span>${c.label}</span>${on ? icon.check : ''}</button>`;
      }).join('')}</div>`;
  }

  // An action's choices, like who to assign to
  function choicesMenu(a: Action, fromRow?: string) {
    return `${fromRow !== undefined ? back(a.label) : `<p class="dt-menu-heading">${a.label}</p>`}
      <div class="dt-menu-list">${a.options!.map((o) => `<button type="button" class="dt-opt" data-dt-choose="${esc(o)}"${busy ? ' disabled' : ''}><span>${esc(o)}</span></button>`).join('')}</div>`;
  }

  // A row's own menu: the same actions as the selection bar, with anything that takes the row away last
  function rowMenu(id: string) {
    const r = byId(id);
    // An action's disabled hook that throws leaves it enabled (and the console says so, once)
    const off = (a: Action) => !!a.disabled && guard(`the disabled hook of action "${a.id}"`, () => !!a.disabled!(r), false, 'leaving it enabled');
    const item = (a: Action) => `<button type="button" class="dt-opt" data-dt-do="${esc(a.id)}"${busy || off(a) ? ' disabled' : ''}>${icon[a.icon]}<span>${a.label}</span>${a.options ? icon.right : ''}</button>`;
    const keep = actionDefs.filter((a) => !a.removes), go = actionDefs.filter((a) => a.removes);
    return `<p class="dt-menu-heading">${esc(nameOf(r))}</p>${keep.map(item).join('')}${go.length ? `<div class="dt-menu-rule"></div>${go.map(item).join('')}` : ''}`;
  }

  // The menu for the view you're on. All is the default, so it can't be renamed, deleted or overwritten,
  // only reset; it has no menu at all until something's changed
  function viewOptions() {
    stateKey = JSON.stringify(state);
    const dirty = isDirty();
    const fixed = activeView === 0;
    const items = [
      dirty && !fixed ? `<button type="button" class="dt-opt" data-dt-view-save>${icon.check}<span>${esc(L.saveChanges)}</span></button>` : '',
      dirty ? `<button type="button" class="dt-opt" data-dt-view-discard>${icon.undo}<span>${esc(L.discardChanges)}</span></button>` : '',
      !fixed ? `<button type="button" class="dt-opt" data-dt-view-rename>${icon.pencil}<span>${esc(L.rename)}</span></button>` : '',
      !fixed ? `<div class="dt-menu-rule"></div><button type="button" class="dt-opt" data-dt-view-delete>${icon.trash}<span>${esc(L.deleteView)}</span></button>` : '',
    ].join('');
    return items ? `<p class="dt-menu-heading">${esc(views[activeView].name)}</p>${items}` : '';
  }

  // Reset: put the sort and columns back to how the view has them, one part at a time or all at once
  function resetMenu() {
    const changed = changedParts();
    return `<p class="dt-menu-heading">${esc(L.backTo(views[activeView].name))}</p>
      ${changed.map((p) => `<button type="button" class="dt-opt" data-dt-reset="${p.id}">${icon.undo}<span>${esc(p.label)}</span></button>`).join('')}
      ${changed.length > 1 ? `<div class="dt-menu-rule"></div><button type="button" class="dt-opt" data-dt-reset="all">${icon.undo}<span>${esc(L.resetAll)}</span></button>` : ''}`;
  }

  // Pages: jump straight to any page (by number, when there are too many to list), and pick how many rows a page has
  function pagesMenu() {
    const sizes = config.pageSizes?.length ? `<div class="dt-menu-rule"></div><p class="dt-menu-heading">${esc(L.rowsPerPage)}</p>
      <div class="dt-seg" role="group" aria-label="${esc(L.rowsPerPage)}">${config.pageSizes.map((n) => `<button type="button" data-dt-page-size="${n}" aria-pressed="${n === pageSize}">${n}</button>`).join('')}</div>` : '';
    const pages = pageCount > 100
      ? `<form class="dt-goto" data-dt-goto-form><input type="number" min="1" max="${pageCount}" value="${page + 1}" aria-label="${esc(L.goToPage)}" data-dt-goto-input /><button type="submit">${esc(L.go)}</button></form>`
      : `<div class="dt-menu-list">${Array.from({ length: pageCount }, (_, i) => `<button type="button" class="dt-opt${i === page ? ' is-on' : ''}" data-dt-goto="${i}" aria-current="${i === page}"><span>${esc(L.pageN(i + 1))}</span>${i === page ? icon.check : ''}</button>`).join('')}</div>`;
    return `<p class="dt-menu-heading">${esc(L.goToPage)}</p>${pages}${sizes}`;
  }

  // Export: everything, what the current filters show, or just the selected rows
  // In server mode the table only has the page on show: it exports that, or (with onExport) asks the app to export the
  // current view or everything on the server
  function exportMenu() {
    const item = (which: string, label: string, n?: number) => `<button type="button" class="dt-opt" data-dt-export="${which}">${icon.export}<span>${label}</span>${n === undefined ? '' : `<span class="dt-opt-note">${n}</span>`}</button>`;
    const n = selectedRows().length;
    const chosen = n ? item('selected', esc(L.selectedRows), n) : '';
    if (source) {
      return `<p class="dt-menu-heading">${esc(L.exportAsCsv)}</p>
        ${chosen}${pageRows().length && !failed ? item('page', esc(L.currentPage), pageRows().length) : ''}${config.onExport ? `${item('view', esc(L.currentView), total)}${item('all', esc(L.allRows(plural)))}` : ''}`;
    }
    return `<p class="dt-menu-heading">${esc(L.exportAsCsv)}</p>
      ${chosen}${item('view', esc(L.currentView), results().length)}${item('all', esc(L.allRows(plural)), live.length)}`;
  }

  // The CSV: the columns on show, in their order, with dates in ISO 8601 and values as stored
  function toCsv(out: Row[]) {
    const cols = visible();
    // Quoted when it has a quote, comma, semicolon (the separator in some locales), tab or line break
    const field = (v: Value) => (/[",;\t\n\r]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    const line = (vals: Value[]) => vals.map(field).join(',');
    // Text a spreadsheet would run as a formula gets a ' in front: anything starting with =, +, -, @, a tab or a
    // carriage return, unless the whole text is a plain number ('-5', '+1.5e3'). That includes phone numbers
    // ('+1-555-123-4567' would be worked out) and ISO dates with a long or negative year ('+020000-01-01')
    const inert = (s: string) =>
      /^[=+\-@\t\r]/.test(s) && !/^[+-]?(\d+([.,]\d+)*|\.\d+)([eE][+-]?\d+)?$/.test(s) ? `'${s}` : s;
    // A value as stored: a number as it is, Dates as ISO (lists joined), anything that can't be read as ''
    const stored = (v: unknown): string | number => {
      try {
        if (v === null || v === undefined) return '';
        if (typeof v === 'number') return Number.isFinite(v) ? v : '';
        // A list inside a list is spread out (one level), and in a list too, NaN and infinite numbers are empty
        const list = Array.isArray(v) ? (v as unknown[]).flatMap((x) => (Array.isArray(x) ? x : [x])).map((x) => (typeof x === 'number' && !Number.isFinite(x) ? '' : x)) : v;
        return inert(textOfValue(list, '; '));
      } catch { return ''; }
    };
    const value = (c: Column, r: Row): string | number => {
      // The app's exportValue first, written as given (a number as it is, a Date in ISO, a list joined); if it
      // throws, the column's value as usual (and the console says so, once)
      if (c.exportValue) {
        const failed = {};
        const x = guard(`the exportValue hook for column "${c.key}"`, () => c.exportValue!(r) as unknown, failed, "using the column's value");
        if (x !== failed) return stored(x);
      }
      const v = read(r, c.key);
      // Dates in ISO 8601 (UTC), whatever their dateFormat: YYYY-MM-DD at midnight, else in full, as
      // 2025-03-01T09:30:00.000Z (Dates in other columns are written the same way)
      let t = NaN;
      try { t = isDateCol(c.key) ? dateAt(v, c.key) : NaN; } catch { /* not a date */ }
      if (Number.isFinite(t)) return inert(isoText(t));
      return stored(v);
    };
    return [line(cols.map((c) => inert(String(c.label)))), ...out.map((r) => line(cols.map((c) => value(c, r))))].join('\r\n');
  }
  function exportRows(which: ExportRequest['which']) {
    const request: ExportRequest = { which, columns: visible().map((c) => c.key) };
    if (source && (which === 'view' || which === 'all')) {
      if (!config.onExport) return;
      const { page: _p, pageSize: _s, ...q } = queryOf();
      request.query = which === 'all' ? { ...q, search: '', filters: {}, dates: null } : q;
      config.onExport('', [], request);
      say(L.exportStarted);
      return;
    }
    // The selected rows: all of them (whatever the filters show), in the table's order
    const out = which === 'selected' ? (source ? selectedRows() : sortedEntries().filter((e) => isPicked(e.row)).map((e) => e.row))
      : which === 'page' ? pageRows()
      : which === 'view' ? results().slice() : live.slice();
    const csv = toCsv(out);
    if (config.onExport) config.onExport(csv, out, request);
    else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      a.download = `${plural.replace(/[^\p{L}\p{N}]+/gu, '-')}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
    say(L.exported(many(out.length)));
  }

  // Which menu is open, so it can be redrawn in place after a change
  type Menu =
    | { kind: 'filters'; q: string }
    | { kind: 'sub'; key: string; chip: boolean; q?: string; fromColumn?: boolean }
    | { kind: 'dates'; chip: boolean; fromColumn?: boolean }
    | { kind: 'column'; key: string }
    | { kind: 'view' }
    | { kind: 'freeze' }
    | { kind: 'sort' }
    | { kind: 'row'; id: string }
    | { kind: 'choices'; action: string; ids: string[]; fromRow?: string }
    | { kind: 'export' }
    | { kind: 'pages' }
    | { kind: 'reset' }
    | { kind: 'viewopts' };
  let current: Menu | null = null;
  const actionById = (id: string) => actionDefs.find((a) => a.id === id)!;

  let drawn = '';   // which menu was last drawn, so redrawing the same one can keep its lists' scroll positions
  // What a menu is about must still be there when it's drawn: its row (on the page, not taken away), its column, its
  // filter, its action and some rows for it. Gives the menu (with any rows that went dropped), or null to close it
  function stillThere(c: Menu): Menu | null {
    switch (c.kind) {
      case 'row': return onShow(c.id) ? c : null;
      case 'choices': {
        if (!actionDefs.some((a) => a.id === c.action)) return null;
        if (c.fromRow !== undefined) return onShow(c.fromRow) ? c : null;
        const ids = c.ids.filter((k) => !gone.has(k) && (selected.has(k) || byKey.has(k)));
        return ids.length ? { ...c, ids } : null;
      }
      case 'column': return visible().some((col) => col.key === c.key) ? c : null;
      case 'sub': return filterable(c.key) ? c : null;
      case 'dates': return config.date ? c : null;
      default: return c;
    }
  }
  // Closes a menu whose subject has gone. If focus was in it, it goes to the table's search box (the menu's own button
  // has usually gone too), not the page's body
  function closeStale() {
    const inside = menu.contains(document.activeElement);
    closeMenu();
    if (!inside) return;
    // On a phone the search box would pop up the keyboard: the scrolling area takes focus instead, made focusable
    // only until it loses focus
    if (isPhone()) {
      scroll.tabIndex = -1;
      scroll.addEventListener('blur', () => scroll.removeAttribute('tabindex'), { once: true });
      scroll.focus({ preventScroll: true });
    }
    else searchInput.focus({ preventScroll: true });
  }
  // Every redraw of a menu comes through here, so a menu whose subject has gone closes instead
  function draw() {
    if (!current) return;
    const ok = stillThere(current);
    if (!ok) { closeStale(); return; }
    const c = (current = ok);
    const which = c.kind + ('key' in c ? `:${c.key}` : '');
    const scrolled = which === drawn && !menu.hidden ? [...menu.querySelectorAll<HTMLElement>('.dt-menu-list')].map((l) => l.scrollTop) : [];
    drawn = which;
    // Which row the menu is for, if any: said on the menu, so a test (or the app's own styles) can tell
    const forRow = c.kind === 'row' ? c.id : c.kind === 'choices' ? c.fromRow : undefined;
    if (forRow !== undefined) menu.dataset.dtFor = forRow; else delete menu.dataset.dtFor;
    menu.innerHTML =
      c.kind === 'filters' ? filtersRoot(c.q)
      : c.kind === 'sub' ? filterSub(c.key, c.chip, c.q)
      : c.kind === 'dates' ? dateSub(c.chip, c.fromColumn)
      : c.kind === 'view' ? viewMenu()
      : c.kind === 'freeze' ? freezeMenu()
      : c.kind === 'sort' ? sortMenu()
      : c.kind === 'column' ? columnMenu(c.key)
      : c.kind === 'row' ? rowMenu(c.id)
      : c.kind === 'choices' ? choicesMenu(actionById(c.action), c.fromRow)
      : c.kind === 'export' ? exportMenu()
      : c.kind === 'pages' ? pagesMenu()
      : c.kind === 'reset' ? resetMenu()
      : viewOptions();
    // Ticking a value redraws the menu; keep each list where it was rather than jumping back to the top
    menu.querySelectorAll<HTMLElement>('.dt-menu-list').forEach((l, i) => { if (scrolled[i]) l.scrollTop = scrolled[i]; });
    if (opener) place(opener);
  }
  function open(anchor: HTMLElement, next: Menu, keyboard = false) {
    if (opener === anchor && !menu.hidden) { closeMenu(); return; }
    for (const [k, v] of fetched) if (v === 'failed') fetched.delete(k);
    // Nothing to open for a row (or column, or filter) that has gone
    const ok = stillThere(next);
    if (!ok) { closeMenu(); return; }
    current = ok;
    openMenu(anchor);
    draw();
    if (next.kind === 'filters' || next.kind === 'sub') focusSearch();
    else if (keyboard) focusable()[0]?.focus();
  }
  // Put the cursor in a menu's search box on desktop only: on a phone it would pop up the keyboard and shift the page
  function focusSearch() {
    if (isPhone()) return;
    menu.querySelector<HTMLInputElement>('[data-dt-filter-search], [data-dt-sub-search], [data-dt-text]')?.focus();
  }
  // After a change re-renders the page, point the open menu back at its (new) anchor
  function reanchor(selector: string) {
    const a = root.querySelector<HTMLElement>(selector);
    if (!a || !current) { closeMenu(); return; }
    opener = a;
    a.setAttribute('aria-expanded', 'true');
    draw();
  }

  const focusable = () => [...menu.querySelectorAll<HTMLElement>('button:not(:disabled), input')];
  const change = (fn: () => void) => { fn(); page = 0; render(); draw(); };
  const clearFilters = () => {
    state.dates = { preset: '', from: '', to: '' };
    state.filters = {};
  };
  const switchTo = (next: State) => {
    naming = false;
    state = copy(next);
    searchInput.value = state.search;
    page = 0;
    closeMenu();
    render();
  };

  root.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const hit = (s: string) => t.closest<HTMLElement>(s);
    const keyboard = (e as MouseEvent).detail === 0;
    let el: HTMLElement | null;

    // Search boxes
    if ((el = hit('[data-dt-search-x]'))) {
      // Clear a search box: empty it and let the input handler update the table or menu
      const input = el.parentElement!.querySelector<HTMLInputElement>('input')!;
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      if (!isPhone()) input.focus();
      e.preventDefault();

    // The bar's menus
    } else if ((el = hit('[data-dt-open]'))) {
      const kind = el.dataset.dtOpen;
      open(el, kind === 'filters' ? { kind: 'filters', q: '' } : kind === 'export' ? { kind: 'export' } : { kind: 'view' }, keyboard);

    // Filters
    } else if ((el = hit('[data-dt-cat]'))) {
      const key = el.dataset.dtCat!;
      current = key === dateKey ? { kind: 'dates', chip: false } : { kind: 'sub', key, chip: false };
      draw();
      if (keyboard) focusable()[1]?.focus();
      else if (current.kind === 'sub') focusSearch();
    } else if (hit('[data-dt-back]')) {
      current = current?.kind === 'choices' && current.fromRow !== undefined ? { kind: 'row', id: current.fromRow }
        : current?.kind === 'freeze' || current?.kind === 'sort' ? { kind: 'view' }
        : current?.kind === 'sub' && current.fromColumn ? { kind: 'column', key: current.key }
        : current?.kind === 'dates' && current.fromColumn ? { kind: 'column', key: dateKey }
        : { kind: 'filters', q: '' };
      draw();
    } else if ((el = hit('[data-dt-toggle]'))) {
      const key = el.dataset.dtToggle!;
      const v = el.dataset.value!;
      change(() => {
        const c = condOf(key);
        const op = c.op === 'not' ? 'not' : 'is';
        state.filters[key] = { op, text: '', values: c.values.includes(v) ? c.values.filter((x) => x !== v) : [...c.values, v] };
      });
      if (current?.kind === 'sub' && current.chip) reanchor(`[data-dt-chip="${CSS.escape(key)}"]`);
    } else if ((el = hit('[data-dt-preset]'))) {
      const id = el.dataset.dtPreset!;
      change(() => { state.dates = { preset: state.dates.preset === id ? '' : id, from: '', to: '' }; });
      if (current?.kind === 'dates' && current.chip) reanchor(`[data-dt-chip="${CSS.escape(dateKey)}"]`);
    } else if ((el = hit('[data-dt-chip]'))) {
      const key = el.dataset.dtChip!;
      open(el, key === dateKey ? { kind: 'dates', chip: true } : { kind: 'sub', key, chip: true }, keyboard);
    } else if ((el = hit('[data-dt-unfilter]'))) {
      const key = el.dataset.dtUnfilter!;
      const inMenu = menu.contains(el);
      change(() => {
        if (key === dateKey && config.date) state.dates = { preset: '', from: '', to: '' };
        else delete state.filters[key];
      });
      if (inMenu || current?.kind === 'sub' || current?.kind === 'dates') closeMenu();
    } else if (hit('[data-dt-remove-filters]')) {
      // Every filter, but not the search: that has its own clear button
      change(clearFilters);
      closeMenu();
    } else if (hit('[data-dt-clear]')) {
      change(() => { state.search = ''; searchInput.value = ''; clearFilters(); });
      closeMenu();
    } else if (hit('[data-dt-retry]')) {
      // Server mode, after the source failed: ask again
      failed = false;
      load(true);
      render();

    // Sorting by a header: one way, the other way, then back to the view's own sort.
    // Shift-click adds the column as another sort level instead (and flips, then removes, one already there)
    } else if ((el = hit('[data-dt-sort]'))) {
      const key = el.dataset.dtSort!;
      const base = views[activeView].state.sort;
      const firstDir = base[0]?.key === key ? base[0].dir : 1;
      const at = state.sort.findIndex((x) => x.key === key);
      change(() => {
        if ((e as MouseEvent).shiftKey) {
          if (at < 0) state.sort = [...state.sort, { key, dir: 1 }];
          else if (state.sort[at].dir === 1) state.sort[at].dir = -1;
          else if (state.sort.length > 1) state.sort.splice(at, 1);
          else state.sort[at].dir = 1;
        } else {
          const only = state.sort.length === 1 && at === 0;
          state.sort = !only ? [{ key, dir: firstDir }]
            : state.sort[0].dir === firstDir ? [{ key, dir: (-firstDir) as 1 | -1 }]
            : copy(base);
        }
      });

    // Reset sort and columns, from the header's corner
    } else if ((el = hit('[data-dt-reset-menu]'))) {
      open(el, { kind: 'reset' }, keyboard);
    } else if ((el = hit('[data-dt-reset]'))) {
      const id = el.dataset.dtReset!;
      const saved = views[activeView].state;
      closeMenu();
      change(() => {
        for (const p of parts) if (id === 'all' || id === p.id) (state as Record<string, unknown>)[p.id] = copy(saved[p.id]);
      });

    // A column's menu
    } else if ((el = hit('[data-dt-col-menu]'))) {
      open(el, { kind: 'column', key: el.dataset.dtColMenu! }, keyboard);
    } else if ((el = hit('[data-dt-col-sort]')) && current?.kind === 'column') {
      const { key } = current;
      change(() => { state.sort = [{ key, dir: Number(el!.dataset.dtColSort) as 1 | -1 }]; });
      reanchor(`[data-dt-col-menu="${CSS.escape(key)}"]`);
    } else if (hit('[data-dt-col-sort-add]') && current?.kind === 'column') {
      const { key } = current;
      change(() => { state.sort = [...state.sort, { key, dir: 1 }]; });
      reanchor(`[data-dt-col-menu="${CSS.escape(key)}"]`);
    } else if (hit('[data-dt-col-sort-remove]') && current?.kind === 'column') {
      const { key } = current;
      change(() => { state.sort = state.sort.filter((x) => x.key !== key); });
      reanchor(`[data-dt-col-menu="${CSS.escape(key)}"]`);
    } else if (hit('[data-dt-col-filter]') && current?.kind === 'column') {
      const { key } = current;
      current = key === dateKey && config.date ? { kind: 'dates', chip: false, fromColumn: true } : { kind: 'sub', key, chip: false, fromColumn: true };
      draw();
      if (current.kind === 'sub') focusSearch();
    } else if ((el = hit('[data-dt-col-move]')) && current?.kind === 'column') {
      // Swap with the next shown column in the same group (frozen or not)
      const { key } = current;
      const group = groupOf(key);
      const other = group[group.indexOf(key) + Number(el.dataset.dtColMove)];
      if (other) {
        change(() => {
          const list = state.frozen.includes(key) ? state.frozen : state.order;
          const a = list.indexOf(key), b = list.indexOf(other);
          [list[a], list[b]] = [list[b], list[a]];
        });
        reanchor(`[data-dt-col-menu="${CSS.escape(key)}"]`);
      }
    } else if (hit('[data-dt-col-freeze]') && current?.kind === 'column') {
      // Freezing moves the column somewhere else entirely, so close the menu rather than have it jump after it
      const { key } = current;
      closeMenu();
      change(() => { state.frozen = state.frozen.includes(key) ? state.frozen.filter((k) => k !== key) : [...state.frozen, key]; });
    } else if (hit('[data-dt-col-width]') && current?.kind === 'column') {
      const { key } = current;
      change(() => { delete state.widths[key]; });
      reanchor(`[data-dt-col-menu="${CSS.escape(key)}"]`);
    } else if (hit('[data-dt-col-hide]') && current?.kind === 'column') {
      const { key } = current;
      closeMenu();
      change(() => { state.hidden = [...state.hidden, key]; });

    // View
    } else if ((el = hit('[data-dt-col]'))) {
      const key = el.dataset.dtCol!;
      change(() => { state.hidden = state.hidden.includes(key) ? state.hidden.filter((k) => k !== key) : [...state.hidden, key]; });
    } else if ((el = hit('[data-dt-layout]'))) {
      change(() => { state.layout = el!.dataset.dtLayout as State['layout']; });
    } else if ((el = hit('[data-dt-density]'))) {
      change(() => { state.density = el!.dataset.dtDensity as State['density']; });
    } else if (hit('[data-dt-freeze-menu]')) {
      current = { kind: 'freeze' };
      draw();
    } else if (hit('[data-dt-sort-menu]')) {
      current = { kind: 'sort' };
      draw();
    } else if ((el = hit('[data-dt-sort-flip]'))) {
      const i = Number(el.dataset.dtSortFlip);
      change(() => { state.sort[i].dir = (-state.sort[i].dir) as 1 | -1; });
    } else if ((el = hit('[data-dt-sort-remove]'))) {
      const i = Number(el.dataset.dtSortRemove);
      change(() => { state.sort.splice(i, 1); });
    } else if ((el = hit('[data-dt-sort-add]'))) {
      const key = el.dataset.dtSortAdd!;
      change(() => { state.sort = [...state.sort, { key, dir: 1 }]; });
    } else if ((el = hit('[data-dt-freeze]'))) {
      const key = el.dataset.dtFreeze!;
      change(() => { state.frozen = state.frozen.includes(key) ? state.frozen.filter((k) => k !== key) : [...state.frozen, key]; });

    // Paging
    } else if ((el = hit('[data-dt-page-label]'))) {
      open(el, { kind: 'pages' }, keyboard);
    } else if ((el = hit('[data-dt-goto]'))) {
      page = Number(el.dataset.dtGoto);
      closeMenu();
      render();
      scroll.scrollTop = 0;
    } else if ((el = hit('[data-dt-page-size]'))) {
      // Keep the first row on show in view when the page size changes
      const first = page * pageSize;
      pageSize = Number(el.dataset.dtPageSize);
      page = Math.floor(first / pageSize);
      render();
      draw();
      scroll.scrollTop = 0;
    } else if ((el = hit('[data-dt-page]'))) {
      page += el.dataset.dtPage === 'next' ? 1 : -1;
      render();
      scroll.scrollTop = 0;

    // Actions, from a row's menu or the selection bar
    } else if ((el = hit('[data-dt-row]'))) {
      open(el, { kind: 'row', id: el.dataset.dtRow! }, keyboard);
    } else if ((el = hit('[data-dt-do]')) && current?.kind === 'row') {
      const a = actionById(el.dataset.dtDo!);
      if (a.options) { current = { kind: 'choices', action: a.id, ids: [current.id], fromRow: current.id }; draw(); }
      else act(a, [current.id]);
    } else if ((el = hit('[data-dt-bulk-do]'))) {
      const a = actionById(el.dataset.dtBulkDo!);
      if (busy) return;
      if (a.options) open(el, { kind: 'choices', action: a.id, ids: [...selected.keys()] }, keyboard);
      else act(a, [...selected.keys()]);
    } else if ((el = hit('[data-dt-choose]')) && current?.kind === 'choices') {
      act(actionById(current.action), current.ids, el.dataset.dtChoose);
    } else if ((el = hit('[data-dt-export]'))) {
      exportRows(el.dataset.dtExport as ExportRequest['which']);
      closeMenu();

    // Selection
    } else if (hit('[data-dt-select-page]')) {
      // Cards have no header checkbox, so the selection bar offers it: everything on this page
      shownIds.forEach(pick);
      render();
    } else if (hit('[data-dt-deselect]')) {
      clearSel();
      render();

    // Saved views
    } else if ((el = hit('[data-dt-view]')) && Number(el.dataset.dtView) === activeView) {
      // The view you're on: a menu to save or discard changes, rename or delete it
      if (viewOptions()) open(el, { kind: 'viewopts' }, keyboard);
    } else if (hit('[data-dt-view-save]')) {
      views[activeView].state = copy(state);
      say(L.saved(views[activeView].name));
      closeMenu();
      render();
    } else if (hit('[data-dt-view-discard]')) {
      switchTo(views[activeView].state);
    } else if (hit('[data-dt-view-rename]')) {
      closeMenu();
      naming = activeView;
      render();
    } else if (hit('[data-dt-view-delete]')) {
      const gone = views.splice(activeView, 1)[0];
      activeView = 0;
      say(L.deleted(gone.name));
      switchTo(views[0].state);
    } else if ((el = hit('[data-dt-view]'))) {
      activeView = Number(el.dataset.dtView);
      switchTo(views[activeView].state);
    } else if (hit('[data-dt-add-view]')) {
      naming = 'new';
      render();

    // A click anywhere else on a row or card, for the app to open it
    } else if (config.onRowClick && !hit('a, button, input, select, textarea, label, [data-dt-resize]') && (el = hit('[data-dt-body] tr, [data-dt-list] li'))) {
      const r = byKey.get(el.querySelector<HTMLElement>('[data-dt-select]')?.dataset.dtSelect ?? '');
      if (r && !isGone(r)) config.onRowClick(r, e as MouseEvent);
    }
  }, { signal });
  root.toggleAttribute('data-row-click', !!config.onRowClick);

  // Selecting rows: one at a time, or everything on the page
  root.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    // A filter's condition: is, is not, contains, doesn't contain
    if (t.matches('[data-dt-op]')) {
      const key = t.dataset.dtOp!;
      const c = condOf(key);
      change(() => { state.filters[key] = { ...c, op: t.value as Op }; });
      if (current?.kind === 'sub' && current.chip) reanchor(`[data-dt-chip="${CSS.escape(key)}"]`);
      focusSearch();
      return;
    }
    if (t.matches('[data-dt-select]')) {
      const id = t.dataset.dtSelect!;
      if (t.checked) pick(id); else unselect(id);
      render();
    } else if (t.matches('[data-dt-select-all]')) {
      shownIds.forEach((id) => (t.checked ? pick(id) : unselect(id)));
      render();
    }
  }, { signal });

  root.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    if (form.matches('[data-dt-goto-form]')) {
      const n = Number(form.querySelector<HTMLInputElement>('[data-dt-goto-input]')!.value);
      if (n >= 1 && n <= pageCount) { page = Math.round(n) - 1; closeMenu(); render(); scroll.scrollTop = 0; }
      return;
    }
    if (form.matches('[data-dt-dates]')) {
      const data = new FormData(form);
      const from = String(data.get('from') || ''), to = String(data.get('to') || '');
      if (!from && !to) return;
      const [a, b] = from && to && from > to ? [to, from] : [from, to];
      change(() => { state.dates = { preset: 'custom', from: a, to: b }; });
      closeMenu();
      return;
    }
    const name = root.querySelector<HTMLInputElement>('[data-dt-view-name]')?.value.trim();
    const was = naming;
    naming = false;
    if (name && was === 'new') {
      views.push({ name, state: copy(state) });
      activeView = views.length - 1;
    } else if (name && typeof was === 'number') {
      views[was].name = name;
    }
    render();
  }, { signal });

  root.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    // Searching waits for a pause in the typing (searchDelay), so a big table doesn't redraw on every key
    if (t === searchInput) {
      clearTimeout(searchTimer);
      const go = () => { state.search = t.value; page = 0; render(); };
      if (searchDelay > 0 && t.value) searchTimer = window.setTimeout(go, searchDelay);
      else go();
    }
    if (t.matches('.dt-dates input')) t.toggleAttribute('data-empty', !t.value);
    // Menu searches redraw just their list, so the box keeps focus
    const swap = (selector: string, html: string) => {
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      menu.querySelector(selector)!.replaceWith(tmp.querySelector(selector)!);
    };
    if (t.matches('[data-dt-filter-search]') && current?.kind === 'filters') {
      current.q = t.value;
      swap('[data-dt-filter-list]', filtersRoot(t.value));
    }
    if (t.matches('[data-dt-sub-search]') && current?.kind === 'sub') {
      current.q = t.value;
      swap('[data-dt-sub-list]', subList(filterDefs.find((d) => d.key === (current as { key: string }).key)!, t.value));
    }
    // "Contains" text filters the table as you type; the menu stays as it is so the box keeps focus
    if (t.matches('[data-dt-text]')) {
      const key = t.dataset.dtText!;
      const c = condOf(key);
      state.filters[key] = { ...c, text: t.value };
      page = 0;
      render();
      if (opener && !menu.hidden) place(opener);
    }
  }, { signal });

  // Resizing: drag a header's right edge; double-click it to go back to the automatic width
  root.addEventListener('pointerdown', (e) => {
    const handle = (e.target as HTMLElement).closest<HTMLElement>('[data-dt-resize]');
    if (!handle) return;
    e.preventDefault();
    const key = handle.dataset.dtResize!;
    const th = handle.closest('th')!;
    const index = th.cellIndex;
    const startX = e.clientX, startW = th.offsetWidth;
    let w = startW;
    handle.setPointerCapture(e.pointerId);
    root.classList.add('is-resizing');
    const size = (el: HTMLElement) => { el.style.width = el.style.minWidth = el.style.maxWidth = `${w}px`; el.classList.add('dt-sized'); };
    const move = (ev: PointerEvent) => {
      w = Math.max(56, Math.round(startW + ev.clientX - startX));
      root.querySelectorAll<HTMLTableRowElement>('.dt-table tr').forEach((tr) => { const td = tr.children[index] as HTMLElement | undefined; if (td) size(td); });
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      root.classList.remove('is-resizing');
      if (w !== startW) { state.widths[key] = w; render(); }
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end, { once: true });
    handle.addEventListener('pointercancel', end, { once: true });
  }, { signal });
  root.addEventListener('dblclick', (e) => {
    const handle = (e.target as HTMLElement).closest<HTMLElement>('[data-dt-resize]');
    if (!handle) return;
    delete state.widths[handle.dataset.dtResize!];
    render();
  }, { signal });

  // Arrow keys move through a menu's items
  menu.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    if ((e.target as HTMLElement).matches('input[type="date"]')) return;
    const items = focusable();
    const i = items.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    items[e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length]?.focus();
  }, { signal });

  // Tapping outside closes a menu (or cancels naming a view), but only a tap: a press that moves, like scrolling
  // the page or the table, leaves it open. (On phones, tapping Save doesn't focus it, so this can't use focus.)
  let press: { x: number; y: number; target: Node } | null = null;
  document.addEventListener('pointerdown', (e) => { press = { x: e.clientX, y: e.clientY, target: e.target as Node }; }, { signal });
  document.addEventListener('pointercancel', () => { press = null; }, { signal });
  document.addEventListener('pointerup', (e) => {
    const p = press;
    press = null;
    if (!p || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) return;
    const form = root.querySelector('[data-dt-view-form]');
    if (naming !== false && form && !form.contains(p.target)) { naming = false; render(); }
    if (!menu.hidden && !menu.contains(p.target) && !(opener && opener.contains(p.target))) closeMenu();
  }, { signal });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    // Browsers empty a search box on Escape; in a menu, Escape should only close it, keeping a "contains" filter's text
    if (menu.contains(e.target as Node) && (e.target as HTMLElement).matches('input[type="search"]')) e.preventDefault();
    if (!menu.hidden) { const o = opener; closeMenu(); o?.focus(); }
    else if (naming !== false) { naming = false; render(); }
  }, { signal });
  // Scrolling the table keeps an open menu attached to whatever opened it
  scroll.addEventListener('scroll', () => { if (!menu.hidden && opener && scroll.contains(opener)) place(opener); }, { passive: true, signal });
  const resized = () => {
    // Crossing the narrow width switches an automatic layout between rows and cards
    if (layoutNow() !== shownLayout) render();
    else if (shownLayout === 'rows') freezeColumns(visible());
    if (!menu.hidden && opener) place(opener);
  };
  window.addEventListener('resize', resized, { signal });
  // The table's own width can change without the window's (a sidebar opening, a narrower column), so watch that too
  let lastWidth = -1;
  const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
    if (root.clientWidth === lastWidth) return;
    lastWidth = root.clientWidth;
    resized();
  }) : null;
  watch?.observe(root);
  signal.addEventListener('abort', () => { watch?.disconnect(); clearTimeout(toastTimer); clearTimeout(searchTimer); loader?.abort(); tidy(); });

  // Telling the app: after each draw, whatever changed since the last time (not on the first draw)
  const publicState = (): TableState => ({ ...copy(state), page, pageSize, view: views[activeView].name });
  const publicViews = (): SavedView[] => views.slice(1).map((v) => ({ name: v.name, state: copy(v.state) }));
  let told: { state: string; selection: string; views: string } | null = null;
  function notify() {
    const now = {
      state: `${stateKey}|${page}|${pageSize}|${views[activeView].name}`,
      // Server mode: rows selected before their page arrived count as a change when they arrive, so the event's rows catch up
      selection: `${[...selected.keys()].join('\u0000')}\u0001${[...unseen].join('\u0000')}`,
      views: views.slice(1).map((v) => `${v.name}\u0000${viewKey(v.state)}`).join('\u0001'),
    };
    const was = told;
    told = now;
    if (!was) return;
    // An error in the app's handler is the app's: it goes to the console, and the table carries on
    const tell = (fn: () => void) => { try { fn(); } catch (err) { console.error(err); } };
    if (now.state !== was.state) tell(() => config.onStateChange?.(publicState()));
    if (now.selection !== was.selection) tell(() => config.onSelectionChange?.(selectedIds(), selectedRows()));
    if (now.views !== was.views) tell(() => config.onViewsChange?.(publicViews()));
  }

  render();

  // The instance: the app's handle on the table
  // Local mode, after the rows change: the selection holds the rows' current objects, and drops rows that have gone
  const repoint = () => {
    for (const k of [...selected.keys()]) { const r = byKey.get(k); if (r) selected.set(k, r); else unselect(k); }
  };

  const destroy = () => stop.abort();
  const instance: TableInstance = Object.assign(destroy, {
    destroy,
    root,
    setRows(next: Row[]) {
      if (source) { load(true); render(); return; }
      rows = next;
      warnedLeftOut = warnedTwice = warnedNoId = warnedNotList = warnedLength = false;
      reindex();   // which keeps the selection of rows that are still there, as their new objects
      render();
    },
    getRows: () => rows,
    getState: publicState,
    setState(input: TableStateInput) {
      clearTimeout(searchTimer);
      if (input.view !== undefined) {
        naming = false;
        const i = views.findIndex((v) => v.name === input.view);
        if (i >= 0) { activeView = i; state = copy(views[i].state); page = 0; }
      }
      state = normalise(input, state);
      searchInput.value = state.search;
      if (input.pageSize !== undefined && input.pageSize > 0) pageSize = Math.round(input.pageSize);
      const filtering = input.search !== undefined || input.filters || input.dates || input.sort;
      if (input.page !== undefined) page = Math.max(0, Math.round(input.page));
      else if (filtering) page = 0;
      closeMenu();
      render();
    },
    getSelection: selectedIds,
    getSelectedRows: selectedRows,
    setSelection(ids: Id[]) {
      clearSel();
      for (const id of ids) {
        let k: string;
        try { k = String(id); } catch { continue; }   // an id that can't be text names no row
        // Rows an action has just taken away can't be selected
        if (gone.has(k)) continue;
        if (byKey.has(k)) pick(k);
        // Server mode: a row not on this page is kept by its id until it shows up
        else if (source) { selected.set(k, { id }); unseen.add(k); }
      }
      render();
    },
    clearSelection() { clearSel(); render(); },
    getViews: publicViews,
    setViews(next: SavedView[]) {
      // Naming or renaming a view stops: the view it was for may have gone or moved
      naming = false;
      const current = views[activeView].name;
      views = [views[0], ...next.map((v) => ({ name: v.name, state: normalise(v.state, fresh()) }))];
      // Stay on the same view if it's still there (by name), else All
      activeView = Math.max(0, views.findIndex((v) => v.name === current));
      render();
    },
    refresh() {
      if (source) load(true);
      else reindex();
      render();
    },
  });
  return instance;
}
