import assert from 'node:assert/strict';
import * as U from '../js/games/uno.js';
import { play } from './bots.js';

assert.equal(U.makeUnoDeck('classic').length, 108);
assert.equal(U.makeUnoDeck('nomercy').length, 168);
// UNO Flip: 112 double-sided cards
const fd = U.makeUnoDeck('flip');
assert.equal(fd.length, 112);
const lights = fd.map((c) => c.split('.')[0].split('~')[0]), darks = fd.map((c) => c.split('.')[0].split('~')[1]);
assert.equal(lights.filter((x) => /^[RYGB][1-9]$/.test(x)).length, 72);
assert.equal(lights.filter((x) => /^[RYGB]F$/.test(x)).length, 8);
assert.equal(lights.filter((x) => x === 'WW2').length, 4);
assert.equal(darks.filter((x) => /^[PTOV][1-9]$/.test(x)).length, 72);
assert.equal(darks.filter((x) => /^[PTOV]D5$/.test(x)).length, 8);
assert.equal(darks.filter((x) => /^[PTOV]E$/.test(x)).length, 8);
assert.equal(darks.filter((x) => x === 'XC').length, 4);
// Liar's UNO: 112 cards, more than half are Liar's cards
const ld = U.makeUnoDeck('liars');
assert.equal(ld.length, 112);
assert.equal(ld.filter((c) => c.split('.')[0].endsWith('*')).length, 66);
assert.equal(ld.filter((c) => c.startsWith('WWL.')).length, 6);

const total = (s) => s.draw.length + s.discard.length + Object.values(s.hands).reduce((a, h) => a + h.length, 0) + (s.wlc ? Object.entries(s.wlc.placed).filter(([u]) => !s.wlc.back[u]).length : 0);
const pick = (s, rng, now) => {
  const out = [];
  const acts = U.toAct(s);
  if (s.claim) {
    for (const u of acts) out.push([u, { type: rng() < 0.15 ? 'challenge' : 'accept' }]);
    return out;
  }
  if (s.wlc) {
    if (s.wlc.stage === 'place') { for (const u of acts) { const h = s.hands[u]; out.push([u, { type: 'place', card: h[Math.floor(rng() * h.length)] }]); } return out; }
    const left = Object.keys(s.wlc.placed).filter((u) => !s.wlc.seen[u]);
    if (left.length && rng() < 0.7) out.push([s.wlc.by, { type: 'reveal', u: left[0] }]); else out.push([s.wlc.by, { type: 'wlcdone' }]);
    return out;
  }
  const cur = acts[0];
  if (s.vulnerable && rng() < 0.3) out.push([s.players.find((u) => u !== s.vulnerable && !s.out[u]), { type: 'catch' }]);
  if (s.roulette != null) return [[cur, { type: 'roulette', color: 'RYGB'[Math.floor(rng() * 4)] }]];
  const hand = s.hands[cur];
  if (hand.length <= 2 && rng() < 0.5) out.push([cur, { type: 'uno' }]);
  const cols = s.mode === 'flip' && s.side === 'D' ? 'PTOV' : 'RYGB';
  for (const c of hand) {
    if (s.drew && c !== s.drew) continue;
    const f = U.face(s, c);
    const target = s.players.find((u) => u !== cur && !s.out[u]);
    if (U.isLiar(s, c)) {
      const opts = U.claimOptions(s);
      const truth = opts.find((o) => o.col === f.col && o.t === f.t);
      if (!truth && rng() < 0.6) continue; // mostly honest bots
      const cl = truth && rng() < 0.9 ? truth : opts[Math.floor(rng() * opts.length)];
      out.push([cur, { type: 'play', card: c, claim: cl, color: 'RYGB'[Math.floor(rng() * 4)], target }]);
      continue;
    }
    if (!U.canPlay(s, c, hand)) continue;
    const a = { type: 'play', card: c, target };
    if (f.col === 'W' || f.col === 'X') a.color = cols[Math.floor(rng() * 4)];
    if (f.t === 'F') a.flipColor = (s.side === 'L' ? 'PTOV' : 'RYGB')[Math.floor(rng() * 4)];
    out.push([cur, a]);
  }
  if (s.drew) out.push([cur, { type: 'pass' }]);
  else if (!s.forced) out.push([cur, { type: 'draw' }]);
  return out;
};
let kos = 0, maxSteps = 0, flips = 0, claims = 0, caught = 0, wlcs = 0, shared = 0;
for (let seed = 1; seed <= 40; seed++) {
  for (const mode of ['classic', 'nomercy', 'flip', 'liars']) {
    const n = 2 + (seed % 5);
    const size = { nomercy: 168, classic: 108 }[mode] || 112;
    const r = play(U, { players: Array.from({ length: n }, (_, i) => 'p' + i), opts: { mode, stack: seed % 2 === 0 }, seed, pick, maxSteps: 60000, check: (s) => {
      assert.equal(total(s), size, `cards conserved (${mode})`);
      if (s.last?.flip) flips++;
      if (s.last?.t === 'claim') claims++;
      if (s.last?.t === 'challenge' && !s.last.truth) caught++;
      if (s.last?.wlc) wlcs++;
    } });
    kos += r.s.ko.length;
    maxSteps = Math.max(maxSteps, r.steps);
    const res = U.result(r.s);
    assert.ok(res.winners.length >= 1);
    if (res.winners.length > 1) shared++;
    if (mode === 'flip') assert.ok(['L', 'D'].includes(r.s.side));
  }
}
console.log({ flips, claims, caught, wlcs });
assert.ok(flips > 0 && claims > 0 && caught > 0 && wlcs > 0, 'all special cards get played');
// Wild Draw Two only with no card of the current colour
let f = U.setup(['a', 'b'], { mode: 'flip' });
f.hands.a = ['WW2~PT.900', 'R5~T5.901'];
f.color = 'R'; f.topId = { col: 'R', t: '3' }; f.turn = 0;
assert.equal(U.canPlay(f, 'WW2~PT.900', f.hands.a), false);
f.hands.a = ['WW2~PT.900', 'B5~T5.901'];
assert.equal(U.canPlay(f, 'WW2~PT.900', f.hands.a), true);
console.log('uno ok', { kos, maxSteps, flips, claims, caught, wlcs, shared });
