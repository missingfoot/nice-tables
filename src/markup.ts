// The table's skeleton: the bar (search, Filters, View, Export), filter chips, the bulk bar, the scrolling area with
// the table, the card list and the empty state, the footer (saved views and paging), the toast and the menu.
// The engine (engine.ts) fills it in. Ids are made per table, so several can share a page.

import { defaultLabels, type Labels } from './labels';

let made = 0;
/** A fresh id prefix, unique on the page */
export const uniqueId = (prefix = 'dt') => `${prefix}-${++made}`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const svg = (d: string, cls = '') => `<svg${cls ? ` class="${cls}"` : ''} viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;

/** The inside of a table's root element (the one with class "dt"), with any of its words changed by `labels` */
export function tableMarkup(id = uniqueId(), labels: Partial<Labels> = {}): string {
  const L = { ...defaultLabels, ...labels };
  const t = (s: string) => esc(s);
  return `
  <div class="dt-bar">
    <label class="dt-search" for="${id}-search">
      ${svg('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>')}
      <span class="dt-visually-hidden" data-dt-search-label>${t(L.search)}</span>
      <input type="search" id="${id}-search" placeholder="${t(L.search)}" data-dt-search autocomplete="off" />
      <button type="button" class="dt-search-x" data-dt-search-x aria-label="${t(L.clearSearch)}">${svg('<path d="M7 7l10 10M17 7 7 17"/>')}</button>
    </label>
    <button type="button" class="dt-btn" data-dt-open="filters" aria-expanded="false" aria-haspopup="true" aria-label="${t(L.filters)}">
      ${svg('<path d="M4 7h16M7 12h10M10 17h4"/>')}<span class="dt-btn-label">${t(L.filters)}</span>
    </button>
    <button type="button" class="dt-btn" data-dt-open="view" aria-expanded="false" aria-haspopup="true" aria-label="${t(L.view)}">
      ${svg('<path d="M4 8h9M17 8h3M4 16h3M11 16h9"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/>')}<span class="dt-btn-label">${t(L.view)}</span>
    </button>
    <button type="button" class="dt-btn dt-btn-export" data-dt-open="export" aria-expanded="false" aria-haspopup="true" aria-label="${t(L.export)}">
      ${svg('<path d="M12 4v11m-4-4 4 4 4-4M5 19h14"/>')}<span class="dt-btn-label">${t(L.export)}</span>${svg('<path d="m7 10 5 5 5-5"/>', 'dt-btn-chevron')}
    </button>
  </div>
  <div class="dt-chips" data-dt-chips hidden></div>
  <div class="dt-bulk" data-dt-bulk hidden></div>
  <div class="dt-scroll" data-dt-scroll>
    <table class="dt-table">
      <thead data-dt-head></thead>
      <tbody data-dt-body></tbody>
    </table>
    <ul class="dt-list" data-dt-list></ul>
    <p class="dt-empty" data-dt-empty hidden><span data-dt-empty-text></span> <button type="button" data-dt-clear>${t(L.clearFilters)}</button></p>
  </div>
  <div class="dt-foot">
    <div class="dt-views" data-dt-views></div>
    <div class="dt-pager">
      <span class="dt-range" data-dt-range></span>
      <button type="button" class="dt-page" data-dt-page="prev" aria-label="${t(L.previousPage)}">${svg('<path d="m14 6-6 6 6 6"/>')}</button>
      <button type="button" class="dt-page-label" data-dt-page-label aria-haspopup="true" aria-expanded="false"></button>
      <button type="button" class="dt-page" data-dt-page="next" aria-label="${t(L.nextPage)}">${svg('<path d="m10 6 6 6-6 6"/>')}</button>
    </div>
  </div>
  <p class="dt-toast" data-dt-toast role="status" aria-live="polite"></p>
  <div class="dt-menu" id="${id}-menu" data-dt-menu hidden role="dialog" aria-label="${t(L.menu)}"></div>
`;
}
