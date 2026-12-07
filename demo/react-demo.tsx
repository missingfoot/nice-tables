// The React wrappers, rendered into the demo page
import { StrictMode, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DataTable, DataTableTabs } from '../src/react';
import { flushSync } from 'react-dom';
import type { Row, TableConfig, TableInstance, TableTab } from '../src/index';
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
  const [note, setNote] = useState('');
  // The projects, with a change handler in the config itself (not a prop), and a row click turned on later
  const withScores = useMemo(() => {
    const p = projects();
    return {
      ...p,
      columns: p.columns.map((c) => (c.key === 'score' ? { ...c, render: (v: unknown) => <Score value={Number(v)} /> } : c)),
      onStateChange: (s: { sort: { key: string }[] }) => setNote(`config heard: sorted by ${s.sort[0].key}`),
    };
  }, []);
  const table = useRef<TableInstance>(null);
  const cellsTable = useRef<TableInstance>(null);
  const [picked, setPicked] = useState(0);
  const [clickable, setClickable] = useState(false);
  return (
    <>
      <div className="controls">
        <button type="button" data-react-sort onClick={() => table.current?.setState({ sort: { key: 'task', dir: 1 } })}>Sort by task (through the ref)</button>
        <span data-react-picked>{picked} selected</span>
      </div>
      <div data-react-single><DataTable ref={table} config={config} onSelectionChange={(ids) => setPicked(ids.length)} /></div>
      <div className="controls" style={{ marginTop: 32 }}>
        <button type="button" data-react-root onClick={() => setNote(`root: ${cellsTable.current?.root?.className}`)}>Read the ref's root</button>
        <button type="button" data-react-clickable onClick={() => setClickable(true)}>Open projects on click</button>
        <span data-react-note>{note}</span>
      </div>
      <div data-react-cells><DataTable ref={cellsTable} config={withScores} onRowClick={clickable ? (r) => setNote(`opened ${r.name}`) : undefined} /></div>
      <div data-react-tabs style={{ marginTop: 32 }}><DataTableTabs tabs={tabs} label="Data in the React table below" selected={1} /></div>
    </>
  );
}

// For tests: a DataTable with rows given as a prop. Gives a function that takes it away, with `rows(next)` to render
// it again with other rows and `table` for its instance
export function mountReactTable(el: HTMLElement, config: TableConfig, rows: Row[]) {
  const root = createRoot(el);
  const ref = { current: null as TableInstance | null };
  const draw = (r: Row[]) => flushSync(() => root.render(<DataTable ref={ref} config={config} rows={r} />));
  draw(rows);
  return Object.assign(() => root.unmount(), { rows: draw, table: () => ref.current });
}

export function mountReact(el: HTMLElement, tabs: TableTab[]) {
  createRoot(el).render(<StrictMode><App tabs={tabs} /></StrictMode>);
}
