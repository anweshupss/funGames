// 3-2-5 (Teen Do Paanch): three players with targets of 5, 3 and 2 hands that rotate each deal.
// Players who beat their target pull cards from those who fell short in the next deal.
import { fail, shuffle, makeDeck, next, shuffle as mix, st as suitOf, SUIT_NAME } from '../util.js';
import { h } from '../ui.js';
import { backEl } from '../cards.js';
import { trickWinner, legalCards, trickView, suitIcon, scoreSheet, banner, sfx } from './trick.js';

const deck30 = () => makeDeck({ filter: (c) => 'AKQJT98'.includes(c[0]) || c === '7H' || c === '7S' });

export function setup(players, opts = {}, { rng = Math.random } = {}) {
  if (players.length !== 3) fail('3-2-5 needs exactly 3 players.');
  const s = { players, dealer: Math.floor(rng() * 3), deals: Number(opts.deals || 6), totals: Object.fromEntries(players.map((u) => [u, 0])), history: [], deal: 0, owed: null, ev: 0 };
  return newDeal(s, rng);
}

function roles(s) {
  const caller = next(s.dealer, 3), third = next(caller, 3);
  return { caller, third, dealer: s.dealer };
}

function newDeal(s, rng) {
  const d = shuffle(deck30(), rng);
  s.deal++;
  const r = roles(s);
  s.caller = r.caller;
  s.target = { [s.players[r.caller]]: 5, [s.players[r.third]]: 3, [s.players[r.dealer]]: 2 };
  s.hands = Object.fromEntries(s.players.map((u) => [u, d.splice(0, 5)]));
  s.stock = d;
  // pulls owed from the previous deal, ordered as the rules say
  const pulls = [];
  if (s.owed) {
    const owe = { ...s.owed };
    const cred = [r.caller, r.third, r.dealer].map((i) => s.players[i]);
    const debt = [r.dealer, r.third, r.caller].map((i) => s.players[i]);
    for (const c of cred) for (let k = 0; k < Math.max(0, owe[c]); k++) {
      const d2 = debt.find((x) => owe[x] < 0);
      if (!d2) break;
      owe[d2]++;
      pulls.push({ to: c, from: d2 });
    }
  }
  Object.assign(s, { phase: 'trump', trump: null, trick: [], won: Object.fromEntries(s.players.map((u) => [u, 0])), tn: 0, lastTrick: null, turn: r.caller, pulls, pull: null, round: null });
  return s;
}

function startPulls(s, rng) {
  if (!s.pulls.length) { s.phase = 'play'; s.turn = s.caller; return; }
  const p = s.pulls.shift();
  s.pull = { ...p, step: 'take', taken: null };
  s.hands[p.from] = mix(s.hands[p.from], rng); // the debtor fans their cards face down
  s.phase = 'pull';
}

export function move(s0, uid, a, { rng = Math.random } = {}) {
  const s = JSON.parse(JSON.stringify(s0));
  const me = s.players.indexOf(uid);
  if (s.phase === 'over') fail('The game is over.');
  if (a.type === 'next') { if (s.phase !== 'roundEnd') fail('Not yet.'); return newDeal(s, rng); }
  if (me < 0) fail('You are watching.');
  if (a.type === 'trump') {
    if (s.phase !== 'trump' || me !== s.caller) fail('It’s not your call.');
    if (!'SHDC'.includes(a.suit)) fail('Pick a suit.');
    s.trump = a.suit;
    s.players.forEach((u) => s.hands[u].push(...s.stock.splice(0, 3)));
    s.players.forEach((u) => s.hands[u].push(...s.stock.splice(0, 2)));
    s.stock = [];
    s.ev++;
    startPulls(s, rng);
    return s;
  }
  if (a.type === 'take' || a.type === 'give') {
    const p = s.pull;
    if (s.phase !== 'pull' || p.to !== uid) fail('Not your pull.');
    if (a.type === 'take') {
      if (p.step !== 'take') fail('Give a card back first.');
      const src = s.hands[p.from];
      const i = Math.max(0, Math.min(src.length - 1, Number(a.i) || 0));
      const c = src.splice(i, 1)[0];
      s.hands[uid].push(c);
      p.taken = c; p.step = 'give';
    } else {
      if (p.step !== 'give') fail('Pull a card first.');
      const hand = s.hands[uid];
      if (!hand.includes(a.card)) fail('You don’t have that card.');
      if (a.card === p.taken) fail('You can’t give back the card you just pulled.');
      if (hand.filter((c) => suitOf(c) === suitOf(a.card)).length < 3) fail('Give from a suit where you keep at least two cards.');
      hand.splice(hand.indexOf(a.card), 1);
      s.hands[p.from].push(a.card);
      s.pull = null;
      startPulls(s, rng);
    }
    s.ev++;
    return s;
  }
  if (a.type !== 'play' || s.phase !== 'play') fail('Not now.');
  if (s.turn !== me) fail('Not your turn.');
  const hand = s.hands[uid];
  if (!hand.includes(a.card)) fail('You don’t have that card.');
  if (!legalCards(hand, s.trick, { trump: s.trump }).includes(a.card)) fail('Follow suit if you can.');
  hand.splice(hand.indexOf(a.card), 1);
  s.trick.push({ u: uid, c: a.card });
  s.ev++;
  if (s.trick.length < 3) { s.turn = next(s.turn, 3); return s; }
  const w = trickWinner(s.trick, s.trump);
  s.won[w]++; s.tn++;
  s.lastTrick = { cards: s.trick, winner: w, n: s.tn };
  s.trick = [];
  s.turn = s.players.indexOf(w);
  if (s.tn === 10) {
    const diff = Object.fromEntries(s.players.map((u) => [u, s.won[u] - s.target[u]]));
    s.players.forEach((u) => { s.totals[u] += diff[u]; });
    s.round = { target: { ...s.target }, won: { ...s.won }, diff, trump: s.trump };
    s.history.push(s.round);
    s.owed = diff;
    s.dealer = next(s.dealer, 3);
    s.phase = s.history.length >= s.deals ? 'over' : 'roundEnd';
  }
  return s;
}

