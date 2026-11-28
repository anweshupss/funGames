// Jaipur: two traders, a market of five cards, goods tokens worth less and less.
import { fail, shuffle } from '../util.js';
import { h, injectCSS, svgURL, Stage, wait, fly, rectOf } from '../ui.js';
import { avatarEl } from '../avatars.js';
import { sfx, banner } from '../fx.js';

export const GOODS = {
  D: { name: 'Diamonds', col: '#e03131', dark: '#9b1c1c', n: 6, tok: [7, 7, 5, 5, 5], precious: true },
  G: { name: 'Gold', col: '#f2b01e', dark: '#a86f00', n: 6, tok: [6, 6, 5, 5, 5], precious: true },
  S: { name: 'Silver', col: '#adb5bd', dark: '#5c636a', n: 6, tok: [5, 5, 5, 5, 5], precious: true },
  C: { name: 'Cloth', col: '#9c36b5', dark: '#5f1f70', n: 8, tok: [5, 3, 3, 2, 2, 1, 1] },
  P: { name: 'Spice', col: '#2f9e44', dark: '#1b5e28', n: 8, tok: [5, 3, 3, 2, 2, 1, 1] },
  L: { name: 'Leather', col: '#8b5a2b', dark: '#4e3016', n: 10, tok: [4, 3, 2, 1, 1, 1, 1, 1, 1] },
  K: { name: 'Camel', col: '#e9c46a', dark: '#a07a26', n: 11 },
};
const BONUS = { 3: [1, 1, 2, 2, 2, 3, 3], 4: [4, 4, 5, 5, 6, 6], 5: [8, 8, 9, 10, 10] };
const TRADE = 'DGSCPL';

export function setup(players, opts = {}, { rng = Math.random } = {}) {
  if (players.length !== 2) fail('Jaipur is for 2 players.');
  const s = { players, need: opts.rounds === '1' ? 1 : 2, seals: { [players[0]]: 0, [players[1]]: 0 }, round: 0, deal: 0, ev: 0, history: [], starter: Math.floor(rng() * 2) };
  return newRound(s, rng);
}
function newRound(s, rng) {
  const deck = [];
  for (const [k, g] of Object.entries(GOODS)) for (let i = 0; i < (k === 'K' ? g.n - 3 : g.n); i++) deck.push(k);
  shuffle(deck, rng);
  s.round++; s.deal++;
  s.market = ['K', 'K', 'K', deck.pop(), deck.pop()];
  s.hands = {}; s.herds = {};
  for (const u of s.players) {
    const hand = deck.splice(0, 5);
    s.herds[u] = hand.filter((c) => c === 'K').length;
    s.hands[u] = hand.filter((c) => c !== 'K');
  }
  s.deck = deck;
  s.tokens = Object.fromEntries(TRADE.split('').map((k) => [k, GOODS[k].tok.slice()]));
  s.bonus = Object.fromEntries(Object.entries(BONUS).map(([k, v]) => [k, shuffle(v.slice(), rng)]));
  s.earned = Object.fromEntries(s.players.map((u) => [u, []]));
  s.turn = s.starter;
  s.phase = 'play';
  s.last = null; s.roundResult = null;
  return s;
}
function refill(s) {
  while (s.market.length < 5 && s.deck.length) s.market.push(s.deck.pop());
}
function roundOver(s) {
  return s.market.length < 5 || TRADE.split('').filter((k) => !s.tokens[k].length).length >= 3;
}
const sumT = (arr) => arr.reduce((t, x) => t + x.v, 0);
function finishRound(s) {
  const [a, b] = s.players;
  const camel = s.herds[a] > s.herds[b] ? a : s.herds[b] > s.herds[a] ? b : null;
  const score = Object.fromEntries(s.players.map((u) => [u, sumT(s.earned[u]) + (camel === u ? 5 : 0)]));
  let w = score[a] > score[b] ? a : score[b] > score[a] ? b : null;
  if (!w) { const ba = s.earned[a].filter((t) => t.b).length, bb = s.earned[b].filter((t) => t.b).length; w = ba > bb ? a : bb > ba ? b : null; }
  if (!w) { const ga = s.earned[a].filter((t) => !t.b).length, gb = s.earned[b].filter((t) => !t.b).length; w = ga > gb ? a : gb > ga ? b : a; }
  s.seals[w]++;
  s.roundResult = { winner: w, score, camel };
  s.history.push(s.roundResult);
  s.starter = s.players.indexOf(w) === 0 ? 1 : 0;
  s.phase = s.seals[w] >= s.need ? 'over' : 'roundEnd';
}

