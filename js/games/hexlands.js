// Hexlands — a settle-the-island game in the style of Catan: 19 hex tiles, dice production,
// a bandit on 7, roads/settlements/cities, harbours, trading, development cards,
// longest road and strongest guard.
import { fail, shuffle, removeOne } from '../util.js';
import { h, s, sheet, closeSheet, choose } from '../ui.js';

export const meta = {
  id: 'hex',
  name: 'Hexlands',
  minPlayers: 2,
  maxPlayers: 4,
  blurb: 'Settle an island: roll for resources, build, trade. First to 10 points.',
  options: [
    { key: 'target', label: 'Points to win', type: 'select', default: '10', choices: [['8', '8 (short)'], ['10', '10'], ['12', '12 (long)']] },
  ],
  rules: [
    'Setup: everyone places a settlement and a road, then again in reverse order. Your second settlement gives you one of each resource around it.',
    'Each turn: roll the dice. Every tile with that number pays its resource to each settlement (1) or city (2) on its corners.',
    'A 7 moves the bandit. Anyone holding more than 7 cards gives back half. The roller puts the bandit on a tile (it stops paying) and steals one card from someone living there.',
    'Build: road (timber + clay), settlement (timber + clay + wool + grain), city upgrade (2 grain + 3 ore), development card (wool + grain + ore).',
    'Settlements must touch your road and can’t be right next to another building.',
    'Trade with the bank at 4:1, or better at a harbour you live on (3:1, or 2:1 for its resource). Or offer a trade to the other players.',
    'Development cards: Guard (move the bandit; three or more gives the Strongest Guard, 2 points), Roadworks (2 free roads), Harvest (any 2 resources), Corner the Market (everyone gives you all of one resource), Monument (1 point). One per turn, not on the turn you buy it.',
    'Points: settlement 1, city 2, longest road of 5+ gives 2, strongest guard gives 2, monuments 1. Reach the target on your turn to win.',
  ],
};

// ───────────────────────────── board geometry ─────────────────────────────

const R3 = Math.sqrt(3);
export const HEX = [];
for (let r = -2; r <= 2; r++) for (let q = -2; q <= 2; q++) {
  if (Math.abs(q + r) > 2) continue;
  HEX.push({ q, r, x: R3 * (q + r / 2), y: 1.5 * r });
}
export const VERT = [];
export const EDGE = [];
export const HEXV = [];
{
  const vk = new Map(), ek = new Map();
  HEX.forEach((hx, hi) => {
    const ids = [];
    for (let i = 0; i < 6; i++) {
      const ang = (Math.PI / 180) * (60 * i - 30);
      const x = hx.x + Math.cos(ang), y = hx.y + Math.sin(ang);
      const key = `${Math.round(x * 1000)},${Math.round(y * 1000)}`;
      let id = vk.get(key);
      if (id === undefined) { id = VERT.length; vk.set(key, id); VERT.push({ x, y, hexes: [], adj: [], edges: [] }); }
      VERT[id].hexes.push(hi);
      ids.push(id);
    }
    HEXV.push(ids);
    for (let i = 0; i < 6; i++) {
      const a = Math.min(ids[i], ids[(i + 1) % 6]), b = Math.max(ids[i], ids[(i + 1) % 6]);
      const key = `${a}-${b}`;
      let id = ek.get(key);
      if (id === undefined) {
        id = EDGE.length; ek.set(key, id);
        EDGE.push({ a, b, hexes: [] });
        VERT[a].adj.push(b); VERT[b].adj.push(a);
        VERT[a].edges.push(id); VERT[b].edges.push(id);
      }
      EDGE[id].hexes.push(hi);
    }
  });
}
const HEX_ADJ = EDGE.filter((e) => e.hexes.length === 2).map((e) => e.hexes);
const COAST = EDGE.map((e, i) => ({ e, i })).filter(({ e }) => e.hexes.length === 1)
  .map(({ e, i }) => ({ i, ang: Math.atan2((VERT[e.a].y + VERT[e.b].y) / 2, (VERT[e.a].x + VERT[e.b].x) / 2) }))
  .sort((p, q) => p.ang - q.ang).map((x) => x.i);
const HARBOR_EDGES = Array.from({ length: 9 }, (_, k) => COAST[Math.round((k * COAST.length) / 9) % COAST.length]);

// ───────────────────────────── rules data ─────────────────────────────

export const RES = ['timber', 'clay', 'wool', 'grain', 'ore'];
export const TERRAIN = { forest: 'timber', hills: 'clay', pasture: 'wool', fields: 'grain', mountains: 'ore', desert: null };
const TERRAIN_BAG = ['forest', 'forest', 'forest', 'forest', 'pasture', 'pasture', 'pasture', 'pasture', 'fields', 'fields', 'fields', 'fields',
  'hills', 'hills', 'hills', 'mountains', 'mountains', 'mountains', 'desert'];
const NUMBERS = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];
export const COST = {
  road: { timber: 1, clay: 1 },
  settlement: { timber: 1, clay: 1, wool: 1, grain: 1 },
  city: { grain: 2, ore: 3 },
  dev: { wool: 1, grain: 1, ore: 1 },
};
const LIMIT = { road: 15, settlement: 5, city: 4 };
const DEV_BAG = [...Array(14).fill('guard'), ...Array(5).fill('monument'), 'roadworks', 'roadworks', 'harvest', 'harvest', 'market', 'market'];
export const DEV_NAME = { guard: 'Guard', monument: 'Monument', roadworks: 'Roadworks', harvest: 'Harvest', market: 'Corner the Market' };
const hot = (n) => n === 6 || n === 8;

// ───────────────────────────── helpers ─────────────────────────────

const log = (st, t) => { st.log.push(t); if (st.log.length > 7) st.log.shift(); };
const cur = (st) => st.order[st.turn];
const seqAt = (st, i) => (i < st.order.length ? i : 2 * st.order.length - 1 - i);
export const cardsOf = (st, u) => RES.reduce((a, r) => a + st.res[u][r], 0);
const has = (st, u, cost) => Object.entries(cost).every(([r, n]) => st.res[u][r] >= n);
const pay = (st, u, cost) => { for (const [r, n] of Object.entries(cost)) st.res[u][r] -= n; };
const roadsOf = (st, u) => Object.keys(st.roads).filter((e) => st.roads[e] === u).map(Number);
const builds = (st, u, city) => Object.values(st.b).filter((x) => x.u === u && !!x.c === city).length;

