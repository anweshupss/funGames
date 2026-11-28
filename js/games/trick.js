// Shared pieces for trick-taking games (Court Piece, Call Break, 3-2-5):
// trick rules, and a table view with dealing, card-play and trick-sweep animations.
import { st, sortHand, SUIT_NAME } from '../util.js';
import { h, injectCSS, Stage, wait, sheet } from '../ui.js';
import { cardEl, handRow, suitSVG } from '../cards.js';
import { buildTable, fillSeat, dealAnim, flipFrom, sweepTo, seatAngles } from '../table.js';
import { sfx, banner } from '../fx.js';

export const rv = (c) => '23456789TJQKA'.indexOf(c[0]) + 2;

export function trickWinner(trick, trump) {
  let best = trick[0];
  for (const t of trick.slice(1)) {
    const bs = st(best.c), ts = st(t.c);
    if (ts === bs && rv(t.c) > rv(best.c)) best = t;
    else if (trump && ts === trump && bs !== trump) best = t;
  }
  return best.u;
}

// mode 'follow': follow suit if possible. mode 'beat' (Call Break): follow and beat if
// possible; when void, play a winning trump if possible.
export function legalCards(hand, trick, { trump, mode = 'follow' } = {}) {
  if (!trick.length) return hand.slice();
  const led = st(trick[0].c);
  const same = hand.filter((c) => st(c) === led);
  if (mode === 'follow') return same.length ? same : hand.slice();
  const trumped = led !== trump && trick.some((t) => st(t.c) === trump);
  if (same.length) {
    if (trumped) return same;
    const top = Math.max(...trick.filter((t) => st(t.c) === led).map((t) => rv(t.c)));
    const higher = same.filter((c) => rv(c) > top);
    return higher.length ? higher : same;
  }
  const trumps = hand.filter((c) => st(c) === trump);
  if (!trumps.length) return hand.slice();
  const topT = trumped ? Math.max(...trick.filter((t) => st(t.c) === trump).map((t) => rv(t.c))) : 0;
  const win = trumps.filter((c) => rv(c) > topT);
  return win.length ? win : hand.slice();
}

export const SUIT_COLOR = { S: '#17181c', C: '#17181c', H: '#d0252f', D: '#d0252f' };
export const suitIcon = (s, size = 20) => h('span', { class: 'suit-ic', html: suitSVG(s, size) });

injectCSS('trick', `
.trick-area { position: relative; width: 190px; height: 170px; }
.trick-area .pcard { position: absolute; left: 50%; top: 50%; --cw: 52px; margin: -36px 0 0 -26px; }
.trump-chip { position: absolute; left: 10px; top: 10px; z-index: 4; display: flex; align-items: center; gap: 6px; background: rgba(255,255,255,.92); color: #222; border-radius: 12px; padding: 4px 10px; font: 600 13px var(--head); box-shadow: 0 2px 6px rgba(0,0,0,.3); }
[data-theme="dark"] .trump-chip { background: rgba(30,32,44,.92); color: #fff; }
.score-chip { position: absolute; right: 10px; top: 10px; z-index: 4; background: rgba(0,0,0,.35); color: #fff; border: 0; border-radius: 12px; padding: 5px 10px; font: 600 13px var(--head); }
.suit-ic { display: inline-flex; }
.suit-pick { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
.suit-pick button { aspect-ratio: 1; border-radius: 18px; border: 2px solid var(--line); background: #fff; display: grid; place-items: center; box-shadow: 0 4px 0 var(--line); }
.suit-pick button:active { transform: translateY(3px); box-shadow: 0 1px 0 var(--line); }
.bid-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; max-width: 420px; }
.bid-grid .btn { min-width: 0; padding: 0; }
.my-hand.dealing .hand-row { opacity: 0; }
.score-table { width: 100%; border-collapse: collapse; font-weight: 700; }
.score-table th, .score-table td { padding: 6px; text-align: center; border-bottom: 1px solid var(--line); }
.score-table th { font: 600 13px var(--head); color: var(--ink2); }
.score-table tr.tot td { font-size: 17px; border-top: 2px solid var(--ink); }
.pull-row { display: flex; gap: 6px; flex-wrap: wrap; justify-content: center; max-width: 94vw; }
.pull-card { border: 0; background: none; padding: 0; } .pull-card .pcard { --cw: 46px; } .pull-card:active .pcard { transform: translateY(-8px); }
.won-stack { display: inline-flex; gap: 2px; vertical-align: middle; }
.won-stack i { width: 7px; height: 10px; border-radius: 2px; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.4); }
`);

