// Game Night — app shell: home, rooms, lobby, chat, call link, and the game screen.
import { APP_NAME } from './config.js';
import { createNet, hasFirebaseConfig, explainNetError } from './net.js';
import { h, toast, sheet, confirmBox, chime, buzz, nameify, closeSheet } from './ui.js';
import { makeCode, randInt } from './util.js';
import { GAMES, GAME_LIST, defaultOptions } from './games/index.js';

const $app = document.getElementById('app');

const S = {
  net: null,
  netError: null,
  name: localStorage.getItem('gn_name') || '',
  sound: localStorage.getItem('gn_sound') !== 'off',
  code: null,
  meta: null,
  players: {},
  game: null,
  gameState: null,
  gameKey: null, // `${startedAt}:${v}` of the parsed state
  scores: {},
  chat: [],
  chatLoaded: false,
  lastChatKey: '',
  unread: 0,
  chatOpen: false,
  subs: [],
  shell: null,
  mounted: null, // startedAt of the game view currently mounted
  wasMyTurn: false,
  hiddenResult: null,
  busy: false,
  renderQueued: false,
};

// ───────────────────────────── boot & routing ─────────────────────────────

async function boot() {
  const q = new URLSearchParams(location.search).get('room');
  if (q && !location.hash) history.replaceState(null, '', location.pathname + '#/r/' + q.toUpperCase());

  const wantOnline = hasFirebaseConfig() && localStorage.getItem('gn_mode') !== 'demo';
  try {
    S.net = await createNet(wantOnline ? 'online' : 'demo');
  } catch (e) {
    console.error(e);
    S.netError = explainNetError(e);
    S.net = await createNet('demo');
  }
  S.net.onConnection((ok) => {
    const b = document.querySelector('.conn');
    if (b) b.hidden = ok;
  });
  addEventListener('hashchange', route);
  route();
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

function route() {
  const m = location.hash.match(/^#\/r\/([A-Za-z0-9]{4,8})$/);
  if (m) {
    const code = m[1].toUpperCase();
    if (!S.name) { leaveRoomSubs(); renderHome(code); return; }
    if (S.code !== code) enterRoom(code);
    else renderRoom();
  } else {
    leaveRoomSubs();
    renderHome();
  }
}

// ───────────────────────────── home ─────────────────────────────

function renderHome(pendingCode = '') {
  document.title = APP_NAME;
  const nameIn = h('input.text', { id: 'name', maxlength: '20', value: S.name, placeholder: 'What should friends call you?', autocomplete: 'nickname' });
  const codeIn = h('input.text.code-in', {
    maxlength: '5', value: pendingCode, placeholder: 'CODE', autocomplete: 'off', autocapitalize: 'characters',
    spellcheck: 'false', 'aria-label': 'Room code',
    oninput: () => { codeIn.value = codeIn.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); },
  });
  const saveName = () => {
    const n = nameIn.value.trim().slice(0, 20);
    if (!n) { toast('Type your name first.'); nameIn.focus(); return false; }
    S.name = n;
    localStorage.setItem('gn_name', n);
    return true;
  };
  const demo = S.net.kind === 'demo';
  const switchMode = hasFirebaseConfig()
    ? h('button.linkish', {
      onclick: () => { localStorage.setItem('gn_mode', demo ? 'online' : 'demo'); location.reload(); },
    }, demo ? 'Switch to online play' : 'Switch to demo mode (this device only)')
    : null;

  $app.replaceChildren(h('div.home', null,
    h('header.home-head', null,
      h('div.striker.big', { 'aria-hidden': 'true' }),
      h('h1', null, APP_NAME),
      h('p.tagline', null, 'Cards, chess and board games with your friends, wherever they are.')),
    S.netError ? h('div.notice.err', null, h('b', null, 'Online play isn’t working. '), S.netError) : null,
    demo ? h('div.notice', null, h('b', null, 'Demo mode. '),
      hasFirebaseConfig() ? 'Rooms stay on this device.' : 'Online play isn’t set up yet, so rooms stay on this device. Open this page in a second tab to try a game against yourself.') : null,
    h('label.field', null, h('span', null, 'Your name'), nameIn),
    h('button.btn.big', { onclick: async (e) => { if (!saveName()) return; e.target.disabled = true; await createRoom(); e.target.disabled = false; } }, 'Create a room'),
    h('div.or', null, h('span', null, 'or join a friend’s room')),
    h('form.join', {
      onsubmit: (e) => {
        e.preventDefault();
        if (!saveName()) return;
        const c = codeIn.value.trim().toUpperCase();
        if (c.length < 4) { toast('Room codes have 5 letters or numbers.'); codeIn.focus(); return; }
        if (location.hash === `#/r/${c}`) route(); else location.hash = `#/r/${c}`;
      },
    }, codeIn, h('button.btn.dark', { type: 'submit' }, 'Join')),
    h('footer.home-foot', null, switchMode)));
  if (pendingCode) nameIn.focus();
}

async function createRoom() {
  try {
    for (let i = 0; i < 8; i++) {
      const code = makeCode(5);
      const meta = { createdAt: S.net.now(), hostUid: S.net.uid, gameId: GAME_LIST[0].meta.id, options: defaultOptions(GAME_LIST[0]), callUrl: '' };
      const res = await S.net.tx(`rooms/${code}/meta`, (cur) => (cur === null ? meta : undefined));
      if (res.committed && res.val && res.val.hostUid === S.net.uid) { location.hash = `#/r/${code}`; return; }
    }
    toast('Could not create a room. Try again.');
  } catch (e) {
    console.error(e);
    toast(explainNetError(e), 6000);
  }
}

// ───────────────────────────── room lifecycle ─────────────────────────────

function leaveRoomSubs() {
  for (const off of S.subs) { try { off(); } catch { /* ignore */ } }
  S.subs = [];
  if (S.mounted && S.game && GAMES[S.game.gameId]) GAMES[S.game.gameId].reset?.();
  Object.assign(S, {
    code: null, meta: null, players: {}, game: null, gameState: null, gameKey: null, scores: {},
    chat: [], chatLoaded: false, lastChatKey: '', unread: 0, chatOpen: false, shell: null, mounted: null,
    wasMyTurn: false, hiddenResult: null,
  });
  closeSheet();
}

async function enterRoom(code) {
  leaveRoomSubs();
  $app.replaceChildren(h('div.splash', null, h('div.striker'), h('p', null, `Opening room ${code}…`)));
  let meta;
  try { meta = await S.net.get(`rooms/${code}/meta`); } catch (e) { toast(explainNetError(e), 6000); location.hash = ''; return; }
  if (!meta) { toast(`There is no room ${code}. Check the code with your friend.`, 4000); location.hash = ''; return; }
  S.code = code;
  S.meta = meta;
  const base = `rooms/${code}`;
  const uid = S.net.uid;
  try {
    const existing = await S.net.get(`${base}/players/${uid}`);
    await S.net.set(`${base}/players/${uid}`, {
      name: S.name, joinedAt: existing?.joinedAt || S.net.now(), online: true, sitOut: !!existing?.sitOut,
    });
    if (!existing) sysChat('joined the room');
  } catch (e) { toast(explainNetError(e), 6000); location.hash = ''; return; }

  S.subs.push(S.net.presence(`${base}/players/${uid}/online`));
  S.subs.push(S.net.on(`${base}/meta`, (v) => {
    if (!v) { toast('This room was closed.'); location.hash = ''; return; }
    S.meta = v; queueRender();
  }));
  S.subs.push(S.net.on(`${base}/players`, (v) => { S.players = v || {}; queueRender(); }));
  S.subs.push(S.net.on(`${base}/game`, (v) => { S.game = v; parseGame(); queueRender(); }));
  S.subs.push(S.net.on(`${base}/scores`, (v) => { S.scores = v || {}; queueRender(); }));
  S.subs.push(S.net.on(`${base}/chat`, (v) => onChat(v), { limitToLast: 80 }));
  queueRender();
}

async function leaveRoom() {
  if (!S.code) return;
  if (!(await confirmBox('Leave this room?', 'You can come back with the same code.', 'Leave'))) return;
  const code = S.code;
  const uid = S.net.uid;
  sysChat('left the room');
  const subs = S.subs;
  S.subs = [];
  for (const off of subs) { try { off(); } catch { /* ignore */ } }
  try { await S.net.remove(`rooms/${code}/players/${uid}`); } catch { /* ignore */ }
  location.hash = '';
}

function parseGame() {
  const g = S.game;
  if (!g || !GAMES[g.gameId]) { S.gameState = null; S.gameKey = null; return; }
  const key = `${g.startedAt}:${g.v}`;
  if (key === S.gameKey) return;
  try { S.gameState = JSON.parse(g.json); S.gameKey = key; } catch (e) { console.error(e); S.gameState = null; }
}

// ───────────────────────────── helpers ─────────────────────────────

function playersArr() {
  return Object.entries(S.players || {})
    .filter(([, p]) => p && p.name)
    .map(([uid, p]) => ({ uid, ...p }))
    .sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
}

function effectiveHost() {
  const ps = playersArr();
  const host = ps.find((p) => p.uid === S.meta?.hostUid);
  if (host && host.online !== false) return host.uid;
  const on = ps.find((p) => p.online !== false);
  return on ? on.uid : S.meta?.hostUid;
}
const amHost = () => effectiveHost() === S.net.uid;

function namesMap() {
  const names = { ...(S.game?.names || {}) };
  for (const p of playersArr()) names[p.uid] = p.name;
  return names;
}

function onlineMap() {
  const on = {};
  for (const [uid, p] of Object.entries(S.players || {})) on[uid] = !!(p && p.name && p.online !== false);
  for (const uid of S.game?.seats || []) if (!(uid in on)) on[uid] = false;
  return on;
}

function gameOptions(G) {
  const opts = { ...defaultOptions(G) };
  if (S.meta && S.meta.gameId === G.meta.id) Object.assign(opts, S.meta.options || {});
  return opts;
}

const currentGame = () => (S.game ? GAMES[S.game.gameId] : null);

function queueRender() {
  if (S.renderQueued) return;
  S.renderQueued = true;
  requestAnimationFrame(() => { S.renderQueued = false; renderRoom(); });
}

// ───────────────────────────── chat ─────────────────────────────

function onChat(v) {
  const msgs = Object.entries(v || {}).map(([k, m]) => ({ k, ...m })).sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0));
  if (S.chatLoaded && !S.chatOpen && !isWide()) {
    S.unread += msgs.filter((m) => m.k > S.lastChatKey && m.uid !== S.net.uid && !m.sys).length;
  }
  S.chatLoaded = true;
  S.chat = msgs;
  if (msgs.length) S.lastChatKey = msgs[msgs.length - 1].k;
  renderChat();
  renderBar();
}

