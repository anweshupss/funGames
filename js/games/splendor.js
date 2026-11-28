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

// ── art: original illustrations in the layout of the printed cards ──
// Every gem has its own cut, like the real tokens: brilliant diamond, oval sapphire, emerald-cut
// emerald, cushion ruby, rectangular onyx and a stamped gold plate.
const RING = { w: '#f8f9fa', u: '#1c7ed6', g: '#2b9348', r: '#e03131', k: '#1f1f1f', o: '#f5c400' };
let gid = 0;
export function gemIcon(k, r) {
  const id = 'gm' + k + (gid++);
  switch (k) {
    case 'w': return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#e3edf7"/><stop offset="1" stop-color="#a9bccf"/></linearGradient></defs>
<path d="M${-r} ${-0.22 * r}L${-0.55 * r} ${-0.78 * r}H${0.55 * r}L${r} ${-0.22 * r}L0 ${r}Z" fill="url(#${id})" stroke="#7b8b9c" stroke-width="${r * 0.08}" stroke-linejoin="round"/>
<path d="M${-r} ${-0.22 * r}H${r}M${-0.55 * r} ${-0.78 * r}L${-0.28 * r} ${-0.22 * r}L0 ${-0.78 * r}L${0.28 * r} ${-0.22 * r}L${0.55 * r} ${-0.78 * r}M${-0.28 * r} ${-0.22 * r}L0 ${r}L${0.28 * r} ${-0.22 * r}M${-0.66 * r} ${-0.22 * r}L0 ${r}L${0.66 * r} ${-0.22 * r}" stroke="#93a7bb" stroke-width="${r * 0.05}" fill="none"/>
<path d="M${-0.4 * r} ${-0.66 * r}L${-0.2 * r} ${-0.32 * r}" stroke="#fff" stroke-width="${r * 0.1}" stroke-linecap="round"/>`;
    case 'u': return `<defs><radialGradient id="${id}" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="#9fd0ff"/><stop offset=".35" stop-color="#2f7fe0"/><stop offset="1" stop-color="#0a2f73"/></radialGradient></defs>
<ellipse cx="0" cy="0" rx="${0.98 * r}" ry="${0.74 * r}" fill="url(#${id})" stroke="#0a2a66" stroke-width="${r * 0.08}"/>
<ellipse cx="0" cy="0" rx="${0.52 * r}" ry="${0.38 * r}" fill="none" stroke="rgba(190,225,255,.55)" stroke-width="${r * 0.05}"/>
<path d="M${-0.98 * r} 0H${-0.52 * r}M${0.52 * r} 0H${0.98 * r}M0 ${-0.74 * r}V${-0.38 * r}M0 ${0.38 * r}V${0.74 * r}M${-0.69 * r} ${-0.52 * r}L${-0.37 * r} ${-0.27 * r}M${0.69 * r} ${0.52 * r}L${0.37 * r} ${0.27 * r}M${0.69 * r} ${-0.52 * r}L${0.37 * r} ${-0.27 * r}M${-0.69 * r} ${0.52 * r}L${-0.37 * r} ${0.27 * r}" stroke="rgba(190,225,255,.45)" stroke-width="${r * 0.04}"/>
<ellipse cx="${-0.35 * r}" cy="${-0.32 * r}" rx="${0.22 * r}" ry="${0.12 * r}" fill="#fff" opacity=".8" transform="rotate(-25 ${-0.35 * r} ${-0.32 * r})"/>`;
    case 'g': { const w = 0.7 * r, hh = 0.95 * r, c = 0.24 * r, w2 = 0.42 * r, h2 = 0.62 * r, c2 = 0.13 * r;
      const oct = (W, H, C) => `M${-W + C} ${-H}H${W - C}L${W} ${-H + C}V${H - C}L${W - C} ${H}H${-W + C}L${-W} ${H - C}V${-H + C}Z`;
      return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7cf0b4"/><stop offset=".45" stop-color="#1fa35c"/><stop offset="1" stop-color="#075a31"/></linearGradient></defs>
<path d="${oct(w, hh, c)}" fill="url(#${id})" stroke="#064a28" stroke-width="${r * 0.08}" stroke-linejoin="round"/>
<path d="${oct(w2, h2, c2)}" fill="rgba(255,255,255,.12)" stroke="rgba(200,255,225,.6)" stroke-width="${r * 0.05}"/>
<path d="M${-w + c} ${-hh}L${-w2 + c2} ${-h2}M${w - c} ${-hh}L${w2 - c2} ${-h2}M${-w + c} ${hh}L${-w2 + c2} ${h2}M${w - c} ${hh}L${w2 - c2} ${h2}" stroke="rgba(200,255,225,.5)" stroke-width="${r * 0.04}"/>
<path d="M${-0.25 * r} ${-0.45 * r}V${0.1 * r}" stroke="#fff" stroke-width="${r * 0.09}" stroke-linecap="round" opacity=".7"/>`; }
    case 'r': { const a = 0.86 * r, b = 0.4 * r;
      return `<defs><radialGradient id="${id}" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#ffb3b3"/><stop offset=".4" stop-color="#e5383b"/><stop offset="1" stop-color="#7a0b14"/></radialGradient></defs>
<rect x="${-a}" y="${-a}" width="${2 * a}" height="${2 * a}" rx="${0.42 * r}" fill="url(#${id})" stroke="#6a0a12" stroke-width="${r * 0.08}"/>
<rect x="${-b}" y="${-b}" width="${2 * b}" height="${2 * b}" rx="${0.12 * r}" fill="rgba(255,255,255,.1)" stroke="rgba(255,205,205,.6)" stroke-width="${r * 0.05}"/>
<path d="M${-a * 0.72} ${-a * 0.72}L${-b} ${-b}M${a * 0.72} ${-a * 0.72}L${b} ${-b}M${a * 0.72} ${a * 0.72}L${b} ${b}M${-a * 0.72} ${a * 0.72}L${-b} ${b}M0 ${-a}L${-b} ${-b}M0 ${-a}L${b} ${-b}M0 ${a}L${-b} ${b}M0 ${a}L${b} ${b}M${-a} 0L${-b} ${-b}M${-a} 0L${-b} ${b}M${a} 0L${b} ${-b}M${a} 0L${b} ${b}" stroke="rgba(255,205,205,.42)" stroke-width="${r * 0.04}"/>
<path d="M${-0.5 * r} ${-0.6 * r}L${-0.2 * r} ${-0.6 * r}" stroke="#fff" stroke-width="${r * 0.1}" stroke-linecap="round" opacity=".75"/>`; }
    case 'k': return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#776a62"/><stop offset=".5" stop-color="#2a2321"/><stop offset="1" stop-color="#0d0a09"/></linearGradient></defs>
<rect x="${-0.62 * r}" y="${-0.95 * r}" width="${1.24 * r}" height="${1.9 * r}" rx="${0.16 * r}" fill="url(#${id})" stroke="#000" stroke-width="${r * 0.08}"/>
<rect x="${-0.38 * r}" y="${-0.68 * r}" width="${0.76 * r}" height="${1.36 * r}" rx="${0.08 * r}" fill="none" stroke="rgba(255,255,255,.22)" stroke-width="${r * 0.05}"/>
<path d="M${-0.3 * r} ${-0.6 * r}V${0.2 * r}" stroke="rgba(255,255,255,.55)" stroke-width="${r * 0.1}" stroke-linecap="round"/>`;
    case 'o': return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff0a8"/><stop offset=".45" stop-color="#e8a317"/><stop offset="1" stop-color="#8f5a07"/></linearGradient></defs>
<path d="M${-0.82 * r} ${-0.7 * r}Q${-0.1 * r} ${-0.95 * r} ${0.8 * r} ${-0.78 * r}Q${0.95 * r} 0 ${0.78 * r} ${0.82 * r}Q0 ${0.98 * r} ${-0.8 * r} ${0.76 * r}Q${-0.96 * r} 0 ${-0.82 * r} ${-0.7 * r}Z" fill="url(#${id})" stroke="#7a4a05" stroke-width="${r * 0.08}"/>
<path d="M${-0.4 * r} ${0.35 * r}L${-0.4 * r} ${-0.15 * r}L${-0.2 * r} ${0.05 * r}L0 ${-0.3 * r}L${0.2 * r} ${0.05 * r}L${0.4 * r} ${-0.15 * r}L${0.4 * r} ${0.35 * r}Z" fill="none" stroke="#7a4a05" stroke-width="${r * 0.07}" stroke-linejoin="round"/>
<path d="M${-0.55 * r} ${0.55 * r}H${0.55 * r}" stroke="#7a4a05" stroke-width="${r * 0.06}" stroke-dasharray="${r * 0.1} ${r * 0.08}"/>`;
  }
  return '';
}

