// Indian Rummy (13 cards, points). Wild joker rank + printed jokers; two sequences, one pure.
// Scoring uses each player's best possible arrangement, so nobody has to submit groups.
import { fail, shuffle, makeDeck, next, rk, st, isJoker, rankLabel, SUIT_SYM } from '../util.js';
import { h, injectCSS, Stage, wait, fly, rectOf, confirmBox } from '../ui.js';
import { cardEl, backEl } from '../cards.js';
import { buildTable, fillSeat, dealAnim, flipFrom } from '../table.js';
import { sfx, banner } from '../fx.js';

const RN = (c) => 'A23456789TJQK'.indexOf(c[0]) + 1; // A=1 … K=13
export const pts = (c, wild) => (isJoker(c) || c[0] === wild ? 0 : 'AKQJT'.includes(c[0]) ? 10 : Number(c[0]));
const jokerish = (c, wild) => isJoker(c) || c[0] === wild;

// ── meld checks for a player's own grouping ──
export function classify(group, wild) {
  if (group.length < 3) return { ok: false, label: group.length ? 'Need 3+' : '' };
  const J = group.filter((c) => jokerish(c, wild)), N = group.filter((c) => !jokerish(c, wild));
  // pure sequence (wild-rank cards may stand for themselves)
  const seqOK = (cards, jokers) => {
    if (!cards.length) return true;
    const s0 = st(cards[0]);
    if (cards.some((c) => st(c) !== s0)) return false;
    for (const aceHigh of [false, true]) {
      const v = cards.map((c) => (aceHigh && c[0] === 'A' ? 14 : RN(c))).sort((a, b) => a - b);
      if (new Set(v).size !== v.length) continue;
      const gaps = v[v.length - 1] - v[0] + 1 - v.length;
      if (gaps <= jokers && v[v.length - 1] - v[0] + 1 <= 13) return true;
    }
    return false;
  };
  if (seqOK(group, 0)) return { ok: true, seq: true, pure: true, label: 'Pure sequence' };
  if (seqOK(N, J.length)) return { ok: true, seq: true, pure: false, label: 'Sequence' };
  const ranks = new Set(N.map((c) => c[0])), suits = N.map((c) => st(c));
  if (group.length <= 4 && ranks.size <= 1 && new Set(suits).size === suits.length) return { ok: true, set: true, label: 'Set' };
  return { ok: false, label: 'Not valid' };
}

