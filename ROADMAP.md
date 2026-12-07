# Roadmap

What's planned for Nice Tables, roughly in order. Nothing here is promised; it moves as real apps use the table.

## 0.3: what finance and admin apps need on day one

- **Number filters:** greater than, less than and between, like "Amount over £500" or "between £100 and £1,000".
- **Totals row:** sum, average or count under any column, following the filters ("42 transactions, total £18,240").
- **Money formatting:** right-aligned figures with digits that line up, negatives in red or brackets, a fixed number of decimals, and a currency per row. The README should advise storing money in minor units (pence) to avoid rounding errors.
- **Grouping with subtotals:** group rows by month, category or account, with a subtotal under each group.
- **Copy and export for spreadsheets:** copy selected rows so they paste cleanly into Excel, and write the CSV with a byte order mark so Excel reads £ and accents.
- **Select all matching:** after ticking a whole page, offer "Select all 1,234 matching" for bulk actions (needs care in server mode).
- **Cards built from columns:**
  - Each column says where it goes on a card: `card: 'title' | 'corner' | 'line' | 'badge' | 'field' | false`.
  - Columns in the same place follow the column order.
  - View > Columns (hide or show) and Move left / Move right apply to cards too.
  - Sensible defaults when nothing is set: the title column as title, the date column in the corner, badge columns as badges and the next few columns as fields.
  - Custom cells look the same on cards.
  - `card.render` and the old `card.sub` / `card.badges` / `card.corner` keep working.
  - Later, maybe a separate card-only column list.

## 0.4: general polish

- Clickable rows that open a detail page or panel, with arrow keys to move between rows.
- Expandable rows (line items under an order or transaction).
- Undo for actions that remove rows ("Archived 3 · Undo") instead of "are you sure?".
- Filters, sort and view saved in the page address, so a link shows exactly the same table.
- Screen reader announcements after search, filter and sort ("42 results", "sorted by amount, descending").
- Filtering any date column by range, not just one per table.

## Later, only if people ask

- Editing cells in place.
- Virtual scrolling as an alternative to pages.
- Right-to-left languages.
- Print styles.

## Known small issues (from the 0.2 reviews)

- `cells.date()` used inside a card hook doesn't know the table's `unit: 'seconds'`; pass the unit yourself for now.
- With a `relative` date format and no `config.date.today`, the search text can go stale after midnight UTC until the rows change.
- The demo server's "contains" filter on the date column matches raw digits rather than the date words the table uses.
