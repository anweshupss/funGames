// A small self-contained WebGL renderer for the 3D chess board: turned (lathe) pieces,
// an extruded knight, a wooden board, soft blob shadows and ray picking. No libraries.

// ── math ──
const M = {
  mul(a, b) { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; },
  persp(fy, asp, n, f) { const t = 1 / Math.tan(fy / 2), o = new Float32Array(16); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o; },
  look(e, c, u) {
    const z = norm(sub(e, c)), x = norm(cross(u, z)), y = cross(z, x);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]);
  },
  trs(x, y, z, ry = 0, s = 1) { const c = Math.cos(ry) * s, n = Math.sin(ry) * s; return new Float32Array([c, 0, -n, 0, 0, s, 0, 0, n, 0, c, 0, x, y, z, 1]); },
  inv(m) {
    const a = m, o = new Float32Array(16);
    const b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4], b03 = a[1] * a[6] - a[2] * a[5],
      b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6], b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12],
      b08 = a[8] * a[15] - a[11] * a[12], b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
    const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
    o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * d; o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * d; o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * d; o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * d;
    o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * d; o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * d; o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * d; o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * d;
    o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * d; o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * d; o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * d; o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * d;
    o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * d; o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * d; o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * d; o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * d;
    return o;
  },
  xf(m, p) { const x = p[0], y = p[1], z = p[2], w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w]; },
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// ── geometry ──
function lathe(prof, seg = 32) {
  const P = [], N = [];
  const segN = [];
  for (let i = 0; i < prof.length - 1; i++) {
    const [r0, y0] = prof[i], [r1, y1] = prof[i + 1];
    segN.push(norm([y1 - y0, -(r1 - r0), 0]));
  }
  const vn = (i, s) => { // smooth unless crease
    const a = segN[s], b = i === s ? segN[s - 1] : segN[s + 1];
    if (!b || a[0] * b[0] + a[1] * b[1] < 0.75) return a;
    return norm([a[0] + b[0], a[1] + b[1], 0]);
  };
  for (let s = 0; s < prof.length - 1; s++) {
    const [r0, y0] = prof[s], [r1, y1] = prof[s + 1];
    const n0 = vn(s, s), n1 = vn(s + 1, s);
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const v = (r, y, c, sn) => [r * c, y, r * sn];
      const nn = (n, c, sn) => [n[0] * c, n[1], n[0] * sn];
      const q = [[v(r0, y0, c0, s0), nn(n0, c0, s0)], [v(r0, y0, c1, s1), nn(n0, c1, s1)], [v(r1, y1, c1, s1), nn(n1, c1, s1)], [v(r1, y1, c0, s0), nn(n1, c0, s0)]];
      for (const i of [0, 2, 1, 0, 3, 2]) { P.push(...q[i][0]); N.push(...q[i][1]); }
    }
  }
  return { P, N };
}
function merge(...ms) { return { P: ms.flatMap((m) => m.P), N: ms.flatMap((m) => m.N) }; }
function moveMesh(m, dx, dy, dz) { const P = m.P.slice(); for (let i = 0; i < P.length; i += 3) { P[i] += dx; P[i + 1] += dy; P[i + 2] += dz; } return { P, N: m.N }; }
function box(w, hh, d) {
  const x = w / 2, y = hh / 2, z = d / 2, P = [], N = [];
  const f = (n, a, b, c, e) => { for (const p of [a, b, c, a, c, e]) { P.push(...p); N.push(...n); } };
  f([0, 0, 1], [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]); f([0, 0, -1], [x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]);
  f([1, 0, 0], [x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]); f([-1, 0, 0], [-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]);
  f([0, 1, 0], [-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]); f([0, -1, 0], [-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]);
  return { P, N };
}
const arc = (cy, r, from = -90, to = 90, n = 10) => Array.from({ length: n + 1 }, (_, i) => { const a = (from + (to - from) * i / n) * Math.PI / 180; return [Math.max(0, r * Math.cos(a)), cy + r * Math.sin(a)]; });
const base = (rb) => [[0, 0], [rb, 0], [rb, 0.045], [rb - 0.015, 0.07], [rb - 0.05, 0.09], [rb - 0.08, 0.115]];
const sphere = (r, seg = 14) => lathe(arc(0, r, -90, 90, 8), seg);