// ── best arrangement (DP over subsets) ──
export function analyze(hand, wild) {
  const cards = hand.slice();
  const n = cards.length;
  const isJ = cards.map((c) => jokerish(c, wild));
  const memo = new Map();
  const full = (1 << n) - 1;
  const bit = (i) => 1 << i;
  function melds(i, used) {
    const out = [];
    const c = cards[i], s = st(c), r = RN(c);
    const free = (j) => !(used & bit(j));
    const jokers = [];
    for (let j = 0; j < n; j++) if (free(j) && j !== i && isJ[j]) jokers.push(j);
    jokers.sort((a, b) => (isJoker(cards[a]) ? 0 : 1) - (isJoker(cards[b]) ? 0 : 1));
    // sequences through card i
    for (const rv of c[0] === 'A' ? [1, 14] : [r]) {
      for (let lo = Math.max(1, rv - 12); lo <= rv; lo++) {
        for (let len = Math.max(3, rv - lo + 1); lo + len - 1 <= 14 && len <= 13; len++) {
          let mask = bit(i), need = 0, pure = true;
          for (let v = lo; v < lo + len; v++) {
            if (v === rv) continue;
            const rr = v === 14 ? 1 : v;
            let pickJ = -1;
            for (let j = 0; j < n; j++) if (free(j) && !(mask & bit(j)) && st(cards[j]) === s && RN(cards[j]) === rr && !isJoker(cards[j])) { if (!isJ[j]) { pickJ = j; break; } if (pickJ < 0) pickJ = j; }
            if (pickJ >= 0) mask |= bit(pickJ); else { need++; pure = false; }
          }
          if (need > jokers.length) continue;
          let jm = 0, k = 0;
          for (const j of jokers) { if (k >= need) break; if (!(mask & bit(j))) { jm |= bit(j); k++; } }
          if (k < need) continue;
          out.push({ mask: mask | jm, seq: true, pure });
        }
      }
    }
    // sets of card i's rank
    const others = [];
    for (let j = 0; j < n; j++) if (free(j) && j !== i && !isJ[j] && cards[j][0] === c[0] && st(cards[j]) !== s) others.push(j);
    const bySuit = {};
    for (const j of others) if (!bySuit[st(cards[j])]) bySuit[st(cards[j])] = j;
    const opts = Object.values(bySuit);
    for (let sub = 0; sub < 1 << opts.length; sub++) {
      let mask = bit(i), size = 1;
      opts.forEach((j, k) => { if (sub & (1 << k)) { mask |= bit(j); size++; } });
      for (let jn = Math.max(0, 3 - size); jn <= Math.min(jokers.length, 4 - size); jn++) {
        if (size + jn < 3) continue;
        let m = mask;
        for (let k = 0; k < jn; k++) m |= bit(jokers[k]);
        out.push({ mask: m, seq: false, pure: false });
      }
    }
    return out;
  }
  function f(used, pure, seqs) {
    const key = used * 8 + pure * 4 + seqs;
    if (memo.has(key)) return memo.get(key);
    let i = -1;
    for (let j = 0; j < n; j++) if (!(used & bit(j)) && !isJ[j]) { i = j; break; }
    let res;
    if (i < 0) res = { cost: pure && seqs >= 2 ? 0 : Infinity, pick: null };
    else {
      const d = f(used | bit(i), pure, seqs);
      res = { cost: d.cost + pts(cards[i], wild), pick: { dead: i } };
      for (const m of melds(i, used)) {
        const r2 = f(used | m.mask, pure || (m.pure ? 1 : 0), Math.min(2, seqs + (m.seq ? 1 : 0)));
        if (r2.cost < res.cost) res = { cost: r2.cost, pick: { meld: m } };
      }
    }
    memo.set(key, res);
    return res;
  }
  const top = f(0, 0, 0);
  const all = Math.min(80, cards.reduce((t, c) => t + pts(c, wild), 0));
  if (top.cost === Infinity) return { points: all, valid: false, groups: [], dead: cards.slice() };
  // rebuild the groups
  const groups = [], dead = [];
  let used = 0, pure = 0, seqs = 0;
  while (true) {
    const key = used * 8 + pure * 4 + seqs;
    const node = memo.get(key);
    if (!node || !node.pick) break;
    if (node.pick.dead != null) { dead.push(cards[node.pick.dead]); used |= bit(node.pick.dead); }
    else { const m = node.pick.meld; groups.push(cards.filter((_, j) => m.mask & bit(j))); used |= m.mask; pure = pure || (m.pure ? 1 : 0); seqs = Math.min(2, seqs + (m.seq ? 1 : 0)); }
  }
  cards.forEach((c, j) => { if (!(used & bit(j))) dead.push(c); });
  return { points: Math.min(80, top.cost), valid: top.cost === 0, groups, dead };
}

// ── engine ──
export function setup(players, opts = {}, { rng = Math.random } = {}) {
  const s = { players, deals: Number(opts.deals || 3), totals: Object.fromEntries(players.map((u) => [u, 0])), history: [], dealer: Math.floor(rng() * players.length), deal: 0, ev: 0 };
  return newDeal(s, rng);
}
function newDeal(s, rng) {
  const copies = s.players.length <= 2 ? 1 : 2;
  const deck = shuffle(makeDeck({ copies, jokers: copies }), rng);
  s.deal++;
  s.hands = Object.fromEntries(s.players.map((u) => [u, deck.splice(0, 13)]));
  s.wildCard = deck.pop();
  s.wild = isJoker(s.wildCard) ? 'A' : s.wildCard[0];
  s.open = [deck.pop()];
  s.stock = deck;
  s.dealer = next(s.dealer, s.players.length);
  Object.assign(s, { turn: next(s.dealer, s.players.length), phase: 'draw', dropped: {}, drawn: {}, round: null, last: null });
  return s;
}
const live = (s) => s.players.filter((u) => !s.dropped[u]);
function endRound(s, winner) {
  const pointsOf = {};
  for (const u of s.players) {
    if (u === winner) pointsOf[u] = 0;
    else if (s.dropped[u]) pointsOf[u] = s.dropped[u];
    else pointsOf[u] = analyze(s.hands[u], s.wild).points;
  }
  s.players.forEach((u) => { s.totals[u] += pointsOf[u]; });
  s.round = { winner, points: pointsOf, hands: Object.fromEntries(s.players.map((u) => [u, s.hands[u].slice()])) };
  s.history.push({ winner, points: pointsOf });
  s.phase = s.history.length >= s.deals ? 'over' : 'roundEnd';
}

