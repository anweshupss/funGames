// Color Clash — the shedding game played with coloured number cards (Uno-style rules),
// with a Ruthless mode based on the "no mercy" ruleset: 168 cards, stacking,
// draw-until-you-can-play, 7 swaps / 0 rotates hands, and the 25-card knockout.
import { fail, shuffle, removeOne } from '../util.js';
import { h, s, choose, toast } from '../ui.js';

const notRuthless = (o) => o.mode !== 'ruthless';
export const meta = {
  id: 'clash',
  name: 'Color Clash',
  minPlayers: 2,
  maxPlayers: 10,
  blurb: 'Match the colour or number. Classic or Ruthless mode.',
  options: [
    { key: 'mode', label: 'Mode', type: 'select', default: 'classic',
      choices: [['classic', 'Classic (108 cards)'], ['ruthless', 'Ruthless (168 cards, no mercy)']] },
    { key: 'stack', label: 'Stack draw cards', type: 'toggle', default: false, when: notRuthless },
    { key: 'sevenZero', label: '7 swaps hands, 0 passes hands', type: 'toggle', default: false, when: notRuthless },
    { key: 'drawToMatch', label: 'Draw until you can play', type: 'toggle', default: false, when: notRuthless },
    { key: 'strict4', label: 'Wild +4 only without a matching colour', type: 'toggle', default: false, when: notRuthless },
  ],
  rules: [
    'Play a card that matches the colour or the number/symbol on top of the pile. Wild cards go on anything.',
    'Skip: next player misses a turn. Reverse: direction flips (with two players it works like Skip). +2 / +4: next player draws and misses a turn.',
    'Down to two cards? Tap "Last card!" before you play. If you forget, anyone can tap "Catch" before the next player moves, and you draw 2.',
    'Ruthless mode: draw cards stack (equal or higher value), you draw until you can play, 7 swaps hands with anyone, 0 passes every hand along, Discard All dumps every card of that colour, Skip Everyone gives you another turn, Colour Roulette makes the next player flip cards until their chosen colour appears.',
    'Ruthless mode: anyone holding 25 or more cards is knocked out. Last player standing, or first to empty their hand, wins.',
  ],
};

// ───────────────────────────── engine ─────────────────────────────

export const COLORS = ['R', 'Y', 'G', 'B'];
export const COLOR_NAME = { R: 'red', Y: 'yellow', G: 'green', B: 'blue' };
const DRAW_VAL = { D2: 2, D4: 4, W4: 4, WR4: 4, W6: 6, W10: 10 };
export const isWild = (c) => c[0] === 'K';
export const val = (c) => c.slice(1);

export function classicDeck() {
  const d = [];
  for (const c of COLORS) {
    d.push(c + '0');
    for (let n = 1; n <= 9; n++) d.push(c + n, c + n);
    for (const v of ['S', 'R', 'D2']) d.push(c + v, c + v);
  }
  for (let i = 0; i < 4; i++) d.push('KW', 'KW4');
  return d; // 108
}

export function ruthlessDeck() {
  const d = [];
  for (const c of COLORS) {
    for (let n = 0; n <= 9; n++) d.push(c + n, c + n);
    for (let i = 0; i < 3; i++) d.push(c + 'S', c + 'R', c + 'D2', c + 'DA');
    for (let i = 0; i < 2; i++) d.push(c + 'SA', c + 'D4');
  }
  for (let i = 0; i < 8; i++) d.push('KWR4', 'KWC');
  for (let i = 0; i < 4; i++) d.push('KW6', 'KW10');
  return d; // 168
}

export function cardName(c) {
  const v = val(c);
  const names = { S: 'Skip', R: 'Reverse', D2: '+2', D4: '+4', DA: 'Discard All', SA: 'Skip Everyone',
    W: 'Wild', W4: 'Wild +4', WR4: 'Wild Reverse +4', W6: 'Wild +6', W10: 'Wild +10', WC: 'Colour Roulette' };
  return (isWild(c) ? '' : COLOR_NAME[c[0]] + ' ') + (names[v] || v);
}

const cur = (st) => st.order[st.turn];
const alive = (st) => st.order.filter((u) => !st.out[u]);

function nextIdx(st, from = st.turn, steps = 1) {
  const n = st.order.length;
  if (!alive(st).length) return from;
  let i = from, k = 0;
  while (k < steps) {
    i = (i + st.dir + n) % n;
    if (!st.out[st.order[i]]) k++;
  }
  return i;
}
const advance = (st, steps = 1) => { st.turn = nextIdx(st, st.turn, steps); };