export function result(s) {
  if (s.phase !== 'over') return null;
  const best = Math.max(...Object.values(s.totals));
  return { winners: s.players.filter((u) => s.totals[u] === best), sub: `${s.deals} deals · hands above or below target`, scores: s.totals, delay: 2600 };
}
export const toAct = (s) => (s.phase === 'trump' ? [s.players[s.caller]] : s.phase === 'pull' ? [s.pull.to] : s.phase === 'play' ? [s.players[s.turn]] : []);

export function view() {
  const nm = (ctx, u) => (u === ctx.me ? 'You' : ctx.name(u));
  const showScores = (s, ctx) => scoreSheet('Scores', ['Deal', ...s.players.map((u) => nm(ctx, u))],
    s.history.map((r, i) => [i + 1, ...s.players.map((u) => `${r.won[u]}/${r.target[u]} (${r.diff[u] > 0 ? '+' : ''}${r.diff[u]})`)]),
    ['Total', ...s.players.map((u) => (s.totals[u] > 0 ? '+' : '') + s.totals[u])]);
  return trickView({
    dir: -1,
    trump: (s) => s.trump,
    waitingOn: (s) => (s.phase === 'trump' ? s.players[s.caller] : s.phase === 'pull' ? s.pull.to : null),
    seatInfo: (s, u) => `${s.won[u]} / ${s.target[u]}`,
    badges: (s, u) => [{ t: `🎯${s.target[u]}`, cls: 'gold' }, s.players[s.dealer] === u ? { t: 'D', cls: 'dark' } : null].filter(Boolean),
    meInfo: (s, ctx) => (ctx.playing ? `Target ${s.target[ctx.me]} · made ${s.won[ctx.me]} · total ${s.totals[ctx.me] > 0 ? '+' : ''}${s.totals[ctx.me]}` : `Deal ${s.deal} of ${s.deals}`),
    centerHint: (s, ctx) => {
      if (s.phase === 'trump') return s.players[s.caller] === ctx.me ? 'You need 5 — pick trump' : `${nm(ctx, s.players[s.caller])} is picking trump…`;
      if (s.phase === 'pull') return s.pull.to === ctx.me ? (s.pull.step === 'take' ? `Pull a card from ${nm(ctx, s.pull.from)}` : 'Give a card back') : `${nm(ctx, s.pull.to)} pulls from ${nm(ctx, s.pull.from)}`;
      if (s.phase === 'roundEnd') return 'Deal finished';
      return null;
    },
    canPlay: (s, ctx) => s.phase === 'play' && s.players[s.turn] === ctx.me,
    legal: (s, me) => legalCards(s.hands[me], s.trick, { trump: s.trump }),
    onTapCard: (s, ctx, c) => {
      if (s.phase === 'pull' && s.pull.to === ctx.me && s.pull.step === 'give') ctx.move({ type: 'give', card: c });
    },
    scores: showScores,
    actions: (s, ctx) => {
      if (s.phase === 'trump' && s.players[s.caller] === ctx.me) {
        return [h('div', { class: 'suit-pick', style: { width: 'min(320px, 90vw)' } }, 'SHDC'.split('').map((x) => h('button', { title: SUIT_NAME[x], onclick: () => { sfx.play('pop'); ctx.move({ type: 'trump', suit: x }); } }, suitIcon(x, 38))))];
      }
      if (s.phase === 'pull' && s.pull.to === ctx.me && s.pull.step === 'take') {
        const n = s.hands[s.pull.from].length;
        return [h('div', { class: 'pull-row' }, Array.from({ length: n }, (_, i) => h('button', { class: 'pull-card', onclick: () => { sfx.play('flip'); ctx.move({ type: 'take', i }); } }, backEl())))];
      }
      if (s.phase === 'pull' && s.pull.to === ctx.me) return [h('div', { class: 'hint turn-hint' }, 'Tap a card to give back (from a suit you hold 3+ of)')];
      if (s.phase === 'roundEnd') return [h('button', { class: 'btn small ghost', onclick: () => showScores(s, ctx) }, '📊 Scores'), h('button', { class: 'btn green', onclick: () => ctx.move({ type: 'next' }, { quiet: true }) }, 'Next deal →')];
      return [];
    },
    onTrick: (s, ctx) => {
      if (s.round && (s.phase === 'roundEnd' || s.phase === 'over') && ctx.playing) {
        const d = s.round.diff[ctx.me];
        banner(d > 0 ? `+${d} extra! 🎉` : d === 0 ? 'Target made 👍' : `${d} short 😬`, d >= 0 ? 'green' : '', 1500);
        sfx.play(d >= 0 ? 'cheer' : 'bad');
      }
    },
  });
}