// ── scenes: four per level, chosen by card ──
// Level 1: mines and quarries. Level 2: ships, caravans, carts. Level 3: shops and cities.
const sky = (a, b) => `<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const SCENES = {
  1: [
    (acc) => `<defs>${sky('#9cd3f0', '#e8f4fb')}</defs><rect width="250" height="350" fill="url(#sky)"/>
<path d="M0 150 70 90 130 130 190 70 250 120V350H0z" fill="#8a7a66"/><path d="M0 190 90 140 170 175 250 150V350H0z" fill="#a08b6d"/><path d="M0 240 250 220V350H0z" fill="#6f5f4c"/>
<path d="M70 300V200q55-50 110 0v100z" fill="#2b2118"/><path d="M62 302V196h12v106zM176 302V196h12v106zM58 196q67-62 134 0" fill="none" stroke="#7b5230" stroke-width="12"/>
<path d="M95 350l20-60h20l20 60" fill="#3b2f25"/><path d="M90 350 112 290M160 350 138 290" stroke="#9aa2ab" stroke-width="4"/>
<g transform="translate(160 278)"><path d="M-30 0h60l-8 28h-44z" fill="#5c4033" stroke="#2b1d14" stroke-width="3"/><circle cx="-18" cy="31" r="7" fill="#333"/><circle cx="18" cy="31" r="7" fill="#333"/><g transform="translate(0 -6)">${gemIcon('w' === acc.k ? 'w' : acc.k, 11)}</g><g transform="translate(-16 -2)">${gemIcon(acc.k, 8)}</g><g transform="translate(16 -2)">${gemIcon(acc.k, 8)}</g></g>`,
    (acc) => `<defs>${sky('#f6d6a8', '#fff3e0')}</defs><rect width="250" height="350" fill="url(#sky)"/>
<path d="M0 120h250v230H0z" fill="#c8a27a"/><path d="M0 120h250v40H0z" fill="#b08860"/><path d="M0 200h250v50H0z" fill="#a37b55"/><path d="M0 290h250v60H0z" fill="#8b6542"/>
<path d="M0 160h250M0 200h250M0 250h250M0 290h250" stroke="#7a5638" stroke-width="2" opacity=".6"/>
<g transform="translate(70 230)">${gemIcon(acc.k, 22)}</g><g transform="translate(110 250)">${gemIcon(acc.k, 15)}</g><g transform="translate(48 262)">${gemIcon(acc.k, 12)}</g>
<g transform="translate(180 220) rotate(30)"><rect x="-4" y="-55" width="8" height="110" rx="3" fill="#8b5a2b"/><path d="M-34-60q34-22 68 0l-6 6q-28-16-56 0z" fill="#868e96" stroke="#495057" stroke-width="2"/></g>
<g transform="translate(180 220) rotate(-30)"><rect x="-4" y="-50" width="8" height="100" rx="3" fill="#a0703c"/><path d="M-14 50h28l-4 30h-20z" fill="#868e96" stroke="#495057" stroke-width="2"/></g>`,
    (acc) => `<defs>${sky('#a5d8ff', '#e7f5ff')}</defs><rect width="250" height="350" fill="url(#sky)"/>
