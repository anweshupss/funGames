// Chess: full rules engine + a classic black-and-white board, wooden sounds and a
// crumbling king on checkmate.
import { fail, shuffle } from '../util.js';
import { h, injectCSS, svgURL, sheet, confirmBox, fmtTime } from '../ui.js';
import { avatarEl } from '../avatars.js';
import { sfx, banner } from '../fx.js';

// ───────────────────────── engine ─────────────────────────
// Board: 64 chars, index 0 = a8 … 63 = h1. Uppercase = White, '.' = empty.
const START = 'rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR';
const colorOf = (p) => (p === '.' ? null : p === p.toUpperCase() ? 'w' : 'b');
const other = (c) => (c === 'w' ? 'b' : 'w');
const Rw = (i) => i >> 3, Cl = (i) => i & 7;
export const sqName = (i) => 'abcdefgh'[Cl(i)] + (8 - Rw(i));
const inB = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
const KN = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const KG = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const DG = [[-1, -1], [-1, 1], [1, -1], [1, 1]], OR = [[-1, 0], [1, 0], [0, -1], [0, 1]];

function attacked(b, sq, by) {
  const r = Rw(sq), c = Cl(sq);
  const at = (rr, cc) => (inB(rr, cc) ? b[rr * 8 + cc] : null);
  const up = by === 'w';
  const P = up ? 'P' : 'p', N = up ? 'N' : 'n', K = up ? 'K' : 'k', B = up ? 'B' : 'b', Rk = up ? 'R' : 'r', Q = up ? 'Q' : 'q';
  const pr = up ? r + 1 : r - 1;
  if (at(pr, c - 1) === P || at(pr, c + 1) === P) return true;
  for (const [dr, dc] of KN) if (at(r + dr, c + dc) === N) return true;
  for (const [dr, dc] of KG) if (at(r + dr, c + dc) === K) return true;
  const ray = (dirs, a, q) => dirs.some(([dr, dc]) => {
    let rr = r + dr, cc = c + dc;
    while (inB(rr, cc)) { const p = b[rr * 8 + cc]; if (p !== '.') return p === a || p === q; rr += dr; cc += dc; }
    return false;
  });
  return ray(DG, B, Q) || ray(OR, Rk, Q);
}
const kingSq = (b, col) => b.indexOf(col === 'w' ? 'K' : 'k');
export const inCheck = (st, col = st.turn) => attacked(st.b, kingSq(st.b, col), other(col));

function pseudo(st, col) {
  const b = st.b, out = [];
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (p === '.' || colorOf(p) !== col) continue;
    const r = Rw(i), c = Cl(i), t = p.toLowerCase();
    const free = (j) => b[j] === '.';
    const foe = (j) => b[j] !== '.' && colorOf(b[j]) !== col;
    if (t === 'p') {
      const d = col === 'w' ? -1 : 1, start = col === 'w' ? 6 : 1, last = col === 'w' ? 0 : 7;
      const push = (to, x = {}) => { if (Rw(to) === last) for (const pr of 'qrbn') out.push({ from: i, to, ...x, promo: pr }); else out.push({ from: i, to, ...x }); };
      const r1 = r + d;
      if (inB(r1, c) && free(r1 * 8 + c)) {
        push(r1 * 8 + c);
        if (r === start && free((r + 2 * d) * 8 + c)) out.push({ from: i, to: (r + 2 * d) * 8 + c, dbl: 1 });
      }
      for (const dc of [-1, 1]) {
        if (!inB(r1, c + dc)) continue;
        const to = r1 * 8 + c + dc;
        if (foe(to)) push(to);
        else if (to === st.ep) out.push({ from: i, to, ep: 1 });
      }
    } else if (t === 'n' || t === 'k') {
      for (const [dr, dc] of t === 'n' ? KN : KG) {
        if (!inB(r + dr, c + dc)) continue;
        const to = (r + dr) * 8 + c + dc;
        if (free(to) || foe(to)) out.push({ from: i, to });
      }
      if (t === 'k') {
        const home = col === 'w' ? 60 : 4, opp = other(col);
        const cs = st.cs || '';
        if (i === home && !attacked(b, i, opp)) {
          const [K, Q] = col === 'w' ? ['K', 'Q'] : ['k', 'q'];
          if (cs.includes(K) && free(i + 1) && free(i + 2) && b[i + 3] === (col === 'w' ? 'R' : 'r') && !attacked(b, i + 1, opp) && !attacked(b, i + 2, opp)) out.push({ from: i, to: i + 2, castle: 'k' });
          if (cs.includes(Q) && free(i - 1) && free(i - 2) && free(i - 3) && b[i - 4] === (col === 'w' ? 'R' : 'r') && !attacked(b, i - 1, opp) && !attacked(b, i - 2, opp)) out.push({ from: i, to: i - 2, castle: 'q' });
        }
      }
    } else {
      const dirs = t === 'b' ? DG : t === 'r' ? OR : [...DG, ...OR];
      for (const [dr, dc] of dirs) {
        let rr = r + dr, cc = c + dc;
        while (inB(rr, cc)) {
          const to = rr * 8 + cc;
          if (free(to)) out.push({ from: i, to });
          else { if (foe(to)) out.push({ from: i, to }); break; }
          rr += dr; cc += dc;
        }
      }
    }
  }
  return out;
}

