// Printed playing cards drawn as SVG: real pip layouts, court cards, jokers and backs.
import { h, svgURL } from './ui.js';
import { rk, st, base, isJoker, rankLabel } from './util.js';

const RED = '#d0252f', BLACK = '#17181c';
const col = (s) => (s === 'H' || s === 'D' ? RED : BLACK);
const SHAPE = {
  H: '<path d="M50 92C50 92 6 62 6 32 6 16 18 6 31 6c9 0 16 6 19 14 3-8 10-14 19-14 13 0 25 10 25 26 0 30-44 60-44 60z"/>',
  D: '<path d="M50 3C59 21 74 38 91 50 74 62 59 79 50 97 41 79 26 62 9 50 26 38 41 21 50 3z"/>',
  S: '<path d="M50 5S94 37 94 63c0 14-10 23-22 23-9 0-16-5-19-11 1 11 5 17 13 21H34c8-4 12-10 13-21-3 6-10 11-19 11C16 86 6 77 6 63 6 37 50 5 50 5z"/>',
  C: '<circle cx="50" cy="27" r="20"/><circle cx="27" cy="58" r="20"/><circle cx="73" cy="58" r="20"/><path d="M50 36 41 64h18z"/><path d="M46 58c0 18-4 29-14 38h36C58 87 54 76 54 58z"/>',
};

export function pip(s, cx, cy, size, flip = false, fill = col(s)) {
  const k = size / 100;
  const tr = flip ? `translate(${cx} ${cy}) rotate(180) translate(${-size / 2} ${-size / 2}) scale(${k})`
    : `translate(${cx - size / 2} ${cy - size / 2}) scale(${k})`;
  return `<g transform="${tr}" fill="${fill}">${SHAPE[s]}</g>`;
}
export function suitSVG(s, size = 18) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}"><g fill="${col(s)}">${SHAPE[s]}</g></svg>`;
}

const L = 80, C = 125, R = 170;
const Y4 = [74, 142, 208, 276], Y3 = [74, 175, 276];
const LAYOUT = {
  2: [[C, 74], [C, 276, 1]],
  3: [[C, 74], [C, 175], [C, 276, 1]],
  4: [[L, 74], [R, 74], [L, 276, 1], [R, 276, 1]],
  5: [[L, 74], [R, 74], [C, 175], [L, 276, 1], [R, 276, 1]],
  6: [[L, Y3[0]], [R, Y3[0]], [L, Y3[1]], [R, Y3[1]], [L, Y3[2], 1], [R, Y3[2], 1]],
  7: [[L, Y3[0]], [R, Y3[0]], [C, 124], [L, Y3[1]], [R, Y3[1]], [L, Y3[2], 1], [R, Y3[2], 1]],
  8: [[L, Y3[0]], [R, Y3[0]], [C, 124], [L, Y3[1]], [R, Y3[1]], [C, 226, 1], [L, Y3[2], 1], [R, Y3[2], 1]],
  9: [[L, Y4[0]], [R, Y4[0]], [L, Y4[1]], [R, Y4[1]], [C, 175], [L, Y4[2], 1], [R, Y4[2], 1], [L, Y4[3], 1], [R, Y4[3], 1]],
  10: [[L, Y4[0]], [R, Y4[0]], [C, 108], [L, Y4[1]], [R, Y4[1]], [L, Y4[2], 1], [R, Y4[2], 1], [C, 242, 1], [L, Y4[3], 1], [R, Y4[3], 1]],
};

