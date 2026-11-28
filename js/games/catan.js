// Catan: the rulebook's beginner island with its fixed starting settlements (2–4 players), or the
// 5–6 player extension island with the official paired-turn rule. Settle, roll, trade, build. First to 10.
import { fail, shuffle } from '../util.js';
import { h, s as S, injectCSS, svgURL, Stage, wait, sheet } from '../ui.js';
import { avatarEl } from '../avatars.js';
import { sfx, banner, dieEl, rollDie } from '../fx.js';

// ───────────── boards ─────────────
// Pointy-top hexes, axial rows top to bottom: [r, [q…]].
const ROWS = {
  base: [[-2, [0, 1, 2]], [-1, [-1, 0, 1, 2]], [0, [-2, -1, 0, 1, 2]], [1, [-2, -1, 0, 1]], [2, [-2, -1, 0]]],
  big: [[-3, [0, 1, 2]], [-2, [-1, 0, 1, 2]], [-1, [-2, -1, 0, 1, 2]], [0, [-3, -2, -1, 0, 1, 2]], [1, [-3, -2, -1, 0, 1]], [2, [-3, -2, -1, 0]], [3, [-3, -2, -1]]],
};
// Beginner island from the rulebook (Illustration A), row by row.
const BEGIN = [['mountains', 10], ['pasture', 2], ['forest', 9], ['fields', 12], ['hills', 6], ['pasture', 4], ['hills', 10],
  ['fields', 9], ['forest', 11], ['desert', 0], ['forest', 3], ['mountains', 8], ['forest', 8], ['mountains', 3], ['fields', 4], ['pasture', 5],
  ['hills', 5], ['fields', 6], ['pasture', 11]];
export const RES = { forest: 'L', hills: 'B', pasture: 'W', fields: 'G', mountains: 'O', desert: null };
export const RNAME = { B: 'Brick', L: 'Lumber', W: 'Wool', G: 'Grain', O: 'Ore' };
export const RLIST = ['B', 'L', 'W', 'G', 'O'];
// Harbours on the beginner board: [hex, corner a, corner b, type] (corner 0 = top, clockwise).
// '3' = 3:1 any; a letter = 2:1 for that resource. Read off the rulebook map.
const HARBORS_BASE = [[0, 5, 0, '3'], [1, 0, 1, 'G'], [6, 0, 1, 'O'], [11, 1, 2, '3'], [15, 2, 3, 'W'], [17, 2, 3, '3'], [16, 3, 4, '3'], [12, 4, 5, 'B'], [3, 4, 5, 'L']];
// 5–6 player extension: 11 harbours (five 3:1, two wool, one each of the rest), spread round the coast.
const HARBOR_TYPES_BIG = ['3', 'G', '3', 'O', 'W', '3', 'W', 'B', '3', 'L', '3'];
export const COST = { road: { B: 1, L: 1 }, settlement: { B: 1, L: 1, W: 1, G: 1 }, city: { G: 2, O: 3 }, dev: { W: 1, G: 1, O: 1 } };
const LIMIT = { road: 15, settlement: 5, city: 4 };

const geoCache = {};
export function geo(kind = 'base') {
  if (geoCache[kind]) return geoCache[kind];
  const SZ = 60, hexes = [], V = [], E = [], vkey = new Map(), ekey = new Map();
  const xoff = kind === 'big' ? SZ * Math.sqrt(3) * 0.5 : 0;
  const vid = (x, y) => {
    const k = `${Math.round(x)},${Math.round(y)}`;
    if (!vkey.has(k)) { vkey.set(k, V.length); V.push({ x, y, hexes: [], adj: [], edges: [], port: null }); }
    return vkey.get(k);
  };
  for (const [r, qs] of ROWS[kind]) for (const q of qs) {
    const cx = SZ * Math.sqrt(3) * (q + r / 2) + xoff, cy = SZ * 1.5 * r;
    const corners = [];
    for (let i = 0; i < 6; i++) { const a = (60 * i - 90) * Math.PI / 180; corners.push(vid(cx + SZ * Math.cos(a), cy + SZ * Math.sin(a))); }
    hexes.push({ q, r, cx, cy, corners });
  }
  hexes.forEach((hx, hi) => {
    hx.corners.forEach((v) => V[v].hexes.push(hi));
    for (let i = 0; i < 6; i++) {
      const a = hx.corners[i], b = hx.corners[(i + 1) % 6];
      const k = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (!ekey.has(k)) { ekey.set(k, E.length); E.push({ a: Math.min(a, b), b: Math.max(a, b), hexes: [] }); V[a].adj.push(b); V[b].adj.push(a); V[a].edges.push(E.length - 1); V[b].edges.push(E.length - 1); }
      E[ekey.get(k)].hexes.push(hi);
    }
  });
  const edgeOf = (a, b) => ekey.get(a < b ? `${a}-${b}` : `${b}-${a}`);
  // Hexes that share an edge (for number-token spacing).
  const nbr = hexes.map(() => new Set());
  for (const e of E) if (e.hexes.length === 2) { nbr[e.hexes[0]].add(e.hexes[1]); nbr[e.hexes[1]].add(e.hexes[0]); }
  let ports;
  if (kind === 'base') {
    ports = HARBORS_BASE.map(([hi, ca, cb, type]) => ({ a: hexes[hi].corners[ca], b: hexes[hi].corners[cb], type, hex: hi }));
  } else {
    // Coastal edges in order round the island, then 11 evenly spaced harbours.
    const coast = E.map((e, i) => ({ ...e, i })).filter((e) => e.hexes.length === 1)
      .map((e) => ({ ...e, ang: Math.atan2((V[e.a].y + V[e.b].y) / 2, (V[e.a].x + V[e.b].x) / 2 - xoff) }))
      .sort((p, q) => p.ang - q.ang);
    const step = coast.length / HARBOR_TYPES_BIG.length;
    ports = HARBOR_TYPES_BIG.map((type, k) => { const e = coast[Math.floor(k * step + 1) % coast.length]; return { a: e.a, b: e.b, type, hex: e.hexes[0] }; });
  }
  for (const p of ports) { V[p.a].port = p.type; V[p.b].port = p.type; }
  const xs = V.map((v) => v.x), ys = V.map((v) => v.y);
  const bounds = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  geoCache[kind] = { kind, SZ, hexes, V, E, ports, edgeOf, nbr: nbr.map((x) => [...x]), bounds };
  return geoCache[kind];
}
export const GEO = geo('base');
const G = (s) => geo(s.board || 'base');
// The vertex shared by three hexes / the edge between two hexes (beginner set-up positions).
const vAt = (g, a, b, c) => g.hexes[a].corners.find((v) => g.hexes[b].corners.includes(v) && g.hexes[c].corners.includes(v));
const eAt = (g, a, b) => { const [x, y] = g.hexes[a].corners.filter((v) => g.hexes[b].corners.includes(v)); return g.edgeOf(x, y); };

// Player colours: the base game's four, plus green and brown from the 5–6 extension.
export const COLORS = ['#e03131', '#1971c2', '#f8f9fa', '#f76707', '#2f9e44', '#8d5a2b'];
export const CNAME = ['Red', 'Blue', 'White', 'Orange', 'Green', 'Brown'];
// Rulebook starting positions per colour: two settlements, each with its road; the starred one pays out.
// Hex indices run row by row from the top-left (0–18).
const BEGINNER = {
  0: { set: [[0, 1, 4], [7, 8, 12]], roads: [[1, 4], [8, 12]], star: 1 }, // red
  1: { set: [[12, 13, 16], [14, 15, 18]], roads: [[13, 16], [14, 15]], star: 0 }, // blue
  2: { set: [[3, 4, 8], [10, 11, 15]], roads: [[3, 8], [10, 11]], star: 0 }, // white
  3: { set: [[2, 5, 6], [13, 14, 17]], roads: [[2, 5], [14, 17]], star: 1 }, // orange
};
export function beginnerSpots(colorIdx) {
  const g = geo('base'), P = BEGINNER[colorIdx];
  return { settlements: P.set.map((t) => vAt(g, ...t)), roads: P.roads.map((t) => eAt(g, ...t)), star: P.star };
}

// ───────────── engine ─────────────
const empty = () => ({ B: 0, L: 0, W: 0, G: 0, O: 0 });
const count = (r) => RLIST.reduce((t, k) => t + (r[k] || 0), 0);

function bigLayout(rng) {
  const g = geo('big');
  const terr = [...Array(6).fill('forest'), ...Array(6).fill('pasture'), ...Array(6).fill('fields'), ...Array(5).fill('hills'), ...Array(5).fill('mountains'), 'desert', 'desert'];
  const nums = [2, 2, 12, 12, ...[3, 4, 5, 6, 8, 9, 10, 11].flatMap((n) => [n, n, n])];
  for (let tries = 0; tries < 4000; tries++) {
    const t = shuffle(terr.slice(), rng), n = shuffle(nums.slice(), rng);
    const hexes = t.map((x) => ({ t: x, n: x === 'desert' ? 0 : n.pop() }));
    const red = (x) => x === 6 || x === 8;
    const ok = hexes.every((hx, i) => !hx.n || g.nbr[i].every((j) => !(red(hx.n) && red(hexes[j].n)) && hexes[j].n !== hx.n));
    if (ok || tries === 3999) return hexes;
  }
  return null;
}

export function setup(players, opts = {}, { rng = Math.random } = {}) {
  const n = players.length;
  if (n < 2 || n > 6) fail('Catan is for 2–6 players (5–6 use the extension island).');
  const big = n >= 5;
  const board = big ? 'big' : 'base';
  const start = big ? 'place' : opts.start === 'place' ? 'place' : 'beginner';
  // Colours follow the rulebook: with 3 players red sits out; 2 players (unofficial) use blue and white.
  const cols = n === 2 ? [1, 2] : n === 3 ? [1, 2, 3] : [0, 1, 2, 3, 4, 5].slice(0, n);
  const per = big ? 24 : 19;
  const devDeck = shuffle(big ? [...Array(20).fill('K'), ...Array(5).fill('V'), 'R', 'R', 'R', 'Y', 'Y', 'Y', 'M', 'M', 'M']
    : [...Array(14).fill('K'), ...Array(5).fill('V'), 'R', 'R', 'Y', 'Y', 'M', 'M'], rng);
  const hexes = big ? bigLayout(rng) : BEGIN.map(([t, num]) => ({ t, n: num }));
  const s = {
    players, board, start, paired: big, colors: Object.fromEntries(players.map((u, i) => [u, cols[i]])), target: Number(opts.target || 10), friendly: !!opts.friendly,
    hexes, robber: hexes.findIndex((x) => x.t === 'desert'), b: {}, roads: {}, per,
    res: Object.fromEntries(players.map((u) => [u, empty()])), dev: Object.fromEntries(players.map((u) => [u, []])), devNew: Object.fromEntries(players.map((u) => [u, []])),
    knights: Object.fromEntries(players.map((u) => [u, 0])), devDeck, bank: { B: per, L: per, W: per, G: per, O: per },
    longest: null, army: null, roadLen: Object.fromEntries(players.map((u) => [u, 0])),
    phase: 'setup', setup: { step: 0, need: 'settlement', last: null, order: [...Array(n).keys(), ...[...Array(n).keys()].reverse()] },
    turn: 0, pair: null, pairing: false, dice: [3, 4], rolls: 0, discard: {}, trade: null, free: 0, stealFrom: [], afterRobber: 'main', devPlayed: false, ev: 0, last: null, winner: null, deal: 1,
  };
  if (start === 'beginner') {
    const got = {};
    for (const u of players) {
      const sp = beginnerSpots(s.colors[u]);
      sp.settlements.forEach((v) => { s.b[v] = { u, city: false }; });
      sp.roads.forEach((e) => { s.roads[e] = u; });
      got[u] = {};
      for (const hi of geo('base').V[sp.settlements[sp.star]].hexes) { const k = RES[s.hexes[hi].t]; if (k && give(s, u, k, 1)) got[u][k] = (got[u][k] || 0) + 1; }
    }
    s.phase = 'roll'; s.setup = null;
    s.last = { t: 'begin', got };
    updateLongest(s);
  }
  return s;
}

