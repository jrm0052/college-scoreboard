// Page lines in the header (the dots that show which page is on) are an on/off setting per output.
// Outputs saved before the setting existed start on at 1920x1080 / 1920x868 and off at any other size (e.g. the Top Ring, 688x236).
const { chromium } = require('playwright');
const fs = require('fs');
const HTML = fs.readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
const T = (id, short, abbr, score) => ({ score, records: [{ type: 'total', summary: '5-2' }], team: { id, shortDisplayName: short, abbreviation: abbr, location: short, color: '333333', logo: 'https://a.espncdn.com/i/teamlogos/ncaa/500/' + id + '.png' } });
const ev = (id, a, h) => { a.homeAway = 'away'; h.homeAway = 'home'; return { id, date: new Date(Date.now() - 3600e3).toISOString(), competitions: [{ status: { period: 3, type: { state: 'in', name: 'STATUS_IN_PROGRESS', shortDetail: '8:01 - 3rd' } }, competitors: [h, a], broadcasts: [{ names: ['ESPN'] }] }] }; };
const CFB = { events: [ev('71', T('8', 'Arkansas', 'ARK', '24'), T('333', 'Alabama', 'ALA', '20')), ev('72', T('61', 'Georgia', 'UGA', '10'), T('57', 'Florida', 'FLA', '7')),
  ev('73', T('99', 'LSU', 'LSU', '3'), T('245', 'Texas A&M', 'TA&M', '0')), ev('74', T('2633', 'Tennessee', 'TENN', '14'), T('142', 'Missouri', 'MIZ', '13'))] };
const base = { brand: 1, layout: 'auto', perPage: 1, hdMode: 'text', header: true, secs: 30, groupBySport: true };
const SAVED = { outputs: [Object.assign({}, base, { name: 'Main board', w: 1920, h: 1080 }), Object.assign({}, base, { name: 'Top Ring', w: 688, h: 236 })] };
const reveal = p => p.evaluate(() => { document.querySelectorAll('details').forEach(d => d.open = true); document.querySelectorAll('.sgrid[data-pane]').forEach(x => x.hidden = false); });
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
  await A.goto('http://site.test/college-scoreboard/'); await A.waitForTimeout(1000); await reveal(A);
  const skip = await A.$('#skipOn'); if (skip && await skip.isChecked()) await A.uncheck('#skipOn');
  await A.click('#sportSeg [data-s="cfb"]'); await A.waitForTimeout(500); await A.click('#addAll'); await A.waitForTimeout(800);
  const dots = o => A.evaluate(o => document.querySelectorAll('.ob[data-o="' + o + '"] .stage .board .dots i').length, o);
  const pick = async o => { await A.click('#outTabs [data-o="' + o + '"]'); await A.waitForTimeout(300); await reveal(A); };

  await pick(0);
  ok(await A.isChecked('#sPageDots'), 'Main board (1920x1080, saved before the setting): page lines start on');
  ok(await dots(0) === 4, 'Main board shows a page line for each of its 4 pages (' + await dots(0) + ')');
  await pick(1);
  ok(!(await A.isChecked('#sPageDots')), 'Top Ring (688x236, saved before the setting): page lines start off');
  ok(await dots(1) === 0, 'Top Ring shows no page lines (' + await dots(1) + ')');

  await A.check('#sPageDots'); await A.waitForTimeout(400);
  ok(await dots(1) === 4, 'Top Ring with page lines turned on shows them (' + await dots(1) + ')');
  await A.uncheck('#sPageDots'); await A.waitForTimeout(400);
  ok(await dots(1) === 0, 'Top Ring with page lines turned back off shows none');

  await pick(0); await A.uncheck('#sPageDots'); await A.waitForTimeout(400);
  ok(await dots(0) === 0, 'Main board with page lines turned off shows none');
  const O = await ctx.newPage(); O.on('pageerror', e => errs.push('out: ' + e.message)); await O.setViewportSize({ width: 960, height: 540 });
  await O.goto('http://site.test/college-scoreboard/#output'); await O.waitForTimeout(1500);
  ok(await O.evaluate(() => document.querySelectorAll('.board .dots i').length) === 0, 'Output window follows: no page lines while off');
  await A.check('#sPageDots'); await A.waitForTimeout(1500);
  ok(await O.evaluate(() => document.querySelectorAll('.board .dots i').length) === 4, 'Output window follows: page lines back when turned on');

  // the choice is saved and survives a reload
  await A.click('#outTabs [data-o="1"]'); await A.check('#sPageDots'); await A.waitForTimeout(800);
  await A.reload(); await A.waitForTimeout(1200); await reveal(A); await pick(1);
  ok(await A.isChecked('#sPageDots'), 'Top Ring page lines setting is still on after a reload');
  await pick(0);
  ok(await A.isChecked('#sPageDots'), 'Main board page lines setting is still on after a reload');
  console.log('errors:', JSON.stringify(errs));
  await br.close();
})();