export function move(s0, uid, a, { rng = Math.random } = {}) {
  const s = JSON.parse(JSON.stringify(s0));
  if (s.phase === 'over') fail('The game is over.');
  if (a.type === 'next') { if (s.phase !== 'roundEnd') fail('Not yet.'); return newDeal(s, rng); }
  const me = s.players.indexOf(uid);
  if (me < 0) fail('You are watching.');
  if (a.type === 'drop') {
    if (s.dropped[uid] || s.phase === 'roundEnd') fail('You can’t drop now.');
    if (s.turn !== me) fail('Drop on your turn.');
    if (s.phase !== 'draw') fail('Discard first.');
    s.dropped[uid] = s.drawn[uid] ? 40 : 20;
    s.last = { t: 'drop', u: uid, pts: s.dropped[uid] };
    s.ev++;
    const left = live(s);
    if (left.length === 1) { endRound(s, left[0]); return s; }
    s.turn = nextLive(s, me);
    return s;
  }
  if (s.turn !== me) fail('Not your turn.');
  if (a.type === 'draw') {
    if (s.phase !== 'draw') fail('You already drew.');
    let c;
    if (a.from === 'open') { if (!s.open.length) fail('The open pile is empty.'); c = s.open.pop(); }
    else {
      if (!s.stock.length) { const top = s.open.pop(); s.stock = shuffle(s.open, rng); s.open = [top]; }
      c = s.stock.pop();
    }
    s.hands[uid].push(c);
    s.drawn[uid] = true;
    s.phase = 'discard';
    s.last = { t: 'draw', u: uid, from: a.from === 'open' ? 'open' : 'stock', c: a.from === 'open' ? c : null };
    s.ev++;
    return s;
  }
  if (a.type === 'discard' || a.type === 'declare') {
    if (s.phase !== 'discard') fail('Draw a card first.');
    const hand = s.hands[uid];
    if (!hand.includes(a.card)) fail('You don’t have that card.');
    const rest = hand.slice(); rest.splice(rest.indexOf(a.card), 1);
    if (a.type === 'declare') {
      const an = analyze(rest, s.wild);
      if (!an.valid) fail(an.groups.length ? 'Not a valid show yet — every card must be in a sequence or set, with two sequences (one pure).' : 'You need two sequences (one pure) and everything grouped.');
      s.hands[uid] = rest;
      s.open.push(a.card);
      s.last = { t: 'declare', u: uid, c: a.card };
      s.ev++;
      endRound(s, uid);
      return s;
    }
    s.hands[uid] = rest;
    s.open.push(a.card);
    s.last = { t: 'discard', u: uid, c: a.card };
    s.ev++;
    s.phase = 'draw';
    s.turn = nextLive(s, me);
    return s;
  }
  fail('Unknown action');
}
function nextLive(s, i) { let j = i; for (let k = 0; k < s.players.length; k++) { j = next(j, s.players.length); if (!s.dropped[s.players[j]]) return j; } return i; }

