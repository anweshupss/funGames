// Small helpers shared by the rules engines. Engines are pure functions of state,
// so they run the same in the browser and in Node tests.

export class GameError extends Error {}
export const fail = (msg) => { throw new GameError(msg); };

export function shuffle(a, rng = Math.random) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Deterministic generator for tests.
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clone = (o) => JSON.parse(JSON.stringify(o));
export const sum = (a) => a.reduce((x, y) => x + y, 0);
export const range = (n) => Array.from({ length: n }, (_, i) => i);
export const rint = (rng, n) => Math.floor(rng() * n);
export const next = (i, n, d = 1) => (((i + d) % n) + n) % n;

// Remove one instance of each card in `cards` from `hand`; fails if missing.
export function takeCards(hand, cards) {
  const h = hand.slice();
  for (const c of cards) {
    const i = h.indexOf(c);
    if (i < 0) fail('You don’t have that card.');
    h.splice(i, 1);
  }
  return h;
}

// ── Standard playing cards ──
// Codes: rank + suit ('AS', 'TD', '7H'), plus '.n' when several decks are mixed.
// Printed jokers are 'XJ.n'.
export const RANKS = 'A23456789TJQK';
export const SUITS = 'SHDC';
export const SUIT_NAME = { S: 'Spades', H: 'Hearts', D: 'Diamonds', C: 'Clubs' };
export const SUIT_SYM = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const RANK_NAME = { A: 'Ace', T: '10', J: 'Jack', Q: 'Queen', K: 'King', X: 'Joker' };
export const rk = (c) => c[0];
export const st = (c) => c[1];
export const base = (c) => c.slice(0, 2);
export const isJoker = (c) => c[0] === 'X';
export const rankLabel = (r) => (r === 'T' ? '10' : r === 'X' ? 'Joker' : r);
export const rankPlural = (r) => ({ A: 'Aces', K: 'Kings', Q: 'Queens', J: 'Jacks', T: '10s', X: 'Jokers' }[r] || r + 's');
// Ace high: 2..14
export const hi = (c) => '23456789TJQKA'.indexOf(c[0]) + 2;
export const cardName = (c) => isJoker(c) ? 'Joker' : `${rankLabel(rk(c))}${SUIT_SYM[st(c)]}`;

export function makeDeck({ copies = 1, jokers = 0, ranks = RANKS, suits = SUITS, filter } = {}) {
  const out = [];
  for (let d = 1; d <= copies; d++) {
    for (const s of suits) for (const r of ranks) {
      const c = r + s;
      if (filter && !filter(c)) continue;
      out.push(copies > 1 ? `${c}.${d}` : c);
    }
  }
  for (let j = 1; j <= jokers; j++) out.push(`XJ.${j}`);
  return out;
}

// Sort a hand for display: by suit (alternating colours), then rank high → low.
export function sortHand(hand, { trump, aceLow = false, order = 'SHCD' } = {}) {
  const so = trump ? trump + order.replace(trump, '') : order;
  const rv = (c) => (isJoker(c) ? 99 : aceLow && c[0] === 'A' ? 1 : hi(c));
  return hand.slice().sort((a, b) => {
    if (isJoker(a) !== isJoker(b)) return isJoker(a) ? 1 : -1;
    const d = so.indexOf(st(a)) - so.indexOf(st(b));
    return d || rv(b) - rv(a);
  });
}