export function canSettle(st, u, v, setup = false) {
  if (st.b[v]) return false;
  if (VERT[v].adj.some((w) => st.b[w])) return false;
  if (setup) return true;
  return VERT[v].edges.some((e) => st.roads[e] === u);
}

export function canRoad(st, u, e, fromV = null) {
  if (st.roads[e] != null) return false;
  const { a, b } = EDGE[e];
  if (fromV != null) return a === fromV || b === fromV;
  for (const v of [a, b]) {
    const bld = st.b[v];
    if (bld && bld.u === u) return true;
    if (bld) continue;
    if (VERT[v].edges.some((x) => x !== e && st.roads[x] === u)) return true;
  }
  return false;
}

const canCity = (st, u, v) => !!st.b[v] && st.b[v].u === u && !st.b[v].c;
const anyRoadSpot = (st, u) => EDGE.some((_, e) => canRoad(st, u, e));

export function longestFor(st, u) {
  const mine = new Set(roadsOf(st, u));
  if (!mine.size) return 0;
  let best = 0;
  const blocked = (v) => st.b[v] && st.b[v].u !== u;
  const dfs = (v, used, len) => {
    if (len > best) best = len;
    if (len > 0 && blocked(v)) return;
    for (const e of VERT[v].edges) {
      if (!mine.has(e) || used.has(e)) continue;
      used.add(e);
      dfs(EDGE[e].a === v ? EDGE[e].b : EDGE[e].a, used, len + 1);
      used.delete(e);
    }
  };
  for (const e of mine) { dfs(EDGE[e].a, new Set(), 0); dfs(EDGE[e].b, new Set(), 0); }
  return best;
}

function updateLongest(st) {
  const lens = Object.fromEntries(st.order.map((u) => [u, longestFor(st, u)]));
  st.roadLen = lens;
  const max = Math.max(...Object.values(lens));
  const holder = st.longest;
  if (holder && lens[holder] >= 5 && lens[holder] === max) return;
  const top = st.order.filter((u) => lens[u] === max);
  const next = max >= 5 && top.length === 1 ? top[0] : null;
  if (next !== holder) {
    if (next) log(st, `@${next} now has the longest road (${max}).`);
    else if (holder) log(st, 'Nobody holds the longest road now.');
  }
  st.longest = next;
}

function updateArmy(st, u) {
  const k = st.knights[u];
  if (k >= 3 && st.army !== u && (!st.army || k > st.knights[st.army])) {
    st.army = u;
    log(st, `@${u} has the strongest guard (${k}).`);
  }
}

export function vp(st, u, hidden = true) {
  let p = 0;
  for (const x of Object.values(st.b)) if (x.u === u) p += x.c ? 2 : 1;
  if (st.longest === u) p += 2;
  if (st.army === u) p += 2;
  if (hidden) p += [...st.dev[u], ...st.fresh[u]].filter((c) => c === 'monument').length;
  return p;
}

export function rateFor(st, u, r) {
  let rate = 4;
  for (const hb of st.board.harbors) {
    const e = EDGE[hb.e];
    if (![e.a, e.b].some((v) => st.b[v] && st.b[v].u === u)) continue;
    if (hb.t === r) rate = Math.min(rate, 2);
    else if (hb.t === 'any') rate = Math.min(rate, 3);
  }
  return rate;
}

function nextTurn(st) {
  const n = st.order.length;
  for (let k = 1; k <= n; k++) {
    const i = (st.turn + k) % n;
    if (!st.out[st.order[i]]) { st.turn = i; return; }
  }
}

function makeBoard(rng) {
  const terr = shuffle(TERRAIN_BAG.slice(), rng);
  let nums = [];
  for (let tries = 0; tries < 2000; tries++) {
    const bag = shuffle(NUMBERS.slice(), rng);
    nums = terr.map((t) => (t === 'desert' ? 0 : bag.pop()));
    if (!HEX_ADJ.some(([i, j]) => hot(nums[i]) && hot(nums[j]))) break;
  }
  const kinds = shuffle(['any', 'any', 'any', 'any', ...RES], rng);
  return {
    hexes: terr.map((t, i) => ({ t, n: nums[i] })),
    robber: terr.indexOf('desert'),
    harbors: HARBOR_EDGES.map((e, i) => ({ e, t: kinds[i] })),
  };
}

// ───────────────────────────── engine ─────────────────────────────

export function setup(players, opts = {}, ctx) {
  const order = players.map((p) => p.uid);
  const shift = ctx.rng(order.length);
  const seats = order.slice(shift).concat(order.slice(0, shift));
  const zero = () => Object.fromEntries(RES.map((r) => [r, 0]));
  return {
    order: seats, colors: Object.fromEntries(order.map((u, i) => [u, i])),
    board: makeBoard(ctx.rng), b: {}, roads: {},
    res: Object.fromEntries(seats.map((u) => [u, zero()])),
    dev: Object.fromEntries(seats.map((u) => [u, []])), fresh: Object.fromEntries(seats.map((u) => [u, []])),
    knights: Object.fromEntries(seats.map((u) => [u, 0])), devDeck: shuffle(DEV_BAG.slice(), ctx.rng),
    phase: 'setup', setupI: 0, need: 'settlement', lastV: null,
    turn: 0, dice: null, owed: {}, devPlayed: false, after: null, freeRoads: 0, offer: null,
    longest: null, roadLen: {}, army: null, steal: null, out: {},
    target: Number(opts.target || 10), winner: null, log: [], n: 0,
  };
}

function produce(st, sum) {
  const gains = {};
  st.board.hexes.forEach((hx, hi) => {
    if (hx.n !== sum || hi === st.board.robber) return;
    const r = TERRAIN[hx.t];
    for (const v of HEXV[hi]) {
      const x = st.b[v];
      if (!x) continue;
      const k = x.c ? 2 : 1;
      st.res[x.u][r] += k;
      gains[x.u] = gains[x.u] || {};
      gains[x.u][r] = (gains[x.u][r] || 0) + k;
    }
  });
  const parts = Object.entries(gains).map(([u, g]) => `@${u} ${Object.entries(g).map(([r, k]) => `${k} ${r}`).join(', ')}`);
  log(st, parts.length ? `Rolled ${sum}: ${parts.join('; ')}.` : `Rolled ${sum}: nothing produced.`);
}