export function scoreSheet(title, headers, rows, total) {
  sheet({
    title,
    body: h('table', { class: 'score-table' },
      h('tr', null, headers.map((x) => h('th', null, x))),
      rows.map((r) => h('tr', null, r.map((x) => h('td', null, x)))),
      total ? h('tr', { class: 'tot' }, total.map((x) => h('td', null, x))) : null),
  });
}

export function suitPicker(title, onPick, { cards } = {}) {
  const sh = sheet({
    title, dismiss: false,
    body: h('div', { class: 'stack' },
      cards ? h('div', { class: 'row gap', style: { justifyContent: 'center', flexWrap: 'wrap' } }, cards.map((c) => cardEl(c, { cls: 'mini' }))) : null,
      h('div', { class: 'suit-pick' }, 'SHDC'.split('').map((s) => h('button', { title: SUIT_NAME[s], onclick: () => { sh.close(); onPick(s); } }, h('span', { html: suitSVG(s, 46) }))))),
  });
  return sh;
}

// cfg: { dir, seatInfo(st,u,ctx), badges(st,u,ctx), meInfo(st,ctx), centerTop(st,ctx), actions(st,ctx,T) → nodes,
//        canPlay(st,ctx) → bool, legal(st,me) → cards, trump(st), onRender(st,prev,ctx,T) }
export function trickView(cfg) {
  const stage = new Stage();
  let prev = null, sel = null, root, ctx, T;

  function trickLayout(order, me, dir) {
    const n = order.length, mi = Math.max(0, order.indexOf(me));
    const ang = [0, ...seatAngles(n)];
    const pos = {};
    for (let k = 0; k < n; k++) {
      const u = order[(mi + k * dir + n * 4) % n];
      const th = ang[k] * Math.PI / 180;
      pos[u] = { x: -Math.sin(th) * 46, y: Math.cos(th) * 40, r: (k % 2 ? 1 : -1) * (6 + k * 3) };
    }
    return pos;
  }

  function draw(s, { trickOverride, hideHand } = {}) {
    const order = s.players, me = ctx.me, dir = cfg.dir || 1;
    T = buildTable(root, { order, me, players: ctx.players, dir, cls: 'trick-game' });
    const turnU = s.phase === 'play' && !trickOverride ? order[s.turn] : cfg.waitingOn?.(s);
    for (const u of order) {
      if (u === me) continue;
      fillSeat(T.seats[u], { info: cfg.seatInfo(s, u, ctx), turn: u === turnU, cards: (s.hands[u] || []).length, badges: cfg.badges?.(s, u, ctx) || [] });
    }
    T.meInfo.replaceChildren(cfg.meInfo(s, ctx) || '');
    T.meBar.classList.toggle('turn-hint', me === turnU);
    // centre: trick
    const tr = trickOverride || s.trick || [];
    const pos = trickLayout(order, me, dir);
    const area = h('div', { class: 'trick-area' });
    tr.forEach((t, i) => {
      const el = cardEl(t.c, { cls: 'played' });
      const p = pos[t.u] || { x: 0, y: 0, r: 0 };
      el.style.transform = `translate(${p.x}px,${p.y}px) rotate(${p.r}deg)`;
      el.style.zIndex = i + 1;
      el.dataset.uid = t.u;
      area.appendChild(el);
    });
    const hint = cfg.centerHint?.(s, ctx);
    T.center.replaceChildren(...[area, hint ? h('div', { class: 'hint center-hint' }, hint) : null].filter(Boolean));
    const top = cfg.trump?.(s);
    if (top) T.felt.appendChild(h('div', { class: 'trump-chip' }, 'Trump ', suitIcon(top, 18)));
    if (cfg.scores) T.felt.appendChild(h('button', { class: 'score-chip', onclick: () => cfg.scores(s, ctx) }, '📊 Scores'));
    // my hand
    const hand = sortHand(s.hands[me] || [], { trump: cfg.trump?.(s) });
    const canPlay = ctx.playing && !trickOverride && cfg.canPlay(s, ctx);
    const legal = canPlay ? cfg.legal(s, me) : [];
    if (sel && !hand.includes(sel)) sel = null;
    const cw = Math.min(74, Math.max(52, (innerWidth - 40) / 7.2));
    T.hand.replaceChildren(handRow(hand, {
      cw, maxWidth: Math.min(innerWidth - 20, 820),
      render: (c) => cardEl(c, {
        sel: sel === c, dim: canPlay && !legal.includes(c),
        click: (code) => {
          if (!canPlay) { cfg.onTapCard?.(s, ctx, code); return; }
          if (!legal.includes(code)) { sfx.play('error'); ctx.toast(cfg.illegalMsg?.(s, code) || 'You must follow suit'); return; }
          if (sel === code) { sel = null; sfx.play('card'); ctx.move({ type: 'play', card: code }); }
          else { sel = code; draw(s); }
        },
      }),
    }));
    if (hideHand) T.hand.classList.add('dealing');
    const acts = cfg.actions?.(s, ctx, T) || [];
    if (canPlay && !acts.length) acts.push(h('div', { class: 'hint turn-hint' }, sel ? 'Tap again to play' : 'Your turn — tap a card'));
    T.actions.replaceChildren(...acts.filter(Boolean));
    cfg.after?.(s, ctx, T);
  }

  async function update(s, skip) {
    const p = prev;
    prev = s;
    const fresh = !p && s.deal === 1 && s.tn === 0 && !s.trick.length && (s.phase === 'bid' || s.phase === 'trump');
    if (skip || (!p && !fresh) || (p && !T?.wrap?.isConnected)) { draw(s); return; }
    const newDeal = !p || s.deal !== p.deal;
    const myNow = (s.hands[ctx.me] || []).length, myBefore = p ? (p.hands[ctx.me] || []).length : 0;
    if (!newDeal && s.tn > p.tn && s.lastTrick) {
      // the trick just completed: show all cards, then sweep them to the winner
      draw(p.phase === 'play' ? s : s, { trickOverride: s.lastTrick.cards });
      const last = T.center.querySelector('.trick-area .pcard:last-child');
      const lu = s.lastTrick.cards[s.lastTrick.cards.length - 1].u;
      if (lu !== ctx.me || !p.trick.some((t) => t.u === lu)) await flipFrom(last, T.seatOf(lu), { duration: 320 });
      sfx.play('card');
      await wait(850);
      const w = s.lastTrick.winner;
      sfx.play('deal');
      await sweepTo([...T.center.querySelectorAll('.trick-area .pcard')], w === ctx.me ? T.meBar : T.seats[w], { duration: 420 });
      cfg.onTrick?.(s, ctx);
      draw(s);
      return;
    }
    if (newDeal || (myNow > myBefore && s.phase !== 'pull')) {
      const count = Math.max(1, newDeal ? (s.hands[s.players[0]] || []).length : myNow - myBefore);
      draw(s, { hideHand: true });
      await dealAnim(T, s.players, count, { me: ctx.me });
      T.hand.classList.remove('dealing');
      T.hand.querySelectorAll('.pcard').forEach((c, i) => c.animate([{ transform: 'translateY(30px) rotateY(90deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, delay: i * 25, fill: 'backwards' }));
      cfg.onDeal?.(s, ctx);
      return;
    }
    draw(s);
    if (s.trick.length === p.trick.length + 1) {
      const t = s.trick[s.trick.length - 1];
      const el = T.center.querySelector('.trick-area .pcard:last-child');
      if (t.u !== ctx.me) { sfx.play('card'); await flipFrom(el, T.seatOf(t.u), { duration: 320 }); }
      else await flipFrom(el, T.hand, { duration: 260 });
    }
    cfg.onChange?.(s, p, ctx, T);
  }

  return {
    render(r, s, c) {
      const fresh = root !== r;
      root = r; ctx = c;
      if (fresh) { prev = null; stage.reset(); }
      stage.run((skip) => update(s, skip));
    },
    destroy() { stage.reset(); },
    redraw() { if (prev) draw(prev); },
  };
}

export { banner, sfx, wait };