// Extrude a 2D polygon (u forward, v up) to a slab of half-thickness t (along the side axis).
function extrude(poly, t) {
  const P = [], N = [];
  const tri = earclip(poly);
  for (const [a, b, c] of tri) {
    for (const i of [a, b, c]) { P.push(poly[i][0], poly[i][1], t); N.push(0, 0, 1); }
    for (const i of [a, c, b]) { P.push(poly[i][0], poly[i][1], -t); N.push(0, 0, -1); }
  }
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const n = norm([q[1] - p[1], -(q[0] - p[0]), 0]);
    const nn = area(poly) > 0 ? n : [-n[0], -n[1], 0];
    const quad = [[p[0], p[1], t], [q[0], q[1], t], [q[0], q[1], -t], [p[0], p[1], -t]];
    for (const k of area(poly) > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) { P.push(...quad[k]); N.push(...nn); }
  }
  return { P, N };
}
function area(p) { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; }
function earclip(poly) {
  const idx = poly.map((_, i) => i);
  if (area(poly) < 0) idx.reverse();
  const out = [];
  const inside = (p, a, b, c) => { const d = (u, v, w) => (u[0] - w[0]) * (v[1] - w[1]) - (v[0] - w[0]) * (u[1] - w[1]); const d1 = d(p, a, b), d2 = d(p, b, c), d3 = d(p, c, a); return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0)); };
  let guard = 0;
  while (idx.length > 3 && guard++ < 500) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
      const A = poly[a], B = poly[b], C = poly[c];
      if ((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) <= 0) continue;
      if (idx.some((j) => j !== a && j !== b && j !== c && inside(poly[j], A, B, C))) continue;
      out.push([a, b, c]); idx.splice(i, 1); cut = true; break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) out.push(idx.slice());
  return out;
}

function pieceMeshes() {
  const pawn = lathe([...base(0.3), [0.17, 0.14], [0.12, 0.3], [0.1, 0.35], [0.18, 0.37], [0.18, 0.395], [0.09, 0.41], ...arc(0.5, 0.1, -64, 90, 10)]);
  const rook = merge(lathe([...base(0.32), [0.2, 0.15], [0.18, 0.5], [0.24, 0.54], [0.24, 0.66], [0.18, 0.66], [0.18, 0.61], [0, 0.61]]),
    ...[0, 1, 2, 3].map((k) => { const a = k * Math.PI / 2 + Math.PI / 4; return moveMesh(box(0.08, 0.06, 0.08), 0.21 * Math.cos(a), 0.69, 0.21 * Math.sin(a)); }));
  const bishop = merge(lathe([...base(0.31), [0.18, 0.15], [0.12, 0.38], [0.09, 0.5], [0.17, 0.52], [0.17, 0.545], [0.1, 0.56],
    [0.13, 0.6], [0.145, 0.66], [0.13, 0.72], [0.09, 0.78], [0.04, 0.815], [0, 0.82]]), moveMesh(sphere(0.04), 0, 0.85, 0));
  const queen = merge(lathe([...base(0.33), [0.2, 0.16], [0.13, 0.42], [0.1, 0.58], [0.19, 0.6], [0.19, 0.625], [0.11, 0.64], [0.14, 0.72], [0.2, 0.81], [0.16, 0.83], [0.1, 0.82], [0.06, 0.86], [0, 0.865]]),
    moveMesh(sphere(0.055), 0, 0.9, 0), ...Array.from({ length: 8 }, (_, k) => { const a = k * Math.PI / 4; return moveMesh(sphere(0.03, 8), 0.18 * Math.cos(a), 0.83, 0.18 * Math.sin(a)); }));
  const king = merge(lathe([...base(0.34), [0.21, 0.16], [0.14, 0.44], [0.11, 0.62], [0.2, 0.64], [0.2, 0.665], [0.12, 0.68], [0.16, 0.78], [0.19, 0.86], [0.1, 0.885], [0, 0.89]]),
    moveMesh(box(0.06, 0.2, 0.06), 0, 0.98, 0), moveMesh(box(0.17, 0.06, 0.06), 0, 1.0, 0));
  const head = [[-0.15, 0.14], [-0.17, 0.38], [-0.13, 0.56], [-0.06, 0.7], [-0.03, 0.8], [0.0, 0.86], [0.04, 0.77], [0.1, 0.73], [0.21, 0.58], [0.26, 0.5], [0.245, 0.44], [0.13, 0.44], [0.08, 0.38], [0.1, 0.27], [0.15, 0.14]];
  const kn = extrude(head, 0.085);
  // rotate head so the snout points along -x (u→-x, side→z)
  const KP = []; for (let i = 0; i < kn.P.length; i += 3) KP.push(-kn.P[i], kn.P[i + 1], kn.P[i + 2]);
  const KNn = []; for (let i = 0; i < kn.N.length; i += 3) KNn.push(-kn.N[i], kn.N[i + 1], kn.N[i + 2]);
  const knight = merge(lathe([...base(0.31), [0.2, 0.15], [0, 0.15]]), { P: KP, N: KNn });
  return { p: pawn, r: rook, b: bishop, q: queen, k: king, n: knight };
}
const PS = 1.25; // piece scale
const HEIGHT = { p: 0.6 * PS, r: 0.72 * PS, n: 0.86 * PS, b: 0.88 * PS, q: 0.95 * PS, k: 1.1 * PS };

