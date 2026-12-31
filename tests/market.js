// Games whose Splash number isn't known yet. The board shows the market's number instead, and has to say so everywhere.
// Run: node tests/market.js [folder for pictures]
const { chromium } = require('playwright');
const { Moments: { THURSDAY, OVER }, week, id, entry, final, open } = require('./open.js');

let failed = 0;
const ok = (name, right, got) => { if (!right) failed++; console.log(right ? 'ok  ' : 'FAIL', name, right ? '' : JSON.stringify(got)) };
const shots = process.argv[2];

// Week 16 with the market's number in place of Splash's. Carolina's market has since moved from +2.5 to +3 for Pittsburgh.
const waiting = keep => ({ 'weeks/16.json': JSON.stringify({ ...week, splashAt: 'Friday', games: week.games.map(g => (keep.includes(g.a.ab) ? g : { ...g, card: null, from: 'market' })) }) });
const all = waiting([]), some = waiting(['SF', 'GB']);

(async () => {
  const browser = await chromium.launch();
  for (const width of [390, 1280]) {
    const { page, go } = await open(browser, { now: THURSDAY, view: 'all', files: all, width });
    const text = async () => (await page.innerText('#list')).replace(/\s+/g, ' ');
    ok(`every game says it's the market's number at ${width}`, /No game has a Splash number yet, so they show the market from Thu/.test(await text()), (await text()).slice(-300));
    ok('and says so before the first game', /^These are market numbers\. Splash's aren't in yet\./.test(await text()), (await text()).slice(0, 200));
    ok('no game shows a lean', !/Lean/.test(await text()), await text());
    const row = page.locator(`[data-open="${id('CAR')}"]`), said = await row.getAttribute('aria-label') + await page.locator(`#g${id('CAR')} .side`).first().getAttribute('aria-label');
    ok("a screen reader isn't told of a lean either", !/lean/i.test(said), said);
    await row.click();
    const one = (await page.innerText(`#g${id('CAR')}`)).replace(/\s+/g, ' ');
    ok('an open game says it has no Splash number', /No Splash number yet/.test(one) && !/than the market/.test(one), one);
    if (shots) await page.screenshot({ path: `${shots}/market-${width}.png` });
    await go('best');
    ok('Edges has none, and says why', /None of these games has a Splash number yet/.test(await text()) && !/Your number beats the market/.test(await text()), (await text()).slice(0, 300));
    await go('lean');
    ok('Leans says why it is empty', /There are none yet\. They need Splash numbers/.test(await text()), await text());
    ok('nothing runs off the side', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }

  const part = await open(browser, { now: THURSDAY, view: 'all', files: some });
  const foot = await part.page.innerText('#list');
  ok('with some numbers in, it counts the rest', foot.includes(`Splash numbers are from Friday and don't update here. ${week.games.length - 2} games have no Splash number yet`), foot.slice(-300));
  await part.go('best');
  ok('and only those can be an edge', !(await part.page.innerText('#list')).includes('CAR 0.5'), await part.page.innerText('#list'));

  // The number you set is the one you're graded on, not the market's.
  const set = await open(browser, { now: OVER, view: 'review', files: all, save: { ...entry('CAR', 2, '', -3), ...final('CAR', 23, 20) } });
  const graded = (await set.page.innerText('#list')).replace(/\s+/g, ' ');
  ok('a pick is graded at the number you set', /push/i.test(graded), graded.slice(0, 400));

  // The first Week 17 page saved the lines you typed under the same name a week's picks use. They aren't picks.
  const early = await open(browser, { now: THURSDAY, view: 'card', save: { ['l:' + id('CAR')]: 2.5, ...entry('SF', 1) } });
  const kept = await early.text();
  ok('lines typed into the early page do no harm', /49ers/.test(kept) && !/Panthers/.test(kept) && !early.errors.length, [kept, early.errors]);
  ok('and are left as they were', (await early.saved())['l:' + id('CAR')] === 2.5);
  await browser.close();
  process.exitCode = failed ? 1 : 0;
})();
