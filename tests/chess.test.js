import assert from 'node:assert/strict';
import * as C from '../js/games/chess.js';

function fromFEN(fen) {
  const [pos, turn, cs, ep] = fen.split(' ');
  let b = '';
  for (const ch of pos.replace(/\//g, '')) b += /\d/.test(ch) ? '.'.repeat(+ch) : ch;
  const epSq = ep === '-' ? -1 : (8 - +ep[1]) * 8 + 'abcdefgh'.indexOf(ep[0]);
  return { b, turn, cs: cs === '-' ? '' : cs, ep: epSq };
}
function perft(st, d) {
  if (d === 0) return 1;
  const ms = C.legalMoves(st);
  if (d === 1) return ms.length;
  let n = 0;
  for (const m of ms) n += perft(C.play(st, m), d - 1);
  return n;
}
const start = fromFEN('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -');
assert.equal(perft(start, 1), 20);
assert.equal(perft(start, 2), 400);
assert.equal(perft(start, 3), 8902);
const kiwi = fromFEN('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -');
assert.equal(perft(kiwi, 1), 48);
assert.equal(perft(kiwi, 2), 2039);
assert.equal(perft(kiwi, 3), 97862);
const p3 = fromFEN('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -');
assert.equal(perft(p3, 4), 43238);

// Fool's mate through the real move() path, with SAN and result.
let st = C.setup(['A', 'B'], { colors: 'first' });
const sq = (n) => (8 - +n[1]) * 8 + 'abcdefgh'.indexOf(n[0]);
const mv = (u, f, t) => { st = C.move(st, u, { type: 'move', from: sq(f), to: sq(t) }); };
mv('A', 'f2', 'f3'); mv('B', 'e7', 'e5'); mv('A', 'g2', 'g4'); mv('B', 'd8', 'h4');
assert.deepEqual(st.san, ['f3', 'e5', 'g4', 'Qh4#']);
assert.deepEqual(C.result(st).winners, ['B']);
assert.throws(() => C.move(st, 'A', { type: 'resign' }));

// Black cannot move on White's turn; illegal moves rejected.
st = C.setup(['A', 'B'], { colors: 'first' });
assert.throws(() => C.move(st, 'B', { type: 'move', from: sq('e7'), to: sq('e5') }), /turn/);
assert.throws(() => C.move(st, 'A', { type: 'move', from: sq('e2'), to: sq('e5') }), /allowed/);

// Castling and promotion
let s2 = { ...C.setup(['A', 'B'], { colors: 'first' }), ...fromFEN('r3k2r/8/8/8/8/8/8/R3K2R w KQkq -') };
s2.hist = [];
s2 = C.move(s2, 'A', { type: 'move', from: sq('e1'), to: sq('g1') });
assert.equal(s2.b[sq('f1')], 'R'); assert.equal(s2.b[sq('g1')], 'K'); assert.equal(s2.san[0], 'O-O');
let s3 = { ...C.setup(['A', 'B'], { colors: 'first' }), ...fromFEN('8/P6k/8/8/8/8/8/K7 w - -') };
s3.hist = [];
s3 = C.move(s3, 'A', { type: 'move', from: sq('a7'), to: sq('a8'), promo: 'n' });
assert.equal(s3.b[sq('a8')], 'N'); assert.equal(s3.san[0], 'a8=N');

// Clock: time runs out
let s4 = C.setup(['A', 'B'], { colors: 'first', clock: '180+2' }, { now: 0 });
s4 = C.move(s4, 'A', { type: 'move', from: sq('e2'), to: sq('e4') }, { now: 1000 });
assert.throws(() => C.move(s4, 'A', { type: 'flag' }, { now: 5000 }));
s4 = C.move(s4, 'B', { type: 'flag' }, { now: 1000 + 181000 });
assert.deepEqual(C.result(s4).winners, ['A']);
console.log('chess ok');
