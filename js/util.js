// Small helpers shared by the app and the game engines (no DOM access here).

/** Uniform random integer in [0, n) using the platform CSPRNG. */
export function randInt(n) {
  if (n <= 1) return 0;
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / n) * n;
  let x;
  do { crypto.getRandomValues(buf); x = buf[0]; } while (x >= limit);
  return x % n;
}

/** Deterministic RNG with the same signature as randInt (for tests). */
export function seeded(seed) {
  let a = seed >>> 0;
  return (n) => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
}

export function shuffle(arr, rng = randInt) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function makeCode(len = 5, rng = randInt) {
  let s = '';
  for (let i = 0; i < len; i++) s += CODE_CHARS[rng(CODE_CHARS.length)];
  return s;
}

/** Remove the first occurrence of item; returns true if found. */
export function removeOne(arr, item) {
  const i = arr.indexOf(item);
  if (i < 0) return false;
  arr.splice(i, 1);
  return true;
}

/** Remove every item of `items` (multiset) from arr; returns false (and leaves arr untouched) if any is missing. */
export function removeAll(arr, items) {
  const copy = arr.slice();
  for (const it of items) if (!removeOne(copy, it)) return false;
  arr.length = 0;
  arr.push(...copy);
  return true;
}

/** Throw an error whose message is safe to show to players. */
export function fail(msg) {
  const e = new Error(msg);
  e.userFacing = true;
  throw e;
}

export function countBy(arr, fn = (x) => x) {
  const m = {};
  for (const x of arr) { const k = fn(x); m[k] = (m[k] || 0) + 1; }
  return m;
}

export const sum = (arr) => arr.reduce((a, b) => a + b, 0);