function validBundle(x) {
  if (!x || typeof x !== 'object') return null;
  const out = {};
  let total = 0;
  for (const r of RES) {
    const n = Math.floor(Number(x[r] || 0));
    if (n < 0) return null;
    if (n) { out[r] = n; total += n; }
  }
  return total ? out : null;
}

export function move(st, uid, a, ctx) {
  const rng = ctx.rng;
  if (st.winner) fail('The game is over.');
  if (!st.order.includes(uid) || st.out[uid]) fail('You are watching this game.');
  const mine = cur(st) === uid;
  switch (a.type) {
    case 'place': {
      if (st.phase !== 'setup') fail('Setup is over.');
      if (!mine) fail('Not your turn.');
      if (a.kind === 'settlement') {
        if (st.need !== 'settlement') fail('Now place a road next to your new settlement.');
        if (!(a.v >= 0 && a.v < VERT.length) || !canSettle(st, uid, a.v, true)) fail('You can’t build there.');
        st.b[a.v] = { u: uid, c: 0 };
        if (st.setupI >= st.order.length) {
          const got = [];
          for (const hi of VERT[a.v].hexes) { const r = TERRAIN[st.board.hexes[hi].t]; if (r) { st.res[uid][r]++; got.push(r); } }
          log(st, `@${uid} settled and collected ${got.join(', ') || 'nothing'}.`);
        } else log(st, `@${uid} placed a settlement.`);
        st.need = 'road';
        st.lastV = a.v;
      } else if (a.kind === 'road') {
        if (st.need !== 'road') fail('Place a settlement first.');
        if (!(a.e >= 0 && a.e < EDGE.length) || !canRoad(st, uid, a.e, st.lastV)) fail('The road must touch your new settlement.');
        st.roads[a.e] = uid;
        st.need = 'settlement';
        st.lastV = null;
        st.setupI++;
        while (st.setupI < 2 * st.order.length && st.out[st.order[seqAt(st, st.setupI)]]) st.setupI++;
        if (st.setupI >= 2 * st.order.length) {
          st.phase = 'roll';
          st.turn = 0;
          if (st.out[st.order[0]]) nextTurn(st);
          updateLongest(st);
          log(st, 'Setup done. Time to roll!');
        } else st.turn = seqAt(st, st.setupI);
      } else fail('Unknown placement.');
      break;
    }
    case 'roll': {
      if (!mine || st.phase !== 'roll') fail(mine ? 'You already rolled.' : 'Not your turn.');
      const d = [1 + rng(6), 1 + rng(6)];
      st.dice = d;
      st.steal = null;
      const sum = d[0] + d[1];
      if (sum === 7) {
        st.owed = {};
        for (const u of st.order) if (!st.out[u] && cardsOf(st, u) > 7) st.owed[u] = Math.floor(cardsOf(st, u) / 2);
        st.after = 'main';
        st.phase = Object.keys(st.owed).length ? 'discard' : 'robber';
        log(st, `Rolled 7! ${Object.keys(st.owed).length ? 'Big hands give back half. ' : ''}@${uid} moves the bandit.`);
      } else {
        produce(st, sum);
        st.phase = 'main';
      }
      break;
    }
    case 'discard': {
      if (st.phase !== 'discard') fail('No one needs to discard now.');
      const owe = st.owed[uid];
      if (!owe) fail('You don’t need to discard.');
      const give = validBundle(a.cards);
      const total = give ? Object.values(give).reduce((x, y) => x + y, 0) : 0;
      if (total !== owe) fail(`Give back exactly ${owe} cards.`);
      if (Object.entries(give).some(([r, n]) => st.res[uid][r] < n)) fail('You don’t have those cards.');
      for (const [r, n] of Object.entries(give)) st.res[uid][r] -= n;
      delete st.owed[uid];
      log(st, `@${uid} gave back ${owe} cards.`);
      if (!Object.keys(st.owed).length) st.phase = 'robber';
      break;
    }
    case 'robber': {
      if (!mine || st.phase !== 'robber') fail('You can’t move the bandit now.');
      const hx = a.hex;
      if (!(hx >= 0 && hx < HEX.length)) fail('Pick a tile.');
      if (hx === st.board.robber) fail('Move the bandit to a different tile.');
      const victims = [...new Set(HEXV[hx].map((v) => st.b[v]).filter((x) => x && x.u !== uid).map((x) => x.u))]
        .filter((u) => cardsOf(st, u) > 0);
      let victim = null;
      if (victims.length) {
        victim = victims.length === 1 ? victims[0] : a.victim;
        if (!victims.includes(victim)) fail('Pick who to steal from.');
      }
      st.board.robber = hx;
      if (victim) {
        const pool = RES.flatMap((r) => Array(st.res[victim][r]).fill(r));
        const r = pool[rng(pool.length)];
        st.res[victim][r]--;
        st.res[uid][r]++;
        st.steal = { by: uid, from: victim, r };
        log(st, `@${uid} moved the bandit and stole a card from @${victim}.`);
      } else log(st, `@${uid} moved the bandit.`);
      st.phase = st.after || 'main';
      st.after = null;
      break;
    }
    case 'build': {
      if (!mine) fail('Not your turn.');
      const free = st.phase === 'roads' && a.kind === 'road';
      if (st.phase !== 'main' && !free) fail(st.phase === 'roll' ? 'Roll the dice first.' : 'Finish the current step first.');
      if (a.kind === 'road') {
        if (roadsOf(st, uid).length >= LIMIT.road) fail('You have no roads left.');
        if (!(a.e >= 0 && a.e < EDGE.length) || !canRoad(st, uid, a.e)) fail('Roads must connect to your own road or building.');
        if (!free) { if (!has(st, uid, COST.road)) fail('You need timber and clay.'); pay(st, uid, COST.road); }
        st.roads[a.e] = uid;
        updateLongest(st);
        log(st, `@${uid} built a road.`);
        if (free) {
          st.freeRoads--;
          if (st.freeRoads <= 0 || !anyRoadSpot(st, uid) || roadsOf(st, uid).length >= LIMIT.road) { st.phase = 'main'; st.freeRoads = 0; }
        }
      } else if (a.kind === 'settlement') {
        if (builds(st, uid, false) >= LIMIT.settlement) fail('No settlements left. Upgrade one to a city.');
        if (!(a.v >= 0 && a.v < VERT.length) || !canSettle(st, uid, a.v)) fail('Settlements must touch your road and can’t sit next to another building.');
        if (!has(st, uid, COST.settlement)) fail('You need timber, clay, wool and grain.');
        pay(st, uid, COST.settlement);
        st.b[a.v] = { u: uid, c: 0 };
        updateLongest(st);
        log(st, `@${uid} built a settlement.`);
      } else if (a.kind === 'city') {
        if (builds(st, uid, true) >= LIMIT.city) fail('No cities left.');
        if (!canCity(st, uid, a.v)) fail('A city replaces one of your settlements.');
        if (!has(st, uid, COST.city)) fail('You need 2 grain and 3 ore.');
        pay(st, uid, COST.city);
        st.b[a.v].c = 1;
        log(st, `@${uid} upgraded to a city.`);
      } else fail('Unknown building.');
      break;
    }
    case 'doneRoads':
      if (!mine || st.phase !== 'roads') fail('Nothing to finish.');
      st.phase = 'main';
      st.freeRoads = 0;
      break;
    case 'buyDev': {
      if (!mine || st.phase !== 'main') fail(mine ? 'Roll first.' : 'Not your turn.');
      if (!st.devDeck.length) fail('The development cards are gone.');
      if (!has(st, uid, COST.dev)) fail('You need wool, grain and ore.');
      pay(st, uid, COST.dev);
      st.fresh[uid].push(st.devDeck.pop());
      log(st, `@${uid} bought a development card.`);
      break;
    }
    case 'playDev': {
      if (!mine) fail('Not your turn.');
      if (!['roll', 'main'].includes(st.phase)) fail('You can’t play that right now.');
      if (st.devPlayed) fail('One development card per turn.');
      const card = a.card;
      if (card === 'monument') fail('Monuments count by themselves; no need to play them.');
      if (!st.dev[uid].includes(card)) fail(st.fresh[uid].includes(card) ? 'Cards bought this turn can be played from your next turn.' : 'You don’t have that card.');
      if (card !== 'guard' && st.phase === 'roll') fail('Roll first. Only a Guard can be played before rolling.');
      if (card === 'harvest') {
        const [r1, r2] = a.res || [];
        if (!RES.includes(r1) || !RES.includes(r2)) fail('Pick two resources.');
        removeOne(st.dev[uid], card);
        st.res[uid][r1]++;
        st.res[uid][r2]++;
        log(st, `@${uid} played Harvest.`);
      } else if (card === 'market') {
        const r = a.res;
        if (!RES.includes(r)) fail('Pick a resource.');
        removeOne(st.dev[uid], card);
        let got = 0;
        for (const u of st.order) if (u !== uid) { got += st.res[u][r]; st.res[u][r] = 0; }
        st.res[uid][r] += got;
        log(st, `@${uid} cornered the market on ${r} and collected ${got}.`);
      } else if (card === 'roadworks') {
        removeOne(st.dev[uid], card);
        st.freeRoads = Math.min(2, LIMIT.road - roadsOf(st, uid).length);
        if (st.freeRoads > 0 && anyRoadSpot(st, uid)) st.phase = 'roads'; else st.freeRoads = 0;
        log(st, `@${uid} played Roadworks.`);
      } else if (card === 'guard') {
        removeOne(st.dev[uid], card);
        st.knights[uid]++;
        updateArmy(st, uid);
        st.after = st.phase;
        st.phase = 'robber';
        log(st, `@${uid} sent a Guard.`);
      } else fail('Unknown card.');
      st.devPlayed = true;
      break;
    }
    case 'bank': {
      if (!mine || st.phase !== 'main') fail(mine ? 'Roll first.' : 'Not your turn.');
      const { give, get } = a;
      if (!RES.includes(give) || !RES.includes(get) || give === get) fail('Pick what to give and what to get.');
      const rate = rateFor(st, uid, give);
      if (st.res[uid][give] < rate) fail(`You need ${rate} ${give}.`);
      st.res[uid][give] -= rate;
      st.res[uid][get]++;
      log(st, `@${uid} traded ${rate} ${give} for 1 ${get} with the bank.`);
      break;
    }
    case 'offer': {
      if (!mine || st.phase !== 'main') fail(mine ? 'Roll first.' : 'Not your turn.');
      const give = validBundle(a.give), get = validBundle(a.get);
      if (!give || !get) fail('Pick what you give and what you want.');
      if (Object.keys(give).some((r) => get[r])) fail('Don’t ask for the same resource you give.');
      if (Object.entries(give).some(([r, n]) => st.res[uid][r] < n)) fail('You don’t have those cards.');
      st.offer = { from: uid, give, get };
      log(st, `@${uid} offers a trade.`);
      break;
    }
    case 'accept': {
      const o = st.offer;
      if (!o || st.phase !== 'main') fail('That offer is gone.');
      if (o.from === uid) fail('You made this offer.');
      if (Object.entries(o.get).some(([r, n]) => st.res[uid][r] < n)) fail('You don’t have what they asked for.');
      if (Object.entries(o.give).some(([r, n]) => st.res[o.from][r] < n)) fail('They no longer have those cards.');
      for (const [r, n] of Object.entries(o.give)) { st.res[o.from][r] -= n; st.res[uid][r] += n; }
      for (const [r, n] of Object.entries(o.get)) { st.res[uid][r] -= n; st.res[o.from][r] += n; }
      st.offer = null;
      log(st, `@${uid} accepted @${o.from}'s trade.`);
      break;
    }
    case 'cancelOffer':
      if (!st.offer || st.offer.from !== uid) fail('No offer to cancel.');
      st.offer = null;
      break;
    case 'end': {
      if (!mine) fail('Not your turn.');
      if (st.phase !== 'main') fail(st.phase === 'roll' ? 'Roll the dice first.' : 'Finish the current step first.');
      st.dev[uid].push(...st.fresh[uid]);
      st.fresh[uid] = [];
      st.devPlayed = false;
      st.offer = null;
      st.steal = null;
      st.dice = null;
      nextTurn(st);
      st.phase = 'roll';
      break;
    }
    default: fail('Unknown action.');
  }
  if (!st.winner && st.phase !== 'setup' && vp(st, cur(st)) >= st.target) {
    st.winner = cur(st);
    log(st, `@${st.winner} reached ${vp(st, st.winner)} points and wins!`);
  }
  st.n++;
  return st;
}

