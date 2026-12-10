// League logos in the header, games with our players grouped together, football pass/rush/rec leaders
const { chromium } = require('playwright');
const fs = require('fs');
const OUT = process.argv[2] || require('os').tmpdir(), E = __dirname + '/fixtures/';
const HTML = fs.readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
const J = f => JSON.parse(fs.readFileSync(E + f, 'utf8'));
const today = new Date(); const iso = h => new Date(Date.now() + h * 3600e3).toISOString();
// NBA: Lakers-Blazers live in the 3rd, Celtics-Nets later tonight, others final
const nba = J('nba_sb.json');
nba.events.forEach(e => { e.date = iso(-2); });
const lal = nba.events.find(e => e.id === '401909880'); lal.date = iso(-1);
lal.competitions[0].status = { period: 3, type: { state: 'in', name: 'STATUS_IN_PROGRESS', shortDetail: '4:12 - 3rd' } };
const bos = nba.events.find(e => e.id === '401909877'); bos.date = iso(3);
bos.competitions[0].status = { period: 0, type: { state: 'pre', name: 'STATUS_SCHEDULED', shortDetail: '' } };
bos.competitions[0].competitors.forEach(c => c.score = '0');
// NFL: 49ers at Falcons live in the 3rd with the ball
const nfl = J('nfl_sb.json'); nfl.events.forEach(e => e.date = iso(-3));
const sf = nfl.events.find(e => e.id === '401873017'); sf.date = iso(-1);
sf.competitions[0].status = { period: 3, type: { state: 'in', name: 'STATUS_IN_PROGRESS', shortDetail: '5:12 - 3rd' } };
sf.competitions[0].situation = { possession: '25', shortDownDistanceText: '2nd & 7', downDistanceText: '2nd & 7 at ATL 35', possessionText: 'ATL 35' };
const P = (id, name, league, tid, abbr, tname, pos) => ({ id, displayName: name, league, isActive: true, jersey: '1', position: { abbreviation: pos }, teamRelationships: [{ core: { id: tid, abbreviation: abbr, displayName: tname } }] });
const PEOPLE = [P('4433136', 'Walker Kessler', 'nba', '13', 'LAL', 'Los Angeles Lakers', 'C'), P('4683021', 'Deni Avdija', 'nba', '22', 'POR', 'Portland Trail Blazers', 'F'),
  P('9990001', 'Test Celtic', 'nba', '2', 'BOS', 'Boston Celtics', 'G'), P('3138826', 'Fred Warner', 'nfl', '25', 'SF', 'San Francisco 49ers', 'LB'), P('4361741', 'Brock Purdy', 'nfl', '25', 'SF', 'San Francisco 49ers', 'QB')];
