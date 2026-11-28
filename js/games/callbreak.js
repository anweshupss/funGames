// Call Break: call your hands, spades are always trump, must beat the trick when you can.
import { fail, shuffle, makeDeck, next } from '../util.js';
import { h } from '../ui.js';
import { trickWinner, legalCards, trickView, scoreSheet, banner, sfx } from './trick.js';

const r1 = (x) => Math.round(x * 10) / 10;

export function setup(players, opts = {}, { rng = Math.random } = {}) {
  if (players.length !== 4) fail('Call Break needs exactly 4 players.');
  // Standard scoring: call 3 and make 5 scores 3.2. The optional 'strict' house rule (Call Bridge,
  // as on pagat.com) treats 2 or more extra hands as a miss.
  const s = { players, dealer: Math.floor(rng() * 4), rounds: Number(opts.rounds || 5), strict: opts.strict === true, history: [], deal: 0, trump: 'S', ev: 0 };
  return newDeal(s, rng);
}

function newDeal(s, rng) {
  const deck = shuffle(makeDeck(), rng);
  s.deal++;
  s.hands = Object.fromEntries(s.players.map((u) => [u, deck.splice(0, 13)]));
  Object.assign(s, { phase: 'bid', bids: {}, trick: [], won: Object.fromEntries(s.players.map((u) => [u, 0])), tn: 0, lastTrick: null, turn: next(s.dealer, 4), round: null });
  return s;
}

export function scoreOf(bid, made, strict) {
  const ok = made >= bid && (!strict || made <= bid + 1);
  return ok ? r1(bid + 0.1 * (made - bid)) : -bid;
}
export const totals = (s) => Object.fromEntries(s.players.map((u) => [u, r1(s.history.reduce((t, r) => t + r.score[u], 0))]));

export function move(s0, uid, a, { rng = Math.random } = {}) {
  const s = JSON.parse(JSON.stringify(s0));
  const me = s.players.indexOf(uid);
  if (s.phase === 'over') fail('The game is over.');
  if (a.type === 'next') { if (s.phase !== 'roundEnd') fail('Not yet.'); return newDeal(s, rng); }
  if (me < 0) fail('You are watching.');
  if (s.turn !== me) fail('Not your turn.');
  if (a.type === 'bid') {
    if (s.phase !== 'bid') fail('Bidding is over.');
    const n = Number(a.n);
    if (!(n >= 1 && n <= 8)) fail('Call between 1 and 8.');
    s.bids[uid] = n;
    s.ev++;
    s.turn = next(s.turn, 4);
    if (Object.keys(s.bids).length === 4) { s.phase = 'play'; s.turn = next(s.dealer, 4); }
    return s;
  }
  if (a.type !== 'play' || s.phase !== 'play') fail('Not now.');
  const hand = s.hands[uid];
  if (!hand.includes(a.card)) fail('You don’t have that card.');
  if (!legalCards(hand, s.trick, { trump: 'S', mode: 'beat' }).includes(a.card)) fail('Follow suit and beat the trick if you can.');
  hand.splice(hand.indexOf(a.card), 1);
  s.trick.push({ u: uid, c: a.card });
  s.ev++;
  if (s.trick.length < 4) { s.turn = next(s.turn, 4); return s; }
  const w = trickWinner(s.trick, 'S');
  s.won[w]++; s.tn++;
  s.lastTrick = { cards: s.trick, winner: w, n: s.tn };
  s.trick = [];
  s.turn = s.players.indexOf(w);
  if (s.tn === 13) {
    const score = Object.fromEntries(s.players.map((u) => [u, scoreOf(s.bids[u], s.won[u], s.strict)]));
    s.round = { bids: { ...s.bids }, won: { ...s.won }, score };
    s.history.push(s.round);
    s.dealer = next(s.dealer, 4);
    s.phase = s.history.length >= s.rounds ? 'over' : 'roundEnd';
  }
  return s;
}