export function removePlayer(st, uid) {
  if (st.winner || !st.order.includes(uid) || st.out[uid]) return st;
  st.out[uid] = true;
  st.res[uid] = Object.fromEntries(RES.map((r) => [r, 0]));
  delete st.owed[uid];
  if (st.offer && st.offer.from === uid) st.offer = null;
  log(st, `@${uid} left; their buildings stay on the island.`);
  const left = st.order.filter((u) => !st.out[u]);
  if (left.length === 1) { st.winner = left[0]; return st; }
  if (st.phase === 'discard' && !Object.keys(st.owed).length) st.phase = 'robber';
  if (cur(st) === uid) {
    if (st.phase === 'setup') {
      st.need = 'settlement';
      st.lastV = null;
      st.setupI++;
      while (st.setupI < 2 * st.order.length && st.out[st.order[seqAt(st, st.setupI)]]) st.setupI++;
      if (st.setupI >= 2 * st.order.length) { st.phase = 'roll'; st.turn = 0; if (st.out[st.order[0]]) nextTurn(st); }
      else st.turn = seqAt(st, st.setupI);
    } else {
      st.phase = 'roll';
      st.after = null;
      st.devPlayed = false;
      st.freeRoads = 0;
      nextTurn(st);
    }
  }
  st.n++;
  return st;
}

