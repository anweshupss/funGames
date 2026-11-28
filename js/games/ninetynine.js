// 99: add your card to the running count; whoever can’t stay at 99 or below loses a life.
import { fail, shuffle, makeDeck, next, rk, rankLabel } from '../util.js';
import { h, injectCSS, Stage, wait } from '../ui.js';
import { cardEl, backEl, handRow } from '../cards.js';
import { buildTable, fillSeat, dealAnim, flipFrom } from '../table.js';
import { sfx, banner } from '../fx.js';

export function effect(c, total, twists) {
  const r = rk(c);
  if (r === 'K') return { total: 99, label: '→ 99' };
  if (twists && r === '4') return { total, reverse: true, label: 'reverse' };
  if (twists && r === '9') return { total, label: 'hold' };
  if (twists && r === 'T') return { total: Math.max(0, total - 10), label: '−10' };
  const v = r === 'A' ? 1 : r === 'T' || r === 'J' || r === 'Q' ? 10 : Number(r);
  return { total: total + v, label: '+' + v };
}

export function setup(players, opts = {}, { rng = Math.random } = {}) {
  const lives = Number(opts.lives || 3);
  const s = { players, twists: opts.twists !== false, lives: Object.fromEntries(players.map((u) => [u, lives])), maxLives: lives, dir: 1, turn: Math.floor(rng() * players.length), round: 0, deal: 0, ev: 0, last: null, ko: [], winner: null };
  return newRound(s, rng);
}
const alive = (s) => s.players.filter((u) => s.lives[u] > 0);
function newRound(s, rng) {
  const copies = alive(s).length > 4 ? 2 : 1;
  s.deck = shuffle(makeDeck({ copies }), rng);
  s.hands = Object.fromEntries(s.players.map((u) => [u, s.lives[u] > 0 ? s.deck.splice(0, 3) : []]));
  s.discard = []; s.total = 0; s.dir = 1; s.round++; s.deal++;
  return s;
}
function step(s, i) { const N = s.players.length; do { i = (i + s.dir + N) % N; } while (s.lives[s.players[i]] <= 0); return i; }
export const playable = (s, u) => (s.hands[u] || []).filter((c) => effect(c, s.total, s.twists).total <= 99);

// If the player to move cannot stay at 99, they lose a life and a new round starts.
function checkBust(s, rng) {
  const u = s.players[s.turn];
  if (playable(s, u).length) return;
  s.lives[u]--;
  s.last = { t: 'bust', u, total: s.total, hand: s.hands[u].slice() };
  if (s.lives[u] <= 0) s.ko.push(u);
  const left = alive(s);
  if (left.length === 1) { s.winner = left[0]; return; }
  newRound(s, rng);
  if (s.lives[u] <= 0) s.turn = step(s, s.turn);
}

export function move(s0, uid, a, { rng = Math.random } = {}) {
  const s = JSON.parse(JSON.stringify(s0));
  if (s.winner) fail('The game is over.');
  const me = s.players.indexOf(uid);
  if (me !== s.turn) fail('Not your turn.');
  if (a.type !== 'play') fail('Unknown action');
  const hand = s.hands[uid];
  if (!hand.includes(a.card)) fail('You don’t have that card.');
  const e = effect(a.card, s.total, s.twists);
  if (e.total > 99) fail('That would take the count over 99.');
  hand.splice(hand.indexOf(a.card), 1);
  s.discard.push(a.card);
  s.total = e.total;
  if (e.reverse) s.dir = -s.dir;
  if (!s.deck.length) { s.deck = shuffle(s.discard.splice(0, s.discard.length - 1), rng); }
  if (s.deck.length) hand.push(s.deck.pop());
  s.last = { t: 'play', u: uid, c: a.card, label: e.label, total: s.total };
  s.ev++;
  s.turn = step(s, me);
  checkBust(s, rng);
  return s;
}

export function result(s) {
  if (!s.winner) return null;
  return { winners: [s.winner], sub: 'Last one standing', scores: Object.fromEntries(s.players.map((u) => [u, s.lives[u]])), emoji: '💯' };
}
export const toAct = (s) => (s.winner ? [] : [s.players[s.turn]]);
export function removePlayer(s0, uid, { rng = Math.random } = {}) {
  const s = JSON.parse(JSON.stringify(s0));
  if (s.winner || s.lives[uid] <= 0) return s;
  s.lives[uid] = 0; s.hands[uid] = []; s.ko.push(uid);
  const left = alive(s);
  if (left.length === 1) { s.winner = left[0]; return s; }
  if (s.players[s.turn] === uid) { s.turn = step(s, s.turn); checkBust(s, rng); }
  s.ev++;
  return s;
}

