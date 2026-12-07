// Unit tests for the parts that don't need a browser: the built-in cells. Runs on the built package (dist), with
// `npm test` (after the build). Plain Node, no test framework
import vm from 'node:vm';
import * as pkg from '../dist/index.js';
const { cells, dateFormats, dateOf, defaultLabels, formatDate } = pkg;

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
console.log('Date formats');
const at = Date.UTC(1989, 9, 23, 14, 5, 9);
const early = Date.UTC(2024, 2, 5, 0, 7, 3);   // single-digit day, month, hour and minute
check('every token, in UTC', () => {
  const want = { YYYY: ['1989', '2024'], YY: ['89', '24'], Q: ['4', '1'], MMMM: ['October', 'March'], MMM: ['Oct', 'Mar'], MM: ['10', '03'], M: ['10', '3'],
    DD: ['23', '05'], D: ['23', '5'], dddd: ['Monday', 'Tuesday'], ddd: ['Mon', 'Tue'], HH: ['14', '00'], H: ['14', '0'], hh: ['02', '12'], h: ['2', '12'],
    mm: ['05', '07'], ss: ['09', '03'], A: ['PM', 'AM'] };
  for (const [token, [a, b]] of Object.entries(want)) {
    expect(formatDate(at, token) === a, `${token}: ${formatDate(at, token)}, not ${a}`);
    expect(formatDate(early, token) === b, `${token} (early): ${formatDate(early, token)}, not ${b}`);
  }
});
check('[brackets] are literal, and so is anything that isn\'t a token', () => {
  const cases = { '[YYYY] YYYY': 'YYYY 1989', 'D [of] MMMM': '23 of October', '[Q]Q YYYY': 'Q4 1989', '[[x]': '[x', 'YYYY/ww': '1989/ww', '[]D': '23' };
  for (const [p, w] of Object.entries(cases)) expect(formatDate(at, p) === w, `${p}: ${formatDate(at, p)}, not ${w}`);
});
check('patterns from the brief', () => {
  const at0 = Date.UTC(1989, 9, 23, 14, 5);
  const cases = { 'DD.MM.YYYY': '23.10.1989', 'DD/MM/YY': '23/10/89', 'MMM D YYYY': 'Oct 23 1989', 'D MMM, HH:mm': '23 Oct, 14:05', 'dddd D MMMM YYYY': 'Monday 23 October 1989' };
  for (const [p, w] of Object.entries(cases)) expect(formatDate(at0, p) === w, `${p}: ${formatDate(at0, p)}`);
});
check('every named format', () => {
  const want = {
    ukShort: ['23/10/1989', '05/03/2024'], usShort: ['10/23/1989', '03/05/2024'], iso: ['1989-10-23', '2024-03-05'], dots: ['23.10.1989', '05.03.2024'],
    dashes: ['23-10-1989', '05-03-2024'], ukShortYear: ['23/10/89', '05/03/24'], usShortYear: ['10/23/89', '3/5/24'], dayMonthYear: ['23 Oct 1989', '5 Mar 2024'],
    monthDayYear: ['Oct 23, 1989', 'Mar 5, 2024'], ukLong: ['23 October 1989', '5 March 2024'], usLong: ['October 23, 1989', 'March 5, 2024'],
    ukFull: ['Monday 23 October 1989', 'Tuesday 5 March 2024'], usFull: ['Monday, October 23, 1989', 'Tuesday, March 5, 2024'],
    weekdayDayMonth: ['Mon 23 Oct', 'Tue 5 Mar'], monthYear: ['Oct 1989', 'Mar 2024'], longMonthYear: ['October 1989', 'March 2024'],
    monthYearNumbers: ['10/89', '03/24'], dayMonth: ['23 Oct', '5 Mar'], time: ['14:05', '00:07'], time12: ['2:05 PM', '12:07 AM'],
    timeSeconds: ['14:05:09', '00:07:03'], ukDateTime: ['23/10/1989 14:05', '05/03/2024 00:07'], usDateTime: ['Oct 23, 1989 2:05 PM', 'Mar 5, 2024 12:07 AM'],
    isoDateTime: ['1989-10-23 14:05', '2024-03-05 00:07'], year: ['1989', '2024'], quarter: ['Q4 1989', 'Q1 2024'],
  };
  expect(Object.keys(want).sort().join() === Object.keys(dateFormats).sort().join(), `untested: ${Object.keys(dateFormats).filter((k) => !(k in want))}`);
  for (const [name, [a, b]] of Object.entries(want)) {
    expect(formatDate(at, name) === a, `${name}: ${formatDate(at, name)}, not ${a}`);
    expect(formatDate(early, name) === b, `${name} (early): ${formatDate(early, name)}, not ${b}`);
  }
});
check('the locale styles follow the locale; the default is still "2 Dec"', () => {
  const gb = { short: '23/10/1989', medium: '23 Oct 1989', long: '23 October 1989', full: 'Monday, 23 October 1989' };
  const us = { short: '10/23/89', medium: 'Oct 23, 1989', long: 'October 23, 1989', full: 'Monday, October 23, 1989' };
  for (const k of Object.keys(gb)) {
    expect(formatDate(at, k, 'en-GB') === gb[k], `${k} en-GB: ${formatDate(at, k, 'en-GB')}`);
    expect(formatDate(at, k, 'en-US') === us[k], `${k} en-US: ${formatDate(at, k, 'en-US')}`);
  }
  expect(formatDate(at) === '23 Oct' && out(cells.date(), Date.UTC(2026, 11, 2)) === '2 Dec', 'default');
  expect(formatDate(at, 'MMMM', 'de-DE') === 'Oktober', `German month: ${formatDate(at, 'MMMM', 'de-DE')}`);
});
check('relative dates count days from today', () => {
  const today = Date.UTC(1989, 9, 23, 9);
  const cases = [[0, 'today'], [-1, 'yesterday'], [1, 'tomorrow'], [-3, '3 days ago'], [14, 'in 2 weeks'], [400, 'next year']];
  for (const [d, w] of cases) expect(formatDate(at + d * 864e5, 'relative', 'en-GB', today) === w, `${d}: ${formatDate(at + d * 864e5, 'relative', 'en-GB', today)}`);
});
check('cells.date takes a pattern, a name or Intl options; a column can set dateFormat and unit (seconds)', () => {
  const t = Date.UTC(1989, 9, 23);
  expect(out(cells.date('DD.MM.YYYY'), t) === '23.10.1989', `pattern: ${out(cells.date('DD.MM.YYYY'), t)}`);
  expect(out(cells.date('ukLong'), t) === '23 October 1989', 'name');
  expect(out(cells.date({ year: 'numeric' }), t) === '1989', 'options');
  const col = { ...ctx, column: { key: 'x', label: 'X', dateFormat: 'dots', unit: 'seconds' } };
  expect(String(cells.date()(625104000, {}, col)) === '23.10.1989', `seconds: ${cells.date()(625104000, {}, col)}`);
  expect(dateOf(625104000, 'seconds') === t && dateOf(new Date(t), 'seconds') === t, 'dateOf in seconds');
  expect(Number.isNaN(dateOf(8.64e15, 'seconds')), 'seconds out of range');
});
check('patterns use a month\'s name on its own, and numbers in Latin digits; locale styles write it grammatically', () => {
  const apr = Date.UTC(2025, 3, 3), sep = Date.UTC(2025, 8, 3);
  const cases = [['pl-PL', 'ukLong', sep, '3 wrzesień 2025'], ['ru-RU', 'ukLong', sep, '3 сентябрь 2025'], ['ca-ES', 'ukLong', apr, '3 abril 2025'],
    ['gd', 'ukLong', apr, '3 An Giblean 2025'], ['fi-FI-u-nu-arab', 'D MMMM', sep, '3 syyskuu'], ['ja-JP-u-nu-fullwide', 'D MMMM', apr, '3 ４月'],
    ['en-GB', 'ukLong', sep, '3 September 2025'], ['pl-PL', 'long', sep, '3 września 2025'], ['ru-RU', 'long', sep, '3 сентября 2025 г.']];
  for (const [l, f, t, w] of cases) expect(formatDate(t, f, l) === w, `${l} ${f}: ${formatDate(t, f, l)}, not ${w}`);
});
check('patterns are always Gregorian: the month name too, in a locale with another calendar', () => {
  const a = Date.UTC(2025, 8, 3), b = Date.UTC(2025, 8, 25), c = Date.UTC(2025, 9, 1);
  for (const [locale, order] of [['fa-IR', [a, b, c]], ['ar-SA-u-ca-islamic-umalqura', [c, b, a]]]) {
    for (const t of order) {
      const month = new Intl.DateTimeFormat(locale, { month: 'long', calendar: 'gregory', timeZone: 'UTC' }).format(t);
      const want = `${new Date(t).getUTCDate()} ${month} 2025`;
      expect(formatDate(t, 'D MMMM YYYY', locale) === want, `${locale} ${new Date(t).toISOString()}: ${formatDate(t, 'D MMMM YYYY', locale)}, not ${want}`);
    }
  }
  expect(formatDate(b, 'D MMMM YYYY', 'en-GB-u-ca-islamic') === '25 September 2025', `islamic: ${formatDate(b, 'D MMMM YYYY', 'en-GB-u-ca-islamic')}`);
});
check('a locale that won\'t give the Gregorian calendar: month names aren\'t kept, and the calendar goes in the locale\'s tag', () => {
  const Real = Intl.DateTimeFormat;
  const made = [];
  // A locale tag no other test uses, so nothing is cached for it before, and what the stub leaves in the caches
  // can't reach another test. A stand-in that says it's Persian whatever it's asked, and writes each date differently
  function Stub(locale, options) {
    made.push(String(locale));
    const real = new Real(locale, options);
    return { format: (d) => `${real.format(d)}#${new Date(d).getUTCDate()}`, formatToParts: (d) => real.formatToParts(d), resolvedOptions: () => ({ ...real.resolvedOptions(), calendar: 'persian' }) };
  }
  Intl.DateTimeFormat = Stub;
  try {
    const a = formatDate(Date.UTC(2025, 8, 3), 'MMMM', 'en-NZ-x-stubtest'), b = formatDate(Date.UTC(2025, 8, 25), 'MMMM', 'en-NZ-x-stubtest');
    expect(a.endsWith('#3') && b.endsWith('#25'), `kept across dates: ${a}, ${b}`);
    expect(made.includes('en-NZ-u-ca-gregory-x-stubtest'), `locales asked for: ${made.join(', ')}`);
  } finally { Intl.DateTimeFormat = Real; }
});
check('formatDate: no date is \'\', and a format that isn\'t one is the default', () => {
  for (const t of [NaN, Infinity, -Infinity]) expect(formatDate(t, 'DD.MM.YYYY') === '' && formatDate(t) === '', `${t}`);
  for (const f of [null, 42, () => 'x', true]) expect(formatDate(at, f) === '23 Oct', `${String(f)}: ${formatDate(at, f)}`);
});
check('a date cell shows a string that isn\'t a date as text, and anything else as a dash, without throwing', () => {
  const d = cells.date();
  expect(out(d, 'TBC') === 'TBC', 'text');
  const hostile = { get [Symbol.toStringTag]() { throw new Error('no'); }, toString() { throw new Error('no'); } };
  const revoked = Proxy.revocable({}, {}); revoked.revoke();
  for (const v of [{ a: 1 }, ['2025-03-01'], hostile, revoked.proxy, new Date('nope'), true])
    expect(out(d, v).includes('–'), `${typeof v}: ${out(d, v)}`);
});
check('relative: years from 12 months on, rounded on the size either way', () => {
  const today = Date.UTC(2025, 0, 1);
  const cases = [[-10, 'last week'], [10, 'next week'], [-345, 'last year'], [345, 'next year'], [-330, '11 months ago'], [-45, '2 months ago'], [45, 'in 2 months']];
  for (const [d, w] of cases) expect(formatDate(today + d * 864e5, 'relative', 'en-GB', today) === w, `${d}: ${formatDate(today + d * 864e5, 'relative', 'en-GB', today)}, not ${w}`);
});
check('a badge\'s tone is looked up by the text it shows, as card badges and filter dots do', () => {
  const asked = [];
  const c = { ...ctx, tone: (v) => { asked.push(v); return 'grey'; } };
  for (const v of [null, undefined, 'Open', ['a', 'b']]) cells.badge()(v, {}, c);
  expect(JSON.stringify(asked) === JSON.stringify(['', '', 'Open', 'a, b']), JSON.stringify(asked));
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
