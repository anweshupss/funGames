// Market Duel — a two-player trading game in the style of Jaipur:
// take goods from a shared market, sell sets for falling token values, best of three rounds.
import { fail, shuffle, removeAll, sum } from '../util.js';
import { h, s, toast } from '../ui.js';

export const meta = {
  id: 'market',
  name: 'Market Duel',
  minPlayers: 2,
  maxPlayers: 2,
  blurb: 'Two traders, one market. Sell before your rival does. Best of three.',
  options: [],
  rules: [
    'On your turn do one thing: take cards from the market, or sell cards.',
    'Take one good (you can hold 7 at most), or take all the camels, or swap: take 2+ goods and put back the same number of cards from your hand and/or camels. You can’t take and give back the same kind of good in one swap.',
    'Sell any number of one kind of good and take that many tokens from its pile, highest first. Gems, gold and silver must be sold at least two at a time.',
    'Selling 3, 4 or 5+ cards at once earns a hidden bonus token.',
    'The round ends when three kinds of goods tokens run out, or the market can’t be refilled. The player with more camels gets 5 extra points.',
    'Higher score wins the round. Win two rounds to win the game.',
  ],
};

export const GOODS = ['gem', 'gold', 'silver', 'silk', 'spice', 'leather'];
export const LABEL = { gem: 'Gems', gold: 'Gold', silver: 'Silver', silk: 'Silk', spice: 'Spice', leather: 'Leather', camel: 'Camel' };
const COUNT = { gem: 6, gold: 6, silver: 6, silk: 8, spice: 8, leather: 10, camel: 11 };
const TOKENS = {
  gem: [8, 7, 6, 5, 5], gold: [6, 6, 5, 5, 4], silver: [5, 5, 5, 4, 4],
  silk: [5, 4, 3, 2, 2, 1, 1], spice: [5, 4, 3, 2, 2, 1, 1], leather: [4, 3, 2, 2, 1, 1, 1, 1, 1],
};
const BONUS = { 3: [1, 1, 2, 2, 3, 3, 3], 4: [4, 4, 5, 5, 6, 6], 5: [7, 8, 9, 10, 10] };
const PRECIOUS = new Set(['gem', 'gold', 'silver']);
const LIMIT = 7;
export const TOTAL_CARDS = Object.values(COUNT).reduce((a, b) => a + b, 0);

const log = (st, t) => { st.log.push(t); if (st.log.length > 6) st.log.shift(); };
const cur = (st) => st.order[st.turn];
const other = (st, u) => st.order.find((x) => x !== u);

function newRound(st, rng, starter) {
  const d = [];
  for (const [g, n] of Object.entries(COUNT)) for (let i = 0; i < (g === 'camel' ? n - 3 : n); i++) d.push(g);
  shuffle(d, rng);
  st.market = ['camel', 'camel', 'camel', d.pop(), d.pop()];
  st.hands = {};
  st.herds = {};
  for (const u of st.order) {
    const five = d.splice(-5);
    st.herds[u] = five.filter((c) => c === 'camel').length;
    st.hands[u] = five.filter((c) => c !== 'camel');
  }
  st.deck = d;
  st.discard = 0;
  st.tokens = JSON.parse(JSON.stringify(TOKENS));
  st.bonus = { 3: shuffle(BONUS[3].slice(), rng), 4: shuffle(BONUS[4].slice(), rng), 5: shuffle(BONUS[5].slice(), rng) };
  st.earned = Object.fromEntries(st.order.map((u) => [u, { goods: [], bonus: [] }]));
  st.turn = st.order.indexOf(starter);
  st.roundEnd = null;
  st.dry = false;
}

function refill(st) {
  for (let i = 0; i < 5; i++) {
    if (st.market[i] != null) continue;
    if (st.deck.length) st.market[i] = st.deck.pop();
    else st.dry = true;
  }
  st.market = st.market.filter((c) => c != null);
}

