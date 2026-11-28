// Bluff: play cards face down claiming a rank; anyone may call the bluff.
import { fail, shuffle, makeDeck, next, RANKS, rk, rankPlural, rankLabel, sortHand } from '../util.js';
import { h, injectCSS, Stage, wait } from '../ui.js';
import { cardEl, backEl, handRow } from '../cards.js';
import { buildTable, fillSeat, dealAnim, flipFrom, sweepTo } from '../table.js';
import { sfx, banner } from '../fx.js';

export function setup(players, opts = {}, { rng = Math.random } = {}) {
  const copies = opts.decks === '2' || (opts.decks !== '1' && players.length >= 6) ? 2 : 1;
  const deck = shuffle(makeDeck({ copies }), rng);
  const hands = Object.fromEntries(players.map((u) => [u, []]));
  const start = Math.floor(rng() * players.length);
  deck.forEach((c, i) => hands[players[(start + i) % players.length]].push(c));
  return { players, copies, hands, pile: [], rank: null, turn: start, last: null, passes: 0, done: null, finishing: null, reveal: null, burned: 0, ev: 0, deal: 1 };
}

const live = (s) => s.players.filter((u) => s.hands[u].length > 0 || u === s.finishing);
function nextTurn(s, from) {
  let i = from;
  for (let k = 0; k < s.players.length; k++) { i = next(i, s.players.length); if (s.hands[s.players[i]].length) return i; }
  return from;
}

export function move(s0, uid, a, { rng = Math.random } = {}) {
  const s = JSON.parse(JSON.stringify(s0));
  if (s.done) fail('The game is over.');
  const me = s.players.indexOf(uid);
  if (me < 0) fail('You are watching.');
  if (a.type === 'call') {
    if (!s.last || s.last.u === uid) fail('Nothing to call.');
    const liar = s.last.cards.some((c) => rk(c) !== s.last.claim);
    const picker = liar ? s.last.u : uid;
    const all = s.pile.flatMap((p) => p.cards);
    s.hands[picker].push(...all);
    s.reveal = { cards: s.last.cards, claim: s.last.claim, liar, caller: uid, liarU: s.last.u, picker, n: all.length };
    s.ev++;
    if (!liar && s.finishing === s.last.u) { s.done = s.last.u; return s; }
    if (liar && s.finishing === s.last.u) s.finishing = null;
    const starter = liar ? uid : s.last.u;
    Object.assign(s, { pile: [], rank: null, last: null, passes: 0 });
    s.turn = s.hands[starter].length ? s.players.indexOf(starter) : nextTurn(s, s.players.indexOf(starter));
    return s;
  }
  if (s.turn !== me) fail('Not your turn.');
  if (s.finishing && s.finishing !== uid) { s.done = s.finishing; s.ev++; return s; }
  s.reveal = null;
  if (a.type === 'pass') {
    if (!s.rank || !s.last) fail('Start the round by playing cards.');
    s.passes++;
    s.ev++;
    s.lastAct = { t: 'pass', u: uid };
    const others = live(s).filter((u) => u !== s.last.u).length;
    if (s.passes >= others) {
      s.burned += s.pile.reduce((t, p) => t + p.cards.length, 0);
      const starter = s.last.u;
      Object.assign(s, { pile: [], rank: null, last: null, passes: 0, lastAct: { t: 'clear', u: starter } });
      s.turn = s.hands[starter].length ? s.players.indexOf(starter) : nextTurn(s, s.players.indexOf(starter));
    } else s.turn = nextTurn(s, me);
    return s;
  }
  if (a.type !== 'play') fail('Unknown action');
  const cards = a.cards || [];
  const max = s.copies === 2 ? 8 : 4;
  if (cards.length < 1 || cards.length > max) fail(`Play 1 to ${max} cards.`);
  const hand = s.hands[uid].slice();
  for (const c of cards) { const i = hand.indexOf(c); if (i < 0) fail('You don’t have that card.'); hand.splice(i, 1); }
  const claim = s.rank || a.rank;
  if (!RANKS.includes(claim) || claim.length !== 1) fail('Name a rank.');
  s.hands[uid] = hand;
  s.rank = claim;
  s.pile.push({ u: uid, n: cards.length, cards, claim });
  s.last = { u: uid, cards, claim };
  s.passes = 0;
  s.lastAct = { t: 'play', u: uid, n: cards.length, claim };
  s.ev++;
  if (!hand.length) s.finishing = uid;
  s.turn = nextTurn(s, me);
  return s;
}

