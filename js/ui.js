// DOM helpers, bottom sheets, toasts and small animation utilities.

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  setAttrs(el, attrs);
  append(el, kids);
  return el;
}

const SVGNS = 'http://www.w3.org/2000/svg';
export function s(tag, attrs, ...kids) {
  const el = document.createElementNS(SVGNS, tag);
  setAttrs(el, attrs, true);
  append(el, kids);
  return el;
}

function setAttrs(el, attrs, isSvg) {
  if (!attrs) return;
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') isSvg ? el.setAttribute('class', v) : (el.className = v);
    else if (k === 'style' && typeof v === 'object') { for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; } }
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value' && !isSvg) el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
}

function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.appendChild(typeof k === 'object' ? k : document.createTextNode(String(k)));
  }
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const injected = new Set();
export function injectCSS(id, css) {
  if (typeof document === 'undefined' || injected.has(id)) return;
  injected.add(id);
  document.head.appendChild(h('style', { 'data-css': id }, css));
}

// SVG markup → cached image URL (cheap to reuse across many <img>).
const urlCache = new Map();
export function svgURL(key, make) {
  let u = urlCache.get(key);
  if (!u) {
    u = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(make());
    urlCache.set(key, u);
  }
  return u;
}

// ── Toasts ──
let toastWrap;
export function toast(msg, kind = '') {
  if (!toastWrap) { toastWrap = h('div', { class: 'toasts' }); document.body.appendChild(toastWrap); }
  const t = h('div', { class: 'toast ' + kind }, msg);
  toastWrap.appendChild(t);
  setTimeout(() => t.classList.add('out'), 2600);
  setTimeout(() => t.remove(), 3000);
}

// ── Bottom sheet / dialog ──
const openSheets = [];
export function sheet({ title, body, actions = [], onClose, cls = '', dismiss = true }) {
  const close = () => {
    if (!wrap.isConnected) return;
    wrap.classList.add('out');
    setTimeout(() => wrap.remove(), 180);
    const i = openSheets.indexOf(api);
    if (i >= 0) openSheets.splice(i, 1);
    onClose && onClose();
  };
  const panel = h('div', { class: 'sheet ' + cls, role: 'dialog' },
    title ? h('div', { class: 'sheet-head' }, h('h3', null, title),
      dismiss ? h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: close }, '✕') : null) : null,
    h('div', { class: 'sheet-body' }, body),
    actions.length ? h('div', { class: 'sheet-actions' }, actions.map((a) =>
      h('button', {
        class: 'btn ' + (a.kind || ''), disabled: a.disabled,
        onclick: async () => { const keep = await a.onClick?.(); if (keep !== true) close(); },
      }, a.label))) : null);
  const wrap = h('div', { class: 'sheet-wrap', onclick: (e) => { if (e.target === wrap && dismiss) close(); } }, panel);
  document.body.appendChild(wrap);
  const api = { close, el: panel };
  openSheets.push(api);
  return api;
}
export function closeSheets() { [...openSheets].forEach((s) => s.close()); }

export function confirmBox(text, okLabel = 'OK', kind = 'red') {
  return new Promise((res) => {
    let done = false;
    sheet({
      title: text, body: null,
      actions: [{ label: 'Cancel', kind: 'ghost', onClick: () => { done = true; res(false); } },
        { label: okLabel, kind, onClick: () => { done = true; res(true); } }],
      onClose: () => { if (!done) res(false); },
    });
  });
}

// options: [{label, value, sub, icon, disabled}]
export function choose(title, options, { cls = '' } = {}) {
  return new Promise((res) => {
    let done = false;
    const sh = sheet({
      title, cls,
      body: h('div', { class: 'choices' }, options.map((o) =>
        h('button', {
          class: 'choice', disabled: o.disabled,
          onclick: () => { done = true; res(o.value); sh.close(); },
        }, o.icon ? h('span', { class: 'choice-ic' }, o.icon) : null,
        h('span', null, h('b', null, o.label), o.sub ? h('small', null, o.sub) : null)))),
      onClose: () => { if (!done) res(null); },
    });
  });
}

// ── Animation helpers ──
export function rectOf(el) { return el.getBoundingClientRect(); }

// Fly a temporary element from one screen rect to another.
export function fly(node, from, to, { duration = 420, delay = 0, rotate = 0, scaleTo = 1, easing = 'cubic-bezier(.2,.7,.2,1)', keep = false } = {}) {
  node.classList.add('flyer');
  Object.assign(node.style, { left: from.left + 'px', top: from.top + 'px', width: from.width + 'px', height: from.height + 'px' });
  document.body.appendChild(node);
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  const sc = (to.width / from.width) * scaleTo;
  const anim = node.animate([
    { transform: 'translate(0,0) rotate(0deg) scale(1)' },
    { transform: `translate(${dx}px,${dy}px) rotate(${rotate}deg) scale(${sc})` },
  ], { duration, delay, easing, fill: 'forwards' });
  return anim.finished.then(() => { if (!keep) node.remove(); return node; }, () => node.remove());
}

// Serialises view updates so animations play in order; skips animations when updates pile up.
export class Stage {
  constructor() { this.q = Promise.resolve(); this.n = 0; this.gen = 0; }
  run(fn) {
    const gen = this.gen;
    this.n++;
    this.q = this.q.then(() => (gen === this.gen ? fn(this.n > 2) : null))
      .catch((e) => console.error(e))
      .finally(() => { this.n--; });
    return this.q;
  }
  reset() { this.gen++; }
}

export function pulse(el, cls = 'pulse') {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

export function fmtTime(ms) {
  ms = Math.max(0, ms);
  const t = Math.ceil(ms / 1000);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

export function onLongPress(el, fn, ms = 450) {
  let t;
  el.addEventListener('pointerdown', () => { t = setTimeout(fn, ms); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((e) => el.addEventListener(e, () => clearTimeout(t)));
}