function log(st, text) {
  st.log.push(text);
  if (st.log.length > 6) st.log.shift();
}

function takeTop(st, rng) {
  if (!st.draw.length) {
    if (st.discard.length <= 1) return null;
    const top = st.discard.pop();
    st.draw = shuffle(st.discard, rng);
    st.discard = [top];
    log(st, 'The discard pile was shuffled into a new draw pile.');
  }
  return st.draw.pop();
}

function knockout(st, uid) {
  if (!st.o.mercy || st.out[uid] || st.hands[uid].length < 25) return false;
  st.out[uid] = true;
  st.discard.splice(0, 0, ...st.hands[uid]);
  st.hands[uid] = [];
  st.called[uid] = false;
  if (st.vulnerable === uid) st.vulnerable = null;
  log(st, `@${uid} hit 25 cards and is knocked out!`);
  const left = alive(st);
  if (left.length === 1) { st.winner = left[0]; log(st, `@${left[0]} is the last one standing!`); }
  return true;
}

function give(st, uid, k, rng) {
  let got = 0;
  for (let i = 0; i < k; i++) {
    const c = takeTop(st, rng);
    if (!c) break;
    st.hands[uid].push(c);
    got++;
  }
  knockout(st, uid);
  return got;
}

/** Can `uid` legally put `card` on the pile right now (ignoring turn / drawn-card rules)? */
export function matches(st, uid, card) {
  const v = val(card);
  if (st.pending > 0) {
    const dv = DRAW_VAL[v] || 0;
    return dv > 0 && dv >= st.pendingMin;
  }
  if (isWild(card)) {
    if (v === 'W4' && st.o.strict4) return !st.hands[uid].some((c) => c[0] === st.color);
    return true;
  }
  const top = st.discard[st.discard.length - 1];
  return card[0] === st.color || (!isWild(top) && v === val(top));
}

/** Cards in uid's hand that may be played right now. */
export function playable(st, uid) {
  if (st.winner || st.phase !== 'play' || cur(st) !== uid) return [];
  const hand = st.hands[uid] || [];
  if (st.mustPlay) return hand.includes(st.mustPlay) ? [st.mustPlay] : [];
  if (st.drawn) return hand.includes(st.drawn) && matches(st, uid, st.drawn) ? [st.drawn] : [];
  return hand.filter((c) => matches(st, uid, c));
}

export function setup(players, opts = {}, ctx) {
  const ruthless = opts.mode === 'ruthless';
  const o = ruthless
    ? { stack: true, sevenZero: true, drawToMatch: true, strict4: false, mercy: true }
    : { stack: !!opts.stack, sevenZero: !!opts.sevenZero, drawToMatch: !!opts.drawToMatch, strict4: !!opts.strict4, mercy: false };
  const deck = shuffle(ruthless ? ruthlessDeck() : classicDeck(), ctx.rng);
  const order = players.map((p) => p.uid);
  const hands = {};
  for (const u of order) hands[u] = deck.splice(0, 7);
  const firstIdx = deck.findIndex((c) => /^[RYGB]\d$/.test(c));
  const first = deck.splice(firstIdx, 1)[0];
  return {
    mode: ruthless ? 'ruthless' : 'classic', o, order, out: {}, hands,
    draw: deck, discard: [first], color: first[0],
    turn: ctx.rng(order.length), dir: 1,
    pending: 0, pendingMin: 0, phase: 'play', victim: null,
    drawn: null, mustPlay: null, called: {}, vulnerable: null,
    winner: null, log: [], n: 0,
  };
}

function hit(st, k, rng) {
  if (st.o.stack) {
    st.pending += k;
    st.pendingMin = k;
    advance(st, 1);
    log(st, `@${cur(st)} must stack a draw card or take ${st.pending}.`);
  } else {
    const vi = nextIdx(st);
    const victim = st.order[vi];
    const got = give(st, victim, k, rng);
    log(st, `@${victim} draws ${got} and misses a turn.`);
    st.turn = vi;
    advance(st, 1);
  }
}

