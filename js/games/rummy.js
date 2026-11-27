// Indian Rummy (13 cards, points rummy): 2 decks + 2 printed jokers, a wild-joker rank,
// two sequences needed (one pure), drops at 20/40, wrong show 80, points capped at 80.
import { fail, shuffle, removeOne } from '../util.js';
import { deck, cardEl, cardBack, RANKS, rankLabel, SUIT_SYM } from '../cards.js';
import { h, toast, confirmBox } from '../ui.js';

export const meta = {
  id: 'rummy',
  name: 'Indian Rummy',
  minPlayers: 2,
  maxPlayers: 6,
  blurb: '13 cards, two sequences (one pure), wild joker. Points rummy.',
  options: [
    { key: 'openJoker', label: 'Jokers can be picked from the open pile', type: 'toggle', default: false },
  ],
  rules: [
    'Everyone gets 13 cards. One card is turned up: every card of that rank is a wild joker, along with the two printed jokers.',
    'On your turn, draw from the closed pile or take the top open card, then discard one card.',
    'Goal: arrange all 13 cards into sequences and sets. You need at least two sequences, and at least one of them must be pure.',
    'Pure sequence: 3+ cards in a row of one suit, no jokers (e.g. 4♥5♥6♥). Sequence: same, but jokers may fill gaps. Set: 3–4 cards of one rank in different suits; jokers may fill in.',
    'Ace can be low (A-2-3) or high (Q-K-A), but not both (K-A-2 is not allowed).',
    'When your hand is ready, select the card you want to throw and tap Declare. A wrong declaration costs 80 points.',
    'Everyone else scores the cards they couldn’t place (A, K, Q, J, 10 = 10; others face value; jokers 0), up to 80. The app finds each player’s best arrangement automatically.',
    'Drop before drawing your first card: 20 points. Drop later: 40 points.',
  ],
};

// ───────────────────────────── melds & scoring ─────────────────────────────

const NUM = { A: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, T: 10, J: 11, Q: 12, K: 13 };
export const isWild = (c, jr) => c[0] === 'X' || c[0] === jr;
export const points = (c, jr) => (isWild(c, jr) ? 0 : 'AKQJT'.includes(c[0]) ? 10 : Number(c[0]));
const rnum = (c, aceHigh) => (c[0] === 'A' && aceHigh ? 14 : NUM[c[0]]);

function isPure(cards) {
  if (cards.length < 3 || cards.some((c) => c[0] === 'X')) return false;
  const suit = cards[0][1];
  if (!cards.every((c) => c[1] === suit)) return false;
  for (const hi of [false, true]) {
    const r = cards.map((c) => rnum(c, hi)).sort((a, b) => a - b);
    if (r.every((v, i) => v === r[0] + i)) return true;
  }
  return false;
}

function isSeq(cards, jr) {
  if (cards.length < 3 || cards.length > 13) return false;
  const nat = cards.filter((c) => !isWild(c, jr));
  if (!nat.length) return true;
  const suit = nat[0][1];
  if (!nat.every((c) => c[1] === suit)) return false;
  for (const hi of [false, true]) {
    const r = nat.map((c) => rnum(c, hi)).sort((a, b) => a - b);
    if (new Set(r).size !== r.length) continue;
    if (r[r.length - 1] - r[0] + 1 <= cards.length) return true;
  }
  return false;
}

function isSet(cards, jr) {
  if (cards.length < 3 || cards.length > 4) return false;
  const nat = cards.filter((c) => !isWild(c, jr));
  if (!nat.length) return true;
  if (!nat.every((c) => c[0] === nat[0][0])) return false;
  return new Set(nat.map((c) => c[1])).size === nat.length;
}

/** 'pure' | 'seq' | 'set' | null */
export function meldType(cards, jr) {
  if (isPure(cards)) return 'pure';
  if (isSeq(cards, jr)) return 'seq';
  if (isSet(cards, jr)) return 'set';
  return null;
}

/**
 * Best arrangement of a hand. Returns {valid, points, melds:[[cards]], loose:[cards]}.
 * valid: every card fits in melds with ≥2 sequences incl. a pure one (a winning hand).
 * points: deadwood when the sequence rule is met, otherwise every card counts; capped at 80.
 */
