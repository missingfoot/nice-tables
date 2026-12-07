import { cells, html, type CellRenderer, type Row, type TableConfig } from '../../src/index';
import { day, random, today } from './shared';

// Made-up projects, to show the cells: money, progress bars, stars, tags, links, yes or no, a custom score and a
// column worked out from others

/** A score from 1 to 5 as five numbered steps, filled up to the score: like stars, but with numbers */
export const score: CellRenderer = (v) => {
  const n = Number(v);
  return html`<span class="score" role="img" aria-label="${`Score ${n} out of 5`}">${[1, 2, 3, 4, 5].map((i) => html`<span${i <= n ? html` class="on"` : ''}>${i}</span>`)}</span>`;
};

/** Health, worked out from progress and the due date */
export const health = (r: Row) => {
  const left = ((r.due as number) - today) / day;
  return (r.progress as number) >= 100 ? 'Done' : left < 14 && (r.progress as number) < 70 ? 'At risk' : 'On track';
};

export default function projects(): TableConfig {
  const r = random(5);
  const names = ['Atlas', 'Beacon', 'Cobalt', 'Driftwood', 'Ember', 'Fable', 'Granite', 'Harbour', 'Iris', 'Juniper', 'Kestrel', 'Lantern', 'Meadow', 'Nimbus', 'Orchard', 'Pebble', 'Quill', 'Rowan', 'Saffron', 'Thistle', 'Umber', 'Vesper', 'Willow', 'Yarrow'];
  const leads = ['Robin Hale', 'Kit Walker', 'Jo Ashby', 'Max Penn', 'Sam Ellis'];
  const tagSets = ['Design', 'Research', 'Web', 'Mobile', 'Data', 'Ops'];
  const rows: Row[] = names.map((name, i) => {
    const tags = tagSets.filter(() => r.next() < 0.3);
    return {
      id: i + 1,
      name,
      lead: r.pick(leads),
      budget: Math.round(5 + r.next() * 95) * 1000,
      progress: r.next() < 0.15 ? 100 : Math.round(r.next() * 95),
      score: 1 + Math.floor(r.next() * 5),
      rating: Math.round(r.next() * 5),
      tags: tags.length ? tags : [r.pick(tagSets)],
      public: r.next() < 0.5,
      due: today + Math.floor(r.next() * 80 - 10) * day,
      site: `https://example.com/${name.toLowerCase()}`,
    };
  });

  return {
    name: 'Projects',
    noun: ['project', 'projects'],
    title: 'name',
    avatar: 'square',
    rows,
    columns: [
      { key: 'name', label: 'Project' },
      { key: 'lead', label: 'Lead' },
      // Worked out from other values: the column says how it sorts, filters and exports too
      {
        key: 'health', label: 'Health',
        render: (_v, row, ctx) => cells.badge()(health(row), row, ctx),
        sortValue: (row) => ['At risk', 'On track', 'Done'].indexOf(health(row)),
        filterValue: health,
        searchValue: health,
        exportValue: health,
      },
      { key: 'progress', label: 'Progress', type: 'progress' },
      { key: 'score', label: 'Score', render: score, width: 150 },
      { key: 'rating', label: 'Rating', type: 'rating' },
      { key: 'budget', label: 'Budget', type: 'currency' },
      { key: 'tags', label: 'Tags', type: 'tags' },
      { key: 'public', label: 'Public', type: 'boolean', align: 'center' },
      { key: 'due', label: 'Due', type: 'date' },
      { key: 'site', label: 'Site', render: cells.link({ text: (row) => `${String(row.name).toLowerCase()}.example`, newTab: true }) },
    ],
    filters: [
      { key: 'health', label: 'Health', options: ['On track', 'At risk', 'Done'], dots: true },
      { key: 'tags', label: 'Tags', options: tagSets },
      { key: 'lead', label: 'Lead', options: leads },
    ],
    date: { key: 'due', label: 'Due', today: today + 70 * day, earliest: today - 10 * day },
    tone: { 'On track': 'green', 'At risk': 'red', Done: 'blue', Design: 'purple', Research: 'yellow', Web: 'blue', Mobile: 'orange', Data: 'green', Ops: 'grey' },
    search: ['name', 'lead', 'tags', 'health'],
    sort: { key: 'due', dir: 1 },
    views: [{ name: 'At risk', filters: { health: ['At risk'] } }],
    // The card drawn by the app: a DOM node with the name, health, lead and progress
    card: {
      render: (x, ctx) => {
        const el = document.createElement('div');
        el.className = 'project-card';
        // Built-in cells can go inside html``: what they return is already escaped
        el.innerHTML = html`<div class="project-card-top"><strong>${x.name}</strong>${cells.badge()(health(x), x, ctx)}</div><div class="project-card-sub">${x.lead}</div>${cells.progress()(x.progress, x, ctx)}`;
        return el;
      },
    },
    actions: [{ id: 'archive', label: 'Archive', icon: 'archive', removes: true, done: () => 'archived' }],
  };
}
