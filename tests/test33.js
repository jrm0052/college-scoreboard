// Arena corner strips (768x48 / 800x48) first, then the other sizes. Rank slot is per game: a game with neither team ranked puts its names right next to the logos
// (before, an empty rank slot pushed them toward the middle whenever another game on the page was ranked).
// A game with one ranked team keeps the slot on both rows so its two names still line up.
const { chromium } = require('playwright');
const fs = require('fs');
const HTML = fs.readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
const css = HTML.match(/<style[^>]*>([\s\S]*?)<\/style>/)[1];
const js = HTML.slice(HTML.indexOf('<script>') + 8, HTML.lastIndexOf('</script>'));
const mod = { exports: {} };
new Function('module', 'require', 'var PLAYS = {};' + js.replace('const PLAYS = {};', 'PLAYS = PLAYS;'))(mod, require);
const { norm, buildPages, boardHTML, DEFAULT_BOARD, fitNames } = mod.exports;
const T = (id, short, abbr, rank, score) => ({ score, curatedRank: { current: rank || 99 }, records: [{ type: 'total', summary: '5-2' }], team: { id, shortDisplayName: short, abbreviation: abbr, location: short, color: '333333', logo: '' } });
const ev = (id, away, home) => { away.homeAway = 'away'; home.homeAway = 'home'; return { id, date: new Date(Date.now() - 3600e3).toISOString(), competitions: [{ status: { period: 3, type: { state: 'in', name: 'STATUS_IN_PROGRESS', shortDetail: '8:01 - 3rd' } }, competitors: [home, away], broadcasts: [{ names: ['ESPN'] }] }] }; };
const games = [
  ev('61', T('2', 'Auburn', 'AUB', 18, '24'), T('333', 'Alabama', 'ALA', 4, '20')),
  ev('62', T('344', 'Mississippi St', 'MSST', null, '13'), T('197', 'Oklahoma St', 'OKST', null, '17')),
  ev('63', T('99', 'LSU', 'LSU', null, '3'), T('245', 'Texas A&M', 'TA&M', 7, '10')),
  ev('64', T('2633', 'Tennessee', 'TENN', null, '7'), T('238', 'Vanderbilt', 'VAN', null, '0')),
].map(e => norm(e, 'cfb'));
const ok = (c, msg) => console.log((c ? 'PASS ' : 'FAIL ') + msg);
(async () => {
  const br = await chromium.launch(), errs = [];
  for (const [w, h, per, ranks] of [[768, 48, 4, true], [800, 48, 4, true], [768, 48, 2, true], [1920, 1080, 4, true], [3840, 144, 4, true], [1920, 1080, 4, false]]) {
    const b = Object.assign({}, DEFAULT_BOARD, { w, h, perPage: per, header: false, logos: true, ranks, records: false, tv: true, names: 'auto' });
    const pg = await br.newPage({ viewport: { width: w, height: h } }); pg.on('pageerror', e => errs.push(e.message));
    await pg.route('**/*', r => r.abort());
    await pg.setContent('<script>window.__sbLogo = () => {}; window.startScroll = () => {};</script><style>' + css + '</style><body style="margin:0">' + boardHTML(buildPages(games, b), 0, b, { bumped: () => 0, pageStart: 0, enter: false }) + '</body>');
    await pg.evaluate('(' + String(fitNames) + ')(document)'); await pg.waitForTimeout(150);
    const r = await pg.evaluate(() => [...document.querySelectorAll('.g')].map(g => [...g.querySelectorAll('.row')].map(row => ({ rk: !!row.querySelector('.rk'), gap: row.querySelector('.nm').getBoundingClientRect().left - row.firstElementChild.getBoundingClientRect().right, u: parseFloat(getComputedStyle(g).fontSize) }))));
    const tag = w + 'x' + h + (ranks ? '' : ' (ranks off)');
    const [both, none, one, none2] = r.length >= 4 ? r : [r[0], r[1], null, null];
    if (ranks) {
      ok(both.every(x => x.rk) && (!one || one.every(x => x.rk)), tag + ': games with a ranked team keep the rank slot on both rows');
      if (one) ok(Math.abs(one[0].gap - one[1].gap) < 1, tag + ': ranked + unranked game: both names still line up');
    }
    ok([...none, ...(none2 || [])].every(x => !x.rk), tag + ': games with neither team ranked have no rank slot');
    ok([...none, ...(none2 || [])].every(x => x.gap <= x.u * 0.7), tag + ': unranked games put names next to the logos (gaps ' + [...none, ...(none2 || [])].map(x => x.gap.toFixed(0)).join('/') + 'px)');
    await pg.close();
  }
  console.log('errors:', JSON.stringify(errs));
  await br.close();
})();