export function result(s) {
  if (!s.done) return null;
  return { winners: [s.done], sub: 'Emptied their hand without getting caught', scores: Object.fromEntries(s.players.map((u) => [u, s.hands[u].length])), low: true, emoji: '🤥' };
}
export const toAct = (s) => (s.done ? [] : [s.players[s.turn]]);
export function removePlayer(s0, uid) {
  const s = JSON.parse(JSON.stringify(s0));
  const others = s.players.filter((u) => u !== uid && s.hands[u].length);
  if (others.length <= 1) { s.done = others[0] || null; return s; }
  // spread their cards to the pile so the game can continue
  s.burned += s.hands[uid].length;
  s.hands[uid] = [];
  if (s.finishing === uid) s.finishing = null;
  if (s.players[s.turn] === uid) s.turn = nextTurn(s, s.turn);
  s.ev++;
  return s;
}

injectCSS('bluff', `
.bluff-t .tcenter { top: 57%; }
.bluff-pile { position: relative; width: 120px; height: 120px; }
.bluff-pile .pcard { position: absolute; left: 50%; top: 50%; --cw: 54px; margin: -38px 0 0 -27px; }
.claim { background: #fff; color: #222; border-radius: 16px; padding: 6px 12px; font: 600 15px var(--head); box-shadow: 0 3px 8px rgba(0,0,0,.3); position: relative; white-space: nowrap; }
.claim::after { content: ''; position: absolute; left: 50%; bottom: -7px; border: 7px solid transparent; border-top-color: #fff; border-bottom: 0; transform: translateX(-50%); }
.round-rank { color: #fff; font: 600 13px var(--head); background: rgba(0,0,0,.3); border-radius: 99px; padding: 3px 10px; }
.rank-pick { display: grid; grid-template-columns: repeat(7, 1fr); gap: 5px; width: min(420px, 94vw); }
.rank-pick .btn { padding: 0; min-width: 0; }
.rank-pick .btn.on { --c: var(--yellow); --d: var(--yellow-d); color: #3b2a00; }
.reveal-row { display: flex; gap: 6px; }
.reveal-row .pcard { --cw: 56px; }
.reveal-row .pcard.bad { box-shadow: 0 0 0 3px var(--red), 0 0 16px var(--red); }
.reveal-row .pcard.good { box-shadow: 0 0 0 3px var(--green), 0 0 16px var(--green); }
.call-btn { --c: #e03131; --d: #a51111; font-size: 22px !important; min-width: 150px; animation: pulseK 1.2s infinite; }
`);

