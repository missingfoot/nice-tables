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
- paging, 25 rows at a time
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

`mountTable(root, config)` builds the table inside `root` and returns a function that removes it and stops it listening to the page. Several tables can share a page.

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

The components mount the table after render and remove it on unmount. The table keeps its own state, so a new `config` object starts it afresh: make it once (with `useMemo`, or outside the component) rather than on every render. Both take `className` and `style` for their wrapping `div`. React 18 or later is needed; it's an optional peer dependency.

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

Picking a tab starts its table afresh on new markup, as `load` is called again. The tabs use `role="tablist"`, `role="tab"` and `role="tabpanel"` with a roving tabindex: Tab reaches the selected tab, the left and right arrow keys move between tabs (wrapping round), and Home and End go to the first and last.

In React: `<DataTableTabs tabs={tabs} label="…" selected={0} />`, with `tabs` made once like a config.

## TableConfig

```ts
type Value = string | number;
type Id = string | number;
type Row = { id: Id } & Record<string, Value>;
```

Each row needs a unique `id`, a number or a string. Ids are compared as strings, so `7` and `"7"` are the same row. Dates are timestamps in milliseconds (UTC).

| Key | Type | What it does |
| --- | --- | --- |
| `name` | `string` | What the data is called, like "Referrals". Names the table for screen readers, and its tab when the config is given as a tab. Optional. |
| `noun` | `[string, string]` | One and many, like `['referral', 'referrals']`. Used in the search label, counts, messages and the file name of an export. |
| `title` | `string` | The main column's key. It holds the checkbox and avatar, is always shown, starts frozen, and names the row. |
| `avatar` | `'circle' \| 'square' \| 'cover' \| 'photo'` | Initials on a circle (people) or a rounded square (things), or a picture: portrait cover art or a landscape photo. |
| `initials` | `(r: Row) => string` | The letters on an avatar, if not the title's initials. Optional. |
| `image` | `(r: Row) => string` | The picture's URL for each row, when `avatar` is `'cover'` or `'photo'`. Optional. |
| `layout` | `'auto' \| 'rows' \| 'cards'` | How the table starts: rows, cards, or rows when wide and cards when narrow (under 560px; the default). |
| `rows` | `Row[]` | The data. |
| `columns` | `Column[]` | The columns, in order. See below. |
| `filters` | `Filter[]` | Columns with a list of values to pick from. Any column can still be filtered by text. |
| `date` | `{ key, label, today, earliest }` | The date column, if there is one, filtered with presets or a custom range from `earliest` up to `today`. Optional. |
| `tone` | `Record<string, string>` | Badge and dot colours by value: `blue`, `green`, `yellow`, `orange`, `red`, `purple` or `grey` (the default). |
| `rank` | `Record<string, Record<string, number>>` | Sort orders for columns that aren't alphabetical, like urgency: `{ urgency: { Critical: 0, High: 1, Standard: 2 } }`. Optional. |
| `search` | `string[]` | Which columns the search box looks in. |
| `sort` | `Sort` | The starting sort: `{ key, dir: 1 \| -1 }` (1 is ascending). |
| `views` | `ViewPreset[]` | Saved views besides All: `{ name, filters?, sort? }`, where `filters` maps a column to the values it must be (`{ urgency: ['Critical', 'High'] }`) and `sort` is a `Sort` or a list of them. |
| `card` | `{ sub, badges, corner? }` | How a card shows a row: `sub` is its second line, `badges` the values shown as badges, and `corner` what goes top right (the date, unless this says otherwise). |
| `actions` | `Action[]` | What can be done to rows, from the selection bar and each row's menu. See below. |
| `onExport` | `(csv: string, rows: Row[]) => void` | Export hands the CSV here instead of downloading it as a file. Optional. |
| `pageSize` | `number` | Rows on a page. Default 25. |
| `pageSizes` | `number[]` | Page sizes to choose from in the pages menu (the "Page 1 of 3" button), like `[25, 50, 100]`. Left out, there's no choice. |
| `locale` | `string` | The locale for dates (and the number and currency cells). Default `'en-GB'`. |
| `labels` | `Partial<Labels>` | Any of the table's words, to reword or translate them. See [Words and languages](#words-and-languages). |

### Column

| Key | Type | What it does |
| --- | --- | --- |
| `key` | `string` | The row's field. |
| `label` | `string` | The header. |
| `type` | `'text' \| 'badge' \| 'date'` | Plain text (the default), a coloured badge (see `tone`), or a date shown as "27 Nov". |
| `empty` | `Value` | A value shown as a dash, like "Unassigned" or an unrated 0. Optional. |
| `format` | `(v: Value) => string` | How to show the value, like "12 h" or stars. Text filters match both the stored and the shown value. Optional. |

### Filter

`{ key, label, options, dots? }`: the column, its label in the Filters menu, the values to pick from, and whether to show each value's tone as a dot.

### Action

| Key | Type | What it does |
| --- | --- | --- |
| `id` | `string` | A unique name. |
| `label` | `string` | The button's text. |
| `icon` | `keyof typeof icon` | One of the built-in icons: `check`, `x`, `right`, `left`, `up`, `down`, `plus`, `more`, `person`, `done`, `archive`, `export`, `undo`, `pencil`, `trash`, `move`, `star`, `chevron`, `filter`, `pin`, `hide`, `width`. |
| `options` | `string[]` | Choices that open in a submenu, like who to assign to. Optional. |
| `removes` | `boolean` | Takes the rows away, like Archive. Shown last in a row's menu, under a line. Optional. |
| `apply` | `(rows: Row[], option?: string) => void` | Changes the rows (change them in place). Not needed for `removes`. Optional. |
| `done` | `(option?: string) => string` | The past tense for the confirmation, like "assigned to Team Beta". The message starts with the row's name or the number of rows. |
| `disabled` | `(r: Row) => boolean` | Greyed out in a row's menu when it would do nothing. Optional. |

Actions change the table's own copy of the data. To save changes elsewhere, do it in `apply` (and for `removes`, in `done`, which is called after the rows are taken away).

### Export

Export makes a CSV of the columns on show, in their order, with dates as YYYY-MM-DD and other values as stored. It offers the selected rows (when there are any), the current view (the search and filters applied) or every row. Without `onExport`, it downloads as `<plural noun>.csv`.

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
| `--dt-accent` | The dot on a view with unsaved changes | `#C85A00` | `#E07530` |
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

The table has a fixed height of 600px, so filter chips and the selection bar take room from the rows rather than making the box jump. Change it with `.dt { height: … }`. Every class starts with `dt-`, and the stylesheet carries a small reset of its own (margins, padding, box sizing, button styles) so most page styles don't leak in.

## Development

```sh
npm install
npm run dev        # the demo, with Vite
npm run build      # dist/: ESM, type declarations and style.css
npm run typecheck
npm test           # type-check, build, build the demo and run the Playwright smoke test
```

The smoke test needs Playwright and Chromium already installed (it calls `require('playwright')`).

## Licence

MIT. See [LICENSE](./LICENSE).
