// Uno, classic (108 cards) and No Mercy (168 cards: stacking, 7-0, Skip Everyone, Discard All,
// Colour Roulette, Wild +6/+10, draw until you can play, 25-card knockout).
import { fail, shuffle } from '../util.js';
import { h, injectCSS, svgURL, Stage, wait, sheet, choose, fly } from '../ui.js';
import { buildTable, fillSeat, dealAnim, flipFrom } from '../table.js';
import { sfx, banner } from '../fx.js';
import { avatarEl } from '../avatars.js';

// ───────── cards ─────────
// code: <colour R/Y/G/B/W><type>.<id>   e.g. R7.12, BD2.40, WW4.101
export const COL = { R: '#e5383b', Y: '#f4b400', G: '#2ba84a', B: '#1e6fd9', W: '#1d1d22' };
const COLNAME = { R: 'Red', Y: 'Yellow', G: 'Green', B: 'Blue' };
export const parse = (c) => { const k = c.split('.')[0]; return { col: k[0], t: k.slice(1) }; };
const DRAW = { D2: 2, D4: 4, W4: 4, WR4: 4, W6: 6, W10: 10 };
const drawVal = (t) => DRAW[t] || 0;
const isWild = (c) => parse(c).col === 'W';

export function makeUnoDeck(mode) {
  const out = [];
  let id = 0;
  const add = (k, n) => { for (let i = 0; i < n; i++) out.push(`${k}.${id++}`); };
  for (const c of 'RYGB') {
    if (mode === 'nomercy') {
      for (let n = 0; n <= 9; n++) add(c + n, 2);
      add(c + 'S', 3); add(c + 'R', 3); add(c + 'D2', 3); add(c + 'D4', 2); add(c + 'X', 3); add(c + 'E', 2);
    } else {
      add(c + '0', 1);
      for (let n = 1; n <= 9; n++) add(c + n, 2);
      add(c + 'S', 2); add(c + 'R', 2); add(c + 'D2', 2);
    }
  }
  if (mode === 'nomercy') { add('WWR4', 8); add('WW6', 4); add('WW10', 4); add('WWC', 8); } else { add('WW', 4); add('WW4', 4); }
  return out;
}

// ───────── engine ─────────
export function setup(players, opts = {}, { rng = Math.random } = {}) {
  const mode = opts.mode === 'nomercy' ? 'nomercy' : 'classic';
  const draw = shuffle(makeUnoDeck(mode), rng);
  const hands = {};
  for (const u of players) hands[u] = draw.splice(0, 7);
  let i = draw.findIndex((c) => /^[RYGB]\d$/.test(c.split('.')[0]));
  const top = draw.splice(i, 1)[0];
  return {
    players, mode, stack: mode === 'nomercy' || !!opts.stack, hands, draw, discard: [top], color: parse(top).col,
    dir: 1, turn: Math.floor(rng() * players.length), pending: 0, pmin: 0, out: {}, finished: null,
    drew: null, forced: null, roulette: null, uno: {}, vulnerable: null, ev: 0, last: { t: 'start' }, deal: 1, ko: [],
  };
}

const active = (s) => s.players.filter((u) => !s.out[u]);
function step(s, from, n = 1) {
  let i = from;
  const N = s.players.length;
  for (let k = 0; k < n; k++) { do { i = (i + s.dir + N) % N; } while (s.out[s.players[i]]); }
  return i;
}
function refill(s, rng) {
  if (s.draw.length) return;
  const top = s.discard.pop();
  s.draw = shuffle(s.discard, rng);
  s.discard = [top];
}
function drawCards(s, u, n, rng) {
  const got = [];
  for (let k = 0; k < n; k++) { refill(s, rng); if (!s.draw.length) break; got.push(s.draw.pop()); }
  s.hands[u].push(...got);
  if (got.length) { s.uno[u] = false; if (s.vulnerable === u) s.vulnerable = null; }
  return got;
}
function mercy(s, u) {
  if (s.mode !== 'nomercy' || s.out[u] || s.hands[u].length < 25) return false;
  s.out[u] = true;
  s.ko.push(u);
  s.discard.unshift(...s.hands[u]);
  s.hands[u] = [];
  const left = active(s);
  if (left.length === 1) s.finished = left[0];
  return true;
}

