// Catan on the rulebook's beginner board: settle, roll, trade, build, develop. First to 10.
import { fail, shuffle } from '../util.js';
import { h, s as S, injectCSS, svgURL, Stage, wait, sheet } from '../ui.js';
import { avatarEl } from '../avatars.js';
import { sfx, banner, dieEl, rollDie, setDie } from '../fx.js';

// ───────────── board geometry ─────────────
const ROWS = [[-2, [0, 1, 2]], [-1, [-1, 0, 1, 2]], [0, [-2, -1, 0, 1, 2]], [1, [-2, -1, 0, 1]], [2, [-2, -1, 0]]];
// Beginner setup from the rulebook (row by row, top to bottom)
const BEGIN = [['mountains', 10], ['pasture', 2], ['forest', 9], ['fields', 12], ['hills', 6], ['pasture', 4], ['hills', 10],
  ['fields', 9], ['forest', 11], ['desert', 0], ['forest', 3], ['mountains', 8], ['forest', 8], ['mountains', 3], ['fields', 4], ['pasture', 5],
  ['hills', 5], ['fields', 6], ['pasture', 11]];
export const RES = { forest: 'L', hills: 'B', pasture: 'W', fields: 'G', mountains: 'O', desert: null };
export const RNAME = { B: 'Brick', L: 'Lumber', W: 'Wool', G: 'Grain', O: 'Ore' };
export const RLIST = ['B', 'L', 'W', 'G', 'O'];
// Harbours: [hex index, corner a, corner b, type] (corners 0 = top, clockwise). '3' = 3:1 any; letters = 2:1 that resource.
const HARBORS = [[0, 5, 0, '3'], [1, 0, 1, 'G'], [2, 1, 2, 'O'], [11, 1, 2, '3'], [15, 2, 3, 'W'], [18, 3, 4, '3'], [16, 3, 4, '3'], [12, 4, 5, 'B'], [7, 5, 0, 'L']];
export const COST = { road: { B: 1, L: 1 }, settlement: { B: 1, L: 1, W: 1, G: 1 }, city: { G: 2, O: 3 }, dev: { W: 1, G: 1, O: 1 } };
const LIMIT = { road: 15, settlement: 5, city: 4 };

export const GEO = (() => {
  const SZ = 60, hexes = [], V = [], E = [], vkey = new Map(), ekey = new Map();
  const vid = (x, y) => {
    const k = `${Math.round(x)},${Math.round(y)}`;
    if (!vkey.has(k)) { vkey.set(k, V.length); V.push({ x, y, hexes: [], adj: [], edges: [], port: null }); }
    return vkey.get(k);
  };
  for (const [r, qs] of ROWS) for (const q of qs) {
    const cx = SZ * Math.sqrt(3) * (q + r / 2), cy = SZ * 1.5 * r;
    const corners = [];
    for (let i = 0; i < 6; i++) { const a = (60 * i - 90) * Math.PI / 180; corners.push(vid(cx + SZ * Math.cos(a), cy + SZ * Math.sin(a))); }
    hexes.push({ q, r, cx, cy, corners });
  }
  hexes.forEach((hx, hi) => {
    hx.corners.forEach((v) => V[v].hexes.push(hi));
    for (let i = 0; i < 6; i++) {
      const a = hx.corners[i], b = hx.corners[(i + 1) % 6];
      const k = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (!ekey.has(k)) { ekey.set(k, E.length); E.push({ a: Math.min(a, b), b: Math.max(a, b) }); V[a].adj.push(b); V[b].adj.push(a); V[a].edges.push(E.length - 1); V[b].edges.push(E.length - 1); }
    }
  });
  const ports = HARBORS.map(([hi, ca, cb, type]) => {
    const hx = hexes[hi], a = hx.corners[ca], b = hx.corners[cb];
    V[a].port = type; V[b].port = type;
    return { a, b, type, hex: hi };
  });
  const edgeOf = (a, b) => ekey.get(a < b ? `${a}-${b}` : `${b}-${a}`);
  return { SZ, hexes, V, E, ports, edgeOf };
})();

// ───────────── engine ─────────────
const COLORS = ['#e03131', '#1c7ed6', '#f8f9fa', '#f76707'];
const CNAME = ['Red', 'Blue', 'White', 'Orange'];
const empty = () => ({ B: 0, L: 0, W: 0, G: 0, O: 0 });
const count = (r) => RLIST.reduce((t, k) => t + (r[k] || 0), 0);

export function setup(players, opts = {}, { rng = Math.random } = {}) {
  if (players.length < 2 || players.length > 4) fail('Catan is for 2–4 players.');
  const devDeck = shuffle([...Array(14).fill('K'), ...Array(5).fill('V'), 'R', 'R', 'Y', 'Y', 'M', 'M'], rng);
  const n = players.length;
  return {
    players, colors: Object.fromEntries(players.map((u, i) => [u, i])), target: Number(opts.target || 10), friendly: !!opts.friendly,
    hexes: BEGIN.map(([t, num]) => ({ t, n: num })), robber: 9, b: {}, roads: {},
    res: Object.fromEntries(players.map((u) => [u, empty()])), dev: Object.fromEntries(players.map((u) => [u, []])), devNew: Object.fromEntries(players.map((u) => [u, []])),
    knights: Object.fromEntries(players.map((u) => [u, 0])), devDeck, bank: { B: 19, L: 19, W: 19, G: 19, O: 19 },
    longest: null, army: null, roadLen: Object.fromEntries(players.map((u) => [u, 0])),
    phase: 'setup', setup: { step: 0, need: 'settlement', last: null, order: [...Array(n).keys(), ...[...Array(n).keys()].reverse()] },
    turn: 0, dice: [3, 4], rolls: 0, discard: {}, trade: null, free: 0, stealFrom: [], afterRobber: 'main', devPlayed: false, ev: 0, last: null, winner: null, deal: 1,
  };
}