export function move(s0, uid, a, { rng = Math.random } = {}) {
  const s = JSON.parse(JSON.stringify(s0));
  if (s.phase === 'over') fail('The game is over.');
  if (a.type === 'next') { if (s.phase !== 'roundEnd') fail('Not yet.'); return newRound(s, rng); }
  const me = s.players.indexOf(uid);
  if (me !== s.turn || s.phase !== 'play') fail('Not your turn.');
  const hand = s.hands[uid];
  if (a.type === 'take') {
    const g = s.market[a.i];
    if (!g || g === 'K') fail('Pick a good from the market.');
    if (hand.length >= 7) fail('Your hand is full (7 cards).');
    s.market.splice(a.i, 1);
    hand.push(g);
    s.last = { t: 'take', u: uid, g };
  } else if (a.type === 'camels') {
    const n = s.market.filter((c) => c === 'K').length;
    if (!n) fail('No camels in the market.');
    s.market = s.market.filter((c) => c !== 'K');
    s.herds[uid] += n;
    s.last = { t: 'camels', u: uid, n };
  } else if (a.type === 'swap') {
    const take = [...new Set(a.take || [])].sort((x, y) => y - x);
    const give = a.give || [];
    const camels = Number(a.camels || 0);
    if (take.length < 2) fail('Swap at least 2 cards.');
    if (give.length + camels !== take.length) fail('Give as many cards as you take.');
    const took = take.map((i) => s.market[i]);
    if (took.some((g) => !g || g === 'K')) fail('You can’t take camels in a swap.');
    if (camels > s.herds[uid]) fail('Not enough camels.');
    const h2 = hand.slice();
    for (const g of give) { const i = h2.indexOf(g); if (i < 0) fail('You don’t have those cards.'); h2.splice(i, 1); }
    if (give.some((g) => took.includes(g))) fail('You can’t swap a good for the same good.');
    if (h2.length + took.length > 7) fail('That would put more than 7 cards in your hand.');
    for (const i of take) s.market.splice(i, 1);
    s.market.push(...give, ...Array(camels).fill('K'));
    s.hands[uid] = [...h2, ...took];
    s.herds[uid] -= camels;
    s.last = { t: 'swap', u: uid, took, gave: [...give, ...Array(camels).fill('K')] };
  } else if (a.type === 'sell') {
    const g = a.good, n = Number(a.n);
    if (!TRADE.includes(g)) fail('Pick a good to sell.');
    const have = hand.filter((c) => c === g).length;
    if (!(n >= 1 && n <= have)) fail('You don’t have that many.');
    if (GOODS[g].precious && n < 2) fail(`${GOODS[g].name} sell in twos or more.`);
    let k = n;
    s.hands[uid] = hand.filter((c) => c !== g || k-- <= 0);
    const got = [];
    for (let i = 0; i < n && s.tokens[g].length; i++) got.push({ t: g, v: s.tokens[g].shift() });
    const bk = n >= 5 ? 5 : n >= 3 ? n : 0;
    if (bk && s.bonus[bk].length) got.push({ t: 'B' + bk, v: s.bonus[bk].shift(), b: true });
    s.earned[uid].push(...got);
    s.last = { t: 'sell', u: uid, g, n, got };
  } else fail('Unknown action');
  refill(s);
  s.ev++;
  if (roundOver(s)) finishRound(s);
  else s.turn = 1 - me;
  return s;
}

export function result(s) {
  if (s.phase !== 'over') return null;
  const w = s.players.find((u) => s.seals[u] >= s.need);
  return { winners: [w], sub: s.need > 1 ? `${s.seals[w]} seals of excellence` : 'Richest trader in Jaipur', scores: s.seals, emoji: '🐪', delay: 2400 };
}
export const toAct = (s) => (s.phase === 'play' ? [s.players[s.turn]] : []);

