// Gem Guild — an engine-building gem game in the style of Splendor, with its own card set:
// take gems, reserve cards, buy cards that give permanent discounts, attract patrons.
import { fail, shuffle } from '../util.js';
import { h, sheet, closeSheet } from '../ui.js';

export const meta = {
  id: 'gems',
  name: 'Gem Guild',
  minPlayers: 2,
  maxPlayers: 4,
  blurb: 'Collect gems, buy workshops that make the next ones cheaper, win patrons. First to 15.',
  options: [
    { key: 'target', label: 'Points to win', type: 'select', default: '15', choices: [['12', '12 (short)'], ['15', '15'], ['18', '18 (long)']] },
  ],
  rules: [
    'On your turn do one thing: take gems, reserve a card, or buy a card.',
    'Take gems: three different colours, or two of the same colour if at least four of it are left.',
    'Reserve: put a card (face up, or the top of a pile) in your hand for later and take one gold. Gold is wild. You can hold three reserved cards.',
    'Buy: pay a card’s cost from the table or your reserve. Every card you own gives a permanent one-gem discount in its colour.',
    'You can hold 10 gems at most; return the extra at the end of your turn.',
    'Patrons visit automatically when your cards meet their requirement: 3 points each, one per turn.',
    'When someone reaches the target, the round is finished so everyone has had the same number of turns. Most points wins; on a tie, fewer cards wins.',
  ],
};

export const COLORS = ['pearl', 'sapphire', 'emerald', 'ruby', 'onyx'];
export const GOLD = 5;
const NAMES = ['pearl', 'sapphire', 'emerald', 'ruby', 'onyx', 'gold'];

// Cost patterns: offset 0 is the card's own colour; the pattern is rotated for each colour.
const PATTERNS = {
  1: [[[0, 1, 1, 1, 1], 0], [[0, 1, 2, 1, 1], 0], [[0, 2, 2, 0, 1], 0], [[1, 0, 0, 1, 3], 0],
    [[0, 0, 2, 1, 0], 0], [[0, 2, 0, 2, 0], 0], [[0, 0, 0, 3, 0], 0], [[0, 0, 4, 0, 0], 1]],
  2: [[[0, 2, 2, 3, 0], 1], [[2, 0, 3, 0, 3], 1], [[0, 1, 0, 4, 2], 2], [[0, 0, 5, 0, 0], 2],
    [[0, 0, 3, 5, 0], 2], [[6, 0, 0, 0, 0], 3]],
  3: [[[0, 3, 3, 5, 3], 3], [[0, 0, 0, 0, 7], 4], [[3, 0, 0, 3, 6], 4], [[3, 0, 0, 0, 7], 5]],
};

export const CARDS = (() => {
  const out = [];
  for (const t of [1, 2, 3]) {
    for (let c = 0; c < 5; c++) {
      for (const [pat, p] of PATTERNS[t]) {
        const cost = [0, 0, 0, 0, 0];
        pat.forEach((v, k) => { cost[(c + k) % 5] = v; });
        out.push({ id: out.length, t, c, p, cost });
      }
    }
  }
  return out;
})();

export const PATRONS = (() => {
  const out = [];
  for (let c = 0; c < 5; c++) { const req = [0, 0, 0, 0, 0]; req[c] = 4; req[(c + 1) % 5] = 4; out.push({ id: out.length, req, p: 3 }); }
  for (let c = 0; c < 5; c++) { const req = [0, 0, 0, 0, 0]; req[c] = 3; req[(c + 1) % 5] = 3; req[(c + 2) % 5] = 3; out.push({ id: out.length, req, p: 3 }); }
  return out;
})();

const log = (st, t) => { st.log.push(t); if (st.log.length > 6) st.log.shift(); };
const cur = (st) => st.order[st.turn];
const tokTotal = (pl) => pl.tok.reduce((a, b) => a + b, 0);

