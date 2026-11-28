import assert from 'node:assert/strict';
import * as CP from '../js/games/courtpiece.js';
import * as CB from '../js/games/callbreak.js';
import * as TD from '../js/games/teendo.js';
import { legalCards } from '../js/games/trick.js';
import { play } from './bots.js';

const P4 = ['a', 'b', 'c', 'd'], P3 = ['a', 'b', 'c'];
const trickPick = (G, trump, mode) => (s) => {
  const cur = G.toAct(s)[0];
  if (s.phase === 'roundEnd') return [[s.players[0], { type: 'next' }]];
  if (s.phase === 'trump') return 'SHDC'.split('').map((x) => [cur, { type: 'trump', suit: x }]);
  if (s.phase === 'bid') return [1, 2, 3, 4].map((n) => [cur, { type: 'bid', n }]);
  if (s.phase === 'pull') {
    if (s.pull.step === 'take') return [[cur, { type: 'take', i: 0 }]];
    const hand = s.hands[cur];
    return hand.filter((c) => c !== s.pull.taken && hand.filter((x) => x[1] === c[1]).length >= 3).map((c) => [cur, { type: 'give', card: c }]);
  }
  const hand = s.hands[cur];
  return legalCards(hand, s.trick, { trump: trump(s), mode }).map((c) => [cur, { type: 'play', card: c }]);
};
const count = (s) => Object.values(s.hands).reduce((a, h) => a + h.length, 0) + s.trick.length + (s.stock?.length || 0);

for (let seed = 1; seed <= 15; seed++) {
  const r1 = play(CP, { players: P4, opts: { target: '10' }, seed, pick: trickPick(CP, (s) => s.trump) });
  const res = CP.result(r1.s);
  assert.equal(res.winners.length, 2);
  const r2 = play(CB, { players: P4, opts: { rounds: '3', strict: true }, seed, pick: trickPick(CB, () => 'S', 'beat'),
    check: (s) => { if (s.phase === 'play' || s.phase === 'bid') assert.equal(count(s) + s.tn * 4, 52); } });
  assert.equal(r2.s.history.length, 3);
  const r3 = play(TD, { players: P3, opts: { deals: '6' }, seed, pick: trickPick(TD, (s) => s.trump),
    check: (s) => { if (s.phase === 'play' || s.phase === 'pull') assert.equal(count(s) + s.tn * 3, 30); } });
  assert.equal(Object.values(r3.s.totals).reduce((a, b) => a + b, 0), 0);
}
// Call Break scoring with the strict overtrick rule
assert.equal(CB.scoreOf(3, 3, true), 3);
assert.equal(CB.scoreOf(3, 4, true), 3.1);
assert.equal(CB.scoreOf(3, 5, true), -3);
assert.equal(CB.scoreOf(3, 5, false), 3.2);
assert.equal(CB.scoreOf(4, 2, true), -4);
// Must-beat rule
assert.deepEqual(legalCards(['5H', 'KH', '2S'], [{ u: 'x', c: '9H' }], { trump: 'S', mode: 'beat' }), ['KH']);
assert.deepEqual(legalCards(['5H', '2S', '3D'], [{ u: 'x', c: '9C' }], { trump: 'S', mode: 'beat' }), ['2S']);
assert.deepEqual(legalCards(['5H', '2S', '3D'], [{ u: 'x', c: '9C' }, { u: 'y', c: 'AS' }], { trump: 'S', mode: 'beat' }).sort(), ['2S', '3D', '5H'].sort());
console.log('trick games ok');
// Default Call Break scoring: call 3, make 5 = +3.2 (the strict Call Bridge rule is opt-in)
{
  const s = CB.setup(['a', 'b', 'c', 'd'], {});
  assert.equal(s.strict, false);
  assert.equal(CB.setup(['a', 'b', 'c', 'd'], { strict: true }).strict, true);
}