const FRAME = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 350">
<defs><linearGradient id="pp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffefa"/><stop offset="1" stop-color="#f3f0e8"/></linearGradient></defs>
<rect x="2" y="2" width="246" height="346" rx="18" fill="url(#pp)" stroke="#c9c4b8" stroke-width="3"/>${inner}</svg>`;

function corner(r, s) {
  const lab = rankLabel(r);
  const fs = lab.length > 1 ? 38 : 44;
  const one = `<text x="27" y="50" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="${fs}" letter-spacing="${lab.length > 1 ? -4 : 0}" fill="${col(s)}">${lab}</text>${pip(s, 27, 76, 28)}`;
  return one + `<g transform="rotate(180 125 175)">${one}</g>`;
}

const PAL = {
  H: { robe: '#c8202f', trim: '#f4b81f', acc: '#1f3f99', hair: '#f2c14e' },
  D: { robe: '#f4b81f', trim: '#c8202f', acc: '#1f3f99', hair: '#7b4a24' },
  S: { robe: '#1f3f99', trim: '#f4b81f', acc: '#c8202f', hair: '#2b2b2b' },
  C: { robe: '#22262f', trim: '#c8202f', acc: '#f4b81f', hair: '#a0522d' },
};

function court(r, s) {
  const p = PAL[s], SK = '#f7d6b3', LN = '#4a3320';
  let item = '', hair = '', hat = '', extra = '';
  if (r === 'K') {
    item = `<rect x="167" y="46" width="8" height="118" fill="#dfe3ea" stroke="#77808f" stroke-width="2"/><rect x="157" y="148" width="28" height="7" rx="2" fill="${p.trim}" stroke="${LN}" stroke-width="1.5"/>`;
    hair = `<path d="M104 96c0 26 8 40 21 42 13-2 21-16 21-42-4 14-10 20-21 20s-17-6-21-20z" fill="#ece7df" stroke="${LN}" stroke-width="1.5"/><path d="M113 109q12-6 24 0" stroke="${LN}" stroke-width="2.5" fill="none"/>`;
    hat = `<path d="M102 84V62l10 9 7-15 6 12 6-12 7 15 10-9v22z" fill="#f4b81f" stroke="#8a6a10" stroke-width="2"/><rect x="101" y="79" width="48" height="8" rx="2" fill="${p.acc}" stroke="#8a6a10" stroke-width="1.5"/><circle cx="125" cy="72" r="3.5" fill="${p.robe === '#f4b81f' ? '#c8202f' : p.robe}"/>`;
    extra = `<path d="M100 126q25 26 50 0l-3 9q-22 22-44 0z" fill="#fff" stroke="${LN}" stroke-width="1.5"/><g fill="#222"><circle cx="112" cy="132" r="1.6"/><circle cx="125" cy="140" r="1.6"/><circle cx="138" cy="132" r="1.6"/></g>`;
  } else if (r === 'Q') {
    item = `<path d="M86 172c-2-22 2-40-4-58" stroke="#2f7d32" stroke-width="3.5" fill="none"/><path d="M84 140q-12-6-14 4 10 2 14-4z" fill="#3b9a3f"/>${[0, 72, 144, 216, 288].map((a) => `<circle cx="${82 + 7 * Math.cos(a * Math.PI / 180)}" cy="${108 + 7 * Math.sin(a * Math.PI / 180)}" r="6" fill="${p.robe === '#f4b81f' ? '#c8202f' : p.robe}" stroke="${LN}" stroke-width="1"/>`).join('')}<circle cx="82" cy="108" r="4" fill="#f4b81f"/>`;
    hair = `<path d="M104 92c-4 22-2 36-10 44 10 2 18-6 20-14l-2-24zM146 92c4 22 2 36 10 44-10 2-18-6-20-14l2-24z" fill="${p.hair}" stroke="${LN}" stroke-width="1.5"/><path d="M105 92q2-16 20-17 18 1 20 17-10-8-20-8t-20 8z" fill="${p.hair}" stroke="${LN}" stroke-width="1.5"/>`;
    hat = `<path d="M108 82q1-11 6-15 4 7 11-4 7 11 11 4 5 4 6 15z" fill="#f4b81f" stroke="#8a6a10" stroke-width="2"/><g fill="#fff" stroke="#8a6a10" stroke-width="1"><circle cx="114" cy="66" r="2.6"/><circle cx="125" cy="62" r="3"/><circle cx="136" cy="66" r="2.6"/></g>`;
    extra = `<path d="M100 126q25 22 50 0" stroke="${p.trim}" stroke-width="6" fill="none"/><circle cx="125" cy="140" r="4" fill="${p.acc}" stroke="${LN}"/>`;
  } else {
    item = `<path d="M82 50v122" stroke="#8b5a2b" stroke-width="5"/><path d="M82 52l-14 6 2 18 12-4zM82 52l12 8-4 14-8-2z" fill="#dfe3ea" stroke="#77808f" stroke-width="1.5"/>`;
    hair = `<path d="M104 92q-2 16 4 24l4-14zM146 92q2 16-4 24l-4-14z" fill="${p.hair}" stroke="${LN}" stroke-width="1.5"/>`;
    hat = `<path d="M100 88q-2-22 25-24 28 2 26 20-10-7-26-7-14 0-25 11z" fill="${p.acc}" stroke="${LN}" stroke-width="2"/><path d="M146 76q14-20 26-30-6 18-22 34z" fill="${p.trim}" stroke="${LN}" stroke-width="1.5"/><rect x="102" y="82" width="46" height="6" rx="3" fill="${p.trim}"/>`;
    extra = `<path d="M106 126h38l-6 10h-26z" fill="${p.trim}" stroke="${LN}" stroke-width="1.5"/>`;
  }
  const face = `<circle cx="118" cy="97" r="1.9" fill="#222"/><circle cx="132" cy="97" r="1.9" fill="#222"/>