export function result(st) { return st.winner ? { winners: [st.winner] } : null; }
export function describe(st, names) {
  if (!st.winner) return '';
  return st.order.map((u) => `${names[u] || 'Player'} ${vp(st, u)}`).join(', ') + ' points.';
}
export function toAct(st) {
  if (st.winner) return [];
  if (st.phase === 'discard') return Object.keys(st.owed);
  return [cur(st)];
}

// ───────────────────────────── view ─────────────────────────────

const PCOL = ['#C62828', '#1565C0', '#EF6C00', '#2E7D32'];
const TFILL = { forest: '#2F6B3B', hills: '#BF6A3D', pasture: '#94C66E', fields: '#E6C34A', mountains: '#8D939B', desert: '#E2CFA0' };
const RCOL = { timber: '#2F6B3B', clay: '#B5532C', wool: '#94C66E', grain: '#E3B505', ore: '#7D848C' };
const RLABEL = { timber: 'Timber', clay: 'Clay', wool: 'Wool', grain: 'Grain', ore: 'Ore' };

function resIcon(r) {
  const a = { viewBox: '0 0 24 24', class: 'hx-ico', 'aria-hidden': 'true', fill: 'currentColor', stroke: 'none' };
  switch (r) {
    case 'timber': return s('svg', a, s('path', { d: 'M12 2l6 9h-3l4 6H5l4-6H6z' }), s('rect', { x: 10.8, y: 17, width: 2.4, height: 5 }));
    case 'clay': return s('svg', a, s('rect', { x: 2, y: 5, width: 9, height: 6, rx: 1 }), s('rect', { x: 13, y: 5, width: 9, height: 6, rx: 1 }), s('rect', { x: 7, y: 13, width: 10, height: 6, rx: 1 }));
    case 'wool': return s('svg', a, s('circle', { cx: 8, cy: 12, r: 4.5 }), s('circle', { cx: 14, cy: 9.5, r: 4.5 }), s('circle', { cx: 15.5, cy: 14.5, r: 4.5 }), s('circle', { cx: 10, cy: 16, r: 3.5 }));
    case 'grain': return s('svg', a, s('rect', { x: 11.2, y: 4, width: 1.6, height: 18 }), ...[6, 10, 14].map((y) => s('ellipse', { cx: 9, cy: y, rx: 2.2, ry: 1.3, transform: `rotate(-35 9 ${y})` })), ...[6, 10, 14].map((y) => s('ellipse', { cx: 15, cy: y, rx: 2.2, ry: 1.3, transform: `rotate(35 15 ${y})` })));
    case 'ore': return s('svg', a, s('path', { d: 'M3 18l4-9 5-4 6 3 3 10z' }));
    default: return s('svg', a);
  }
}

const V = { root: null, vm: null, mode: null, key: null };
export function reset() { V.mode = null; V.key = null; }
const rerender = () => V.root && render(V.root, V.vm);

function housePath(x, y, k) {
  return `M${x - k} ${y + k * .8}V${y - k * .2}L${x} ${y - k}L${x + k} ${y - k * .2}V${y + k * .8}Z`;
}
function cityPath(x, y, k) {
  return `M${x - k * 1.25} ${y + k * .85}V${y - k * .1}L${x - k * .55} ${y - k * .75}L${x + k * .1} ${y - k * .1}V${y - k * .25}H${x + k * 1.25}V${y + k * .85}Z`;
}

