import assert from 'node:assert/strict';
import * as JP from '../js/games/jaipur.js';
import * as SP from '../js/games/splendor.js';
import { play } from './bots.js';

assert.equal(Object.keys(SP.CARDS).length, 90);
assert.equal([1, 2, 3].map((l) => Object.values(SP.CARDS).filter((c) => c.lvl === l).length).join(), '40,30,20');
for (const g of SP.GEMS) assert.equal(Object.values(SP.CARDS).filter((c) => c.bonus === g).length, 18);

const jpPick = (s, rng) => {
  if (s.phase === 'roundEnd') return [[s.players[0], { type: 'next' }]];
  const u = s.players[s.turn], hand = s.hands[u], out = [];
  s.market.forEach((k, i) => { if (k !== 'K' && hand.length < 7) out.push([u, { type: 'take', i }]); });
  if (s.market.includes('K')) out.push([u, { type: 'camels' }]);
  for (const g of new Set(hand)) { const n = hand.filter((x) => x === g).length; if (n >= (JP.GOODS[g].precious ? 2 : 1)) out.push([u, { type: 'sell', good: g, n }], [u, { type: 'sell', good: g, n }]); }
  const goods = s.market.map((k, i) => [k, i]).filter(([k]) => k !== 'K');
  if (goods.length >= 2 && s.herds[u] >= 2) out.push([u, { type: 'swap', take: [goods[0][1], goods[1][1]], camels: 2, give: [] }]);
  return out;
};
const spPick = (s, rng) => {
  const u = s.players[s.turn], P = s.p[u], out = [];
  if (s.phase === 'return') {
    const extra = Object.values(P.gems).reduce((a, b) => a + b, 0) - 10;
    const g = {}; let k = extra;
    for (const c of ['w', 'u', 'g', 'r', 'k', 'o']) { const t = Math.min(k, P.gems[c]); if (t) { g[c] = t; k -= t; } }
    return [[u, { type: 'return', gems: g }]];
  }
  for (const l of [1, 2, 3]) s.board[l].forEach((id, i) => { if (id && SP.payment(s, u, id)) for (let r = 0; r < 4; r++) out.push([u, { type: 'buy', lvl: l, i }]); });
  for (const id of P.reserved) if (SP.payment(s, u, id)) out.push([u, { type: 'buy', reserved: id }], [u, { type: 'buy', reserved: id }]);
  const avail = SP.GEMS.filter((k) => s.bank[k] > 0);
  if (avail.length) { const pick = {}; avail.slice(0, 3).forEach((k) => { pick[k] = 1; }); out.push([u, { type: 'take', gems: pick }]); const sh = avail.sort(() => rng() - 0.5); const p2 = {}; sh.slice(0, 3).forEach((k) => { p2[k] = 1; }); out.push([u, { type: 'take', gems: p2 }]); }
  const two = SP.GEMS.find((k) => s.bank[k] >= 4); if (two) out.push([u, { type: 'take', gems: { [two]: 2 } }]);
  if (P.reserved.length < 3) out.push([u, { type: 'reserve', lvl: 1 + Math.floor(rng() * 3), i: Math.floor(rng() * 4) }]);
  if (!out.length) out.push([u, { type: 'reserve', lvl: 1, deck: true }]);
  return out;
};
for (let seed = 1; seed <= 25; seed++) {
  const j = play(JP, { players: ['a', 'b'], opts: { rounds: '3' }, seed, pick: jpPick,
    check: (s) => { if (s.phase === 'play') assert.equal(s.market.length + s.deck.length + s.hands.a.length + s.hands.b.length + s.herds.a + s.herds.b + 0 <= 55, true); } });
  assert.ok(JP.result(j.s).winners[0]);
  const n = 2 + (seed % 3);
  const g = play(SP, { players: Array.from({ length: n }, (_, i) => 'p' + i), seed, pick: spPick, maxSteps: 4000,
    check: (s) => {
      for (const k of ['w', 'u', 'g', 'r', 'k', 'o']) {
        const tot = s.bank[k] + s.players.reduce((t, u) => t + s.p[u].gems[k], 0);
        assert.equal(tot, k === 'o' ? 5 : n === 2 ? 4 : n === 3 ? 5 : 7);
      }
    } });
  const res = SP.result(g.s);
  assert.ok(res.winners.length >= 1 && Math.max(...Object.values(res.scores)) >= 15);
}
console.log('jaipur + splendor ok');