<path d="M0 150q60-40 125-10t125-20V350H0z" fill="#69b34c"/><path d="M0 175q70-30 140 0t110 0V350H0z" fill="#4f9a3a"/>
<path d="M60 350q20-80 70-120t60-60q10 40-30 90t-30 90z" fill="#4dabf7"/><path d="M80 350q20-70 60-110" stroke="#d0ebff" stroke-width="4" fill="none"/>
<g fill="#868e96" stroke="#495057" stroke-width="2"><ellipse cx="60" cy="290" rx="22" ry="12"/><ellipse cx="200" cy="300" rx="26" ry="14"/><ellipse cx="170" cy="240" rx="14" ry="8"/></g>
<g transform="translate(128 290)">${gemIcon(acc.k, 12)}</g><g transform="translate(150 255)">${gemIcon(acc.k, 9)}</g><g transform="translate(108 325)">${gemIcon(acc.k, 10)}</g>
<g transform="translate(205 215)"><ellipse cx="0" cy="0" rx="24" ry="9" fill="#a47148" stroke="#5c3d21" stroke-width="3"/><path d="M-20 0h40" stroke="#5c3d21" stroke-width="2" stroke-dasharray="3 3"/></g>`,
    (acc) => `<rect width="250" height="350" fill="#2b2420"/><path d="M0 0h250v350H0z" fill="url(#cv)"/><defs><radialGradient id="cv" cx=".5" cy=".75" r=".7"><stop offset="0" stop-color="#7a5a3a"/><stop offset="1" stop-color="#1a1411"/></radialGradient></defs>
<path d="M0 90q40 40 80 10t90 20 80-20V0H0z" fill="#3a302a"/><path d="M0 300q60-30 125-10t125-10V350H0z" fill="#4a3c33"/>
<g transform="translate(60 285) rotate(-12)">${gemIcon(acc.k, 20)}</g><g transform="translate(95 300)">${gemIcon(acc.k, 26)}</g><g transform="translate(140 292) rotate(10)">${gemIcon(acc.k, 18)}</g><g transform="translate(190 302) rotate(-8)">${gemIcon(acc.k, 22)}</g>
<g transform="translate(200 175)"><path d="M0-30v12" stroke="#555" stroke-width="3"/><rect x="-11" y="-18" width="22" height="28" rx="4" fill="#ffd43b" opacity=".9" stroke="#7a5a3a" stroke-width="3"/><circle r="40" fill="#ffd43b" opacity=".18"/></g>`,
  ],
  2: [
    (acc) => `<defs>${sky('#ffb385', '#ffe3c2')}</defs><rect width="250" height="350" fill="url(#sky)"/><circle cx="190" cy="150" r="30" fill="#fff3bf" opacity=".9"/>
<path d="M0 230q30-10 60 0t60 0 60 0 70 0V350H0z" fill="#1c7ed6"/><path d="M0 250q30-8 60 0t60 0 60 0 70 0" stroke="#a5d8ff" stroke-width="3" fill="none"/><path d="M0 285q30-8 60 0t60 0 60 0 70 0" stroke="#74c0fc" stroke-width="3" fill="none"/>
<path d="M50 226h140l-18 30H70z" fill="#6b4226" stroke="#3b2414" stroke-width="3"/><rect x="117" y="110" width="6" height="118" fill="#3b2414"/>
<path d="M126 118q50 40 0 100z" fill="#fff8e6" stroke="#bfa98a" stroke-width="2"/><path d="M114 126q-40 34 0 88z" fill="#fff8e6" stroke="#bfa98a" stroke-width="2"/>
<path d="M126 150q22 18 2 40" stroke="${acc.c}" stroke-width="8" fill="none" opacity=".8"/><path d="M123 106l20 6-20 6z" fill="${acc.c}"/>`,
    (acc) => `<defs>${sky('#ffd8a8', '#fff4e6')}</defs><rect width="250" height="350" fill="url(#sky)"/><circle cx="60" cy="140" r="22" fill="#fff9db"/>