export function analyze(hand, jr) {
  const n = hand.length;
  const vals = hand.map((c) => points(c, jr));
  const byLow = Array.from({ length: n }, () => []);
  for (let mask = 1; mask < 1 << n; mask++) {
    let bits = 0, low = -1;
    for (let i = 0; i < n; i++) if (mask & (1 << i)) { bits++; if (low < 0) low = i; }
    if (bits < 3) continue;
    const cards = [];
    for (let i = 0; i < n; i++) if (mask & (1 << i)) cards.push(hand[i]);
    const t = meldType(cards, jr);
    if (t) byLow[low].push({ mask, t });
  }
  const INF = 1e9;
  const memo = new Map();
  const f = (mask, pure, seqs) => {
    if (mask === 0) return pure && seqs >= 2 ? 0 : INF;
    const key = mask * 6 + pure * 3 + seqs;
    const hit = memo.get(key);
    if (hit !== undefined) return hit.v;
    let i = 0;
    while (!(mask & (1 << i))) i++;
    let best = vals[i] + f(mask & ~(1 << i), pure, seqs);
    let choice = null;
    for (const m of byLow[i]) {
      if ((m.mask & mask) !== m.mask) continue;
      const np = pure || m.t === 'pure' ? 1 : 0;
      const ns = Math.min(2, seqs + (m.t === 'set' ? 0 : 1));
      const v = f(mask & ~m.mask, np, ns);
      if (v < best) { best = v; choice = m; }
    }
    memo.set(key, { v: best, choice });
    return best;
  };
  const full = (1 << n) - 1;
  const bestValid = f(full, 0, 0);
  const total = vals.reduce((a, b) => a + b, 0);
  if (bestValid >= INF) return { valid: false, points: Math.min(80, total), melds: [], loose: hand.slice() };
  // rebuild the arrangement
  const melds = [], loose = [];
  let mask = full, pure = 0, seqs = 0;
  while (mask) {
    const { choice } = memo.get(mask * 6 + pure * 3 + seqs) || {};
    if (choice) {
      melds.push(hand.filter((_, i) => choice.mask & (1 << i)));
      pure = pure || choice.t === 'pure' ? 1 : 0;
      seqs = Math.min(2, seqs + (choice.t === 'set' ? 0 : 1));
      mask &= ~choice.mask;
    } else {
      let i = 0;
      while (!(mask & (1 << i))) i++;
      loose.push(hand[i]);
      mask &= ~(1 << i);
    }
  }
  return { valid: bestValid === 0, points: Math.min(80, bestValid), melds, loose };
}

// ───────────────────────────── engine ─────────────────────────────

const cur = (st) => st.order[st.turn];
const active = (st) => st.order.filter((u) => st.dropped[u] == null);
const log = (st, t) => { st.log.push(t); if (st.log.length > 6) st.log.shift(); };

function nextActive(st) {
  const n = st.order.length;
  for (let k = 1; k <= n; k++) {
    const i = (st.turn + k) % n;
    if (st.dropped[st.order[i]] == null) return i;
  }
  return st.turn;
}

function refillClosed(st, rng) {
  if (st.closed.length || st.open.length <= 1) return;
  const top = st.open.pop();
  st.closed = shuffle(st.open, rng);
  st.open = [top];
  log(st, 'The open pile was shuffled into a new closed pile.');
}

function finishByElimination(st) {
  const left = active(st);
  if (left.length !== 1) return false;
  const w = left[0];
  const pts = { ...st.dropped, [w]: 0 };
  st.result = { winner: w, points: pts, melds: {}, how: 'last' };
  log(st, `@${w} is the last player in and wins.`);
  return true;
}

export function setup(players, opts = {}, ctx) {
  const order = players.map((p) => p.uid);
  const cards = shuffle(deck(2, 2), ctx.rng);
  const hands = {};
  for (const u of order) hands[u] = cards.splice(0, 13);
  const cut = cards.pop();
  const jr = cut[0] === 'X' ? 'A' : cut[0];
  const open = [cards.pop()];
  return {
    order, hands, closed: cards, open, cut, jr,
    turn: ctx.rng(order.length), phase: 'draw', drew: {}, dropped: {},
    openJoker: !!opts.openJoker, result: null, log: [], n: 0,
  };
}

