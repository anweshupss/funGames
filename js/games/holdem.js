// Texas Hold'em, no limit, play chips. Side pots, split pots, blinds that rise.
import { fail, shuffle } from '../util.js';
import { deck, cardEl, cardBack } from '../cards.js';
import { h } from '../ui.js';

export const meta = {
  id: 'holdem',
  name: "Texas Hold'em",
  minPlayers: 2,
  maxPlayers: 9,
  blurb: 'No-limit poker with play chips. Last one holding chips wins.',
  options: [
    { key: 'chips', label: 'Starting chips', type: 'select', default: '1000', choices: [['500', '500'], ['1000', '1,000'], ['2000', '2,000'], ['5000', '5,000']] },
    { key: 'blinds', label: 'Blinds', type: 'select', default: '10', choices: [['5', '5 / 10'], ['10', '10 / 20'], ['25', '25 / 50'], ['50', '50 / 100']] },
    { key: 'levels', label: 'Blinds double every 10 hands', type: 'toggle', default: true },
  ],
  rules: [
    'Everyone gets two private cards. Five shared cards come out in stages: the flop (3), the turn (1) and the river (1).',
    'Make the best five-card hand from your two cards and the five on the table.',
    'Betting goes around after each stage: fold, check, call, or raise. Raises must be at least as big as the last raise. You can go all-in at any time.',
    'Hand ranks, high to low: straight flush, four of a kind, full house, flush, straight, three of a kind, two pair, pair, high card.',
    'If you go all-in, you can only win what you put in from each opponent; the rest forms a side pot.',
    'Run out of chips and you are out. Last player with chips wins.',
  ],
};

// ───────────────────────────── hand evaluation ─────────────────────────────

const RV = { 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, T: 10, J: 11, Q: 12, K: 13, A: 14 };
export const HAND_NAMES = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];

export function eval5(cards) {
  const r = cards.map((c) => RV[c[0]]).sort((a, b) => b - a);
  const flush = cards.every((c) => c[1] === cards[0][1]);
  let straightHigh = 0;
  if (new Set(r).size === 5) {
    if (r[0] - r[4] === 4) straightHigh = r[0];
    else if (r[0] === 14 && r[1] === 5) straightHigh = 5; // A-2-3-4-5
  }
  const counts = {};
  for (const v of r) counts[v] = (counts[v] || 0) + 1;
  const g = Object.entries(counts).map(([v, c]) => [c, Number(v)]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  if (straightHigh && flush) return [8, straightHigh];
  if (g[0][0] === 4) return [7, g[0][1], g[1][1]];
  if (g[0][0] === 3 && g[1][0] === 2) return [6, g[0][1], g[1][1]];
  if (flush) return [5, ...r];
  if (straightHigh) return [4, straightHigh];
  if (g[0][0] === 3) return [3, g[0][1], ...g.slice(1).map((x) => x[1])];
  if (g[0][0] === 2 && g[1][0] === 2) return [2, g[0][1], g[1][1], g[2][1]];
  if (g[0][0] === 2) return [1, g[0][1], ...g.slice(1).map((x) => x[1])];
  return [0, ...r];
}

export function cmpScore(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (d) return d;
  }
  return 0;
}

export function bestHand(cards) {
  let best = null, bestCards = null;
  const n = cards.length;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++)
    for (let d = c + 1; d < n; d++) for (let e = d + 1; e < n; e++) {
      const five = [cards[a], cards[b], cards[c], cards[d], cards[e]];
      const s = eval5(five);
      if (!best || cmpScore(s, best) > 0) { best = s; bestCards = five; }
    }
  return { score: best, cards: bestCards, name: HAND_NAMES[best[0]] };
}

// ───────────────────────────── engine ─────────────────────────────

const log = (st, t) => { st.log.push(t); if (st.log.length > 6) st.log.shift(); };
const live = (st) => st.order.filter((u) => !st.out[u]);

function nextSeat(st, from, ok) {
  const n = st.order.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    if (ok(st.order[i])) return i;
  }
  return -1;
}
const canAct = (st, u) => st.inHand.includes(u) && !st.folded[u] && !st.allin[u];
const nextActor = (st, from) => nextSeat(st, from, (u) => canAct(st, u));
const nextLive = (st, from) => nextSeat(st, from, (u) => !st.out[u]);
export const potSize = (st) => Object.values(st.total || {}).reduce((a, b) => a + b, 0);

