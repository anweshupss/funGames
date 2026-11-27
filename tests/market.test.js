import assert from 'node:assert/strict';
import * as G from '../js/games/market.js';
import { seeded } from '../js/util.js';

const count = (st) => st.market.length + st.deck.length + st.discard
  + st.order.reduce((a, u) => a + st.hands[u].length + st.herds[u], 0);

let finished = 0, rounds = 0;
for (let seed = 1; seed <= 300; seed++) {
  const rng = seeded(seed);
  let st = G.setup([{ uid: 'a' }, { uid: 'b' }], {}, { rng });
  assert.equal(count(st), G.TOTAL_CARDS);
  const ctx = { rng, now: 0 };
  for (let step = 0; step < 2000 && !G.result(st); step++) {
    if (st.roundEnd) { rounds++; st = G.move(st, 'a', { type: 'nextRound', round: st.round }, ctx); assert.equal(count(st), G.TOTAL_CARDS); continue; }
    const u = G.toAct(st)[0];
    const hand = st.hands[u];
    const tries = [];
    // sell the most common good if 2+
    const counts = {};
    hand.forEach((g) => { counts[g] = (counts[g] || 0) + 1; });
    const best = Object.entries(counts).sort((x, y) => y[1] - x[1])[0];
    if (best && best[1] >= 2 && rng(2)) tries.push({ type: 'sell', good: best[0], count: best[1] });
    if (best && !['gem', 'gold', 'silver'].includes(best[0]) && rng(3) === 0) tries.push({ type: 'sell', good: best[0], count: 1 });
    const goodsIdx = st.market.map((g, i) => (g !== 'camel' ? i : -1)).filter((i) => i >= 0);
    if (goodsIdx.length >= 2 && st.herds[u] >= 2 && rng(3) === 0) tries.push({ type: 'trade', take: goodsIdx.slice(0, 2), give: [], camels: 2 });
    if (goodsIdx.length) tries.push({ type: 'take', i: goodsIdx[rng(goodsIdx.length)] });
    tries.push({ type: 'camels' });
    if (best) tries.push({ type: 'sell', good: best[0], count: best[1] });
    let ok = false;
    for (const a of tries) { try { st = G.move(st, u, a, ctx); ok = true; break; } catch { /* try next */ } }
    assert.ok(ok, `no legal move found (seed ${seed})`);
    st = JSON.parse(JSON.stringify(st));
    if (!st.roundEnd) assert.equal(count(st), G.TOTAL_CARDS, 'card count changed');
    for (const u2 of st.order) assert.ok(st.hands[u2].length <= 7, 'hand over limit');
  }
  if (G.result(st)) finished++;
}
assert.ok(finished >= 295, `only ${finished}/300 games finished`);
console.log(`market ok — ${finished}/300 games, ${rounds} rounds`);

// rules
{
  const rng = seeded(3);
  let st = G.setup([{ uid: 'a' }, { uid: 'b' }], {}, { rng });
  st.turn = 0; st.hands.a = ['gem', 'silk', 'silk', 'silk']; st.market = ['camel', 'gem', 'spice', 'leather', 'silver'];
  assert.throws(() => G.move(JSON.parse(JSON.stringify(st)), 'a', { type: 'sell', good: 'gem', count: 1 }, { rng }), /two or more/);
  assert.throws(() => G.move(JSON.parse(JSON.stringify(st)), 'a', { type: 'trade', take: [1, 2], give: ['gem', 'silk'] }, { rng }), /same kind/);
  const s2 = G.move(JSON.parse(JSON.stringify(st)), 'a', { type: 'sell', good: 'silk', count: 3 }, { rng });
  assert.deepEqual(s2.earned.a.goods, [5, 4, 3]);
  assert.equal(s2.earned.a.bonus.length, 1, 'three-card sale earns a bonus');
}
console.log('market rules ok');
