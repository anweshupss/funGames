// Back ends with one API: Firebase Realtime Database (online play) and a
// localStorage demo (several tabs on one device). Paths and the chat message
// shape match database.rules.json: everything lives under rooms/<code>.
import { FIREBASE_CONFIG, FIREBASE_SDK_VERSION } from './config.js';

const params = new URLSearchParams(location.search);

export function configured() {
  const c = FIREBASE_CONFIG || {};
  return !!(c.apiKey && c.projectId && c.databaseURL && !/YOUR_/.test(c.apiKey));
}

export async function createNet() {
  if (configured() && !params.has('demo')) return FirebaseNet.create();
  return new DemoNet();
}

export function friendlyError(e) {
  const msg = String(e?.message || e);
  if (/admin-restricted|operation-not-allowed/i.test(msg))
    return 'Anonymous sign-in is switched off. In Firebase: Authentication → Sign-in method → Anonymous → Enable.';
  if (/api-key-not-valid|invalid-api-key/i.test(msg)) return 'The Firebase apiKey in js/config.js is not valid.';
  if (/unauthorized-domain|requests-from-referer/i.test(msg))
    return 'This site is not authorised in Firebase. Add its domain under Authentication → Settings → Authorized domains.';
  if (/Database URL|databaseURL/i.test(msg)) return 'databaseURL is missing from js/config.js.';
  if (/PERMISSION_DENIED|permission_denied/i.test(msg)) return 'The database refused access. Publish database.rules.json in Realtime Database → Rules.';
  if (/Failed to fetch|NetworkError|Load failed|dynamically imported/i.test(msg)) return 'No connection. Check the internet and try again.';
  return msg;
}

const TS = { '.sv': 'timestamp' };

