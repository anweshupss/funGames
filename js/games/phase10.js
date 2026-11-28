// Phase 10: complete the ten phases in order. 108 cards (two sets of 1–12 in four colours,
// 8 Wilds, 4 Skips), 10 cards each. Draw, lay down your phase, hit onto any laid phase, discard.
import { fail, shuffle } from '../util.js';
import { h, injectCSS, svgURL, Stage, wait, sheet, choose, fly, rectOf } from '../ui.js';
import { buildTable, fillSeat, dealAnim, flipFrom } from '../table.js';
import { sfx, banner } from '../fx.js';
import { avatarEl } from '../avatars.js';

// ───────── cards ─────────
// Codes: <colour><number>.<id> (R7.12, B12.40), wild W.<id>, skip S.<id>
export const COL = { R: '#e03131', B: '#1c7ed6', G: '#2f9e44', Y: '#f59f00' };
const COLNAME = { R: 'Red', B: 'Blue', G: 'Green', Y: 'Yellow' };
export const parse = (c) => { const k = c.split('.')[0]; if (k === 'W') return { wild: true }; if (k === 'S') return { skip: true }; return { col: k[0], num: Number(k.slice(1)) }; };
export const PHASES = [
  [['set', 3], ['set', 3]], [['set', 3], ['run', 4]], [['set', 4], ['run', 4]], [['run', 7]], [['run', 8]],
  [['run', 9]], [['set', 4], ['set', 4]], [['col', 7]], [['set', 5], ['set', 2]], [['set', 5], ['set', 3]],
];
const GNAME = { set: 'set', run: 'run', col: 'cards of one colour' };
export const phaseText = (i) => PHASES[i].map(([t, n]) => (t === 'col' ? `${n} cards of one colour` : `1 ${GNAME[t]} of ${n}`)).join(' + ').replace(/^1 set of (\d) \+ 1 set of \1$/, '2 sets of $1');
export const value = (c) => { const p = parse(c); return p.wild ? 25 : p.skip ? 15 : p.num >= 10 ? 10 : 5; };

export function makeDeck() {
  const out = [];
  let id = 0;
  for (let d = 0; d < 2; d++) for (const c of 'RBGY') for (let n = 1; n <= 12; n++) out.push(`${c}${n}.${id++}`);
  for (let i = 0; i < 8; i++) out.push(`W.${id++}`);
  for (let i = 0; i < 4; i++) out.push(`S.${id++}`);
  return out;
}

