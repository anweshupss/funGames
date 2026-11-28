// Texas Hold'em, no limit, play chips: side pots, split pots, rising blinds.
import { fail, shuffle, makeDeck, hi } from '../util.js';
import { h, injectCSS, Stage, wait, sheet, fly, rectOf } from '../ui.js';
import { cardEl, backEl } from '../cards.js';
import { buildTable, fillSeat, flipFrom } from '../table.js';
import { sfx, banner } from '../fx.js';

// ── hand evaluation ──
const NAMES = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];
function eval5(cs) {
  const v = cs.map(hi).sort((a, b) => b - a);
  const flush = cs.every((c) => c[1] === cs[0][1]);
  const uniq = [...new Set(v)];
  let straight = 0;
  if (uniq.length === 5) {
    if (v[0] - v[4] === 4) straight = v[0];
    else if (v.join() === '14,5,4,3,2') straight = 5;
  }
  const cnt = {};
  v.forEach((x) => { cnt[x] = (cnt[x] || 0) + 1; });
  const groups = Object.entries(cnt).map(([x, n]) => [n, +x]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const ranks = groups.map((g) => g[1]);
  if (straight && flush) return [8, straight];
  if (groups[0][0] === 4) return [7, ...ranks];
  if (groups[0][0] === 3 && groups[1][0] === 2) return [6, ...ranks];
  if (flush) return [5, ...v];
  if (straight) return [4, straight];
  if (groups[0][0] === 3) return [3, ...ranks];
  if (groups[0][0] === 2 && groups[1][0] === 2) return [2, ...ranks];
  if (groups[0][0] === 2) return [1, ...ranks];
  return [0, ...v];
}
const cmp = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] || 0) - (b[i] || 0); if (d) return d; } return 0; };
export function best(cards) {
  let top = null, topCards = null;
  const n = cards.length;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) for (let d = c + 1; d < n; d++) for (let e = d + 1; e < n; e++) {
    const cs = [cards[a], cards[b], cards[c], cards[d], cards[e]];
    const r = eval5(cs);
    if (!top || cmp(r, top) > 0) { top = r; topCards = cs; }
  }
  return { rank: top, name: NAMES[top[0]], cards: topCards };
}
export { cmp };

// ── engine ──
export function setup(players, opts = {}, { rng = Math.random } = {}) {
  const chips = Number(opts.chips || 1000), bb = Number(opts.blinds || 10) * 2;
  const s = { players, stacks: Object.fromEntries(players.map((u) => [u, chips])), dealer: Math.floor(rng() * players.length), bb, levels: opts.levels !== false, handNo: 0, out: [], ev: 0, over: null, deal: 0 };
  return newHand(s, rng, true);
}

function nextSeat(s, i, ok) { const N = s.players.length; for (let k = 1; k <= N; k++) { const j = (i + k) % N; if (ok(s.players[j])) return j; } return i; }

