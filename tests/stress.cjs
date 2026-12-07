// Stress test: random interleavings of what a visitor and an app can do, on the demo's server-mode table and its
// local "control" table, with the demo server's answers and actions held back and let go at random, and its failure
// switches flipped. Seeded, so a failure can be run again: `node tests/stress.cjs <seed>`. After every step it checks
// what must always hold, and after settling (nothing held, nothing loading) a few more things.
// Serves the built demo (demo-dist); run with `npm test`.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const dir = path.join(__dirname, '..', 'demo-dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
// Seeds: those given (`node tests/stress.cjs 7 12`), else 1 to STRESS_SEEDS (5)
const seeds = process.argv.length > 2 ? process.argv.slice(2).map(Number) : Array.from({ length: Number(process.env.STRESS_SEEDS ?? 5) }, (_, i) => i + 1);
const steps = Number(process.env.STRESS_STEPS ?? 300);

function serve() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.join(dir, url === '/' ? 'index.html' : url);
    if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)));
}

// Runs in the page: the whole run for one seed. Returns null, or what went wrong with the steps before it
async function run({ seed, steps }) {
  // mulberry32: small, seeded, the same numbers every time
  let s = seed >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const int = (n) => Math.floor(rnd() * n);
  const pickOf = (xs) => xs[int(xs.length)];
  const chance = (p) => rnd() < p;
  const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

  const T = window.demoTables;
  const src = T.source;
  // Quick: answers and actions take no time of their own; the gates decide what finishes first
  src.delay = 0;
  src.bookTime = 0;
  T.timing.booked = 0;
  T.timing.letter = 0;

  // Errors: the intentional ones are expected, anything else fails the run
  const expected = ['The demo letter service is always down', 'The demo server is down', 'the source must resolve to',
    'each row from the source must be', 'nice-tables: the cell renderer for column "doctor" threw; showing a dash instead'];
  const errors = [];
  const note = (text) => { if (!expected.some((e) => text.includes(e))) errors.push(text); };
  const was = console.error;
  console.error = (...a) => { note(a.map((x) => (x && x.stack) || String(x)).join(' ')); was.apply(console, a); };
  addEventListener('error', (e) => note(String(e.error?.stack || e.message)));
  addEventListener('unhandledrejection', (e) => note(`unhandled: ${e.reason?.stack || e.reason}`));

  const tables = [
    { name: 'control', root: document.querySelector('#control .dt'), t: T.control, server: false },
    { name: 'server', root: document.querySelector('#server .dt'), t: T.server, server: true },
  ];
  const original = T.control.getRows().slice();
  const log = [];
  const held = { answers: false, actions: false };
  let typed = false;   // a search typed since the last settling, so settling waits out its pause
  const hold = (w) => { src.hold(w); held[w] = true; };
  const release = (w) => { src.release(w); held[w] = false; };

  const q = (x, sel) => x.root.querySelector(sel);
  const qa = (x, sel) => [...x.root.querySelectorAll(sel)];
  const click = (el, opts = {}) => { if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...opts })); };
  const menuOf = (x) => x.root.querySelector('[data-dt-menu]');
  const ids = (x) => qa(x, '[data-dt-body] [data-dt-row]').map((b) => b.dataset.dtRow);

  // The things to do, each with a weight
  const moves = [
    [6, 'next/prev page', (x) => click(q(x, `[data-dt-page="${pickOf(['next', 'prev'])}"]`))],
    [2, 'jump to a page', (x) => x.t.setState({ page: int(x.server ? 2100 : 5) })],
    [2, 'page size', (x) => x.t.setState({ pageSize: pickOf([10, 25, 50]) })],
    [4, 'type a search', (x) => {
      const box = q(x, '[data-dt-search]');
      const term = pickOf(['', 'a', 'an', 'lau', 'laur', 'zzz', 'e']);
      typed = true;
      for (let i = 1; i <= term.length || i === 1; i++) { box.value = term.slice(0, i); box.dispatchEvent(new Event('input', { bubbles: true })); if (!term) break; }
    }],
    [3, 'filter', (x) => x.t.setState({ filters: chance(0.3) ? {} : { urgency: [pickOf(['Critical', 'High', 'Standard'])], ...(chance(0.4) ? { status: [pickOf(['Booked', 'In progress', 'Unassigned'])] } : {}) } })],
    [1, 'remove a filter chip', (x) => click(pickOf(qa(x, '[data-dt-unfilter]')))],
    [4, 'sort by a header', (x) => click(pickOf(qa(x, '[data-dt-sort]')), { shiftKey: chance(0.3) })],
    [8, 'tick a row', (x) => { const b = pickOf(qa(x, '[data-dt-body] [data-dt-select]')); if (b) b.click(); }],
    [2, 'tick the page', (x) => { const b = q(x, '[data-dt-select-all]'); if (b) b.click(); }],
    [2, 'clear the selection', (x) => click(q(x, '[data-dt-deselect]'))],
    [6, 'open a row menu', (x) => click(pickOf(qa(x, '[data-dt-body] [data-dt-row]')))],
    [6, 'pick from an open menu', (x) => click(pickOf([...menuOf(x).querySelectorAll('[data-dt-do], [data-dt-choose]')]))],
    [5, 'a bulk action', (x) => click(pickOf(qa(x, '[data-dt-bulk-do]')))],
    [3, 'Escape', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))],
    [3, 'hold answers', () => hold('answers')],
    [4, 'let answers go', () => release('answers')],
    [3, 'hold actions', () => hold('actions')],
    [4, 'let actions go', () => release('actions')],
    [2, 'flip a server switch', () => { const k = pickOf(['fail', 'malformed', 'nullRow', 'bigintId', 'throwing']); src[k] = !src[k]; }],
    [3, 'server switches off', () => { src.fail = src.malformed = src.nullRow = src.bigintId = src.throwing = false; }],
    [2, 'Try again', (x) => click(q(x, '[data-dt-retry]'))],
    [2, 'setRows', (x) => {
      if (x.server) { x.t.setRows([]); return; }
      const rs = original.filter(() => chance(0.85));
      if (chance(0.3)) rs.push({ ...original[0], id: 1000 + int(50), name: 'Added Person' });
      x.t.setRows(chance(0.5) ? rs : rs.reverse());
    }],
    [2, 'refresh', (x) => x.t.refresh()],
    [2, 'setSelection', (x) => { const here = x.t.getRows().map((r) => r.id); x.t.setSelection([pickOf(here), pickOf(here), 99999 + int(3), int(60) + 1].filter((v) => v !== undefined)); }],
    [1, 'clearSelection', (x) => x.t.clearSelection()],
    [1, 'setViews', (x) => x.t.setViews(chance(0.5) ? [] : [{ name: 'Mine', state: { filters: { urgency: ['High'] } } }, { name: 'Sorted', state: { sort: { key: 'name', dir: -1 } } }])],
    [2, 'switch view', (x) => { if (chance(0.5)) click(pickOf(qa(x, '[data-dt-view]'))); else x.t.setState({ view: pickOf(['All', 'Urgent', 'Mine', 'Sorted']) }); }],
    [1, 'rename the view', (x) => {
      click(q(x, '.dt-view.is-active'));
      click(menuOf(x).querySelector('[data-dt-view-rename]'));
      const box = q(x, '[data-dt-view-name]');
      if (box && chance(0.6)) { box.value = `V${int(9)}`; box.form.requestSubmit(); }
    }],
  ];
  const total = moves.reduce((n, m) => n + m[0], 0);
  const choose = () => { let r = rnd() * total; for (const m of moves) { if ((r -= m[0]) < 0) return m; } return moves[0]; };

  const fail = (why) => ({ why, errors: errors.slice(0, 5), log: log.slice(-15) });

  // What must hold after any step (a check that throws counts as a failure too)
  function always() {
    try { return checks(); } catch (err) { return `a check threw: ${err.stack || err}`; }
  }
  function checks() {
    if (errors.length) return 'an error that wasn\'t expected';
    for (const x of tables) {
      const sel = x.t.getSelection();
      if (sel.some((id) => id === undefined || id === null)) return `${x.name}: getSelection has nothing in it`;
      if (x.t.getSelectedRows().some((r) => !r || typeof r !== 'object' || r.id === undefined)) return `${x.name}: getSelectedRows has a non-row`;
      // A row an action has taken away (its box off until the page comes again) is never selected
      if (sel.some((id) => q(x, `[data-dt-body] [data-dt-select="${CSS.escape(String(id))}"]`)?.disabled)) return `${x.name}: a row taken away is selected`;
      const bulk = q(x, '[data-dt-bulk]');
      if (sel.length ? bulk.hidden || !q(x, '.dt-bulk-count').textContent.startsWith(`${sel.length} `) : !bulk.hidden) return `${x.name}: bulk bar says ${bulk.hidden ? 'nothing' : q(x, '.dt-bulk-count').textContent}, selection has ${sel.length}`;
      const busy = x.root.getAttribute('aria-busy') === 'true';
      if (x.root.hasAttribute('data-loading') && !busy) return `${x.name}: loading without aria-busy`;
      if (q(x, '[data-dt-bulk-do]')?.disabled && !busy) return `${x.name}: an action runs without aria-busy`;
      const shown = ids(x);
      if (new Set(shown).size !== shown.length) return `${x.name}: a row on show twice`;
      const have = new Set(x.t.getRows().map((r) => String(r.id)));
      if (shown.some((id) => !have.has(id))) return `${x.name}: a row on show that the table doesn't have`;
      if (x.server && shown.join() !== [...have].join() && shown.length) return `${x.name}: rows on show aren't the page the table has`;
      const m = /^(\d+)–(\d+) of (\d+)$/.exec(q(x, '[data-dt-range]').textContent);
      if (m && (+m[2] - +m[1] + 1 !== shown.length || +m[2] > +m[3])) return `${x.name}: range ${m[0]} with ${shown.length} rows on show`;
      // An open menu's subject is there: the row a menu is for (data-dt-for, gone once it closes) is on show
      // (or, failing that, the row of the button it opened from)
      const forRow = menuOf(x).dataset.dtFor ?? x.root.querySelector('[data-dt-row][aria-expanded="true"]')?.dataset.dtRow;
      if (forRow !== undefined && !menuOf(x).hidden && !shown.includes(forRow)) return `${x.name}: a menu open for row ${forRow}, not on show`;
    }
    const empty = T.applied.find((a) => a.rows === 0);
    if (empty) return `${empty.table}: ${empty.action} applied to no rows`;
    return null;
  }

  // Let everything finish, then what must hold when nothing is under way
  async function settle() {
    release('answers');
    release('actions');
    src.fail = src.malformed = src.nullRow = src.bigintId = src.throwing = false;
    for (let i = 0; i < 300; i++) {
      await tick(10);
      if (tables.every((x) => !x.root.hasAttribute('data-loading') && !x.root.hasAttribute('aria-busy'))) break;
    }
    // Longer than the longest search pause (250ms in server mode), if a search was typed
    if (typed) { await tick(300); typed = false; }
    for (let i = 0; i < 300 && tables.some((x) => x.root.hasAttribute('data-loading') || x.root.hasAttribute('aria-busy')); i++) await tick(10);
    for (const x of tables) {
      if (x.root.hasAttribute('aria-busy')) return `${x.name}: aria-busy with nothing under way`;
      const m = /^(\d+)–(\d+) of (\d+)$/.exec(q(x, '[data-dt-range]').textContent);
      const p = /^Page (\d+) of (\d+)$/.exec(q(x, '[data-dt-page-label]').textContent);
      const size = x.t.getState().pageSize;
      if (m && p && +m[1] !== (+p[1] - 1) * size + 1) return `${x.name}: range ${m[0]} under ${p[0]} (${size} a page)`;
    }
    return always();
  }

  for (let i = 0; i < steps; i++) {
    const x = pickOf(tables);
    const [, name, fn] = choose();
    log.push(`${i} ${x.name}: ${name}`);
    try { fn(x); } catch (err) { note(`step threw: ${err.stack || err}`); }
    await tick(chance(0.2) ? 5 : 0);
    const bad = always();
    if (bad) return fail(`after step ${i}: ${bad}`);
    if (i % 25 === 24) {
      const off = await settle();
      if (off) return fail(`settling after step ${i}: ${off}`);
    }
  }
  const off = await settle();
  return off ? fail(`settling at the end: ${off}`) : null;
}

