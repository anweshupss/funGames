// Go Fish: ask for ranks, collect books of four.
import { fail, shuffle, makeDeck, next, RANKS, rk, rankPlural, rankLabel } from '../util.js';
import { h, injectCSS, Stage, wait, fly, rectOf } from '../ui.js';
import { cardEl, backEl, handRow } from '../cards.js';
import { buildTable, fillSeat, dealAnim, flipFrom } from '../table.js';
import { sfx, banner } from '../fx.js';
import { avatarEl } from '../avatars.js';

export function setup(players, opts = {}, { rng = Math.random } = {}) {
  const pond = shuffle(makeDeck(), rng);
  const n = players.length <= 3 ? 7 : 5;
  const hands = Object.fromEntries(players.map((u) => [u, pond.splice(0, n)]));
  const s = { players, hands, pond, books: Object.fromEntries(players.map((u) => [u, []])), turn: Math.floor(rng() * players.length), last: null, ev: 0, deal: 1, over: false };
  players.forEach((u) => collect(s, u));
  settle(s);
  return s;
}

function collect(s, u) {
  const made = [];
  for (const r of RANKS) {
    const cs = s.hands[u].filter((c) => rk(c) === r);
    if (cs.length === 4) { s.hands[u] = s.hands[u].filter((c) => rk(c) !== r); s.books[u].push(r); made.push(r); }
  }
  return made;
}
// Make sure the player to move can act: refill an empty hand from the pond, or skip them.
function settle(s) {
  const total = Object.values(s.books).reduce((t, b) => t + b.length, 0);
  if (total === 13) { s.over = true; return; }
  for (let k = 0; k < s.players.length; k++) {
    const u = s.players[s.turn];
    if (!s.hands[u].length && s.pond.length) { s.hands[u].push(s.pond.pop()); collect(s, u); }
    const canAsk = s.hands[u].length && s.players.some((v) => v !== u && s.hands[v].length);
    if (canAsk) return;
    if (!s.hands[u].length && !s.pond.length) { s.turn = next(s.turn, s.players.length); continue; }
    // nobody to ask: draw instead
    if (s.pond.length) { s.hands[u].push(s.pond.pop()); collect(s, u); s.turn = next(s.turn, s.players.length); continue; }
    s.turn = next(s.turn, s.players.length);
  }
  if (Object.values(s.hands).every((x) => !x.length) && !s.pond.length) s.over = true;
}

export function move(s0, uid, a) {
  const s = JSON.parse(JSON.stringify(s0));
  if (s.over) fail('The game is over.');
  const me = s.players.indexOf(uid);
  if (me !== s.turn) fail('Not your turn.');
  if (a.type !== 'ask') fail('Unknown action');
  if (!s.hands[uid].some((c) => rk(c) === a.rank)) fail('You can only ask for a rank you hold.');
  if (a.target === uid || !s.players.includes(a.target) || !s.hands[a.target].length) fail('Ask someone who has cards.');
  const got = s.hands[a.target].filter((c) => rk(c) === a.rank);
  s.ev++;
  if (got.length) {
    s.hands[a.target] = s.hands[a.target].filter((c) => rk(c) !== a.rank);
    s.hands[uid].push(...got);
    const books = collect(s, uid);
    s.last = { t: 'gave', u: uid, from: a.target, rank: a.rank, n: got.length, books };
  } else {
    const c = s.pond.pop();
    let lucky = false, books = [];
    if (c) { s.hands[uid].push(c); lucky = rk(c) === a.rank; books = collect(s, uid); }
    s.last = { t: 'fish', u: uid, from: a.target, rank: a.rank, drew: !!c, lucky, books };
    if (!lucky) s.turn = next(s.turn, s.players.length);
  }
  settle(s);
  return s;
}

export function result(s) {
  if (!s.over) return null;
  const best = Math.max(...s.players.map((u) => s.books[u].length));
  return { winners: s.players.filter((u) => s.books[u].length === best), sub: `${best} books`, scores: Object.fromEntries(s.players.map((u) => [u, s.books[u].length])), emoji: '🐟' };
}
export const toAct = (s) => (s.over ? [] : [s.players[s.turn]]);
export function removePlayer(s0, uid) {
  const s = JSON.parse(JSON.stringify(s0));
  s.pond.unshift(...s.hands[uid]); s.hands[uid] = [];
  if (s.players[s.turn] === uid) s.turn = next(s.turn, s.players.length);
  settle(s); s.ev++;
  return s;
}

injectCSS('gofish', `
.pond { position: relative; width: 170px; height: 110px; border-radius: 50%; background: radial-gradient(ellipse at 40% 35%, #74c0fc, #1c7ed6 70%); box-shadow: inset 0 4px 14px rgba(0,0,0,.35), 0 0 0 5px rgba(255,255,255,.25); }
.pond .pcard { position: absolute; --cw: 30px; }
.pond .fish { position: absolute; font-size: 22px; animation: swim 5s ease-in-out infinite; }
@keyframes swim { 0%,100% { transform: translateX(0) scaleX(1); } 49% { transform: translateX(60px) scaleX(1); } 50% { transform: translateX(60px) scaleX(-1); } 99% { transform: translateX(0) scaleX(-1); } }
.pond-n { position: absolute; bottom: -10px; left: 50%; transform: translateX(-50%); background: rgba(0,0,0,.5); color: #fff; font: 700 12px var(--head); border-radius: 99px; padding: 1px 8px; }
.books { display: flex; gap: 2px; justify-content: center; flex-wrap: wrap; max-width: 110px; }
.book { font: 700 10px var(--head); background: #fff; color: #222; border-radius: 4px; padding: 1px 4px; box-shadow: 0 1px 2px rgba(0,0,0,.4); }
.ask-row { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
.ask-btn { display: flex; align-items: center; gap: 6px; }
.my-books { display: flex; gap: 3px; }
`);

