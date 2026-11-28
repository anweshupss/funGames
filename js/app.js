// App shell: profile, home, rooms, lobby, chat, call link, game screen, celebrations.
import { h, $, clear, toast, sheet, confirmBox, closeSheets, wait } from './ui.js';
import { createNet, friendlyError } from './net.js';
import { avatarEl, EMOJI, COLORS, randomAvatar, pickPhoto } from './avatars.js';
import { CATALOG, GROUPS, loadGame, defaultOpts } from './games/catalog.js';
import { sfx, celebrate, floatEmoji, dieEl } from './fx.js';

const app = document.getElementById('app');
const DEF = { theme: 'light', sound: true, table: 'green' };
let prefs = { ...DEF };
let net = null;
const R = {
  code: null, info: null, members: {}, lobby: null, game: null, call: '', chat: {}, unsubs: [],
  view: null, viewKey: '', mod: null, celebrated: '', myTurn: false, chatOpen: false, seenChat: 0, renderQueued: false,
  stateCache: { seq: -1, n: -1, s: null },
};
window.__gn = R; // handy for debugging and tests
Object.defineProperty(window, "__net", { get: () => net });
window.__gnMove = (a, o) => doMove(a, o);

// ───────────── prefs & profile ─────────────
const profStore = () => (net?.mode === 'demo' ? sessionStorage : localStorage);
const PROF_KEY = 'gn-profile' + (new URLSearchParams(location.search).get('as') || '');
function loadPrefs() {
  try { prefs = { ...DEF, ...JSON.parse(localStorage.getItem('gn-prefs') || '{}') }; } catch { prefs = { ...DEF }; }
  try { Object.assign(prefs, JSON.parse(profStore().getItem(PROF_KEY) || '{}')); } catch { /* fresh */ }
}
function savePrefs() {
  const { name, av, ...rest } = prefs;
  localStorage.setItem('gn-prefs', JSON.stringify(rest));
  profStore().setItem(PROF_KEY, JSON.stringify({ name, av }));
  applyPrefs();
}
function applyPrefs() {
  const dark = prefs.theme === 'dark' || (prefs.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.table = prefs.table;
  $('meta[name=theme-color]')?.setAttribute('content', dark ? '#12141b' : '#ffffff');
  sfx.on = prefs.sound;
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyPrefs);
const profileReady = () => !!(prefs.name && prefs.av);

// ───────────── account: Google sign-in, cloud profile, game history ─────────────
// Signed in with Google, your name and picture follow you to every device and each finished
// game is saved under users/<uid>/history (only you can read it).
const acct = () => net?.user?.() || { guest: true };
const signedIn = () => { const u = acct(); return !!u && !u.guest; };
async function syncProfile() {
  if (!signedIn()) return;
  try {
    const p = await net.get(`users/${net.uid}/profile`);
    if (p?.name && p?.av) { prefs.name = p.name; prefs.av = p.av; savePrefs(); }
    else if (prefs.name && prefs.av) await pushProfile();
  } catch (e) { console.warn('profile sync', e); }
}
async function pushProfile() {
  const u = acct();
  if (!prefs.name || !prefs.av) return;
  try { await net.update(`users/${net.uid}/profile`, { name: prefs.name, av: prefs.av, email: u.email || null, google: !u.guest, updated: net.ts() }); }
  catch (e) { if (signedIn()) toast(friendlyError(e), 'err'); }
}
async function googleSignIn() {
  try {
    const r = await net.googleSignIn();
    if (r.switched) { toast('Signed in. Loading your profile…'); setTimeout(() => location.reload(), 600); return; }
    await syncProfile();
    await pushProfile();
    toast('Signed in with Google ✓');
    route();
  } catch (e) { console.warn(e); toast(friendlyError(e), 'err'); }
}
async function signOutGoogle() {
  if (!(await confirmBox('Sign out of Google on this device? Your games stay saved in your account.', 'Sign out', 'red'))) return;
  try { await net.signOut(); } catch (e) { toast(friendlyError(e), 'err'); return; }
  location.reload();
}
// One entry per finished game, keyed by start time so the list sorts by date.
function recordHistory(res) {
  const g = R.game;
  if (!g || !g.players.includes(net.uid)) return;
  const sc = res.scores || null;
  let rank = null;
  if (sc && typeof sc[net.uid] === 'number') {
    const vals = Object.values(sc).filter((v) => typeof v === 'number');
    rank = 1 + vals.filter((v) => (res.low ? v < sc[net.uid] : v > sc[net.uid])).length;
  }
  const entry = {
    g: g.id, name: CATALOG[g.id]?.name || g.id, room: R.code, start: typeof g.started === 'number' ? g.started : null, at: net.ts(),
    players: g.players.map((u) => (u === net.uid ? prefs.name : nameOf(u))).slice(0, 12),
    winners: (res.winners || []).map((u) => (u === net.uid ? prefs.name : nameOf(u))),
    won: (res.winners || []).includes(net.uid), draw: !(res.winners || []).length,
    score: sc && sc[net.uid] != null ? String(sc[net.uid]) : null, rank, of: g.players.length,
    sub: res.sub ? String(res.sub).slice(0, 60) : null, mode: g.opts?.mode || null,
  };
  const key = `${String(g.started || Date.now()).padStart(13, '0')}-${R.code}-${g.n}`;
  // (small random delay: the one-device demo keeps everything in one storage blob shared by tabs)
  setTimeout(() => net.set(`users/${net.uid}/history/${key}`, entry).catch((e) => { if (signedIn()) toast('History not saved: ' + friendlyError(e), 'err'); }), net.mode === 'demo' ? 200 + Math.random() * 1500 : 0);
}

// ───────────── boot ─────────────
async function boot() {
  const t0 = performance.now();
  applyPrefs();
  try {
    net = await createNet();
  } catch (e) {
    console.error(e);
    return fatal(friendlyError(e));
  }
  loadPrefs();
  await syncProfile();
  applyPrefs();
  const left = 1100 - (performance.now() - t0);
  if (left > 0) await wait(left);
  $('#loader')?.classList.add('done');
  setTimeout(() => $('#loader')?.remove(), 500);
  addEventListener('hashchange', route);
  net.onConn((ok) => document.body.classList.toggle('offline', !ok));
  route();
}

function fatal(msg) {
  $('#loader')?.remove();
  clear(app).append(h('div', { class: 'fatal' }, h('div', { class: 'fatal-ic' }, '🎲'), h('h2', null, 'Couldn’t start'), h('p', null, msg),
    h('button', { class: 'btn blue', onclick: () => location.reload() }, 'Try again')));
}

function route() {
  const m = location.hash.match(/^#\/?r\/([A-Za-z]{4,6})/) || location.hash.match(/^#([A-Za-z]{5})$/);
  const q = new URLSearchParams(location.search).get('room') || new URLSearchParams(location.search).get('r');
  const code = (m?.[1] || q || '').toUpperCase();
  if (!profileReady()) return showProfile(true);
  if (/^#\/history/.test(location.hash)) { leaveLocal(); showHistory(); return; }
  if (code) { if (R.code !== code) enterRoom(code); else scheduleRender(); }
  else { leaveLocal(); showHome(); }
}
const go = (code) => { location.hash = code ? '#/r/' + code.toUpperCase() : ''; };

// ───────────── profile screen ─────────────
function showProfile(first = false) {
  closeSheets();
  let av = prefs.av || randomAvatar();
  const name = h('input', { class: 'name-in', maxlength: 16, placeholder: 'Your name', value: prefs.name || '' });
  const preview = h('div', { class: 'av-preview' });
  const grid = h('div', { class: 'emoji-grid' });
  const colors = h('div', { class: 'color-row' });
  const paint = () => {
    preview.replaceChildren(avatarEl(av, { size: 96 }));
    grid.replaceChildren(...EMOJI.map((e) => h('button', { class: 'emoji-btn' + (av.e === e && !av.p ? ' on' : ''), onclick: () => { av = { e, c: av.c || COLORS[0] }; paint(); } }, e)));
    colors.replaceChildren(...COLORS.map((c) => h('button', { class: 'color-dot' + (av.c === c && !av.p ? ' on' : ''), style: { background: c }, onclick: () => { av = { e: av.e || EMOJI[0], c }; paint(); } })),
      h('button', { class: 'btn ghost small', onclick: async () => { const p = await pickPhoto(); if (p) { av = { ...av, p }; paint(); } } }, '📷 Photo'));
  };
  paint();
  const save = () => {
    const n = name.value.trim().slice(0, 16);
    if (!n) { toast('Type a name first'); name.focus(); return; }
    prefs.name = n; prefs.av = av; savePrefs();
    if (R.code) net.update(`rooms/${R.code}/members/${net.uid}`, { name: n, av }).catch(() => {});
    pushProfile();
    route();
  };
  const u = acct();
  const account = u.demo ? null : h('div', { class: 'acct' + (signedIn() ? ' on' : '') },
    signedIn()
      ? [h('div', { class: 'acct-row' }, u.photo ? h('img', { class: 'acct-ph', src: u.photo, alt: '', referrerpolicy: 'no-referrer' }) : h('span', { class: 'g-logo' }, 'G'),
        h('div', { class: 'grow' }, h('b', null, u.name || 'Google account'), h('small', null, u.email || 'Signed in')),
        h('button', { class: 'btn tiny ghost', onclick: signOutGoogle }, 'Sign out')),
      h('div', { class: 'row gap', style: { flexWrap: 'wrap' } },
        u.photo ? h('button', { class: 'btn tiny ghost', onclick: () => { av = { ...av, p: u.photo }; paint(); } }, 'Use my Google photo') : null,
        h('button', { class: 'btn tiny ghost', onclick: () => { location.hash = '#/history'; } }, '📜 My games')),
      h('small', { class: 'muted' }, 'Your name, picture and game history are saved to your account.')]
      : [h('button', { class: 'btn google', onclick: googleSignIn }, h('span', { class: 'g-logo' }, 'G'), 'Sign in with Google'),
        h('small', { class: 'muted' }, 'Optional. Keeps your profile and the history of every game you play, on all your devices.')]);
  clear(app).append(h('main', { class: 'profile' },
    h('div', { class: 'profile-card' },
      h('div', { class: 'logo-row' }, logo()),
      h('h2', null, first ? 'Who’s playing?' : 'Your profile'),
      preview, name,
      h('div', { class: 'label' }, 'Pick a picture'), grid,
      h('div', { class: 'label' }, 'Background'), colors,
      account ? h('div', { class: 'label' }, 'Account') : null, account,
      h('div', { class: 'row gap' },
        first ? null : h('button', { class: 'btn ghost', onclick: () => route() }, 'Cancel'),
        h('button', { class: 'btn green grow', onclick: save }, first ? 'Let’s play' : 'Save')))));
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
}

function logo() {
  return h('div', { class: 'logo' }, h('span', { class: 'logo-dice' }, dieEl(5, 'red'), dieEl(3, 'white')), h('b', null, 'Game Night'));
}

// ───────────── my games (history) ─────────────
async function showHistory() {
  closeSheets();
  document.title = 'My games · Game Night';
  const body = h('main', { class: 'history' }, h('p', { class: 'muted center' }, 'Loading your games…'));
  clear(app).append(
    h('header', { class: 'topbar' }, h('button', { class: 'icon-btn', 'aria-label': 'Back', onclick: () => { location.hash = ''; } }, '←'),
      h('div', { class: 'top-title' }, h('b', null, '📜 My games')), h('div', { class: 'grow' }),
      h('button', { class: 'chip', onclick: () => showProfile() }, avatarEl(prefs.av, { size: 30 }), h('span', null, prefs.name))),
    body);
  const u = acct();
  let list = [];
  try { list = Object.entries((await net.getLast(`users/${net.uid}/history`, 300)) || {}).map(([k, v]) => ({ k, ...v })).reverse(); }
  catch (e) { body.replaceChildren(h('p', { class: 'notice' }, friendlyError(e))); return; }
  const games = list.length, wins = list.filter((x) => x.won).length;
  const per = {};
  for (const x of list) { const p = (per[x.g] = per[x.g] || { name: x.name, n: 0, w: 0 }); p.n++; if (x.won) p.w++; }
  const when = (x) => { const t = typeof x.at === 'number' ? x.at : x.start; if (!t) return ''; const d = new Date(t); return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }) + ' · ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };
  const mins = (x) => (typeof x.at === 'number' && typeof x.start === 'number' && x.at > x.start ? Math.max(1, Math.round((x.at - x.start) / 60000)) : null);
  const modeName = (x) => (x.mode && x.mode !== 'classic' ? (CATALOG[x.g]?.options || []).flatMap((o) => o.choices || []).find((c) => c[0] === x.mode)?.[1]?.split(' (')[0] || x.mode : '');
  body.replaceChildren(...[
    !signedIn() ? h('div', { class: 'notice acct-nudge' }, u.demo ? 'Demo mode: history stays on this device.' : [h('span', null, 'Sign in with Google to keep this history on all your devices. '), h('button', { class: 'btn tiny google', onclick: googleSignIn }, h('span', { class: 'g-logo' }, 'G'), 'Sign in')]) : null,
    h('section', { class: 'hstats' },
      h('div', null, h('b', null, games), h('small', null, 'games')),
      h('div', null, h('b', null, wins), h('small', null, 'wins')),
      h('div', null, h('b', null, games ? Math.round((wins / games) * 100) + '%' : '–'), h('small', null, 'win rate'))),
    Object.keys(per).length ? h('section', { class: 'hper' }, Object.entries(per).sort((a, b) => b[1].n - a[1].n).map(([id, p]) => h('div', { class: 'hgame', style: { background: CATALOG[id]?.bg || '#868e96' } },
      h('span', { class: 'tile-ic' + ((CATALOG[id]?.icon || '').length > 2 ? ' txt' : '') }, CATALOG[id]?.icon || '🎲'), h('b', null, p.name), h('small', null, `${p.n} played · ${p.w} won`)))) : null,
    h('section', { class: 'hlist' }, games ? list.map((x) => h('div', { class: 'hrow' + (x.won ? ' won' : '') },
      h('span', { class: 'hic' + ((CATALOG[x.g]?.icon || '').length > 2 ? ' txt' : ''), style: { background: CATALOG[x.g]?.bg || '#868e96' } }, CATALOG[x.g]?.icon || '🎲'),
      h('div', { class: 'grow' },
        h('div', { class: 'hl1' }, h('b', null, x.name + (modeName(x) ? ` · ${modeName(x)}` : '')), h('span', { class: 'hres' }, x.won ? '🏆 Won' : x.draw ? '🤝 Draw' : x.rank ? `#${x.rank} of ${x.of}` : 'Lost')),
        h('div', { class: 'hl2' }, [when(x), mins(x) ? `${mins(x)} min` : null, x.room ? `room ${x.room}` : null].filter(Boolean).join(' · ')),
        h('div', { class: 'hl3' }, 'With ', (x.players || []).filter((n) => n !== prefs.name).join(', ') || 'yourself', x.won || x.draw ? '' : ` · winner ${(x.winners || []).join(' & ')}`, x.score != null ? ` · your score ${x.score}` : ''))))
      : h('p', { class: 'muted center' }, 'No games yet. Finished games show up here.')),
  ].filter(Boolean));
}

// ───────────── home ─────────────
function showHome() {
  closeSheets();
  document.title = 'Game Night';
  const last = localStorage.getItem('gn-last-room');
  const codeIn = h('input', { class: 'code-in', maxlength: 5, placeholder: 'CODE', autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false' });
  codeIn.addEventListener('input', () => { codeIn.value = codeIn.value.toUpperCase().replace(/[^A-Z]/g, ''); });
  clear(app).append(
    h('header', { class: 'topbar home-top' }, logo(), h('div', { class: 'grow' }),
      h('button', { class: 'chip', onclick: () => showProfile() }, avatarEl(prefs.av, { size: 30 }), h('span', null, prefs.name), signedIn() ? h('i', { class: 'g-dot', title: 'Signed in with Google' }) : null),
      h('button', { class: 'icon-btn', 'aria-label': 'My games', title: 'My games', onclick: () => { location.hash = '#/history'; } }, '📜'),
      h('button', { class: 'icon-btn', 'aria-label': 'Settings', onclick: settingsSheet }, '⚙️')),
    h('main', { class: 'home' },
      h('section', { class: 'hero' },
        h('h1', null, 'Pull up a chair.'),
        h('p', null, 'Create a room, send the link to your friends, and pick a game.'),
        h('div', { class: 'home-actions' },
          h('button', { class: 'btn big red', onclick: createRoom }, '＋ Create a room'),
          h('form', { class: 'join-form', onsubmit: (e) => { e.preventDefault(); if (codeIn.value.length >= 4) go(codeIn.value); } },
            codeIn, h('button', { class: 'btn big blue', type: 'submit' }, 'Join'))),
        last ? h('button', { class: 'btn ghost small rejoin', onclick: () => go(last) }, `↩ Back to room ${last}`) : null,
        net.mode === 'demo' ? h('p', { class: 'notice' }, 'Demo mode: rooms live on this device. Open a second tab to play against yourself.') : null),
      ...GROUPS.map((g) => h('section', { class: 'shelf' }, h('h2', null, g.title),
        h('div', { class: 'tiles' }, g.ids.map((id) => tile(id)))))));
}

function tile(id, { on, click } = {}) {
  const m = CATALOG[id];
  return h(click ? 'button' : 'div', { class: 'tile' + (on ? ' on' : ''), style: { background: m.bg }, onclick: click || null, 'data-id': id },
    h('span', { class: 'tile-ic' + (m.icon.length > 2 ? ' txt' : '') }, m.icon),
    h('b', null, m.name),
    h('small', null, m.min === m.max ? `${m.min} players` : `${m.min}–${m.max} players`));
}

async function createRoom() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  try {
    for (let i = 0; i < 6; i++) {
      const code = Array.from({ length: 5 }, () => A[Math.floor(Math.random() * A.length)]).join('');
      if (await net.get(`rooms/${code}/info`)) continue;
      await net.set(`rooms/${code}/info`, { host: net.uid, created: net.ts(), v: 2 });
      go(code);
      return;
    }
    toast('Could not make a room, try again', 'err');
  } catch (e) { toast(friendlyError(e), 'err'); }
}

// ───────────── room ─────────────
function leaveLocal() {
  R.unsubs.forEach((f) => { try { f(); } catch { /* */ } });
  R.unsubs = [];
  destroyView();
  Object.assign(R, { code: null, info: null, members: {}, lobby: null, game: null, call: '', chat: {}, chatOpen: false, myTurn: false });
  document.body.classList.remove('in-game', 'chat-open');
}

async function enterRoom(code) {
  leaveLocal();
  R.code = code;
  clear(app).append(h('div', { class: 'joining' }, h('div', { class: 'loader-dice' }, dieEl(6, 'red'), dieEl(2, 'white')), h('p', null, `Joining ${code}…`)));
  let info;
  try { info = await net.get(`rooms/${code}/info`); } catch (e) { toast(friendlyError(e), 'err'); go(''); return; }
  if (R.code !== code) return;
  if (!info) { toast(`Room ${code} doesn’t exist`, 'err'); localStorage.removeItem('gn-last-room'); go(''); return; }
  localStorage.setItem('gn-last-room', code);
  const mePath = `rooms/${code}/members/${net.uid}`;
  const ex = await net.get(mePath).catch(() => null);
  await net.update(mePath, { name: prefs.name, av: prefs.av, joined: ex?.joined || net.now(), playing: ex?.playing ?? true });
  R.unsubs.push(net.presence(mePath));
  const sub = (p, f, o) => R.unsubs.push(net.sub(`rooms/${code}/${p}`, f, o));
  sub('info', (v) => { R.info = v; scheduleRender(); });
  sub('members', (v) => { R.members = v || {}; scheduleRender(); });
  sub('lobby', (v) => { R.lobby = v; scheduleRender(); });
  sub('game', (v) => { R.game = v; scheduleRender(); });
  sub('call', (v) => { R.call = v || ''; renderTop(); });
  sub('chat', (v) => { onChat(v || {}); }, { limit: 60 });
  buildShell();
}

function scheduleRender() {
  if (R.renderQueued) return;
  R.renderQueued = true;
  requestAnimationFrame(() => { R.renderQueued = false; renderRoom(); });
}

const memberList = () => Object.entries(R.members || {}).map(([uid, m]) => ({ uid, ...m }))
  .sort((a, b) => (a.seat ?? 1e9) - (b.seat ?? 1e9) || (a.joined || 0) - (b.joined || 0));
const online = (m) => m && m.online !== false;
function hostUid() {
  const ms = memberList();
  const h0 = R.info?.host;
  if (h0 && online(R.members[h0])) return h0;
  return ms.filter(online).sort((a, b) => (a.joined || 0) - (b.joined || 0))[0]?.uid || h0;
}
const isHost = () => hostUid() === net.uid;
const nameOf = (u) => R.members[u]?.name || 'Player';
const gameValid = () => R.game && CATALOG[R.game.id] && typeof R.game.s === 'string';

function buildShell() {
  clear(app).append(
    h('header', { class: 'topbar room-top' }),
    h('div', { class: 'room-body' }, h('main', { class: 'room-main' }), h('aside', { class: 'chat', 'aria-label': 'Chat' })),
    h('div', { class: 'chat-peek' }));
  renderTop();
  renderChat();
}

function renderTop() {
  const top = $('.room-top');
  if (!top) return;
  const ingame = gameValid();
  const unread = chatUnread();
  top.replaceChildren(
    h('button', { class: 'icon-btn', 'aria-label': 'Leave room', onclick: leaveRoom }, '←'),
    h('div', { class: 'top-title' },
      ingame ? h('b', null, CATALOG[R.game.id].name) : null,
      h('button', { class: 'code-chip', onclick: invite, title: 'Invite friends' }, R.code, ' 🔗')),
    h('div', { class: 'grow' }),
    h('button', { class: 'btn small call ' + (R.call ? 'green' : 'ghost'), onclick: joinCall }, '📞 ', R.call ? 'Join call' : 'Call'),
    h('button', { class: 'icon-btn chat-btn', 'aria-label': 'Chat', onclick: toggleChat }, '💬', unread ? h('i', { class: 'dot-n' }, unread > 9 ? '9+' : unread) : null),
    h('button', { class: 'icon-btn', 'aria-label': 'Menu', onclick: menu }, '⋮'));
}

async function leaveRoom() {
  const playing = gameValid() && R.game.players.includes(net.uid) && !R.gameOver;
  if (playing && !(await confirmBox('Leave the room? Your seat stays saved if you come back.', 'Leave', 'red'))) return;
  net.update(`rooms/${R.code}/members/${net.uid}`, { online: false }).catch(() => {});
  go('');
}

async function invite() {
  const url = location.origin + location.pathname + '#/r/' + R.code;
  const text = `Join my Game Night room ${R.code}`;
  try {
    if (navigator.share) { await navigator.share({ title: 'Game Night', text, url }); return; }
  } catch { return; }
  try { await navigator.clipboard.writeText(`${text}: ${url}`); toast('Invite link copied'); } catch { toast(url); }
}

function joinCall() {
  if (R.call) { window.open(R.call, '_blank', 'noopener'); return; }
  callSheet();
}
function callSheet() {
  const inp = h('input', { class: 'text-in', placeholder: 'Paste a Meet / Zoom / WhatsApp / Discord link', value: R.call || '' });
  sheet({
    title: 'Call link',
    body: h('div', { class: 'stack' }, h('p', { class: 'muted' }, 'Start a call in your usual app, paste its link here, and everyone gets a Join call button. The call keeps running while you play.'), inp),
    actions: [
      R.call ? { label: 'Remove', kind: 'ghost', onClick: () => net.set(`rooms/${R.code}/call`, null) } : null,
      { label: 'Save', kind: 'green', onClick: () => {
        const v = inp.value.trim();
        if (v && !/^https?:\/\//i.test(v)) { toast('That doesn’t look like a link'); return true; }
        net.set(`rooms/${R.code}/call`, v || null);
      } },
    ].filter(Boolean),
  });
}

function menu() {
  const ingame = gameValid();
  const items = [];
  if (ingame) items.push(['📖 How to play', () => rulesSheet(R.game.id)]);
  items.push(['⚙️ Settings', settingsSheet]);
  items.push(['🔗 Invite friends', invite]);
  items.push(['📞 Call link', callSheet]);
  if (ingame && isHost()) {
    items.push(['🚪 Remove a player from this game', removePlayerSheet]);
    items.push(['⏹ End game for everyone', async () => { if (await confirmBox('End this game and go back to the lobby?', 'End game')) net.set(`rooms/${R.code}/game`, null); }]);
  }
  items.push(['👋 Leave room', leaveRoom]);
  const sh = sheet({ title: 'Menu', body: h('div', { class: 'menu-list' }, items.map(([t, f]) => h('button', { class: 'menu-item', onclick: () => { sh.close(); f(); } }, t))) });
}

function rulesSheet(id) {
  const m = CATALOG[id];
  sheet({ title: m.name, cls: 'rules', body: h('div', null, h('p', { class: 'muted' }, m.blurb), h('ol', { class: 'rules-list' }, m.rules.map((r) => h('li', null, r)))) });
}

async function removePlayerSheet() {
  const mod = R.mod;
  if (!mod?.removePlayer) { toast('This game can’t continue without a player. End it instead.'); return; }
  const ps = R.game.players.filter((u) => u !== undefined);
  const sh = sheet({
    title: 'Remove who?',
    body: h('div', { class: 'menu-list' }, ps.map((u) => h('button', {
      class: 'menu-item', onclick: async () => {
        sh.close();
        if (await confirmBox(`Remove ${nameOf(u)} from this game?`, 'Remove')) doMove({ type: '__remove', uid: u });
      },
    }, avatarEl(R.members[u]?.av, { size: 28 }), ' ', nameOf(u), online(R.members[u]) ? '' : ' (offline)'))),
  });
}

function settingsSheet() {
  const seg = (key, opts) => h('div', { class: 'seg' }, opts.map(([v, l]) => h('button', {
    class: prefs[key] === v ? 'on' : '', onclick: (e) => {
      prefs[key] = v; savePrefs();
      [...e.target.parentNode.children].forEach((b) => b.classList.toggle('on', b === e.target));
      scheduleRender(true);
    },
  }, l)));
  sheet({
    title: 'Settings', cls: 'settings',
    body: h('div', { class: 'stack' },
      h('div', { class: 'label' }, 'Theme'), seg('theme', [['light', '☀️ Light'], ['dark', '🌙 Dark'], ['auto', 'Auto']]),
      h('div', { class: 'label' }, 'Card table'), seg('table', [['green', 'Green'], ['blue', 'Blue'], ['red', 'Red'], ['wood', 'Wood']]),
      h('div', { class: 'label' }, 'Sound'), seg('sound', [[true, '🔊 On'], [false, '🔇 Off']]),
      h('button', { class: 'btn ghost', onclick: () => { closeSheets(); showProfile(); } }, avatarEl(prefs.av, { size: 24 }), ' Edit name & picture')),
  });
}

// ───────────── chat ─────────────
function chatUnread() {
  return Object.values(R.chat || {}).filter((m) => (m.ts || 0) > R.seenChat && m.uid !== net.uid).length;
}
let chatPrimed = false;
function onChat(v) {
  const before = R.chat;
  R.chat = v;
  const fresh = Object.entries(v).filter(([k]) => !before[k]).map(([, m]) => m);
  if (chatPrimed) {
    for (const m of fresh) {
      if (isReaction(m.text)) floatEmoji(m.text, document.querySelector(`[data-uid="${m.uid}"] .avatar, [data-uid="${m.uid}"]`));
      else if (m.uid !== net.uid && !R.chatOpen) { sfx.play('pop'); peek(m); }
    }
  } else {
    R.seenChat = Math.max(0, ...Object.values(v).map((m) => m.ts || 0));
    chatPrimed = true;
  }
  if (R.chatOpen) R.seenChat = Math.max(R.seenChat, ...Object.values(v).map((m) => m.ts || 0));
  renderChat();
  renderTop();
}
// A new message while the chat is hidden: a small bubble pops up in the corner for a few seconds.
function peek(m) {
  const box = $('.chat-peek');
  if (!box) return;
  const b = h('button', { class: 'peek', onclick: () => { b.remove(); if (!R.chatOpen) toggleChat(); } },
    avatarEl(R.members[m.uid]?.av, { size: 26 }), h('span', null, h('small', null, nameOf(m.uid)), h('b', null, m.text)));
  box.appendChild(b);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => b.classList.add('out'), 4200);
  setTimeout(() => b.remove(), 4600);
}
const isReaction = (t) => /^(\p{Extended_Pictographic}|️|‍){1,4}$/u.test(t || '') || t === 'GG';

function renderChat() {
  const box = $('.chat');
  if (!box) return;
  if (!box.querySelector('.chat-list')) {
    // Built once, so a half-typed message survives incoming messages.
    const inp = h('input', { class: 'chat-in', maxlength: 300, placeholder: 'Message…', enterkeyhint: 'send' });
    const send = (text) => {
      text = (text || '').trim().slice(0, 300);
      if (!text) return;
      net.push(`rooms/${R.code}/chat`, { uid: net.uid, text, ts: net.ts() }).catch((e) => toast(friendlyError(e), 'err'));
    };
    box.replaceChildren(
      h('div', { class: 'chat-head' }, h('b', null, '💬 Chat'), h('button', { class: 'icon-btn', 'aria-label': 'Hide chat', title: 'Hide chat', onclick: toggleChat }, '✕')),
      h('div', { class: 'chat-list' }),
      h('div', { class: 'reacts' }, ['😂', '🔥', '👏', '😱', '😡', '🎉', '🙏', 'GG'].map((e) => h('button', { onclick: () => send(e) }, e))),
      h('form', { class: 'chat-form', onsubmit: (e) => { e.preventDefault(); send(inp.value); inp.value = ''; } }, inp, h('button', { class: 'btn blue small' }, 'Send')));
  }
  const list = box.querySelector('.chat-list');
  const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
  const msgs = Object.entries(R.chat || {}).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, m]) => m);
  list.replaceChildren(...(msgs.length ? msgs.map((m) => h('div', { class: 'msg' + (m.uid === net.uid ? ' me' : '') + (isReaction(m.text) ? ' react' : '') },
    avatarEl(R.members[m.uid]?.av, { size: 26 }),
    h('div', null, h('small', null, nameOf(m.uid)), h('p', null, m.text)))) : [h('p', { class: 'muted center' }, 'Say hi 👋')]));
  if (atBottom || !R.chatOpen) list.scrollTop = list.scrollHeight;
}
function toggleChat() {
  R.chatOpen = !R.chatOpen;
  document.body.classList.toggle('chat-open', R.chatOpen);
  if (R.chatOpen) {
    R.seenChat = Math.max(R.seenChat, ...Object.values(R.chat).map((m) => m.ts || 0));
    $('.chat-peek')?.replaceChildren();
    const list = $('.chat-list');
    if (list) list.scrollTop = list.scrollHeight;
    if (matchMedia('(min-width: 700px)').matches) setTimeout(() => $('.chat-in')?.focus(), 230);
  }
  renderTop();
}

