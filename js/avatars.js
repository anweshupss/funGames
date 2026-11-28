// Profile pictures: an emoji on a coloured disc, or a small photo.
import { h } from './ui.js';

export const EMOJI = ['🦊', '🐼', '🐯', '🦁', '🐸', '🐵', '🦄', '🐙', '🐧', '🐨', '🐰', '🐶', '🐱', '🦉', '🐢', '🐳',
  '🦖', '🐝', '🦜', '🐻', '🐲', '👽', '🤖', '👻', '🤠', '😎', '🥷', '🧙', '🦸', '🧛', '🍕', '🌵'];
export const COLORS = ['#ff6b6b', '#ff922b', '#fcc419', '#51cf66', '#20c997', '#339af0', '#5c7cfa', '#9775fa', '#f06595', '#868e96'];

export function randomAvatar() {
  return { e: EMOJI[Math.floor(Math.random() * EMOJI.length)], c: COLORS[Math.floor(Math.random() * COLORS.length)] };
}

export function avatarEl(av, { size = 40, ring = '', title } = {}) {
  av = av || { e: '🙂', c: '#868e96' };
  const style = { width: size + 'px', height: size + 'px', fontSize: Math.round(size * 0.58) + 'px' };
  if (av.p) return h('span', { class: 'avatar photo ' + ring, style, title }, h('img', { src: av.p, alt: '' }));
  style.background = `radial-gradient(circle at 30% 25%, ${tint(av.c, 0.35)}, ${av.c} 70%)`;
  return h('span', { class: 'avatar ' + ring, style, title }, av.e || '🙂');
}

function tint(hex, t) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const m = (x) => Math.round(x + (255 - x) * t);
  return `rgb(${m(r)},${m(g)},${m(b)})`;
}

// Pick a photo, crop to a centred square, shrink to 112px JPEG (~5 KB).
export function pickPhoto() {
  return new Promise((res) => {
    const inp = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' } });
    document.body.appendChild(inp);
    inp.onchange = () => {
      const f = inp.files?.[0];
      inp.remove();
      if (!f) return res(null);
      const img = new Image();
      img.onload = () => {
        const S = 112, c = document.createElement('canvas');
        c.width = c.height = S;
        const k = Math.min(img.width, img.height);
        c.getContext('2d').drawImage(img, (img.width - k) / 2, (img.height - k) / 2, k, k, 0, 0, S, S);
        URL.revokeObjectURL(img.src);
        res(c.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = () => res(null);
      img.src = URL.createObjectURL(f);
    };
    inp.click();
  });
}