function sendChat(text) {
  text = String(text || '').trim().slice(0, 500);
  if (!text || !S.code) return;
  S.net.push(`rooms/${S.code}/chat`, { uid: S.net.uid, name: S.name, text, ts: S.net.now() })
    .catch((e) => toast(explainNetError(e)));
}

function sysChat(text) {
  if (!S.code) return;
  S.net.push(`rooms/${S.code}/chat`, { uid: S.net.uid, name: S.name, text, ts: S.net.now(), sys: true }).catch(() => {});
}

const isWide = () => matchMedia('(min-width: 980px)').matches;

function setChatOpen(open) {
  S.chatOpen = open;
  if (open) S.unread = 0;
  if (S.shell) S.shell.root.classList.toggle('chat-open', open);
  renderBar();
  if (open) {
    const list = S.shell?.chatList;
    if (list) list.scrollTop = list.scrollHeight;
    setTimeout(() => S.shell?.chatInput?.focus(), 60);
  }
}

function renderChat() {
  if (!S.shell) return;
  const list = S.shell.chatList;
  const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
  const fmtTime = (ts) => { try { return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
  list.replaceChildren(...(S.chat.length ? S.chat.map((m) => (m.sys
    ? h('li.msg.sys', null, `${m.name || 'Someone'} ${m.text}`)
    : h('li', { class: 'msg' + (m.uid === S.net.uid ? ' mine' : '') },
      h('span.msg-head', null, h('b', null, m.uid === S.net.uid ? 'You' : (m.name || 'Someone')), h('time', null, fmtTime(m.ts))),
      h('span.msg-text', null, m.text))))
    : [h('li.msg.sys', null, 'Say hi. Messages here are seen by everyone in the room.')]));
  if (nearBottom || S.chatOpen) list.scrollTop = list.scrollHeight;
}

// ───────────────────────────── call link ─────────────────────────────

function normUrl(raw) {
  let s = String(raw || '').trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  try {
    const u = new URL(s);
    if (!u.hostname.includes('.')) return null;
    return u.href;
  } catch { return null; }
}

function prettyUrl(u) {
  try { const x = new URL(u); return (x.hostname.replace(/^www\./, '') + x.pathname).replace(/\/$/, ''); } catch { return u; }
}

function joinCall() {
  const url = S.meta?.callUrl;
  if (!url) {
    if (amHost()) editCall(); else toast('No call link yet. Ask the host to add one.');
    return;
  }
  window.open(url, '_blank', 'noopener');
  toast('Opening the call. Come back here to play — the call keeps going.', 4000);
}

function editCall() {
  const input = h('input.text', { type: 'url', inputmode: 'url', placeholder: 'meet.google.com/abc-defg-hij', value: S.meta?.callUrl || '' });
  const save = async (u) => {
    await S.net.set(`rooms/${S.code}/meta/callUrl`, u);
    if (u) sysChat('set the call link');
    close();
  };
  const { close } = sheet('Call link', [
    h('p.sheet-text', null, 'Paste a meeting link from Google Meet, Zoom, WhatsApp, Discord or Jitsi. Everyone taps Join call, and the call keeps running in the background while you play.'),
    input,
    h('div.row.wrap', null,
      h('button.btn', { onclick: () => { const u = normUrl(input.value); if (!u) { toast('That doesn’t look like a link.'); return; } save(u); } }, 'Save link'),
      h('button.btn.ghost', { onclick: () => save(`https://meet.jit.si/GameNight-${S.code}-${makeCode(6)}`) }, 'Make a Jitsi room'),
      S.meta?.callUrl ? h('button.btn.ghost', { onclick: () => save('') }, 'Remove link') : null),
    h('p.fine', null, 'Jitsi asks whoever opens a new room first to sign in with Google, GitHub or Facebook. Everyone else just joins.'),
  ]);
}

// ───────────────────────────── invite ─────────────────────────────

async function invite() {
  const url = `${location.origin}${location.pathname}#/r/${S.code}`;
  const text = `Join my ${APP_NAME} room. Code: ${S.code}`;
  if (navigator.share) {
    try { await navigator.share({ title: APP_NAME, text, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(`${text}\n${url}`); toast('Invite copied. Paste it in your group chat.'); }
  catch { sheet('Invite friends', [h('p.sheet-text', null, text), h('input.text', { value: url, readonly: true, onfocus: (e) => e.target.select() })]); }
}

// ───────────────────────────── game actions ─────────────────────────────

async function act(action, { quiet = false } = {}) {
  if (!S.game || !S.code) return false;
  const G = GAMES[S.game.gameId];
  const startedAt = S.game.startedAt;
  let err = null;
  let finished = false;
  try {
    const res = await S.net.tx(`rooms/${S.code}/game`, (g) => {
      if (g === null) return null;
      err = null;
      finished = false;
      if (g.gameId !== G.meta.id || g.startedAt !== startedAt) { err = Object.assign(new Error('That game has already ended.'), { userFacing: true }); return undefined; }
      try {
        const st = JSON.parse(g.json);
        const was = !!G.result(st);
        const next = G.move(st, S.net.uid, action, { rng: randInt, now: S.net.now() });
        finished = !was && !!G.result(next);
        return { ...g, json: JSON.stringify(next), v: (g.v || 0) + 1 };
      } catch (e) { err = e; return undefined; }
    });
    if (err) {
      if (!quiet) toast(err.userFacing ? err.message : `Something went wrong: ${err.message}`);
      if (!err.userFacing) console.error(err);
      return false;
    }
    if (res.committed && finished && res.val) await recordResult(G, JSON.parse(res.val.json));
    return res.committed;
  } catch (e) {
    if (!quiet) toast(explainNetError(e), 5000);
    return false;
  }
}

async function recordResult(G, st) {
  const r = G.result(st);
  if (!r) return;
  const names = namesMap();
  for (const uid of r.winners || []) {
    await S.net.tx(`rooms/${S.code}/scores/${uid}`, (c) => (c || 0) + 1).catch(() => {});
  }
  const text = r.winners && r.winners.length
    ? `${r.winners.map((u) => names[u] || 'Someone').join(' & ')} won ${G.meta.name}`
    : `${G.meta.name} ended in a draw`;
  S.net.push(`rooms/${S.code}/chat`, { uid: S.net.uid, name: '🏆', text, ts: S.net.now(), sys: true }).catch(() => {});
}

async function startGame() {
  const G = GAMES[S.meta.gameId];
  if (!G) return;
  const seated = playersArr().filter((p) => p.online !== false && !p.sitOut);
  if (seated.length < G.meta.minPlayers) { toast(`${G.meta.name} needs at least ${G.meta.minPlayers} players.`); return; }
  const players = seated.slice(0, G.meta.maxPlayers).map((p) => ({ uid: p.uid, name: p.name }));
  let state;
  try { state = G.setup(players, gameOptions(G), { rng: randInt, now: S.net.now() }); }
  catch (e) { toast(e.message); return; }
  await S.net.set(`rooms/${S.code}/game`, {
    gameId: G.meta.id, json: JSON.stringify(state), v: 1, startedAt: S.net.now(),
    seats: players.map((p) => p.uid), names: Object.fromEntries(players.map((p) => [p.uid, p.name])),
  });
  sysChat(`started ${G.meta.name}`);
}

async function endGame() {
  if (!(await confirmBox('End this game?', 'Everyone goes back to the lobby.', 'End game'))) return;
  closeSheet();
  await S.net.remove(`rooms/${S.code}/game`);
}

async function removeFromGame() {
  const G = currentGame();
  if (!G || !S.gameState) return;
  const names = namesMap();
  const online = onlineMap();
  const seats = S.game.seats || [];
  sheet('Remove a player', [
    h('p.sheet-text', null, 'Use this when someone dropped out. Their cards or pieces leave the game and play continues without them.'),
    h('div.choices', null, seats.filter((u) => u !== S.net.uid).map((u) => h('button.choice', {
      onclick: async () => {
        closeSheet();
        if (!(await confirmBox(`Remove ${names[u] || 'this player'}?`, 'This can’t be undone for this game.', 'Remove'))) return;
        await S.net.tx(`rooms/${S.code}/game`, (g) => {
          if (g === null) return null;
          const st = JSON.parse(g.json);
          const next = G.removePlayer ? G.removePlayer(st, u, { rng: randInt, now: S.net.now() }) : st;
          return { ...g, json: JSON.stringify(next), v: (g.v || 0) + 1 };
        });
      },
    }, h('span', null, names[u] || 'Player'), h('small', null, online[u] ? 'online' : 'offline')))),
  ]);
}

// ───────────────────────────── room rendering ─────────────────────────────

function buildShell() {
  const chatList = h('ol.chat-list', { 'aria-live': 'polite' });
  const chatInput = h('input.text', { placeholder: 'Message', maxlength: '500', 'aria-label': 'Chat message', enterkeyhint: 'send' });
  const chatForm = h('form.chat-form', {
    onsubmit: (e) => { e.preventDefault(); sendChat(chatInput.value); chatInput.value = ''; },
  }, chatInput, h('button.btn.small', { type: 'submit' }, 'Send'));
  const quick = h('div.chat-quick', null, ['👍', '😂', '😮', '😡', '🎉', 'GG'].map((e) =>
    h('button', { type: 'button', onclick: () => sendChat(e), 'aria-label': `Send ${e}` }, e)));
  const chat = h('aside.chat', { 'aria-label': 'Chat' },
    h('div.chat-head', null, h('h2', null, 'Chat'), h('button.icon-btn.chat-close', { 'aria-label': 'Close chat', onclick: () => setChatOpen(false) }, '✕')),
    chatList, quick, chatForm);
  const bar = h('header.bar');
  const main = h('main.room-main');
  const conn = h('div.conn', { hidden: true }, 'Reconnecting…');
  const root = h('div.room', null, bar, conn, main, chat, h('div.scrim', { onclick: () => setChatOpen(false) }));
  S.shell = { root, bar, main, chat, chatList, chatInput };
  $app.replaceChildren(root);
  conn.hidden = S.net.connected !== false;
  renderChat();
}

function renderRoom() {
  if (!S.code || !S.meta) return;
  if (!S.shell || !S.shell.root.isConnected) buildShell();
  renderBar();
  if (S.game && S.gameState && GAMES[S.game.gameId]) renderGameScreen();
  else renderLobby();
}

function renderBar() {
  if (!S.shell) return;
  const G = currentGame();
  const inGame = !!(G && S.gameState);
  const callSet = !!S.meta?.callUrl;
  S.shell.bar.replaceChildren(
    h('button.icon-btn', { 'aria-label': 'Menu', onclick: openMenu }, h('span.burger', null, h('i'), h('i'), h('i'))),
    h('div.bar-title', null,
      h('b', null, inGame ? G.meta.name : 'Lobby'),
      h('small', null, `Room ${S.code}`)),
    h('button', { class: 'bar-btn' + (callSet ? ' live' : ''), onclick: joinCall, 'aria-label': callSet ? 'Join call' : 'Call link' }, callSet ? 'Call' : '+ Call'),
    h('button.bar-btn.chat-btn', { onclick: () => setChatOpen(!S.chatOpen), 'aria-label': `Chat${S.unread ? `, ${S.unread} unread` : ''}` },
      'Chat', S.unread ? h('span.badge', null, S.unread > 9 ? '9+' : S.unread) : null));
}

function codeCoins(code) {
  return h('div.code-coins', { 'aria-label': `Room code ${code.split('').join(' ')}` }, code.split('').map((c) => h('span', { 'aria-hidden': 'true' }, c)));
}

const baseline = () => h('div.baseline', { 'aria-hidden': 'true' });

function renderLobby() {
  if (S.mounted) { const prev = S.mountedGame && GAMES[S.mountedGame]; prev?.reset?.(); S.mounted = null; }
  document.title = APP_NAME;
  S.wasMyTurn = false;
  const ps = playersArr();
  const hostUid = effectiveHost();
  const host = amHost();
  const G = GAMES[S.meta.gameId] || GAME_LIST[0];
  const opts = gameOptions(G);
  const seated = ps.filter((p) => p.online !== false && !p.sitOut);
  const me = S.players[S.net.uid] || {};
  const tooFew = seated.length < G.meta.minPlayers;
  const tooMany = seated.length > G.meta.maxPlayers;

  const playerRow = (p) => h('li', { class: 'prow' + (p.online === false ? ' off' : '') },
    h('span', { class: 'dot' + (p.online === false ? '' : ' on'), 'aria-label': p.online === false ? 'offline' : 'online' }),
    h('span.pname', null, p.name, p.uid === S.net.uid ? h('small', null, ' (you)') : null),
    p.uid === hostUid ? h('span.tag.host', null, 'host') : null,
    p.sitOut ? h('span.tag', null, 'watching') : null,
    S.scores[p.uid] ? h('span.tag.wins', null, `${S.scores[p.uid]} win${S.scores[p.uid] > 1 ? 's' : ''}`) : null,
    host && p.uid !== S.net.uid && p.online === false
      ? h('button.linkish', { onclick: () => S.net.remove(`rooms/${S.code}/players/${p.uid}`) }, 'Remove') : null);

  const tiles = h('div.tiles', { role: host ? 'radiogroup' : null, 'aria-label': 'Games' }, GAME_LIST.map((g) => {
    const on = g.meta.id === G.meta.id;
    return h('button', {
      class: 'tile' + (on ? ' on' : ''), role: host ? 'radio' : null, 'aria-checked': host ? String(on) : null,
      disabled: !host && !on, 'aria-disabled': host ? null : 'true',
      onclick: host && !on ? () => S.net.update(`rooms/${S.code}/meta`, { gameId: g.meta.id, options: defaultOptions(g) }) : null,
    },
    h('b', null, g.meta.name),
    h('small', null, g.meta.minPlayers === g.meta.maxPlayers ? `${g.meta.minPlayers} players` : `${g.meta.minPlayers}–${g.meta.maxPlayers} players`));
  }));

  const optEls = (G.meta.options || []).filter((o) => !o.when || o.when(opts)).map((o) => {
    if (o.type === 'toggle') {
      return h('label.opt', null,
        h('input', { type: 'checkbox', checked: !!opts[o.key], disabled: !host,
          onchange: (e) => S.net.set(`rooms/${S.code}/meta/options/${o.key}`, e.target.checked) }),
        h('span', null, o.label));
    }
    return h('label.opt', null, h('span', null, o.label),
      h('select', { disabled: !host, onchange: (e) => S.net.set(`rooms/${S.code}/meta/options/${o.key}`, e.target.value) },
        o.choices.map(([v, label]) => h('option', { value: v, selected: String(opts[o.key]) === v }, label))));
  });

  const callSet = !!S.meta.callUrl;
  S.shell.main.replaceChildren(h('div.lobby', null,
    h('section.lobby-top', null,
      h('p.kicker', null, 'Room code'),
      codeCoins(S.code),
      h('div.row.center', null, h('button.btn.ghost', { onclick: invite }, 'Invite friends'))),
    baseline(),
    h('section', null,
      h('h2', null, 'Voice & video'),
      callSet ? h('p.call-url', null, prettyUrl(S.meta.callUrl))
        : h('p.note', null, host ? 'Add a meeting link so everyone can talk while you play.' : 'No call link yet. The host can add one.'),
      h('div.row.wrap', null,
        callSet ? h('button.btn', { onclick: joinCall }, 'Join call') : null,
        host ? h('button.btn.ghost', { onclick: editCall }, callSet ? 'Change link' : 'Add call link') : null)),
    baseline(),
    h('section', null,
      h('h2', null, `Players (${ps.length})`),
      h('ul.plist', null, ps.map(playerRow)),
      h('label.opt.me', null,
        h('input', { type: 'checkbox', checked: !me.sitOut, onchange: (e) => S.net.set(`rooms/${S.code}/players/${S.net.uid}/sitOut`, !e.target.checked) }),
        h('span', null, 'I’m playing the next game'))),
    baseline(),
    h('section', null,
      h('h2', null, 'Game'),
      tiles,
      h('p.blurb', null, G.meta.blurb),
      optEls.length ? h('div.opts', null, optEls) : null,
      h('div.start', null,
        host
          ? h('button.btn.big', { disabled: tooFew, onclick: startGame }, `Start ${G.meta.name}`)
          : h('p.note', null, `Waiting for ${namesMap()[hostUid] || 'the host'} to start.`),
        tooFew ? h('p.fine', null, `${G.meta.name} needs ${G.meta.minPlayers}+ players; ${seated.length} ready.`) : null,
        tooMany ? h('p.fine', null, `Only the first ${G.meta.maxPlayers} play; others watch.`) : null,
        h('button.linkish', { onclick: () => showRules(G) }, `How to play ${G.meta.name}`)))));
}

function renderGameScreen() {
  const G = GAMES[S.game.gameId];
  const st = S.gameState;
  const main = S.shell.main;
  if (S.mounted !== S.game.startedAt || !main.querySelector('.game-root')) {
    G.reset?.();
    S.mounted = S.game.startedAt;
    S.mountedGame = G.meta.id;
    S.hiddenResult = null;
    main.replaceChildren(h('div.game-root'), h('div.result-slot'));
  }
  const names = namesMap();
  const vm = {
    state: st,
    gameKey: S.game.startedAt,
    me: S.net.uid,
    names,
    online: onlineMap(),
    act: (a, o) => act(a, o),
    now: () => S.net.now(),
    fmt: (t) => nameify(t, names),
    host: amHost(),
  };
  try { G.render(main.querySelector('.game-root'), vm); }
  catch (e) { console.error(e); main.querySelector('.game-root').replaceChildren(h('p.notice.err', null, `This game hit a problem: ${e.message}`)); }

  // whose turn?
  const mine = G.toAct(st).includes(S.net.uid);
  if (mine && !S.wasMyTurn) { if (S.sound) chime(); buzz(); }
  S.wasMyTurn = mine;
  document.title = mine ? `● Your turn — ${APP_NAME}` : APP_NAME;

  // result card
  const slot = main.querySelector('.result-slot');
  const r = G.result(st);
  if (r && S.hiddenResult !== S.game.startedAt) {
    const host = amHost();
    const won = (r.winners || []).includes(S.net.uid);
    slot.replaceChildren(h('div', { class: 'result' + (won ? ' won' : '') },
      h('h2', null, r.winners && r.winners.length ? `${r.winners.map((u) => (u === S.net.uid ? 'You' : names[u] || 'Someone')).join(' & ')} ${r.winners.length === 1 && r.winners[0] !== S.net.uid ? 'wins' : 'win'}!` : 'Draw'),
      h('p', null, G.describe ? G.describe(st, names) : ''),
      h('div.row.wrap', null,
        host ? h('button.btn', { onclick: startGame }, 'Play again') : null,
        host ? h('button.btn.ghost', { onclick: () => S.net.remove(`rooms/${S.code}/game`) }, 'Back to lobby') : h('p.fine', null, 'The host can start another game.'),
        h('button.btn.ghost', { onclick: () => { S.hiddenResult = S.game.startedAt; slot.replaceChildren(); } }, 'See the table'))));
  } else if (!r) slot.replaceChildren();
}

// ───────────────────────────── menu & rules ─────────────────────────────

function openMenu() {
  const G = currentGame();
  const inGame = !!(G && S.gameState);
  const RG = G || GAMES[S.meta?.gameId];
  const item = (label, fn, cls = '') => h('button', { class: 'menu-item ' + cls, onclick: () => { closeSheet(); fn(); } }, label);
  sheet('Menu', [
    RG ? item(`How to play ${RG.meta.name}`, () => showRules(RG)) : null,
    item('Invite friends', invite),
    item(S.meta?.callUrl ? 'Join the call' : 'Call link', joinCall),
    item(S.sound ? 'Turn sounds off' : 'Turn sounds on', () => {
      S.sound = !S.sound; localStorage.setItem('gn_sound', S.sound ? 'on' : 'off'); toast(S.sound ? 'Sounds on' : 'Sounds off');
    }),
    inGame && amHost() ? item('Remove a player from this game', removeFromGame) : null,
    inGame && amHost() ? item('End game and go to the lobby', endGame) : null,
    item('Leave room', leaveRoom, 'danger'),
  ]);
}

function showRules(G) {
  sheet(`How to play ${G.meta.name}`, h('ul.rules', null, (G.meta.rules || []).map((r) => h('li', null, r))));
}

// keep the wide layout's chat badge in sync on resize
addEventListener('resize', () => { if (isWide() && S.unread) { S.unread = 0; renderBar(); } });

boot();