function put(st, u, amt) {
  amt = Math.max(0, Math.min(amt, st.chips[u]));
  st.chips[u] -= amt;
  st.bet[u] = (st.bet[u] || 0) + amt;
  st.total[u] = (st.total[u] || 0) + amt;
  if (st.chips[u] === 0) st.allin[u] = true;
}

function startHand(st, rng, first) {
  for (const u of st.order) if (!st.out[u] && st.chips[u] <= 0) { st.out[u] = true; log(st, `@${u} is out of chips.`); }
  const players = live(st);
  if (players.length < 2) { st.winner = players[0] || null; st.stage = 'over'; st.toAct = -1; return; }
  st.hand += 1;
  const level = st.levels ? Math.floor((st.hand - 1) / 10) : 0;
  st.sb = st.sb0 * 2 ** level;
  st.bb = st.sb * 2;
  if (!first || st.out[st.order[st.button]]) st.button = nextLive(st, st.button);
  st.deck = shuffle(deck(1), rng);
  Object.assign(st, { board: [], holes: {}, bet: {}, total: {}, folded: {}, allin: {}, acted: {}, results: null, stage: 'preflop', inHand: players.slice() });
  for (const u of players) st.holes[u] = [st.deck.pop(), st.deck.pop()];
  const sbIdx = players.length === 2 ? st.button : nextLive(st, st.button);
  const bbIdx = nextLive(st, sbIdx);
  st.sbSeat = sbIdx;
  st.bbSeat = bbIdx;
  put(st, st.order[sbIdx], st.sb);
  put(st, st.order[bbIdx], st.bb);
  st.curBet = st.bb;
  st.minRaise = st.bb;
  log(st, `Hand ${st.hand} — blinds ${st.sb}/${st.bb}.`);
  st.toAct = nextActor(st, bbIdx);
  if (st.toAct < 0 || bettingDone(st)) advanceStreet(st);
}

function bettingDone(st) {
  const alive = st.inHand.filter((u) => !st.folded[u]);
  if (alive.length <= 1) return true;
  const can = alive.filter((u) => !st.allin[u]);
  if (!can.length) return true;
  if (can.length === 1 && (st.bet[can[0]] || 0) >= st.curBet) return true;
  return can.every((u) => st.acted[u] && (st.bet[u] || 0) === st.curBet);
}

function awardUncontested(st, u) {
  const pot = potSize(st);
  st.chips[u] += pot;
  st.results = { pots: [{ amount: pot, winners: [u], hand: null }], shown: {}, best: {} };
  st.stage = 'done';
  st.toAct = -1;
  log(st, `@${u} takes the pot of ${pot}.`);
}

function buildPots(st) {
  const contrib = Object.entries(st.total).filter(([, v]) => v > 0);
  const levels = [...new Set(contrib.map(([, v]) => v))].sort((a, b) => a - b);
  const pots = [];
  let prev = 0;
  for (const L of levels) {
    let amount = 0;
    for (const [, v] of contrib) amount += Math.min(v, L) - Math.min(v, prev);
    const eligible = contrib.filter(([u, v]) => v >= L && !st.folded[u]).map(([u]) => u);
    const last = pots[pots.length - 1];
    if (amount > 0) {
      if (last && last.eligible.join() === eligible.join()) last.amount += amount;
      else pots.push({ amount, eligible });
    }
    prev = L;
  }
  return pots;
}

function showdown(st) {
  const alive = st.inHand.filter((u) => !st.folded[u]);
  const best = Object.fromEntries(alive.map((u) => [u, bestHand([...st.holes[u], ...st.board])]));
  const fromButton = [];
  for (let k = 1; k <= st.order.length; k++) fromButton.push(st.order[(st.button + k) % st.order.length]);
  const pots = [];
  for (const pot of buildPots(st)) {
    const el = pot.eligible.length ? pot.eligible : alive;
    let top = null, winners = [];
    for (const u of el) {
      const c = top ? cmpScore(best[u].score, top) : 1;
      if (c > 0) { top = best[u].score; winners = [u]; } else if (c === 0) winners.push(u);
    }
    const share = Math.floor(pot.amount / winners.length);
    let rem = pot.amount - share * winners.length;
    for (const u of fromButton.filter((x) => winners.includes(x))) {
      st.chips[u] += share + (rem > 0 ? 1 : 0);
      if (rem > 0) rem--;
    }
    pots.push({ amount: pot.amount, winners, hand: best[winners[0]].name });
    log(st, `${winners.map((u) => '@' + u).join(' & ')} win${winners.length > 1 ? '' : 's'} ${pot.amount} with ${best[winners[0]].name.toLowerCase()}.`);
  }
  st.results = {
    pots,
    shown: Object.fromEntries(alive.map((u) => [u, st.holes[u]])),
    best: Object.fromEntries(alive.map((u) => [u, { name: best[u].name, cards: best[u].cards }])),
  };
  st.stage = 'done';
  st.toAct = -1;
}