export function setup(players, opts = {}, ctx) {
  const n = players.length;
  const shift = ctx.rng(n);
  const order = players.map((p) => p.uid);
  const rotated = order.slice(shift).concat(order.slice(0, shift));
  const per = n === 2 ? 4 : n === 3 ? 5 : 7;
  const decks = {};
  const board = {};
  for (const t of [1, 2, 3]) {
    decks[t] = shuffle(CARDS.filter((c) => c.t === t).map((c) => c.id), ctx.rng);
    board[t] = decks[t].splice(0, 4);
  }
  return {
    order: rotated,
    bank: [per, per, per, per, per, 5],
    decks, board,
    patrons: shuffle(PATRONS.map((x) => x.id), ctx.rng).slice(0, n + 1),
    players: Object.fromEntries(rotated.map((u) => [u, { tok: [0, 0, 0, 0, 0, 0], cards: [], bonus: [0, 0, 0, 0, 0], pts: 0, res: [], patrons: [] }])),
    turn: 0, phase: 'play', final: false, target: Number(opts.target || 15),
    winners: null, log: [], n: 0,
  };
}

/** Tokens needed to buy `card` (colored first, gold for the rest); null if unaffordable. */
export function payment(pl, card) {
  const pay = [0, 0, 0, 0, 0, 0];
  let short = 0;
  for (let c = 0; c < 5; c++) {
    const need = Math.max(0, card.cost[c] - pl.bonus[c]);
    const use = Math.min(need, pl.tok[c]);
    pay[c] = use;
    short += need - use;
  }
  if (short > pl.tok[GOLD]) return null;
  pay[GOLD] = short;
  return pay;
}

function replaceOnBoard(st, id) {
  for (const t of [1, 2, 3]) {
    const i = st.board[t].indexOf(id);
    if (i >= 0) {
      if (st.decks[t].length) st.board[t][i] = st.decks[t].pop();
      else st.board[t].splice(i, 1);
      return true;
    }
  }
  return false;
}

function endTurn(st) {
  const u = cur(st);
  const pl = st.players[u];
  const visiting = st.patrons.find((id) => PATRONS[id].req.every((r, c) => pl.bonus[c] >= r));
  if (visiting != null) {
    st.patrons = st.patrons.filter((x) => x !== visiting);
    pl.patrons.push(visiting);
    pl.pts += PATRONS[visiting].p;
    log(st, `A patron visits @${u} (+3).`);
  }
  if (pl.pts >= st.target && !st.final) { st.final = true; log(st, `@${u} reached ${pl.pts}. Finishing the round.`); }
  st.phase = 'play';
  const next = (st.turn + 1) % st.order.length;
  if (st.final && next === 0) {
    const best = Math.max(...st.order.map((x) => st.players[x].pts));
    let top = st.order.filter((x) => st.players[x].pts === best);
    const fewest = Math.min(...top.map((x) => st.players[x].cards.length));
    top = top.filter((x) => st.players[x].cards.length === fewest);
    st.winners = top;
    log(st, `${top.map((x) => '@' + x).join(' & ')} win${top.length > 1 ? '' : 's'} with ${best} points.`);
    return;
  }
  st.turn = next;
}