<path d="M114 91q4-2 8 0M128 91q4-2 8 0" stroke="${LN}" stroke-width="1.4" fill="none"/>
<path d="M125 99l-2.5 7h5" stroke="${LN}" stroke-width="1.3" fill="none"/>
<path d="M119 111q6 ${r === 'Q' ? 4 : 3} 12 0" stroke="${r === 'Q' ? '#c8202f' : LN}" stroke-width="${r === 'Q' ? 2.4 : 1.5}" fill="none"/>`;
  const top = `${item}
<path d="M54 175v-24q12-24 46-27h50q34 3 46 27v24z" fill="${p.robe}" stroke="${LN}" stroke-width="2"/>
<path d="M118 124h14v51h-14z" fill="${p.trim}" opacity=".9"/>
<path d="M60 166l10-7 10 7 10-7 10 7 10-7 10 7 10-7 10 7 10-7 10 7 10-7 10 7 10-7" stroke="${p.trim}" stroke-width="3" fill="none"/>
<path d="M70 150q10-8 20-6M160 144q10-2 20 6" stroke="${p.acc}" stroke-width="4" fill="none" stroke-linecap="round"/>
<rect x="117" y="112" width="16" height="15" fill="${SK}"/>
<circle cx="125" cy="99" r="21" fill="${SK}" stroke="${LN}" stroke-width="1.8"/>${hair}${face}${hat}${extra}
${pip(s, 64, 60, 22)}`;
  return `<defs><clipPath id="fr"><rect x="46" y="40" width="158" height="270" rx="6"/></clipPath></defs>
<rect x="46" y="40" width="158" height="270" rx="6" fill="#fff"/>
<g clip-path="url(#fr)"><g transform="translate(125 175) scale(1.13) translate(-125 -175)">${top}</g><g transform="rotate(180 125 175) translate(125 175) scale(1.13) translate(-125 -175)">${top}</g></g>
<line x1="46" y1="175" x2="204" y2="175" stroke="${LN}" stroke-width="1.5"/>
<rect x="46" y="40" width="158" height="270" rx="6" fill="none" stroke="${p.trim === '#f4b81f' ? '#b8901a' : p.trim}" stroke-width="3"/>`;
}

function joker(n) {
  const c1 = n % 2 ? '#c8202f' : '#1f3f99', c2 = '#f4b81f', c3 = n % 2 ? '#1f3f99' : '#2f9e44';
  const letters = (x, y) => 'JOKER'.split('').map((ch, i) => `<text x="${x}" y="${y + i * 27}" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="24" fill="${c1}">${ch}</text>`).join('');
  return `${letters(27, 44)}<g transform="rotate(180 125 175)">${letters(27, 44)}</g>