function newHand(s, rng, first = false) {
  const live = s.players.filter((u) => s.stacks[u] > 0);
  if (live.length <= 1) { s.over = { winner: live[0] }; return s; }
  s.handNo++; s.deal++;
  if (s.levels && s.handNo > 1 && (s.handNo - 1) % 10 === 0) s.bb *= 2;
  const has = (u) => s.stacks[u] > 0;
  if (!first || !has(s.players[s.dealer])) s.dealer = nextSeat(s, s.dealer, has);
  const heads = live.length === 2;
  const sbI = heads ? s.dealer : nextSeat(s, s.dealer, has);
  const bbI = nextSeat(s, sbI, has);
  const deck = shuffle(makeDeck(), rng);
  const H = { deck, hole: {}, board: [], bets: {}, total: {}, folded: {}, allin: {}, acted: {}, stage: 'preflop', sb: s.players[sbI], bbU: s.players[bbI], cur: 0, minRaise: s.bb, result: null, log: [] };
  for (const u of live) { H.hole[u] = [deck.pop(), deck.pop()]; H.bets[u] = 0; H.total[u] = 0; }
  s.hand = H;
  const post = (u, amt) => { const a = Math.min(amt, s.stacks[u]); s.stacks[u] -= a; H.bets[u] += a; H.total[u] += a; if (!s.stacks[u]) H.allin[u] = true; };
  post(H.sb, s.bb / 2); post(H.bbU, s.bb);
  H.cur = s.bb;
  s.turn = nextSeat(s, bbI, (u) => canAct(s, u));
  s.last = { t: 'deal' };
  s.ev++;
  if (!s.players.some((u) => canAct(s, u)) || roundDone(s)) advance(s, rng);
  return s;
}
const inHand = (s, u) => s.hand.hole[u] && !s.hand.folded[u];
const canAct = (s, u) => inHand(s, u) && !s.hand.allin[u];
function roundDone(s) {
  const H = s.hand;
  if (s.players.filter((u) => inHand(s, u)).length <= 1) return true;
  const actors = s.players.filter((u) => canAct(s, u));
  if (!actors.length) return true;
  if (actors.length === 1) return H.bets[actors[0]] >= H.cur;
  return actors.every((u) => H.acted[u] && H.bets[u] === H.cur);
}
function advance(s, rng) {
  const H = s.hand;
  const live = s.players.filter((u) => inHand(s, u));
  if (live.length === 1) return showdown(s, [live[0]]);
  const actors = s.players.filter((u) => canAct(s, u));
  const order = ['preflop', 'flop', 'turn', 'river'];
  while (true) {
    const i = order.indexOf(H.stage);
    if (i === 3) return showdown(s);
    H.stage = order[i + 1];
    H.deck.pop(); // burn
    const n = H.stage === 'flop' ? 3 : 1;
    for (let k = 0; k < n; k++) H.board.push(H.deck.pop());
    for (const u of s.players) H.bets[u] = H.hole[u] ? 0 : H.bets[u];
    H.cur = 0; H.minRaise = s.bb; H.acted = {};
    if (actors.length >= 2) { s.turn = nextSeat(s, s.dealer, (u) => canAct(s, u)); return; }
  }
}
function showdown(s, only) {
  const H = s.hand;
  const contenders = only || s.players.filter((u) => inHand(s, u));
  const evals = {};
  if (!only) for (const u of contenders) evals[u] = best([...H.hole[u], ...H.board]);
  const levels = [...new Set(Object.values(H.total).filter((x) => x > 0))].sort((a, b) => a - b);
  let prevL = 0;
  const pots = [];
  for (const L of levels) {
    let amt = 0;
    for (const u of Object.keys(H.total)) amt += Math.max(0, Math.min(H.total[u], L) - prevL);
    const elig = contenders.filter((u) => H.total[u] >= L);
    prevL = L;
    if (!amt) continue;
    if (!elig.length) { pots.push({ amt, winners: Object.keys(H.total).filter((u) => H.total[u] >= L), refund: true }); continue; }
    let winners = elig;
    if (!only && elig.length > 1) {
      let top = null;
      for (const u of elig) { const c = top ? cmp(evals[u].rank, top) : 1; if (c > 0) { top = evals[u].rank; winners = [u]; } else if (c === 0) winners.push(u); }
    }
    pots.push({ amt, winners });
  }
  const won = {};
  for (const p of pots) {
    if (!p.winners.length) continue;
    const share = Math.floor(p.amt / p.winners.length);
    let rem = p.amt - share * p.winners.length;
    const ordered = [];
    for (let k = 1; k <= s.players.length; k++) { const u = s.players[(s.dealer + k) % s.players.length]; if (p.winners.includes(u)) ordered.push(u); }
    for (const u of ordered) { const g = share + (rem-- > 0 ? 1 : 0); s.stacks[u] += g; won[u] = (won[u] || 0) + g; }
  }
  H.stage = 'done';
  H.result = { won, shown: only ? {} : Object.fromEntries(contenders.map((u) => [u, { cards: H.hole[u], name: evals[u].name, best: evals[u].cards }])), pots: pots.length };
  for (const u of s.players) if (s.stacks[u] <= 0 && !s.out.includes(u) && H.hole[u]) s.out.push(u);
  const live = s.players.filter((u) => s.stacks[u] > 0);
  if (live.length <= 1) s.over = { winner: live[0] };
  s.turn = -1;
  s.ev++;
}