export function view() {
  const stage = new Stage();
  let root, ctx, prev = null, T, selRank = null;
  const nm = (u) => (u === ctx.me ? 'You' : ctx.name(u));
  const bookEls = (bs) => h('div', { class: 'books' }, bs.map((r) => h('span', { class: 'book' }, rankLabel(r) + '×4')));

  function draw(s) {
    const me = ctx.me;
    T = buildTable(root, { order: s.players, me, players: ctx.players });
    const turnU = s.over ? null : s.players[s.turn];
    for (const u of s.players) if (u !== me) fillSeat(T.seats[u], { turn: u === turnU, cards: s.hands[u].length, info: bookEls(s.books[u]) });
    const pond = h('div', { class: 'pond' }, Array.from({ length: Math.min(s.pond.length, 16) }, (_, i) => {
      const b = backEl();
      b.style.left = 20 + ((i * 47) % 110) + 'px'; b.style.top = 14 + ((i * 29) % 60) + 'px'; b.style.transform = `rotate(${(i * 67) % 180}deg)`;
      return b;
    }), h('span', { class: 'fish', style: { left: '30px', top: '40px' } }, '🐟'), h('span', { class: 'pond-n' }, `${s.pond.length} in the pond`));
    const L = s.last;
    T.center.replaceChildren(pond, L ? h('div', { class: 'hint center-hint' }, L.t === 'gave' ? `${nm(L.from)} gave ${nm(L.u)} ${L.n} ${L.n > 1 ? rankPlural(L.rank) : rankLabel(L.rank)}` : `${nm(L.u)} asked ${nm(L.from)} for ${rankPlural(L.rank)} — Go Fish!`) : '');
    const hand = (s.hands[me] || []).slice().sort((a, b) => RANKS.indexOf(a[0]) - RANKS.indexOf(b[0]) || 'SHCD'.indexOf(a[1]) - 'SHCD'.indexOf(b[1]));
    const myTurn = ctx.playing && turnU === me;
    if (selRank && !hand.some((c) => rk(c) === selRank)) selRank = null;
    const cw = Math.min(72, Math.max(50, (innerWidth - 40) / 7));
    T.hand.replaceChildren(handRow(hand, { cw, maxWidth: Math.min(innerWidth - 16, 820), render: (c) => cardEl(c, { sel: rk(c) === selRank, click: () => { if (!myTurn) return; selRank = rk(c); sfx.play('flip'); draw(s); } }) }));
    T.meInfo.replaceChildren(bookEls(s.books[me] || []));
    T.meBar.classList.toggle('turn-hint', myTurn);
    const acts = [];
    if (myTurn) {
      if (!selRank) acts.push(h('div', { class: 'hint turn-hint' }, 'Tap a card to choose what to ask for'));
      else acts.push(h('div', { class: 'ask-row' }, s.players.filter((u) => u !== me).map((u) => h('button', { class: 'btn small blue ask-btn', disabled: !s.hands[u].length, onclick: () => { const r = selRank; selRank = null; sfx.play('pop'); ctx.move({ type: 'ask', target: u, rank: r }); } },
        avatarEl(ctx.av(u), { size: 22 }), `${ctx.name(u)}, any ${rankPlural(selRank)}?`))));
    }
    T.actions.replaceChildren(...acts);
  }

  async function update(s, skip) {
    const p = prev;
    prev = s;
    if (!skip && !p && (s.ev === 0)) {
      draw(s);
      T.hand.style.visibility = 'hidden';
      await dealAnim(T, s.players.filter((u) => (s.hands[u] || []).length), s.players.length <= 3 ? 7 : 5, { me: ctx.me });
      T.hand.style.visibility = '';
      return;
    }
    draw(s);
    if (skip || !p || s.ev === p.ev || !s.last) return;
    const L = s.last;
    const toEl = L.u === ctx.me ? T.hand : T.seats[L.u];
    if (L.t === 'gave') {
      const fromEl = L.from === ctx.me ? T.hand : T.seats[L.from];
      for (let i = 0; i < L.n; i++) { const b = backEl(); const fr = rectOf(fromEl), tr = rectOf(toEl); fly(b, { left: fr.left + fr.width / 2 - 20, top: fr.top + fr.height / 2 - 28, width: 40, height: 56 }, { left: tr.left + tr.width / 2 - 20, top: tr.top + tr.height / 2 - 28, width: 40, height: 56 }, { duration: 420, delay: i * 90 }); }
      sfx.play('deal');
      banner(`+${L.n} ${L.n > 1 ? rankPlural(L.rank) : rankLabel(L.rank)}`, 'green', 900);
    } else {
      banner(L.lucky ? 'Lucky catch! 🎣' : 'Go Fish! 🐟', L.lucky ? 'gold' : 'blue', 1000);
      if (L.drew) { const pd = T.center.querySelector('.pond'); const b = backEl(); const fr = rectOf(pd), tr = rectOf(toEl); fly(b, { left: fr.left + fr.width / 2 - 20, top: fr.top + 20, width: 40, height: 56 }, { left: tr.left + tr.width / 2 - 20, top: tr.top + tr.height / 2 - 28, width: 40, height: 56 }, { duration: 460 }); sfx.play('card'); }
    }
    if (L.books?.length) { await wait(900); banner(`📚 Book of ${rankPlural(L.books[0])}!`, 'gold', 1100); sfx.play('cheer'); }
    await wait(500);
  }

  return {
    render(r, s, c) { if (root !== r) { prev = null; stage.reset(); } root = r; ctx = c; stage.run((skip) => update(s, skip)); },
    destroy() { stage.reset(); },
  };
}