export function result(s) {
  if (s.phase !== 'over') return null;
  const t = totals(s);
  const best = Math.max(...Object.values(t));
  return { winners: s.players.filter((u) => t[u] === best), sub: `${s.rounds} rounds played`, scores: t, delay: 2600 };
}
export const toAct = (s) => (s.phase === 'bid' || s.phase === 'play' ? [s.players[s.turn]] : []);

export function view() {
  const nm = (ctx, u) => (u === ctx.me ? 'You' : ctx.name(u));
  const showScores = (s, ctx) => {
    const t = totals(s);
    scoreSheet('Scores', ['Round', ...s.players.map((u) => nm(ctx, u))],
      s.history.map((r, i) => [i + 1, ...s.players.map((u) => `${r.won[u]}/${r.bids[u]} → ${r.score[u] > 0 ? '+' : ''}${r.score[u]}`)]),
      ['Total', ...s.players.map((u) => String(t[u]))]);
  };
  const v = trickView({
    dir: 1,
    trump: () => 'S',
    waitingOn: (s) => (s.phase === 'bid' ? s.players[s.turn] : null),
    seatInfo: (s, u) => (s.bids[u] != null ? `${s.won[u]} / ${s.bids[u]}` : s.phase === 'bid' ? 'calling…' : ''),
    badges: (s, u) => [s.players[s.dealer] === u ? { t: 'D', cls: 'dark' } : null].filter(Boolean),
    meInfo: (s, ctx) => {
      if (!ctx.playing) return `Round ${s.history.length + (s.phase === 'roundEnd' ? 0 : 1)} of ${s.rounds}`;
      const b = s.bids[ctx.me];
      const tot = totals(s)[ctx.me];
      return `${b != null ? `Made ${s.won[ctx.me]} of ${b}` : 'Your call?'} · Total ${tot}`;
    },
    centerHint: (s, ctx) => {
      if (s.phase === 'bid') return s.players[s.turn] === ctx.me ? 'How many hands will you make?' : `${nm(ctx, s.players[s.turn])} is calling…`;
      if (s.phase === 'roundEnd') return `Round ${s.history.length} done`;
      return null;
    },
    canPlay: (s, ctx) => s.phase === 'play' && s.players[s.turn] === ctx.me,
    legal: (s, me) => legalCards(s.hands[me], s.trick, { trump: 'S', mode: 'beat' }),
    illegalMsg: () => 'Follow suit and beat the highest card if you can; when out of the suit, play a winning spade.',
    scores: showScores,
    actions: (s, ctx) => {
      if (s.phase === 'bid' && s.players[s.turn] === ctx.me) {
        return [h('div', { class: 'bid-grid', style: { gridTemplateColumns: 'repeat(8, 1fr)', width: 'min(440px, 94vw)' } },
          [1, 2, 3, 4, 5, 6, 7, 8].map((n) => h('button', { class: 'btn small ' + (n <= 3 ? 'blue' : n <= 5 ? 'green' : 'red'), onclick: () => { sfx.play('pop'); ctx.move({ type: 'bid', n }); } }, n)))];
      }
      if (s.phase === 'roundEnd') return [h('button', { class: 'btn small ghost', onclick: () => showScores(s, ctx) }, '📊 Scores'), h('button', { class: 'btn green', onclick: () => ctx.move({ type: 'next' }, { quiet: true }) }, 'Next round →')];
      return [];
    },
    onTrick: (s, ctx) => {
      if (s.round && (s.phase === 'roundEnd' || s.phase === 'over') && ctx.playing) {
        const sc = s.round.score[ctx.me];
        banner(sc > 0 ? `+${sc} 🎯` : `${sc} 😬`, sc > 0 ? 'green' : '', 1500);
        sfx.play(sc > 0 ? 'cheer' : 'bad');
        if (s.phase === 'roundEnd') setTimeout(() => showScores(s, ctx), 1600);
      }
    },
  });
  return v;
}