function doPlay(st, uid, a, rng) {
  const hand = st.hands[uid];
  const card = a.card;
  if (!hand.includes(card)) fail("You don't have that card.");
  if (st.mustPlay && card !== st.mustPlay) fail('You have to play the card you just drew.');
  if (st.drawn && card !== st.drawn) fail('You can only play the card you just drew, or keep it.');
  if (!matches(st, uid, card)) {
    fail(st.pending ? `Stack a draw card worth ${st.pendingMin} or more, or take ${st.pending} cards.` : "That card doesn't match.");
  }
  const v = val(card);
  const wild = isWild(card);
  if (wild && v !== 'WC' && !COLORS.includes(a.color)) fail('Pick a colour.');
  const others = alive(st).filter((u) => u !== uid);
  if (v === '7' && st.o.sevenZero && hand.length > 1 && !others.includes(a.target)) fail('Pick who to swap hands with.');

  removeOne(hand, card);
  st.discard.push(card);
  st.drawn = null;
  st.mustPlay = null;
  if (!wild) st.color = card[0];
  else if (v !== 'WC') st.color = a.color;
  const called = !!a.lastCard || !!st.called[uid];
  st.called[uid] = false;
  log(st, `@${uid} played ${cardName(card)}${wild && v !== 'WC' ? ` and picked ${COLOR_NAME[a.color]}` : ''}.`);

  if (!hand.length) { st.winner = uid; log(st, `@${uid} played their last card!`); return; }

  switch (v) {
    case 'S': advance(st, 2); break;
    case 'R': st.dir *= -1; advance(st, alive(st).length === 2 ? 2 : 1); break;
    case 'SA': log(st, `Everyone else is skipped. @${uid} goes again.`); break;
    case 'DA': {
      const same = hand.filter((c) => c[0] === card[0]);
      for (const c of same) removeOne(hand, c);
      st.discard.splice(st.discard.length - 1, 0, ...same);
      if (same.length) log(st, `@${uid} dumped ${same.length} more ${COLOR_NAME[card[0]]} card${same.length > 1 ? 's' : ''}.`);
      if (!hand.length) { st.winner = uid; log(st, `@${uid} emptied their hand!`); return; }
      advance(st, 1);
      break;
    }
    case 'WC':
      advance(st, 1);
      st.phase = 'roulette';
      st.victim = cur(st);
      log(st, `@${st.victim} picks a colour and flips until it shows up.`);
      break;
    case 'WR4': st.dir *= -1; hit(st, 4, rng); break;
    case 'D2': case 'D4': case 'W4': case 'W6': case 'W10': hit(st, DRAW_VAL[v], rng); break;
    case '7':
      if (st.o.sevenZero) {
        const t = a.target;
        [st.hands[uid], st.hands[t]] = [st.hands[t], st.hands[uid]];
        st.called[t] = false;
        log(st, `@${uid} swapped hands with @${t}.`);
      }
      advance(st, 1);
      break;
    case '0':
      if (st.o.sevenZero) {
        const old = { ...st.hands };
        for (const u of alive(st)) st.hands[st.order[nextIdx(st, st.order.indexOf(u), 1)]] = old[u];
        for (const u of alive(st)) st.called[u] = false;
        log(st, 'Everyone passed their hand along.');
      }
      advance(st, 1);
      break;
    default: advance(st, 1);
  }
  if (!st.out[uid] && st.hands[uid].length === 1 && !called) st.vulnerable = uid;
}

function doDraw(st, uid, rng) {
  if (st.pending > 0) {
    const k = st.pending;
    st.pending = 0;
    st.pendingMin = 0;
    const got = give(st, uid, k, rng);
    log(st, `@${uid} took ${got} cards.`);
    if (!st.winner) advance(st, 1);
    return;
  }
  if (st.drawn || st.mustPlay) fail('You already drew this turn.');
  if (st.o.drawToMatch) {
    let n = 0, found = null;
    for (;;) {
      const c = takeTop(st, rng);
      if (!c) break;
      st.hands[uid].push(c);
      n++;
      if (matches(st, uid, c)) { found = c; break; }
      if (st.o.mercy && st.hands[uid].length >= 25) break;
    }
    log(st, `@${uid} drew ${n} card${n === 1 ? '' : 's'}.`);
    if (knockout(st, uid)) { if (!st.winner) advance(st, 1); return; }
    if (found) st.mustPlay = found;
    else advance(st, 1);
    return;
  }
  const c = takeTop(st, rng);
  if (!c) { log(st, 'No cards left to draw.'); advance(st, 1); return; }
  st.hands[uid].push(c);
  log(st, `@${uid} drew a card.`);
  if (matches(st, uid, c)) st.drawn = c;
  else advance(st, 1);
}