export function move(s0, uid, a, { rng = Math.random, now = Date.now() } = {}) {
  const s = JSON.parse(JSON.stringify(s0));
  if (s.over) fail('The game is over.');
  const H = s.hand;
  if (a.type === 'next') {
    if (H.stage !== 'done') fail('Hand still running.');
    if (a.hand !== s.handNo) fail('Already dealt.');
    return newHand(s, rng);
  }
  if (H.stage === 'done') fail('Hand is over.');
  if (s.players[s.turn] !== uid) fail('Not your turn.');
  const stack = s.stacks[uid];
  const toCall = H.cur - H.bets[uid];
  const put = (amt) => { amt = Math.min(amt, s.stacks[uid]); s.stacks[uid] -= amt; H.bets[uid] += amt; H.total[uid] += amt; if (!s.stacks[uid]) H.allin[uid] = true; return amt; };
  let act;
  if (a.type === 'fold') { H.folded[uid] = true; act = 'fold'; }
  else if (a.type === 'check') { if (toCall > 0) fail('You need to call or fold.'); act = 'check'; }
  else if (a.type === 'call') { if (toCall <= 0) fail('Nothing to call.'); put(toCall); act = H.allin[uid] ? 'all-in' : 'call'; }
  else if (a.type === 'raise' || a.type === 'allin') {
    const to = a.type === 'allin' ? H.bets[uid] + stack : Math.floor(Number(a.to));
    if (!(to > H.cur)) { if (a.type === 'allin' && stack > 0) { put(stack); act = 'all-in'; } else fail('Raise above the current bet.'); }
    else {
      const size = to - H.cur;
      if (to - H.bets[uid] > stack) fail('Not enough chips.');
      if (size < H.minRaise && to - H.bets[uid] < stack) fail(`Minimum raise is to ${H.cur + H.minRaise}.`);
      put(to - H.bets[uid]);
      if (size >= H.minRaise) { H.minRaise = size; H.acted = {}; }
      H.cur = to;
      act = H.allin[uid] ? 'all-in' : H.cur === to && toCall === 0 && H.stage !== 'preflop' && size === to ? 'bet' : 'raise';
    }
  } else fail('Unknown action');
  H.acted[uid] = true;
  s.last = { t: 'act', u: uid, act, amt: H.bets[uid] };
  s.ev++;
  const live = s.players.filter((u) => inHand(s, u));
  if (live.length === 1) { showdown(s, live); return s; }
  if (roundDone(s)) advance(s, rng);
  else s.turn = nextSeat(s, s.turn, (u) => canAct(s, u));
  return s;
}

export function result(s) {
  if (!s.over) return null;
  return { winners: s.over.winner ? [s.over.winner] : [], sub: `After ${s.handNo} hands`, scores: Object.fromEntries(s.players.map((u) => [u, s.stacks[u]])), emoji: '🪙', delay: 3200 };
}
export const toAct = (s) => (s.over || s.hand.stage === 'done' ? [] : [s.players[s.turn]]);
export function removePlayer(s0, uid, ctx) {
  const s = JSON.parse(JSON.stringify(s0));
  if (s.over) return s;
  if (s.hand.hole[uid] && s.hand.stage !== 'done') {
    if (s.players[s.turn] === uid) return move(s, uid, { type: 'fold' }, ctx);
    s.hand.folded[uid] = true;
    const live = s.players.filter((u) => inHand(s, u));
    if (live.length === 1) showdown(s, live);
  }
  s.stacks[uid] = 0;
  if (!s.out.includes(uid)) s.out.push(uid);
  const left = s.players.filter((u) => s.stacks[u] > 0);
  if (left.length <= 1 && s.hand.stage === 'done') s.over = { winner: left[0] };
  s.ev++;
  return s;
}