function advanceStreet(st) {
  for (;;) {
    const alive = st.inHand.filter((u) => !st.folded[u]);
    if (alive.length === 1) { awardUncontested(st, alive[0]); return; }
    st.bet = {};
    st.curBet = 0;
    st.minRaise = st.bb;
    st.acted = {};
    if (st.stage === 'preflop') { st.board.push(st.deck.pop(), st.deck.pop(), st.deck.pop()); st.stage = 'flop'; }
    else if (st.stage === 'flop') { st.board.push(st.deck.pop()); st.stage = 'turn'; }
    else if (st.stage === 'turn') { st.board.push(st.deck.pop()); st.stage = 'river'; }
    else { showdown(st); return; }
    const can = alive.filter((u) => !st.allin[u]);
    if (can.length >= 2) { st.toAct = nextActor(st, st.button); return; }
  }
}

export function setup(players, opts = {}, ctx) {
  const order = players.map((p) => p.uid);
  const st = {
    order,
    chips: Object.fromEntries(order.map((u) => [u, Number(opts.chips || 1000)])),
    out: {}, button: ctx.rng(order.length), sb0: Number(opts.blinds || 10),
    levels: opts.levels !== false, hand: 0, winner: null, log: [], n: 0,
  };
  startHand(st, ctx.rng, true);
  return st;
}

function afterAction(st) {
  const alive = st.inHand.filter((u) => !st.folded[u]);
  if (alive.length === 1) { awardUncontested(st, alive[0]); return; }
  if (bettingDone(st)) advanceStreet(st);
  else st.toAct = nextActor(st, st.toAct);
}

export function move(st, uid, a, ctx) {
  if (st.winner || st.stage === 'over') fail('The game is over.');
  if (!st.order.includes(uid)) fail('You are watching this game.');
  if (a.type === 'next') {
    if (st.stage !== 'done') fail('This hand is still going.');
    if (a.hand != null && a.hand !== st.hand) fail('The next hand already started.');
    startHand(st, ctx.rng, false);
    st.n++;
    return st;
  }
  if (st.stage === 'done') fail('This hand is over.');
  if (st.order[st.toAct] !== uid) fail('Not your turn.');
  const toCall = st.curBet - (st.bet[uid] || 0);
  switch (a.type) {
    case 'fold':
      st.folded[uid] = true;
      log(st, `@${uid} folds.`);
      break;
    case 'check':
      if (toCall > 0) fail(`Call ${toCall} or fold.`);
      st.acted[uid] = true;
      log(st, `@${uid} checks.`);
      break;
    case 'call':
      if (toCall <= 0) fail('Nothing to call. Check instead.');
      put(st, uid, toCall);
      st.acted[uid] = true;
      log(st, st.allin[uid] ? `@${uid} calls all-in.` : `@${uid} calls ${toCall}.`);
      break;
    case 'raise':
    case 'allin': {
      const max = (st.bet[uid] || 0) + st.chips[uid];
      const to = a.type === 'allin' ? max : Math.floor(Number(a.to));
      if (!Number.isFinite(to)) fail('Choose an amount.');
      if (to > max) fail("You don't have that many chips.");
      if (to <= st.curBet) {
        if (a.type !== 'allin') fail(`Raise to more than ${st.curBet}.`);
        put(st, uid, st.chips[uid]);
        st.acted[uid] = true;
        log(st, `@${uid} calls all-in.`);
        break;
      }
      const by = to - st.curBet;
      if (by < st.minRaise && to < max) fail(`The smallest raise is to ${st.curBet + st.minRaise}.`);
      const opening = st.curBet === 0;
      put(st, uid, to - (st.bet[uid] || 0));
      if (by >= st.minRaise) { st.minRaise = by; st.acted = {}; }
      st.curBet = to;
      st.acted[uid] = true;
      log(st, st.allin[uid] ? `@${uid} is all-in for ${to}.` : `@${uid} ${opening ? 'bets' : 'raises to'} ${to}.`);
      break;
    }
    default: fail('Unknown action.');
  }
  afterAction(st);
  st.n++;
  return st;
}

