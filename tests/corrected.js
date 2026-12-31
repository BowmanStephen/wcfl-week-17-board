// A score corrected after its week is over: Season asks again, and keeps the saved score when the feed is down.
// Run: node tests/corrected.js
const { chromium } = require('playwright');
const { entry, final, id, open, week17 } = require('./open.js');

let failed = 0;
const ok = (name, right, got) => { if (!right) failed++; console.log(right ? 'ok  ' : 'FAIL', name, right ? '' : JSON.stringify(got)) };

(async () => {
  const browser = await chromium.launch(), save = { ...entry('CAR', 2), ...final('CAR', 27, 20) };
  for (const [name, feeds, record, score] of [['a corrected score changes the record', { scores: { CAR: [20, 27] } }, /You 0-1/, '20,27'], ['with the feed down the saved score stands', { down: true }, /You 1-0/, '27,20']]) {
    const b = await open(browser, { now: '2027-01-02T18:00:00Z', save, feeds, files: week17(), view: 'review' });
    await b.tap('[data-span=season]'); await b.page.waitForFunction(() => past || pastBad);
    const saved = (await b.saved())['final:' + id('CAR')];
    ok(name, record.test(await b.text('.ssn')) && String(saved) == score && !b.errors.length, [await b.text(), saved, b.errors]);
    await b.close();
  }
  await browser.close();
  process.exitCode = failed ? 1 : 0;
})();
