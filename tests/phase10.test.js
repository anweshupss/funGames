import assert from 'node:assert/strict';
import * as P from '../js/games/phase10.js';
import { play } from './bots.js';

assert.equal(P.makeDeck().length, 108);
assert.equal(P.makeDeck().filter((c) => c.startsWith('W.')).length, 8);
assert.equal(P.makeDeck().filter((c) => c.startsWith('S.')).length, 4);
assert.deepEqual(P.group(['R5.1', 'W.2', 'R7.3', 'R8.4'], 'run', 4), { type: 'run', lo: 5, hi: 8 });
assert.equal(P.group(['W.1', 'W.2', 'W.3'], 'set', 3), null, 'a group needs a number card');
assert.equal(P.group(['R5.1', 'S.2', 'B5.3'], 'set', 3), null, 'skips never go in a phase');
assert.equal(P.group(['R5.1', 'B6.2', 'G8.3', 'Y9.4'], 'run', 4), null);
assert.ok(P.splitPhase(['R5.1', 'B5.2', 'G5.3', 'Y9.4', 'B9.5', 'W.6'], 0));
assert.equal(P.canHit({ type: 'run', lo: 3, hi: 6 }, 'R7.1'), 'hi');
assert.equal(P.canHit({ type: 'run', lo: 3, hi: 6 }, 'R2.1'), 'lo');
assert.equal(P.canHit({ type: 'run', lo: 1, hi: 12 }, 'W.1'), null);
assert.equal(P.canHit({ type: 'set', num: 7 }, 'S.1'), null);
assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => P.value(['R3.1', 'B10.1', 'W.1', 'S.1'][i % 4])).slice(0, 4), [5, 10, 25, 15]);

const laidCount = (s) => s.laid.reduce((t, g) => t + g.cards.length, 0);
const pick = (s, rng) => {
  if (s.stage === 'handEnd') return [[s.players[0], { type: 'next' }]];
  const u = s.players[s.turn], hand = s.hands[u];
  if (s.step === 'draw') {
    const top = s.discard[s.discard.length - 1];
    const out = [[u, { type: 'draw', from: 'deck' }]];
    if (top && !P.parse(top).skip && rng() < 0.4) out.push([u, { type: 'draw', from: 'discard' }]);
    return out;
  }
  if (!s.done[u]) { const f = P.findPhase(hand, s.phase[u]); if (f && rng() < 0.9) return [[u, { type: 'lay', cards: f }]]; }
  if (s.done[u]) {
    for (const c of hand) for (let g = 0; g < s.laid.length; g++) if (P.canHit(s.laid[g], c)) return [[u, { type: 'hit', card: c, g }]];
  }
  const c = hand[Math.floor(rng() * hand.length)];
  const a = { type: 'discard', card: c };
  if (P.parse(c).skip) a.target = s.players.find((x) => x !== u && !s.skipNext[x] && !s.skippedLast[x]);
  return [[u, a]];
};
let hands = 0, wins = 0;
for (let seed = 1; seed <= 25; seed++) {
  const n = 2 + (seed % 5);
  const r = play(P, { players: Array.from({ length: n }, (_, i) => 'p' + i), opts: { phases: seed % 3 === 0 ? '5' : '10' }, seed, pick, maxSteps: 60000, check: (s) => {
    const total = s.draw.length + s.discard.length + laidCount(s) + Object.values(s.hands).reduce((t, h) => t + h.length, 0);
    assert.equal(total, 108, 'cards conserved');
    for (const g of s.laid) assert.ok(P.group(g.cards, g.type, 1), 'laid groups stay valid');
  } });
  hands += r.s.hand;
  const res = P.result(r.s);
  assert.ok(res.winners.length >= 1);
  for (const w of res.winners) assert.ok(r.s.phase[w] >= r.s.goal);
  wins++;
}
console.log('phase 10 ok', { games: wins, avgHands: Math.round(hands / wins) });