export function canPlay(s, c) {
  const { col, t } = parse(c);
  const top = parse(s.discard[s.discard.length - 1]);
  if (s.forced) return c === s.forced;
  if (s.pending) {
    if (!s.stack) return false;
    if (s.mode === 'nomercy') return drawVal(t) >= s.pmin;
    return t === top.t && drawVal(t) > 0; // classic stacking: +2 on +2, +4 on +4
  }
  if (col === 'W') return true;
  return col === s.color || t === top.t;
}

function endTurn(s, idx) {
  s.turn = idx;
  s.drew = null; s.forced = null;
}

export function move(s0, uid, a, { rng = Math.random } = {}) {
  const s = JSON.parse(JSON.stringify(s0));
  if (s.finished) fail('The game is over.');
  const me = s.players.indexOf(uid);
  if (me < 0 || s.out[uid]) fail('You are not in this game.');
  const myTurn = s.turn === me;
  if (a.type === 'uno') {
    if (s.hands[uid].length > 2) fail('Call UNO when you are down to 1 or 2 cards.');
    s.uno[uid] = true;
    if (s.vulnerable === uid) s.vulnerable = null;
    s.last = { t: 'uno', u: uid }; s.ev++;
    return s;
  }
  if (a.type === 'catch') {
    const v = s.vulnerable;
    if (!v || v === uid) fail('Nobody to catch.');
    drawCards(s, v, 2, rng);
    s.vulnerable = null;
    mercy(s, v);
    s.last = { t: 'caught', u: v, by: uid, n: 2 }; s.ev++;
    return s;
  }
  if (a.type === 'roulette') {
    if (s.roulette == null || s.players[s.roulette] !== uid) fail('Not your colour roulette.');
    if (!COLNAME[a.color]) fail('Pick a colour.');
    const got = [];
    for (let guard = 0; guard < 200; guard++) {
      refill(s, rng);
      if (!s.draw.length) break;
      const c = s.draw.pop();
      got.push(c);
      if (parse(c).col === a.color) break;
    }
    s.hands[uid].push(...got);
    s.uno[uid] = false;
    s.roulette = null;
    s.last = { t: 'draw', u: uid, n: got.length, roulette: a.color }; s.ev++;
    mercy(s, uid);
    endTurn(s, step(s, me));
    return s;
  }
  if (s.roulette != null) fail('Waiting for colour roulette.');
  if (!myTurn) fail('Not your turn.');
  if (s.vulnerable && s.vulnerable !== uid) s.vulnerable = null; // window to catch has passed

  if (a.type === 'draw') {
    if (s.forced) fail('Play the card you drew.');
    if (s.drew) fail('Play the drawn card or pass.');
    if (s.pending) {
      const n = s.pending;
      drawCards(s, uid, n, rng);
      s.pending = 0; s.pmin = 0;
      s.last = { t: 'draw', u: uid, n, penalty: true }; s.ev++;
      const ko = mercy(s, uid);
      endTurn(s, ko && s.finished ? s.turn : step(s, me));
      return s;
    }
    if (s.mode === 'nomercy') {
      const got = [];
      for (let guard = 0; guard < 200; guard++) {
        const c = drawCards(s, uid, 1, rng)[0];
        if (!c) break;
        got.push(c);
        if (canPlay(s, c)) { s.forced = c; break; }
      }
      s.last = { t: 'draw', u: uid, n: got.length }; s.ev++;
      if (mercy(s, uid) || !s.forced) endTurn(s, step(s, me));
      return s;
    }
    const c = drawCards(s, uid, 1, rng)[0];
    s.last = { t: 'draw', u: uid, n: c ? 1 : 0 }; s.ev++;
    if (c && canPlay(s, c)) s.drew = c;
    else endTurn(s, step(s, me));
    return s;
  }
  if (a.type === 'pass') {
    if (!s.drew) fail('Draw first.');
    s.last = { t: 'pass', u: uid }; s.ev++;
    endTurn(s, step(s, me));
    return s;
  }
  if (a.type !== 'play') fail('Unknown action');
  const hand = s.hands[uid];
  const c = a.card;
  if (!hand.includes(c)) fail('You don’t have that card.');
  if (s.drew && c !== s.drew) fail('You can only play the card you just drew (or pass).');
  if (!canPlay(s, c)) fail(s.pending ? `Stack a draw card of +${s.pmin} or more, or take ${s.pending}.` : 'That card doesn’t match.');
  const { col, t } = parse(c);
  if (col === 'W' && !COLNAME[a.color]) fail('Pick a colour.');
  if (s.mode === 'nomercy' && t === '7' && hand.length > 1) {
    if (!a.target || a.target === uid || !s.players.includes(a.target) || s.out[a.target]) fail('Pick who to swap hands with.');
  }
  hand.splice(hand.indexOf(c), 1);
  s.discard.push(c);
  s.color = col === 'W' ? a.color : col;
  s.drew = null; s.forced = null;
  s.last = { t: 'play', u: uid, c, color: s.color }; s.ev++;
  let extra = [];
  if (t === 'X') { // Discard All: every other card of this colour goes too
    extra = hand.filter((x) => parse(x).col === col);
    for (const x of extra) hand.splice(hand.indexOf(x), 1);
    s.discard.splice(s.discard.length - 1, 0, ...extra);
    s.last.extra = extra.length;
  }
  const n = active(s).length;
  let nextI = step(s, me);
  if (hand.length === 0) { s.finished = uid; s.turn = me; return s; }
  if (hand.length === 1 && !s.uno[uid]) s.vulnerable = uid;
  if (hand.length > 1) s.uno[uid] = false;
  if (s.mode === 'nomercy' && t === '7' && a.target) {
    const tmp = s.hands[a.target]; s.hands[a.target] = s.hands[uid]; s.hands[uid] = tmp;
    s.uno[uid] = false; s.uno[a.target] = false; s.vulnerable = null;
    s.last.swap = a.target;
  }
  if (s.mode === 'nomercy' && t === '0') {
    const order = active(s);
    const hs = order.map((u) => s.hands[u]);
    order.forEach((u, i) => { s.hands[order[(i + s.dir + order.length) % order.length]] = hs[i]; });
    s.uno = {}; s.vulnerable = null;
    s.last.rotate = true;
  }
  if (t === 'R' || t === 'WR4') {
    s.dir = -s.dir;
    nextI = n === 2 && t === 'R' ? me : step(s, me);
  }
  if (t === 'S') nextI = step(s, me, 2);
  if (t === 'E') nextI = me;
  if (drawVal(t)) { s.pending += drawVal(t); s.pmin = drawVal(t); }
  if (t === 'WC') { s.roulette = step(s, me); nextI = s.roulette; }
  endTurn(s, nextI);
  return s;
}

