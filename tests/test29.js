// DAK players with an older built-in browser ignore CSS `inset`. The screen page used it to size itself, so it measured 0x0,
// the board was scaled to nothing and the screen went black while still checking in. Imitates that browser by switching `inset` off.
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
  // old = an older browser: every `inset` rule is dropped, as it would ignore them
  const mk = async (vw, name, old) => { const ctx = await br.newContext({ viewport: vw }); await ctx.route('**/*', async r => { const u = r.request().url(), JS = o => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
    if (u.startsWith('http://site.test/')) return r.fulfill({ contentType: 'text/html', body: old ? HTML.replace(/inset:[^;}"]*;?/g, '') : HTML });
    if (u.includes('supabase.co')) return supa(r);
    if (u.includes('/rankings')) return JS({ rankings: [] });
    if (u.includes('/standings')) return JS({ standings: { entries: [] } });
    if (u.includes('site.api.espn.com')) return JS(u.includes('mens-college-basketball') ? mbb : u.includes('football') ? cfb : { events: [] });
    if (u.includes('espncdn')) return r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" fill="#556"/></svg>' });
    return r.abort(); });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(name + ': ' + e.message)); p.on('dialog', d => d.accept()); return p; };
  const ok = (c, msg) => console.log((c ? 'PASS ' : 'FAIL ') + msg);
  const reveal = p => p.evaluate(() => { document.querySelectorAll('details').forEach(d => d.open = true); });
  const A = await mk({ width: 1600, height: 1000 }, 'A');
  await A.goto('http://site.test/college-scoreboard/'); await A.waitForTimeout(1200); await reveal(A);
  await A.click('#venueTabs [data-vn="basketball"]'); await A.waitForTimeout(600);
  await A.click('#addAll'); await A.waitForTimeout(1200);
  const setSize = async (o, w, h) => { await A.click('.ob[data-o="' + o + '"] [data-x="set"]'); await reveal(A); await A.fill('#sW', String(w)); await A.fill('#sH', String(h)); await A.dispatchEvent('#sH', 'change'); await A.waitForTimeout(400); };
  await setSize(1, 768, 48); await setSize(2, 800, 48);
  await A.click('.ob[data-o="0"] [data-x="link"]');
  const code = (await A.inputValue('#linksList input[data-vn="basketball"][data-out="0"]')).split('?')[1].split('/')[0];
  await A.waitForTimeout(2500);
  for (const [n, w] of [[21, 768], [22, 800]]) {
    const P = await mk({ width: w, height: 48 }, 'corner ' + n, true);
    await P.goto('http://site.test/college-scoreboard/?' + code + '/' + n); await P.waitForTimeout(5000);
    const r = await P.evaluate(() => { const hd = document.querySelector('#outHolder'), q = hd.getBoundingClientRect(); return { t: hd.style.transform, w: Math.round(q.width), h: Math.round(q.height), cards: document.querySelectorAll('.board .g').length }; });
    ok(/scale\(1\)/.test(r.t) && r.w === w && r.h === 48 && r.cards > 0, 'corner /' + n + ' on an older browser fills ' + w + 'x48: ' + JSON.stringify(r));
    const png = await P.screenshot({ path: OUT + '/t29_corner' + n + '.png' });
    const lit = await P.evaluate(async b64 => { const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 60) n++; return n / (d.length / 4); }, png.toString('base64'));
    ok(lit > 0.5, 'corner /' + n + ' is not black: ' + Math.round(lit * 100) + '% of pixels lit');
  }
  await A.waitForTimeout(11000);
  const ck = Object.values(outputs).filter(o => o.out === 21)[0];
  ok(ck && ck.info.sc === 1 && /Chrome|HeadlessChrome/.test(ck.info.ua), 'check-in reports browser and drawn scale: ' + JSON.stringify(ck && { ua: ck.info.ua, sc: ck.info.sc }));
  await A.click('#viewTabs [data-v="admin"]'); await A.waitForTimeout(500);
  const row = await A.$$eval('#screenList tbody tr', l => l.map(r => r.innerText.replace(/\s+/g, ' ')).join(' / '));
  ok(/Chrome/.test(row) && !/Drawing nothing/.test(row), 'screen list shows the browser, no blank-screen warning: ' + row.slice(0, 200));
  console.log('errors:', JSON.stringify(errs));
  await br.close();
})();