// ── art ──
const ICONS = {
  D: '<path d="M30 52 50 30h60l20 22-50 58z" fill="#fff" opacity=".9"/><path d="M30 52h100M50 30l12 22 18-22 18 22 12-22M62 52l18 58 18-58" stroke="#c92a2a" stroke-width="3" fill="none"/>',
  G: '<path d="M30 92l14-26h52l14 26z" fill="#ffe066" stroke="#8a5a00" stroke-width="3"/><path d="M50 66l12-22h40l12 22z" fill="#ffd43b" stroke="#8a5a00" stroke-width="3"/><path d="M40 70h20M62 48h18" stroke="#fff" stroke-width="3" opacity=".8"/>',
  S: '<ellipse cx="80" cy="84" rx="44" ry="14" fill="#dee2e6" stroke="#495057" stroke-width="3"/><path d="M36 84V64h88v20" fill="#e9ecef" stroke="#495057" stroke-width="3"/><ellipse cx="80" cy="64" rx="44" ry="14" fill="#f8f9fa" stroke="#495057" stroke-width="3"/><path d="M58 60l30 0" stroke="#fff" stroke-width="4"/>',
  C: '<path d="M30 40c20 10 30-6 50 4s30-6 50 4v46c-20-10-30 6-50-4s-30 6-50-4z" fill="#e599f7" stroke="#5f1f70" stroke-width="3"/><path d="M30 60c20 10 30-6 50 4s30-6 50 4" stroke="#862e9c" stroke-width="3" fill="none"/>',
  P: '<path d="M38 100c0-26 18-40 42-40s42 14 42 40z" fill="#8ce99a" stroke="#1b5e28" stroke-width="3"/><path d="M54 60c4-14 14-22 26-22s22 8 26 22" fill="#f08c00" stroke="#1b5e28" stroke-width="3"/><circle cx="66" cy="50" r="3" fill="#c92a2a"/><circle cx="90" cy="46" r="3" fill="#c92a2a"/><circle cx="80" cy="54" r="3" fill="#c92a2a"/>',
  L: '<path d="M40 36q14 6 20-4 10 8 20 0 10 8 20 0 6 10 20 4-6 22 0 34-6 14 0 28-14-6-20 4-10-8-20 0-10-8-20 0-6-10-20-4 6-14 0-28 6-12 0-34z" fill="#d4a373" stroke="#4e3016" stroke-width="3"/><path d="M58 60h44M58 76h44" stroke="#8b5a2b" stroke-width="3" stroke-dasharray="5 4"/>',
  K: '<path d="M30 100V78q0-10 10-14l8-14q6-10 14 0l4 8q8-16 20-16t18 16l6-10q6-8 12 2v14q-6 4-10 2v34h-8V84q-10 6-20 6v10h-8V88q-12-2-18-8v20h-8V80q-6 6-6 20z" fill="#b08968" stroke="#5c3d21" stroke-width="3"/><circle cx="117" cy="50" r="2.5" fill="#222"/>',
};
function goodSVG(k) {
  const g = GOODS[k];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 224"><defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${g.col}"/><stop offset="1" stop-color="${g.dark}"/></linearGradient>
<pattern id="pt" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M8 0l8 8-8 8-8-8z" fill="rgba(255,255,255,.08)"/></pattern></defs>
<rect x="2" y="2" width="156" height="220" rx="14" fill="#fff8ec" stroke="#d8c7a8" stroke-width="3"/>
<rect x="10" y="10" width="140" height="204" rx="10" fill="url(#bg)"/><rect x="10" y="10" width="140" height="204" rx="10" fill="url(#pt)"/>
<path d="M10 150q70-30 140 0v54q0 10-10 10H20q-10 0-10-10z" fill="rgba(0,0,0,.18)"/>
<g transform="translate(0 30)">${ICONS[k]}</g>
<rect x="18" y="176" width="124" height="28" rx="14" fill="rgba(255,255,255,.88)"/>
<text x="80" y="196" text-anchor="middle" font-family="Fredoka,Arial" font-weight="700" font-size="17" fill="${g.dark}">${g.name.toUpperCase()}</text></svg>`;
}
const goodURL = (k) => svgURL('jp:' + k, () => goodSVG(k));
const backURL = () => svgURL('jp:back', () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 224"><rect x="2" y="2" width="156" height="220" rx="14" fill="#fff8ec" stroke="#d8c7a8" stroke-width="3"/><rect x="10" y="10" width="140" height="204" rx="10" fill="#c2255c"/><path d="M80 40l30 30-30 30-30-30zM80 120l30 30-30 30-30-30z" fill="none" stroke="#ffd43b" stroke-width="4"/><circle cx="80" cy="112" r="16" fill="#ffd43b"/></svg>`);

