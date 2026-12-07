// React wrappers: each renders an empty element and mounts the table (or the tabs and their table) into it after
// render, then takes it away on unmount. The table keeps its own state, so a new `config` (or `tabs`) object starts
// it afresh: make it once (useMemo, or outside the component) rather than on every render.
// A column's `render` and the card's hooks may return React elements here: each is drawn into its cell with its own
// React root, which is unmounted when the cell is drawn again or the table goes.

import { isValidElement, useEffect, useRef, type CSSProperties, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { CellContent, CellContext } from './cells';
import type { CardContent, Column, Row, TableConfig, Value } from './engine';
import { mountTable, mountTableTabs, type TableTab } from './index';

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
  className?: string;
  style?: CSSProperties;
};

/** One table. The wrapper is a plain div; the table goes inside it */
export function DataTable({ config, className, style }: DataTableProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => mountTable(ref.current!, withReact(config)), [config]);
  return <div ref={ref} className={className} style={style} />;
}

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

/** Folder tabs with a table under them, one dataset per tab */
export function DataTableTabs({ tabs, label, selected, className, style }: DataTableTabsProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => mountTableTabs(ref.current!, { tabs, label, selected }), [tabs, label, selected]);
  return <div ref={ref} className={className} style={style} />;
}

export type { TableConfig, TableTab };