const owner = (s, v) => s.b[v]?.u;
function canSettle(s, v, u, setupPhase) {
  if (s.b[v]) return false;
  if (GEO.V[v].adj.some((w) => s.b[w])) return false;
  if (setupPhase) return true;
  return GEO.V[v].edges.some((e) => s.roads[e] === u);
}
function canRoad(s, e, u, fromV) {
  if (s.roads[e] != null) return false;
  const { a, b } = GEO.E[e];
  if (fromV != null) return a === fromV || b === fromV;
  return [a, b].some((v) => {
    if (owner(s, v) === u) return true;
    if (owner(s, v) && owner(s, v) !== u) return false;
    return GEO.V[v].edges.some((x) => x !== e && s.roads[x] === u);
  });
}
const pieces = (s, u, kind) => (kind === 'road' ? Object.values(s.roads).filter((x) => x === u).length : Object.values(s.b).filter((x) => x.u === u && !!x.city === (kind === 'city')).length);
export function legalSpots(s, u, kind) {
  if (LIMIT[kind] && pieces(s, u, kind) >= LIMIT[kind]) return [];
  if (kind === 'settlement') return GEO.V.map((_, v) => v).filter((v) => canSettle(s, v, u, s.phase === 'setup'));
  if (kind === 'city') return Object.entries(s.b).filter(([, x]) => x.u === u && !x.city).map(([v]) => +v);
  if (kind === 'road') return GEO.E.map((_, e) => e).filter((e) => canRoad(s, e, u, s.phase === 'setup' ? s.setup.last : null));
  return [];
}
function longestFor(s, u) {
  const mine = Object.keys(s.roads).filter((e) => s.roads[e] === u).map(Number);
  let best = 0;
  const dfs = (v, used, len) => {
    best = Math.max(best, len);
    if (len > 0 && owner(s, v) && owner(s, v) !== u) return;
    for (const e of GEO.V[v].edges) {
      if (s.roads[e] !== u || used.has(e)) continue;
      used.add(e);
      const { a, b } = GEO.E[e];
      dfs(a === v ? b : a, used, len + 1);
      used.delete(e);
    }
  };
  const starts = new Set(mine.flatMap((e) => [GEO.E[e].a, GEO.E[e].b]));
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
  const u = s.players[s.turn];
  if (vp(s, u) >= s.target) { s.winner = u; s.phase = 'over'; }
}
function pay(s, u, cost) {
  for (const [k, v] of Object.entries(cost)) if ((s.res[u][k] || 0) < v) fail(`You need ${Object.entries(cost).map(([a, b]) => `${b} ${RNAME[a]}`).join(' + ')}.`);
  for (const [k, v] of Object.entries(cost)) { s.res[u][k] -= v; s.bank[k] += v; }
}
function give(s, u, k, n) { const g = Math.min(n, s.bank[k]); s.bank[k] -= g; s.res[u][k] += g; return g; }
export function ratio(s, u, k) {
  let r = 4;
  for (const [v, x] of Object.entries(s.b)) {
    if (x.u !== u) continue;
    const p = GEO.V[v].port;
    if (p === '3') r = Math.min(r, 3);
    if (p === k) r = 2;
  }
  return r;
}
function produce(s, sum) {
  const owed = {};
  s.hexes.forEach((hx, hi) => {
    if (hx.n !== sum || hi === s.robber || !RES[hx.t]) return;
    for (const v of GEO.hexes[hi].corners) {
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
    for (const u of ps) { const g = give(s, u, k, per[u]); if (g) { got[u] = got[u] || {}; got[u][k] = g; } }
  }
  return got;
}
function stealTargets(s, hex, me) {
  const us = new Set(GEO.hexes[hex].corners.map((v) => owner(s, v)).filter((u) => u && u !== me && count(s.res[u]) > 0));
  return [...us].filter((u) => !s.friendly || publicVp(s, u) > 2);
}
function doSteal(s, me, victim, rng) {
  const bag = RLIST.flatMap((k) => Array(s.res[victim][k]).fill(k));
  if (!bag.length) return null;
  const k = bag[Math.floor(rng() * bag.length)];
  s.res[victim][k]--; s.res[me][k]++;
  return k;
}

export function move(s0, uid, a, { rng = Math.random } = {}) {
  const s = JSON.parse(JSON.stringify(s0));
  if (s.phase === 'over') fail('The game is over.');
  const me = s.players.indexOf(uid);
  if (me < 0) fail('You are watching.');
  const cur = s.players[s.turn];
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
    if (a.type === 'place' && st.need === 'settlement') {
      if (!canSettle(s, a.v, uid, true)) fail('Settlements need two empty corners between them.');
      s.b[a.v] = { u: uid, city: false };
      st.last = a.v; st.need = 'road';
      if (st.step >= s.players.length) {
        const got = {};
        for (const hi of GEO.V[a.v].hexes) { const k = RES[s.hexes[hi].t]; if (k && give(s, uid, k, 1)) got[k] = (got[k] || 0) + 1; }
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
      if (a.hex === s.robber || !(a.hex >= 0 && a.hex < 19)) fail('Move the robber to a different hex.');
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
      if (s.phase !== 'main' && !(s.phase === 'roads' && a.what === 'road')) fail(s.phase === 'roll' ? 'Roll the dice first.' : 'You can’t build now.');
      const kind = a.what;
      if (pieces(s, uid, kind) >= LIMIT[kind]) fail(`You have no ${kind}s left.`);
      if (kind === 'road') {
        if (!canRoad(s, a.at, uid)) fail('Roads must connect to your roads or buildings.');
        if (s.phase === 'roads') { s.free--; } else pay(s, uid, COST.road);
        s.roads[a.at] = uid;
        if (s.phase === 'roads' && (s.free <= 0 || !legalSpots(s, uid, 'road').length || pieces(s, uid, 'road') >= LIMIT.road)) { s.phase = 'main'; s.free = 0; }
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
      if (s.phase !== 'main') fail(s.phase === 'roll' ? 'Roll the dice first.' : 'Not now.');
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
      if (c !== 'K' && s.phase !== 'main') fail('Play this after rolling.');
      if (c === 'K' && s.phase !== 'main' && s.phase !== 'roll') fail('Not now.');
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
        if (!legalSpots(s, uid, 'road').length || pieces(s, uid, 'road') >= LIMIT.road) { s.phase = 'main'; s.free = 0; }
      } else if (c === 'Y') {
        const picks = a.res || [];
        if (picks.length !== 2 || picks.some((k) => !RLIST.includes(k))) fail('Pick two resources.');
        for (const k of picks) { if (!s.bank[k]) fail(`The bank has no ${RNAME[k]}.`); }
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
      if (s.phase !== 'main') fail(s.phase === 'roll' ? 'Roll the dice first.' : 'Not now.');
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
      if (s.phase !== 'main') fail('Roll first.');
      const g = a.give || {}, w = a.get || {};
      if (!count(g) || !count(w)) fail('Offer something and ask for something.');
      for (const [k, v] of Object.entries(g)) if (s.res[uid][k] < v) fail('You don’t have that to offer.');
      s.trade = { id: (s.trade?.id || 0) + 1, from: uid, give: g, get: w, acc: {}, rej: {} };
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
      if (s.phase !== 'main') fail(s.phase === 'roll' ? 'Roll the dice first.' : 'Finish what you’re doing first.');
      s.dev[uid].push(...s.devNew[uid]); s.devNew[uid] = [];
      s.devPlayed = false; s.trade = null;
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
  return [s.players[s.turn]];
}
export function removePlayer(s0, uid) {
  const s = JSON.parse(JSON.stringify(s0));
  if (s.phase === 'over') return s;
  const i = s.players.indexOf(uid);
  if (i < 0) return s;
  for (const k of RLIST) { s.bank[k] += s.res[uid][k]; s.res[uid][k] = 0; }
  delete s.discard[uid];
  if (s.trade && (s.trade.from === uid)) s.trade = null;
  if (s.phase === 'setup') { s.setup.order = s.setup.order.filter((x) => x !== i).map((x) => (x > i ? x - 1 : x)); }
  s.players.splice(i, 1);
  if (s.players.length === 1) { s.winner = s.players[0]; s.phase = 'over'; return s; }
  if (s.turn > i) s.turn--;
  else if (s.turn === i) { s.turn %= s.players.length; if (s.phase !== 'setup') { s.phase = 'roll'; s.devPlayed = false; } }
  if (s.phase === 'setup') { if (s.setup.step >= s.setup.order.length) { s.phase = 'roll'; s.turn = 0; } else { s.turn = s.setup.order[s.setup.step]; s.setup.need = 'settlement'; s.setup.last = null; } }
  if (s.phase === 'discard' && !Object.keys(s.discard).length) s.phase = 'robber';
  s.ev++;
  return s;
}

// ───────────── art ─────────────
const TCOL = { forest: ['#2f7d32', '#1b5e20'], hills: ['#d9773f', '#a8461c'], pasture: ['#9ccc65', '#689f38'], fields: ['#f6c945', '#d9a21b'], mountains: ['#a0a7b1', '#6c727c'], desert: ['#f1dfa8', '#d9c17b'] };
const RCOL = { B: '#c0562f', L: '#2f7d32', W: '#8bc34a', G: '#e9b926', O: '#7d838c' };
function terrainArt(t, cx, cy, r) {
  const k = r / 60;
  const tr = (x, y) => `translate(${cx + x * k} ${cy + y * k}) scale(${k})`;
  const tree = (x, y, sz = 1) => `<g transform="${tr(x, y)} scale(${sz})"><rect x="-2" y="6" width="4" height="8" fill="#5d4037"/><path d="M0-16 11 4H-11z" fill="#1b5e20"/><path d="M0-22 8-6H-8z" fill="#2e7d32"/></g>`;
  const sheep = (x, y) => `<g transform="${tr(x, y)}"><ellipse cx="0" cy="0" rx="9" ry="6.5" fill="#fff" stroke="#9e9e9e" stroke-width="1"/><circle cx="9" cy="-2" r="3.6" fill="#333"/><path d="M-5 6v4M4 6v4" stroke="#333" stroke-width="1.6"/></g>`;
  const wheat = (x, y) => `<g transform="${tr(x, y)}" stroke="#a87b00" stroke-width="1.5" fill="#ffe082"><path d="M0 12V-10" fill="none"/>${[-8, -3, 2].map((yy) => `<ellipse cx="-3" cy="${yy}" rx="2.6" ry="4.2" transform="rotate(-25 -3 ${yy})"/><ellipse cx="3" cy="${yy}" rx="2.6" ry="4.2" transform="rotate(25 3 ${yy})"/>`).join('')}</g>`;
  const mount = (x, y, sz = 1) => `<g transform="${tr(x, y)} scale(${sz})"><path d="M-16 10 0-14 16 10z" fill="#78808a" stroke="#555b63" stroke-width="1"/><path d="M-5-6 0-14 5-6 2-4 0-7-2-4z" fill="#fff"/></g>`;
  const brick = (x, y) => `<g transform="${tr(x, y)}" fill="#b5462a" stroke="#7a2b15" stroke-width="1"><rect x="-12" y="-4" width="11" height="6" rx="1"/><rect x="1" y="-4" width="11" height="6" rx="1"/><rect x="-6" y="3" width="11" height="6" rx="1"/></g>`;
  switch (t) {
    case 'forest': return [tree(-22, -18), tree(18, -24, 0.9), tree(-30, 14, 0.85), tree(26, 12), tree(-4, 26, 0.8)].join('');
    case 'pasture': return [sheep(-20, -20), sheep(22, -16), sheep(-24, 18), sheep(24, 22)].join('');
    case 'fields': return [wheat(-26, -18), wheat(-10, -26), wheat(14, -24), wheat(28, -14), wheat(-28, 18), wheat(26, 20)].join('');
    case 'mountains': return [mount(-20, -16), mount(18, -20, 1.1), mount(-24, 22, 0.8), mount(24, 20, 0.9)].join('');
    case 'hills': return [brick(-22, -18), brick(20, -20), brick(-24, 20), brick(24, 20)].join('');
    case 'desert': return `<g transform="${tr(0, 0)}"><path d="M-40 18q20-14 40 0t40 0" stroke="#cfae5a" stroke-width="3" fill="none"/><path d="M-30 -18q16-10 30 0" stroke="#cfae5a" stroke-width="3" fill="none"/><g transform="translate(22 -14)" fill="#558b2f"><rect x="-3" y="-14" width="6" height="26" rx="3"/><path d="M-3-2h-6v-8a3 3 0 0 1 6 0zM3 2h6v-10a3 3 0 0 0-6 0z"/></g></g>`;
  }
  return '';
}
const pips = (n) => (n ? 6 - Math.abs(7 - n) : 0);

// Resource card art
const RICON = {
  B: '<g fill="#b5462a" stroke="#6d2310" stroke-width="2.5"><rect x="30" y="70" width="46" height="24" rx="3"/><rect x="82" y="70" width="46" height="24" rx="3"/><rect x="56" y="98" width="46" height="24" rx="3"/><rect x="4" y="98" width="46" height="24" rx="3"/><rect x="108" y="98" width="46" height="24" rx="3"/><rect x="30" y="126" width="46" height="24" rx="3"/><rect x="82" y="126" width="46" height="24" rx="3"/></g>',
  L: '<g stroke="#4e342e" stroke-width="2.5"><rect x="24" y="110" width="112" height="22" rx="11" fill="#8d6e63"/><rect x="34" y="88" width="92" height="22" rx="11" fill="#a1887f"/><circle cx="35" cy="121" r="11" fill="#d7ccc8"/><circle cx="45" cy="99" r="11" fill="#efebe9"/></g><path d="M80 18 112 70H48z" fill="#2e7d32" stroke="#1b5e20" stroke-width="2.5"/><rect x="76" y="70" width="8" height="14" fill="#5d4037"/>',
  W: '<ellipse cx="78" cy="100" rx="46" ry="32" fill="#fff" stroke="#9e9e9e" stroke-width="2.5"/><g fill="#fff" stroke="#bdbdbd" stroke-width="2"><circle cx="48" cy="84" r="14"/><circle cx="72" cy="74" r="15"/><circle cx="98" cy="78" r="14"/><circle cx="112" cy="98" r="12"/></g><ellipse cx="128" cy="92" rx="13" ry="10" fill="#424242"/><circle cx="132" cy="89" r="2" fill="#fff"/><path d="M56 128v18M72 130v18M92 130v18M108 128v18" stroke="#424242" stroke-width="5" stroke-linecap="round"/>',
  G: '<g stroke="#a87b00" stroke-width="2.5" fill="#ffd54f"><path d="M80 150V40M60 150 74 60M100 150 86 60" fill="none"/>' + [46, 64, 82].map((y) => `<ellipse cx="72" cy="${y}" rx="6" ry="11" transform="rotate(-25 72 ${y})"/><ellipse cx="88" cy="${y}" rx="6" ry="11" transform="rotate(25 88 ${y})"/>`).join('') + '<path d="M58 118q22 10 44 0" stroke="#8d6e63" stroke-width="6" fill="none"/></g>',
  O: '<g stroke="#424242" stroke-width="2.5"><path d="M24 140 50 86 78 140z" fill="#9e9e9e"/><path d="M60 140 96 70 136 140z" fill="#bdbdbd"/><path d="M84 92 96 70 108 92 100 88 96 94 92 88z" fill="#fff"/><path d="M40 140 64 110 90 140z" fill="#757575"/></g>',
};
function resCard(k) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 224"><rect x="2" y="2" width="156" height="220" rx="14" fill="#fffdf5" stroke="#d6c9a8" stroke-width="3"/>
<rect x="10" y="10" width="140" height="170" rx="10" fill="${RCOL[k]}" opacity=".22"/>${RICON[k]}
<rect x="14" y="186" width="132" height="28" rx="14" fill="${RCOL[k]}"/><text x="80" y="206" text-anchor="middle" font-family="Fredoka,Arial" font-weight="700" font-size="17" fill="#fff">${RNAME[k].toUpperCase()}</text></svg>`;
}
const DEV = { K: ['Knight', '⚔️', '#6741d9', 'Move the robber and steal'], V: ['Victory Point', '🏛️', '#2b8a3e', '+1 point'], R: ['Road Building', '🛣️', '#e8590c', 'Build 2 free roads'], Y: ['Year of Plenty', '🌾', '#f08c00', 'Take any 2 resources'], M: ['Monopoly', '💰', '#c2255c', 'Take all of one resource'] };
function devCard(c) {
  const [name, ic, col, txt] = DEV[c];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 224"><rect x="2" y="2" width="156" height="220" rx="14" fill="#fffdf5" stroke="#d6c9a8" stroke-width="3"/>
<rect x="10" y="10" width="140" height="34" rx="8" fill="${col}"/><text x="80" y="33" text-anchor="middle" font-family="Fredoka,Arial" font-weight="700" font-size="15" fill="#fff">${name.toUpperCase()}</text>
<circle cx="80" cy="110" r="46" fill="${col}" opacity=".15"/><text x="80" y="128" text-anchor="middle" font-size="54">${ic}</text>
<text x="80" y="196" text-anchor="middle" font-family="Nunito,Arial" font-weight="700" font-size="12" fill="#555">${txt}</text></svg>`;
}
const resURL = (k) => svgURL('ct:r' + k, () => resCard(k));
const devURL = (c) => svgURL('ct:d' + c, () => devCard(c));
const backURL = () => svgURL('ct:back', () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 224"><rect x="2" y="2" width="156" height="220" rx="14" fill="#e8590c" stroke="#fff" stroke-width="5"/><path d="M80 52l46 26v52l-46 26-46-26V78z" fill="#ffd8a8" stroke="#fff" stroke-width="4"/><path d="M80 74l26 14v28l-26 14-26-14V88z" fill="#e8590c"/></svg>`);
const resIcon = (k, size = 18) => h('img', { class: 'ricon', src: resURL(k), style: { width: size * 0.72 + 'px', height: size + 'px' }, alt: RNAME[k] });

injectCSS('catan', `
.ct { height: 100%; display: grid; grid-template-rows: auto 1fr auto; overflow: hidden; }
@media (min-width: 900px) { .ct { grid-template-columns: 1fr 330px; grid-template-rows: auto 1fr; } .ct-side { grid-row: 1 / span 2; grid-column: 2; overflow: auto; border-left: 1px solid var(--line); } .ct-top { grid-column: 1; } .ct-boardwrap { grid-column: 1; } }
.ct-top { display: flex; gap: 6px; overflow-x: auto; padding: 6px 8px; scrollbar-width: none; }
.ct-pl { display: flex; align-items: center; gap: 6px; background: var(--bg2); border-radius: 14px; padding: 4px 8px 4px 4px; flex: none; border: 3px solid transparent; }
.ct-pl.turn { border-color: #ffd43b; }
.ct-pl .dot { width: 12px; height: 12px; border-radius: 50%; border: 2px solid rgba(0,0,0,.25); }
.ct-pl b { font: 600 13px var(--head); }
.ct-pl .st { font: 700 12px var(--body); color: var(--ink2); display: flex; gap: 6px; }
.ct-pl .vp { font: 700 16px var(--head); color: var(--purple); }
.ct-boardwrap { position: relative; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 0 4px; }
.ct-board { width: 100%; height: 100%; max-width: 760px; touch-action: manipulation; }
.ct-board .spot { fill: #fff; stroke: #222; stroke-width: 2; opacity: .9; cursor: pointer; animation: spotPulse 1.1s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
@keyframes spotPulse { 50% { transform: scale(1.25); opacity: .6; } }
.ct-board .espot { stroke: #fff; stroke-width: 11; stroke-linecap: round; opacity: .75; cursor: pointer; animation: ePulse 1.1s ease-in-out infinite; }
@keyframes ePulse { 50% { opacity: .3; } }
.ct-board .hexhit { fill: transparent; cursor: pointer; }
.ct-board .hexhit.can { fill: rgba(255,255,255,.18); stroke: #fff; stroke-width: 3; stroke-dasharray: 8 6; }
.ct-board .tok.hot circle { filter: drop-shadow(0 0 6px #ffd43b); }
.ct-board .hexglow { fill: none; stroke: #ffd43b; stroke-width: 6; opacity: 0; }
.ct-board .hexglow.on { animation: glowHex 1.6s ease-out; }
@keyframes glowHex { 0% { opacity: 0; } 20% { opacity: 1; } 100% { opacity: 0; } }
.ct-bottom { padding: 6px 8px calc(8px + var(--safe-b)); display: flex; flex-direction: column; gap: 6px; }
.ct-mid { display: flex; align-items: center; gap: 10px; justify-content: center; flex-wrap: wrap; }
.ct-dice { display: flex; gap: 10px; align-items: center; padding: 6px 12px; border-radius: 16px; background: linear-gradient(160deg, #6d4c2f, #4a3220); box-shadow: inset 0 2px 8px rgba(0,0,0,.5); }
.ct-dice .die { --ds: 38px; }
.ct-dice .sum { font: 700 22px var(--head); color: #fff; min-width: 26px; text-align: center; }
.cost-card { background: linear-gradient(160deg, #fff6e0, #f3dcae); color: #3d2b12; border-radius: 12px; padding: 6px 8px; box-shadow: 0 3px 8px rgba(0,0,0,.25); border: 2px solid #c9a35f; font: 700 11px var(--body); min-width: 170px; }
.cost-card h4 { font: 700 12px var(--head); text-align: center; margin-bottom: 3px; letter-spacing: .5px; color: #7a4b14; }
.cost-row { display: flex; align-items: center; gap: 4px; padding: 2px 0; border-top: 1px dashed rgba(122,75,20,.3); }
.cost-row span:first-child { flex: 1; }
.cost-row .ricon { border-radius: 2px; box-shadow: 0 1px 2px rgba(0,0,0,.25); }
.cost-row em { font-style: normal; font-size: 10px; color: #7a4b14; margin-left: 4px; }
.cost-row.can { background: rgba(64,192,87,.18); border-radius: 6px; }
.ct-hand { display: flex; gap: 6px; justify-content: center; align-items: flex-end; flex-wrap: wrap; min-height: 74px; }
.rstack { position: relative; width: 50px; height: 70px; border: 0; background: none; padding: 0; }
.rstack img { position: absolute; width: 50px; height: 70px; border-radius: 6px; box-shadow: 0 1px 3px rgba(0,0,0,.35); left: 0; }
.rstack .n { position: absolute; right: -6px; top: -6px; z-index: 9; background: var(--ink); color: var(--bg); font: 700 12px var(--head); border-radius: 99px; padding: 1px 6px; }
.rstack.zero { opacity: .28; }
.rstack.sel img:last-of-type { box-shadow: 0 0 0 3px #3a86ff; }
.devc { width: 50px; height: 70px; border: 0; padding: 0; background: none; position: relative; }
.devc img { width: 100%; height: 100%; border-radius: 6px; box-shadow: 0 1px 3px rgba(0,0,0,.35); }
.devc.new { opacity: .55; } .devc.new::after { content: 'new'; position: absolute; left: 50%; bottom: -8px; transform: translateX(-50%); font: 700 10px var(--head); background: var(--yellow); color: #3b2a00; border-radius: 99px; padding: 0 5px; }
.ct-acts { display: flex; gap: 6px; flex-wrap: wrap; justify-content: center; }
.ct-acts .btn.on { outline: 3px solid var(--ink); }
.ct-side { padding: 8px; display: flex; flex-direction: column; gap: 10px; }
.trade-grid { display: grid; grid-template-columns: auto 1fr 1fr; gap: 6px 10px; align-items: center; }
.stepper { display: flex; align-items: center; gap: 6px; justify-content: center; }
.stepper button { width: 30px; height: 30px; border-radius: 9px; border: 2px solid var(--line); background: var(--card); font-weight: 800; }
.stepper b { min-width: 16px; text-align: center; }
.offer-card { background: var(--card); border: 2px solid var(--line); border-radius: 14px; padding: 8px; display: flex; flex-direction: column; gap: 6px; align-items: center; }
.offer-card .row { gap: 4px; flex-wrap: wrap; justify-content: center; }
.res-pick { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; }
.res-pick button { border: 2px solid var(--line); border-radius: 12px; background: var(--card); padding: 6px; display: flex; flex-direction: column; align-items: center; gap: 2px; font: 700 12px var(--body); }
.res-pick button.on { border-color: var(--blue); background: color-mix(in srgb, var(--blue) 14%, var(--card)); }
.res-pick img { width: 34px; height: 48px; }
.ct-log { font: 700 12px var(--body); color: var(--ink2); text-align: center; min-height: 16px; }
`);

// ───────────── view ─────────────
export function view() {
  const stage = new Stage();
  let root, ctx, prev = null, mode = null, sel = {}, els = {}, lastRolls = -1, lastSetupHint = '';
  const nm = (u) => (u === ctx.me ? 'You' : ctx.name(u));
  const col = (s, u) => COLORS[s.colors[u]];

  function boardSVG(s) {
    const { hexes, V, E, ports, SZ } = GEO;
    const me = ctx.me;
    const myTurn = ctx.playing && s.players[s.turn] === me;
    const svg = S('svg', { viewBox: '-314 -284 628 568', class: 'ct-board' });
    svg.innerHTML = `<defs><radialGradient id="sea" cx=".5" cy=".5" r=".6"><stop offset="0" stop-color="#4dabf7"/><stop offset="1" stop-color="#1864ab"/></radialGradient>
${Object.entries(TCOL).map(([t, [a, b]]) => `<radialGradient id="t-${t}" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>`).join('')}
<filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="2" flood-opacity=".45"/></filter></defs>
<polygon points="${[0, 1, 2, 3, 4, 5].map((i) => { const a = (60 * i) * Math.PI / 180; return `${Math.cos(a) * 308},${Math.sin(a) * 308}`; }).join(' ')}" fill="url(#sea)" stroke="#e7c58f" stroke-width="14" stroke-linejoin="round"/>
${[0, 1, 2, 3, 4, 5].map((i) => { const a = (60 * i + 30) * Math.PI / 180; return `<path d="M${Math.cos(a) * 285 - 14} ${Math.sin(a) * 285}q7-6 14 0t14 0" stroke="#a5d8ff" stroke-width="2.5" fill="none" opacity=".7"/>`; }).join('')}`;
    // harbours
    for (const p of ports) {
      const va = V[p.a], vb = V[p.b];
      const hx = hexes[p.hex];
      const mx = (va.x + vb.x) / 2, my = (va.y + vb.y) / 2;
      const dx = mx - hx.cx, dy = my - hx.cy, L = Math.hypot(dx, dy);
      const px = mx + dx / L * 34, py = my + dy / L * 34;
      const g = S('g', { class: 'port' });
      g.innerHTML = `<path d="M${va.x} ${va.y}L${px} ${py}L${vb.x} ${vb.y}" stroke="#8d6e63" stroke-width="5" fill="none" stroke-linecap="round"/>
<circle cx="${px}" cy="${py}" r="21" fill="#fff8e7" stroke="#8d6e63" stroke-width="3" filter="url(#sh)"/>
${p.type === '3' ? `<text x="${px}" y="${py + 6}" text-anchor="middle" font-family="Fredoka,Arial" font-weight="700" font-size="16" fill="#5d4037">3:1</text><text x="${px}" y="${py - 9}" text-anchor="middle" font-size="9" fill="#5d4037">⚓</text>`
    : `<image href="${resURL(p.type)}" x="${px - 9}" y="${py - 19}" width="18" height="25"/><text x="${px}" y="${py + 16}" text-anchor="middle" font-family="Fredoka,Arial" font-weight="700" font-size="11" fill="#5d4037">2:1</text>`}`;
      svg.appendChild(g);
    }
    // hexes
    s.hexes.forEach((hx, i) => {
      const G = hexes[i];
      const pts = G.corners.map((v) => `${V[v].x},${V[v].y}`).join(' ');
      const g = S('g', { 'data-hex': i });
      const hot = s.dice[0] + s.dice[1] === hx.n && s.phase !== 'setup';
      g.innerHTML = `<polygon points="${pts}" fill="url(#t-${hx.t})" stroke="#f3e2b3" stroke-width="5" stroke-linejoin="round"/>${terrainArt(hx.t, G.cx, G.cy, SZ)}
${hx.n ? `<g class="tok${hot ? ' hot' : ''}" filter="url(#sh)"><circle cx="${G.cx}" cy="${G.cy}" r="19" fill="#fdf3dc" stroke="#c9a35f" stroke-width="2"/><text x="${G.cx}" y="${G.cy + 5}" text-anchor="middle" font-family="Fredoka,Georgia,serif" font-weight="700" font-size="${pips(hx.n) >= 4 ? 19 : 16}" fill="${hx.n === 6 || hx.n === 8 ? '#c92a2a' : '#3d2b12'}">${hx.n}</text>
${Array.from({ length: pips(hx.n) }, (_, k) => `<circle cx="${G.cx + (k - (pips(hx.n) - 1) / 2) * 4.2}" cy="${G.cy + 12}" r="1.5" fill="${hx.n === 6 || hx.n === 8 ? '#c92a2a' : '#3d2b12'}"/>`).join('')}</g>` : ''}
<polygon class="hexglow" points="${pts}"/>`;
      svg.appendChild(g);
    });
    // roads
    for (const [e, u] of Object.entries(s.roads)) {
      const { a, b } = E[e];
      const va = V[a], vb = V[b];
      const x1 = va.x + (vb.x - va.x) * 0.16, y1 = va.y + (vb.y - va.y) * 0.16, x2 = va.x + (vb.x - va.x) * 0.84, y2 = va.y + (vb.y - va.y) * 0.84;
      const g = S('g', { 'data-road': e });
      g.innerHTML = `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#222" stroke-width="11" stroke-linecap="round"/><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col(s, u)}" stroke-width="7" stroke-linecap="round"/>`;
      svg.appendChild(g);
    }
    // buildings
    for (const [v, x] of Object.entries(s.b)) {
      const p = V[v], c = col(s, x.u);
      const g = S('g', { 'data-b': v, filter: 'url(#sh)' });
      g.innerHTML = x.city
        ? `<g transform="translate(${p.x} ${p.y}) scale(1.35)"><path d="M-15 11V-4l8-8 8 8V-2h14v13z" fill="${c}" stroke="#222" stroke-width="2.2" stroke-linejoin="round"/><rect x="-10" y="1" width="4" height="5" fill="#222" opacity=".5"/><rect x="5" y="2" width="4" height="4" fill="#222" opacity=".5"/></g>`
        : `<g transform="translate(${p.x} ${p.y}) scale(1.35)"><path d="M-9 9V-2l9-9 9 9V9z" fill="${c}" stroke="#222" stroke-width="2.2" stroke-linejoin="round"/><rect x="-2" y="2" width="4" height="7" fill="#222" opacity=".45"/></g>`;
      svg.appendChild(g);
    }
    // robber
    const R = hexes[s.robber];
    const rob = S('g', { class: 'robber', filter: 'url(#sh)' });
    rob.innerHTML = `<g transform="translate(${R.cx + 24} ${R.cy - 6})"><ellipse cx="0" cy="18" rx="10" ry="4" fill="#212529"/><path d="M-8 18c0-14 4-20 8-22-6-2-6-14 0-15 6 1 6 13 0 15 4 2 8 8 8 22z" fill="#495057" stroke="#212529" stroke-width="2"/></g>`;
    svg.appendChild(rob);
    // interactive overlays
    const setupNeed = s.phase === 'setup' ? s.setup.need : null;
    const kind = myTurn ? (setupNeed || (s.phase === 'roads' ? 'road' : mode)) : null;
    if (myTurn && (s.phase === 'robber')) {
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
          const { a, b } = E[e];
          const l = S('line', { x1: V[a].x, y1: V[a].y, x2: V[b].x, y2: V[b].y, class: 'espot' });
          l.addEventListener('click', () => { sfx.play('build'); ctx.move(s.phase === 'setup' ? { type: 'road', e } : { type: 'build', what: 'road', at: e }); if (s.phase !== 'roads') mode = null; });
          svg.appendChild(l);
        }
      } else {
        for (const v of spots) {
          const c = S('circle', { cx: V[v].x, cy: V[v].y, r: 9, class: 'spot' });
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
    const row = (label, cost, pts) => h('div', { class: 'cost-row' + (ctx.playing && can(cost) ? ' can' : '') }, h('span', null, label),
      ...Object.entries(cost).flatMap(([k, v]) => Array.from({ length: v }, () => resIcon(k, 16))), h('em', null, pts));
    return h('div', { class: 'cost-card' }, h('h4', null, 'BUILDING COSTS'),
      row('Road', COST.road, '0 VP'), row('Settlement', COST.settlement, '1 VP'), row('City', COST.city, '2 VP'), row('Dev card', COST.dev, '? VP'));
  }

  function tradeSheet(s) {
    const me = ctx.me;
    const give = empty(), get = empty();
    const body = h('div', { class: 'stack' });
    const paint = () => {
      body.replaceChildren(
        h('div', { class: 'label' }, 'Bank & harbours'),
        h('div', { class: 'res-pick' }, RLIST.map((k) => { const rt = ratio(s, me, k); return h('button', { disabled: s.res[me][k] < rt, onclick: async () => {
          const want = await pickRes(`Trade ${rt} ${RNAME[k]} for…`, RLIST.filter((x) => x !== k));
          if (want) { sh.close(); sfx.play('coin'); ctx.move({ type: 'bank', give: k, get: want }); }
        } }, h('img', { src: resURL(k) }), `${rt}:1`); })),
        h('div', { class: 'label' }, 'Offer to players'),
        h('div', { class: 'trade-grid' }, h('span'), h('b', { class: 'center' }, 'You give'), h('b', { class: 'center' }, 'You want'),
          ...RLIST.flatMap((k) => [resIcon(k, 30),
            h('div', { class: 'stepper' }, h('button', { onclick: () => { give[k] = Math.max(0, give[k] - 1); paint(); } }, '−'), h('b', null, give[k]), h('button', { onclick: () => { give[k] = Math.min(s.res[me][k], give[k] + 1); paint(); } }, '+')),
            h('div', { class: 'stepper' }, h('button', { onclick: () => { get[k] = Math.max(0, get[k] - 1); paint(); } }, '−'), h('b', null, get[k]), h('button', { onclick: () => { get[k] += 1; paint(); } }, '+'))])));
    };
    paint();
    const strip = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v > 0));
    const sh = sheet({ title: 'Trade', body, actions: [{ label: 'Close', kind: 'ghost' }, { label: 'Send offer', kind: 'green', onClick: () => { if (!count(give) || !count(get)) { ctx.toast('Pick what you give and what you want'); return true; } ctx.move({ type: 'offer', give: strip(give), get: strip(get) }); } }] });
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
      h('div', { class: 'trade-grid', style: { gridTemplateColumns: 'auto 1fr' } }, ...RLIST.flatMap((k) => [resIcon(k, 30), h('div', { class: 'stepper' },
        h('button', { onclick: () => { d[k] = Math.max(0, d[k] - 1); paint(); } }, '−'), h('b', null, `${d[k]} / ${s.res[me][k]}`), h('button', { onclick: () => { if (count(d) < need) d[k] = Math.min(s.res[me][k], d[k] + 1); paint(); } }, '+'))])),
      h('button', { class: 'btn green', disabled: count(d) !== need, onclick: () => { sh.close(); ctx.move({ type: 'discard', res: d }); } }, `Discard ${count(d)}/${need}`));
    paint();
    const sh = sheet({ title: 'Discard half', body, dismiss: false });
    return sh;
  }

  let discardOpen = null;
  function draw(s, { holdDice } = {}) {
    const me = ctx.me;
    const cur = s.players[s.turn];
    const myTurn = ctx.playing && cur === me;
    if (s.phase !== 'main') mode = null;
    const top = h('div', { class: 'ct-top' }, s.players.map((u) => h('div', { class: 'ct-pl' + (cur === u && s.phase !== 'over' ? ' turn' : ''), 'data-uid': u },
      avatarEl(ctx.av(u), { size: 30 }), h('span', { class: 'dot', style: { background: col(s, u) } }),
      h('div', null, h('b', null, nm(u)), h('div', { class: 'st' }, `🂠${count(s.res[u])}`, `🃏${s.dev[u].length + s.devNew[u].length}`, `⚔️${s.knights[u]}`, s.longest === u ? '🛣️' : '', s.army === u ? '🛡️' : '')),
      h('span', { class: 'vp' }, u === me ? vp(s, u) : publicVp(s, u)))));
    const boardwrap = h('div', { class: 'ct-boardwrap' }, boardSVG(s));
    // dice
    const d1 = dieEl(s.dice[0], 'red'), d2 = dieEl(s.dice[1], 'yellow');
    els.d1 = d1; els.d2 = d2;
    const sumEl = h('span', { class: 'sum' }, holdDice ? '' : s.phase === 'setup' ? '' : s.dice[0] + s.dice[1]);
    els.sum = sumEl;
    const dice = h('div', { class: 'ct-dice' }, d1, d2, sumEl);
    // hand
    const r = s.res[me] || empty();
    const hand = ctx.playing ? h('div', { class: 'ct-hand' },
      RLIST.map((k) => h('div', { class: 'rstack' + (r[k] ? '' : ' zero'), title: RNAME[k] }, Array.from({ length: Math.min(4, Math.max(1, r[k])) }, (_, i) => h('img', { src: resURL(k), style: { top: -i * 3 + 'px', left: i * 2 + 'px' } })), h('span', { class: 'n' }, r[k]))),
      s.dev[me].map((c) => h('button', { class: 'devc', title: DEV[c][0], onclick: () => playDev(s, c) }, h('img', { src: devURL(c) }))),
      s.devNew[me].map((c) => h('div', { class: 'devc new', title: DEV[c][0] + ' (bought this turn)' }, h('img', { src: devURL(c) })))) : null;
    // actions
    const acts = [];
    let hint = '';
    if (s.phase === 'setup') hint = myTurn ? (s.setup.need === 'settlement' ? 'Tap a glowing corner to place a settlement' : 'Now tap an edge for its road') : `${nm(cur)} is placing a ${s.setup.need}…`;
    else if (s.phase === 'discard') hint = s.discard[me] ? `Discard ${s.discard[me]} cards` : `Waiting for ${Object.keys(s.discard).map(nm).join(', ')} to discard…`;
    else if (s.phase === 'robber') hint = myTurn ? 'Move the robber: tap a hex' : `${nm(cur)} is moving the robber…`;
    else if (s.phase === 'roads') hint = myTurn ? `Road Building: place ${s.free} free road${s.free > 1 ? 's' : ''}` : `${nm(cur)} is building roads…`;
    else if (!myTurn && s.phase !== 'over') hint = `${nm(cur)}’s turn`;
    if (myTurn && s.phase === 'roll') {
      acts.push(h('button', { class: 'btn big red', onclick: () => ctx.move({ type: 'roll' }) }, '🎲 Roll dice'));
      if (s.dev[me].includes('K') && !s.devPlayed) acts.push(h('button', { class: 'btn purple', onclick: () => playDev(s, 'K') }, '⚔️ Knight first'));
    }
    if (myTurn && s.phase === 'steal') {
      acts.push(h('div', { class: 'hint' }, 'Steal from:'), ...s.stealFrom.map((u) => h('button', { class: 'btn small blue', onclick: () => ctx.move({ type: 'steal', from: u }) }, avatarEl(ctx.av(u), { size: 22 }), ` ${ctx.name(u)} (${count(s.res[u])})`)));
    }
    if (myTurn && s.phase === 'main') {
      const can = (c) => Object.entries(c).every(([k, v]) => r[k] >= v);
      const b = (k, label, cost) => h('button', { class: 'btn small ' + (mode === k ? 'yellow on' : 'ghost'), disabled: !can(cost), onclick: () => { mode = mode === k ? null : k; draw(s); } }, label);
      acts.push(b('road', '🛣️ Road', COST.road), b('settlement', '🏠 Settlement', COST.settlement), b('city', '🏙️ City', COST.city),
        h('button', { class: 'btn small ghost', disabled: !can(COST.dev) || !s.devDeck.length, onclick: () => { sfx.play('card'); ctx.move({ type: 'buy' }); } }, '🃏 Dev card'),
        h('button', { class: 'btn small blue', onclick: () => tradeSheet(s) }, '🤝 Trade'),
        h('button', { class: 'btn small green', onclick: () => { mode = null; ctx.move({ type: 'end' }); } }, 'End turn ➜'));
      if (mode) hint = `Tap a glowing ${mode === 'road' ? 'edge' : 'corner'} to build`;
    }
    // trade offer panel
    let offer = null;
    if (s.trade) {
      const t = s.trade;
      const list = (o) => h('div', { class: 'row' }, Object.entries(o).flatMap(([k, v]) => Array.from({ length: v }, () => resIcon(k, 26))));
      const isMine = t.from === me;
      offer = h('div', { class: 'offer-card' }, h('b', null, `${nm(t.from)} offer${isMine ? '' : 's'}`), list(t.give), h('small', null, 'for'), list(t.get),
        isMine ? h('div', { class: 'row gap' }, ...s.players.filter((u) => u !== me).map((u) => t.acc[u] ? h('button', { class: 'btn small green', onclick: () => { sfx.play('coin'); ctx.move({ type: 'confirm', with: u }); } }, `Trade with ${ctx.name(u)}`) : h('small', { class: 'muted' }, `${ctx.name(u)}: ${t.rej[u] ? 'no' : '…'}`)), h('button', { class: 'btn small ghost', onclick: () => ctx.move({ type: 'cancel' }) }, 'Cancel'))
          : ctx.playing ? h('div', { class: 'row gap' }, h('button', { class: 'btn small green', disabled: !!t.acc[me], onclick: () => ctx.move({ type: 'accept' }) }, t.acc[me] ? 'Accepted ✓' : 'Accept'), h('button', { class: 'btn small ghost', disabled: !!t.rej[me], onclick: () => ctx.move({ type: 'reject' }) }, 'No thanks')) : null);
    }
    const log = h('div', { class: 'ct-log' }, hint);
    const bottom = h('div', { class: 'ct-bottom' }, log, offer, h('div', { class: 'ct-mid' }, dice, costCard(s)), hand, h('div', { class: 'ct-acts' }, acts));
    const wide = matchMedia('(min-width: 900px)').matches;
    if (wide) root.replaceChildren(h('div', { class: 'ct' }, top, boardwrap, h('div', { class: 'ct-side' }, bottom)));
    else root.replaceChildren(h('div', { class: 'ct' }, top, boardwrap, bottom));
    // discard prompt
    if (s.phase === 'discard' && s.discard[me] && ctx.playing) { if (!discardOpen) discardOpen = discardSheet(s); }
    else if (discardOpen) { discardOpen.close(); discardOpen = null; }
  }

  async function playDev(s, c) {
    if (ctx.me !== s.players[s.turn]) { ctx.toast('Play development cards on your turn'); return; }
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
        root.querySelectorAll('.ct-board [data-hex]').forEach((g) => { const i = +g.dataset.hex; if (s.hexes[i].n === sum && i !== s.robber) g.querySelector('.hexglow')?.classList.add('on'); });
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
    if (L.got && s.phase === 'setup') { const g = L.got[ctx.me]; if (g && Object.keys(g).length) banner('Starting cards: ' + Object.entries(g).map(([k, v]) => `${v} ${RNAME[k]}`).join(', '), 'green', 1400); }
    if (s.trade && (!p.trade || p.trade.id !== s.trade.id) && s.trade.from !== ctx.me) { sfx.play('pop'); }
    if (s.phase === 'roll' && p.phase !== 'roll' && s.players[s.turn] === ctx.me && p.phase !== 'setup') banner('Your turn — roll!', 'blue', 900);
    if (s.phase === 'roll' && p.phase === 'setup') banner('Let’s play! 🎲', 'gold', 1100);
  }

  return {
    render(r, s, c) { if (root !== r) { prev = null; stage.reset(); } root = r; ctx = c; stage.run((skip) => update(s, skip)); },
    destroy() { stage.reset(); discardOpen?.close(); },
  };
}
