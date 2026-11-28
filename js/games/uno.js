// Uno: Classic (108 cards), No Mercy (168 cards: stacking, 7-0, Skip Everyone, Discard All, Colour
// Roulette, Wild +6/+10, draw until you can play, 25-card knockout), UNO Flip (112 double-sided cards
// with a Light and a Dark side) and Liar's UNO (Liar's cards are played face down with a claim that
// anyone can challenge).
import { fail, shuffle } from '../util.js';
import { h, injectCSS, svgURL, Stage, wait, sheet, choose, fly } from '../ui.js';
import { buildTable, fillSeat, dealAnim, flipFrom } from '../table.js';
import { sfx, banner } from '../fx.js';
import { avatarEl } from '../avatars.js';

// ───────── cards ─────────
// Classic/No Mercy/Liar's code: <colour><type>[*].<id>, e.g. R7.12, BD2.40, WW4*.101 (* = Liar's card).
// UNO Flip code: <light face>~<dark face>.<id>, e.g. R5~TD5.17. Light colours RYGB (+W wild),
// dark colours P(ink) T(eal) O(range) V(iolet) (+X dark wild).
export const COL = { R: '#e5383b', Y: '#f4b400', G: '#2ba84a', B: '#1e6fd9', W: '#1d1d22', P: '#e64980', T: '#0ca678', O: '#f76707', V: '#7048e8', X: '#1d1d22' };
const COLNAME = { R: 'Red', Y: 'Yellow', G: 'Green', B: 'Blue', P: 'Pink', T: 'Teal', O: 'Orange', V: 'Purple' };
const SIDE_COLS = { L: 'RYGB', D: 'PTOV' };
const isWildCol = (c) => c === 'W' || c === 'X';
export const parseFace = (k) => { const liar = k.endsWith('*'); if (liar) k = k.slice(0, -1); return { col: k[0], t: k.slice(1), liar }; };
export const parse = (c) => parseFace(c.split('.')[0].split('~')[0]);
// The face that counts right now (UNO Flip: the side that is up).
const faceStr = (s, c) => { const k = c.split('.')[0]; if (s.mode !== 'flip') return k; const [l, d] = k.split('~'); return s.side === 'D' ? d : l; };
const otherStr = (s, c) => { const [l, d] = c.split('.')[0].split('~'); return s.side === 'D' ? l : d; };
export const face = (s, c) => parseFace(faceStr(s, c));
const DRAW = { D2: 2, D4: 4, W4: 4, WR4: 4, W6: 6, W10: 10, D1: 1, W2: 2, D5: 5 };
const drawVal = (t) => DRAW[t] || 0;
const colors = (s) => (s.mode === 'flip' ? SIDE_COLS[s.side] : SIDE_COLS.L);
const NAME_T = { S: 'Skip', R: 'Reverse', D2: 'Draw Two', D1: 'Draw One', D5: 'Draw Five', E: 'Skip Everyone', F: 'Flip', X: 'Discard All' };
export function faceName(fc) {
  if (fc.col === 'W' || fc.col === 'X') return { W: 'Wild', W4: 'Wild Draw Four', W2: 'Wild Draw Two', C: 'Wild Draw Colour', WL: 'Wild Liar’s Challenge', WR4: 'Wild Reverse +4', W6: 'Wild +6', W10: 'Wild +10', WC: 'Colour Roulette' }[fc.t] || 'Wild';
  return `${COLNAME[fc.col]} ${NAME_T[fc.t] || fc.t}`;
}

export function makeUnoDeck(mode, rng = Math.random) {
  const out = [];
  let id = 0;
  const add = (k, n) => { for (let i = 0; i < n; i++) out.push(`${k}.${id++}`); };
  if (mode === 'flip') {
    const light = [], dark = [];
    for (const c of 'RYGB') { for (let n = 1; n <= 9; n++) light.push(c + n, c + n); for (const t of ['D1', 'R', 'S', 'F']) light.push(c + t, c + t); }
    for (let i = 0; i < 4; i++) light.push('WW', 'WW2');
    for (const c of 'PTOV') { for (let n = 1; n <= 9; n++) dark.push(c + n, c + n); for (const t of ['D5', 'R', 'E', 'F']) dark.push(c + t, c + t); }
    for (let i = 0; i < 4; i++) dark.push('XW', 'XC');
    shuffle(dark, rng); // every card gets an unknown back face
    light.forEach((l, i) => out.push(`${l}~${dark[i]}.${id++}`));
    return out;
  }
  for (const c of 'RYGB') {
    if (mode === 'nomercy') {
      for (let n = 0; n <= 9; n++) add(c + n, 2);
      add(c + 'S', 3); add(c + 'R', 3); add(c + 'D2', 3); add(c + 'D4', 2); add(c + 'X', 3); add(c + 'E', 2);
    } else if (mode === 'liars') {
      for (let n = 0; n <= 9; n++) { add(c + n, 1); add(c + n + '*', 1); }
      add(c + 'D2*', 2); add(c + 'R*', 2); add(c + 'S*', 2);
    } else {
      add(c + '0', 1);
      for (let n = 1; n <= 9; n++) add(c + n, 2);
      add(c + 'S', 2); add(c + 'R', 2); add(c + 'D2', 2);
    }
  }
  if (mode === 'nomercy') { add('WWR4', 8); add('WW6', 4); add('WW10', 4); add('WWC', 8); }
  else if (mode === 'liars') { add('WW4*', 2); add('WWL', 6); }
  else { add('WW', 4); add('WW4', 4); }
  return out;
}