function applyRaw(st, m) {
  const b = st.b.split('');
  const p = b[m.from], col = colorOf(p), t = p.toLowerCase();
  let cap = b[m.to] !== '.' ? b[m.to] : null;
  b[m.to] = m.promo ? (col === 'w' ? m.promo.toUpperCase() : m.promo) : p;
  b[m.from] = '.';
  if (m.ep) { const s = m.to + (col === 'w' ? 8 : -8); cap = b[s]; b[s] = '.'; }
  if (m.castle) {
    const row = col === 'w' ? 56 : 0;
    if (m.castle === 'k') { b[row + 5] = b[row + 7]; b[row + 7] = '.'; } else { b[row + 3] = b[row]; b[row] = '.'; }
  }
  let cs = st.cs || '';
  const strip = (chars) => { for (const ch of chars) cs = cs.replace(ch, ''); };
  if (t === 'k') strip(col === 'w' ? 'KQ' : 'kq');
  for (const sq of [m.from, m.to]) { if (sq === 63) strip('K'); if (sq === 56) strip('Q'); if (sq === 7) strip('k'); if (sq === 0) strip('q'); }
  return { b: b.join(''), cs, ep: m.dbl ? (m.from + m.to) / 2 : -1, cap, pawnOrCap: t === 'p' || !!cap };
}

export function legalMoves(st, col = st.turn) {
  return pseudo(st, col).filter((m) => { const b = applyRaw(st, m).b; return !attacked(b, kingSq(b, col), other(col)); });
}

function san(st, m, legal) {
  if (m.castle) return m.castle === 'k' ? 'O-O' : 'O-O-O';
  const p = st.b[m.from], t = p.toUpperCase();
  const cap = st.b[m.to] !== '.' || m.ep;
  let s = '';
  if (t === 'P') s = cap ? 'abcdefgh'[Cl(m.from)] + 'x' : '';
  else {
    s = t;
    const twins = legal.filter((o) => o.to === m.to && o.from !== m.from && st.b[o.from] === p);
    if (twins.length) {
      if (!twins.some((o) => Cl(o.from) === Cl(m.from))) s += 'abcdefgh'[Cl(m.from)];
      else if (!twins.some((o) => Rw(o.from) === Rw(m.from))) s += 8 - Rw(m.from);
      else s += sqName(m.from);
    }
    if (cap) s += 'x';
  }
  s += sqName(m.to);
  if (m.promo) s += '=' + m.promo.toUpperCase();
  return s;
}

// Bare move application, used by perft tests.
export function play(st, m) { const r = applyRaw(st, m); return { ...st, b: r.b, cs: r.cs, ep: r.ep, turn: other(st.turn) }; }

const posKey = (st) => `${st.b}${st.turn}${st.cs}${st.ep}`;

function insufficient(b) {
  const pcs = b.replace(/[.kK]/g, '');
  if (!pcs) return true;
  if (pcs.length === 1 && /[nNbB]/.test(pcs)) return true;
  if (/^[bB]+$/.test(pcs)) {
    const colors = new Set();
    for (let i = 0; i < 64; i++) if (b[i] === 'b' || b[i] === 'B') colors.add((Rw(i) + Cl(i)) % 2);
    return colors.size === 1;
  }
  return false;
}

export function setup(players, opts = {}, { rng = Math.random, now = Date.now() } = {}) {
  let [w, b] = players;
  if (opts.colors === 'second' || (opts.colors !== 'first' && rng() < 0.5)) [w, b] = [b, w];
  const st = { b: START, turn: 'w', cs: 'KQkq', ep: -1, half: 0, full: 1, white: w, black: b, san: [], last: null, cap: { w: '', b: '' }, drawOffer: null, over: null, hist: [], ev: 0 };
  st.hist = [posKey(st)];
  if (opts.clock && opts.clock !== 'none') {
    const [base, inc] = opts.clock.split('+').map(Number);
    st.clock = { inc: inc * 1000, w: base * 1000, b: base * 1000, t0: null, started: false };
  }
  return st;
}

const colOfUid = (st, uid) => (st.white === uid ? 'w' : st.black === uid ? 'b' : null);