export function view() {
  const stage = new Stage();
  let root, ctx, prev = null, T, sel = [], pickRank = null;
  const nm = (u) => (u === ctx.me ? 'You' : ctx.name(u));

  function draw(s, { showReveal } = {}) {
    const me = ctx.me;
    T = buildTable(root, { order: s.players, me, players: ctx.players, cls: 'bluff-t' });
    const turnU = s.done ? null : s.players[s.turn];
    for (const u of s.players) if (u !== me) fillSeat(T.seats[u], { turn: u === turnU, cards: s.hands[u].length, info: s.finishing === u ? 'last cards!' : null });
    const pileCount = s.pile.reduce((t, p) => t + p.n, 0);
    const pile = h('div', { class: 'bluff-pile' }, Array.from({ length: Math.min(pileCount, 18) }, (_, i) => {
      const b = backEl();
      b.style.transform = `translate(${((i * 37) % 23) - 11}px, ${((i * 53) % 17) - 8 - i * 0.6}px) rotate(${((i * 71) % 60) - 30}deg)`;
      return b;
    }));
    const kids = [];
    if (showReveal) {
      const r = s.reveal;
      kids.push(h('div', { class: 'reveal-row' }, r.cards.map((c) => cardEl(c, { cls: rk(c) === r.claim ? 'good' : 'bad' }))));
    } else {
      if (s.last) kids.push(h('div', { class: 'claim' }, `${nm(s.last.u)}: ${s.last.cards.length} × ${s.last.cards.length > 1 ? rankPlural(s.last.claim) : rankLabel(s.last.claim)}`));
      kids.push(pile);
      kids.push(h('div', { class: 'round-rank' }, s.rank ? `Round: ${rankPlural(s.rank)} · ${pileCount} in pile` : `${nm(turnU)} start${turnU === me ? '' : 's'} a new round`));
    }
    T.center.replaceChildren(...kids);
    // hand
    const hand = sortHand(s.hands[me] || [], { order: 'SHCD' }).sort((a, b) => RANKS.indexOf(a[0]) - RANKS.indexOf(b[0]));
    sel = sel.filter((c) => hand.includes(c));
    const myTurn = ctx.playing && turnU === me;
    const cw = Math.min(72, Math.max(50, (innerWidth - 40) / 7.5));
    T.hand.replaceChildren(handRow(hand, { cw, maxWidth: Math.min(innerWidth - 16, 860), render: (c) => cardEl(c, { sel: sel.includes(c), click: (code) => { sel = sel.includes(code) ? sel.filter((x) => x !== code) : [...sel, code]; sfx.play('flip'); draw(s); } }) }));
    T.meInfo.textContent = ctx.playing ? `${hand.length} cards` : '';
    T.meBar.classList.toggle('turn-hint', myTurn);
    const acts = [];
    if (ctx.playing && s.last && s.last.u !== me && !s.done) acts.push(h('button', { class: 'btn call-btn', onclick: () => { ctx.move({ type: 'call' }, { quiet: true }); } }, 'Bluff!'));
    if (myTurn) {
      const max = s.copies === 2 ? 8 : 4;
      if (!s.rank) {
        const guess = pickRank || (sel[0] ? sel[0][0] : null);
        acts.push(h('div', { class: 'rank-pick' }, RANKS.split('').map((r) => h('button', { class: 'btn tiny ' + (guess === r ? 'on' : 'ghost'), onclick: () => { pickRank = r; draw(s); } }, rankLabel(r)))));
        acts.push(h('button', { class: 'btn green', disabled: !sel.length || sel.length > max || !guess, onclick: () => { const a = { type: 'play', cards: sel, rank: guess }; sel = []; pickRank = null; sfx.play('card'); ctx.move(a); } },
          sel.length ? `Play ${sel.length} as ${guess ? rankPlural(guess) : '…'}` : 'Select cards'));
      } else {
        acts.push(h('button', { class: 'btn green', disabled: !sel.length || sel.length > max, onclick: () => { const a = { type: 'play', cards: sel }; sel = []; sfx.play('card'); ctx.move(a); } },
          sel.length ? `Play ${sel.length} × ${rankPlural(s.rank)}` : `Select cards to play as ${rankPlural(s.rank)}`));
        if (s.last) acts.push(h('button', { class: 'btn ghost', onclick: () => ctx.move({ type: 'pass' }) }, 'Pass'));
      }
    }
    T.actions.replaceChildren(...acts);
  }

  async function update(s, skip) {
    const p = prev;
    prev = s;
    if (!skip && !p && (!s.pile.length && s.ev === 0)) {
      draw(s);
      T.hand.style.visibility = 'hidden';
      await dealAnim(T, s.players.filter((u) => (s.hands[u] || []).length), Math.min(13, Math.ceil(52 * s.copies / s.players.length)), { me: ctx.me });
      T.hand.style.visibility = '';
      return;
    }
    if (skip || !p || s.ev === p.ev) { draw(s); return; }
    if (s.reveal && (!p.reveal || s.reveal !== p.reveal) && s.ev !== p.ev && (s.pile.length === 0 || s.done)) {
      const r = s.reveal;
      sfx.play('flip');
      draw(s, { showReveal: true });
      banner(r.liar ? `${nm(r.liarU)} lied! 🤥` : 'Telling the truth! 😇', r.liar ? '' : 'green', 1400);
      sfx.play(r.liar ? 'cheer' : 'bad');
      await wait(1700);
      draw(p);
      const pileEls = [...T.center.querySelectorAll('.bluff-pile .pcard')];
      await sweepTo(pileEls, r.picker === ctx.me ? T.hand : T.seats[r.picker], { duration: 480 });
      banner(`${nm(r.picker)} pick${r.picker === ctx.me ? '' : 's'} up ${r.n}`, 'gold', 1000);
      draw(s);
      return;
    }
    draw(s);
    const L = s.lastAct || {};
    if (L.t === 'play' && s.pile.length > (p.pile.length || 0)) {
      const els = [...T.center.querySelectorAll('.bluff-pile .pcard')].slice(-L.n);
      sfx.play('card');
      await Promise.all(els.map((el, i) => flipFrom(el, L.u === ctx.me ? T.hand : T.seats[L.u], { duration: 340, delay: i * 60 })));
    } else if (L.t === 'clear') {
      banner('Everyone passed · pile cleared', 'blue', 1100);
    } else if (L.t === 'pass') sfx.play('pop');
  }

  return {
    render(r, s, c) { if (root !== r) { prev = null; stage.reset(); } root = r; ctx = c; stage.run((skip) => update(s, skip)); },
    destroy() { stage.reset(); },
  };
}