// ───────── engine ─────────
const MODES = ['classic', 'nomercy', 'flip', 'liars'];
export function setup(players, opts = {}, { rng = Math.random } = {}) {
  const mode = MODES.includes(opts.mode) ? opts.mode : 'classic';
  const draw = shuffle(makeUnoDeck(mode, rng), rng);
  const hands = {};
  for (const u of players) hands[u] = draw.splice(0, 7);
  const s0 = { mode, side: 'L' };
  const i = draw.findIndex((c) => /^\d$/.test(face(s0, c).t));
  const top = draw.splice(i, 1)[0];
  const tf = face(s0, top);
  return {
    players, mode, side: 'L', stack: mode === 'nomercy' || (mode === 'classic' && !!opts.stack), hands, draw, discard: [top], color: tf.col, topId: { col: tf.col, t: tf.t },
    dir: 1, turn: Math.floor(rng() * players.length), pending: 0, pmin: 0, out: {}, finished: null, winners: null,
    drew: null, forced: null, roulette: null, uno: {}, vulnerable: null, ev: 0, last: { t: 'start' }, deal: 1, ko: [],
    claim: null, wlc: null, down: {},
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
  const keep = s.down[top];
  s.down = keep ? { [top]: keep } : {};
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
const topOf = (s) => s.topId || face(s, s.discard[s.discard.length - 1]);

// Can card c be played face up now? (Liar's cards are always playable face down instead.)
export function canPlay(s, c, hand) {
  const { col, t } = face(s, c);
  const top = topOf(s);
  if (s.forced) return c === s.forced;
  if (s.pending) {
    if (!s.stack) return false;
    if (s.mode === 'nomercy') return drawVal(t) >= s.pmin;
    return t === top.t && drawVal(t) > 0; // classic stacking: +2 on +2, +4 on +4
  }
  if (s.mode === 'flip' && ((col === 'W' && t === 'W2') || (col === 'X' && t === 'C'))) {
    // Wild Draw Two / Wild Draw Colour: only when you hold nothing in the current colour.
    return !(hand || []).some((x) => x !== c && face(s, x).col === s.color);
  }
  if (isWildCol(col)) return true;
  return col === s.color || t === top.t;
}
export const isLiar = (s, c) => s.mode === 'liars' && face(s, c).liar;
// Claims a Liar's card can make: anything that would be legal on the pile right now.
export function claimOptions(s) {
  const top = topOf(s);
  const out = [];
  const types = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'S', 'R', 'D2'];
  for (const c of 'RYGB') for (const t of types) if (c === s.color || t === top.t) out.push({ col: c, t });
  out.push({ col: 'W', t: 'W4' });
  return out;
}
const sameId = (fc, cl) => fc.col === cl.col && fc.t === cl.t;

function endTurn(s, idx) {
  s.turn = idx;
  s.drew = null; s.forced = null;
}

// Effects of a card that has landed on the pile (face up, or a Liar's card whose claim stands).
function applyEffect(s, me, fc, a, rng) {
  const uid = s.players[me];
  const hand = s.hands[uid];
  const { col, t } = fc;
  const n = active(s).length;
  let nextI = step(s, me);
  if (s.mode === 'nomercy' && t === 'X') { // Discard All: every other card of this colour goes too
    const extra = hand.filter((x) => face(s, x).col === col);
    for (const x of extra) hand.splice(hand.indexOf(x), 1);
    s.discard.splice(s.discard.length - 1, 0, ...extra);
    s.last.extra = extra.length;
  }
  if (hand.length === 0) { s.finished = uid; s.winners = [uid]; s.turn = me; return; }
  if (hand.length === 1 && !s.uno[uid]) s.vulnerable = uid;
  if (hand.length > 1) s.uno[uid] = false;
  const sevenZero = s.mode === 'nomercy' || s.mode === 'liars';
  if (sevenZero && t === '7' && a.target && s.players.includes(a.target) && !s.out[a.target] && a.target !== uid) {
    const tmp = s.hands[a.target]; s.hands[a.target] = s.hands[uid]; s.hands[uid] = tmp;
    s.uno[uid] = false; s.uno[a.target] = false; s.vulnerable = null;
    s.last.swap = a.target;
  }
  if (sevenZero && t === '0') {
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
  if (t === 'F' && s.mode === 'flip') {
    // Flip everything: the pile, the deck and every hand. The pile's old bottom card is the new top.
    s.side = s.side === 'L' ? 'D' : 'L';
    s.discard.reverse(); s.draw.reverse();
    const nt = face(s, s.discard[s.discard.length - 1]);
    s.topId = { col: nt.col, t: nt.t };
    s.color = isWildCol(nt.col) ? (SIDE_COLS[s.side].includes(a.flipColor) ? a.flipColor : SIDE_COLS[s.side][0]) : nt.col;
    s.last.flip = s.side;
    nextI = step(s, me);
  }
  const dv = drawVal(t);
  if (dv) {
    if (s.mode === 'classic' || s.mode === 'nomercy') { s.pending += dv; s.pmin = dv; }
    else { // Flip and Liar's: the next player draws straight away and loses their turn
      const vi = step(s, me);
      const got = drawCards(s, s.players[vi], dv, rng);
      s.last.hit = { u: s.players[vi], n: got.length };
      nextI = step(s, vi);
    }
  }
  if (t === 'WC') { s.roulette = step(s, me); nextI = s.roulette; }
  if (col === 'X' && t === 'C') { // Wild Draw Colour: draw until the chosen colour turns up
    const vi = step(s, me);
    const victim = s.players[vi];
    let k = 0;
    for (let guard = 0; guard < 200; guard++) {
      const c = drawCards(s, victim, 1, rng)[0];
      if (!c) break;
      k++;
      if (face(s, c).col === s.color) break;
    }
    s.last.hit = { u: victim, n: k, color: s.color };
    nextI = step(s, vi);
  }
  endTurn(s, nextI);
}

// Liar's UNO: settle an open claim (accepted, or challenged and true).
function resolveClaim(s, rng) {
  const c = s.claim;
  s.claim = null;
  const me = s.players.indexOf(c.u);
  s.down[c.card] = { col: c.claim.col, t: c.claim.t };
  applyEffect(s, me, c.claim, c.a, rng);
}
function finishWlc(s, rng) {
  const w = s.wlc;
  s.wlc = null;
  const stay = Object.entries(w.placed).filter(([u]) => !w.back[u]).map(([, c]) => c);
  s.discard.splice(s.discard.length - 1, 0, ...stay);
  const outNow = active(s).filter((u) => s.hands[u].length === 0);
  s.last = { t: 'wlcdone', u: w.by, kept: stay.length, out: outNow };
  if (outNow.length) { s.finished = outNow[0]; s.winners = outNow; return; }
  for (const u of active(s)) { if (s.hands[u].length === 1 && !s.uno[u]) s.vulnerable = u; }
  endTurn(s, step(s, s.players.indexOf(w.by)));
}

export function move(s0, uid, a, { rng = Math.random, now = Date.now() } = {}) {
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
  // ── Liar's UNO: answering a face-down claim ──
  if (s.claim) {
    const c = s.claim;
    if (a.type === 'challenge') {
      if (uid === c.u) fail('You can’t challenge yourself.');
      const real = face(s, c.card);
      s.ev++;
      if (sameId(real, c.claim)) {
        const got = drawCards(s, uid, 1, rng);
        s.last = { t: 'challenge', by: uid, u: c.u, truth: true, card: c.card, n: got.length };
        resolveClaim(s, rng);
      } else {
        s.discard.splice(s.discard.lastIndexOf(c.card), 1);
        s.hands[c.u].push(c.card);
        drawCards(s, c.u, 1, rng);
        s.topId = c.prevTop; s.color = c.prevColor;
        s.claim = null;
        s.last = { t: 'challenge', by: uid, u: c.u, truth: false, card: c.card };
        endTurn(s, step(s, s.players.indexOf(c.u)));
      }
      return s;
    }
    if (a.type === 'accept') {
      if (uid === c.u) fail('Waiting for the others.');
      c.passes[uid] = true;
      const others = active(s).filter((u) => u !== c.u);
      const nextU = s.players[step(s, s.players.indexOf(c.u))];
      if (others.every((u) => c.passes[u]) || (uid === nextU && now - c.at >= 4000) || now - c.at >= 15000) {
        s.last = { t: 'believed', u: c.u, claim: c.claim };
        resolveClaim(s, rng);
      }
      s.ev++;
      return s;
    }
    fail('Challenge the face-down card or let it stand first.');
  }
  // ── Liar's UNO: Wild Liar's Challenge ──
  if (s.wlc) {
    const w = s.wlc;
    if (a.type === 'place') {
      if (w.stage !== 'place' || uid === w.by) fail('Not now.');
      if (w.placed[uid]) fail('You already placed a card.');
      const hand = s.hands[uid];
      if (!hand.includes(a.card)) fail('You don’t have that card.');
      hand.splice(hand.indexOf(a.card), 1);
      w.placed[uid] = a.card;
      if (active(s).filter((u) => u !== w.by).every((u) => w.placed[u])) w.stage = 'pick';
      s.last = { t: 'placed', u: uid }; s.ev++;
      return s;
    }
    if (uid !== w.by) fail('Waiting for the challenge.');
    if (a.type === 'reveal') {
      if (w.stage !== 'pick' || !w.placed[a.u] || w.seen[a.u]) fail('Pick someone who hasn’t been revealed.');
      w.seen[a.u] = true;
      const fc = face(s, w.placed[a.u]);
      const truth = fc.col === w.color;
      s.last = { t: 'reveal', u: a.u, truth, card: w.placed[a.u] };
      s.ev++;
      if (truth) { finishWlc(s, rng); return s; }
      w.back[a.u] = true;
      s.hands[a.u].push(w.placed[a.u]);
      drawCards(s, a.u, 1, rng);
      if (Object.keys(w.placed).every((u) => w.seen[u])) finishWlc(s, rng);
      return s;
    }
    if (a.type === 'wlcdone') {
      if (w.stage !== 'pick') fail('Wait for everyone to place a card.');
      s.ev++;
      finishWlc(s, rng);
      return s;
    }
    fail('Finish the Wild Liar’s Challenge first.');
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
      if (face(s, c).col === a.color) break;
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
        if (canPlay(s, c, s.hands[uid])) { s.forced = c; break; }
      }
      s.last = { t: 'draw', u: uid, n: got.length }; s.ev++;
      if (mercy(s, uid) || !s.forced) endTurn(s, step(s, me));
      return s;
    }
    const c = drawCards(s, uid, 1, rng)[0];
    s.last = { t: 'draw', u: uid, n: c ? 1 : 0, c: s.mode === 'flip' ? c : undefined }; s.ev++;
    if (c && (isLiar(s, c) || canPlay(s, c, s.hands[uid]))) s.drew = c;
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
  const fc = face(s, c);
  // Liar's card: face down, with a claim
  if (isLiar(s, c)) {
    const cl = a.claim;
    if (!cl || !claimOptions(s).some((o) => sameId(o, cl))) fail('Claim a card that could go on the pile.');
    if (cl.col === 'W' && !COLNAME[a.color]) fail('Pick a colour.');
    if (cl.t === '7' && hand.length > 1 && (!a.target || a.target === uid || !s.players.includes(a.target) || s.out[a.target])) fail('Pick who to swap hands with.');
    hand.splice(hand.indexOf(c), 1);
    s.discard.push(c);
    s.claim = { u: uid, card: c, claim: { col: cl.col, t: cl.t }, a: { target: a.target, color: a.color }, at: now, prevTop: s.topId, prevColor: s.color, passes: {} };
    s.topId = { col: cl.col, t: cl.t };
    s.color = cl.col === 'W' ? a.color : cl.col;
    s.drew = null; s.forced = null;
    if (hand.length === 1 && !s.uno[uid]) s.vulnerable = uid;
    s.last = { t: 'claim', u: uid, claim: { col: cl.col, t: cl.t }, color: s.color }; s.ev++;
    return s;
  }
  if (!canPlay(s, c, hand)) {
    if (s.mode === 'flip' && ((fc.col === 'W' && fc.t === 'W2') || (fc.col === 'X' && fc.t === 'C'))) fail('Only when you have no card of the current colour.');
    fail(s.pending ? `Stack a draw card of +${s.pmin} or more, or take ${s.pending}.` : 'That card doesn’t match.');
  }
  if (isWildCol(fc.col) && !colors(s).includes(a.color)) fail('Pick a colour.');
  if (s.mode === 'nomercy' && fc.t === '7' && hand.length > 1) {
    if (!a.target || a.target === uid || !s.players.includes(a.target) || s.out[a.target]) fail('Pick who to swap hands with.');
  }
  if (s.mode === 'liars' && fc.t === '7' && hand.length > 1) {
    if (!a.target || a.target === uid || !s.players.includes(a.target) || s.out[a.target]) fail('Pick who to swap hands with.');
  }
  hand.splice(hand.indexOf(c), 1);
  s.discard.push(c);
  s.color = isWildCol(fc.col) ? a.color : fc.col;
  s.topId = { col: fc.col, t: fc.t };
  s.drew = null; s.forced = null;
  s.last = { t: 'play', u: uid, c, color: s.color, side: s.side }; s.ev++;
  if (s.mode === 'liars' && fc.col === 'W' && fc.t === 'WL') {
    if (hand.length === 0) { s.finished = uid; s.winners = [uid]; return s; }
    if (hand.length === 1 && !s.uno[uid]) s.vulnerable = uid;
    if (active(s).length < 2) { endTurn(s, step(s, me)); return s; }
    s.wlc = { by: uid, color: a.color, placed: {}, seen: {}, back: {}, stage: 'place' };
    s.last.wlc = true;
    return s;
  }
  applyEffect(s, me, fc, a, rng);
  return s;
}

export function result(s) {
  if (!s.finished) return null;
  const w = s.winners || [s.finished];
  const left = Object.fromEntries(s.players.filter((u) => !w.includes(u)).map((u) => [u, s.out[u] ? 'out' : s.hands[u].length]));
  const sub = { nomercy: 'Survived No Mercy', flip: 'UNO Flip!', liars: 'Best liar at the table' }[s.mode] || 'First to empty their hand';
  return { winners: w, sub, scores: { ...Object.fromEntries(w.map((u) => [u, 0])), ...left }, low: true, emoji: s.mode === 'liars' ? '🤥' : s.mode === 'flip' ? '🔄' : '🌈' };
}
export function toAct(s) {
  if (s.finished) return [];
  if (s.claim) return active(s).filter((u) => u !== s.claim.u && !s.claim.passes[u]);
  if (s.wlc) return s.wlc.stage === 'place' ? active(s).filter((u) => u !== s.wlc.by && !s.wlc.placed[u]) : [s.wlc.by];
  return s.roulette != null ? [s.players[s.roulette]] : [s.players[s.turn]];
}
export function removePlayer(s0, uid) {
  const s = JSON.parse(JSON.stringify(s0));
  if (s.finished || s.out[uid]) return s;
  const wasTurn = s.players[s.turn] === uid;
  if (s.claim && s.claim.u === uid) s.claim = null;
  if (s.wlc) { if (s.wlc.placed[uid]) { s.hands[uid].push(s.wlc.placed[uid]); delete s.wlc.placed[uid]; } }
  s.out[uid] = true;
  s.discard.unshift(...s.hands[uid]); s.hands[uid] = [];
  const left = active(s);
  if (left.length === 1) { s.finished = left[0]; s.winners = [left[0]]; }
  else if (s.wlc && s.wlc.by === uid) { s.wlc = null; endTurn(s, step(s, s.turn)); }
  else if (s.wlc && s.wlc.stage === 'place' && active(s).filter((u) => u !== s.wlc.by).every((u) => s.wlc.placed[u])) s.wlc.stage = 'pick';
  else if (wasTurn || (s.roulette != null && s.players[s.roulette] === uid)) { s.roulette = null; s.pending = 0; endTurn(s, step(s, s.turn)); }
  s.ev++;
  return s;
}

// ───────── art (original designs) ─────────
const WHEEL = { L: ['R', 'Y', 'G', 'B'], D: ['P', 'T', 'O', 'V'] };
const ICON = {
  S: (c) => `<circle cx="0" cy="0" r="36" fill="none" stroke="${c}" stroke-width="13"/><path d="M-25 25 25 -25" stroke="${c}" stroke-width="13" stroke-linecap="round"/>`,
  E: (c) => `<circle cx="-14" cy="0" r="27" fill="none" stroke="${c}" stroke-width="9"/><circle cx="14" cy="0" r="27" fill="none" stroke="${c}" stroke-width="9"/><path d="M-38 24 38 -24" stroke="${c}" stroke-width="10" stroke-linecap="round"/>`,
  R: (c) => `<path d="M-30 -8a30 30 0 0 1 50-20l-10 2 22 14-2-26-6 8a42 42 0 0 0-68 22z" fill="${c}"/><path d="M30 8a30 30 0 0 1-50 20l10-2-22-14 2 26 6-8a42 42 0 0 0 68-22z" fill="${c}"/>`,
  X: (c) => `<rect x="-34" y="-30" width="34" height="48" rx="6" fill="${c}" transform="rotate(-14)"/><rect x="-14" y="-28" width="34" height="48" rx="6" fill="${c}" opacity=".75"/><rect x="6" y="-26" width="34" height="48" rx="6" fill="${c}" opacity=".5" transform="rotate(12)"/><text y="44" text-anchor="middle" font-family="Arial Black,Arial" font-weight="900" font-size="22" fill="${c}">ALL</text>`,
  F: (c, dark) => `<rect x="-30" y="-40" width="38" height="56" rx="7" fill="${dark ? '#fff' : c}" stroke="${dark ? c : '#fff'}" stroke-width="4" transform="rotate(-14)"/><rect x="-6" y="-22" width="38" height="56" rx="7" fill="${dark ? c : '#1d1d22'}" stroke="${dark ? '#fff' : c}" stroke-width="4" transform="rotate(12)"/>
<path d="M-42 26q-6 30 26 34" stroke="${c}" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M-20 52l6 10 4-14z" fill="${c}"/><path d="M42-26q6-30-26-34" stroke="${c}" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M20-52l-6-10-4 14z" fill="${c}"/>`,
  C: () => `${WHEEL.L.map((k, i) => `<path d="M0 0L${44 * Math.cos(i * Math.PI / 2)} ${44 * Math.sin(i * Math.PI / 2)}A44 44 0 0 1 ${44 * Math.cos((i + 1) * Math.PI / 2)} ${44 * Math.sin((i + 1) * Math.PI / 2)}z" fill="${COL[k]}" stroke="#fff" stroke-width="3"/>`).join('')}<circle r="10" fill="#fff"/><path d="M0 -56l9 14h-18z" fill="#fff"/>`,
  W: (side = 'L') => `${WHEEL[side].map((k, i) => `<path d="M0 0L${46 * Math.cos(i * Math.PI / 2 - Math.PI / 4)} ${46 * Math.sin(i * Math.PI / 2 - Math.PI / 4)}A46 46 0 0 1 ${46 * Math.cos(i * Math.PI / 2 + Math.PI / 4)} ${46 * Math.sin(i * Math.PI / 2 + Math.PI / 4)}z" fill="${COL[k]}"/>`).join('')}`,
};
const LABEL = { S: '⊘', E: '⊘⊘', R: '⇄', X: 'ALL', WC: '?', W: '★', F: '↻', WL: '?!', C: '+?' };

const tint = (hex, t) => { const n = parseInt(hex.slice(1), 16); const m = (x) => Math.round(x + (255 - x) * t); return `rgb(${m((n >> 16) & 255)},${m((n >> 8) & 255)},${m(n & 255)})`; };
export function unoSVG(code) {
  const { col, t, liar } = parseFace(code.split('.')[0]);
  const dark = 'PTOVX'.includes(col);
  const bg = COL[col];
  const wild = isWildCol(col);
  const ink = wild ? '#1d1d22' : bg;
  const num = /^\d$/.test(t);
  const dv = drawVal(t);
  const side = dark ? 'D' : 'L';
  let center;
  const lit = dark ? tint(bg, 0.35) : ink;
  if (num) center = `<text y="40" text-anchor="middle" font-family="Fredoka,Arial Black,Arial" font-weight="700" font-size="118" fill="${lit}" stroke="${dark ? '#1d1d22' : '#fff'}" stroke-width="2">${t}</text>${t === '6' || t === '9' ? `<rect x="-26" y="52" width="52" height="8" rx="4" fill="${lit}"/>` : ''}`;
  else if (dv) center = `${t === 'WR4' ? `<g transform="translate(0 -26) scale(.55)">${ICON.R(ink === '#1d1d22' ? '#555' : ink)}</g>` : `<rect x="-30" y="-46" width="40" height="58" rx="7" fill="${wild ? '#fff' : ink}" opacity=".25" transform="rotate(-12)"/><rect x="-12" y="-40" width="40" height="58" rx="7" fill="${wild ? '#fff' : ink}" opacity=".45" transform="rotate(10)"/>`}
<text y="${t === 'WR4' ? 46 : 28}" text-anchor="middle" font-family="Fredoka,Arial Black,Arial" font-weight="700" font-size="${dv >= 10 ? 62 : 72}" fill="${wild || dark ? '#fff' : ink}" stroke="${wild || dark ? '#1d1d22' : '#fff'}" stroke-width="3" paint-order="stroke">+${dv}</text>`;
  else if (wild && t === 'W') center = ICON.W(side);
  else if (wild && t === 'WC') center = ICON.C();
  else if (wild && t === 'C') center = `${ICON.W('D')}<circle r="22" fill="#1d1d22"/><text y="10" text-anchor="middle" font-family="Fredoka,Arial Black,Arial" font-weight="700" font-size="30" fill="#fff">+?</text>`;
  else if (wild && t === 'WL') center = `${ICON.W('L')}<circle r="24" fill="#1d1d22"/><text y="11" text-anchor="middle" font-family="Fredoka,Arial Black,Arial" font-weight="700" font-size="28" fill="#fff">?!</text>`;
  else center = (ICON[t] || ICON.S)(lit, dark);
  let disc;
  if (wild && (dv || t === 'W' || t === 'WC' || t === 'C' || t === 'WL')) disc = dv ? `<circle r="74" fill="#1d1d22"/>${WHEEL[side].map((k, i) => `<path d="M0 0L${74 * Math.cos(i * Math.PI / 2)} ${74 * Math.sin(i * Math.PI / 2)}A74 74 0 0 1 ${74 * Math.cos((i + 1) * Math.PI / 2)} ${74 * Math.sin((i + 1) * Math.PI / 2)}z" fill="${COL[k]}" opacity=".9"/>`).join('')}<circle r="58" fill="#1d1d22"/>` : `<circle r="74" fill="${dark ? '#1d1d22' : '#fff'}"/>`;
  else disc = dark ? `<circle r="74" fill="#1d1d22"/><circle r="74" fill="none" stroke="rgba(255,255,255,.15)" stroke-width="6"/>` : '<circle r="74" fill="#fff"/><circle r="74" fill="none" stroke="rgba(0,0,0,.08)" stroke-width="6"/>';
  const corner = num ? t : dv ? `+${dv}` : wild ? LABEL[t] || '★' : LABEL[t] || t;
  const small = corner.length > 2 || (corner.length === 2 && !/^\+\d/.test(corner));
  const cs = `<text x="${small ? 36 : 30}" y="${small ? 44 : 52}" text-anchor="middle" font-family="Fredoka,Arial Black,Arial" font-weight="700" font-size="${small ? 22 : 38}" fill="#fff" stroke="rgba(0,0,0,.35)" stroke-width="2" paint-order="stroke">${corner}</text>`;
  // Liar's cards carry a white circle in the corners.
  const lm = liar ? [[34, 316], [216, 34]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="13" fill="#fff" stroke="rgba(0,0,0,.35)" stroke-width="2"/><circle cx="${x}" cy="${y}" r="5" fill="${wild ? '#1d1d22' : bg}"/>`).join('') : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 350"><defs>
<pattern id="st" width="18" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="18" height="18" fill="${bg}"/><rect width="9" height="18" fill="rgba(255,255,255,.07)"/></pattern>
<radialGradient id="gl" cx=".3" cy=".25" r=".9"><stop offset="0" stop-color="rgba(255,255,255,.35)"/><stop offset=".6" stop-color="rgba(255,255,255,0)"/></radialGradient></defs>
<rect x="2" y="2" width="246" height="346" rx="22" fill="${dark ? '#17171c' : '#fff'}" stroke="${dark ? '#000' : '#d9d9d9'}" stroke-width="3"/>
<rect x="14" y="14" width="222" height="322" rx="16" fill="url(#st)"/><rect x="14" y="14" width="222" height="322" rx="16" fill="url(#gl)"/>
<g transform="translate(125 175)">${disc}${center}</g>
${cs}<g transform="rotate(180 125 175)">${cs}</g>${liar ? `<g>${lm}</g>` : ''}</svg>`;
}
export function unoBack() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 350"><rect x="2" y="2" width="246" height="346" rx="22" fill="#fff" stroke="#d9d9d9" stroke-width="3"/>
<defs><clipPath id="in"><rect x="30" y="30" width="190" height="290" rx="12"/></clipPath></defs>
<rect x="14" y="14" width="222" height="322" rx="16" fill="#17171c"/>
<g clip-path="url(#in)"><g transform="translate(125 175) rotate(-30)">${['R', 'Y', 'G', 'B'].map((k, i) => `<rect x="-160" y="${-52 + i * 26}" width="320" height="26" fill="${COL[k]}"/>`).join('')}</g></g>
<circle cx="125" cy="175" r="44" fill="#17171c" stroke="#fff" stroke-width="6"/>
<path d="M125 147l8 18 20 2-15 13 5 20-18-10-18 10 5-20-15-13 20-2z" fill="#fff"/></svg>`;
}
const faceURL = (k) => svgURL('uno2:' + k, () => unoSVG(k));
const backURL = () => svgURL('uno:back', unoBack);
const imgCard = (k, { cls = '', click, dim, sel, data, down } = {}) => h(click ? 'button' : 'div', { class: `pcard uno ${cls} ${dim ? 'dim' : ''} ${sel ? 'sel' : ''} ${down ? 'down' : ''}`, onclick: click || null, ...(data || {}) }, h('img', { src: faceURL(k), alt: '', draggable: 'false' }));
const back = (cls = '') => h('div', { class: 'pcard uno back ' + cls }, h('img', { src: backURL(), alt: '', draggable: 'false' }));
function fanOf(n, faceFn) {
  const shown = Math.min(n, 12), spread = Math.min(70, 8 + shown * 5);
  const fan = h('div', { class: 'fan' });
  for (let i = 0; i < shown; i++) { const t = shown === 1 ? 0 : i / (shown - 1) - 0.5; const c = faceFn ? imgCard(faceFn(i)) : back(); c.style.transform = `translateX(${t * spread * 0.9}px) rotate(${t * spread * 0.6}deg)`; fan.appendChild(c); }
  if (n >= 6) fan.appendChild(h('span', { class: 'fan-n' + (n >= 20 ? ' danger' : '') }, n));
  return fan;
}

injectCSS('uno', `
.uno-center { display: flex; align-items: center; gap: 22px; position: relative; }
.uno-pile { position: relative; width: 76px; height: 106px; }
.uno-pile .pcard { position: absolute; left: 0; top: 0; --cw: 76px; }
.uno-pile .pcard.down::after { content: '🤫'; position: absolute; right: -8px; top: -10px; font-size: 20px; background: #fff; border-radius: 50%; width: 28px; height: 28px; display: grid; place-items: center; box-shadow: 0 2px 4px rgba(0,0,0,.35); }
.uno-pile .pcard.down img { filter: brightness(.82) saturate(.75); }
.uno-pile .claim-tag { position: absolute; left: 50%; bottom: -26px; transform: translateX(-50%); white-space: nowrap; background: #fff; color: #222; font: 700 12px var(--head); border-radius: 99px; padding: 2px 9px; box-shadow: 0 2px 6px rgba(0,0,0,.35); z-index: 6; }
.uno-draw { border: 0; background: none; padding: 0; position: relative; width: 70px; height: 98px; }
.uno-draw .pcard { position: absolute; left: 0; top: 0; --cw: 70px; }
.uno-ring { position: absolute; inset: -18px; border-radius: 50%; border: 6px solid var(--uc); box-shadow: 0 0 22px var(--uc); opacity: .9; animation: ring 2.4s linear infinite; pointer-events: none; }
.uno-ring::after { content: '➤'; position: absolute; top: -16px; left: 50%; color: var(--uc); font-size: 22px; transform: translateX(-50%) scaleX(var(--dir)); text-shadow: 0 1px 2px rgba(0,0,0,.4); }
@keyframes ring { to { transform: rotate(calc(var(--dir) * 360deg)); } }
.pending { position: absolute; right: -26px; top: -18px; background: var(--red); color: #fff; font: 700 22px var(--head); border-radius: 14px; padding: 2px 10px; box-shadow: 0 3px 0 rgba(0,0,0,.25); animation: pulseK .8s infinite; z-index: 5; }
.side-chip { position: absolute; left: 10px; top: 10px; z-index: 5; background: rgba(255,255,255,.92); color: #222; font: 700 12px var(--head); border-radius: 99px; padding: 4px 10px; box-shadow: 0 2px 6px rgba(0,0,0,.3); }
.side-chip.dark { background: #17171c; color: #fff; }
.felt.dark-side { background: radial-gradient(ellipse at 50% 40%, #3b2f5c, #15111f 75%); }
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
.claim-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(58px, 1fr)); gap: 8px; }
.claim-grid button { border: 0; background: none; padding: 0; position: relative; }
.claim-grid .pcard { --cw: 58px; }
.claim-grid .truth::after { content: '✓ true'; position: absolute; left: 50%; bottom: -6px; transform: translateX(-50%); background: var(--green); color: #fff; font: 700 10px var(--head); border-radius: 99px; padding: 1px 6px; white-space: nowrap; }
.wlc-row { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
.claim-timer { font: 700 12px var(--body); color: #fff; opacity: .85; }
.uno-center + .center-hint { margin-top: 26px; background: rgba(0,0,0,.28); border-radius: 12px; padding: 3px 10px; max-width: 240px; }
`);

// ───────── view ─────────
export function view() {
  const stage = new Stage();
  let root, ctx, prev = null, T, sel = null, timer = null;
  const nm = (u) => (u === ctx.me ? 'You' : ctx.name(u));

  async function pickColor(s, title = 'Choose a colour', side = null) {
    const cols = side ? SIDE_COLS[side] : colors(s);
    return new Promise((res) => {
      let done = false;
      const sh = sheet({
        title,
        body: h('div', { class: 'color-pick' }, cols.split('').map((k) => h('button', { style: { background: COL[k] }, onclick: () => { done = true; sh.close(); res(k); } }, COLNAME[k]))),
        onClose: () => { if (!done) res(null); },
      });
    });
  }
  async function pickTarget(s, title) {
    const opts = s.players.filter((u) => u !== ctx.me && !s.out[u]).map((u) => ({ label: ctx.name(u), sub: `${s.hands[u].length} cards`, value: u, icon: avatarEl(ctx.av(u), { size: 34 }) }));
    return choose(title, opts);
  }
  // Liar's card: pick what to claim it is.
  function pickClaim(s, c) {
    const real = face(s, c);
    const opts = claimOptions(s);
    return new Promise((res) => {
      let done = false;
      const sh = sheet({
        title: 'Play face down — say it’s…',
        body: h('div', { class: 'stack' },
          h('p', { class: 'muted small' }, `Your card is really ${faceName(real)}. Anyone can call you a liar before the next player goes.`),
          h('div', { class: 'claim-grid' }, opts.map((o) => h('button', { class: sameId(real, o) ? 'truth' : '', title: faceName(o), onclick: () => { done = true; sh.close(); res(o); } }, imgCard(o.col + o.t))))),
        onClose: () => { if (!done) res(null); },
      });
    });
  }

  async function play(s, c) {
    const fc = face(s, c);
    const a = { type: 'play', card: c };
    if (isLiar(s, c)) {
      const cl = await pickClaim(s, c);
      if (!cl) return;
      a.claim = cl;
      if (cl.col === 'W') { a.color = await pickColor(s); if (!a.color) return; }
      if (cl.t === '7' && s.hands[ctx.me].length > 1) { a.target = await pickTarget(s, 'Swap hands with…'); if (!a.target) return; }
    } else {
      if (isWildCol(fc.col)) { a.color = await pickColor(s); if (!a.color) return; }
      if ((s.mode === 'nomercy' || s.mode === 'liars') && fc.t === '7' && s.hands[ctx.me].length > 1) { a.target = await pickTarget(s, 'Swap hands with…'); if (!a.target) return; }
      if (s.mode === 'flip' && fc.t === 'F') {
        // The pile's bottom card becomes the top after the flip; if that's a wild, pick its colour now.
        const nb = s.discard[0], newSide = s.side === 'L' ? 'D' : 'L';
        const nf = parseFace(nb.split('.')[0].split('~')[newSide === 'D' ? 1 : 0]);
        if (isWildCol(nf.col)) { a.flipColor = await pickColor(s, 'The flipped pile shows a wild: pick its colour', newSide); if (!a.flipColor) return; }
      }
    }
    sel = null;
    sfx.play('card');
    ctx.move(a);
  }

  function draw(s) {
    const me = ctx.me;
    T = buildTable(root, { order: s.players, me, players: ctx.players, dir: 1 });
    const flip = s.mode === 'flip';
    T.felt.classList.toggle('dark-side', flip && s.side === 'D');
    if (flip) T.felt.appendChild(h('div', { class: 'side-chip' + (s.side === 'D' ? ' dark' : '') }, s.side === 'D' ? '🌙 Dark side' : '☀️ Light side'));
    const turnU = s.finished ? null : s.roulette != null ? s.players[s.roulette] : s.players[s.turn];
    for (const u of s.players) {
      if (u === me) continue;
      const seat = T.seats[u];
      const waitingOn = (s.claim && s.claim.u !== u && !s.claim.passes[u]) || (s.wlc && s.wlc.stage === 'place' && u !== s.wlc.by && !s.wlc.placed[u]);
      fillSeat(seat, { turn: (!s.claim && !s.wlc && u === turnU) || (s.wlc && s.wlc.stage === 'pick' && u === s.wlc.by), info: s.out[u] ? 'knocked out' : s.uno[u] && s.hands[u].length <= 2 ? 'UNO!' : waitingOn ? 'deciding…' : null,
        badges: s.vulnerable === u ? [{ t: '1 card!', cls: 'red' }] : s.wlc?.placed[u] ? [{ t: 'placed', cls: 'dark' }] : [] });
      seat.classList.toggle('out', !!s.out[u]);
      // UNO Flip: the backs of their cards are the other side's faces.
      const hu = s.hands[u] || [];
      seat.querySelector('.seat-hand').replaceChildren(fanOf(hu.length, flip ? (i) => otherStr(s, hu[i]) : null));
    }
    // centre
    const pileCards = s.discard.slice(-4);
    const pile = h('div', { class: 'uno-pile' }, pileCards.map((c, i, arr) => {
      const dn = s.down[c] || (s.claim && s.claim.card === c ? s.claim.claim : null);
      const el = imgCard(dn ? dn.col + dn.t : faceStr(s, c), { down: !!dn });
      const r = ((c.split('.')[1] * 37) % 30) - 15;
      el.style.transform = `rotate(${i === arr.length - 1 ? r / 3 : r}deg)`;
      return el;
    }), h('div', { class: 'uno-ring', style: { '--uc': COL[s.color] || '#888', '--dir': s.dir } }),
    s.pending ? h('div', { class: 'pending' }, '+' + s.pending) : null,
    s.claim ? h('div', { class: 'claim-tag' }, `“${faceName(s.claim.claim)}”`) : null);
    const myTurn = ctx.playing && turnU === me && !s.finished && !s.claim && !s.wlc;
    const topDraw = s.draw[s.draw.length - 1];
    const drawBtn = h('button', { class: 'uno-draw', title: 'Draw', disabled: !myTurn || !!s.forced || !!s.drew || s.roulette != null, onclick: () => { sfx.play('card'); ctx.move({ type: 'draw' }); } },
      [0, 1, 2, 3].map((i) => { const b = flip && topDraw ? imgCard(otherStr(s, topDraw)) : back(); b.style.transform = `translate(${-i * 2}px, ${-i * 2}px)`; return b; }));
    let hint;
    if (s.finished) hint = '';
    else if (s.claim) hint = `${nm(s.claim.u)} played a card face down`;
    else if (s.wlc) hint = s.wlc.stage === 'place' ? `Wild Liar’s Challenge: everyone places a ${COLNAME[s.wlc.color]} card face down` : `${nm(s.wlc.by)} is choosing who to reveal…`;
    else if (s.roulette != null) hint = `${nm(s.players[s.roulette])}: pick a colour for the roulette!`;
    else hint = `${COLNAME[s.color] || ''} · ${nm(turnU)}${turnU === me ? 'r turn' : '’s turn'}`;
    T.center.replaceChildren(h('div', { class: 'uno-center' }, drawBtn, pile), h('div', { class: 'hint center-hint' }, hint));
    // my hand
    const order = flip ? (s.side === 'D' ? 'PTOVX' : 'RYGBW') : 'RYGBW';
    const hand = (s.hands[me] || []).slice().sort((a, b) => { const fa = face(s, a), fb = face(s, b); return order.indexOf(fa.col) - order.indexOf(fb.col) || fa.t.localeCompare(fb.t, undefined, { numeric: true }) || (fa.liar ? 1 : 0) - (fb.liar ? 1 : 0); });
    const can = myTurn && s.roulette == null ? hand.filter((c) => (isLiar(s, c) || canPlay(s, c, s.hands[me])) && (!s.drew || c === s.drew)) : [];
    if (sel && !hand.includes(sel)) sel = null;
    const placing = s.wlc && s.wlc.stage === 'place' && ctx.playing && me !== s.wlc.by && !s.wlc.placed[me] && !s.out[me];
    const cw = Math.min(78, Math.max(52, (innerWidth - 40) / 6.5));
    const row = h('div', { class: 'hand-row' });
    const n = hand.length, W = Math.min(innerWidth - 20, 860);
    const stp = n > 1 ? Math.max(12, Math.min(cw * 0.8, (W - cw) / (n - 1))) : 0;
    row.style.width = cw + stp * Math.max(0, n - 1) + 'px';
    row.style.setProperty('--cw', cw + 'px');
    row.style.height = cw * 1.4 + 'px';
    hand.forEach((c, i) => {
      const el = imgCard(faceStr(s, c), {
        cls: can.includes(c) || placing ? 'playable' : '', dim: (myTurn && !can.includes(c)), sel: sel === c, data: { 'data-c': c },
        click: () => {
          if (placing) {
            const truth = face(s, c).col === s.wlc.color;
            if (sel === c) { sel = null; sfx.play('card'); ctx.move({ type: 'place', card: c }); } else { sel = c; draw(s); ctx.toast(truth ? 'Tap again to place it (true)' : 'Tap again to place it (a bluff!)'); }
            return;
          }
          if (!myTurn) { ctx.toast(s.claim ? 'Answer the face-down card first' : 'Wait for your turn'); return; }
          if (!can.includes(c)) {
            sfx.play('error');
            const fc = face(s, c);
            ctx.toast(s.pending ? `Stack +${s.pmin} or more, or take ${s.pending}` : flip && ((fc.col === 'W' && fc.t === 'W2') || (fc.col === 'X' && fc.t === 'C')) ? 'Only when you have no card of the current colour' : 'That card doesn’t match');
            return;
          }
          if (sel === c) play(s, c); else { sel = c; draw(s); }
        },
      });
      el.style.left = i * stp + 'px'; el.style.zIndex = i + 1; el.style.position = 'absolute'; el.style.bottom = '0';
      row.appendChild(el);
    });
    T.hand.replaceChildren(row);
    T.hand.classList.add('uno-hand');
    T.meInfo.textContent = ctx.playing ? `${hand.length} card${hand.length === 1 ? '' : 's'}${s.out[me] ? ' · knocked out' : ''}` : '';
    T.meBar.classList.toggle('turn-hint', myTurn || placing);
    // actions
    const acts = [];
    if (s.claim && ctx.playing && !s.out[me]) {
      if (s.claim.u === me) acts.push(h('div', { class: 'hint turn-hint' }, 'Face down… will anyone call your bluff?'));
      else if (!s.claim.passes[me]) {
        const nextU = s.players[step(s, s.players.indexOf(s.claim.u))];
        const wait4 = Math.max(0, 4 - Math.floor((ctx.now() - s.claim.at) / 1000));
        acts.push(h('button', { class: 'btn red', onclick: () => { sfx.play('pop'); ctx.move({ type: 'challenge' }, { quiet: true }); } }, '🤥 Liar!'),
          h('button', { class: 'btn ghost', onclick: () => ctx.move({ type: 'accept' }) }, nextU === me ? (wait4 ? `Believe it (${wait4})` : '✓ Believe & play on') : '✓ Believe it'));
      } else acts.push(h('div', { class: 'hint' }, 'You believed it. Waiting for the others…'));
    } else if (s.wlc && ctx.playing) {
      if (s.wlc.stage === 'place') acts.push(h('div', { class: 'hint turn-hint' }, placing ? `Tap a card to place face down as ${COLNAME[s.wlc.color]} (tap twice)` : me === s.wlc.by ? 'Waiting for everyone to place a card…' : 'Card placed. Waiting…'));
      else if (me === s.wlc.by) {
        acts.push(h('div', { class: 'hint turn-hint' }, 'Who do you think is lying?'), h('div', { class: 'wlc-row' },
          Object.keys(s.wlc.placed).filter((u) => !s.wlc.seen[u]).map((u) => h('button', { class: 'btn small red', onclick: () => ctx.move({ type: 'reveal', u }) }, avatarEl(ctx.av(u), { size: 22 }), ` Reveal ${ctx.name(u)}`)),
          h('button', { class: 'btn small ghost', onclick: () => ctx.move({ type: 'wlcdone' }) }, 'Done')));
      }
    } else if (s.roulette != null && s.players[s.roulette] === me) {
      acts.push(h('div', { class: 'color-pick', style: { width: 'min(360px, 92vw)', gridTemplateColumns: 'repeat(4, 1fr)' } },
        'RYGB'.split('').map((k) => h('button', { style: { background: COL[k], height: '56px' }, onclick: () => ctx.move({ type: 'roulette', color: k }) }, COLNAME[k]))));
    } else if (myTurn) {
      if (s.pending) acts.push(h('button', { class: 'btn red', onclick: () => ctx.move({ type: 'draw' }) }, `Take +${s.pending}`));
      else if (s.drew) acts.push(h('button', { class: 'btn ghost', onclick: () => ctx.move({ type: 'pass' }) }, 'Keep it & pass'));
      else if (s.forced) acts.push(h('div', { class: 'hint turn-hint' }, 'You drew a playable card — play it!'));
      else if (!can.length) acts.push(h('button', { class: 'btn blue', onclick: () => ctx.move({ type: 'draw' }) }, s.mode === 'nomercy' ? 'Draw until you can play' : 'Draw a card'));
      else acts.push(h('div', { class: 'hint turn-hint' }, sel ? (isLiar(s, sel) ? 'Tap again to play it face down' : 'Tap again to play') : s.mode === 'liars' ? 'Your turn · cards with white corners can be played face down' : 'Your turn'));
    }
    if (ctx.playing && !s.out[me] && hand.length <= 2 && hand.length > 0 && !s.uno[me]) acts.push(h('button', { class: 'btn uno-btn', onclick: () => { sfx.play('pop'); ctx.move({ type: 'uno' }); } }, 'UNO!'));
    if (ctx.playing && s.vulnerable && s.vulnerable !== me) acts.push(h('button', { class: 'btn yellow catch-btn', onclick: () => ctx.move({ type: 'catch' }, { quiet: true }) }, `Catch ${ctx.name(s.vulnerable)}! (+2)`));
    T.actions.replaceChildren(...acts);
    // Next player's "believe" button unlocks after 4 seconds.
    clearTimeout(timer);
    if (s.claim && !s.claim.passes[me] && s.claim.u !== me) timer = setTimeout(() => { if (prev === s) draw(s); }, 1000);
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
    if (L.t === 'play' || L.t === 'claim') {
      if (L.u !== ctx.me) await flipFrom(pileTop, T.seatOf(L.u), { duration: 360, rotate: 30 });
      else await flipFrom(pileTop, T.hand, { duration: 280 });
      if (L.t === 'claim') { banner(`🤫 “${faceName(L.claim)}”`, 'blue', 1000); return; }
      const t = face({ mode: s.mode, side: L.side || s.side }, L.c).t;
      if (L.flip) { T.felt.animate([{ transform: 'rotateY(0)' }, { transform: 'rotateY(90deg)' }, { transform: 'rotateY(0)' }], { duration: 700, easing: 'ease-in-out' }); banner(L.flip === 'D' ? 'FLIP! 🌙' : 'FLIP! ☀️', L.flip === 'D' ? '' : 'gold', 1100); sfx.play('deal'); }
      else if (L.swap) banner(`${nm(L.u)} ⇄ ${nm(L.swap)}`, 'blue', 1100);
      else if (L.rotate) banner('Pass the hands!', 'blue', 1100);
      else if (L.wlc) banner('Wild Liar’s Challenge!', 'gold', 1200);
      else if (L.hit) banner(`${nm(L.hit.u)} +${L.hit.n}`, '', 1000);
      else if (t === 'S') banner('Skip!', '', 800);
      else if (t === 'E') banner('Skip everyone!', '', 1000);
      else if (t === 'R' || t === 'WR4') banner(t === 'R' ? 'Reverse!' : 'Reverse +4!', 'blue', 900);
      else if (t === 'X') banner(`Discard all!`, 'green', 1000);
      else if (t === 'WC') banner('Colour roulette!', 'gold', 1000);
      else if (drawVal(t)) banner(`+${s.pending || drawVal(t)}`, '', 800);
    } else if (L.t === 'challenge') {
      banner(L.truth ? `It was true! ${nm(L.by)} draws 1` : `Liar! ${nm(L.u)} takes it back +1`, L.truth ? 'green' : 'gold', 1500);
      sfx.play(L.truth ? 'cheer' : 'bad');
    } else if (L.t === 'believed' && L.hit) banner(`${nm(L.hit.u)} +${L.hit.n}`, '', 900);
    else if (L.t === 'reveal') { banner(L.truth ? `${nm(L.u)} told the truth` : `${nm(L.u)} was bluffing! +1`, L.truth ? 'green' : 'gold', 1200); }
    else if (L.t === 'wlcdone') { if (L.out?.length) banner(`${L.out.map(nm).join(' & ')} out!`, 'gold', 1400); }
    else if (L.t === 'draw' && L.n) {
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
    destroy() { stage.reset(); clearTimeout(timer); },
  };
}