const owner = (s, v) => s.b[v]?.u;
const actorIdx = (s) => (s.pairing ? s.pair : s.turn);
export const actor = (s) => s.players[actorIdx(s)];
function canSettle(s, v, u, setupPhase) {
  const g = G(s);
  if (s.b[v]) return false;
  if (g.V[v].adj.some((w) => s.b[w])) return false;
  if (setupPhase) return true;
  return g.V[v].edges.some((e) => s.roads[e] === u);
}
function canRoad(s, e, u, fromV) {
  const g = G(s);
  if (s.roads[e] != null) return false;
  const { a, b } = g.E[e];
  if (fromV != null) return a === fromV || b === fromV;
  return [a, b].some((v) => {
    if (owner(s, v) === u) return true;
    if (owner(s, v) && owner(s, v) !== u) return false;
    return g.V[v].edges.some((x) => x !== e && s.roads[x] === u);
  });
}
const pieces = (s, u, kind) => (kind === 'road' ? Object.values(s.roads).filter((x) => x === u).length : Object.values(s.b).filter((x) => x.u === u && !!x.city === (kind === 'city')).length);
export function legalSpots(s, u, kind) {
  const g = G(s);
  if (LIMIT[kind] && pieces(s, u, kind) >= LIMIT[kind]) return [];
  if (kind === 'settlement') return g.V.map((_, v) => v).filter((v) => canSettle(s, v, u, s.phase === 'setup'));
  if (kind === 'city') return Object.entries(s.b).filter(([, x]) => x.u === u && !x.city).map(([v]) => +v);
  if (kind === 'road') return g.E.map((_, e) => e).filter((e) => canRoad(s, e, u, s.phase === 'setup' ? s.setup.last : null));
  return [];
}
function longestFor(s, u) {
  const g = G(s);
  const mine = Object.keys(s.roads).filter((e) => s.roads[e] === u).map(Number);
  let best = 0;
  const dfs = (v, used, len) => {
    best = Math.max(best, len);
    if (len > 0 && owner(s, v) && owner(s, v) !== u) return;
    for (const e of g.V[v].edges) {
      if (s.roads[e] !== u || used.has(e)) continue;
      used.add(e);
      const { a, b } = g.E[e];
      dfs(a === v ? b : a, used, len + 1);
      used.delete(e);
    }
  };
  const starts = new Set(mine.flatMap((e) => [g.E[e].a, g.E[e].b]));
  for (const v of starts) dfs(v, new Set(), 0);
  return best;
}
function updateLongest(s) {
  for (const u of s.players) s.roadLen[u] = longestFor(s, u);
  const max = Math.max(...s.players.map((u) => s.roadLen[u]));
  const holder = s.longest;
  if (holder && s.roadLen[holder] === max && max >= 5) return;
  const top = s.players.filter((u) => s.roadLen[u] === max);
  const prevHolder = s.longest;
  s.longest = max >= 5 && top.length === 1 ? top[0] : null;
  if (s.longest !== prevHolder && s.longest) s.last = { ...(s.last || {}), longest: s.longest };
}
export function vp(s, u, hidden = true) {
  let p = 0;
  for (const x of Object.values(s.b)) if (x.u === u) p += x.city ? 2 : 1;
  if (s.longest === u) p += 2;
  if (s.army === u) p += 2;
  if (hidden) p += [...s.dev[u], ...s.devNew[u]].filter((c) => c === 'V').length;
  return p;
}
const publicVp = (s, u) => vp(s, u, false);
function checkWin(s) {
  const u = actor(s);
  if (vp(s, u) >= s.target) { s.winner = u; s.phase = 'over'; }
}
function pay(s, u, cost) {
  for (const [k, v] of Object.entries(cost)) if ((s.res[u][k] || 0) < v) fail(`You need ${Object.entries(cost).map(([a, b]) => `${b} ${RNAME[a]}`).join(' + ')}.`);
  for (const [k, v] of Object.entries(cost)) { s.res[u][k] -= v; s.bank[k] += v; }
}
function give(s, u, k, n) { const g = Math.min(n, s.bank[k]); s.bank[k] -= g; s.res[u][k] += g; return g; }
export function ratio(s, u, k) {
  const g = G(s);
  let r = 4;
  for (const [v, x] of Object.entries(s.b)) {
    if (x.u !== u) continue;
    const p = g.V[v].port;
    if (p === '3') r = Math.min(r, 3);
    if (p === k) r = 2;
  }
  return r;
}
function produce(s, sum) {
  const g = G(s);
  const owed = {};
  s.hexes.forEach((hx, hi) => {
    if (hx.n !== sum || hi === s.robber || !RES[hx.t]) return;
    for (const v of g.hexes[hi].corners) {
      const x = s.b[v];
      if (!x) continue;
      const k = RES[hx.t];
      owed[k] = owed[k] || {};
      owed[k][x.u] = (owed[k][x.u] || 0) + (x.city ? 2 : 1);
    }
  });
  const got = {};
  for (const [k, per] of Object.entries(owed)) {
    const need = Object.values(per).reduce((a, b) => a + b, 0);
    const ps = Object.keys(per);
    if (need > s.bank[k] && ps.length > 1) continue;
    for (const u of ps) { const n = give(s, u, k, per[u]); if (n) { got[u] = got[u] || {}; got[u][k] = n; } }
  }
  return got;
}
function stealTargets(s, hex, me) {
  const us = new Set(G(s).hexes[hex].corners.map((v) => owner(s, v)).filter((u) => u && u !== me && count(s.res[u]) > 0));
  return [...us].filter((u) => !s.friendly || publicVp(s, u) > 2);
}
function doSteal(s, me, victim, rng) {
  const bag = RLIST.flatMap((k) => Array(s.res[victim][k]).fill(k));
  if (!bag.length) return null;
  const k = bag[Math.floor(rng() * bag.length)];
  s.res[victim][k]--; s.res[me][k]++;
  return k;
}
const homePhase = (s) => (s.pairing ? 'paired' : 'main');
const isHome = (s) => s.phase === homePhase(s);