export function move(st, uid, a, ctx) {
  const rng = ctx.rng;
  if (st.winner) fail('This round is over.');
  if (!st.order.includes(uid) || st.out[uid]) fail(st.out[uid] ? 'You are knocked out this round.' : 'You are watching this game.');
  const turnAction = ['play', 'draw', 'pass', 'roulette'].includes(a.type);
  if (turnAction) {
    if (a.type === 'roulette') {
      if (st.phase !== 'roulette' || st.victim !== uid) fail('It is not your pick.');
    } else {
      if (st.phase !== 'play') fail('Waiting for a colour pick.');
      if (cur(st) !== uid) fail('Not your turn.');
    }
    if (st.vulnerable && st.vulnerable !== uid) st.vulnerable = null;
  }
  switch (a.type) {
    case 'play': doPlay(st, uid, a, rng); break;
    case 'draw': doDraw(st, uid, rng); break;
    case 'pass':
      if (!st.drawn) fail('Draw a card first.');
      st.drawn = null;
      log(st, `@${uid} kept the card.`);
      advance(st, 1);
      break;
    case 'roulette': {
      if (!COLORS.includes(a.color)) fail('Pick a colour.');
      let n = 0;
      for (;;) {
        const c = takeTop(st, rng);
        if (!c) break;
        st.hands[uid].push(c);
        n++;
        if (c[0] === a.color) break;
        if (st.o.mercy && st.hands[uid].length >= 25) break;
      }
      st.color = a.color;
      st.phase = 'play';
      st.victim = null;
      log(st, `@${uid} flipped ${n} card${n === 1 ? '' : 's'} hunting for ${COLOR_NAME[a.color]}.`);
      knockout(st, uid);
      if (!st.winner) advance(st, 1);
      break;
    }
    case 'call':
      if (st.vulnerable === uid) { st.vulnerable = null; log(st, `@${uid} called "Last card!" just in time.`); }
      else if (st.hands[uid].length <= 2) st.called[uid] = true;
      else fail('Call it when you are down to two cards.');
      break;
    case 'catch': {
      const v = st.vulnerable;
      if (!v || v === uid) fail('Nobody to catch right now.');
      st.vulnerable = null;
      const got = give(st, v, 2, rng);
      log(st, `@${uid} caught @${v} without "Last card!" — they draw ${got}.`);
      break;
    }
    default: fail('Unknown action.');
  }
  normalize(st);
  st.n++;
  return st;
}

function normalize(st) {
  if (st.winner) return;
  if (st.out[cur(st)]) { st.drawn = null; st.mustPlay = null; advance(st, 1); }
  if (st.phase === 'roulette' && st.out[st.victim]) { st.phase = 'play'; st.victim = null; }
}

export function removePlayer(st, uid) {
  if (st.winner || !st.order.includes(uid) || st.out[uid]) return st;
  const wasTurn = cur(st) === uid;
  st.out[uid] = true;
  st.draw.unshift(...st.hands[uid]);
  st.hands[uid] = [];
  if (st.vulnerable === uid) st.vulnerable = null;
  log(st, `@${uid} left the game.`);
  const left = alive(st);
  if (left.length === 1) { st.winner = left[0]; return st; }
  if (wasTurn) { st.drawn = null; st.mustPlay = null; }
  normalize(st);
  return st;
}

export function result(st) { return st.winner ? { winners: [st.winner] } : null; }
export function describe(st, names) { return st.winner ? `${names[st.winner] || 'Someone'} wins the round.` : ''; }
export function toAct(st) {
  if (st.winner) return [];
  if (st.phase === 'roulette') return [st.victim];
  return [cur(st)];
}

// ───────────────────────────── card art (original design) ─────────────────────────────

