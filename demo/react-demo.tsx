// The React wrappers, rendered into the demo page
import { StrictMode, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { DataTable, DataTableTabs } from '../src/react';
import type { TableTab } from '../src/index';
import tasks from './data/tasks';

function App({ tabs }: { tabs: TableTab[] }) {
  // Made once: a new config would start the table afresh
  const config = useMemo(() => tasks(), []);
  return (
    <>
      <div data-react-single><DataTable config={config} /></div>
      <div data-react-tabs style={{ marginTop: 32 }}><DataTableTabs tabs={tabs} label="Data in the React table below" selected={1} /></div>
    </>
  );
}

export function mountReact(el: HTMLElement, tabs: TableTab[]) {
  createRoot(el).render(<StrictMode><App tabs={tabs} /></StrictMode>);
}
