import type { Row, TableConfig } from '../../src/index';
import { day, random, today } from './shared';

// Tasks on a made-up team's board: things rather than people, so square avatars with each project's letters
export default function tasks(): TableConfig {
  const r = random(42);
  const verbs = ['Fix', 'Redesign', 'Write tests for', 'Tidy up', 'Speed up', 'Document', 'Review', 'Add filters to'];
  const things = ['the sign-in page', 'the settings screen', 'search results', 'the export', 'notifications', 'the onboarding', 'the invoice view', 'empty states', 'the date picker', 'error messages'];
  const projects = ['Web app', 'Mobile', 'Billing', 'Help centre'];
  const owners = ['Nobody', 'Robin Hale', 'Kit Walker', 'Jo Ashby', 'Max Penn'];
  const rows: Row[] = Array.from({ length: 38 }, (_, i) => {
    const status = r.pick(['To do', 'To do', 'Doing', 'In review', 'Done']);
    const p = r.next();
    return {
      id: `T-${101 + i}`,   // ids can be strings
      task: `${r.pick(verbs)} ${r.pick(things)}`,
      project: r.pick(projects),
      status,
      priority: p < 0.15 ? 'Urgent' : p < 0.45 ? 'High' : 'Normal',
      due: today - 10 * day + Math.floor(r.next() * 30) * day,
      owner: status === 'To do' && r.next() < 0.5 ? 'Nobody' : r.pick(owners.slice(1)),
      estimate: r.pick([1, 2, 3, 5, 8]),
    };
  });

  return {
    name: 'Tasks',
    noun: ['task', 'tasks'],
    title: 'task',
    avatar: 'square',
    initials: (x) => String(x.project).split(' ').map((w) => w[0]).join('').toUpperCase(),
    rows,
    columns: [
      { key: 'task', label: 'Task' },
      { key: 'project', label: 'Project' },
      { key: 'status', label: 'Status', type: 'badge' },
      { key: 'priority', label: 'Priority', type: 'badge' },
      { key: 'due', label: 'Due', type: 'date' },
      { key: 'owner', label: 'Owner', empty: 'Nobody' },
      { key: 'estimate', label: 'Estimate', format: (v) => `${v} h` },
    ],
    filters: [
      { key: 'status', label: 'Status', options: ['To do', 'Doing', 'In review', 'Done'], dots: true },
      { key: 'priority', label: 'Priority', options: ['Urgent', 'High', 'Normal'], dots: true },
      { key: 'project', label: 'Project', options: projects },
      { key: 'owner', label: 'Owner', options: owners },
    ],
    date: { key: 'due', label: 'Due', today: today + 20 * day, earliest: today - 10 * day },
    tone: { 'To do': 'grey', Doing: 'yellow', 'In review': 'purple', Done: 'green', Urgent: 'red', High: 'orange', Normal: 'grey' },
    rank: { priority: { Urgent: 0, High: 1, Normal: 2 }, status: { 'To do': 0, Doing: 1, 'In review': 2, Done: 3 } },
    search: ['task', 'project', 'owner'],
    sort: { key: 'due', dir: 1 },
    views: [
      { name: 'Open', filters: { status: ['To do', 'Doing', 'In review'] } },
      { name: 'By priority', sort: [{ key: 'priority', dir: 1 }, { key: 'due', dir: 1 }] },
    ],
    card: {
      sub: (x) => `${x.project} · ${x.owner === 'Nobody' ? 'No owner' : x.owner}`,
      badges: (x) => [String(x.status), ...(x.priority !== 'Normal' ? [String(x.priority)] : [])],
      corner: (x) => `${x.estimate} h`,
    },
    actions: [
      {
        id: 'owner', label: 'Give to', icon: 'person', options: owners,
        apply: (picked, who) => picked.forEach((x) => (x.owner = who!)),
        done: (who) => (who === 'Nobody' ? 'given to nobody' : `given to ${who}`),
      },
      {
        id: 'done', label: 'Mark done', icon: 'done',
        apply: (picked) => picked.forEach((x) => (x.status = 'Done')),
        done: () => 'marked as done',
        disabled: (x) => x.status === 'Done',
      },
      { id: 'delete', label: 'Delete', icon: 'trash', removes: true, done: () => 'deleted' },
    ],
  };
}
