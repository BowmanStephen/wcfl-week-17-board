// Opens every game of the newest week on the board, with its real file and no feeds, so a hole in the data can't break the page.
// Run: node tests/latest.js [folder for pictures]
const { chromium } = require('playwright');
const fs = require('node:fs'), path = require('node:path');
const { HOST, serve, go, settle } = require('./serve.js');

const index = fs.readFileSync(path.join(__dirname, '../weeks/index.json'), 'utf8'), id = JSON.parse(index).weeks.at(-1), week = require(`../weeks/${id}.json`);
const shots = process.argv[2];
let failed = 0;
const ok = (name, right, got) => { if (!right) failed++; console.log(right ? 'ok  ' : 'FAIL', name, right ? '' : JSON.stringify(got)) };

(async () => {
  const browser = await chromium.launch();
  for (const [width, colorScheme] of /** @type {[number, 'light' | 'dark'][]} */ ([[390, 'light'], [1280, 'dark']])) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: 'reduce', colorScheme }), errors = [];
    await serve(context, { 'weeks/index.json': index });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.clock.install({ time: new Date(Date.parse(week.linesAt) + 6e4) });
    await page.goto(HOST + '/');
    await page.waitForSelector('.none');
    ok(`Week ${id} opens and says so at ${width}`, await page.textContent('h1') == `WCFL ${week.title} board`, await page.textContent('h1'));
    await go(page, 'all');
    if (shots) await page.screenshot({ path: `${shots}/latest-${width}.png` });
    ok('every game is there', await page.locator('article').count() == week.games.length);
    for (const g of week.games) {
      await page.evaluate(i => document.querySelector(`[data-open="${i}"]`).click(), g.id);
      await settle(page);
    }
    await page.evaluate(() => document.querySelectorAll('details').forEach(d => d.open = true));
    ok('and every one opens', await page.locator('article .body').count() == week.games.length, await page.locator('article .body').count());
    const text = await page.innerText('#list'), bad = text.split('\n').filter(l => /undefined|NaN|null|\[object/.test(l));
    ok('with nothing missing from the words', !bad.length, bad);
    ok('and nothing off the side', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    for (const view of ['best', 'pm', 'lean', 'live', 'watch', 'review']) {
      await go(page, view);
      if (shots) await page.screenshot({ path: `${shots}/latest-${view}-${width}.png` });
      const words = await page.innerText('#list');
      ok(`${view} reads right`, words.trim() && !/undefined|NaN|null|\[object/.test(words), words.slice(0, 200));
    }
    ok('no page errors', !errors.length, errors);
    await context.close();
  }
  await browser.close();
  process.exitCode = failed ? 1 : 0;
})();
