// Two devices sharing picks through the relay's own code, with the file held in memory.
// Run: node tests/sync.js
const { chromium } = require('playwright');
const { HOST, serve, go } = require('./serve.js');
const { Moments, entry, final, id } = require('./open.js');
const KEY = 'test-key-'.padEnd(43, 'x'), NOW = new Date('2026-12-25T05:00:00Z');
let failed = 0;
const ok = (name, right, got) => { if (!right) failed++; console.log(right ? 'ok  ' : 'FAIL', name, right ? '' : JSON.stringify(got)) };

(async () => {
  const { picks } = await import('../relay/lib/picks.js');
  const file = { text: null, n: 0, up: true, writes: 0, race: null };
  const api = picks({
    key: KEY,
    read: async () => file.text && { data: JSON.parse(file.text), etag: String(file.n) },
    write: async (text, etag) => { if (file.race) { file.race(); file.race = null } if ((etag ?? '0') != file.n) return null; file.text = text; file.writes++; return String(++file.n) },
  });
  const browser = await chromium.launch();
  async function device(save, now = NOW) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    await serve(context);
    await context.route('https://wcfl-kalshi-relay.vercel.app/api/picks', async route => {
      if (!file.up) return route.abort();
      const q = route.request(), r = await api[q.method()](new Request(q.url(), { method: q.method(), headers: q.headers(), body: q.postData() ?? undefined }));
      await route.fulfill({ status: r.status, headers: { ...Object.fromEntries(r.headers), 'access-control-allow-origin': '*' }, body: Buffer.from(await r.arrayBuffer()) });
    });
    if (save) await context.addInitScript(s => location.protocol == 'about:' || localStorage.getItem('wcfl-week-16') || localStorage.setItem('wcfl-week-16', s), JSON.stringify(save));
    const page = await context.newPage();
    page.on('pageerror', e => ok('no page error', false, e.message));
    await page.clock.install({ time: now });
    const open = async (hash = '') => { await page.goto('about:blank'); await page.goto(HOST + '/' + hash); await page.waitForSelector('#nav button') };
    return { page, open,
      state: want => page.waitForFunction(w => Sync.state == w, want),
      pass: async ms => { const was = await page.evaluate(() => Sync.at); await page.clock.runFor(ms); await page.waitForTimeout(150); return was },
      picks: () => page.evaluate(() => picked().map(g => P['pick:' + g.id]).sort().join()),
      tap: async t => { await go(page, 'all'); await page.click(`[data-s=${t}]`) } };
  }

  const phone = await device({ 'pick:401873144': 'CAR' }), laptop = await device();
  await phone.open();
  await go(phone.page, 'review');
  ok('a device with no link says its picks are only here', /only on this device/.test(await phone.page.innerText('#list')));
  await phone.pass(130e3);
  ok('and never calls the relay', file.writes == 0 && !file.text);

  await phone.open('#sync=' + KEY); await phone.state('on');
  ok('the private link shares the picks already here', /"CAR"/.test(file.text), file.text);
  ok('it leaves the address bar', await phone.page.evaluate(() => location.hash) == '', await phone.page.url());
  ok('and opens on a line that says it worked', /Shared between your devices, last synced/.test(await phone.page.innerText('#list')), await phone.page.innerText('#list'));

  await laptop.open();
  ok('with no picks and no link, My picks says how to get them', /open your private link here once/.test(await laptop.page.innerText('#list')), await laptop.page.innerText('#list'));
  await go(laptop.page, 'review'); await laptop.page.click('[data-span=season]');
  await laptop.page.waitForSelector('.ssn');
  const empty = await laptop.page.innerText('#list');
  ok('and Season says the picks are missing, not 0-0', /No picks here/.test(empty) && /open your private link here once/.test(empty) && !/You\s+0-0/.test(empty), empty);
  await laptop.open('#sync=' + KEY); await laptop.state('on');
  ok('the second device gets them', await laptop.picks() == 'CAR', await laptop.picks());
  await go(laptop.page, 'card');
  ok('and stops asking for the link', !/private link/.test(await laptop.page.innerText('#list')), await laptop.page.innerText('#list'));
  await laptop.tap('KC'); await laptop.pass(3500);
  await phone.pass(121e3);
  ok('a pick made there arrives here without a refresh', await phone.picks() == 'CAR,KC', await phone.picks());
  await phone.tap('CAR'); await phone.pass(3500); await laptop.pass(121e3);
  ok('so does removing one', await laptop.picks() == 'KC', await laptop.picks());

  file.up = false;
  await phone.tap('TEN'); await phone.pass(3500); await phone.state('down');
  await go(phone.page, 'review');
  ok('with the relay down it says so and keeps the pick', /Couldn't reach/.test(await phone.page.innerText('#list')) && await phone.picks() == 'KC,TEN');
  await laptop.tap('NYJ');
  file.up = true;
  await laptop.pass(3500); await phone.pass(121e3); await laptop.pass(121e3);
  ok('both catch up afterwards', await phone.picks() == 'KC,NYJ,TEN' && await laptop.picks() == 'KC,NYJ,TEN', [await phone.picks(), await laptop.picks()]);

  // The other device saves between this one's read and write.
  file.race = () => { const d = JSON.parse(file.text); d['16']['pick:401873140'] = 'PHI'; file.text = JSON.stringify(d); file.n++ };
  await phone.tap('ATL'); await phone.pass(3500);
  ok('a save that crosses another keeps both', /"ATL"/.test(file.text) && /"PHI"/.test(file.text), file.text);

  await phone.page.evaluate(() => { localStorage.setItem('wcfl-week-16', 'damaged') });
  await phone.open(); await phone.state('on');
  ok('a damaged save is restored, not shared', /ATL/.test(await phone.picks()) && /"ATL"/.test(file.text), [await phone.picks(), file.text]);
  const writes = file.writes;
  await phone.pass(10 * 60e3);
  ok('nothing changing means nothing written', file.writes == writes, [writes, file.writes]);

  const tab = await device();
  await tab.open();
  await tab.page.evaluate(k => { location.hash = 'sync=' + k }, KEY);
  await tab.page.waitForFunction(() => typeof Sync != 'undefined' && Sync.state == 'on', null, { timeout: 5000 }).catch(() => {});
  ok('the link works in a tab where the board is already open', /ATL/.test(await tab.picks()) && !await tab.page.evaluate(() => location.hash), await tab.picks());
  ok('and says so, as it does in a new tab', /Shared between your devices, last synced/.test(await tab.page.innerText('#list')), await tab.page.innerText('#list'));

  const other = await device();
  await other.open('#sync=' + 'w'.repeat(43)); await other.state('refused');
  ok('a wrong link says so', /link isn't right/.test(await other.page.innerText('#list')));

  // Answers in Review, on two devices that both have the page open. Each picks up what the other typed, on screen as well as in the save.
  file.text = null; file.n = 0;
  const over = { ...entry('KC', 1), ...final('KC', 20, 23) }, answer = 'answer:' + id('KC');
  const [first, second] = [await device(over, Moments.OVER), await device(over, Moments.OVER)], box = d => d.page.locator('#ans');
  const saved = d => d.page.evaluate(k => JSON.parse(localStorage.getItem('wcfl-week-16'))[k], answer), there = () => JSON.parse(file.text)['16'][answer];
  const cursor = d => box(d).evaluate(e => [document.activeElement == e, e.selectionStart, e.selectionEnd]);
  // Types on one, and lets it reach the other.
  const send = async (from, to, words) => { await box(from).fill(words); await from.pass(3500); await to.pass(121e3) };
  for (const d of [first, second]) { await d.open('#sync=' + KEY); await d.state('on'); await go(d.page, 'review') }

  await send(first, second, 'Mine, first');
  ok('an answer typed on one device shows on the other', await box(second).inputValue() == 'Mine, first', await box(second).inputValue());
  await send(second, first, 'Newer, from the laptop');
  ok('a newer answer shows in a box you had typed in', await box(first).inputValue() == 'Newer, from the laptop', await box(first).inputValue());
  // The box was never left, so this is also an answer landing while you're in it.
  ok('and leaves you in the box, at the end of the newer words', String(await cursor(first)) == 'true,22,22', await cursor(first));
  await first.page.keyboard.type('!'); await first.pass(3500);
  ok('your next key adds to the newer answer, not the old one', await saved(first) == 'Newer, from the laptop!' && there() == 'Newer, from the laptop!', [await saved(first), there()]);
  await second.pass(121e3);
  ok('and that goes back to the other device', await box(second).inputValue() == 'Newer, from the laptop!', await box(second).inputValue());

  await send(second, first, '');
  ok('an answer emptied on one device empties on the other', await box(first).inputValue() == '' && await saved(first) === undefined && there() === undefined, [await box(first).inputValue(), await saved(first), there()]);
  await box(first).focus(); await first.page.keyboard.type('New'); await first.pass(3500);
  ok('and the old words stay gone when you type again', await saved(first) == 'New' && there() == 'New', [await saved(first), there()]);

  // Nothing newer from the other device: a sync leaves your words and your place in them alone.
  await box(first).fill('The hook mattered'); await box(first).evaluate(e => e.setSelectionRange(4, 4));
  await first.pass(121e3); await first.page.keyboard.type('half ');
  ok('a sync with nothing newer leaves your place in the box', await saved(first) == 'The half hook mattered' && String(await cursor(first)) == 'true,9,9', [await saved(first), await cursor(first)]);

  await browser.close();
  console.log(failed ? failed + ' failed' : 'All right');
  process.exitCode = failed ? 1 : 0;
})();