export function move(st, uid, a) {
  if (st.winners) fail('The game is over.');
  if (!st.order.includes(uid)) fail('You are watching this game.');
  if (cur(st) !== uid) fail('Not your turn.');
  const pl = st.players[uid];
  if (st.phase === 'return') {
    if (a.type !== 'return') fail('Give back gems first.');
    const back = (a.tokens || []).map((x) => Math.max(0, Math.floor(x || 0)));
    const excess = tokTotal(pl) - 10;
    if (back.reduce((x, y) => x + y, 0) !== excess) fail(`Give back exactly ${excess}.`);
    for (let c = 0; c < 6; c++) if ((back[c] || 0) > pl.tok[c]) fail('You don’t have those gems.');
    for (let c = 0; c < 6; c++) { pl.tok[c] -= back[c] || 0; st.bank[c] += back[c] || 0; }
    log(st, `@${uid} gave back ${excess} gem${excess > 1 ? 's' : ''}.`);
    endTurn(st);
    st.n++;
    return st;
  }
  switch (a.type) {
    case 'take': {
      const cs = [...new Set(a.colors || [])];
      if (!cs.length || cs.length > 3 || cs.length !== (a.colors || []).length) fail('Take up to three different colours.');
      if (cs.some((c) => !(c >= 0 && c < 5))) fail('Gold can only be taken by reserving.');
      if (cs.some((c) => st.bank[c] < 1)) fail('That colour has run out.');
      for (const c of cs) { st.bank[c]--; pl.tok[c]++; }
      log(st, `@${uid} took ${cs.map((c) => NAMES[c]).join(', ')}.`);
      break;
    }
    case 'take2': {
      const c = a.color;
      if (!(c >= 0 && c < 5)) fail('Pick a colour.');
      if (st.bank[c] < 4) fail('You can take two only when four or more are left.');
      st.bank[c] -= 2;
      pl.tok[c] += 2;
      log(st, `@${uid} took two ${NAMES[c]}.`);
      break;
    }
    case 'reserve': {
      if (pl.res.length >= 3) fail('You can hold three reserved cards at most.');
      let id;
      if (a.card != null) {
        id = a.card;
        if (![1, 2, 3].some((t) => st.board[t].includes(id))) fail('That card isn’t on the table.');
        replaceOnBoard(st, id);
      } else {
        const t = a.tier;
        if (!st.decks[t] || !st.decks[t].length) fail('That pile is empty.');
        id = st.decks[t].pop();
      }
      pl.res.push(id);
      if (st.bank[GOLD] > 0) { st.bank[GOLD]--; pl.tok[GOLD]++; }
      log(st, `@${uid} reserved a level ${CARDS[id].t} card.`);
      break;
    }
    case 'buy': {
      const id = a.card;
      const card = CARDS[id];
      if (!card) fail('Pick a card.');
      const fromRes = pl.res.includes(id);
      if (!fromRes && ![1, 2, 3].some((t) => st.board[t].includes(id))) fail('That card isn’t available.');
      const pay = payment(pl, card);
      if (!pay) fail('You can’t afford that card yet.');
      for (let c = 0; c < 6; c++) { pl.tok[c] -= pay[c]; st.bank[c] += pay[c]; }
      if (fromRes) pl.res = pl.res.filter((x) => x !== id); else replaceOnBoard(st, id);
      pl.cards.push(id);
      pl.bonus[card.c]++;
      pl.pts += card.p;
      log(st, `@${uid} bought a ${NAMES[card.c]} card${card.p ? ` (+${card.p})` : ''}.`);
      break;
    }
    case 'pass':
      log(st, `@${uid} passed.`);
      break;
    default: fail('Unknown action.');
  }
  if (tokTotal(pl) > 10) st.phase = 'return';
  else endTurn(st);
  st.n++;
  return st;
}

export function removePlayer(st, uid) {
  if (st.winners || !st.order.includes(uid)) return st;
  const idx = st.order.indexOf(uid);
  const pl = st.players[uid];
  for (let c = 0; c < 6; c++) st.bank[c] += pl.tok[c];
  pl.tok = [0, 0, 0, 0, 0, 0];
  st.order.splice(idx, 1);
  log(st, `@${uid} left the game.`);
  if (st.order.length === 1) { st.winners = [st.order[0]]; return st; }
  if (idx < st.turn) st.turn--;
  if (st.turn >= st.order.length) st.turn = 0;
  st.phase = 'play';
  st.n++;
  return st;
}

export function result(st) { return st.winners ? { winners: st.winners } : null; }
export function describe(st, names) {
  if (!st.winners) return '';
  return st.order.map((u) => `${names[u] || 'Player'} ${st.players[u].pts}`).join(', ') + '.';
}
export function toAct(st) { return st.winners ? [] : [cur(st)]; }

// ───────────────────────────── view ─────────────────────────────

const V = { root: null, vm: null, sel: {}, key: null };
export function reset() { V.sel = {}; V.key = null; }
const rerender = () => V.root && render(V.root, V.vm);

function gem(c, n, opts = {}) {
  return h('span', { class: `gg-gem c${c}` + (opts.big ? ' big' : '') + (opts.dim ? ' dim' : ''), title: NAMES[c] }, n != null ? String(n) : null);
}

function cardView(id, opts = {}) {
  const card = CARDS[id];
  const el = h('button', {
    class: `gg-card t${card.t}` + (opts.can ? ' can' : ''),
    'aria-label': `Level ${card.t} ${NAMES[card.c]} card, ${card.p} points, costs ${card.cost.map((v, c) => (v ? `${v} ${NAMES[c]}` : '')).filter(Boolean).join(', ')}`,
    onclick: opts.onClick || null,
  },
  h('span.gg-top', null, h('b', null, card.p || ''), h('i', { class: `gg-bonus c${card.c}` })),
  h('span.gg-cost', null, card.cost.map((v, c) => (v ? gem(c, v) : null))));
  return el;
}