function finish(st, result, reason) { st.over = { result, reason }; st.drawOffer = null; }

function timeLeft(st, col, now) {
  if (!st.clock) return Infinity;
  const base = st.clock[col];
  return st.clock.started && st.turn === col && st.clock.t0 != null ? base - (now - st.clock.t0) : base;
}

export function move(st0, uid, a, { now = Date.now() } = {}) {
  const st = JSON.parse(JSON.stringify(st0));
  if (st.over) fail('The game is over.');
  const me = colOfUid(st, uid);
  if (a.type === 'flag') {
    const left = timeLeft(st, st.turn, now);
    if (left > 0) fail('Time is not up yet.');
    st.clock[st.turn] = 0;
    finish(st, st.turn === 'w' ? '0-1' : '1-0', 'time');
    return st;
  }
  if (!me) fail('You are watching this game.');
  if (a.type === 'resign') { finish(st, me === 'w' ? '0-1' : '1-0', 'resign'); return st; }
  if (a.type === 'draw') {
    if (st.drawOffer && st.drawOffer !== me) finish(st, '1/2-1/2', 'agreement');
    else st.drawOffer = me;
    return st;
  }
  if (a.type === 'decline') { if (st.drawOffer && st.drawOffer !== me) st.drawOffer = null; return st; }
  if (a.type !== 'move') fail('Unknown action');
  if (st.turn !== me) fail('Not your turn.');
  const legal = legalMoves(st);
  const m = legal.find((x) => x.from === a.from && x.to === a.to && (!x.promo || x.promo === (a.promo || 'q')));
  if (!m) fail('That move isn’t allowed.');
  if (st.clock) {
    if (st.clock.started) {
      const left = st.clock[me] - (now - st.clock.t0);
      if (left <= 0) { st.clock[me] = 0; finish(st, me === 'w' ? '0-1' : '1-0', 'time'); return st; }
      st.clock[me] = left + st.clock.inc;
    } else if (me === 'w') st.clock.started = true; // clocks start after White's first move
    st.clock.t0 = now;
  }
  const notation = san(st, m, legal);
  const r = applyRaw(st, m);
  if (r.cap) st.cap[me] += r.cap.toLowerCase();
  st.b = r.b; st.cs = r.cs; st.ep = r.ep;
  st.half = r.pawnOrCap ? 0 : st.half + 1;
  if (me === 'b') st.full++;
  st.turn = other(me);
  st.last = [m.from, m.to];
  st.drawOffer = st.drawOffer === me ? me : null;
  st.ev++;
  const replies = legalMoves(st);
  const check = inCheck(st);
  st.san.push(notation + (check ? (replies.length ? '+' : '#') : ''));
  st.lastFlags = { cap: !!r.cap, check, castle: !!m.castle };
  st.hist.push(posKey(st));
  if (!replies.length) finish(st, check ? (me === 'w' ? '1-0' : '0-1') : '1/2-1/2', check ? 'checkmate' : 'stalemate');
  else if (insufficient(st.b)) finish(st, '1/2-1/2', 'material');
  else if (st.half >= 100) finish(st, '1/2-1/2', 'fifty');
  else if (st.hist.filter((k) => k === st.hist[st.hist.length - 1]).length >= 3) finish(st, '1/2-1/2', 'repetition');
  return st;
}

const REASON = { checkmate: 'Checkmate', resign: 'Resignation', time: 'On time', stalemate: 'Stalemate', material: 'Not enough pieces to mate', fifty: '50-move rule', repetition: 'Threefold repetition', agreement: 'Draw agreed', left: 'Player left' };
export function result(st) {
  if (!st.over) return null;
  const { result: r, reason } = st.over;
  const winners = r === '1-0' ? [st.white] : r === '0-1' ? [st.black] : [];
  return { winners, sub: REASON[reason] || reason, rows: [['Moves', String(Math.ceil(st.san.length / 2))], ['Result', r.replace('1/2-1/2', '½–½')]], delay: reason === 'checkmate' ? 3000 : 1200 };
}
export const toAct = (st) => (st.over ? [] : [st.turn === 'w' ? st.white : st.black]);
export function removePlayer(st0, uid) {
  const st = JSON.parse(JSON.stringify(st0));
  if (!st.over) finish(st, uid === st.white ? '0-1' : '1-0', 'left');
  return st;
}


