// Future games: within a week the day line shows the weekday (SAT); more than 7 days out it shows month/date (12/27) instead.
// Applies to the house-package status column, the plain status lines and the XPression/Daktronics data feed.
const { chromium } = require('playwright');
const fs = require('fs');
const HTML = fs.readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
const T = (id, short, abbr) => ({ score: '0', records: [{ type: 'total', summary: '5-2' }], team: { id, shortDisplayName: short, abbreviation: abbr, location: short, color: '333333', logo: 'https://a.espncdn.com/i/teamlogos/ncaa/500/' + id + '.png' } });
const ev = (id, days, a, h) => { a.homeAway = 'away'; h.homeAway = 'home'; return { id, date: new Date(Date.now() + days * 864e5).toISOString(), competitions: [{ status: { period: 0, type: { state: 'pre', name: 'STATUS_SCHEDULED', shortDetail: 'Sched' } }, competitors: [h, a], broadcasts: [{ names: ['ESPN'] }] }] }; };
const CFB = { events: [ev('81', 3, T('2', 'Auburn', 'AUB'), T('333', 'Alabama', 'ALA')), ev('82', 20, T('61', 'Georgia', 'UGA'), T('57', 'Florida', 'FLA'))] };
const base = { brand: 1, layout: 'auto', perPage: 2, hdMode: 'text', header: true, secs: 30, groupBySport: true };
const SAVED = { outputs: [Object.assign({}, base, { name: 'Main board', w: 1920, h: 1080 })] };
(async () => {
  const br = await chromium.launch(); const errs = [];
  const ctx = await br.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(s => { if (!localStorage.getItem('pd.seeded')) { localStorage.setItem('college-scoreboard.v1', s); localStorage.setItem('pd.seeded', '1'); } }, JSON.stringify(SAVED));
  await ctx.route('**/*', r => {
    const u = r.request().url(), JS = o => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
    if (u.startsWith('http://site.test/')) return r.fulfill({ contentType: 'text/html', body: HTML });
    if (u.includes('supabase.co')) return r.fulfill({ status: 404, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' });
    if (u.includes('/rankings')) return JS({ rankings: [] });
    if (u.includes('/standings')) return JS({ standings: { entries: [] } });
    if (u.includes('college-football/scoreboard')) return JS(CFB);
    if (u.includes('site.api.espn.com')) return JS({ events: [] });
    if (u.includes('espncdn')) return r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" fill="#556"/></svg>' });
    return r.abort();
  });
  const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
  const A = await ctx.newPage(); A.on('pageerror', e => errs.push(e.message));
  await A.goto('http://site.test/college-scoreboard/'); await A.waitForTimeout(1000);

  // the label rule itself, at noon Central on days 1-10 from today
  const L = await A.evaluate(() => { const t = __dayLabel.today(), o = {}; for (let n = 1; n <= 10; n++) { const d = new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate() + n, 18)); o[n] = __dayLabel.label(d); } return o; });
  const wk = /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat)$/, md = /^\d{1,2}\/\d{1,2}$/;
  ok([1, 2, 3, 4, 5, 6, 7].every(n => wk.test(L[n])), 'Games 1-7 days out show the weekday (' + [1, 7].map(n => L[n]).join(', ') + ')');
  ok([8, 9, 10].every(n => md.test(L[n])), 'Games 8+ days out show month/date (' + [8, 10].map(n => L[n]).join(', ') + ')');

  const skip = await A.$('#skipOn'); if (skip && await skip.isChecked()) await A.uncheck('#skipOn');
  await A.click('#sportSeg [data-s="cfb"]'); await A.waitForTimeout(500); await A.click('#addAll'); await A.waitForTimeout(1000);
  const txt = await A.evaluate(() => document.querySelector('.ob[data-o="0"] .stage .board').innerText.replace(/\s+/g, ' '));
  const exp = await A.evaluate(() => { const f = d => __dayLabel.label(new Date(Date.now() + d * 864e5)); return { near: f(3), far: f(20) }; });
  ok(md.test(exp.far) && txt.toUpperCase().includes(exp.far.toUpperCase()), 'Board shows month/date for the game 20 days out (' + exp.far + ')');
  ok(wk.test(exp.near) && txt.toUpperCase().includes(exp.near.toUpperCase()), 'Board still shows the weekday for the game 3 days out (' + exp.near + ')');

  // data feed and plain status lines
  const F = await A.evaluate(() => {
    const mk = d => ({ sport: 'cfb', state: 'pre', statusName: 'STATUS_SCHEDULED', date: new Date(Date.now() + d * 864e5).toISOString(), timeValid: true, tv: 'ESPN', sit: {}, away: {}, home: {} });
    return { far: __dayLabel.status(mk(20)).main, near: __dayLabel.status(mk(3)).main, feedFar: __dayLabel.feed(mk(20)).status2, feedNear: __dayLabel.feed(mk(3)).status2 };
  });
  ok(md.test(F.far), 'Plain status line for a game 20 days out is month/date (' + F.far + ')');
  ok(/^(SUN|MON|TUE|WED|THU|FRI|SAT), \d/.test(F.near), 'Plain status line for a game 3 days out keeps weekday + date (' + F.near + ')');
  ok(md.test(F.feedFar) && wk.test(F.feedNear), 'Data feed status2: ' + F.feedFar + ' (20 days out), ' + F.feedNear + ' (3 days out)');
  if (process.env.SHOT) await A.locator('.ob[data-o="0"] .stage .board').screenshot({ path: process.env.SHOT });
  console.log('errors:', JSON.stringify(errs));
  await br.close();
})();
