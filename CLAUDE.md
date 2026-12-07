# Working on Nice Tables

Notes for anyone (person or AI) picking up this repo. Read README.md for the API, CHANGELOG.md for what changed and ROADMAP.md for what's next.

## What it is

A config-driven data table with no runtime dependencies: plain TypeScript (`mountTable(el, config)`), a thin React wrapper (`nice-tables/react`) and one stylesheet (`nice-tables/style.css`). It began as the table in the "Tables, perfected" post on jamessparkes.com and was spun out so it can be installed into other apps.

## Layout

- `src/engine.ts`: the table (state, filters, sort, menus, selection, views, export, server mode).
- `src/cells.ts`: built-in cells, `dateOf`, `formatDate`, `dateFormats`, `safeHref`, `html`.
- `src/markup.ts`, `src/index.ts`, `src/react.tsx`, `src/labels.ts` and `src/ui.ts`: the markup, the public API, React, the strings and motion.
- `src/tables.css`: the styles. Scoped under `.dt`, with no `!important` and no `@layer`. Theming is through `--dt-*` tokens.
- `demo/`: the Vite demo, including `hostile.html` (aggressive page styles) and `data/server.ts` (a fake server over 50,000 rows, with switches for failures).
- `tests/`: `unit.mjs` (Node), `smoke.cjs` (Playwright against the built demo), `stress.cjs` (seeded random interleavings with invariants) and `bench.cjs`.

## Commands

- `npm test`: typecheck, build, unit, demo build, smoke and stress (about 2 minutes). It must pass before anything goes on `main`.
- `npm run dev` for the demo, and `npm run bench` for timings on 50,000 rows.
- To replay a stress failure: `node tests/stress.cjs <seed>`. `STRESS_SEEDS` and `STRESS_STEPS` change how much it runs.

## Decisions to keep

- **Dates are numbers or Dates only:** milliseconds, or seconds with `unit: 'seconds'`. Text is never parsed as a date, because browsers and time zones read text differently. How a date looks is set per column with `dateFormat` (patterns, named presets, locale styles, `relative`). Export writes ISO 8601: YYYY-MM-DD at UTC midnight, the full form otherwise, for Dates in any column; an `exportValue` hook's result is written as given (return Dates from it for ISO).
- **Styles look right on any page and can be overridden with plain rules.** That is why there's no `@layer` and no `!important`: unlayered host styles would beat layered rules. `demo/hostile.html` and its tests guard this.
- **Server mode commits a page in one step:** the answer is fully validated, then swapped in and drawn. App errors in renderers or hooks show a dash and are logged once; they never break the table. Row values, hook results and tones are escaped wherever they go into markup, attributes included; so are column keys, filter keys and action ids in attributes. Column, filter and action labels still go in as given, as in 0.2.0. Row values are read through one guarded accessor (`read` in engine.ts). App values become text through guarded paths: `textOfValue` (never throws) and guarded `String()` calls in `nameOf`, `rowKey` and the rank lookup. The built-in text, badge and tags cells use `toText`, which can throw inside the renderer guard, so the cell shows a dash. The table never copies or replaces the app's rows array, except that a `removes` action replaces it with a filtered copy, as in 0.2.0. `reindex` works out each row's key once (`rowKey`, or a server page's keys from `checkAnswer`, carried over by the row itself after an action), skips rows that aren't objects or whose id `String()` can't turn into text (with a warning, once each time rows are given), and then drops rows that went from the selection. Drawing and actions use those cached keys (`keyOf`); a row with none (`keyOf` gives null) is never drawn or picked, and a `removes` action keeps it in the list. A server page fails unless every row is an object with a string or finite-number id. Every key is a row's id as `String()` gives it: a row with no id has the key "undefined", as in 0.2.0 (with a warning), and nothing else is made up.
- **Menus check that their subject still exists before drawing,** and actions never run on zero rows.
- **The table's look must not change by accident.** Compare screenshots before and after any CSS change.

## How changes are made

- Every bug fix comes with a test that fails before the fix and passes after.
- Larger changes get an independent code review (one that only sees the diff) before they're merged. 0.2 went through seven rounds.
- `main` only gets reviewed work. Work in progress lives on a branch.
- Write in plain British English, in comments and docs alike.

## Status

- 0.2.0 is on `main` (13 review rounds). Known small issues are GitHub issues #1–#9; #1–#3 (crashes from odd values or throwing hooks) come first, in 0.2.1.
- 0.2.1 (fixes for #1–#6) is on the local branch `fix-0.2.1`, not yet reviewed or pushed.
- The package isn't published to npm yet; install from GitHub with `npm i github:missingfoot/nice-tables`.
- After 0.2 merges, jamessparkes.com switches from its own copy of the table to this package, keeping only its site-specific extras.