export function move(st, uid, a, ctx) {
  if (st.result) fail('This round is over.');
  if (!st.order.includes(uid)) fail('You are watching this game.');
  if (st.dropped[uid] != null) fail('You are out of this round.');
  if (cur(st) !== uid) fail('Not your turn.');
  const hand = st.hands[uid];
  switch (a.type) {
    case 'draw': {
      if (st.phase !== 'draw') fail('You already drew. Discard a card.');
      if (a.from === 'open') {
        const top = st.open[st.open.length - 1];
        if (!top) fail('The open pile is empty.');
        if (!st.openJoker && isWild(top, st.jr)) fail('Jokers can’t be picked from the open pile.');
        hand.push(st.open.pop());
        log(st, `@${uid} took the open card.`);
      } else {
        refillClosed(st, ctx.rng);
        if (!st.closed.length) fail('No cards left to draw.');
        hand.push(st.closed.pop());
        log(st, `@${uid} drew from the closed pile.`);
      }
      st.drew[uid] = true;
      st.phase = 'discard';
      break;
    }
    case 'discard': {
      if (st.phase !== 'discard') fail('Draw a card first.');
      if (!removeOne(hand, a.card)) fail("You don't have that card.");
      st.open.push(a.card);
      log(st, `@${uid} threw away a card.`);
      st.phase = 'draw';
      st.turn = nextActive(st);
      break;
    }
    case 'declare': {
      if (st.phase !== 'discard') fail('Draw a card first, then declare.');
      if (!removeOne(hand, a.card)) fail("You don't have that card.");
      const res = analyze(hand, st.jr);
      if (!res.valid) {
        st.open.push(a.card);
        st.closed.unshift(...hand);
        st.hands[uid] = [];
        st.dropped[uid] = 80;
        st.wrong = { ...(st.wrong || {}), [uid]: true };
        log(st, `@${uid} declared, but the hand wasn’t complete. 80 points, out of the round.`);
        if (!finishByElimination(st)) { st.phase = 'draw'; st.turn = nextActive(st); }
        break;
      }
      const pts = {}, melds = { [uid]: res.melds }, loose = { [uid]: res.loose };
      for (const u of st.order) {
        if (u === uid) { pts[u] = 0; continue; }
        if (st.dropped[u] != null) { pts[u] = st.dropped[u]; continue; }
        const r = analyze(st.hands[u], st.jr);
        pts[u] = r.points;
        melds[u] = r.valid || r.melds.length ? r.melds : [];
        loose[u] = r.loose;
      }
      st.result = { winner: uid, points: pts, melds, loose, how: 'declare', finish: a.card };
      log(st, `@${uid} declared and wins the round!`);
      break;
    }
    case 'drop': {
      if (st.phase !== 'draw') fail('You can only drop before you draw.');
      st.dropped[uid] = st.drew[uid] ? 40 : 20;
      st.closed.unshift(...hand);
      st.hands[uid] = [];
      log(st, `@${uid} dropped (${st.dropped[uid]} points).`);
      if (!finishByElimination(st)) st.turn = nextActive(st);
      break;
    }
    default: fail('Unknown action.');
  }
  st.n++;
  return st;
}

export function removePlayer(st, uid) {
  if (st.result || !st.order.includes(uid) || st.dropped[uid] != null) return st;
  const wasTurn = cur(st) === uid;
  st.dropped[uid] = st.drew[uid] ? 40 : 20;
  st.closed.unshift(...st.hands[uid]);
  st.hands[uid] = [];
  log(st, `@${uid} left the game.`);
  if (!finishByElimination(st) && wasTurn) { st.phase = 'draw'; st.turn = nextActive(st); }
  st.n++;
  return st;
}

export function result(st) { return st.result ? { winners: [st.result.winner] } : null; }
export function describe(st, names) {
  if (!st.result) return '';
  const others = st.order.filter((u) => u !== st.result.winner)
    .map((u) => `${names[u] || 'Player'} ${st.result.points[u]}`).join(', ');
  return `Points this round: ${others}.`;
}
export function toAct(st) { return st.result ? [] : [cur(st)]; }

// ───────────────────────────── view ─────────────────────────────

const V = { root: null, vm: null, sel: [], key: null };
export function reset() { V.sel = []; V.key = null; }
const rerender = () => V.root && render(V.root, V.vm);