function patronView(id) {
  const p = PATRONS[id];
  return h('div.gg-patron', { 'aria-label': `Patron, 3 points, needs ${p.req.map((v, c) => (v ? `${v} ${NAMES[c]} cards` : '')).filter(Boolean).join(', ')}` },
    h('b', null, '3'), h('span', null, p.req.map((v, c) => (v ? h('i', { class: `gg-req c${c}` }, v) : null))));
}

function openCard(id, st, vm) {
  const pl = st.players[vm.me];
  const card = CARDS[id];
  const pay = pl ? payment(pl, card) : null;
  const onTable = [1, 2, 3].some((t) => st.board[t].includes(id));
  const myTurn = cur(st) === vm.me && st.phase === 'play' && !st.winners;
  const payText = pay ? pay.map((v, c) => (v ? `${v} ${NAMES[c]}` : '')).filter(Boolean).join(', ') || 'free' : null;
  sheet(`${NAMES[card.c][0].toUpperCase() + NAMES[card.c].slice(1)} card`, [
    h('div.gg-sheet-card', null, cardView(id)),
    h('p.sheet-text', null, card.p ? `${card.p} point${card.p > 1 ? 's' : ''}. ` : '', `Gives a permanent ${NAMES[card.c]} discount.`),
    pay ? h('p.fine', null, `You would pay: ${payText}.`) : h('p.fine', null, 'You can’t afford it yet.'),
    myTurn ? h('div.row.wrap', null,
      h('button.btn', { disabled: !pay, onclick: () => { closeSheet(); vm.act({ type: 'buy', card: id }); } }, 'Buy'),
      onTable ? h('button.btn.ghost', { disabled: pl.res.length >= 3, onclick: () => { closeSheet(); vm.act({ type: 'reserve', card: id }); } }, st.bank[GOLD] ? 'Reserve (+1 gold)' : 'Reserve') : null)
      : h('p.fine', null, 'Wait for your turn to buy or reserve.'),
  ]);
}

function returnSheet(st, vm) {
  const pl = st.players[vm.me];
  const excess = tokTotal(pl) - 10;
  const back = [0, 0, 0, 0, 0, 0];
  const body = h('div.gg-return');
  const draw = () => {
    const left = excess - back.reduce((a, b) => a + b, 0);
    body.replaceChildren(
      h('p.sheet-text', null, `You have ${tokTotal(pl)} gems. Give back ${excess}.`),
      h('div.gg-steppers', null, NAMES.map((n, c) => (pl.tok[c] ? h('div.gg-step', null,
        gem(c, pl.tok[c] - back[c]),
        h('button.btn.ghost.small', { 'aria-label': `Keep one more ${n}`, disabled: !back[c], onclick: () => { back[c]--; draw(); } }, '−'),
        h('b', null, back[c]),
        h('button.btn.ghost.small', { 'aria-label': `Give back one ${n}`, disabled: back[c] >= pl.tok[c] || left <= 0, onclick: () => { back[c]++; draw(); } }, '+')) : null))),
      h('button.btn', { disabled: left !== 0, onclick: () => { closeSheet(); vm.act({ type: 'return', tokens: back }); } }, left ? `Pick ${left} more` : 'Give back'));
  };
  draw();
  sheet('Too many gems', body);
}