export function move(s0, uid, a, { rng = Math.random } = {}) {
  const s = JSON.parse(JSON.stringify(s0));
  if (s.phase === 'over') fail('The game is over.');
  const me = s.players.indexOf(uid);
  if (me < 0) fail('You are watching.');
  const cur = actor(s);
  s.last = { u: uid, t: a.type };
  // discards can come from anyone
  if (a.type === 'discard') {
    if (s.phase !== 'discard' || !s.discard[uid]) fail('Nothing to discard.');
    const d = a.res || {};
    if (count(d) !== s.discard[uid]) fail(`Discard exactly ${s.discard[uid]} cards.`);
    for (const k of RLIST) if ((d[k] || 0) > s.res[uid][k] || (d[k] || 0) < 0) fail('You don’t have those cards.');
    for (const k of RLIST) { s.res[uid][k] -= d[k] || 0; s.bank[k] += d[k] || 0; }
    delete s.discard[uid];
    if (!Object.keys(s.discard).length) s.phase = 'robber';
    s.ev++;
    return s;
  }
  if (a.type === 'accept' || a.type === 'reject') {
    if (!s.trade || uid === s.trade.from) fail('No offer to answer.');
    if (!(s.trade.to || []).includes(uid)) fail('That offer isn’t for you.');
    if (a.type === 'accept') {
      for (const [k, v] of Object.entries(s.trade.get)) if (s.res[uid][k] < v) fail('You don’t have what they asked for.');
      s.trade.acc[uid] = true; delete s.trade.rej[uid];
    } else { s.trade.rej[uid] = true; delete s.trade.acc[uid]; }
    s.ev++;
    return s;
  }
  if (uid !== cur) fail('Not your turn.');
  if (s.phase === 'setup') {
    const st = s.setup;
    const g = G(s);
    if (a.type === 'place' && st.need === 'settlement') {
      if (!canSettle(s, a.v, uid, true)) fail('Settlements need two empty corners between them.');
      s.b[a.v] = { u: uid, city: false };
      st.last = a.v; st.need = 'road';
      if (st.step >= s.players.length) {
        const got = {};
        for (const hi of g.V[a.v].hexes) { const k = RES[s.hexes[hi].t]; if (k && give(s, uid, k, 1)) got[k] = (got[k] || 0) + 1; }
        s.last.got = { [uid]: got };
      }
    } else if (a.type === 'road' && st.need === 'road') {
      if (!canRoad(s, a.e, uid, st.last)) fail('Place the road next to your new settlement.');
      s.roads[a.e] = uid;
      st.step++; st.need = 'settlement'; st.last = null;
      if (st.step >= st.order.length) { s.phase = 'roll'; s.turn = 0; }
      else s.turn = st.order[st.step];
    } else fail(st.need === 'road' ? 'Place a road.' : 'Place a settlement.');
    s.ev++;
    return s;
  }
  switch (a.type) {
    case 'roll': {
      if (s.phase !== 'roll') fail('You already rolled.');
      const d = [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)];
      s.dice = d; s.rolls++;
      const sum = d[0] + d[1];
      s.last.sum = sum;
      if (sum === 7) {
        s.discard = {};
        for (const u of s.players) { const c = count(s.res[u]); if (c > 7) s.discard[u] = Math.floor(c / 2); }
        s.phase = Object.keys(s.discard).length ? 'discard' : 'robber';
        s.afterRobber = 'main';
      } else { s.last.got = produce(s, sum); s.phase = 'main'; }
      break;
    }
    case 'robber': {
      if (s.phase !== 'robber') fail('You can’t move the robber now.');
      if (a.hex === s.robber || !(a.hex >= 0 && a.hex < s.hexes.length)) fail('Move the robber to a different hex.');
      s.robber = a.hex;
      const t = stealTargets(s, a.hex, uid);
      if (t.length === 1) { s.last.stole = { from: t[0], k: doSteal(s, uid, t[0], rng) }; s.phase = s.afterRobber; }
      else if (t.length > 1) { s.stealFrom = t; s.phase = 'steal'; }
      else s.phase = s.afterRobber;
      break;
    }
    case 'steal': {
      if (s.phase !== 'steal' || !s.stealFrom.includes(a.from)) fail('Pick someone next to the robber.');
      s.last.stole = { from: a.from, k: doSteal(s, uid, a.from, rng) };
      s.stealFrom = []; s.phase = s.afterRobber;
      break;
    }
    case 'build': {
      if (!isHome(s) && !(s.phase === 'roads' && a.what === 'road')) fail(s.phase === 'roll' ? 'Roll the dice first.' : 'You can’t build now.');
      const kind = a.what;
      if (pieces(s, uid, kind) >= LIMIT[kind]) fail(`You have no ${kind}s left.`);
      if (kind === 'road') {
        if (!canRoad(s, a.at, uid)) fail('Roads must connect to your roads or buildings.');
        if (s.phase === 'roads') { s.free--; } else pay(s, uid, COST.road);
        s.roads[a.at] = uid;
        if (s.phase === 'roads' && (s.free <= 0 || !legalSpots(s, uid, 'road').length || pieces(s, uid, 'road') >= LIMIT.road)) { s.phase = homePhase(s); s.free = 0; }
      } else if (kind === 'settlement') {
        if (!canSettle(s, a.at, uid, false)) fail('Settlements need a road leading to them and two empty corners between buildings.');
        pay(s, uid, COST.settlement);
        s.b[a.at] = { u: uid, city: false };
      } else if (kind === 'city') {
        if (s.b[a.at]?.u !== uid || s.b[a.at].city) fail('Upgrade one of your settlements.');
        pay(s, uid, COST.city);
        s.b[a.at].city = true;
      } else fail('Unknown building');
      s.last.build = { kind, at: a.at };
      updateLongest(s);
      break;
    }
    case 'buy': {
      if (!isHome(s)) fail(s.phase === 'roll' ? 'Roll the dice first.' : 'Not now.');
      if (!s.devDeck.length) fail('No development cards left.');
      pay(s, uid, COST.dev);
      const c = s.devDeck.pop();
      s.devNew[uid].push(c);
      s.last.bought = true;
      break;
    }
    case 'play': {
      const c = a.card;
      if (s.devPlayed) fail('One development card per turn.');
      if (!s.dev[uid].includes(c)) fail(s.devNew[uid].includes(c) ? 'You can’t play a card the turn you buy it.' : 'You don’t have that card.');
      if (c === 'V') fail('Victory point cards count automatically.');
      if (c !== 'K' && !isHome(s)) fail('Play this after rolling.');
      if (c === 'K' && !isHome(s) && s.phase !== 'roll') fail('Not now.');
      s.dev[uid].splice(s.dev[uid].indexOf(c), 1);
      s.devPlayed = true;
      s.last.played = c;
      if (c === 'K') {
        s.knights[uid]++;
        const top = Math.max(...s.players.map((u) => s.knights[u]));
        if (s.knights[uid] >= 3 && s.knights[uid] === top && s.army !== uid && s.players.every((u) => u === uid || s.knights[u] < s.knights[uid])) { s.army = uid; s.last.army = uid; }
        s.afterRobber = s.phase;
        s.phase = 'robber';
      } else if (c === 'R') {
        s.free = 2; s.phase = 'roads';
        if (!legalSpots(s, uid, 'road').length || pieces(s, uid, 'road') >= LIMIT.road) { s.phase = homePhase(s); s.free = 0; }
      } else if (c === 'Y') {
        const picks = a.res || [];
        if (picks.length !== 2 || picks.some((k) => !RLIST.includes(k))) fail('Pick two resources.');
        const need = {};
        for (const k of picks) need[k] = (need[k] || 0) + 1;
        for (const [k, n] of Object.entries(need)) { if (s.bank[k] < n) fail(`The bank doesn’t have enough ${RNAME[k]}.`); }
        for (const k of picks) give(s, uid, k, 1);
        s.last.yop = picks;
      } else if (c === 'M') {
        const k = a.res;
        if (!RLIST.includes(k)) fail('Pick a resource.');
        let n = 0;
        for (const u of s.players) if (u !== uid) { n += s.res[u][k]; s.res[uid][k] += s.res[u][k]; s.res[u][k] = 0; }
        s.last.mono = { k, n };
      }
      break;
    }
    case 'bank': {
      if (!isHome(s)) fail(s.phase === 'roll' ? 'Roll the dice first.' : 'Not now.');
      const r = ratio(s, uid, a.give);
      if (!RLIST.includes(a.give) || !RLIST.includes(a.get) || a.give === a.get) fail('Pick two different resources.');
      if (s.res[uid][a.give] < r) fail(`You need ${r} ${RNAME[a.give]}.`);
      if (!s.bank[a.get]) fail(`The bank has no ${RNAME[a.get]}.`);
      s.res[uid][a.give] -= r; s.bank[a.give] += r;
      give(s, uid, a.get, 1);
      s.last.bank = { give: a.give, n: r, get: a.get };
      break;
    }
    case 'offer': {
      if (s.phase !== 'main' || s.pairing) fail(s.pairing ? 'In a paired turn you can only trade with the bank.' : 'Roll first.');
      const g = a.give || {}, w = a.get || {};
      if (!count(g) || !count(w)) fail('Offer something and ask for something.');
      for (const [k, v] of Object.entries(g)) if (!RLIST.includes(k) || v < 0 || s.res[uid][k] < v) fail('You don’t have that to offer.');
      for (const [k, v] of Object.entries(w)) if (!RLIST.includes(k) || v < 0) fail('Pick resources to ask for.');
      const to = (Array.isArray(a.to) && a.to.length ? a.to : s.players).filter((u) => u !== uid && s.players.includes(u));
      if (!to.length) fail('Pick who to offer it to.');
      s.trade = { id: (s.trade?.id || 0) + 1, from: uid, give: g, get: w, to, acc: {}, rej: {} };
      break;
    }
    case 'cancel': s.trade = null; break;
    case 'confirm': {
      const t = s.trade;
      if (!t || !t.acc[a.with]) fail('They haven’t accepted.');
      for (const [k, v] of Object.entries(t.give)) if (s.res[uid][k] < v) fail('You no longer have that.');
      for (const [k, v] of Object.entries(t.get)) if (s.res[a.with][k] < v) fail('They no longer have that.');
      for (const [k, v] of Object.entries(t.give)) { s.res[uid][k] -= v; s.res[a.with][k] += v; }
      for (const [k, v] of Object.entries(t.get)) { s.res[a.with][k] -= v; s.res[uid][k] += v; }
      s.last.traded = { with: a.with, give: t.give, get: t.get };
      s.trade = null;
      break;
    }
    case 'end': {
      if (s.phase !== 'main' || s.pairing) fail(s.phase === 'roll' ? 'Roll the dice first.' : 'Finish what you’re doing first.');
      s.dev[uid].push(...s.devNew[uid]); s.devNew[uid] = [];
      s.devPlayed = false; s.trade = null;
      if (s.paired && s.players.length >= 5) {
        // Paired turn (5–6 players): the player three seats on builds and trades with the bank.
        s.pair = (s.turn + 3) % s.players.length;
        s.pairing = true;
        s.phase = 'paired';
        s.last.pair = s.players[s.pair];
      } else {
        s.turn = (s.turn + 1) % s.players.length;
        s.phase = 'roll';
      }
      s.ev++;
      return s;
    }
    case 'endpair': {
      if (s.phase !== 'paired') fail('Finish what you’re doing first.');
      s.dev[uid].push(...s.devNew[uid]); s.devNew[uid] = [];
      s.devPlayed = false;
      s.pairing = false; s.pair = null;
      s.turn = (s.turn + 1) % s.players.length;
      s.phase = 'roll';
      s.ev++;
      return s;
    }
    default: fail('Unknown action');
  }
  s.ev++;
  checkWin(s);
  return s;
}

export function result(s) {
  if (s.phase !== 'over') return null;
  return { winners: [s.winner], sub: `${vp(s, s.winner)} victory points`, scores: Object.fromEntries(s.players.map((u) => [u, vp(s, u)])), emoji: '🏝️', delay: 1500 };
}
export function toAct(s) {
  if (s.phase === 'over') return [];
  if (s.phase === 'discard') return Object.keys(s.discard);
  return [actor(s)];
}
export function removePlayer(s0, uid) {
  const s = JSON.parse(JSON.stringify(s0));
  if (s.phase === 'over') return s;
  const i = s.players.indexOf(uid);
  if (i < 0) return s;
  for (const k of RLIST) { s.bank[k] += s.res[uid][k]; s.res[uid][k] = 0; }
  delete s.discard[uid];
  if (s.trade && (s.trade.from === uid)) s.trade = null;
  if (s.trade) { s.trade.to = s.trade.to.filter((x) => x !== uid); if (!s.trade.to.length) s.trade = null; }
  if (s.phase === 'setup') { s.setup.order = s.setup.order.filter((x) => x !== i).map((x) => (x > i ? x - 1 : x)); }
  const wasPairTurn = s.pairing && s.pair === i;
  const wasTurn = s.turn === i;
  s.players.splice(i, 1);
  if (s.players.length === 1) { s.winner = s.players[0]; s.phase = 'over'; return s; }
  if (s.pairing) {
    if (wasPairTurn || wasTurn || s.players.length < 5) {
      // End the paired turn and move on.
      s.pairing = false; s.pair = null;
      if (s.turn > i) s.turn--;
      s.turn = (wasTurn ? s.turn : s.turn + 1) % s.players.length;
      s.phase = 'roll'; s.devPlayed = false; s.stealFrom = [];
      s.ev++;
      return s;
    }
    if (s.pair > i) s.pair--;
  }
  if (s.turn > i) s.turn--;
  else if (wasTurn) { s.turn %= s.players.length; if (s.phase !== 'setup') { s.phase = 'roll'; s.devPlayed = false; s.stealFrom = []; } }
  if (s.phase === 'setup') { if (s.setup.step >= s.setup.order.length) { s.phase = 'roll'; s.turn = 0; } else { s.turn = s.setup.order[s.setup.step]; s.setup.need = 'settlement'; s.setup.last = null; } }
  if (s.phase === 'discard' && !Object.keys(s.discard).length) s.phase = 'robber';
  if (s.phase === 'steal') { s.stealFrom = s.stealFrom.filter((x) => x !== uid); if (!s.stealFrom.length) s.phase = s.afterRobber; }
  s.ev++;
  return s;
}

