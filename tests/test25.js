// Separate screen links per venue: football keeps /1, /2 ... and basketball has its own /20, /21 ...
// Uses a small in-memory stand-in for the Supabase board functions.
const { chromium } = require('playwright');
const fs = require('fs'), crypto = require('crypto');
const OUT = process.argv[2] || require('os').tmpdir();
const HTML = fs.readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
const T = (id, short, abbr, rec, score) => ({ score, records: [{ type: 'total', summary: rec }], team: { id, shortDisplayName: short, abbreviation: abbr, location: short, color: '333333', logo: 'https://a.espncdn.com/i/teamlogos/ncaa/500/' + id + '.png' } });
const ev = (id, date, state, name, detail, away, home) => { away.homeAway = 'away'; home.homeAway = 'home'; return { id, date, competitions: [{ status: { period: 3, type: { state, name, shortDetail: detail } }, competitors: [home, away], broadcasts: [{ names: ['ESPN'] }] }] }; };
const iso = h => new Date(Date.now() + h * 3600e3).toISOString();
const cfb = { events: [ev('52', iso(-1), 'in', 'STATUS_IN_PROGRESS', '2:11 - 2nd', T('61', 'Georgia', 'UGA', '7-0', '10'), T('57', 'Florida', 'FLA', '3-4', '7')),
  ev('53', iso(3), 'pre', 'STATUS_SCHEDULED', '', T('99', 'LSU', 'LSU', '5-2', '0'), T('245', 'Texas A&M', 'TA&M', '6-1', '0'))] };
const mbb = JSON.parse(fs.readFileSync(__dirname + '/fixtures/mbb_sb.json', 'utf8'));

