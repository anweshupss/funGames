// Table effects: 3D dice, confetti, victory screen and synthesized sounds.
import { h, wait } from './ui.js';
import { avatarEl } from './avatars.js';

// ── Dice ──
const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
const FACE_ROT = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 5: [-90, 0], 2: [90, 0] };

export function dieEl(value = 1, color = 'white') {
  const cube = h('div', { class: 'die-cube' },
    [1, 2, 3, 4, 5, 6].map((f) => h('div', { class: 'face f' + f },
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => h('i', { class: PIPS[f].includes(i) ? 'pip' : '' })))));
  const el = h('div', { class: 'die ' + color }, cube);
  setDie(el, value);
  return el;
}

export function setDie(el, v) {
  const [x, y] = FACE_ROT[v] || [0, 0];
  const cube = el.firstChild;
  cube.getAnimations().forEach((a) => a.cancel());
  cube.style.transform = `rotateX(${x}deg) rotateY(${y}deg)`;
  el.dataset.v = v;
}

// Tumble a die and land on `v`. Same visual on every device; the value was decided by the game.
export async function rollDie(el, v, { duration = 1700, delay = 0 } = {}) {
  const cube = el.firstChild;
  const [x, y] = FACE_ROT[v];
  const sx = 360 * (2 + Math.floor(Math.random() * 2)), sy = 360 * (2 + Math.floor(Math.random() * 2));
  const tz = (Math.random() < 0.5 ? -1 : 1) * 360;
  const end = `rotateX(${x + sx}deg) rotateY(${y + sy}deg) rotateZ(${tz}deg)`;
  const a = cube.animate([
    { transform: `rotateX(${Math.random() * 360}deg) rotateY(${Math.random() * 360}deg) rotateZ(0deg)` },
    { transform: `rotateX(${x + sx * 0.6}deg) rotateY(${y + sy * 0.7}deg) rotateZ(${tz * 0.8}deg)`, offset: 0.55 },
    { transform: end },
  ], { duration, delay, easing: 'cubic-bezier(.15,.6,.25,1)', fill: 'forwards' });
  el.animate([
    { transform: 'translate(-40px,-70px) scale(1.25)', offset: 0 },
    { transform: 'translate(0,0) scale(1)', offset: 0.32 },
    { transform: 'translate(6px,-18px) scale(1.05)', offset: 0.46 },
    { transform: 'translate(10px,0) scale(1)', offset: 0.6 },
    { transform: 'translate(12px,-6px)', offset: 0.72 },
    { transform: 'translate(13px,0)', offset: 0.84 },
    { transform: 'translate(0,0)', offset: 1 },
  ], { duration, delay, easing: 'ease-out' });
  sfx.play('dice');
  await a.finished.catch(() => {});
  cube.style.transform = `rotateX(${x}deg) rotateY(${y}deg)`;
  a.cancel();
  el.dataset.v = v;
}

// ── Confetti ──
export function confetti(duration = 4200, target = document.body) {
  const c = h('canvas', { class: 'confetti' });
  target.appendChild(c);
  const ctx = c.getContext('2d');
  const dpr = Math.min(2, devicePixelRatio || 1);
  const W = (c.width = innerWidth * dpr), H = (c.height = innerHeight * dpr);
  const cols = ['#ff4d6d', '#ffbe0b', '#3a86ff', '#2bb673', '#8338ec', '#fb5607', '#ffffff'];
  const parts = Array.from({ length: 220 }, (_, i) => ({
    x: W * (i % 2 ? 0.15 : 0.85) + (Math.random() - 0.5) * W * 0.2, y: H * 0.65,
    vx: (Math.random() - 0.5) * 18 * dpr + (i % 2 ? 6 : -6) * dpr, vy: -(14 + Math.random() * 16) * dpr,
    w: (6 + Math.random() * 8) * dpr, hh: (4 + Math.random() * 6) * dpr, a: Math.random() * 6, va: (Math.random() - 0.5) * 0.4,
    col: cols[i % cols.length], shape: i % 4,
  }));
  const t0 = performance.now();
  return new Promise((res) => {
    const step = (t) => {
      const el = t - t0;
      ctx.clearRect(0, 0, W, H);
      for (const p of parts) {
        p.vy += 0.42 * dpr; p.vx *= 0.99; p.vy *= 0.992;
        p.x += p.vx; p.y += p.vy; p.a += p.va;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.col;
        ctx.globalAlpha = Math.max(0, 1 - Math.max(0, el - duration + 900) / 900);
        if (p.shape === 0) { ctx.beginPath(); ctx.arc(0, 0, p.hh / 1.4, 0, 7); ctx.fill(); }
        else ctx.fillRect(-p.w / 2, -p.hh / 2, p.w, p.hh * (p.shape === 3 ? 0.4 : 1));
        ctx.restore();
      }
      if (el < duration) requestAnimationFrame(step); else { c.remove(); res(); }
    };
    requestAnimationFrame(step);
  });
}