// ───────────── art ─────────────
// Bright terrain: [light, dark] gradient stops per terrain.
const TCOL = { forest: ['#3fbf5f', '#13702f'], hills: ['#ff9a57', '#c9461f'], pasture: ['#b8f06a', '#5fb83a'], fields: ['#ffe066', '#f4a21a'], mountains: ['#b7c3d9', '#5d6b86'], desert: ['#fff1bf', '#efc96b'] };
export const RCOL = { B: '#e8590c', L: '#2b8a3e', W: '#74b816', G: '#f59f00', O: '#5c677d' };
const RCOL2 = { B: '#ff922b', L: '#51cf66', W: '#a9e34b', G: '#ffd43b', O: '#a5b4c8' };
function terrainArt(t, cx, cy, r, seed) {
  const k = r / 60;
  const tr = (x, y, sc = 1) => `translate(${(cx + x * k).toFixed(1)} ${(cy + y * k).toFixed(1)}) scale(${(k * sc).toFixed(3)})`;
  const pine = (x, y, sc = 1) => `<g transform="${tr(x, y, sc)}"><ellipse cx="2" cy="15" rx="10" ry="3" fill="rgba(0,0,0,.18)"/><rect x="-2" y="7" width="4" height="8" rx="1" fill="#7a4a24"/><path d="M0-20 13 9H-13z" fill="#16692f"/><path d="M0-25 10-3H-10z" fill="#23913f"/><path d="M0-25 4-15 0-13z" fill="#5fd47c" opacity=".7"/></g>`;
  const oak = (x, y, sc = 1) => `<g transform="${tr(x, y, sc)}"><ellipse cx="2" cy="14" rx="10" ry="3" fill="rgba(0,0,0,.18)"/><rect x="-2" y="2" width="4" height="12" rx="1" fill="#7a4a24"/><circle cx="0" cy="-5" r="11" fill="#2f9e44"/><circle cx="-6" cy="-1" r="7" fill="#37b24d"/><circle cx="5" cy="-9" r="5" fill="#69db7c" opacity=".8"/></g>`;
  const sheep = (x, y, f = 1) => `<g transform="${tr(x, y)} scale(${f} 1)"><ellipse cx="1" cy="9" rx="10" ry="2.6" fill="rgba(0,0,0,.15)"/><path d="M-5 5v5M4 5v5" stroke="#343a40" stroke-width="2" stroke-linecap="round"/><g fill="#fff" stroke="#ced4da" stroke-width=".8"><circle cx="-6" cy="0" r="5"/><circle cx="0" cy="-3" r="5.5"/><circle cx="5" cy="0" r="5"/><circle cx="-1" cy="3" r="5"/></g><ellipse cx="10" cy="-2" rx="3.6" ry="3" fill="#343a40"/><circle cx="11" cy="-3" r=".8" fill="#fff"/></g>`;
  const flower = (x, y, c) => `<circle cx="${(cx + x * k).toFixed(1)}" cy="${(cy + y * k).toFixed(1)}" r="${(1.6 * k).toFixed(2)}" fill="${c}"/>`;
  const wheat = (x, y, sc = 1) => `<g transform="${tr(x, y, sc)}"><path d="M0 14V-12M-4 14l3-20M4 14l-3-20" stroke="#b7791f" stroke-width="1.4" fill="none"/>${[-12, -7, -2].map((yy) => `<ellipse cx="-2.6" cy="${yy}" rx="2.4" ry="4" transform="rotate(-28 -2.6 ${yy})" fill="#ffd43b" stroke="#d4930d" stroke-width=".8"/><ellipse cx="2.6" cy="${yy}" rx="2.4" ry="4" transform="rotate(28 2.6 ${yy})" fill="#ffe066" stroke="#d4930d" stroke-width=".8"/>`).join('')}<path d="M-5 8q5 3 10 0" stroke="#a0522d" stroke-width="2" fill="none"/></g>`;
  const rows = () => [-30, -12, 6, 24].map((yy) => `<path d="M${(cx - 46 * k).toFixed(1)} ${(cy + yy * k).toFixed(1)}q${23 * k} ${-6 * k} ${46 * k} 0t${46 * k} 0" stroke="#e8a317" stroke-width="${(3 * k).toFixed(1)}" fill="none" opacity=".55"/>`).join('');
  const peak = (x, y, sc = 1, c = '#7a869c') => `<g transform="${tr(x, y, sc)}"><path d="M-20 12 0-18 20 12z" fill="${c}"/><path d="M0-18 20 12H4z" fill="rgba(0,0,0,.18)"/><path d="M-7-7 0-18 7-7 3-4 0-8-3-4z" fill="#fff"/></g>`;
  const ore = (x, y) => `<g transform="${tr(x, y)}"><path d="M-7 4-4-4 4-6 8 1 4 6z" fill="#495057"/><path d="M-4-4 4-6 1 0z" fill="#adb5bd"/><circle cx="3" cy="-1" r="1.2" fill="#e7f5ff"/></g>`;
  const bricks = (x, y) => `<g transform="${tr(x, y)}"><ellipse cx="1" cy="10" rx="14" ry="3" fill="rgba(0,0,0,.18)"/><g fill="#c92a2a" stroke="#7d1a0f" stroke-width="1"><rect x="-13" y="0" width="12" height="6" rx="1"/><rect x="1" y="0" width="12" height="6" rx="1"/><rect x="-6" y="-7" width="12" height="6" rx="1"/></g><g fill="#ff8787" opacity=".6"><rect x="-12" y="1" width="10" height="1.5"/><rect x="2" y="1" width="10" height="1.5"/><rect x="-5" y="-6" width="10" height="1.5"/></g></g>`;
  const clay = (x, y, sc = 1) => `<g transform="${tr(x, y, sc)}"><ellipse cx="0" cy="0" rx="16" ry="7" fill="#b34720"/><ellipse cx="-3" cy="-2" rx="9" ry="3.5" fill="#e8743b"/></g>`;
  switch (t) {
    case 'forest': return [pine(-24, -20), oak(16, -26, 0.9), pine(-34, 12, 0.9), oak(26, 8), pine(-4, 2, 1.05), pine(8, 30, 0.85), oak(-20, 32, 0.8)].join('');
    case 'pasture': return [flower(-30, -6, '#fff'), flower(8, -34, '#ffe066'), flower(30, 30, '#fff'), flower(-12, 36, '#ffd43b'), flower(34, -6, '#ffe066'),
      sheep(-20, -22), sheep(22, -18, -1), sheep(-26, 18, -1), sheep(20, 24), sheep(0, 34)].join('');
    case 'fields': return rows() + [wheat(-28, -22), wheat(-10, -30, 0.9), wheat(14, -28), wheat(30, -14, 0.9), wheat(-30, 18), wheat(28, 22, 0.95), wheat(0, 34, 0.85)].join('');
    case 'mountains': return [peak(-22, -18, 1, '#8391a9'), peak(18, -22, 1.2, '#717f98'), peak(-26, 22, 0.85, '#8b98ae'), peak(24, 22, 0.95, '#7c89a1'), ore(0, 36), ore(-4, 4)].join('');
    case 'hills': return [clay(-22, 26, 1.1), clay(26, -26), bricks(-22, -20), bricks(22, 18), bricks(4, 36), clay(30, 32, 0.6)].join('');
    case 'desert': return `<g transform="${tr(0, 0)}"><path d="M-44 20q22-16 44 0t44 0" stroke="#d9a53b" stroke-width="3" fill="none"/><path d="M-36-20q16-12 32 0" stroke="#d9a53b" stroke-width="3" fill="none"/><path d="M6 36q14-8 28 0" stroke="#d9a53b" stroke-width="2.5" fill="none"/>
<g transform="translate(24 -14)"><ellipse cx="0" cy="14" rx="9" ry="2.5" fill="rgba(0,0,0,.15)"/><g fill="#40a14a" stroke="#2b7a33" stroke-width="1"><rect x="-3.5" y="-16" width="7" height="30" rx="3.5"/><path d="M-3.5-2h-6v-9a3 3 0 0 1 6 0zM3.5 3h6v-11a3 3 0 0 0-6 0z"/></g></g><circle cx="-26" cy="4" r="4" fill="#c8a165"/><circle cx="-20" cy="7" r="2.5" fill="#b08850"/></g>`;
  }
  return '';
}
const pips = (n) => (n ? 6 - Math.abs(7 - n) : 0);