// ───────────── room render ─────────────
function renderRoom() {
  if (!R.code || !$('.room-main')) return;
  renderTop();
  if (gameValid()) renderGame();
  else { destroyView(); renderLobby(); }
}

function destroyView() {
  try { R.view?.destroy?.(); } catch (e) { console.error(e); }
  R.view = null; R.viewKey = ''; R.mod = null; R.gameOver = false;
  document.body.classList.remove('in-game');
}

// Lobby
function lobbyState() {
  const id = CATALOG[R.lobby?.game] ? R.lobby.game : 'chess';
  return { id, opts: { ...defaultOpts(id), ...(R.lobby?.opts?.[id] || {}) } };
}

function renderLobby() {
  const main = $('.room-main');
  const host = isHost();
  const ms = memberList();
  const { id, opts } = lobbyState();
  const meta = CATALOG[id];
  const players = ms.filter((m) => online(m) && m.playing !== false);
  const okCount = players.length >= meta.min && players.length <= meta.max;
  const setLobby = (patch) => net.update(`rooms/${R.code}/lobby`, patch);
  const moveSeat = async (uid, d) => {
    const list = ms.map((m) => m.uid);
    const i = list.indexOf(uid), j = i + d;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    const upd = {};
    list.forEach((u, k) => { upd[`${u}/seat`] = k; });
    await net.update(`rooms/${R.code}/members`, upd);
  };
  const me = R.members[net.uid];
  const hostU = hostUid();
  const plist = h('div', { class: 'players' }, ms.map((m, i) => h('div', { class: 'pl' + (online(m) ? '' : ' off') + (m.playing === false ? ' watching' : ''), 'data-uid': m.uid },
    h('span', { class: 'pl-seat' }, m.playing === false || !online(m) ? '·' : players.indexOf(m) + 1),
    avatarEl(m.av, { size: 38 }),
    h('div', { class: 'pl-name' }, h('b', null, m.name || 'Player', m.uid === net.uid ? ' (you)' : ''),
      h('small', null, m.uid === hostU ? '👑 host · ' : '', !online(m) ? 'offline' : m.playing === false ? 'watching' : 'playing')),
    host ? h('div', { class: 'pl-move' },
      h('button', { class: 'icon-btn tiny', disabled: i === 0, onclick: () => moveSeat(m.uid, -1) }, '▲'),
      h('button', { class: 'icon-btn tiny', disabled: i === ms.length - 1, onclick: () => moveSeat(m.uid, 1) }, '▼'),
      !online(m) && m.uid !== net.uid ? h('button', { class: 'icon-btn tiny', title: 'Remove', onclick: () => net.remove(`rooms/${R.code}/members/${m.uid}`) }, '✕') : null) : null)));

  const optEls = (meta.options || []).map((o) => {
    const val = opts[o.key];
    const set = (v) => setLobby({ [`opts/${id}/${o.key}`]: v });
    if (o.type === 'toggle') {
      return h('label', { class: 'opt toggle' }, h('input', { type: 'checkbox', checked: !!val, disabled: !host, onchange: (e) => set(e.target.checked) }), h('span', null, o.label));
    }
    return h('label', { class: 'opt' }, h('span', null, o.label),
      h('select', { disabled: !host, onchange: (e) => set(e.target.value) }, o.choices.map(([v, l]) => h('option', { value: v, selected: String(val) === String(v) }, l))));
  });

  main.replaceChildren(h('div', { class: 'lobby' },
    h('section', { class: 'card lobby-players' },
      h('div', { class: 'card-head' }, h('h3', null, `Players (${players.length})`),
        h('button', { class: 'btn small blue', onclick: invite }, '＋ Invite')),
      plist,
      me ? h('label', { class: 'opt toggle' }, h('input', { type: 'checkbox', checked: me.playing !== false, onchange: (e) => net.update(`rooms/${R.code}/members/${net.uid}`, { playing: e.target.checked }) }), h('span', null, 'I’m playing the next game')) : null,
      host ? h('p', { class: 'muted small' }, 'Use ▲▼ to set the seating order. Partners in Court Piece sit 1 & 3 and 2 & 4.') : null),
    h('section', { class: 'card lobby-games' },
      h('div', { class: 'card-head' }, h('h3', null, host ? 'Pick a game' : 'Game'), host ? null : h('small', { class: 'muted' }, 'The host picks')),
      ...GROUPS.map((g) => h('div', { class: 'shelf small' }, h('h4', null, g.title),
        h('div', { class: 'tiles' }, g.ids.map((gid) => tile(gid, { on: gid === id, click: host ? () => setLobby({ game: gid }) : null })))))),
    h('section', { class: 'card lobby-start' },
      h('div', { class: 'sel-game' }, tile(id), h('div', null, h('h3', null, meta.name), h('p', { class: 'muted' }, meta.blurb),
        h('button', { class: 'link', onclick: () => rulesSheet(id) }, 'How to play →'))),
      optEls.length ? h('div', { class: 'opts' }, optEls) : null,
      h('div', { class: 'start-row' },
        host ? h('button', { class: 'btn big green', disabled: !okCount, onclick: () => startGame(id, opts, players.map((p) => p.uid)) },
          okCount ? `Start ${meta.name}` : (players.length < meta.min ? `Need ${meta.min - players.length} more` : `Max ${meta.max} players`))
          : h('p', { class: 'muted' }, `Waiting for ${nameOf(hostU)} to start…`)),
      h('div', { class: 'call-row' },
        h('span', null, R.call ? '📞 Call link added' : '📞 No call link yet'),
        h('button', { class: 'btn small ghost', onclick: callSheet }, R.call ? 'Change' : 'Add link')))));
}