const TT = (id, short, abbr, rank, score) => ({ score, curatedRank: { current: rank || 99 }, records: [{ type: 'total', summary: '5-2' }], team: { id, shortDisplayName: short, abbreviation: abbr, location: short, color: '333333', logo: 'https://a.espncdn.com/i/teamlogos/ncaa/500/' + id + '.png' } });
const EV = (id, a, h) => { a.homeAway = 'away'; h.homeAway = 'home'; return { id, date: new Date(Date.now() - 3600e3).toISOString(), competitions: [{ status: { period: 3, type: { state: 'in', name: 'STATUS_IN_PROGRESS', shortDetail: '8:01 - 3rd' } }, competitors: [h, a], broadcasts: [{ names: ['ESPN'] }] }] }; };
const CFB = { events: [EV('71', TT('2', 'Auburn', 'AUB', 18, '24'), TT('333', 'Alabama', 'ALA', 4, '20')), EV('72', TT('61', 'Georgia', 'UGA', 2, '10'), TT('57', 'Florida', 'FLA', null, '7')), EV('73', TT('99', 'LSU', 'LSU', 9, '3'), TT('245', 'Texas A&M', 'TA&M', 7, '0'))] };
const seen = {};
const reveal = p => p.evaluate(() => { document.querySelectorAll('details').forEach(d => d.open = true); document.querySelectorAll('.sgrid[data-pane]').forEach(x => x.hidden = false); });
(async () => {
  const br = await chromium.launch(); const errs = [];
  const ctx = await br.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.route('**/*', r => {
    const u = r.request().url(), JS = o => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
    const k = u.replace(/\?.*/, '').split('/').slice(-3).join('/'); seen[k] = (seen[k] || 0) + 1;
    if (u.startsWith('http://site.test/')) return r.fulfill({ contentType: 'text/html', body: HTML });
    if (u.includes('supabase.co')) return r.fulfill({ status: 404, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' });
    if (u.includes('/common/v3/search')) { const q = decodeURIComponent(u.match(/query=([^&]+)/)[1]).toLowerCase(); return JS({ items: PEOPLE.filter(p => p.displayName.toLowerCase().includes(q)) }); }
    if (u.includes('/athletes/') && u.includes('/overview')) return JS(u.includes('/nfl/') ? J('nfl_ath.json') : J('nba_ath.json'));
    if (u.includes('nba/summary')) return JS(J('nba_sum.json'));
    if (u.includes('nfl/summary')) return JS(J('nfl_sum.json'));
    if (u.includes('nba/teams/13/roster')) return JS(J('nba_roster.json'));
    if (u.includes('nfl/teams/1/roster')) return JS(J('nfl_roster.json'));
    if (u.includes('nba/teams')) return JS({ sports: [{ leagues: [{ teams: [{ team: { id: '13', abbreviation: 'LAL', displayName: 'Los Angeles Lakers' } }] }] }] });
    if (u.includes('nfl/teams')) return JS({ sports: [{ leagues: [{ teams: [{ team: { id: '1', abbreviation: 'ATL', displayName: 'Atlanta Falcons' } }] }] }] });
    if (u.includes('basketball/nba/scoreboard')) return JS(nba);
    if (u.includes('football/nfl/scoreboard')) return JS(nfl);
    if (u.includes('college-football/scoreboard')) return JS(CFB);
    if (u.includes('/rankings')) return JS({ rankings: [] });
    if (u.includes('site.api.espn.com')) return JS({ events: [] });
    if (u.includes('espncdn')) { const id = (u.match(/\/(\w+)\.png/) || [0, '1'])[1]; return r.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" fill="hsl(${(id.length * 97 + id.charCodeAt(0) * 13) % 360},55%,55%)"/></svg>` }); }
    return r.abort();
  });
  const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
  const A = await ctx.newPage(); A.on('pageerror', e => errs.push(e.message));
  await A.goto('http://site.test/college-scoreboard/'); await A.waitForTimeout(900); await reveal(A);
  await A.click('#sportSeg [data-s="nfl"]'); await A.waitForTimeout(600); await A.click('#addAll'); await A.waitForTimeout(300);
  await A.click('#sportSeg [data-s="cfb"]').catch(() => {}); await A.waitForTimeout(300);
  await A.click('#ldAdd'); await A.waitForTimeout(500);
  await A.click('#ffAdd'); await A.waitForTimeout(1500);
  const key = await A.evaluate(() => Object.keys(window.__leaders.data)[0] || null);
  const lk = await A.$$eval('#rdList li[data-key]', l => l.map(x => x.dataset.key).filter(k => /^ld:|^ff:/.test(k)));
  ok(lk.length === 2, 'leaders + fantasy pages are in the rundown: ' + lk.join(' '));
  // fake 10 leader rows
  await A.evaluate(() => { const it = [...document.querySelectorAll('#rdList li[data-key^="ld:"]')][0].dataset.key.slice(3);
    window.__leaders.data[it] = {at: Date.now(), rows: Array.from({length: 10}, (_, i) => ({id: String(2 + i * 11), name: 'Player Number ' + (i + 1), abbr: 'T' + i, team: 'Team ' + i, value: 30 - i, text: (30 - i) + '.0', rank: i + 1}))}; });
  const sizes = {'1280x720': 'HD-ish', '1920x1080': 'full', '1920x120': 'ribbon'};
  for (const sz of ['1920x1080', '1280x720', '1920x120', '1080x1920']) {
    await A.selectOption('#sPreset', sz); await A.waitForTimeout(700);
    const pageInfo = await A.evaluate(() => { const L = window.__leaders, k = [...document.querySelectorAll('#rdList li[data-key^="ld:"]')][0].dataset.key.slice(3);
      const [w, h] = document.querySelector('#sPreset').value.split('x').map(Number); const host = document.createElement('div'); document.body.appendChild(host); host.style.cssText = 'position:fixed;left:0;top:0;width:' + w + 'px;height:' + h + 'px;overflow:hidden;z-index:99999';
      const draws = L.draw(k, w, h, host); draws.forEach(d => d()); const last = draws.length - 1; draws[0]();
      const sc = host.querySelector('[data-scroll]'), rows = host.querySelectorAll('.srow.ld').length;
      return {pages: draws.length, rows, scroll: sc ? sc.dataset.scroll : null, sd: sc ? sc.dataset.sd : null, anim: sc ? sc.getAnimations().length : 0, host: (window.__h = host) && 1}; });
    if (sz === '1920x1080') ok(pageInfo.scroll === null && pageInfo.rows <= 10, 'full 1920x1080 leaders unchanged (no scroll), pages ' + pageInfo.pages + ' rows ' + pageInfo.rows);
    else { ok(pageInfo.pages === 1 && pageInfo.rows === 10, sz + ' leaders: one page with all 10 rows (pages ' + pageInfo.pages + ', rows ' + pageInfo.rows + ')');
      ok(!!pageInfo.scroll && +pageInfo.sd > 0, sz + ' leaders scroll ' + pageInfo.scroll + ' for ' + pageInfo.sd + 's');
      ok(pageInfo.anim === 1, sz + ' scroll animation is running');
      const m = await A.evaluate(async () => { const el = window.__h.querySelector('[data-scroll]'); const t = el.dataset.scroll === 'x' ? 'left' : 'top'; const r0 = el.getBoundingClientRect()[t]; await new Promise(r => setTimeout(r, (parseFloat(el.dataset.sd) * 500))); return [r0, el.getBoundingClientRect()[t]]; });
      ok(m[1] < m[0] - 5, sz + ' list moved while on air (' + m.map(Math.round).join(' -> ') + ')');
      await A.screenshot({path: OUT + '/leaders-' + sz + '.png', clip: {x: 0, y: 0, width: Math.min(1600, +sz.split('x')[0]), height: Math.min(1000, +sz.split('x')[1])}}); }
    await A.evaluate(() => window.__h && window.__h.remove());
  }
  // fantasy page + league logo rule on a non-full size
  await A.selectOption('#sPreset', '1280x720'); await A.waitForTimeout(500);
  await A.check('#sLogos').catch(() => {});
  const ffInfo = await A.evaluate(async () => {
    const li = document.querySelector('#rdList li[data-key^="ff:"]'); const go = li && li.querySelector('[data-a="go"]'); if (go) go.click();
    await new Promise(r => setTimeout(r, 1200));
    const sc = [...document.querySelectorAll('.board [data-scroll]')].find(e => e.closest('.fant'));
    return {has: !!sc, axis: sc && sc.dataset.scroll, sd: sc && sc.dataset.sd, anim: sc ? sc.getAnimations().length : 0, rows: document.querySelectorAll('.board .fant .frow').length, hd: !!go};
  });
  console.log('ff', JSON.stringify(ffInfo));
  ok(ffInfo.has && ffInfo.axis === 'y' && ffInfo.anim === 1 && ffInfo.rows > 5, 'fantasy leaders scroll on 1280x720 (' + ffInfo.rows + ' rows, ' + ffInfo.sd + 's)');
  await A.screenshot({path: OUT + '/fantasy-1280x720.png', clip: {x: 0, y: 0, width: 1600, height: 1000}});
  // league logo rule: NFL header shows the logo only on 1920x1080 / 1920x868, text everywhere else
  await A.click('#setTabs [data-t="header"]'); await A.selectOption('#sHdMode', 'text'); await A.check('#sSportLabel');
  const nflGo = async () => A.evaluate(async () => { const li = [...document.querySelectorAll('#rdList li[data-key^="nfl:"]')][0]; const go = li && li.querySelector('[data-a="go"]'); if (go) go.click(); await new Promise(r => setTimeout(r, 900));
    const hd = document.querySelector('.board .hd .sp'); return hd ? {logo: !!hd.querySelector('img'), text: hd.textContent.trim()} : null; });
  for (const [sz, wantLogo] of [['1920x1080', true], ['1920x868', true], ['1280x720', false], ['1080x1920', false], ['3840x2160', false]]) {
    await A.click('#setTabs [data-t="size"]');
    if (sz === '1920x868') { await A.selectOption('#sPreset', 'custom'); await A.fill('#sW', '1920').catch(() => {}); await A.fill('#sH', '868').catch(() => {}); await A.waitForTimeout(500); }
    else await A.selectOption('#sPreset', sz);
    await A.waitForTimeout(600); const r = await nflGo();
    ok(r && r.logo === wantLogo, 'NFL header ' + sz + ': ' + (wantLogo ? 'league logo' : 'text "' + (r && r.text) + '"') + ' -> ' + JSON.stringify(r));
  }
  console.log('errors:', JSON.stringify(errs));
  await br.close();
})();