// A group is valid when it has enough cards, no skips, at least one number card, and fits its type.
export function group(cards, type, min) {
  if (cards.length < min) return null;
  const ps = cards.map(parse);
  if (ps.some((p) => p.skip)) return null;
  const nat = ps.filter((p) => !p.wild);
  if (!nat.length) return null;
  if (type === 'set') return nat.every((p) => p.num === nat[0].num) ? { type, num: nat[0].num } : null;
  if (type === 'col') return nat.every((p) => p.col === nat[0].col) ? { type, col: nat[0].col } : null;
  const nums = nat.map((p) => p.num);
  if (new Set(nums).size !== nums.length) return null;
  const lo0 = Math.min(...nums), hi0 = Math.max(...nums), n = cards.length;
  if (n > 12 || hi0 - lo0 + 1 > n) return null;
  const lo = lo0 + n - 1 <= 12 ? lo0 : 13 - n;
  return { type, lo, hi: lo + n - 1 };
}
// Order a run's cards low → high, with wilds filling the gaps and ends.
function orderRun(cards, lo, hi) {
  const out = [];
  const wild = cards.filter((c) => parse(c).wild), nat = cards.filter((c) => !parse(c).wild);
  for (let v = lo; v <= hi; v++) { const i = nat.findIndex((c) => parse(c).num === v); out.push(i >= 0 ? nat.splice(i, 1)[0] : wild.shift()); }
  return out;
}
// Split chosen cards into the phase's groups (each at least its size).
export function splitPhase(cards, pi) {
  const spec = PHASES[pi];
  if (spec.length === 1) { const g = group(cards, spec[0][0], spec[0][1]); return g ? [{ ...g, cards: g.type === 'run' ? orderRun(cards, g.lo, g.hi) : cards.slice() }] : null; }
  const n = cards.length;
  for (let m = 1; m < (1 << n) - 1; m++) {
    const a = [], b = [];
    cards.forEach((c, i) => ((m >> i) & 1 ? a : b).push(c));
    const ga = group(a, spec[0][0], spec[0][1]), gb = ga && group(b, spec[1][0], spec[1][1]);
    if (ga && gb) return [{ ...ga, cards: ga.type === 'run' ? orderRun(a, ga.lo, ga.hi) : a }, { ...gb, cards: gb.type === 'run' ? orderRun(b, gb.lo, gb.hi) : b }];
  }
  return null;
}
// Find the phase in a hand using as few wilds as possible (for the "Lay down" helper).
function candidates(hand, type, k) {
  const wild = hand.filter((c) => parse(c).wild), nat = hand.filter((c) => { const p = parse(c); return !p.wild && !p.skip; });
  const out = [];
  if (type === 'set') {
    for (let n = 1; n <= 12; n++) { const m = nat.filter((c) => parse(c).num === n).slice(0, k); if (m.length && m.length + wild.length >= k) out.push([...m, ...wild.slice(0, k - m.length)]); }
  } else if (type === 'col') {
    for (const col of 'RBGY') { const m = nat.filter((c) => parse(c).col === col).slice(0, k); if (m.length && m.length + wild.length >= k) out.push([...m, ...wild.slice(0, k - m.length)]); }
  } else {
    for (let lo = 1; lo + k - 1 <= 12; lo++) {
      const pick = [], used = new Set();
      let w = 0;
      for (let v = lo; v < lo + k; v++) { const c = nat.find((x) => parse(x).num === v && !used.has(x)); if (c) { pick.push(c); used.add(c); } else w++; }
      if (pick.length && w <= wild.length) out.push([...pick, ...wild.slice(0, w)]);
    }
  }
  return out.sort((a, b) => a.filter((c) => parse(c).wild).length - b.filter((c) => parse(c).wild).length);
}
export function findPhase(hand, pi) {
  const spec = PHASES[pi];
  for (const a of candidates(hand, spec[0][0], spec[0][1])) {
    if (spec.length === 1) return a;
    const rest = hand.slice();
    a.forEach((c) => rest.splice(rest.indexOf(c), 1));
    const b = candidates(rest, spec[1][0], spec[1][1])[0];
    if (b) return [...a, ...b];
  }
  return null;
}
export function canHit(g, c, end) {
  const p = parse(c);
  if (p.skip) return null;
  if (g.type === 'set') return p.wild || p.num === g.num ? 'hi' : null;
  if (g.type === 'col') return p.wild || p.col === g.col ? 'hi' : null;
  if (p.wild) { if (end === 'lo' && g.lo > 1) return 'lo'; if (g.hi < 12) return 'hi'; if (g.lo > 1) return 'lo'; return null; }
  if (p.num === g.lo - 1) return 'lo';
  if (p.num === g.hi + 1) return 'hi';
  return null;
}