injectCSS('ninetynine', `
.nn-center { display: flex; align-items: center; gap: 16px; }
.nn-count { width: 112px; height: 112px; border-radius: 50%; display: grid; place-items: center; font: 700 50px var(--head); color: #fff; background: radial-gradient(circle at 35% 30%, #4dabf7, #1864ab); box-shadow: 0 6px 0 rgba(0,0,0,.25), inset 0 -6px 0 rgba(0,0,0,.2); border: 5px solid rgba(255,255,255,.8); transition: background .3s; }
.nn-count.warm { background: radial-gradient(circle at 35% 30%, #ffd43b, #f08c00); }
.nn-count.hot { background: radial-gradient(circle at 35% 30%, #ff8787, #c92a2a); animation: pulseK .9s infinite; }
.nn-count small { display: block; font-size: 11px; margin-top: -18px; opacity: .85; }
.nn-pile { position: relative; width: 62px; height: 86px; }
.nn-pile .pcard { position: absolute; --cw: 60px; }
.lives { letter-spacing: -2px; }
.nn-label { position: absolute; top: -26px; left: 50%; transform: translateX(-50%); background: #fff; color: #222; font: 700 13px var(--head); border-radius: 99px; padding: 2px 8px; white-space: nowrap; box-shadow: 0 2px 4px rgba(0,0,0,.3); }
.nn-dir { color: #fff; font-size: 26px; text-shadow: 0 2px 3px rgba(0,0,0,.4); }
`);

export function view() {
  const stage = new Stage();
  let root, ctx, prev = null, T, sel = null;
  const nm = (u) => (u === ctx.me ? 'You' : ctx.name(u));
  const hearts = (s, u) => h('span', { class: 'lives' }, '❤️'.repeat(Math.max(0, s.lives[u])) + '🖤'.repeat(Math.max(0, s.maxLives - s.lives[u])));

  function draw(s, countOverride) {
    const me = ctx.me;
    T = buildTable(root, { order: s.players, me, players: ctx.players });
    const turnU = s.winner ? null : s.players[s.turn];
    for (const u of s.players) if (u !== me) fillSeat(T.seats[u], { turn: u === turnU, cards: s.hands[u].length, info: hearts(s, u), dim: s.lives[u] <= 0 });
    const total = countOverride ?? s.total;
    const top = s.discard[s.discard.length - 1];
    T.center.replaceChildren(h('div', { class: 'nn-center' },
      h('div', { class: 'nn-pile' }, top ? cardEl(top) : backEl(), s.last?.t === 'play' && top ? h('span', { class: 'nn-label' }, s.last.label) : null),
      h('div', { class: 'nn-count' + (total >= 90 ? ' hot' : total >= 70 ? ' warm' : '') }, String(total)),
      h('div', { class: 'nn-dir' }, s.dir === 1 ? '↻' : '↺')),
    h('div', { class: 'hint center-hint' }, s.winner ? '' : `${nm(turnU)}${turnU === me ? 'r' : '’s'} turn`));
    const hand = s.hands[me] || [];
    const myTurn = ctx.playing && turnU === me;
    const ok = myTurn ? playable(s, me) : [];
    if (sel && !hand.includes(sel)) sel = null;
    T.hand.replaceChildren(handRow(hand, { cw: Math.min(92, (innerWidth - 60) / 3.4), minGap: 60, render: (c) => cardEl(c, {
      sel: sel === c, dim: myTurn && !ok.includes(c),
      click: (code) => {
        if (!myTurn) return;
        if (!ok.includes(code)) { sfx.play('error'); ctx.toast('That would go over 99'); return; }
        if (sel === code) { sel = null; sfx.play('card'); ctx.move({ type: 'play', card: code }); } else { sel = code; draw(s); }
      },
    }) }));
    T.meInfo.replaceChildren(ctx.playing ? hearts(s, me) : '');
    T.meBar.classList.toggle('turn-hint', myTurn);
    const acts = [];
    if (myTurn && sel) { const e = effect(sel, s.total, s.twists); acts.push(h('div', { class: 'hint turn-hint' }, `Tap again: ${s.total} ${e.label} = ${e.total}`)); }
    else if (myTurn) acts.push(h('div', { class: 'hint turn-hint' }, 'Your turn — keep it at 99 or under'));
    T.actions.replaceChildren(...acts);
  }

  async function update(s, skip) {
    const p = prev;
    prev = s;
    if (!skip && !p && (s.ev === 0 && !s.discard.length)) {
      draw(s);
      T.hand.style.visibility = 'hidden';
      await dealAnim(T, s.players.filter((u) => (s.hands[u] || []).length), 3, { me: ctx.me });
      T.hand.style.visibility = '';
      return;
    }
    if (skip || !p || s.ev === p.ev) { draw(s); return; }
    if (s.last?.t === 'bust') {
      // show the final play that caused it, then the bust
      draw(s, s.last.total);
      sfx.play('bad');
      await banner(`${nm(s.last.u)} bust at ${s.last.total}! 💔`, '', 1500);
      const newKo = s.ko.filter((u) => !p.ko.includes(u));
      if (newKo.length) await banner(`${nm(newKo[0])} is out`, 'gold', 1000);
      draw(s);
      return;
    }
    draw(s);
    if (s.last?.t === 'play') {
      const el = T.center.querySelector('.nn-pile .pcard');
      await flipFrom(el, s.last.u === ctx.me ? T.hand : T.seats[s.last.u], { duration: 340, rotate: 20 });
      sfx.play('card');
      const cnt = T.center.querySelector('.nn-count');
      cnt?.animate([{ transform: 'scale(1.3)' }, { transform: 'scale(1)' }], { duration: 300 });
      if (s.total === 99) banner('99!', 'gold', 800);
    }
  }

  return {
    render(r, s, c) { if (root !== r) { prev = null; stage.reset(); } root = r; ctx = c; stage.run((skip) => update(s, skip)); },
    destroy() { stage.reset(); },
  };
}
