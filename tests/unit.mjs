// Unit tests for the parts that don't need a browser: the built-in cells. Runs on the built package (dist), with
// `npm test` (after the build). Plain Node, no test framework
import { execFileSync } from 'node:child_process';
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
check('dates: timestamps, Date objects and ISO strings are shown as dates; digits in a string and other text are not', () => {
  const d = cells.date();
  const t = Date.UTC(2025, 2, 1);
  for (const v of [t, new Date(t), '2025-03-01', '2025-03-01T00:00:00Z']) expect(out(d, v) === '1 Mar', `${String(v)}: ${out(d, v)}`);
  expect(out(d, String(t)) === String(t), `a string of digits: ${out(d, String(t))}`);
  expect(out(d, 'TBC') === 'TBC', `text: ${out(d, 'TBC')}`);
  for (const v of [NaN, Infinity, new Date('nope')]) expect(out(d, v).includes('–'), `${String(v)}: ${out(d, v)}`);
});
console.log('Dates');
// What dateOf makes of each: the same in every time zone (checked below in Berlin and Los Angeles too)
const readings = () => Object.fromEntries(['2025-03-01', '2025-03-01T09:30', '2025-03-01 09:30', '2025-03-01T09:30:00+01:00',
  '2025-03-01T09:30:00+0100', '2025-03-01T09:30:00.250Z', 'Week 12', 'Phase 2', '2025/03/01', '03/04/2025', 'March 1, 2025',
  '1700000000000', '20250301', ''].map((s) => [s, dateOf(s)]));
check('only ISO 8601 strings are dates, read as UTC when they have no offset', () => {
  const got = readings();
  const want = { '2025-03-01': Date.UTC(2025, 2, 1), '2025-03-01T09:30': Date.UTC(2025, 2, 1, 9, 30), '2025-03-01 09:30': Date.UTC(2025, 2, 1, 9, 30),
    '2025-03-01T09:30:00+01:00': Date.UTC(2025, 2, 1, 8, 30), '2025-03-01T09:30:00+0100': Date.UTC(2025, 2, 1, 8, 30), '2025-03-01T09:30:00.250Z': Date.UTC(2025, 2, 1, 9, 30, 0, 250) };
  for (const [s, t] of Object.entries(got)) {
    if (s in want) expect(t === want[s], `${s}: ${t}, not ${want[s]}`);
    else expect(Number.isNaN(t), `"${s}" read as a date (${t})`);
  }
});
check('dates read the same in Berlin and Los Angeles', () => {
  const here = JSON.stringify(readings());
  const script = `import('${new URL('../dist/index.js', import.meta.url).href}').then(({ dateOf }) => console.log(JSON.stringify(Object.fromEntries(${JSON.stringify(Object.keys(readings()))}.map((s) => [s, dateOf(s)])))))`;
  for (const TZ of ['Europe/Berlin', 'America/Los_Angeles']) {
    const there = execFileSync(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, TZ } }).toString().trim();
    expect(there === here, `${TZ}: ${there}`);
  }
});
check('numbers, Dates (from any realm) and dayjs-style objects are dates; out-of-range numbers are not, and nothing throws', () => {
  const t = Date.UTC(2025, 2, 1);
  expect(dateOf(t) === t && dateOf(new Date(t)) === t, 'number or Date');
  expect(dateOf(vm.runInNewContext(`new Date(${t})`)) === t, 'a Date from another realm');
  expect(dateOf({ valueOf: () => t, toISOString: () => new Date(t).toISOString() }) === t, 'a dayjs-style object');
  expect(Number.isNaN(dateOf({ valueOf: () => t })), 'an object with only valueOf');
  for (const v of [1.7e18, -1.7e18, Infinity, NaN, new Date('nope'), true, [t]]) expect(Number.isNaN(dateOf(v)), `${String(v)} read as a date`);
  expect(out(cells.date(), 1.7e18).includes('–'), `1.7e18 shows ${out(cells.date(), 1.7e18)}`);
});
check('Dates in text and badge cells show as ISO dates, not their long text', () => {
  const t = Date.UTC(2025, 2, 1);
  expect(out(cells.text(), new Date(t)) === '2025-03-01', `text: ${out(cells.text(), new Date(t))}`);
  expect(out(cells.text(), new Date(Date.UTC(2025, 2, 1, 9, 30))) === '2025-03-01T09:30:00.000Z', `text with a time: ${out(cells.text(), new Date(Date.UTC(2025, 2, 1, 9, 30)))}`);
  expect(out(cells.badge(), new Date(t)).includes('>2025-03-01<'), `badge: ${out(cells.badge(), new Date(t))}`);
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
