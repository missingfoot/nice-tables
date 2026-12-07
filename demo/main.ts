// The demo: one table, the same data behind folder tabs, and the React wrappers, with a light / dark switch
import '../src/tables.css';
import { mountTable, mountTableTabs, type TableTab } from '../src/index';
import books from './data/books';
import projects from './data/projects';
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

// Custom cells
mountTable(document.getElementById('cells')!, projects());

// Avatars and images
mountTable(document.getElementById('avatars')!, books());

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