async function startGame(id, opts, players) {
  try {
    const mod = await loadGame(id);
    const state = mod.setup(players, opts, { rng: Math.random, now: net.now() });
    await net.set(`rooms/${R.code}/game`, { id, opts, players, s: JSON.stringify(state), seq: 1, n: (R.game?.n || R.info?.games || 0) + 1, started: net.ts() });
    net.update(`rooms/${R.code}/info`, { games: (R.info?.games || 0) + 1 }).catch(() => {});
  } catch (e) { console.error(e); toast(friendlyError(e), 'err'); }
}

// Game
async function renderGame() {
  const g = R.game;
  const key = `${g.id}:${g.n}`;
  const main = $('.room-main');
  document.body.classList.add('in-game');
  if (R.viewKey !== key) {
    destroyView();
    document.body.classList.add('in-game');
    R.viewKey = key;
    const mod = await loadGame(g.id).catch((e) => { toast('Could not load game: ' + e.message, 'err'); return null; });
    if (R.viewKey !== key || !mod) return;
    R.mod = mod;
    clear(main);
    R.view = mod.view();
    R.myTurn = false;
  }
  if (!R.view) return;
  let state;
  if (R.stateCache.s === g.s) state = R.stateCache.state;
  else { try { state = JSON.parse(g.s); } catch { return; } R.stateCache = { s: g.s, state }; }
  const ctx = gameCtx();
  try { R.view.render(main, state, ctx); } catch (e) { console.error(e); toast('Display error: ' + e.message, 'err'); }
  afterRender(state, ctx);
}

