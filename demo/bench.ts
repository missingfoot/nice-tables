// The benchmark: 50,000 local rows. Times typing a search, sorting by a header, selecting a row and paging, driving
// the table through its own controls so the same steps work on any version of the engine
import '../src/tables.css';
import { mountTable, type TableConfig } from '../src/index';
import { bigRows, bigPractices, bigStatuses, bigUrgencies } from './data/big';
import { day, today } from './data/shared';

const config: TableConfig = {
  noun: ['referral', 'referrals'],
  title: 'name',
  avatar: 'circle',
  layout: 'rows',
  rows: bigRows(50000),
  columns: [
    { key: 'name', label: 'Patient' },
    { key: 'urgency', label: 'Urgency', type: 'badge' },
    { key: 'received', label: 'Received', type: 'date' },
    { key: 'status', label: 'Status', type: 'badge' },
    { key: 'practice', label: 'Referring practice' },
    { key: 'doctor', label: 'Doctor' },
  ],
  filters: [
    { key: 'status', label: 'Status', options: bigStatuses },
    { key: 'urgency', label: 'Urgency', options: bigUrgencies },
    { key: 'practice', label: 'Referring practice', options: bigPractices },
  ],
  date: { key: 'received', label: 'Received', today, earliest: today - 400 * day },
  tone: {},
  rank: { urgency: { Critical: 0, High: 1, Standard: 2 } },
  search: ['name', 'practice', 'doctor'],
  sort: { key: 'received', dir: -1 },
  views: [],
  card: { sub: (r) => String(r.practice), badges: (r) => [String(r.status)] },
  actions: [],
  // Apply each keystroke at once, so the time measured is the work, not the wait
  searchDelay: 0,
};

const el = document.getElementById('table')!;
mountTable(el, config);
const $ = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!;
const time = (fn: () => void) => { const t = performance.now(); fn(); return performance.now() - t; };
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const round = (n: number) => Math.round(n * 10) / 10;

function type(q: string) {
  const input = $<HTMLInputElement>('[data-dt-search]');
  input.value = q;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function run() {
  await new Promise((r) => setTimeout(r, 300));
  const out: Record<string, number> = {};
  const runs = 7;
  // Warm up the sorting code on another column, so "first time" below is name's first sort, not the code's
  $<HTMLButtonElement>('[data-dt-sort="practice"]').click();
  $<HTMLButtonElement>('[data-dt-sort="received"]').click();
  $<HTMLButtonElement>('[data-dt-sort="received"]').click();
  const search: number[] = [], keystroke: number[] = [], sort: number[] = [], select: number[] = [], page: number[] = [], clear: number[] = [];
  for (let i = 0; i < runs; i++) {
    // Typing "lauren" a letter at a time, each one filtering all 50,000 rows
    let total = 0;
    for (const q of ['l', 'la', 'lau', 'laur', 'laure', 'lauren']) { const t = time(() => type(q)); total += t; keystroke.push(t); }
    search.push(total);
    clear.push(time(() => type('')));
    // Sorting all 50,000 rows by name, then back
    sort.push(time(() => $<HTMLButtonElement>('[data-dt-sort="name"]').click()));
    $<HTMLButtonElement>('[data-dt-sort="received"]').click();
    $<HTMLButtonElement>('[data-dt-sort="received"]').click();
    // Ticking one row's checkbox, which redraws the page
    const box = $<HTMLInputElement>('[data-dt-body] [data-dt-select]');
    select.push(time(() => { box.checked = !box.checked; box.dispatchEvent(new Event('change', { bubbles: true })); }));
    page.push(time(() => $<HTMLButtonElement>('[data-dt-page="next"]').click()));
    $<HTMLButtonElement>('[data-dt-page="prev"]').click();
  }
  out['type "lauren" (6 keystrokes, total)'] = round(median(search));
  out['one keystroke (median)'] = round(median(keystroke));
  out['clear the search'] = round(median(clear));
  out['sort by a header, first time'] = round(sort[0]);
  out['sort by a header (median)'] = round(median(sort));
  out['tick a row'] = round(median(select));
  out['next page'] = round(median(page));
  (window as unknown as { benchResult: unknown }).benchResult = out;
  document.getElementById('out')!.textContent = Object.entries(out).map(([k, v]) => `${k.padEnd(40)} ${v} ms`).join('\n');
  console.table(out);
}
run();
