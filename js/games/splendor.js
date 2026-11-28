// Splendor: collect gems, buy development cards (permanent discounts), attract nobles.
import { fail, shuffle } from '../util.js';
import { h, injectCSS, svgURL, Stage, wait, sheet, fly, rectOf } from '../ui.js';
import { avatarEl } from '../avatars.js';
import { sfx, banner } from '../fx.js';

export const GEMS = ['w', 'u', 'g', 'r', 'k'];
export const GEM = {
  w: { name: 'Diamond', col: '#f1f3f5', dark: '#868e96', ink: '#343a40' },
  u: { name: 'Sapphire', col: '#1c7ed6', dark: '#0b4a8b', ink: '#fff' },
  g: { name: 'Emerald', col: '#2f9e44', dark: '#14532d', ink: '#fff' },
  r: { name: 'Ruby', col: '#e03131', dark: '#7f1d1d', ink: '#fff' },
  k: { name: 'Onyx', col: '#343a40', dark: '#0b0d10', ink: '#fff' },
  o: { name: 'Gold', col: '#fab005', dark: '#a86f00', ink: '#3b2a00' },
};
const L1 = 'k0w1u1g1r1 k0w1u2g1r1 k0w2u2r1 k0g1r3k1 k0g2r1 k0w2g2 k0g3 k1u4 u0w1g1r1k1 u0w1g1r2k1 u0w1g2r2 u0u1g3r1 u0w1k2 u0g2k2 u0k3 u1r4 w0u1g1r1k1 w0u1g2r1k1 w0u2g2k1 w0w3u1k1 w0r2k1 w0u2k2 w0u3 w1g4 g0w1u1r1k1 g0w1u1r1k2 g0u1r2k2 g0w1u3g1 g0w2u1 g0u2r2 g0r3 g1k4 r0w1u1g1k1 r0w2u1g1k1 r0w2g1k2 r0w1r1k3 r0u2g1 r0w2r2 r0w3 r1w4';
const L2 = 'k1w3u2g2 k1w3g3k2 k2u1g4r2 k2g5r3 k2w5 k3k6 u1u2g2r3 u1u2g3k3 u2w5u3 u2w2r1k4 u2u5 u3u6 w1g3r2k2 w1w2u3r3 w2g1r4k2 w2r5k3 w2r5 w3w6 g1w3g2r3 g1w2u3k2 g2w4u2k1 g2u5g3 g2g5 g3g6 r1w2r2k3 r1u3r2k3 r2w1u4g2 r2w3k5 r2k5 r3r6';
const L3 = 'k3w3u3g5r3 k4r7 k4g3r6k3 k5r7k3 u3w3g3r3k5 u4w7 u4w6u3k3 u5w7u3 w3u3g3r5k3 w4k7 w4w3r3k6 w5w3k7 g3w5u3r3k3 g4u7 g4w3u6g3 g5u7g3 r3w3u5g3k3 r4g7 r4u3g6r3 r5g7r3';
const NOBLES = ['w4u4', 'u4g4', 'g4r4', 'r4k4', 'k4w4', 'w3u3k3', 'w3u3g3', 'u3g3r3', 'g3r3k3', 'w3r3k3'];
const parseCost = (str) => { const o = {}; for (const m of str.matchAll(/([wugrk])(\d+)/g)) o[m[1]] = Number(m[2]); return o; };
export const CARDS = {};
[L1, L2, L3].forEach((list, li) => list.split(' ').forEach((t, i) => {
  CARDS[`${li + 1}-${i}`] = { id: `${li + 1}-${i}`, lvl: li + 1, bonus: t[0], pts: Number(t[1]), cost: parseCost(t.slice(2)) };
}));
export const NOBLE = Object.fromEntries(NOBLES.map((t, i) => [`n${i}`, { id: `n${i}`, req: parseCost(t) }]));