export function removePlayer(st, uid, ctx) {
  if (st.winner || !st.order.includes(uid)) return st;
  st.out[uid] = true;
  log(st, `@${uid} left the table.`);
  if (st.stage !== 'done' && st.inHand.includes(uid) && !st.folded[uid]) {
    st.folded[uid] = true;
    if (st.order[st.toAct] === uid || bettingDone(st)) afterAction(st);
  }
  const stillIn = st.order.filter((u) => !st.out[u]);
  if (stillIn.length === 1 && st.stage === 'done') { st.winner = stillIn[0]; st.stage = 'over'; }
  st.n++;
  return st;
}

export function result(st) { return st.winner ? { winners: [st.winner] } : null; }
export function describe(st, names) { return st.winner ? `${names[st.winner] || 'Someone'} has every chip at the table.` : ''; }
export function toAct(st) { return st.stage === 'done' || st.stage === 'over' || st.toAct < 0 ? [] : [st.order[st.toAct]]; }

// ───────────────────────────── view ─────────────────────────────

const V = { root: null, vm: null, raise: null, timer: null, raiseOpen: false };
export function reset() { clearTimeout(V.timer); V.timer = null; V.raise = null; V.raiseOpen = false; }
const fmt = (n) => Number(n).toLocaleString('en-US');
const rerender = () => V.root && render(V.root, V.vm);

