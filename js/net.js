// Networking layer. Two interchangeable back ends with the same API:
//   FirebaseNet – Firebase Realtime Database (online play across the world)
//   LocalNet    – localStorage + BroadcastChannel (demo mode, tabs on one device)
//
// API (paths are like "rooms/ABCDE/players"):
//   net.uid, net.connected
//   get(path) → Promise<value|null>
//   set(path, value) / update(path, obj) / remove(path) → Promise
//   push(path, value) → Promise<key>
//   on(path, cb, {limitToLast}) → unsubscribe()
//   tx(path, fn) → Promise<{committed, val}>   (fn may return undefined to abort)
//   presence(pathToOnlineFlag) → stop()
//   now() → server-corrected time in ms
//   onConnection(cb)

import { FIREBASE_CONFIG, FIREBASE_SDK_VERSION } from './config.js';

export function hasFirebaseConfig() {
  const c = FIREBASE_CONFIG || {};
  return !!(c.apiKey && !/^PASTE/i.test(c.apiKey) && c.databaseURL && c.projectId);
}

export async function createNet(mode) {
  return mode === 'online' ? FirebaseNet.create() : LocalNet.create();
}

/** Turn Firebase error codes into instructions a person can act on. */
export function explainNetError(e) {
  const msg = String((e && (e.code || e.message)) || e);
  if (/operation-not-allowed|admin-restricted-operation/.test(msg))
    return 'Anonymous sign-in is switched off. In the Firebase console open Authentication → Sign-in method and enable Anonymous.';
  if (/api-key-not-valid|invalid-api-key/.test(msg))
    return 'The apiKey in js/config.js is not valid. Copy the config again from Project settings → Your apps.';
  if (/Database URL|databaseURL/i.test(msg))
    return 'databaseURL is missing from js/config.js. Copy it from the Realtime Database page in the Firebase console.';
  if (/PERMISSION_DENIED|permission_denied/i.test(msg))
    return 'The database refused access. Paste database.rules.json into Realtime Database → Rules and publish.';
  if (/Failed to fetch|NetworkError|Load failed|dynamically imported/i.test(msg))
    return 'Could not download the Firebase library. Check the internet connection.';
  return msg;
}

// ───────────────────────────────── Firebase ─────────────────────────────────

