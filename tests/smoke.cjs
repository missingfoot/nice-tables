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
    const n = await rows(single).count();
    expect(n > 0 && n < 25, `expected some but fewer rows, got ${n}`);
    const names = await single.locator('[data-dt-body] .dt-name > span:last-child').allTextContents();
    expect(names.every((x) => x.includes('Lauren')), `a row without Lauren: ${names.join(', ')}`);
    await single.locator('[data-dt-search-x]').first().click();
    expect(await rows(single).count() === 25, 'clearing the search did not bring the rows back');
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

  await check('no console errors', async () => {
    expect(errors.length === 0, errors.join(' | '));
  });

  await browser.close();
  server.close();
  const failed = results.filter(([ok]) => !ok).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