injectCSS('jaipur', `
.jp { height: 100%; display: flex; flex-direction: column; gap: 6px; padding: 8px; max-width: 760px; margin: 0 auto; overflow: auto; }
.jp-player { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 16px; background: var(--bg2); flex-wrap: wrap; }
.jp-player.turn { box-shadow: 0 0 0 3px #ffd43b; }
.jp-player b { font: 600 15px var(--head); }
.jp-stat { display: inline-flex; align-items: center; gap: 4px; font-weight: 800; font-size: 14px; background: var(--card); border-radius: 99px; padding: 2px 9px; }
.jp-board { background: linear-gradient(160deg, #f7e1b5, #e4b97a); border-radius: 22px; padding: 10px; box-shadow: inset 0 0 0 4px #c48a43, var(--shadow); display: flex; flex-direction: column; gap: 10px; }
[data-theme="dark"] .jp-board { background: linear-gradient(160deg, #6b4a26, #4a3018); }
.jp-tokens { display: grid; grid-template-columns: repeat(9, 1fr); gap: 4px; align-items: end; }
.tok { position: relative; display: flex; flex-direction: column; align-items: center; }
.coin { width: 38px; height: 38px; border-radius: 50%; display: grid; place-items: center; font: 700 16px var(--head); color: #fff; background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--tc) 55%, #fff), var(--tc) 70%); box-shadow: 0 3px 0 rgba(0,0,0,.3), inset 0 0 0 3px rgba(255,255,255,.35); text-shadow: 0 1px 1px rgba(0,0,0,.5); }
.coin.empty { opacity: .25; }
.coin.bonus { background: radial-gradient(circle at 35% 30%, #ffe8a3, #b7791f 70%); }
.tok small { font: 700 10px var(--body); color: #5c3d21; margin-top: 2px; }
[data-theme="dark"] .tok small { color: #f3d9b1; }
.stackfx { box-shadow: 0 3px 0 rgba(0,0,0,.3), 0 6px 0 rgba(0,0,0,.18), 0 9px 0 rgba(0,0,0,.1); }
.jp-market { display: flex; gap: 6px; justify-content: center; align-items: center; }
.gcard { width: var(--gw, 62px); aspect-ratio: 160/224; border: 0; padding: 0; background: none; border-radius: 9px; box-shadow: 0 2px 6px rgba(0,0,0,.3); transition: transform .12s; flex: none; position: relative; }
.gcard img { width: 100%; height: 100%; display: block; }
.gcard.sel { transform: translateY(-12px); box-shadow: 0 0 0 3px #3a86ff, 0 8px 14px rgba(0,0,0,.35); }
.jp-deck { position: relative; }
.jp-deck .n { position: absolute; bottom: -8px; left: 50%; transform: translateX(-50%); background: #222; color: #fff; font: 700 11px var(--head); border-radius: 99px; padding: 1px 7px; }
.jp-hand { display: flex; gap: 4px; justify-content: center; flex-wrap: wrap; min-height: 96px; align-items: flex-end; }
.jp-herd { display: flex; align-items: center; gap: 6px; }
.jp-acts { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
.seal { font-size: 18px; }
.mini-backs { display: flex; } .mini-backs img { width: 20px; margin-right: -9px; border-radius: 3px; box-shadow: 0 1px 2px rgba(0,0,0,.3); }
`);