export function setup(players, opts, ctx) {
  const order = players.map((p) => p.uid);
  const st = { order, round: 1, seals: Object.fromEntries(order.map((u) => [u, 0])), winner: null, log: [], n: 0 };
  newRound(st, ctx.rng, order[ctx.rng(2)]);
  return st;
}

export function scoreOf(st, u) {
  const e = st.earned[u];
  return sum(e.goods) + sum(e.bonus);
}

function endRound(st) {
  const [a, b] = st.order;
  const camelTo = st.herds[a] > st.herds[b] ? a : st.herds[b] > st.herds[a] ? b : null;
  const total = (u) => scoreOf(st, u) + (camelTo === u ? 5 : 0);
  const ta = total(a), tb = total(b);
  let w = ta > tb ? a : tb > ta ? b : null;
  if (!w) {
    const ba = st.earned[a].bonus.length, bb = st.earned[b].bonus.length;
    w = ba > bb ? a : bb > ba ? b : null;
  }
  if (!w) {
    const ga = st.earned[a].goods.length, gb = st.earned[b].goods.length;
    w = ga > gb ? a : gb > ga ? b : null;
  }
  st.roundEnd = { totals: { [a]: ta, [b]: tb }, camelTo, winner: w, earned: JSON.parse(JSON.stringify(st.earned)) };
  if (w) {
    st.seals[w]++;
    log(st, `@${w} wins round ${st.round} (${Math.max(ta, tb)} to ${Math.min(ta, tb)}).`);
    if (st.seals[w] >= 2) st.winner = w;
  } else log(st, `Round ${st.round} is a perfect tie.`);
}

export function move(st, uid, a, ctx) {
  if (st.winner) fail('The game is over.');
  if (!st.order.includes(uid)) fail('You are watching this game.');
  if (a.type === 'nextRound') {
    if (!st.roundEnd) fail('The round is still going.');
    if (a.round != null && a.round !== st.round) fail('The next round already started.');
    const loser = st.roundEnd.winner ? other(st, st.roundEnd.winner) : st.order[(st.round) % 2];
    st.round++;
    newRound(st, ctx.rng, loser);
    log(st, `Round ${st.round} begins.`);
    st.n++;
    return st;
  }
  if (st.roundEnd) fail('The round is over.');
  if (cur(st) !== uid) fail('Not your turn.');
  const hand = st.hands[uid];
  switch (a.type) {
    case 'camels': {
      const k = st.market.filter((c) => c === 'camel').length;
      if (!k) fail('There are no camels in the market.');
      st.herds[uid] += k;
      st.market = st.market.map((c) => (c === 'camel' ? null : c));
      refill(st);
      log(st, `@${uid} took ${k} camel${k > 1 ? 's' : ''}.`);
      break;
    }
    case 'take': {
      const g = st.market[a.i];
      if (!g || g === 'camel') fail('Pick a good from the market.');
      if (hand.length >= LIMIT) fail('Your hand is full (7 cards). Sell or swap instead.');
      hand.push(g);
      st.market[a.i] = null;
      refill(st);
      log(st, `@${uid} took ${LABEL[g].toLowerCase()}.`);
      break;
    }
    case 'trade': {
      const idx = [...new Set(a.take || [])];
      const give = a.give || [];
      const camels = Math.max(0, Math.floor(a.camels || 0));
      if (idx.length < 2) fail('A swap takes at least two goods.');
      const taken = idx.map((i) => st.market[i]);
      if (taken.some((g) => !g || g === 'camel')) fail('You can only swap for goods, not camels.');
      if (give.length + camels !== idx.length) fail(`Put back exactly ${idx.length} cards.`);
      if (camels > st.herds[uid]) fail('You don’t have that many camels.');
      if (give.some((g) => taken.includes(g))) fail('You can’t give back the same kind of good you take.');
      if (hand.length - give.length + idx.length > LIMIT) fail('That would put more than 7 cards in your hand.');
      if (!removeAll(hand, give)) fail("You don't have those cards.");
      hand.push(...taken);
      const back = [...give, ...Array(camels).fill('camel')];
      idx.forEach((i, k) => { st.market[i] = back[k]; });
      st.herds[uid] -= camels;
      log(st, `@${uid} swapped ${idx.length} cards with the market.`);
      break;
    }
    case 'sell': {
      const g = a.good;
      const k = Math.floor(a.count || 0);
      if (!GOODS.includes(g)) fail('Pick a kind of good to sell.');
      if (k < 1) fail('Sell at least one card.');
      if (PRECIOUS.has(g) && k < 2) fail(`${LABEL[g]} must be sold two or more at a time.`);
      if (!removeAll(hand, Array(k).fill(g))) fail(`You don't have ${k} ${LABEL[g].toLowerCase()}.`);
      st.discard += k;
      const got = st.tokens[g].splice(0, k);
      st.earned[uid].goods.push(...got);
      let bonus = null;
      if (k >= 3) {
        const tier = Math.min(5, k);
        if (st.bonus[tier].length) { bonus = st.bonus[tier].pop(); st.earned[uid].bonus.push(bonus); }
      }
      log(st, `@${uid} sold ${k} ${LABEL[g].toLowerCase()} for ${sum(got)}${bonus != null ? ' plus a bonus token' : ''}.`);
      break;
    }
    default: fail('Unknown action.');
  }
  const empty = GOODS.filter((g) => !st.tokens[g].length).length;
  if (empty >= 3 || st.dry) endRound(st);
  else st.turn = 1 - st.turn;
  st.n++;
  return st;
}

