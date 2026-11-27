import assert from 'node:assert/strict';
import * as G from '../js/games/gemguild.js';
import { seeded } from '../js/util.js';

assert.equal(G.CARDS.length, 90);
assert.equal(G.CARDS.filter((c) => c.t === 1).length, 40);
assert.equal(G.PATRONS.length, 10);

const tokens = (st) => st.bank.reduce((a, b) => a + b, 0) + st.order.reduce((a, u) => a + st.players[u].tok.reduce((x, y) => x + y, 0), 0);
const cards = (st) => [1, 2, 3].reduce((a, t) => a + st.decks[t].length + st.board[t].length, 0)
  + st.order.reduce((a, u) => a + st.players[u].cards.length + st.players[u].res.length, 0);

let finished = 0, turns = 0;
for (let seed = 1; seed <= 200; seed++) {
  const rng = seeded(seed);
  const n = 2 + (seed % 3);
  let st = G.setup(Array.from({ length: n }, (_, i) => ({ uid: 'p' + i })), {}, { rng });
  const T = tokens(st);
  for (let step = 0; step < 3000 && !G.result(st); step++) {
    const u = G.toAct(st)[0];
    const pl = st.players[u];
    if (st.phase === 'return') {
      const back = [0, 0, 0, 0, 0, 0];
      let ex = pl.tok.reduce((a, b) => a + b, 0) - 10;
      for (let c = 0; c < 6 && ex; c++) { const k = Math.min(ex, pl.tok[c]); back[c] = k; ex -= k; }
      st = G.move(st, u, { type: 'return', tokens: back });
    } else {
      const buyable = [...[1, 2, 3].flatMap((t) => st.board[t]), ...pl.res].filter((id) => G.payment(pl, G.CARDS[id]));
      const tries = [];
      if (buyable.length) tries.push({ type: 'buy', card: buyable.sort((a, b) => G.CARDS[b].p - G.CARDS[a].p)[0] });
      const avail = [0, 1, 2, 3, 4].filter((c) => st.bank[c] > 0);
      if (avail.length) tries.push({ type: 'take', colors: avail.sort(() => rng(3) - 1).slice(0, 3) });
      const big = [0, 1, 2, 3, 4].find((c) => st.bank[c] >= 4);
      if (big != null) tries.push({ type: 'take2', color: big });
      if (rng(6) === 0) tries.unshift({ type: 'reserve', card: st.board[1 + rng(3)][0] });
      tries.push({ type: 'reserve', tier: 1 + rng(3) }, { type: 'pass' });
      let ok = false;
      for (const a of tries) { try { st = G.move(st, u, a); ok = true; break; } catch { /* next */ } }
      assert.ok(ok);
      turns++;
    }
    st = JSON.parse(JSON.stringify(st));
    assert.equal(tokens(st), T, 'tokens not conserved');
    assert.equal(cards(st), 90, 'cards not conserved');
    if (st.phase === 'play') for (const x of st.order) assert.ok(st.players[x].tok.reduce((a, b) => a + b, 0) <= 10);
  }
  if (G.result(st)) finished++;
}
assert.ok(finished >= 195, `only ${finished}/200 finished`);
console.log(`gemguild ok — ${finished}/200 games, ${turns} turns`);

// equal turns: the game ends only when play returns to the first player
{
  const rng = seeded(1);
  let st = G.setup([{ uid: 'a' }, { uid: 'b' }, { uid: 'c' }], {}, { rng });
  const first = st.order[0];
  st.players[st.order[1]].pts = 14;
  st.players[st.order[1]].bonus = [9, 9, 9, 9, 9];
  st.turn = 1;
  st = G.move(st, st.order[1], { type: 'pass' }); // patron visits → 17
  assert.equal(st.final, true);
  assert.equal(G.result(st), null, 'last player still gets a turn');
  st = G.move(st, st.order[2], { type: 'pass' });
  assert.ok(G.result(st), 'ends when play returns to the first player');
  assert.notEqual(st.winners[0], first);
}
console.log('gemguild rules ok');
