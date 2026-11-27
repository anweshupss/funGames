// Chess: full rules (castling, en passant, promotion, check/mate, stalemate,
// threefold repetition, fifty-move rule, insufficient material) + optional clocks.
import { fail } from '../util.js';
import { h, confirmBox } from '../ui.js';

export const meta = {
  id: 'chess',
  name: 'Chess',
  minPlayers: 2,
  maxPlayers: 2,
  blurb: 'Two players, full rules, optional clock.',
  options: [
    { key: 'clock', label: 'Clock', type: 'select', default: 'none',
      choices: [['none', 'No clock'], ['3+2', '3 min + 2 s'], ['5+0', '5 min'], ['10+0', '10 min'], ['15+10', '15 min + 10 s']] },
    { key: 'color', label: 'Colours', type: 'select', default: 'random',
      choices: [['random', 'Random'], ['first', 'First player takes White']] },
  ],
  rules: [
    'Tap a piece to see where it can go, then tap the square.',
    'Pawns reaching the last rank promote — you pick the piece.',
    'Draws are automatic for stalemate, threefold repetition, 50 moves without a capture or pawn move, and too little material to mate.',
    'With a clock, it starts after White\'s first move. Run out of time and you lose.',
  ],
};

// ───────────────────────────── engine ─────────────────────────────

export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const N_OFF = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const K_OFF = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const B_DIR = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const R_DIR = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const Q_DIR = [...B_DIR, ...R_DIR];

export const sqName = (i) => 'abcdefgh'[i & 7] + (8 - (i >> 3));
export const sqIndex = (n) => (8 - Number(n[1])) * 8 + 'abcdefgh'.indexOf(n[0]);
const colorOf = (p) => (p === '.' ? null : p === p.toUpperCase() ? 'w' : 'b');
const opp = (c) => (c === 'w' ? 'b' : 'w');