function gameCtx() {
  const g = R.game;
  const players = g.players.map((uid) => ({ uid, name: nameOf(uid), av: R.members[uid]?.av, online: online(R.members[uid]) }));
  return {
    me: net.uid, players, order: g.players, opts: g.opts || {}, n: g.n, playing: g.players.includes(net.uid), host: isHost(),
    prefs, move: doMove, now: () => net.now(), name: nameOf, av: (u) => R.members[u]?.av, toast, sfx,
  };
}

async function doMove(action, { quiet = false } = {}) {
  const n = R.game?.n;
  let err = null;
  try {
    const res = await net.tx(`rooms/${R.code}/game`, (g) => {
      err = null;
      if (!g || g.n !== n || typeof g.s !== 'string') { err = 'The game changed.'; return; }
      const mod = R.mod;
      if (!mod) { err = 'Still loading.'; return; }
      try {
        const st = JSON.parse(g.s);
        const ctx = { rng: Math.random, now: net.now() };
        const ns = action.type === '__remove' ? mod.removePlayer(st, action.uid, ctx) : mod.move(st, net.uid, action, ctx);
        return { ...g, s: JSON.stringify(ns), seq: (g.seq || 0) + 1 };
      } catch (e) { err = e.message || String(e); return; }
    });
    if (!res.committed) {
      if (!quiet && err) { toast(err, 'err'); sfx.play('error'); }
      return false;
    }
    return true;
  } catch (e) {
    if (!quiet) toast(friendlyError(e), 'err');
    return false;
  }
}