class FirebaseNet {
  static async create() {
    const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}/`;
    const [appMod, authMod, dbMod] = await Promise.all([
      import(base + 'firebase-app.js'),
      import(base + 'firebase-auth.js'),
      import(base + 'firebase-database.js'),
    ]);
    const app = appMod.initializeApp(FIREBASE_CONFIG);
    const auth = authMod.getAuth(app);
    // Wait for the saved sign-in to load so a returning player keeps the same ID
    // (and their seat in any game in progress).
    if (typeof auth.authStateReady === 'function') await auth.authStateReady();
    else await new Promise((resolve) => { const off = authMod.onAuthStateChanged(auth, () => { off(); resolve(); }); });
    const user = auth.currentUser || (await authMod.signInAnonymously(auth)).user;
    const db = dbMod.getDatabase(app);
    const net = new FirebaseNet(dbMod, db, user.uid);
    dbMod.onValue(dbMod.ref(db, '.info/serverTimeOffset'), (s) => { net.offset = s.val() || 0; });
    dbMod.onValue(dbMod.ref(db, '.info/connected'), (s) => {
      net.connected = !!s.val();
      for (const cb of net.connCbs) cb(net.connected);
    });
    return net;
  }

  constructor(m, db, uid) {
    this.kind = 'online';
    this.m = m; this.db = db; this.uid = uid;
    this.offset = 0; this.connected = true; this.connCbs = new Set();
  }

  ref(p) { return this.m.ref(this.db, p); }
  async get(p) { return (await this.m.get(this.ref(p))).val(); }
  set(p, v) { return this.m.set(this.ref(p), v); }
  update(p, v) { return this.m.update(this.ref(p), v); }
  remove(p) { return this.m.remove(this.ref(p)); }
  async push(p, v) { const r = this.m.push(this.ref(p)); await this.m.set(r, v); return r.key; }

  on(p, cb, opts = {}) {
    let q = this.ref(p);
    if (opts.limitToLast) q = this.m.query(q, this.m.limitToLast(opts.limitToLast));
    return this.m.onValue(q, (s) => cb(s.val()), (err) => console.error('listen failed', p, err));
  }

  async tx(p, fn) {
    const res = await this.m.runTransaction(this.ref(p), fn);
    return { committed: res.committed, val: res.snapshot.val() };
  }

  presence(p) {
    const r = this.ref(p);
    const stop = this.m.onValue(this.ref('.info/connected'), (s) => {
      if (!s.val()) return;
      this.m.onDisconnect(r).set(false).then(() => this.m.set(r, true)).catch(() => {});
    });
    return () => { stop(); this.m.onDisconnect(r).cancel().catch(() => {}); };
  }

  now() { return Date.now() + (this.offset || 0); }
  onConnection(cb) { this.connCbs.add(cb); return () => this.connCbs.delete(cb); }
}

// ───────────────────────────────── Local (demo) ─────────────────────────────

const LOCAL_KEY = 'gn_local_db_v1';

class LocalNet {
  static create() {
    let uid = sessionStorage.getItem('gn_local_uid');
    if (!uid) {
      uid = 'u' + Math.random().toString(36).slice(2, 10);
      sessionStorage.setItem('gn_local_uid', uid);
    }
    return new LocalNet(uid);
  }

  constructor(uid) {
    this.kind = 'demo';
    this.uid = uid;
    this.connected = true;
    this.listeners = new Set();
    this.bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('gn_local') : null;
    if (this.bc) this.bc.onmessage = () => this._fireSoon();
    addEventListener('storage', (e) => { if (e.key === LOCAL_KEY) this._fireSoon(); });
    this._pending = false;
  }

  _load() {
    try { return JSON.parse(localStorage.getItem(LOCAL_KEY)) || {}; } catch { return {}; }
  }
  _save(db) {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(db));
    if (this.bc) this.bc.postMessage(1);
    this._fireSoon();
  }
  static _split(p) { return String(p).split('/').filter(Boolean); }
  static _get(db, p) {
    let cur = db;
    for (const k of LocalNet._split(p)) { if (cur == null || typeof cur !== 'object') return null; cur = cur[k]; }
    return cur === undefined ? null : cur;
  }
  static _set(db, p, val) {
    const keys = LocalNet._split(p);
    if (!keys.length) return val ?? {};
    const stack = [];
    let cur = db;
    for (let i = 0; i < keys.length - 1; i++) {
      if (cur[keys[i]] == null || typeof cur[keys[i]] !== 'object') cur[keys[i]] = {};
      stack.push([cur, keys[i]]);
      cur = cur[keys[i]];
    }
    const last = keys[keys.length - 1];
    if (val === null || val === undefined) delete cur[last];
    else cur[last] = JSON.parse(JSON.stringify(val));
    // prune empty parents, like Firebase does
    for (let i = stack.length - 1; i >= 0; i--) {
      const [parent, key] = stack[i];
      if (parent[key] && typeof parent[key] === 'object' && !Object.keys(parent[key]).length) delete parent[key];
    }
    return db;
  }

  _fireSoon() {
    if (this._pending) return;
    this._pending = true;
    setTimeout(() => { this._pending = false; this._fire(); }, 0);
  }
  _fire() {
    const db = this._load();
    for (const l of this.listeners) this._deliver(l, db);
  }
  _deliver(l, db) {
    let v = LocalNet._get(db, l.path);
    if (v && l.limit && typeof v === 'object') {
      const keys = Object.keys(v).sort().slice(-l.limit);
      v = Object.fromEntries(keys.map((k) => [k, v[k]]));
    }
    const s = JSON.stringify(v ?? null);
    if (s === l.last) return;
    l.last = s;
    try { l.cb(v == null ? null : JSON.parse(s)); } catch (e) { console.error(e); }
  }

  async get(p) { const v = LocalNet._get(this._load(), p); return v == null ? null : JSON.parse(JSON.stringify(v)); }
  async set(p, v) { this._save(LocalNet._set(this._load(), p, v)); }
  async update(p, obj) {
    let db = this._load();
    for (const [k, v] of Object.entries(obj)) db = LocalNet._set(db, `${p}/${k}`, v);
    this._save(db);
  }
  async remove(p) { this._save(LocalNet._set(this._load(), p, null)); }
  async push(p, v) {
    const key = Date.now().toString(36).padStart(10, '0') + Math.random().toString(36).slice(2, 8);
    await this.set(`${p}/${key}`, v);
    return key;
  }
  on(p, cb, opts = {}) {
    const l = { path: p, cb, limit: opts.limitToLast || 0, last: undefined };
    this.listeners.add(l);
    setTimeout(() => { if (this.listeners.has(l)) this._deliver(l, this._load()); }, 0);
    return () => this.listeners.delete(l);
  }
  async tx(p, fn) {
    const db = this._load();
    const cur = LocalNet._get(db, p);
    const next = fn(cur == null ? null : JSON.parse(JSON.stringify(cur)));
    if (next === undefined) return { committed: false, val: cur };
    this._save(LocalNet._set(db, p, next));
    return { committed: true, val: next };
  }
  presence(p) {
    this.set(p, true);
    const off = () => { this.set(p, false); };
    addEventListener('pagehide', off);
    return () => removeEventListener('pagehide', off);
  }
  now() { return Date.now(); }
  onConnection() { return () => {}; }
}

export { FirebaseNet, LocalNet };
