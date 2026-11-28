// Random-bot playthroughs: every game must finish without errors and keep its cards consistent.
import assert from 'node:assert/strict';
import { seeded } from '../js/util.js';

export function play(G, { players, opts = {}, seed = 1, pick, check, maxSteps = 20000, now = 0 }) {
  const rng = seeded(seed);
  let t = now;
  let s = G.setup(players, opts, { rng, now: t });
  let steps = 0, errs = 0;
  while (!G.result(s) && steps < maxSteps) {
    steps++;
    t += 1000;
    const acts = pick(s, rng, t);
    assert.ok(acts && acts.length, `no action available at step ${steps} (phase ${s.phase})`);
    const [u, a] = acts[Math.floor(rng() * acts.length)];
    try { s = G.move(s, u, a, { rng, now: t }); }
    catch (e) { errs++; if (errs > 200) throw new Error(`too many rejected moves: ${e.message} ${JSON.stringify(a)} phase=${s.phase}`); continue; }
    check?.(s);
  }
  assert.ok(G.result(s), `game did not finish in ${maxSteps} steps (phase ${s.phase})`);
  return { s, steps };
}
