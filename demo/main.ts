// The demo: one table, the same data behind folder tabs, and the React wrappers, with a light / dark switch
import '../src/tables.css';
import { mountTable, mountTableTabs, type Action, type Row, type TableTab } from '../src/index';
import books from './data/books';
import projects from './data/projects';
import referrals from './data/referrals';
import serverReferrals, { answer, server, through } from './data/server';
import tasks from './data/tasks';
import { mountReact, mountReactTable } from './react-demo';

// Each tab's table is made when its tab is picked. load can return a promise too, like a fetch or a dynamic import;
// with no count, the tab's number appears once its data has loaded
const tabs: TableTab[] = [
  { name: 'Referrals', count: 64, load: referrals },
  { name: 'Tasks', load: async () => tasks() },
];

const single = mountTable(document.getElementById('single')!, referrals());
mountTableTabs(document.getElementById('tabs')!, { label: 'Data in the table below', tabs });

// Control from the app: the instance's methods, its events, and saved views kept in localStorage
const viewsKey = 'nice-tables-demo-views';
const kept = (() => { try { return JSON.parse(localStorage.getItem(viewsKey) ?? 'null'); } catch { return null; } })();
const readout = document.getElementById('control-readout')!;
const said = { state: '', selection: '', clicked: '' };
const show = () => { readout.textContent = [said.state, said.selection, said.clicked].filter(Boolean).join('\n'); };
const base = referrals();
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
let booked = 0;   // how many times Mark booked has run
// For the tests: how long the control table's actions take, and how many rows each apply was given
const timing = { booked: 400, letter: 200 };
const applied: { table: string; action: string; rows: number }[] = [];
const counted = (table: string, actions: Action[]): Action[] => actions.map((a) => (a.apply
  ? { ...a, apply: (picked: Row[], option?: string) => { applied.push({ table, action: a.id, rows: picked.length }); return a.apply!(picked, option); } }
  : a));
const control = mountTable(document.getElementById('control')!, {
  ...base,
  // A filter with no column of its own: the area each referral comes from
  rows: base.rows!.map((r, i) => ({ ...r, area: i % 2 ? 'South' : 'North' })),
  filters: [...base.filters, { key: 'area', label: 'Area', options: ['North', 'South'] }],
  // The search looks in the date too: as YYYY-MM-DD and as day and month ("2 Dec")
  search: [...base.search, 'received'],
  initialViews: kept ?? undefined,
  actions: counted('control', [
    ...base.actions.filter((a) => a.id !== 'booked'),
    {
      id: 'booked', label: 'Mark booked', icon: 'done',
      // As if saving to a server first: the table waits, then redraws
      apply: async (picked) => { booked++; await wait(timing.booked); await through('actions'); picked.forEach((x) => (x.status = 'Booked')); },
      done: () => 'marked as booked',
      disabled: (x) => x.status === 'Booked',
    },
    { id: 'letter', label: 'Send letter', icon: 'export', apply: async () => { await wait(timing.letter); await through('actions'); throw new Error('The demo letter service is always down'); }, done: () => 'sent a letter' },
  ]),
  onStateChange: (s) => {
    const filters = Object.entries(s.filters).filter(([, c]) => c.values.length || c.text).map(([k, c]) => `${k} ${c.op} ${c.values.join('/') || c.text}`);
    said.state = `state: view "${s.view}", page ${s.page + 1}, search "${s.search}", sort ${s.sort.map((x) => `${x.key} ${x.dir === 1 ? 'up' : 'down'}`).join(', ')}${filters.length ? `, ${filters.join(', ')}` : ''}`;
    show();
  },
  onSelectionChange: (ids) => { said.selection = `selected: ${ids.length ? ids.join(', ') : 'none'}`; show(); },
  onViewsChange: (views) => { try { localStorage.setItem(viewsKey, JSON.stringify(views)); } catch { /* private browsing: not kept */ } },
  onRowClick: (row) => { said.clicked = `clicked: ${row.name}`; show(); },
});
document.querySelectorAll<HTMLButtonElement>('[data-control]').forEach((b) => b.addEventListener('click', () => {
  const what = b.dataset.control;
  if (what === 'urgent') control.setState({ filters: { urgency: ['Critical', 'High'] }, sort: { key: 'received', dir: 1 } });
  if (what === 'select') control.setSelection(control.getRows().slice(0, 3).map((r) => r.id));
  if (what === 'clear') control.clearSelection();
  if (what === 'add') {
    const rows = control.getRows();
    const id = Math.max(...rows.map((r) => Number(r.id))) + 1;
    control.setRows([{ ...rows[0], id, name: `New Patient ${id}`, received: rows[0].received, status: 'Unassigned', assigned: 'Unassigned' }, ...rows]);
  }
  if (what === 'reset') control.setState({ view: 'All', search: '', filters: {}, sort: base.sort });
  if (what === 'forget') { try { localStorage.removeItem(viewsKey); } catch { /* nothing kept */ } control.setViews(base.views.map((v) => ({ name: v.name, state: { filters: v.filters } }))); }
}));