// ───────── engine ─────────
export function setup(players, opts = {}, { rng = Math.random } = {}) {
  if (players.length < 2 || players.length > 6) fail('Phase 10 is for 2–6 players.');
  const goal = Math.max(3, Math.min(10, Number(opts.phases || 10)));
  const s = {
    players, goal, phase: Object.fromEntries(players.map((u) => [u, 0])), score: Object.fromEntries(players.map((u) => [u, 0])),
    dealer: Math.floor(rng() * players.length), hand: 0, history: [], ev: 0, last: null, winners: null,
  };
  return deal(s, rng);
}
function deal(s, rng) {
  const deck = shuffle(makeDeck(), rng);
  s.hand++;
  s.hands = Object.fromEntries(s.players.map((u) => [u, deck.splice(0, 10)]));
  s.discard = [deck.pop()];
  s.draw = deck;
  s.laid = [];
  s.done = {};
  s.skipNext = {}; s.skippedLast = {};
  s.turn = (s.dealer + 1) % s.players.length;
  s.step = 'draw';
  s.stage = 'play';
  s.round = null;
  if (parse(s.discard[0]).skip) { s.skippedLast[s.players[s.turn]] = true; s.turn = (s.turn + 1) % s.players.length; s.last = { t: 'skipped', u: s.players[(s.turn + s.players.length - 1) % s.players.length] }; }
  else s.last = { t: 'deal' };
  s.ev++;
  return s;
}
function refill(s, rng) {
  if (s.draw.length) return;
  const top = s.discard.pop();
  s.draw = shuffle(s.discard, rng);
  s.discard = [top];
}
function nextTurn(s) {
  let i = s.turn;
  for (let k = 0; k < s.players.length * 2; k++) {
    i = (i + 1) % s.players.length;
    const u = s.players[i];
    if (s.skipNext[u]) { delete s.skipNext[u]; s.skippedLast[u] = true; continue; }
    break;
  }
  s.turn = i;
  delete s.skippedLast[s.players[i]];
  s.step = 'draw';
}
function endHand(s, outU) {
  const round = { out: outU, made: {}, pts: {}, phase: {} };
  for (const u of s.players) {
    const pts = s.hands[u].reduce((t, c) => t + value(c), 0);
    round.pts[u] = pts;
    round.made[u] = !!s.done[u];
    round.phase[u] = s.phase[u];
    s.score[u] += pts;
    if (s.done[u]) s.phase[u]++;
  }
  s.history.push(round);
  s.round = round;
  const finished = s.players.filter((u) => s.phase[u] >= s.goal);
  if (finished.length) {
    const best = Math.min(...finished.map((u) => s.score[u]));
    s.winners = finished.filter((u) => s.score[u] === best);
    s.stage = 'over';
  } else {
    s.stage = 'handEnd';
    s.dealer = (s.dealer + 1) % s.players.length;
  }
}

export function move(s0, uid, a, { rng = Math.random } = {}) {
  const s = JSON.parse(JSON.stringify(s0));
  if (s.stage === 'over') fail('The game is over.');
  const me = s.players.indexOf(uid);
  if (me < 0) fail('You are watching.');
  if (a.type === 'next') { if (s.stage !== 'handEnd') fail('Not yet.'); return deal(s, rng); }
  if (s.stage !== 'play') fail('Not now.');
  if (s.turn !== me) fail('Not your turn.');
  const hand = s.hands[uid];
  s.last = { u: uid, t: a.type };
  if (a.type === 'draw') {
    if (s.step !== 'draw') fail('You already drew.');
    if (a.from === 'discard') {
      const top = s.discard[s.discard.length - 1];
      if (!top) fail('The discard pile is empty.');
      if (parse(top).skip) fail('Skips can’t be picked up.');
      hand.push(s.discard.pop());
      s.last.c = top; s.last.from = 'discard';
    } else {
      refill(s, rng);
      if (!s.draw.length) fail('No cards left to draw.');
      hand.push(s.draw.pop());
      s.last.from = 'deck';
    }
    s.step = 'play';
    s.ev++;
    return s;
  }
  if (s.step !== 'play') fail('Draw a card first.');
  if (a.type === 'lay') {
    if (s.done[uid]) fail('You already laid down your phase this hand.');
    const cards = a.cards || [];
    for (const c of cards) if (hand.filter((x) => x === c).length < 1) fail('You don’t have those cards.');
    if (new Set(cards).size !== cards.length) fail('Pick each card once.');
    const groups = splitPhase(cards, s.phase[uid]);
    if (!groups) fail(`That isn’t Phase ${s.phase[uid] + 1}: ${phaseText(s.phase[uid])}.`);
    for (const c of cards) hand.splice(hand.indexOf(c), 1);
    for (const g of groups) s.laid.push({ u: uid, ...g });
    s.done[uid] = true;
    s.last.groups = groups.length;
    s.ev++;
    if (!hand.length) endHand(s, uid);
    return s;
  }
  if (a.type === 'hit') {
    if (!s.done[uid]) fail('Lay down your own phase before hitting.');
    const g = s.laid[a.g];
    if (!g) fail('Pick a group on the table.');
    if (!hand.includes(a.card)) fail('You don’t have that card.');
    const end = canHit(g, a.card, a.end);
    if (!end) fail('That card doesn’t fit there.');
    hand.splice(hand.indexOf(a.card), 1);
    if (g.type === 'run') { if (end === 'lo') { g.cards.unshift(a.card); g.lo--; } else { g.cards.push(a.card); g.hi++; } }
    else g.cards.push(a.card);
    s.last.g = a.g; s.last.c = a.card;
    s.ev++;
    if (!hand.length) endHand(s, uid);
    return s;
  }
  if (a.type === 'discard') {
    if (!hand.includes(a.card)) fail('You don’t have that card.');
    const p = parse(a.card);
    let target = null;
    if (p.skip) {
      const ok = s.players.filter((u) => u !== uid && !s.skipNext[u] && !s.skippedLast[u]);
      if (ok.length) {
        if (!ok.includes(a.target)) fail('Pick who to skip.');
        target = a.target;
      }
    }
    hand.splice(hand.indexOf(a.card), 1);
    s.discard.push(a.card);
    if (target) s.skipNext[target] = true;
    s.last.c = a.card; s.last.target = target;
    s.ev++;
    if (!hand.length) { endHand(s, uid); return s; }
    nextTurn(s);
    return s;
  }
  fail('Unknown action');
}