export function render(root, vm) {
  V.root = root; V.vm = vm;
  const st = vm.state;
  const me = vm.me;
  const names = vm.names;
  const playing = st.order.includes(me);
  const myTurn = playing && !st.winners && cur(st) === me;
  if (V.key !== `${vm.gameKey}:${st.n}`) { V.key = `${vm.gameKey}:${st.n}`; V.sel = {}; }

  const others = st.order.filter((u) => u !== me);
  const strip = (u) => {
    const pl = st.players[u];
    return h('div', { class: 'gg-player' + (!st.winners && cur(st) === u ? ' turn' : '') + (u === me ? ' me' : '') },
      h('div.gg-pname', null, h('b', null, names[u] || 'Player'), h('span.gg-pts', null, `${pl.pts} pts`)),
      h('div.gg-row', { 'aria-label': 'Cards owned by colour' }, COLORS.map((_, c) => h('span', { class: `gg-bonus-count c${c}` + (pl.bonus[c] ? '' : ' zero') }, pl.bonus[c]))),
      h('div.gg-row', { 'aria-label': 'Gems held' }, NAMES.map((_, c) => (pl.tok[c] ? gem(c, pl.tok[c]) : null)),
        pl.res.length ? h('small', null, `${pl.res.length} reserved`) : null));
  };

  const patrons = h('div.gg-patrons', { 'aria-label': 'Patrons' }, st.patrons.map(patronView));
  const pl = playing ? st.players[me] : null;
  const tiers = h('div.gg-tiers', null, [3, 2, 1].map((t) => h('div.gg-tier', null,
    h('button', {
      class: `gg-deck t${t}`, disabled: !myTurn || st.phase !== 'play' || !st.decks[t].length || (pl && pl.res.length >= 3),
      'aria-label': `Reserve the top level ${t} card (${st.decks[t].length} left)`,
      onclick: () => vm.act({ type: 'reserve', tier: t }),
    }, h('b', null, 'I'.repeat(t)), h('small', null, st.decks[t].length)),
    st.board[t].map((id) => cardView(id, { can: myTurn && pl && !!payment(pl, CARDS[id]), onClick: () => openCard(id, st, vm) })))));

  const sel = V.sel;
  const tapBank = (c) => {
    if (!myTurn || st.phase !== 'play') return;
    const keys = Object.keys(sel).map(Number);
    if (sel[c] === 1 && keys.length === 1 && st.bank[c] >= 4) sel[c] = 2;
    else if (sel[c]) delete sel[c];
    else {
      if (Object.values(sel).includes(2)) for (const k of keys) delete sel[k];
      if (Object.keys(sel).length < 3 && st.bank[c] > 0) sel[c] = 1;
    }
    rerender();
  };
  const bank = h('div.gg-bank', { 'aria-label': 'Gem bank' }, NAMES.map((n, c) => h('button', {
    class: `gg-pile c${c}` + (sel[c] ? ' sel' : '') + (st.bank[c] ? '' : ' empty'), disabled: c === GOLD || !myTurn || st.bank[c] === 0,
    'aria-label': `${n}, ${st.bank[c]} left${sel[c] ? `, ${sel[c]} selected` : ''}`,
    onclick: () => tapBank(c),
  }, h('b', null, st.bank[c]), sel[c] ? h('i.gg-pick', null, `+${sel[c]}`) : null)));

  const actions = h('div.actions');
  if (myTurn && st.phase === 'play') {
    const picks = Object.entries(sel);
    const two = picks.find(([, v]) => v === 2);
    actions.append(h('button.btn', {
      disabled: !picks.length,
      onclick: () => vm.act(two ? { type: 'take2', color: Number(two[0]) } : { type: 'take', colors: picks.map(([c]) => Number(c)) }),
    }, picks.length ? `Take ${two ? 2 : picks.length} gem${(two ? 2 : picks.length) > 1 ? 's' : ''}` : 'Tap gems to take, or a card to buy'));
  }
  if (myTurn && st.phase === 'return') {
    actions.append(h('button.btn', { onclick: () => returnSheet(st, vm) }, 'Give back extra gems'));
  }

  let status = '';
  if (st.winners) status = '';
  else if (myTurn) status = st.phase === 'return' ? 'You have more than 10 gems.' : st.final ? 'Your turn — last round!' : 'Your turn.';
  else if (!playing) status = 'You are watching.';
  else status = `${names[cur(st)] || 'Someone'}'s turn.` + (st.final ? ' Last round.' : '');

  const mine = playing ? h('div.gg-mine', null,
    strip(me),
    pl.res.length ? h('div.gg-reserved', null, h('small', null, 'Reserved'), pl.res.map((id) => cardView(id, { can: myTurn && !!payment(pl, CARDS[id]), onClick: () => openCard(id, st, vm) }))) : null) : null;

  root.replaceChildren(h('div.gems', null,
    h('div.gg-others', null, others.map(strip)),
    patrons, tiers,
    status ? h('p', { class: 'status' + (myTurn ? ' mine' : '') }, status) : null,
    bank, actions, mine,
    st.log.length ? h('ul.log', null, st.log.slice(-3).map((l) => h('li', null, vm.fmt(l)))) : null));

  if (myTurn && st.phase === 'return' && !document.querySelector('.sheet')) returnSheet(st, vm);
}
