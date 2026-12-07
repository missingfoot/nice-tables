// Unit tests for the parts that don't need a browser: the built-in cells. Runs on the built package (dist), with
// `npm test` (after the build). Plain Node, no test framework
import vm from 'node:vm';
import { cells, dateOf, defaultLabels } from '../dist/index.js';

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
check('dates: timestamps and Date objects are shown as dates; strings, even ISO ones, are text', () => {
  const d = cells.date();
  const t = Date.UTC(2025, 2, 1);
  for (const v of [t, new Date(t)]) expect(out(d, v) === '1 Mar', `${String(v)}: ${out(d, v)}`);
  for (const v of [String(t), 'TBC', '2025-03-01', '2025-03-01T00:00:00Z']) expect(out(d, v) === v, `${v}: ${out(d, v)}`);
  for (const v of [NaN, Infinity, new Date('nope')]) expect(out(d, v).includes('–'), `${String(v)}: ${out(d, v)}`);
});
console.log('Dates');
check('numbers and Dates (from any realm) are dates; strings, date-library objects and out-of-range numbers are not, and nothing throws', () => {
  const t = Date.UTC(2025, 2, 1);
  expect(dateOf(t) === t && dateOf(new Date(t)) === t, 'number or Date');
  expect(dateOf(vm.runInNewContext(`new Date(${t})`)) === t, 'a Date from another realm');
  const dayjsLike = { valueOf: () => t, toISOString: () => new Date(t).toISOString(), toISO: () => new Date(t).toISOString() };
  const revoked = Proxy.revocable({}, {}); revoked.revoke();
  const hostile = { get [Symbol.toStringTag]() { throw new Error('no'); } };
  for (const v of ['2025-03-01', '2025-03-01T09:30:00Z', String(t), '', dayjsLike, 1.7e18, -1.7e18, Infinity, NaN, new Date('nope'), true, [t], null, undefined, revoked.proxy, hostile])
    expect(Number.isNaN(dateOf(v)), `${typeof v === 'object' && v ? 'an object' : String(v)} read as a date`);
  expect(dateOf(8.64e15) === 8.64e15 && dateOf(-8.64e15) === -8.64e15, 'the ends of the range');
  expect(out(cells.date(), 1.7e18).includes('–'), `1.7e18 shows ${out(cells.date(), 1.7e18)}`);
});
check('Dates in text, badge and tags cells show as ISO dates, not their long text, whatever the year', () => {
  const t = Date.UTC(2025, 2, 1);
  expect(out(cells.text(), new Date(t)) === '2025-03-01', `text: ${out(cells.text(), new Date(t))}`);
  expect(out(cells.text(), new Date(Date.UTC(2025, 2, 1, 9, 30))) === '2025-03-01T09:30:00.000Z', `text with a time: ${out(cells.text(), new Date(Date.UTC(2025, 2, 1, 9, 30)))}`);
  const far = new Date(Date.UTC(20000, 0, 2));
  expect(out(cells.text(), far) === '+020000-01-02', `year 20000: ${out(cells.text(), far)}`);
  expect(out(cells.badge(), new Date(t)).includes('>2025-03-01<'), `badge: ${out(cells.badge(), new Date(t))}`);
  expect(out(cells.tags(), [new Date(t), 'x']).includes('>2025-03-01<'), `tags: ${out(cells.tags(), [new Date(t), 'x'])}`);
});
check('a badge shows a list joined with commas, as the text cell does', () => {
  expect(out(cells.badge(), ['a', 'b']).includes('>a, b<'), `badge: ${out(cells.badge(), ['a', 'b'])}`);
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
