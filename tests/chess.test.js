import assert from 'node:assert/strict';
import { parseFEN, toFEN, perft, legalMoves, toSAN, setup, move, result, START } from '../js/games/chess.js';
import { seeded } from '../js/util.js';

const t0 = Date.now();
// Standard perft suite (https://www.chessprogramming.org/Perft_Results)
const cases = [
  [START, [20, 400, 8902, 197281]],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
  ['r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', [46, 2079, 89890]],
];
for (const [fen, counts] of cases) {
  const p = parseFEN(fen);
  assert.equal(toFEN(p), fen, 'FEN round trip');
  counts.forEach((n, i) => assert.equal(perft(p, i + 1), n, `perft(${i + 1}) ${fen}`));
}

// SAN
const sanOf = (fen, from, to, promo) => {
  const p = parseFEN(fen);
  const m = legalMoves(p).find((x) => x.from === from && x.to === to && (!promo || x.promo === promo));
  return toSAN(p, m);
};
const sq = (n) => (8 - Number(n[1])) * 8 + 'abcdefgh'.indexOf(n[0]);
assert.equal(sanOf(START, sq('g1'), sq('f3')), 'Nf3');
assert.equal(sanOf(START, sq('e2'), sq('e4')), 'e4');
assert.equal(sanOf('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', sq('e1'), sq('g1')), 'O-O');
assert.equal(sanOf('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', sq('e1'), sq('c1')), 'O-O-O');
assert.equal(sanOf('7k/P7/8/8/8/8/8/K7 w - - 0 1', sq('a7'), sq('a8'), 'q'), 'a8=Q+');
assert.equal(sanOf('k7/8/8/8/8/8/8/R3R2K w - - 0 1', sq('a1'), sq('d1')), 'Rad1');
assert.equal(sanOf('7k/8/8/8/R7/8/8/R5K1 w - - 0 1', sq('a1'), sq('a2')), 'R1a2');

// Game flow: fool's mate through the move() API
const rng = seeded(7);
const players = [{ uid: 'A' }, { uid: 'B' }];
let st = setup(players, { color: 'first' }, { rng });
assert.equal(st.w, 'A');
const play = (uid, from, to) => { st = move(st, uid, { type: 'move', from: sq(from), to: sq(to) }, { rng, now: Date.now() }); };
assert.throws(() => play('B', 'e7', 'e5'), /Not your turn/);
play('A', 'f2', 'f3'); play('B', 'e7', 'e5'); play('A', 'g2', 'g4'); play('B', 'd8', 'h4');
assert.deepEqual(st.moves, ['f3', 'e5', 'g4', 'Qh4#']);
assert.equal(st.result.reason, 'checkmate');
assert.deepEqual(result(st).winners, ['B']);

// Threefold repetition
st = setup(players, { color: 'first' }, { rng });
for (let i = 0; i < 2; i++) { play('A', 'g1', 'f3'); play('B', 'g8', 'f6'); play('A', 'f3', 'g1'); play('B', 'f6', 'g8'); }
assert.equal(st.result && st.result.reason, 'repetition');

// Clock: flag claim
st = setup(players, { color: 'first', clock: '3+2' }, { rng });
st = move(st, 'A', { type: 'move', from: sq('e2'), to: sq('e4') }, { rng, now: 1000 });
assert.equal(st.clock.running, true);
assert.throws(() => move(st, 'A', { type: 'flag' }, { rng, now: 2000 }), /not up/);
st = move(st, 'A', { type: 'flag' }, { rng, now: 1000 + 3 * 60000 + 1 });
assert.equal(st.result.reason, 'timeout');
assert.deepEqual(result(st).winners, ['A']);

console.log(`chess ok (${Date.now() - t0} ms)`);
