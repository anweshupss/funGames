// Shared card-table layout: seats around a felt table, my hand at the bottom,
// a centre area for piles/tricks, plus deal and fly animations.
import { h, rectOf, fly, wait } from './ui.js';
import { avatarEl } from './avatars.js';
import { backEl, cardEl, fanBacks } from './cards.js';
import { sfx } from './fx.js';

// Angle (degrees, 0 = bottom/me, clockwise on screen) of each other seat.
export function seatAngles(n) {
  const step = Math.min(90, 260 / Math.max(1, n - 1));
  return Array.from({ length: n - 1 }, (_, i) => 180 + (i + 1 - n / 2) * step);
}

// Builds the table skeleton; returns refs. players: [{uid,name,av,online}], order: uids in turn order.
export function buildTable(root, { order, me, players, dir = 1, cls = '' }) {
  root.innerHTML = '';
  const pmap = Object.fromEntries(players.map((p) => [p.uid, p]));
  const n = order.length;
  const mi = Math.max(0, order.indexOf(me));
  const felt = h('div', { class: 'felt' });
  const center = h('div', { class: 'tcenter' });
  felt.appendChild(center);
  const seats = {};
  const angles = seatAngles(n);
  for (let k = 1; k < n; k++) {
    const uid = order[(mi + k * dir + n * 4) % n];
    const th = angles[k - 1] * Math.PI / 180;
    const x = 50 - 39 * Math.sin(th), y = 50 + 39 * Math.cos(th);
    const side = y < 30 ? 'top' : x < 50 ? 'left' : 'right';
    const p = pmap[uid] || { name: '?', av: null };
    const seat = h('div', { class: `seat seat-${side}`, 'data-uid': uid, style: { left: x + '%', top: y + '%' } },
      h('div', { class: 'seat-av' }, avatarEl(p.av, { size: n > 6 ? 34 : 42 }), h('i', { class: 'seat-badges' })),
      h('div', { class: 'seat-name' + (p.online === false ? ' off' : '') }, p.name || '?'),
      h('div', { class: 'seat-info' }),
      h('div', { class: 'seat-hand' }));
    felt.appendChild(seat);
    seats[uid] = seat;
  }
  const mine = pmap[me];
  const meBar = h('div', { class: 'me-bar' },
    mine ? avatarEl(mine.av, { size: 30 }) : null, h('b', null, mine ? 'You' : 'Spectating'), h('span', { class: 'me-info' }));
  const hand = h('div', { class: 'my-hand' });
  const actions = h('div', { class: 'actions' });
  const wrap = h('div', { class: 'ctable ' + cls }, h('div', { class: 'felt-wrap' }, felt), h('div', { class: 'me-zone', 'data-uid': me }, meBar, hand, actions));
  root.appendChild(wrap);
  return { wrap, felt, center, seats, hand, actions, meBar, meInfo: meBar.lastChild, seatOf: (u) => (u === me ? hand : seats[u]) };
}

// Fill a seat: info text/node, whose turn, number of face-down cards, badges.
export function fillSeat(seat, { info, turn, cards, badges = [], dim, fanOpts } = {}) {
  if (!seat) return;
  seat.classList.toggle('turn', !!turn);
  seat.classList.toggle('dim', !!dim);
  const inf = seat.querySelector('.seat-info');
  inf.replaceChildren(...(info == null ? [] : [typeof info === 'string' ? document.createTextNode(info) : info]));
  const hand = seat.querySelector('.seat-hand');
  hand.replaceChildren(cards ? fanBacks(cards, fanOpts) : '');
  seat.querySelector('.seat-badges').replaceChildren(...badges.map((b) => h('span', { class: 'badge ' + (b.cls || '') }, b.t)));
}

// Cards fly from the deck to each seat, round-robin, like a real deal.
export async function dealAnim(T, order, perPlayer, { from, me, color = 'red', maxMs = 2200, backFn } = {}) {
  const src = from ? rectOf(from) : rectOf(T.center);
  const s0 = { left: src.left + src.width / 2 - 22, top: src.top + src.height / 2 - 31, width: 44, height: 62 };
  const total = order.length * perPlayer;
  const stagger = Math.max(18, Math.min(70, (maxMs - 400) / Math.max(1, total)));
  const jobs = [];
  let i = 0;
  for (let r = 0; r < perPlayer; r++) {
    for (const u of order) {
      const target = u === me ? T.hand : T.seats[u]?.querySelector('.seat-hand') || T.seats[u];
      if (!target) continue;
      const tr = rectOf(target);
      const to = { left: tr.left + tr.width / 2 - 18, top: tr.top + tr.height / 2 - 25, width: 36, height: 50 };
      const card = backFn ? backFn() : backEl('', color);
      const d = i * stagger;
      jobs.push(fly(card, s0, to, { duration: 340, delay: d, rotate: (Math.random() - 0.5) * 40 }));
      if (i % 3 === 0) setTimeout(() => sfx.play('card'), d);
      i++;
    }
  }
  await Promise.all(jobs);
}

// FLIP: make `el` appear to travel from `fromEl` to its current place.
export function flipFrom(el, fromEl, { duration = 380, rotate = 0, delay = 0 } = {}) {
  if (!el || !fromEl) return Promise.resolve();
  const a = rectOf(fromEl), b = rectOf(el);
  if (!b.width) return Promise.resolve();
  const dx = a.left + a.width / 2 - (b.left + b.width / 2), dy = a.top + a.height / 2 - (b.top + b.height / 2);
  const sc = Math.max(0.4, Math.min(1.2, (a.width || b.width) / b.width));
  return el.animate([
    { transform: `translate(${dx}px,${dy}px) rotate(${rotate}deg) scale(${sc})` },
    { transform: getComputedStyle(el).transform === 'none' ? 'none' : getComputedStyle(el).transform },
  ], { duration, delay, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' }).finished.catch(() => {});
}

// Sweep a set of elements into a seat (trick collected, pile picked up).
export async function sweepTo(els, toEl, { duration = 420 } = {}) {
  if (!toEl) return;
  const tr = rectOf(toEl);
  await Promise.all(els.map((el, i) => {
    const r = rectOf(el);
    const ghost = el.cloneNode(true);
    el.style.visibility = 'hidden';
    return fly(ghost, r, { left: tr.left + tr.width / 2 - r.width * 0.3, top: tr.top + tr.height / 2 - r.height * 0.3, width: r.width * 0.6, height: r.height * 0.6 },
      { duration, delay: i * 40, rotate: (i % 2 ? 1 : -1) * 20 });
  }));
}

// Shows the cards one player played, in the middle, with a FLIP from their seat.
export function playedCard(code, uid, T, { cls = '' } = {}) {
  const el = cardEl(code, { cls: 'played ' + cls });
  el.dataset.uid = uid;
  return el;
}

export { wait };