export function view() {
  const stage = new Stage();
  let root, ctx, prev = null, selM = [], selH = [], camels = 0;
  const nm = (u) => (u === ctx.me ? 'You' : ctx.name(u));
  const gcard = (k, { sel, click, cls = '' } = {}) => h(click ? 'button' : 'div', { class: 'gcard ' + cls + (sel ? ' sel' : ''), onclick: click }, h('img', { src: goodURL(k), alt: GOODS[k].name, draggable: 'false' }));

  function draw(s) {
    const me = ctx.me;
    const opp = s.players.find((u) => u !== me) || s.players[1];
    const mine = ctx.playing ? me : s.players[0];
    const myTurn = ctx.playing && s.phase === 'play' && s.players[s.turn] === me;
    const seals = (u) => h('span', { class: 'seal' }, '🏅'.repeat(s.seals[u]) || '');
    const total = (u) => s.earned[u].reduce((t, x) => t + x.v, 0);
    const pbar = (u, own) => h('div', { class: 'jp-player' + (s.phase === 'play' && s.players[s.turn] === u ? ' turn' : ''), 'data-uid': u },
      avatarEl(ctx.av(u), { size: 34 }), h('b', null, nm(u)), seals(u),
      h('span', { class: 'jp-stat' }, own ? `₹ ${total(u)}` : `🪙 ${s.earned[u].length} tokens`),
      h('span', { class: 'jp-stat' }, `🐪 ${s.herds[u]}`),
      own ? null : h('span', { class: 'jp-stat' }, h('span', { class: 'mini-backs' }, s.hands[u].map(() => h('img', { src: backURL() }))), ` ${s.hands[u].length}`));
    const gw = Math.min(78, (Math.min(innerWidth, 760) - 90) / 6);
    const tokens = h('div', { class: 'jp-tokens' },
      TRADE.split('').map((k) => h('div', { class: 'tok', 'data-tok': k }, h('div', { class: 'coin stackfx' + (s.tokens[k].length ? '' : ' empty'), style: { '--tc': GOODS[k].col } }, s.tokens[k][0] ?? '–'), h('small', null, `${GOODS[k].name.slice(0, 5)} ×${s.tokens[k].length}`))),
      ['3', '4', '5'].map((b) => h('div', { class: 'tok' }, h('div', { class: 'coin bonus stackfx' + (s.bonus[b].length ? '' : ' empty') }, '?'), h('small', null, `${b}+ ×${s.bonus[b].length}`))));
    const market = h('div', { class: 'jp-market', style: { '--gw': gw + 'px' } },
      h('div', { class: 'jp-deck' }, h('div', { class: 'gcard' }, h('img', { src: backURL() })), h('span', { class: 'n' }, s.deck.length)),
      s.market.map((k, i) => gcard(k, { sel: selM.includes(i), click: myTurn && k !== 'K' ? () => { selM = selM.includes(i) ? selM.filter((x) => x !== i) : [...selM, i]; sfx.play('flip'); draw(s); } : null, cls: 'mk' })));
    const hand = s.hands[mine] || [];
    const order = 'DGSCPL';
    const sorted = hand.map((k, i) => ({ k, i })).sort((a, b) => order.indexOf(a.k) - order.indexOf(b.k));
    const handEl = h('div', { class: 'jp-hand', style: { '--gw': Math.min(70, gw) + 'px' } }, ctx.playing ? sorted.map(({ k, i }) => gcard(k, { sel: selH.includes(i), click: myTurn ? () => { selH = selH.includes(i) ? selH.filter((x) => x !== i) : [...selH, i]; sfx.play('flip'); draw(s); } : null })) : null);
    const herd = s.herds[mine];
    if (camels > herd) camels = herd;
    const herdEl = ctx.playing ? h('div', { class: 'jp-herd' }, h('div', { class: 'gcard', style: { '--gw': '44px' } }, h('img', { src: goodURL('K') })), h('b', null, `× ${herd}`),
      myTurn && selM.length >= 2 && herd ? h('span', { class: 'row gap' }, h('button', { class: 'btn tiny ghost', onclick: () => { camels = Math.max(0, camels - 1); draw(s); } }, '−'), `give ${camels} 🐪`, h('button', { class: 'btn tiny ghost', onclick: () => { camels = Math.min(herd, camels + 1); draw(s); } }, '+')) : null) : null;
    // actions
    const acts = [];
    if (myTurn) {
      const mCamels = s.market.filter((k) => k === 'K').length;
      const giveCards = selH.map((i) => hand[i]);
      const sameType = giveCards.length && giveCards.every((k) => k === giveCards[0]);
      if (selM.length === 1 && !selH.length && !camels) acts.push(h('button', { class: 'btn green', onclick: () => go({ type: 'take', i: selM[0] }) }, `Take ${GOODS[s.market[selM[0]]].name}`));
      if (selM.length >= 2) acts.push(h('button', { class: 'btn blue', disabled: giveCards.length + camels !== selM.length, onclick: () => go({ type: 'swap', take: selM, give: giveCards, camels }) }, `Swap ${selM.length} (give ${giveCards.length + camels}/${selM.length})`));
      if (!selM.length && sameType) acts.push(h('button', { class: 'btn yellow', onclick: () => go({ type: 'sell', good: giveCards[0], n: giveCards.length }) }, `Sell ${giveCards.length} ${GOODS[giveCards[0]].name}`));
      if (mCamels && !selM.length && !selH.length) acts.push(h('button', { class: 'btn ghost', onclick: () => go({ type: 'camels' }) }, `Take all camels (${mCamels})`));
      if (!acts.length) acts.push(h('div', { class: 'hint turn-hint' }, 'Tap market cards to take or swap, or your cards to sell'));
    } else if (s.phase === 'play') acts.push(h('div', { class: 'hint' }, `${nm(s.players[s.turn])} is trading…`));
    if (s.phase === 'roundEnd') {
      const r = s.roundResult;
      acts.push(h('div', { class: 'hint' }, `Round ${s.round}: ${nm(r.winner)} win${r.winner === me ? '' : 's'} (${s.players.map((u) => `${nm(u)} ₹${r.score[u]}`).join(' · ')}${r.camel ? ` · camel bonus to ${nm(r.camel)}` : ''})`));
      acts.push(h('button', { class: 'btn green', onclick: () => ctx.move({ type: 'next' }, { quiet: true }) }, 'Next round →'));
    }
    root.replaceChildren(h('div', { class: 'jp' }, pbar(opp, false), h('div', { class: 'jp-board' }, tokens, market), handEl, h('div', { class: 'row gap', style: { justifyContent: 'space-between', flexWrap: 'wrap' } }, ctx.playing ? pbar(mine, true) : null, herdEl), h('div', { class: 'jp-acts' }, acts)));
  }
  function go(a) { selM = []; selH = []; camels = 0; sfx.play('card'); ctx.move(a); }

  async function update(s, skip) {
    const p = prev;
    prev = s;
    if (skip || !p || s.ev === p.ev && s.deal === p.deal) { draw(s); return; }
    if (s.deal !== p.deal) { selM = []; selH = []; draw(s); sfx.play('deal'); banner(`Round ${s.round}`, 'gold', 900); return; }
    draw(s);
    const L = s.last || {};
    if (L.t === 'sell') {
      sfx.play('coin');
      const coin = root.querySelector(`.tok[data-tok="${L.g}"] .coin`);
      const tgt = root.querySelector(`.jp-player[data-uid="${L.u}"]`);
      if (coin && tgt) L.got.forEach((t, i) => { const c = h('div', { class: 'coin' + (t.b ? ' bonus' : ''), style: { '--tc': GOODS[L.g].col } }, t.v); fly(c, rectOf(coin), rectOf(tgt).width ? { left: rectOf(tgt).left + 40, top: rectOf(tgt).top, width: 38, height: 38 } : rectOf(coin), { duration: 520, delay: i * 90 }); });
      if (L.got.some((t) => t.b)) banner(`Bonus token! 🎁`, 'gold', 900);
    } else if (L.t === 'camels') { banner(`${nm(L.u)} took ${L.n} camel${L.n > 1 ? 's' : ''} 🐪`, 'gold', 900); }
    else sfx.play('card');
    if (s.roundResult && (s.phase === 'roundEnd' || s.phase === 'over') && !p.roundResult?.score) {
      await wait(600);
      banner(`${nm(s.roundResult.winner)} win${s.roundResult.winner === ctx.me ? '' : 's'} the round 🏅`, 'gold', 1500);
    }
  }

  return {
    render(r, s, c) { if (root !== r) { prev = null; stage.reset(); } root = r; ctx = c; stage.run((skip) => update(s, skip)); },
    destroy() { stage.reset(); },
  };
}