const VS = `attribute vec3 aP; attribute vec3 aN; uniform mat4 uVP, uM; varying vec3 vN, vW;
void main(){ vec4 w = uM * vec4(aP, 1.0); vW = w.xyz; vN = mat3(uM) * aN; gl_Position = uVP * w; }`;
const FS = `precision mediump float; uniform vec3 uC, uEye, uL; uniform float uA, uS, uFlat; varying vec3 vN, vW;
void main(){ vec3 n = normalize(vN), l = normalize(uL), v = normalize(uEye - vW), hv = normalize(l + v);
 float d = max(dot(n, l), 0.0); float s = pow(max(dot(n, hv), 0.0), 48.0) * uS; float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.18;
 vec3 c = uC * (0.42 + 0.7 * d) + vec3(s + rim); if (uFlat > 0.5) c = uC; gl_FragColor = vec4(c, uA); }`;

export class Board3D {
  constructor(holder, { onPick }) {
    this.holder = holder; this.onPick = onPick;
    const cv = document.createElement('canvas');
    holder.appendChild(cv);
    const gl = cv.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: false });
    if (!gl) { cv.remove(); throw new Error('WebGL not available'); }
    this.cv = cv; this.gl = gl;
    const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error('link failed');
    gl.useProgram(pr);
    this.loc = {};
    for (const n of ['uVP', 'uM', 'uC', 'uEye', 'uL', 'uA', 'uS', 'uFlat']) this.loc[n] = gl.getUniformLocation(pr, n);
    this.aP = gl.getAttribLocation(pr, 'aP'); this.aN = gl.getAttribLocation(pr, 'aN');
    gl.enableVertexAttribArray(this.aP); gl.enableVertexAttribArray(this.aN);
    gl.enable(gl.DEPTH_TEST);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.mesh = {};
    const pm = pieceMeshes();
    for (const k in pm) this.mesh[k] = this.upload(pm[k]);
    const quad = { P: [-0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, -0.5], N: Array(18).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)) };
    this.mesh.quad = this.upload(quad);
    this.mesh.disc = this.upload(lathe([[0, 0], [0.5, 0], [0, 0.0001]], 28));
    this.mesh.ring = this.upload(lathe([[0.4, 0], [0.48, 0], [0.48, 0.0001], [0.4, 0.0001]], 32));
    this.mesh.frame = this.upload(box(9.1, 0.36, 9.1));
    this.st = { board: '', flip: false, sel: null, targets: [], last: null, check: -1 };
    this.anim = null;
    this.resize();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(holder);
    let down = null;
    cv.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
    cv.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) { down = null; return; }
      down = null;
      const sq = this.pick(e.clientX, e.clientY);
      if (sq != null) this.onPick(sq);
    });
  }
  upload(m) {
    const gl = this.gl;
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.P), gl.STATIC_DRAW);
    const n = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, n); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.N), gl.STATIC_DRAW);
    return { b, n, count: m.P.length / 3 };
  }
  resize() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = this.holder.clientWidth, hh = this.holder.clientHeight;
    if (!w || !hh) return;
    this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(hh * dpr);
    this.camera();
    this.draw();
  }
  camera() {
    const asp = this.cv.width / this.cv.height, fov = 36 * Math.PI / 180;
    const P = M.persp(fov, asp, 0.5, 80);
    const s = this.st.flip ? -1 : 1, el = 50 * Math.PI / 180;
    const target = [0, 0, 0.4 * s];
    const pts = [[-4.6, 0, -4.6], [4.6, 0, -4.6], [-4.6, 0, 4.6], [4.6, 0, 4.6], [-3.5, 1.35, -3.5 * s], [3.5, 1.35, -3.5 * s]];
    let lo = 6, hi = 60;
    for (let k = 0; k < 30; k++) {
      const d = (lo + hi) / 2;
      const eye = [0, Math.sin(el) * d, Math.cos(el) * d * s];
      const VP = M.mul(P, M.look(eye, target, [0, 1, 0]));
      const ok = pts.every((p) => { const q = M.xf(VP, p); return Math.abs(q[0]) < 0.97 && Math.abs(q[1]) < 0.97; });
      if (ok) hi = d; else lo = d;
    }
    this.eye = [0, Math.sin(el) * hi, Math.cos(el) * hi * s];
    this.VP = M.mul(P, M.look(this.eye, target, [0, 1, 0]));
  }
  set(st) {
    const flipChanged = st.flip !== this.st.flip;
    this.st = { ...this.st, ...st };
    if (flipChanged) this.camera();
    this.draw();
  }
  animate(from, to) {
    this.anim = { from, to, t0: performance.now() };
    const step = () => { this.draw(); if (this.anim && performance.now() - this.anim.t0 < 320) requestAnimationFrame(step); else { this.anim = null; this.draw(); } };
    requestAnimationFrame(step);
  }
  pos(i) { return [(i & 7) - 3.5, (i >> 3) - 3.5]; }
  obj(mesh, m, col, { a = 1, s = 0, flat = 0 } = {}) {
    const gl = this.gl, L = this.loc;
    gl.uniformMatrix4fv(L.uM, false, m); gl.uniform3fv(L.uC, col); gl.uniform1f(L.uA, a); gl.uniform1f(L.uS, s); gl.uniform1f(L.uFlat, flat);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.b); gl.vertexAttribPointer(this.aP, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.n); gl.vertexAttribPointer(this.aN, 3, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }
  draw() {
    const gl = this.gl, L = this.loc, st = this.st;
    if (!this.VP) return;
    gl.viewport(0, 0, this.cv.width, this.cv.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(L.uVP, false, this.VP); gl.uniform3fv(L.uEye, this.eye); gl.uniform3fv(L.uL, [-0.45, 1, st.flip ? -0.55 : 0.55]);
    this.obj(this.mesh.frame, M.trs(0, -0.18, 0), [0.36, 0.22, 0.12], { s: 0.25 });
    for (let i = 0; i < 64; i++) {
      const [x, z] = this.pos(i);
      const dark = ((i >> 3) + (i & 7)) % 2 === 1;
      this.obj(this.mesh.quad, M.trs(x, 0.001, z), dark ? [0.66, 0.45, 0.3] : [0.94, 0.86, 0.71], { s: 0.15 });
    }
    gl.enable(gl.BLEND); gl.depthMask(false);
    const hl = (i, col, a) => { const [x, z] = this.pos(i); this.obj(this.mesh.quad, M.trs(x, 0.003, z), col, { a, flat: 1 }); };
    if (st.last) st.last.forEach((i) => hl(i, [1, 0.83, 0.23], 0.5));
    if (st.sel != null) hl(st.sel, [0.23, 0.53, 1], 0.55);
    if (st.check >= 0) hl(st.check, [1, 0.15, 0.15], 0.65);
    for (let i = 0; i < 64; i++) {
      const p = st.board[i];
      if (!p || p === '.') continue;
      const [x, z] = this.pos(i);
      this.obj(this.mesh.disc, M.trs(x + 0.07, 0.004, z + 0.07, 0, 0.86), [0, 0, 0], { a: 0.3, flat: 1 });
    }
    for (const t of st.targets || []) {
      const [x, z] = this.pos(t);
      if (st.board[t] !== '.') this.obj(this.mesh.ring, M.trs(x, 0.006, z), [0.1, 0.12, 0.16], { a: 0.5, flat: 1 });
      else this.obj(this.mesh.disc, M.trs(x, 0.006, z, 0, 0.32), [0.1, 0.12, 0.16], { a: 0.45, flat: 1 });
    }
    gl.disable(gl.BLEND); gl.depthMask(true);
    const now = performance.now();
    for (let i = 0; i < 64; i++) {
      const p = st.board[i];
      if (!p || p === '.') continue;
      let [x, z] = this.pos(i), y = 0;
      if (this.anim && this.anim.to === i) {
        const k = Math.min(1, (now - this.anim.t0) / 300), e = 1 - Math.pow(1 - k, 3);
        const [fx, fz] = this.pos(this.anim.from);
        x = fx + (x - fx) * e; z = fz + (z - fz) * e; y = Math.sin(k * Math.PI) * 0.35;
      }
      const w = p === p.toUpperCase(), t = p.toLowerCase();
      const ry = t === 'n' ? (w ? 0 : Math.PI) : 0;
      this.obj(this.mesh[t], M.trs(x, y, z, ry, PS), w ? [0.97, 0.94, 0.86] : [0.2, 0.19, 0.23], { s: w ? 0.5 : 0.9 });
    }
  }
  // Screen position (client px) of a square centre; used by tests and hints.
  screenOf(i) {
    const [x, z] = this.pos(i), q = M.xf(this.VP, [x, 0, z]), r = this.cv.getBoundingClientRect();
    return { x: r.left + (q[0] + 1) / 2 * r.width, y: r.top + (1 - q[1]) / 2 * r.height };
  }
  pick(cx, cy) {
    const r = this.cv.getBoundingClientRect();
    const nx = ((cx - r.left) / r.width) * 2 - 1, ny = -(((cy - r.top) / r.height) * 2 - 1);
    const IV = M.inv(this.VP);
    const o = M.xf(IV, [nx, ny, -1]), f = M.xf(IV, [nx, ny, 1]);
    const d = norm(sub(f, o));
    let best = null, bt = Infinity;
    for (let i = 0; i < 64; i++) {
      const p = this.st.board[i];
      if (!p || p === '.') continue;
      const [x, z] = this.pos(i);
      const dd = d[0] * d[0] + d[2] * d[2];
      const t = -((o[0] - x) * d[0] + (o[2] - z) * d[2]) / dd;
      const px = o[0] + t * d[0], py = o[1] + t * d[1], pz = o[2] + t * d[2];
      if (Math.hypot(px - x, pz - z) < 0.36 && py >= 0 && py <= HEIGHT[p.toLowerCase()] && t < bt) { bt = t; best = i; }
    }
    if (best != null) return best;
    if (Math.abs(d[1]) < 1e-6) return null;
    const t = -o[1] / d[1];
    const x = o[0] + t * d[0], z = o[2] + t * d[2];
    const col = Math.floor(x + 4), row = Math.floor(z + 4);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    return row * 8 + col;
  }
  destroy() {
    this.ro?.disconnect();
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
    this.cv.remove();
  }
}
