// Tiny DOM toolkit: element builder, toasts, bottom sheets, confirm dialog, sounds.

const PROPS = new Set(['value', 'checked', 'disabled', 'selected', 'hidden', 'textContent']);

/** h('button.btn.ghost', {onclick}, 'Label', child, [children]) */
export function h(tag, props, ...kids) {
  const [name, ...classes] = String(tag).split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  applyProps(el, props);
  appendKids(el, kids);
  return el;
}

/** SVG element builder: s('circle', {cx: 5, cy: 5, r: 3}) */
export function s(tag, attrs, ...kids) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null && v !== false) el.setAttribute(k, v);
  appendKids(el, kids);
  return el;
}

function applyProps(el, props) {
  if (!props) return;
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = (el.className ? el.className + ' ' : '') + v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v; // only ever used with our own static markup
    else if (PROPS.has(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
}

function appendKids(el, kids) {
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false || kid === true) continue;
    el.append(kid instanceof Node ? kid : String(kid));
  }
}

// ───────────────────────────── toasts ─────────────────────────────

export function toast(msg, ms = 2600) {
  const box = document.getElementById('toasts');
  if (!box) return;
  const t = h('div.toast', { role: 'status' }, msg);
  box.append(t);
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 400);
}

// ───────────────────────────── sheets ─────────────────────────────

let openSheetEl = null;

/** Bottom sheet. content: Node | Node[]. Returns {close}. */
export function sheet(title, content, { onClose } = {}) {
  closeSheet();
  const close = () => {
    if (!wrap.isConnected) return;
    wrap.classList.add('out');
    setTimeout(() => wrap.remove(), 180);
    if (openSheetEl === wrap) openSheetEl = null;
    document.removeEventListener('keydown', onKey);
    onClose && onClose();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const panel = h('div.sheet', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div.sheet-head', null,
      h('h2', null, title),
      h('button.icon-btn', { 'aria-label': 'Close', onclick: close }, '✕')),
    h('div.sheet-body', null, content));
  const wrap = h('div.sheet-wrap', { onclick: (e) => { if (e.target === wrap) close(); } }, panel);
  document.body.append(wrap);
  document.addEventListener('keydown', onKey);
  openSheetEl = wrap;
  const focusable = panel.querySelector('input, select, button:not(.icon-btn)');
  if (focusable) setTimeout(() => focusable.focus(), 50);
  return { close, el: panel };
}

export function closeSheet() {
  if (openSheetEl) { openSheetEl.remove(); openSheetEl = null; }
}

export function confirmBox(title, text, okLabel = 'Yes') {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const { close } = sheet(title, [
      h('p.sheet-text', null, text),
      h('div.row.end', null,
        h('button.btn.ghost', { onclick: () => { finish(false); close(); } }, 'Cancel'),
        h('button.btn', { onclick: () => { finish(true); close(); } }, okLabel)),
    ], { onClose: () => finish(false) });
  });
}

/** Ask the player to pick one option. options: [{label, value, style?, sub?}] */
export function choose(title, text, options) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const { close } = sheet(title, [
      text ? h('p.sheet-text', null, text) : null,
      h('div.choices', null, options.map((o) =>
        h('button.choice', { style: o.style, onclick: () => { finish(o.value); close(); } },
          h('span', null, o.label), o.sub ? h('small', null, o.sub) : null))),
    ], { onClose: () => finish(null) });
  });
}

// ───────────────────────────── sound ─────────────────────────────

let audioCtx = null;
export function chime() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t = audioCtx.currentTime;
    [660, 880].forEach((f, i) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + i * 0.12);
      g.gain.exponentialRampToValueAtTime(0.18, t + i * 0.12 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.12 + 0.25);
      o.connect(g).connect(audioCtx.destination);
      o.start(t + i * 0.12);
      o.stop(t + i * 0.12 + 0.3);
    });
  } catch { /* audio not available */ }
}

export function buzz(ms = 60) { try { navigator.vibrate && navigator.vibrate(ms); } catch { /* ignore */ } }

/** Replace "@uid" tokens in engine log lines with player names. */
export function nameify(text, names) {
  return String(text).replace(/@([A-Za-z0-9_-]+)/g, (_, u) => names[u] || 'Someone');
}
