// Court Piece (Rang): four players in fixed partnerships, first team to 7 hands wins the deal.
import { fail, shuffle, makeDeck, next, SUIT_NAME } from '../util.js';
import { h } from '../ui.js';
import { trickWinner, legalCards, trickView, suitIcon, scoreSheet, banner, sfx } from './trick.js';

const team = (s, u) => s.players.indexOf(u) % 2;
const TEAM = ['Blue', 'Red'];

export function setup(players, opts = {}, { rng = Math.random } = {}) {
  if (players.length !== 4) fail('Court Piece needs exactly 4 players.');
  const s = { players, dealer: Math.floor(rng() * 4), target: Number(opts.target || 10), scores: [0, 0], history: [], deal: 0, ev: 0 };
  return newDeal(s, rng);
}

function newDeal(s, rng) {
  const deck = shuffle(makeDeck(), rng);
  s.deal++;
  s.caller = next(s.dealer, 4);
  s.hands = {};
  s.players.forEach((u) => { s.hands[u] = deck.splice(0, 5); });
  s.stock = deck;
  Object.assign(s, { phase: 'trump', trump: null, trick: [], won: Object.fromEntries(s.players.map((u) => [u, 0])), teamWon: [0, 0], tn: 0, lastTrick: null, streak: null, turn: s.caller, round: null });
  return s;
}

export function move(s0, uid, a, { rng = Math.random } = {}) {
  const s = JSON.parse(JSON.stringify(s0));
  const me = s.players.indexOf(uid);
  if (s.phase === 'over') fail('The game is over.');
  if (a.type === 'next') {
    if (s.phase !== 'roundEnd') fail('Not yet.');
    return newDeal(s, rng);
  }
  if (me < 0) fail('You are watching.');
  if (a.type === 'trump') {
    if (s.phase !== 'trump' || me !== s.caller) fail('It’s not your call.');
    if (!'SHDC'.includes(a.suit)) fail('Pick a suit.');
    s.trump = a.suit;
    for (let k = 0; k < 2; k++) s.players.forEach((u) => s.hands[u].push(...s.stock.splice(0, 4)));
    s.stock = [];
    s.phase = 'play';
    s.turn = s.caller;
    s.ev++;
    return s;
  }
  if (a.type !== 'play') fail('Unknown action');
  if (s.phase !== 'play' || s.turn !== me) fail('Not your turn.');
  const hand = s.hands[uid];
  if (!hand.includes(a.card)) fail('You don’t have that card.');
  if (!legalCards(hand, s.trick, { trump: s.trump }).includes(a.card)) fail('Follow suit if you can.');
  hand.splice(hand.indexOf(a.card), 1);
  s.trick.push({ u: uid, c: a.card });
  s.ev++;
  if (s.trick.length < 4) { s.turn = next(s.turn, 4); return s; }
  const w = trickWinner(s.trick, s.trump);
  const wt = team(s, w);
  s.won[w]++; s.teamWon[wt]++; s.tn++;
  s.streak = s.tn === 1 ? wt : s.streak === wt ? wt : -1;
  s.lastTrick = { cards: s.trick, winner: w, n: s.tn };
  s.trick = [];
  s.turn = s.players.indexOf(w);
  if (s.teamWon[wt] >= 7) {
    const court = s.streak === wt && s.tn === 7;
    const callerTeam = s.caller % 2;
    const pts = wt === callerTeam ? (court ? 3 : 1) : (court ? 4 : 2);
    s.scores[wt] += pts;
    s.round = { win: wt, court, pts, tricks: s.teamWon.slice(), trump: s.trump, caller: s.players[s.caller] };
    s.history.push(s.round);
    if (wt === s.dealer % 2) s.dealer = next(s.dealer, 4);
    else if (court) s.dealer = (s.dealer + 2) % 4;
    s.phase = s.scores[wt] >= s.target ? 'over' : 'roundEnd';
    s.hands = Object.fromEntries(s.players.map((u) => [u, []]));
  }
  return s;
}