function afterRender(state, ctx) {
  const mod = R.mod;
  if (!mod) return;
  const res = mod.result(state);
  R.gameOver = !!res;
  const mine = !res && ctx.playing && (mod.toAct(state) || []).includes(net.uid);
  if (mine && !R.myTurn) {
    sfx.play('turn');
    navigator.vibrate?.(40);
  }
  R.myTurn = mine;
  document.title = (mine ? '🔔 Your turn · ' : '') + CATALOG[R.game.id].name + ' · Game Night';
  const key = R.viewKey;
  if (res && R.celebrated !== key) {
    R.celebrated = key;
    recordHistory(res);
    setTimeout(() => { if (R.viewKey === key) showVictory(res, ctx); }, res.delay ?? 1400);
  }
  gameOverBar(res);
}

function gameOverBar(res) {
  const main = $('.room-main');
  let bar = $('.over-bar', main);
  if (!res) { bar?.remove(); return; }
  if (!bar) { bar = h('div', { class: 'over-bar' }); main.appendChild(bar); }
  const host = isHost();
  bar.replaceChildren(h('b', null, '🏁 ', res.title || winnersText(res)),
    host ? h('div', { class: 'row gap' },
      h('button', { class: 'btn small green', onclick: playAgain }, '↻ Play again'),
      h('button', { class: 'btn small ghost', onclick: () => net.set(`rooms/${R.code}/game`, null) }, 'Lobby'))
      : h('small', { class: 'muted' }, 'Waiting for the host'));
}