// The player's own grouping lives on their device.
function groupsKey(vm) { return `gn_rummy_${vm.gameKey || 'x'}_${vm.me}`; }
function loadGroups(vm, hand) {
  let groups;
  try { groups = JSON.parse(localStorage.getItem(groupsKey(vm))) || null; } catch { groups = null; }
  if (!Array.isArray(groups)) groups = [];
  const pool = hand.slice();
  groups = groups.map((g) => g.filter((c) => { const i = pool.indexOf(c); if (i < 0) return false; pool.splice(i, 1); return true; }))
    .filter((g) => g.length);
  if (pool.length) {
    if (!groups.length) groups = autoSort(pool);
    else groups.push(pool);
  }
  return groups;
}
function saveGroups(vm, groups) { try { localStorage.setItem(groupsKey(vm), JSON.stringify(groups)); } catch { /* storage full or blocked */ } }

function autoSort(cards) {
  const bySuit = { S: [], H: [], C: [], D: [], X: [] };
  for (const c of cards) (c[0] === 'X' ? bySuit.X : bySuit[c[1]]).push(c);
  const order = (c) => NUM[c[0]] || 0;
  return Object.values(bySuit).filter((g) => g.length).map((g) => g.sort((a, b) => order(a) - order(b)));
}

const TYPE_LABEL = { pure: 'Pure sequence', seq: 'Sequence', set: 'Set' };

