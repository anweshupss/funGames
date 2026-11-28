import assert from 'node:assert/strict';
import * as U from '../js/games/uno.js';
import { play } from './bots.js';

assert.equal(U.makeUnoDeck('classic').length, 108);
assert.equal(U.makeUnoDeck('nomercy').length, 168);
const total = (s) => s.draw.length + s.discard.length + Object.values(s.hands).reduce((a, h) => a + h.length, 0);
const pick = (s, rng) => {
  const out = [];
  const cur = U.toAct(s)[0];
  if (s.vulnerable && rng() < 0.3) out.push([s.players.find((u) => u !== s.vulnerable && !s.out[u]), { type: 'catch' }]);
  if (s.roulette != null) return [[cur, { type: 'roulette', color: 'RYGB'[Math.floor(rng() * 4)] }]];
  const hand = s.hands[cur];
  if (hand.length <= 2 && rng() < 0.5) out.push([cur, { type: 'uno' }]);
  for (const c of hand) {
    if (!U.canPlay(s, c) || (s.drew && c !== s.drew)) continue;
    const a = { type: 'play', card: c };
    if (U.parse(c).col === 'W') a.color = 'RYGB'[Math.floor(rng() * 4)];
    if (s.mode === 'nomercy' && U.parse(c).t === '7') a.target = s.players.find((u) => u !== cur && !s.out[u]);
    out.push([cur, a]);
  }
  if (s.drew) out.push([cur, { type: 'pass' }]);
  else if (!s.forced) out.push([cur, { type: 'draw' }]);
  return out;
};
let kos = 0, maxSteps = 0;
for (let seed = 1; seed <= 40; seed++) {
  for (const mode of ['classic', 'nomercy']) {
    const n = 2 + (seed % 5);
    const size = mode === 'nomercy' ? 168 : 108;
    const r = play(U, { players: Array.from({ length: n }, (_, i) => 'p' + i), opts: { mode, stack: seed % 2 === 0 }, seed, pick, check: (s) => assert.equal(total(s), size) });
    kos += r.s.ko.length;
    maxSteps = Math.max(maxSteps, r.steps);
    assert.ok(U.result(r.s).winners.length === 1);
  }
}
console.log('uno ok', { kos, maxSteps });