<path d="M0 230q60-40 130-10t120-10V350H0z" fill="#e8b96a"/><path d="M0 270q80-30 150 0t100-10V350H0z" fill="#d9a352"/>
${[[60, 250, 1], [130, 240, 0.9], [196, 232, 0.8]].map(([x, y, k]) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-22 0q2-20 18-20 4-14 14-10 8 2 8 14 8 0 8 14z" fill="#b5835a" stroke="#6b4423" stroke-width="2"/><path d="M-14 0v24M-4 0v24M8 0v24M16 0v24" stroke="#6b4423" stroke-width="3"/><path d="M16-20q8-12 10-24 6 0 6 6l-6 16" fill="#b5835a" stroke="#6b4423" stroke-width="2"/><rect x="-12" y="-28" width="18" height="12" rx="2" fill="${acc.c}" stroke="#3b2414" stroke-width="2"/></g>`).join('')}`,
    (acc) => `<defs>${sky('#a5d8ff', '#f1f8ff')}</defs><rect width="250" height="350" fill="url(#sky)"/>
<path d="M0 200q60-30 125 0t125-10V350H0z" fill="#74b816"/><path d="M90 350q20-80 35-150h10q10 70 30 150z" fill="#d6b88a"/>
<g transform="translate(40 190)"><rect x="-4" y="0" width="8" height="30" fill="#7a4a24"/><circle cy="-8" r="24" fill="#2f9e44"/></g><g transform="translate(215 182)"><rect x="-4" y="0" width="8" height="30" fill="#7a4a24"/><circle cy="-8" r="20" fill="#37b24d"/></g>
<g transform="translate(130 270)"><rect x="-44" y="-30" width="64" height="34" rx="4" fill="#8b5a2b" stroke="#3b2414" stroke-width="3"/><rect x="-36" y="-50" width="26" height="22" rx="3" fill="${acc.c}" stroke="#3b2414" stroke-width="2"/><rect x="-6" y="-46" width="22" height="18" rx="3" fill="#e9c46a" stroke="#3b2414" stroke-width="2"/>
<circle cx="-30" cy="8" r="11" fill="none" stroke="#3b2414" stroke-width="4"/><circle cx="10" cy="8" r="11" fill="none" stroke="#3b2414" stroke-width="4"/>
<path d="M20-14h18" stroke="#3b2414" stroke-width="3"/><path d="M38-30q14-4 20 6l4 20h-8l-2-10-12 2v14h-6v-30z" fill="#6b4423" stroke="#3b2414" stroke-width="2"/></g>`,
    (acc) => `<defs>${sky('#d0ebff', '#f8fbff')}</defs><rect width="250" height="350" fill="url(#sky)"/>
<path d="M0 170h250v180H0z" fill="#8ccf6a"/><path d="M0 230q125-20 250 0V350H0z" fill="#339af0"/><path d="M20 260q100-14 210 0" stroke="#a5d8ff" stroke-width="3" fill="none"/>
<path d="M0 170q40-60 125-60t125 60v30h-30q-10-50-95-50t-95 50H0z" fill="#ced4da" stroke="#868e96" stroke-width="3"/><path d="M60 140v10M90 122v10M125 116v10M160 122v10M190 140v10" stroke="#868e96" stroke-width="3"/>
<g transform="translate(125 268)"><path d="M-50 0h100l-12 18h-76z" fill="#6b4226" stroke="#3b2414" stroke-width="3"/><rect x="-36" y="-20" width="24" height="20" rx="2" fill="${acc.c}" stroke="#3b2414" stroke-width="2"/><rect x="-6" y="-16" width="20" height="16" rx="2" fill="#e9c46a" stroke="#3b2414" stroke-width="2"/><rect x="20" y="-18" width="18" height="18" rx="2" fill="#adb5bd" stroke="#3b2414" stroke-width="2"/></g>`,
  ],
  3: [
    (acc) => `<defs>${sky('#e7f5ff', '#fff')}</defs><rect width="250" height="350" fill="url(#sky)"/>
<rect x="20" y="100" width="210" height="250" fill="#e9d8a6" stroke="#b08d57" stroke-width="3"/><path d="M10 104 125 60 240 104z" fill="#9c6644" stroke="#5c3d21" stroke-width="3"/>
<path d="M20 190h210l-12 26H32z" fill="${acc.c}"/><path d="M20 190h210" stroke="#fff" stroke-width="3"/>${[0, 1, 2, 3, 4, 5, 6].map((i) => `<path d="M${32 + i * 28} 216l14-26h14l-14 26z" fill="#fff" opacity=".55"/>`).join('')}
<rect x="40" y="226" width="110" height="80" rx="4" fill="#cfe8ff" stroke="#5c3d21" stroke-width="4"/><g transform="translate(70 270)">${gemIcon(acc.k, 14)}</g><g transform="translate(112 276)">${gemIcon(acc.k, 11)}</g>
<rect x="164" y="226" width="48" height="124" rx="3" fill="#7a4a24" stroke="#3b2414" stroke-width="3"/><circle cx="202" cy="290" r="3" fill="#ffd43b"/>
<rect x="70" y="128" width="40" height="44" rx="4" fill="#cfe8ff" stroke="#5c3d21" stroke-width="3"/><rect x="140" y="128" width="40" height="44" rx="4" fill="#cfe8ff" stroke="#5c3d21" stroke-width="3"/>`,
    (acc) => `<defs>${sky('#ffd6a5', '#fff1e6')}</defs><rect width="250" height="350" fill="url(#sky)"/>
${[[0, 120, 60, '#d8a47f'], [56, 90, 64, '#e9c46a'], [116, 110, 58, '#c97b63'], [170, 80, 80, '#a3b18a']].map(([x, y, w, c]) => `<rect x="${x}" y="${y}" width="${w}" height="${350 - y}" fill="${c}" stroke="#5c3d21" stroke-width="3"/><path d="M${x - 4} ${y}l${w / 2 + 4} -30 ${w / 2 + 4} 30z" fill="#8d5a3b" stroke="#5c3d21" stroke-width="3"/>${[0, 1, 2].map((r) => `<rect x="${x + 10}" y="${y + 20 + r * 52}" width="${w - 20}" height="30" rx="3" fill="#fff3bf" stroke="#5c3d21" stroke-width="2"/>`).join('')}`).join('')}
<path d="M0 330h250v20H0z" fill="#8a8178"/><path d="M0 330h250" stroke="#5c5650" stroke-width="3"/><rect x="66" y="160" width="44" height="10" fill="${acc.c}"/>`,
    (acc) => `<defs>${sky('#b9e0ff', '#f3faff')}</defs><rect width="250" height="350" fill="url(#sky)"/>
<rect x="30" y="170" width="190" height="180" fill="#efe1c6" stroke="#9c7b52" stroke-width="3"/><path d="M60 170q0-80 65-80t65 80z" fill="#c9a66b" stroke="#8a6a3e" stroke-width="3"/><path d="M125 90V62" stroke="#8a6a3e" stroke-width="4"/>
<path d="M125 62l26 8-26 8z" fill="${acc.c}"/><rect x="18" y="140" width="34" height="210" fill="#e6d3ad" stroke="#9c7b52" stroke-width="3"/><rect x="198" y="140" width="34" height="210" fill="#e6d3ad" stroke="#9c7b52" stroke-width="3"/>
<path d="M14 142l21-30 21 30zM194 142l21-30 21 30z" fill="#9c6644" stroke="#5c3d21" stroke-width="3"/>
${[60, 105, 150].map((x) => `<path d="M${x} 350v-70q20-26 40 0v70z" fill="#5c3d21"/>`).join('')}<circle cx="125" cy="205" r="18" fill="#fff8e6" stroke="#9c7b52" stroke-width="3"/><g transform="translate(125 205)">${gemIcon(acc.k, 10)}</g>`,
    (acc) => `<defs>${sky('#ffe8cc', '#fff8f0')}</defs><rect width="250" height="350" fill="url(#sky)"/>
<rect x="0" y="120" width="250" height="110" fill="#d9c09a"/>${[10, 70, 130, 190].map((x) => `<rect x="${x}" y="140" width="46" height="70" fill="#f1e3c8" stroke="#9c7b52" stroke-width="2"/>`).join('')}
<path d="M0 230h250v120H0z" fill="#b8a48c"/>${[0, 1, 2, 3, 4, 5].map((i) => `<path d="M0 ${250 + i * 20}h250" stroke="#9c8a74" stroke-width="2"/>`).join('')}
${[[20, '#e03131'], [95, acc.c], [170, '#f59f00']].map(([x, c]) => `<g transform="translate(${x} 250)"><path d="M0 0h60l-6-24H6z" fill="${c}" stroke="#5c3d21" stroke-width="2"/><path d="M6 0v46M54 0v46" stroke="#5c3d21" stroke-width="4"/><rect x="4" y="30" width="52" height="10" fill="#8b5a2b"/></g>`).join('')}
<g transform="translate(125 270)">${gemIcon(acc.k, 9)}</g>`,
  ],
};
const ACCENT = { w: '#adb5bd', u: '#1c7ed6', g: '#2b9348', r: '#e03131', k: '#343a40' };
function cardSVG(id) {
  const c = CARDS[id];
  const g = GEM[c.bonus];
  const variant = (Number(id.split('-')[1]) * 3 + GEMS.indexOf(c.bonus)) % 4;
  const costs = GEMS.filter((k) => c.cost[k]);
  gid = 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 350"><defs><clipPath id="cl"><rect x="6" y="6" width="238" height="338" rx="16"/></clipPath></defs>
<rect x="1.5" y="1.5" width="247" height="347" rx="20" fill="#fffaf0" stroke="#cdb994" stroke-width="3"/>
<g clip-path="url(#cl)"><g transform="translate(6 6) scale(.952 .966)">${SCENES[c.lvl][variant]({ k: c.bonus, c: ACCENT[c.bonus] })}</g>
<rect x="6" y="6" width="238" height="74" fill="rgba(255,255,255,.8)"/><rect x="6" y="78" width="238" height="3" fill="${ACCENT[c.bonus]}" opacity=".9"/></g>
${c.pts ? `<text x="32" y="66" font-family="Fredoka,Georgia,serif" font-weight="700" font-size="62" fill="#fff" stroke="#2e2416" stroke-width="6" paint-order="stroke">${c.pts}</text>` : ''}
<g transform="translate(206 43)">${gemIcon(c.bonus, 29)}</g>
${costs.map((k, i) => { const y = 314 - (costs.length - 1 - i) * 52; return `<circle cx="40" cy="${y}" r="23" fill="${GEM[k].col}" stroke="${k === 'w' ? '#868e96' : '#fff'}" stroke-width="4"/><text x="40" y="${y + 11}" text-anchor="middle" font-family="Fredoka,Arial" font-weight="700" font-size="31" fill="${k === 'w' ? '#343a40' : '#fff'}" stroke="${k === 'w' ? 'none' : 'rgba(0,0,0,.35)'}" stroke-width="1">${c.cost[k]}</text>`; }).join('')}</svg>`;
}
// Noble tiles: a portrait, 3 prestige, and the cards they want as coloured squares.
const NOBLE_LOOK = [
  { bg: '#d9c7a3', robe: '#862e9c', skin: '#f1c7a1', hair: '#4a2f1b', hat: 'crown', beard: true },
  { bg: '#c9d6c3', robe: '#1864ab', skin: '#e9b98f', hair: '#2b1d14', hat: 'beret', beard: false },
  { bg: '#e2c9b0', robe: '#c92a2a', skin: '#f3d2b5', hair: '#a8652d', hat: 'veil', beard: false },
  { bg: '#cfc6e0', robe: '#2b8a3e', skin: '#d9a679', hair: '#1b1b1b', hat: 'turban', beard: true },
  { bg: '#dccfb3', robe: '#e67700', skin: '#f6d5b8', hair: '#e8c07a', hat: 'tiara', beard: false },
  { bg: '#c4d3de', robe: '#495057', skin: '#e3b48c', hair: '#5c3d21', hat: 'hat', beard: true },
  { bg: '#e0cdbf', robe: '#5f3dc4', skin: '#f1c7a1', hair: '#7a4a24', hat: 'crown', beard: false },
  { bg: '#d3dcc0', robe: '#a61e4d', skin: '#c68e63', hair: '#1b1b1b', hat: 'veil', beard: false },
  { bg: '#d9d0bf', robe: '#0b7285', skin: '#f3d2b5', hair: '#adb5bd', hat: 'beret', beard: true },
  { bg: '#e6d6b8', robe: '#5c940d', skin: '#e9b98f', hair: '#3b2414', hat: 'hat', beard: false },
];
function nobleSVG(id) {
  const n = NOBLE[id];
  const L = NOBLE_LOOK[Number(id.slice(1)) % NOBLE_LOOK.length];
  const req = GEMS.filter((k) => n.req[k]);
  const hat = {
    crown: '<path d="M98 66l8-18 9 11 10-16 10 16 9-11 8 18z" fill="#fab005" stroke="#a86f00" stroke-width="2"/><circle cx="125" cy="56" r="3" fill="#e03131"/>',
    tiara: '<path d="M102 70q23-22 46 0" fill="none" stroke="#fab005" stroke-width="5"/><circle cx="125" cy="58" r="4" fill="#4dabf7" stroke="#a86f00" stroke-width="1.5"/>',
    beret: '<ellipse cx="128" cy="64" rx="34" ry="12" fill="#212529"/><circle cx="148" cy="60" r="4" fill="#fff"/>',
    turban: '<path d="M96 76q0-30 29-32 29 2 29 32-14-10-29-10t-29 10z" fill="#f8f9fa" stroke="#ced4da" stroke-width="2"/><circle cx="125" cy="58" r="5" fill="#e03131"/>',
    veil: '<path d="M92 120q-4-66 33-68 37 2 33 68-6-40-33-42-27 2-33 42z" fill="rgba(255,255,255,.85)" stroke="#dee2e6" stroke-width="2"/>',
    hat: '<path d="M90 70h70l-8-8H98z" fill="#343a40"/><path d="M104 62q2-18 21-18t21 18z" fill="#343a40"/>',
  }[L.hat];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect x="2" y="2" width="196" height="196" rx="16" fill="#f3e3c3" stroke="#b08d57" stroke-width="4"/>
<rect x="58" y="10" width="132" height="180" rx="12" fill="${L.bg}"/><path d="M58 150q70-30 132 0v28a12 12 0 0 1-12 12H70a12 12 0 0 1-12-12z" fill="rgba(0,0,0,.08)"/>
<path d="M78 190q4-54 47-60 43 6 47 60z" fill="${L.robe}"/><path d="M108 134q17 14 34 0l-4 18q-13 9-26 0z" fill="#fff"/><path d="M98 190q6-30 27-34 21 4 27 34" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="4"/>
<path d="M95 96q0-38 30-38t30 38q0 30-30 34-30-4-30-34z" fill="${L.skin}"/>
<path d="M95 94q0-36 30-37 30 1 30 37-6-18-30-20-24 2-30 20z" fill="${L.hair}"/>${L.beard ? `<path d="M100 108q25 38 50 0-6 26-25 28-19-2-25-28z" fill="${L.hair}"/>` : ''}
<circle cx="114" cy="98" r="2.6" fill="#2b1d14"/><circle cx="136" cy="98" r="2.6" fill="#2b1d14"/><path d="M118 116q7 5 14 0" stroke="#8a4b2a" stroke-width="2.2" fill="none" stroke-linecap="round"/>${hat}
<text x="14" y="46" font-family="Fredoka,Georgia,serif" font-weight="700" font-size="40" fill="#fff" stroke="#2e2416" stroke-width="5" paint-order="stroke">3</text>
${req.map((k, i) => `<rect x="12" y="${62 + i * 42}" width="38" height="38" rx="6" fill="${GEM[k].col}" stroke="${k === 'w' ? '#868e96' : '#fff'}" stroke-width="3"/><text x="31" y="${89 + i * 42}" text-anchor="middle" font-family="Fredoka,Arial" font-weight="700" font-size="24" fill="${k === 'w' ? '#343a40' : '#fff'}">${n.req[k]}</text>`).join('')}</svg>`;
}
function backSVG(l) {
  const col = ['#2f9e44', '#f59f00', '#1c7ed6'][l - 1];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 350"><rect x="2" y="2" width="246" height="346" rx="20" fill="${col}" stroke="#fff" stroke-width="6"/>
<rect x="18" y="18" width="214" height="314" rx="12" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="4"/>
${Array.from({ length: l }, (_, i) => `<circle cx="${125 + (i - (l - 1) / 2) * 34}" cy="292" r="11" fill="#fff"/>`).join('')}
<g transform="translate(125 160) scale(2.2)">${gemIcon('w', 26)}</g></svg>`;
}
// Tokens: a coloured rim round the gem, like the real chips (gold sits on grey stone).
const chipSVG = (k) => { gid = 0; return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><radialGradient id="in" cx=".45" cy=".4" r=".7"><stop offset="0" stop-color="${k === 'o' ? '#d9d9d9' : '#f0d9a8'}"/><stop offset="1" stop-color="${k === 'o' ? '#8f8f8f' : '#b88a52'}"/></radialGradient></defs>
<circle cx="50" cy="50" r="47" fill="${RING[k]}" stroke="${k === 'w' ? '#adb5bd' : 'rgba(0,0,0,.35)'}" stroke-width="3"/><circle cx="50" cy="50" r="37" fill="url(#in)" stroke="rgba(0,0,0,.25)" stroke-width="2"/>
<g transform="translate(50 51)">${gemIcon(k, 24)}</g></svg>`; };
const gemSVG = (k) => { gid = 0; return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-30 -30 60 60">${gemIcon(k, 26)}</svg>`; };
export const cardURL = (id) => svgURL('sp2:' + id, () => cardSVG(id));
export const nobleURL = (id) => svgURL('sp2:' + id, () => nobleSVG(id));
const deckURL = (l) => svgURL('sp2:back' + l, () => backSVG(l));
export const chipURL = (k) => svgURL('sp2:chip' + k, () => chipSVG(k));
const gemURL = (k) => svgURL('sp2:gem' + k, () => gemSVG(k));

injectCSS('splendor', `
.sp { height: 100%; overflow: auto; padding: 8px; display: grid; gap: 10px; align-content: start; justify-content: center; grid-template-columns: minmax(0, 620px); }
@media (min-width: 1000px) { .sp { grid-template-columns: minmax(0, 620px) minmax(360px, 460px); align-items: start; } .sp-players { grid-column: 2; grid-row: 1 / span 3; } }
.sp-board { display: flex; flex-direction: column; gap: 8px; }
.sp-nobles { display: flex; gap: 6px; justify-content: center; }
.sp-noble { width: var(--nw, 62px); aspect-ratio: 1; border-radius: 8px; box-shadow: 0 2px 6px rgba(0,0,0,.3); }
.sp-noble img, .sp-card img, .sp-deck img { width: 100%; height: 100%; display: block; border-radius: inherit; }
.sp-row { display: flex; gap: 6px; justify-content: center; align-items: center; }
.sp-card, .sp-deck { width: var(--cw2, 66px); aspect-ratio: 250/350; border: 0; padding: 0; background: none; border-radius: 8px; box-shadow: 0 2px 6px rgba(0,0,0,.28); position: relative; flex: none; transition: transform .12s; }
.sp-card.afford { box-shadow: 0 0 0 3px #40c057, 0 4px 10px rgba(0,0,0,.3); }
.sp-card:active, .sp-deck:active { transform: scale(.96); }
.sp-card.empty { background: rgba(0,0,0,.06); box-shadow: none; border: 2px dashed var(--line); }
.sp-deck .n { position: absolute; bottom: 4px; left: 50%; transform: translateX(-50%); background: rgba(0,0,0,.6); color: #fff; font: 700 11px var(--head); border-radius: 99px; padding: 0 6px; }
.sp-bank { display: flex; gap: 6px; justify-content: center; flex-wrap: wrap; padding: 6px 4px 2px; }
.gpile { border: 0; background: none; padding: 0; position: relative; width: 56px; display: flex; flex-direction: column; align-items: center; gap: 2px; }
.gpile .chips { position: relative; width: 52px; height: 64px; }
.gpile .chips img { position: absolute; left: 0; width: 52px; height: 52px; filter: drop-shadow(0 2px 0 rgba(0,0,0,.25)); }
.gpile .cnt { font: 700 15px var(--head); background: var(--card); color: var(--ink); border: 2px solid var(--ink); border-radius: 99px; padding: 0 8px; min-width: 32px; text-align: center; line-height: 1.25; }
.gpile .nm { font: 700 10px var(--body); color: var(--ink2); text-transform: uppercase; letter-spacing: .3px; }
.gpile .pick { position: absolute; right: -6px; top: -6px; z-index: 9; background: var(--green); color: #fff; font: 700 13px var(--head); border-radius: 99px; padding: 1px 7px; box-shadow: 0 2px 4px rgba(0,0,0,.3); }
.gpile:disabled { opacity: .45; }
.gpile.zero .chips { opacity: .25; }
.sp-acts { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; align-items: center; min-height: 40px; }
.sp-players { display: grid; gap: 8px; }
.sp-p { background: var(--bg2); border-radius: 16px; padding: 8px; display: flex; flex-direction: column; gap: 6px; border: 2px solid transparent; }
.sp-p.turn { border-color: #fab005; box-shadow: 0 0 0 3px rgba(250,176,5,.25); }
.sp-p-head { display: flex; align-items: center; gap: 8px; }
.sp-p-head b { font: 600 15px var(--head); flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sp-p-head .meta { font: 700 12px var(--body); color: var(--ink2); white-space: nowrap; }
.sp-pts { font: 700 18px var(--head); color: #fff; background: linear-gradient(135deg, #845ef7, #5f3dc4); border-radius: 10px; padding: 1px 9px; }
.sp-pts small { font-size: 11px; opacity: .85; }
.sp-pn { width: 30px; height: 30px; border-radius: 5px; box-shadow: 0 1px 3px rgba(0,0,0,.35); }
.sp-cols { display: grid; grid-template-columns: repeat(6, 1fr); gap: 4px; align-items: start; }
.sp-col { display: flex; flex-direction: column; align-items: center; gap: 3px; min-width: 0; }
.sp-col .tok { position: relative; width: 38px; height: 38px; }
.sp-col .tok img { width: 100%; height: 100%; filter: drop-shadow(0 2px 0 rgba(0,0,0,.2)); }
.sp-col .tok b { position: absolute; right: -5px; bottom: -4px; min-width: 20px; text-align: center; background: var(--ink); color: var(--bg); font: 700 13px var(--head); border-radius: 99px; padding: 0 5px; box-shadow: 0 0 0 2px var(--bg2); }
.sp-col .tok.zero img { opacity: .3; }
.sp-col .tok.zero b { background: var(--line); color: var(--ink2); }
.sp-col .stack { position: relative; width: 100%; max-width: 50px; }
.sp-col .stack img { position: absolute; left: 0; width: 100%; border-radius: 5px; box-shadow: 0 1px 3px rgba(0,0,0,.35); }
.sp-col .stack.none { height: 0; }
.sp-col .bon { font: 700 11px var(--body); color: var(--ink2); white-space: nowrap; }
.sp-col .bon b { color: var(--ink); }
.sp-res { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.sp-res .sp-card { --cw2: 50px; }
.sp-res .lbl { font: 700 12px var(--body); color: var(--ink2); }
.sp-detail { display: flex; gap: 14px; align-items: center; }
.sp-detail .big { width: 150px; border-radius: 10px; box-shadow: 0 3px 10px rgba(0,0,0,.3); }
.sp-legend { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; font: 700 11px var(--body); color: var(--ink2); }
.sp-legend span { display: inline-flex; align-items: center; gap: 3px; }
.sp-legend img { width: 18px; height: 18px; }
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
    if (myTurn && !where.reserved && s.p[me].reserved.length < 3) acts.push({ label: 'Reserve' + (s.bank.o ? ' + 1 gold' : ''), kind: 'yellow', onClick: () => go({ type: 'reserve', lvl: where.lvl, i: where.i }) });
    const b = bonuses(s, me);
    sheet({
      title: `${GEM[c.bonus].name} card${c.pts ? ` · ${c.pts} prestige` : ''}`,
      body: h('div', { class: 'sp-detail' }, h('img', { class: 'big', src: cardURL(id) }), h('div', { class: 'muted' },
        h('p', null, 'Costs: ', GEMS.filter((k) => c.cost[k]).map((k) => `${c.cost[k]} ${GEM[k].name}`).join(', ')),
        ctx.playing ? h('p', null, 'You have: ', GEMS.filter((k) => c.cost[k]).map((k) => `${s.p[me].gems[k]} + ${b[k]} card${b[k] === 1 ? '' : 's'} ${GEM[k].name}`).join(', '), s.p[me].gems.o ? `, ${s.p[me].gems.o} gold` : '') : null,
        h('p', null, `Gives a permanent ${GEM[c.bonus].name} discount.`),
        myTurn && !pay ? h('p', null, 'You can’t afford it yet.') : null)),
      actions: acts.length ? acts : [{ label: 'Close', kind: 'ghost' }],
    });
  }
  function go(a) { pick = {}; sfx.play(a.type === 'buy' ? 'coin' : 'chip'); ctx.move(a); }

  // One column per gem: your tokens on top, the cards you bought stacked underneath.
  function cols(s, u, small) {
    const P = s.p[u];
    const byGem = { w: [], u: [], g: [], r: [], k: [] };
    for (const id of P.cards) byGem[CARDS[id].bonus].push(id);
    const cw = small ? 40 : 48, peek = small ? 11 : 13;
    return h('div', { class: 'sp-cols' }, [...GEMS, 'o'].map((k) => {
      const n = P.gems[k];
      const cards = k === 'o' ? [] : byGem[k].sort((a, b) => CARDS[b].pts - CARDS[a].pts);
      const H = cards.length ? (cards.length - 1) * peek + cw * 1.4 : 0;
      return h('div', { class: 'sp-col', 'data-gem': k, title: k === 'o' ? `${n} gold` : `${n} ${GEM[k].name} token${n === 1 ? '' : 's'} + ${cards.length} card${cards.length === 1 ? '' : 's'}` },
        h('div', { class: 'tok' + (n ? '' : ' zero') }, h('img', { src: chipURL(k), alt: GEM[k].name }), h('b', null, n)),
        k === 'o' ? h('span', { class: 'bon' }, 'gold') : [
          h('div', { class: 'stack' + (cards.length ? '' : ' none'), style: { height: H + 'px', maxWidth: cw + 'px' } }, cards.map((id, i) => h('img', { src: cardURL(id), style: { top: i * peek + 'px' } }))),
          h('span', { class: 'bon' }, h('b', null, n + cards.length), ' total')]);
    }));
  }

  function draw(s) {
    const me = ctx.me;
    const myTurn = ctx.playing && s.players[s.turn] === me;
    const wide = innerWidth >= 1000;
    const W = Math.min(innerWidth - 16, 620);
    const cw2 = Math.min(wide ? 108 : 104, (W - 40) / 5.25);
    const rows = [3, 2, 1].map((l) => h('div', { class: 'sp-row', style: { '--cw2': cw2 + 'px' } },
      h('button', { class: 'sp-deck', disabled: !myTurn || !s.decks[l].length || s.phase !== 'play', onclick: () => { if (s.p[me].reserved.length >= 3) { ctx.toast('You already hold 3 reserved cards'); return; } go({ type: 'reserve', lvl: l, deck: true }); }, title: 'Reserve the top card' },
        h('img', { src: deckURL(l) }), h('span', { class: 'n' }, s.decks[l].length)),
      s.board[l].map((id, i) => (id ? h('button', { class: 'sp-card' + (myTurn && payment(s, me, id) ? ' afford' : ''), 'data-card': id, onclick: () => cardSheet(s, id, { lvl: l, i }) }, h('img', { src: cardURL(id), alt: '' })) : h('div', { class: 'sp-card empty' })))));
    const nobles = h('div', { class: 'sp-nobles', style: { '--nw': Math.min(92, cw2 * 0.95) + 'px' } }, s.nobles.map((id) => h('div', { class: 'sp-noble' }, h('img', { src: nobleURL(id) }))));
    const picked = Object.values(pick).reduce((a, b) => a + b, 0);
    const bank = h('div', { class: 'sp-bank' }, [...GEMS, 'o'].map((k) => {
      const n = s.bank[k] - (pick[k] || 0);
      return h('button', {
        class: 'gpile' + (s.bank[k] ? '' : ' zero'), 'data-gem': k, disabled: k === 'o' || !myTurn || s.phase !== 'play' || !s.bank[k], title: `${s.bank[k]} ${GEM[k].name} in the bank`,
        onclick: () => {
          const cur = pick[k] || 0;
          if (cur === 1 && picked === 1 && s.bank[k] >= 4) pick = { [k]: 2 };
          else if (cur) delete pick[k];
          else if (Object.values(pick).includes(2)) pick = { [k]: 1 };
          else if (picked < 3) pick[k] = 1;
          sfx.play('chip'); draw(s);
        },
      }, h('div', { class: 'chips' }, Array.from({ length: Math.max(1, Math.min(n, 5)) }, (_, i) => h('img', { src: chipURL(k), style: { top: (Math.min(n, 5) - 1 - i) * 3 + 'px' } }))),
      h('span', { class: 'cnt' }, s.bank[k]), h('span', { class: 'nm' }, GEM[k].name), pick[k] ? h('span', { class: 'pick' }, '+' + pick[k]) : null);
    }));
    const pPanel = (u) => {
      const P = s.p[u];
      const mine = u === me;
      return h('div', { class: 'sp-p' + (s.players[s.turn] === u && s.phase !== 'over' ? ' turn' : ''), 'data-uid': u },
        h('div', { class: 'sp-p-head' }, avatarEl(ctx.av(u), { size: 30 }), h('b', null, nm(u)),
          P.nobles.map((id) => h('img', { class: 'sp-pn', src: nobleURL(id), title: 'Noble (3 prestige)' })),
          h('span', { class: 'meta' }, `${Object.values(P.gems).reduce((a, b) => a + b, 0)}/10 tokens`),
          h('span', { class: 'sp-pts', title: 'Prestige' }, points(s, u), h('small', null, ' ★'))),
        cols(s, u, !mine),
        P.reserved.length ? h('div', { class: 'sp-res' }, h('span', { class: 'lbl' }, 'Reserved:'),
          mine ? P.reserved.map((id) => h('button', { class: 'sp-card' + (myTurn && payment(s, me, id) ? ' afford' : ''), onclick: () => cardSheet(s, id, { reserved: true }) }, h('img', { src: cardURL(id) })))
            : P.reserved.map((id) => h('div', { class: 'sp-card', style: { '--cw2': '30px' } }, h('img', { src: deckURL(CARDS[id].lvl) })))) : null);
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
      acts.push(h('div', { class: 'sp-bank' }, [...GEMS, 'o'].map((k) => h('button', { class: 'gpile', disabled: !s.p[me].gems[k] || (pick[k] || 0) >= s.p[me].gems[k], onclick: () => { pick[k] = (pick[k] || 0) + 1; draw(s); } },
        h('div', { class: 'chips' }, h('img', { src: chipURL(k) })), h('span', { class: 'cnt' }, s.p[me].gems[k] - (pick[k] || 0)), pick[k] ? h('span', { class: 'pick', style: { background: 'var(--red)' } }, '−' + pick[k]) : null))));
      acts.push(h('button', { class: 'btn green', disabled: give !== extra, onclick: () => go({ type: 'return', gems: pick }) }, `Return ${give}/${extra}`), h('button', { class: 'btn ghost', onclick: () => { pick = {}; draw(s); } }, 'Reset'));
    }
    if (!myTurn && s.phase !== 'over') acts.push(h('div', { class: 'hint' }, `${nm(s.players[s.turn])} is thinking…${s.final ? ' (final round!)' : ''}`));
    const order = ctx.playing ? [me, ...s.players.filter((u) => u !== me)] : s.players;
    const legend = h('div', { class: 'sp-legend' }, [...GEMS, 'o'].map((k) => h('span', null, h('img', { src: gemURL(k) }), GEM[k].name)));
    root.replaceChildren(h('div', { class: 'sp' },
      h('div', { class: 'sp-board' }, nobles, ...rows, bank, legend),
      h('div', { class: 'sp-acts' }, acts),
      h('div', { class: 'sp-players' }, order.map(pPanel))));
  }

  async function update(s, skip) {
    const p = prev;
    prev = s;
    if (s.phase !== 'return' && p && p.phase === 'return') pick = {};
    if (skip || !p || s.ev === p.ev) { draw(s); return; }
    const L = s.last || {};
    // fly a bought card from the board to its column in the buyer's panel
    if (L.t === 'buy' && L.from === 'board') {
      const el = root.querySelector(`.sp-card[data-card="${L.id}"]`), tgt = root.querySelector(`.sp-p[data-uid="${L.u}"] .sp-col[data-gem="${CARDS[L.id].bonus}"]`) || root.querySelector(`.sp-p[data-uid="${L.u}"]`);
      if (el && tgt) { const ghost = el.cloneNode(true); const tr = rectOf(tgt); await fly(ghost, rectOf(el), { left: tr.left, top: tr.top + 30, width: 44, height: 62 }, { duration: 480 }); }
    }
    if (L.t === 'take' && L.u !== ctx.me) {
      for (const k of Object.keys(L.gems || {})) {
        const src = root.querySelector(`.gpile[data-gem="${k}"] .chips`), tgt = root.querySelector(`.sp-p[data-uid="${L.u}"] .sp-col[data-gem="${k}"] .tok`);
        if (src && tgt) fly(h('img', { src: chipURL(k) }), rectOf(src), rectOf(tgt), { duration: 450 });
      }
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
