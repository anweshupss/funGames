import assert from 'node:assert/strict';
import * as HE from '../js/games/holdem.js';
import { play } from './bots.js';

const r = (cs) => HE.best(cs);
assert.equal(r(['AS', 'KS', 'QS', 'JS', 'TS', '2D', '3C']).name, 'Straight flush');
assert.equal(r(['AS', '2D', '3C', '4H', '5S', 'KD', 'KC']).name, 'Straight');
assert.equal(r(['AS', 'AD', 'AC', 'KH', 'KS', '2D', '3C']).name, 'Full house');
assert.equal(r(['2S', '7S', '9S', 'JS', 'KS', 'AD', 'AC']).name, 'Flush');
assert.ok(HE.cmp(r(['AS', 'AD', 'KC', 'KH', '2S', '3D', '4C']).rank, r(['AS', 'AD', 'QC', 'QH', 'JS', '3D', '4C']).rank) > 0);
assert.equal(HE.cmp(r(['AS', 'KD', 'QC', 'JH', '9S', '3D', '4C']).rank, r(['AH', 'KC', 'QD', 'JS', '9H', '2D', '5C']).rank), 0);

const pick = (s, rng) => {
  const H = s.hand;
  if (H.stage === 'done') return [[s.players[0], { type: 'next', hand: s.handNo }]];
  const u = s.players[s.turn];
  const toCall = H.cur - H.bets[u];
  const out = [[u, { type: 'fold' }]];
  if (toCall <= 0) out.push([u, { type: 'check' }], [u, { type: 'check' }]); else out.push([u, { type: 'call' }], [u, { type: 'call' }], [u, { type: 'call' }]);
  if (rng() < 0.3) out.push([u, { type: 'raise', to: H.cur + H.minRaise * (1 + Math.floor(rng() * 3)) }]);
  if (rng() < 0.08) out.push([u, { type: 'allin' }]);
  return out;
};
for (let seed = 1; seed <= 25; seed++) {
  const n = 2 + (seed % 8);
  const chips = 500;
  const g = play(HE, { players: Array.from({ length: n }, (_, i) => 'p' + i), opts: { chips: '500', blinds: '10', levels: true }, seed, pick, maxSteps: 60000,
    check: (s) => {
      const inPlay = Object.values(s.hand.total).reduce((a, b) => a + b, 0);
      const stacks = Object.values(s.stacks).reduce((a, b) => a + b, 0);
      const tot = s.hand.stage === 'done' ? stacks : stacks + inPlay;
      assert.equal(tot, n * chips, 'chips conserved');
      assert.ok(Object.values(s.stacks).every((x) => x >= 0));
    } });
  assert.equal(Object.values(g.s.stacks).filter((x) => x > 0).length, 1);
}
console.log('holdem ok');
