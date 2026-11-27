import assert from 'node:assert/strict';
import * as G from '../js/games/holdem.js';
import { seeded } from '../js/util.js';

const best = (s) => G.bestHand(s.split(' '));
const cat = (s) => best(s).name;
assert.equal(cat('AS KS QS JS TS 2D 3C'), 'Straight flush');
assert.equal(cat('AS 2S 3S 4S 5S 9D 9C'), 'Straight flush');
assert.equal(cat('9S 9H 9D 9C 2S 3D 4C'), 'Four of a kind');
assert.equal(cat('9S 9H 9D 2C 2S 3D 4C'), 'Full house');
assert.equal(cat('AS 9S 7S 4S 2S KD QC'), 'Flush');
assert.equal(cat('AD 2S 3C 4H 5S 9D KC'), 'Straight');
assert.equal(cat('9S 9H 9D 2C 5S KD 4C'), 'Three of a kind');
assert.equal(cat('9S 9H 2D 2C 5S KD 4C'), 'Two pair');
assert.equal(cat('9S 9H 2D 7C 5S KD 4C'), 'Pair');
assert.equal(cat('AS QH 2D 7C 5S 9D 4C'), 'High card');
// comparisons
const cmp = (a, b) => Math.sign(G.cmpScore(best(a).score, best(b).score));
assert.equal(cmp('AS AH KD QC 2S 3D 7C', 'AD AC KS JC 2D 3H 7S'), 1, 'kicker');
assert.equal(cmp('2S 3H 4D 5C AS 9D KC', '2D 3D 4C 5H 6S 9C KS'), -1, 'wheel below six-high straight');
assert.equal(cmp('KS KH 2D 2C 9S 3D 4C', 'KD KC 2S 2H 9H 3H 4D'), 0, 'split');
assert.equal(cmp('TS TH 9D 9C 2S 2D AC', 'TD TC 9S 9H 3S 3D KC'), 1, 'two pair kicker uses best five');

// Bot games: chips are conserved, games end.
let finished = 0;
for (let seed = 1; seed <= 150; seed++) {
  const rng = seeded(seed);
  const n = 2 + (seed % 8);
  const players = Array.from({ length: n }, (_, i) => ({ uid: 'p' + i }));
  let st = G.setup(players, { chips: '500', blinds: '25', levels: true }, { rng });
  const totalChips = 500 * n;
  const ctx = { rng, now: 0 };
  for (let step = 0; step < 20000 && !G.result(st); step++) {
    if (st.stage === 'done') { st = G.move(st, st.order[0], { type: 'next', hand: st.hand }, ctx); continue; }
    const [u] = G.toAct(st);
    const toCall = st.curBet - (st.bet[u] || 0);
    const r = rng(10);
    let a;
    if (r === 0) a = { type: 'fold' };
    else if (r === 1) a = { type: 'allin' };
    else if (r <= 3) a = { type: 'raise', to: st.curBet + st.minRaise + rng(3) * st.bb };
    else a = toCall > 0 ? { type: 'call' } : { type: 'check' };
    try { st = G.move(st, u, a, ctx); }
    catch { st = G.move(st, u, toCall > 0 ? { type: 'call' } : { type: 'check' }, ctx); }
    st = JSON.parse(JSON.stringify(st));
    const sum = Object.values(st.chips).reduce((x, y) => x + y, 0) + (st.stage === 'done' ? 0 : G.potSize(st));
    assert.equal(sum, totalChips, `chips not conserved (seed ${seed}, step ${step})`);
    for (const v of Object.values(st.chips)) assert.ok(v >= 0, 'negative chips');
  }
  if (G.result(st)) finished++;
}
assert.ok(finished >= 145, `only ${finished}/150 games finished`);
console.log(`holdem ok — ${finished}/150 bot games finished`);

// Side pot: short all-in can only win what it covered
{
  const rng = seeded(9);
  let st = G.setup([{ uid: 'a' }, { uid: 'b' }, { uid: 'c' }], { chips: '1000', blinds: '10', levels: false }, { rng });
  // force a known situation at the start of a hand
  st.chips = { a: 100, b: 1000, c: 1000 };
  st.stage = 'done';
  st = G.move(st, 'a', { type: 'next', hand: st.hand }, { rng });
  const actor = () => st.order[st.toAct];
  // everybody goes all-in or calls
  for (let i = 0; i < 6 && st.stage !== 'done'; i++) {
    const u = actor();
    st = G.move(st, u, { type: u === 'a' ? 'allin' : (st.curBet - (st.bet[u] || 0) > 0 ? 'call' : 'check') }, { rng });
  }
  // run the board out
  while (st.stage !== 'done') st = G.move(st, actor(), { type: 'check' }, { rng });
  const total = st.chips.a + st.chips.b + st.chips.c;
  assert.equal(total, 2100);
  assert.ok(st.chips.a <= 300, 'short stack can win at most 3x its stake');
  assert.ok(st.results.pots.length >= 1);
}
console.log('holdem rules ok');