function icon(name) {
  const a = { viewBox: '0 0 24 24', class: 'cc-ico', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  if (name === 'skip') return s('svg', a, s('circle', { cx: 12, cy: 12, r: 8.5 }), s('path', { d: 'M6.5 17.5l11-11' }));
  if (name === 'rev') return s('svg', a, s('path', { d: 'M4 8.5h14l-3.5-3.5M20 15.5H6l3.5 3.5' }));
  if (name === 'down') return s('svg', a, s('path', { d: 'M6 5l6 6 6-6M6 12l6 6 6-6' }));
  return s('svg', a);
}

function faceBits(v) {
  switch (v) {
    case 'S': return { mid: icon('skip'), corner: icon('skip') };
    case 'R': return { mid: icon('rev'), corner: icon('rev') };
    case 'SA': return { mid: [icon('skip'), h('small', null, 'ALL')], corner: icon('skip') };
    case 'DA': return { mid: [icon('down'), h('small', null, 'ALL')], corner: icon('down') };
    case 'D2': return { mid: '+2', corner: '+2' };
    case 'D4': return { mid: '+4', corner: '+4' };
    case 'W': return { mid: null, corner: 'W', label: 'WILD' };
    case 'W4': return { mid: null, corner: '+4', label: '+4' };
    case 'WR4': return { mid: null, corner: '+4', label: [icon('rev'), '+4'] };
    case 'W6': return { mid: null, corner: '+6', label: '+6' };
    case 'W10': return { mid: null, corner: '+10', label: '+10' };
    case 'WC': return { mid: null, corner: '?', label: '?' };
    default: return { mid: v, corner: v };
  }
}

export function clashCard(c, opts = {}) {
  const v = val(c);
  const wild = isWild(c);
  const b = faceBits(v);
  const cls = ['ccard', wild ? 'wild' : 'c-' + c[0]];
  if (opts.dim) cls.push('dim');
  if (opts.play) cls.push('play');
  if (opts.big) cls.push('big');
  if (opts.onClick) cls.push('tappable');
  const el = h('div', {
    class: cls.join(' '),
    role: opts.onClick ? 'button' : 'img',
    tabindex: opts.onClick ? '0' : null,
    'aria-label': cardName(c),
    onclick: opts.onClick || null,
    onkeydown: opts.onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opts.onClick(); } } : null,
  });
  el.append(h('span.cc-corner', null, b.corner));
  if (wild) {
    el.append(h('span.cc-palette', null, COLORS.map((k) => h('i', { class: 'p-' + k }))));
    if (b.label) el.append(h('span.cc-label', null, b.label));
  } else {
    el.append(h('span.cc-mid', { class: /^\d$/.test(v) ? 'num' : '' }, b.mid));
  }
  el.append(h('span.cc-corner.br', null, b.corner));
  return el;
}

const clashBack = () => h('div.ccard.back', { 'aria-hidden': 'true' }, h('span.cc-back-mark', null, 'CC'));

// ───────────────────────────── view ─────────────────────────────

const V = { root: null, vm: null };
export function reset() { /* no per-game local state */ }

function colorButtons(onPick) {
  return h('div.cc-colors', null, COLORS.map((k) =>
    h('button', { class: 'cc-color p-' + k, onclick: () => onPick(k) }, COLOR_NAME[k])));
}