function boardSVG(st, vm, spots) {
  const svg = s('svg', { viewBox: '-5.4 -5.1 10.8 10.2', class: 'hx-board', role: 'img', 'aria-label': 'Island map' });
  svg.append(s('rect', { x: -5.4, y: -5.1, width: 10.8, height: 10.2, rx: 1.1, class: 'hx-sea' }));
  // harbours
  for (const hb of st.board.harbors) {
    const e = EDGE[hb.e];
    const A = VERT[e.a], B = VERT[e.b];
    const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
    const len = Math.hypot(mx, my);
    const px = mx + (mx / len) * 0.62, py = my + (my / len) * 0.62;
    svg.append(
      s('line', { x1: px, y1: py, x2: A.x, y2: A.y, class: 'hx-pier' }),
      s('line', { x1: px, y1: py, x2: B.x, y2: B.y, class: 'hx-pier' }),
      s('circle', { cx: px, cy: py, r: 0.36, class: 'hx-port', style: hb.t === 'any' ? null : `fill:${RCOL[hb.t]}` }),
      s('text', { x: px, y: py + 0.12, class: 'hx-port-t' + (hb.t === 'any' ? '' : ' res') }, hb.t === 'any' ? '3:1' : '2:1'));
  }
  // tiles
  st.board.hexes.forEach((hx, hi) => {
    const pts = HEXV[hi].map((v) => `${VERT[v].x},${VERT[v].y}`).join(' ');
    const poly = s('polygon', { points: pts, class: 'hx-tile' + (spots.hexes.has(hi) ? ' pick' : ''), style: `fill:${TFILL[hx.t]}` });
    poly.append(s('title', null, hx.t));
    if (spots.hexes.has(hi)) poly.addEventListener('click', () => spots.onHex(hi));
    svg.append(poly);
    const { x, y } = HEX[hi];
    if (hx.n) {
      const g = s('g', { class: 'hx-num' + (hot(hx.n) ? ' hot' : '') + (st.board.robber === hi ? ' dim' : '') });
      g.append(s('circle', { cx: x, cy: y, r: 0.4 }), s('text', { x, y: y + 0.1 }, String(hx.n)));
      const pips = 6 - Math.abs(7 - hx.n);
      for (let k = 0; k < pips; k++) g.append(s('circle', { class: 'pip', cx: x + (k - (pips - 1) / 2) * 0.11, cy: y + 0.24, r: 0.035 }));
      if (spots.hexes.has(hi)) g.addEventListener('click', () => spots.onHex(hi));
      svg.append(g);
    }
    if (st.board.robber === hi) {
      const bx = x + (hx.n ? 0.58 : 0), by = y + 0.08;
      svg.append(s('g', { class: 'hx-bandit', 'aria-label': 'Bandit' },
        s('path', { d: `M${bx - 0.19} ${by + 0.3}Q${bx} ${by - 0.32} ${bx + 0.19} ${by + 0.3}Z` }),
        s('circle', { cx: bx, cy: by - 0.2, r: 0.13 })));
    }
  });
  // roads
  for (const [e, u] of Object.entries(st.roads)) {
    const E = EDGE[e];
    const A = VERT[E.a], B = VERT[E.b];
    const t = 0.16;
    const x1 = A.x + (B.x - A.x) * t, y1 = A.y + (B.y - A.y) * t, x2 = B.x + (A.x - B.x) * t, y2 = B.y + (A.y - B.y) * t;
    svg.append(s('line', { x1, y1, x2, y2, class: 'hx-road-under' }), s('line', { x1, y1, x2, y2, class: 'hx-road', style: `stroke:${PCOL[st.colors[u]]}` }));
  }
  // spots for new roads
  for (const e of spots.edges) {
    const E = EDGE[e];
    const A = VERT[E.a], B = VERT[E.b];
    const hit = s('line', { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: 'hx-edge-hit' });
    const vis = s('line', { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: 'hx-edge-spot' });
    hit.addEventListener('click', () => spots.onEdge(e));
    vis.addEventListener('click', () => spots.onEdge(e));
    svg.append(vis, hit);
  }
  // buildings
  for (const [v, x] of Object.entries(st.b)) {
    const P = VERT[v];
    const el = s('path', { d: x.c ? cityPath(P.x, P.y, 0.32) : housePath(P.x, P.y, 0.27), class: 'hx-bld' + (spots.verts.has(Number(v)) ? ' pick' : ''), style: `fill:${PCOL[st.colors[x.u]]}` });
    if (spots.verts.has(Number(v))) el.addEventListener('click', () => spots.onVert(Number(v)));
    svg.append(el);
  }
  for (const v of spots.verts) {
    if (st.b[v]) continue;
    const P = VERT[v];
    const c = s('circle', { cx: P.x, cy: P.y, r: 0.2, class: 'hx-vert-spot' });
    c.addEventListener('click', () => spots.onVert(v));
    svg.append(c);
  }
  return svg;
}

function resRow(st, u) {
  return h('div.hx-res', { 'aria-label': 'Your resources' }, RES.map((r) => h('span', { class: 'hx-chip', style: { '--rc': RCOL[r] }, title: RLABEL[r] },
    resIcon(r), h('b', null, st.res[u][r]))));
}

function stepperSheet(title, text, max, need, onDone, opts = {}) {
  const pick = Object.fromEntries(RES.map((r) => [r, 0]));
  const body = h('div.hx-steps');
  const draw = () => {
    const total = Object.values(pick).reduce((a, b) => a + b, 0);
    body.replaceChildren(
      text ? h('p.sheet-text', null, text) : null,
      ...RES.map((r) => h('div.hx-step', null,
        h('span', { class: 'hx-chip', style: { '--rc': RCOL[r] } }, resIcon(r), h('small', null, RLABEL[r])),
        h('button.btn.ghost.small', { 'aria-label': `One less ${r}`, disabled: !pick[r], onclick: () => { pick[r]--; draw(); } }, '−'),
        h('b', null, pick[r]),
        h('button.btn.ghost.small', { 'aria-label': `One more ${r}`, disabled: (max && pick[r] >= max[r]) || (need && total >= need), onclick: () => { pick[r]++; draw(); } }, '+'))),
      h('button.btn', { disabled: need ? total !== need : total === 0, onclick: () => { closeSheet(); onDone({ ...pick }); } },
        need ? (total === need ? opts.okLabel || 'Done' : `Pick ${need - total} more`) : opts.okLabel || 'Done'));
  };
  draw();
  sheet(title, body, { onClose: opts.onClose });
}

function tradeSheet(st, vm) {
  const me = vm.me;
  let give = null, get = null;
  const body = h('div.hx-trade');
  const draw = () => {
    const rate = give ? rateFor(st, me, give) : null;
    body.replaceChildren(
      h('h3', null, 'With the bank'),
      h('p.fine', null, 'Give'),
      h('div.hx-picks', null, RES.map((r) => h('button', {
        class: 'hx-pick' + (give === r ? ' on' : ''), style: { '--rc': RCOL[r] },
        disabled: st.res[me][r] < rateFor(st, me, r),
        onclick: () => { give = r; if (get === r) get = null; draw(); },
      }, resIcon(r), h('small', null, `${rateFor(st, me, r)}:1`)))),
      h('p.fine', null, 'Get'),
      h('div.hx-picks', null, RES.map((r) => h('button', {
        class: 'hx-pick' + (get === r ? ' on' : ''), style: { '--rc': RCOL[r] }, disabled: r === give,
        onclick: () => { get = r; draw(); },
      }, resIcon(r), h('small', null, RLABEL[r])))),
      h('button.btn', { disabled: !give || !get, onclick: () => { closeSheet(); vm.act({ type: 'bank', give, get }); } },
        give && get ? `Trade ${rate} ${give} for 1 ${get}` : 'Pick both'),
      h('h3', null, 'With other players'),
      h('button.btn.ghost', {
        onclick: () => {
          closeSheet();
          stepperSheet('You give', null, st.res[me], 0, (g) => {
            stepperSheet('You want', null, null, 0, (w) => vm.act({ type: 'offer', give: g, get: w }), { okLabel: 'Offer to everyone' });
          }, { okLabel: 'Next' });
        },
      }, 'Make an offer…'));
  };
  draw();
  sheet('Trade', body);
}