export function result(s) {
  if (s.phase !== 'over') return null;
  const low = Math.min(...Object.values(s.totals));
  return { winners: s.players.filter((u) => s.totals[u] === low), sub: `Lowest points after ${s.deals} deal${s.deals > 1 ? 's' : ''}`, scores: s.totals, low: true, emoji: '🃏', delay: 2500 };
}
export const toAct = (s) => (s.phase === 'draw' || s.phase === 'discard' ? [s.players[s.turn]] : []);
export function removePlayer(s0, uid) {
  const s = JSON.parse(JSON.stringify(s0));
  if (s.phase !== 'draw' && s.phase !== 'discard') return s;
  if (s.players[s.turn] === uid && s.phase === 'discard') { s.open.push(s.hands[uid].pop()); s.phase = 'draw'; }
  s.dropped[uid] = s.drawn[uid] ? 40 : 20;
  const left = live(s);
  if (left.length === 1) endRound(s, left[0]);
  else if (s.players[s.turn] === uid) s.turn = nextLive(s, s.turn);
  s.ev++;
  return s;
}

// ── view ──
injectCSS('rummy', `
.rm-center { display: flex; align-items: flex-end; gap: 14px; }
.rm-stock { position: relative; width: 64px; height: 90px; border: 0; background: none; padding: 0; }
.rm-stock .pcard { position: absolute; --cw: 60px; }
.rm-wildslot { display: flex; flex-direction: column; align-items: center; }
.rm-wildslot .pcard { --cw: 50px; transform: rotate(-8deg); box-shadow: 0 0 0 3px #ffd43b, 0 3px 8px rgba(0,0,0,.3); }
.rm-stock .back { z-index: 1; }
.rm-open { border: 0; background: none; padding: 0; position: relative; width: 64px; height: 90px; }
.rm-open .pcard { position: absolute; --cw: 60px; }
.rm-lbl { color: #fff; font: 600 11px var(--head); text-align: center; text-shadow: 0 1px 2px #000; margin-top: 4px; }
.rm-pile:disabled { cursor: default; }
.rm-pile.glow .pcard:last-child { box-shadow: 0 0 0 3px #ffd43b, 0 0 14px #ffd43b; }
.groups { display: flex; gap: 10px; align-items: flex-end; justify-content: center; flex-wrap: wrap; padding: 0 6px; max-width: 100%; }
.grp { display: flex; flex-direction: column; align-items: center; gap: 4px; }
.grp-cards { display: flex; }
.grp-cards .pcard { --cw: var(--gw, 50px); }
.grp-cards .pcard + .pcard { margin-left: calc(var(--gw, 50px) * -0.55); }
.grp-lbl { font: 700 11px var(--head); border-radius: 99px; padding: 1px 7px; background: var(--bg2); color: var(--ink2); }
.grp-lbl.ok { background: color-mix(in srgb, var(--green) 20%, var(--card)); color: var(--green-d); }
.grp-lbl.bad { background: color-mix(in srgb, var(--red) 16%, var(--card)); color: var(--red-d); }
.rm-wild { display: inline-flex; align-items: center; gap: 4px; }
.rm-tools { display: flex; gap: 6px; flex-wrap: wrap; justify-content: center; }
.rm-score { font-weight: 800; }
`);