export function result(s) {
  if (s.stage !== 'over') return null;
  return { winners: s.winners, sub: `Completed ${s.goal === 10 ? 'Phase 10' : `${s.goal} phases`}`, scores: { ...s.score }, low: true, emoji: '🔟', delay: 2200 };
}
export const toAct = (s) => (s.stage === 'play' ? [s.players[s.turn]] : []);
export function removePlayer(s0, uid) {
  const s = JSON.parse(JSON.stringify(s0));
  const i = s.players.indexOf(uid);
  if (i < 0 || s.stage === 'over') return s;
  const wasTurn = s.turn === i;
  s.discard.splice(0, 0, ...s.hands[uid]);
  delete s.hands[uid];
  s.players.splice(i, 1);
  if (s.players.length === 1) { s.winners = [s.players[0]]; s.stage = 'over'; return s; }
  if (s.dealer >= s.players.length || s.dealer > i) s.dealer = Math.max(0, s.dealer - 1);
  if (s.turn > i) s.turn--;
  else if (wasTurn) { s.turn = (i - 1 + s.players.length) % s.players.length; if (s.stage === 'play') nextTurn(s); }
  s.ev++;
  return s;
}

// ───────── art (original design) ─────────
function cardSVG(k) {
  const p = parse(k + '.0');
  if (p.wild) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 350"><rect x="2" y="2" width="246" height="346" rx="22" fill="#fff" stroke="#ced4da" stroke-width="3"/>
<rect x="14" y="14" width="222" height="322" rx="16" fill="#1d1d22"/>${['R', 'B', 'G', 'Y'].map((c, i) => `<path d="M125 175L${125 + 120 * Math.cos(i * Math.PI / 2 - Math.PI / 4)} ${175 + 120 * Math.sin(i * Math.PI / 2 - Math.PI / 4)}A120 120 0 0 1 ${125 + 120 * Math.cos(i * Math.PI / 2 + Math.PI / 4)} ${175 + 120 * Math.sin(i * Math.PI / 2 + Math.PI / 4)}z" fill="${COL[c]}" opacity=".9"/>`).join('')}
<circle cx="125" cy="175" r="58" fill="#fff"/><text x="125" y="200" text-anchor="middle" font-family="Fredoka,Arial Black,Arial" font-weight="700" font-size="72" fill="#1d1d22">W</text>
<text x="36" y="56" text-anchor="middle" font-family="Fredoka,Arial Black,Arial" font-weight="700" font-size="34" fill="#fff">W</text><text x="214" y="318" text-anchor="middle" font-family="Fredoka,Arial Black,Arial" font-weight="700" font-size="34" fill="#fff" transform="rotate(180 214 306)">W</text>
<text x="125" y="300" text-anchor="middle" font-family="Fredoka,Arial" font-weight="700" font-size="22" fill="#fff" letter-spacing="3">WILD</text></svg>`;
  }
  if (p.skip) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 350"><rect x="2" y="2" width="246" height="346" rx="22" fill="#fff" stroke="#ced4da" stroke-width="3"/>
<rect x="14" y="14" width="222" height="322" rx="16" fill="#364fc7"/><circle cx="125" cy="165" r="62" fill="none" stroke="#fff" stroke-width="16"/><path d="M83 207 167 123" stroke="#fff" stroke-width="16" stroke-linecap="round"/>
<text x="125" y="296" text-anchor="middle" font-family="Fredoka,Arial Black,Arial" font-weight="700" font-size="42" fill="#fff" letter-spacing="4">SKIP</text></svg>`;
  }
  const c = COL[p.col], n = p.num;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 350"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#f1f3f5"/></linearGradient></defs>