export function parseFEN(fen) {
  const [placement, turn, castling, ep, half, full] = fen.trim().split(/\s+/);
  const board = [];
  for (const ch of placement.replace(/\//g, '')) {
    if (/\d/.test(ch)) for (let k = 0; k < Number(ch); k++) board.push('.');
    else board.push(ch);
  }
  return {
    board, turn,
    castling: !castling || castling === '-' ? '' : castling,
    ep: !ep || ep === '-' ? -1 : sqIndex(ep),
    half: Number(half || 0), full: Number(full || 1),
  };
}

export function toFEN(p) {
  let s = '';
  for (let r = 0; r < 8; r++) {
    let e = 0;
    for (let f = 0; f < 8; f++) {
      const c = p.board[r * 8 + f];
      if (c === '.') e++;
      else { if (e) { s += e; e = 0; } s += c; }
    }
    if (e) s += e;
    if (r < 7) s += '/';
  }
  return `${s} ${p.turn} ${p.castling || '-'} ${p.ep < 0 ? '-' : sqName(p.ep)} ${p.half} ${p.full}`;
}

function attacked(board, sq, by) {
  const r = sq >> 3, f = sq & 7;
  const inB = (rr, ff) => rr >= 0 && rr < 8 && ff >= 0 && ff < 8;
  if (by === 'w') {
    for (const df of [-1, 1]) if (inB(r + 1, f + df) && board[(r + 1) * 8 + f + df] === 'P') return true;
  } else {
    for (const df of [-1, 1]) if (inB(r - 1, f + df) && board[(r - 1) * 8 + f + df] === 'p') return true;
  }
  const up = by === 'w';
  const N = up ? 'N' : 'n', K = up ? 'K' : 'k', B = up ? 'B' : 'b', R = up ? 'R' : 'r', Q = up ? 'Q' : 'q';
  for (const [dr, df] of N_OFF) if (inB(r + dr, f + df) && board[(r + dr) * 8 + f + df] === N) return true;
  for (const [dr, df] of K_OFF) if (inB(r + dr, f + df) && board[(r + dr) * 8 + f + df] === K) return true;
  for (const [dr, df] of B_DIR) {
    let rr = r + dr, ff = f + df;
    while (inB(rr, ff)) {
      const c = board[rr * 8 + ff];
      if (c !== '.') { if (c === B || c === Q) return true; break; }
      rr += dr; ff += df;
    }
  }
  for (const [dr, df] of R_DIR) {
    let rr = r + dr, ff = f + df;
    while (inB(rr, ff)) {
      const c = board[rr * 8 + ff];
      if (c !== '.') { if (c === R || c === Q) return true; break; }
      rr += dr; ff += df;
    }
  }
  return false;
}

const kingSq = (board, c) => board.indexOf(c === 'w' ? 'K' : 'k');
export function inCheck(p, c = p.turn) {
  const k = kingSq(p.board, c);
  return k >= 0 && attacked(p.board, k, opp(c));
}

function pseudoMoves(p) {
  const { board, turn } = p;
  const them = opp(turn);
  const moves = [];
  const add = (from, to, extra) => moves.push(extra ? { from, to, ...extra } : { from, to });
  for (let i = 0; i < 64; i++) {
    const pc = board[i];
    if (pc === '.' || colorOf(pc) !== turn) continue;
    const r = i >> 3, f = i & 7, t = pc.toLowerCase();
    if (t === 'p') {
      const dir = turn === 'w' ? -1 : 1;
      const startR = turn === 'w' ? 6 : 1;
      const promoR = turn === 'w' ? 0 : 7;
      const r1 = r + dir;
      if (r1 < 0 || r1 > 7) continue;
      const one = r1 * 8 + f;
      if (board[one] === '.') {
        if (r1 === promoR) for (const pr of 'qrbn') add(i, one, { promo: pr });
        else {
          add(i, one);
          const two = (r + 2 * dir) * 8 + f;
          if (r === startR && board[two] === '.') add(i, two, { double: true });
        }
      }
      for (const df of [-1, 1]) {
        const ff = f + df;
        if (ff < 0 || ff > 7) continue;
        const to = r1 * 8 + ff, tc = board[to];
        if (tc !== '.' && colorOf(tc) === them) {
          if (r1 === promoR) for (const pr of 'qrbn') add(i, to, { promo: pr });
          else add(i, to);
        } else if (to === p.ep && tc === '.') add(i, to, { ep: true });
      }
    } else if (t === 'n' || t === 'k') {
      for (const [dr, df] of t === 'n' ? N_OFF : K_OFF) {
        const rr = r + dr, ff = f + df;
        if (rr < 0 || rr > 7 || ff < 0 || ff > 7) continue;
        const to = rr * 8 + ff, tc = board[to];
        if (tc === '.' || colorOf(tc) === them) add(i, to);
      }
      if (t === 'k') {
        const cr = p.castling;
        if (turn === 'w' && i === 60) {
          if (cr.includes('K') && board[61] === '.' && board[62] === '.' && board[63] === 'R'
            && !attacked(board, 60, them) && !attacked(board, 61, them) && !attacked(board, 62, them)) add(60, 62, { castle: 'K' });
          if (cr.includes('Q') && board[59] === '.' && board[58] === '.' && board[57] === '.' && board[56] === 'R'
            && !attacked(board, 60, them) && !attacked(board, 59, them) && !attacked(board, 58, them)) add(60, 58, { castle: 'Q' });
        }
        if (turn === 'b' && i === 4) {
          if (cr.includes('k') && board[5] === '.' && board[6] === '.' && board[7] === 'r'
            && !attacked(board, 4, them) && !attacked(board, 5, them) && !attacked(board, 6, them)) add(4, 6, { castle: 'k' });
          if (cr.includes('q') && board[3] === '.' && board[2] === '.' && board[1] === '.' && board[0] === 'r'
            && !attacked(board, 4, them) && !attacked(board, 3, them) && !attacked(board, 2, them)) add(4, 2, { castle: 'q' });
        }
      }
    } else {
      const dirs = t === 'b' ? B_DIR : t === 'r' ? R_DIR : Q_DIR;
      for (const [dr, df] of dirs) {
        let rr = r + dr, ff = f + df;
        while (rr >= 0 && rr < 8 && ff >= 0 && ff < 8) {
          const to = rr * 8 + ff, tc = board[to];
          if (tc === '.') add(i, to);
          else { if (colorOf(tc) === them) add(i, to); break; }
          rr += dr; ff += df;
        }
      }
    }
  }
  return moves;
}

export function makeMove(p, m) {
  const b = p.board.slice();
  const pc = b[m.from];
  const t = pc.toLowerCase();
  const turn = p.turn;
  let captured = b[m.to];
  b[m.to] = m.promo ? (turn === 'w' ? m.promo.toUpperCase() : m.promo) : pc;
  b[m.from] = '.';
  if (m.ep) {
    const capSq = m.to + (turn === 'w' ? 8 : -8);
    captured = b[capSq];
    b[capSq] = '.';
  }
  if (m.castle) {
    if (m.to === 62) { b[61] = b[63]; b[63] = '.'; }
    else if (m.to === 58) { b[59] = b[56]; b[56] = '.'; }
    else if (m.to === 6) { b[5] = b[7]; b[7] = '.'; }
    else if (m.to === 2) { b[3] = b[0]; b[0] = '.'; }
  }
  let cr = p.castling;
  if (t === 'k') cr = cr.replace(turn === 'w' ? /[KQ]/g : /[kq]/g, '');
  for (const sq of [m.from, m.to]) {
    if (sq === 63) cr = cr.replace('K', '');
    if (sq === 56) cr = cr.replace('Q', '');
    if (sq === 7) cr = cr.replace('k', '');
    if (sq === 0) cr = cr.replace('q', '');
  }
  return {
    board: b,
    turn: opp(turn),
    castling: cr,
    ep: m.double ? (m.from + m.to) / 2 : -1,
    half: t === 'p' || captured !== '.' ? 0 : p.half + 1,
    full: turn === 'b' ? p.full + 1 : p.full,
  };
}

export function legalMoves(p) {
  return pseudoMoves(p).filter((m) => {
    const n = makeMove(p, m);
    return !attacked(n.board, kingSq(n.board, p.turn), n.turn);
  });
}

export function perft(p, depth) {
  if (depth === 0) return 1;
  const ms = legalMoves(p);
  if (depth === 1) return ms.length;
  let n = 0;
  for (const m of ms) n += perft(makeMove(p, m), depth - 1);
  return n;
}

export function toSAN(p, m, legal = legalMoves(p)) {
  let s;
  if (m.castle) s = m.castle.toLowerCase() === 'k' ? 'O-O' : 'O-O-O';
  else {
    const pc = p.board[m.from];
    const t = pc.toUpperCase();
    const capture = p.board[m.to] !== '.' || !!m.ep;
    if (t === 'P') {
      s = (capture ? 'abcdefgh'[m.from & 7] + 'x' : '') + sqName(m.to) + (m.promo ? '=' + m.promo.toUpperCase() : '');
    } else {
      const others = legal.filter((o) => o.to === m.to && o.from !== m.from && p.board[o.from] === pc);
      let dis = '';
      if (others.length) {
        const sameFile = others.some((o) => (o.from & 7) === (m.from & 7));
        const sameRank = others.some((o) => (o.from >> 3) === (m.from >> 3));
        if (!sameFile) dis = 'abcdefgh'[m.from & 7];
        else if (!sameRank) dis = String(8 - (m.from >> 3));
        else dis = sqName(m.from);
      }
      s = t + dis + (capture ? 'x' : '') + sqName(m.to);
    }
  }
  const n = makeMove(p, m);
  if (inCheck(n)) s += legalMoves(n).length ? '+' : '#';
  return s;
}

function insufficient(board) {
  const pcs = board.filter((c) => c !== '.' && c.toLowerCase() !== 'k');
  if (!pcs.length) return true;
  if (pcs.length === 1 && 'nNbB'.includes(pcs[0])) return true;
  if (pcs.every((c) => c.toLowerCase() === 'b')) {
    const shades = new Set();
    board.forEach((c, i) => { if (c.toLowerCase() === 'b') shades.add(((i >> 3) + (i & 7)) % 2); });
    return shades.size === 1;
  }
  return false;
}

function repKey(p) {
  const ep = p.ep >= 0 && pseudoMoves(p).some((m) => m.ep) ? sqName(p.ep) : '-';
  return p.board.join('') + p.turn + (p.castling || '-') + ep;
}

function parseClock(c) {
  if (!c || c === 'none') return null;
  const [m, s] = c.split('+').map(Number);
  return { w: m * 60000, b: m * 60000, inc: (s || 0) * 1000, since: 0, running: false };
}

function timeoutResult(p, loser) {
  const winner = opp(loser);
  const material = p.board.some((c) => c !== '.' && colorOf(c) === winner && c.toLowerCase() !== 'k');
  return material ? { winner, reason: 'timeout' } : { winner: null, reason: 'timeout-draw' };
}

export function setup(players, opts = {}, ctx) {
  let [a, b] = players.map((p) => p.uid);
  if ((opts.color || 'random') === 'random' && ctx.rng(2) === 1) [a, b] = [b, a];
  const p = parseFEN(START);
  return {
    fen: START, w: a, b, moves: [], reps: { [repKey(p)]: 1 },
    last: null, result: null, drawOffer: null, clock: parseClock(opts.clock),
  };
}

export function move(st, uid, a, ctx) {
  if (st.result) fail('The game is over.');
  const color = st.w === uid ? 'w' : st.b === uid ? 'b' : null;
  if (!color) fail('You are watching this game.');
  const p = parseFEN(st.fen);
  switch (a.type) {
    case 'move': {
      if (p.turn !== color) fail('Not your turn.');
      if (st.clock && st.clock.running && st.clock[color] - (ctx.now - st.clock.since) <= 0) {
        st.clock[color] = 0;
        st.result = timeoutResult(p, color);
        return st;
      }
      const legal = legalMoves(p);
      const cands = legal.filter((m) => m.from === a.from && m.to === a.to);
      if (!cands.length) fail('That move is not allowed.');
      const m = cands.length > 1 ? cands.find((x) => x.promo === (a.promo || 'q')) : cands[0];
      if (!m) fail('Pick a piece to promote to.');
      const san = toSAN(p, m, legal);
      const n = makeMove(p, m);
      st.fen = toFEN(n);
      st.moves.push(san);
      st.last = { from: m.from, to: m.to };
      st.drawOffer = null;
      const k = repKey(n);
      st.reps[k] = (st.reps[k] || 0) + 1;
      if (st.clock) {
        if (st.clock.running) st.clock[color] = Math.max(0, st.clock[color] - (ctx.now - st.clock.since)) + st.clock.inc;
        st.clock.running = true;
        st.clock.since = ctx.now;
      }
      if (!legalMoves(n).length) st.result = inCheck(n) ? { winner: color, reason: 'checkmate' } : { winner: null, reason: 'stalemate' };
      else if (st.reps[k] >= 3) st.result = { winner: null, reason: 'repetition' };
      else if (n.half >= 100) st.result = { winner: null, reason: 'fifty' };
      else if (insufficient(n.board)) st.result = { winner: null, reason: 'material' };
      return st;
    }
    case 'resign':
      st.result = { winner: opp(color), reason: 'resign', by: color };
      return st;
    case 'offerDraw':
      if (st.drawOffer === opp(color)) st.result = { winner: null, reason: 'agreement' };
      else st.drawOffer = color;
      return st;
    case 'acceptDraw':
      if (st.drawOffer !== opp(color)) fail('There is no draw offer to accept.');
      st.result = { winner: null, reason: 'agreement' };
      return st;
    case 'declineDraw':
      if (st.drawOffer !== opp(color)) fail('There is no draw offer.');
      st.drawOffer = null;
      return st;
    case 'flag': {
      if (!st.clock || !st.clock.running) fail('No clock is running.');
      const t = p.turn;
      if (st.clock[t] - (ctx.now - st.clock.since) > 0) fail('Time is not up yet.');
      st.clock[t] = 0;
      st.result = timeoutResult(p, t);
      return st;
    }
    default:
      fail('Unknown action.');
  }
  return st;
}

export function removePlayer(st, uid) {
  const color = st.w === uid ? 'w' : st.b === uid ? 'b' : null;
  if (color && !st.result) st.result = { winner: opp(color), reason: 'abandon', by: color };
  return st;
}

export function result(st) {
  if (!st.result) return null;
  return { winners: st.result.winner ? [st[st.result.winner]] : [] };
}

export function describe(st, names) {
  const r = st.result;
  if (!r) return '';
  const nm = (c) => names[st[c]] || (c === 'w' ? 'White' : 'Black');
  switch (r.reason) {
    case 'checkmate': return `Checkmate — ${nm(r.winner)} wins.`;
    case 'resign': return `${nm(r.by)} resigned.`;
    case 'abandon': return `${nm(r.by)} left the game.`;
    case 'timeout': return `${nm(opp(r.winner))} ran out of time.`;
    case 'timeout-draw': return 'Time ran out, but there was no mating material left. Draw.';
    case 'stalemate': return 'Stalemate. Draw.';
    case 'repetition': return 'Same position three times. Draw.';
    case 'fifty': return 'Fifty moves without a capture or pawn move. Draw.';
    case 'material': return 'Not enough pieces left to checkmate. Draw.';
    case 'agreement': return 'Draw agreed.';
    default: return '';
  }
}

export function toAct(st) {
  if (st.result) return [];
  return [st[parseFEN(st.fen).turn]];
}

// ───────────────────────────── pieces (original SVG set) ─────────────────────────────

const BASE = '<path d="M22 89h56a5 5 0 0 0 5-5v-2a5 5 0 0 0-5-5H22a5 5 0 0 0-5 5v2a5 5 0 0 0 5 5z"/>';
const SHAPES = {
  p: '<path d="M41 47C41 59 33 67 29 77h42c-4-10-12-18-12-30z"/><ellipse cx="50" cy="45" rx="14" ry="4.5"/><circle cx="50" cy="29" r="12.5"/>',
  r: '<path d="M33 35l-2 38h38l-2-38z"/><path d="M26 15h10v8h7v-8h14v8h7v-8h10v20H26z"/><rect x="27" y="70" width="46" height="8" rx="2"/>',
  b: '<path d="M41 64c0 6-6 10-11 13h40c-5-3-11-7-11-13z"/><ellipse cx="50" cy="62" rx="15" ry="4.5"/><path d="M50 19C36 29 32 44 36 54c3 7 25 7 28 0 4-10 0-25-14-35z"/><path class="ln" d="M56 30l-9 13"/><circle cx="50" cy="14" r="5"/>',
  n: '<path d="M30 77h42c2-16 1-34-8-48l-1-14-7 7-5-8-4 9c-9 3-17 10-22 19l-6 9c-1 4 1 8 5 8l7-3 7 4c-5 6-8 12-8 19z"/><path class="ln" d="M62 32c5 10 6 24 4 38"/><circle class="dot" cx="40" cy="35" r="3"/>',
  q: '<path d="M22 31l11 17 3-24 9 22 5-26 5 26 9-22 3 24 11-17-8 34H30z"/><circle cx="22" cy="28" r="5"/><circle cx="36" cy="21" r="5"/><circle cx="50" cy="17" r="5"/><circle cx="64" cy="21" r="5"/><circle cx="78" cy="28" r="5"/><ellipse cx="50" cy="66" rx="21" ry="5"/><path d="M31 68c0 4-3 7-5 9h48c-2-2-5-5-5-9z"/>',
  k: '<path d="M46 5h8v7h7v8h-7v9h-8v-9h-7v-8h7z"/><path d="M28 42c0-11 12-15 22-9 10-6 22-2 22 9 0 10-8 15-6 23H34c2-8-6-13-6-23z"/><ellipse cx="50" cy="66" rx="19" ry="5"/><path d="M33 68c0 4-4 7-6 9h46c-2-2-6-5-6-9z"/>',
};
export function pieceSVG(pc) {
  const white = pc === pc.toUpperCase();
  return `<svg class="piece ${white ? 'pw' : 'pb'}" viewBox="0 0 100 100" aria-hidden="true">${SHAPES[pc.toLowerCase()]}${BASE}</svg>`;
}
const PIECE_NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

// ───────────────────────────── view ─────────────────────────────

const V = { sel: null, promo: null, flipped: false, timer: null, flagAt: 0, root: null, vm: null };

export function reset() {
  V.sel = null; V.promo = null; V.flipped = false; V.flagAt = 0;
  clearInterval(V.timer); V.timer = null;
}

const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9 };
function capturedBy(board, color) {
  // pieces of the *other* colour missing from the board
  const start = { p: 8, n: 2, b: 2, r: 2, q: 1 };
  const other = opp(color);
  const count = { p: 0, n: 0, b: 0, r: 0, q: 0 };
  for (const c of board) if (c !== '.' && colorOf(c) === other && c.toLowerCase() !== 'k') count[c.toLowerCase()]++;
  const list = [];
  for (const t of ['q', 'r', 'b', 'n', 'p']) for (let i = count[t]; i < start[t]; i++) list.push(t);
  return list;
}
function material(board, color) {
  let s = 0;
  for (const c of board) if (c !== '.' && colorOf(c) === color && c.toLowerCase() !== 'k') s += VALUES[c.toLowerCase()];
  return s;
}