// ───────────────────────── piece art ─────────────────────────
const BASE2D = '<path d="M24 80h52a4 4 0 0 1 4 4v4a4 4 0 0 1-4 4H24a4 4 0 0 1-4-4v-4a4 4 0 0 1 4-4z"/>';
const SHAPES = {
  p: '<circle cx="50" cy="31" r="13"/><path d="M38 46h24l-3 6h-18z"/><path d="M33 80c2-12 7-22 12-28h10c5 6 10 16 12 28z"/>',
  r: '<path d="M29 41V20h9v7h8v-7h8v7h8v-7h9v21z"/><path d="M33 41h34l3 39H30z"/><path d="M30 46h40" fill="none"/>',
  n: '<path d="M30 80c0-10 4-17 10-23-6 1-11 3-15 1-5-2-7-7-5-11l13-19 4-13 7 9c16 2 26 18 25 56z"/><circle cx="37" cy="35" r="2.6" class="dt"/><path d="M48 26c9 6 15 19 15 38" fill="none" class="dl"/>',
  b: '<circle cx="50" cy="13" r="5"/><path d="M50 18c13 9 15 24 7 35H43c-8-11-6-26 7-35z"/><path d="M53 29l-8 12" fill="none" class="dl"/><path d="M41 53h18l1 5H40z"/><path d="M36 80c1-9 4-16 7-22h14c3 6 6 13 7 22z"/>',
  q: '<circle cx="24" cy="25" r="5"/><circle cx="37" cy="17" r="5"/><circle cx="50" cy="14" r="5"/><circle cx="63" cy="17" r="5"/><circle cx="76" cy="25" r="5"/><path d="M28 54 24 30l11 14 2-22 8 19 5-23 5 23 8-19 2 22 11-14-4 24z"/><path d="M34 80l4-26h24l4 26z"/>',
  k: '<path d="M46 6h8v8h8v8h-8v8h-8v-8h-8v-8h8z"/><path d="M30 48c-6-17 6-23 20-15 14-8 26-2 20 15z"/><path d="M33 80l4-32h26l4 32z"/><path d="M36 58h28" fill="none" class="dl"/>',
};
// Classic black and white pieces. Black pieces get a pale rim so they read on the dark squares.
function piece2D(p) {
  const w = colorOf(p) === 'w', t = p.toLowerCase();
  const fill = w ? '#fdfdfb' : '#1c1d21', stroke = w ? '#1c1d21' : '#c9cbcf', det = w ? '#1c1d21' : '#e6e7ea';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><style>.dl{stroke:${det};stroke-width:3}.dt{fill:${det};stroke:none}</style>
<g fill="${fill}" stroke="${stroke}" stroke-width="${w ? 3.2 : 2.6}" stroke-linejoin="round">${SHAPES[t]}${BASE2D}</g></svg>`;
}
export const pieceURL = (p) => svgURL(`chess:bw:${p}`, () => piece2D(p));

// ───────────────────────── view ─────────────────────────
injectCSS('chess', `
.chess { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 6px 8px 10px; user-select: none; -webkit-user-select: none; }
.chess .pbar { width: var(--bw); display: flex; align-items: center; gap: 8px; padding: 4px 6px; border-radius: 14px; }
.chess .pbar.turn { background: color-mix(in srgb, var(--green) 14%, transparent); }
.chess .pbar b { font: 600 15px var(--head); }
.chess .pbar .caps { flex: 1; display: flex; flex-wrap: wrap; align-items: center; min-height: 20px; }
.chess .pbar .caps img { width: 18px; height: 18px; margin-right: -5px; }
.chess .pbar .adv { font: 700 12px var(--body); color: var(--ink2); margin-left: 8px; }
.chess .clock { font: 700 18px var(--head); padding: 4px 10px; border-radius: 10px; background: var(--bg2); min-width: 70px; text-align: center; font-variant-numeric: tabular-nums; }
.chess .clock.run { background: var(--ink); color: var(--bg); }
.chess .clock.low { background: var(--red); color: #fff; }
.boardwrap { width: var(--bw); height: var(--bw); position: relative; touch-action: none; flex: none; }
.board2d { position: absolute; inset: 0; display: grid; grid-template: repeat(8, 1fr) / repeat(8, 1fr); border-radius: 4px; overflow: hidden;
  box-shadow: 0 0 0 5px #1b1c20, 0 0 0 7px #55595f, 0 12px 26px rgba(0,0,0,.35); }
.sq { position: relative; display: grid; place-items: center; }
.sq.l { background: #f2f2ee; } .sq.d { background: #5c616b; }
.sq.last::before { content: ''; position: absolute; inset: 0; background: rgba(250, 204, 60, .68); }
.sq.sel::before { content: ''; position: absolute; inset: 0; background: rgba(58, 134, 255, .45); }
.sq.chk::before { content: ''; position: absolute; inset: 0; background: radial-gradient(circle, rgba(255,40,40,.9), rgba(255,40,40,0) 70%); }
.sq.tgt::after { content: ''; position: absolute; width: 30%; height: 30%; border-radius: 50%; background: rgba(40, 140, 255, .55); z-index: 3; pointer-events: none; }
.sq.tgt.cap::after { width: 86%; height: 86%; background: transparent; box-shadow: inset 0 0 0 5px rgba(40, 140, 255, .6); }
.sq .coord { position: absolute; font: 700 10px var(--body); opacity: .8; pointer-events: none; }
.sq .coord.f { right: 3px; bottom: 1px; } .sq .coord.r { left: 3px; top: 1px; }
.sq.l .coord { color: #5c616b; } .sq.d .coord { color: #f2f2ee; }
.pc { position: absolute; inset: 4%; z-index: 2; pointer-events: none; }
.pc img { width: 100%; height: 100%; display: block; filter: drop-shadow(0 2px 1px rgba(0,0,0,.3)); }
.pc.gone { visibility: hidden; }
.drag-ghost { position: fixed; z-index: 999; pointer-events: none; transform: translate(-50%, -60%) scale(1.25); filter: drop-shadow(0 8px 8px rgba(0,0,0,.4)); }
.drag-ghost img { width: 100%; height: 100%; }
.chess .status { min-height: 22px; font: 600 15px var(--head); color: var(--ink2); text-align: center; }
.chess .status.check { color: var(--red); }
.chess .moves { width: var(--bw); display: flex; gap: 6px; overflow-x: auto; font: 700 13px var(--body); color: var(--ink2); padding: 2px 0; scrollbar-width: none; }
.chess .moves span { flex: none; } .chess .moves span:last-child { color: var(--ink); }
.chess .acts { display: flex; gap: 8px; }
.promo-pick { display: flex; gap: 10px; justify-content: center; }
.promo-pick button { width: 70px; height: 70px; border-radius: 16px; border: 2px solid var(--line); background: var(--bg2); padding: 6px; }
.promo-pick img { width: 100%; height: 100%; }
.crumble { position: fixed; z-index: 930; pointer-events: none; }
.crumble .frag { position: absolute; inset: 0; background-size: 100% 100%; background-repeat: no-repeat; will-change: transform; }
.crumble .dust { position: absolute; left: 50%; bottom: 4%; width: 12%; aspect-ratio: 1; margin-left: -6%; border-radius: 50%; background: rgba(140, 140, 140, .6); }
`);

// Checkmate: the mated king shakes, shatters into shards that tumble into a little heap of rubble,
// then the rubble sinks into the board.
function crumbleKing(pcEl, url) {
  return new Promise((done) => {
    if (!pcEl) { done(); return; }
    const r = pcEl.getBoundingClientRect();
    if (!r.width) { done(); return; }
    const W = r.width, H = r.height;
    sfx.play('woodcap');
    pcEl.animate([
      { transform: 'none' }, { transform: 'translateX(-3%) rotate(-7deg)' }, { transform: 'translateX(3%) rotate(7deg)' },
      { transform: 'translateX(-3%) rotate(-6deg)' }, { transform: 'translateX(2%) rotate(5deg)' }, { transform: 'translateY(-6%) scale(1.05)' },
    ], { duration: 460, easing: 'ease-in-out' });
    // Jittered 4×4 lattice → 9 cells → 18 triangular shards that tile the piece exactly.
    const N = 3, pts = [];
    for (let y = 0; y <= N; y++) {
      pts.push([]);
      for (let x = 0; x <= N; x++) {
        const inner = x > 0 && x < N && y > 0 && y < N;
        pts[y].push([x / N + (inner ? (Math.random() - 0.5) * 0.18 : 0), y / N + (inner ? (Math.random() - 0.5) * 0.18 : 0)]);
      }
    }
    const tris = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const a = pts[y][x], b = pts[y][x + 1], c = pts[y + 1][x + 1], d = pts[y + 1][x];
      if ((x + y) % 2) tris.push([a, b, c], [a, c, d]); else tris.push([a, b, d], [b, c, d]);
    }
    const box = h('div', { class: 'crumble', style: { left: r.left + 'px', top: r.top + 'px', width: W + 'px', height: H + 'px' } });
    document.body.appendChild(box);
    setTimeout(() => {
      pcEl.classList.add('gone');
      sfx.play('crumble');
      for (const t of tris) {
        const cx = (t[0][0] + t[1][0] + t[2][0]) / 3, cy = (t[0][1] + t[1][1] + t[2][1]) / 3;
        const ymax = Math.max(t[0][1], t[1][1], t[2][1]);
        const f = h('div', { class: 'frag', style: { backgroundImage: `url("${url}")`, clipPath: `polygon(${t.map(([x, y]) => `${(x * 100).toFixed(1)}% ${(y * 100).toFixed(1)}%`).join(',')})`, transformOrigin: `${cx * 100}% ${cy * 100}%` } });
        box.appendChild(f);
        // Upper shards fall further and land on top of the lower ones, forming a heap.
        const dy = (0.96 - ymax) * H - (1 - cy) * H * 0.2 + Math.random() * H * 0.04;
        const dx = (cx - 0.5) * W * (0.35 + Math.random() * 0.75) + (Math.random() - 0.5) * W * 0.12;
        const rot = (Math.random() - 0.5) * 150;
        const fall = 380 + (1 - cy) * 260 + Math.random() * 80;
        f.animate([
          { transform: 'translate(0,0) rotate(0deg)', offset: 0 },
          { transform: `translate(${dx * 0.3}px, ${-H * 0.06}px) rotate(${rot * 0.2}deg)`, offset: 0.18 },
          { transform: `translate(${dx}px, ${dy}px) rotate(${rot}deg)`, offset: 0.72 },
          { transform: `translate(${dx * 1.04}px, ${dy - H * 0.05}px) rotate(${rot * 1.06}deg)`, offset: 0.84 },
          { transform: `translate(${dx * 1.06}px, ${dy}px) rotate(${rot * 1.1}deg)`, offset: 1 },
        ], { duration: fall, easing: 'cubic-bezier(.45,0,.85,.55)', fill: 'forwards' });
      }
      // A puff of dust when the shards land.
      setTimeout(() => {
        for (let i = 0; i < 9; i++) {
          const d = h('div', { class: 'dust' });
          box.appendChild(d);
          const ang = Math.PI * (0.1 + 0.8 * (i / 8));
          d.animate([
            { transform: 'translate(0,0) scale(.4)', opacity: 0.8 },
            { transform: `translate(${Math.cos(ang) * W * 0.55}px, ${-Math.sin(ang) * H * 0.35}px) scale(1.6)`, opacity: 0 },
          ], { duration: 650 + Math.random() * 250, easing: 'ease-out', fill: 'forwards' });
        }
      }, 520);
      // Hold the heap a moment, then sink it into the square.
      const sink = box.animate([
        { transform: 'translateY(0)', opacity: 1, clipPath: 'inset(-60% -60% 0 -60%)' },
        { transform: `translateY(${H * 0.5}px)`, opacity: 0, clipPath: `inset(-60% -60% ${H * 0.5}px -60%)` },
      ], { duration: 700, delay: 1500, easing: 'ease-in', fill: 'forwards' });
      sink.finished.then(() => { box.remove(); done(); }, () => { box.remove(); done(); });
    }, 470);
  });
}

export function view() {
  let root, st, ctx, sel = null, lastEv = -1, clockTimer = null, els = {}, flagSent = false, crumbled = -1;

  const myCol = () => (st ? colOfUid(st, ctx.me) : null);
  const flip = () => myCol() === 'b';
  const legalFrom = (sq) => (st && !st.over && st.turn === myCol() ? legalMoves(st).filter((m) => m.from === sq) : []);

  async function tryMove(from, to) {
    const ms = legalFrom(from).filter((m) => m.to === to);
    if (!ms.length) return false;
    let promo;
    if (ms[0].promo) {
      promo = await new Promise((res) => {
        let done = false;
        const pick = h('div', { class: 'promo-pick' }, ['q', 'r', 'b', 'n'].map((p) => h('button', { onclick: () => { done = true; res(p); sh.close(); } },
          h('img', { src: pieceURL(myCol() === 'w' ? p.toUpperCase() : p) }))));
        const sh = sheet({ title: 'Promote to…', body: pick, onClose: () => { if (!done) res(null); } });
      });
      if (!promo) return true;
    }
    sel = null;
    paint();
    ctx.move({ type: 'move', from, to, promo });
    return true;
  }

  function tap(sq) {
    if (!st || st.over || !ctx.playing) return;
    const p = st.b[sq];
    if (sel != null && sel !== sq && legalFrom(sel).some((m) => m.to === sq)) { tryMove(sel, sq); return; }
    if (p !== '.' && colorOf(p) === myCol()) { sel = sel === sq ? null : sq; if (st.turn !== myCol() && sel != null) ctx.toast('Wait for your turn'); sfx.play('woodtap'); }
    else sel = null;
    paint();
  }

  // Drag support: pointerdown on your own piece, drop on any square.
  function attachDrag(board) {
    let start = null, ghost = null;
    board.addEventListener('pointerdown', (e) => {
      const sqEl = e.target.closest('.sq');
      if (!sqEl) return;
      const sq = +sqEl.dataset.sq;
      start = { sq, x: e.clientX, y: e.clientY, id: e.pointerId, moved: false };
      board.setPointerCapture?.(e.pointerId);
    });
    board.addEventListener('pointermove', (e) => {
      if (!start || e.pointerId !== start.id) return;
      const p = st?.b[start.sq];
      if (!start.moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8 && p && p !== '.' && colorOf(p) === myCol() && !st.over && ctx.playing) {
        start.moved = true;
        sel = start.sq; paint();
        const size = els.wrap.clientWidth / 8;
        ghost = h('div', { class: 'drag-ghost', style: { width: size + 'px', height: size + 'px' } }, h('img', { src: pieceURL(p) }));
        document.body.appendChild(ghost);
        const pcEl = board.querySelector(`.sq[data-sq="${start.sq}"] .pc`);
        if (pcEl) pcEl.style.opacity = '.25';
      }
      if (ghost) { ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px'; }
    });
    const end = (e) => {
      if (!start || e.pointerId !== start.id) return;
      const s0 = start; start = null;
      if (ghost) {
        ghost.remove(); ghost = null;
        const under = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.sq');
        const to = under ? +under.dataset.sq : null;
        if (to == null || to === s0.sq || !legalFrom(s0.sq).some((m) => m.to === to)) { paint(); return; }
        tryMove(s0.sq, to);
      } else if (e.type === 'pointerup') tap(s0.sq);
    };
    board.addEventListener('pointerup', end);
    board.addEventListener('pointercancel', end);
  }

  function layout() {
    const W = root.clientWidth - 16, H = root.clientHeight - 200;
    const bw = Math.max(240, Math.min(W, H, 720));
    els.box.style.setProperty('--bw', bw + 'px');
  }

  function build() {
    root.innerHTML = '';
    els = {};
    els.top = h('div', { class: 'pbar' });
    els.wrap = h('div', { class: 'boardwrap' });
    els.bot = h('div', { class: 'pbar' });
    els.status = h('div', { class: 'status' });
    els.moves = h('div', { class: 'moves' });
    els.acts = h('div', { class: 'acts' });
    els.box = h('div', { class: 'chess' }, els.top, els.wrap, els.bot, els.status, els.moves, els.acts);
    root.appendChild(els.box);
    layout();
    els.board = h('div', { class: 'board2d' });
    els.wrap.appendChild(els.board);
    attachDrag(els.board);
  }

  function pbar(el, col) {
    const uid = col === 'w' ? st.white : st.black;
    const p = ctx.players.find((x) => x.uid === uid) || {};
    const caps = st.cap[col].split('').sort((a, b) => 'pnbrq'.indexOf(a) - 'pnbrq'.indexOf(b));
    const val = { p: 1, n: 3, b: 3, r: 5, q: 9 };
    const adv = st.cap[col].split('').reduce((s, c) => s + val[c], 0) - st.cap[other(col)].split('').reduce((s, c) => s + val[c], 0);
    let clock = null;
    if (st.clock) {
      const left = timeLeft(st, col, ctx.now());
      const run = !st.over && st.clock.started && st.turn === col;
      clock = h('div', { class: 'clock' + (run ? ' run' : '') + (left < 20000 ? ' low' : '') }, fmtTime(left));
    }
    el.className = 'pbar' + (!st.over && st.turn === col ? ' turn' : '');
    el.replaceChildren(...[avatarEl(p.av, { size: 32 }),
      h('b', null, p.uid === ctx.me ? 'You' : p.name || '?'),
      h('div', { class: 'caps' }, caps.map((c) => h('img', { src: pieceURL(col === 'w' ? c : c.toUpperCase()) })), adv > 0 ? h('span', { class: 'adv' }, '+' + adv) : null),
      clock].filter(Boolean));
  }

  function paint() {
    if (!st || !els.box) return;
    const fl = flip();
    pbar(els.top, fl ? 'w' : 'b');
    pbar(els.bot, fl ? 'b' : 'w');
    const targets = sel != null ? legalFrom(sel) : [];
    const chk = !st.over && inCheck(st) ? kingSq(st.b, st.turn) : -1;
    const files = 'abcdefgh';
    const sqs = [];
    for (let k = 0; k < 64; k++) {
      const i = fl ? 63 - k : k;
      const r = Rw(i), c = Cl(i);
      const p = st.b[i];
      const t = targets.find((m) => m.to === i);
      const cls = ['sq', (r + c) % 2 ? 'd' : 'l', st.last?.includes(i) ? 'last' : '', sel === i ? 'sel' : '', t ? 'tgt' : '', t && (p !== '.' || t.ep) ? 'cap' : '', i === chk ? 'chk' : ''].join(' ');
      const showR = Cl(k) === 0, showF = Rw(k) === 7;
      sqs.push(h('div', { class: cls, 'data-sq': i },
        showR ? h('span', { class: 'coord r' }, 8 - r) : null,
        showF ? h('span', { class: 'coord f' }, files[c]) : null,
        p !== '.' ? h('div', { class: 'pc' + (i === crumbled ? ' gone' : ''), 'data-p': p }, h('img', { src: pieceURL(p), draggable: 'false' })) : null));
    }
    els.board.replaceChildren(...sqs);
    // status
    const me = myCol();
    let status = '', cls = 'status';
    if (st.over) status = (result(st).winners[0] === ctx.me ? 'You won · ' : '') + REASON[st.over.reason];
    else if (chk >= 0) { status = st.turn === me ? 'Check! Protect your king' : 'Check!'; cls += ' check'; }
    else if (!ctx.playing) status = `${st.turn === 'w' ? 'White' : 'Black'} to move`;
    else status = st.turn === me ? 'Your move' : 'Waiting for opponent…';
    if (st.drawOffer && !st.over) status = st.drawOffer === me ? 'Draw offered…' : 'Your opponent offers a draw';
    els.status.className = cls;
    els.status.textContent = status;
    els.moves.replaceChildren(...st.san.map((m, i) => h('span', null, (i % 2 ? '' : `${i / 2 + 1}. `) + m)));
    els.moves.scrollLeft = 1e6;
    const acts = [];
    if (ctx.playing && !st.over) {
      if (st.drawOffer && st.drawOffer !== me) {
        acts.push(h('button', { class: 'btn small green', onclick: () => ctx.move({ type: 'draw' }) }, 'Accept draw'));
        acts.push(h('button', { class: 'btn small ghost', onclick: () => ctx.move({ type: 'decline' }) }, 'Decline'));
      } else acts.push(h('button', { class: 'btn small ghost', disabled: st.drawOffer === me, onclick: () => ctx.move({ type: 'draw' }) }, '½ Offer draw'));
      acts.push(h('button', { class: 'btn small ghost', onclick: async () => { if (await confirmBox('Resign this game?', 'Resign')) ctx.move({ type: 'resign' }); } }, '🏳 Resign'));
    }
    els.acts.replaceChildren(...acts);
  }

  function animateLast() {
    if (!st.last) return;
    const [from, to] = st.last;
    const a = els.board.querySelector(`.sq[data-sq="${from}"]`), b = els.board.querySelector(`.sq[data-sq="${to}"]`);
    const pc = b?.querySelector('.pc');
    if (!a || !pc) return;
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    pc.animate([{ transform: `translate(${ra.left - rb.left}px,${ra.top - rb.top}px)` }, { transform: 'translate(0,0)' }], { duration: 240, easing: 'cubic-bezier(.3,.7,.2,1)' });
  }

  function tick() {
    if (!st?.clock || st.over) return;
    pbar(els.top, flip() ? 'w' : 'b');
    pbar(els.bot, flip() ? 'b' : 'w');
    if (!flagSent && st.clock.started && timeLeft(st, st.turn, ctx.now()) <= 0) { flagSent = true; ctx.move({ type: 'flag' }, { quiet: true }); }
  }

  return {
    render(r, s, c) {
      const fresh = root !== r || !els.box || !els.box.isConnected;
      root = r; ctx = c;
      const prev = st;
      st = s;
      if (fresh) { build(); lastEv = st.ev; }
      else layout();
      if (sel != null && (st.b[sel] === '.' || colorOf(st.b[sel]) !== myCol())) sel = null;
      paint();
      if (st.ev !== lastEv) {
        flagSent = false;
        if (prev && st.ev === lastEv + 1) {
          animateLast();
          const f = st.lastFlags || {};
          // Wooden clack on the landing, a double knock for captures and castling.
          setTimeout(() => sfx.play(f.cap ? 'woodcap' : f.castle ? 'woodcastle' : 'wood'), 200);
          if (st.over?.reason === 'checkmate') {
            const ksq = kingSq(st.b, st.turn);
            setTimeout(() => {
              const pc = els.board?.querySelector(`.sq[data-sq="${ksq}"] .pc`);
              crumbled = ksq;
              crumbleKing(pc, pieceURL(st.b[ksq]));
            }, 420);
            setTimeout(() => banner('Checkmate!', 'gold', 1100), 1900);
          } else if (f.check) { setTimeout(() => sfx.play('turn'), 260); banner('Check!', '', 800); }
        }
        lastEv = st.ev;
      }
      if (st.clock && !clockTimer) clockTimer = setInterval(tick, 250);
      if (!els.resize) { els.resize = () => { if (root?.isConnected) layout(); }; addEventListener('resize', els.resize); }
    },
    destroy() {
      clearInterval(clockTimer); clockTimer = null;
      if (els.resize) removeEventListener('resize', els.resize);
    },
  };
}
