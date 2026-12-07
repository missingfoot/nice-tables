// nice-tables: one config-driven table. mountTable() puts a table in an element; mountTableTabs() puts several
// behind folder tabs, loading each the first time its tab is picked. Both return a function that takes it away again.

import { fillTable, keptRows, type TableConfig, type TableInstance } from './engine';
import type { Labels } from './labels';
import { tableMarkup, uniqueId } from './markup';

export { icon } from './engine';
export { avatarPresets, type AvatarConfig, type AvatarPreset } from './engine';
export type {
  Action, CardContent, Column, DateFilter, ExportRequest, Filter, FilterCondition, Id, Row, SavedView, Sort, TableConfig,
  TableInstance, TablePage, TableQuery, TableState, TableStateInput, Value, ViewPreset, ViewState,
} from './engine';
export { cells, dateFormats, dateOf, escape, formatDate, type DateFormat, type DateUnit, html, type CellContent, type CellContext, type CellRenderer, type CellType, type ImageOptions } from './cells';
export { defaultLabels, type Labels } from './labels';
export { tableMarkup } from './markup';

/**
 * Puts a table in `root` and wires it up. Returns its instance: methods to read and change it, and itself a function
 * that removes it (so it can be used as an unmount function, as in 0.1). If `root` already holds the table's markup
 * (it has `[data-dt-search]`, as from tableMarkup() inside an element with class "dt"), that markup is filled in as it
 * is, and left in place when the table is removed.
 */
export function mountTable(root: HTMLElement, config: TableConfig): TableInstance {
  if (root.querySelector('[data-dt-search]')) return fillTable(root, config);
  const el = blankTable(config.labels);
  if (config.name) { el.setAttribute('role', 'region'); el.setAttribute('aria-label', config.name); }
  root.append(el);
  const table = fillTable(el, config);
  const destroy = () => { table.destroy(); el.remove(); };
  return Object.assign(destroy, { ...table, destroy });
}

/** An empty table, ready to fill */
function blankTable(labels?: Partial<Labels>) {
  const el = document.createElement('div');
  el.className = 'dt';
  el.innerHTML = tableMarkup(uniqueId(), labels);
  return el;
}

export type TableTab = {
  /** The tab's label, like "Referrals" */
  name: string;
  /** A number shown after the name, like how many rows there are. Left out, it's filled in once the tab's data loads */
  count?: number;
  /** The tab's table. Called the first time the tab is picked (and again if it's picked again later), so it can load lazily */
  load: () => TableConfig | Promise<TableConfig>;
};

/** A tab from a table's config: its name (or its plural noun, capitalised) and its number of rows (those the table keeps) */
function asTab(t: TableTab | TableConfig): TableTab {
  if ('load' in t) return t;
  const name = t.name ?? t.noun[1].charAt(0).toUpperCase() + t.noun[1].slice(1);
  return { name, count: t.rows ? keptRows(t.rows).length : undefined, load: () => t };
}

export type TableTabsOptions = {
  /** What the tabs are, for screen readers (default "Data in the table below") */
  label?: string;
  /** Each tab: a TableTab that loads its table when picked, or a TableConfig, named by its `name` (or its plural noun) and counted by its rows */
  tabs: (TableTab | TableConfig)[];
  /** Which tab starts selected (default the first) */
  selected?: number;
};

/** Mounted tabs. Call it (or destroy()) to remove them */
export type TableTabsInstance = {
  (): void;
  destroy(): void;
  /** Picks a tab, as a click on it would */
  select(index: number): void;
  /** The selected tab's index */
  selected(): number;
  /** The table on show, once its data has loaded */
  table(): TableInstance | null;
};

/**
 * Folder tabs on top of a table: the selected tab joins the table below it, and picking another swaps its data in
 * (with click, or the arrow keys, Home and End once a tab has focus). Returns its instance, itself a function that
 * removes them.
 */
export function mountTableTabs(root: HTMLElement, options: TableTabsOptions): TableTabsInstance {
  const { label = 'Data in the table below' } = options;
  const tabs = options.tabs.map(asTab);
  const first = Math.min(Math.max(options.selected ?? 0, 0), tabs.length - 1);
  const id = uniqueId('dt-tabs');
  const panelId = `${id}-panel`;
  const stopAll = new AbortController();
  const { signal } = stopAll;

  // Folder tabs on top of the table: the selected one joins the table below it
  const bar = document.createElement('div');
  bar.className = 'dt-ftabs';
  bar.setAttribute('role', 'tablist');
  bar.setAttribute('aria-label', label);
  const tabList = tabs.map((t, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dt-ftab';
    b.id = `${id}-tab-${i}`;
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-controls', panelId);
    b.setAttribute('aria-selected', String(i === first));
    b.tabIndex = i === first ? 0 : -1;
    b.append(t.name);
    const n = document.createElement('span');
    n.className = 'dt-ftab-count';
    if (t.count !== undefined) n.textContent = String(t.count);
    b.append(n);
    return b;
  });
  bar.append(...tabList);

  // The table, as the panel the selected tab controls
  const panel = (i: number) => {
    const el = blankTable();
    el.id = panelId;
    el.setAttribute('role', 'tabpanel');
    el.setAttribute('aria-labelledby', tabList[i].id);
    return el;
  };
  let table = panel(first);
  root.append(bar, table);

  let current: TableInstance | null = null;
  const stop = () => { current?.destroy(); current = null; };
  let loading = 0;
  // Each tab's data loads when it's shown. A slow one that finishes after another tab was picked is dropped
  const load = async (i: number) => {
    const ticket = ++loading;
    const config = await tabs[i].load();
    if (ticket !== loading || signal.aborted) return;
    current = fillTable(table, config);
    const count = tabList[i].querySelector('.dt-ftab-count')!;
    // A server-mode table's count isn't known up front: give the tab a count to show one. The table's own rows, less
    // any it left out
    if (tabs[i].count === undefined && config.rows) count.textContent = String(current.getRows().length);
  };

  // A tab swaps in its data, on fresh markup
  const choose = (tab: HTMLElement) => {
    if (tab.getAttribute('aria-selected') === 'true') return;
    const i = tabList.indexOf(tab as HTMLButtonElement);
    tabList.forEach((b) => { b.setAttribute('aria-selected', String(b === tab)); b.tabIndex = b === tab ? 0 : -1; });
    stop();
    const next = panel(i);
    table.replaceWith(next);
    table = next;
    void load(i);
  };
  bar.addEventListener('click', (e) => {
    const tab = (e.target as HTMLElement).closest<HTMLElement>('.dt-ftab');
    if (tab) choose(tab);
  }, { signal });
  // Arrow keys move between tabs, as screen reader users expect from tabs; Home and End go to the first and last
  bar.addEventListener('keydown', (e) => {
    const i = tabList.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    const n = tabList.length;
    const to = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    tabList[to].focus();
    choose(tabList[to]);
  }, { signal });

  void load(first);
  const destroy = () => {
    stopAll.abort();
    stop();
    bar.remove();
    table.remove();
  };
  return Object.assign(destroy, {
    destroy,
    select: (i: number) => { if (tabList[i]) choose(tabList[i]); },
    selected: () => tabList.findIndex((b) => b.getAttribute('aria-selected') === 'true'),
    table: () => current,
  });
}