function devSheet(st, vm) {
  const me = vm.me;
  const counts = {};
  for (const c of st.dev[me]) counts[c] = (counts[c] || 0) + 1;
  const freshCounts = {};
  for (const c of st.fresh[me]) freshCounts[c] = (freshCounts[c] || 0) + 1;
  const canPlay = cur(st) === me && !st.devPlayed && ['roll', 'main'].includes(st.phase);
  const play = async (card) => {
    closeSheet();
    if (card === 'harvest') {
      stepperSheet('Harvest: pick two', null, null, 2, (p) => {
        const res = RES.flatMap((r) => Array(p[r]).fill(r));
        vm.act({ type: 'playDev', card, res });
      }, { okLabel: 'Take them' });
    } else if (card === 'market') {
      const r = await choose('Corner the market', 'Everyone gives you all their cards of one resource.', RES.map((x) => ({ label: RLABEL[x], value: x })));
      if (r) vm.act({ type: 'playDev', card, res: r });
    } else vm.act({ type: 'playDev', card });
  };
  const names = Object.keys(DEV_NAME);
  const rows = names.filter((c) => counts[c] || freshCounts[c]).map((c) => h('div.hx-dev', null,
    h('b', null, DEV_NAME[c]), h('small', null, `×${(counts[c] || 0) + (freshCounts[c] || 0)}${freshCounts[c] ? ` (${freshCounts[c]} new)` : ''}`),
    c === 'monument' ? h('small.fine', null, '+1 point each') : h('button.btn.small', {
      disabled: !canPlay || !counts[c] || (c !== 'guard' && st.phase === 'roll'),
      onclick: () => play(c),
    }, 'Play')));
  sheet('Development cards', rows.length ? rows : h('p.sheet-text', null, 'You have none yet. They cost wool, grain and ore.'));
}