// Resource cards: full-colour fields with a bold picture.
const RICON = {
  B: '<g transform="translate(0 6)"><ellipse cx="80" cy="150" rx="62" ry="10" fill="rgba(0,0,0,.18)"/><g fill="#c92a2a" stroke="#6d1610" stroke-width="3"><rect x="22" y="104" width="56" height="28" rx="4"/><rect x="82" y="104" width="56" height="28" rx="4"/><rect x="52" y="72" width="56" height="28" rx="4"/><rect x="52" y="136" width="56" height="8" rx="2" opacity="0"/></g><g fill="#ffa8a8" opacity=".55"><rect x="26" y="108" width="48" height="5" rx="2"/><rect x="86" y="108" width="48" height="5" rx="2"/><rect x="56" y="76" width="48" height="5" rx="2"/></g></g>',
  L: '<ellipse cx="80" cy="156" rx="64" ry="9" fill="rgba(0,0,0,.18)"/><g stroke="#5c3317" stroke-width="3"><rect x="18" y="118" width="124" height="26" rx="13" fill="#a0612f"/><rect x="30" y="92" width="100" height="26" rx="13" fill="#b9733b"/><circle cx="31" cy="131" r="13" fill="#f3d9b1"/><circle cx="43" cy="105" r="13" fill="#f8e3c4"/></g><g fill="none" stroke="#c48a4a" stroke-width="2"><circle cx="31" cy="131" r="7"/><circle cx="43" cy="105" r="7"/></g><path d="M100 18 128 70H72z" fill="#2b8a3e" stroke="#1b5e20" stroke-width="3"/><path d="M100 6 122 46H78z" fill="#40c057" stroke="#1b5e20" stroke-width="3"/><rect x="96" y="70" width="8" height="18" fill="#7a4a24"/>',
  W: '<ellipse cx="80" cy="152" rx="56" ry="8" fill="rgba(0,0,0,.18)"/><path d="M56 122v26M72 124v26M94 124v26M110 122v26" stroke="#343a40" stroke-width="6" stroke-linecap="round"/><g fill="#fff" stroke="#adb5bd" stroke-width="2.5"><circle cx="48" cy="96" r="20"/><circle cx="74" cy="82" r="22"/><circle cx="102" cy="88" r="20"/><circle cx="114" cy="112" r="18"/><circle cx="84" cy="116" r="22"/><circle cx="56" cy="118" r="18"/></g><ellipse cx="132" cy="96" rx="15" ry="12" fill="#343a40"/><circle cx="137" cy="92" r="2.5" fill="#fff"/><path d="M122 86q-6-10 2-14" stroke="#343a40" stroke-width="4" fill="none" stroke-linecap="round"/>',
  G: '<ellipse cx="80" cy="156" rx="40" ry="7" fill="rgba(0,0,0,.18)"/><g stroke="#a86b00" stroke-width="2.5"><path d="M80 152V36M62 152 74 58M98 152 86 58" fill="none"/>' + [40, 58, 76, 94].map((y) => `<ellipse cx="71" cy="${y}" rx="7" ry="12" transform="rotate(-26 71 ${y})" fill="#ffd43b"/><ellipse cx="89" cy="${y}" rx="7" ry="12" transform="rotate(26 89 ${y})" fill="#ffe066"/>`).join('') + '</g><path d="M56 122q24 14 48 0" stroke="#8d5a2b" stroke-width="8" fill="none" stroke-linecap="round"/>',
  O: '<ellipse cx="80" cy="152" rx="66" ry="9" fill="rgba(0,0,0,.18)"/><g stroke="#343a40" stroke-width="3" stroke-linejoin="round"><path d="M16 146 50 80 84 146z" fill="#868e96"/><path d="M54 146 98 58 146 146z" fill="#adb5bd"/><path d="M84 88 98 58 112 88 104 84 98 92 92 84z" fill="#fff"/><path d="M36 146 64 110 94 146z" fill="#5c677d"/></g><g fill="#e7f5ff"><circle cx="70" cy="126" r="3"/><circle cx="110" cy="118" r="2.5"/><circle cx="124" cy="134" r="2"/></g>',
};
function resCard(k) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 224"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${RCOL2[k]}"/><stop offset="1" stop-color="${RCOL[k]}"/></linearGradient>
<radialGradient id="l" cx=".5" cy=".38" r=".6"><stop offset="0" stop-color="rgba(255,255,255,.75)"/><stop offset="1" stop-color="rgba(255,255,255,0)"/></radialGradient></defs>
<rect x="2" y="2" width="156" height="220" rx="14" fill="#fffaf0" stroke="#e9dcc0" stroke-width="3"/>
<rect x="9" y="9" width="142" height="206" rx="10" fill="url(#g)"/><rect x="9" y="9" width="142" height="170" rx="10" fill="url(#l)"/>${RICON[k]}
<rect x="16" y="182" width="128" height="26" rx="13" fill="rgba(0,0,0,.28)"/><text x="80" y="201" text-anchor="middle" font-family="Fredoka,Arial" font-weight="700" font-size="17" fill="#fff" letter-spacing="1">${RNAME[k].toUpperCase()}</text></svg>`;
}
const DEV = { K: ['Knight', '⚔️', '#7048e8', 'Move the robber and steal'], V: ['Victory Point', '🏛️', '#2b8a3e', '+1 point'], R: ['Road Building', '🛣️', '#e8590c', 'Build 2 free roads'], Y: ['Year of Plenty', '🌾', '#f08c00', 'Take any 2 resources'], M: ['Monopoly', '💰', '#c2255c', 'Take all of one resource'] };
function devCard(c) {
  const [name, ic, col, txt] = DEV[c];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 224"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff8e6"/><stop offset="1" stop-color="#f6e2b8"/></linearGradient></defs>
<rect x="2" y="2" width="156" height="220" rx="14" fill="url(#g)" stroke="${col}" stroke-width="4"/>
<rect x="10" y="10" width="140" height="36" rx="9" fill="${col}"/><text x="80" y="34" text-anchor="middle" font-family="Fredoka,Arial" font-weight="700" font-size="${name.length > 12 ? 14 : 16}" fill="#fff">${name.toUpperCase()}</text>
<circle cx="80" cy="112" r="48" fill="${col}" opacity=".16"/><circle cx="80" cy="112" r="48" fill="none" stroke="${col}" stroke-width="3" opacity=".5"/><text x="80" y="131" text-anchor="middle" font-size="56">${ic}</text>
<text x="80" y="196" text-anchor="middle" font-family="Nunito,Arial" font-weight="800" font-size="12.5" fill="#5c4a2e">${txt}</text></svg>`;
}
const resURL = (k) => svgURL('ct2:r' + k, () => resCard(k));
const devURL = (c) => svgURL('ct2:d' + c, () => devCard(c));
const resIcon = (k, size = 18) => h('img', { class: 'ricon', src: resURL(k), style: { width: size * 0.72 + 'px', height: size + 'px' }, alt: RNAME[k], title: RNAME[k] });

injectCSS('catan', `
.ct { height: 100%; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; overflow: hidden; background: radial-gradient(900px 500px at 50% 40%, color-mix(in srgb, #4dabf7 18%, var(--bg)), var(--bg)); }
.ct-top { display: flex; gap: 6px; overflow-x: auto; padding: 6px 8px; scrollbar-width: none; }
.ct-pl { display: flex; align-items: center; gap: 6px; background: var(--card); border-radius: 14px; padding: 4px 9px 4px 4px; flex: none; border: 3px solid transparent; box-shadow: inset 5px 0 0 var(--pc), var(--shadow); }
.ct-pl.turn { border-color: #ffd43b; }
.ct-pl.pairing { border-color: #74c0fc; }
.ct-pl .dot { width: 13px; height: 13px; border-radius: 50%; border: 2px solid rgba(0,0,0,.3); background: var(--pc); }
.ct-pl b { font: 600 13px var(--head); }
.ct-pl .st { font: 700 12px var(--body); color: var(--ink2); display: flex; gap: 6px; white-space: nowrap; }
.ct-pl .mc::before { content: ''; display: inline-block; width: 8px; height: 11px; border-radius: 2px; background: linear-gradient(160deg, #ffa94d, #e8590c); box-shadow: 0 0 0 1px #fff, 0 0 0 2px #c2410c; margin: 0 4px 0 2px; vertical-align: -1px; }
.ct-pl .mc.dv::before { background: linear-gradient(160deg, #b197fc, #7048e8); box-shadow: 0 0 0 1px #fff, 0 0 0 2px #5f3dc4; }
.ct-pl .vp { font: 700 17px var(--head); color: #fff; background: linear-gradient(135deg, #845ef7, #5f3dc4); border-radius: 10px; padding: 1px 8px; }
.ct-boardwrap { position: relative; min-height: 0; }
.ct-board { position: absolute; inset: 0 4px; width: calc(100% - 8px); height: 100%; touch-action: manipulation; }
.ct-board .spot { fill: #fff; stroke: #222; stroke-width: 2.5; opacity: .95; cursor: pointer; animation: spotPulse 1.1s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
@keyframes spotPulse { 50% { transform: scale(1.3); opacity: .65; } }
.ct-board .espot { stroke: #fff; stroke-width: 12; stroke-linecap: round; opacity: .8; cursor: pointer; animation: ePulse 1.1s ease-in-out infinite; }
@keyframes ePulse { 50% { opacity: .3; } }
.ct-board .hexhit { fill: transparent; cursor: pointer; }
.ct-board .hexhit.can { fill: rgba(255,255,255,.2); stroke: #fff; stroke-width: 3; stroke-dasharray: 8 6; }
.ct-board .tok.hot circle.disc { filter: drop-shadow(0 0 7px #ffd43b); stroke: #f59f00; stroke-width: 3; }
.ct-board .hexglow { fill: none; stroke: #ffe066; stroke-width: 7; opacity: 0; }
.ct-board .hexglow.on { animation: glowHex 1.6s ease-out; }
@keyframes glowHex { 0% { opacity: 0; } 20% { opacity: 1; } 100% { opacity: 0; } }
.ct-bottom { padding: 6px 8px calc(8px + var(--safe-b)); display: flex; flex-direction: column; gap: 6px; }
.ct-mid { display: flex; align-items: center; gap: 10px; justify-content: center; flex-wrap: wrap; }
.ct-dice { display: flex; gap: 10px; align-items: center; padding: 6px 12px; border-radius: 16px; background: linear-gradient(160deg, #8d5a2b, #4a2c14); box-shadow: inset 0 2px 8px rgba(0,0,0,.5), 0 3px 8px rgba(0,0,0,.25); }
.ct-dice .die { --ds: 38px; }
.ct-dice .sum { font: 700 24px var(--head); color: #fff; min-width: 28px; text-align: center; }
.cost-card { background: linear-gradient(160deg, #fff4d6, #f7d99a); color: #3d2b12; border-radius: 14px; padding: 7px 10px; box-shadow: 0 4px 10px rgba(0,0,0,.25); border: 3px solid #e0a43a; font: 800 12px var(--body); min-width: 190px; }
.cost-card h4 { font: 700 13px var(--head); text-align: center; margin-bottom: 4px; letter-spacing: .6px; color: #8a4b08; }
.cost-row { display: flex; align-items: center; gap: 4px; padding: 3px 4px; border-top: 1px dashed rgba(138,75,8,.3); }
.cost-row .lbl { flex: 1; display: flex; align-items: center; gap: 6px; }
.cost-row .lbl i { font-style: normal; font-size: 1.25em; }
.cost-row .ricon { border-radius: 3px; box-shadow: 0 1px 2px rgba(0,0,0,.3); }
.cost-row em { font-style: normal; font-size: .85em; color: #fff; background: #8a4b08; border-radius: 99px; padding: 0 6px; margin-left: 6px; }
.cost-row.can { background: rgba(64,192,87,.25); border-radius: 8px; }
.ct-hand { display: flex; gap: 6px; justify-content: center; align-items: flex-end; flex-wrap: wrap; min-height: 88px; --cw: 58px; }
@media (max-width: 370px) { .ct-hand { --cw: 52px; min-height: 80px; } }
.rstack { position: relative; width: var(--cw); height: calc(var(--cw) * 1.4); border: 0; background: none; padding: 0; }
.rstack img { position: absolute; width: var(--cw); height: calc(var(--cw) * 1.4); border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,.35); left: 0; }
.rstack .n { position: absolute; right: -7px; top: -8px; z-index: 9; background: #212529; color: #fff; font: 700 14px var(--head); border-radius: 99px; padding: 1px 8px; border: 2px solid #fff; }
.rstack.zero { opacity: .3; }
.devc { width: var(--cw); height: calc(var(--cw) * 1.4); border: 0; padding: 0; background: none; position: relative; }
.devc img { width: 100%; height: 100%; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,.35); }
button.devc:hover img { transform: translateY(-4px); }
.devc.new { opacity: .55; } .devc.new::after { content: 'new'; position: absolute; left: 50%; bottom: -8px; transform: translateX(-50%); font: 700 10px var(--head); background: var(--yellow); color: #3b2a00; border-radius: 99px; padding: 0 5px; }
.ct-acts { display: flex; gap: 6px; flex-wrap: wrap; justify-content: center; }
.ct-acts .btn.on { outline: 3px solid var(--ink); }
.ct-side { padding: 10px; display: flex; flex-direction: column; gap: 12px; }
.trade-grid { display: grid; grid-template-columns: auto auto 1fr 1fr; gap: 6px 10px; align-items: center; }
.trade-grid .have { font: 700 12px var(--body); color: var(--ink2); text-align: center; white-space: nowrap; }
.stepper { display: flex; align-items: center; gap: 6px; justify-content: center; }
.stepper button { width: 32px; height: 32px; border-radius: 9px; border: 2px solid var(--line); background: var(--card); font-weight: 800; }
.stepper b { min-width: 18px; text-align: center; font: 700 17px var(--head); }
.to-pick { display: flex; gap: 6px; flex-wrap: wrap; }
.to-pick button { display: flex; align-items: center; gap: 6px; border: 2px solid var(--line); background: var(--card); border-radius: 99px; padding: 3px 10px 3px 3px; font-weight: 800; font-size: 13px; }
.to-pick button.all { padding: 6px 12px; }
.to-pick button.on { border-color: var(--green); background: color-mix(in srgb, var(--green) 16%, var(--card)); }
.offer-card { background: var(--card); border: 2px solid var(--line); border-radius: 16px; padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; align-items: center; box-shadow: var(--shadow); }
.offer-card.forme { border-color: #40c057; box-shadow: 0 0 0 3px rgba(64,192,87,.25), var(--shadow); }
.offer-card .row { gap: 3px; flex-wrap: wrap; justify-content: center; }
.offer-line { display: flex; align-items: center; gap: 6px 8px; flex-wrap: wrap; justify-content: center; }
.offer-line .arrow { font: 700 12px var(--body); color: var(--ink2); }
.offer-card .mine { font: 700 12px var(--body); color: var(--ink2); display: flex; gap: 6px; align-items: center; flex-wrap: wrap; justify-content: center; }
.offer-card .mine span { display: inline-flex; align-items: center; gap: 2px; }
.offer-card .mine .short { color: var(--red); }
.res-pick { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; }
.res-pick button { border: 2px solid var(--line); border-radius: 12px; background: var(--card); padding: 6px 4px; display: flex; flex-direction: column; align-items: center; gap: 2px; font: 700 12px var(--body); }
.res-pick button small { color: var(--ink2); font-size: 11px; }
.res-pick button.on { border-color: var(--blue); background: color-mix(in srgb, var(--blue) 14%, var(--card)); }
.res-pick img { width: 38px; height: 53px; }
.ct-log { font: 700 13px var(--body); color: var(--ink2); text-align: center; min-height: 18px; }
.ct-log.me { color: var(--green-d); }
@media (min-width: 900px) {
  .ct { grid-template-columns: minmax(0, 1fr) 400px; grid-template-rows: auto minmax(0, 1fr) auto; }
  .ct-top { grid-column: 1; grid-row: 1; flex-wrap: wrap; } .ct-boardwrap { grid-column: 1; grid-row: 2; }
  .ct-hand { grid-column: 1; grid-row: 3; padding: 6px 10px 12px; --cw: 74px; min-height: 120px; }
  .ct-side { grid-column: 2; grid-row: 1 / span 3; overflow: auto; border-left: 1px solid var(--line); background: color-mix(in srgb, var(--card) 70%, transparent); }
  .ct-dice .die { --ds: 46px; } .ct-dice .sum { font-size: 30px; }
  .cost-card { font-size: 15px; padding: 10px 14px; }
  .cost-card h4 { font-size: 17px; margin-bottom: 6px; }
  .cost-row { padding: 6px 6px; gap: 5px; }
  .ct-side .ct-mid { flex-direction: column; align-items: stretch; }
  .ct-side .ct-dice { align-self: center; }
  .ct-log { font-size: 15px; }
  .ct-acts .btn.small { min-height: 42px; font-size: 15px; }
}
`);