// ── Victory screen ──
// winners: [{name, av}], rows: [[label, value, highlight]]
export function celebrate({ title, sub, winners = [], rows = [], actions = [], mine = false, emoji = '🏆' }) {
  const wrap = h('div', { class: 'victory' + (mine ? ' mine' : '') },
    h('div', { class: 'rays' }),
    h('div', { class: 'victory-card' },
      h('div', { class: 'trophy' }, emoji),
      h('h2', null, title),
      winners.length ? h('div', { class: 'victory-avatars' }, winners.map((w) =>
        h('div', { class: 'vwin' }, avatarEl(w.av, { size: 64, ring: 'gold' }), h('b', null, w.name)))) : null,
      sub ? h('p', { class: 'vsub' }, sub) : null,
      rows.length ? h('div', { class: 'vrows' }, rows.map(([a, b, hl]) =>
        h('div', { class: 'vrow' + (hl ? ' hl' : '') }, h('span', null, a), h('b', null, b)))) : null,
      h('div', { class: 'vactions' }, actions.map((a) =>
        h('button', { class: 'btn ' + (a.kind || ''), onclick: () => { close(); a.onClick?.(); } }, a.label)))));
  const close = () => { wrap.classList.add('out'); setTimeout(() => wrap.remove(), 250); };
  document.body.appendChild(wrap);
  confetti(mine ? 5200 : 3600, wrap);
  sfx.play(mine ? 'win' : 'cheer');
  if (mine) navigator.vibrate?.([60, 60, 120]);
  return { close };
}

// Big floating text over the table ("BLUFF!", "COURT!", "Go Fish!").
export async function banner(text, cls = '', ms = 1300) {
  const b = h('div', { class: 'banner ' + cls }, text);
  document.body.appendChild(b);
  await wait(ms);
  b.classList.add('out');
  setTimeout(() => b.remove(), 300);
}

// Emoji that floats up from an element (chat reactions).
export function floatEmoji(text, fromEl) {
  const r = fromEl?.getBoundingClientRect?.() || { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 };
  const e = h('div', { class: 'float-emoji' }, text);
  e.style.left = r.left + r.width / 2 + 'px';
  e.style.top = r.top + r.height / 2 + 'px';
  document.body.appendChild(e);
  setTimeout(() => e.remove(), 2200);
}

// ── Sounds (synthesized, no files) ──
let AC = null;
let enabled = true;
function ac() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
  if (AC.state === 'suspended') AC.resume();
  return AC;
}
if (typeof addEventListener === 'function') addEventListener('pointerdown', () => ac(), { once: true });

function tone(f, dur, { type = 'sine', vol = 0.12, at = 0, slide } = {}) {
  const a = ac(); if (!a) return;
  const t = a.currentTime + at;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, { at = 0, vol = 0.18, freq = 2400, q = 0.8 } = {}) {
  const a = ac(); if (!a) return;
  const t = a.currentTime + at;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5);
  const src = a.createBufferSource(); src.buffer = buf;
  const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = a.createGain(); g.gain.value = vol;
  src.connect(f).connect(g).connect(a.destination);
  src.start(t);
}

