import assert from 'node:assert/strict';
import * as CT from '../js/games/catan.js';
import { play } from './bots.js';

// Beginner board (rulebook Illustration A)
const g = CT.geo('base');
assert.equal(g.hexes.length, 19);
assert.equal(g.V.length, 54);
assert.equal(g.E.length, 72);
assert.equal(g.ports.length, 9);
assert.equal(g.V.filter((v) => v.port).length, 18);
assert.equal(g.ports.filter((p) => p.type === '3').length, 4);
assert.deepEqual(g.ports.filter((p) => p.type !== '3').map((p) => p.type).sort(), ['B', 'G', 'L', 'O', 'W']);
// 5–6 player island
const gb = CT.geo('big');
assert.equal(gb.hexes.length, 30);
assert.equal(gb.ports.length, 11);
assert.equal(gb.ports.filter((p) => p.type === '3').length, 5);
assert.equal(gb.ports.filter((p) => p.type === 'W').length, 2);
for (const geo of [g, gb]) {
  const used = new Set();
  for (const p of geo.ports) {
    const shared = geo.V[p.a].hexes.filter((x) => geo.V[p.b].hexes.includes(x));
    assert.equal(shared.length, 1, 'harbour must be on a coastal edge');
    assert.ok(!used.has(p.a) && !used.has(p.b), 'harbours must not share a corner');
    used.add(p.a); used.add(p.b);
  }
}
const s0 = CT.setup(['a', 'b', 'c'], {});
assert.equal(s0.hexes.filter((h) => h.t === 'desert').length, 1);
assert.equal(s0.hexes[9].t, 'desert');
assert.deepEqual(s0.hexes.map((h) => h.n).filter(Boolean).sort((x, y) => x - y), [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12]);
// Rulebook set-up: 3 players drop red; starting cards come from the starred settlements.
assert.equal(s0.phase, 'roll');
assert.deepEqual(Object.values(s0.colors), [1, 2, 3]);
assert.equal(Object.keys(s0.b).length, 6);
assert.deepEqual(s0.res.a, { B: 1, L: 1, W: 0, G: 0, O: 1 }); // blue: hills 5, forest 8, mountains 3
assert.deepEqual(s0.res.b, { B: 1, L: 1, W: 0, G: 1, O: 0 }); // white: hills 6, forest 11, fields 12
assert.deepEqual(s0.res.c, { B: 0, L: 0, W: 0, G: 2, O: 1 }); // orange: fields 4, fields 6, mountains 3
const s4 = CT.setup(['a', 'b', 'c', 'd'], {});
assert.deepEqual(s4.res.a, { B: 0, L: 2, W: 0, G: 1, O: 0 }); // red: fields 9, forest 11, forest 8
assert.equal(Object.keys(s4.roads).length, 8);
const s6 = CT.setup(['a', 'b', 'c', 'd', 'e', 'f'], {});
assert.equal(s6.board, 'big');
assert.equal(s6.phase, 'setup');
assert.equal(s6.devDeck.length, 34);
assert.equal(s6.hexes.filter((h) => h.t === 'desert').length, 2);
assert.equal(s6.hexes.filter((h) => h.n).length, 28);
for (let i = 0; i < 30; i++) for (const j of gb.nbr[i]) {
  const a = s6.hexes[i].n, b = s6.hexes[j].n;
  assert.ok(!((a === 6 || a === 8) && (b === 6 || b === 8)), 'red numbers must not touch');
}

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
  if (s.phase === 'robber') return Array.from({ length: s.hexes.length }, (_, i) => i).filter((i) => i !== s.robber).map((hex) => [u, { type: 'robber', hex }]);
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
  if (s.phase === 'paired') { out.push([u, { type: 'endpair' }]); return out; }
  if (s.trade) {
    const other = s.trade.to.find((x) => s.trade.acc[x]);
    if (other) out.push([u, { type: 'confirm', with: other }]); else out.push([u, { type: 'cancel' }]);
    // a targeted player answers
    const t = s.trade.to.find((x) => !s.trade.acc[x] && !s.trade.rej[x]);
    if (t) out.push([t, { type: Object.entries(s.trade.get).every(([k, v]) => s.res[t][k] >= v) ? 'accept' : 'reject' }]);
  } else if (rng() < 0.08 && r.B > 0) {
    const others = s.players.filter((x) => x !== u);
    out.push([u, { type: 'offer', give: { B: 1 }, get: { O: 1 }, to: rng() < 0.5 ? others : [others[0]] }]);
  }
  out.push([u, { type: 'end' }]);
  return out;
};
let total = 0, paired = 0, trades = 0;
for (let seed = 1; seed <= 30; seed++) {
  const n = 2 + (seed % 5);
  const players = Array.from({ length: n }, (_, i) => 'p' + i);
  const g2 = play(CT, { players, seed, opts: { start: seed % 4 === 0 ? 'place' : 'beginner' }, pick, maxSteps: 40000, check: (s) => {
    for (const k of ['B', 'L', 'W', 'G', 'O']) assert.equal(s.bank[k] + s.players.reduce((t, u) => t + s.res[u][k], 0), s.per, 'resources conserved');
    if (s.pairing) paired++;
    if (s.last?.traded) trades++;
  } });
  total += g2.steps;
  const res = CT.result(g2.s);
  assert.ok(Math.max(...Object.values(res.scores)) >= 10);
}
// Targeted offers: only the chosen player may answer.
let t = CT.setup(['a', 'b', 'c', 'd'], {});
t = CT.move(t, 'a', { type: 'roll' }, { rng: () => 0.5 });
if (t.phase === 'main') {
  t = CT.move(t, 'a', { type: 'offer', give: { L: 1 }, get: { O: 1 }, to: ['b'] });
  assert.deepEqual(t.trade.to, ['b']);
  assert.throws(() => CT.move(t, 'c', { type: 'accept' }), /isn’t for you/);
  t = CT.move(t, 'b', { type: 'accept' });
  const before = t.res.b.L;
  t = CT.move(t, 'a', { type: 'confirm', with: 'b' });
  assert.equal(t.res.b.L, before + 1);
}
assert.ok(paired > 0, 'paired turns happen with 5–6 players');
assert.ok(trades > 0, 'player trades happen');
console.log('catan ok, avg steps', Math.round(total / 30), { paired, trades });