// ── view ──
// Hand-ranking reference, strongest first, with an example of each.
const RANKING = [
  ['Royal flush', 'A K Q J 10, all one suit', ['AS', 'KS', 'QS', 'JS', 'TS']],
  ['Straight flush', 'Five in a row, all one suit', ['9H', '8H', '7H', '6H', '5H']],
  ['Four of a kind', 'Four cards of one rank', ['QC', 'QD', 'QH', 'QS', '7D']],
  ['Full house', 'Three of a kind + a pair', ['KD', 'KH', 'KS', '4C', '4H']],
  ['Flush', 'Any five of one suit', ['AD', 'JD', '8D', '6D', '2D']],
  ['Straight', 'Five in a row, any suits (A-2-3-4-5 counts)', ['TC', '9D', '8S', '7H', '6C']],
  ['Three of a kind', 'Three cards of one rank', ['7S', '7H', '7D', 'KC', '2S']],
  ['Two pair', 'Two different pairs', ['JH', 'JC', '5S', '5D', 'AH']],
  ['Pair', 'Two cards of one rank', ['TS', 'TH', 'KD', '6C', '3S']],
  ['High card', 'Nothing else: the highest card plays', ['AC', 'JS', '8H', '5D', '3C']],
];
export function handsSheet(current) {
  sheet({
    title: 'Poker hands, best first', cls: 'hd-ranks-sheet',
    body: h('div', { class: 'hd-ranks' },
      h('p', { class: 'muted small' }, 'Your best five cards from your 2 + the 5 on the table. Same hand type? Higher cards win; suits never break ties.'),
      RANKING.map(([name, txt, cards], i) => h('div', { class: 'hd-rank' + (name === current ? ' now' : '') },
        h('b', { class: 'n' }, i + 1),
        h('div', { class: 'what' }, h('b', null, name, name === current ? h('span', { class: 'you' }, 'you have this') : null), h('small', null, txt)),
        h('div', { class: 'ex' }, cards.map((c) => cardEl(c)))))),
  });
}

injectCSS('holdem', `
.hd-ranks-btn { position: absolute; right: 10px; top: 10px; z-index: 6; background: rgba(0,0,0,.38); color: #fff; border: 0; border-radius: 12px; padding: 6px 11px; font: 600 13px var(--head); }
.hd-ranks { display: grid; gap: 6px; }
.hd-rank { display: grid; grid-template-columns: 26px 1fr auto; gap: 8px; align-items: center; background: var(--bg2); border-radius: 12px; padding: 6px 8px; }
.hd-rank.now { background: color-mix(in srgb, #ffd43b 35%, var(--card)); box-shadow: 0 0 0 2px #fab005; }
.hd-rank .n { font: 700 18px var(--head); color: var(--ink2); text-align: center; }
.hd-rank .what { display: flex; flex-direction: column; min-width: 0; }
.hd-rank .what small { color: var(--ink2); font-weight: 700; font-size: 12px; }
.hd-rank .you { margin-left: 6px; font: 700 10px var(--head); background: #fab005; color: #3b2a00; border-radius: 99px; padding: 1px 6px; vertical-align: middle; }
.hd-rank .ex { display: flex; gap: 2px; }
.hd-rank .ex .pcard { --cw: 26px; box-shadow: 0 1px 2px rgba(0,0,0,.3); }
@media (min-width: 520px) { .hd-rank .ex .pcard { --cw: 32px; } }
.hd .tcenter { top: 57%; }
.hd-board { display: flex; gap: 5px; }
.hd-board .slot { width: 50px; height: 70px; border-radius: 6px; border: 2px dashed rgba(255,255,255,.25); }
.hd-board .pcard { --cw: 50px; }
.hd-board .pcard.win { box-shadow: 0 0 0 3px #ffd43b, 0 0 14px #ffd43b; }
.pot { display: flex; align-items: center; gap: 6px; color: #fff; font: 700 17px var(--head); background: rgba(0,0,0,.3); border-radius: 99px; padding: 4px 12px 4px 6px; }
.chip { width: 22px; height: 22px; border-radius: 50%; background: radial-gradient(circle, #fff 0 28%, var(--cc, #e03131) 29% 62%, #fff 63% 70%, var(--cc, #e03131) 71%); box-shadow: 0 2px 0 rgba(0,0,0,.35); display: inline-block; flex: none; }
.chip.blue { --cc: #1c7ed6; } .chip.green { --cc: #2f9e44; } .chip.black { --cc: #222; } .chip.gold { --cc: #f59f00; }
.bet { position: absolute; display: flex; align-items: center; gap: 3px; color: #fff; font: 700 12px var(--head); background: rgba(0,0,0,.45); border-radius: 99px; padding: 1px 7px 1px 2px; white-space: nowrap; z-index: 4; }
.bet .chip { width: 16px; height: 16px; }
.hole { display: flex; gap: 2px; }
.hole .pcard { --cw: 30px; }
.seat .hole .pcard { --cw: 34px; }
.hand-name { font: 700 11px var(--head); color: #ffd43b; text-shadow: 0 1px 2px #000; }
.my-hole { display: flex; gap: 8px; }
.my-hole .pcard { --cw: 76px; }
.my-hole .pcard.win { box-shadow: 0 0 0 3px #ffd43b, 0 0 16px #ffd43b; }
.raise-box { display: flex; flex-direction: column; gap: 12px; }
.raise-box input[type=range] { width: 100%; accent-color: var(--green); }
.raise-amt { font: 700 32px var(--head); text-align: center; }
.presets { display: flex; gap: 6px; } .presets .btn { flex: 1; }
.seat.folded { opacity: .45; }
.stack-n { font: 700 12px var(--head); color: #ffe066; }
`);

