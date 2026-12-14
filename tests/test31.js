// Corner strips (768x48 / 800x48): game time and team ranks must stay big enough to read (before: rank ~6.6px, game time ~9px),
// the thin rule / network line / upset tag are dropped, long names still fit. Fascia (3840x144) keeps its old look.
const { chromium } = require('playwright');
const fs = require('fs');
const HTML = fs.readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
const css = HTML.match(/<style[^>]*>([\s\S]*?)<\/style>/)[1];
const js = HTML.slice(HTML.indexOf('<script>') + 8, HTML.lastIndexOf('</script>'));
const mod = { exports: {} };
new Function('module', 'require', 'var PLAYS = {};' + js.replace('const PLAYS = {};', 'PLAYS = PLAYS;'))(mod, require);
const { norm, buildPages, boardHTML, DEFAULT_BOARD, fitNames } = mod.exports;
const T = (id, short, abbr, rank, rec, score) => ({ score, curatedRank: { current: rank || 99 }, records: [{ type: 'total', summary: rec }], team: { id, shortDisplayName: short, abbreviation: abbr, location: short, color: '333333', logo: '' } });
const ev = (id, date, state, name, detail, away, home) => { away.homeAway = 'away'; home.homeAway = 'home'; return { id, date, competitions: [{ status: { period: 3, type: { state, name, shortDetail: detail } }, competitors: [home, away], broadcasts: [{ names: ['ESPN'] }] }] }; };
const iso = h => new Date(Date.now() + h * 3600e3).toISOString();
const games = [
  ev('51', iso(-1), 'in', 'STATUS_IN_PROGRESS', '8:01 - 3rd', T('2', 'Auburn', 'AUB', 18, '5-2', '24'), T('333', 'Alabama', 'ALA', 4, '6-1', '20')),
  ev('52', iso(-1), 'in', 'STATUS_IN_PROGRESS', '1:05 - 4th', T('344', 'Mississippi State', 'MSST', null, '4-4', '13'), T('197', 'Oklahoma State', 'OKST', 22, '6-2', '17')),
  ev('53', iso(3), 'pre', 'STATUS_SCHEDULED', '', T('99', 'LSU', 'LSU', 9, '5-2', '0'), T('245', 'Texas A&M', 'TA&M', 7, '6-1', '0')),
  ev('55', iso(-3), 'post', 'STATUS_FINAL', 'Final/OT', T('2633', 'Tennessee', 'TENN', 11, '5-2', '27'), T('238', 'Vanderbilt', 'VAN', null, '4-3', '24')),
].map(e => norm(e, 'cfb'));
const ok = (c, msg) => console.log((c ? 'PASS ' : 'FAIL ') + msg);
(async () => {
  const br = await chromium.launch(), errs = [];
  const render = async (w, h, per) => {
    const b = Object.assign({}, DEFAULT_BOARD, { w, h, perPage: per, header: false, logos: true, ranks: true, records: false, tv: true, names: 'auto' });
    const pages = buildPages(games, b);
    const pg = await br.newPage({ viewport: { width: w, height: h * 2 } }); pg.on('pageerror', e => errs.push(e.message));
    await pg.setContent('<script>window.__sbLogo = () => {}; window.startScroll = () => {};</script><style>' + css + '</style><body style="margin:0">' + boardHTML(pages, 0, b, { bumped: () => 0, pageStart: 0, enter: false }) + '</body>');
    await pg.evaluate('(' + String(fitNames) + ')(document)');
    await pg.waitForTimeout(200);
    return pg;
  };
  for (const [w, per] of [[768, 4], [800, 4], [768, 2]]) {
    const pg = await render(w, 48, per);
    const r = await pg.evaluate(() => { const px = el => el ? parseFloat(getComputedStyle(el).fontSize) : 0, q = s => document.querySelector(s), vis = el => !el || getComputedStyle(el).display !== 'none';
      const clipped = [...document.querySelectorAll('.g .nm')].filter(n => n.scrollWidth > n.clientWidth + 1).length;
      return { rk: px(q('.g .rk')), p1: px(q('.g .st .p1')), nm: px(q('.g .nm')), p2: px(q('.g .st .p2')), rule: vis(q('.g .st .rule')), bl: vis(q('.g .st .bl')), upset: vis(q('.g .upset')), clipped, up: !!q('.g.upsetc'), tall: Math.max(...[...document.querySelectorAll('.g')].map(g => g.getBoundingClientRect().bottom)) }; });
    ok(r.rk >= 12, w + 'x48 /' + per + ': rank text ' + r.rk.toFixed(1) + 'px (was 6.6px)');
    ok(r.p1 >= 15 && r.p2 >= 15, w + 'x48 /' + per + ': game time ' + r.p1.toFixed(1) + 'px / ' + r.p2.toFixed(1) + 'px (was 9px)');
    ok(r.rk >= r.nm * 0.85, w + 'x48 /' + per + ': rank is close to team-name size (' + r.rk.toFixed(1) + ' vs ' + r.nm.toFixed(1) + ')');
    ok(!r.rule && !r.bl && !r.upset, w + 'x48 /' + per + ': rule, network line and upset tag are dropped');
    ok(r.up, w + 'x48 /' + per + ': an upset turns the time panel orange');
    ok(r.tall <= 48, w + 'x48 /' + per + ': everything stays inside the 48px strip (bottom at ' + r.tall.toFixed(1) + 'px)');
    ok(r.clipped === 0, w + 'x48 /' + per + ': no team name is cut off (long names shrink to fit)');
    await pg.close();
  }
  const f = await render(3840, 144, 4);
  const r = await f.evaluate(() => ({ rule: getComputedStyle(document.querySelector('.g .st .rule')).display, corner: !!document.querySelector('.g.corner') }));
  ok(r.rule !== 'none' && !r.corner, 'fascia 3840x144 keeps its old look (not treated as a corner)');
  console.log('errors:', JSON.stringify(errs));
  await br.close();
})();