export function result(s) {
  if (!s.finished) return null;
  const left = Object.fromEntries(s.players.filter((u) => u !== s.finished).map((u) => [u, s.out[u] ? 'out' : s.hands[u].length]));
  return { winners: [s.finished], sub: s.mode === 'nomercy' ? 'Survived No Mercy' : 'First to empty their hand', scores: { [s.finished]: 0, ...left }, low: true, emoji: '🌈' };
}
export const toAct = (s) => (s.finished ? [] : s.roulette != null ? [s.players[s.roulette]] : [s.players[s.turn]]);
export function removePlayer(s0, uid) {
  const s = JSON.parse(JSON.stringify(s0));
  if (s.finished || s.out[uid]) return s;
  const wasTurn = s.players[s.turn] === uid;
  s.out[uid] = true;
  s.discard.unshift(...s.hands[uid]); s.hands[uid] = [];
  const left = active(s);
  if (left.length === 1) s.finished = left[0];
  else if (wasTurn || (s.roulette != null && s.players[s.roulette] === uid)) { s.roulette = null; s.pending = 0; endTurn(s, step(s, s.turn)); }
  s.ev++;
  return s;
}

// ───────── art (original designs) ─────────
const ICON = {
  S: (c) => `<circle cx="0" cy="0" r="36" fill="none" stroke="${c}" stroke-width="13"/><path d="M-25 25 25 -25" stroke="${c}" stroke-width="13" stroke-linecap="round"/>`,
  E: (c) => `<circle cx="-14" cy="0" r="27" fill="none" stroke="${c}" stroke-width="9"/><circle cx="14" cy="0" r="27" fill="none" stroke="${c}" stroke-width="9"/><path d="M-38 24 38 -24" stroke="${c}" stroke-width="10" stroke-linecap="round"/>`,
  R: (c) => `<path d="M-30 -8a30 30 0 0 1 50-20l-10 2 22 14-2-26-6 8a42 42 0 0 0-68 22z" fill="${c}"/><path d="M30 8a30 30 0 0 1-50 20l10-2-22-14 2 26 6-8a42 42 0 0 0 68-22z" fill="${c}"/>`,
  X: (c) => `<rect x="-34" y="-30" width="34" height="48" rx="6" fill="${c}" transform="rotate(-14)"/><rect x="-14" y="-28" width="34" height="48" rx="6" fill="${c}" opacity=".75"/><rect x="6" y="-26" width="34" height="48" rx="6" fill="${c}" opacity=".5" transform="rotate(12)"/><text y="44" text-anchor="middle" font-family="Arial Black,Arial" font-weight="900" font-size="22" fill="${c}">ALL</text>`,
  C: () => `${['R', 'Y', 'G', 'B'].map((k, i) => `<path d="M0 0L${44 * Math.cos(i * Math.PI / 2)} ${44 * Math.sin(i * Math.PI / 2)}A44 44 0 0 1 ${44 * Math.cos((i + 1) * Math.PI / 2)} ${44 * Math.sin((i + 1) * Math.PI / 2)}z" fill="${COL[k]}" stroke="#fff" stroke-width="3"/>`).join('')}<circle r="10" fill="#fff"/><path d="M0 -56l9 14h-18z" fill="#fff"/>`,
  W: () => `${['R', 'Y', 'G', 'B'].map((k, i) => `<path d="M0 0L${46 * Math.cos(i * Math.PI / 2 - Math.PI / 4)} ${46 * Math.sin(i * Math.PI / 2 - Math.PI / 4)}A46 46 0 0 1 ${46 * Math.cos(i * Math.PI / 2 + Math.PI / 4)} ${46 * Math.sin(i * Math.PI / 2 + Math.PI / 4)}z" fill="${COL[k]}"/>`).join('')}`,
};
const LABEL = { S: '⊘', E: '⊘⊘', R: '⇄', X: 'ALL', WC: '?', W: '★' };

