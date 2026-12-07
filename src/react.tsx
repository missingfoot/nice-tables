// React wrappers: each renders an empty element and mounts the table (or the tabs and their table) into it after
// render, then takes it away on unmount. The table keeps its own state, so a new `config` (or `tabs`) object starts
// it afresh: make it once (useMemo, or outside the component) rather than on every render.

import { useEffect, useRef, type CSSProperties } from 'react';
import { mountTable, mountTableTabs, type TableTab } from './index';
import type { TableConfig } from './engine';

export type DataTableProps = {
  config: TableConfig;
  className?: string;
  style?: CSSProperties;
};

/** One table. The wrapper is a plain div; the table goes inside it */
export function DataTable({ config, className, style }: DataTableProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => mountTable(ref.current!, config), [config]);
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