export function setup(players, opts = {}, { rng = Math.random } = {}) {
  const n = players.length;
  const g = n === 2 ? 4 : n === 3 ? 5 : 7;
  const decks = { 1: [], 2: [], 3: [] };
  for (const c of Object.values(CARDS)) decks[c.lvl].push(c.id);
  for (const l of [1, 2, 3]) shuffle(decks[l], rng);
  const board = { 1: decks[1].splice(0, 4), 2: decks[2].splice(0, 4), 3: decks[3].splice(0, 4) };
  const nobles = shuffle(Object.keys(NOBLE), rng).slice(0, n + 1);
  const p = Object.fromEntries(players.map((u) => [u, { gems: { w: 0, u: 0, g: 0, r: 0, k: 0, o: 0 }, cards: [], reserved: [], nobles: [] }]));
  const start = Math.floor(rng() * n);
  return { players, bank: { w: g, u: g, g, r: g, k: g, o: 5 }, decks, board, nobles, p, turn: start, start, target: Number(opts.target || 15), final: false, phase: 'play', ev: 0, last: null, deal: 1 };
}

export const bonuses = (s, u) => { const b = { w: 0, u: 0, g: 0, r: 0, k: 0 }; for (const id of s.p[u].cards) b[CARDS[id].bonus]++; return b; };
export const points = (s, u) => s.p[u].cards.reduce((t, id) => t + CARDS[id].pts, 0) + s.p[u].nobles.length * 3;
const gemCount = (g) => Object.values(g).reduce((a, b) => a + b, 0);
export function payment(s, u, id) {
  const c = CARDS[id], b = bonuses(s, u), have = s.p[u].gems;
  const pay = { w: 0, u: 0, g: 0, r: 0, k: 0, o: 0 };
  let gold = 0;
  for (const k of GEMS) {
    const need = Math.max(0, (c.cost[k] || 0) - b[k]);
    const use = Math.min(need, have[k]);
    pay[k] = use; gold += need - use;
  }
  if (gold > have.o) return null;
  pay.o = gold;
  return pay;
}

function nextTurn(s) {
  s.turn = (s.turn + 1) % s.players.length;
  if (s.final && s.turn === s.start) s.phase = 'over';
}
function afterAction(s, u) {
  const b = bonuses(s, u);
  const can = s.nobles.filter((id) => Object.entries(NOBLE[id].req).every(([k, v]) => b[k] >= v));
  if (can.length) {
    const id = can[0];
    s.nobles = s.nobles.filter((x) => x !== id);
    s.p[u].nobles.push(id);
    s.last.noble = id;
  }
  if (points(s, u) >= s.target) s.final = true;
  if (gemCount(s.p[u].gems) > 10) { s.phase = 'return'; return; }
  nextTurn(s);
}

