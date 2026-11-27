import assert from 'node:assert/strict';
import * as G from '../js/games/rummy.js';
import { seeded } from '../js/util.js';

const cs = (s) => s.split(' ');
const T = (s, jr = '9') => G.meldType(cs(s), jr);
assert.equal(T('4H 5H 6H'), 'pure');
assert.equal(T('QS KS AS'), 'pure');
assert.equal(T('AS 2S 3S'), 'pure');
assert.equal(T('KS AS 2S'), null, 'no wrap-around');
assert.equal(T('4H 6H X1'), 'seq');
assert.equal(T('4H 9C 6H'), 'seq', 'wild rank fills the gap');
assert.equal(T('8H 9H TH'), 'pure', 'wild-rank card in its natural place keeps it pure');
assert.equal(T('7S 7H 7D'), 'set');
assert.equal(T('7S 7H 7S'), null, 'no duplicate suits in a set');
assert.equal(T('7S 7H X2 7C'), 'set');
assert.equal(T('7S 7H 7D 7C X1'), null, 'sets have at most 4 cards');
assert.equal(T('4H 5H'), null);

// analyze: a complete hand
const win = cs('4H 5H 6H 7S 8S 9C JD JS JC 2D 2C 2S AD');
// 4-5-6♥ pure, 7♠8♠9♣(wild) seq, J set, 2 set, A♦ left over → not complete
let r = G.analyze(win, '9');
assert.equal(r.valid, false);
const done = cs('4H 5H 6H 7S 8S 9C JD JS JC 2D 2C 2S X1');
r = G.analyze(done, '9');
assert.equal(r.valid, true, 'complete hand is valid');
assert.equal(r.points, 0);
// no pure sequence → everything counts (capped at 80)
r = G.analyze(cs('4H 9C 6H 7S 9D 9S JD JS JC 2D 2C 2S KD'), '9');
assert.equal(r.valid, false);
// pure + second sequence present → only loose cards count
r = G.analyze(cs('4H 5H 6H 7S 8S 9C KD QC 3D 5C 2S 6D AD'), '9');
// best: 4-5-6♥ pure + K♦ A♦ with the wild 9♣ as Q♦; loose 7♠ 8♠ Q♣ 3♦ 5♣ 2♠ 6♦
assert.equal(r.points, 7 + 8 + 10 + 3 + 5 + 2 + 6);

// performance with a joker-heavy hand
const t0 = Date.now();
G.analyze(cs('X1 X2 9C 9D 9S 4H 6S 8D TC QH KS 2C 3D'), '9');
const ms = Date.now() - t0;
assert.ok(ms < 1500, `analyze too slow: ${ms} ms`);

// Bot games: card conservation, rounds end.
let finished = 0;
for (let seed = 1; seed <= 40; seed++) {
  const rng = seeded(seed);
  const n = 2 + (seed % 5);
  let st = G.setup(Array.from({ length: n }, (_, i) => ({ uid: 'p' + i })), {}, { rng });
  const count = () => st.closed.length + st.open.length + Object.values(st.hands).reduce((a, x) => a + x.length, 0) + 1;
  assert.equal(count(), 106);
  for (let step = 0; step < 1500 && !G.result(st); step++) {
    const [u] = G.toAct(st);
    if (st.phase === 'draw') {
      if (rng(60) === 0) st = G.move(st, u, { type: 'drop' }, { rng });
      else {
        try { st = G.move(st, u, { type: 'draw', from: rng(3) ? 'closed' : 'open' }, { rng }); }
        catch { st = G.move(st, u, { type: 'draw', from: 'closed' }, { rng }); }
      }
    } else {
      const hand = st.hands[u];
      // declare if any single discard leaves a winning hand
      let declared = false;
      for (const c of step % 4 === 1 ? hand : []) {
        const rest = hand.slice(); rest.splice(rest.indexOf(c), 1);
        if (G.analyze(rest, st.jr).valid) { st = G.move(st, u, { type: 'declare', card: c }, { rng }); declared = true; break; }
      }
      if (!declared) {
        if (rng(200) === 0) st = G.move(st, u, { type: 'declare', card: hand[0] }, { rng }); // wrong show
        else st = G.move(st, u, { type: 'discard', card: hand[rng(hand.length)] }, { rng });
      }
    }
    st = JSON.parse(JSON.stringify(st));
    if (!G.result(st)) assert.equal(count(), 106, `cards not conserved seed ${seed}`);
  }
  if (G.result(st)) finished++;
}
console.log(`rummy ok — ${finished}/40 random-bot rounds ended (random bots rarely complete hands)`);

// declared result scores everyone
{
  const rng = seeded(4);
  let st = G.setup([{ uid: 'a' }, { uid: 'b' }], {}, { rng });
  st.jr = '9'; st.turn = 0; st.phase = 'discard';
  st.hands.a = cs('4H 5H 6H 7S 8S 9C JD JS JC 2D 2C 2S X1 KD');
  st.hands.b = cs('4C 5C 6C 7D 8D 9D TD KS KH KC 3S 3H 3D');
  st = G.move(st, 'a', { type: 'declare', card: 'KD' }, { rng });
  assert.deepEqual(G.result(st).winners, ['a']);
  assert.equal(st.result.points.b, 0, 'b also had a complete hand');
}
console.log('rummy rules ok');
