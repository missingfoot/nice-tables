// The React wrappers, rendered into the demo page
import { StrictMode, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { DataTable, DataTableTabs } from '../src/react';
import type { TableTab } from '../src/index';
import projects from './data/projects';
import tasks from './data/tasks';

// A cell drawn by React: the score as a meter
function Score({ value }: { value: number }) {
  return (
    <span className="score" role="img" aria-label={`Score ${value} out of 5`} data-react-score>
      {[1, 2, 3, 4, 5].map((i) => <span key={i} className={i <= value ? 'on' : undefined}>{i}</span>)}
    </span>
  );
}

function App({ tabs }: { tabs: TableTab[] }) {
  // Made once: a new config would start the table afresh
  const config = useMemo(() => tasks(), []);
  const withScores = useMemo(() => {
    const p = projects();
    return { ...p, columns: p.columns.map((c) => (c.key === 'score' ? { ...c, render: (v: unknown) => <Score value={Number(v)} /> } : c)) };
  }, []);
  return (
    <>
      <div data-react-single><DataTable config={config} /></div>
      <div data-react-cells style={{ marginTop: 32 }}><DataTable config={withScores} /></div>
      <div data-react-tabs style={{ marginTop: 32 }}><DataTableTabs tabs={tabs} label="Data in the React table below" selected={1} /></div>
    </>
  );
}

export function mountReact(el: HTMLElement, tabs: TableTab[]) {
  createRoot(el).render(<StrictMode><App tabs={tabs} /></StrictMode>);
}
