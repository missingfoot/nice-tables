// Smoke test: serves the built demo (demo-dist, from `npm run demo:build`) and drives it in Chromium with Playwright.
// Playwright is expected to be installed already (globally is fine); run with `npm test`.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const dir = path.join(__dirname, '..', 'demo-dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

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

const results = [];
async function check(name, fn) {
  try { await fn(); results.push([true, name]); console.log(`  pass  ${name}`); }
  catch (e) { results.push([false, name]); console.log(`  FAIL  ${name}\n        ${String(e.message || e).split('\n')[0]}`); }
}
function expect(ok, msg) { if (!ok) throw new Error(msg); }
// Waits (up to 3s) until fn gives something truthy, and returns the last thing it gave. For the search's pause
async function until(fn, ms = 3000) {
  const end = Date.now() + ms;
  let v = await fn();
  while (!v && Date.now() < end) { await new Promise((r) => setTimeout(r, 30)); v = await fn(); }
  return v;
}

(async () => {
  if (!fs.existsSync(path.join(dir, 'index.html'))) { console.error('demo-dist is missing: run `npm run demo:build` first'); process.exit(1); }
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base);
  // The demo server's gates: hold back its answers ('answers') or the actions' work ('actions') until released, so a
  // test decides what finishes first instead of racing the clock
  const hold = (which) => page.evaluate((w) => window.demoTables.source.hold(w), which);
  const release = (which) => page.evaluate((w) => window.demoTables.source.release(w), which);
  const held = async (which, fn) => { await hold(which); try { return await fn(); } finally { await release(which); } };
  const errorsSince = (n) => errors.slice(n);

  const single = page.locator('#single .dt');
  const rows = (t) => t.locator('[data-dt-body] tr');
  const range = (t) => t.locator('[data-dt-range]');
  await single.locator('[data-dt-body] tr').first().waitFor();

  console.log('Single table');
  await check('renders 25 rows and the range text', async () => {
    expect(await rows(single).count() === 25, `expected 25 rows, got ${await rows(single).count()}`);
    expect(await range(single).textContent() === '1–25 of 64', `range was "${await range(single).textContent()}"`);
  });

  await check('search narrows the rows', async () => {
    await single.locator('[data-dt-search]').fill('Lauren');
    // Searching waits for a pause in the typing (120ms)
    expect(await rows(single).count() === 25, 'searched before the pause');
    await until(async () => (await rows(single).count()) < 25);
    const n = await rows(single).count();
    expect(n > 0 && n < 25, `expected some but fewer rows, got ${n}`);
    const names = await single.locator('[data-dt-body] .dt-name > span:last-child').allTextContents();
    expect(names.every((x) => x.includes('Lauren')), `a row without Lauren: ${names.join(', ')}`);
    await single.locator('[data-dt-search-x]').first().click();
    expect(await rows(single).count() === 25, 'clearing the search did not bring the rows back');
  });

  await check('a search typed a letter at a time matches the same search typed at once', async () => {
    const box = single.locator('[data-dt-search]');
    const after = async (q) => {
      await box.fill(q);
      // Past the search's pause: the table's state has the search
      await page.waitForFunction((q) => window.demoTables.single.getState().search === q, q);
      return range(single).textContent();
    };
    const direct = {};
    for (const q of ['an', 'ann', 'a']) { await box.fill(''); direct[q] = await after(q); }
    await box.fill('');
    // Typing more narrows what matched before; deleting widens again
    const typed = {};
    for (const q of ['a', 'an', 'ann', 'an', 'a']) typed[q] = await after(q);
    for (const q of ['a', 'an', 'ann']) expect(typed[q] === direct[q], `"${q}": ${typed[q]} typed, ${direct[q]} at once`);
    await single.locator('[data-dt-search-x]').first().click();
    expect(await range(single).textContent() === '1–25 of 64', 'clearing did not bring all rows back');
  });

  await check('sorting by a header, then another, then back gives the same order', async () => {
    const names = () => single.locator('[data-dt-body] .dt-name > span:last-child').allTextContents();
    const before = await names();
    await single.locator('[data-dt-sort="name"]').click();
    const byName = await names();
    expect(byName.join() === [...byName].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).join(), `not in name order: ${byName.join(', ')}`);
    await single.locator('[data-dt-sort="received"]').click();
    await single.locator('[data-dt-sort="name"]').click();
    expect((await names()).join() === byName.join(), 'second sort by name differs from the first');
    // Back to the view's sort (received, newest first)
    await single.locator('[data-dt-sort="received"]').click();
    expect((await names()).join() === before.join(), 'the view\'s order did not come back');
  });

  await check('ticking a value in Filters adds a chip', async () => {
    await single.locator('[data-dt-open="filters"]').click();
    const menu = single.locator('[data-dt-menu]');
    await menu.locator('[data-dt-cat="status"]').click();
    await menu.locator('[data-dt-toggle="status"][data-value="Booked"]').click();
    const chip = single.locator('[data-dt-chips] .dt-chip');
    expect(await chip.count() === 1, 'no chip');
    expect((await chip.textContent()).includes('Booked'), `chip says "${await chip.textContent()}"`);
    const badges = await single.locator('[data-dt-body] tr').evaluateAll((trs) => trs.map((tr) => tr.children[3].textContent.trim()));
    expect(badges.length > 0 && badges.every((b) => b === 'Booked'), `statuses: ${badges.join(', ')}`);
    await page.keyboard.press('Escape');
    await single.locator('[data-dt-chips] [data-dt-clear]').click();
    expect(await single.locator('[data-dt-chips] .dt-chip').count() === 0, 'Clear all left a chip');
  });

  await check('clicking a header sorts by it', async () => {
    const names = () => single.locator('[data-dt-body] .dt-name > span:last-child').allTextContents();
    const before = await names();
    await single.locator('[data-dt-sort="name"]').click();
    const after = await names();
    expect(after.join() !== before.join(), 'order did not change');
    const sorted = [...after].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    expect(after.join() === sorted.join(), `not A to Z: ${after.slice(0, 4).join(', ')}`);
    expect(await single.locator('th[aria-sort="ascending"]').count() === 1, 'no aria-sort on the header');
  });

  await check('selecting a row shows the bulk bar', async () => {
    await single.locator('[data-dt-body] [data-dt-select]').first().check();
    const bulk = single.locator('[data-dt-bulk]');
    expect(await bulk.isVisible(), 'bulk bar hidden');
    expect((await bulk.locator('.dt-bulk-count').textContent()) === '1 selected', 'wrong count');
    await bulk.locator('[data-dt-deselect]').click();
    expect(!(await bulk.isVisible()), 'bulk bar still showing after Clear');
  });

  await check('export downloads a CSV of the current view', async () => {
    await single.locator('[data-dt-open="export"]').click();
    const [download] = await Promise.all([page.waitForEvent('download'), single.locator('[data-dt-export="view"]').click()]);
    expect(download.suggestedFilename() === 'referrals.csv', `file was ${download.suggestedFilename()}`);
    const csv = fs.readFileSync(await download.path(), 'utf8').split('\r\n');
    expect(csv[0].startsWith('Patient,Urgency,Received'), `header was ${csv[0]}`);
    expect(csv.length === 65, `expected 64 rows and a header, got ${csv.length} lines`);
    expect(/^.+,(Critical|High|Standard),\d{4}-\d\d-\d\d,/.test(csv[1]), `first row was ${csv[1]}`);
  });

  console.log('Folder tabs');
  const tabs = page.locator('#tabs');
  const tabsTable = tabs.locator('.dt');
  const tab = (i) => tabs.locator('.dt-ftab').nth(i);
  await check('tabs render with the first selected', async () => {
    expect(await tabs.locator('[role="tablist"] [role="tab"]').count() === 2, 'not two tabs');
    expect(await tab(0).getAttribute('aria-selected') === 'true', 'first tab not selected');
    expect(await tabsTable.getAttribute('role') === 'tabpanel', 'table is not a tabpanel');
    expect(await tabsTable.getAttribute('aria-labelledby') === await tab(0).getAttribute('id'), 'panel not labelled by its tab');
    await page.waitForFunction(() => document.querySelector('#tabs [data-dt-range]')?.textContent === '1–25 of 64');
  });
  await check('clicking a tab switches the data', async () => {
    await tab(1).click();
    await page.waitForFunction(() => document.querySelector('#tabs [data-dt-range]')?.textContent === '1–25 of 38');
    expect(await tab(1).getAttribute('aria-selected') === 'true', 'second tab not selected');
    expect(await tab(1).getAttribute('tabindex') === '0' && await tab(0).getAttribute('tabindex') === '-1', 'roving tabindex not moved');
    expect(await tab(1).locator('.dt-ftab-count').textContent() === '38', 'count not filled in after loading');
    expect(await tabs.locator('.dt').count() === 1, 'old table left behind');
    expect(await tabsTable.locator('th', { hasText: 'Task' }).count() > 0, 'no Task column');
  });
  await check('arrow keys switch tabs', async () => {
    await tab(1).focus();
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(() => document.querySelector('#tabs [data-dt-range]')?.textContent === '1–25 of 64');
    expect(await tab(0).getAttribute('aria-selected') === 'true', 'first tab not selected');
    expect(await page.evaluate(() => document.activeElement?.textContent?.startsWith('Referrals')), 'focus did not move');
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.querySelector('#tabs [data-dt-range]')?.textContent === '1–25 of 38');
    await page.keyboard.press('ArrowRight');   // wraps round
    await page.waitForFunction(() => document.querySelector('#tabs [data-dt-range]')?.textContent === '1–25 of 64');
  });

  console.log('Control from the app');
  const ctl = page.locator('#control .dt');
  const readout = page.locator('#control-readout');
  const button = (name) => page.locator(`[data-control="${name}"]`);
  await check('setState from the page filters and sorts; onStateChange reports it', async () => {
    await button('urgent').click();
    expect(await ctl.locator('[data-dt-chips] .dt-chip').count() === 1, 'no chip for the filter');
    const urgency = await ctl.locator('[data-dt-body] tr').evaluateAll((trs) => trs.map((tr) => tr.children[1].textContent.trim()));
    expect(urgency.every((u) => u === 'Critical' || u === 'High'), `urgencies ${urgency.join(', ')}`);
    expect(await ctl.locator('th[aria-sort="ascending"]').textContent() === 'Received', 'not sorted by received, oldest first');
    const text = await readout.textContent();
    expect(text.includes('urgency is Critical/High') && text.includes('received up'), `readout: ${text}`);
  });
  await check('typing in the search reports the state (after the pause)', async () => {
    await ctl.locator('[data-dt-search]').fill('ross');
    await page.waitForFunction(() => document.getElementById('control-readout').textContent.includes('search "ross"'));
    await button('reset').click();
    await page.waitForFunction(() => document.getElementById('control-readout').textContent.includes('search ""'));
    expect(await ctl.locator('[data-dt-search]').inputValue() === '', 'search box not cleared by setState');
    expect(await range(ctl).textContent() === '1–25 of 64', 'reset did not bring all rows back');
  });
  await check('setSelection and clearSelection; onSelectionChange reports it', async () => {
    await button('select').click();
    expect(await ctl.locator('.dt-bulk-count').textContent() === '3 selected', 'not three selected');
    expect((await readout.textContent()).includes('selected: 1, 2, 3'), `readout: ${await readout.textContent()}`);
    await button('clear').click();
    expect(!(await ctl.locator('.dt-bulk').isVisible()), 'bulk bar still showing');
    expect((await readout.textContent()).includes('selected: none'), 'clear not reported');
  });
  await check('setRows adds a row and keeps the state', async () => {
    await ctl.locator('[data-dt-sort="name"]').click();
    await ctl.locator('[data-dt-body] [data-dt-select]').first().check();
    await button('add').click();
    expect(await range(ctl).textContent() === '1–25 of 65', `range ${await range(ctl).textContent()}`);
    expect(await ctl.locator('th[aria-sort="ascending"]').textContent() === 'Patient', 'sort lost');
    expect(await ctl.locator('.dt-bulk-count').textContent() === '1 selected', 'selection lost');
    await button('clear').click();
  });
  await check('onRowClick fires on a row, not on its checkbox', async () => {
    const tr = ctl.locator('[data-dt-body] tr').first();
    const name = await tr.locator('.dt-name > span:last-child').textContent();
    await tr.locator('td').nth(2).click();
    expect((await readout.textContent()).includes(`clicked: ${name}`), `readout: ${await readout.textContent()}`);
    const other = ctl.locator('[data-dt-body] tr').filter({ hasNotText: name }).first();
    const otherName = await other.locator('.dt-name > span:last-child').textContent();
    await other.locator('[data-dt-select]').check();
    await other.locator('[data-dt-row]').click();
    await page.keyboard.press('Escape');
    expect((await readout.textContent()).includes(`clicked: ${name}`) && !(await readout.textContent()).includes(`clicked: ${otherName}`), 'checkbox or ⋯ counted as a row click');
    await button('clear').click();
  });
  await check('an async action waits, then redraws; a failing one says so', async () => {
    const tr = ctl.locator('[data-dt-body] tr').filter({ hasNotText: 'Booked' }).first();
    const name = await tr.locator('.dt-name > span:last-child').textContent();
    await tr.locator('[data-dt-row]').click();
    await held('actions', async () => {
      await ctl.locator('[data-dt-menu] [data-dt-do="booked"]').click();
      expect(await ctl.getAttribute('aria-busy') === 'true', 'not busy while waiting');
    });
    await page.waitForFunction(() => !document.querySelector('#control .dt').hasAttribute('aria-busy'));
    expect((await ctl.locator('.dt-toast').textContent()) === `${name} marked as booked`, `toast ${await ctl.locator('.dt-toast').textContent()}`);
    const row = ctl.locator('[data-dt-body] tr', { hasText: name }).first();
    expect((await row.textContent()).includes('Booked'), 'status not changed');
    await row.locator('[data-dt-row]').click();
    await ctl.locator('[data-dt-menu] [data-dt-do="letter"]').click();
    await page.waitForFunction(() => document.querySelector('#control .dt-toast').textContent === "Couldn't finish Send letter");
  });
  await check('saved views go to onViewsChange and come back as initialViews', async () => {
    await page.evaluate(() => localStorage.removeItem('nice-tables-demo-views'));
    await ctl.locator('[data-dt-sort="doctor"]').click();
    await ctl.locator('[data-dt-add-view]').click();
    await ctl.locator('[data-dt-view-name]').fill('By doctor');
    await ctl.locator('[data-dt-view-name]').press('Enter');
    const kept = JSON.parse(await page.evaluate(() => localStorage.getItem('nice-tables-demo-views')));
    expect(kept.map((v) => v.name).join() === 'Urgent,By doctor', `kept ${kept && kept.map((v) => v.name)}`);
    expect(kept[1].state.sort[0].key === 'doctor', 'view state not kept');
    await page.reload();
    await page.locator('#control [data-dt-body] tr').first().waitFor();
    const views = await page.locator('#control [data-dt-view]').allTextContents();
    expect(views.join() === 'All,Urgent,By doctor', `views after reload: ${views.join()}`);
    await page.locator('#control [data-dt-view="2"]').click();
    expect(await page.locator('#control th[aria-sort="ascending"]').textContent() === 'Doctor', 'kept view does not sort');
    await button('forget').click();
    expect((await page.locator('#control [data-dt-view]').allTextContents()).join() === 'All,Urgent', 'setViews did not replace');
  });
  await check('an action under way can\'t run again: a double click applies once, and the buttons are off meanwhile', async () => {
    const before = await page.evaluate(() => window.demoTables.booked());
    await ctl.locator('[data-dt-body] [data-dt-select]').nth(3).check();
    const btn = ctl.locator('[data-dt-bulk-do="booked"]');
    const [offMeanwhile, rowItemOff] = await held('actions', async () => {
      await btn.dblclick();
      const off = await btn.evaluate((b) => b.disabled);
      // The row's own menu, opened again while it runs, has the action off too
      await ctl.locator('[data-dt-body] [data-dt-row]').nth(3).click();
      const itemOff = await page.locator('#control [data-dt-menu] [data-dt-do="booked"]').evaluate((b) => b.disabled);
      await page.keyboard.press('Escape');
      return [off, itemOff];
    });
    await page.waitForFunction(() => !document.querySelector('#control .dt').hasAttribute('aria-busy'), null, { timeout: 3000 });
    const after = await page.evaluate(() => window.demoTables.booked());
    expect(after - before === 1, `apply ran ${after - before} times`);
    expect(offMeanwhile, 'bulk button not disabled while busy');
    expect(rowItemOff, 'row menu item not disabled while busy');
    expect(!(await ctl.locator('[data-dt-bulk-do="letter"]').evaluate((b) => b.disabled)), 'buttons still off afterwards');
    await ctl.locator('[data-dt-deselect]').click();
  });
  await check('a row menu opened while an action runs has its items back on when it ends', async () => {
    await button('reset').click();
    await ctl.locator('[data-dt-body] [data-dt-select]').nth(6).check();
    const item = page.locator('#control [data-dt-menu] [data-dt-do="letter"]');
    const during = await held('actions', async () => {
      await ctl.locator('[data-dt-bulk-do="booked"]').click();
      await ctl.locator('[data-dt-body] [data-dt-row]').nth(2).click();
      return item.evaluate((b) => b.disabled);
    });
    await page.waitForFunction(() => !document.querySelector('#control [data-dt-bulk-do="letter"]')?.disabled, null, { timeout: 3000 });
    const open = await item.count();
    const after = open ? await item.evaluate((b) => b.disabled) : null;
    await page.keyboard.press('Escape');
    await ctl.locator('[data-dt-deselect]').click();
    expect(during, 'not off during the action');
    expect(open === 1, 'the menu closed');
    expect(after === false, 'still off after the action');
  });
  await check('after refresh(), the selection and actions get the rows\' current objects', async () => {
    const got = await page.evaluate(() => {
      const t = window.demoTables.control;
      const rs = t.getRows();
      const was = rs[5];
      try {
        t.setSelection([was.id]);
        rs[5] = { ...was, name: 'Renamed Patient' };   // replaced, not changed in place
        t.refresh();
        return { name: t.getSelectedRows()[0]?.name, same: t.getSelectedRows()[0] === rs[5] };
      } finally {
        // Put the row back, for the tests after this one
        rs[5] = was;
        t.refresh();
        t.clearSelection();
      }
    });
    expect(got.name === 'Renamed Patient' && got.same, `selected row: ${JSON.stringify(got)}`);
  });
  await check('export of the selected rows has all of them, in the table\'s order, even ones the filters hide', async () => {
    await button('reset').click();
    await button('clear').click();
    const boxes = ctl.locator('[data-dt-body] [data-dt-select]');
    await boxes.nth(4).check();
    await boxes.nth(0).check();
    const names = await ctl.locator('[data-dt-body] .dt-name > span:last-child').allTextContents();
    const picked = [names[0], names[4]];
    // Hide one of them with a search
    await ctl.locator('[data-dt-search]').fill(picked[1]);
    await until(async () => (await ctl.locator('[data-dt-body] tr').count()) < 5);
    await ctl.locator('[data-dt-open="export"]').click();
    const note = await page.locator('#control [data-dt-menu] [data-dt-export="selected"] .dt-opt-note').textContent();
    expect(note === '2', `menu count ${note}`);
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#control [data-dt-menu] [data-dt-export="selected"]').click()]);
    const csv = fs.readFileSync(await download.path(), 'utf8').trim().split(/\r?\n/);
    expect(csv.length === 3, `${csv.length - 1} rows exported`);
    expect(csv[1].includes(picked[0]) && csv[2].includes(picked[1]), `order: ${csv.slice(1).map((l) => l.split(',')[0]).join(' | ')}`);
    await ctl.locator('[data-dt-deselect]').click();
    await button('reset').click();
  });
  await check('rows with nothing to sort by go last, whichever way the sort runs', async () => {
    const got = await page.evaluate(() => {
      const t = window.demoTables.control;
      const keep = t.getRows();
      // By id (names repeat), from each row's … button
      const ids = () => [...document.querySelectorAll('#control [data-dt-body] [data-dt-row]')].map((b) => b.dataset.dtRow);
      const all = () => { const out = []; for (let p = 0; p < 3; p++) { t.setState({ page: p }); out.push(...ids()); } return out; };
      const same = (a, b) => [...a].sort().join() === [...b].map(String).sort().join();
      // Doctor becomes a number for most rows, nothing for a few; two rows lose their received date
      const rows = keep.map((r, i) => ({ ...r, doctor: [3, 10, 20].includes(i) ? (i === 3 ? '' : i === 10 ? null : undefined) : i - 30, received: i === 5 || i === 40 ? null : r.received }));
      try {
        t.setRows(rows);
        const out = {};
        for (const dir of [1, -1]) {
          t.setState({ sort: [{ key: 'doctor', dir }] });
          out[`doctor ${dir}`] = same(all().slice(-3), [rows[3].id, rows[10].id, rows[20].id]);
          t.setState({ sort: [{ key: 'received', dir }] });
          out[`received ${dir}`] = same(all().slice(-2), [rows[5].id, rows[40].id]);
        }
        // Ties broken by the date: no date goes last in its group
        t.setState({ sort: [{ key: 'urgency', dir: 1 }] });
        const group = all().filter((id) => rows.find((r) => String(r.id) === id).urgency === rows[5].urgency);
        const blank = [rows[5], rows[40]].filter((r) => r.urgency === rows[5].urgency).map((r) => String(r.id));
        out['date tie-break'] = same(group.slice(-blank.length), blank);
        return out;
      } finally {
        t.setRows(keep);
      }
    });
    const wrong = Object.entries(got).filter(([, ok]) => !ok).map(([k]) => k);
    expect(!wrong.length, `missing values not last for: ${wrong.join(', ')}`);
    await button('reset').click();
  });
  await check('rows without a date go last among ties, whatever stands for "no date"', async () => {
    const wrong = await page.evaluate(() => {
      const t = window.demoTables.control;
      const keep = t.getRows();
      // By id (names repeat), from each row's … button
      const ids = () => [...document.querySelectorAll('#control [data-dt-body] [data-dt-row]')].map((b) => b.dataset.dtRow);
      const blanks = { 5: '', 6: ' ', 7: false, 8: [] };
      // With a real date before 1970 (below 0) in the same group: '' read as 0 would put the blanks above it
      const rows = keep.map((r, i) => (i in blanks ? { ...r, urgency: 'High', received: blanks[i] } : i === 9 ? { ...r, urgency: 'High', received: Date.UTC(1965, 0, 1) } : r));
      try {
        t.setRows(rows);
        t.setState({ sort: [{ key: 'urgency', dir: 1 }], pageSize: 100 });
        const order = ids();
        const out = [];
        for (const u of new Set(rows.map((r) => r.urgency))) {
          const group = order.filter((id) => rows.find((r) => String(r.id) === id).urgency === u);
          const blank = Object.keys(blanks).map((i) => rows[i]).filter((r) => r.urgency === u).map((r) => String(r.id));
          if (blank.some((n) => group.indexOf(n) < group.length - blank.length)) out.push(u);
        }
        return out;
      } finally {
        t.setRows(keep);
        t.setState({ pageSize: 25 });
      }
    });
    await button('reset').click();
    expect(!wrong.length, `rows without a date not last in: ${wrong.join(', ')}`);
  });
  await check('an action ends after its row menu\'s row has gone: the menu closes, the action finishes', async () => {
    const before = errors.length;
    await button('reset').click();
    await ctl.locator('[data-dt-body] [data-dt-select]').nth(0).check();
    const name = await ctl.locator('[data-dt-body] .dt-name > span:last-child').nth(0).textContent();
    await held('actions', async () => {
      await ctl.locator('[data-dt-bulk-do="booked"]').click();
      await ctl.locator('[data-dt-body] [data-dt-row]').nth(2).click();
      await page.evaluate(() => { const t = window.demoTables.control; const rs = t.getRows(); window.__keep = rs; t.setRows(rs.filter((r) => r !== rs[2])); });
    });
    try {
      await page.waitForFunction(() => !document.querySelector('#control .dt').hasAttribute('aria-busy'));
      expect(errorsSince(before).length === 0, `errors: ${errorsSince(before).join(' | ')}`);
      expect(await ctl.locator('.dt-toast').textContent() === `${name} marked as booked`, `toast ${await ctl.locator('.dt-toast').textContent()}`);
      await page.waitForFunction(() => document.querySelector('#control [data-dt-menu]').hidden, null, { timeout: 3000 });
    } finally {
      await page.evaluate(() => { window.demoTables.control.setRows(window.__keep); window.demoTables.control.clearSelection(); });
    }
  });
  await check('dates chosen: rows without a date (or with one that isn\'t a number) are left out', async () => {
    const got = await page.evaluate(() => {
      const t = window.demoTables.control;
      const keep = t.getRows();
      const blanks = { 1: undefined, 2: 'n/a', 3: '', 4: false };
      try {
        t.setRows(keep.map((r, i) => (i in blanks ? { ...r, received: blanks[i] } : r)));
        t.setState({ dates: { preset: 'custom', from: '1970-01-02', to: '2100-01-01' } });
        return document.querySelector('#control [data-dt-range]').textContent;
      } finally {
        t.setRows(keep);
        t.setState({ dates: { preset: '' } });
      }
    });
    expect(got === '1–25 of 60', `range ${got}`);
  });
  await check('a saved custom date range is text in the date fields, never markup', async () => {
    const bad = '" autofocus onfocus="window.__xss=1';
    await page.evaluate((v) => window.demoTables.control.setState({ dates: { preset: 'custom', from: v, to: v } }), bad);
    try {
      await ctl.locator('[data-dt-open="filters"]').click();
      const menu = page.locator('#control [data-dt-menu]');
      await menu.locator('.dt-opt[data-dt-cat]').last().click();
      const got = await page.evaluate(() => {
        const ins = [...document.querySelectorAll('#control [data-dt-menu] input[type="date"]')];
        return { n: ins.length, handlers: ins.filter((i) => i.hasAttribute('onfocus') || i.hasAttribute('autofocus')).length, xss: window.__xss };
      });
      expect(got.n === 2, `date fields: ${got.n}`);
      expect(got.handlers === 0 && got.xss === undefined, 'the saved range was read as markup');
    } finally {
      await page.keyboard.press('Escape');
      await page.evaluate(() => window.demoTables.control.setState({ dates: { preset: '' } }));
    }
  });
  await check('sorting by a date column puts \' \', false and text after every date, both ways', async () => {
    const wrong = await page.evaluate(() => {
      const t = window.demoTables.control;
      const keep = t.getRows();
      const ids = () => [...document.querySelectorAll('#control [data-dt-body] [data-dt-row]')].map((b) => b.dataset.dtRow);
      const blanks = { 1: ' ', 2: false, 3: 'n/a' };
      const rows = keep.map((r, i) => (i in blanks ? { ...r, received: blanks[i] } : i === 4 ? { ...r, received: Date.UTC(1965, 0, 1) } : r));
      const want = Object.keys(blanks).map((i) => String(rows[i].id)).sort().join();
      const out = [];
      try {
        t.setRows(rows);
        for (const dir of [1, -1]) {
          t.setState({ sort: [{ key: 'received', dir }], pageSize: 100 });
          if (ids().slice(-3).sort().join() !== want) out.push(dir === 1 ? 'oldest first' : 'newest first');
        }
        return out;
      } finally {
        t.setRows(keep);
        t.setState({ pageSize: 25 });
      }
    });
    await button('reset').click();
    expect(!wrong.length, `not last: ${wrong.join(', ')}`);
  });
  await check('a row menu closes when its row leaves the page (setRows moves it off), focus back in the table', async () => {
    await button('reset').click();
    const id = await ctl.locator('[data-dt-body] [data-dt-row]').nth(0).getAttribute('data-dt-row');
    await ctl.locator('[data-dt-body] [data-dt-row]').nth(0).focus();
    await page.keyboard.press('Enter');
    await page.locator('#control [data-dt-menu] [data-dt-do]').first().waitFor();
    try {
      await page.evaluate((id) => { const t = window.demoTables.control; const rs = t.getRows(); window.__keep = rs; t.setRows(rs.map((r) => (String(r.id) === id ? { ...r, received: Date.UTC(2000, 0, 1) } : r))); }, id);
      const focus = await page.evaluate(() => (document.activeElement === document.body ? 'body' : document.activeElement.closest('#control') ? 'table' : 'elsewhere'));
      await page.waitForFunction(() => document.querySelector('#control [data-dt-menu]').hidden, null, { timeout: 3000 });
      expect(focus === 'table', `focus went to the ${focus}`);
    } finally {
      await page.evaluate(() => window.demoTables.control.setRows(window.__keep));
      await page.keyboard.press('Escape');
    }
  });
  await check('Date objects sort, filter and show as dates, like timestamps; an ISO string is text, not a date', async () => {
    const got = await page.evaluate(() => {
      const t = window.demoTables.control;
      const keep = t.getRows();
      const ids = () => [...document.querySelectorAll('#control [data-dt-body] [data-dt-row]')].map((b) => b.dataset.dtRow).join();
      const run = () => {
        t.setState({ sort: [{ key: 'received', dir: 1 }], pageSize: 100, dates: { preset: '' } });
        const order = ids();
        t.setState({ dates: { preset: 'custom', from: '2026-01-01', to: '2100-01-01' } });
        return { order, range: document.querySelector('#control [data-dt-range]').textContent };
      };
      try {
        const numbers = run();
        t.setRows(keep.map((r, i) => ({ ...r, received: i % 2 ? r.received : new Date(r.received) })));
        const other = run();
        const cell = document.querySelector('#control [data-dt-body] tr').children[2].textContent.trim();
        // An ISO string: shown as it is, last in a date sort, left out while dates are chosen
        const text = new Date(keep[0].received).toISOString();
        t.setRows(keep.map((r, i) => (i === 0 ? { ...r, received: text } : r)));
        t.setState({ sort: [{ key: 'received', dir: -1 }], pageSize: 100, dates: { preset: '' } });
        const rowsNow = [...document.querySelectorAll('#control [data-dt-body] [data-dt-row]')];
        const last = rowsNow[rowsNow.length - 1];
        const stringRow = { last: last.dataset.dtRow === String(keep[0].id), shows: last.closest('tr').children[2].textContent.trim() === text };
        t.setState({ dates: { preset: 'custom', from: '1900-01-01', to: '2100-01-01' } });
        stringRow.out = ![...document.querySelectorAll('#control [data-dt-body] [data-dt-row]')].some((b) => b.dataset.dtRow === String(keep[0].id));
        return { same: numbers.order === other.order, ranges: [numbers.range, other.range], cell, stringRow };
      } finally {
        t.setRows(keep);
        t.setState({ pageSize: 25, dates: { preset: '' } });
      }
    });
    await button('reset').click();
    expect(got.same, 'not the same order as timestamps');
    expect(got.ranges[0] === got.ranges[1], `filtered: ${got.ranges.join(' vs ')}`);
    expect(/^\d{1,2} [A-Z][a-z]{2}$/.test(got.cell), `cell shows ${got.cell}`);
    expect(got.stringRow.last && got.stringRow.shows && got.stringRow.out, `ISO string: ${JSON.stringify(got.stringRow)}`);
  });
  await check('a Date in a text column shows, searches, filters and exports as YYYY-MM-DD', async () => {
    await button('reset').click();
    try {
      const names = await page.evaluate(() => {
        const t = window.demoTables.control;
        const rs = t.getRows();
        window.__keep = rs;
        const at = Date.UTC(2025, 2, 1);
        t.setRows(rs.map((r, i) => (i === 0 ? { ...r, doctor: new Date(at) } : i === 1 ? { ...r, doctor: new Date(at) } : r)));
        return [rs[0].name, rs[1].name];
      });
      await ctl.locator('[data-dt-search]').fill('2025-03-01');
      await page.waitForFunction(() => window.demoTables.control.getState().search === '2025-03-01');
      const shown = await ctl.locator('[data-dt-body] tr').evaluateAll((trs) => trs.map((tr) => tr.textContent));
      expect(shown.length === 2 && shown.every((x) => x.includes('2025-03-01') && !x.includes('GMT')), `search: ${shown.join(' | ')}`);
      const [download] = await Promise.all([page.waitForEvent('download'), (async () => { await ctl.locator('[data-dt-open="export"]').click(); await page.locator('#control [data-dt-menu] [data-dt-export="view"]').click(); })()]);
      const csv = fs.readFileSync(await download.path(), 'utf8');
      expect(csv.split('2025-03-01').length - 1 === 2 && !csv.includes('GMT') && !csv.includes('[object'), `csv: ${csv.split(/\r?\n/).slice(1, 3).join(' | ')}`);
      await ctl.locator('[data-dt-search]').fill('');
      await page.evaluate(() => window.demoTables.control.setState({ search: '', filters: { doctor: { op: 'has', text: '2025-03' } } }));
      const n = await ctl.locator('[data-dt-body] tr').count();
      expect(n === 2, `"contains 2025-03" found ${n}`);
      expect(names.length === 2, 'names');
    } finally {
      await page.evaluate(() => window.demoTables.control.setRows(window.__keep));
      await button('reset').click();
    }
  });
  await check('a date column\'s search finds the date as shown ("2 Dec") and as YYYY-MM-DD, not its digits', async () => {
    const got = await page.evaluate(() => {
      const t = window.demoTables.control;
      const r = t.getRows()[0];
      const iso = new Date(r.received).toISOString().slice(0, 10);
      const shown = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(r.received);
      const has = (q) => { t.setState({ search: q }); return [...document.querySelectorAll('#control [data-dt-body] [data-dt-row]')].some((b) => b.dataset.dtRow === String(r.id)); };
      const out = { iso: has(iso), shown: has(shown), digits: has(String(r.received)) };
      t.setState({ search: '' });
      return out;
    });
    expect(got.iso && got.shown && !got.digits, JSON.stringify(got));
  });
  await check('a "contains" filter on a date column looks in the date as YYYY-MM-DD and as day and month, not its digits', async () => {
    const got = await page.evaluate(() => {
      const t = window.demoTables.control;
      const r = t.getRows()[0];
      const iso = new Date(r.received).toISOString().slice(0, 10);
      const shown = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(r.received);
      const has = (text) => { t.setState({ filters: { received: { op: 'has', text } } }); return [...document.querySelectorAll('#control [data-dt-body] [data-dt-row]')].some((b) => b.dataset.dtRow === String(r.id)); };
      const out = { iso: has(iso), shown: has(shown), digits: has(String(r.received)) };
      t.setState({ filters: {} });
      return out;
    });
    expect(got.iso && got.shown && !got.digits, JSON.stringify(got));
  });
  await check('today in the config can be any time on the day: Today still includes that morning', async () => {
    const n = await page.evaluate(() => {
      const el = document.createElement('div');
      document.body.append(el);
      const t = window.demoTables.mountTable(el, {
        name: 'Today', noun: ['row', 'rows'], title: 'name',
        columns: [{ key: 'name', label: 'Name' }, { key: 'at', label: 'At', type: 'date' }],
        rows: [{ id: 1, name: 'Morning', at: Date.UTC(2026, 11, 2, 9) }, { id: 2, name: 'Evening', at: Date.UTC(2026, 11, 2, 20) }, { id: 3, name: 'Day before', at: Date.UTC(2026, 11, 1, 20) }],
        search: ['name'], filters: [], tone: {}, sort: { key: 'name', dir: 1 }, views: [], actions: [], card: {}, date: { key: 'at', label: 'At', today: Date.UTC(2026, 11, 2, 15), earliest: Date.UTC(2026, 0, 1) },
      });
      try {
        t.setState({ dates: { preset: 'today' } });
        return [...el.querySelectorAll('[data-dt-body] [data-dt-row]')].map((b) => b.dataset.dtRow).sort().join();
      } finally { t.destroy?.(); el.remove(); }
    });
    expect(n === '1,2', `Today shows rows ${n}`);
  });
  await check('a date column\'s pattern and unit (seconds): cell, search, contains, date chip, card corner; export stays ISO', async () => {
    const got = await page.evaluate(() => {
      const el = document.createElement('div');
      document.body.append(el);
      let csv = '';
      const born = 625104000;   // 23 Oct 1989, in seconds
      const t = window.demoTables.mountTable(el, {
        name: 'Patterns', noun: ['row', 'rows'], title: 'name', layout: 'rows',
        columns: [{ key: 'name', label: 'Name' }, { key: 'born', label: 'Born', type: 'date', dateFormat: 'DD.MM.YYYY' }, { key: 'seen', label: 'Seen', type: 'date', dateFormat: 'monthYear' }],
        rows: [{ id: 1, name: 'Ada', born, seen: Date.UTC(1989, 9, 2) }, { id: 2, name: 'Bo', born: born + 40 * 86400, seen: Date.UTC(1990, 0, 2) }],
        search: ['name', 'born', 'seen'], filters: [], tone: {}, sort: { key: 'name', dir: 1 }, views: [], actions: [], card: {},
        date: { key: 'born', label: 'Born', unit: 'seconds', today: Date.UTC(1990, 0, 1), earliest: Date.UTC(1980, 0, 1) },
        onExport: (text) => { csv = text; },
      });
      const ids = () => [...el.querySelectorAll('[data-dt-body] [data-dt-row]')].map((b) => b.dataset.dtRow).join();
      try {
        const cell = [...el.querySelector('[data-dt-body] tr').children].map((td) => td.textContent.trim()).find((x) => /\d\./.test(x));
        const found = {};
        for (const q of ['23.10', 'oct 1989', '1989-10-23', String(born)]) { t.setState({ search: q }); found[q] = ids(); }
        t.setState({ search: '', filters: { born: { op: 'has', text: '23.10.1989' } } });
        const contains = ids();
        t.setState({ filters: {}, dates: { preset: 'custom', from: '1989-10-23', to: '1989-10-30' } });
        const chip = el.querySelector('[data-dt-chip="born"] .dt-chip-value')?.textContent ?? '';
        const ranged = ids();
        t.setState({ dates: { preset: '' }, layout: 'cards' });
        const corner = el.querySelector('.dt-list-date')?.textContent.trim();
        t.setState({ layout: 'rows' });
        el.querySelector('[data-dt-open="export"]').click();
        el.querySelector('[data-dt-export="view"]')?.click();
        return { cell, found, contains, chip, ranged, corner, csv };
      } finally { t.destroy(); el.remove(); }
    });
    expect(got.cell === '23.10.1989', `cell: ${got.cell}`);
    expect(got.found['23.10'] === '1' && got.found['oct 1989'] === '1' && got.found['1989-10-23'] === '1' && got.found[String(625104000)] === '', `search: ${JSON.stringify(got.found)}`);
    expect(got.contains === '1', `contains: ${got.contains}`);
    expect(got.chip.includes('23.10.1989 – 30.10.1989') && got.ranged === '1', `chip: ${got.chip}, rows ${got.ranged}`);
    expect(got.corner === '23.10.1989', `corner: ${got.corner}`);
    expect(got.csv.includes('1989-10-23') && got.csv.includes('1989-12-02') && !got.csv.includes('625104000') && !got.csv.includes('23.10.1989'), `csv: ${got.csv}`);
  });
  await check('the date chip shows whole dates whatever the format; export writes the date column (typed or not) in ISO 8601', async () => {
    const got = await page.evaluate(() => {
      const run = (dateFormat, locale = 'en-GB') => {
        const el = document.createElement('div');
        document.body.append(el);
        let csv = '';
        const t = window.demoTables.mountTable(el, {
          name: 'Chip', noun: ['row', 'rows'], title: 'name', layout: 'rows', locale,
          columns: [{ key: 'name', label: 'Name' }, { key: 'at', label: 'At', dateFormat }],
          rows: [{ id: 1, name: 'Ada', at: Date.UTC(1989, 9, 23) }, { id: 2, name: 'Bo', at: Date.UTC(1989, 9, 24, 14, 5, 9) }],
          search: ['name'], filters: [], tone: {}, sort: { key: 'name', dir: 1 }, views: [], actions: [], card: {},
          date: { key: 'at', label: 'At', today: Date.UTC(1990, 0, 1), earliest: Date.UTC(1980, 0, 1) },
          onExport: (text) => { csv = text; },
        });
        try {
          t.setState({ dates: { preset: 'custom', from: '1989-10-23', to: '1989-10-30' } });
          const chip = el.querySelector('[data-dt-chip="at"] .dt-chip-value')?.textContent ?? '';
          t.setState({ dates: { preset: '' } });
          el.querySelector('[data-dt-open="export"]').click();
          el.querySelector('[data-dt-export="view"]')?.click();
          return { chip, csv };
        } finally { t.destroy(); el.remove(); }
      };
      return { time: run('time'), monthYear: run('monthYear'), ukLong: run('ukLong'), medium: run('medium'), none: run(undefined),
        ukDateTime: run('ukDateTime'), usDateTime: run('usDateTime', 'en-US'), isoDateTime: run('isoDateTime') };
    });
    expect(got.time.chip === '23 Oct 1989 – 30 Oct 1989', `time: ${got.time.chip}`);
    expect(got.monthYear.chip === '23 Oct 1989 – 30 Oct 1989', `monthYear: ${got.monthYear.chip}`);
    expect(got.ukLong.chip === '23 October 1989 – 30 October 1989', `ukLong: ${got.ukLong.chip}`);
    expect(got.medium.chip === '23 Oct 1989 – 30 Oct 1989', `medium: ${got.medium.chip}`);
    expect(got.none.chip === '23 Oct – 30 Oct', `default: ${got.none.chip}`);
    expect(got.ukDateTime.chip === '23 Oct 1989 – 30 Oct 1989', `ukDateTime: ${got.ukDateTime.chip}`);
    expect(got.isoDateTime.chip === '23 Oct 1989 – 30 Oct 1989', `isoDateTime: ${got.isoDateTime.chip}`);
    expect(got.usDateTime.chip === 'Oct 23, 1989 – Oct 30, 1989', `usDateTime (en-US): ${got.usDateTime.chip}`);
    expect(got.time.csv.includes('Ada,1989-10-23\r\n') && got.time.csv.includes('Bo,1989-10-24T14:05:09.000Z'), `csv: ${JSON.stringify(got.time.csv)}`);
  });
  await check('a date column holding text or objects warns once per column, also when it arrives later (a value that throws counts); hooked columns other than config.date\'s are left alone', async () => {
    const got = await page.evaluate(() => {
      const el = document.createElement('div');
      document.body.append(el);
      const warnings = [];
      const was = console.warn;
      console.warn = (...a) => warnings.push(a.join(' '));
      let t;
      try {
        const revoked = Proxy.revocable({}, {}); revoked.revoke();
        const throwing = { id: 3, name: 'Cy', at: 0, tbc: 'TBC', due: 0, when: revoked.proxy };   // looking at it throws
        const rows = [{ id: 1, name: 'Ada', at: '2025-03-01', due: { valueOf: () => 0 }, when: 0, tbc: 'TBC' }, { id: 2, name: 'Bo', at: Date.UTC(2025, 2, 1), due: new Date(0), when: 0, tbc: 0 }, throwing];
        const good = [{ id: 9, name: 'Di', at: 0, due: 0, when: 0, tbc: 0 }];
        t = window.demoTables.mountTable(el, {
          name: 'Warn', noun: ['row', 'rows'], title: 'name', layout: 'rows', rows: good,
          columns: [{ key: 'name', label: 'Name' }, { key: 'at', label: 'At', sortValue: (r) => String(r.at) }, { key: 'due', label: 'Due', type: 'date' }, { key: 'when', label: 'When', type: 'date' },
            { key: 'tbc', label: 'TBC', type: 'date', sortValue: (r) => (typeof r.tbc === 'number' ? r.tbc : Infinity) }],
          search: ['name'], filters: [], tone: {}, sort: { key: 'name', dir: 1 }, views: [], actions: [], card: {},
          date: { key: 'at', label: 'At', today: Date.UTC(2026, 0, 1), earliest: Date.UTC(2020, 0, 1) },
        });
        if (warnings.length) return ['warned on good rows', ...warnings];
        t.setRows(rows.slice());
        t.setRows(rows.slice());
        t.setState({ search: 'a' });
        return warnings;
      } finally {
        console.warn = was;
        try { t?.destroy(); } finally { el.remove(); }
      }
    });
    const of = (k) => got.filter((w) => w.includes(`column "${k}"`));
    expect(of('at').length === 1 && of('due').length === 1 && of('when').length === 1 && of('tbc').length === 0 && got.length === 3, JSON.stringify(got));
    expect(of('at')[0] === 'nice-tables: column "at" has values that aren\'t dates (text, objects, true/false, NaN, invalid Dates or out-of-range numbers); store a timestamp or a Date (see README: Dates)', of('at')[0]);
  });
  await check('the date warning catches false, NaN, invalid Dates, out-of-range numbers and milliseconds in seconds (saying so), not null; it looks at the first 200 values in 5,000 rows', async () => {
    const got = await page.evaluate(() => {
      const el = document.createElement('div');
      document.body.append(el);
      const warnings = [];
      const was = console.warn;
      console.warn = (...a) => warnings.push(a.join(' '));
      let t;
      try {
        // 'many' has 200 good values before a bad one; 'sparse' a bad one after 249 empty rows; 'far' one after 5,000
        const rows = Array.from({ length: 5001 }, (_, i) => ({ id: i + 1, name: `R${i}`, flag: i === 5 ? false : 0, nan: i === 5 ? NaN : 0, secs: i === 5 ? 1e16 : 0,
          ms: i === 5 ? Date.now() : 0, many: i === 200 ? 'x' : 0, sparse: i === 249 ? 'x' : null, far: i === 5000 ? 'x' : null,
          nul: i % 2 ? null : 0, invalid: i === 5 ? new Date('nope') : 0,
          both: i === 0 ? Date.now() : i === 3 ? '2025-03-01' : 0, huge: i === 5 ? 1e15 : 0, cap: i === 5 ? 1e14 : 0 }));
        t = window.demoTables.mountTable(el, {
          name: 'Warn2', noun: ['row', 'rows'], title: 'name', layout: 'rows', rows,
          columns: ['name', 'flag', 'nan', 'secs', 'ms', 'many', 'sparse', 'far', 'nul', 'invalid', 'both', 'huge', 'cap'].map((key) => ({ key, label: key, ...(key === 'name' ? {} : { type: 'date' }),
            ...(['secs', 'ms', 'both', 'huge', 'cap'].includes(key) ? { unit: 'seconds' } : {}) })),
          search: ['name'], filters: [], tone: {}, sort: { key: 'name', dir: 1 }, views: [], actions: [], card: {},
        });
        return warnings;
      } finally {
        console.warn = was;
        try { t?.destroy(); } finally { el.remove(); }
      }
    });
    const of = (k) => got.filter((w) => w.includes(`column "${k}"`)).length;
    expect(of('flag') === 1 && of('nan') === 1 && of('both') === 2 && of('secs') === 1 && of('ms') === 1 && of('many') === 0 && of('sparse') === 1 && of('far') === 0 && of('nul') === 0 && of('invalid') === 1, JSON.stringify(got));
    expect(got.includes('nice-tables: column "ms" has values that look like milliseconds, but its unit is seconds (see README: Dates)'), JSON.stringify(got.filter((w) => w.includes('"ms"'))));
    expect(got.some((w) => w.includes('column "secs" has values that aren\'t dates')), 'secs: out of range, not milliseconds');
    const msg = (k, kind) => got.filter((w) => w.includes(`column "${k}"`) && w.includes(kind === 'ms' ? 'look like milliseconds' : 'aren\'t dates')).length;
    expect(msg('both', 'ms') === 1 && msg('both', 'not') === 1, `both: ${JSON.stringify(got.filter((w) => w.includes('"both"')))}`);
    expect(msg('huge', 'not') === 1 && msg('huge', 'ms') === 0, `1e15: ${JSON.stringify(got.filter((w) => w.includes('"huge"')))}`);
    expect(msg('cap', 'ms') === 1 && msg('cap', 'not') === 0, `1e14: ${JSON.stringify(got.filter((w) => w.includes('"cap"')))}`);
  });
  await check('export: formulas made inert (headers, phone numbers and long-year dates too; not plain numbers); hooks first and safe; odd values give nothing', async () => {
    const got = await page.evaluate(() => {
      const el = document.createElement('div');
      document.body.append(el);
      const errs = [];
      const was = console.error;
      console.error = (...a) => errs.push(String(a[0]));
      let csv = '', t;
      try {
        const revoked = Proxy.revocable({}, {}); revoked.revoke();
        const d = Date.UTC(2025, 0, 1);
        let exporting = false;
        // A row whose y can't be read while exporting (its hook doesn't need it)
        const trap = { id: 9, name: '\r-1', n: 6, x: 'q', when: '', d };
        Object.defineProperty(trap, 'y', { get() { if (exporting) throw new Error('no'); return 'y'; }, enumerable: true });
        t = window.demoTables.mountTable(el, {
          name: 'Csv', noun: ['row', 'rows'], title: 'name', layout: 'rows',
          columns: [{ key: 'name', label: 'Name' }, { key: 'n', label: 'N' },
            { key: 'x', label: 'X', exportValue: (r) => { if (r.id === 2) throw new Error('no'); return r.id === 3 ? null : r.x; } },
            { key: 'when', label: 'When' },
            { key: 'd', label: '=Total', type: 'date', exportValue: () => { throw new Error('no'); } },
            { key: 'e', label: 'E', type: 'date' },
            { key: 'y', label: 'Y', exportValue: (r) => `hook ${r.id}` },
            { key: 'f', label: 'F', type: 'date', exportValue: (r) => (r.id === 1 ? 14 : r.id === 2 ? new Date(Date.UTC(2025, 5, 1)) : undefined) }],
          rows: [{ id: 1, name: '=SUM(A1)', n: -5, x: '@cmd', when: new Date(Date.UTC(-1, 0, 1)), d: Date.UTC(2025, 0, 1, 9, 30), e: Date.UTC(20000, 0, 1) },
            { id: 2, name: '+44 (0)20 7946-0000', n: -3, x: '-2', when: 'ok', d, e: Date.UTC(-1, 0, 1) },
            { id: 3, name: '\tTab', n: 0, x: 'y', when: NaN, d },
            { id: 4, name: 'Plain', n: 1, x: new Date(Date.UTC(2025, 2, 1)), when: [['red team', 'blue'], 'Ann'], d },
            { id: 5, name: '-cmd', n: 2, x: ['p', NaN, Infinity, 'q'], when: Object.create(null), d },
            { id: 6, name: 'Revoked', n: 3, x: '+1.5e3', when: revoked.proxy, d },
            { id: 7, name: '+1-555-123-4567', n: 4, x: 'z', when: -Infinity, d },
            { id: 8, name: '\t5', n: 5, x: '-1.5', when: '', d }, trap],
          search: ['name'], filters: [], tone: {}, sort: { key: 'n', dir: 1 }, views: [], actions: [], card: {},
          onExport: (text) => { csv = text; },
        });
        exporting = true;
        el.querySelector('[data-dt-open="export"]').click();
        el.querySelector('[data-dt-export="view"]')?.click();
        exporting = false;
        return { lines: csv.split('\r\n'), errs };
      } finally {
        console.error = was;
        try { t?.destroy(); } finally { el.remove(); }
      }
    });
    const want = ["Name,N,X,When,'=Total,E,Y,F",
      "'=SUM(A1),-5,'@cmd,'-000001-01-01,2025-01-01T09:30:00.000Z,'+020000-01-01,hook 1,14",
      "'+44 (0)20 7946-0000,-3,-2,ok,2025-01-01,'-000001-01-01,hook 2,2025-06-01",
      "\"'\tTab\",0,,,2025-01-01,,hook 3,",
      'Plain,1,2025-03-01,"red team; blue; Ann",2025-01-01,,hook 4,',
      "'-cmd,2,\"p; ; ; q\",,2025-01-01,,hook 5,",
      'Revoked,3,+1.5e3,,2025-01-01,,hook 6,',
      "'+1-555-123-4567,4,z,,2025-01-01,,hook 7,",
      "\"'\t5\",5,-1.5,,2025-01-01,,hook 8,",
      "\"'\r-1\",6,q,,2025-01-01,,hook 9,"];
    want.forEach((w, i) => expect(got.lines[i] === w, `line ${i}: ${JSON.stringify(got.lines[i])}, not ${JSON.stringify(w)}`));
    for (const k of ['x', 'd']) expect(got.errs.filter((e) => e.includes(`exportValue hook for column "${k}" threw; using the column's value instead`)).length === 1, JSON.stringify(got.errs));
  });
  await check('a dateFormat that throws (bad Intl options): the search, card corner and chip still work', async () => {
    const got = await page.evaluate(() => {
      const el = document.createElement('div');
      document.body.append(el);
      const was = console.error;
      console.error = () => {};
      let t;
      try {
        t = window.demoTables.mountTable(el, {
          name: 'Bad', noun: ['row', 'rows'], title: 'name', layout: 'rows',
          columns: [{ key: 'name', label: 'Name' }, { key: 'at', label: 'At', type: 'date', dateFormat: { dateStyle: 'bogus' } }],
          rows: [{ id: 1, name: 'Ada', at: Date.UTC(1989, 9, 23) }, { id: 2, name: 'Bo', at: Date.UTC(1990, 0, 2) }],
          search: ['name', 'at'], filters: [], tone: {}, sort: { key: 'name', dir: 1 }, views: [], actions: [], card: {},
          date: { key: 'at', label: 'At', today: Date.UTC(1990, 0, 1), earliest: Date.UTC(1980, 0, 1) },
        });
        const ids = () => [...el.querySelectorAll('[data-dt-body] [data-dt-row]')].map((b) => b.dataset.dtRow).join();
        t.setState({ search: '1989-10-23' });
        const search = ids();
        t.setState({ search: '', dates: { preset: 'custom', from: '1989-10-01', to: '1989-10-30' } });
        const chip = el.querySelector('[data-dt-chip="at"] .dt-chip-value')?.textContent ?? '';
        const ranged = ids();
        t.setState({ dates: { preset: '' }, layout: 'cards' });
        const corner = el.querySelector('.dt-list-date')?.textContent.trim();
        return { search, chip, ranged, corner };
      } finally {
        console.error = was;
        try { t?.destroy(); } finally { el.remove(); }
      }
    });
    expect(got.search === '1' && got.ranged === '1', JSON.stringify(got));
    expect(got.chip === '1 Oct 1989 – 30 Oct 1989' && got.corner === '23 Oct', JSON.stringify(got));
  });
  await check('searching "nan" or "infinity" doesn\'t find a row whose date is NaN or Infinity', async () => {
    const got = await page.evaluate(() => {
      const el = document.createElement('div');
      document.body.append(el);
      const was = console.warn;
      console.warn = () => {};
      let t;
      try {
        t = window.demoTables.mountTable(el, {
          name: 'Nan', noun: ['row', 'rows'], title: 'name', layout: 'rows', searchDelay: 0,
          columns: [{ key: 'name', label: 'Name' }, { key: 'at', label: 'At', type: 'date' }],
          rows: [{ id: 1, name: 'Ada', at: NaN }, { id: 2, name: 'Bo', at: Infinity }, { id: 3, name: 'Cy', at: 'TBC' }],
          search: ['name', 'at'], filters: [], tone: {}, sort: { key: 'name', dir: 1 }, views: [], actions: [], card: {},
        });
        const ids = (q) => { t.setState({ search: q }); return [...el.querySelectorAll('[data-dt-body] [data-dt-row]')].map((b) => b.dataset.dtRow).join(); };
        return { nan: ids('nan'), inf: ids('infinity'), tbc: ids('tbc') };
      } finally {
        console.warn = was;
        try { t?.destroy(); } finally { el.remove(); }
      }
    });
    expect(got.nan === '' && got.inf === '' && got.tbc === '3', JSON.stringify(got));
  });
  await check('hostile rows (no toString, revoked Proxies, throwing getters and hooks): mount, search, filter, sort, select, export, views and paging all work', async () => {
    const before = errors.length;
    const got = await page.evaluate(() => {
      const el = document.createElement('div');
      document.body.append(el);
      const logged = [];
      const was = [console.error, console.warn];
      console.error = (...a) => logged.push(String(a[0]));
      console.warn = () => {};
      let t, csv = '';
      try {
        const revoked = Proxy.revocable({}, {}); revoked.revoke();
        const rows = Array.from({ length: 30 }, (_, i) => {
          const r = { id: i + 1, name: `Row ${i + 1}`, obj: i % 3 === 0 ? Object.create(null) : i % 3 === 1 ? revoked.proxy : `text ${i}`,
            at: i % 4 === 0 ? Object.create(null) : i % 4 === 1 ? revoked.proxy : i % 4 === 2 ? true : Date.UTC(2025, 0, i + 1), n: i };
          // Every fifth row's tag can't be read at all
          Object.defineProperty(r, 'tag', { enumerable: true, get() { if (i % 5 === 0) throw new Error('getter'); return i % 2 ? 'odd' : Object.create(null); } });
          return r;
        });
        const boom = (r) => { if (r.n % 2) throw new Error('hook'); return `h${r.n}`; };
        t = window.demoTables.mountTable(el, {
          name: 'Hostile', noun: ['row', 'rows'], title: 'name', layout: 'rows', pageSize: 100, searchDelay: 0, rows,
          columns: [{ key: 'name', label: 'Name' }, { key: 'obj', label: 'Obj' }, { key: 'tag', label: 'Tag', type: 'badge', format: (v) => { if (v === 'odd') throw new Error('format'); return String(v); } },
            { key: 'at', label: 'At', type: 'date' },
            { key: 'h', label: 'H', searchValue: boom, filterValue: boom, sortValue: (r) => { if (r.n % 3 === 0) throw new Error('sort'); return r.n; }, exportValue: boom }],
          search: ['name', 'obj', 'tag', 'at', 'h'], filters: [{ key: 'tag', label: 'Tag', options: ['odd'] }], tone: {}, sort: { key: 'name', dir: 1 },
          views: [{ name: 'All', filters: {} }], actions: [], card: {}, date: { key: 'at', label: 'At', today: Date.UTC(2025, 1, 1), earliest: Date.UTC(2024, 0, 1) },
          onExport: (text) => { csv = text; },
        });
        const ids = () => [...el.querySelectorAll('[data-dt-body] [data-dt-row]')].map((b) => b.dataset.dtRow);
        const out = { mounted: ids().length };
        t.setState({ search: 'row 1' }); out.search = ids().length;
        t.setState({ search: 'h4' }); out.hook = ids().join();
        t.setState({ search: 'true' }); out.trueSearch = ids().length;   // true in the date column shows a dash: not found
        t.setState({ search: '', filters: { tag: { op: 'is', values: ['odd'] } } }); out.is = ids().length;
        t.setState({ filters: { h: { op: 'has', text: 'h' } } }); out.has = ids().length;
        t.setState({ filters: { obj: { op: 'has', text: 'text' } } }); out.obj = ids().length;
        t.setState({ filters: {}, dates: { preset: 'custom', from: '2025-01-01', to: '2025-01-31' } }); out.dates = ids().length;
        t.setState({ dates: { preset: '' } });
        for (const key of ['name', 'obj', 'tag', 'at', 'h']) for (const dir of [1, -1]) { t.setState({ sort: [{ key, dir }] }); out[`sort ${key} ${dir}`] = ids().length; }
        t.setState({ sort: [{ key: 'h', dir: 1 }] });
        out.hSortLast = ids().slice(0, 3).join();
        t.setSelection(rows.map((r) => r.id)); out.selected = t.getSelection().length;
        el.querySelector('[data-dt-open="export"]').click();
        el.querySelector('[data-dt-export="selected"]')?.click();
        out.csvLines = csv.split('\r\n').length;
        t.setViews([{ name: 'Odd', state: { filters: { tag: { op: 'is', values: ['odd'] } } } }]); out.views = t.getViews().length;
        t.setState({ pageSize: 10 }); t.setState({ page: 2 }); out.page = ids().join();
        t.setState({ layout: 'cards' }); out.cards = el.querySelectorAll('[data-dt-list] li, .dt-list li').length;
        out.logged = logged.length;
        return out;
      } finally {
        [console.error, console.warn] = was;
        try { t?.destroy(); } finally { el.remove(); }
      }
    });
    expect(errors.length === before, `uncaught: ${errors.slice(before).join(' | ')}`);
    expect(got.mounted === 30 && got.search === 11 && got.hook === '5' && got.trueSearch === 0 && got.is === 12 && got.has === 15 && got.obj === 10 && got.dates === 7, JSON.stringify(got));
    expect(Object.keys(got).filter((k) => k.startsWith('sort ')).every((k) => got[k] === 30), JSON.stringify(got));
    // Sorted by h, whose sortValue throws for every third row: those go last, the rest in order
    expect(got.hSortLast === '2,3,5', `h sort: ${got.hSortLast}`);
    expect(got.selected === 30 && got.csvLines === 31 && got.views === 1 && got.page.split(',').length === 10 && got.cards > 0 && got.logged > 0, JSON.stringify(got));
  });
  await check('0.2.1 keeps 0.2.0\'s results: sortValue Dates and booleans, Number wrappers and bigints sort as before; odd lists, ids, titles, ranks, tones and disabled hooks don\'t break anything', async () => {
    const before = errors.length;
    const got = await page.evaluate(async () => {
      const el = document.createElement('div');
      document.body.append(el);
      const logged = [];
      const was = [console.error, console.warn];
      console.error = (...a) => logged.push(String(a[0]));
      console.warn = () => {};
      let t, csv = '';
      const out = {};
      try {
        const badIndex = ['a', 'b']; Object.defineProperty(badIndex, 0, { get() { throw new Error('index'); } });
        const badLength = new Proxy(['c'], { get(o, p) { if (p === 'length') throw new Error('length'); return o[p]; } });
        const rows = [10, 9, 100].map((n, i) => ({ id: i + 1, name: `R${i + 1}`, n, wrap: new Number(n), big: BigInt(n), status: ['Low', 'constructor', 'High'][i],
          tags: i === 0 ? ['urgent', Object.create(null)] : ['calm'], odd: i === 0 ? badIndex : i === 1 ? badLength : ['x'] }));
        Object.defineProperty(rows[1], 'name', { enumerable: true, get() { throw new Error('title'); } });
        rows.push({ id: 4, name: 'R4', n: 50, wrap: new Number(50), big: 50n, status: 'High', tags: [], odd: [] });
        window.__ran = 0;
        t = window.demoTables.mountTable(el, {
          name: 'Same', noun: ['row', 'rows'], title: 'name', layout: 'rows', searchDelay: 0, rows,
          columns: [{ key: 'name', label: 'Name' }, { key: 'wrap', label: 'Wrap' }, { key: 'big', label: 'Big' },
            { key: 'when', label: 'When', sortValue: (r) => new Date(Date.UTC(2025, 0, 1) - r.n * 864e5) },
            { key: 'even', label: 'Even', sortValue: (r) => r.n % 2 === 1 },
            { key: 'status', label: 'Status', type: 'badge' }, { key: 'tags', label: 'Tags', type: 'tags' }, { key: 'odd', label: 'Odd' }],
          search: ['name', 'tags'], filters: [], tone: { High: 'red' }, rank: { status: { High: 0, Low: 1 } }, sort: { key: 'n', dir: 1 }, views: [], card: {},
          actions: [{ id: 'go', label: 'Go', icon: 'check', disabled: (r) => { if (r.n === 10) throw new Error('disabled'); return false; }, apply: (picked) => { window.__ran += picked.length; }, done: () => 'done' }],
          onExport: (text) => { csv = text; },
        });
        const names = () => [...el.querySelectorAll('[data-dt-body] [data-dt-row]')].map((b) => `R${b.dataset.dtRow}`);
        const by = (key, dir = 1) => { t.setState({ sort: [{ key, dir }] }); return names().join(); };
        out.mounted = names().length;
        // R1's tags cell: one tag can't be turned into text, so the cell shows a dash (and says so once), as in 0.2.0
        out.tagCell = el.querySelector('[data-dt-body] [data-dt-row="1"]').closest('tr').querySelector('td:nth-child(7)').textContent.trim() === '–';
        out.wrap = by('wrap'); out.big = by('big'); out.when = by('when'); out.even = by('even'); out.status = by('status');
        out.tone = [...el.querySelectorAll('[data-dt-body] .dt-badge')].filter((b) => b.textContent === 'constructor').map((b) => b.dataset.tone).join();
        t.setState({ sort: [{ key: 'n', dir: 1 }], filters: { odd: { op: 'has', text: 'b' } } }); out.oddFilter = names().length;
        t.setState({ filters: {} }); out.oddSort = by('odd');
        t.setState({ search: 'urgent' }); out.urgent = names().join();
        t.setState({ search: '', sort: [{ key: 'n', dir: 1 }] });
        el.querySelector('[data-dt-open="export"]').click();
        el.querySelector('[data-dt-export="view"]')?.click();
        out.csvUrgent = csv.split('\r\n').some((l) => l.includes('urgent; '));
        // The row menu for R1 (whose disabled hook throws) and R2 (whose title can't be read)
        for (const id of ['1', '2']) {
          el.querySelector(`[data-dt-body] [data-dt-row="${id}"]`).click();
          const go = document.querySelector('[data-dt-menu] [data-dt-do="go"]') || el.querySelector('[data-dt-do="go"]');
          out[`menu${id}`] = go ? (go.disabled ? 'disabled' : 'enabled') : 'none';
          go?.click();
          await new Promise((done) => setTimeout(done, 50));
        }
        out.ran = window.__ran;
        out.logged = logged;
        return out;
      } catch (e) { out.error = String(e && e.stack || e); return out; } finally {
        [console.error, console.warn] = was;
        delete window.__ran;
        try { t?.destroy(); } finally { el.remove(); }
      }
    });
    expect(!got.error && errors.length === before, `error: ${got.error} | uncaught: ${errors.slice(before).join(' | ')}`);
    expect(got.mounted === 4, `mounted ${got.mounted}`);
    // n is 10, 9, 100 and 50
    expect(got.wrap === 'R2,R1,R4,R3', `Number wrappers sort numerically: ${got.wrap}`);
    expect(got.big === 'R2,R1,R4,R3', `bigints sort numerically: ${got.big}`);
    expect(got.when === 'R3,R4,R1,R2', `a sortValue giving Dates sorts by time: ${got.when}`);
    expect(got.even === 'R1,R3,R4,R2', `a sortValue giving booleans puts false first (ties by id): ${got.even}`);
    expect(got.status === 'R3,R4,R1,R2', `rank: 'constructor' isn't ranked, so it goes last (ties by id): ${got.status}`);
    expect(got.oddFilter === 1 && got.oddSort.split(',').length === 4, `odd lists: filter ${got.oddFilter}, sort ${got.oddSort}`);
    expect(got.tone === 'grey', `tone for 'constructor': ${got.tone}`);
    expect(got.urgent === 'R1' && got.csvUrgent, `urgent: ${got.urgent}, csv ${got.csvUrgent}`);
    expect(got.tagCell, 'the tags cell with an unreadable tag shows a dash');
    expect(got.menu1 === 'enabled' && got.menu2 === 'enabled' && got.ran === 2, `menus ${got.menu1}, ${got.menu2}; ran ${got.ran}`);
    const said = (s) => got.logged.filter((l) => l.includes(s)).length;
    expect(said('disabled hook of action "go"') === 1, `the throwing disabled hook is logged once: ${got.logged.join(' | ')}`);
  });
  // Mounts a small table for one case, with the console caught, and always cleans up
  const small = (name, rows, extra, body) => page.evaluate(async ({ name, rows, extra, body }) => {
    const el = document.createElement('div');
    document.body.append(el);
    const logged = { error: [], warn: [] };
    const was = [console.error, console.warn];
    console.error = (...a) => logged.error.push(String(a[0]));
    console.warn = (...a) => logged.warn.push(String(a[0]));
    let t;
    try {
      const make = new Function(`return (${rows})`)();
      const more = new Function(`return (${extra})`)();
      t = window.demoTables.mountTable(el, { name, noun: ['row', 'rows'], title: 'name', layout: 'rows', searchDelay: 0, rows: make(),
        columns: [{ key: 'name', label: 'Name' }], search: ['name'], filters: [], tone: {}, sort: { key: 'name', dir: 1 }, views: [], actions: [], card: {}, ...more });
      const ids = () => [...el.querySelectorAll('[data-dt-body] [data-dt-row]')].map((b) => b.dataset.dtRow).join();
      const out = await new Function('t', 'el', 'ids', 'make', `return (async () => { ${body} })()`)(t, el, ids, make);
      return { out, logged };
    } catch (e) { return { error: String(e && e.stack || e), logged }; } finally {
      [console.error, console.warn] = was;
      try { t?.destroy(); } finally { el.remove(); }
    }
  }, { name, rows, extra, body });
  await check('rows that aren\'t objects with an id that can be text are left out (warned once per load); selection never sees them', async () => {
    const before = errors.length;
    const got = await small('Bad rows', `() => {
      const thrower = { name: 'T' }; Object.defineProperty(thrower, 'id', { get() { throw new Error('id'); } });
      return [{ id: 1, name: 'A' }, null, { id: Object.create(null), name: 'N' }, thrower, undefined, { id: 2, name: 'B' }, { id: '3', name: 'C' }];
    }`, '{}', `
      const out = { mounted: ids(), rows: t.getRows().length };
      el.querySelector('[data-dt-select-all]').click();
      out.all = JSON.stringify(t.getSelection());
      t.setSelection(t.getSelection());
      out.again = JSON.stringify(t.getSelection());
      t.setSelection([Object.create(null), 2]);
      out.odd = JSON.stringify(t.getSelection());
      t.setSelection([1, 2, '3']);
      t.setRows(make().map((r) => (r && typeof r === 'object' && ['number', 'string'].includes(typeof Object.getOwnPropertyDescriptor(r, 'id')?.value) ? { ...r } : r)));
      out.kept = JSON.stringify(t.getSelection());
      out.keptRows = t.getSelectedRows().every((r) => t.getRows().includes(r));
      out.nul = [...el.querySelectorAll('[data-dt-row], [data-dt-select]')].some((b) => /\\u0000/.test(b.outerHTML));
      return out;
    `);
    expect(!got.error && errors.length === before, `error: ${got.error} | uncaught: ${errors.slice(before).join(' | ')}`);
    const o = got.out;
    expect(o.mounted === '1,2,3' && o.rows === 7, `mounted ${o.mounted}, getRows ${o.rows} (the app's own list, all of it)`);
    expect(o.all === '[1,2,"3"]' && o.again === o.all, `select-all ${o.all}, again ${o.again}`);
    expect(o.odd === '[2]', `setSelection skips an id that can't be text: ${o.odd}`);
    expect(o.kept === '[1,2,"3"]' && o.keptRows, `setRows with fresh copies keeps the selection: ${o.kept} (${o.keptRows})`);
    expect(!o.nul, 'a made-up key reached the page');
    const warned = got.logged.warn.filter((w) => w.includes('left out 4 rows'));
    expect(warned.length === 2 && got.logged.error.length === 0, `one warning per load: ${got.logged.warn.join(' | ')} / errors ${got.logged.error.join(' | ')}`);
  });
  await check('a title that can\'t be read, or is missing, gives an empty name: in the cell, the labels and the initials', async () => {
    const got = await small('Titles', `() => {
      const r = { id: 1 }; Object.defineProperty(r, 'name', { enumerable: true, get() { throw new Error('title'); } });
      return [r, { id: 2 }];
    }`, '{}', `
      return [...el.querySelectorAll('[data-dt-body] tr')].map((tr) => ({
        name: tr.querySelector('.dt-name > span:last-child').textContent,
        box: tr.querySelector('[data-dt-select]').getAttribute('aria-label'),
        more: tr.querySelector('[data-dt-row]').getAttribute('aria-label'),
        initials: tr.querySelector('.dt-avatar')?.textContent ?? '',
      }));
    `);
    expect(!got.error, got.error);
    expect(got.out.length === 2 && got.out.every((r) => r.name === '' && r.initials === '' && !/undefined/.test(r.box + r.more)), JSON.stringify(got.out));
  });
  await check('tone and rank: entries set to undefined and keys like valueOf fall back to grey and unranked', async () => {
    const got = await small('Tones', `() => [{ id: 1, name: 'A', s: 'High', valueOf: 3 }, { id: 2, name: 'B', s: 'Low', valueOf: 1 }, { id: 3, name: 'C', s: 'Mid', valueOf: 2 }]`,
      `{ columns: [{ key: 'name', label: 'Name' }, { key: 's', label: 'S', type: 'badge' }, { key: 'valueOf', label: 'V' }], tone: { High: undefined, Low: 'red' }, rank: { s: { High: undefined, Low: 0, Mid: 1 } } }`, `
      const tones = [...el.querySelectorAll('[data-dt-body] .dt-badge')].map((b) => b.textContent + '=' + b.dataset.tone).join();
      t.setState({ sort: [{ key: 's', dir: 1 }] }); const rank = ids();
      t.setState({ sort: [{ key: 's', dir: -1 }] }); const rankDown = ids();
      t.setState({ sort: [{ key: 'valueOf', dir: 1 }] }); const byValueOf = ids();
      return { tones, rank, rankDown, byValueOf };
    `);
    expect(!got.error, got.error);
    // High: undefined ranks as 99 (after the ranked values, and first going down), not as nothing to sort by
    const bad = [got.out.tones !== 'High=grey,Low=red,Mid=grey' && `tones ${got.out.tones}`, got.out.rank !== '2,3,1' && `rank ${got.out.rank}`,
      got.out.rankDown !== '1,3,2' && `rank going down ${got.out.rankDown}`, got.out.byValueOf !== '2,3,1' && `a column keyed valueOf: ${got.out.byValueOf}`].filter(Boolean);
    expect(!bad.length, bad.join('; '));
  });
  await check('the sort is a total order: equal Dates fall to the tie-break both ways, and mixed 9, "9" and "a" sort the same whatever the input order', async () => {
    const got = await small('Order', `() => [{ id: 1, name: 'A', m: 'a' }, { id: 2, name: 'B', m: 9 }, { id: 3, name: 'C', m: '9' }, { id: 4, name: 'D', m: 'a' }, { id: 5, name: 'E', m: 9 }]`,
      `{ columns: [{ key: 'name', label: 'Name' }, { key: 'same', label: 'Same', sortValue: () => new Date(Date.UTC(2025, 0, 1)) }, { key: 'm', label: 'M', sortValue: (r) => r.m }] }`, `
      const by = (key, dir) => { t.setState({ sort: [{ key, dir }] }); return ids(); };
      const out = { up: by('same', 1), down: by('same', -1), orders: [] };
      const base = make();
      for (const order of [[0, 1, 2, 3, 4], [4, 3, 2, 1, 0], [2, 0, 4, 1, 3], [1, 3, 0, 4, 2]]) { t.setRows(order.map((i) => base[i])); out.orders.push(by('m', 1)); }
      return out;
    `);
    expect(!got.error, got.error);
    const bad = [(got.out.up !== '1,2,3,4,5' || got.out.down !== '1,2,3,4,5') && `equal Dates: up ${got.out.up}, down ${got.out.down}`,
      !got.out.orders.every((o) => o === '2,3,5,1,4') && `mixed keys: ${got.out.orders.join(' / ')}`].filter(Boolean);
    expect(!bad.length, bad.join('; '));
  });
  await check('an action whose done hook throws still finishes: a plain message, the redraw, and one log', async () => {
    const got = await small('Done', `() => [{ id: 1, name: 'A', v: 'old' }]`,
      `{ columns: [{ key: 'name', label: 'Name' }, { key: 'v', label: 'V' }], actions: [{ id: 'go', label: 'Go', icon: 'check', apply: (rs) => { rs.forEach((r) => { r.v = 'new'; }); }, done: () => { throw new Error('done'); } }] }`, `
      el.querySelector('[data-dt-body] [data-dt-row="1"]').click();
      document.querySelector('[data-dt-menu] [data-dt-do="go"]').click();
      await new Promise((d) => setTimeout(d, 50));
      return { toast: el.querySelector('[data-dt-toast]').textContent, cell: el.querySelector('[data-dt-body] tr td:nth-child(2)').textContent.trim() };
    `);
    expect(!got.error, got.error);
    expect(got.out.toast === 'Go: done for A' && got.out.cell === 'new', JSON.stringify(got.out));
    expect(got.logged.error.filter((e) => e.includes('done hook of action "go"')).length === 1, got.logged.error.join(' | '));
  });
  await check('config.date\'s column without type date keeps 0.2.0\'s search text for values that aren\'t dates', async () => {
    const got = await small('Dated', `() => [{ id: 1, name: 'A', when: ['soon', 'later'] }, { id: 2, name: 'B', when: Date.UTC(2025, 0, 2) }, { id: 3, name: 'C', when: 'TBC' }]`,
      `{ columns: [{ key: 'name', label: 'Name' }, { key: 'when', label: 'When' }], search: ['name', 'when'], date: { key: 'when', label: 'When', today: Date.UTC(2025, 1, 1), earliest: Date.UTC(2024, 0, 1) } }`, `
      const find = (q) => { t.setState({ search: q }); return ids(); };
      return { soon: find('soon'), tbc: find('tbc'), iso: find('2025-01-02') };
    `);
    expect(!got.error, got.error);
    expect(got.out.soon === '1' && got.out.tbc === '3' && got.out.iso === '2', JSON.stringify(got.out));
  });
  await check('a date column with a render of its own keeps 0.2.0\'s search text for objects', async () => {
    const got = await small('Rendered dates', `() => [{ id: 1, name: 'A', on: { toString: () => 'week of 2025-03' } }, { id: 2, name: 'B', on: Date.UTC(2024, 0, 2) }]`,
      `{ columns: [{ key: 'name', label: 'Name' }, { key: 'on', label: 'On', type: 'date', render: (v) => String(v) }], search: ['name', 'on'] }`, `
      t.setState({ search: '2025-03' }); return ids();
    `);
    expect(!got.error && got.out === '1', `found ${got.out} ${got.error ?? ''}`);
  });
  await check('an action on one row with no name says the count instead', async () => {
    const got = await small('Nameless', `() => [{ id: 1, name: null }, { id: 2, name: 'B' }]`,
      `{ actions: [{ id: 'go', label: 'Go', icon: 'check', apply: () => {}, done: () => 'gone' }] }`, `
      el.querySelector('[data-dt-body] [data-dt-row="1"]').click();
      document.querySelector('[data-dt-menu] [data-dt-do="go"]').click();
      await new Promise((d) => setTimeout(d, 50));
      return el.querySelector('[data-dt-toast]').textContent;
    `);
    expect(!got.error && got.out === '1 row gone', `toast "${got.out}" ${got.error ?? ''}`);
  });
  await check('refresh() after a row went bad in place leaves it out, with one warning; duplicate ids warn once per load', async () => {
    const before = errors.length;
    const got = await small('In place', `() => [{ id: 1, name: 'A' }, { id: 2, name: 'B' }, { id: 3, name: 'C' }]`, '{}', `
      t.getRows()[0] = null;
      t.refresh(); t.refresh();
      const out = { after: ids(), kept: t.getRows().length };
      t.setRows([{ id: 1, name: 'A' }, { id: 1, name: 'A2' }, { name: 'X' }, { name: 'Y' }]);
      t.refresh();
      out.dupIds = ids();
      t.setRows([{ id: 5, name: 'E' }, { name: 'X' }, { name: 'Y' }]);
      return out;
    `);
    expect(!got.error && errors.length === before, `error: ${got.error} | uncaught: ${errors.slice(before).join(' | ')}`);
    const w = got.logged.warn;
    const bad = [!(got.out.after === '2,3' && got.out.kept === 3) && JSON.stringify(got.out),
      w.filter((x) => x.includes('left out 1 row')).length !== 1 && 'left-out warnings',
      w.filter((x) => x.includes('rows share the id "1"; ids must be unique')).length !== 1 && 'duplicate warnings',
      // Rows with no id: their own warning, not a shared id "undefined"
      w.filter((x) => x.includes('rows share the id "undefined"')).length !== 0 && 'missing ids as a shared id',
      w.filter((x) => x.includes('rows need an id, and 2 rows have none')).length !== 2 && 'missing ids'].filter(Boolean);
    expect(!bad.length, `${bad.join('; ')}: ${w.join(' | ')}`);
  });
  await check('a date getter that always throws: one warning, and the check doesn\'t look again', async () => {
    const got = await small('Throwing dates', `() => Array.from({ length: 50 }, (_, i) => { const r = { id: i + 1, name: 'R' + (i + 1) }; Object.defineProperty(r, 'at', { enumerable: true, get() { window.__reads = (window.__reads || 0) + 1; throw new Error('at'); } }); return r; })`,
      `{ columns: [{ key: 'name', label: 'Name' }, { key: 'at', label: 'At', type: 'date' }], pageSize: 1 }`, `
      try {
        const mount = window.__reads;
        t.refresh(); t.refresh(); t.refresh();
        return { mount, later: window.__reads - mount };
      } finally { delete window.__reads; }
    `);
    expect(!got.error, got.error);
    expect(got.out.mount <= 3 && got.out.later <= 6, `reads: ${JSON.stringify(got.out)}`);
    expect(got.logged.warn.filter((x) => x.includes('column "at" has values that aren\'t dates')).length === 1, got.logged.warn.join(' | '));
  });
  await check('text that isn\'t a number stays below numbers in both directions', async () => {
    const got = await small('Kinds', `() => [{ id: 1, name: 'A', m: 'a' }, { id: 2, name: 'B', m: 9 }, { id: 3, name: 'C', m: '9' }, { id: 4, name: 'D', m: 'a' }, { id: 5, name: 'E', m: 10 }]`,
      `{ columns: [{ key: 'name', label: 'Name' }, { key: 'm', label: 'M' }] }`, `
      const by = (dir) => { t.setState({ sort: [{ key: 'm', dir }] }); return ids(); };
      return { up: by(1), down: by(-1) };
    `);
    // 9 and '9' are the same number, so they fall to the id
    expect(!got.error && got.out.up === '2,3,5,1,4' && got.out.down === '5,2,3,1,4', JSON.stringify(got.out));
  });
  await check('text that reads as a number sorts among the numbers, both ways; other text stays last', async () => {
    const got = await small('Numeric text', `() => [{ id: 1, name: 'A', m: 50 }, { id: 2, name: 'B', m: '1200' }, { id: 3, name: 'C', m: 900 }, { id: 4, name: 'D', m: ' 30 ' }]`,
      `{ columns: [{ key: 'name', label: 'Name' }, { key: 'm', label: 'M' }] }`, `
      const by = (dir) => { t.setState({ sort: [{ key: 'm', dir }] }); return ids(); };
      const out = { up: by(1), down: by(-1) };
      t.setRows([...make(), { id: 5, name: 'E', m: 'N/A' }]);
      out.upNA = by(1); out.downNA = by(-1);
      return out;
    `);
    expect(!got.error, got.error);
    const o = got.out;
    expect(o.up === '4,1,3,2' && o.down === '2,3,1,4' && o.upNA === '4,1,3,2,5' && o.downNA === '2,3,1,4,5', JSON.stringify(o));
  });
  await check('an action that makes a selected row\'s id unreadable unselects it; getSelection has no undefined', async () => {
    const got = await small('Id goes bad', `() => [{ id: 1, name: 'A' }, { id: 2, name: 'B' }, { id: 3, name: 'C' }]`,
      `{ actions: [{ id: 'spoil', label: 'Spoil', icon: 'check', apply: (rs) => { rs.forEach((r) => Object.defineProperty(r, 'id', { get() { throw new Error('id'); } })); }, done: () => 'spoilt' }] }`, `
      t.setSelection([1, 2]);
      el.querySelector('[data-dt-body] [data-dt-row="1"]').click();
      document.querySelector('[data-dt-menu] [data-dt-do="spoil"]').click();
      await new Promise((d) => setTimeout(d, 50));
      return { sel: JSON.stringify(t.getSelection()), rows: ids() };
    `);
    expect(!got.error && got.out.sel === '[2]' && got.out.rows === '2,3', `${JSON.stringify(got.out)} ${got.error ?? ''}`);
  });
  await check('push and refresh() after a row was left out: the pushed row shows, and getRows is the app\'s own list', async () => {
    const got = await small('Push', `() => [{ id: 1, name: 'A' }, null]`, '{}', `
      // The app's own list, given with setRows and changed in place
      const list = [{ id: 1, name: 'A' }, null];
      t.setRows(list);
      list.push({ id: 3, name: 'C' });
      t.refresh();
      return { same: t.getRows() === list, rows: ids() };
    `);
    expect(!got.error && got.out.same && got.out.rows === '1,3', `${JSON.stringify(got.out)} ${got.error ?? ''}`);
  });
  await check('an id that goes bad between indexes keeps its key: no duplicate data-dt-row, and the menu opens on the right row', async () => {
    const got = await small('Stale ids', `() => {
      const r = { name: 'C' }; let bad = false; window.__spoil = () => { bad = true; };
      Object.defineProperty(r, 'id', { enumerable: true, get() { if (bad) throw new Error('id'); return 3; } });
      return [{ id: 1, name: 'A' }, { name: 'NoId' }, r];
    }`, '{}', `
      try {
        window.__spoil();
        t.setState({ sort: [{ key: 'name', dir: -1 }] });
        const keys = [...el.querySelectorAll('[data-dt-body] [data-dt-row]')].map((b) => b.dataset.dtRow);
        el.querySelector('[data-dt-body] [data-dt-row="3"]')?.click();
        const heading = el.querySelector('[data-dt-menu] .dt-menu-heading')?.textContent;
        return { keys: keys.join(), unique: new Set(keys).size === keys.length, heading };
      } finally { delete window.__spoil; }
    `);
    expect(!got.error && got.out.unique && got.out.heading === 'C', `${JSON.stringify(got.out)} ${got.error ?? ''}`);
  });
  const archive = `{ actions: [{ id: 'archive', label: 'Archive', icon: 'check', removes: true, done: () => 'archived' }] }`;
  await check('removing a row keeps rows the table has no key for (null stays in the list)', async () => {
    const got = await small('Keep keyless', `() => [{ id: '', name: 'Blank' }, null, { id: 1, name: 'One' }]`, archive, `
      el.querySelector('[data-dt-body] [data-dt-row=""]').click();
      el.querySelector('[data-dt-menu] [data-dt-do="archive"]').click();
      await new Promise((d) => setTimeout(d, 50));
      const left = t.getRows();
      return { n: left.length, hasNull: left.includes(null), hasOne: left.some((r) => r && r.id === 1), shown: ids() };
    `);
    expect(!got.error && got.out.n === 2 && got.out.hasNull && got.out.hasOne && got.out.shown === '1', `${JSON.stringify(got.out)} ${got.error ?? ''}`);
  });
  await check('removing a row from a list with an entry that can\'t be read: the toast and the redraw, nothing uncaught', async () => {
    const before = errors.length;
    const got = await small('Unreadable entry', `() => { const list = [{ id: 1, name: 'A' }, { id: 2, name: 'B' }, { id: 3, name: 'C' }]; Object.defineProperty(list, 2, { get() { throw new Error('entry'); } }); return list; }`, archive, `
      el.querySelector('[data-dt-body] [data-dt-row="1"]').click();
      el.querySelector('[data-dt-menu] [data-dt-do="archive"]').click();
      await new Promise((d) => setTimeout(d, 50));
      return { toast: el.querySelector('[data-dt-toast]').textContent, shown: ids() };
    `);
    expect(!got.error && errors.length === before, `error: ${got.error} | uncaught: ${errors.slice(before).join(' | ')}`);
    expect(got.out.toast === 'A archived' && got.out.shown === '2', JSON.stringify(got.out));
  });
  await check('getSelection gives a null or undefined id as it is', async () => {
    const got = await small('Null ids', `() => [{ id: null, name: 'N' }, { name: 'U' }]`, '{}', `
      el.querySelector('[data-dt-select-all]').click();
      return t.getSelection().map((x) => (x === null ? 'null' : x === undefined ? 'undefined' : typeof x + ':' + x)).sort().join();
    `);
    expect(!got.error && got.out === 'null,undefined', `${got.out} ${got.error ?? ''}`);
  });
  await check('server mode: a row whose id goes bad in an action isn\'t drawn with an empty key, and select-all can\'t pick it', async () => {
    const before = errors.length;
    const got = await page.evaluate(async () => {
      const el = document.createElement('div');
      document.body.append(el);
      const was = [console.error, console.warn];
      console.error = () => {}; console.warn = () => {};
      let t;
      try {
        const page1 = [{ id: 1, name: 'A' }, { id: 2, name: 'B' }];
        let asked = 0;
        t = window.demoTables.mountTable(el, { name: 'Server keys', noun: ['row', 'rows'], title: 'name', layout: 'rows', searchDelay: 0,
          source: () => (asked++ === 0 ? Promise.resolve({ rows: page1, total: 2 }) : new Promise(() => {})),
          columns: [{ key: 'name', label: 'Name' }], search: ['name'], filters: [], tone: {}, sort: { key: 'name', dir: 1 }, views: [], card: {},
          actions: [{ id: 'spoil', label: 'Spoil', icon: 'check', apply: (rs) => { rs.forEach((r) => Object.defineProperty(r, 'id', { get() { throw new Error('id'); } })); }, done: () => 'spoilt' }] });
        await new Promise((d) => setTimeout(d, 50));
        el.querySelector('[data-dt-body] [data-dt-row="1"]').click();
        el.querySelector('[data-dt-menu] [data-dt-do="spoil"]').click();
        await new Promise((d) => setTimeout(d, 50));
        const boxes = [...el.querySelectorAll('[data-dt-body] [data-dt-select]')].map((b) => b.dataset.dtSelect);
        el.querySelector('[data-dt-select-all]')?.click();
        return { boxes: boxes.join(), sel: JSON.stringify(t.getSelection()) };
      } catch (e) { return { error: String(e && e.stack || e) }; } finally {
        [console.error, console.warn] = was;
        try { t?.destroy(); } finally { el.remove(); }
      }
    });
    expect(!got.error && errors.length === before, `error: ${got.error} | uncaught: ${errors.slice(before).join(' | ')}`);
    expect(got.boxes === '2' && got.sel === '[2]', JSON.stringify(got));
  });
  await check('React: giving back the table\'s own list after a removes action doesn\'t load it again (no second warning)', async () => {
    const got = await page.evaluate(async () => {
      const warns = [];
      const was = console.warn;
      console.warn = (...a) => warns.push(String(a[0]));
      const el = document.createElement('div');
      document.body.append(el);
      let m;
      try {
        const config = { name: 'React removes', noun: ['row', 'rows'], title: 'name', columns: [{ key: 'name', label: 'Name' }], search: ['name'], filters: [], tone: {}, sort: { key: 'name', dir: 1 }, views: [], card: {},
          actions: [{ id: 'archive', label: 'Archive', icon: 'check', removes: true, done: () => 'archived' }] };
        m = window.demoTables.mountReactTable(el, config, [{ id: 1, name: 'A' }, { id: 1, name: 'A2' }, { id: 2, name: 'B' }]);
        await new Promise((d) => setTimeout(d, 50));
        el.querySelector('[data-dt-body] [data-dt-row="2"]').click();
        el.querySelector('[data-dt-menu] [data-dt-do="archive"]').click();
        await new Promise((d) => setTimeout(d, 50));
        // The app reads the list back and gives it as the rows prop
        m.rows(m.table().getRows());
        await new Promise((d) => setTimeout(d, 50));
        return warns.filter((w) => w.includes('rows share the id "1"')).length;
      } finally {
        console.warn = was;
        try { m?.(); } finally { el.remove(); }
      }
    });
    expect(got === 1, `duplicate-id warnings: ${got}`);
  });
  await check('a lazy tab counts the rows its table shows', async () => {
    const got = await page.evaluate(async () => {
      const el = document.createElement('div');
      document.body.append(el);
      const was = console.warn;
      console.warn = () => {};
      let tabs;
      try {
        const config = { noun: ['row', 'rows'], title: 'name', columns: [{ key: 'name', label: 'Name' }], search: ['name'], filters: [], tone: {}, sort: { key: 'name', dir: 1 }, views: [], actions: [], card: {} };
        tabs = window.demoTables.mountTableTabs(el, { tabs: [{ name: 'Lazy', load: () => ({ ...config, rows: [{ id: 1, name: 'A' }, null] }) }] });
        await new Promise((d) => setTimeout(d, 50));
        return el.querySelector('.dt-ftab-count').textContent;
      } finally { console.warn = was; try { tabs?.(); } finally { el.remove(); } }
    });
    expect(got === '1', `count ${got}`);
  });
  await check('removing a row that was swapped for a copy (no refresh) takes the copy away', async () => {
    const got = await small('Swapped', `() => [{ id: 1, name: 'A' }, { id: 2, name: 'B' }]`, archive, `
      const list = [{ id: 1, name: 'A' }, { id: 2, name: 'B' }];
      t.setRows(list);
      list[0] = { ...list[0] };
      el.querySelector('[data-dt-body] [data-dt-row="1"]').click();
      el.querySelector('[data-dt-menu] [data-dt-do="archive"]').click();
      await new Promise((d) => setTimeout(d, 50));
      return { left: t.getRows().map((r) => r.id).join(), shown: ids() };
    `);
    expect(!got.error && got.out.left === '2' && got.out.shown === '2', `${JSON.stringify(got.out)} ${got.error ?? ''}`);
  });
  await check('removing from a sparse list skips its holes, as filter does', async () => {
    const got = await small('Sparse', `() => [{ id: 1, name: 'A' }]`, archive, `
      const list = [{ id: 1, name: 'A' }, , { id: 3, name: 'C' }];
      t.setRows(list);
      el.querySelector('[data-dt-body] [data-dt-row="1"]').click();
      el.querySelector('[data-dt-menu] [data-dt-do="archive"]').click();
      await new Promise((d) => setTimeout(d, 50));
      const left = t.getRows();
      return { n: left.length, ids: left.map((r) => r && r.id).join(), shown: ids() };
    `);
    expect(!got.error && got.out.n === 1 && got.out.ids === '3' && got.out.shown === '3', `${JSON.stringify(got.out)} ${got.error ?? ''}`);
  });
  await check('a done hook and an actionDone label that both throw: the default message, and the table still redraws', async () => {
    const before = errors.length;
    const got = await small('Done twice', `() => [{ id: 1, name: 'A', v: 'old' }]`,
      `{ columns: [{ key: 'name', label: 'Name' }, { key: 'v', label: 'V' }], labels: { actionDone: () => { throw new Error('label'); } },
         actions: [{ id: 'go', label: 'Go', icon: 'check', apply: (rs) => { rs.forEach((r) => { r.v = 'new'; }); }, done: () => { throw new Error('done'); } }] }`, `
      el.querySelector('[data-dt-body] [data-dt-row="1"]').click();
      el.querySelector('[data-dt-menu] [data-dt-do="go"]').click();
      await new Promise((d) => setTimeout(d, 50));
      return { toast: el.querySelector('[data-dt-toast]').textContent, cell: el.querySelector('[data-dt-body] tr td:nth-child(2)').textContent.trim() };
    `);
    expect(!got.error && errors.length === before, `error: ${got.error} | uncaught: ${errors.slice(before).join(' | ')}`);
    expect(got.out.toast === 'Go: done for A' && got.out.cell === 'new', JSON.stringify(got.out));
    expect(got.logged.error.filter((e) => e.includes('the actionDone label threw')).length === 1, got.logged.error.join(' | '));
  });
  await check('setRows(null) or rows that aren\'t a list: an empty table and one warning per load', async () => {
    const before = errors.length;
    const got = await small('Not a list', `() => [{ id: 1, name: 'A' }]`, '{}', `
      t.setRows(null); t.refresh();
      const a = ids();
      t.setRows(undefined);
      return { a, b: ids() };
    `);
    expect(!got.error && errors.length === before, `error: ${got.error} | uncaught: ${errors.slice(before).join(' | ')}`);
    expect(got.out.a === '' && got.out.b === '' && got.logged.warn.filter((w) => w.includes('rows must be an array')).length === 2, `${JSON.stringify(got.out)} ${got.logged.warn.join(' | ')}`);
  });
  await check('rows with no id are kept, with one warning per load', async () => {
    const got = await small('No ids', `() => [{ name: 'A' }, { id: 2, name: 'B' }]`, '{}', `t.refresh(); return ids();`);
    expect(!got.error && got.out === 'undefined,2', `${got.out} ${got.error ?? ''}`);
    expect(got.logged.warn.filter((w) => w.includes('rows need an id, and 1 row has none')).length === 1, got.logged.warn.join(' | '));
  });
  await check('server mode: the page uses the keys checked in its answer (an id that reads once, then throws)', async () => {
    const before = errors.length;
    const got = await page.evaluate(async () => {
      const el = document.createElement('div');
      document.body.append(el);
      const was = [console.error, console.warn];
      console.error = () => {}; console.warn = () => {};
      let t;
      try {
        const odd = { name: 'Once' }; let reads = 0;
        Object.defineProperty(odd, 'id', { enumerable: true, get() { if (reads++) throw new Error('id'); return 7; } });
        t = window.demoTables.mountTable(el, { name: 'Server once', noun: ['row', 'rows'], title: 'name', layout: 'rows', searchDelay: 0,
          source: () => Promise.resolve({ rows: [{ id: 1, name: 'A' }, odd], total: 2 }),
          columns: [{ key: 'name', label: 'Name' }], search: ['name'], filters: [], tone: {}, sort: { key: 'name', dir: 1 }, views: [], actions: [], card: {} });
        await new Promise((d) => setTimeout(d, 50));
        return [...el.querySelectorAll('[data-dt-body] [data-dt-select]')].map((b) => b.dataset.dtSelect).join();
      } catch (e) { return 'error ' + String(e); } finally {
        [console.error, console.warn] = was;
        try { t?.destroy(); } finally { el.remove(); }
      }
    });
    expect(got === '1,7' && errors.length === before, `drawn ${got} | ${errors.slice(before).join(' | ')}`);
  });
  await check('tabs whose rows are a list with a length that can\'t be read still mount', async () => {
    const got = await page.evaluate(async () => {
      const el = document.createElement('div');
      document.body.append(el);
      const was = console.warn;
      console.warn = () => {};
      let tabs;
      try {
        const rows = new Proxy([{ id: 1, name: 'A' }], { get(o, p) { if (p === 'length') throw new Error('length'); return o[p]; } });
        const config = { noun: ['row', 'rows'], title: 'name', columns: [{ key: 'name', label: 'Name' }], search: ['name'], filters: [], tone: {}, sort: { key: 'name', dir: 1 }, views: [], actions: [], card: {} };
        tabs = window.demoTables.mountTableTabs(el, { tabs: [{ ...config, rows }] });
        await new Promise((d) => setTimeout(d, 50));
        return { tabs: el.querySelectorAll('.dt-ftab').length, count: el.querySelector('.dt-ftab-count')?.textContent };
      } catch (e) { return { error: String(e) }; } finally { console.warn = was; try { tabs?.(); } finally { el.remove(); } }
    });
    expect(!got.error && got.tabs === 1 && got.count === '0', JSON.stringify(got));
  });
  await check('tone and rank maps that aren\'t plain own-key objects still work: a Proxy tone map and an inherited rank map', async () => {
    const got = await small('Map kinds', `() => [{ id: 1, name: 'A', s: 'Low' }, { id: 2, name: 'B', s: 'High' }, { id: 3, name: 'C', s: 'constructor' }, { id: 4, name: 'D', s: 'toString' }, { id: 5, name: 'E', s: '__proto__' }]`,
      `{ columns: [{ key: 'name', label: 'Name' }, { key: 's', label: 'S', type: 'badge' }], filters: [{ key: 's', label: 'S', options: ['High', 'constructor'], dots: true }],
         tone: new Proxy({}, { get: (_, p) => (p === 'High' ? 'red' : p === 'Low' ? 'green' : undefined) }), rank: { s: Object.create({ High: 0, Low: 1 }) } }`, `
      const tones = [...el.querySelectorAll('[data-dt-body] .dt-badge')].map((b) => b.textContent + '=' + b.dataset.tone).join();
      t.setState({ sort: [{ key: 's', dir: 1 }] });
      const rank = ids();
      el.querySelector('[data-dt-open="filters"]').click();
      el.querySelector('[data-dt-menu] [data-dt-cat="s"]')?.click();
      const dots = [...el.querySelectorAll('[data-dt-menu] [data-dt-toggle="s"]')].map((b) => b.dataset.value + '=' + b.querySelector('.dt-dot')?.dataset.tone).join();
      return { tones, rank, dots };
    `);
    expect(!got.error, got.error);
    const o = got.out;
    const bad = [o.tones !== 'Low=green,High=red,constructor=grey,toString=grey,__proto__=grey' && `tones ${o.tones}`, o.rank !== '2,1,3,4,5' && `rank ${o.rank}`, o.dots !== 'High=red,constructor=grey' && `dots ${o.dots}`].filter(Boolean);
    expect(!bad.length, bad.join('; '));
  });
  await check('card badges that can\'t be drawn show nothing (an object with no toString, a list holding a revoked Proxy)', async () => {
    const before = errors.length;
    const got = await small('Bad badges', `() => [{ id: 1, name: 'A' }, { id: 2, name: 'B' }]`,
      `{ layout: 'cards', card: { badges: (r) => { const p = Proxy.revocable({}, {}); p.revoke(); return r.id === 1 ? Object.create(null) : [p.proxy]; } } }`, `
      return { cards: el.querySelectorAll('[data-dt-list] li').length, badges: [...el.querySelectorAll('.dt-list-badges')].map((b) => b.innerHTML.trim()).join('|') };
    `);
    expect(!got.error && errors.length === before, `error: ${got.error} | uncaught: ${errors.slice(before).join(' | ')}`);
    expect(got.out.cards === 2 && got.out.badges === '|', JSON.stringify(got.out));
    expect(got.logged.error.filter((e) => e.includes("the card's badges hook threw")).length === 1, got.logged.error.join(' | '));
  });
  await check('getSelection after a selected row\'s id goes bad (no refresh): its key, with its own message', async () => {
    const got = await small('Selected id', `() => [{ id: 1, name: 'A' }, { id: 2, name: 'B' }]`, '{}', `
      t.setSelection([1, 2]);
      Object.defineProperty(t.getRows()[0], 'id', { get() { throw new Error('id'); } });
      return JSON.stringify(t.getSelection());
    `);
    expect(!got.error && got.out === '["1",2]', `${got.out} ${got.error ?? ''}`);
    expect(got.logged.error.some((e) => e.includes("reading a selected row's id threw; giving its key instead")), got.logged.error.join(' | '));
  });
  await check('rows that aren\'t an array (text, an array-like object) show nothing and warn that rows must be an array', async () => {
    const before = errors.length;
    const got = await small('Not arrays', `() => [{ id: 1, name: 'A' }]`, '{}', `
      t.setRows('ab'); const text = ids();
      t.setRows({ length: 1, 0: { id: 1, name: 'A' } }); const like = ids();
      return { text, like };
    `);
    expect(!got.error && errors.length === before, `error: ${got.error} | uncaught: ${errors.slice(before).join(' | ')}`);
    const w = got.logged.warn;
    expect(got.out.text === '' && got.out.like === '' && w.filter((x) => x.includes('rows must be an array')).length === 2 && !w.some((x) => x.includes('left out')), `${JSON.stringify(got.out)} ${w.join(' | ')}`);
  });
  await check('server mode: an action that takes two rows\' ids away draws neither until the page comes again (no duplicate keys)', async () => {
    const before = errors.length;
    const got = await page.evaluate(async () => {
      const el = document.createElement('div');
      document.body.append(el);
      const was = [console.error, console.warn];
      console.error = () => {}; console.warn = () => {};
      let t;
      try {
        const page1 = [{ id: 1, name: 'A' }, { id: 2, name: 'B' }, { id: 3, name: 'C' }];
        let asked = 0;
        t = window.demoTables.mountTable(el, { name: 'Server undefined', noun: ['row', 'rows'], title: 'name', layout: 'rows', searchDelay: 0,
          source: () => (asked++ === 0 ? Promise.resolve({ rows: page1, total: 3 }) : new Promise(() => {})),
          columns: [{ key: 'name', label: 'Name' }], search: ['name'], filters: [], tone: {}, sort: { key: 'name', dir: 1 }, views: [], card: {},
          actions: [{ id: 'clear', label: 'Clear', icon: 'check', apply: () => { page1[0].id = undefined; page1[1].id = undefined; }, done: () => 'cleared' }] });
        await new Promise((d) => setTimeout(d, 50));
        el.querySelector('[data-dt-body] [data-dt-row="1"]').click();
        el.querySelector('[data-dt-menu] [data-dt-do="clear"]').click();
        await new Promise((d) => setTimeout(d, 50));
        return [...el.querySelectorAll('[data-dt-body] [data-dt-row]')].map((b) => b.dataset.dtRow).join();
      } catch (e) { return 'error ' + String(e); } finally {
        [console.error, console.warn] = was;
        try { t?.destroy(); } finally { el.remove(); }
      }
    });
    expect(got === '3' && errors.length === before, `drawn ${got} | ${errors.slice(before).join(' | ')}`);
  });
  await check('server mode: rows keep their own keys when an action takes one out of the page (by the row, not its place)', async () => {
    const before = errors.length;
    const got = await page.evaluate(async () => {
      const el = document.createElement('div');
      document.body.append(el);
      const was = [console.error, console.warn];
      console.error = () => {}; console.warn = () => {};
      let t;
      try {
        const page1 = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];
        let asked = 0;
        t = window.demoTables.mountTable(el, { name: 'Server splice', noun: ['row', 'rows'], title: 'name', layout: 'rows', searchDelay: 0,
          source: () => (asked++ === 0 ? Promise.resolve({ rows: page1, total: 3 }) : new Promise(() => {})),
          columns: [{ key: 'name', label: 'Name' }], search: ['name'], filters: [], tone: {}, sort: { key: 'name', dir: 1 }, views: [], card: {},
          actions: [{ id: 'drop', label: 'Drop', icon: 'check', apply: () => { page1.splice(0, 1); }, done: () => 'dropped' }] });
        await new Promise((d) => setTimeout(d, 50));
        el.querySelector('[data-dt-body] [data-dt-row="a"]').click();
        el.querySelector('[data-dt-menu] [data-dt-do="drop"]').click();
        await new Promise((d) => setTimeout(d, 50));
        const rows = [...el.querySelectorAll('[data-dt-body] tr')].map((tr) => `${tr.querySelector('[data-dt-select]').dataset.dtSelect}:${tr.querySelector('.dt-name > span:last-child').textContent.trim()}:${tr.querySelector('[data-dt-select]').disabled}`);
        el.querySelector('[data-dt-body] [data-dt-row="c"]').click();
        const heading = el.querySelector('[data-dt-menu] .dt-menu-heading')?.textContent;
        return { rows: rows.join(), heading };
      } catch (e) { return { error: String(e) }; } finally {
        [console.error, console.warn] = was;
        try { t?.destroy(); } finally { el.remove(); }
      }
    });
    expect(!got.error && errors.length === before, `error: ${got.error} | ${errors.slice(before).join(' | ')}`);
    expect(got.rows === 'b:B:false,c:C:false' && got.heading === 'C', JSON.stringify(got));
  });
  await check('values from the app can\'t break out of the markup: a card badge string and a tone with quotes', async () => {
    const got = await small('Escaping', `() => [{ id: 1, name: 'A', s: 'Hot' }]`,
      `{ layout: 'cards', columns: [{ key: 'name', label: 'Name' }, { key: 's', label: 'S', type: 'badge' }], tone: { Hot: 'x" onmouseover="alert(1)' }, filters: [{ key: 's', label: 'S', options: ['Hot'], dots: true }],
         card: { badges: () => '<img src=x onerror="window.__xss = 1">' } }`, `
      const card = el.querySelector('[data-dt-list] li .dt-list-badges .dt-badge');
      const out = { text: card?.textContent, img: !!el.querySelector('.dt-list-badges img'), xss: !!window.__xss };
      // The filter's dot, drawn by the engine
      el.querySelector('[data-dt-open="filters"]').click();
      el.querySelector('[data-dt-menu] [data-dt-cat="s"]')?.click();
      const b = el.querySelector('[data-dt-menu] [data-dt-toggle="s"] .dt-dot');
      out.tone = b?.getAttribute('data-tone'); out.attr = !!el.querySelector('[onmouseover]');
      return out;
    `);
    expect(!got.error, got.error);
    const o = got.out;
    expect(o.text === '<img src=x onerror="window.__xss = 1">' && !o.img && !o.xss && o.tone === 'x" onmouseover="alert(1)' && !o.attr, JSON.stringify(o));
  });
  await check('a column keyed __proto__ isn\'t ranked by Object.prototype; a function isn\'t a row; a sortValue that throws says so', async () => {
    const got = await small('Odd keys', `() => ['b', 'c', 'a'].map((v, i) => { const r = { id: i + 1, name: 'R' + (i + 1) }; Object.defineProperty(r, '__proto__', { value: v, enumerable: true }); return r; }).concat([(() => { const f = () => {}; f.id = 9; return f; })()])`,
      `{ columns: [{ key: 'name', label: 'Name' }, { key: '__proto__', label: 'P' }, { key: 'boom', label: 'B', sortValue: () => { throw new Error('sort'); } }], rank: {} }`, `
      t.setState({ sort: [{ key: '__proto__', dir: 1 }] }); const proto = ids();
      t.setState({ sort: [{ key: 'boom', dir: 1 }] });
      return proto;
    `);
    expect(!got.error && got.out === '3,1,2', `${got.out} ${got.error ?? ''}`);
    expect(got.logged.warn.some((w) => w.includes('left out 1 row')), `a function row: ${got.logged.warn.join(' | ')}`);
    expect(got.logged.error.some((e) => e.includes('the sortValue hook for column "boom" threw; sorting the row last instead')), got.logged.error.join(' | '));
  });
  await check('rows whose length can\'t be read say so', async () => {
    const got = await small('Length', `() => [{ id: 1, name: 'A' }]`, '{}', `
      t.setRows(new Proxy([{ id: 1, name: 'A' }], { get(o, p) { if (p === 'length') throw new Error('length'); return o[p]; } }));
      return ids();
    `);
    expect(!got.error && got.out === '' && got.logged.warn.some((w) => w.includes("rows' length couldn't be read")), `${got.out} ${got.logged.warn.join(' | ')}`);
  });
  await check('filter search boxes show labels with quotes and ampersands as they are (escaped once)', async () => {
    const got = await small('Labels', `() => [{ id: 1, name: 'A', o: 'x' }]`,
      `{ columns: [{ key: 'name', label: 'Name' }, { key: 'o', label: "Owner's team" }], filters: [{ key: 'o', label: "Owner's team", options: ['x'] }], labels: { searchFilters: 'R&D filters' } }`, `
      el.querySelector('[data-dt-open="filters"]').click();
      const top = el.querySelector('[data-dt-menu] [data-dt-filter-search]');
      const out = { top: top && top.placeholder + '|' + top.getAttribute('aria-label') };
      el.querySelector('[data-dt-menu] [data-dt-cat="o"]').click();
      const sub = el.querySelector('[data-dt-menu] [data-dt-sub-search]');
      out.sub = sub && sub.placeholder + '|' + sub.getAttribute('aria-label');
      return out;
    `);
    expect(!got.error && got.out.top === 'R&D filters|R&D filters' && /owner's team/i.test(got.out.sub) && !/&#39;|&amp;/.test(got.out.sub), `${JSON.stringify(got.out)} ${got.error ?? ''}`);
  });
  await check('keys and ids with quotes work through the column menu, filter chips and actions', async () => {
    const before = errors.length;
    const got = await small('Quoted keys', `() => [{ id: 1, name: 'A', ['q"\\'k']: 'x' }, { id: 2, name: 'B', ['q"\\'k']: 'y' }]`,
      `{ columns: [{ key: 'name', label: 'Name' }, { key: 'q"\\'k', label: 'Q' }, { key: 'n2', label: 'N2' }], filters: [{ key: 'q"\\'k', label: 'Q', options: ['x', 'y'] }],
         actions: [{ id: 'a"\\'b', label: 'Go', icon: 'check', apply: () => { window.__quoted = (window.__quoted || 0) + 1; }, done: () => 'done' }] }`, `
      const K = 'q"\\'k', A = 'a"\\'b';
      const menuOpen = () => !el.querySelector('[data-dt-menu]').hidden;
      const col = () => el.querySelector('[data-dt-col-menu="' + CSS.escape(K) + '"]');
      const out = {};
      try {
        t.setState({ widths: { [K]: 120 } });
        col().click(); el.querySelector('[data-dt-menu] [data-dt-col-sort="1"]').click(); out.sort = menuOpen() && t.getState().sort[0].key === K;
        t.setState({ sort: [{ key: 'name', dir: 1 }] }); col().click(); el.querySelector('[data-dt-menu] [data-dt-col-sort-add]').click(); out.add = menuOpen() && t.getState().sort.length === 2;
        el.querySelector('[data-dt-menu] [data-dt-col-move="1"]').click(); out.move = menuOpen();
        el.querySelector('[data-dt-menu] [data-dt-col-width]')?.click(); out.width = menuOpen() && !t.getState().widths?.[K];
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        t.setState({ filters: { [K]: ['x'] } });
        el.querySelector('[data-dt-chip="' + CSS.escape(K) + '"]').click();
        el.querySelector('[data-dt-menu] [data-dt-toggle][data-value="y"]').click(); out.chip = menuOpen();
        const op = el.querySelector('[data-dt-menu] [data-dt-op]'); op.value = 'not'; op.dispatchEvent(new Event('change', { bubbles: true })); out.op = menuOpen();
        t.setState({ filters: {} });
        el.querySelector('[data-dt-body] [data-dt-row="1"]').click();
        el.querySelector('[data-dt-menu] [data-dt-do="' + CSS.escape(A) + '"]').click();
        await new Promise((d) => setTimeout(d, 50));
        t.setSelection([1, 2]);
        el.querySelector('[data-dt-bulk-do="' + CSS.escape(A) + '"]').click();
        await new Promise((d) => setTimeout(d, 50));
        out.ran = window.__quoted;
        return out;
      } finally { delete window.__quoted; }
    `);
    expect(!got.error && errors.length === before, `error: ${got.error} | uncaught: ${errors.slice(before).join(' | ')}`);
    const o = got.out;
    expect(o.sort && o.add && o.move && o.width && o.chip && o.op && o.ran === 2, JSON.stringify(o));
  });
  await check('rows with an absurd length (Infinity) count as unreadable, and a sparse list gives no warning', async () => {
    const got = await small('Lengths', `() => [{ id: 1, name: 'A' }]`, '{}', `
      t.setRows(new Proxy([{ id: 1, name: 'A' }], { get(o, p) { return p === 'length' ? Infinity : o[p]; } }));
      const inf = ids();
      t.setRows([{ id: 1, name: 'A' }, , { id: 3, name: 'C' }]);
      return { inf, sparse: ids() };
    `);
    expect(!got.error && got.out.inf === '' && got.out.sparse === '1,3', `${JSON.stringify(got.out)} ${got.error ?? ''}`);
    const w = got.logged.warn;
    expect(w.filter((x) => x.includes("rows' length couldn't be read")).length === 1 && !w.some((x) => x.includes('left out')), w.join(' | '));
  });
  await check('messages say what the table does instead: filterValue, format, the date check and the last message', async () => {
    const got = await small('Phrases', `() => { const r = { id: 1, name: 'A', f: 'x' }; Object.defineProperty(r, 'at', { enumerable: true, get() { throw new Error('at'); } }); return [r]; }`,
      `{ columns: [{ key: 'name', label: 'Name' }, { key: 'f', label: 'F', filterValue: () => { throw new Error('fv'); }, format: () => { throw new Error('fmt'); } }, { key: 'at', label: 'At', type: 'date' }], search: ['name'],
         labels: { actionDone: () => { throw new Error('l'); }, count: () => { throw new Error('c'); } },
         actions: [{ id: 'go', label: { toString() { if (window.__spoil) throw new Error('label'); return 'Go'; } }, icon: 'check', apply: () => { window.__spoil = true; }, done: () => { throw new Error('d'); } }] }`, `
      try {
      t.setState({ filters: { f: { op: 'has', text: 'x' } } });
      t.setState({ filters: {} });
      el.querySelector('[data-dt-body] [data-dt-row="1"]').click();
      el.querySelector('[data-dt-menu] [data-dt-do="go"]').click();
      await new Promise((d) => setTimeout(d, 50));
      return el.querySelector('[data-dt-toast]').textContent;
      } finally { delete window.__spoil; }
    `);
    const e = got.logged.error;
    const has = (s) => e.some((x) => x.includes(s));
    const bad = [!has('filterValue hook for column "f" threw; using empty text instead') && 'filterValue', !has('reading "at" for the date check threw; counting it as not a date instead') && 'date check',
      !has("the default actionDone message threw; using the row's name or count instead") && 'last message'].filter(Boolean);
    expect(!got.error && !bad.length && got.out === 'A', `${bad.join(', ')} | toast ${got.out} | ${got.error ?? ''} | ${e.join(' | ')}`);
  });
  await check('a dots filter with the option "constructor" gets the grey dot', async () => {
    const got = await small('Dots', `() => [{ id: 1, name: 'A', s: 'constructor' }, { id: 2, name: 'B', s: 'High' }]`,
      `{ columns: [{ key: 'name', label: 'Name' }, { key: 's', label: 'S', type: 'badge' }], filters: [{ key: 's', label: 'S', options: ['constructor', 'High'], dots: true }], tone: { High: 'red' } }`, `
      el.querySelector('[data-dt-open="filters"]').click();
      document.querySelector('[data-dt-menu] [data-dt-cat="s"]')?.click();
      return [...document.querySelectorAll('[data-dt-menu] [data-dt-toggle="s"]')].map((b) => b.dataset.value + '=' + b.querySelector('.dt-dot')?.dataset.tone).join();
    `);
    expect(!got.error && got.out === 'constructor=grey,High=red', `dots: ${got.out} ${got.error ?? ''}`);
  });
  await check('React: rows with one left out warn once at mount; tabs count the rows a table keeps', async () => {
    const got = await page.evaluate(async () => {
      const warns = [];
      const was = console.warn;
      console.warn = (...a) => warns.push(String(a[0]));
      const el = document.createElement('div'), tabsEl = document.createElement('div');
      document.body.append(el, tabsEl);
      let unmount, tabs;
      try {
        const rows = [{ id: 1, name: 'A' }, null, { id: 2, name: 'B' }];
        const config = { name: 'React rows', noun: ['row', 'rows'], title: 'name', columns: [{ key: 'name', label: 'Name' }], search: ['name'], filters: [], tone: {}, sort: { key: 'name', dir: 1 }, views: [], actions: [], card: {} };
        unmount = window.demoTables.mountReactTable(el, config, rows);
        await new Promise((d) => setTimeout(d, 50));
        const react = { warns: warns.filter((w) => w.includes('left out')).length, shown: el.querySelectorAll('[data-dt-body] [data-dt-row]').length };
        tabs = window.demoTables.mountTableTabs(tabsEl, { tabs: [{ ...config, rows }, { ...config, name: 'Other', rows: [{ id: 1, name: 'A' }] }] });
        await new Promise((d) => setTimeout(d, 50));
        const counts = [...tabsEl.querySelectorAll('.dt-ftab-count')].map((n) => n.textContent).join();
        return { react, counts };
      } finally {
        console.warn = was;
        try { unmount?.(); tabs?.(); } finally { el.remove(); tabsEl.remove(); }
      }
    });
    const bad = [!(got.react.warns === 1 && got.react.shown === 2) && `React: ${JSON.stringify(got.react)}`, got.counts !== '2,1' && `tab counts: ${got.counts}`].filter(Boolean);
    expect(!bad.length, bad.join('; '));
  });
  await check('a contains filter on a column whose format throws, lists and objects in a date column, and the early stop for bad dates', async () => {
    const before = errors.length;
    const got = await page.evaluate(() => {
      const el = document.createElement('div');
      document.body.append(el);
      const logged = [];
      const was = [console.error, console.warn];
      console.error = (...a) => logged.push(String(a[0]));
      console.warn = (...a) => logged.push(String(a[0]));
      let t, reads = 0;
      const out = {};
      try {
        const day = Date.UTC(2025, 2, 4);
        const rows = Array.from({ length: 200 }, (_, i) => {
          const r = { id: i + 1, name: `R${i + 1}`, code: `k${i}x`, on: i === 0 ? [day] : i === 1 ? { toString: () => '2025' } : i === 2 ? day : undefined };
          // Counts how often the date column is read
          Object.defineProperty(r, 'seen', { enumerable: true, get() { reads++; return i === 0 ? 'not a date' : day; } });
          return r;
        });
        t = window.demoTables.mountTable(el, {
          name: 'Odd', noun: ['row', 'rows'], title: 'name', layout: 'rows', searchDelay: 0, rows, pageSize: 1,
          columns: [{ key: 'name', label: 'Name' }, { key: 'code', label: 'Code', format: (v) => { if (v === 'k3x') throw new Error('format'); return `#${v}`; } },
            { key: 'on', label: 'On', type: 'date' }, { key: 'seen', label: 'Seen', type: 'date' }],
          search: ['name', 'on'], filters: [], tone: {}, sort: { key: 'name', dir: 1 }, views: [], actions: [], card: {},
        });
        out.reads = reads;
        // The page shows one row, so the range ("1–1 of 7") gives the count
        const found = () => { const text = el.querySelector('[data-dt-range]')?.textContent || ''; return text.includes(' of ') ? Number(text.split(' of ')[1].replace(/[^0-9]/g, '')) : el.querySelectorAll('[data-dt-body] [data-dt-row]').length; };
        const first = () => el.querySelector('[data-dt-body] [data-dt-row]')?.dataset.dtRow;
        t.setState({ filters: { code: { op: 'has', text: '#k1x' } } });
        out.contains = `${found()}:${first()}`;
        t.setState({ filters: { code: { op: 'has', text: '#k3x' } } });
        out.thrown = found();
        t.setState({ filters: {}, search: '2025' });
        out.search2025 = `${found()}:${first()}`;
        out.logged = logged;
        return out;
      } catch (e) { out.error = String(e && e.stack || e); return out; } finally {
        [console.error, console.warn] = was;
        try { t?.destroy(); } finally { el.remove(); }
      }
    });
    expect(!got.error && errors.length === before, `error: ${got.error} | uncaught: ${errors.slice(before).join(' | ')}`);
    expect(got.contains === '1:2', `contains finds the formatted text: ${got.contains}`);
    expect(got.thrown === 0, `the row whose format threw has no text to find: ${got.thrown}`);
    expect(got.search2025 === '1:3', `only the real date matches 2025, not the list or the object: ${got.search2025}`);
    // 200 rows with a bad first value: checking stops at once (one read there, one more to draw the page)
    expect(got.reads <= 3, `the date check stops at the first bad value: ${got.reads} reads`);
    expect(got.logged.filter((l) => l.includes('format hook for column "code"')).length === 1, got.logged.join(' | '));
  });
  await check('Today includes a time later that day (2026-12-02T09:30Z)', async () => {
    const n = await page.evaluate(() => {
      const t = window.demoTables.control;
      const keep = t.getRows();
      try {
        t.setRows(keep.map((r, i) => (i === 0 ? { ...r, received: Date.UTC(2026, 11, 2, 9, 30) } : r)));
        t.setState({ dates: { preset: 'today' } });
        return [...document.querySelectorAll('#control [data-dt-body] [data-dt-row]')].filter((b) => b.dataset.dtRow === String(keep[0].id)).length;
      } finally {
        t.setRows(keep);
        t.setState({ dates: { preset: '' } });
      }
    });
    expect(n === 1, 'left out');
  });
  await check('a timestamp out of range (1.7e18) and a Date from another frame: no errors, and the frame\'s Date shows as a date', async () => {
    const before = errors.length;
    const got = await page.evaluate(async () => {
      const t = window.demoTables.control;
      const keep = t.getRows();
      const frame = document.createElement('iframe');
      document.body.append(frame);
      const FrameDate = frame.contentWindow.Date;
      try {
        t.setState({ sort: { key: 'name', dir: 1 } });
        t.setRows(keep.map((r, i) => (i === 0 ? { ...r, name: 'Aaron Able', received: 1.7e18 } : i === 1 ? { ...r, name: 'Aaron Baker', received: new FrameDate(Date.UTC(2025, 2, 1)) } : r)));
        const cell = (name) => [...document.querySelectorAll('#control [data-dt-body] tr')].find((tr) => tr.textContent.includes(name)).children[2].textContent.trim();
        const out = { big: cell('Aaron Able'), frame: cell('Aaron Baker') };
        t.setState({ layout: 'cards' });
        t.setState({ layout: 'rows' });
        return out;
      } finally {
        frame.remove();
        t.setRows(keep);
        t.setState({ sort: { key: 'received', dir: -1 } });
      }
    });
    expect(errorsSince(before).length === 0, `errors: ${errorsSince(before).join(' | ')}`);
    expect(got.big === '–' && got.frame === '1 Mar', JSON.stringify(got));
  });
  await check('cards with a date that isn\'t finite (NaN, Infinity) draw, with no corner date', async () => {
    const before = errors.length;
    await page.evaluate(() => {
      const t = window.demoTables.control;
      const keep = t.getRows();
      try {
        // Named to come first, sorted by name, so they're on the page on show
        t.setState({ layout: 'cards', sort: { key: 'name', dir: 1 } });
        t.setRows(keep.map((r, i) => (i === 0 ? { ...r, name: 'Aaron Able', received: NaN } : i === 1 ? { ...r, name: 'Aaron Baker', received: Infinity } : r)));
        if (!document.querySelector('#control [data-dt-list] li')?.textContent.includes('Aaron')) throw new Error('the cards aren\'t on show');
      } finally {
        t.setRows(keep);
        t.setState({ layout: 'rows', sort: { key: 'received', dir: -1 } });
      }
    });
    expect(errorsSince(before).length === 0, `errors: ${errorsSince(before).join(' | ')}`);
  });
  await check('an avatar image hook that throws: initials instead, and the console says so', async () => {
    const before = errors.length;
    const got = await page.evaluate(() => {
      const t = window.demoTables.avatars;
      const keep = t.getRows();
      try {
        t.setRows(keep.map((r, i) => (i === 0 ? { ...r, cover: { toString: () => { throw new Error('A demo cover that throws'); } } } : r)));
        const first = document.querySelector(`#avatars [data-dt-row="${keep[0].id}"]`).closest('tr, li');
        return { initials: !!first.querySelector('span.dt-avatar'), rows: document.querySelectorAll('#avatars [data-dt-body] tr').length };
      } finally {
        t.setRows(keep);
      }
    });
    const said = errorsSince(before);
    expect(got.initials && got.rows > 1, `initials ${got.initials}, rows ${got.rows}`);
    expect(said.length === 1 && said[0].includes('nice-tables: the avatar image hook threw; showing initials instead'), `errors: ${said.join(' | ')}`);
  });
  await check('the dot on a changed view has its title (not "${…}")', async () => {
    await ctl.locator('[data-dt-sort="doctor"]').click();
    const title = await ctl.locator('.dt-view-dot').getAttribute('title');
    expect(title === 'Changed', `title "${title}"`);
    await button('reset').click();
  });
  await check('a filter with no column of its own works from setState and saved views', async () => {
    const got = await page.evaluate(() => {
      const t = window.demoTables.control;
      t.setState({ filters: { area: ['North'] } });
      const state = t.getState().filters.area?.values ?? null;
      const range = document.querySelector('#control [data-dt-range]').textContent;
      const views = t.getViews();
      t.setViews([...views, { name: 'North only', state: { filters: { area: ['North'] } } }]);
      const kept = t.getViews().at(-1).state.filters?.area?.values ?? null;
      t.setViews(views);
      return { state, range, kept };
    });
    expect(JSON.stringify(got.state) === '["North"]', `state ${JSON.stringify(got.state)}`);
    expect(got.range === '1–25 of 32', `range ${got.range}`);
    expect(JSON.stringify(got.kept) === '["North"]', `saved view ${JSON.stringify(got.kept)}`);
    await button('reset').click();
  });
  await check('setState drops filters on unknown columns and unknown conditions', async () => {
    await page.evaluate(() => window.demoTables.control.setState({ filters: { gone: ['x'], urgency: { op: 'bogus', values: ['High'] }, status: { op: 'is', values: 'Booked' } } }));
    expect(await range(ctl).textContent() === '1–25 of 64', `range ${await range(ctl).textContent()}`);
    const filters = await page.evaluate(() => window.demoTables.control.getState().filters);
    expect(!('gone' in filters) && !('urgency' in filters), `filters kept: ${JSON.stringify(filters)}`);
    const views = await page.evaluate(() => { const t = window.demoTables.control; t.setViews([{ name: 'Old', state: { filters: { gone: ['x'] } } }]); t.setState({ view: 'Old' }); return t.getState(); });
    expect(views.view === 'Old' && Object.keys(views.filters).length === 0, `view ${JSON.stringify(views.filters)}`);
    expect(await range(ctl).textContent() === '1–25 of 64', `range in the old view ${await range(ctl).textContent()}`);
    await button('forget').click();
    await button('reset').click();
  });
  await check('setViews or a view switch while renaming a view stops the renaming, without errors', async () => {
    const before = errors.length;
    await page.evaluate(() => window.demoTables.control.setViews([{ name: 'A', state: {} }, { name: 'B', state: {} }]));
    await ctl.locator('[data-dt-view="2"]').click();
    await ctl.locator('[data-dt-view="2"]').click();   // the view's own menu
    await page.locator('#control [data-dt-view-rename]').click();
    expect(await ctl.locator('[data-dt-view-name]').count() === 1, 'no rename box');
    await page.evaluate(() => window.demoTables.control.setViews([{ name: 'B', state: {} }]));
    expect(await ctl.locator('[data-dt-view-name]').count() === 0, 'still renaming after setViews');
    expect((await ctl.locator('[data-dt-view]').allTextContents()).join() === 'All,B', 'views wrong');
    await ctl.locator('[data-dt-view="1"]').click();   // B is still the view on show: this opens its menu
    await page.locator('#control [data-dt-view-rename]').click();
    await page.evaluate(() => window.demoTables.control.setState({ view: 'All' }));
    expect(await ctl.locator('[data-dt-view-name]').count() === 0, 'still renaming after a view switch');
    expect(errors.length === before, `errors: ${errors.slice(before).join(' | ')}`);
    await button('forget').click();
  });

  console.log('Server mode');
  const srv = page.locator('#server .dt');
  const srvOut = page.locator('#server-readout');
  const asked = async () => Number((await srvOut.textContent()).match(/^(\d+) queries/)?.[1] ?? 0);
  const settled = () => page.waitForFunction(() => !document.querySelector('#server .dt').hasAttribute('data-loading'), null, { timeout: 5000 });
  await check('a source fills the table: the first page and the total', async () => {
    await page.waitForFunction(() => document.querySelector('#server [data-dt-range]')?.textContent === '1–25 of 50000', null, { timeout: 5000 });
    expect(await rows(srv).count() === 25, 'not 25 rows');
    expect(await srv.locator('[data-dt-page-label]').textContent() === 'Page 1 of 2000', 'the pager does not use the total');
  });
  await check('a page loads with a loading state and no change of size', async () => {
    const before = await srv.boundingBox();
    const firstName = await srv.locator('[data-dt-body] .dt-name > span:last-child').first().textContent();
    const during = await held('answers', async () => {
      await srv.locator('[data-dt-page="next"]').click();
      expect(await srv.getAttribute('data-loading') !== null, 'no loading state');
      expect(await srv.getAttribute('aria-busy') === 'true', 'not aria-busy');
      // The old rows stay (dimmed) while it loads, so nothing jumps
      expect(await rows(srv).count() === 25, 'rows went away while loading');
      return srv.boundingBox();
    });
    await settled();
    const after = await srv.boundingBox();
    expect(before.height === during.height && during.height === after.height, `height ${before.height}, ${during.height}, ${after.height}`);
    expect(await range(srv).textContent() === '26–50 of 50000', `range ${await range(srv).textContent()}`);
    expect(await srv.locator('[data-dt-body] .dt-name > span:last-child').first().textContent() !== firstName, 'same rows on page 2');
    const opacity = await srv.locator('[data-dt-body]').evaluate((b) => getComputedStyle(b).opacity);
    expect(opacity === '1', `rows still dimmed (${opacity})`);
  });
  await check('a newer query aborts the one before; the search waits for a pause', async () => {
    const was = await asked();
    const cancelled = async () => Number((await srvOut.textContent()).match(/(\d+) cancelled/)?.[1] ?? 0);
    const c0 = await cancelled();
    // Three clicks while the server holds its answers: the first two are given up on
    await held('answers', async () => { for (let i = 0; i < 3; i++) await srv.locator('[data-dt-page="next"]').click(); });
    await settled();
    expect(await range(srv).textContent() === '101–125 of 50000', `range ${await range(srv).textContent()}`);
    expect(await cancelled() - c0 === 2, `${await cancelled() - c0} cancelled, not 2`);
    // Typing a letter at a time, all within the pause (one task, no gaps): one query, for the whole word
    const before = await asked();
    await srv.locator('[data-dt-search]').evaluate((box) => {
      for (const q of ['l', 'la', 'lau', 'laur']) { box.value = q; box.dispatchEvent(new Event('input', { bubbles: true })); }
    });
    await page.waitForFunction(() => window.demoTables.server.getState().search === 'laur');
    await settled();
    expect(await asked() - before === 1, `${await asked() - before} queries for one search`);
    const text = await srv.locator('[data-dt-body] tr').evaluateAll((trs) => trs.map((tr) => tr.textContent.toLowerCase()));
    expect(text.length > 0 && text.every((t) => t.includes('laur')), 'rows without the search');
    expect((await range(srv).textContent()).startsWith('1–'), 'the search did not go back to page 1');
    expect(was < before, 'no queries counted');
    await srv.locator('[data-dt-search-x]').first().click();
    await settled();
  });
  await check('sorting and filtering go to the source', async () => {
    await srv.locator('[data-dt-sort="name"]').click();
    await settled();
    const names = await srv.locator('[data-dt-body] .dt-name > span:last-child').allTextContents();
    expect(names.join() === [...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).join(), 'not A to Z');
    expect(names[0].startsWith('A'), `first name ${names[0]}`);
    await srv.locator('[data-dt-sort="received"]').click();
    await settled();
    // The Urgent view: a filter, sent as a condition
    await srv.locator('[data-dt-view="1"]').click();
    await settled();
    const urgency = await srv.locator('[data-dt-body] tr').evaluateAll((trs) => trs.map((tr) => tr.children[1].textContent.trim()));
    expect(urgency.every((u) => u === 'Critical' || u === 'High'), `urgencies ${urgency.join(', ')}`);
    const total = Number((await range(srv).textContent()).split(' of ')[1]);
    expect(total > 5000 && total < 25000, `urgent total ${total}`);
    await srv.locator('[data-dt-view="0"]').click();
    await settled();
  });
  await check('a filter\'s values can be fetched (an async options function)', async () => {
    await srv.locator('[data-dt-open="filters"]').click();
    await page.locator('#server [data-dt-menu] [data-dt-cat="practice"]').click();
    const list = page.locator('#server [data-dt-sub-list]');
    expect((await list.textContent()).includes('Loading'), `list: ${await list.textContent()}`);
    await page.waitForFunction(() => document.querySelectorAll('#server [data-dt-sub-list] [data-dt-toggle]').length === 8, null, { timeout: 3000 });
    await page.locator('#server [data-dt-sub-list] [data-dt-toggle]').first().click();
    await page.keyboard.press('Escape');
    await settled();
    const chip = srv.locator('[data-dt-chips] .dt-chip');
    expect(await chip.count() === 1, 'no chip');
    const shown = await srv.locator('[data-dt-body] tr').evaluateAll((trs) => trs.map((tr) => tr.children[4].textContent.trim()));
    expect(new Set(shown).size === 1, `practices ${[...new Set(shown)].join(', ')}`);
    await srv.locator('[data-dt-chips] [data-dt-clear]').click();
    await settled();
  });
  await check('select all on the page, across pages; export the page or hand the query to the app', async () => {
    await srv.locator('[data-dt-select-all]').check();
    expect(await srv.locator('.dt-bulk-count').textContent() === '25 selected', 'not 25 selected');
    await srv.locator('[data-dt-page="next"]').click();
    await settled();
    expect(await srv.locator('.dt-bulk-count').textContent() === '25 selected', 'selection lost on the next page');
    expect(!(await srv.locator('[data-dt-select-all]').isChecked()), 'page 2 shows as all selected');
    await srv.locator('[data-dt-open="export"]').click();
    const items = await page.locator('#server [data-dt-menu] [data-dt-export]').evaluateAll((bs) => bs.map((b) => b.dataset.dtExport + ':' + (b.querySelector('.dt-opt-note')?.textContent ?? '')));
    expect(items.join() === 'selected:25,page:25,view:50000,all:', `export items ${items.join()}`);
    await page.locator('#server [data-dt-menu] [data-dt-export="page"]').click();
    expect((await srvOut.textContent()).includes('export page: 25 rows'), `readout ${await srvOut.textContent()}`);
    await srv.locator('[data-dt-open="export"]').click();
    await page.locator('#server [data-dt-menu] [data-dt-export="view"]').click();
    expect((await srvOut.textContent()).includes('export view: the server would export 50000 rows'), `readout ${await srvOut.textContent()}`);
    await srv.locator('[data-dt-deselect]').click();
    await srv.locator('[data-dt-page="prev"]').click();
    await settled();
  });
  await check('removing rows calls apply, then asks the source again', async () => {
    const boxes = srv.locator('[data-dt-body] [data-dt-select]');
    await boxes.nth(0).check();
    await boxes.nth(1).check();
    await srv.locator('[data-dt-bulk-do="archive"]').click();
    await page.waitForFunction(() => document.querySelector('#server [data-dt-range]')?.textContent === '1–25 of 49998', null, { timeout: 5000 });
    expect(await srv.locator('[data-dt-bulk]').isHidden(), 'removed rows still selected');
  });
  await check('aria-busy stays on while an action or a load is under way, whichever ends first', async () => {
    const busyNow = () => srv.evaluate((t) => t.getAttribute('aria-busy') === 'true');
    const acting = () => srv.evaluate((t) => !!t.querySelector('[data-dt-bulk-do="book"]')?.disabled);
    const found = [];
    // The load ends while the action runs
    await srv.locator('[data-dt-body] [data-dt-select]').nth(0).check();
    await held('actions', async () => {
      await held('answers', async () => {
        await srv.locator('[data-dt-bulk-do="book"]').click();
        await page.evaluate(() => window.demoTables.server.setState({ page: 1 }));
      });
      await settled();
      if (!(await acting())) found.push('the action ended too soon');
      if (!(await busyNow())) found.push('no aria-busy while the action runs, after the load ended');
    });
    await settled();
    await page.waitForFunction(() => !document.querySelector('#server .dt').hasAttribute('aria-busy'));
    // The action ends while a load is under way
    await srv.locator('[data-dt-body] [data-dt-select]').nth(1).check();
    await held('answers', async () => {
      await held('actions', async () => {
        await srv.locator('[data-dt-bulk-do="book"]').click();
        await page.evaluate(() => window.demoTables.server.setState({ page: 0 }));
      });
      await page.waitForFunction(() => !document.querySelector('#server [data-dt-bulk-do="book"]')?.disabled);
      if (!(await srv.evaluate((t) => t.hasAttribute('data-loading')))) found.push('the load ended too soon');
      if (!(await busyNow())) found.push('no aria-busy while a load is under way, after the action ended');
    });
    await settled();
    await page.evaluate(() => window.demoTables.server.clearSelection());
    expect(!(await busyNow()), 'aria-busy after both ended');
    expect(!found.length, found.join('; '));
  });
  await check('setSelection in server mode keeps ids that aren\'t on the page', async () => {
    const got = await page.evaluate(() => {
      const t = window.demoTables.server;
      const here = t.getRows().map((r) => r.id);
      const away = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26].find((id) => !here.includes(id));
      t.setSelection([here[0], away]);
      const out = { ids: t.getSelection(), rows: t.getSelectedRows().map((r) => r.id), here: here[0], away };
      return out;
    });
    expect(got.ids.length === 2 && got.ids.includes(got.away), `ids ${JSON.stringify(got.ids)}`);
    expect(got.rows.length === 1 && got.rows[0] === got.here, `rows ${JSON.stringify(got.rows)}`);
    expect(await srv.locator('.dt-bulk-count').textContent() === '2 selected', 'count');
    await page.evaluate(() => window.demoTables.server.clearSelection());
  });
  await check('onSelectionChange in server mode: rows for the loaded ids, and again when the others arrive', async () => {
    const got = { here: await page.evaluate(() => window.demoTables.server.getRows()[0].id) };
    // The id of the first row on page 2, found by going there and back
    await srv.locator('[data-dt-page="next"]').click();
    await settled();
    const away = await page.evaluate(() => window.demoTables.server.getRows()[0].id);
    await srv.locator('[data-dt-page="prev"]').click();
    await settled();
    await page.evaluate(({ here, away }) => { window.demoTables.serverSelections.length = 0; window.demoTables.server.setSelection([here, away]); }, { here: got.here, away });
    const first = await page.evaluate(() => window.demoTables.serverSelections.at(-1));
    await srv.locator('[data-dt-page="next"]').click();
    await settled();
    const last = await page.evaluate(() => window.demoTables.serverSelections.at(-1));
    const count = await page.evaluate(() => window.demoTables.serverSelections.length);
    await page.evaluate(() => window.demoTables.server.clearSelection());
    await srv.locator('[data-dt-page="prev"]').click();
    await settled();
    expect(first && first.ids.length === 2 && first.rows.length === 1 && first.rows[0] === got.here, `first event ${JSON.stringify(first)}`);
    expect(count === 2 && last.rows.length === 2 && last.rows.includes(away), `after page 2 arrived: ${count} events, last ${JSON.stringify(last)}`);
  });
  await check('when the source fails: a message and Try again', async () => {
    try {
      await page.locator('[data-server-fail]').check();
      await srv.locator('[data-dt-page="next"]').click();
      await page.waitForFunction(() => !!document.querySelector('#server [data-dt-retry]'), null, { timeout: 5000 });
      expect(await rows(srv).count() === 0, 'rows still shown after a failure');
      expect((await srv.locator('[data-dt-empty]').textContent()).includes("Couldn't load the referrals."), 'no failure message');
    } finally {
      await page.locator('[data-server-fail]').uncheck();
    }
    await srv.locator('[data-dt-retry]').click();
    await page.waitForFunction(() => document.querySelector('#server [data-dt-range]')?.textContent === '26–50 of 49998', null, { timeout: 5000 });
    expect(await rows(srv).count() === 25, 'rows did not come back');
  });
  await check('while the next page loads, the range still describes the rows on show', async () => {
    const during = await held('answers', async () => {
      await srv.locator('[data-dt-page="next"]').click();
      return srv.evaluate((t) => ({ loading: t.hasAttribute('data-loading'), range: t.querySelector('[data-dt-range]').textContent }));
    });
    expect(during.loading, 'not loading');
    expect(during.range === '26–50 of 49998', `range while loading: ${during.range}`);
    await page.waitForFunction(() => document.querySelector('#server [data-dt-range]')?.textContent === '51–75 of 49998', null, { timeout: 5000 });
  });
  await check('a source that answers with something other than a page fails with Try again, and says why', async () => {
    const before = errors.length;
    try {
      await page.evaluate(() => { window.demoTables.source.malformed = true; });
      await srv.locator('[data-dt-page="next"]').click();
      await page.waitForFunction(() => !!document.querySelector('#server [data-dt-retry]'), null, { timeout: 5000 });
      expect(!(await srv.evaluate((t) => t.hasAttribute('data-loading'))), 'still loading');
      const said = errors.slice(before);
      expect(said.some((e) => e.includes('the source must resolve to { rows: Row[], total: number }')), `errors: ${said.join(' | ')}`);
      expect(!said.some((e) => /Uncaught|unhandled/i.test(e)), `unhandled: ${said.join(' | ')}`);
    } finally {
      await page.evaluate(() => { window.demoTables.source.malformed = false; });
    }
    await srv.locator('[data-dt-retry]').click();
    await page.waitForFunction(() => document.querySelector('#server [data-dt-range]')?.textContent === '76–100 of 49998', null, { timeout: 5000 });
  });
  await check('an error in the app\'s own code while a page is drawn isn\'t a failed load', async () => {
    const before = errors.length;
    try {
      await page.evaluate(() => { window.demoTables.source.throwing = true; });
      await srv.locator('[data-dt-page="next"]').click();
      await settled();
      const said = errorsSince(before);
      expect(said.some((e) => e.includes('nice-tables: the cell renderer for column "doctor" threw; showing a dash instead') && e.includes('A demo value that throws')), `errors: ${said.join(' | ')}`);
      expect(await srv.locator('[data-dt-retry]').count() === 0, 'the table offers Try again, as if the source had failed');
      // The page on show is the new one, whole: its rows, range and label agree
      const got = await srv.evaluate((t) => ({
        dom: [...t.querySelectorAll('[data-dt-body] [data-dt-row]')].map((b) => b.dataset.dtRow),
        rows: window.demoTables.server.getRows().map((r) => String(r.id)),
        range: t.querySelector('[data-dt-range]').textContent,
        label: t.querySelector('[data-dt-page-label]').textContent,
        dash: t.querySelector('[data-dt-body] tr').textContent.includes('–'),
      }));
      expect(got.dom.join() === got.rows.join(), 'rows on show are not the page the table has');
      expect(got.range === '101–125 of 49998' && got.label === 'Page 5 of 2000', `range ${got.range}, label ${got.label}`);
      expect(got.dash, 'the cell that threw doesn\'t show a dash');
      // Ticking a row works, and the selection holds rows
      await srv.locator('[data-dt-body] [data-dt-select]').nth(3).check();
      const sel = await page.evaluate(() => window.demoTables.server.getSelection());
      expect(sel.length === 1 && sel[0] === Number(got.rows[3]), `selection ${JSON.stringify(sel)}`);
      await page.evaluate(() => window.demoTables.server.clearSelection());
    } finally {
      await page.evaluate(() => { window.demoTables.source.throwing = false; });
    }
    await srv.locator('[data-dt-page="next"]').click();
    await page.waitForFunction(() => document.querySelector('#server [data-dt-range]')?.textContent === '126–150 of 49998', null, { timeout: 5000 });
  });
  await check('a row that isn\'t an object with an id fails the page with Try again, and nothing uncaught', async () => {
    const before = errorsSince(0).length;
    try {
      await page.evaluate(() => { window.demoTables.source.nullRow = true; });
      await srv.locator('[data-dt-page="next"]').click();
      await page.waitForFunction(() => !!document.querySelector('#server [data-dt-retry]'), null, { timeout: 5000 });
      const said = errorsSince(before);
      expect(said.some((e) => e.includes('each row from the source must be an object with an id')), `errors: ${said.join(' | ')}`);
      expect(!said.some((e) => /Cannot read properties/.test(e)), `uncaught: ${said.join(' | ')}`);
    } finally {
      await page.evaluate(() => { window.demoTables.source.nullRow = false; });
    }
    await srv.locator('[data-dt-retry]').click();
    await page.waitForFunction(() => document.querySelector('#server [data-dt-range]')?.textContent === '151–175 of 49998', null, { timeout: 5000 });
  });
  await check('a bigint id fails the page with Try again and a clear message, nothing uncaught', async () => {
    const before = errors.length;
    try {
      await page.evaluate(() => { window.demoTables.source.bigintId = true; });
      await srv.locator('[data-dt-page="next"]').click();
      await page.waitForFunction(() => !!document.querySelector('#server [data-dt-retry]'), null, { timeout: 5000 });
      const said = errorsSince(before);
      expect(said.length === 1 && said[0].includes("row 0's id is a bigint (7n)"), `errors: ${said.join(' | ')}`);
      expect(!(await srv.evaluate((t) => t.hasAttribute('data-loading'))), 'still loading');
    } finally {
      await page.evaluate(() => { window.demoTables.source.bigintId = false; });
    }
    await srv.locator('[data-dt-retry]').click();
    await settled();
  });
  await check('setSelection can\'t pick a row an action has just taken away', async () => {
    const id0 = await page.evaluate(() => window.demoTables.server.getRows()[0].id);
    await srv.locator('[data-dt-body] [data-dt-select]').nth(0).check();
    const sel = await held('answers', async () => {
      await srv.locator('[data-dt-bulk-do="archive"]').click();
      await page.waitForFunction(() => !document.querySelector('#server [data-dt-bulk-do]'));
      return page.evaluate((id) => { window.demoTables.server.setSelection([id]); return window.demoTables.server.getSelection(); }, id0);
    });
    await settled();
    expect(sel.length === 0, `selected ${JSON.stringify(sel)}`);
  });
  await check('a row taken away but still on show: its menu won\'t open, its box is off, select-all and page export leave it out', async () => {
    const id0 = await page.evaluate(() => String(window.demoTables.server.getRows()[0].id));
    await srv.locator('[data-dt-body] [data-dt-select]').nth(0).check();
    const got = await held('answers', async () => {
      await srv.locator('[data-dt-bulk-do="archive"]').click();
      await page.waitForFunction(() => !document.querySelector('#server [data-dt-bulk-do]'));
      await page.waitForFunction(() => document.querySelector('#server [data-dt-menu]').hidden);
      // Its ⋯ is off; a click that reaches it anyway (from a script) opens nothing
      await srv.locator(`[data-dt-row="${id0}"]`).dispatchEvent('click');
      const menuOpened = await page.evaluate(() => !document.querySelector('#server [data-dt-menu]').hidden);
      const boxOff = await srv.locator(`[data-dt-select="${id0}"]`).isDisabled();
      await srv.locator('[data-dt-select-all]').check();
      const sel = await page.evaluate(() => window.demoTables.server.getSelection().map(String));
      await srv.locator('[data-dt-open="export"]').click();
      const pageCount = await page.locator('#server [data-dt-menu] [data-dt-export="page"] .dt-opt-note').textContent();
      await page.keyboard.press('Escape');
      await page.evaluate(() => window.demoTables.server.clearSelection());
      return { menuOpened, boxOff, sel, pageCount };
    });
    await settled();
    expect(!got.menuOpened, 'its menu opened');
    expect(got.boxOff, 'its box is on');
    expect(got.sel.length === 24 && !got.sel.includes(id0), `select-all picked ${got.sel.length}, with it: ${got.sel.includes(id0)}`);
    expect(got.pageCount === '24', `page export counts ${got.pageCount}`);
  });
  await check('an answer that can\'t be read fails with Try again, and the message names the error', async () => {
    const before = errors.length;
    try {
      await page.evaluate(() => { window.demoTables.source.unreadable = true; });
      await srv.locator('[data-dt-page="next"]').click();
      await page.waitForFunction(() => !!document.querySelector('#server [data-dt-retry]'), null, { timeout: 5000 });
      const said = errorsSince(before);
      expect(said.some((e) => e.includes("the source's answer couldn't be read (Error: A demo answer that can't be read)")), `errors: ${said.join(' | ')}`);
    } finally {
      await page.evaluate(() => { window.demoTables.source.unreadable = false; });
    }
    await srv.locator('[data-dt-retry]').click();
    await settled();
  });
  await check('rows taken away: their ⋯ is off, and select-all is off and unticked when none can be picked', async () => {
    await page.evaluate(() => window.demoTables.server.setState({ pageSize: 10 }));
    await settled();
    const got = await held('answers', async () => {
      await srv.locator('[data-dt-select-all]').check();
      await srv.locator('[data-dt-bulk-do="archive"]').click();
      await page.waitForFunction(() => !document.querySelector('#server [data-dt-bulk-do]'));
      return srv.evaluate((t) => {
        const all = t.querySelector('[data-dt-select-all]');
        return { more: [...t.querySelectorAll('[data-dt-body] [data-dt-row]')].every((b) => b.disabled), checked: all.checked, disabled: all.disabled };
      });
    });
    await settled();
    await page.evaluate(() => window.demoTables.server.setState({ pageSize: 25 }));
    await settled();
    expect(got.more, '⋯ still on');
    expect(!got.checked && got.disabled, `select-all checked ${got.checked}, disabled ${got.disabled}`);
  });
  await check('Archive with the row\'s menu open: the menu closes, and nothing runs on no rows', async () => {
    const id0 = await page.evaluate(() => String(window.demoTables.server.getRows()[0].id));
    const applied = () => page.evaluate(() => window.demoTables.applied.length);
    const a0 = await applied();
    await srv.locator('[data-dt-body] [data-dt-select]').nth(0).check();
    await held('answers', async () => {
      await held('actions', async () => {
        await srv.locator('[data-dt-bulk-do="archive"]').click();
        await srv.locator('[data-dt-body] [data-dt-row]').nth(0).click();
      });
      // Archived, and the page not back yet: its row is still on show, but its menu has closed
      await page.waitForFunction(() => !document.querySelector('#server [data-dt-bulk-do="book"]'));
      const open = await page.locator('#server [data-dt-menu] [data-dt-do="book"]').count();
      const shown = await srv.locator(`[data-dt-row="${id0}"]`).count();
      expect(shown === 1, 'the row went before the page came');
      if (open) {
        // Still fading out: a click on it does nothing
        await page.locator('#server [data-dt-menu] [data-dt-do="book"]').click({ force: true }).catch(() => {});
      }
    });
    await settled();
    const log = await page.evaluate((n) => window.demoTables.applied.slice(n), a0);
    expect(log.length === 1 && log[0].action === 'archive' && log[0].rows === 1, `applied: ${JSON.stringify(log)}`);
    await page.waitForFunction(() => document.querySelector('#server [data-dt-menu]').hidden, null, { timeout: 3000 });
  });
  await check('the range never runs ahead of the rows on show (page size changes, a page past the end)', async () => {
    const seen = await page.evaluate(async () => {
      const t = window.demoTables.server;
      const el = document.querySelector('#server [data-dt-range]');
      const texts = [el.textContent];
      const watch = new MutationObserver(() => texts.push(el.textContent));
      watch.observe(el, { childList: true, characterData: true, subtree: true });
      const settled = () => new Promise((done) => { const tick = () => (document.querySelector('#server .dt').hasAttribute('data-loading') ? setTimeout(tick, 30) : done()); setTimeout(tick, 30); });
      t.setState({ pageSize: 100 });
      await settled();
      const bigger = el.textContent;
      // A search with far fewer matches, staying on page 6: past its end, so the table goes to its last page and asks
      // again (two queries for one change)
      const asked = window.demoTables.source.asked;
      t.setState({ search: t.getRows()[0].name, page: 5 });
      await settled();
      const twice = window.demoTables.source.asked - asked === 2;
      const found = el.textContent;
      watch.disconnect();
      t.setState({ search: '', page: 0, pageSize: 25 });
      await settled();
      return { texts: texts.map((x) => x.replace(/,/g, '')), found: found.replace(/,/g, ''), twice, bigger: bigger.replace(/,/g, '') };
    });
    expect(seen.twice, 'the page past the end wasn\'t reached');
    // Only the range of the rows on show, at each moment: the old page, the bigger page, then the search's
    const total = seen.texts[0].match(/of (\d+)$/)[1];
    const ok = new Set([seen.texts[0], seen.bigger, seen.found]);
    const bad = seen.texts.filter((x) => /\d/.test(x) && !ok.has(x));
    expect(new RegExp(`^\\d+01–\\d+00 of ${total}$`).test(seen.bigger) && /^\d+–(\d+) of \1$/.test(seen.found), `ranges: ${seen.texts.join(' | ')}`);
    expect(!bad.length, `ranges that don't match the rows on show: ${bad.join(' | ')}`);
  });

  console.log('Custom cells');
  const cellsT = page.locator('#cells .dt');
  const colIndex = (t, label) => t.locator('thead th').evaluateAll((ths, l) => ths.findIndex((th) => th.textContent.trim().startsWith(l)), label);
  const columnText = async (t, label) => { const i = await colIndex(t, label); return t.locator('[data-dt-body] tr').evaluateAll((trs, i) => trs.map((tr) => tr.children[i].textContent.trim()), i); };
  await check('built-in cells draw (money, progress, stars, tags, yes or no, link)', async () => {
    const first = cellsT.locator('[data-dt-body] tr').first();
    expect(await first.locator('.dt-meter-bar > span').count() === 1, 'no progress bar');
    expect(/^\d+ out of 5$/.test(await first.locator('.dt-rating').getAttribute('aria-label')), 'no rating label');
    expect(await first.locator('.dt-rating svg').count() === 5, 'not five stars');
    expect((await columnText(cellsT, 'Budget')).every((b) => /^£\d{1,3}(,\d{3})*$/.test(b)), 'budget not money');
    expect(await first.locator('.dt-tags .dt-badge').count() >= 1, 'no tags');
    expect(await cellsT.locator('[data-dt-body] .dt-bool').count() === 24, 'no yes or no cells');
    const link = first.locator('a.dt-link');
    expect((await link.getAttribute('href')).startsWith('https://example.com/') && await link.getAttribute('target') === '_blank', 'link wrong');
    const align = await first.evaluate((tr, i) => getComputedStyle(tr.children[i]).textAlign, await colIndex(cellsT, 'Budget'));
    expect(align === 'right', `money aligned ${align}`);
  });
  await check('a custom cell renders as HTML (not escaped text)', async () => {
    const s = cellsT.locator('[data-dt-body] tr').first().locator('.score');
    expect(await s.locator('span').count() === 5, 'score not five steps');
    const on = await s.locator('span.on').count();
    expect(on >= 1 && on <= 5, `score filled ${on}`);
    expect(!(await cellsT.locator('[data-dt-body]').textContent()).includes('<span'), 'markup shown as text');
  });
  await check('a derived column sorts, filters and exports', async () => {
    await cellsT.locator('[data-dt-sort="health"]').click();
    const h = await columnText(cellsT, 'Health');
    const order = ['At risk', 'On track', 'Done'];
    expect(h.every((x, i) => i === 0 || order.indexOf(h[i - 1]) <= order.indexOf(x)), `not sorted: ${h.join(', ')}`);
    await cellsT.locator('[data-dt-open="filters"]').click();
    await cellsT.locator('[data-dt-cat="health"]').click();
    await cellsT.locator('[data-dt-toggle="health"][data-value="On track"]').click();
    await page.keyboard.press('Escape');
    const after = await columnText(cellsT, 'Health');
    expect(after.length > 0 && after.every((x) => x === 'On track'), `filter gave ${after.join(', ')}`);
    await cellsT.locator('[data-dt-open="export"]').click();
    const [download] = await Promise.all([page.waitForEvent('download'), cellsT.locator('[data-dt-export="view"]').click()]);
    const csv = fs.readFileSync(await download.path(), 'utf8').split('\r\n');
    expect(csv[0].startsWith('Project,Lead,Health,Progress,Score'), `header ${csv[0]}`);
    expect(csv.slice(1).every((l) => l.split(',')[2] === 'On track'), 'export not the derived value');
    await cellsT.locator('[data-dt-chips] [data-dt-clear]').click();
  });
  await check('a custom card body (a DOM node) shows in cards', async () => {
    await cellsT.locator('[data-dt-open="view"]').click();
    await cellsT.locator('[data-dt-layout="cards"]').click();
    await page.keyboard.press('Escape');
    const li = cellsT.locator('[data-dt-list] li').first();
    expect(await li.locator('.project-card strong').count() === 1, 'no custom card');
    expect(await li.locator('[data-dt-select]').count() === 1 && await li.locator('[data-dt-row]').count() === 1, 'checkbox or ⋯ missing');
    await cellsT.locator('[data-dt-open="view"]').click();
    await cellsT.locator('[data-dt-layout="rows"]').click();
    await page.keyboard.press('Escape');
  });

  console.log('Avatars and images');
  const books = page.locator('#avatars .dt');
  const box = (loc) => loc.evaluate((el) => { const s = getComputedStyle(el); return `${s.width} ${s.height} ${s.borderRadius}`; });
  await check('presets keep their sizes and shapes (circle, square)', async () => {
    expect(await box(single.locator('[data-dt-body] .dt-avatar').first()) === '26px 26px 50%', `circle ${await box(single.locator('[data-dt-body] .dt-avatar').first())}`);
    expect(await box(page.locator('#settings [data-dt-body] .dt-avatar').first()) === '26px 26px 6px', 'square avatar wrong');
  });
  await check('portrait covers at 2/3 in rows and cards, initials when missing or broken', async () => {
    await page.waitForFunction(() => !document.querySelector('#avatars img[src^="data:image/png"]'));
    const img = books.locator('[data-dt-body] img.dt-avatar').first();
    expect(await box(img) === '24px 36px 4px', `row cover ${await box(img)}`);
    const initials = await books.locator('[data-dt-body] span.dt-avatar').allTextContents();
    expect(initials.length === 4 && initials.every((t) => /^[A-Z]{2}$/.test(t)), `fallback initials: ${initials.join(', ')}`);
    expect(await box(books.locator('[data-dt-body] span.dt-avatar').first()) === '24px 36px 6px', 'initials not the cover shape');
    await books.locator('[data-dt-open="view"]').click();
    await books.locator('[data-dt-density="compact"]').click();
    expect(await box(img) === '16px 24px 4px', `compact cover ${await box(books.locator('[data-dt-body] img.dt-avatar').first())}`);
    await books.locator('[data-dt-layout="cards"]').click();
    await books.locator('[data-dt-density="comfortable"]').click();
    await page.keyboard.press('Escape');
    const cardImg = books.locator('[data-dt-list] img.dt-avatar').first();
    expect(await box(cardImg) === '48px 72px 6px', `card cover ${await box(cardImg)}`);
    const rowsSpan = await books.locator('[data-dt-list] li').first().evaluate((li) => getComputedStyle(li.querySelector('.dt-avatar')).gridRowEnd);
    expect(rowsSpan === 'avatar' || rowsSpan === 'auto', `grid ${rowsSpan}`);
    const tall = await books.locator('[data-dt-list] li').first().evaluate((li) => li.querySelector('.dt-avatar').getBoundingClientRect().bottom > li.querySelector('.dt-list-sub').getBoundingClientRect().bottom);
    expect(tall, 'cover does not reach past the second line');
    await books.locator('[data-dt-open="view"]').click();
    await books.locator('[data-dt-layout="rows"]').click();
    await page.keyboard.press('Escape');
  });
  await check('an image cell draws round author pictures', async () => {
    const pic = books.locator('[data-dt-body] img.dt-img').first();
    expect(await box(pic) === '26px 26px 50%', `author picture ${await box(pic)}`);
    expect((await pic.getAttribute('alt')).length > 0, 'no alt text');
  });

  console.log('Settings');
  const settings = page.locator('#settings .dt');
  await check('labels, locale and page size apply', async () => {
    expect(await rows(settings).count() === 10, `expected 10 rows, got ${await rows(settings).count()}`);
    expect(await range(settings).textContent() === '1–10 von 38', `range was "${await range(settings).textContent()}"`);
    expect(await settings.locator('[data-dt-page-label]').textContent() === 'Seite 1 von 4', 'page label not relabelled');
    expect(await settings.locator('[data-dt-search]').getAttribute('placeholder') === 'Suchen', 'search placeholder not relabelled');
    expect((await settings.locator('[data-dt-open="filters"]').textContent()).trim() === 'Filter', 'Filters button not relabelled');
    const due = await settings.locator('[data-dt-body] tr').first().evaluate((tr) => tr.children[4].textContent.trim());
    expect(/^\d{1,2}\. \S+$/.test(due), `date not German: "${due}"`);
  });
  await check('the pages menu changes the page size', async () => {
    await settings.locator('[data-dt-page-label]').click();
    await settings.locator('[data-dt-page-size="25"]').click();
    expect(await rows(settings).count() === 25, `expected 25 rows, got ${await rows(settings).count()}`);
    expect(await range(settings).textContent() === '1–25 von 38', `range was "${await range(settings).textContent()}"`);
    await page.keyboard.press('Escape');
  });
  await check('string ids: select and act on a row', async () => {
    const first = settings.locator('[data-dt-body] [data-dt-select]').first();
    expect((await first.getAttribute('data-dt-select')).startsWith('T-'), 'ids are not the string ids');
    await first.check();
    expect(await settings.locator('.dt-bulk-count').textContent() === '1 ausgewählt', 'selection not counted');
    const name = await settings.locator('[data-dt-body] tr').first().locator('.dt-name > span:last-child').textContent();
    await settings.locator('[data-dt-bulk-do="delete"]').click();
    expect(await range(settings).textContent() === '1–25 von 37', `range after delete was "${await range(settings).textContent()}"`);
    expect(!(await settings.locator('.dt-bulk').isVisible()), 'bulk bar still showing');
    expect((await settings.locator('.dt-toast').textContent()).startsWith(name), 'toast does not name the row');
  });

  console.log('React');
  await check('<DataTable> mounts one table', async () => {
    const t = page.locator('[data-react-single] .dt');
    expect(await t.count() === 1, `expected one table, got ${await t.count()}`);   // StrictMode mounts twice: the first must be gone
    expect(await rows(t).count() === 25, 'not 25 rows');
    expect(await range(t).textContent() === '1–25 of 38', `range was "${await range(t).textContent()}"`);
    await t.locator('[data-dt-search]').fill('sign-in');
    await until(async () => (await rows(t).count()) < 25);
    const n = await rows(t).count();
    expect(n > 0 && n < 25, `search gave ${n} rows`);
    await t.locator('[data-dt-search-x]').first().click();
  });
  await check('a narrow screen (390px) shows cards (layout auto)', async () => {
    const t = page.locator('[data-react-single] .dt');
    await page.setViewportSize({ width: 390, height: 844 });
    try {
      await page.waitForFunction(() => document.querySelectorAll('[data-react-single] [data-dt-list] li').length === 25, null, { timeout: 5000 });
      expect(await t.locator('[data-dt-list]').isVisible(), 'card list hidden');
      expect(!(await t.locator('.dt-table').isVisible()), 'table still showing');
      expect(await t.locator('[data-dt-list] li').first().isVisible(), 'first card hidden');
      // The bar's buttons become icons
      expect(!(await t.locator('.dt-btn-label').first().isVisible()), 'button labels still showing');
    } finally {
      await page.setViewportSize({ width: 1280, height: 900 });
    }
    await page.waitForFunction(() => document.querySelectorAll('[data-react-single] [data-dt-body] tr').length === 25, null, { timeout: 5000 });
  });
  await check('<DataTable> ref controls the table; callback props fire', async () => {
    const t = page.locator('[data-react-single] .dt');
    await page.locator('[data-react-sort]').click();
    expect(await t.locator('th[aria-sort="ascending"]').textContent() === 'Task', 'ref setState did not sort');
    await t.locator('[data-dt-body] [data-dt-select]').nth(0).check();
    await t.locator('[data-dt-body] [data-dt-select]').nth(1).check();
    await page.waitForFunction(() => document.querySelector('[data-react-picked]').textContent === '2 selected');
    await t.locator('[data-dt-deselect]').click();
  });
  await check('<DataTable> draws React elements in cells, and cleans them up', async () => {
    const t = page.locator('[data-react-cells] .dt');
    await page.waitForFunction(() => document.querySelectorAll('[data-react-cells] [data-react-score]').length === 24);
    expect(await t.locator('[data-react-score] span').count() === 120, 'scores not drawn');
    await t.locator('[data-dt-sort="name"]').click();
    await page.waitForFunction(() => document.querySelectorAll('[data-react-cells] [data-react-score]').length === 24);
    expect(await t.locator('.dt-react').count() === 24, `React hosts ${await t.locator('.dt-react').count()}`);
  });
  await check('<DataTable>: the config\'s own onStateChange fires; the ref\'s root is the table', async () => {
    const t = page.locator('[data-react-cells] .dt');
    const note = page.locator('[data-react-note]');
    await t.locator('[data-dt-sort="lead"]').click();
    await page.waitForFunction(() => document.querySelector('[data-react-note]').textContent === 'config heard: sorted by lead', null, { timeout: 2000 }).catch(() => {});
    expect(await note.textContent() === 'config heard: sorted by lead', `note: "${await note.textContent()}"`);
    await page.locator('[data-react-root]').click();
    await page.waitForFunction(() => document.querySelector('[data-react-note]').textContent.startsWith('root:'));
    expect(await note.textContent() === 'root: dt', `note: "${await note.textContent()}"`);
  });
  await check('<DataTable>: an onRowClick prop given on a later render fires', async () => {
    const t = page.locator('[data-react-cells] .dt');
    expect(await t.getAttribute('data-row-click') === null, 'rows look clickable with no handler');
    await page.locator('[data-react-clickable]').click();
    await page.waitForFunction(() => document.querySelector('[data-react-cells] .dt').hasAttribute('data-row-click'));
    const name = (await t.locator('[data-dt-body] .dt-name > span:last-child').first().textContent()).trim();
    await t.locator('[data-dt-body] tr').first().locator('td').nth(1).click();
    await page.waitForFunction(() => document.querySelector('[data-react-note]').textContent.startsWith('opened'), null, { timeout: 2000 }).catch(() => {});
    expect(await page.locator('[data-react-note]').textContent() === `opened ${name}`, `note: "${await page.locator('[data-react-note]').textContent()}"`);
  });
  await check('<DataTableTabs> mounts with the chosen tab and switches', async () => {
    const t = page.locator('[data-react-tabs]');
    expect(await t.locator('.dt-ftabs').count() === 1 && await t.locator('.dt').count() === 1, 'tabs or table doubled');
    expect(await t.locator('.dt-ftab').nth(1).getAttribute('aria-selected') === 'true', 'selected={1} not honoured');
    await page.waitForFunction(() => document.querySelector('[data-react-tabs] [data-dt-range]')?.textContent === '1–25 of 38');
    await t.locator('.dt-ftab').nth(0).click();
    await page.waitForFunction(() => document.querySelector('[data-react-tabs] [data-dt-range]')?.textContent === '1–25 of 64');
  });

  console.log('Theme');
  await check('dark mode applies the dark tokens', async () => {
    const bg = () => single.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await bg() === 'rgb(253, 253, 249)', `light background was ${await bg()}`);
    await page.locator('[data-theme-pick="dark"]').click();
    expect(await bg() === 'rgb(15, 15, 14)', `dark background was ${await bg()}`);
    const tabBg = await tabs.locator('.dt-ftab[aria-selected="true"]').evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(tabBg === 'rgb(15, 15, 14)', `selected tab was ${tabBg}`);
  });

  console.log('Styles on a hostile page');
  // hostile.html is the demo under global styles for bare elements (button, a, input, *, ul, p, table, svg, body, img).
  // The tables must come out the same as on index.html, element for element
  const measure = async (file, act) => {
    const p = await context.newPage();
    await p.goto(base + file);
    await p.locator('#single [data-dt-body] tr').first().waitFor();
    await act(p);
    await p.waitForTimeout(250);
    const out = await p.evaluate(() => {
      const root = document.querySelector('#single .dt');
      const at = root.getBoundingClientRect();
      const props = ['display', 'width', 'height', 'margin', 'padding', 'border-top', 'border-right', 'border-bottom', 'border-left', 'border-radius', 'background-color', 'color', 'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-transform', 'text-decoration-line', 'list-style-type', 'box-shadow'];
      const all = {};
      [root, ...root.querySelectorAll('*')].forEach((e, i) => {
        const c = getComputedStyle(e);
        const r = e.getBoundingClientRect();
        // Where it sits in the table and its size (hidden ones have no place to compare)
        const box = r.width || r.height ? `${Math.round(r.x - at.x)},${Math.round(r.y - at.y)},${Math.round(r.width)}x${Math.round(r.height)}` : 'none';
        all[`${i} ${e.tagName.toLowerCase()}.${e.getAttribute('class') ?? ''}`] = `${props.map((k) => `${k}:${c.getPropertyValue(k)}`).join(';')};box:${box}`;
      });
      // The named parts, for a readable message
      const css = (sel, ...ks) => { const e = root.querySelector(sel); if (!e) return `${sel}: none`; const c = getComputedStyle(e); const r = e.getBoundingClientRect(); return `${sel} ${ks.map((k) => `${k}=${k === 'box' ? `${Math.round(r.width)}x${Math.round(r.height)}` : c.getPropertyValue(k)}`).join(' ')}`; };
      const named = [
        css('.dt-btn', 'height', 'background-color', 'padding', 'text-transform', 'color'),
        css('[data-dt-search]', 'height', 'border-top', 'box'),
        css('.dt-table th', 'padding', 'border-top', 'border-left', 'border-bottom', 'box'),
        css('.dt-table td', 'padding', 'border-top', 'border-left', 'border-bottom', 'box'),
        css('.dt-menu:not([hidden]) .dt-opt', 'height', 'padding', 'display', 'margin', 'list-style-type', 'box'),
        css('.dt-btn svg', 'width', 'height'),
        css('.dt-chip', 'box'),
        css('[data-dt-body] tr', 'box'),
        css('.dt-list li', 'margin', 'padding', 'list-style-type', 'box'),
        css('.dt-empty', 'margin'),
      ];
      return { all, named };
    });
    await p.close();
    return out;
  };
  const same = async (label, act) => {
    const a = await measure('index.html', act), b = await measure('hostile.html', act);
    const named = a.named.map((x, i) => (x === b.named[i] ? '' : `${x} | hostile: ${b.named[i].split(' ').slice(1).join(' ')}`)).filter(Boolean);
    expect(!named.length, `${label}: ${named[0]}`);
    const keys = Object.keys(a.all);
    expect(keys.length === Object.keys(b.all).length, `${label}: ${keys.length} elements vs ${Object.keys(b.all).length}`);
    const off = keys.filter((k) => a.all[k] !== b.all[k]);
    expect(!off.length, `${label}: ${off.length} elements differ, first ${off[0]}: ${a.all[off[0]]} | hostile: ${b.all[off[0]]}`);
  };
  await check('the table matches the plain demo: the bar, the search, headers, cells, icons and rows', () => same('rows', async () => {}));
  await check('a menu matches (Filters, then a filter\'s values)', () => same('menu', async (p) => {
    await p.click('#single [data-dt-open="filters"]');
    await p.click('#single [data-dt-cat="status"]');
  }));
  await check('chips and the selection bar match', () => same('chips', async (p) => {
    await p.click('#single [data-dt-open="filters"]');
    await p.click('#single [data-dt-cat="status"]');
    await p.click('#single [data-dt-toggle]');
    await p.keyboard.press('Escape');
    await p.click('#single [data-dt-body] [data-dt-select]');
  }));
  await check('cards match', () => same('cards', async (p) => {
    await p.click('#single [data-dt-open="view"]');
    await p.click('#single [data-dt-layout="cards"]');
    await p.keyboard.press('Escape');
  }));
  await check('the View menu and an empty search match', () => same('view', async (p) => {
    await p.fill('#single [data-dt-search]', 'zzz');
    await p.waitForTimeout(250);
    await p.click('#single [data-dt-open="view"]');
  }));
  await check('a class of your own, loaded after the package, overrides without !important; so do tokens on .dt', async () => {
    const p = await context.newPage();
    await p.goto(base + 'hostile.html');
    await p.locator('#single .dt-badge').first().waitFor();
    const before = await p.locator('#single .dt-badge').first().evaluate((e) => getComputedStyle(e).borderRadius);
    expect(before === '999px', `badge radius was ${before}`);
    await p.addStyleTag({ content: '.dt-badge { border-radius: 2px } .dt-opt { height: 40px } .dt { --dt-border: rgb(255, 0, 0); --dt-accent: rgb(0, 0, 255) }' });
    const radius = await p.locator('#single .dt-badge').first().evaluate((e) => getComputedStyle(e).borderRadius);
    expect(radius === '2px', `badge radius ${radius}`);
    const border = await p.locator('#single .dt').evaluate((e) => getComputedStyle(e).borderTopColor);
    expect(border === 'rgb(255, 0, 0)', `table border ${border}`);
    const line = await p.locator('#single [data-dt-body] td').first().evaluate((e) => getComputedStyle(e).borderBottomColor);
    expect(line === 'rgb(255, 0, 0)', `row line ${line}`);
    await p.click('#single [data-dt-open="view"]');
    const opt = await p.locator('#single [data-dt-menu] .dt-opt').first().evaluate((e) => e.offsetHeight);
    expect(opt === 40, `menu item height ${opt}`);
    await p.close();
  });
  await check('the stylesheet has no !important and no @layer', async () => {
    const css = fs.readFileSync(path.join(__dirname, '..', 'dist', 'style.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(!css.includes('!important'), 'found !important');
    expect(!css.includes('@layer'), 'found @layer');
  });

  console.log('Package');
  await check('html`` escapes values and nests; links refuse javascript:', async () => {
    const m = await import(require('node:url').pathToFileURL(path.join(__dirname, '..', 'dist', 'index.js')).href);
    const out = String(m.html`<b title="${'"x"'}">${'<i>'}${m.html`<em>${'&'}</em>`}${['<a>', m.html`<br>`]}</b>`);
    expect(out === '<b title="&quot;x&quot;">&lt;i&gt;<em>&amp;</em>&lt;a&gt;<br></b>', `got ${out}`);
    const ctx = { column: { key: 'x', label: 'X' }, where: 'row', locale: 'en-GB', labels: m.defaultLabels, tone: () => 'grey', onCleanup() {} };
    expect(!String(m.cells.link()('javascript:alert(1)', { id: 1 }, ctx)).includes('href'), 'javascript: link kept');
    expect(String(m.cells.link()('/a?b=1', { id: 1 }, ctx)).includes('href="/a?b=1"'), 'relative link dropped');
    expect(String(m.cells.currency('EUR')(1234.5, { id: 1 }, { ...ctx, locale: 'de-DE' })).replace(/\s/g, ' ') === '1.235 €', 'currency wrong');
  });

  await check('no console errors', async () => {
    // The demo's Send letter fails on purpose, and the table logs why
    const unexpected = errors.filter((e) => !e.includes('The demo letter service is always down') && !e.includes('The demo server is down') && !e.includes('the source must resolve to') && !e.includes('A demo value that throws') && !e.includes('each row from the source must be') && !e.includes('the avatar image hook threw') && !e.includes("A demo answer that can't be read"));
    expect(unexpected.length === 0, unexpected.join(' | '));
  });

  await browser.close();
  server.close();
  const failed = results.filter(([ok]) => !ok).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
