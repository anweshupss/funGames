import assert from 'node:assert/strict';
import * as G from '../js/games/bluff.js';
import { RANKS } from '../js/cards.js';
import { seeded } from '../js/util.js';

const total = (st) => st.pile.length + st.burned + Object.values(st.hands).reduce((a, h) => a + h.length, 0);

let finished = 0;
for (let seed = 1; seed <= 400; seed++) {
  const rng = seeded(seed);
  const n = 2 + (seed % 9);
  const players = Array.from({ length: n }, (_, i) => ({ uid: 'p' + i }));
  let st = G.setup(players, {}, { rng });
  const size = total(st);
  assert.equal(size, n >= 7 ? 104 : 52);
  const ctx = { rng, now: 0 };
  for (let step = 0; step < 4000 && !G.result(st); step++) {
    // somebody may call bluff on the last play
    if (st.last && rng(5) === 0) {
      const callers = st.order.filter((u) => u !== st.last.uid);
      st = G.move(st, callers[rng(callers.length)], { type: 'call' }, ctx);
    } else {
      const [uid] = G.toAct(st);
      const hand = st.hands[uid];
      if (st.rank && rng(3) === 0) st = G.move(st, uid, { type: 'pass' }, ctx);
      else {
        const k = 1 + rng(Math.min(4, hand.length));
        const pick = hand.slice().sort(() => rng(3) - 1).slice(0, k);
        st = G.move(st, uid, { type: 'play', cards: pick, rank: RANKS[rng(13)] }, ctx);
      }
    }
    st = JSON.parse(JSON.stringify(st));
    assert.equal(total(st), size, 'card count changed');
  }
  if (G.result(st)) finished++;
}
assert.ok(finished >= 390, `only ${finished}/400 games finished`);
console.log(`bluff ok — ${finished}/400 bot games finished`);

// a truthful last play that gets called still wins
{
  const rng = seeded(1);
  let st = G.setup([{ uid: 'a' }, { uid: 'b' }, { uid: 'c' }], { decks: '1' }, { rng });
  st.turn = 0; st.hands.a = ['7S']; st.hands.b = ['2H', '3H']; st.hands.c = ['4D'];
  st = G.move(st, 'a', { type: 'play', cards: ['7S'], rank: '7' }, { rng });
  assert.equal(st.pendingWin, 'a');
  st = G.move(st, 'c', { type: 'call' }, { rng });
  assert.deepEqual(G.result(st).winners, ['a']);
}
// a lying last play that gets called picks the pile up
{
  const rng = seeded(2);
  let st = G.setup([{ uid: 'a' }, { uid: 'b' }], { decks: '1' }, { rng });
  st.turn = 0; st.hands.a = ['7S']; st.hands.b = ['2H'];
  st = G.move(st, 'a', { type: 'play', cards: ['7S'], rank: 'K' }, { rng });
  st = G.move(st, 'b', { type: 'call' }, { rng });
  assert.equal(G.result(st), null);
  assert.equal(st.hands.a.length, 1);
  assert.equal(st.order[st.turn], 'b');
}
console.log('bluff rules ok');
