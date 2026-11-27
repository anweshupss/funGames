// Bluff: play cards face down claiming a rank; anyone can call "Bluff!" on the last play.
import { fail, shuffle, removeAll } from '../util.js';
import { deck, RANKS, rankLabel, rankName, cardEl, cardBack, sortCards, rankOf } from '../cards.js';
import { h, toast } from '../ui.js';

export const meta = {
  id: 'bluff',
  name: 'Bluff',
  minPlayers: 2,
  maxPlayers: 10,
  blurb: 'Put cards down face-down and lie about them. Call out the liars.',
  options: [
    { key: 'decks', label: 'Decks', type: 'select', default: 'auto',
      choices: [['auto', 'Auto (2 decks for 7+ players)'], ['1', '1 deck'], ['2', '2 decks']] },
  ],
  rules: [
    'All cards are dealt out. Get rid of all of yours to win.',
    'Whoever starts a round puts 1–4 cards face down and names a rank. Everyone after must play cards "of that rank" or pass.',
    'You can lie. Anyone can tap "Bluff!" on the most recent play before the next player moves.',
    'Caught lying? You pick up the whole pile. Called a truthful play? You pick it up. Whoever wins the call starts the next round.',
    'If everyone passes back to the last player, the pile is cleared and that player starts a new round.',
    'Your last cards can still be challenged — you win once the next player moves without calling you.',
  ],
};

const cur = (st) => st.order[st.turn];
const withCards = (st) => st.order.filter((u) => st.hands[u].length > 0);

function log(st, t) { st.log.push(t); if (st.log.length > 6) st.log.shift(); }

function nextWithCards(st, from) {
  const n = st.order.length;
  let i = from;
  for (let k = 0; k < n; k++) {
    i = (i + 1) % n;
    if (st.hands[st.order[i]].length > 0) return i;
  }
  return from;
}

export function setup(players, opts = {}, ctx) {
  const order = players.map((p) => p.uid);
  const copies = opts.decks === '2' ? 2 : opts.decks === '1' ? 1 : order.length >= 7 ? 2 : 1;
  const d = shuffle(deck(copies), ctx.rng);
  const hands = Object.fromEntries(order.map((u) => [u, []]));
  d.forEach((c, i) => hands[order[i % order.length]].push(c));
  return {
    order, hands, pile: [], rank: null, turn: ctx.rng(order.length),
    last: null, passes: 0, reveal: null, pendingWin: null, winner: null,
    burned: 0, log: [], n: 0,
  };
}

function newRound(st, starterUid) {
  st.rank = null;
  st.last = null;
  st.passes = 0;
  let idx = st.order.indexOf(starterUid);
  if (!st.hands[starterUid].length) idx = nextWithCards(st, idx);
  st.turn = idx;
}

function settlePendingWin(st) {
  if (!st.pendingWin) return false;
  st.winner = st.pendingWin;
  log(st, `Nobody called it — @${st.winner} is out of cards and wins!`);
  return true;
}

