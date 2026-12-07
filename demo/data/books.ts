import { cells, type Row, type TableConfig } from '../../src/index';
import { day, random, today } from './shared';

// Made-up books with made-up covers, drawn here as SVGs: portrait pictures as avatars, falling back to initials for
// books without a cover (and for one whose cover fails to load), and a round picture of each author in a column

const svg = (body: string, w: number, h: number) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}`;
const cover = (title: string, hue: number) => svg(
  `<rect width="120" height="180" fill="hsl(${hue} 42% 42%)"/><rect x="12" y="16" width="96" height="2" fill="#fff" opacity=".55"/>` +
  `<text x="60" y="96" font-family="Georgia, serif" font-size="17" fill="#fff" text-anchor="middle">${title}</text>` +
  `<rect x="12" y="162" width="96" height="2" fill="#fff" opacity=".55"/>`, 120, 180);
const face = (hue: number) => svg(`<rect width="64" height="64" fill="hsl(${hue} 30% 86%)"/><circle cx="32" cy="25" r="12" fill="hsl(${hue} 30% 55%)"/><path d="M10 64c3-14 12-20 22-20s19 6 22 20Z" fill="hsl(${hue} 30% 55%)"/>`, 64, 64);

export default function books(): TableConfig {
  const r = random(3);
  const words = ['Salt', 'Lantern', 'Harbour', 'Winter', 'Orchard', 'Glass', 'River', 'Copper', 'Meadow', 'Ember', 'Stone', 'Feather'];
  const authors = [['Ada Brook', 20], ['Nils Varga', 200], ['Ines Moreau', 320], ['Tom Okoro', 140], ['Wren Hollis', 40]] as const;
  const genres = ['Novel', 'Stories', 'Poetry', 'Essays'];
  const rows: Row[] = Array.from({ length: 30 }, (_, i) => {
    const title = `${r.pick(words)} ${r.pick(['and', 'of', 'in'])} ${r.pick(words)}`;
    const [author, hue] = r.pick([...authors]);
    return {
      id: `B${i + 1}`,
      title,
      author,
      authorPhoto: face(hue),
      genre: r.pick(genres),
      // Every seventh book has no cover; one has a cover that won't load
      cover: i % 7 === 3 ? '' : i === 5 ? 'data:image/png;base64,AAAA' : cover(title.split(' ')[0], Math.floor(r.next() * 360)),
      pages: 120 + Math.floor(r.next() * 400),
      rating: 1 + Math.floor(r.next() * 5),
      // In seconds, as some APIs give them: the date config says so with unit
      published: (today - Math.floor(r.next() * 900) * day) / 1000,
    };
  });

  return {
    name: 'Books',
    noun: ['book', 'books'],
    title: 'title',
    // Portrait covers, two wide by three tall; shown in compact rows too, smaller
    avatar: {
      shape: 'rounded',
      ratio: '2/3',
      size: { comfortable: 36, compact: 24, card: 72 },
      image: (x) => (x.cover as string) || undefined,
    },
    layout: 'auto',
    rows,
    columns: [
      { key: 'title', label: 'Title' },
      { key: 'authorPhoto', label: '', render: cells.image({ ratio: 1, size: 26, shape: 'circle', alt: (x) => String(x.author) }), width: 56, sortValue: (x) => String(x.author), exportValue: (x) => String(x.author) },
      { key: 'author', label: 'Author' },
      { key: 'genre', label: 'Genre', type: 'badge' },
      { key: 'rating', label: 'Rating', type: 'rating' },
      { key: 'pages', label: 'Pages', type: 'number' },
      { key: 'published', label: 'Published', type: 'date', dateFormat: 'DD.MM.YYYY' },
    ],
    filters: [
      { key: 'genre', label: 'Genre', options: genres, dots: true },
      { key: 'author', label: 'Author', options: authors.map(([a]) => a) },
    ],
    date: { key: 'published', label: 'Published', unit: 'seconds', today, earliest: today - 900 * day },
    tone: { Novel: 'blue', Stories: 'green', Poetry: 'purple', Essays: 'orange' },
    search: ['title', 'author', 'genre'],
    sort: { key: 'published', dir: -1 },
    views: [],
    card: { sub: (x) => `${x.author} · ${x.pages} pages`, badges: (x) => [String(x.genre)] },
    actions: [],
  };
}
