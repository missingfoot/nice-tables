// Every word the table shows, in one place, so an app can reword or translate them. Pass some or all of them as
// `labels` in the config; anything left out stays in English. Counts and anything with a value in it are functions.

export type Labels = {
  // The bar
  search: string;
  /** The search box's label for screen readers, like "Search referrals" */
  searchLabel: (plural: string) => string;
  clearSearch: string;
  filters: string;
  view: string;
  export: string;
  /** The menu's name for screen readers */
  menu: string;

  // Chips and the empty state
  clearAll: string;
  clearFilters: string;
  /** Shown when nothing matches, like "No referrals match." */
  noMatch: (plural: string) => string;
  removeFilter: (label: string) => string;
  loading: string;
  /** Shown when a server-mode table couldn't load, like "Couldn't load the referrals." */
  loadFailed: (plural: string) => string;
  retry: string;
  /** A filter's values couldn't be fetched */
  valuesFailed: string;
  /** Server mode: the app was asked to export the view or all rows */
  exportStarted: string;

  // The table
  selectAllOnPage: string;
  select: (name: string) => string;
  actionsFor: (name: string) => string;
  actions: string;
  columnOptions: (label: string) => string;
  resetSortAndColumns: string;

  // The footer
  /** "1–25 of 64" */
  range: (from: number, to: number, total: number) => string;
  noResults: string;
  /** "Page 1 of 3" */
  page: (page: number, pages: number) => string;
  previousPage: string;
  nextPage: string;
  goToPage: string;
  /** A page in the pages menu, like "Page 2" */
  pageN: (page: number) => string;
  go: string;
  rowsPerPage: string;

  // Selection
  /** "3 selected" */
  selected: (n: number) => string;
  selectAll: string;
  clear: string;
  /** One and many of the table's noun, like "1 referral" and "3 referrals" */
  count: (n: number, noun: [string, string]) => string;

  // Saved views
  all: string;
  viewName: string;
  save: string;
  changed: string;
  addView: string;
  saveChanges: string;
  discardChanges: string;
  rename: string;
  deleteView: string;
  saved: (view: string) => string;
  deleted: (view: string) => string;
  backTo: (view: string) => string;
  resetAll: string;
  resetSort: string;
  resetOrder: string;
  resetWidths: string;
  showHidden: string;
  resetFrozen: string;

  // Filters
  searchFilters: string;
  values: string;
  noMatchingFilters: string;
  removeAllFilters: string;
  removeThisFilter: string;
  noMatches: string;
  /** A filter's values search box, like "Search status" */
  searchValues: (label: string) => string;
  typeText: string;
  condition: (label: string) => string;
  is: string;
  isNot: string;
  contains: string;
  doesNotContain: string;
  /** How a chip shows "is not": "not Booked, Archived" */
  notValues: (values: string) => string;
  /** How a chip shows text filters: contains “x” */
  containsText: (text: string) => string;
  lacksText: (text: string) => string;

  // Dates
  today: string;
  last7Days: string;
  last30Days: string;
  thisMonth: string;
  lastMonth: string;
  customRange: string;
  from: string;
  to: string;
  pickADate: string;
  apply: string;
  fromDate: (date: string) => string;
  untilDate: (date: string) => string;

  // The View menu
  layout: string;
  rows: string;
  cards: string;
  sort: string;
  freezeColumns: string;
  none: string;
  columns: string;
  alwaysShown: string;
  density: string;
  comfortable: string;
  compact: string;
  thenBy: string;
  /** "then Received", for the second sort level onwards */
  then: (label: string) => string;
  ascending: string;
  descending: string;
  asc: string;
  desc: string;
  switchDirection: (dir: string) => string;
  removeFromSortNamed: (label: string) => string;

  // A column's menu
  sortAscending: string;
  sortDescending: string;
  addToSort: string;
  removeFromSort: string;
  filter: string;
  moveLeft: string;
  moveRight: string;
  freezeColumn: string;
  unfreezeColumn: string;
  resetWidth: string;
  hideColumn: string;

  // Export
  exportAsCsv: string;
  selectedRows: string;
  currentView: string;
  currentPage: string;
  allRows: (plural: string) => string;
  /** "Exported 64 referrals" */
  exported: (count: string) => string;
  /** When an action fails: "Couldn't finish Archive" */
  actionFailed: (label: string) => string;
  /** When an action's done hook throws: "Archive: done for 3 referrals" */
  actionDone?: (label: string, who: string) => string;

  // Cells
  yes: string;
  no: string;
  /** A rating's text for screen readers: "4 out of 5" */
  outOf: (value: number, max: number) => string;
};