export function move(st, uid, a, ctx) {
  if (st.winner) fail('The game is over.');
  if (!st.order.includes(uid)) fail('You are watching this game.');
  switch (a.type) {
    case 'play': {
      if (cur(st) !== uid) fail('Not your turn.');
      if (settlePendingWin(st)) break;
      const cards = Array.isArray(a.cards) ? a.cards : [];
      if (cards.length < 1 || cards.length > 4) fail('Play 1 to 4 cards.');
      const rank = st.rank || a.rank;
      if (!RANKS.includes(rank)) fail('Name a rank to start the round.');
      if (!removeAll(st.hands[uid], cards)) fail("You don't have those cards.");
      st.rank = rank;
      st.pile.push(...cards);
      st.last = { uid, n: cards.length, cards };
      st.passes = 0;
      st.reveal = null;
      log(st, `@${uid} put down ${cards.length} × ${rankName(rank)}.`);
      if (!st.hands[uid].length) {
        st.pendingWin = uid;
        log(st, `@${uid} has no cards left — call now or they win!`);
      }
      st.turn = nextWithCards(st, st.turn);
      break;
    }
    case 'pass': {
      if (cur(st) !== uid) fail('Not your turn.');
      if (!st.rank || !st.last) fail('You start this round — play at least one card.');
      if (settlePendingWin(st)) break;
      st.passes++;
      st.reveal = null;
      log(st, `@${uid} passed.`);
      if (st.passes >= withCards(st).length - 1) {
        st.burned += st.pile.length;
        log(st, `Everyone passed. ${st.pile.length} cards are cleared; @${st.last.uid} starts a new round.`);
        st.pile = [];
        newRound(st, st.last.uid);
      } else {
        st.turn = nextWithCards(st, st.turn);
      }
      break;
    }
    case 'call': {
      if (!st.last) fail('There is nothing to call.');
      if (st.last.uid === uid) fail("You can't call your own play.");
      const liar = st.last.cards.some((c) => rankOf(c) !== st.rank);
      const loser = liar ? st.last.uid : uid;
      const champ = liar ? uid : st.last.uid;
      st.reveal = { by: uid, of: st.last.uid, cards: st.last.cards, rank: st.rank, liar };
      st.hands[loser].push(...st.pile);
      log(st, liar
        ? `@${uid} called Bluff — @${st.last.uid} was lying and picks up ${st.pile.length} cards.`
        : `@${uid} called Bluff — but @${st.last.uid} was honest. @${uid} picks up ${st.pile.length} cards.`);
      st.pile = [];
      if (st.pendingWin) {
        if (!liar) { st.winner = st.pendingWin; log(st, `@${st.winner} wins!`); break; }
        st.pendingWin = null;
      }
      newRound(st, champ);
      break;
    }
    default: fail('Unknown action.');
  }
  st.n++;
  return st;
}

export function removePlayer(st, uid) {
  if (st.winner || !st.order.includes(uid)) return st;
  const wasTurn = cur(st) === uid;
  st.burned += st.hands[uid].length;
  st.hands[uid] = [];
  if (st.pendingWin === uid) st.pendingWin = null;
  log(st, `@${uid} left; their cards are out of play.`);
  const left = withCards(st);
  if (left.length === 1) { st.winner = left[0]; return st; }
  if (st.last && st.last.uid === uid) { st.burned += st.pile.length; st.pile = []; newRound(st, cur(st) === uid ? st.order[nextWithCards(st, st.turn)] : cur(st)); }
  else if (wasTurn) st.turn = nextWithCards(st, st.turn);
  return st;
}

export function result(st) { return st.winner ? { winners: [st.winner] } : null; }
export function describe(st, names) { return st.winner ? `${names[st.winner] || 'Someone'} got rid of every card.` : ''; }
export function toAct(st) { return st.winner ? [] : [cur(st)]; }

// ───────────────────────────── view ─────────────────────────────

const V = { sel: [], rank: null, root: null, vm: null, n: -1 };
export function reset() { V.sel = []; V.rank = null; V.n = -1; }
const rerender = () => V.root && render(V.root, V.vm);