const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const boards = {}, keys = {}, outputs = {};
const fns = {
  scoreboard_publish2(b) {
    let r = boards[b.p_id];
    if (!r) { r = boards[b.p_id] = { id: b.p_id, ver: 0, logo_ver: 0, state: {}, logos: [], live: {}, feed: {}, ctl: {}, ctl_at: 0, updated_at: '' }; keys[b.p_id] = sha(b.p_key); }
    else if (keys[b.p_id] !== sha(b.p_key)) return { ok: false, reason: 'auth' };
    if (b.p_ctl && b.p_ctl.release != null) return { ok: true, ver: r.ver };
    if (b.p_live) r.live = b.p_live; if (b.p_state) { r.state = b.p_state; r.ver++; } if (b.p_logos) { r.logos = b.p_logos; r.logo_ver++; } if (b.p_feed) r.feed = b.p_feed;
    if (b.p_ctl) { r.ctl = b.p_ctl; r.ctl_at = Date.now(); } r.updated_at = new Date().toISOString() + Math.random();
    return { ok: true, ver: r.ver, logo_ver: r.logo_ver, require_auth: false };
  },
  scoreboard_checkin(b) { if (!boards[b.p_id]) return false; outputs[b.p_id + b.p_client + b.p_out] = { board_id: b.p_id, client: b.p_client, out: b.p_out, info: b.p_info, seen_at: new Date().toISOString() }; return true; },
  scoreboard_take_commands() { return []; },
  scoreboard_whoami() { return { require_auth: false, user: null, has_users: false }; },
};
async function supa(route) {
  const req = route.request(), u = new URL(req.url());
  const J = (o, st = 200) => route.fulfill({ status: st, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  const m = u.pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/);
  if (m) { const f = fns[m[1]]; if (!f) return J({ code: 'PGRST202', message: 'Could not find the function' }, 404); return J(f(JSON.parse(req.postData() || '{}'))); }
  if (u.pathname === '/rest/v1/scoreboard_boards') { const id = u.searchParams.get('id').replace('eq.', ''), cols = u.searchParams.get('select').split(','); const r = boards[id];
    return J(r ? [Object.fromEntries(cols.map(c => [c, c === 'ctl_at' ? new Date(r.ctl_at).toISOString() : r[c]]))] : []); }
  if (u.pathname === '/rest/v1/scoreboard_outputs') { const id = u.searchParams.get('board_id').replace('eq.', ''); return J(Object.values(outputs).filter(o => o.board_id === id && Date.now() - Date.parse(o.seen_at) < 40000)); }
  return J({}, 404);
}
(async () => {
  const br = await chromium.launch(); const errs = [];
  const mk = async (vw, name) => { const ctx = await br.newContext({ viewport: vw }); await ctx.route('**/*', async r => { const u = r.request().url(), JS = o => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
    if (u.startsWith('http://site.test/')) return r.fulfill({ contentType: 'text/html', body: HTML });
    if (u.includes('supabase.co')) return supa(r);
    if (u.includes('/rankings')) return JS({ rankings: [] });
    if (u.includes('/standings')) return JS({ standings: { entries: [] } });
    if (u.includes('site.api.espn.com')) return JS(u.includes('mens-college-basketball') ? mbb : u.includes('football') ? cfb : { events: [] });
    if (u.includes('espncdn')) return r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" fill="#556"/></svg>' });
    return r.abort(); });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(name + ': ' + e.message)); p.on('dialog', d => d.accept()); return p; };
  const ok = (c, msg) => console.log((c ? 'PASS ' : 'FAIL ') + msg);
  const text = p => p.evaluate(() => document.querySelector('#outRoot') ? document.querySelector('#outRoot').innerText.replace(/\s+/g, ' ') : '');
  const reveal = p => p.evaluate(() => { document.querySelectorAll('details').forEach(d => d.open = true); });

  // football on the dashboard
  const A = await mk({ width: 1600, height: 1000 }, 'A');
  await A.goto('http://site.test/college-scoreboard/'); await A.waitForTimeout(1200); await reveal(A);
  await A.click('#addAll'); await A.waitForTimeout(300);
  await A.click('.ob[data-o="0"] [data-x="link"]');
  const fb = await A.inputValue('#linksList input[data-vn="football"][data-out="0"]'), bb = await A.inputValue('#linksList input[data-vn="basketball"][data-out="0"]');
  const code = fb.split('?')[1].split('/')[0];
  ok(/\?[a-z0-9]{6}\/1$/.test(fb), 'football output 1 link keeps the old form: ' + fb);
  ok(bb === fb.replace(/\/1$/, '/20'), 'basketball output 1 link ends in 20: ' + bb);
  const all = await A.$$eval('#linksList input', l => l.map(i => i.value.split('/').pop()));
  ok(all.join(',') === '1,2,3,4,5,20,21,22,23,24', 'links list: ' + all.join(','));
  const heads = await A.$$eval('#linksList .vh', l => l.map(i => i.textContent));
  ok(/^Football/.test(heads[0]) && /^Basketball/.test(heads[1]), 'football listed first while it is on the dashboard: ' + heads.join(' | '));
  await A.waitForTimeout(2500);
  const D1 = await mk({ width: 1920, height: 1080 }, 'FB'); await D1.goto(fb); await D1.waitForTimeout(4500);
  ok(/Georgia|Florida/i.test(await text(D1)), 'football link shows football games');
  // basketball link before basketball has ever been set up: no games, no crash
  const D20 = await mk({ width: 1920, height: 1080 }, 'BB'); await D20.goto(bb); await D20.waitForTimeout(3500);
  ok(!/Georgia|Florida/i.test(await text(D20)), 'basketball link does not show the football rundown');

  // switch the dashboard to basketball and build its rundown
  await A.click('#venueTabs [data-vn="basketball"]'); await A.waitForTimeout(800);
  await A.click('#addAll'); await A.waitForTimeout(1500);
  ok(boards[code].state.prefs.venue === 'basketball' && boards[code].state.alt && boards[code].state.alt.venue === 'football' && boards[code].state.alt.rundown.length === 2, 'board carries the basketball setup plus the saved football rundown (alt ' + (boards[code].state.alt && boards[code].state.alt.rundown.length) + ' games)');
  const heads2 = await A.$$eval('#linksList .vh', l => l.map(i => i.textContent));
  await A.click('.ob[data-o="0"] [data-x="link"]');
  const heads3 = await A.$$eval('#linksList .vh', l => l.map(i => i.textContent));
  ok(/^Basketball/.test(heads3[0]), 'basketball listed first while it is on the dashboard: ' + heads3.join(' | '));
  ok(/\/20$/.test(await A.inputValue('#linksList input[data-vn="basketball"][data-out="0"]')) && /\/1$/.test(await A.inputValue('#linksList input[data-vn="football"][data-out="0"]')), 'links unchanged after the switch: football /1, basketball /20');
  await D20.waitForTimeout(4000); await D1.waitForTimeout(1000);
  ok(/Duke|Colorado|Marquette|UConn|Arizona|Carolina/i.test(await text(D20)), 'basketball link (20) now shows basketball games');
  ok(!/Georgia|Florida/i.test(await text(D20)), 'basketball link shows no football games');
  const D1b = await mk({ width: 1920, height: 1080 }, 'FB2'); await D1b.goto(fb); await D1b.waitForTimeout(5000);
  console.log('FB2 text:', (await text(D1b)).slice(0, 300));
  ok(/Georgia|Florida/i.test(await text(D1b)) && !/Duke|Marquette/i.test(await text(D1b)), 'football link (1) still shows football while the dashboard is on basketball');
  await A.waitForTimeout(11000);
  const seen = Object.values(outputs).filter(o => o.board_id === code).map(o => o.out).sort((a, b) => a - b);
  ok(seen.includes(1) && seen.includes(20), 'screens check in under their own numbers: ' + [...new Set(seen)].join(','));
  const rows = await A.$$eval('#screenList tbody tr', l => l.map(r => r.innerText.replace(/\s+/g, ' ')));
  ok(rows.some(r => /^20 · Basketball/.test(r)) && rows.some(r => /^1 · Football/.test(r)), 'dashboard screen list names both venues: ' + rows.join(' / '));
  await A.screenshot({ path: OUT + '/t25_dashboard.png' }); await D20.screenshot({ path: OUT + '/t25_bb20.png' });
  console.log('errors:', JSON.stringify(errs));
  await br.close();
})();