export function result(s) {
  if (s.phase !== 'over') return null;
  const wt = s.scores[0] >= s.target ? 0 : 1;
  return {
    winners: s.players.filter((_, i) => i % 2 === wt),
    sub: `Team ${TEAM[wt]} reached ${s.scores[wt]} points`,
    rows: [[`Team ${TEAM[0]}`, String(s.scores[0]), wt === 0], [`Team ${TEAM[1]}`, String(s.scores[1]), wt === 1], ['Deals played', String(s.history.length)]],
    delay: 2600,
  };
}
export const toAct = (s) => (s.phase === 'trump' ? [s.players[s.caller]] : s.phase === 'play' ? [s.players[s.turn]] : []);

// ───────── view ─────────
export function view() {
  const nm = (ctx, u) => (u === ctx.me ? 'You' : ctx.name(u));
  const teamBadge = (s, u) => ({ t: TEAM[team(s, u)], cls: team(s, u) ? 'red' : 'blue' });
  return trickView({
    dir: -1,
    trump: (s) => s.trump,
    waitingOn: (s) => (s.phase === 'trump' ? s.players[s.caller] : null),
    seatInfo: (s, u) => `${s.won[u] || 0} hand${s.won[u] === 1 ? '' : 's'}`,
    badges: (s, u) => [teamBadge(s, u), s.players[s.dealer] === u ? { t: 'D', cls: 'dark' } : null, s.players[s.caller] === u ? { t: '★', cls: 'gold' } : null].filter(Boolean),
    meInfo: (s, ctx) => {
      if (!ctx.playing) return `Blue ${s.teamWon[0]} · Red ${s.teamWon[1]}`;
      const t = team(s, ctx.me);
      return `Team ${TEAM[t]} · ${s.teamWon[t]}/7 hands · ${s.scores[t]} pts`;
    },
    centerHint: (s, ctx) => {
      if (s.phase === 'trump') return s.players[s.caller] === ctx.me ? 'Pick trump from your 5 cards' : `${nm(ctx, s.players[s.caller])} is choosing trump…`;
      if (s.phase === 'roundEnd') return s.round.court ? `COURT! Team ${TEAM[s.round.win]} +${s.round.pts}` : `Team ${TEAM[s.round.win]} wins the deal (+${s.round.pts})`;
      return null;
    },
    canPlay: (s, ctx) => s.phase === 'play' && s.players[s.turn] === ctx.me,
    legal: (s, me) => legalCards(s.hands[me], s.trick, { trump: s.trump }),
    scores: (s, ctx) => scoreSheet('Scores', ['Deal', 'Trump', 'Winner', 'Pts'],
      s.history.map((r, i) => [i + 1, h('span', { html: '' }, suitIcon(r.trump, 16)), (r.court ? 'COURT ' : '') + TEAM[r.win], '+' + r.pts]),
      ['', '', `Blue ${s.scores[0]}`, `Red ${s.scores[1]}`]),
    actions: (s, ctx) => {
      if (s.phase === 'trump' && s.players[s.caller] === ctx.me) {
        return [h('div', { class: 'suit-pick', style: { width: 'min(320px, 90vw)' } }, 'SHDC'.split('').map((x) => h('button', { title: SUIT_NAME[x], onclick: () => { sfx.play('pop'); ctx.move({ type: 'trump', suit: x }); } }, suitIcon(x, 38))))];
      }
      if (s.phase === 'roundEnd') return [h('button', { class: 'btn green', onclick: () => ctx.move({ type: 'next' }, { quiet: true }) }, 'Next deal →')];
      return [];
    },
    onTrick: (s, ctx) => {
      if (s.phase === 'roundEnd' || s.phase === 'over') {
        if (s.round.court) banner('COURT!', 'gold', 1600);
        else banner(`${TEAM[s.round.win]} team wins!`, s.round.win ? '' : 'blue', 1300);
        sfx.play(ctx.playing && team(s, ctx.me) === s.round.win ? 'cheer' : 'bad');
      }
    },
  });
}
