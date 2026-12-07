# nice-tables

One config-driven data table. You describe the rows, the columns, the filters and what can be done to the rows; the table does the rest:

- search across chosen columns
- filters with chips: is, is not, contains and doesn't contain, each editable in place
- date ranges, with presets (today, last 7 days, this month…) or a custom range
- sorting by one column or several (shift-click a header to add a level)
- column menus: sort, filter, move left or right, freeze, reset width, hide
- column resizing (drag a header's edge, double-click it to reset), frozen columns, hidden columns and reordering
- saved views, with unsaved changes marked and a reset for the sort and columns
- selection with bulk actions, and a menu on each row
- CSV export of the selected rows, the current view or everything
- paging, 25 rows at a time (or a choice of page sizes)
- server mode: hand it a function that fetches a page, for data too big to send to the browser
- rows on a wide table, cards on a narrow one (or pick either), in two densities
- keyboard support: every control is a button or field, menus move with the arrow keys and close with Escape, and the folder tabs follow the tab pattern

It's plain TypeScript with no runtime dependencies, plus an optional React wrapper. Light and dark themes are built in, and every colour is a custom property you can map to your own design system.

## Install

```sh
npm i github:missingfoot/nice-tables
```

Once it is published to npm:

```sh
npm i nice-tables
```

Installing from GitHub builds the package as it installs (the `prepare` script).

## Quick start

### Plain JavaScript or TypeScript

```html
<div id="referrals"></div>
```

```ts
import { mountTable, type TableConfig } from 'nice-tables';
import 'nice-tables/style.css';

const config: TableConfig = {
  name: 'Referrals',
  noun: ['referral', 'referrals'],
  title: 'name',
  avatar: 'circle',
  rows: [
    { id: 1, name: 'Grace Patel', status: 'Booked', received: Date.UTC(2026, 10, 27) },
    { id: 2, name: 'Janet Tanaka', status: 'Unassigned', received: Date.UTC(2026, 10, 20) },
  ],
  columns: [
    { key: 'name', label: 'Patient' },
    { key: 'status', label: 'Status', type: 'badge' },
    { key: 'received', label: 'Received', type: 'date' },
  ],
  filters: [{ key: 'status', label: 'Status', options: ['Unassigned', 'Booked'], dots: true }],
  tone: { Unassigned: 'blue', Booked: 'green' },
  search: ['name'],
  sort: { key: 'received', dir: -1 },
  views: [],
  card: { sub: (r) => String(r.status), badges: (r) => [String(r.status)] },
  actions: [{ id: 'archive', label: 'Archive', icon: 'archive', removes: true, done: () => 'archived' }],
};

const unmount = mountTable(document.getElementById('referrals')!, config);
// Later, to take it away again:
unmount();
```

`mountTable(root, config)` builds the table inside `root` and returns its instance (see [Control from the app](#control-from-the-app)). The instance is itself a function that removes the table and stops it listening to the page, as the return value was in 0.1. Several tables can share a page.

If `root` already holds the table's markup (it contains `[data-dt-search]`), that markup is filled in as it is and left in place on unmount. `tableMarkup()` returns that markup as a string, for rendering it on the server; put it inside an element with class `dt` and pass that element to `mountTable`.

### React

```tsx
import { useMemo } from 'react';
import { DataTable, DataTableTabs } from 'nice-tables/react';
import 'nice-tables/style.css';

export function Referrals() {
  const config = useMemo(() => makeReferrals(), []);
  return <DataTable config={config} />;
}
```

The components mount the table after render and remove it on unmount. `<DataTable>` takes the events as props (`onStateChange`, `onSelectionChange`, `onViewsChange`, `onRowClick`; new functions on each render are fine), a `rows` prop whose changes go in with `setRows`, and a ref that is the table's instance:

```tsx
const table = useRef<TableInstance>(null);

<button onClick={() => table.current?.setState({ sort: { key: 'name', dir: 1 } })}>Sort by name</button>
<DataTable ref={table} config={config} rows={rows} onSelectionChange={(ids) => setPicked(ids)} />
```

`<DataTableTabs>`'s ref is the tabs' instance. The table keeps its own state, so a new `config` object starts it afresh: make it once (with `useMemo`, or outside the component) rather than on every render. Both take `className` and `style` for their wrapping `div`. React and React DOM 18 or later are needed; they're optional peer dependencies.

In React, a column's `render` and the card's hooks may also return React elements:

```tsx
const config = useMemo(() => ({
  ...projects,
  columns: projects.columns.map((c) => (c.key === 'score' ? { ...c, render: (v) => <Score value={Number(v)} /> } : c)),
}), []);
```

Each element gets a React root of its own in its cell, unmounted when the cell is drawn again (on sorting, filtering, paging or selecting) or the table goes. That's one root per cell on the page, made again on every redraw: fine for a page of 25 rows and a column or two, but strings (or `html`) are much cheaper for large pages or many custom columns. Elements render a moment after the table, as React roots do; context from the component around the table doesn't reach them.

## Control from the app

`mountTable` returns an instance for reading and changing the table from your own code:

| Method | What it does |
| --- | --- |
| `setRows(rows)` | Replaces the rows, keeping the search, filters, sort and page, and the selection of rows that are still there. |
| `getRows()` | The rows the table has (with any changes actions made). |
| `getState()` | The table as it stands: a `TableState`. |
| `setState(partial)` | Changes any part of the state, as if the visitor had. Filters on keys that are neither a column nor one of `filters`, and conditions it doesn't know, are left out. |
| `getSelection()` | The selected rows' ids, in the order they were picked. |
| `getSelectedRows()` | The selected rows. |
| `setSelection(ids)` | Selects these rows. Ids of rows the table doesn't have are ignored, except in server mode, where they stay selected until their page arrives (`getSelection` includes them, `getSelectedRows` doesn't yet). |
| `clearSelection()` | Selects nothing. |
| `getViews()` | The saved views after All, as `SavedView`s. |
| `setViews(views)` | Replaces them. The table stays on the same view if it's still there, else goes to All. |
| `refresh()` | Draws the table again. Call it after changing rows in place, outside an action: the table keeps each row's search text and sort order until it's told the rows changed. |
| `destroy()` | Removes the table. Calling the instance does the same. |
| `root` | The table's element (class `dt`). |

`TableState` has `search`; `filters`, a column's condition by key: `{ op: 'is' | 'not' | 'has' | 'lacks', values, text }`; `dates`, `{ preset, from, to }` where `preset` is `'today'`, `'7d'`, `'30d'`, `'month'`, `'lastmonth'` or `'custom'` (with `from` and `to` as YYYY-MM-DD); `sort`, the sort levels; `hidden`, `order`, `widths` and `frozen` for the columns; `density`; `layout`; `page` (from 0) and `pageSize`; and `view`, the name of the view it's on.

`setState` takes any part of that. A filter can be a list of values, short for "is any of", and `sort` one level or several. Setting `view` switches to that view first, so `{ view: 'Urgent', page: 2 }` opens the Urgent view on its third page. Changing the search, filters, dates or sort goes back to the first page unless `page` says otherwise.

```ts
const table = mountTable(el, {
  ...config,
  initialViews: JSON.parse(localStorage.getItem('views') ?? 'null') ?? undefined,
  onViewsChange: (views) => localStorage.setItem('views', JSON.stringify(views)),
  onStateChange: (state) => history.replaceState(null, '', `?q=${encodeURIComponent(state.search)}`),
  onSelectionChange: (ids) => (selectedCount.textContent = String(ids.length)),
  onRowClick: (row) => openReferral(row.id),
});

table.setState({ filters: { urgency: ['Critical', 'High'] }, sort: { key: 'received', dir: 1 } });
table.setSelection([1, 2, 3]);
```

The events come after the table has redrawn, only when something they report has changed, and not for the first draw. They fire for changes made with the methods too. An error thrown in a handler goes to the console, and the table carries on. `onRowClick` is for the mouse: give each row a link or an action as well, so keyboard users can open it.

Saved views (`SavedView`, `{ name, state }`) hold everything in the state but the page. `onViewsChange` hands you all of them after All whenever one is added, saved, renamed or deleted; pass them back as `initialViews` and they replace the `views` presets (which are where a table with nothing kept starts). A kept view's state can be partial: what's missing comes from the table's defaults, and columns that no longer exist are dropped.

## Folder tabs

Several datasets in one table, switched with folder tabs on top. The selected tab joins the table below it.

```ts
import { mountTableTabs } from 'nice-tables';

const unmount = mountTableTabs(document.getElementById('data')!, {
  label: 'Data in the table below',
  tabs: [
    { name: 'Referrals', count: 64, load: () => import('./referrals').then((m) => m.default()) },
    { name: 'Tasks', load: async () => (await fetch('/tasks.json')).json() },
    ordersConfig,
  ],
});
```

Each tab is either:

- a `TableTab`: `{ name, count?, load }`. `load` returns a `TableConfig` or a promise of one, and is called when the tab is picked, so data loads lazily. Without `count`, the tab's number appears once its data has loaded.
- a `TableConfig` on its own: the tab is named by the config's `name` (or its plural noun, capitalised) and counted by its rows, so the whole tab is defined in one place.

Options: `label` (what the tabs are, for screen readers; default "Data in the table below"), `tabs`, and `selected` (the index of the tab to start on; default 0).

`mountTableTabs` returns an instance too, itself a function that removes the tabs, with `select(index)`, `selected()` and `table()` (the table on show, once loaded).

Picking a tab starts its table afresh on new markup, as `load` is called again. The tabs use `role="tablist"`, `role="tab"` and `role="tabpanel"` with a roving tabindex: Tab reaches the selected tab, the left and right arrow keys move between tabs (wrapping round), and Home and End go to the first and last.

In React: `<DataTableTabs tabs={tabs} label="…" selected={0} />`, with `tabs` made once like a config.

## TableConfig

```ts
type Value = string | number | boolean | null | undefined | string[];
type Id = string | number;
type Row = { id: Id } & Record<string, Value>;
```

Each row needs a unique `id`, a string or a number: see [Rows](#rows) for the rules.

| Key | Type | What it does |
| --- | --- | --- |
| `name` | `string` | What the data is called, like "Referrals". Names the table for screen readers, and its tab when the config is given as a tab. Optional. |
| `noun` | `[string, string]` | One and many, like `['referral', 'referrals']`. Used in the search label, counts, messages and the file name of an export. |
| `title` | `string` | The main column's key. It holds the checkbox and avatar, is always shown, starts frozen, and names the row. |
| `avatar` | `AvatarConfig \| 'circle' \| 'square' \| 'cover' \| 'photo' \| 'none'` | The picture or initials beside each row's name. See [Avatars and images](#avatars-and-images). Default `'circle'`. |
| `initials` | `(r: Row) => string` | The letters on an avatar, if not the title's initials (the same as `avatar.initials`). Optional. |
| `image` | `(r: Row) => string \| undefined` | The picture's URL for each row (the same as `avatar.image`). Optional. |
| `layout` | `'auto' \| 'rows' \| 'cards'` | How the table starts: rows, cards, or rows when wide and cards when narrow (under 560px; the default). |
| `rows` | `Row[]` | The data, all of it. Give this or `source`. |
| `source` | `(query: TableQuery) => Promise<TablePage>` | Server mode: fetches one page at a time. Give this or `rows`. See [Server mode](#server-mode). |
| `columns` | `Column[]` | The columns, in order. See below. |
| `filters` | `Filter[]` | Columns with a list of values to pick from. Any column can still be filtered by text. |
| `date` | `{ key, label, today, earliest, unit? }` | The date column, if there is one, filtered with presets or a custom range from `earliest` up to `today` (any time on the current day). `today` and `earliest` are in milliseconds; `unit: 'seconds'` says the column's numbers are seconds, unless the column sets its own `unit`. Its values are dates (see [Dates](#dates)): rows without one are left out while dates are chosen, and sort last. Optional. |
| `tone` | `Record<string, string>` | Badge and dot colours by value: `blue`, `green`, `yellow`, `orange`, `red`, `purple` or `grey` (the default). |
| `rank` | `Record<string, Record<string, number>>` | Sort orders for columns that aren't alphabetical, like urgency: `{ urgency: { Critical: 0, High: 1, Standard: 2 } }`. Optional. |
| `search` | `string[]` | Which columns the search box looks in. |
| `sort` | `Sort` | The starting sort: `{ key, dir: 1 \| -1 }` (1 is ascending). |
| `views` | `ViewPreset[]` | Saved views besides All: `{ name, filters?, sort? }`, where `filters` maps a column to the values it must be (`{ urgency: ['Critical', 'High'] }`) and `sort` is a `Sort` or a list of them. |
| `card` | `{ sub?, badges?, corner?, render? }` | How a card shows a row. See [Cards](#cards). |
| `actions` | `Action[]` | What can be done to rows, from the selection bar and each row's menu. See below. |
| `onExport` | `(csv: string, rows: Row[], request: ExportRequest) => void` | Export hands the CSV here instead of downloading it as a file. In server mode it also lets the app export the whole view on the server. See [Export](#export). Optional. |
| `initialViews` | `SavedView[]` | Saved views to start with, in place of `views`: what `onViewsChange` gave you last time. Optional. |
| `onStateChange` | `(state: TableState) => void` | After any change to the search, filters, sort, columns, layout, page or view. Optional. |
| `onSelectionChange` | `(ids: Id[], rows: Row[]) => void` | After rows are selected or unselected. `ids` are all the selected rows; `rows` the ones the table has (in server mode, ids selected with `setSelection` whose page hasn't loaded yet aren't in `rows`, and the event fires again when they arrive). Optional. |
| `onViewsChange` | `(views: SavedView[]) => void` | After a view is added, saved, renamed or deleted. Optional. |
| `onRowClick` | `(row: Row, event: MouseEvent) => void` | A click on a row or card, anywhere but its checkbox, buttons, links and fields. Optional. |
| `searchDelay` | `number` | How long the search waits after a key is typed before it searches, in milliseconds. Default 120. `0` searches on every key. Emptying the box always applies at once. |
| `pageSize` | `number` | Rows on a page. Default 25. |
| `pageSizes` | `number[]` | Page sizes to choose from in the pages menu (the "Page 1 of 3" button), like `[25, 50, 100]`. Left out, there's no choice. |
| `locale` | `string` | The locale for dates (and the number and currency cells). Default `'en-GB'`. |
| `labels` | `Partial<Labels>` | Any of the table's words, to reword or translate them. See [Words and languages](#words-and-languages). |

### Rows

Each row needs a unique `id`, a string or a number. Ids are compared as strings, so `7` and `"7"` are the same row. Rows that share an id, and rows with no id, get a warning in the console, once each time rows are given (at mount and in `setRows`); a row with no id is still shown, with the id `undefined`. `rows` must be an array: anything else (or an array whose length can't be read) shows an empty table, with a warning. Each row must be an object (not a function). A row that isn't an object, or whose `id` can't be turned into text (an object with no `toString`, a getter that throws), isn't shown, searched, sorted, selected or exported, and the console says how many were left out, once each time rows are given. The table checks each time it indexes the rows (at mount, `setRows`, `refresh()` and after an action), and never copies your list: `getRows()` returns the list you gave, so you can push to it and call `refresh()`. One exception: a `removes` action makes a new list without the rows it took away (rows the table has no key for stay in it), so after one, read the list back with `getRows()` or give your own with `setRows`. A tab's count leaves those rows out. A row's id is read once each time the rows are indexed: change an id in place, then call `refresh()`. In server mode such a row fails the page instead (see [Server mode](#server-mode)).

Dates in rows are timestamps in milliseconds or `Date`s (see [Dates](#dates)).

### Column

| Key | Type | What it does |
| --- | --- | --- |
| `key` | `string` | The row's field. |
| `label` | `string` | The header. |
| `type` | `CellType` | A built-in cell: `'text'` (the default), `'badge'`, `'date'`, `'number'`, `'currency'`, `'rating'`, `'progress'`, `'boolean'`, `'image'`, `'link'` or `'tags'`. See [Cells](#cells). A `'date'` column sorts by date (see [Dates](#dates)), with rows that have none last. |
| `render` | `(value, row, ctx) => string \| Node` | Draws the cell, in place of `type`. A string is trusted HTML; a node is put in the cell. Optional. |
| `empty` | `Value` | A value shown as a dash, like "Unassigned" or an unrated 0. Optional. |
| `format` | `(v: Value, row: Row) => string` | How a text cell shows the value, like "12 h". Text filters match both the stored and the shown value. Optional. |
| `dateFormat` | `DateFormat` | How a date column's dates read: a named format, a locale style, `'relative'` or a pattern (see [Dates](#dates)). The default is "2 Dec". Optional. |
| `unit` | `'ms' \| 'seconds'` | What a number in a date column counts: milliseconds (the default) or seconds since 1970. Optional. |
| `align` | `'left' \| 'center' \| 'right'` | Where the value sits. Numbers and money default to the right. Optional. |
| `width` | `number` | A starting width in pixels. Dragging the header's edge still changes it. Optional. |
| `sortValue` | `(row) => string \| number` | What the column sorts by, if not the value. Rows with nothing to sort by (no value, an empty string or list, NaN or an invalid `Date`) go last, whichever way the sort runs. Numbers (and `Date`s, by their time) sort before text when a column has both, whichever way the sort runs, and text that reads as a number (`'1200'`) sorts among the numbers, and rows that sort the same fall to the next sort, then the newest first or the id. Optional. |
| `searchValue` | `(row) => string` | What the search box finds in this column (if it's in `search`), if not the value. Optional. |
| `filterValue` | `(row) => string \| string[]` | What filters match, if not the value. With several, any of them can match. Optional. |
| `exportValue` | `(row) => string \| number \| Date \| Value[] \| null \| undefined` | What goes in the CSV, if not the value, written as given: a hook's number is written as it is (return a `Date` to get an ISO date), text is guarded and a list joined with `; `; `null`, `undefined`, `NaN` or an infinite number gives an empty field. Optional. |

With these, a column can be worked out from others and still behave like any other column:

```ts
const health = (r: Row) => (r.progress >= 100 ? 'Done' : r.due - today < 14 * day ? 'At risk' : 'On track');

{
  key: 'health', label: 'Health',
  render: (_v, row, ctx) => cells.badge()(health(row), row, ctx),
  sortValue: (row) => ['At risk', 'On track', 'Done'].indexOf(health(row)),
  filterValue: health,
  searchValue: health,
  exportValue: health,
}
```

### Cells

Every column type is drawn by a renderer from `cells`, and a column's own `render` works the same way, so a custom cell is no different from a built-in one. A renderer gets the value, the row and a context, and returns a string of HTML or a DOM node:

```ts
import { cells, html, escape, type CellRenderer } from 'nice-tables';

// A score from 1 to 5 as five numbered steps, filled up to the score
const score: CellRenderer = (v) =>
  html`<span class="score" role="img" aria-label="${`Score ${v} out of 5`}">${
    [1, 2, 3, 4, 5].map((i) => html`<span${i <= Number(v) ? html` class="on"` : ''}>${i}</span>`)
  }</span>`;

columns: [
  { key: 'score', label: 'Score', render: score },
  { key: 'budget', label: 'Budget', render: cells.currency('EUR') },
  { key: 'site', label: 'Site', render: cells.link({ text: (r) => String(r.name), newTab: true }) },
]
```

A string from `render` is trusted HTML: the table puts it in as it is, so escape anything from your data. `html` is a tagged template that escapes every value put into it (lists are joined), and `escape(value)` escapes one value. What `html` and the built-in cells return is already safe, so they nest inside `html` without being escaped twice; it behaves like a string anywhere you use it, though `typeof` says `'object'`.

A node is put in the cell as it is. If a renderer starts something that needs stopping (a listener, a timer, a framework root), it can say how with `ctx.onCleanup(fn)`, which runs when the cell is drawn again or the table is removed.

The context (`CellContext`) has the `column`, `where` (`'row'` or `'card'`), the table's `locale` and `labels`, `tone(value)` for a value's colour, and `onCleanup`.

The built-in cells, each a function that returns a renderer (the column `type` uses them with no options):

| Cell | Shows |
| --- | --- |
| `cells.text()` | The value as text, through the column's `format`. |
| `cells.badge()` | The value on a coloured pill (see `tone`). |
| `cells.date(format?)` | A date (see [Dates](#dates)) in the column's `dateFormat`, or "27 Nov" without one. `format` can be a named format, a locale style, `'relative'`, a pattern or `Intl.DateTimeFormat` options (always UTC). Text that isn't a date is shown as it is. |
| `cells.number(options?)` | A number in the table's locale; `options` are `Intl.NumberFormat` options. |
| `cells.currency(code = 'GBP', options?)` | Money, in whole units unless `options` give `minimumFractionDigits` or `maximumFractionDigits`. |
| `cells.rating({ max = 5 })` | Stars for a number from 0 to `max`. |
| `cells.progress({ max = 100, label = true })` | A bar filled to the value, with the percentage beside it. |
| `cells.boolean()` | A tick for true, a faint dash for false. |
| `cells.image({ ratio, size, shape, fit, src, alt })` | A picture, the value being its URL unless `src` says otherwise. See [Avatars and images](#avatars-and-images). |
| `cells.link({ href, text, newTab })` | A link. The value is the address and the text unless `href` and `text` say otherwise. Only web, mail, phone and same-site addresses become links. |
| `cells.tags()` | A list (or a comma-separated string) as badges. |

Number, money, stars, progress and date cells show a dash for a missing or empty value (`null`, `undefined`, `''`), not 0. Links check the address as browsers read it: without the spaces and control characters at either end, and without tabs and line breaks anywhere, so `java\tscript:` is refused too. Other spaces stay, so `My Doc:v2.pdf` is kept as a relative address.

A renderer that throws doesn't break the table: its cell shows a dash, and the console names the column (once per column). The same goes for the card and avatar hooks, which show nothing (or initials) instead, and for `searchValue`, `filterValue`, `sortValue` and `format`, which give nothing (a row whose `sortValue` throws sorts last). A row whose getter throws, or a value that can't be turned into text (an object with no `toString`, a revoked Proxy), reads as nothing in the search, filters and sort, and its cell shows a dash.

### Dates

Store a date as a timestamp or a `Date`, then pick how it reads.

A date is a number (milliseconds since 1970, or seconds with `unit: 'seconds'` on the column or on `config.date`) within what a `Date` can hold, or a valid `Date` (from any window or frame). Nothing else is a date: strings, including ISO strings, and dayjs, moment or Luxon objects are not. Convert them when you load the rows:

```ts
rows.map((row) => ({ ...row, received: row.received ? Date.parse(row.received) : null }))   // an ISO string; or new Date(...)
rows.map((row) => ({ ...row, received: row.received.valueOf() }))     // dayjs or moment
```

A missing value becomes `null`, which is no date and doesn't warn. `NaN` means a value that failed to convert, and warns (see below).

`Date.parse` reads an ISO date on its own (`'2025-03-01'`) as UTC, but a date and time without an offset (`'2025-03-01T09:30'`) as local time, so add `'Z'` if it's UTC.

A column's `dateFormat` sets how its dates read, everywhere the table shows them: the cells, the card corner, the search and the date filter's chip. Without one they read "2 Dec". It can be a pattern, a named format, a locale style or `'relative'`. Set it with `dateFormat`, not with `render: cells.date(...)`: a renderer only changes the cells, and the search, chip and cards still follow `dateFormat`.

The chip always shows whole dates without times: the column's `dateFormat` when it has a day, a month and a year and no time (a locale style counts), "2 Dec" without one, and otherwise the locale's `medium` style ("23 Oct 1989" in en-GB, "Oct 23, 1989" in en-US), for a time-only, month-and-year or date-and-time format, say.

```ts
{ key: 'born', label: 'Born', type: 'date', dateFormat: 'DD.MM.YYYY' }   // 23.10.1989
{ key: 'born', label: 'Born', type: 'date', dateFormat: 'ukLong' }       // 23 October 1989
{ key: 'born', label: 'Born', type: 'date', dateFormat: 'medium' }       // 23 Oct 1989 in en-GB, Oct 23, 1989 in en-US
```

A pattern is made of these tokens. Dates are always read in UTC; month and day names are in the table's `locale`.

| Token | 23 Oct 1989 14:05:09 | 5 Mar 2024 00:07:03 |
| --- | --- | --- |
| `YYYY` | 1989 | 2024 |
| `YY` | 89 | 24 |
| `Q` (quarter) | 4 | 1 |
| `MMMM` | October | March |
| `MMM` | Oct | Mar |
| `MM` | 10 | 03 |
| `M` | 10 | 3 |
| `DD` | 23 | 05 |
| `D` | 23 | 5 |
| `dddd` | Monday | Tuesday |
| `ddd` | Mon | Tue |
| `HH` | 14 | 00 |
| `H` | 14 | 0 |
| `hh` | 02 | 12 |
| `h` | 2 | 12 |
| `mm` | 05 | 07 |
| `ss` | 09 | 03 |
| `A` | PM | AM |

Patterns put words together as written, so in languages where a month changes form next to a day (Polish, Russian, Czech, …) use a locale style ('short' | 'medium' | 'long' | 'full'), which Intl writes grammatically: Polish `long` gives "3 września 2025", where the pattern `D MMMM YYYY` gives "3 wrzesień 2025". In a pattern, `MMMM`, `MMM`, `dddd` and `ddd` are the names on their own, and the number tokens are always in Latin digits (0–9), whatever the locale's numbering system. Patterns always use the Gregorian calendar, month names included, so a Persian or Islamic locale gets "25 September 2025" in its own words for the month; for the locale's own calendar, use a locale style.

Anything in square brackets is written as it is (`'D [of] MMMM'` gives "23 of October"), and so is anything that isn't a token, such as spaces, `/`, `.`, `,` and `:`. Put words in brackets, since their letters may be tokens.

The named formats are in `dateFormats` (exported), so you can pick one by name or copy its pattern:

| Name | Pattern | 23 Oct 1989 14:05 |
| --- | --- | --- |
| `ukShort` | `DD/MM/YYYY` | 23/10/1989 |
| `usShort` | `MM/DD/YYYY` | 10/23/1989 |
| `iso` | `YYYY-MM-DD` | 1989-10-23 |
| `dots` | `DD.MM.YYYY` | 23.10.1989 |
| `dashes` | `DD-MM-YYYY` | 23-10-1989 |
| `ukShortYear` | `DD/MM/YY` | 23/10/89 |
| `usShortYear` | `M/D/YY` | 10/23/89 |
| `dayMonthYear` | `D MMM YYYY` | 23 Oct 1989 |
| `monthDayYear` | `MMM D, YYYY` | Oct 23, 1989 |
| `ukLong` | `D MMMM YYYY` | 23 October 1989 |
| `usLong` | `MMMM D, YYYY` | October 23, 1989 |
| `ukFull` | `dddd D MMMM YYYY` | Monday 23 October 1989 |
| `usFull` | `dddd, MMMM D, YYYY` | Monday, October 23, 1989 |
| `weekdayDayMonth` | `ddd D MMM` | Mon 23 Oct |
| `monthYear` | `MMM YYYY` | Oct 1989 |
| `longMonthYear` | `MMMM YYYY` | October 1989 |
| `monthYearNumbers` | `MM/YY` | 10/89 |
| `dayMonth` | `D MMM` | 23 Oct |
| `time` | `HH:mm` | 14:05 |
| `time12` | `h:mm A` | 2:05 PM |
| `timeSeconds` | `HH:mm:ss` | 14:05:09 |
| `ukDateTime` | `DD/MM/YYYY HH:mm` | 23/10/1989 14:05 |
| `usDateTime` | `MMM D, YYYY h:mm A` | Oct 23, 1989 2:05 PM |
| `isoDateTime` | `YYYY-MM-DD HH:mm` | 1989-10-23 14:05 |
| `year` | `YYYY` | 1989 |
| `quarter` | `[Q]Q YYYY` | Q4 1989 |

The locale styles follow the table's `locale`, as `Intl.DateTimeFormat`'s `dateStyle` does:

| Style | en-GB | en-US |
| --- | --- | --- |
| `short` | 23/10/1989 | 10/23/89 |
| `medium` | 23 Oct 1989 | Oct 23, 1989 |
| `long` | 23 October 1989 | October 23, 1989 |
| `full` | Monday, 23 October 1989 | Monday, October 23, 1989 |

`'relative'` counts whole UTC days from `config.date.today` (or now, without one) in the table's locale: "today", "yesterday", "3 days ago", "in 2 weeks", "last month", "next year". Under a week it counts days, then weeks, then months of 30 days, and years from 12 months on.

`formatDate(timestamp, format?, locale?, today?)` (exported) formats a timestamp the same way.

A value that isn't a date sorts last in a date sort and is left out while dates are chosen. A date cell shows a string as it is and anything else (an object, an invalid `Date`) as a dash. Nothing about it throws. A date column with values that aren't dates in it (text, objects, `true` or `false`, `NaN`, an invalid `Date` or a number out of range) gets a warning in the console, once per column. Empty values (`null`, `undefined` and `''`) are fine. One more check, only for a column with `unit: 'seconds'`: a number over 1e11 (the year 5138 in seconds) and up to 1e14 gets its own warning, that the values look like milliseconds but the unit is seconds (also once per column, so a column can get both). It looks at the first 200 values it finds (in at most 5,000 rows) each time the rows change (`setRows`, or a page from a server) until it has warned. Other date columns with a `sortValue` or `filterValue` hook are left alone, so placeholders such as 'TBC' that the hooks deal with on purpose don't warn; `config.date`'s column always warns, because its filter, card corner and export don't use those hooks. The date filter, sorting by a date column, the newest-first tie-break, the card corner, `cells.date` and export all read dates this way, and so can you: `dateOf(value, unit?)` (exported) gives the timestamp in milliseconds, or `NaN` for no date.

The date filter's range includes both its first and last days, whatever the time on them, and `today` can be any time on the current day. A date column's search text, and what its "contains" filters look in, is the date as YYYY-MM-DD and as it reads in the column's `dateFormat` (as day and month, "2 Dec", without one; a relative date is found by its day and month too); a number that isn't a date (`NaN`, out of range) gives nothing to find, and text is found as it is. So with `'DD.MM.YYYY'`, searching "23.10" finds 23 October, and with `monthYear`, "Oct 1989" does. Export writes dates in ISO 8601 whatever their `dateFormat` (see [Export](#export)). Elsewhere, a `Date` in a cell, the search, a "contains" filter or an export is written as YYYY-MM-DD, or in full ISO form when it has a time of day, rather than as its long text.

### Cards

On narrow screens (or when picked in the View menu) each row is a card: the checkbox, the avatar, the name and something top right, a second line, badges, and the ⋯ menu.

| Key | Type | What it does |
| --- | --- | --- |
| `sub` | `(row, ctx) => string \| Node` | The second line. |
| `badges` | `(row, ctx) => (string \| Node)[] \| Node` | Values to show as badges, with their tones (or nodes). |
| `corner` | `(row, ctx) => string \| Node` | What goes top right: the date unless this says otherwise. |
| `render` | `(row, ctx) => string \| Node` | Replaces the card's whole body (everything but the checkbox and ⋯). A string is trusted HTML, as in `render` for a column. |

Strings from `sub`, `badges` and `corner` are text, not HTML, so they need no escaping; return a node for anything more.

### Avatars and images

Each row's name has an avatar beside it: initials on a soft colour, or a picture, at any ratio, size and shape.

```ts
avatar: {
  shape: 'rounded',                                  // 'circle' (the default), 'rounded' or 'square'
  ratio: '2/3',                                      // width to height: '1/1', '3/4', '4/3', '16/9', or a number
  size: { comfortable: 36, compact: 24, card: 72 },  // heights in pixels
  fit: 'cover',                                      // or 'contain'
  image: (row) => row.cover || undefined,            // the picture's URL, if the row has one
  initials: (row) => String(row.make).slice(0, 3),   // the letters, if not the name's initials
  fallback: 'initials',                              // or 'none' for an empty space
}
```

| Key | What it does |
| --- | --- |
| `shape` | Corners: `'circle'`, `'rounded'` (a little rounder on initials than on pictures) or `'square'`. Default `'circle'`. |
| `ratio` | Width to height, like `'4/3'` or `0.75`. Default 1. |
| `size` | Heights in pixels in rows (`comfortable`, default 26), in the compact density (`compact`, default 0, which leaves avatars out) and in cards (`card`, default about one and a half times the row size). A card's avatar 60px or taller runs down beside all three of the card's lines. |
| `fit` | A picture fills its box, cropped (`'cover'`, the default), or fits inside it (`'contain'`). |
| `image` | The picture's URL for each row. A row without one, or whose picture fails to load, gets the fallback. |
| `initials` | The letters, if not the title's initials. Rows are coloured by their letters when this is given, else by their name. |
| `fallback` | Without a picture: `'initials'` (the default) or `'none'`, an empty space of the same size. |

The old kinds are still accepted as strings and are now presets: `'circle'` (initials on a 26px circle, 40px in cards), `'square'` (the same as rounded squares), `'cover'` (portrait pictures, 2 by 3, 36px tall and 72px in cards), `'photo'` (landscape, 4 by 3, 27px and 48px) and `'none'`. All four leave avatars out of the compact density. They're exported as `avatarPresets`, to build on:

```ts
avatar: { ...avatarPresets.cover, image: (r) => r.cover, size: { comfortable: 36, compact: 24, card: 72 } }
```

For pictures in any other column, `cells.image({ ratio, size, shape, fit, src, alt })` draws the value (or `src(row)`) as a picture: `size` is its height (default 32), `shape` its corners (default `'rounded'`), and `alt` its text for screen readers (left out, it's decoration).

### Filter

`{ key, label, options, dots? }`: the column, its label in the Filters menu, the values to pick from, and whether to show each value's tone as a dot.

`options` can also be a function returning a promise of the values, for lists that live on a server: `options: () => fetch('/api/practices').then((r) => r.json())`. It's called the first time the values are needed (when the filter is opened, or the Filters menu is searched), and the list is kept. Until it arrives the menu says "Loading…"; if it fails, the menu says so and tries again the next time it opens.

### Action

| Key | Type | What it does |
| --- | --- | --- |
| `id` | `string` | A unique name. |
| `label` | `string` | The button's text. |
| `icon` | `keyof typeof icon` | One of the built-in icons: `check`, `x`, `right`, `left`, `up`, `down`, `plus`, `more`, `person`, `done`, `archive`, `export`, `undo`, `pencil`, `trash`, `move`, `star`, `chevron`, `filter`, `pin`, `hide`, `width`. |
| `options` | `string[]` | Choices that open in a submenu, like who to assign to. Optional. |
| `removes` | `boolean` | Takes the rows away, like Archive. Shown last in a row's menu, under a line. Optional. |
| `apply` | `(rows: Row[], option?: string) => void \| Promise<void>` | Changes the rows (change them in place). It can return a promise: the table waits (marked busy), then redraws; if it fails, the table says "Couldn't finish …" and changes nothing. While it runs, the action buttons are off and a second click does nothing, so `apply` runs once. For `removes` it's optional, and the rows go once it's done. Optional. |
| `done` | `(option?: string) => string` | The past tense for the confirmation, like "assigned to Team Beta". The message starts with the row's name or the number of rows. If it throws, the message is "Archive: done for …" (the `actionDone` label) and the console says so, once. With one row and no name, the message starts with the count ("1 referral"). |
| `disabled` | `(r: Row) => boolean` | Greyed out in a row's menu when it would do nothing. If it throws, the action stays on and the console says so, once. Optional. |

A row's menu closes if its row goes (the app's `setRows`, a new page, or an action that takes it away), and an action never runs on no rows.

Actions change the table's own copy of the data. To save changes elsewhere, do it in `apply`: for example, send them to your server and return the promise.

### Export

Export makes a CSV of the columns on show, in their order, with dates in ISO 8601 (UTC): YYYY-MM-DD when the time is exactly midnight, and in full, as `2025-03-01T09:30:00.000Z`, otherwise. This goes for a date column's dates and for `Date`s in any other column, and a date column's `dateFormat` doesn't change it: ISO is exact and reads the same in every locale, where `03/04/2025` could be either way round. Excel and Google Sheets import YYYY-MM-DD as a date, but the full form as text. To turn one into a date-time, use a formula such as `=DATEVALUE(LEFT(A2,10))+TIMEVALUE(MID(A2,12,8))` and give the column a date-time format.

Other values are as stored, with lists joined by `; `, and `NaN` or an infinite number as an empty field (in a list too). Text that a spreadsheet would run as a formula gets a `'` in front: anything starting with `=`, `+`, `-`, `@`, a tab or a carriage return, unless the whole text, exactly as it is, is a plain number (`-5`, `+1.5e3`, `-1,5`). So `'\t5'` and `'+44 20 7946 0000'` get one (a spreadsheet would work out `+1-555-123-4567`), and so do the column headers and ISO dates with a long or negative year (`+020000-01-01`). A field is quoted when it has a quote, comma, semicolon, tab or line break in it. The guard covers the start of each comma-separated field. The file is comma-separated, so in locales where Excel expects semicolons, import it through Data > From Text/CSV and choose comma, rather than double-clicking it. An `exportValue` hook is called first, before the row's value is read, and its result is written as given: a number as it is, even in a date column, a `Date` in ISO, text guarded and a list joined (a list inside it spread out); `null` or `undefined` gives an empty field. When a hook throws, that cell falls back to the column's own value (a date column writes ISO), and the console says so, once. So a hook on a date column should return `Date`s if you want ISO throughout. A value that can't be read at all, such as an object with no `toString`, gives an empty field. It offers the selected rows (when there are any: all of them, in the table's order, even ones the search or filters hide), the current view (the search and filters applied) or every row. Without `onExport`, it downloads as `<plural noun>.csv`.

`onExport(csv, rows, request)` gets the CSV, the rows in it, and an `ExportRequest`:

```ts
type ExportRequest = {
  which: 'selected' | 'page' | 'view' | 'all';
  columns: string[];   // the columns on show, in their order
  query?: { search; filters; dates; sort };   // server mode, for 'view' and 'all'
};
```

In server mode the table only has the page on show, so Export offers the selected rows and the current page, made into a CSV as usual. With `onExport`, it also offers the current view and all rows: for those, `csv` and `rows` are empty and `request.query` says what to export (for all rows, with no search, filters or dates), so your server can make the file:

```ts
onExport: (csv, rows, request) => {
  if (request.query) window.location.href = `/api/referrals.csv?q=${encodeURIComponent(JSON.stringify(request.query))}`;
  else download(csv);
},
```

## Words and languages

Every word the table shows is in one object, `Labels`, with English defaults exported as `defaultLabels`. Pass any of them as `labels` and the rest stay as they are. Words with a value in them are functions:

```ts
mountTable(el, {
  ...config,
  locale: 'de-DE',
  labels: {
    search: 'Suchen',
    searchLabel: (plural) => `${plural} durchsuchen`,
    filters: 'Filter',
    range: (from, to, total) => `${from}–${to} von ${total}`,
    page: (page, pages) => `Seite ${page} von ${pages}`,
    selected: (n) => `${n} ausgewählt`,
    count: (n, [one, many]) => `${n} ${n === 1 ? one : many}`,
  },
});
```

The full list is the `Labels` type (in `src/labels.ts`): the bar, chips and empty state, the footer and pages menu, selection, saved views, filters and their conditions, the date presets, the View menu, the column menu, export, and the words some cells use. `locale` changes how dates are written ("27 Nov" in `en-GB`, "27. Nov." in `de-DE`); the words stay as `labels` has them.

## Theming

Import `nice-tables/style.css` once. Everything the table looks like comes from these custom properties, declared on `.dt` (the table) and `.dt-ftabs` (the folder tabs) with zero specificity, so your own rule on those elements wins wherever it loads.

| Token | What it colours | Light | Dark |
| --- | --- | --- | --- |
| `--dt-bg` | The table, menus and fields | `#FDFDF9` | `#0F0F0E` |
| `--dt-text` | Text, checked boxes, focus rings | `#1A1A18` | `#E8E8E2` |
| `--dt-text-dim` | Headers, secondary text, icons | `#6F6F67` | `#8C8C85` |
| `--dt-border` | Lines and outlines | `#D0D0C8` | `#2A2A28` |
| `--dt-field-border` | Checkbox edges | 50% `--dt-text` on `--dt-bg` | the same |
| `--dt-hover` | Hovered rows and buttons, the bulk bar, chip labels | `#F4F4EE` | `#161614` |
| `--dt-active-bg` | The selected view, counts, the toast, solid buttons | `#1A1A18` | `#E8E8E2` |
| `--dt-active-text` | Text on `--dt-active-bg` | `#F5F5F0` | `#0F0F0E` |
| `--dt-accent` | The dot on a view with unsaved changes, the loading bar (server mode) | `#C85A00` | `#E07530` |
| `--dt-font` | The font | `system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif` | the same |
| `--dt-shadow` | The menu's shadow | `0 4px 20px rgba(0, 0, 0, 0.35)` | the same |
| `--dt-ease` | Fades | `cubic-bezier(0.25, 0.1, 0.25, 1)` | the same |
| `--dt-ease-snappy` | Things moving into place, menus opening | `cubic-bezier(0.2, 0.8, 0.2, 1)` | the same |
| `--dt-ease-exit` | Menus closing | `cubic-bezier(0.4, 0, 0.6, 1)` | the same |
| `--dt-scheme` | The native date picker's `color-scheme` | `light` | `dark` |
| `--dt-tick`, `--dt-dash` | A checked box's tick and a partly checked box's dash, as SVG images | drawn in `#FDFDF9` | drawn in `#0F0F0E` |

Badges, dots and avatars use a soft fill and a strong colour per tone: `--dt-blue-bg` and `--dt-blue`, and likewise for `green`, `yellow`, `orange`, `red` and `purple`; `--dt-grey-bg` and `--dt-grey` follow `--dt-hover` and `--dt-text-dim`. The row height is `--dt-row` (44px, or 34px in the compact density).

### Dark mode

The dark set applies when `data-theme="dark"` is on any ancestor (usually `<html>`), or on `.dt` or `.dt-ftabs` themselves.

### Your own design system

Point the tokens at your own variables on `.dt` and `.dt-ftabs`. They then follow your theme, dark mode included:

```css
.dt, .dt-ftabs {
  --dt-bg: var(--surface);
  --dt-text: var(--text-primary);
  --dt-text-dim: var(--text-secondary);
  --dt-border: var(--border-subtle);
  --dt-hover: var(--surface-hover);
  --dt-active-bg: var(--accent-strong);
  --dt-active-text: var(--on-accent);
  --dt-accent: var(--brand);
  --dt-font: var(--font-sans);
  --dt-shadow: var(--shadow-popover);
}
```

Set them on the elements themselves, not only on an ancestor such as `:root`: the table declares its defaults on `.dt`, which would cover a value it would otherwise inherit. The checkbox tick is an image with its colour written in, so if `--dt-text` turns light, set `--dt-tick` and `--dt-dash` to versions drawn in your background colour (copy them from the stylesheet and change the `stroke`).

With Tailwind (v4), whose theme colours are custom properties already:

```css
.dt, .dt-ftabs {
  --dt-bg: var(--color-white);
  --dt-text: var(--color-zinc-900);
  --dt-text-dim: var(--color-zinc-500);
  --dt-border: var(--color-zinc-200);
  --dt-hover: var(--color-zinc-50);
  --dt-active-bg: var(--color-zinc-900);
  --dt-active-text: var(--color-white);
  --dt-accent: var(--color-orange-600);
  --dt-font: var(--font-sans);
}
```

The table has a fixed height of 600px, so filter chips and the selection bar take room from the rows rather than making the box jump. Change it with `.dt { height: … }`.

### Overriding styles

Every class starts with `dt-`, and most of the table's rules count as a single class (some add an element, like `.dt-table td`): the table's own class is wrapped in `:where()`, which adds nothing. So a rule of yours with the same selector, loaded after `nice-tables/style.css`, wins without `!important`:

```css
.dt-badge { border-radius: 2px; }
.dt-opt { height: 40px; }
.dt-btn { border-radius: 4px; }
```

A few rules for states go a little higher, like `.dt-opt.is-on` or `.dt[data-density="compact"] .dt-avatar`: match them in the same way to change those states (`.dt-view.is-active { … }`).

To find a part's class, inspect it in the browser. The parts are named for what they are: `.dt-bar`, `.dt-search`, `.dt-btn`, `.dt-chip`, `.dt-table`, `.dt-name`, `.dt-check`, `.dt-avatar`, `.dt-badge`, `.dt-more`, `.dt-bulk`, `.dt-list` (cards), `.dt-foot`, `.dt-view`, `.dt-page`, `.dt-menu`, `.dt-opt` and so on.

### Page styles don't get in

The table holds up on pages that style bare elements, like `button { background: hotpink; padding: 20px }`, `* { line-height: 2 }`, `ul, li { list-style: disc; margin: 1em }`, `table, th, td { border: 2px solid blue }`, `svg { width: 40px }` or a CSS reset such as Tailwind's. It carries a reset of its own for everything inside `.dt` and `.dt-ftabs`, with the specificity of one class, which beats any rule for a bare element. And it sets its own type on `.dt` and `.dt-ftabs` (font, size, line height, letter spacing, text transform), so the page's don't carry in. `demo/hostile.html` is the demo on such a page, and the smoke test checks that every part of the table comes out the same as on the plain demo.

The reset doesn't use a cascade layer (`@layer`), on purpose: styles in a layer lose to every style outside one, whatever their specificity, so in a layer the page's bare `button { … }` would beat the table's own button styles.

What does reach the table: inherited things set on `.dt` itself by your own rules (that's how you theme it), and anything you put inside a cell or a card. The reset applies to your cell content too (no margins, plain buttons and links), so style it with your own classes.

## Server mode

For more rows than you'd send to a browser, give the table a `source` in place of `rows`: a function that takes a query and returns a promise of one page of rows and how many match in all. The table then does no searching, filtering, sorting or paging of its own; it shows what the source gives it.

```ts
mountTable(el, {
  ...config,           // columns, filters and the rest as usual, but no rows
  source: async (query) => {
    const res = await fetch('/api/referrals', { method: 'POST', body: JSON.stringify(query), signal: query.signal });
    if (!res.ok) throw new Error(res.statusText);
    return res.json();   // { rows: Row[], total: number }
  },
});
```

The query:

```ts
type TableQuery = {
  search: string;                                   // trimmed, '' for none
  filters: Record<string, FilterCondition>;         // only those in use: { op: 'is' | 'not' | 'has' | 'lacks', values, text }
  dates: [number | null, number | null] | null;     // [from, to], both days included, as UTC midnight timestamps in milliseconds whatever the column's unit; null for an open end
  sort: Sort[];                                     // by the first, then the next for ties
  page: number;                                     // from 0
  pageSize: number;
  signal: AbortSignal;                              // aborted when a newer query replaces this one
};
type TablePage = { rows: Row[]; total: number };
```

`is` matches a row whose value is any of `values`, `not` one whose value is none of them; `has` and `lacks` look for `text` in the value, ignoring case. A `rank` in the config is for your server to use too: the table doesn't sort.

How it behaves:

- While a page loads, the rows on show stay, dimmed after a moment, and a thin bar runs along the top of the footer. The table keeps its height, so nothing jumps, and the range ("1–25 of 500") stays that of the rows on show until the new page arrives.
- A new query aborts the one before (pass `query.signal` to `fetch`), and a late answer to an old query is ignored.
- The search waits 250ms after the last key before asking (`searchDelay`).
- If the source throws or rejects, the table says it couldn't load the rows and offers Try again. An answer that isn't `{ rows: Row[], total: number }`, or with a row that isn't an object with an `id` (a string or number), counts as a failure too, with an error in the console saying what came back.
- The pager counts pages from `total`. If a page comes back past the end (after rows were removed, say), the table asks for the last page instead.
- The selection is kept across pages and queries. "Select all" in the header selects the page on show.
- Rows selected with `setSelection` that aren't on the page stay selected. Until their page arrives, an action gets them as `{ id }` only, and `onSelectionChange` has their ids in `ids` but not in `rows` (`rows` holds the rows the table has loaded). When their page arrives, `onSelectionChange` fires again with them in `rows`.
- After an action's `apply`, the table asks for the page again. For `removes` actions, `apply` should take the rows away on the server; the table doesn't remove them itself.
- `setRows` and `refresh()` ask for the page again; `getRows()` gives the page on show.
- Filter values can be fetched too: see [Filter](#filter). Export: see [Export](#export).

A tab given as a server-mode config has no count unless the `TableTab` gives one.

## Big tables

The table is made for tens of thousands of rows in the browser. It works out each row's search text once, and again only when the rows change (`setRows`, an action, `refresh()`). It sorts once for each sort order and keeps the last few, so flipping between two sorts doesn't sort again. It keeps the last result too: typing more of a search only looks through the rows that matched before, and a click that changes neither the search, the filters nor the sort (ticking a row, turning a page) doesn't look through the rows at all. Searching waits for a short pause in the typing (`searchDelay`).

So if you change rows in place, outside an action's `apply`, call `refresh()` afterwards, or give the table new rows with `setRows`.

With 50,000 rows (headless Chromium, median of 7 runs; `npm run bench`; your numbers will differ):

| | 0.1 | Now |
| --- | --- | --- |
| Typing "lauren" (6 keys, all together) | 134 ms | 52 ms |
| One key | 17 ms | 9 ms |
| Clearing the search | 39 ms | 12 ms |
| Sorting by a column, the first time | 89 ms | 61 ms |
| Sorting by a column again | 65 ms | 13 ms |
| Ticking a row | 47 ms | 5 ms |
| Next page | 46 ms | 7 ms |

The bench searches on every key (`searchDelay: 0`) so it measures the work, not the pause. For far more rows than this, or rows that live on a server, see [Server mode](#server-mode).

## Development

```sh
npm install
npm run dev        # the demo, with Vite
npm run build      # dist/: ESM, type declarations and style.css
npm run typecheck
npm test           # type-check, build, unit tests (cells), build the demo, run the Playwright smoke test and the stress test
npm run bench      # times searching, sorting, selecting and paging 50,000 rows
```

The smoke and stress tests need Playwright and Chromium already installed (they call `require('playwright')`). The stress test runs random steps on the demo's tables (300 each for seeds 1 to 5) and checks what must always hold after each; to run one seed again, `node tests/stress.cjs <seed>`.

## Upgrading from 0.1

Most 0.1 code keeps working. What changed underneath it:

- Breaking: dates. A date is a number (a timestamp in milliseconds, or seconds with `unit: 'seconds'`) or a `Date`, and nothing else. ISO strings and dayjs, moment or Luxon objects are not dates: they sort last, are left out while dates are chosen, and a date cell shows a string as it is and an object as a dash. Convert them when you load the rows (`row.received ? Date.parse(row.received) : null`, `row.received.valueOf()`); see [Dates](#dates). A date column holding values that aren't dates (text, objects, true/false, NaN, invalid Dates or out-of-range numbers) gets a console warning, once per column, to help find them (other date columns with `sortValue` or `filterValue` hooks, which may hold placeholders on purpose, don't).
- `mountTable` returns the table's instance instead of a plain function. The instance is still a function that removes the table, so `const unmount = mountTable(…); unmount()` works as before. `mountTableTabs` likewise.
- The search waits 120ms after a key before searching (`searchDelay`). Set `searchDelay: 0` for the old behaviour, in tests that type and check at once, say.
- The table keeps each row's search text and sort order until the rows change. If you change rows in place outside an action, call `refresh()` (or give it new rows with `setRows`).
- Types: `Value` takes `boolean`, `null`, `undefined` and `string[]` too; ids can be strings (`Id`); `rows` is optional (there's `source`); `Filter.options` can be a function; `card.sub` and `card.badges` are optional, are passed a second argument (`ctx`) and can return DOM nodes. Code that reads these types may need widening.
- An action with `removes` now calls its `apply` first, if it has one (in 0.1 `apply` was ignored for those), and waits for it.
- `html` returns a `String` object rather than a primitive string (so the table can tell it's already escaped): `String(x)` or a template literal turns it into text.
- The stylesheet: no `!important`, lower specificity and a stronger reset (see [Overriding styles](#overriding-styles)). Overrides that fought the old `!important` rules can drop theirs. Inside the table, bare `button`, `a`, `li`, `p` and similar elements, including any in your own cells, no longer pick up the page's styles for those elements: give them a class. The folder tabs set their own line height (1.4) instead of taking the page's.

## Licence

MIT. See [LICENSE](./LICENSE).