export function render(root, vm) {
  V.root = root; V.vm = vm;
  const st = vm.state;
  const me = vm.me;
  const names = vm.names;
  const playing = st.order.includes(me);
  const hand = playing ? st.hands[me] : [];
  if (st.n !== V.n) {
    // keep only selected cards that are still in the hand (cards can repeat with two decks)
    V.n = st.n;
    const pool = hand.slice();
    V.sel = V.sel.filter((c) => { const i = pool.indexOf(c); if (i < 0) return false; pool.splice(i, 1); return true; });
  }
  const myTurn = !st.winner && cur(st) === me;
  const starting = myTurn && !st.rank;

  const seats = h('div.seats', null, st.order.map((u) =>
    h('div', { class: 'seat' + (cur(st) === u && !st.winner ? ' turn' : '') + (u === me ? ' me' : '') },
      h('span.seat-name', null, names[u] || '—', vm.online[u] === false ? h('i.off', { title: 'offline' }) : null),
      h('span.seat-meta', null, `${st.hands[u].length} card${st.hands[u].length === 1 ? '' : 's'}`),
      st.pendingWin === u ? h('span.seat-flag', null, 'last play!') : null)));

  const canCall = playing && st.last && st.last.uid !== me && !st.winner;
  const center = h('div.bl-center', null,
    h('div.bl-pile', null, st.pile.length ? cardBack({ count: st.pile.length }) : h('div.pcard.empty', null, 'empty')),
    h('div.bl-claim', null,
      st.rank ? h('p.bl-rank', null, 'This round: ', h('b', null, rankName(st.rank))) : h('p.bl-rank', null, 'New round'),
      st.last ? h('p', null, h('b', null, names[st.last.uid] || 'Someone'), ` put down ${st.last.n} card${st.last.n > 1 ? 's' : ''}`) : null,
      canCall ? h('button.btn.hot', { onclick: () => vm.act({ type: 'call' }) }, 'Bluff!') : null));

  const reveal = st.reveal ? h('div', { class: 'bl-reveal ' + (st.reveal.liar ? 'liar' : 'honest') },
    h('p', null, st.reveal.liar ? `${names[st.reveal.of] || 'They'} was bluffing` : `${names[st.reveal.of] || 'They'} told the truth`),
    h('div.row', null, st.reveal.cards.map((c) => cardEl(c, { small: true })))) : null;

  let status;
  if (st.winner) status = '';
  else if (!playing) status = 'You are watching.';
  else if (starting) status = 'You start: pick cards and a rank.';
  else if (myTurn) status = `Play cards as ${rankName(st.rank)}, or pass.`;
  else status = `${names[cur(st)] || 'Someone'}'s turn.`;

  const controls = h('div.actions');
  if (myTurn) {
    if (starting) {
      controls.append(h('div.rank-pick', { role: 'radiogroup', 'aria-label': 'Rank to claim' },
        RANKS.map((r) => h('button', {
          class: 'rank-btn' + (V.rank === r ? ' on' : ''), role: 'radio', 'aria-checked': V.rank === r ? 'true' : 'false',
          onclick: () => { V.rank = r; rerender(); },
        }, rankLabel(r)))));
    }
    const rank = st.rank || V.rank;
    const n = V.sel.length;
    controls.append(h('button.btn', {
      disabled: !n || !rank,
      onclick: () => { const cards = V.sel.slice(); V.sel = []; V.rank = null; vm.act({ type: 'play', cards, rank }); },
    }, n && rank ? `Play ${n} as ${rankName(rank)}` : n ? 'Pick a rank' : 'Pick 1–4 cards'));
    if (!starting) controls.append(h('button.btn.ghost', { onclick: () => { V.sel = []; vm.act({ type: 'pass' }); } }, 'Pass'));
  }

  const counted = {};
  const handEl = h('div.p-hand', { 'aria-label': 'Your cards' }, sortCards(hand, 'rank').map((c) => {
    counted[c] = (counted[c] || 0) + 1;
    const nth = counted[c];
    const selCount = V.sel.filter((x) => x === c).length;
    const selected = nth <= selCount;
    return cardEl(c, {
      selected,
      onClick: () => {
        if (!myTurn) { toast('Wait for your turn.'); return; }
        if (selected) { const i = V.sel.lastIndexOf(c); V.sel.splice(i, 1); }
        else if (V.sel.length >= 4) { toast('Four cards at most.'); return; }
        else V.sel.push(c);
        rerender();
      },
    });
  }));

  root.replaceChildren(h('div.bluff', null,
    seats, center, reveal,
    status ? h('p', { class: 'status' + (myTurn ? ' mine' : '') }, status) : null,
    controls,
    playing ? handEl : null,
    st.log.length ? h('ul.log', null, st.log.slice(-3).map((l) => h('li', null, vm.fmt(l)))) : null));
}
