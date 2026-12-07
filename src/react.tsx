// React wrappers: each renders an empty element and mounts the table (or the tabs and their table) into it after
// render, then takes it away on unmount. The table keeps its own state, so a new `config` (or `tabs`) object starts
// it afresh: make it once (useMemo, or outside the component) rather than on every render.
// A column's `render` and the card's hooks may return React elements here: each is drawn into its cell with its own
// React root, which is unmounted when the cell is drawn again or the table goes.

import { forwardRef, isValidElement, useEffect, useImperativeHandle, useRef, type CSSProperties, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { CellContent, CellContext } from './cells';
import type { CardContent, Column, Id, Row, SavedView, TableConfig, TableInstance, TableState, Value } from './engine';
import { mountTable, mountTableTabs, type TableTab, type TableTabsInstance } from './index';

/** A column whose `render` may also return a React element */
export type ReactColumn = Omit<Column, 'render'> & {
  render?: (value: Value, row: Row, ctx: CellContext) => CellContent | ReactElement;
};
/** A TableConfig whose cells and card may also return React elements */
export type ReactTableConfig = Omit<TableConfig, 'columns' | 'card'> & {
  columns: ReactColumn[];
  card: {
    sub?: (r: Row, ctx: CellContext) => CardContent | ReactElement;
    badges?: (r: Row, ctx: CellContext) => (string | Node | ReactElement)[] | Node | ReactElement;
    corner?: (r: Row, ctx: CellContext) => CardContent | ReactElement;
    render?: (r: Row, ctx: CellContext) => CellContent | ReactElement;
  };
};

// A React element, drawn into a span of its own; anything else as it is
function draw<T>(out: T | ReactElement, ctx: CellContext): T | HTMLElement {
  if (!isValidElement(out)) return out as T;
  const host = document.createElement('span');
  host.className = 'dt-react';
  const root = createRoot(host);
  root.render(out);
  // Unmounted a moment later, so it never happens while React is itself rendering
  ctx.onCleanup(() => setTimeout(() => root.unmount()));
  return host;
}

/** The config with every React element turned into a DOM node the table can use */
export function withReact(config: ReactTableConfig): TableConfig {
  const { card } = config;
  return {
    ...config,
    columns: config.columns.map((c) => {
      const render = c.render;
      return render ? { ...c, render: (v: Value, r: Row, ctx: CellContext) => draw(render(v, r, ctx), ctx) } : (c as Column);
    }),
    card: {
      sub: card.sub && ((r, ctx) => draw(card.sub!(r, ctx), ctx)),
      badges: card.badges && ((r, ctx) => {
        const b = card.badges!(r, ctx);
        return Array.isArray(b) ? b.map((x) => draw(x, ctx)) : draw(b, ctx);
      }),
      corner: card.corner && ((r, ctx) => draw(card.corner!(r, ctx), ctx)),
      render: card.render && ((r, ctx) => draw(card.render!(r, ctx), ctx)),
    },
  };
}

export type DataTableProps = {
  config: ReactTableConfig;
  /** The rows, if they change: new rows go in with setRows, keeping the table's state (a new config starts it afresh) */
  rows?: Row[];
  onStateChange?: (state: TableState) => void;
  onSelectionChange?: (ids: Id[], rows: Row[]) => void;
  onViewsChange?: (views: SavedView[]) => void;
  onRowClick?: (row: Row, event: MouseEvent) => void;
  className?: string;
  style?: CSSProperties;
};

const methods = ['setRows', 'getRows', 'getState', 'setState', 'getSelection', 'getSelectedRows', 'setSelection', 'clearSelection', 'getViews', 'setViews', 'refresh'] as const;

/** One table. The wrapper is a plain div; the table goes inside it. Its ref is the table's instance (see TableInstance),
 *  which stays the same object even when a new config starts the table afresh */
export const DataTable = forwardRef<TableInstance, DataTableProps>(function DataTable({ config, rows, className, style, ...events }, ref) {
  const el = useRef<HTMLDivElement>(null);
  const table = useRef<TableInstance | null>(null);
  // The latest callbacks, so new functions on each render don't start the table afresh
  const latest = useRef(events);
  latest.current = events;
  const firstRows = useRef(rows);

  useImperativeHandle(ref, () => {
    const destroy = () => table.current?.destroy();
    const handle = Object.fromEntries(methods.map((m) => [m, (...args: unknown[]) => (table.current?.[m] as ((...a: unknown[]) => unknown) | undefined)?.(...args)]));
    // root is read when it's asked for (Object.assign would copy what it was now, before the table exists)
    Object.assign(destroy, handle, { destroy });
    Object.defineProperty(destroy, 'root', { get: () => table.current?.root, enumerable: true });
    return destroy as unknown as TableInstance;
  }, []);

  useEffect(() => {
    const t = mountTable(el.current!, {
      ...withReact(config),
      ...(firstRows.current ? { rows: firstRows.current } : {}),
      // Each event goes to the prop if there is one, else to the config's own handler
      onStateChange: (s) => (latest.current.onStateChange ?? config.onStateChange)?.(s),
      onSelectionChange: (ids, r) => (latest.current.onSelectionChange ?? config.onSelectionChange)?.(ids, r),
      onViewsChange: (v) => (latest.current.onViewsChange ?? config.onViewsChange)?.(v),
      // Always wired, so an onRowClick prop given on a later render works too; ignored while there's none
      onRowClick: (r, e) => (latest.current.onRowClick ?? config.onRowClick)?.(r, e),
    });
    table.current = t;
    return () => { t(); if (table.current === t) table.current = null; };
  }, [config]);

  // Rows only look clickable while something listens
  const clickable = !!(events.onRowClick ?? config.onRowClick);
  useEffect(() => { table.current?.root.toggleAttribute('data-row-click', clickable); }, [clickable, config]);

  // New rows go in without starting afresh
  useEffect(() => {
    // Only rows it doesn't have already: not the ones it was last given (or mounted with), and not its own list (after
    // a removes action the table has a new list; giving that back changes nothing)
    if (rows && table.current && rows !== firstRows.current && rows !== table.current.getRows()) table.current.setRows(rows);
    firstRows.current = rows;
  }, [rows]);

  return <div ref={el} className={className} style={style} />;
});

export type DataTableTabsProps = {
  /** Each tab: a TableTab that loads its table when picked, or a TableConfig */
  tabs: (TableTab | TableConfig)[];
  /** What the tabs are, for screen readers (default "Data in the table below") */
  label?: string;
  /** Which tab starts selected (default the first) */
  selected?: number;
  className?: string;
  style?: CSSProperties;
};

/** Folder tabs with a table under them, one dataset per tab. Its ref is the tabs' instance (select a tab, reach the table) */
export const DataTableTabs = forwardRef<TableTabsInstance, DataTableTabsProps>(function DataTableTabs({ tabs, label, selected, className, style }, ref) {
  const el = useRef<HTMLDivElement>(null);
  const inst = useRef<TableTabsInstance | null>(null);
  useImperativeHandle(ref, () => {
    const destroy = () => inst.current?.destroy();
    return Object.assign(destroy, {
      destroy,
      select: (i: number) => inst.current?.select(i),
      selected: () => inst.current?.selected() ?? -1,
      table: () => inst.current?.table() ?? null,
    });
  }, []);
  useEffect(() => {
    const t = mountTableTabs(el.current!, { tabs, label, selected });
    inst.current = t;
    return () => { t(); inst.current = null; };
  }, [tabs, label, selected]);
  return <div ref={el} className={className} style={style} />;
});

export type { TableConfig, TableInstance, TableTab, TableTabsInstance };