export function render(root, vm) {
  V.root = root; V.vm = vm;
  const st = vm.state;
  const me = vm.me;
  const names = vm.names;
  const seated = st.order.includes(me);
  const inHand = seated && st.inHand.includes(me);
  const myTurn = st.stage !== 'done' && st.stage !== 'over' && st.order[st.toAct] === me;
  const shown = st.results?.shown || {};

  const seats = h('div.seats.pk-seats', null, st.order.map((u, i) => {
    const tags = [];
    if (i === st.button) tags.push(h('span.chip-tag.dealer', { title: 'Dealer' }, 'D'));
    if (st.stage !== 'over' && i === st.sbSeat && st.inHand.includes(u)) tags.push(h('span.chip-tag', null, 'SB'));
    if (st.stage !== 'over' && i === st.bbSeat && st.inHand.includes(u)) tags.push(h('span.chip-tag', null, 'BB'));
    const state = st.out[u] ? 'out' : st.folded[u] ? 'folded' : st.allin[u] ? 'all-in' : '';
    return h('div', { class: 'seat pk-seat' + (st.order[st.toAct] === u && st.stage !== 'done' ? ' turn' : '') + (st.folded[u] || st.out[u] ? ' out' : '') + (u === me ? ' me' : '') },
      h('span.seat-name', null, names[u] || '—', vm.online[u] === false ? h('i.off', { title: 'offline' }) : null),
      h('span.seat-meta', null, `${fmt(st.chips[u])} chips`),
      h('span.pk-tags', null, tags, state ? h('span.chip-tag.state', null, state) : null),
      st.bet[u] ? h('span.pk-bet', null, fmt(st.bet[u])) : null,
      shown[u] && u !== me ? h('div.pk-shown', null, shown[u].map((c) => cardEl(c, { small: true })), h('small', null, st.results.best[u]?.name)) : null);
  }));

  const slots = [];
  for (let i = 0; i < 5; i++) slots.push(st.board[i] ? cardEl(st.board[i]) : h('div.pcard.empty', { 'aria-hidden': 'true' }));
  const table = h('div.pk-table', null,
    h('div.pk-board', { 'aria-label': 'Table cards' }, slots),
    h('p.pk-pot', null, `Pot ${fmt(potSize(st))}`, st.stage !== 'done' && st.stage !== 'over' ? h('small', null, ` · ${st.stage}`) : null, h('small', null, ` · blinds ${st.sb}/${st.bb}`)));

  let mine = null;
  if (inHand) {
    const myBest = st.board.length >= 3 ? bestHand([...st.holes[me], ...st.board]).name : null;
    mine = h('div.pk-mine', null,
      h('div.row', null, st.holes[me].map((c) => cardEl(c, { dim: st.folded[me] }))),
      h('div.pk-me-info', null,
        h('b', null, `${fmt(st.chips[me])} chips`),
        st.folded[me] ? h('small', null, 'You folded') : myBest ? h('small', null, myBest) : null));
  }

  let status = '';
  if (st.stage === 'over') status = '';
  else if (st.stage === 'done') status = 'Hand over.';
  else if (myTurn) status = 'Your turn.';
  else if (!seated) status = 'You are watching.';
  else if (st.out[me]) status = 'You are out of chips.';
  else status = `${names[st.order[st.toAct]] || 'Someone'} to act.`;

  const actions = h('div.actions');
  if (myTurn) {
    const toCall = st.curBet - (st.bet[me] || 0);
    const max = (st.bet[me] || 0) + st.chips[me];
    const minTo = Math.min(max, st.curBet + st.minRaise);
    if (V.raise == null || V.raise < minTo || V.raise > max) V.raise = minTo;
    actions.append(
      h('button.btn.ghost', { onclick: () => vm.act({ type: 'fold' }) }, 'Fold'),
      toCall > 0
        ? h('button.btn', { onclick: () => vm.act({ type: 'call' }) }, toCall >= st.chips[me] ? `Call all-in ${fmt(st.chips[me])}` : `Call ${fmt(toCall)}`)
        : h('button.btn', { onclick: () => vm.act({ type: 'check' }) }, 'Check'));
    if (max > st.curBet) {
      actions.append(h('button.btn.dark', { onclick: () => { V.raiseOpen = !V.raiseOpen; rerender(); } }, st.curBet === 0 ? 'Bet…' : 'Raise…'));
      if (V.raiseOpen) {
        const pot = potSize(st);
        const preset = (label, v) => h('button.btn.ghost.small', { onclick: () => { V.raise = Math.max(minTo, Math.min(max, v)); rerender(); } }, label);
        const valueEl = h('b.pk-raise-val', null, fmt(V.raise));
        const slider = h('input', {
          type: 'range', min: minTo, max, step: Math.max(1, Math.min(st.bb, max - minTo || 1)), value: V.raise,
          'aria-label': 'Raise amount',
          oninput: (e) => { V.raise = Number(e.target.value); valueEl.textContent = fmt(V.raise); },
        });
        actions.append(h('div.pk-raise', null,
          h('div.row.wrap.center', null, preset('Min', minTo), preset('½ pot', st.curBet + Math.floor(pot / 2)), preset('Pot', st.curBet + pot), preset('All-in', max)),
          slider,
          h('div.row.center', null,
            valueEl,
            h('button.btn', { onclick: () => { V.raiseOpen = false; vm.act(V.raise >= max ? { type: 'allin' } : { type: 'raise', to: V.raise }); } },
              V.raise >= max ? 'All-in' : st.curBet === 0 ? 'Bet' : 'Raise to'))));
      }
    }
  } else V.raiseOpen = false;

  let results = null;
  clearTimeout(V.timer);
  if (st.stage === 'done' && st.results) {
    results = h('div.pk-results', null,
      st.results.pots.map((p, i) => h('p', null,
        st.results.pots.length > 1 ? h('small', null, i === 0 ? 'Main pot ' : `Side pot ${i} `) : null,
        h('b', null, p.winners.map((u) => (u === me ? 'You' : names[u] || 'Someone')).join(' & ')),
        ` win${p.winners.length === 1 && p.winners[0] !== me ? 's' : ''} ${fmt(p.amount)}`,
        p.hand ? ` with ${p.hand.toLowerCase()}` : '')),
      seated ? h('button.btn', { onclick: () => vm.act({ type: 'next', hand: st.hand }, { quiet: true }) }, 'Next hand') : null,
      h('p.fine', null, 'Next hand starts in a few seconds.'));
    if (seated) V.timer = setTimeout(() => vm.act({ type: 'next', hand: st.hand }, { quiet: true }), 9000);
  }

  root.replaceChildren(h('div.holdem', null,
    seats, table, results,
    status ? h('p', { class: 'status' + (myTurn ? ' mine' : '') }, status) : null,
    mine, actions,
    st.log.length ? h('ul.log', null, st.log.slice(-3).map((l) => h('li', null, vm.fmt(l)))) : null));
}