// ───────────────────────────── Firebase ─────────────────────────────
class FirebaseNet {
  static async create() {
    const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}/`;
    const [A, U, D] = await Promise.all([
      import(base + 'firebase-app.js'),
      import(base + 'firebase-auth.js'),
      import(base + 'firebase-database.js'),
    ]);
    // ?as=2 gives a second identity on the same device, for testing.
    const name = params.get('as') ? 'player-' + params.get('as') : undefined;
    const app = name ? A.initializeApp(FIREBASE_CONFIG, name) : A.initializeApp(FIREBASE_CONFIG);
    const auth = U.getAuth(app);
    const cred = await U.signInAnonymously(auth);
    const net = new FirebaseNet(D, D.getDatabase(app), cred.user.uid);
    D.onValue(D.ref(net.db, '.info/serverTimeOffset'), (s) => { net.offset = s.val() || 0; });
    D.onValue(D.ref(net.db, '.info/connected'), (s) => {
      net.connected = !!s.val();
      net.connCbs.forEach((f) => f(net.connected));
      if (net.connected) net.presences.forEach((p) => net._arm(p));
    });
    return net;
  }
  constructor(D, db, uid) {
    Object.assign(this, { D, db, uid, mode: 'online', offset: 0, connected: false, connCbs: new Set(), presences: new Set() });
  }
  now() { return Date.now() + this.offset; }
  ts() { return this.D.serverTimestamp(); }
  r(p) { return this.D.ref(this.db, p); }
  sub(path, cb, { limit } = {}) {
    const q = limit ? this.D.query(this.r(path), this.D.limitToLast(limit)) : this.r(path);
    return this.D.onValue(q, (snap) => cb(snap.val()), (err) => console.warn('sub', path, err));
  }
  async get(path) { return (await this.D.get(this.r(path))).val(); }
  set(path, v) { return this.D.set(this.r(path), v); }
  update(path, v) { return this.D.update(this.r(path), v); }
  push(path, v) { return this.D.push(this.r(path), v); }
  remove(path) { return this.D.remove(this.r(path)); }
  async tx(path, fn) {
    const res = await this.D.runTransaction(this.r(path), (cur) => {
      if (cur === null) return null; // cache not warm yet: Firebase retries with the server value
      return fn(cur);
    }, { applyLocally: false });
    return { committed: res.committed, value: res.snapshot.val() };
  }
  onConn(cb) { this.connCbs.add(cb); cb(this.connected); return () => this.connCbs.delete(cb); }
  // Marks <path>/online true while connected, false when the connection drops.
  presence(path) {
    const p = { path };
    this.presences.add(p);
    if (this.connected) this._arm(p);
    return () => { this.presences.delete(p); this.D.onDisconnect(this.r(path + '/online')).cancel(); };
  }
  _arm(p) {
    this.D.onDisconnect(this.r(p.path)).update({ online: false, seen: this.ts() });
    this.update(p.path, { online: true, seen: this.ts() }).catch(() => {});
  }
}

// ───────────────────────────── Demo (one device) ─────────────────────────────
const KEY = 'gn-demo-db';
function getAt(o, path) {
  for (const k of path.split('/').filter(Boolean)) { if (o == null || typeof o !== 'object') return null; o = o[k]; }
  return o === undefined ? null : o;
}
function setAt(root, path, v) {
  const ks = path.split('/').filter(Boolean);
  let o = root;
  for (let i = 0; i < ks.length - 1; i++) { if (typeof o[ks[i]] !== 'object' || o[ks[i]] === null) o[ks[i]] = {}; o = o[ks[i]]; }
  if (v === null || v === undefined) delete o[ks[ks.length - 1]]; else o[ks[ks.length - 1]] = v;
}
function stamp(v) {
  if (v && typeof v === 'object') {
    if (v['.sv'] === 'timestamp') return Date.now();
    const o = Array.isArray(v) ? [] : {};
    for (const [k, x] of Object.entries(v)) { const y = stamp(x); if (y !== null && y !== undefined) o[k] = y; }
    return o;
  }
  return v;
}

class DemoNet {
  constructor() {
    this.mode = 'demo';
    let uid = sessionStorage.getItem('gn-demo-uid');
    if (!uid) { uid = 'demo-' + Math.random().toString(36).slice(2, 9); sessionStorage.setItem('gn-demo-uid', uid); }
    this.uid = uid;
    this.subs = new Set();
    this.connected = true;
    this.presences = new Set();
    addEventListener('storage', (e) => { if (e.key === KEY) this._notify(); });
    addEventListener('pagehide', () => this.presences.forEach((p) => this._write(p + '/online', false)));
    setInterval(() => this.presences.forEach((p) => this._write(p + '/seen', Date.now())), 15000);
  }
  _load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
  _save(db) { localStorage.setItem(KEY, JSON.stringify(db)); this._notify(); }
  _write(path, v) { const db = this._load(); setAt(db, path, stamp(v)); this._save(db); }
  _notify() {
    const db = this._load();
    for (const s of this.subs) {
      let v = getAt(db, s.path);
      if (s.limit && v && typeof v === 'object') v = Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).slice(-s.limit));
      const j = JSON.stringify(v);
      if (j !== s.last) { s.last = j; s.cb(v === null ? null : JSON.parse(j)); }
    }
  }
  now() { return Date.now(); }
  ts() { return TS; }
  sub(path, cb, { limit } = {}) {
    const s = { path, cb, limit, last: undefined };
    this.subs.add(s);
    queueMicrotask(() => this._notify());
    return () => this.subs.delete(s);
  }
  async get(path) { return getAt(this._load(), path); }
  async set(path, v) { this._write(path, v); }
  async update(path, obj) {
    const db = this._load();
    for (const [k, v] of Object.entries(obj)) setAt(db, path + '/' + k, stamp(v));
    this._save(db);
  }
  async push(path, v) {
    const id = Date.now().toString(36).padStart(9, '0') + Math.random().toString(36).slice(2, 7);
    this._write(path + '/' + id, v);
    return { key: id };
  }
  async remove(path) { this._write(path, null); }
  async tx(path, fn) {
    const db = this._load();
    const cur = getAt(db, path);
    const nxt = fn(cur === null ? null : JSON.parse(JSON.stringify(cur)));
    if (nxt === undefined) return { committed: false, value: cur };
    setAt(db, path, stamp(nxt));
    this._save(db);
    return { committed: true, value: nxt };
  }
  onConn(cb) { cb(true); return () => {}; }
  presence(path) {
    this.presences.add(path);
    this.update(path, { online: true, seen: Date.now() });
    return () => this.presences.delete(path);
  }
}