export function view() {
  const stage = new Stage();
  let root, ctx, prev = null, T, sel = [], groups = null, gkey = '';
  const nm = (u) => (u === ctx.me ? 'You' : ctx.name(u));
  const store = () => `gn-rummy-${ctx.n}-${prevDeal}`;
  let prevDeal = 0;

  function syncGroups(hand) {
    const key = store();
    if (gkey !== key) { gkey = key; try { groups = JSON.parse(localStorage.getItem(key)) || null; } catch { groups = null; } }
    if (!groups) groups = [hand.slice()];
    const pool = hand.slice();
    groups = groups.map((g) => g.filter((c) => { const i = pool.indexOf(c); if (i < 0) return false; pool.splice(i, 1); return true; })).filter((g) => g.length);
    if (pool.length) groups.push(pool);
    try { localStorage.setItem(key, JSON.stringify(groups)); } catch { /* ignore */ }
  }
  function saveGroups() { try { localStorage.setItem(store(), JSON.stringify(groups)); } catch { /* */ } }

  function draw(s) {
    const me = ctx.me;
    prevDeal = s.deal;
    T = buildTable(root, { order: s.players, me, players: ctx.players });
    const turnU = s.phase === 'draw' || s.phase === 'discard' ? s.players[s.turn] : null;
    for (const u of s.players) if (u !== me) fillSeat(T.seats[u], { turn: u === turnU, cards: s.hands[u].length, dim: !!s.dropped[u], info: s.dropped[u] ? `dropped (${s.dropped[u]})` : `${s.totals[u]} pts`, fanOpts: { color: 'blue' } });
    const myTurn = ctx.playing && turnU === me;
    const canDraw = myTurn && s.phase === 'draw';
    const top = s.open[s.open.length - 1];
    T.center.replaceChildren(h('div', { class: 'rm-center' },
      h('div', { class: 'rm-wildslot' }, cardEl(s.wildCard, { cls: 'wildc' }), h('div', { class: 'rm-lbl' }, 'Wild')),
      h('div', null, h('button', { class: 'rm-stock rm-pile' + (canDraw ? ' glow' : ''), disabled: !canDraw, onclick: () => { sfx.play('card'); ctx.move({ type: 'draw', from: 'stock' }); } },
        backEl('', 'blue'), backEl('', 'blue')), h('div', { class: 'rm-lbl' }, 'Deck')),
      h('div', null, h('button', { class: 'rm-open rm-pile' + (canDraw && top ? ' glow' : ''), disabled: !canDraw || !top, onclick: () => { sfx.play('card'); ctx.move({ type: 'draw', from: 'open' }); } },
        s.open.slice(-2).map((c) => cardEl(c))), h('div', { class: 'rm-lbl' }, 'Open'))),
    h('div', { class: 'hint center-hint rm-wild' }, `Jokers: every ${rankLabel(s.wild)} + printed jokers`));
    // my groups
    const hand = s.hands[me] || [];
    if (ctx.playing) syncGroups(hand);
    sel = sel.filter((c) => hand.includes(c));
    const gw = Math.min(58, Math.max(40, (innerWidth - 60) / 9));
    const grpEls = (groups || []).map((g, gi) => {
      const k = classify(g, s.wild);
      return h('div', { class: 'grp', style: { '--gw': gw + 'px' } }, h('div', { class: 'grp-cards' }, g.map((c) => cardEl(c, { sel: sel.includes(c), click: (code) => { sel = sel.includes(code) ? sel.filter((x) => x !== code) : [...sel, code]; sfx.play('flip'); draw(s); } }))),
        h('span', { class: 'grp-lbl ' + (k.ok ? 'ok' : g.length >= 3 ? 'bad' : '') }, k.ok ? '✓ ' + k.label : k.label || ' '));
    });
    T.hand.replaceChildren(h('div', { class: 'groups' }, grpEls));
    const an = ctx.playing && hand.length ? analyze(hand.length === 14 && sel.length === 1 ? hand.filter((c) => c !== sel[0]) : hand.slice(0, 13), s.wild) : null;
    T.meInfo.replaceChildren(ctx.playing ? h('span', { class: 'rm-score' }, s.dropped[me] ? 'Dropped' : `Total ${s.totals[me]} · in hand ${an ? an.points : 0} pts`) : '');
    T.meBar.classList.toggle('turn-hint', myTurn);
    const acts = [];
    if (ctx.playing && hand.length && s.phase !== 'roundEnd' && s.phase !== 'over') {
      acts.push(h('div', { class: 'rm-tools' },
        h('button', { class: 'btn tiny ghost', disabled: sel.length < 2, onclick: () => { groups = groups.map((g) => g.filter((c) => !sel.includes(c))).filter((g) => g.length); groups.push(sel.slice()); sel = []; saveGroups(); draw(s); } }, 'Group'),
        h('button', { class: 'btn tiny ghost', onclick: () => { const a = analyze(hand.length > 13 ? hand.slice(0, 13) : hand, s.wild); const pool = hand.slice(); groups = a.groups.map((g) => g.slice()); groups.forEach((g) => g.forEach((c) => pool.splice(pool.indexOf(c), 1))); if (pool.length) groups.push(pool); sel = []; saveGroups(); draw(s); } }, '✨ Auto-arrange'),
        h('button', { class: 'btn tiny ghost', onclick: () => { groups = ['S', 'H', 'C', 'D'].map((x) => hand.filter((c) => st(c) === x && !isJoker(c)).sort((a, b) => RN(a) - RN(b))).concat([hand.filter(isJoker)]).filter((g) => g.length); sel = []; saveGroups(); draw(s); } }, 'Sort by suit')));
    }
    if (myTurn && s.phase === 'draw') {
      acts.push(h('div', { class: 'hint turn-hint' }, 'Draw from the deck or the open pile'));
      acts.push(h('button', { class: 'btn tiny ghost', onclick: async () => { if (await confirmBox(`Drop out of this deal for ${s.drawn[me] ? 40 : 20} points?`, 'Drop')) ctx.move({ type: 'drop' }); } }, `Drop (${s.drawn[me] ? 40 : 20})`));
    }
    if (myTurn && s.phase === 'discard') {
      const one = sel.length === 1 ? sel[0] : null;
      acts.push(h('button', { class: 'btn small blue', disabled: !one, onclick: () => { sel = []; sfx.play('card'); ctx.move({ type: 'discard', card: one }); } }, one ? 'Discard' : 'Select 1 card to discard'));
      acts.push(h('button', { class: 'btn small green', disabled: !one, onclick: async () => { if (await confirmBox('Declare? The selected card is discarded and your 13 cards are checked.', 'Declare', 'green')) { sel = []; ctx.move({ type: 'declare', card: one }); } } }, '🏁 Declare'));
    }
    if (s.phase === 'roundEnd') acts.push(h('button', { class: 'btn green', onclick: () => ctx.move({ type: 'next' }, { quiet: true }) }, 'Next deal →'));
    T.actions.replaceChildren(...acts);
    if (s.round && (s.phase === 'roundEnd' || s.phase === 'over')) {
      T.center.appendChild(h('div', { class: 'hint center-hint' }, `${nm(s.round.winner)} won the deal · ` + s.players.filter((u) => u !== s.round.winner).map((u) => `${nm(u)} ${s.round.points[u]}`).join(', ')));
    }
  }

  async function update(s, skip) {
    const p = prev;
    prev = s;
    if (!skip && !p && (s.ev === 0 && s.deal === 1)) {
      draw(s);
      T.hand.style.visibility = 'hidden';
      await dealAnim(T, s.players.filter((u) => (s.hands[u] || []).length), 13, { me: ctx.me });
      T.hand.style.visibility = '';
      return;
    }
    if (skip || !p || s.ev === p.ev && s.deal === p.deal) { draw(s); return; }
    if (s.deal !== p.deal) { groups = null; draw(s); sfx.play('deal'); return; }
    draw(s);
    const L = s.last || {};
    if (L.t === 'discard' || L.t === 'declare') {
      const el = T.center.querySelector('.rm-open .pcard:last-child');
      await flipFrom(el, L.u === ctx.me ? T.hand : T.seats[L.u], { duration: 340 });
      sfx.play('card');
      if (L.t === 'declare') { banner(`${nm(L.u)} declared! 🏁`, 'gold', 1500); sfx.play('cheer'); }
    } else if (L.t === 'draw' && L.u !== ctx.me) {
      const src = T.center.querySelector(L.from === 'open' ? '.rm-open' : '.rm-stock');
      const tgt = T.seats[L.u];
      if (src && tgt) { const fr = rectOf(src), tr = rectOf(tgt); fly(backEl('', 'blue'), { left: fr.left, top: fr.top, width: 44, height: 62 }, { left: tr.left + tr.width / 2 - 22, top: tr.top + tr.height / 2 - 31, width: 44, height: 62 }, { duration: 380 }); sfx.play('card'); }
      if (L.from === 'open') banner(`${nm(L.u)} took the ${L.c[0] === 'X' ? 'joker' : rankLabel(L.c[0]) + SUIT_SYM[L.c[1]]}`, 'blue', 900);
    } else if (L.t === 'drop') banner(`${nm(L.u)} dropped (${L.pts})`, '', 1000);
  }

  return {
    render(r, s, c) { if (root !== r) { prev = null; stage.reset(); } root = r; ctx = c; stage.run((skip) => update(s, skip)); },
    destroy() { stage.reset(); },
  };
}