<rect x="2" y="2" width="246" height="346" rx="22" fill="url(#g)" stroke="#ced4da" stroke-width="3"/>
<rect x="12" y="12" width="226" height="326" rx="17" fill="none" stroke="${c}" stroke-width="10"/>
<rect x="34" y="70" width="182" height="210" rx="90" fill="${c}"/><rect x="34" y="70" width="182" height="210" rx="90" fill="url(#g)" opacity=".12"/>
<text x="125" y="${n >= 10 ? 214 : 222}" text-anchor="middle" font-family="Fredoka,Arial Black,Arial" font-weight="700" font-size="${n >= 10 ? 108 : 130}" fill="#fff" stroke="rgba(0,0,0,.18)" stroke-width="3">${n}</text>
${n === 6 || n === 9 ? `<rect x="100" y="236" width="50" height="8" rx="4" fill="#fff"/>` : ''}
<text x="38" y="56" text-anchor="middle" font-family="Fredoka,Arial Black,Arial" font-weight="700" font-size="38" fill="${c}">${n}</text>
<text x="212" y="332" text-anchor="middle" font-family="Fredoka,Arial Black,Arial" font-weight="700" font-size="38" fill="${c}" transform="rotate(180 212 318)">${n}</text></svg>`;
}
function backSVG() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 350"><rect x="2" y="2" width="246" height="346" rx="22" fill="#fff" stroke="#ced4da" stroke-width="3"/>
<rect x="14" y="14" width="222" height="322" rx="16" fill="#1d1d22"/>${['R', 'B', 'G', 'Y'].map((c, i) => `<rect x="14" y="${14 + i * 80.5}" width="222" height="80.5" fill="${COL[c]}" opacity=".85"/>`).join('')}
<circle cx="125" cy="175" r="62" fill="#1d1d22" stroke="#fff" stroke-width="6"/><text x="125" y="197" text-anchor="middle" font-family="Fredoka,Arial Black,Arial" font-weight="700" font-size="64" fill="#fff">10</text></svg>`;
}
const faceURL = (c) => svgURL('p10:' + c.split('.')[0], () => cardSVG(c.split('.')[0]));
const backURL = () => svgURL('p10:back', backSVG);
const cardEl = (c, { cls = '', click, sel, dim } = {}) => h(click ? 'button' : 'div', { class: `pcard p10 ${cls} ${sel ? 'sel' : ''} ${dim ? 'dim' : ''}`, 'data-c': c, onclick: click ? () => click(c) : null }, h('img', { src: faceURL(c), alt: '', draggable: 'false' }));
const backEl = (cls = '') => h('div', { class: 'pcard p10 back ' + cls }, h('img', { src: backURL(), alt: '', draggable: 'false' }));
function fan(n) {
  const shown = Math.min(n, 11), spread = Math.min(64, 8 + shown * 5);
  const f = h('div', { class: 'fan' });
  for (let i = 0; i < shown; i++) { const t = shown === 1 ? 0 : i / (shown - 1) - 0.5; const c = backEl(); c.style.transform = `translateX(${t * spread * 0.9}px) rotate(${t * spread * 0.6}deg)`; f.appendChild(c); }
  if (n >= 6) f.appendChild(h('span', { class: 'fan-n' }, n));
  return f;
}
const sortHand = (hand) => hand.slice().sort((a, b) => { const p = parse(a), q = parse(b); const va = p.wild ? 50 : p.skip ? 60 : p.num, vb = q.wild ? 50 : q.skip ? 60 : q.num; return va - vb || 'RBGY'.indexOf(p.col) - 'RBGY'.indexOf(q.col); });