export function move(s0, uid, a) {
  const s = JSON.parse(JSON.stringify(s0));
  if (s.phase === 'over') fail('The game is over.');
  if (s.players[s.turn] !== uid) fail('Not your turn.');
  const P = s.p[uid];
  if (s.phase === 'return') {
    if (a.type !== 'return') fail('Return gems down to 10 first.');
    const r = a.gems || {};
    const n = Object.values(r).reduce((x, y) => x + y, 0);
    if (gemCount(P.gems) - n !== 10) fail('Return gems so you keep exactly 10.');
    for (const [k, v] of Object.entries(r)) { if (v < 0 || P.gems[k] < v) fail('You don’t have those gems.'); }
    for (const [k, v] of Object.entries(r)) { P.gems[k] -= v; s.bank[k] += v; }
    s.phase = 'play'; s.ev++;
    nextTurn(s);
    return s;
  }
  s.last = { u: uid };
  if (a.type === 'take') {
    const t = a.gems || {};
    const ks = Object.keys(t).filter((k) => t[k] > 0);
    if (ks.some((k) => !GEMS.includes(k))) fail('You can’t take gold directly.');
    const total = ks.reduce((x, k) => x + t[k], 0);
    if (ks.length === 1 && t[ks[0]] === 2) { if (s.bank[ks[0]] < 4) fail('Take two of a colour only when 4 or more are left.'); }
    else {
      if (ks.some((k) => t[k] !== 1)) fail('Take 3 different gems, or 2 of the same colour.');
      const avail = GEMS.filter((k) => s.bank[k] > 0).length;
      if (total !== Math.min(3, avail) && total < 3) { if (total < Math.min(3, avail)) fail('Take 3 different gems (fewer only if the bank runs out).'); }
      if (total > 3) fail('At most 3 gems.');
    }
    for (const k of ks) { if (s.bank[k] < t[k]) fail('Not enough in the bank.'); }
    for (const k of ks) { s.bank[k] -= t[k]; P.gems[k] += t[k]; }
    Object.assign(s.last, { t: 'take', gems: t });
  } else if (a.type === 'reserve') {
    if (P.reserved.length >= 3) fail('You can hold 3 reserved cards.');
    let id;
    if (a.deck) { id = s.decks[a.lvl]?.pop(); if (!id) fail('That deck is empty.'); }
    else { id = s.board[a.lvl]?.[a.i]; if (!id) fail('No card there.'); s.board[a.lvl][a.i] = s.decks[a.lvl].pop() || null; }
    P.reserved.push(id);
    let gold = false;
    if (s.bank.o > 0) { s.bank.o--; P.gems.o++; gold = true; }
    Object.assign(s.last, { t: 'reserve', id, gold, lvl: a.lvl, i: a.i, deck: !!a.deck });
  } else if (a.type === 'buy') {
    let id;
    if (a.reserved) { id = a.reserved; if (!P.reserved.includes(id)) fail('Not one of your reserved cards.'); }
    else { id = s.board[a.lvl]?.[a.i]; if (!id) fail('No card there.'); }
    const pay = payment(s, uid, id);
    if (!pay) fail('You can’t afford that yet.');
    for (const [k, v] of Object.entries(pay)) { P.gems[k] -= v; s.bank[k] += v; }
    if (a.reserved) P.reserved = P.reserved.filter((x) => x !== id);
    else s.board[a.lvl][a.i] = s.decks[a.lvl].pop() || null;
    P.cards.push(id);
    Object.assign(s.last, { t: 'buy', id, from: a.reserved ? 'reserve' : 'board', lvl: a.lvl, i: a.i });
  } else fail('Unknown action');
  s.ev++;
  afterAction(s, uid);
  return s;
}

export function result(s) {
  if (s.phase !== 'over') return null;
  const sc = Object.fromEntries(s.players.map((u) => [u, points(s, u)]));
  const top = Math.max(...Object.values(sc));
  let w = s.players.filter((u) => sc[u] === top);
  if (w.length > 1) { const few = Math.min(...w.map((u) => s.p[u].cards.length)); w = w.filter((u) => s.p[u].cards.length === few); }
  return { winners: w, sub: `${top} prestige`, scores: sc, emoji: '💎', delay: 1600 };
}
export const toAct = (s) => (s.phase === 'over' ? [] : [s.players[s.turn]]);
export function removePlayer(s0, uid) {
  const s = JSON.parse(JSON.stringify(s0));
  const i = s.players.indexOf(uid);
  if (i < 0 || s.phase === 'over') return s;
  for (const [k, v] of Object.entries(s.p[uid].gems)) s.bank[k] += v;
  const wasTurn = s.turn === i;
  s.players.splice(i, 1);
  delete s.p[uid];
  if (s.players.length < 1) { s.phase = 'over'; return s; }
  if (s.start > i) s.start--; else if (s.start === i) s.start %= s.players.length;
  if (s.turn > i) s.turn--;
  else if (wasTurn) { s.turn %= s.players.length; s.phase = 'play'; if (s.final && s.turn === s.start) s.phase = 'over'; }
  if (s.players.length === 1) s.phase = 'over';
  s.ev++;
  return s;
}