// ───────────── view ─────────────
export function view() {
  const stage = new Stage();
  let root, ctx, prev = null, mode = null, els = {}, lastRolls = -1;
  const nm = (u) => (u === ctx.me ? 'You' : ctx.name(u));
  const col = (s, u) => COLORS[s.colors[u]];
  const wide = () => matchMedia('(min-width: 900px)').matches;

  function boardSVG(s) {
    const g = G(s);
    const { hexes, V, E, ports, SZ, bounds } = g;
    const me = ctx.me;
    const myTurn = ctx.playing && actor(s) === me;
    const Hh = bounds.y1 + 46, Ww = bounds.x1 + 52, a = Ww - Hh / Math.sqrt(3);
    const vb = [-(Ww + 8), -(Hh + 8), 2 * (Ww + 8), 2 * (Hh + 8)];
    const svg = S('svg', { viewBox: vb.join(' '), class: 'ct-board' });
    const sea = [[-Ww, 0], [-a, -Hh], [a, -Hh], [Ww, 0], [a, Hh], [-a, Hh]].map((p) => p.join(',')).join(' ');
    const waves = [];
    for (let i = 0; i < 14; i++) {
      const t = (i / 14) * Math.PI * 2, rx = (Ww - 18) * Math.cos(t), ry = (Hh - 16) * Math.sin(t) * 0.97;
      waves.push(`<path d="M${(rx - 12).toFixed(0)} ${ry.toFixed(0)}q6-5 12 0t12 0" stroke="#d0ebff" stroke-width="2.5" fill="none" opacity=".75"/>`);
    }
    svg.innerHTML = `<defs><radialGradient id="sea" cx=".5" cy=".5" r=".62"><stop offset="0" stop-color="#4dc3ff"/><stop offset=".7" stop-color="#1c86e0"/><stop offset="1" stop-color="#1257b0"/></radialGradient>
${Object.entries(TCOL).map(([t, [c1, c2]]) => `<radialGradient id="t-${t}" cx=".42" cy=".32" r=".85"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></radialGradient>`).join('')}
<filter id="sh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="2.5" stdDeviation="2" flood-opacity=".45"/></filter></defs>
<polygon points="${sea}" fill="url(#sea)" stroke="#f1c27d" stroke-width="16" stroke-linejoin="round"/>
<polygon points="${sea}" fill="none" stroke="#a5672f" stroke-width="5" stroke-linejoin="round"/>${waves.join('')}
${hexes.map((G0) => `<polygon points="${G0.corners.map((v) => `${V[v].x},${V[v].y}`).join(' ')}" fill="#f7dc94" stroke="#f7dc94" stroke-width="26" stroke-linejoin="round"/>`).join('')}`;
    // harbours: piers from the two coast corners out to a badge in the sea
    for (const p of ports) {
      const va = V[p.a], vb2 = V[p.b];
      const hx = hexes[p.hex];
      const mx = (va.x + vb2.x) / 2, my = (va.y + vb2.y) / 2;
      const dx = mx - hx.cx, dy = my - hx.cy, L = Math.hypot(dx, dy);
      const px = mx + dx / L * 36, py = my + dy / L * 36;
      const gp = S('g', { class: 'port' });
      const pier = (v) => { const ex = v.x + (px - v.x) * 0.55, ey = v.y + (py - v.y) * 0.55; return `<line x1="${v.x}" y1="${v.y}" x2="${ex}" y2="${ey}" stroke="#6b4423" stroke-width="9" stroke-linecap="round"/><line x1="${v.x}" y1="${v.y}" x2="${ex}" y2="${ey}" stroke="#c08a52" stroke-width="5" stroke-linecap="round" stroke-dasharray="4 3"/>`; };
      const rc = p.type === '3' ? '#ffffff' : RCOL2[p.type];
      gp.innerHTML = `${pier(va)}${pier(vb2)}<circle cx="${px}" cy="${py}" r="23" fill="${rc}" stroke="#6b4423" stroke-width="3" filter="url(#sh)"/>
${p.type === '3' ? `<text x="${px}" y="${py - 4}" text-anchor="middle" font-family="Fredoka,Arial" font-weight="700" font-size="13" fill="#1c7ed6">?</text><text x="${px}" y="${py + 12}" text-anchor="middle" font-family="Fredoka,Arial" font-weight="700" font-size="15" fill="#3d2b12">3:1</text>`
    : `<image href="${resURL(p.type)}" x="${px - 10}" y="${py - 21}" width="20" height="28"/><text x="${px}" y="${py + 17}" text-anchor="middle" font-family="Fredoka,Arial" font-weight="700" font-size="12" fill="#3d2b12">2:1</text>`}`;
      svg.appendChild(gp);
    }
    // hexes
    s.hexes.forEach((hx, i) => {
      const G0 = hexes[i];
      const pts = G0.corners.map((v) => `${V[v].x},${V[v].y}`).join(' ');
      const gg = S('g', { 'data-hex': i });
      const hot = s.dice[0] + s.dice[1] === hx.n && s.phase !== 'setup' && s.rolls > 0;
      const red = hx.n === 6 || hx.n === 8;
      gg.innerHTML = `<polygon points="${pts}" fill="url(#t-${hx.t})" stroke="#fff3c4" stroke-width="4" stroke-linejoin="round"/>${terrainArt(hx.t, G0.cx, G0.cy, SZ, i)}
${hx.n ? `<g class="tok${hot ? ' hot' : ''}" filter="url(#sh)"><circle class="disc" cx="${G0.cx}" cy="${G0.cy}" r="21" fill="#fff8e6" stroke="#d9b36c" stroke-width="2.5"/><text x="${G0.cx}" y="${G0.cy + 6}" text-anchor="middle" font-family="Fredoka,Georgia,serif" font-weight="700" font-size="${pips(hx.n) >= 4 ? 21 : 18}" fill="${red ? '#e03131' : '#3d2b12'}">${hx.n}</text>
${Array.from({ length: pips(hx.n) }, (_, k) => `<circle cx="${G0.cx + (k - (pips(hx.n) - 1) / 2) * 4.4}" cy="${G0.cy + 13.5}" r="1.7" fill="${red ? '#e03131' : '#3d2b12'}"/>`).join('')}</g>` : ''}
<polygon class="hexglow" points="${pts}"/>`;
      svg.appendChild(gg);
    });
    // roads
    for (const [e, u] of Object.entries(s.roads)) {
      const { a: ea, b: eb } = E[e];
      const va = V[ea], vb2 = V[eb];
      const x1 = va.x + (vb2.x - va.x) * 0.15, y1 = va.y + (vb2.y - va.y) * 0.15, x2 = va.x + (vb2.x - va.x) * 0.85, y2 = va.y + (vb2.y - va.y) * 0.85;
      const gg = S('g', { 'data-road': e });
      gg.innerHTML = `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#1d1d1d" stroke-width="12" stroke-linecap="round"/><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col(s, u)}" stroke-width="7.5" stroke-linecap="round"/><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="rgba(255,255,255,.35)" stroke-width="2" stroke-linecap="round" transform="translate(-1 -1.5)"/>`;
      svg.appendChild(gg);
    }
    // buildings
    for (const [v, x] of Object.entries(s.b)) {
      const p = V[v], c = col(s, x.u);
      const gg = S('g', { 'data-b': v, filter: 'url(#sh)' });
      gg.innerHTML = x.city
        ? `<g transform="translate(${p.x} ${p.y}) scale(1.45)"><path d="M-15 11V-4l8-8 8 8V-2h14v13z" fill="${c}" stroke="#1d1d1d" stroke-width="2.2" stroke-linejoin="round"/><path d="M-7-12 1-4H-15z" fill="rgba(255,255,255,.35)"/><rect x="-10" y="1" width="4" height="5" fill="#1d1d1d" opacity=".55"/><rect x="5" y="2" width="4" height="4" fill="#1d1d1d" opacity=".55"/></g>`
        : `<g transform="translate(${p.x} ${p.y}) scale(1.45)"><path d="M-9 9V-2l9-9 9 9V9z" fill="${c}" stroke="#1d1d1d" stroke-width="2.2" stroke-linejoin="round"/><path d="M0-11 9-2H-9z" fill="rgba(255,255,255,.35)"/><rect x="-2" y="2" width="4" height="7" fill="#1d1d1d" opacity=".5"/></g>`;
      svg.appendChild(gg);
    }
    // robber
    const R = hexes[s.robber];
    const rob = S('g', { class: 'robber', filter: 'url(#sh)' });
    rob.innerHTML = `<g transform="translate(${R.cx + 26} ${R.cy - 4})"><ellipse cx="0" cy="18" rx="11" ry="4" fill="#212529"/><path d="M-9 18c0-14 4-20 9-22-7-2-7-15 0-16 7 1 7 14 0 16 5 2 9 8 9 22z" fill="#495057" stroke="#212529" stroke-width="2"/><circle cx="-2.5" cy="-11" r="1.6" fill="#ffd43b"/><circle cx="2.5" cy="-11" r="1.6" fill="#ffd43b"/></g>`;
    svg.appendChild(rob);
    // interactive overlays
    const setupNeed = s.phase === 'setup' ? s.setup.need : null;
    const kind = myTurn ? (setupNeed || (s.phase === 'roads' ? 'road' : mode)) : null;
    if (myTurn && s.phase === 'robber') {
      s.hexes.forEach((_, i) => {
        if (i === s.robber) return;
        const pts = hexes[i].corners.map((v) => `${V[v].x},${V[v].y}`).join(' ');
        const p = S('polygon', { points: pts, class: 'hexhit can' });
        p.addEventListener('click', () => { sfx.play('build'); ctx.move({ type: 'robber', hex: i }); });
        svg.appendChild(p);
      });
    } else if (kind === 'road' || kind === 'settlement' || kind === 'city') {
      const spots = legalSpots(s, me, kind);
      if (kind === 'road') {
        for (const e of spots) {
          const { a: ea, b: eb } = E[e];
          const l = S('line', { x1: V[ea].x, y1: V[ea].y, x2: V[eb].x, y2: V[eb].y, class: 'espot' });
          l.addEventListener('click', () => { sfx.play('build'); ctx.move(s.phase === 'setup' ? { type: 'road', e } : { type: 'build', what: 'road', at: e }); if (s.phase !== 'roads') mode = null; });
          svg.appendChild(l);
        }
      } else {
        for (const v of spots) {
          const c = S('circle', { cx: V[v].x, cy: V[v].y, r: 10, class: 'spot' });
          c.addEventListener('click', () => { sfx.play('build'); ctx.move(s.phase === 'setup' ? { type: 'place', v } : { type: 'build', what: kind, at: v }); mode = null; });
          svg.appendChild(c);
        }
      }
    }
    return svg;
  }

  function costCard(s) {
    const me = ctx.me, r = s.res[me] || empty();
    const can = (c) => Object.entries(c).every(([k, v]) => r[k] >= v);
    const big = wide();
    const row = (ic, label, cost, pts) => h('div', { class: 'cost-row' + (ctx.playing && can(cost) ? ' can' : '') }, h('span', { class: 'lbl' }, h('i', null, ic), label),
      ...Object.entries(cost).flatMap(([k, v]) => Array.from({ length: v }, () => resIcon(k, big ? 30 : 19))), h('em', null, pts));
    return h('div', { class: 'cost-card' }, h('h4', null, 'BUILDING COSTS'),
      row('🛣️', 'Road', COST.road, '0'), row('🏠', 'Settlement', COST.settlement, '1 VP'), row('🏙️', 'City', COST.city, '2 VP'), row('🃏', 'Dev card', COST.dev, '?'));
  }

  function tradeSheet(s, { bankOnly = false } = {}) {
    const me = ctx.me;
    const give = empty(), get = empty();
    const others = s.players.filter((u) => u !== me);
    let to = new Set(others);
    const have = s.res[me];
    const body = h('div', { class: 'stack' });
    const paint = () => {
      body.replaceChildren(
        h('div', { class: 'label' }, 'Bank & harbours'),
        h('div', { class: 'res-pick' }, RLIST.map((k) => { const rt = ratio(s, me, k); return h('button', { disabled: have[k] < rt, title: `You have ${have[k]} ${RNAME[k]}`, onclick: async () => {
          const want = await pickRes(`Trade ${rt} ${RNAME[k]} for…`, RLIST.filter((x) => x !== k && s.bank[x] > 0));
          if (want) { sh.close(); sfx.play('coin'); ctx.move({ type: 'bank', give: k, get: want }); }
        } }, h('img', { src: resURL(k) }), `${rt}:1`, h('small', null, `have ${have[k]}`)); })),
        ...(bankOnly ? [h('p', { class: 'muted small' }, 'In a paired turn you can trade only with the bank.')] : [
          h('div', { class: 'label' }, 'Offer to'),
          h('div', { class: 'to-pick' },
            others.length > 1 ? h('button', { class: 'all' + (to.size === others.length ? ' on' : ''), onclick: () => { to = new Set(to.size === others.length ? [] : others); paint(); } }, 'Everyone') : null,
            others.map((u) => h('button', { class: to.has(u) ? 'on' : '', onclick: () => { if (to.has(u)) to.delete(u); else to.add(u); paint(); } },
              avatarEl(ctx.av(u), { size: 24 }), `${ctx.name(u)} · ${count(s.res[u])} cards`))),
          h('div', { class: 'trade-grid' }, h('span'), h('b', { class: 'have' }, 'You have'), h('b', { class: 'center' }, 'You give'), h('b', { class: 'center' }, 'You want'),
            ...RLIST.flatMap((k) => [resIcon(k, 34), h('span', { class: 'have' }, `${have[k]}`),
              h('div', { class: 'stepper' }, h('button', { onclick: () => { give[k] = Math.max(0, give[k] - 1); paint(); } }, '−'), h('b', null, give[k]), h('button', { disabled: give[k] >= have[k], onclick: () => { give[k] = Math.min(have[k], give[k] + 1); paint(); } }, '+')),
              h('div', { class: 'stepper' }, h('button', { onclick: () => { get[k] = Math.max(0, get[k] - 1); paint(); } }, '−'), h('b', null, get[k]), h('button', { onclick: () => { get[k] += 1; paint(); } }, '+'))]))]));
    };
    paint();
    const strip = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v > 0));
    const sh = sheet({
      title: bankOnly ? 'Trade with the bank' : 'Trade', body,
      actions: bankOnly ? [{ label: 'Close', kind: 'ghost' }] : [{ label: 'Close', kind: 'ghost' }, { label: 'Send offer', kind: 'green', onClick: () => {
        if (!count(give) || !count(get)) { ctx.toast('Pick what you give and what you want'); return true; }
        if (!to.size) { ctx.toast('Pick who to offer it to'); return true; }
        ctx.move({ type: 'offer', give: strip(give), get: strip(get), to: [...to] });
      } }],
    });
  }
  function pickRes(title, opts, n = 1) {
    return new Promise((res) => {
      let done = false;
      const picked = [];
      const body = h('div', { class: 'res-pick' });
      const paint = () => body.replaceChildren(...opts.map((k) => h('button', { class: picked.includes(k) && n === 1 ? 'on' : '', onclick: () => { picked.push(k); if (picked.length >= n) { done = true; sh.close(); res(n === 1 ? k : picked); } else paint(); } }, h('img', { src: resURL(k) }), RNAME[k], n > 1 ? `${picked.filter((x) => x === k).length || ''}` : '')));
      paint();
      const sh = sheet({ title, body, onClose: () => { if (!done) res(null); } });
    });
  }
  function discardSheet(s) {
    const me = ctx.me, need = s.discard[me];
    const d = empty();
    const body = h('div', { class: 'stack' });
    const paint = () => body.replaceChildren(h('p', { class: 'muted' }, `A 7 was rolled and you hold more than 7 cards. Discard ${need}.`),
      h('div', { class: 'trade-grid', style: { gridTemplateColumns: 'auto 1fr' } }, ...RLIST.flatMap((k) => [resIcon(k, 34), h('div', { class: 'stepper' },
        h('button', { onclick: () => { d[k] = Math.max(0, d[k] - 1); paint(); } }, '−'), h('b', null, `${d[k]} / ${s.res[me][k]}`), h('button', { onclick: () => { if (count(d) < need) d[k] = Math.min(s.res[me][k], d[k] + 1); paint(); } }, '+'))])),
      h('button', { class: 'btn green', disabled: count(d) !== need, onclick: () => { sh.close(); ctx.move({ type: 'discard', res: d }); } }, `Discard ${count(d)}/${need}`));
    paint();
    const sh = sheet({ title: 'Discard half', body, dismiss: false });
    return sh;
  }

  let discardOpen = null;
  function draw(s, { holdDice } = {}) {
    const me = ctx.me;
    const cur = actor(s);
    const myTurn = ctx.playing && cur === me;
    const home = s.pairing ? 'paired' : 'main';
    if (s.phase !== home) mode = null;
    const top = h('div', { class: 'ct-top' }, s.players.map((u) => h('div', { class: 'ct-pl' + (s.players[s.turn] === u && s.phase !== 'over' ? ' turn' : '') + (s.pairing && s.players[s.pair] === u ? ' pairing' : ''), 'data-uid': u, style: { '--pc': col(s, u) } },
      avatarEl(ctx.av(u), { size: 30 }), h('span', { class: 'dot' }),
      h('div', null, h('b', null, nm(u)), h('div', { class: 'st' }, h('span', { class: 'mc', title: 'Resource cards' }, count(s.res[u])), h('span', { class: 'mc dv', title: 'Development cards' }, s.dev[u].length + s.devNew[u].length), `⚔️${s.knights[u]}`, s.longest === u ? '🛣️' : '', s.army === u ? '🛡️' : '')),
      h('span', { class: 'vp', title: 'Victory points' }, u === me ? vp(s, u) : publicVp(s, u)))));
    const boardwrap = h('div', { class: 'ct-boardwrap' }, boardSVG(s));
    // dice
    const d1 = dieEl(s.dice[0], 'red'), d2 = dieEl(s.dice[1], 'yellow');
    els.d1 = d1; els.d2 = d2;
    const sumEl = h('span', { class: 'sum' }, holdDice || s.phase === 'setup' || !s.rolls ? '' : s.dice[0] + s.dice[1]);
    els.sum = sumEl;
    const dice = h('div', { class: 'ct-dice' }, d1, d2, sumEl);
    // hand
    const r = s.res[me] || empty();
    const hand = ctx.playing ? h('div', { class: 'ct-hand' },
      RLIST.map((k) => h('div', { class: 'rstack' + (r[k] ? '' : ' zero'), title: `${r[k]} ${RNAME[k]}` }, Array.from({ length: Math.min(4, Math.max(1, r[k])) }, (_, i) => h('img', { src: resURL(k), style: { top: -i * 3 + 'px', left: i * 2 + 'px' } })), h('span', { class: 'n' }, r[k]))),
      s.dev[me].map((c) => h('button', { class: 'devc', title: DEV[c][0], onclick: () => playDev(s, c) }, h('img', { src: devURL(c) }))),
      s.devNew[me].map((c) => h('div', { class: 'devc new', title: DEV[c][0] + ' (bought this turn)' }, h('img', { src: devURL(c) })))) : h('div', { class: 'ct-hand' });
    // actions
    const acts = [];
    let hint = '';
    if (s.phase === 'setup') hint = myTurn ? (s.setup.need === 'settlement' ? 'Tap a glowing corner to place a settlement' : 'Now tap an edge for its road') : `${nm(cur)} is placing a ${s.setup.need}…`;
    else if (s.phase === 'discard') hint = s.discard[me] ? `Discard ${s.discard[me]} cards` : `Waiting for ${Object.keys(s.discard).map(nm).join(', ')} to discard…`;
    else if (s.phase === 'robber') hint = myTurn ? 'Move the robber: tap a hex' : `${nm(cur)} is moving the robber…`;
    else if (s.phase === 'roads') hint = myTurn ? `Road Building: place ${s.free} free road${s.free > 1 ? 's' : ''}` : `${nm(cur)} is building roads…`;
    else if (s.phase === 'paired') hint = myTurn ? 'Paired turn: build, buy or trade with the bank, then tap Done' : `${nm(cur)} has a paired turn (build & bank trades)…`;
    else if (s.phase === 'roll' && s.rolls === 0 && s.start === 'beginner' && !s.pairing) hint = myTurn ? 'Rulebook set-up done. Roll to start!' : `${nm(cur)} rolls first`;
    else if (!myTurn && s.phase !== 'over') hint = `${nm(cur)}’s turn`;
    if (myTurn && s.phase === 'roll') {
      acts.push(h('button', { class: 'btn big red', onclick: () => ctx.move({ type: 'roll' }) }, '🎲 Roll dice'));
      if (s.dev[me].includes('K') && !s.devPlayed) acts.push(h('button', { class: 'btn purple', onclick: () => playDev(s, 'K') }, '⚔️ Knight first'));
    }
    if (myTurn && s.phase === 'steal') {
      acts.push(h('div', { class: 'hint' }, 'Steal from:'), ...s.stealFrom.map((u) => h('button', { class: 'btn small blue', onclick: () => ctx.move({ type: 'steal', from: u }) }, avatarEl(ctx.av(u), { size: 22 }), ` ${ctx.name(u)} (${count(s.res[u])})`)));
    }
    if (myTurn && s.phase === home) {
      const can = (c) => Object.entries(c).every(([k, v]) => r[k] >= v);
      const b = (k, label, cost) => h('button', { class: 'btn small ' + (mode === k ? 'yellow on' : 'ghost'), disabled: !can(cost) || !legalSpots(s, me, k).length, onclick: () => { mode = mode === k ? null : k; draw(s); } }, label);
      acts.push(b('road', '🛣️ Road', COST.road), b('settlement', '🏠 Settlement', COST.settlement), b('city', '🏙️ City', COST.city),
        h('button', { class: 'btn small ghost', disabled: !can(COST.dev) || !s.devDeck.length, onclick: () => { sfx.play('card'); ctx.move({ type: 'buy' }); } }, '🃏 Dev card'),
        h('button', { class: 'btn small blue', onclick: () => tradeSheet(s, { bankOnly: s.pairing }) }, s.pairing ? '🏦 Bank' : '🤝 Trade'),
        s.pairing ? h('button', { class: 'btn small green', onclick: () => { mode = null; ctx.move({ type: 'endpair' }); } }, 'Done ➜')
          : h('button', { class: 'btn small green', onclick: () => { mode = null; ctx.move({ type: 'end' }); } }, 'End turn ➜'));
      if (mode) hint = `Tap a glowing ${mode === 'road' ? 'edge' : 'corner'} to build`;
    }
    // trade offer panel
    let offer = null;
    if (s.trade) {
      const t = s.trade;
      const to = t.to || s.players.filter((u) => u !== t.from);
      const list = (o) => h('div', { class: 'row' }, Object.entries(o).flatMap(([k, v]) => Array.from({ length: v }, () => resIcon(k, 28))));
      const isMine = t.from === me;
      const forMe = to.includes(me);
      const toTxt = to.length === s.players.length - 1 ? 'everyone' : to.map(nm).join(', ');
      let foot = null;
      if (isMine) {
        foot = h('div', { class: 'row gap', style: { flexWrap: 'wrap', justifyContent: 'center' } }, ...to.map((u) => t.acc[u] ? h('button', { class: 'btn small green', onclick: () => { sfx.play('coin'); ctx.move({ type: 'confirm', with: u }); } }, `Trade with ${ctx.name(u)}`) : h('small', { class: 'muted' }, `${ctx.name(u)}: ${t.rej[u] ? 'no' : '…'}`)), h('button', { class: 'btn small ghost', onclick: () => ctx.move({ type: 'cancel' }) }, 'Cancel'));
      } else if (forMe && ctx.playing) {
        const mineRes = s.res[me];
        const short = Object.entries(t.get).some(([k, v]) => mineRes[k] < v);
        foot = h('div', { class: 'offer-line' },
          h('div', { class: 'mine' }, 'You have:', ...Object.keys(t.get).map((k) => h('span', { class: mineRes[k] < t.get[k] ? 'short' : '' }, resIcon(k, 18), ` ${mineRes[k]}`))),
          h('button', { class: 'btn small green', disabled: !!t.acc[me] || short, onclick: () => ctx.move({ type: 'accept' }) }, t.acc[me] ? 'Accepted ✓' : short ? 'Not enough' : 'Accept'), h('button', { class: 'btn small ghost', disabled: !!t.rej[me], onclick: () => ctx.move({ type: 'reject' }) }, 'No thanks'));
      }
      offer = h('div', { class: 'offer-card' + (forMe && !isMine ? ' forme' : '') },
        h('div', { class: 'offer-line' }, h('b', null, `${nm(t.from)} offer${isMine ? '' : 's'} ${isMine ? toTxt : forMe ? (to.length > 1 ? 'you & others' : 'you') : toTxt}:`), list(t.give), h('span', { class: 'arrow' }, 'for'), list(t.get)), foot);
    }
    const log = h('div', { class: 'ct-log' + (myTurn ? ' me' : '') }, hint);
    const mid = h('div', { class: 'ct-mid' }, dice, costCard(s));
    const actsEl = h('div', { class: 'ct-acts' }, acts);
    if (wide()) root.replaceChildren(h('div', { class: 'ct' }, top, boardwrap, hand, h('div', { class: 'ct-side' }, log, offer, mid, actsEl)));
    else root.replaceChildren(h('div', { class: 'ct' }, top, boardwrap, h('div', { class: 'ct-bottom' }, log, offer, mid, hand, actsEl)));
    // discard prompt
    if (s.phase === 'discard' && s.discard[me] && ctx.playing) { if (!discardOpen) discardOpen = discardSheet(s); }
    else if (discardOpen) { discardOpen.close(); discardOpen = null; }
  }

  async function playDev(s, c) {
    if (ctx.me !== actor(s)) { ctx.toast('Play development cards on your turn'); return; }
    const a = { type: 'play', card: c };
    if (c === 'V') { ctx.toast('Victory points count automatically'); return; }
    if (c === 'Y') { a.res = await pickRes('Year of Plenty: pick 2', RLIST, 2); if (!a.res) return; }
    if (c === 'M') { a.res = await pickRes('Monopoly: take all of…', RLIST); if (!a.res) return; }
    sfx.play('card');
    ctx.move(a);
  }

  async function update(s, skip) {
    const p = prev;
    prev = s;
    if (skip || !p) { lastRolls = s.rolls; draw(s); return; }
    const L = s.last || {};
    if (s.rolls !== lastRolls && s.rolls > (p.rolls || 0)) {
      lastRolls = s.rolls;
      // dice tumble for ~1.7s before the result is shown
      draw(p, { holdDice: true });
      await Promise.all([rollDie(els.d1, s.dice[0], { duration: 1700 }), rollDie(els.d2, s.dice[1], { duration: 1750 })]);
      const sum = s.dice[0] + s.dice[1];
      els.sum.textContent = sum;
      els.sum.animate([{ transform: 'scale(2)' }, { transform: 'scale(1)' }], { duration: 350 });
      await wait(250);
      draw(s);
      if (sum === 7) { banner('7! Robber 🦹', '', 1300); sfx.play('bad'); }
      else {
        root.querySelectorAll('.ct-board [data-hex]').forEach((gg) => { const i = +gg.dataset.hex; if (s.hexes[i].n === sum && i !== s.robber) gg.querySelector('.hexglow')?.classList.add('on'); });
        const mine = L.got?.[ctx.me];
        if (mine && Object.keys(mine).length) { banner('+ ' + Object.entries(mine).map(([k, v]) => `${v} ${RNAME[k]}`).join(', '), 'green', 1200); sfx.play('coin'); }
      }
      return;
    }
    draw(s);
    if (s.ev === p.ev) return;
    if (L.build) { sfx.play('build'); const sel2 = L.build.kind === 'road' ? `[data-road="${L.build.at}"]` : `[data-b="${L.build.at}"]`; root.querySelector('.ct-board ' + sel2)?.animate([{ transform: 'translateY(-30px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 400, easing: 'cubic-bezier(.2,1.4,.4,1)' }); }
    if (L.longest) banner(`🛣️ Longest Road: ${nm(L.longest)}`, 'gold', 1300);
    if (L.army) banner(`🛡️ Largest Army: ${nm(L.army)}`, 'gold', 1300);
    if (L.played) banner(`${nm(L.u)} played ${DEV[L.played][0]} ${DEV[L.played][1]}`, 'blue', 1200);
    if (L.mono) banner(`💰 ${nm(L.u)} took ${L.mono.n} ${RNAME[L.mono.k]}`, '', 1300);
    if (L.stole) banner(L.stole.from === ctx.me ? `${nm(L.u)} stole your ${RNAME[L.stole.k] || 'card'}!` : L.u === ctx.me ? `You stole ${RNAME[L.stole.k] || 'nothing'}` : `${nm(L.u)} stole from ${nm(L.stole.from)}`, '', 1200);
    if (L.traded) { banner('🤝 Trade done', 'green', 900); sfx.play('coin'); }
    if (L.got && s.phase === 'setup') { const gg = L.got[ctx.me]; if (gg && Object.keys(gg).length) banner('Starting cards: ' + Object.entries(gg).map(([k, v]) => `${v} ${RNAME[k]}`).join(', '), 'green', 1400); }
    if (s.trade && (!p.trade || p.trade.id !== s.trade.id) && s.trade.from !== ctx.me && (s.trade.to || []).includes(ctx.me)) { sfx.play('pop'); }
    if (s.pairing && !p.pairing) banner(s.players[s.pair] === ctx.me ? 'Your paired turn 🔁' : `${nm(s.players[s.pair])}: paired turn`, 'blue', 1000);
    if (s.phase === 'roll' && p.phase !== 'roll' && s.players[s.turn] === ctx.me && p.phase !== 'setup') banner('Your turn — roll!', 'blue', 900);
    if (s.phase === 'roll' && p.phase === 'setup') banner('Let’s play! 🎲', 'gold', 1100);
  }

  return {
    render(r, s, c) { if (root !== r) { prev = null; stage.reset(); } root = r; ctx = c; stage.run((skip) => update(s, skip)); },
    destroy() { stage.reset(); discardOpen?.close(); },
  };
}