<path d="M125 228l-46 56h92z" fill="${c3}" stroke="#333" stroke-width="2"/>
<path d="M88 236l37 20 37-20-6 14-31 14-31-14z" fill="${c2}" stroke="#333" stroke-width="2"/>
<circle cx="125" cy="192" r="34" fill="#f7d6b3" stroke="#333" stroke-width="2"/>
<path d="M92 170q-10-40-34-46 22-6 44 18zM125 160q-4-44 4-62 14 24 4 62zM158 170q10-40 34-46-22-6-44 18z" fill="${c1}" stroke="#333" stroke-width="2"/>
<path d="M92 170q33-22 66 0" fill="${c2}" stroke="#333" stroke-width="2"/>
<circle cx="58" cy="124" r="7" fill="${c2}" stroke="#333" stroke-width="1.5"/><circle cx="129" cy="96" r="7" fill="${c2}" stroke="#333" stroke-width="1.5"/><circle cx="192" cy="124" r="7" fill="${c2}" stroke="#333" stroke-width="1.5"/>
<circle cx="113" cy="188" r="3.5" fill="#222"/><circle cx="137" cy="188" r="3.5" fill="#222"/>
<circle cx="102" cy="202" r="6" fill="#f08080" opacity=".7"/><circle cx="148" cy="202" r="6" fill="#f08080" opacity=".7"/>
<path d="M108 204q17 18 34 0" stroke="#222" stroke-width="3" fill="#fff"/>
<path d="M125 194l-3 6h6z" fill="${c1}"/>`;
}

export function faceSVG(code) {
  const b = base(code);
  if (isJoker(b)) return FRAME(joker(Number(code.split('.')[1] || 1)));
  const r = rk(b), s = st(b);
  let inner = corner(r, s);
  if (r === 'A') {
    inner += s === 'S'
      ? `${pip(s, 125, 175, 128)}<circle cx="125" cy="172" r="16" fill="none" stroke="#fff" stroke-width="3"/>`
      : pip(s, 125, 175, 92);
  } else if ('JQK'.includes(r)) inner += court(r, s);
  else inner += LAYOUT[r === 'T' ? 10 : Number(r)].map(([x, y, f]) => pip(s, x, y, 50, !!f)).join('');
  return FRAME(inner);
}

export function backSVG(color = 'red') {
  const [a, b, c] = color === 'blue' ? ['#1d3f8f', '#3a5fc0', '#0f2a66'] : ['#b3202d', '#d6404e', '#7f121d'];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 350">
<defs><pattern id="lt" width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
<rect width="22" height="22" fill="${a}"/><path d="M0 11h22M11 0v22" stroke="${b}" stroke-width="3"/><circle cx="11" cy="11" r="3" fill="#f6e3b0"/></pattern></defs>
<rect x="2" y="2" width="246" height="346" rx="18" fill="#fffdf7" stroke="#c9c4b8" stroke-width="3"/>
<rect x="14" y="14" width="222" height="322" rx="11" fill="url(#lt)"/>
<rect x="24" y="24" width="202" height="302" rx="8" fill="none" stroke="#f6e3b0" stroke-width="3"/>
<ellipse cx="125" cy="175" rx="50" ry="62" fill="${c}" stroke="#f6e3b0" stroke-width="5"/>
<g transform="translate(125 175)" fill="#f6e3b0">${[0, 90, 180, 270].map((r, i) => `<g transform="rotate(${r}) translate(0 -30) scale(.22) translate(-50 -50)">${SHAPE['SHCD'[i]]}</g>`).join('')}<circle r="9"/></g></svg>`;
}

export const faceURL = (code) => svgURL('pc:' + base(code) + (isJoker(code) ? code : ''), () => faceSVG(code));
export const backURL = (color = 'red') => svgURL('pb:' + color, () => backSVG(color));

// <div class="pcard"><img></div> — a printed card. opts: {sel, dim, click, cls, title}
export function cardEl(code, { sel, dim, click, cls = '', title, data } = {}) {
  const el = h(click ? 'button' : 'div', {
    class: `pcard ${sel ? 'sel' : ''} ${dim ? 'dim' : ''} ${cls}`, title, type: click ? 'button' : null,
    'data-c': code, onclick: click ? () => click(code) : null, ...(data || {}),
  }, h('img', { src: faceURL(code), alt: title || code, draggable: 'false' }));
  return el;
}
export function backEl(cls = '', color = 'red') {
  return h('div', { class: 'pcard back ' + cls }, h('img', { src: backURL(color), alt: '', draggable: 'false' }));
}

// Fanned card backs for an opponent's hand.
export function fanBacks(n, { max = 13, color = 'red', cls = '' } = {}) {
  const shown = Math.min(n, max);
  const spread = Math.min(70, 8 + shown * 5);
  const fan = h('div', { class: 'fan ' + cls, 'data-n': n });
  for (let i = 0; i < shown; i++) {
    const t = shown === 1 ? 0 : i / (shown - 1) - 0.5;
    const c = backEl('', color);
    c.style.transform = `translateX(${t * spread * 0.9}px) rotate(${t * spread * 0.6}deg)`;
    fan.appendChild(c);
  }
  if (n > max || n >= 8) fan.appendChild(h('span', { class: 'fan-n' }, n));
  return fan;
}

// A fanned, overlapping hand that shrinks the overlap to fit its width.
export function handRow(cards, { render, maxWidth, cw = 64, minGap = 14 } = {}) {
  const row = h('div', { class: 'hand-row' });
  const n = cards.length;
  const W = maxWidth || Math.min(innerWidth - 24, 900);
  const step = n > 1 ? Math.max(minGap, Math.min(cw * 0.78, (W - cw) / (n - 1))) : 0;
  row.style.width = (n ? cw + step * (n - 1) : cw) + 'px';
  row.style.setProperty('--cw', cw + 'px');
  cards.forEach((c, i) => {
    const el = render(c, i);
    el.style.left = i * step + 'px';
    el.style.zIndex = i + 1;
    row.appendChild(el);
  });
  return row;
}