export function unoSVG(code) {
  const { col, t } = parse(code);
  const bg = COL[col];
  const wild = col === 'W';
  const ink = wild ? '#1d1d22' : bg;
  const num = /^\d$/.test(t);
  const dv = drawVal(t);
  let center;
  if (num) center = `<text y="40" text-anchor="middle" font-family="Fredoka,Arial Black,Arial" font-weight="700" font-size="118" fill="${ink}" stroke="#fff" stroke-width="2">${t}</text>${t === '6' || t === '9' ? `<rect x="-26" y="52" width="52" height="8" rx="4" fill="${ink}"/>` : ''}`;
  else if (dv) center = `${t === 'WR4' ? `<g transform="translate(0 -26) scale(.55)">${ICON.R(ink === '#1d1d22' ? '#555' : ink)}</g>` : `<rect x="-30" y="-46" width="40" height="58" rx="7" fill="${wild ? '#fff' : ink}" opacity=".25" transform="rotate(-12)"/><rect x="-12" y="-40" width="40" height="58" rx="7" fill="${wild ? '#fff' : ink}" opacity=".45" transform="rotate(10)"/>`}
<text y="${t === 'WR4' ? 46 : 28}" text-anchor="middle" font-family="Fredoka,Arial Black,Arial" font-weight="700" font-size="${dv >= 10 ? 62 : 72}" fill="${wild ? '#fff' : ink}" stroke="${wild ? '#1d1d22' : '#fff'}" stroke-width="3" paint-order="stroke">+${dv}</text>`;
  else if (t === 'W' || t === 'WC') center = ICON[t === 'W' ? 'W' : 'C']();
  else center = ICON[t](ink);
  const disc = wild && (dv || t === 'W' || t === 'WC') ? (dv ? `<circle r="74" fill="#1d1d22"/>${['R', 'Y', 'G', 'B'].map((k, i) => `<path d="M0 0L${74 * Math.cos(i * Math.PI / 2)} ${74 * Math.sin(i * Math.PI / 2)}A74 74 0 0 1 ${74 * Math.cos((i + 1) * Math.PI / 2)} ${74 * Math.sin((i + 1) * Math.PI / 2)}z" fill="${COL[k]}" opacity=".9"/>`).join('')}<circle r="58" fill="#1d1d22"/>` : '<circle r="74" fill="#fff"/>') : '<circle r="74" fill="#fff"/><circle r="74" fill="none" stroke="rgba(0,0,0,.08)" stroke-width="6"/>';
  const corner = num ? t : dv ? `+${dv}` : LABEL[t];
  const small = corner.length > 2 || (corner.length === 2 && !/^\+\d/.test(corner));
  const cs = `<text x="${small ? 36 : 30}" y="${small ? 44 : 52}" text-anchor="middle" font-family="Fredoka,Arial Black,Arial" font-weight="700" font-size="${small ? 22 : 38}" fill="#fff" stroke="rgba(0,0,0,.35)" stroke-width="2" paint-order="stroke">${corner}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 350"><defs>
<pattern id="st" width="18" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="18" height="18" fill="${bg}"/><rect width="9" height="18" fill="rgba(255,255,255,.07)"/></pattern>
<radialGradient id="gl" cx=".3" cy=".25" r=".9"><stop offset="0" stop-color="rgba(255,255,255,.35)"/><stop offset=".6" stop-color="rgba(255,255,255,0)"/></radialGradient></defs>
<rect x="2" y="2" width="246" height="346" rx="22" fill="#fff" stroke="#d9d9d9" stroke-width="3"/>
<rect x="14" y="14" width="222" height="322" rx="16" fill="url(#st)"/><rect x="14" y="14" width="222" height="322" rx="16" fill="url(#gl)"/>
${wild && !dv && t !== 'W' && t !== 'C' ? '' : ''}
<g transform="translate(125 175)">${disc}${center}</g>
${cs}<g transform="rotate(180 125 175)">${cs}</g></svg>`;
}
export function unoBack() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 350"><rect x="2" y="2" width="246" height="346" rx="22" fill="#fff" stroke="#d9d9d9" stroke-width="3"/>
<defs><clipPath id="in"><rect x="30" y="30" width="190" height="290" rx="12"/></clipPath></defs>
<rect x="14" y="14" width="222" height="322" rx="16" fill="#17171c"/>
<g clip-path="url(#in)"><g transform="translate(125 175) rotate(-30)">${['R', 'Y', 'G', 'B'].map((k, i) => `<rect x="-160" y="${-52 + i * 26}" width="320" height="26" fill="${COL[k]}"/>`).join('')}</g></g>
<circle cx="125" cy="175" r="44" fill="#17171c" stroke="#fff" stroke-width="6"/>
<path d="M125 147l8 18 20 2-15 13 5 20-18-10-18 10 5-20-15-13 20-2z" fill="#fff"/></svg>`;
}
const faceURL = (c) => svgURL('uno:' + c.split('.')[0], () => unoSVG(c));
const backURL = () => svgURL('uno:back', unoBack);
const card = (c, { cls = '', click, dim, sel, data } = {}) => h(click ? 'button' : 'div', { class: `pcard uno ${cls} ${dim ? 'dim' : ''} ${sel ? 'sel' : ''}`, 'data-c': c, onclick: click ? () => click(c) : null, ...(data || {}) }, h('img', { src: faceURL(c), alt: '', draggable: 'false' }));
const back = (cls = '') => h('div', { class: 'pcard uno back ' + cls }, h('img', { src: backURL(), alt: '', draggable: 'false' }));
function unoFan(n) {
  const shown = Math.min(n, 12), spread = Math.min(70, 8 + shown * 5);
  const fan = h('div', { class: 'fan' });
  for (let i = 0; i < shown; i++) { const t = shown === 1 ? 0 : i / (shown - 1) - 0.5; const c = back(); c.style.transform = `translateX(${t * spread * 0.9}px) rotate(${t * spread * 0.6}deg)`; fan.appendChild(c); }
  if (n >= 6) fan.appendChild(h('span', { class: 'fan-n' + (n >= 20 ? ' danger' : '') }, n));
  return fan;
}

injectCSS('uno', `
.uno-center { display: flex; align-items: center; gap: 22px; position: relative; }
.uno-pile { position: relative; width: 76px; height: 106px; }
.uno-pile .pcard { position: absolute; left: 0; top: 0; --cw: 76px; }
.uno-draw { border: 0; background: none; padding: 0; position: relative; width: 70px; height: 98px; }
.uno-draw .pcard { position: absolute; --cw: 70px; }
.uno-ring { position: absolute; inset: -18px; border-radius: 50%; border: 6px solid var(--uc); box-shadow: 0 0 22px var(--uc); opacity: .9; animation: ring 2.4s linear infinite; pointer-events: none; }
.uno-ring::after { content: '➤'; position: absolute; top: -16px; left: 50%; color: var(--uc); font-size: 22px; transform: translateX(-50%) scaleX(var(--dir)); text-shadow: 0 1px 2px rgba(0,0,0,.4); }
@keyframes ring { to { transform: rotate(calc(var(--dir) * 360deg)); } }
.pending { position: absolute; right: -26px; top: -18px; background: var(--red); color: #fff; font: 700 22px var(--head); border-radius: 14px; padding: 2px 10px; box-shadow: 0 3px 0 rgba(0,0,0,.25); animation: pulseK .8s infinite; z-index: 5; }
.fan-n.danger { background: var(--red); }
.uno-hand .pcard.uno { --cw: inherit; }
.my-hand .pcard.uno.playable { transform: translateY(-8px); }
.my-hand .pcard.uno.playable.sel, .my-hand .pcard.uno.sel { transform: translateY(-20px); }
.color-pick { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.color-pick button { height: 84px; border: 0; border-radius: 18px; color: #fff; font: 600 20px var(--head); box-shadow: 0 5px 0 rgba(0,0,0,.25); }
.color-pick button:active { transform: translateY(3px); }
.uno-btn { --c: #e5383b; --d: #a3161c; font-size: 20px !important; letter-spacing: 1px; }
.catch-btn { animation: pulseK .6s infinite; }
.seat.out { filter: grayscale(1); opacity: .5; }
`);

// ───────── view ─────────
export function view() {
  const stage = new Stage();
  let root, ctx, prev = null, T, sel = null;
  const nm = (u) => (u === ctx.me ? 'You' : ctx.name(u));

  async function pickColor() {
    const v = await new Promise((res) => {
      let done = false;
      const sh = sheet({
        title: 'Choose a colour',
        body: h('div', { class: 'color-pick' }, Object.keys(COLNAME).map((k) => h('button', { style: { background: COL[k] }, onclick: () => { done = true; sh.close(); res(k); } }, COLNAME[k]))),
        onClose: () => { if (!done) res(null); },
      });
    });
    return v;
  }

  async function play(s, c) {
    const { col, t } = parse(c);
    const a = { type: 'play', card: c };
    if (col === 'W') { a.color = await pickColor(); if (!a.color) return; }
    if (s.mode === 'nomercy' && t === '7' && s.hands[ctx.me].length > 1) {
      const opts = s.players.filter((u) => u !== ctx.me && !s.out[u]).map((u) => ({ label: ctx.name(u), sub: `${s.hands[u].length} cards`, value: u, icon: avatarEl(ctx.av(u), { size: 34 }) }));
      a.target = await choose('Swap hands with…', opts);
      if (!a.target) return;
    }
    sel = null;
    sfx.play('card');
    ctx.move(a);
  }

  function draw(s) {
    const me = ctx.me;
    T = buildTable(root, { order: s.players, me, players: ctx.players, dir: 1 });
    const turnU = s.finished ? null : s.roulette != null ? s.players[s.roulette] : s.players[s.turn];
    for (const u of s.players) {
      if (u === me) continue;
      const seat = T.seats[u];
      fillSeat(seat, { turn: u === turnU, info: s.out[u] ? 'knocked out' : s.uno[u] && s.hands[u].length <= 2 ? 'UNO!' : null,
        badges: s.vulnerable === u ? [{ t: '1 card!', cls: 'red' }] : [] });
      seat.classList.toggle('out', !!s.out[u]);
      seat.querySelector('.seat-hand').replaceChildren(unoFan(s.hands[u].length));
    }
    // centre
    const top = s.discard[s.discard.length - 1];
    const pile = h('div', { class: 'uno-pile' }, s.discard.slice(-4).map((c, i, arr) => {
      const el = card(c);
      const r = ((c.split('.')[1] * 37) % 30) - 15;
      el.style.transform = `rotate(${i === arr.length - 1 ? r / 3 : r}deg)`;
      return el;
    }), h('div', { class: 'uno-ring', style: { '--uc': COL[s.color], '--dir': s.dir } }),
    s.pending ? h('div', { class: 'pending' }, '+' + s.pending) : null);
    const myTurn = ctx.playing && turnU === me && !s.finished;
    const drawBtn = h('button', { class: 'uno-draw', title: 'Draw', disabled: !myTurn || !!s.forced || !!s.drew || s.roulette != null, onclick: () => { sfx.play('card'); ctx.move({ type: 'draw' }); } },
      [0, 1, 2, 3].map((i) => { const b = back(); b.style.transform = `translate(${-i * 2}px, ${-i * 2}px)`; return b; }));
    T.center.replaceChildren(h('div', { class: 'uno-center' }, drawBtn, pile),
      h('div', { class: 'hint center-hint' }, s.finished ? '' : s.roulette != null ? `${nm(s.players[s.roulette])}: pick a colour for the roulette!` : `${COLNAME[s.color]} · ${nm(turnU)}${turnU === me ? 'r turn' : '’s turn'}`));
    // my hand
    const hand = (s.hands[me] || []).slice().sort((a, b) => 'RYGBW'.indexOf(a[0]) - 'RYGBW'.indexOf(b[0]) || parse(a).t.localeCompare(parse(b).t, undefined, { numeric: true }));
    const can = myTurn && s.roulette == null ? hand.filter((c) => canPlay(s, c) && (!s.drew || c === s.drew)) : [];
    if (sel && !hand.includes(sel)) sel = null;
    const cw = Math.min(78, Math.max(52, (innerWidth - 40) / 6.5));
    const row = h('div', { class: 'hand-row' });
    const n = hand.length, W = Math.min(innerWidth - 20, 860);
    const stp = n > 1 ? Math.max(12, Math.min(cw * 0.8, (W - cw) / (n - 1))) : 0;
    row.style.width = cw + stp * Math.max(0, n - 1) + 'px';
    row.style.setProperty('--cw', cw + 'px');
    row.style.height = cw * 1.4 + 'px';
    hand.forEach((c, i) => {
      const el = card(c, {
        cls: can.includes(c) ? 'playable' : '', dim: myTurn && !can.includes(c), sel: sel === c,
        click: (code) => {
          if (!myTurn) { ctx.toast('Wait for your turn'); return; }
          if (!can.includes(code)) { sfx.play('error'); ctx.toast(s.pending ? `Stack +${s.pmin} or more, or take ${s.pending}` : 'That card doesn’t match'); return; }
          if (sel === code) play(s, code); else { sel = code; draw(s); }
        },
      });
      el.style.left = i * stp + 'px'; el.style.zIndex = i + 1; el.style.position = 'absolute'; el.style.bottom = '0';
      row.appendChild(el);
    });
    T.hand.replaceChildren(row);
    T.hand.classList.add('uno-hand');
    T.meInfo.textContent = ctx.playing ? `${hand.length} card${hand.length === 1 ? '' : 's'}${s.out[me] ? ' · knocked out' : ''}` : '';
    T.meBar.classList.toggle('turn-hint', myTurn);
    // actions
    const acts = [];
    if (s.roulette != null && s.players[s.roulette] === me) {
      acts.push(h('div', { class: 'color-pick', style: { width: 'min(360px, 92vw)', gridTemplateColumns: 'repeat(4, 1fr)' } },
        Object.keys(COLNAME).map((k) => h('button', { style: { background: COL[k], height: '56px' }, onclick: () => ctx.move({ type: 'roulette', color: k }) }, COLNAME[k]))));
    } else if (myTurn) {
      if (s.pending) acts.push(h('button', { class: 'btn red', onclick: () => ctx.move({ type: 'draw' }) }, `Take +${s.pending}`));
      else if (s.drew) acts.push(h('button', { class: 'btn ghost', onclick: () => ctx.move({ type: 'pass' }) }, 'Keep it & pass'));
      else if (s.forced) acts.push(h('div', { class: 'hint turn-hint' }, 'You drew a playable card — play it!'));
      else if (!can.length) acts.push(h('button', { class: 'btn blue', onclick: () => ctx.move({ type: 'draw' }) }, s.mode === 'nomercy' ? 'Draw until you can play' : 'Draw a card'));
      else acts.push(h('div', { class: 'hint turn-hint' }, sel ? 'Tap again to play' : 'Your turn'));
    }
    if (ctx.playing && !s.out[me] && hand.length <= 2 && hand.length > 0 && !s.uno[me]) acts.push(h('button', { class: 'btn uno-btn', onclick: () => { sfx.play('pop'); ctx.move({ type: 'uno' }); } }, 'UNO!'));
    if (ctx.playing && s.vulnerable && s.vulnerable !== me) acts.push(h('button', { class: 'btn yellow catch-btn', onclick: () => ctx.move({ type: 'catch' }, { quiet: true }) }, `Catch ${ctx.name(s.vulnerable)}! (+2)`));
    T.actions.replaceChildren(...acts);
  }

  async function update(s, skip) {
    const p = prev;
    prev = s;
    if (!skip && !p && (s.discard.length === 1 && s.ev === 0)) {
      draw(s);
      T.hand.style.visibility = 'hidden';
      await dealAnim(T, s.players.filter((u) => (s.hands[u] || []).length), 7, { me: ctx.me, backFn: () => back() });
      T.hand.style.visibility = '';
      return;
    }
    draw(s);
    if (skip || !p || s.ev === p.ev) return;
    const L = s.last || {};
    const pileTop = T.center.querySelector('.uno-pile .pcard:last-of-type');
    if (L.t === 'play') {
      if (L.u !== ctx.me) await flipFrom(pileTop, T.seatOf(L.u), { duration: 360, rotate: 30 });
      else await flipFrom(pileTop, T.hand, { duration: 280 });
      const t = parse(L.c).t;
      if (L.swap) banner(`${nm(L.u)} ⇄ ${nm(L.swap)}`, 'blue', 1100);
      else if (L.rotate) banner('Pass the hands!', 'blue', 1100);
      else if (t === 'S') banner('Skip!', '', 800);
      else if (t === 'E') banner('Skip everyone!', '', 1000);
      else if (t === 'R' || t === 'WR4') banner(t === 'R' ? 'Reverse!' : 'Reverse +4!', 'blue', 900);
      else if (t === 'X') banner(`Discard all ${COLNAME[parse(L.c).col]}!`, 'green', 1000);
      else if (t === 'WC') banner('Colour roulette!', 'gold', 1000);
      else if (drawVal(t)) banner(`+${s.pending || drawVal(t)}`, '', 800);
    } else if (L.t === 'draw' && L.n) {
      const from = T.center.querySelector('.uno-draw');
      const target = L.u === ctx.me ? T.hand : T.seats[L.u];
      const n = Math.min(L.n, 10);
      for (let i = 0; i < n; i++) {
        const b = back(); b.style.setProperty('--cw', '44px');
        const fr = from.getBoundingClientRect(), tr = target.getBoundingClientRect();
        fly(b, { left: fr.left, top: fr.top, width: 44, height: 62 }, { left: tr.left + tr.width / 2 - 22, top: tr.top + tr.height / 2 - 31, width: 44, height: 62 }, { duration: 320, delay: i * 70 });
        setTimeout(() => sfx.play('card'), i * 70);
      }
      if (L.penalty || L.roulette) banner(`${nm(L.u)} +${L.n}`, '', 900);
      await wait(Math.min(900, 320 + n * 70));
    } else if (L.t === 'uno') { banner('UNO!', '', 900); sfx.play('pop'); }
    else if (L.t === 'caught') { banner(`Caught! ${nm(L.u)} +2`, 'gold', 1000); }
    const newKo = (s.ko || []).filter((u) => !(p.ko || []).includes(u));
    for (const u of newKo) { banner(`${nm(u)} knocked out 💀`, '', 1500); sfx.play('bad'); }
  }

  return {
    render(r, s, c) {
      if (root !== r) { prev = null; stage.reset(); }
      root = r; ctx = c;
      stage.run((skip) => update(s, skip));
    },
    destroy() { stage.reset(); },
  };
}