injectCSS('phase10', `
.p10-center { display: flex; align-items: center; gap: 22px; }
.p10-pile { position: relative; width: 70px; height: 98px; border: 0; background: none; padding: 0; }
.p10-pile .pcard { position: absolute; left: 0; top: 0; --cw: 70px; }
.p10-pile.can { filter: drop-shadow(0 0 8px #ffd43b); }
.p10-pile .lbl { position: absolute; left: 50%; bottom: -20px; transform: translateX(-50%); font: 700 11px var(--head); color: #fff; white-space: nowrap; text-shadow: 0 1px 2px rgba(0,0,0,.6); }
.p10-melds { max-height: 30vh; overflow: auto; padding: 4px 8px; display: grid; grid-template-columns: 1fr; gap: 4px; flex: none; }
.p10-melds:empty { display: none; }
.p10-mrow { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; background: var(--bg2); border-radius: 12px; padding: 4px 6px; }
.p10-mrow > b { font: 600 12px var(--head); white-space: nowrap; }
.p10-grp { display: flex; border: 2px dashed transparent; border-radius: 10px; padding: 2px; background: none; }
.p10-grp .pcard { --cw: 30px; margin-right: -12px; box-shadow: 0 1px 2px rgba(0,0,0,.3); }
.p10-grp .pcard:last-child { margin-right: 0; }
.p10-grp.target { border-color: var(--green); background: color-mix(in srgb, var(--green) 14%, transparent); cursor: pointer; animation: pulseK 1s infinite; }
.p10-goal { font: 700 12px var(--body); color: var(--ink2); text-align: center; }
.p10-goal b { color: var(--ink); }
.p10-hand .pcard.p10 { --cw: inherit; }
.my-hand .pcard.p10.sel { transform: translateY(-18px); }
.p10-table td.ok { color: var(--green); }
@media (min-width: 760px) { .p10-melds { grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); max-height: 26vh; } .p10-grp .pcard { --cw: 36px; margin-right: -14px; } }
`);