// A wooden knock (chess pieces on a board): a short bright click plus a few quickly damped
// body resonances, like a boxwood piece landing on a wooden board.
function knock({ at = 0, vol = 0.4, pitch = 1 } = {}) {
  const a = ac(); if (!a) return;
  const t = a.currentTime + at;
  const out = a.createGain(); out.gain.value = vol; out.connect(a.destination);
  const len = Math.floor(a.sampleRate * 0.014);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
  const src = a.createBufferSource(); src.buffer = buf;
  const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400 * pitch; bp.Q.value = 1.1;
  src.connect(bp).connect(out); src.start(t);
  for (const [f, dec, g] of [[455, 0.075, 0.6], [1120, 0.05, 0.32], [2380, 0.028, 0.18], [150, 0.055, 0.4]]) {
    const o = a.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f * pitch, t);
    o.frequency.exponentialRampToValueAtTime(f * pitch * 0.97, t + dec);
    const gg = a.createGain();
    gg.gain.setValueAtTime(0.0001, t); gg.gain.exponentialRampToValueAtTime(g, t + 0.0025); gg.gain.exponentialRampToValueAtTime(0.0001, t + dec);
    o.connect(gg).connect(out); o.start(t); o.stop(t + dec + 0.03);
  }
}

export const sfx = {
  set on(v) { enabled = v; },
  get on() { return enabled; },
  play(name) {
    if (!enabled) return;
    try {
      switch (name) {
        case 'card': noise(0.07, { freq: 3200, vol: 0.22 }); break;
        case 'flip': noise(0.05, { freq: 4200, vol: 0.18 }); tone(900, 0.05, { vol: 0.03, at: 0.02 }); break;
        case 'deal': for (let i = 0; i < 6; i++) noise(0.05, { at: i * 0.07, freq: 2800 + Math.random() * 800, vol: 0.16 }); break;
        case 'dice':
          for (let i = 0; i < 9; i++) { const at = 0.05 + i * 0.09 + Math.random() * 0.05 + (i > 5 ? (i - 5) * 0.06 : 0); noise(0.03, { at, freq: 1500 + Math.random() * 1500, vol: 0.25 / (1 + i * 0.25), q: 3 }); tone(500 + Math.random() * 400, 0.03, { at, vol: 0.03, type: 'square' }); }
          break;
        case 'chip': tone(2200, 0.08, { vol: 0.05, type: 'triangle' }); tone(3100, 0.1, { vol: 0.04, at: 0.03, type: 'triangle' }); break;
        case 'coin': tone(1320, 0.08, { vol: 0.06, type: 'square' }); tone(1760, 0.18, { vol: 0.05, at: 0.07, type: 'square' }); break;
        case 'turn': tone(660, 0.12, { vol: 0.08 }); tone(990, 0.22, { vol: 0.08, at: 0.1 }); break;
        case 'pop': tone(420, 0.09, { vol: 0.08, slide: 840 }); break;
        case 'error': tone(180, 0.18, { vol: 0.08, type: 'sawtooth' }); break;
        case 'bad': tone(392, 0.16, { vol: 0.08, type: 'triangle' }); tone(311, 0.3, { vol: 0.08, at: 0.15, type: 'triangle' }); break;
        case 'cheer': [523, 659, 784].forEach((f, i) => tone(f, 0.25, { vol: 0.06, at: i * 0.1, type: 'triangle' })); break;
        case 'win':
          [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i === 5 ? 0.6 : 0.16, { vol: 0.09, at: i * 0.13, type: 'triangle' }));
          [262, 330, 392].forEach((f) => tone(f, 0.9, { vol: 0.04, at: 0.65, type: 'sine' }));
          break;
        case 'build': noise(0.06, { freq: 800, vol: 0.3, q: 2 }); tone(220, 0.08, { vol: 0.06, at: 0.02, type: 'square' }); break;
        case 'wood': knock({ vol: 0.45, pitch: 0.94 + Math.random() * 0.12 }); break;
        case 'woodtap': knock({ vol: 0.16, pitch: 1.3 }); break;
        case 'woodcap': knock({ vol: 0.3, pitch: 1.18 }); knock({ at: 0.075, vol: 0.5, pitch: 0.9 }); break;
        case 'woodcastle': knock({ vol: 0.42 }); knock({ at: 0.14, vol: 0.38, pitch: 1.1 }); break;
        case 'crumble':
          noise(0.55, { freq: 380, vol: 0.16, q: 0.5 });
          for (let i = 0; i < 12; i++) knock({ at: 0.02 + Math.pow(Math.random(), 1.6) * 0.6, vol: 0.06 + Math.random() * 0.14, pitch: 1.4 + Math.random() * 1.1 });
          break;
      }
    } catch { /* audio not available */ }
  },
};
