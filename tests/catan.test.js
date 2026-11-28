import assert from 'node:assert/strict';
import * as CT from '../js/games/catan.js';
import { play } from './bots.js';

const { GEO } = CT;
assert.equal(GEO.hexes.length, 19);
assert.equal(GEO.V.length, 54);
assert.equal(GEO.E.length, 72);
assert.equal(GEO.ports.length, 9);
assert.equal(GEO.V.filter((v) => v.port).length, 18);
assert.equal(GEO.ports.filter((p) => p.type === '3').length, 4);
assert.deepEqual(GEO.ports.filter((p) => p.type !== '3').map((p) => p.type).sort(), ['B', 'G', 'L', 'O', 'W']);
// every port edge lies on the coast (its edge belongs to exactly one hex)
for (const p of GEO.ports) {
  const shared = GEO.V[p.a].hexes.filter((h) => GEO.V[p.b].hexes.includes(h));
  assert.equal(shared.length, 1, 'harbour must be on a coastal edge');
}
const s0 = CT.setup(['a', 'b', 'c'], {});
assert.equal(s0.hexes.filter((h) => h.t === 'desert').length, 1);
assert.equal(s0.hexes[9].t, 'desert');
assert.deepEqual(s0.hexes.map((h) => h.n).filter(Boolean).sort((x, y) => x - y), [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12]);

const pick = (s, rng) => {
  const acts = CT.toAct(s);
  const u = acts[0];
  const r = s.res[u];
  if (s.phase === 'discard') {
    const need = s.discard[u]; const d = { B: 0, L: 0, W: 0, G: 0, O: 0 }; let k = need;
    for (const x of ['B', 'L', 'W', 'G', 'O']) { const t = Math.min(k, r[x]); d[x] = t; k -= t; }
    return [[u, { type: 'discard', res: d }]];
  }
  if (s.phase === 'setup') {
    if (s.setup.need === 'settlement') return CT.legalSpots(s, u, 'settlement').map((v) => [u, { type: 'place', v }]);
    return CT.legalSpots(s, u, 'road').map((e) => [u, { type: 'road', e }]);
  }
  if (s.phase === 'roll') return [[u, { type: 'roll' }]];
  if (s.phase === 'robber') return Array.from({ length: 19 }, (_, i) => i).filter((i) => i !== s.robber).map((hex) => [u, { type: 'robber', hex }]);
  if (s.phase === 'steal') return s.stealFrom.map((f) => [u, { type: 'steal', from: f }]);
  if (s.phase === 'roads') return CT.legalSpots(s, u, 'road').map((e) => [u, { type: 'build', what: 'road', at: e }]);
  const out = [];
  const can = (c) => Object.entries(c).every(([k, v]) => r[k] >= v);
  if (can(CT.COST.city)) CT.legalSpots(s, u, 'city').forEach((v) => out.push([u, { type: 'build', what: 'city', at: v }], [u, { type: 'build', what: 'city', at: v }]));
  if (can(CT.COST.settlement)) CT.legalSpots(s, u, 'settlement').forEach((v) => out.push([u, { type: 'build', what: 'settlement', at: v }], [u, { type: 'build', what: 'settlement', at: v }]));
  if (can(CT.COST.road) && rng() < 0.5) CT.legalSpots(s, u, 'road').slice(0, 3).forEach((e) => out.push([u, { type: 'build', what: 'road', at: e }]));
  if (can(CT.COST.dev) && s.devDeck.length) out.push([u, { type: 'buy' }]);
  for (const c of new Set(s.dev[u])) if (c !== 'V' && !s.devPlayed) out.push([u, { type: 'play', card: c, res: c === 'Y' ? ['O', 'G'] : c === 'M' ? 'O' : undefined }]);
  for (const k of ['B', 'L', 'W', 'G', 'O']) { const rt = CT.ratio(s, u, k); if (r[k] >= rt + 1) { const want = ['W', 'G', 'O', 'B', 'L'].filter((x) => x !== k && s.bank[x]).sort((a, b) => r[a] - r[b])[0]; if (want) out.push([u, { type: 'bank', give: k, get: want }]); } }
  if (s.trade) { const other = s.players.find((x) => x !== u && s.trade.acc[x]); if (other) out.push([u, { type: 'confirm', with: other }]); else out.push([u, { type: 'cancel' }]); }
  else if (rng() < 0.05 && r.B > 1) out.push([u, { type: 'offer', give: { B: 1 }, get: { O: 1 } }]);
  out.push([u, { type: 'end' }]);
  return out;
};
let total = 0;
for (let seed = 1; seed <= 20; seed++) {
  const n = 2 + (seed % 3);
  const players = Array.from({ length: n }, (_, i) => 'p' + i);
  const g = play(CT, { players, seed, pick, maxSteps: 30000, check: (s) => {
    for (const k of ['B', 'L', 'W', 'G', 'O']) assert.equal(s.bank[k] + s.players.reduce((t, u) => t + s.res[u][k], 0), 19, 'resources conserved');
  } });
  total += g.steps;
  const res = CT.result(g.s);
  assert.ok(Math.max(...Object.values(res.scores)) >= 10);
}
console.log('catan ok, avg steps', Math.round(total / 20));