export function render(root, vm) {
  V.root = root; V.vm = vm;
  const st = vm.state;
  const me = vm.me;
  const names = vm.names;
  const playing = st.order.includes(me) && !st.out[me];
  const myTurn = playing && !st.winner && cur(st) === me;
  if (V.key !== `${vm.gameKey}:${st.n}`) { V.key = `${vm.gameKey}:${st.n}`; if (!myTurn || st.phase !== 'main') V.mode = null; }

  // where can I click on the board?
  const spots = { verts: new Set(), edges: new Set(), hexes: new Set(), onVert() {}, onEdge() {}, onHex() {} };
  if (myTurn) {
    if (st.phase === 'setup') {
      if (st.need === 'settlement') VERT.forEach((_, v) => { if (canSettle(st, me, v, true)) spots.verts.add(v); });
      else EDGE.forEach((_, e) => { if (canRoad(st, me, e, st.lastV)) spots.edges.add(e); });
      spots.onVert = (v) => vm.act({ type: 'place', kind: 'settlement', v });
      spots.onEdge = (e) => vm.act({ type: 'place', kind: 'road', e });
    } else if (st.phase === 'robber') {
      st.board.hexes.forEach((_, hi) => { if (hi !== st.board.robber) spots.hexes.add(hi); });
      spots.onHex = async (hi) => {
        const victims = [...new Set(HEXV[hi].map((v) => st.b[v]).filter((x) => x && x.u !== me).map((x) => x.u))].filter((u) => cardsOf(st, u) > 0);
        let victim = null;
        if (victims.length > 1) {
          victim = await choose('Steal from…', null, victims.map((u) => ({ label: names[u] || 'Player', sub: `${cardsOf(st, u)} cards`, value: u })));
          if (!victim) return;
        }
        vm.act({ type: 'robber', hex: hi, victim });
      };
    } else if (st.phase === 'roads' || (st.phase === 'main' && V.mode === 'road')) {
      EDGE.forEach((_, e) => { if (canRoad(st, me, e)) spots.edges.add(e); });
      spots.onEdge = (e) => { if (st.phase !== 'roads') V.mode = null; vm.act({ type: 'build', kind: 'road', e }); };
    } else if (st.phase === 'main' && V.mode === 'settlement') {
      VERT.forEach((_, v) => { if (canSettle(st, me, v)) spots.verts.add(v); });
      spots.onVert = (v) => { V.mode = null; vm.act({ type: 'build', kind: 'settlement', v }); };
    } else if (st.phase === 'main' && V.mode === 'city') {
      VERT.forEach((_, v) => { if (canCity(st, me, v)) spots.verts.add(v); });
      spots.onVert = (v) => { V.mode = null; vm.act({ type: 'build', kind: 'city', v }); };
    }
  }

  const seats = h('div.seats.hx-seats', null, st.order.map((u) => {
    const isTurn = !st.winner && (st.phase === 'discard' ? st.owed[u] : cur(st) === u);
    const devCount = st.dev[u].length + st.fresh[u].length;
    return h('div', { class: 'seat' + (isTurn ? ' turn' : '') + (st.out[u] ? ' out' : '') + (u === me ? ' me' : '') },
      h('span.seat-name', null, h('i.hx-swatch', { style: { background: PCOL[st.colors[u]] } }), names[u] || '—', vm.online[u] === false ? h('i.off', { title: 'offline' }) : null),
      h('span.seat-meta', null, `${vp(st, u, u === me)} pts · ${cardsOf(st, u)} cards${devCount ? ` · ${devCount} dev` : ''}`),
      h('span.pk-tags', null,
        st.longest === u ? h('span.chip-tag', null, 'Longest road') : null,
        st.army === u ? h('span.chip-tag', null, 'Strongest guard') : null,
        st.knights[u] ? h('span.chip-tag', null, `${st.knights[u]} guard${st.knights[u] > 1 ? 's' : ''}`) : null,
        st.owed[u] ? h('span.chip-tag.state', null, `discard ${st.owed[u]}`) : null));
  }));

  const dice = st.dice ? h('div.hx-dice', { 'aria-label': `Dice: ${st.dice[0]} and ${st.dice[1]}` },
    st.dice.map((d) => h('span.hx-die', null, d)), h('b', null, `= ${st.dice[0] + st.dice[1]}`)) : null;

  let status = '';
  if (st.winner) status = '';
  else if (!playing) status = 'You are watching.';
  else if (st.phase === 'setup') status = myTurn ? (st.need === 'settlement' ? 'Place a settlement: tap a glowing corner.' : 'Place a road next to it.') : `${names[cur(st)] || 'Someone'} is placing.`;
  else if (st.phase === 'discard') status = st.owed[me] ? `Rolled 7: give back ${st.owed[me]} cards.` : 'Waiting for players to give back cards…';
  else if (st.phase === 'robber') status = myTurn ? 'Move the bandit: tap a tile.' : `${names[cur(st)] || 'Someone'} is moving the bandit.`;
  else if (st.phase === 'roads') status = myTurn ? `Place ${st.freeRoads} free road${st.freeRoads > 1 ? 's' : ''}.` : `${names[cur(st)] || 'Someone'} is building roads.`;
  else if (myTurn) status = st.phase === 'roll' ? 'Your turn: roll the dice.' : V.mode ? `Tap where to build the ${V.mode}.` : 'Build, trade, or end your turn.';
  else status = `${names[cur(st)] || 'Someone'}'s turn.`;

  const steal = st.steal && (st.steal.by === me || st.steal.from === me)
    ? h('p.fine.center', null, st.steal.by === me ? `You stole 1 ${st.steal.r} from ${names[st.steal.from] || 'them'}.` : `${names[st.steal.by] || 'Someone'} stole 1 ${st.steal.r} from you.`) : null;

  const offer = st.offer ? h('div.hx-offer', null,
    h('p', null, h('b', null, st.offer.from === me ? 'You offer' : `${names[st.offer.from] || 'Someone'} offers`), ' ',
      Object.entries(st.offer.give).map(([r, n]) => `${n} ${r}`).join(', '), ' for ', Object.entries(st.offer.get).map(([r, n]) => `${n} ${r}`).join(', ')),
    st.offer.from === me
      ? h('button.btn.ghost.small', { onclick: () => vm.act({ type: 'cancelOffer' }) }, 'Cancel offer')
      : playing ? h('button.btn.small', {
        disabled: Object.entries(st.offer.get).some(([r, n]) => st.res[me][r] < n),
        onclick: () => vm.act({ type: 'accept' }),
      }, 'Accept') : null) : null;

  const actions = h('div.actions');
  if (playing && st.phase === 'discard' && st.owed[me]) {
    actions.append(h('button.btn', { onclick: () => stepperSheet(`Give back ${st.owed[me]}`, null, st.res[me], st.owed[me], (p) => vm.act({ type: 'discard', cards: p }), { okLabel: 'Give back' }) }, `Give back ${st.owed[me]} cards`));
  }
  if (myTurn && st.phase === 'roll') {
    actions.append(h('button.btn', { onclick: () => vm.act({ type: 'roll' }) }, 'Roll dice'));
    if (st.dev[me].includes('guard') && !st.devPlayed) actions.append(h('button.btn.ghost', { onclick: () => vm.act({ type: 'playDev', card: 'guard' }) }, 'Play a Guard first'));
  }
  if (myTurn && st.phase === 'roads') actions.append(h('button.btn.ghost', { onclick: () => vm.act({ type: 'doneRoads' }) }, 'Skip the rest'));
  if (myTurn && st.phase === 'main') {
    const can = (c) => has(st, me, COST[c]);
    const modeBtn = (kind, label) => h('button', {
      class: 'btn small ' + (V.mode === kind ? '' : 'ghost'),
      disabled: !can(kind),
      onclick: () => { V.mode = V.mode === kind ? null : kind; rerender(); },
    }, label);
    actions.append(
      modeBtn('road', 'Road'), modeBtn('settlement', 'Settlement'), modeBtn('city', 'City'),
      h('button.btn.ghost.small', { disabled: !can('dev') || !st.devDeck.length, onclick: () => vm.act({ type: 'buyDev' }) }, 'Dev card'),
      h('button.btn.ghost.small', { onclick: () => tradeSheet(st, vm) }, 'Trade'),
      h('button.btn.dark.small', { onclick: () => { V.mode = null; vm.act({ type: 'end' }); } }, 'End turn'));
  }
  const devTotal = playing ? st.dev[me].length + st.fresh[me].length : 0;

  root.replaceChildren(h('div.hexlands', null,
    seats,
    h('div.hx-wrap', null, boardSVG(st, vm, spots), dice),
    status ? h('p', { class: 'status' + (myTurn ? ' mine' : '') }, status) : null,
    steal, offer, actions,
    playing ? h('div.hx-me', null,
      resRow(st, me),
      h('button.btn.ghost.small', { onclick: () => devSheet(st, vm) }, `Dev cards${devTotal ? ` (${devTotal})` : ''}`),
      h('details.hx-costs', null, h('summary', null, 'Building costs'),
        h('ul', null, Object.entries(COST).map(([k, c]) => h('li', null, h('b', null, k === 'dev' ? 'Dev card' : k[0].toUpperCase() + k.slice(1)), ': ',
          Object.entries(c).map(([r, n]) => `${n} ${r}`).join(', ')))))) : null,
    st.log.length ? h('ul.log', null, st.log.slice(-3).map((l) => h('li', null, vm.fmt(l)))) : null));

  if (playing && st.phase === 'discard' && st.owed[me] && !document.querySelector('.sheet')) {
    stepperSheet(`Give back ${st.owed[me]}`, 'A 7 was rolled and you hold more than 7 cards.', st.res[me], st.owed[me], (p) => vm.act({ type: 'discard', cards: p }), { okLabel: 'Give back' });
  }
}
