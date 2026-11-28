import assert from 'node:assert/strict';
import * as RM from '../js/games/rummy.js';
import { play } from './bots.js';
import { seeded, shuffle, makeDeck } from '../js/util.js';

// Valid show: pure seq 3-4-5♠, seq with joker 7-8-?♥, set of Ks, set with wild (wild = 9)
let a = RM.analyze(['3S', '4S', '5S', '7H', '8H', 'XJ.1', 'KS', 'KH', 'KD', 'QC', 'QD', '9C', 'AH'], '9');
assert.equal(a.valid, false); // AH left over
a = RM.analyze(['3S', '4S', '5S', '7H', '8H', 'XJ.1', 'KS', 'KH', 'KD', 'QC', 'QD', '9C', 'QS'], '9');
assert.equal(a.valid, true, JSON.stringify(a));
// Ace-high and ace-low sequences
assert.equal(RM.analyze(['QS', 'KS', 'AS', 'AH', '2H', '3H', '5D', '5C', '5S', '9D', '9C', '9H', '9S'], '7').valid, true);
// No pure sequence → all cards count (capped at 80)
a = RM.analyze(['3S', '4S', 'XJ.1', '7H', '8H', 'XJ.2', 'KS', 'KH', 'KD', 'QC', 'QD', 'QH', '2C'], '6');
assert.equal(a.valid, false);
assert.equal(a.points, 80);
// Pure + another sequence, deadwood counted
a = RM.analyze(['3S', '4S', '5S', '7H', '8H', '9H', 'KC', '2D', '4C', '6D', '8C', 'TD', 'QS'], 'J');
assert.equal(a.points, 10 + 2 + 4 + 6 + 8 + 10 + 10);
assert.equal(RM.classify(['3S', '4S', '5S'], '9').label, 'Pure sequence');
assert.equal(RM.classify(['3S', 'XJ.1', '5S'], '9').label, 'Sequence');
// Speed on random hands
const rng = seeded(7);
let t0 = Date.now(), worst = 0;
for (let i = 0; i < 300; i++) {
  const d = shuffle(makeDeck({ copies: 2, jokers: 2 }), rng);
  const t = Date.now();
  RM.analyze(d.slice(0, 13), 'A23456789TJQK'[i % 13]);
  worst = Math.max(worst, Date.now() - t);
}
console.log('300 analyses', Date.now() - t0, 'ms, worst', worst, 'ms');

const pick = (s, rng) => {
  if (s.phase === 'roundEnd') return [[s.players[0], { type: 'next' }]];
  const u = s.players[s.turn];
  if (s.phase === 'draw') return [[u, { type: 'draw', from: rng() < 0.3 ? 'open' : 'stock' }], ...(rng() < 0.02 ? [[u, { type: 'drop' }]] : [])];
  const hand = s.hands[u];
  for (const c of hand) { const rest = hand.slice(); rest.splice(rest.indexOf(c), 1); if (RM.analyze(rest, s.wild).valid) return [[u, { type: 'declare', card: c }]]; }
  // discard the card whose removal leaves the fewest points
  let bestC = hand[0], bestP = Infinity;
  for (const c of hand) { const rest = hand.slice(); rest.splice(rest.indexOf(c), 1); const p = RM.analyze(rest, s.wild).points; if (p < bestP) { bestP = p; bestC = c; } }
  return [[u, { type: 'discard', card: bestC }]];
};
for (let seed = 1; seed <= 4; seed++) {
  const n = 2 + (seed % 4);
  const g = play(RM, { players: Array.from({ length: n }, (_, i) => 'p' + i), opts: { deals: '2' }, seed, pick, maxSteps: 4000 });
  console.log('rummy game', seed, 'players', n, 'steps', g.steps, 'totals', g.s.totals);
}
console.log('rummy ok');