// Server mode: the readout shows what the pretend server was asked, and what an export of the whole view would send
const serverOut = document.getElementById('server-readout')!;
const serverLog: string[] = [];
server.onLog = (line) => {
  serverLog.unshift(line);
  serverOut.textContent = `${server.asked} queries, ${server.aborted} cancelled\n${serverLog.slice(0, 4).join('\n')}`;
};
const serverSelections: { ids: unknown[]; rows: unknown[] }[] = [];   // what onSelectionChange said (for the smoke test)
const serverConfig = serverReferrals();
const serverTable = mountTable(document.getElementById('server')!, {
  ...serverConfig,
  actions: counted('server', serverConfig.actions ?? []),
  onSelectionChange: (ids, rows) => { serverSelections.push({ ids, rows: rows.map((r) => r.id) }); },
  onExport: (csv, rows, request) => {
    if (request.query) server.onLog(`export ${request.which}: the server would export ${answer(request.query).length} rows`);
    else server.onLog(`export ${request.which}: ${rows.length} rows, ${csv.length} characters of CSV`);
  },
});
// The instances, to try in the browser's console (and for the smoke test)
// mountTable is here for the tests, to make a table of their own
Object.assign(window, { demoTables: { mountTable, single, control, server: serverTable, source: server, booked: () => booked, serverSelections, timing, applied } });
document.querySelector<HTMLInputElement>('[data-server-fail]')!.addEventListener('change', (e) => {
  server.fail = (e.target as HTMLInputElement).checked;
});

// Custom cells
mountTable(document.getElementById('cells')!, projects());

// Avatars and images
const avatars = mountTable(document.getElementById('avatars')!, books());
Object.assign((window as unknown as { demoTables: object }).demoTables, { avatars, mountTableTabs, mountReactTable });

// Settings: a locale for dates and numbers, a page size with choices, and some of the words changed
mountTable(document.getElementById('settings')!, {
  ...tasks(),
  locale: 'de-DE',
  pageSize: 10,
  pageSizes: [10, 25, 50],
  labels: {
    search: 'Suchen',
    searchLabel: () => 'Aufgaben durchsuchen',
    filters: 'Filter',
    view: 'Ansicht',
    export: 'Exportieren',
    range: (from, to, total) => `${from}–${to} von ${total}`,
    page: (page, pages) => `Seite ${page} von ${pages}`,
    selected: (n) => `${n} ausgewählt`,
    noMatch: () => 'Keine Aufgaben gefunden.',
  },
});
mountReact(document.getElementById('react')!, tabs);

// Light and dark: the tables follow data-theme on <html>
document.querySelectorAll<HTMLButtonElement>('[data-theme-pick]').forEach((b) => b.addEventListener('click', () => {
  document.documentElement.dataset.theme = b.dataset.themePick;
  document.querySelectorAll('[data-theme-pick]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
}));
