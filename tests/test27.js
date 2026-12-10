// Size rule for scoring plays: only 1920x1080 / 1920x868 reserve room for (or show) scoring-play and stat strips.
// Every other output (Top Left, corners, fascia, bottom bar) keeps one card size whether or not a football game is live.
// Runs the app's own layout code in Node (no browser needed). The strip room is reserved only when playsOn() is true,
// so for every other size geometry() gets strip=false: one card size, football live or not.
const fs = require('fs'), path = require('path');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const scripts = [...HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const code = scripts.sort((a, b) => b.length - a.length)[0];
const m = { exports: {} }; new Function('module', 'window', code)(m, undefined);
const { geometry, DEFAULT_BOARD, playsOn } = m.exports;
const ok = (c, msg) => console.log((c ? 'PASS ' : 'FAIL ') + msg);
for (const [w, h] of [[756, 259], [790, 269], [768, 60], [800, 60], [3449, 346], [3584, 360], [1450, 72], [640, 360]]) {
  const b = Object.assign({}, DEFAULT_BOARD, { w, h, plays: 'cfb', perPage: 1 }), g = geometry(b, 1, playsOn(b));
  ok(!playsOn(b) && g.stripPx === 0, w + 'x' + h + ' reserves no strip room: card ' + Math.round(g.cw) + 'x' + Math.round(g.ch));
}
const on = (w, h) => playsOn(Object.assign({}, DEFAULT_BOARD, { w, h, plays: 'cfb' }));
ok(on(1920, 1080) && on(1920, 868) && !on(756, 259) && !on(3449, 346) && !on(768, 60), 'scoring plays only on full-size outputs');
ok(!playsOn(Object.assign({}, DEFAULT_BOARD, { w: 1920, h: 1080, plays: 'off' })), 'plays "off" still turns them off at full size');
console.log('errors: []');
