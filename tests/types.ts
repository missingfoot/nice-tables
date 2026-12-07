// Type checks, run by `npm run typecheck` (nothing here runs). Each line must compile
import { defaultLabels, type Column, type Labels, type Row } from '../src/index';

// exportValue can give a list made of the row's values
export const names: Column = { key: 'name', label: 'Name', exportValue: (r: Row) => [r.first, r.last] };
// ... and a Date, a number, text or nothing
export const others: Column[] = [
  { key: 'a', label: 'A', exportValue: () => new Date(0) },
  { key: 'b', label: 'B', exportValue: () => 14 },
  { key: 'c', label: 'C', exportValue: (r) => String(r.id) },
  { key: 'd', label: 'D', exportValue: () => null },
];

// Labels without actionDone (added in 0.2.1) are still Labels: it's optional, so older full sets of words compile
const { actionDone: _unused, ...older } = defaultLabels;
export const olderLabels: Labels = older;
