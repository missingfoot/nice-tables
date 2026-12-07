# Changelog

## 0.2.1

### Fixed

- Security: a custom date range restored through `setState`, `initialViews` or `setViews` is escaped in the date fields, so saved text can never be read as markup.
- A value with no `toString` (`Object.create(null)`) or a revoked Proxy in a search column no longer stops the table mounting: turning app values into text never throws (#1).
- `searchValue`, `filterValue`, `sortValue` and `format` hooks are guarded like renderers: one that throws gives nothing (a `sortValue` that throws sorts the row last) and the console says so once (#2).
- A row whose getter throws no longer breaks drawing: every read of a row's value (drawing, search, filters, sort, export, the date check, row titles) is guarded, counts as nothing and is logged once (#3).
- Other values that used to stop the table no longer do: a list whose items or length can't be read, an action's `disabled` hook that throws (the action stays enabled), an action's `done` hook that throws (a plain message instead, from the new optional `actionDone` label, so existing full sets of `Labels` still compile), and a title that can't be read when an action runs.
- A card `badges` hook's result is always drawn as escaped text (a list gives a badge per item, a single value such as a string gives one badge, a Node goes in as it is); one that can't be drawn (a revoked Proxy in the list) shows no badges, and the console says so once. In 0.2.0 a string from the hook went in as HTML.
- Tones are escaped wherever the table writes them into an attribute (badges in cards, filter dots), and so are column keys, filter keys and action ids. In 0.2.0 a tone with a quote in it could add attributes.
- Column keys, filter keys and action ids with quotes in them work in the column menu, filter chips and actions: the selectors the table builds from them are escaped. In 0.2.0 such a key threw when its menu was used.
- An array whose length isn't a whole number from 0 up (a Proxy giving `Infinity`, say) counts as one whose length can't be read: an empty table and a warning, where 0.2.0 never finished. Holes in a sparse list are skipped without a warning.
- Server mode: after an action, the rows on the page keep their own keys (found by the row, not its place), and a row whose id is no longer a string or finite number, or that wasn't on the page, isn't drawn until the page comes again.
- Rows that sort the same (two equal `Date`s from a `sortValue`, say) now always fall to the tie-break, in both directions, and keys of different kinds (`9`, `'9'`, `'a'`) sort the same whatever order the rows came in: text that reads as a number sorts as that number, and other text goes after the numbers in both directions. NaN and invalid `Date`s sort last.
- Every value that worked in 0.2.0 sorts, filters, searches and exports as before. A value whose comparison or conversion throws sorts last.
- A `type: 'date'` column's search and "contains" filters find text as it is and nothing else, so `true`, lists and dayjs objects (which the cell shows as a dash) aren't found (#4). `config.date`'s column without `type: 'date'` keeps 0.2.0's search text.
- The date check only looks for milliseconds in columns of seconds, so it stops early elsewhere (#5).
- The stubbed calendar unit test uses a locale tag of its own (#6).

### Changed

Beyond the crashes above, these are the only results that differ from 0.2.0:

- #4's date-column search, above.
- `tone` and `rank` use what they find only if it's a tone (text) or a rank (a number), so a value such as `constructor`, `toString` or `__proto__` gets the grey tone and sorts after the ranked values instead of picking up a built-in property. A column's rank map must be an object, and isn't looked up for columns keyed `__proto__`, `constructor` or `prototype`. Proxies and inherited keys work as before.
- A row must be an object: a function with an `id` is left out, as server mode already required.
- The console messages for app code that throws say what the table does instead ("sorting the row last instead", "using empty text instead").
- Rows that aren't objects, or whose `id` can't be turned into text (a row that is `null` itself, an id getter that throws, an `Object.create(null)` id), are left out of the table with a console warning, where 0.2.0 stopped. This happens whenever the rows are indexed (mount, `setRows`, `refresh()`, after an action), so a row that goes bad in place is left out too, and leaves the selection. The table never copies the list: `getRows()` is the list given. A tab's count leaves such rows out. In server mode such a row still fails the page, as in 0.2.0.
- Rows that share an id, and rows with no id (`id` undefined), get a console warning, once each time rows are given. Nothing else about them changes: a row with no id is kept, with the key `undefined`, as in 0.2.0. A `rows` that isn't an array (`setRows(null)`, text, an array-like object) shows an empty table and warns, where 0.2.0 stopped or read it as a list. Two rows with no id get only the no-id warning.
- A list with an item that can't be turned into text exports its other items (`urgent; ` where 0.2.0 wrote an empty field), and is found by them in the search.
- A sort key, or an id in the tie-break, that mixes numbers and text that isn't a number (`'N/A'`): that text now comes after the numbers. 0.2.0 compared each pair as `<` does (`'a'` neither before nor after `9`), so the order could depend on the order the rows came in. Text that reads as a number still sorts as that number among numbers; keys that are all text sort as text, as before.
- `getSelection` gives each selected row's id as the row has it, `null` and `undefined` included, as in 0.2.0. If an id can't be read when it's asked for, it gives the row's key (its id as text when the rows were indexed) instead of throwing.
- An action that changes a selected row's id (or makes it unreadable) unselects that row, since it's now a different row to the table.
- A `removes` action keeps rows the table had no key for (a `null` row, an id that can't be text) in the new list, takes away an object put in place of a removed row since the rows were indexed (by its id), skips holes as 0.2.0's `filter` did, and leaves behind an entry of the list that can't be read at all rather than stopping the action. The message after an action can't stop the redraw: if the `done` hook throws it uses the `actionDone` label, then the default wording, then the count.
- A missing title (`null` or `undefined`) shows as an empty name, where 0.2.0 showed "undefined", in the cell, the labels and the initials. An action on one such row says the count ("1 referral archived").
- A `type: 'date'` column with a `render` of its own keeps 0.2.0's search text for values that aren't dates, like `config.date`'s column without `type: 'date'`.

## 0.2.0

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