export const defaultLabels: Labels = {
  search: 'Search',
  searchLabel: (plural) => `Search ${plural}`,
  clearSearch: 'Clear search',
  filters: 'Filters',
  view: 'View',
  export: 'Export',
  menu: 'Table options',

  clearAll: 'Clear all',
  clearFilters: 'Clear filters',
  noMatch: (plural) => `No ${plural} match.`,
  removeFilter: (label) => `Remove ${label} filter`,
  loading: 'Loading…',
  loadFailed: (plural) => `Couldn't load the ${plural}.`,
  retry: 'Try again',
  valuesFailed: "Couldn't load these values.",
  exportStarted: 'Export started',

  selectAllOnPage: 'Select all on this page',
  select: (name) => `Select ${name}`,
  actionsFor: (name) => `Actions for ${name}`,
  actions: 'Actions',
  columnOptions: (label) => `${label} column options`,
  resetSortAndColumns: 'Reset sort and columns',

  range: (from, to, total) => `${from}–${to} of ${total}`,
  noResults: '0 results',
  page: (page, pages) => `Page ${page} of ${pages}`,
  previousPage: 'Previous page',
  nextPage: 'Next page',
  goToPage: 'Go to page',
  pageN: (page) => `Page ${page}`,
  go: 'Go',
  rowsPerPage: 'Rows per page',

  selected: (n) => `${n} selected`,
  selectAll: 'Select all',
  clear: 'Clear',
  count: (n, noun) => `${n} ${n === 1 ? noun[0] : noun[1]}`,

  all: 'All',
  viewName: 'View name',
  save: 'Save',
  changed: 'Changed',
  addView: 'Add view',
  saveChanges: 'Save changes',
  discardChanges: 'Discard changes',
  rename: 'Rename',
  deleteView: 'Delete view',
  saved: (view) => `${view} saved`,
  deleted: (view) => `${view} deleted`,
  backTo: (view) => `Back to ${view}`,
  resetAll: 'Reset all',
  resetSort: 'Reset sort',
  resetOrder: 'Reset column order',
  resetWidths: 'Reset column widths',
  showHidden: 'Show hidden columns',
  resetFrozen: 'Reset frozen columns',

  searchFilters: 'Search filters',
  values: 'Values',
  noMatchingFilters: 'No matching filters',
  removeAllFilters: 'Remove all filters',
  removeThisFilter: 'Remove filter',
  noMatches: 'No matches',
  searchValues: (label) => `Search ${label.toLowerCase()}`,
  typeText: 'Type some text',
  condition: (label) => `${label} condition`,
  is: 'is',
  isNot: 'is not',
  contains: 'contains',
  doesNotContain: "doesn't contain",
  notValues: (values) => `not ${values}`,
  containsText: (text) => `contains “${text}”`,
  lacksText: (text) => `doesn't contain “${text}”`,

  today: 'Today',
  last7Days: 'Last 7 days',
  last30Days: 'Last 30 days',
  thisMonth: 'This month',
  lastMonth: 'Last month',
  customRange: 'Custom range',
  from: 'From',
  to: 'To',
  pickADate: 'Pick a date',
  apply: 'Apply',
  fromDate: (date) => `From ${date}`,
  untilDate: (date) => `Until ${date}`,

  layout: 'Layout',
  rows: 'Rows',
  cards: 'Cards',
  sort: 'Sort',
  freezeColumns: 'Freeze columns',
  none: 'None',
  columns: 'Columns',
  alwaysShown: 'Always shown',
  density: 'Density',
  comfortable: 'Comfortable',
  compact: 'Compact',
  thenBy: 'Then by',
  then: (label) => `then ${label}`,
  ascending: 'Ascending',
  descending: 'Descending',
  asc: 'Asc',
  desc: 'Desc',
  switchDirection: (dir) => `${dir}, switch direction`,
  removeFromSortNamed: (label) => `Remove ${label} from sort`,

  sortAscending: 'Sort ascending',
  sortDescending: 'Sort descending',
  addToSort: 'Add to sort',
  removeFromSort: 'Remove from sort',
  filter: 'Filter',
  moveLeft: 'Move left',
  moveRight: 'Move right',
  freezeColumn: 'Freeze column',
  unfreezeColumn: 'Unfreeze column',
  resetWidth: 'Reset width',
  hideColumn: 'Hide column',

  exportAsCsv: 'Export as CSV',
  selectedRows: 'Selected rows',
  currentView: 'Current view',
  currentPage: 'Current page',
  allRows: (plural) => `All ${plural}`,
  exported: (count) => `Exported ${count}`,
  actionFailed: (label) => `Couldn't finish ${label}`,
  actionDone: (label, who) => `${label}: done for ${who}`,

  yes: 'Yes',
  no: 'No',
  outOf: (value, max) => `${value} out of ${max}`,
};
