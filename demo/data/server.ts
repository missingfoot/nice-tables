// Server mode: a pretend server holding 50,000 referrals. It answers each query after a short delay, as a real one
// would over the network, doing the searching, filtering, sorting and paging itself. It can be told to fail, to show
// the table's Try again
import type { Row, TableConfig, TablePage, TableQuery } from '../../src/index';
import { bigPractices, bigRows, bigStatuses, bigUrgencies } from './big';
import { day, today } from './shared';

let db: Row[] | null = null;
const data = () => (db ??= bigRows(50000, 23));
const urgencyRank: Record<string, number> = { Critical: 0, High: 1, Standard: 2 };

export const server = {
  /** Every answer fails while this is on */
  fail: false,
  /** Every answer is undefined, not a page, while this is on (for the tests: a source with a bug) */
  malformed: false,
  /** The first row of each answer has a value that throws when drawn (for the tests: a bug in the app, not the source) */
  throwing: false,
  /** The first row of each answer is null (for the tests: a source with a bug) */
  nullRow: false,
  /** The first row of each answer has a bigint id (for the tests: ids are strings or numbers) */
  bigintId: false,
  /** Each answer's rows can't be read: reading them throws (for the tests: a source with a bug) */
  unreadable: false,
  /** How long Mark booked and Archive take, in ms */
  bookTime: 300,
  /** How long an answer takes, in ms; null for 250–600ms, like a network */
  delay: null as number | null,
  /** Queries asked, and how many of them the table gave up on (aborted) because a newer one came along */
  asked: 0,
  aborted: 0,
  onLog: (_line: string) => {},
  /** Holds back answers (or the actions' work) until released, so a test decides what finishes first */
  hold(which: Gate) {
    if (gates[which]) return;
    let release!: () => void;
    gates[which] = { open: new Promise<void>((done) => (release = done)), release };
  },
  release(which: Gate) { const g = gates[which]; gates[which] = null; g?.release(); },
};
type Gate = 'answers' | 'actions';
const gates: Record<Gate, { open: Promise<void>; release: () => void } | null> = { answers: null, actions: null };

const wait = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('Aborted', 'AbortError')); }, { once: true });
});
// Waits while the gate is held (or until the query is given up on)
export async function through(which: Gate, signal?: AbortSignal) {
  while (gates[which]) {
    const open = gates[which]!.open;
    await new Promise<void>((resolve, reject) => {
      open.then(resolve);
      signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
      if (signal?.aborted) reject(new DOMException('Aborted', 'AbortError'));
    });
  }
}

// What the server does with a query: the same rules as the table's own, written out here as a server would
export function answer(q: Omit<TableQuery, 'signal' | 'page' | 'pageSize'>): Row[] {
  const term = q.search.toLowerCase();
  const text = (v: unknown) => String(v ?? '').toLowerCase();
  const out = data().filter((r) => {
    if (term && !`${r.name} ${r.practice} ${r.doctor}`.toLowerCase().includes(term)) return false;
    if (q.dates) {
      const [from, to] = q.dates;
      const t = r.received as number;
      // The last day is all of that day, as in the table
      if ((from !== null && t < from) || (to !== null && t >= to + day)) return false;
    }
    for (const [key, c] of Object.entries(q.filters)) {
      const v = String(r[key] ?? '');
      if (c.op === 'is' && !c.values.includes(v)) return false;
      if (c.op === 'not' && c.values.includes(v)) return false;
      if (c.op === 'has' && !text(v).includes(c.text.trim().toLowerCase())) return false;
      if (c.op === 'lacks' && text(v).includes(c.text.trim().toLowerCase())) return false;
    }
    return true;
  });
  const val = (r: Row, key: string) => (key === 'urgency' ? urgencyRank[String(r.urgency)] ?? 99 : (r[key] as string | number));
  return out.sort((a, b) => {
    for (const { key, dir } of q.sort) {
      const x = val(a, key), y = val(b, key);
      if (x !== y) return (x < y ? -1 : 1) * dir;
    }
    return (b.received as number) - (a.received as number);
  });
}

async function source(q: TableQuery): Promise<TablePage> {
  const n = ++server.asked;
  q.signal.addEventListener('abort', () => { server.aborted++; server.onLog(`#${n} aborted (a newer query replaced it)`); }, { once: true });
  await wait(server.delay ?? 250 + Math.random() * 350, q.signal);
  await through('answers', q.signal);
  if (server.fail) throw new Error('The demo server is down (as asked)');
  if (server.malformed) return undefined as unknown as TablePage;
  const all = answer(q);
  server.onLog(`#${n} page ${q.page + 1}, ${q.pageSize} a page: ${all.length} match${q.search ? `, search "${q.search}"` : ''}`);
  // Copies, as they'd arrive over the network
  const rows = all.slice(q.page * q.pageSize, (q.page + 1) * q.pageSize).map((r) => ({ ...r }));
  if (server.nullRow) (rows as unknown[])[0] = null;
  if (server.unreadable) return { get rows(): Row[] { throw new Error('A demo answer that can\'t be read'); }, total: all.length };
  if (server.bigintId && rows[0]) (rows[0] as Record<string, unknown>).id = BigInt(7);
  if (server.throwing && rows[0]) rows[0].doctor = { toString: () => { throw new Error('A demo value that throws when drawn (as asked)'); } } as unknown as string;
  return { rows, total: all.length };
}

export default function serverReferrals(): TableConfig {
  return {
    name: 'Referrals on a server',
    noun: ['referral', 'referrals'],
    title: 'name',
    layout: 'rows',
    source,
    columns: [
      { key: 'name', label: 'Patient' },
      { key: 'urgency', label: 'Urgency', type: 'badge' },
      { key: 'received', label: 'Received', type: 'date' },
      { key: 'status', label: 'Status', type: 'badge' },
      { key: 'practice', label: 'Referring practice' },
      { key: 'doctor', label: 'Doctor' },
    ],
    filters: [
      { key: 'status', label: 'Status', options: bigStatuses, dots: true },
      { key: 'urgency', label: 'Urgency', options: bigUrgencies, dots: true },
      // Fetched the first time the filter is opened
      { key: 'practice', label: 'Referring practice', options: async () => { await wait(400); return bigPractices; } },
    ],
    date: { key: 'received', label: 'Received', today, earliest: today - 400 * day },
    tone: {
      Critical: 'red', High: 'orange', Standard: 'grey',
      Unassigned: 'grey', Unprocessed: 'yellow', 'In progress': 'blue', 'Awaiting reply': 'purple', Booked: 'green',
    },
    rank: { urgency: urgencyRank },
    search: ['name', 'practice', 'doctor'],
    sort: { key: 'received', dir: -1 },
    views: [{ name: 'Urgent', filters: { urgency: ['Critical', 'High'] } }],
    card: { sub: (r) => String(r.practice), badges: (r) => [String(r.urgency), String(r.status)] },
    actions: [
      {
        id: 'book', label: 'Mark booked', icon: 'done', done: () => 'marked booked',
        // The server changes its rows; the table asks for the page again afterwards
        apply: async (rows) => {
          await wait(server.bookTime);
          await through('actions');
          const ids = new Set(rows.map((r) => r.id));
          for (const r of data()) if (ids.has(r.id)) r.status = 'Booked';
        },
      },
      {
        id: 'archive', label: 'Archive', icon: 'archive', removes: true, done: () => 'archived',
        apply: async (rows) => {
          await wait(server.bookTime);
          await through('actions');
          const ids = new Set(rows.map((r) => r.id));
          db = data().filter((r) => !ids.has(r.id));
        },
      },
    ],
  };
}