export function view() {
  const stage = new Stage();
  let root, ctx, prev = null, T, nextTimer = null;
  const nm = (u) => (u === ctx.me ? 'You' : ctx.name(u));
  const fmt = (n) => n.toLocaleString('en-IN');
  const chipColor = (n) => (n >= 1000 ? 'black' : n >= 250 ? 'gold' : n >= 100 ? 'blue' : n >= 25 ? 'green' : '');

  function raiseSheet(s) {
    const H = s.hand, me = ctx.me;
    const min = Math.min(H.cur + H.minRaise, H.bets[me] + s.stacks[me]);
    const max = H.bets[me] + s.stacks[me];
    const pot = Object.values(H.total).reduce((a, b) => a + b, 0);
    let val = min;
    const amt = h('div', { class: 'raise-amt' }, fmt(val));
    const rng = h('input', { type: 'range', min, max, step: Math.max(1, Math.floor(s.bb / 2)), value: min, oninput: (e) => { val = +e.target.value; amt.textContent = fmt(val); } });
    const set = (v) => { val = Math.max(min, Math.min(max, Math.round(v))); rng.value = val; amt.textContent = fmt(val); };
    sheet({
      title: H.cur ? 'Raise to' : 'Bet',
      body: h('div', { class: 'raise-box' }, amt, rng, h('div', { class: 'presets' },
        h('button', { class: 'btn small ghost', onclick: () => set(H.cur + H.minRaise) }, 'Min'),
        h('button', { class: 'btn small ghost', onclick: () => set(H.cur + pot / 2) }, '½ pot'),
        h('button', { class: 'btn small ghost', onclick: () => set(H.cur + pot) }, 'Pot'),
        h('button', { class: 'btn small ghost', onclick: () => set(max) }, 'All-in'))),
      actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Confirm', kind: 'green', onClick: () => { sfx.play('chip'); ctx.move(val >= max ? { type: 'allin' } : { type: 'raise', to: val }); } }],
    });
  }

  function draw(s, { revealBoard } = {}) {
    const me = ctx.me, H = s.hand;
    T = buildTable(root, { order: s.players, me, players: ctx.players, cls: 'hd' });
    const turnU = H.stage === 'done' || s.over ? null : s.players[s.turn];
    const res = H.result;
    for (const u of s.players) {
      if (u === me) continue;
      const seat = T.seats[u];
      const shown = res?.shown?.[u];
      const badges = [];
      if (s.players[s.dealer] === u) badges.push({ t: 'D', cls: 'gold' });
      if (H.sb === u) badges.push({ t: 'SB', cls: 'blue' });
      if (H.bbU === u) badges.push({ t: 'BB', cls: 'blue' });
      fillSeat(seat, { turn: u === turnU, badges, info: s.stacks[u] > 0 || H.hole[u] ? h('span', { class: 'stack-n' }, '● ' + fmt(s.stacks[u])) : 'out', dim: s.stacks[u] <= 0 && !H.hole[u] });
      seat.classList.toggle('folded', !!H.folded[u]);
      const hand = seat.querySelector('.seat-hand');
      if (H.hole[u] && !H.folded[u]) hand.replaceChildren(h('div', { class: 'hole' }, shown ? shown.cards.map((c) => cardEl(c)) : [backEl(), backEl()]));
      if (shown) seat.appendChild(h('div', { class: 'hand-name' }, (res.won[u] ? '🏆 ' : '') + shown.name));
      else if (res?.won[u]) seat.appendChild(h('div', { class: 'hand-name' }, '🏆 +' + fmt(res.won[u])));
      if (H.bets[u] > 0 && H.stage !== 'done') {
        const b = h('div', { class: 'bet' }, h('i', { class: 'chip ' + chipColor(H.bets[u]) }), fmt(H.bets[u]));
        b.style.left = '50%'; b.style.top = '100%'; b.style.transform = 'translate(-50%, 4px)';
        seat.appendChild(b);
      }
    }
    const pot = Object.values(H.total).reduce((a, b) => a + b, 0);
    const winCards = new Set(Object.entries(res?.shown || {}).filter(([u]) => res.won[u]).flatMap(([, v]) => v.best));
    const board = h('div', { class: 'hd-board' }, [0, 1, 2, 3, 4].map((i) => (H.board[i] && (revealBoard == null || i < revealBoard) ? cardEl(H.board[i], { cls: winCards.has(H.board[i]) ? 'win' : '' }) : h('div', { class: 'slot' }))));
    T.center.replaceChildren(board, h('div', { class: 'pot' }, h('i', { class: 'chip gold' }), `Pot ${fmt(pot)}`),
      h('div', { class: 'hint center-hint' }, H.stage === 'done' ? (res && Object.keys(res.won).length ? Object.entries(res.won).map(([u, w]) => `${nm(u)} win${u === me ? '' : 's'} ${fmt(w)}`).join(' · ') : '') : `Blinds ${fmt(s.bb / 2)}/${fmt(s.bb)} · hand ${s.handNo}`));
    // me
    const mine = H.hole[me];
    T.hand.replaceChildren(mine ? h('div', { class: 'my-hole' }, mine.map((c) => cardEl(c, { cls: (winCards.has(c) ? 'win ' : '') + (H.folded[me] ? 'dim' : '') }))) : h('div', { class: 'hint' }, ctx.playing ? (s.stacks[me] > 0 ? 'Waiting for the next hand' : 'You’re out of chips') : 'Watching'));
    const bestNow = mine && H.board.length >= 3 && !H.folded[me] ? best([...mine, ...H.board]) : null;
    const myBest = bestNow ? (bestNow.rank[0] === 8 && bestNow.rank[1] === 14 ? 'Royal flush' : bestNow.name) : null;
    T.felt.appendChild(h('button', { class: 'hd-ranks-btn', onclick: () => handsSheet(myBest) }, '🃏 Hand ranks'));
    T.meInfo.replaceChildren(h('span', { class: 'stack-n', style: { color: 'var(--yellow-d)' } }, '● ' + fmt(s.stacks[me] || 0)), myBest ? ` · ${myBest}` : '', H.bets[me] ? ` · bet ${fmt(H.bets[me])}` : '');
    const acts = [];
    if (ctx.playing && turnU === me) {
      const toCall = H.cur - H.bets[me];
      acts.push(h('button', { class: 'btn red', onclick: () => { sfx.play('card'); ctx.move({ type: 'fold' }); } }, 'Fold'));
      if (toCall <= 0) acts.push(h('button', { class: 'btn blue', onclick: () => { sfx.play('pop'); ctx.move({ type: 'check' }); } }, 'Check'));
      else acts.push(h('button', { class: 'btn blue', onclick: () => { sfx.play('chip'); ctx.move({ type: 'call' }); } }, toCall >= s.stacks[me] ? `All-in ${fmt(s.stacks[me])}` : `Call ${fmt(toCall)}`));
      if (s.stacks[me] > toCall) acts.push(h('button', { class: 'btn green', onclick: () => raiseSheet(s) }, H.cur ? 'Raise' : 'Bet'));
    }
    T.actions.replaceChildren(...acts);
    T.meBar.classList.toggle('turn-hint', ctx.playing && turnU === me);
  }

  function scheduleNext(s) {
    clearTimeout(nextTimer);
    if (s.hand.stage !== 'done' || s.over) return;
    const hand = s.handNo;
    nextTimer = setTimeout(() => ctx.move({ type: 'next', hand }, { quiet: true }), 5200 + Math.random() * 800);
  }

  async function update(s, skip) {
    const p = prev;
    prev = s;
    const firstDeal = !p && s.handNo === 1 && !s.hand.board.length && !Object.keys(s.hand.acted).length;
    if (skip || (!p && !firstDeal)) { draw(s); scheduleNext(s); return; }
    const H = s.hand, PH = p ? p.hand : s.hand;
    if (!p || s.deal !== p.deal) {
      draw(s);
      const order = s.players.filter((u) => H.hole[u]);
      const srcEl = T.center.querySelector('.hd-board');
      const sr = rectOf(srcEl);
      for (let r = 0; r < 2; r++) order.forEach((u, i) => {
        const tgt = u === ctx.me ? T.hand : T.seats[u];
        const tr = rectOf(tgt), b = backEl();
        fly(b, { left: sr.left + sr.width / 2 - 18, top: sr.top, width: 36, height: 50 }, { left: tr.left + tr.width / 2 - 18, top: tr.top + tr.height / 2 - 25, width: 36, height: 50 }, { duration: 300, delay: (r * order.length + i) * 70 });
      });
      sfx.play('deal');
      await wait(300 + order.length * 140);
      scheduleNext(s);
      return;
    }
    const newBoard = H.board.length - (PH.board?.length || 0);
    if (newBoard > 0) {
      draw(s, { revealBoard: PH.board.length });
      for (let i = PH.board.length; i < H.board.length; i++) {
        await wait(i === PH.board.length ? 250 : 380);
        draw(s, { revealBoard: i + 1 });
        sfx.play('flip');
        const el = T.center.querySelectorAll('.hd-board .pcard')[i];
        el?.animate([{ transform: 'rotateY(90deg)' }, { transform: 'none' }], { duration: 260 });
      }
    } else draw(s);
    if (s.last?.t === 'act' && s.ev !== p.ev) {
      const a = s.last.act;
      if (a === 'all-in') banner(`${nm(s.last.u)} all-in!`, 'gold', 1000);
      if (a === 'call' || a === 'raise' || a === 'bet' || a === 'all-in') sfx.play('chip');
      if (a === 'fold') sfx.play('card');
    }
    if (H.stage === 'done' && PH.stage !== 'done') {
      const winners = Object.keys(H.result.won);
      if (winners.includes(ctx.me)) { banner(`You win ${fmt(H.result.won[ctx.me])}!`, 'green', 1500); sfx.play('coin'); }
      const potEl = T.center.querySelector('.pot');
      for (const u of winners) {
        const tgt = u === ctx.me ? T.meBar : T.seats[u];
        const pr = rectOf(potEl), tr = rectOf(tgt);
        for (let k = 0; k < 6; k++) { const c = h('i', { class: 'chip gold' }); fly(c, { left: pr.left + 10, top: pr.top + 4, width: 22, height: 22 }, { left: tr.left + tr.width / 2 - 11, top: tr.top + tr.height / 2 - 11, width: 22, height: 22 }, { duration: 500, delay: k * 60 }); }
      }
      const newOut = s.out.filter((u) => !p.out.includes(u));
      for (const u of newOut) { await wait(900); banner(`${nm(u)} is out of chips`, '', 1200); }
    }
    scheduleNext(s);
  }

  return {
    render(r, s, c) { if (root !== r) { prev = null; stage.reset(); } root = r; ctx = c; stage.run((skip) => update(s, skip)); },
    destroy() { stage.reset(); clearTimeout(nextTimer); },
  };
}
