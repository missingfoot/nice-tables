// Unit tests for the parts that don't need a browser: the built-in cells. Runs on the built package (dist), with
// `npm test` (after the build). Plain Node, no test framework
import { cells, defaultLabels } from '../dist/index.js';

const results = [];
function check(name, fn) {
  try { fn(); results.push(true); console.log(`  pass  ${name}`); }
  catch (e) { results.push(false); console.log(`  FAIL  ${name}\n        ${String(e.message || e).split('\n')[0]}`); }
}
function expect(ok, msg) { if (!ok) throw new Error(msg); }
const ctx = { column: { key: 'x', label: 'X' }, where: 'row', locale: 'en-GB', labels: defaultLabels, tone: () => 'grey', onCleanup() {} };
const out = (renderer, v) => String(renderer(v, { id: 1 }, ctx)).replace(/\s/g, ' ');

console.log('Cells');
check('links refuse javascript:, data: and vbscript:, however they are disguised', () => {
  const bad = [
    'javascript:alert(1)', 'JavaScript:alert(1)', ' javascript:alert(1)', 'java\tscript:alert(1)', 'java\nscript:alert(1)',
    'java\rscript:alert(1)', '\u0001javascript:alert(1)', '\u0000javascript:alert(1)', '\u001fjavascript:alert(1)',
    'jav\u0009ascript:alert(1)', '  \t\njavascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:msgbox(1)',
    'javascript\t:alert(1)',
    // Spaces JavaScript's trim() removes but a control-character strip doesn't
    '\u00a0javascript:alert(1)', '\ufeffjavascript:alert(1)', '\u2028javascript:alert(1)', '\u3000javascript:alert(1)',
  ];
  for (const href of bad) {
    const html = out(cells.link({ href: () => href, text: () => 'x' }), 'x');
    expect(!html.includes('href'), `kept a link for ${JSON.stringify(href)}: ${html}`);
  }
});
check('links keep web, mail, phone and same-site addresses', () => {
  const good = ['https://example.com/a?b=1', 'http://example.com', 'mailto:someone@example.com', 'tel:+441234567890', '/a/b', '#top', './x', '../y', 'page?q=1', 'My Doc:v2.pdf'];
  for (const href of good) {
    const html = out(cells.link({ href: () => href, text: () => 'x' }), 'x');
    expect(html.includes('href="'), `dropped ${href}: ${html}`);
  }
});
check('dates: timestamps, Date objects and ISO strings are shown as dates; digits in a string and other text are not', () => {
  const d = cells.date();
  const t = Date.UTC(2025, 2, 1);
  for (const v of [t, new Date(t), '2025-03-01', '2025-03-01T00:00:00Z']) expect(out(d, v) === '1 Mar', `${String(v)}: ${out(d, v)}`);
  expect(out(d, String(t)) === String(t), `a string of digits: ${out(d, String(t))}`);
  expect(out(d, 'TBC') === 'TBC', `text: ${out(d, 'TBC')}`);
  for (const v of [NaN, Infinity, new Date('nope')]) expect(out(d, v).includes('–'), `${String(v)}: ${out(d, v)}`);
});
check('currency takes fraction digits without throwing', () => {
  expect(out(cells.currency('GBP'), 1234.5) === '£1,235', `default: ${out(cells.currency('GBP'), 1234.5)}`);
  expect(out(cells.currency('GBP', { minimumFractionDigits: 2 }), 1234.5) === '£1,234.50', 'minimumFractionDigits: 2');
  expect(out(cells.currency('GBP', { maximumFractionDigits: 1 }), 1234.56) === '£1,234.6', 'maximumFractionDigits: 1');
  expect(out(cells.currency('EUR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), 5) === '€5.00', 'both');
});
check('number, money, stars, progress and dates show a dash for nothing, not 0', () => {
  const dash = '<span class="dt-dim">–</span>';
  const renderers = { number: cells.number(), currency: cells.currency(), rating: cells.rating(), progress: cells.progress(), date: cells.date() };
  for (const [name, r] of Object.entries(renderers)) {
    for (const v of [null, undefined, '', []]) expect(out(r, v) === dash, `${name}(${JSON.stringify(v)}) gave ${out(r, v)}`);
  }
  expect(out(cells.currency(), 0) === '£0', 'a real 0 should still show');
  expect(out(cells.number(), 0) === '0', 'a real 0 number');
});

const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
