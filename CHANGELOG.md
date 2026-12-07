# Changelog

## 0.2.0

Not yet released.

### Breaking

- Dates are numbers and `Date`s only. A date is a timestamp in milliseconds (or in seconds, with `unit: 'seconds'`) or a valid `Date`. ISO strings and dayjs, moment or Luxon objects are not dates: convert them when you load the rows (`row.received ? Date.parse(row.received) : null`, `.valueOf()`), so a missing value is `null`. A date column holding values that aren't dates (text, objects, true/false, NaN, invalid Dates or out-of-range numbers) logs a warning once per column, and a column of seconds holding what look like milliseconds says so. Other date columns with `sortValue` or `filterValue` hooks don't warn. See Dates in the README.
- `mountTable` and `mountTableTabs` return an instance. It is still a function that removes the table.
- The search waits 120ms after a key (`searchDelay`; 0 for the old behaviour).
- The table keeps search text and sort order until the rows change: call `refresh()` after changing rows in place.
- Wider types: `Value`, string ids (`Id`), optional `rows`, `Filter.options` as a function, card hooks with `ctx` that can return nodes.
- An action with `removes` calls its `apply` first, and waits for it.
- `html` returns a `String` object.
- The stylesheet has no `!important`, lower specificity and a stronger reset, so the page's styles don't reach inside the table.

### Added

- Control from the app: the instance's `getState`, `setState`, `getRows`, `setRows`, selection, views and `refresh`, with `onStateChange`, `onSelectionChange` and `onViewsChange`. Saved views can be read and restored (`getViews`, `setViews`).
- Folder tabs (`mountTableTabs`), with tables loaded when first opened.
- Custom cells: renderers, the built-in `cells`, and column hooks (`format`, `sortValue`, `searchValue`, `filterValue`, `exportValue`). A renderer that throws shows a dash and is named in the console once.
- Avatars and images of any ratio, size and shape.
- Settings: `labels` for every word, `locale`, `pageSize` and string ids.
- Server mode: a `source` in place of `rows`, which does the searching, filtering, sorting and paging. A wrong or failed answer shows Try again.
- Faster search and sorting for big tables (50,000 rows), with a benchmark.
- Date formats: a column's `dateFormat` takes a pattern (`'DD.MM.YYYY'`), one of the named formats in `dateFormats`, a locale style (`'short'`, `'medium'`, `'long'`, `'full'`) or `'relative'`. Search, "contains" filters, the card corner and the date chip follow it; export stays ISO 8601 (YYYY-MM-DD, or in full with a time). `formatDate` and `dateOf` are exported.
- `config.date.today` can be any time on the day; the date range includes all of its last day.

### Fixed

- Links refuse `javascript:` and similar addresses however they are disguised, and keep relative ones such as `My Doc:v2.pdf`.
- Number, money, stars, progress and date cells show a dash for an empty value, not 0.
- Rows with nothing to sort by go last in both directions.
- Menus close when the row they are for has gone; actions run one at a time on current rows.
- Export makes text that a spreadsheet would run as a formula inert (headers, phone numbers and long-year dates too; only plain numbers are left alone), quotes fields with semicolons or tabs (the file is comma-separated: in semicolon locales, import it through Data > From Text/CSV), and a throwing `exportValue` falls back to the column's value.