// ───────── view ─────────
export function view() {
  const stage = new Stage();
  let root, ctx, prev = null, T, sel = [];
  const nm = (u) => (u === ctx.me ? 'You' : ctx.name(u));

  function summary(s) {
    const r = s.round;
    if (!r) return;
    sheet({
      title: s.stage === 'over' ? 'Final scores' : `Hand ${s.hand} done`,
      body: h('table', { class: 'score-table p10-table' },
        h('tr', null, h('th', null, ''), h('th', null, 'Phase'), h('th', null, 'This hand'), h('th', null, 'Total')),
        s.players.map((u) => h('tr', null, h('td', null, nm(u)), h('td', { class: r.made[u] ? 'ok' : '' }, `${r.phase[u] + 1}${r.made[u] ? ' ✓' : ''}`), h('td', null, u === r.out ? 'out!' : `+${r.pts[u]}`), h('td', null, s.score[u])))),
      actions: s.stage === 'handEnd' ? [{ label: 'Close', kind: 'ghost' }, { label: 'Next hand →', kind: 'green', onClick: () => ctx.move({ type: 'next' }, { quiet: true }) }] : [{ label: 'Close', kind: 'ghost' }],
    });
  }

  function draw(s) {
    const me = ctx.me;
    T = buildTable(root, { order: s.players, me, players: ctx.players, cls: 'p10t' });
    const cur = s.players[s.turn];
    const myTurn = ctx.playing && s.stage === 'play' && cur === me;
    for (const u of s.players) {
      if (u === me) continue;
      fillSeat(T.seats[u], { turn: s.stage === 'play' && u === cur, info: `Phase ${Math.min(s.goal, s.phase[u] + 1)}${s.done[u] ? ' ✓' : ''} · ${s.score[u]}`, badges: s.skipNext[u] ? [{ t: 'skipped', cls: 'red' }] : s.players[s.dealer] === u ? [{ t: 'D', cls: 'dark' }] : [] });
      T.seats[u].querySelector('.seat-hand').replaceChildren(fan((s.hands[u] || []).length));
    }
    const top = s.discard[s.discard.length - 1];
    const canTake = myTurn && s.step === 'draw' && top && !parse(top).skip;
    const deck = h('button', { class: 'p10-pile' + (myTurn && s.step === 'draw' ? ' can' : ''), disabled: !(myTurn && s.step === 'draw'), onclick: () => { sfx.play('card'); ctx.move({ type: 'draw', from: 'deck' }); } },
      [0, 1, 2].map((i) => { const b = backEl(); b.style.transform = `translate(${-i * 2}px, ${-i * 2}px)`; return b; }), h('span', { class: 'lbl' }, `Deck ${s.draw.length}`));
    const pile = h('button', { class: 'p10-pile' + (canTake ? ' can' : ''), disabled: !canTake, onclick: () => { sfx.play('card'); ctx.move({ type: 'draw', from: 'discard' }); } },
      top ? cardEl(top) : null, h('span', { class: 'lbl' }, 'Discard'));
    let hint = '';
    if (s.stage === 'handEnd') hint = 'Hand over';
    else if (s.stage === 'play') hint = myTurn ? (s.step === 'draw' ? 'Draw from the deck or the discard' : s.done[me] ? 'Hit onto groups, then discard' : 'Lay down your phase, or discard') : `${nm(cur)}’s turn`;
    T.center.replaceChildren(h('div', { class: 'p10-center' }, deck, pile), h('div', { class: 'hint center-hint', style: { marginTop: '24px' } }, hint));
    // laid phases
    const one = sel.length === 1 ? sel[0] : null;
    const canHitNow = myTurn && s.step === 'play' && s.done[me] && one;
    const melds = h('div', { class: 'p10-melds' }, s.players.filter((u) => s.laid.some((g) => g.u === u)).map((u) => h('div', { class: 'p10-mrow' },
      avatarEl(ctx.av(u), { size: 22 }), h('b', null, `${nm(u)} · Phase ${s.phase[u] + 1}`),
      s.laid.map((g, gi) => [g, gi]).filter(([g]) => g.u === u).map(([g, gi]) => {
        const fits = canHitNow && canHit(g, one, null);
        return h('button', { class: 'p10-grp' + (fits ? ' target' : ''), title: g.type === 'set' ? `Set of ${g.num}s` : g.type === 'run' ? `Run ${g.lo}–${g.hi}` : `${COLNAME[g.col]} cards`,
          onclick: async () => {
            if (!fits) { if (canHitNow) ctx.toast('That card doesn’t fit there'); return; }
            let end = null;
            if (g.type === 'run' && parse(one).wild && g.lo > 1 && g.hi < 12) end = await choose('Add the wild as…', [{ label: `${g.lo - 1}`, sub: 'at the low end', value: 'lo' }, { label: `${g.hi + 1}`, sub: 'at the high end', value: 'hi' }]);
            if (g.type === 'run' && parse(one).wild && g.lo > 1 && g.hi < 12 && !end) return;
            sel = []; sfx.play('card'); ctx.move({ type: 'hit', card: one, g: gi, end });
          } }, g.cards.map((c) => cardEl(c)));
      }))));
    T.wrap.insertBefore(melds, T.wrap.querySelector('.me-zone'));
    // my hand
    const hand = sortHand(s.hands[me] || []);
    sel = sel.filter((c) => hand.includes(c));
    const cw = Math.min(74, Math.max(50, (innerWidth - 40) / 7));
    const row = h('div', { class: 'hand-row' });
    const n = hand.length, W = Math.min(innerWidth - 20, 860);
    const stp = n > 1 ? Math.max(14, Math.min(cw * 0.78, (W - cw) / (n - 1))) : 0;
    row.style.width = cw + stp * Math.max(0, n - 1) + 'px';
    row.style.setProperty('--cw', cw + 'px');
    row.style.height = cw * 1.4 + 'px';
    hand.forEach((c, i) => {
      const el = cardEl(c, { sel: sel.includes(c), click: () => { sel = sel.includes(c) ? sel.filter((x) => x !== c) : [...sel, c]; sfx.play('flip'); draw(s); } });
      el.style.left = i * stp + 'px'; el.style.zIndex = i + 1; el.style.position = 'absolute'; el.style.bottom = '0';
      row.appendChild(el);
    });
    T.hand.replaceChildren(row);
    T.hand.classList.add('p10-hand');
    const myPhase = s.phase[me];
    T.meInfo.replaceChildren(ctx.playing ? h('span', null, `Phase ${Math.min(s.goal, myPhase + 1)}${s.done[me] ? ' ✓' : ''}: `, h('b', null, myPhase < 10 ? phaseText(myPhase) : '—'), ` · ${s.score[me]} pts`) : '');
    T.meBar.classList.toggle('turn-hint', myTurn);
    // actions
    const acts = [];
    if (myTurn && s.step === 'draw') acts.push(h('div', { class: 'hint turn-hint' }, 'Tap the deck or the discard pile'));
    if (myTurn && s.step === 'play') {
      if (!s.done[me]) {
        const auto = !sel.length ? findPhase(hand, myPhase) : null;
        const ok = sel.length ? !!splitPhase(sel, myPhase) : !!auto;
        acts.push(h('button', { class: 'btn small green', disabled: !ok, onclick: () => { const cards = sel.length ? sel : auto; sel = []; sfx.play('deal'); ctx.move({ type: 'lay', cards }); } },
          ok ? (sel.length ? `Lay down Phase ${myPhase + 1}` : `✨ Lay down Phase ${myPhase + 1}`) : sel.length ? 'Not a valid phase' : `Phase ${myPhase + 1} not ready`));
      }
      acts.push(h('button', { class: 'btn small blue', disabled: !one, onclick: async () => {
        const a = { type: 'discard', card: one };
        if (parse(one).skip) {
          const ok = s.players.filter((u) => u !== me && !s.skipNext[u] && !s.skippedLast[u]);
          if (ok.length) { a.target = await choose('Skip who?', ok.map((u) => ({ label: ctx.name(u), sub: `Phase ${s.phase[u] + 1} · ${s.hands[u].length} cards`, value: u, icon: avatarEl(ctx.av(u), { size: 32 }) }))); if (!a.target) return; }
        }
        sel = []; sfx.play('card'); ctx.move(a);
      } }, one ? 'Discard' : 'Select 1 card to discard'));
      if (s.done[me] && one) acts.push(h('div', { class: 'hint' }, 'or tap a glowing group to hit'));
    }
    if (s.stage === 'handEnd') acts.push(h('button', { class: 'btn small ghost', onclick: () => summary(s) }, '📊 Scores'), h('button', { class: 'btn green', onclick: () => ctx.move({ type: 'next' }, { quiet: true }) }, 'Next hand →'));
    else if (s.stage === 'play') acts.push(h('button', { class: 'btn tiny ghost', onclick: () => summary({ ...s, round: s.round || { out: null, made: {}, pts: Object.fromEntries(s.players.map((u) => [u, 0])), phase: s.phase } }) }, '📊'));
    T.actions.replaceChildren(...acts);
  }

  async function update(s, skip) {
    const p = prev;
    prev = s;
    if (!skip && (!p || p.hand !== s.hand) && s.last?.t !== 'x') {
      draw(s);
      if (!p || p.hand !== s.hand) {
        T.hand.style.visibility = 'hidden';
        await dealAnim(T, s.players, 10, { me: ctx.me, backFn: () => backEl(), maxMs: 1800 });
        T.hand.style.visibility = '';
        if (s.last?.t === 'skipped') banner(`${nm(s.last.u)} skipped!`, '', 1000);
      }
      return;
    }
    draw(s);
    if (skip || !p || s.ev === p.ev) return;
    const L = s.last || {};
    if (L.t === 'discard' && L.u !== ctx.me) { await flipFrom(T.center.querySelectorAll('.p10-pile')[1]?.querySelector('.pcard'), T.seatOf(L.u), { duration: 340, rotate: 25 }); }
    if (L.t === 'draw' && L.u !== ctx.me) {
      const src = T.center.querySelectorAll('.p10-pile')[L.from === 'discard' ? 1 : 0], tgt = T.seats[L.u];
      if (src && tgt) fly(backEl(), rectOf(src), { ...rectOf(tgt).toJSON(), width: 40, height: 56 }, { duration: 320 });
    }
    if (L.t === 'lay') { banner(`${nm(L.u)} laid down Phase ${s.phase[L.u] + 1}!`, 'green', 1200); sfx.play('cheer'); }
    if (L.target) { banner(`${nm(L.target)} will be skipped`, '', 1000); }
    if (s.stage !== 'play' && p.stage === 'play') {
      const out = s.round?.out;
      banner(out === ctx.me ? 'You went out! 🎉' : `${nm(out)} went out`, 'gold', 1400);
      setTimeout(() => summary(s), 1500);
    }
  }

  return {
    render(r, s, c) { if (root !== r) { prev = null; stage.reset(); } root = r; ctx = c; stage.run((skip) => update(s, skip)); },
    destroy() { stage.reset(); },
  };
}