(async () => {
  if (!fs.existsSync(path.join(dir, 'index.html'))) { console.error('demo-dist is missing: run `npm run demo:build` first'); process.exit(1); }
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  let failed = 0;
  const started = Date.now();
  for (const seed of seeds) {
    await page.goto(base);
    await page.evaluate(() => localStorage.clear());
    await page.goto(base);
    await page.waitForFunction(() => /of 50000$/.test(document.querySelector('#server [data-dt-range]')?.textContent ?? ''), null, { timeout: 10000 });
    const t0 = Date.now();
    const out = await page.evaluate(run, { seed, steps });
    if (out) {
      failed++;
      console.log(`  FAIL  seed ${seed}: ${out.why}`);
      for (const e of out.errors) console.log(`        error: ${e.split('\n').slice(0, 3).join(' / ')}`);
      console.log(`        last steps: ${out.log.join(' | ')}`);
      console.log(`        again: node tests/stress.cjs ${seed}`);
    } else console.log(`  pass  seed ${seed}: ${steps} steps in ${Date.now() - t0}ms`);
  }
  console.log(`\n${seeds.length - failed} passed, ${failed} failed (${((Date.now() - started) / 1000).toFixed(1)}s)`);
  await browser.close();
  server.close();
  process.exit(failed ? 1 : 0);
})();