function fmtClock(ms) {
  ms = Math.max(0, ms);
  const t = Math.ceil(ms / 1000);
  if (ms < 10000) return (ms / 1000).toFixed(1);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

function clockLeft(st, c, now) {
  if (!st.clock) return null;
  const p = parseFEN(st.fen);
  let left = st.clock[c];
  if (st.clock.running && !st.result && p.turn === c) left -= now - st.clock.since;
  return left;
}

export function render(root, vm) {
  V.root = root; V.vm = vm;
  const st = vm.state;
  const p = parseFEN(st.fen);
  const mine = st.w === vm.me ? 'w' : st.b === vm.me ? 'b' : null;
  const bottom = mine ? mine : V.flipped ? 'b' : 'w';
  const top = opp(bottom);
  const myTurn = mine && p.turn === mine && !st.result;
  const legal = myTurn ? legalMoves(p) : [];
  if (V.sel != null && !legal.some((m) => m.from === V.sel)) V.sel = null;
  const targets = new Set(legal.filter((m) => m.from === V.sel).map((m) => m.to));
  const checkSq = inCheck(p) ? kingSq(p.board, p.turn) : -1;

  const order = [...Array(64).keys()];
  if (bottom === 'b') order.reverse();

  const board = h('div.cb-board', { role: 'grid', 'aria-label': 'Chess board' });
  for (const i of order) {
    const r = i >> 3, f = i & 7;
    const light = (r + f) % 2 === 0;
    const pc = p.board[i];
    const cls = ['cb-sq', light ? 'l' : 'd'];
    if (st.last && (st.last.from === i || st.last.to === i)) cls.push('last');
    if (V.sel === i) cls.push('sel');
    if (targets.has(i)) cls.push(pc === '.' ? 'dot' : 'ring');
    if (i === checkSq) cls.push('check');
    const sq = h('div', {
      class: cls.join(' '),
      role: 'gridcell',
      'aria-label': `${sqName(i)}${pc !== '.' ? ' ' + (colorOf(pc) === 'w' ? 'white ' : 'black ') + PIECE_NAME[pc.toLowerCase()] : ''}`,
      dataset: { sq: i },
    });
    if (pc !== '.') sq.innerHTML = pieceSVG(pc);
    // coordinates on the edge squares
    const edgeFile = bottom === 'w' ? r === 7 : r === 0;
    const edgeRank = bottom === 'w' ? f === 0 : f === 7;
    if (edgeFile) sq.append(h('span.cb-file', null, 'abcdefgh'[f]));
    if (edgeRank) sq.append(h('span.cb-rank', null, String(8 - r)));
    board.append(sq);
  }
  board.addEventListener('click', (e) => {
    const el = e.target.closest('.cb-sq');
    if (el) onSquare(Number(el.dataset.sq), p, legal, mine);
  });

  const wrap = h('div.cb-wrap', null, board);
  if (V.promo) {
    const color = mine;
    wrap.append(h('div.cb-promo', null,
      h('p', null, 'Promote to'),
      h('div.row', null, ['q', 'r', 'b', 'n'].map((t) =>
        h('button.cb-promo-btn', {
          'aria-label': PIECE_NAME[t],
          html: pieceSVG(color === 'w' ? t.toUpperCase() : t),
          onclick: () => { const { from, to } = V.promo; V.promo = null; V.sel = null; vm.act({ type: 'move', from, to, promo: t }); },
        }))),
      h('button.btn.ghost.small', { onclick: () => { V.promo = null; rerender(); } }, 'Cancel')));
  }

  const panel = (c) => {
    const uid = st[c];
    const caps = capturedBy(p.board, c);
    const diff = material(p.board, c) - material(p.board, opp(c));
    const isTurn = p.turn === c && !st.result;
    const left = clockLeft(st, c, vm.now());
    return h('div', { class: 'cb-player' + (isTurn ? ' turn' : '') },
      h('span', { class: 'cb-swatch ' + c }),
      h('span.cb-name', null, vm.names[uid] || '—', uid === vm.me ? h('small', null, ' (you)') : null,
        vm.online[uid] === false ? h('small.off', null, ' offline') : null),
      h('span.cb-caps', { 'aria-label': `captured ${caps.length} pieces` },
        caps.map((t) => h('span', { class: 'cap', html: pieceSVG(c === 'w' ? t : t.toUpperCase()) })),
        diff > 0 ? h('small', null, ` +${diff}`) : null),
      left != null ? h('span', { class: 'cb-clock' + (isTurn ? ' run' : '') + (left < 20000 ? ' low' : ''), dataset: { c } }, fmtClock(left)) : null);
  };

  const controls = h('div.cb-controls');
  if (mine && !st.result) {
    if (st.drawOffer === opp(mine)) {
      controls.append(h('span.note', null, `${vm.names[st[opp(mine)]] || 'Opponent'} offers a draw.`),
        h('button.btn.small', { onclick: () => vm.act({ type: 'acceptDraw' }) }, 'Accept draw'),
        h('button.btn.ghost.small', { onclick: () => vm.act({ type: 'declineDraw' }) }, 'Decline'));
    } else if (st.drawOffer === mine) {
      controls.append(h('span.note', null, 'Draw offered. Waiting for a reply.'));
    } else {
      controls.append(h('button.btn.ghost.small', { onclick: () => vm.act({ type: 'offerDraw' }) }, 'Offer draw'));
    }
    controls.append(h('button.btn.ghost.small', {
      onclick: async () => { if (await confirmBox('Resign?', 'Your opponent wins this game.', 'Resign')) vm.act({ type: 'resign' }); },
    }, 'Resign'));
  } else if (!mine) {
    controls.append(h('span.note', null, 'You are watching.'),
      h('button.btn.ghost.small', { onclick: () => { V.flipped = !V.flipped; rerender(); } }, 'Flip board'));
  }

  const status = st.result ? '' :
    myTurn ? (inCheck(p) ? 'Your move — you are in check.' : 'Your move.') :
    `${vm.names[st[p.turn]] || 'Opponent'} to move.`;

  const moves = h('ol.cb-moves', { 'aria-label': 'Moves' });
  for (let i = 0; i < st.moves.length; i += 2) {
    moves.append(h('li', null, h('b', null, `${i / 2 + 1}.`), ` ${st.moves[i]} `, st.moves[i + 1] || ''));
  }

  root.replaceChildren(h('div.chess', null,
    panel(top), wrap, panel(bottom),
    status ? h('p', { class: 'status' + (myTurn ? ' mine' : '') }, status) : null,
    controls,
    st.moves.length ? moves : null));
  moves.scrollLeft = moves.scrollWidth;

  // live clocks + automatic flag claims
  clearInterval(V.timer);
  V.timer = null;
  if (st.clock && st.clock.running && !st.result) {
    V.timer = setInterval(() => tick(st, vm), 200);
  }
}

function tick(st, vm) {
  const now = vm.now();
  for (const el of V.root.querySelectorAll('.cb-clock')) {
    const left = clockLeft(st, el.dataset.c, now);
    el.textContent = fmtClock(left);
    el.classList.toggle('low', left < 20000);
  }
  const p = parseFEN(st.fen);
  const mine = st.w === vm.me || st.b === vm.me;
  if (mine && clockLeft(st, p.turn, now) <= 0 && Date.now() - V.flagAt > 3000) {
    V.flagAt = Date.now();
    vm.act({ type: 'flag' }, { quiet: true });
  }
}

function rerender() { if (V.root && V.vm) render(V.root, V.vm); }

function onSquare(i, p, legal, mine) {
  if (!legal.length) return;
  if (V.sel != null) {
    const ms = legal.filter((m) => m.from === V.sel && m.to === i);
    if (ms.length) {
      if (ms.some((m) => m.promo)) { V.promo = { from: V.sel, to: i }; rerender(); return; }
      const from = V.sel;
      V.sel = null;
      V.vm.act({ type: 'move', from, to: i });
      return;
    }
  }
  const pc = p.board[i];
  V.sel = pc !== '.' && colorOf(pc) === mine && legal.some((m) => m.from === i) && V.sel !== i ? i : null;
  rerender();
}