export function render(root, vm) {
  V.root = root; V.vm = vm;
  const st = vm.state;
  const me = vm.me;
  const names = vm.names;
  const playing = st.order.includes(me) && st.dropped[me] == null && !st.result;
  const hand = st.hands[me] || [];
  const myTurn = playing && cur(st) === me;
  if (V.key !== `${vm.gameKey}:${st.n}`) {
    V.key = `${vm.gameKey}:${st.n}`;
    const pool = hand.slice();
    V.sel = V.sel.filter((s) => { const i = pool.indexOf(s.c); if (i < 0) return false; pool.splice(i, 1); return true; });
  }
  const groups = st.order.includes(me) ? loadGroups(vm, hand) : [];

  const seats = h('div.seats', null, st.order.map((u) => h('div', {
    class: 'seat' + (!st.result && cur(st) === u ? ' turn' : '') + (st.dropped[u] != null ? ' out' : '') + (u === me ? ' me' : ''),
  },
  h('span.seat-name', null, names[u] || '—', vm.online[u] === false ? h('i.off', { title: 'offline' }) : null),
  h('span.seat-meta', null, st.dropped[u] != null ? `${st.wrong && st.wrong[u] ? 'wrong show' : 'dropped'} · ${st.dropped[u]}` : `${st.hands[u].length} cards`))));

  const top = st.open[st.open.length - 1];
  const canDraw = myTurn && st.phase === 'draw';
  const topBlocked = top && !st.openJoker && isWild(top, st.jr);
  const table = h('div.rm-table', null,
    h('button', { class: 'rm-pile', disabled: !canDraw, 'aria-label': `Closed pile, ${st.closed.length} cards`, onclick: () => vm.act({ type: 'draw', from: 'closed' }) },
      cardBack({ count: st.closed.length })),
    h('button', { class: 'rm-pile', disabled: !canDraw || !top || topBlocked, 'aria-label': 'Take the open card', onclick: () => vm.act({ type: 'draw', from: 'open' }) },
      top ? cardEl(top, { wild: isWild(top, st.jr) }) : h('div.pcard.empty', null, 'empty')),
    h('div.rm-joker', null,
      cardEl(st.cut, { small: true }),
      h('small', null, st.cut[0] === 'X' ? 'Aces are jokers' : `${rankLabel(st.jr)}s are jokers`)));

  let status = '';
  if (st.result) status = '';
  else if (!st.order.includes(me)) status = 'You are watching.';
  else if (st.dropped[me] != null) status = 'You are out of this round.';
  else if (myTurn) status = st.phase === 'draw' ? 'Your turn: draw a card.' : 'Discard a card, or declare.';
  else status = `${names[cur(st)] || 'Someone'}'s turn.`;

  // my hand, in groups
  const selKey = (gi, ci) => `${gi}:${ci}`;
  const isSel = (gi, ci) => V.sel.some((s) => s.k === selKey(gi, ci));
  const handEl = h('div.rm-hand', { 'aria-label': 'Your cards' }, groups.map((g, gi) => {
    const t = g.length >= 3 ? meldType(g, st.jr) : null;
    return h('div', { class: 'rm-group' + (t ? ' ok' : '') },
      h('div.rm-cards', null, g.map((c, ci) => cardEl(c, {
        selected: isSel(gi, ci),
        wild: isWild(c, st.jr),
        onClick: () => {
          const k = selKey(gi, ci);
          const i = V.sel.findIndex((s) => s.k === k);
          if (i >= 0) V.sel.splice(i, 1); else V.sel.push({ k, c, gi, ci });
          rerender();
        },
      }))),
      h('small', { class: 'rm-label' + (t ? ' ok' : '') }, t ? TYPE_LABEL[t] : g.length >= 3 ? 'Not a meld' : ' '));
  }));

  const selected = V.sel.map((s) => s.c);
  const tools = h('div.actions');
  if (st.order.includes(me) && !st.result && st.dropped[me] == null) {
    tools.append(
      h('button.btn.ghost.small', {
        disabled: selected.length < 1,
        onclick: () => {
          const pick = new Set(V.sel.map((s) => s.k));
          const rest = groups.map((g, gi) => g.filter((_, ci) => !pick.has(selKey(gi, ci)))).filter((g) => g.length);
          saveGroups(vm, [...rest, selected]);
          V.sel = [];
          rerender();
        },
      }, 'Group'),
      h('button.btn.ghost.small', { onclick: () => { saveGroups(vm, autoSort(hand)); V.sel = []; rerender(); } }, 'Sort by suit'));
    if (myTurn && st.phase === 'discard') {
      tools.append(
        h('button.btn', {
          disabled: selected.length !== 1,
          onclick: () => { const c = selected[0]; V.sel = []; vm.act({ type: 'discard', card: c }); },
        }, selected.length === 1 ? 'Discard' : 'Pick 1 card to discard'),
        h('button.btn.dark', {
          disabled: selected.length !== 1,
          onclick: async () => {
            const c = selected[0];
            const rest = hand.slice();
            removeOne(rest, c);
            const check = analyze(rest, st.jr);
            const ok = await confirmBox('Declare?',
              check.valid ? 'Your hand looks complete. Declare and win the round?' : 'Your hand doesn’t look complete. A wrong declaration costs 80 points. Declare anyway?',
              'Declare');
            if (ok) { V.sel = []; vm.act({ type: 'declare', card: c }); }
          },
        }, 'Declare'));
    }
    if (myTurn && st.phase === 'draw') {
      tools.append(h('button.btn.ghost.small', {
        onclick: async () => {
          const pts = st.drew[me] ? 40 : 20;
          if (await confirmBox('Drop out of this round?', `You take ${pts} points.`, 'Drop')) vm.act({ type: 'drop' });
        },
      }, `Drop (${st.drew[me] ? 40 : 20})`));
    }
  }

  let summary = null;
  if (st.result) {
    summary = h('div.rm-summary', null, st.order.map((u) => {
      const m = st.result.melds[u] || [];
      const lo = (st.result.loose || {})[u] || [];
      return h('div.rm-row', null,
        h('p', null, h('b', null, names[u] || 'Player'), ` — ${st.result.points[u] ?? 0} points`, u === st.result.winner ? ' (winner)' : ''),
        m.length || lo.length ? h('div.rm-melds', null,
          m.map((g) => h('div.rm-meld', null, g.map((c) => cardEl(c, { small: true, wild: isWild(c, st.jr) })))),
          lo.length ? h('div.rm-meld.loose', { title: 'Unmatched' }, lo.map((c) => cardEl(c, { small: true, dim: points(c, st.jr) > 0, wild: isWild(c, st.jr) }))) : null) : null);
    }));
  }

  root.replaceChildren(h('div.rummy', null,
    seats, table,
    status ? h('p', { class: 'status' + (myTurn ? ' mine' : '') }, status) : null,
    summary,
    st.order.includes(me) && st.dropped[me] == null && !st.result ? handEl : null,
    tools,
    st.log.length ? h('ul.log', null, st.log.slice(-3).map((l) => h('li', null, vm.fmt(l)))) : null));
}
