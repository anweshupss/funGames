// Standard French-suited playing cards: codes like "AS", "TD", "7H"; jokers "X1", "X2".
import { h } from './ui.js';

export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K'];
export const SUITS = ['S', 'H', 'D', 'C'];
export const SUIT_SYM = { S: '♠︎', H: '♥︎', D: '♦︎', C: '♣︎' };
export const SUIT_NAME = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };

export function deck(copies = 1, jokers = 0) {
  const d = [];
  for (let c = 0; c < copies; c++) for (const s of SUITS) for (const r of RANKS) d.push(r + s);
  for (let j = 0; j < jokers; j++) d.push('X' + ((j % 2) + 1));
  return d;
}

export const isJoker = (c) => c[0] === 'X';
export const rankOf = (c) => c[0];
export const suitOf = (c) => c[1];
export const rankLabel = (r) => (r === 'T' ? '10' : r);
export const rankName = (r) => ({ A: 'Aces', K: 'Kings', Q: 'Queens', J: 'Jacks', T: '10s' }[r] || `${r}s`);
export const isRed = (c) => c[1] === 'H' || c[1] === 'D';
/** Rank index with ace low (A=0 … K=12). */
export const rankIdx = (c) => RANKS.indexOf(c[0]);

/** Sort helper: by suit then rank, or by rank then suit. */
export function sortCards(cards, by = 'suit') {
  const so = { S: 0, H: 1, C: 2, D: 3 };
  return cards.slice().sort((a, b) => {
    if (isJoker(a) || isJoker(b)) return (isJoker(a) ? 1 : 0) - (isJoker(b) ? 1 : 0);
    if (by === 'suit') return so[a[1]] - so[b[1]] || rankIdx(a) - rankIdx(b);
    return rankIdx(a) - rankIdx(b) || so[a[1]] - so[b[1]];
  });
}

export function cardText(c) {
  if (isJoker(c)) return 'Joker';
  return rankLabel(c[0]) + SUIT_SYM[c[1]];
}

/** DOM element for a card face. opts: {selected, dim, small, onClick, tag, wild} */
export function cardEl(c, opts = {}) {
  const cls = ['pcard'];
  if (!isJoker(c)) cls.push(isRed(c) ? 'red' : 'black'); else cls.push('joker');
  if (opts.selected) cls.push('sel');
  if (opts.dim) cls.push('dim');
  if (opts.small) cls.push('small');
  if (opts.wild) cls.push('wild');
  if (opts.onClick) cls.push('tappable');
  const label = isJoker(c) ? 'Joker' : `${rankLabel(c[0])} of ${SUIT_NAME[c[1]]}`;
  const el = h('div', {
    class: cls.join(' '),
    role: opts.onClick ? 'button' : 'img',
    tabindex: opts.onClick ? '0' : null,
    'aria-label': label + (opts.selected ? ', selected' : ''),
    onclick: opts.onClick || null,
    onkeydown: opts.onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opts.onClick(e); } } : null,
  });
  if (isJoker(c)) {
    el.append(h('span.pc-corner', null, h('b', null, '★')), h('span.pc-mid', null, '★'), h('span.pc-word', null, 'JOKER'));
  } else {
    const r = rankLabel(c[0]);
    const face = 'JQK'.includes(c[0]);
    el.append(
      h('span.pc-corner', null, h('b', null, r), h('i', null, SUIT_SYM[c[1]])),
      h('span', { class: face ? 'pc-mid face' : 'pc-mid' }, face ? h('b', null, r) : null, h('i', null, SUIT_SYM[c[1]])),
      h('span.pc-corner.br', null, h('b', null, r), h('i', null, SUIT_SYM[c[1]])),
    );
  }
  if (opts.tag) el.append(h('span.pc-tag', null, opts.tag));
  return el;
}

export function cardBack(opts = {}) {
  return h('div', { class: 'pcard back' + (opts.small ? ' small' : ''), 'aria-label': 'Face-down card', role: 'img' },
    opts.count != null ? h('span.pc-count', null, opts.count) : null);
}
