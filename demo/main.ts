// The demo: one table, the same data behind folder tabs, and the React wrappers, with a light / dark switch
import '../src/tables.css';
import { mountTable, mountTableTabs, type TableTab } from '../src/index';
import referrals from './data/referrals';
import tasks from './data/tasks';
import { mountReact } from './react-demo';

// Each tab's table is made when its tab is picked. load can return a promise too, like a fetch or a dynamic import;
// with no count, the tab's number appears once its data has loaded
const tabs: TableTab[] = [
  { name: 'Referrals', count: 64, load: referrals },
  { name: 'Tasks', load: async () => tasks() },
];

mountTable(document.getElementById('single')!, referrals());
mountTableTabs(document.getElementById('tabs')!, { label: 'Data in the table below', tabs });
mountReact(document.getElementById('react')!, tabs);

// Light and dark: the tables follow data-theme on <html>
document.querySelectorAll<HTMLButtonElement>('[data-theme-pick]').forEach((b) => b.addEventListener('click', () => {
  document.documentElement.dataset.theme = b.dataset.themePick;
  document.querySelectorAll('[data-theme-pick]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
}));
