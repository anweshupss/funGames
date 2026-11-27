import assert from 'node:assert/strict';
import * as G from '../js/games/clash.js';
import { seeded } from '../js/util.js';

const total = (st) => st.draw.length + st.discard.length + Object.values(st.hands).reduce((a, h) => a + h.length, 0);

function botGame(seed, nPlayers, opts) {
  const rng = seeded(seed);
  const players = Array.from({ length: nPlayers }, (_, i) => ({ uid: 'p' + i }));
  let st = G.setup(players, opts, { rng });
  const size = total(st);
  assert.equal(size, opts.mode === 'ruthless' ? 168 : 108);
  const ctx = { rng, now: 0 };
  let steps = 0;
  while (!G.result(st) && steps < 5000) {
    steps++;
    // occasional out-of-turn actions
    if (st.vulnerable && rng(2) === 0) {
      const catcher = st.order.find((u) => u !== st.vulnerable && !st.out[u]);
      st = rng(2) ? G.move(st, catcher, { type: 'catch' }, ctx) : G.move(st, st.vulnerable, { type: 'call' }, ctx);
      if (st.vulnerable) continue;
    }
    const [uid] = G.toAct(st);
    if (st.phase === 'roulette') {
      st = G.move(st, uid, { type: 'roulette', color: G.COLORS[rng(4)] }, ctx);
    } else {
      const options = G.playable(st, uid);
      if (options.length && (st.mustPlay || rng(10) > 0)) {
        const card = options[rng(options.length)];
        const a = { type: 'play', card, lastCard: rng(3) > 0 };
        if (G.isWild(card)) a.color = G.COLORS[rng(4)];
        if (G.val(card) === '7') {
          const others = st.order.filter((u) => u !== uid && !st.out[u]);
          a.target = others[rng(others.length)];
        }
        st = G.move(st, uid, a, ctx);
      } else if (st.drawn) {
        st = G.move(st, uid, { type: 'pass' }, ctx);
      } else {
        st = G.move(st, uid, { type: 'draw' }, ctx);
      }
    }
    st = JSON.parse(JSON.stringify(st)); // same round-trip as the database
    assert.equal(total(st), size, `card count changed at step ${steps}`);
    for (const u of st.order) if (st.out[u]) assert.equal(st.hands[u].length, 0);
    if (!G.result(st)) {
      const [next] = G.toAct(st);
      assert.ok(!st.out[next], 'turn on a knocked-out player');
    }
  }
  return { st, steps };
}

let finished = 0, knockouts = 0;
for (let seed = 1; seed <= 300; seed++) {
  const mode = seed % 2 ? 'ruthless' : 'classic';
  const opts = mode === 'ruthless' ? { mode } : { mode, stack: seed % 3 === 0, sevenZero: seed % 4 === 0, drawToMatch: seed % 5 === 0, strict4: seed % 7 === 0 };
  const { st } = botGame(seed, 2 + (seed % 6), opts);
  if (G.result(st)) finished++;
  knockouts += Object.keys(st.out).length;
}
assert.ok(finished >= 295, `only ${finished}/300 games finished`);
console.log(`clash ok — ${finished}/300 bot games finished, ${knockouts} knockouts`);

// Targeted rule checks
{
  const rng = seeded(3);
  const st = G.setup([{ uid: 'a' }, { uid: 'b' }, { uid: 'c' }], { mode: 'classic' }, { rng });
  st.turn = 0; st.color = 'R'; st.discard = ['R5'];
  st.hands.a = ['RS', 'G1', 'B9'];
  let s = G.move(JSON.parse(JSON.stringify(st)), 'a', { type: 'play', card: 'RS' }, { rng });
  assert.equal(s.order[s.turn], 'c', 'skip jumps one player');
  assert.throws(() => G.move(JSON.parse(JSON.stringify(st)), 'a', { type: 'play', card: 'G1' }, { rng }), /doesn't match/);
  // +2 without stacking: victim draws 2 and is skipped
  st.hands.a = ['RD2', 'G1'];
  const bBefore = st.hands.b.length;
  s = G.move(JSON.parse(JSON.stringify(st)), 'a', { type: 'play', card: 'RD2', lastCard: true }, { rng });
  assert.equal(s.hands.b.length, bBefore + 2);
  assert.equal(s.order[s.turn], 'c');
  // forgetting "last card" can be caught
  s = G.move(JSON.parse(JSON.stringify(st)), 'a', { type: 'play', card: 'RD2' }, { rng });
  assert.equal(s.vulnerable, 'a');
  s = G.move(s, 'c', { type: 'catch' }, { rng });
  assert.equal(s.hands.a.length, 3);
}
{
  // ruthless stacking: +4 on +2 ok, +2 on +4 not ok
  const rng = seeded(5);
  const st = G.setup([{ uid: 'a' }, { uid: 'b' }, { uid: 'c' }], { mode: 'ruthless' }, { rng });
  st.turn = 0; st.color = 'R'; st.discard = ['R5'];
  st.hands.a = ['RD2', 'G1']; st.hands.b = ['KW6', 'BD2', 'Y3']; st.hands.c = ['GD2', 'Y4'];
  let s = G.move(st, 'a', { type: 'play', card: 'RD2' }, { rng });
  assert.equal(s.pending, 2);
  s = G.move(s, 'b', { type: 'play', card: 'KW6', color: 'G' }, { rng });
  assert.equal(s.pending, 8);
  assert.throws(() => G.move(JSON.parse(JSON.stringify(s)), 'c', { type: 'play', card: 'GD2' }, { rng }), /worth 6/);
  const cBefore = s.hands.c.length;
  s = G.move(s, 'c', { type: 'draw' }, { rng });
  assert.equal(s.hands.c.length, cBefore + 8);
  assert.equal(s.order[s.turn], 'a');
  // 25-card knockout
  s.hands.b = Array(24).fill('Y3');
  s.turn = 1; s.pending = 4; s.pendingMin = 4;
  s = G.move(s, 'b', { type: 'draw' }, { rng });
  assert.equal(s.out.b, true);
}
console.log('clash rules ok');