export function render(root, vm) {
  V.root = root; V.vm = vm;
  const st = vm.state;
  const me = vm.me;
  const names = vm.names;
  const playing = st.order.includes(me) && !st.out[me];
  const hand = st.hands[me] || [];
  const myTurn = !st.winner && st.phase === 'play' && cur(st) === me;
  const canPlayNow = new Set(playable(st, me));
  const top = st.discard[st.discard.length - 1];

  const seats = h('div.seats', null, st.order.map((u) => {
    const isTurn = !st.winner && (st.phase === 'roulette' ? st.victim === u : cur(st) === u);
    return h('div', { class: 'seat' + (isTurn ? ' turn' : '') + (st.out[u] ? ' out' : '') + (u === me ? ' me' : '') },
      h('span.seat-name', null, names[u] || '—', vm.online[u] === false ? h('i.off', { title: 'offline' }) : null),
      h('span.seat-meta', null, st.out[u] ? 'out' : `${st.hands[u].length} card${st.hands[u].length === 1 ? '' : 's'}`),
      st.vulnerable === u ? h('span.seat-flag', null, '1 left!') : null,
      st.called[u] ? h('span.seat-flag.ok', null, 'called') : null);
  }));

  const drawEnabled = myTurn && !st.drawn && !st.mustPlay;
  const table = h('div.cc-table', null,
    h('button', { class: 'cc-pile', disabled: !drawEnabled, 'aria-label': `Draw pile, ${st.draw.length} cards`, onclick: () => vm.act({ type: 'draw' }) },
      clashBack(), h('span.cc-count', null, st.draw.length)),
    h('div.cc-discard', { style: { '--ring': `var(--c-${st.color})` } }, clashCard(top, { big: true })),
    h('div.cc-info', null,
      h('span', { class: 'cc-dir', title: st.dir === 1 ? 'Clockwise' : 'Counter-clockwise' }, st.dir === 1 ? '↻' : '↺'),
      h('span', { class: 'cc-now p-' + st.color }, COLOR_NAME[st.color]),
      st.pending ? h('span.cc-pending', null, `+${st.pending}`) : null));

  let status = '';
  if (st.winner) status = '';
  else if (st.phase === 'roulette') status = st.victim === me ? 'Colour Roulette! Pick a colour — you flip cards until it shows up.' : `${names[st.victim] || 'Someone'} is picking a colour for the roulette…`;
  else if (myTurn) {
    if (st.pending) status = canPlayNow.size ? `Stack a +${st.pendingMin} or bigger, or take ${st.pending}.` : `You\u2019re hit with +${st.pending}.`;
    else if (st.mustPlay) status = 'You drew a card you can play — play it.';
    else if (st.drawn) status = 'You drew a playable card. Play it or keep it.';
    else status = canPlayNow.size ? 'Your turn.' : 'No match — draw a card.';
  } else if (!playing) status = st.out[me] ? 'You are knocked out this round.' : 'You are watching.';
  else status = `${names[cur(st)] || 'Someone'}'s turn.`;

  const actions = h('div.actions');
  if (st.phase === 'roulette' && st.victim === me) actions.append(colorButtons((k) => vm.act({ type: 'roulette', color: k })));
  if (myTurn && st.pending) actions.append(h('button.btn', { onclick: () => vm.act({ type: 'draw' }) }, `Take ${st.pending} cards`));
  else if (drawEnabled) actions.append(h('button.btn.ghost', { onclick: () => vm.act({ type: 'draw' }) }, 'Draw'));
  if (myTurn && st.drawn) actions.append(h('button.btn.ghost', { onclick: () => vm.act({ type: 'pass' }) }, 'Keep it'));
  if (playing && st.vulnerable === me) actions.append(h('button.btn.hot', { onclick: () => vm.act({ type: 'call' }) }, 'Last card!'));
  else if (playing && hand.length === 2 && !st.called[me] && !st.winner) actions.append(h('button.btn.ghost', { onclick: () => vm.act({ type: 'call' }) }, 'Last card!'));
  if (playing && st.vulnerable && st.vulnerable !== me) actions.append(h('button.btn.hot', { onclick: () => vm.act({ type: 'catch' }) }, `Catch ${names[st.vulnerable] || ''}!`));

  const sorted = hand.slice().sort((a, b) => {
    const ka = isWild(a) ? 'Z' : a[0], kb = isWild(b) ? 'Z' : b[0];
    return ka.localeCompare(kb) || val(a).localeCompare(val(b), undefined, { numeric: true });
  });
  const handEl = h('div.cc-hand', { 'aria-label': 'Your cards' }, sorted.map((c) => clashCard(c, {
    play: myTurn && canPlayNow.has(c),
    dim: myTurn && !canPlayNow.has(c),
    onClick: () => tapCard(c, st, vm, canPlayNow),
  })));

  root.replaceChildren(h('div.clash', null,
    seats, table,
    status ? h('p', { class: 'status' + (myTurn ? ' mine' : '') }, status) : null,
    actions,
    playing ? handEl : null,
    st.log.length ? h('ul.log', null, st.log.slice(-3).map((l) => h('li', null, vm.fmt(l)))) : null));
}

async function tapCard(c, st, vm, canPlayNow) {
  const me = vm.me;
  if (cur(st) !== me || st.phase !== 'play') { toast('Not your turn yet.'); return; }
  if (!canPlayNow.has(c)) { toast(st.pending ? `Only a draw card worth ${st.pendingMin}+ can stack.` : "That card doesn't match."); return; }
  const a = { type: 'play', card: c };
  if (isWild(c) && val(c) !== 'WC') {
    const k = await choose('Pick a colour', null, COLORS.map((x) => ({ label: COLOR_NAME[x], value: x, style: { background: `var(--c-${x})`, color: x === 'Y' ? 'var(--ink)' : '#fff' } })));
    if (!k) return;
    a.color = k;
  }
  if (val(c) === '7' && st.o.sevenZero && st.hands[me].length > 1) {
    const others = alive(st).filter((u) => u !== me);
    const t = others.length === 1 ? others[0] : await choose('Swap hands with…', null,
      others.map((u) => ({ label: vm.names[u] || 'Player', sub: `${st.hands[u].length} cards`, value: u })));
    if (!t) return;
    a.target = t;
  }
  vm.act(a);
}
