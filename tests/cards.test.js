import assert from 'node:assert/strict';
import * as BL from '../js/games/bluff.js';
import * as GF from '../js/games/gofish.js';
import * as NN from '../js/games/ninetynine.js';
import { RANKS } from '../js/util.js';
import { play } from './bots.js';

const P = (n) => Array.from({ length: n }, (_, i) => 'p' + i);
const blPick = (s, rng) => {
  const cur = s.players[s.turn], out = [];
  if (s.last && rng() < 0.25) out.push([s.players.find((u) => u !== s.last.u), { type: 'call' }]);
  const hand = s.hands[cur];
  const k = Math.min(hand.length, 1 + Math.floor(rng() * 3));
  if (k) out.push([cur, { type: 'play', cards: hand.slice(0, k), rank: s.rank ? undefined : RANKS[Math.floor(rng() * 13)] }]);
  if (s.rank && s.last) out.push([cur, { type: 'pass' }]);
  return out;
};
const gfPick = (s, rng) => {
  const cur = s.players[s.turn];
  const ranks = [...new Set(s.hands[cur].map((c) => c[0]))];
  const targets = s.players.filter((u) => u !== cur && s.hands[u].length);
  return ranks.flatMap((r) => targets.map((t) => [cur, { type: 'ask', target: t, rank: r }]));
};
const nnPick = (s) => { const cur = s.players[s.turn]; return NN.playable(s, cur).map((c) => [cur, { type: 'play', card: c }]); };
for (let seed = 1; seed <= 30; seed++) {
  const n = 2 + (seed % 7);
  const b = play(BL, { players: P(n), seed, pick: blPick, check: (s) => {
    const tot = Object.values(s.hands).reduce((a, h) => a + h.length, 0) + s.pile.reduce((a, p) => a + p.cards.length, 0) + s.burned;
    assert.equal(tot, s.copies * 52);
  } });
  assert.ok(BL.result(b.s).winners[0]);
  const g = play(GF, { players: P(2 + (seed % 5)), seed, pick: gfPick, check: (s) => {
    const tot = Object.values(s.hands).reduce((a, h) => a + h.length, 0) + s.pond.length + Object.values(s.books).reduce((a, bk) => a + bk.length * 4, 0);
    assert.equal(tot, 52);
  } });
  assert.equal(Object.values(g.s.books).reduce((a, bk) => a + bk.length, 0), 13);
  const z = play(NN, { players: P(2 + (seed % 7)), opts: { lives: '3', twists: seed % 2 === 0 }, seed, pick: nnPick, check: (s) => assert.ok(s.total <= 99) });
  assert.ok(NN.result(z.s).winners.length === 1);
}
assert.deepEqual(NN.effect('KS', 40, true), { total: 99, label: '→ 99' });
assert.equal(NN.effect('TS', 5, true).total, 0);
assert.equal(NN.effect('TS', 5, false).total, 15);
assert.equal(NN.effect('QS', 5, true).total, 15);
assert.equal(NN.effect('4H', 50, true).reverse, true);
console.log('bluff, go fish, 99 ok');