export function removePlayer(st, uid) {
  if (st.winner || !st.order.includes(uid)) return st;
  st.winner = other(st, uid);
  log(st, `@${uid} left the game.`);
  return st;
}

export function result(st) { return st.winner ? { winners: [st.winner] } : null; }
export function describe(st, names) {
  if (!st.winner) return '';
  const [a, b] = st.order;
  return `Rounds won: ${names[a] || 'Player'} ${st.seals[a]}, ${names[b] || 'Player'} ${st.seals[b]}.`;
}
export function toAct(st) { return st.winner || st.roundEnd ? [] : [cur(st)]; }

// ───────────────────────────── card art ─────────────────────────────

function goodIcon(g) {
  const a = { viewBox: '0 0 24 24', class: 'mk-ico', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };
  switch (g) {
    case 'gem': return s('svg', a, s('path', { d: 'M12 21L3 9.5 7 4h10l4 5.5z', fill: 'currentColor', 'fill-opacity': '.25' }), s('path', { d: 'M3 9.5h18M9 4l3 17 3-17' }));
    case 'gold': return s('svg', a, s('circle', { cx: 12, cy: 12, r: 8, fill: 'currentColor', 'fill-opacity': '.25' }), s('circle', { cx: 12, cy: 12, r: 4.5 }));
    case 'silver': return s('svg', a, s('path', { d: 'M4 17l3-8h10l3 8z', fill: 'currentColor', 'fill-opacity': '.25' }), s('path', { d: 'M7 9l1.5-3h7L17 9' }));
    case 'silk': return s('svg', a, s('path', { d: 'M3 7c3-3 6 3 9 0s6 3 9 0M3 12c3-3 6 3 9 0s6 3 9 0M3 17c3-3 6 3 9 0s6 3 9 0' }));
    case 'spice': return s('svg', a, s('path', { d: 'M3 19c2-7 5-11 9-11s7 4 9 11z', fill: 'currentColor', 'fill-opacity': '.25' }), s('path', { d: 'M9 6l1-2M12 5V3M15 6l-1-2' }));
    case 'leather': return s('svg', a, s('path', { d: 'M6 4c3 2 9 2 12 0-1 5 0 11 2 16-5-2-11-2-16 0 2-5 3-11 2-16z', fill: 'currentColor', 'fill-opacity': '.25' }), s('path', { d: 'M8.5 8c2 1 5 1 7 0M8 15c2.5 1 5.5 1 8 0', 'stroke-dasharray': '1.5 2' }));
    case 'camel': return s('svg', a, s('path', { d: 'M3 18v-4l2-1c1-4 3-5 4-2 1-3 3-3 4 0 1 0 2-1 3-3l2-2 2 1-1 2-2 1c-1 3-2 5-4 6v4M7 13v5M10 14v4', fill: 'none' }));
    default: return s('svg', a);
  }
}