function winnersText(res) {
  const w = res.winners || [];
  if (!w.length) return 'It’s a draw';
  if (w.includes(net.uid)) return w.length > 1 ? 'You win (team)!' : 'You win!';
  return `${w.map(nameOf).join(' & ')} win${w.length > 1 ? '' : 's'}`;
}

async function playAgain() {
  const g = R.game;
  const ms = memberList().filter((m) => online(m) && m.playing !== false).map((m) => m.uid);
  const meta = CATALOG[g.id];
  const players = ms.length >= meta.min && ms.length <= meta.max ? ms : g.players;
  startGame(g.id, g.opts, players);
}

function showVictory(res, ctx) {
  const w = res.winners || [];
  const mine = w.includes(net.uid);
  const host = isHost();
  celebrate({
    mine, emoji: res.emoji || (w.length ? '🏆' : '🤝'),
    title: res.title || winnersText(res),
    sub: res.sub,
    winners: w.map((u) => ({ name: nameOf(u), av: R.members[u]?.av })),
    rows: res.scores ? Object.entries(res.scores).sort((a, b) => (res.low ? a[1] - b[1] : b[1] - a[1]))
      .map(([u, v]) => [nameOf(u) + (u === net.uid ? ' (you)' : ''), String(v), w.includes(u)]) : res.rows || [],
    actions: host ? [{ label: '↻ Play again', kind: 'green', onClick: playAgain }, { label: 'Lobby', kind: 'ghost', onClick: () => net.set(`rooms/${R.code}/game`, null) }]
      : [{ label: 'Nice!', kind: 'blue' }],
  });
}

// Service worker for install + offline shell
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

boot();