// ── art (original prints) ──
function gemShape(k, x, y, r) {
  const g = GEM[k];
  return `<g transform="translate(${x} ${y})"><path d="M${-r} ${-r * 0.25}L${-r * 0.55} ${-r * 0.8}H${r * 0.55}L${r} ${-r * 0.25}L0 ${r}Z" fill="${g.col}" stroke="${g.dark}" stroke-width="${r * 0.12}"/>
<path d="M${-r} ${-r * 0.25}H${r}M${-r * 0.55} ${-r * 0.8}L${-r * 0.3} ${-r * 0.25}L0 ${-r * 0.8}L${r * 0.3} ${-r * 0.25}L${r * 0.55} ${-r * 0.8}M${-r * 0.3} ${-r * 0.25}L0 ${r}L${r * 0.3} ${-r * 0.25}" stroke="${k === 'w' ? '#adb5bd' : 'rgba(255,255,255,.55)'}" stroke-width="${r * 0.07}" fill="none"/></g>`;
}
const SCENE = {
  1: (c, d) => `<path d="M0 230 60 150 110 200 160 120 250 230z" fill="${d}" opacity=".55"/><path d="M0 250 80 190 140 240 250 170V250z" fill="${d}" opacity=".8"/><path d="M95 250v-46q30-26 60 0v46" fill="#1a1a1a" opacity=".55"/><path d="M95 204q30-26 60 0" stroke="#8b5a2b" stroke-width="7" fill="none"/>`,
  2: (c, d) => `<path d="M0 205q30-12 60 0t60 0 60 0 70 0V250H0z" fill="${d}" opacity=".7"/><path d="M80 196l90 0-12 20h-66z" fill="#6b4226"/><path d="M125 196V110l40 70z" fill="#fff" opacity=".9"/><path d="M121 196V120l-34 62z" fill="#fff" opacity=".75"/><path d="M0 222q30-10 60 0t60 0 60 0 70 0" stroke="#fff" stroke-width="3" fill="none" opacity=".5"/>`,
  3: (c, d) => `<path d="M30 250V150h190v100z" fill="${d}" opacity=".75"/><path d="M20 152 125 96 230 152z" fill="${d}"/><g fill="#fff8e1" opacity=".85"><path d="M55 250v-48q15-20 30 0v48z"/><path d="M110 250v-58q15-22 30 0v58z"/><path d="M165 250v-48q15-20 30 0v48z"/></g><circle cx="125" cy="128" r="10" fill="#ffd43b"/>`,
};
function cardSVG(id) {
  const c = CARDS[id];
  const g = GEM[c.bonus];
  const sky = c.bonus === 'w' ? ['#f8f9fa', '#ced4da'] : c.bonus === 'k' ? ['#868e96', '#343a40'] : [g.col, g.dark];
  const costs = GEMS.filter((k) => c.cost[k]);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 350"><defs>
<linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient>
<clipPath id="cl"><rect x="8" y="8" width="234" height="334" rx="16"/></clipPath></defs>
<rect x="2" y="2" width="246" height="346" rx="20" fill="#fffaf0" stroke="#c9b48a" stroke-width="4"/>
<g clip-path="url(#cl)"><rect x="8" y="8" width="234" height="334" fill="url(#sk)"/><g transform="translate(0 92)">${SCENE[c.lvl](g.col, c.bonus === 'w' ? '#495057' : g.dark)}</g>
<rect x="8" y="8" width="234" height="74" fill="rgba(255,255,255,.82)"/></g>
${c.pts ? `<text x="30" y="66" font-family="Fredoka,Georgia,serif" font-weight="700" font-size="58" fill="#fff" stroke="#3a2a14" stroke-width="5" paint-order="stroke">${c.pts}</text>` : ''}
${gemShape(c.bonus, 205, 45, 28)}
${costs.map((k, i) => { const y = 318 - (costs.length - 1 - i) * 50; return `<circle cx="42" cy="${y}" r="21" fill="${GEM[k].col}" stroke="${k === 'w' ? '#868e96' : '#fff'}" stroke-width="4"/><text x="42" y="${y + 10}" text-anchor="middle" font-family="Fredoka,Arial" font-weight="700" font-size="28" fill="${GEM[k].ink}" stroke="${k === 'w' ? 'none' : 'rgba(0,0,0,.3)'}" stroke-width="1">${c.cost[k]}</text>`; }).join('')}</svg>`;
}
function nobleSVG(id) {
  const n = NOBLE[id];
  const req = GEMS.filter((k) => n.req[k]);
  const robe = ['#862e9c', '#c92a2a', '#1864ab', '#2b8a3e', '#e67700'][Number(id.slice(1)) % 5];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect x="2" y="2" width="196" height="196" rx="16" fill="#f8ecd4" stroke="#b08d57" stroke-width="4"/>
<rect x="60" y="10" width="130" height="180" rx="10" fill="#e9d8b4"/>
<path d="M78 190q4-56 47-62 43 6 47 62z" fill="${robe}"/><path d="M110 132q15 12 30 0l-4 16q-11 8-22 0z" fill="#fff"/>
<circle cx="125" cy="96" r="28" fill="#f2c9a0"/><path d="M95 92q2-34 30-36 28 2 30 36-8-16-30-16t-30 16z" fill="#5c3d21"/>
<path d="M99 66l8-16 9 10 9-14 9 14 9-10 8 16z" fill="#fab005" stroke="#a86f00" stroke-width="2"/>
<text x="16" y="44" font-family="Fredoka,Georgia,serif" font-weight="700" font-size="38" fill="#fff" stroke="#3a2a14" stroke-width="4" paint-order="stroke">3</text>
${req.map((k, i) => `<rect x="14" y="${70 + i * 40}" width="34" height="34" rx="6" fill="${GEM[k].col}" stroke="${k === 'w' ? '#868e96' : '#fff'}" stroke-width="3"/><text x="31" y="${94 + i * 40}" text-anchor="middle" font-family="Fredoka,Arial" font-weight="700" font-size="22" fill="${GEM[k].ink}">${n.req[k]}</text>`).join('')}</svg>`;
}
function backSVG(l) {
  const col = ['#2f9e44', '#f59f00', '#1c7ed6'][l - 1];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 350"><rect x="2" y="2" width="246" height="346" rx="20" fill="${col}" stroke="#fff" stroke-width="6"/>
<rect x="18" y="18" width="214" height="314" rx="12" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="4"/>
${Array.from({ length: l }, (_, i) => `<circle cx="${125 + (i - (l - 1) / 2) * 34}" cy="300" r="10" fill="#fff"/>`).join('')}
<path d="M125 110l50 30-50 90-50-90z" fill="rgba(255,255,255,.85)"/><path d="M75 140h100M100 110l25 30 25-30M100 140l25 90 25-90" stroke="${col}" stroke-width="4" fill="none"/></svg>`;
}
const cardURL = (id) => svgURL('sp:' + id, () => cardSVG(id));
const nobleURL = (id) => svgURL('sp:' + id, () => nobleSVG(id));
const deckURL = (l) => svgURL('sp:back' + l, () => backSVG(l));
const chipSVG = (k) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="${GEM[k].col}" stroke="${GEM[k].dark}" stroke-width="5"/><circle cx="50" cy="50" r="34" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="4" stroke-dasharray="9 7"/>${k === 'o' ? '<path d="M50 24l7 16 17 2-13 11 4 17-15-9-15 9 4-17-13-11 17-2z" fill="#fff8db" stroke="#a86f00" stroke-width="2"/>' : gemShape(k, 50, 52, 20)}</svg>`;
const chipURL = (k) => svgURL('sp:chip' + k, () => chipSVG(k));

injectCSS('splendor', `
.sp { height: 100%; overflow: auto; padding: 8px; display: flex; flex-direction: column; gap: 8px; max-width: 900px; margin: 0 auto; }
.sp-nobles { display: flex; gap: 6px; justify-content: center; }
.sp-noble { width: var(--nw, 62px); aspect-ratio: 1; border-radius: 8px; box-shadow: 0 2px 6px rgba(0,0,0,.3); }
.sp-noble img, .sp-card img, .sp-deck img { width: 100%; height: 100%; display: block; }
.sp-row { display: flex; gap: 6px; justify-content: center; align-items: center; }
.sp-card, .sp-deck { width: var(--cw2, 66px); aspect-ratio: 250/350; border: 0; padding: 0; background: none; border-radius: 8px; box-shadow: 0 2px 6px rgba(0,0,0,.28); position: relative; flex: none; transition: transform .12s; }
.sp-card.afford { box-shadow: 0 0 0 3px #40c057, 0 4px 10px rgba(0,0,0,.3); }
.sp-card:active, .sp-deck:active { transform: scale(.96); }
.sp-card.empty { background: rgba(0,0,0,.06); box-shadow: none; border: 2px dashed var(--line); }
.sp-deck .n { position: absolute; bottom: 4px; left: 50%; transform: translateX(-50%); background: rgba(0,0,0,.6); color: #fff; font: 700 11px var(--head); border-radius: 99px; padding: 0 6px; }
.sp-bank { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
.chipbtn { border: 0; background: none; padding: 0; position: relative; width: 50px; height: 50px; }
.chipbtn img { width: 100%; height: 100%; filter: drop-shadow(0 3px 0 rgba(0,0,0,.25)); }
.chipbtn .n { position: absolute; right: -4px; bottom: -4px; background: var(--ink); color: var(--bg); font: 700 12px var(--head); border-radius: 99px; padding: 1px 6px; }
.chipbtn .pick { position: absolute; left: -4px; top: -6px; background: var(--green); color: #fff; font: 700 12px var(--head); border-radius: 99px; padding: 1px 6px; }
.chipbtn:disabled { opacity: .4; }
.sp-players { display: grid; gap: 6px; }
.sp-p { background: var(--bg2); border-radius: 16px; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
.sp-p.turn { box-shadow: 0 0 0 3px #ffd43b; }
.sp-p-head { display: flex; align-items: center; gap: 8px; }
.sp-p-head b { font: 600 15px var(--head); flex: 1; }
.sp-pts { font: 700 22px var(--head); color: var(--purple); }
.sp-own { display: flex; gap: 5px; flex-wrap: wrap; align-items: center; }
.own { display: flex; align-items: center; gap: 2px; }
.own .bonus { width: 22px; height: 30px; border-radius: 4px; display: grid; place-items: center; font: 700 13px var(--head); box-shadow: 0 1px 3px rgba(0,0,0,.3); }
.own img { width: 22px; height: 22px; }
.own small { font: 700 12px var(--head); min-width: 10px; }
.sp-res { display: flex; gap: 4px; }
.sp-res .sp-card { --cw2: 46px; }
.sp-acts { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
.sp-detail { display: flex; gap: 14px; align-items: center; }
.sp-detail .big { width: 150px; }
`);

export function view() {
  const stage = new Stage();
  let root, ctx, prev = null, pick = {};
  const nm = (u) => (u === ctx.me ? 'You' : ctx.name(u));

  function cardSheet(s, id, where) {
    const me = ctx.me;
    const myTurn = ctx.playing && s.players[s.turn] === me && s.phase === 'play';
    const pay = myTurn ? payment(s, me, id) : null;
    const c = CARDS[id];
    const acts = [];
    if (myTurn && pay) acts.push({ label: `Buy${pay.o ? ` (uses ${pay.o} gold)` : ''}`, kind: 'green', onClick: () => go(where.reserved ? { type: 'buy', reserved: id } : { type: 'buy', lvl: where.lvl, i: where.i }) });
    if (myTurn && !where.reserved && s.p[me].reserved.length < 3) acts.push({ label: 'Reserve' + (s.bank.o ? ' + 🟡' : ''), kind: 'yellow', onClick: () => go({ type: 'reserve', lvl: where.lvl, i: where.i }) });
    sheet({
      title: `${GEM[c.bonus].name} card${c.pts ? ` · ${c.pts} prestige` : ''}`,
      body: h('div', { class: 'sp-detail' }, h('img', { class: 'big', src: cardURL(id) }), h('div', { class: 'muted' },
        h('p', null, 'Costs: ', GEMS.filter((k) => c.cost[k]).map((k) => `${c.cost[k]} ${GEM[k].name}`).join(', ')),
        h('p', null, `Gives a permanent ${GEM[c.bonus].name} discount.`),
        myTurn && !pay ? h('p', null, 'You can’t afford it yet.') : null)),
      actions: acts.length ? acts : [{ label: 'Close', kind: 'ghost' }],
    });
  }
  function go(a) { pick = {}; sfx.play(a.type === 'buy' ? 'coin' : 'chip'); ctx.move(a); }

  function draw(s) {
    const me = ctx.me;
    const myTurn = ctx.playing && s.players[s.turn] === me;
    const W = Math.min(innerWidth, 900);
    const cw2 = Math.min(104, (W - 60) / 5.3);
    const rows = [3, 2, 1].map((l) => h('div', { class: 'sp-row', style: { '--cw2': cw2 + 'px' } },
      h('button', { class: 'sp-deck', disabled: !myTurn || !s.decks[l].length || s.phase !== 'play', onclick: () => { if (s.p[me].reserved.length >= 3) { ctx.toast('You already hold 3 reserved cards'); return; } go({ type: 'reserve', lvl: l, deck: true }); }, title: 'Reserve the top card' },
        h('img', { src: deckURL(l) }), h('span', { class: 'n' }, s.decks[l].length)),
      s.board[l].map((id, i) => (id ? h('button', { class: 'sp-card' + (myTurn && payment(s, me, id) ? ' afford' : ''), 'data-card': id, onclick: () => cardSheet(s, id, { lvl: l, i }) }, h('img', { src: cardURL(id), alt: '' })) : h('div', { class: 'sp-card empty' })))));
    const nobles = h('div', { class: 'sp-nobles', style: { '--nw': Math.min(86, cw2 * 0.95) + 'px' } }, s.nobles.map((id) => h('div', { class: 'sp-noble' }, h('img', { src: nobleURL(id) }))));
    const picked = Object.values(pick).reduce((a, b) => a + b, 0);
    const bank = h('div', { class: 'sp-bank' }, [...GEMS, 'o'].map((k) => h('button', {
      class: 'chipbtn', 'data-gem': k, disabled: k === 'o' || !myTurn || s.phase !== 'play' || !s.bank[k],
      onclick: () => {
        const cur = pick[k] || 0;
        if (cur === 1 && picked === 1 && s.bank[k] >= 4) pick = { [k]: 2 };
        else if (cur) delete pick[k];
        else if (Object.values(pick).includes(2)) pick = { [k]: 1 };
        else if (picked < 3) pick[k] = 1;
        sfx.play('chip'); draw(s);
      },
    }, h('img', { src: chipURL(k) }), h('span', { class: 'n' }, s.bank[k]), pick[k] ? h('span', { class: 'pick' }, '+' + pick[k]) : null)));
    const pPanel = (u) => {
      const P = s.p[u], b = bonuses(s, u);
      return h('div', { class: 'sp-p' + (s.players[s.turn] === u && s.phase !== 'over' ? ' turn' : ''), 'data-uid': u },
        h('div', { class: 'sp-p-head' }, avatarEl(ctx.av(u), { size: 30 }), h('b', null, nm(u)), P.nobles.length ? h('span', null, '👑'.repeat(P.nobles.length)) : null, h('span', { class: 'sp-pts' }, points(s, u))),
        h('div', { class: 'sp-own' }, [...GEMS, 'o'].map((k) => h('span', { class: 'own' },
          k !== 'o' ? h('span', { class: 'bonus', style: { background: GEM[k].col, color: GEM[k].ink } }, b[k]) : null,
          h('img', { src: chipURL(k) }), h('small', null, P.gems[k])))),
        u === me && P.reserved.length ? h('div', { class: 'sp-res' }, P.reserved.map((id) => h('button', { class: 'sp-card' + (myTurn && payment(s, me, id) ? ' afford' : ''), onclick: () => cardSheet(s, id, { reserved: true }) }, h('img', { src: cardURL(id) })))) : u !== me && P.reserved.length ? h('small', { class: 'muted' }, `${P.reserved.length} reserved`) : null);
    };
    const acts = [];
    if (myTurn && s.phase === 'play') {
      if (picked) acts.push(h('button', { class: 'btn green', onclick: () => go({ type: 'take', gems: pick }) }, `Take ${Object.entries(pick).map(([k, v]) => `${v} ${GEM[k].name}`).join(', ')}`), h('button', { class: 'btn ghost', onclick: () => { pick = {}; draw(s); } }, 'Clear'));
      else acts.push(h('div', { class: 'hint turn-hint' }, 'Tap gems to take, or a card to buy/reserve'));
    }
    if (myTurn && s.phase === 'return') {
      const extra = Object.values(s.p[me].gems).reduce((a, b) => a + b, 0) - 10;
      const give = Object.values(pick).reduce((a, b) => a + b, 0);
      acts.push(h('div', { class: 'hint turn-hint' }, `You have too many gems — return ${extra}`));
      acts.push(h('div', { class: 'sp-bank' }, [...GEMS, 'o'].map((k) => h('button', { class: 'chipbtn', disabled: !s.p[me].gems[k] || (pick[k] || 0) >= s.p[me].gems[k], onclick: () => { pick[k] = (pick[k] || 0) + 1; draw(s); } }, h('img', { src: chipURL(k) }), h('span', { class: 'n' }, s.p[me].gems[k]), pick[k] ? h('span', { class: 'pick' }, '−' + pick[k]) : null))));
      acts.push(h('button', { class: 'btn green', disabled: give !== extra, onclick: () => go({ type: 'return', gems: pick }) }, `Return ${give}/${extra}`), h('button', { class: 'btn ghost', onclick: () => { pick = {}; draw(s); } }, 'Reset'));
    }
    if (!myTurn && s.phase !== 'over') acts.push(h('div', { class: 'hint' }, `${nm(s.players[s.turn])} is thinking…${s.final ? ' (final round!)' : ''}`));
    const order = ctx.playing ? [...s.players.filter((u) => u !== me), me] : s.players;
    root.replaceChildren(h('div', { class: 'sp' }, nobles, ...rows, bank, h('div', { class: 'sp-acts' }, acts), h('div', { class: 'sp-players' }, order.map(pPanel))));
  }

  async function update(s, skip) {
    const p = prev;
    prev = s;
    if (s.phase !== 'return' && p && p.phase === 'return') pick = {};
    if (skip || !p || s.ev === p.ev) { draw(s); return; }
    const L = s.last || {};
    // fly bought card from the board to the buyer before redrawing
    if (L.t === 'buy' && L.from === 'board') {
      const el = root.querySelector(`.sp-card[data-card="${L.id}"]`), tgt = root.querySelector(`.sp-p[data-uid="${L.u}"]`);
      if (el && tgt) { const ghost = el.cloneNode(true); await fly(ghost, rectOf(el), { ...rectOf(tgt).toJSON(), width: rectOf(el).width * 0.5, height: rectOf(el).height * 0.5 }, { duration: 480 }); }
    }
    if (L.t === 'take' && L.u !== ctx.me) {
      const tgt = root.querySelector(`.sp-p[data-uid="${L.u}"]`);
      for (const k of Object.keys(L.gems || {})) { const src = root.querySelector(`.chipbtn[data-gem="${k}"]`); if (src && tgt) fly(h('img', { src: chipURL(k) }), rectOf(src), { left: rectOf(tgt).left + 30, top: rectOf(tgt).top + 10, width: 30, height: 30 }, { duration: 450 }); }
      sfx.play('chip');
      await wait(300);
    }
    draw(s);
    if (L.noble) { banner(`👑 A noble visits ${nm(L.u)}!`, 'gold', 1400); sfx.play('cheer'); }
    if (s.final && !p.final) banner('Final round!', '', 1300);
  }

  return {
    render(r, s, c) { if (root !== r) { prev = null; stage.reset(); } root = r; ctx = c; stage.run((skip) => update(s, skip)); },
    destroy() { stage.reset(); },
  };
}