function goodCard(g, opts = {}) {
  return h('div', {
    class: `mk-card g-${g}` + (opts.sel ? ' sel' : '') + (opts.onClick ? ' tappable' : ''),
    role: opts.onClick ? 'button' : 'img', tabindex: opts.onClick ? '0' : null,
    'aria-label': LABEL[g] + (opts.sel ? ', selected' : ''),
    onclick: opts.onClick || null,
    onkeydown: opts.onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opts.onClick(); } } : null,
  }, goodIcon(g), h('span', null, LABEL[g]));
}

// ───────────────────────────── view ─────────────────────────────

const V = { root: null, vm: null, mSel: [], hSel: [], camels: 0, key: null };
export function reset() { V.mSel = []; V.hSel = []; V.camels = 0; V.key = null; }
const rerender = () => V.root && render(V.root, V.vm);

export function render(root, vm) {
  V.root = root; V.vm = vm;
  const st = vm.state;
  const me = vm.me;
  const names = vm.names;
  const playing = st.order.includes(me);
  const opp = playing ? other(st, me) : st.order[1];
  const self = playing ? me : st.order[0];
  if (V.key !== `${vm.gameKey}:${st.n}`) { V.key = `${vm.gameKey}:${st.n}`; V.mSel = []; V.hSel = []; V.camels = 0; }
  const myTurn = playing && !st.roundEnd && !st.winner && cur(st) === me;
  const hand = st.hands[self] || [];

  const who = (u) => h('div', { class: 'mk-who' + (!st.roundEnd && cur(st) === u ? ' turn' : '') + (u === me ? ' me' : '') },
    h('b', null, names[u] || 'Player'),
    h('span', null, `${st.hands[u].length} in hand`),
    h('span', null, `${st.herds[u]} camel${st.herds[u] === 1 ? '' : 's'}`),
    h('span', null, u === me ? `${scoreOf(st, u)} points` : `${st.earned[u].goods.length + st.earned[u].bonus.length} tokens`),
    h('span.mk-seals', { 'aria-label': `${st.seals[u]} rounds won` }, [0, 1].map((i) => h('i', { class: i < st.seals[u] ? 'on' : '' }))));

  const tokens = h('div.mk-tokens', null, GOODS.map((g) => h('div', { class: `mk-tok g-${g}` + (st.tokens[g].length ? '' : ' gone') },
    goodIcon(g), h('b', null, st.tokens[g].length ? st.tokens[g][0] : '–'), h('small', null, `×${st.tokens[g].length}`))),
  h('div.mk-tok.bonus', null, h('small', null, 'Bonus'), h('span', null, `3: ${st.bonus[3].length} · 4: ${st.bonus[4].length} · 5: ${st.bonus[5].length}`)));

  const market = h('div.mk-market', { 'aria-label': 'Market' }, st.market.map((g, i) => goodCard(g, {
    sel: V.mSel.includes(i),
    onClick: myTurn ? () => {
      if (g === 'camel') { V.mSel = st.market.map((x, j) => (x === 'camel' ? j : -1)).filter((j) => j >= 0); V.hSel = []; V.camels = 0; }
      else {
        V.mSel = V.mSel.filter((j) => st.market[j] !== 'camel');
        const k = V.mSel.indexOf(i);
        if (k >= 0) V.mSel.splice(k, 1); else V.mSel.push(i);
      }
      rerender();
    } : null,
  })), h('div.mk-deck', null, h('b', null, st.deck.length), h('small', null, 'left')));

  const handEl = h('div.mk-hand', { 'aria-label': 'Your goods' }, hand.map((g, i) => goodCard(g, {
    sel: V.hSel.includes(i),
    onClick: playing && !st.roundEnd ? () => { const k = V.hSel.indexOf(i); if (k >= 0) V.hSel.splice(k, 1); else V.hSel.push(i); rerender(); } : null,
  })));

  // what can the current selection do?
  const actions = h('div.actions');
  if (myTurn) {
    const mGoods = V.mSel.map((i) => st.market[i]);
    const hCards = V.hSel.map((i) => hand[i]);
    const onlyCamels = mGoods.length && mGoods.every((g) => g === 'camel');
    if (onlyCamels) {
      actions.append(h('button.btn', { onclick: () => vm.act({ type: 'camels' }) }, `Take ${mGoods.length} camel${mGoods.length > 1 ? 's' : ''}`));
    } else if (mGoods.length === 1 && !hCards.length && !V.camels) {
      actions.append(h('button.btn', { onclick: () => vm.act({ type: 'take', i: V.mSel[0] }) }, `Take ${LABEL[mGoods[0]].toLowerCase()}`));
    } else if (mGoods.length >= 2) {
      const need = mGoods.length - hCards.length - V.camels;
      actions.append(
        h('div.mk-camels', null,
          h('span', null, 'Give camels'),
          h('button.btn.ghost.small', { disabled: V.camels <= 0, 'aria-label': 'Fewer camels', onclick: () => { V.camels--; rerender(); } }, '−'),
          h('b', null, V.camels),
          h('button.btn.ghost.small', { disabled: V.camels >= st.herds[me] || need <= 0, 'aria-label': 'More camels', onclick: () => { V.camels++; rerender(); } }, '+')),
        h('button.btn', {
          disabled: need !== 0,
          onclick: () => vm.act({ type: 'trade', take: V.mSel, give: hCards, camels: V.camels }),
        }, need > 0 ? `Pick ${need} more to give` : need < 0 ? 'Giving too many' : `Swap ${mGoods.length}`));
    } else if (!mGoods.length && hCards.length) {
      const kinds = new Set(hCards);
      if (kinds.size === 1) {
        const g = hCards[0];
        const tooFew = PRECIOUS.has(g) && hCards.length < 2;
        actions.append(h('button.btn', { disabled: tooFew, onclick: () => vm.act({ type: 'sell', good: g, count: hCards.length }) },
          tooFew ? `${LABEL[g]} sells two or more at a time` : `Sell ${hCards.length} ${LABEL[g].toLowerCase()}`));
      } else actions.append(h('p.fine', null, 'Sell one kind of good at a time.'));
    } else {
      actions.append(h('p.fine', null, 'Tap market cards to take or swap, or your own cards to sell.'));
    }
  }

  let status = '';
  if (st.winner) status = '';
  else if (st.roundEnd) status = `Round ${st.round} is over.`;
  else if (!playing) status = 'You are watching.';
  else status = myTurn ? 'Your turn.' : `${names[cur(st)] || 'Your rival'}'s turn.`;

  let summary = null;
  if (st.roundEnd) {
    const r = st.roundEnd;
    summary = h('div.mk-summary', null,
      st.order.map((u) => h('p', null, h('b', null, names[u] || 'Player'), ` — ${r.totals[u]} points`,
        h('small', null, ` (goods ${sum(r.earned[u].goods)}, bonus ${sum(r.earned[u].bonus)}${r.camelTo === u ? ', camels +5' : ''})`))),
      !st.winner && playing ? h('button.btn', { onclick: () => vm.act({ type: 'nextRound', round: st.round }, { quiet: true }) }, 'Next round') : null);
  }

  root.replaceChildren(h('div.market', null,
    who(opp),
    tokens,
    market,
    status ? h('p', { class: 'status' + (myTurn ? ' mine' : '') }, status) : null,
    summary,
    actions,
    playing ? handEl : null,
    playing ? who(me) : who(self),
    st.log.length ? h('ul.log', null, st.log.slice(-3).map((l) => h('li', null, vm.fmt(l)))) : null));
}
