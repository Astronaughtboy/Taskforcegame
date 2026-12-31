// 1 km zone: heights, biome control map, roads, chunked level-of-detail mesh.
import * as THREE from 'three';
import { clamp, lerp, smooth, noise2, fbm, ridge } from './core.js';
import { U, terrainMat, terrainDepth } from './shaders.js';
import { SITES, ROADS, MAP } from './maps.js';

export const N = 513, CELL = 2, HALF = 512, BOUND = 455;

export { SITES };

export class Terrain {
  constructor() {
    this.h = new Float32Array(N * N);
    this.ctrl = new Uint8Array(N * N * 4);
    this.chunks = []; this.roads = [];
  }
  generate() {
    const M = MAP.cur, h = this.h, raw = new Float32Array(N * N), dryA = new Float32Array(N * N), snowA = new Float32Array(N * N);
    for (let j = 0, i = 0; j < N; j++) for (let k = 0; k < N; k++, i++) {
      const x = k * CELL - HALF, z = j * CELL - HALF;
      const [dry, snow] = M.biome(x, z); dryA[i] = dry; snowA[i] = snow;
      const base = fbm(x * 0.0045, z * 0.0045, 4) * 17 + fbm(x * 0.02 + 9, z * 0.02, 4) * 4.2;
      const rd = ridge(x * 0.0085 + 4, z * 0.0085 + 1, 4);
      let y = M.relief(x, z, base, rd, dry, snow);
      const e = Math.max(Math.abs(x), Math.abs(z)), rr = Math.hypot(x, z);
      y += smooth(385, 512, Math.max(e, rr * 0.86)) * (58 + rd * 46);
      raw[i] = y;
    }
    // Blur for roads, so tracks run smoothly along the ground instead of over every bump.
    const blur = this._blur(raw, 7);
    const at = (a, x, z) => a[clamp(Math.round((z + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF) / CELL), 0, N - 1)];
    const road = new Float32Array(N * N).fill(99), byId = Object.fromEntries(SITES.map((s) => [s.id, s]));
    for (const [a, b] of ROADS) {
      const A = byId[a], B = byId[b]; if (!A || !B) continue;
      const len = Math.hypot(B.x - A.x, B.z - A.z) || 1, n = Math.ceil(len / 2), nx = -(B.z - A.z) / len, nz = (B.x - A.x) / len, line = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n, w = Math.sin(t * Math.PI) * noise2(t * len * 0.013 + A.x, A.z * 0.1) * 42;
        const x = lerp(A.x, B.x, t) + nx * w, z = lerp(A.z, B.z, t) + nz * w; if (i % 6 === 0 || i === n) line.push([x, z]);
        const ci = Math.round((x + HALF) / CELL), cj = Math.round((z + HALF) / CELL);
        for (let q = -5; q <= 5; q++) for (let p = -5; p <= 5; p++) {
          const ii = ci + p, jj = cj + q; if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue;
          const d = Math.hypot(ii * CELL - HALF - x, jj * CELL - HALF - z), o = jj * N + ii; if (d < road[o]) road[o] = d;
        }
      }
      this.roads.push(line);
    }
    this.road = road;
    for (const s of SITES) s.y = at(blur, s.x, s.z);
    for (let j = 0, i = 0; j < N; j++) for (let k = 0; k < N; k++, i++) {
      const x = k * CELL - HALF, z = j * CELL - HALF;
      let y = lerp(raw[i], blur[i] - 0.25, smooth(9, 3, road[i]));
      let yard = 0;
      for (const s of SITES) { const d = Math.hypot(x - s.x, z - s.z); if (d < s.r * 1.9) { const t = smooth(s.r * 1.9, s.r, d); y = lerp(y, s.y, t); yard = Math.max(yard, smooth(s.r * 1.05, s.r * 0.55, d)); } }
      h[i] = y;
      const forest = smooth(-0.12, 0.28, fbm(x * 0.011 + 31 + M.seed, z * 0.011 + 7, 3) + M.wood) * (1 - dryA[i]);
      this.ctrl[i * 4] = dryA[i] * 255; this.ctrl[i * 4 + 1] = snowA[i] * 255;
      this.ctrl[i * 4 + 2] = Math.max(smooth(5, 1.6, road[i]), yard * (0.42 + 0.4 * noise2(x * 0.09, z * 0.09))) * 255;
      this.ctrl[i * 4 + 3] = forest * 255;
    }
    U.uHeight.value?.dispose(); U.uCtrl.value?.dispose(); const ht = new THREE.DataTexture(h, N, N, THREE.RedFormat, THREE.FloatType); ht.needsUpdate = true; U.uHeight.value = ht;
    const ct = new THREE.DataTexture(this.ctrl, N, N, THREE.RGBAFormat); ct.minFilter = ct.magFilter = THREE.LinearFilter; ct.needsUpdate = true; U.uCtrl.value = ct;
  }
  _blur(src, r) {
    const t = new Float32Array(src.length), o = new Float32Array(src.length);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let s = 0, n = 0; for (let k = Math.max(0, i - r); k <= Math.min(N - 1, i + r); k++) { s += src[j * N + k]; n++; } t[j * N + i] = s / n; }
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { let s = 0, n = 0; for (let k = Math.max(0, j - r); k <= Math.min(N - 1, j + r); k++) { s += t[k * N + i]; n++; } o[j * N + i] = s / n; }
    return o;
  }
  /** Exact height of the drawn triangle. */
  height(x, z) {
    const fx = clamp((x + HALF) / CELL, 0, N - 1.001), fz = clamp((z + HALF) / CELL, 0, N - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, o = j * N + i, h = this.h;
    const a = h[o], b = h[o + 1], c = h[o + N], d = h[o + N + 1];
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  normal(x, z, out) {
    const e = 1.2, dx = this.height(x + e, z) - this.height(x - e, z), dz = this.height(x, z + e) - this.height(x, z - e), l = Math.hypot(dx, 2 * e, dz);
    out.x = -dx / l; out.y = 2 * e / l; out.z = -dz / l; return out;
  }
  _c(x, z, k) { return this.ctrl[(clamp(Math.round((z + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF) / CELL), 0, N - 1)) * 4 + k] / 255; }
  dry(x, z) { return this._c(x, z, 0); }
  snow(x, z) { return this._c(x, z, 1); }
  path(x, z) { return this._c(x, z, 2); }
  forest(x, z) { return this._c(x, z, 3); }

  dispose(scene) { for (const c of this.chunks) for (const m of c.lods) { scene.remove(m); m.geometry.dispose(); } this.chunks.length = 0; }
  buildMesh(scene, casters) {
    const m = terrainMat(), dm = terrainDepth(), SZ = 64; // 64 cells = 128 m
    for (let cj = 0; cj < 8; cj++) for (let ci = 0; ci < 8; ci++) {
      const lods = [];
      for (const step of [1, 2, 4]) {
        const g = this._chunkGeo(ci * SZ, cj * SZ, SZ, step), mesh = new THREE.Mesh(g, m);
        mesh.matrixAutoUpdate = false; mesh.visible = false; scene.add(mesh); lods.push(mesh);
        if (step === 2) casters.push({ mesh, depth: dm });
      }
      this.chunks.push({ x: ci * 128 - HALF + 64, z: cj * 128 - HALF + 64, lods, cur: -1 });
    }
  }
  _chunkGeo(oi, oj, sz, step) {
    const n = sz / step, w = n + 1, total = w * w + 4 * w, pos = new Float32Array(total * 3), nor = new Int8Array(total * 4), idx = [];
    const put = (o, i, j, drop) => {
      const gi = oi + i * step, gj = oj + j * step, h = this.h, I = (a) => clamp(a, 0, N - 1);
      const dx = h[gj * N + I(gi + 1)] - h[gj * N + I(gi - 1)], dz = h[I(gj + 1) * N + gi] - h[I(gj - 1) * N + gi], l = Math.hypot(dx, 4, dz);
      pos[o * 3] = gi * CELL - HALF; pos[o * 3 + 1] = h[gj * N + gi] - drop; pos[o * 3 + 2] = gj * CELL - HALF;
      nor[o * 4] = -dx / l * 127; nor[o * 4 + 1] = 4 / l * 127; nor[o * 4 + 2] = -dz / l * 127;
    };
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) put(j * w + i, i, j, 0);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; idx.push(a, c, b, b, c, d); }
    // Skirts hide the seam between levels.
    let o = w * w; const edge = [(k) => [k, 0], (k) => [k, n], (k) => [0, k], (k) => [n, k]];
    edge.forEach((f, e) => { const s = o; for (let k = 0; k <= n; k++) { const [i, j] = f(k); put(o++, i, j, 3 + step); } for (let k = 0; k < n; k++) { const [i, j] = f(k), [i2, j2] = f(k + 1), a = j * w + i, b = j2 * w + i2, c = s + k, d = c + 1; if (e === 0 || e === 3) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d); } });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
    g.setIndex(total > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1)); g.computeBoundingSphere(); return g;
  }
  updateLod(x, z) {
    for (const c of this.chunks) {
      const dx = Math.max(Math.abs(c.x - x) - 64, 0), dz = Math.max(Math.abs(c.z - z) - 64, 0), d = Math.hypot(dx, dz);
      let l = d < 130 ? 0 : d < 330 ? 1 : 2; if (c.cur >= 0 && l > c.cur && d < (c.cur === 0 ? 146 : 350)) l = c.cur;
      if (l !== c.cur) { if (c.cur >= 0) c.lods[c.cur].visible = false; c.lods[l].visible = true; c.cur = l; }
    }
  }
}
