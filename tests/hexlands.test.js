import assert from 'node:assert/strict';
import * as G from '../js/games/hexlands.js';
import { seeded } from '../js/util.js';

assert.equal(G.HEX.length, 19);
assert.equal(G.VERT.length, 54);
assert.equal(G.EDGE.length, 72);
assert.equal(G.EDGE.filter((e) => e.hexes.length === 1).length, 30);

const RES = G.RES;
const total = (st, u) => RES.reduce((a, r) => a + st.res[u][r], 0);

function bot(st, u, rng) {
  const ctx = { rng, now: 0 };
  const tryA = (a) => { try { return G.move(st, u, a, ctx); } catch { return null; } };
  if (st.phase === 'setup') {
    if (st.need === 'settlement') {
      const vs = G.VERT.map((_, v) => v).filter((v) => G.canSettle(st, u, v, true));
      return G.move(st, u, { type: 'place', kind: 'settlement', v: vs[rng(vs.length)] }, ctx);
    }
    const es = G.EDGE.map((_, e) => e).filter((e) => G.canRoad(st, u, e, st.lastV));
    return G.move(st, u, { type: 'place', kind: 'road', e: es[rng(es.length)] }, ctx);
  }
  if (st.phase === 'discard') {
    const need = st.owed[u];
    const cards = {};
    let left = need;
    for (const r of RES) { const k = Math.min(left, st.res[u][r]); if (k) { cards[r] = k; left -= k; } }
    return G.move(st, u, { type: 'discard', cards }, ctx);
  }
  if (st.phase === 'robber') {
    for (let k = 0; k < 40; k++) {
      const hx = rng(19);
      const r = tryA({ type: 'robber', hex: hx, victim: st.order[rng(st.order.length)] });
      if (r) return r;
    }
    for (let hx = 0; hx < 19; hx++) for (const v of [null, ...st.order]) { const r = tryA({ type: 'robber', hex: hx, victim: v }); if (r) return r; }
    throw new Error('no robber move');
  }
  if (st.phase === 'roll') {
    if (st.dev[u].includes('guard') && rng(3) === 0) { const r = tryA({ type: 'playDev', card: 'guard' }); if (r) return r; }
    return G.move(st, u, { type: 'roll' }, ctx);
  }
  if (st.phase === 'roads') {
    const es = G.EDGE.map((_, e) => e).filter((e) => G.canRoad(st, u, e));
    if (es.length) return G.move(st, u, { type: 'build', kind: 'road', e: es[rng(es.length)] }, ctx);
    return G.move(st, u, { type: 'doneRoads' }, ctx);
  }
  // main phase: try useful things, in a loop of one action per call
  const vs = G.VERT.map((_, v) => v);
  for (const v of vs) { if (st.b[v] && st.b[v].u === u && !st.b[v].c) { const r = tryA({ type: 'build', kind: 'city', v }); if (r) return r; } }
  for (const v of vs) { if (G.canSettle(st, u, v)) { const r = tryA({ type: 'build', kind: 'settlement', v }); if (r) return r; } }
  if (rng(2)) { const r = tryA({ type: 'buyDev' }); if (r) return r; }
  for (const c of ['harvest', 'market', 'roadworks', 'guard']) {
    const r = tryA({ type: 'playDev', card: c, res: c === 'harvest' ? ['ore', 'grain'] : 'ore' });
    if (r) return r;
  }
  if (rng(2)) {
    const es = G.EDGE.map((_, e) => e).filter((e) => G.canRoad(st, u, e));
    if (es.length) { const r = tryA({ type: 'build', kind: 'road', e: es[rng(es.length)] }); if (r) return r; }
  }
  // bank trade toward what we lack
  const want = ['ore', 'grain', 'wool', 'clay', 'timber'].find((r) => st.res[u][r] < 2);
  const give = RES.filter((r) => r !== want).sort((a, b) => st.res[u][b] - st.res[u][a])[0];
  if (want && give && rng(3)) { const r = tryA({ type: 'bank', give, get: want }); if (r) return r; }
  // player trade sometimes
  if (rng(8) === 0) {
    const g = RES.find((r) => st.res[u][r] > 0);
    if (g) {
      const off = tryA({ type: 'offer', give: { [g]: 1 }, get: { [RES[(RES.indexOf(g) + 1) % 5]]: 1 } });
      if (off) {
        const other = off.order.find((x) => x !== u);
        try { return G.move(off, other, { type: 'accept' }, ctx); } catch { return off; }
      }
    }
  }
  return G.move(st, u, { type: 'end' }, ctx);
}

let finished = 0, steps = 0;
for (let seed = 1; seed <= 60; seed++) {
  const rng = seeded(seed);
  const n = 2 + (seed % 3);
  let st = G.setup(Array.from({ length: n }, (_, i) => ({ uid: 'p' + i })), {}, { rng });
  // board sanity: 6s and 8s never touch
  const hexes = st.board.hexes;
  for (const e of G.EDGE.filter((x) => x.hexes.length === 2)) {
    const [i, j] = e.hexes;
    assert.ok(!([6, 8].includes(hexes[i].n) && [6, 8].includes(hexes[j].n)), '6/8 adjacent');
  }
  assert.equal(hexes.filter((x) => x.t === 'desert').length, 1);
  for (let k = 0; k < 6000 && !G.result(st); k++) {
    const actors = G.toAct(st);
    const u = actors[0];
    st = bot(st, u, rng);
    st = JSON.parse(JSON.stringify(st));
    steps++;
    for (const x of st.order) for (const r of RES) assert.ok(st.res[x][r] >= 0, 'negative resource');
    for (const x of st.order) {
      assert.ok(Object.values(st.roads).filter((y) => y === x).length <= 15, 'too many roads');
      assert.ok(Object.values(st.b).filter((y) => y.u === x && !y.c).length <= 5, 'too many settlements');
    }
    // distance rule always holds
    for (const v of Object.keys(st.b)) for (const w of G.VERT[v].adj) assert.ok(!st.b[w], 'buildings adjacent');
  }
  if (G.result(st)) finished++;
}
assert.ok(finished >= 55, `only ${finished}/60 games finished`);
console.log(`hexlands ok — ${finished}/60 bot games finished (${steps} actions)`);

// longest road is broken by an opponent's settlement
{
  const rng = seeded(2);
  const st = G.setup([{ uid: 'a' }, { uid: 'b' }], {}, { rng });
  st.phase = 'main';
  // build a path of 5 edges for 'a'
  // a simple path (no vertex visited twice), so it can't loop around a tile
  const findPath = (v, seen, path) => {
    if (path.length === 6) return path;
    for (const e of G.VERT[v].edges) {
      const w = G.EDGE[e].a === v ? G.EDGE[e].b : G.EDGE[e].a;
      if (seen.has(w)) continue;
      const r = findPath(w, new Set([...seen, w]), [...path, e]);
      if (r) return r;
    }
    return null;
  };
  const path = findPath(0, new Set([0]), []);
  for (const e of path) st.roads[e] = 'a';
  assert.equal(G.longestFor(st, 'a'), 6);
  // b settles in the middle of the path
  const mid = G.EDGE[path[2]].b === G.EDGE[path[3]].a || G.EDGE[path[2]].b === G.EDGE[path[3]].b ? G.EDGE[path[2]].b : G.EDGE[path[2]].a;
  st.b[mid] = { u: 'b', c: 0 };
  assert.ok(G.longestFor(st, 'a') <= 3, 'opponent settlement breaks the road');
}
console.log('hexlands rules ok');
