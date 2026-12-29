// Some guns come without any surface picture, only plain colours. This makes one: every piece is laid flat from its six sides, then painted
// with grain, dirt, a few scuffs, and wear where its real edges are. how(p): [r, g, b, roughness, metal, wear 0-1, grain 0-1] of a piece, colours linear.
import * as THREE from 'three';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), SZ = 2048, PAD = 5;
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x, y, z) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t) => t * t * (3 - 2 * t), a = f(x - X), b = f(y - Y), c = f(z - Z), l = (p, q, t) => p + (q - p) * t; return l(l(l(hash(X, Y, Z), hash(X + 1, Y, Z), a), l(hash(X, Y + 1, Z), hash(X + 1, Y + 1, Z), a), b), l(l(hash(X, Y, Z + 1), hash(X + 1, Y, Z + 1), a), l(hash(X, Y + 1, Z + 1), hash(X + 1, Y + 1, Z + 1), a), b), c); };
const enc = (x) => 255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * clamp(x) ** (1 / 2.4) - 0.055);

export function paint(list, how) {
  // One chart for each stuff, moving part and side.
  const charts = new Map(), out = [];
  for (const p of list) {
    if (!p.part) { out.push(p); continue; }
    const s = how(p), P = p.src.pos, Q = p.src.nor, id = new Map(), pos = [], nor = [], tri = [], ch = [], put = [];
    for (let t = 0; t < p.tri.length; t += 3) {
      const I = [p.tri[t], p.tri[t + 1], p.tri[t + 2]], V = I.map((i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]), e = [0, 1, 2].map((k) => V[1][k] - V[0][k]), f = [0, 1, 2].map((k) => V[2][k] - V[0][k]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n); if (l < 1e-14) continue; for (let k = 0; k < 3; k++) n[k] /= l;
      const a = n.map(Math.abs), ax = a[0] >= a[1] * 0.98 && a[0] >= a[2] ? 0 : a[1] >= a[2] ? 1 : 2, side = ax * 2 + (n[ax] < 0 ? 1 : 0), key = s.join() + p.part + side, [ku, kv] = ax === 0 ? [2, 1] : ax === 1 ? [2, 0] : [0, 1];
      if (!charts.has(key)) charts.set(key, { s, ax, sg: n[ax] < 0 ? -1 : 1, ku, kv, u0: 1e9, u1: -1e9, v0: 1e9, v1: -1e9, T: [], E: new Map() }); const c = charts.get(key);
      const at = I.map((i, k) => { const q = i * 8 + side; if (!id.has(q)) { id.set(q, pos.length / 3); pos.push(...V[k]); if (Q) nor.push(Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2]); else nor.push(...n); put.push(c); } return id.get(q); }); tri.push(...at);
      for (const v of V) { c.u0 = Math.min(c.u0, v[ku]); c.u1 = Math.max(c.u1, v[ku]); c.v0 = Math.min(c.v0, v[kv]); c.v1 = Math.max(c.v1, v[kv]); }
      c.T.push(V); ch.push({ V, n, c });
    }
    // Where two faces meet at an angle: outward corners wear bare, inward ones hold dirt.
    const E = new Map(), kk = (v) => v.map((x) => Math.round(x * 2e4)).join(); for (const f of ch) for (let k = 0; k < 3; k++) { const a = kk(f.V[k]), b = kk(f.V[(k + 1) % 3]), q = a < b ? a + '|' + b : b + '|' + a; if (!E.has(q)) E.set(q, []); E.get(q).push([f, f.V[k], f.V[(k + 1) % 3]]); }
    for (const L of E.values()) { if (L.length !== 2) continue; const [[f, a, b], [g]] = L, d = f.n[0] * g.n[0] + f.n[1] * g.n[1] + f.n[2] * g.n[2]; if (d > 0.8) continue; const m = (h) => [0, 1, 2].map((k) => (h.V[0][k] + h.V[1][k] + h.V[2][k]) / 3), cf = m(f), cg = m(g), out2 = (cg[0] - cf[0]) * f.n[0] + (cg[1] - cf[1]) * f.n[1] + (cg[2] - cf[2]) * f.n[2] < 0; for (const h of new Set([f.c, g.c])) (h.L ||= []).push([a, b, out2]); }
    out.push({ ...p, tri, put, src: { pos: new Float32Array(pos), nor: new Float32Array(nor), g: null } });
  }
  const C = [...charts.values()].sort((a, b) => (b.v1 - b.v0) - (a.v1 - a.v0)), fit = (k) => { let x = 0, y = 0, row = 0; for (const c of C) { const w = Math.ceil((c.u1 - c.u0) * k) + 1 + PAD * 2, h = Math.ceil((c.v1 - c.v0) * k) + 1 + PAD * 2; if (x + w > SZ) { x = 0; y += row; row = 0; } if (w > SZ || y + h > SZ) return false; c.x = x; c.y = y; c.w = w; c.h = h; x += w; row = Math.max(row, h); } return true; };
  let lo = 100, hi = 8000; for (let i = 0; i < 40; i++) { const k = (lo + hi) / 2; if (fit(k)) lo = k; else hi = k; } fit(lo); const K = lo;
  const cv = () => { const c = new OffscreenCanvas(SZ, SZ); return [c, c.getContext('2d')]; }, [a, ga] = cv(), [n, gn] = cv(), [r, gr] = cv(), A = ga.createImageData(SZ, SZ), Nn = gn.createImageData(SZ, SZ), R = gr.createImageData(SZ, SZ); A.data.fill(255); for (let i = 0; i < SZ * SZ; i++) { Nn.data.set([128, 128, 255, 255], i * 4); R.data.set([255, 160, 0, 255], i * 4); }
  for (const c of C) {
    const { w, h, s, ku, kv, ax, sg } = c, D = new Float32Array(w * h).fill(-9), wear = new Float32Array(w * h), dirt = new Float32Array(w * h), H = new Float32Array(w * h), X = (v) => PAD + (v[ku] - c.u0) * K, Y = (v) => PAD + (v[kv] - c.v0) * K;
    for (const V of c.T) { const q = V.map((v) => [X(v), Y(v), v[ax] * sg]), [p0, p1, p2] = q, ar = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p2[0] - p0[0]) * (p1[1] - p0[1]); if (Math.abs(ar) < 1e-6) continue; const x0 = Math.max(0, Math.floor(Math.min(p0[0], p1[0], p2[0]))), x1 = Math.min(w - 1, Math.ceil(Math.max(p0[0], p1[0], p2[0]))), y0 = Math.max(0, Math.floor(Math.min(p0[1], p1[1], p2[1]))), y1 = Math.min(h - 1, Math.ceil(Math.max(p0[1], p1[1], p2[1]))); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const b1 = ((x - p0[0]) * (p2[1] - p0[1]) - (p2[0] - p0[0]) * (y - p0[1])) / ar, b2 = ((p1[0] - p0[0]) * (y - p0[1]) - (x - p0[0]) * (p1[1] - p0[1])) / ar; if (b1 < -0.02 || b2 < -0.02 || b1 + b2 > 1.02) continue; const z = p0[2] + (p1[2] - p0[2]) * b1 + (p2[2] - p0[2]) * b2; if (z > D[y * w + x]) D[y * w + x] = z; } }
    const dab = (B, x, y, rad, v) => { for (let j = Math.floor(y - rad); j <= y + rad + 1; j++) for (let i = Math.floor(x - rad); i <= x + rad + 1; i++) { if (i < 0 || j < 0 || i >= w || j >= h) continue; const q = v * clamp(1.3 - Math.hypot(i - x, j - y) / rad); if (q > B[j * w + i]) B[j * w + i] = q; } };
    for (const [p, q, o] of c.L || []) { const x0 = X(p), y0 = Y(p), x1 = X(q), y1 = Y(q), N = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.6) + 1; for (let i = 0; i <= N; i++) { const t = i / N, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, v = [0, 1, 2].map((k) => p[k] + (q[k] - p[k]) * t), z = v[ax] * sg, d = D[clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1)]; if (z < d - 0.0016) continue; const m = noise(v[0] * 90 + 7, v[1] * 90 + 7, v[2] * 90 + 7) * 0.65 + noise(v[0] * 420, v[1] * 420, v[2] * 420) * 0.35; if (o) dab(wear, x, y, 0.8 + 1.5 * clamp((m - 0.5) * 4) * K / 2000, s[5] * clamp((m - 0.3) * 3.2)); else dab(dirt, x, y, 1.9 * K / 2000 + 0.6, 0.75); } }
    // A few scuffs, along and across.
    let seed = Math.round(w * 31 + h * 17 + ax); const rnd = () => hash(seed++, 11, 5); for (let k = 0, many = w * h / 9000 * s[5]; k < many; k++) { const x = rnd() * w, y = rnd() * h, an = (rnd() - 0.5) * 1.3 + (rnd() < 0.2 ? 1.4 : 0), L = 4 + rnd() ** 3 * 46, v = 0.12 + rnd() * 0.3; for (let t = 0; t < L; t += 0.7) dab(wear, x + Math.cos(an) * t, y + Math.sin(an) * t, 0.75, v * Math.sin(Math.PI * t / L)); }
    const bare = s[4] > 0.3 ? [0.2, 0.195, 0.185] : s.slice(0, 3).map((q) => Math.min(q * 1.7 + 0.03, 0.4)), v = [0, 0, 0];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, o = ((c.y + y) * SZ + c.x + x) * 4; v[ku] = c.u0 + (x - PAD) / K; v[kv] = c.v0 + (y - PAD) / K; v[ax] = D[i] > -9 ? D[i] * sg : 0;
      const big = noise(v[0] * 28 + 3, v[1] * 28 + 3, v[2] * 28 + 3), mid = noise(v[0] * 140, v[1] * 140, v[2] * 140), fine = noise(v[0] * 1500, v[1] * 1500, v[2] * 1500), k = 0.8 + 0.26 * big + 0.12 * (mid - 0.5) + 0.12 * (fine - 0.5), g = clamp(dirt[i] * (0.55 + 0.6 * mid)), e = clamp(wear[i]);
      for (let q = 0; q < 3; q++) A.data[o + q] = enc((s[q] * k * (1 - e) + bare[q] * e) * (1 - 0.55 * g)); R.data[o + 1] = 255 * clamp(s[3] + 0.16 * (big - 0.5) + 0.1 * (mid - 0.5) + 0.12 * g - 0.14 * e * (s[4] > 0.3 ? 1 : 0.3)); R.data[o + 2] = 255 * clamp(s[4] * (1 - g * 0.5) + (s[4] > 0.3 ? 0.3 * e : 0)); H[i] = s[6] * fine * 0.55 + mid * 0.18 - e * 0.35;
    }
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, o = ((c.y + y) * SZ + c.x + x) * 4; Nn.data[o] = 128 - 120 * clamp((H[i + 1] - H[i - 1]) * 0.55, -0.6, 0.6); Nn.data[o + 1] = 128 + 120 * clamp((H[i + w] - H[i - w]) * 0.55, -0.6, 0.6); }
  }
  ga.putImageData(A, 0, 0); gn.putImageData(Nn, 0, 0); gr.putImageData(R, 0, 0); const tex = (c, s) => { const t = new THREE.CanvasTexture(c); t.flipY = false; if (s) t.colorSpace = THREE.SRGBColorSpace; return t; }, m = new THREE.MeshStandardMaterial({ map: tex(a, 1), normalMap: tex(n), roughnessMap: tex(r), roughness: 1, metalness: 1 }); m.metalnessMap = m.roughnessMap; m.name = 'painted';
  for (const p of out) { if (!p.put) continue; const P = p.src.pos, uv = new Float32Array(P.length / 3 * 2); p.put.forEach((c, i) => { uv[i * 2] = (c.x + PAD + (P[i * 3 + c.ku] - c.u0) * K + 0.5) / SZ; uv[i * 2 + 1] = (c.y + PAD + (P[i * 3 + c.kv] - c.v0) * K + 0.5) / SZ; }); const g = new THREE.BufferGeometry(); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); p.src.g = g; p.m = m; p.mat = m.name; delete p.put; }
  return out;
}
