// Output 5 "Our players": only today's games with tracked players (not from the rundown), with its own sponsor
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
    if (u.includes('/rankings')) return JS({ rankings: [] });
    if (u.includes('site.api.espn.com')) return JS({ events: [] });
    if (u.includes('espncdn')) { const id = (u.match(/\/(\w+)\.png/) || [0, '1'])[1]; return r.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" fill="hsl(${(id.length * 97 + id.charCodeAt(0) * 13) % 360},55%,55%)"/></svg>` }); }
    return r.abort();
  });
  const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
  const A = await ctx.newPage(); A.on('pageerror', e => errs.push(e.message)); await A.setViewportSize({ width: 1600, height: 1000 });
  await A.goto('http://site.test/college-scoreboard/'); await A.waitForTimeout(1000); await reveal(A);
  // rundown has only a Pistons game; our players are on the Lakers (NBA) and 49ers (NFL)
  await A.click('#sportSeg [data-s="nba"]'); await A.waitForTimeout(600); await A.click('#gameList .gl:has-text("Pistons")'); await A.waitForTimeout(300);
  for (const n of ['Walker Kessler', 'Fred Warner']) { await A.fill('#plQ', n); await A.click('#plFind'); await A.waitForTimeout(400); await A.click('#plResults .plr'); await A.waitForTimeout(300); }
  await A.evaluate(() => document.querySelector('[data-o="0"] [data-x="next"]') && 0); await A.waitForTimeout(23000);   // next refresh loads today's NBA/NFL scoreboards
  ok(await A.$$eval('.ob', l => l.length) === 5 && /Our players/.test(await A.textContent('.ob[data-o="4"] .obh')), 'Output 5 "Our players" exists');
  const O = await ctx.newPage(); O.on('pageerror', e => errs.push('out5: ' + e.message)); await O.setViewportSize({ width: 1920, height: 1080 });
  await O.goto('http://site.test/college-scoreboard/#output5'); await O.waitForTimeout(2500);
  const shown = () => O.$$eval('.board .g', l => l.map(g => [...g.querySelectorAll('.nm')].map(x => x.textContent).join('-')));
  await A.click('.ob[data-o="4"] [data-x="play"]');
  const s1 = await shown(), pl1 = !!(await O.$('.board .g .pl .ps'));
  await A.click('.ob[data-o="4"] [data-x="next"]'); await O.waitForTimeout(2000);
  const s2 = await shown(), all = s1.concat(s2).join(' | ');
  ok(s1.length === 1 && s2.length === 1 && /LAKERS/i.test(all) && /49ERS/i.test(all) && !/PISTONS/i.test(all), 'two pages: the Lakers game and the 49ers game, not the rundown\'s Pistons game: ' + all);
  ok(pl1, 'with our player\'s stat line');
  ok(/Page \d of 2/.test(await A.textContent('.ob[data-o="4"] .info')), 'NBA and NFL on separate pages');
  const o1 = await A.$$eval('.ob[data-o="0"] .stage .board .g', l => l.map(g => [...g.querySelectorAll('.nm')].map(x => x.textContent).join('-')));
  ok(o1.length === 1 && /PISTONS/i.test(o1[0]), 'Output 1 still shows the rundown: ' + o1);
  // its own sponsor
  await A.click('.ob[data-o="4"] [data-x="set"]'); await A.waitForTimeout(300);
  ok(await A.$eval('#sContent', e => e.value) === 'ours', 'Output 5 set to "Only games with our players"');
  await A.click('#setTabs [data-t="header"]'); await A.selectOption('#sHdMode', 'text'); await A.fill('#sTitle', 'Tigers in the Pros'); await A.press('#sTitle', 'Tab');
  await A.waitForTimeout(1500);
  ok(/Tigers in the Pros/.test(await O.textContent('.board .hd')), 'Output 5 header: ' + await O.textContent('.board .hd'));
  ok(!(await A.$('.ob[data-o="0"] .stage .board .hd')) || !/Tigers|Test Co/.test(await A.textContent('.ob[data-o="0"] .stage .board')), 'Output 1 keeps its own header / sponsor');
  await O.screenshot({ path: OUT + '/t24_out5.png' });
  // no tracked players -> empty message
  await A.evaluate(() => { document.querySelectorAll('#plList .plrow [data-a="rm"], #plList .plrow .rm, #plList .plrow button[title*="Stop"]').forEach(b => b.click()); });
  console.log('errors:', errs); await br.close();
})();
