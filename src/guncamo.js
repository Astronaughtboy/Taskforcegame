// Paint and ghillie wrap for the gun in your hands.
import * as THREE from 'three';
import { WEAPONS } from './weapons.js';
import { attOf, statsFor } from './kit.js';
import { sightOf, attPlace, SHOWN, CANT, MUZZLE_L, ASIDE, shapeOf, eyepieceOf, GLASS_K } from './parts.js';

export const GUN_CAMOS = [['Factory', null], ['Woodland', [[0.07, 0.1, 0.035], [0.13, 0.09, 0.045], [0.02, 0.02, 0.015]]], ['Desert', [[0.4, 0.29, 0.15], [0.24, 0.16, 0.08], [0.55, 0.45, 0.28]]], ['Winter', [[0.6, 0.62, 0.65], [0.25, 0.27, 0.3], [0.8, 0.82, 0.84]]], ['Urban', [[0.16, 0.17, 0.18], [0.06, 0.065, 0.07], [0.3, 0.31, 0.32]]], ['Red tiger', [[0.35, 0.03, 0.02], [0.02, 0.01, 0.01], [0.5, 0.12, 0.02]]]];
export const WRAPS = [['None', null], ['Woodland ghillie', [[0.095, 0.105, 0.038], [0.045, 0.058, 0.022], [0.095, 0.07, 0.038], [0.26, 0.22, 0.13]]], ['Desert ghillie', [[0.44, 0.28, 0.16], [0.58, 0.42, 0.28], [0.3, 0.195, 0.11], [0.16, 0.095, 0.055]]]];

/** A copy with its big faces cut small, so blotches show on smooth parts that have few corners. */
export function fine(src) {
  const names = Object.keys(src.attributes), P = src.attributes.position, I = src.index, out = {}, max = 0.012;
  names.forEach((k) => { out[k] = []; });
  const read = (i) => { const v = {}; for (const k of names) { const A = src.attributes[k]; v[k] = Array.from(A.array.subarray(i * A.itemSize, (i + 1) * A.itemSize)); } return v; };
  // Positions, colours and the like are blended. Material, bone and picture place codes are whole numbers or flags, so they are copied.
  const mid = (a, b) => { const v = {}; for (const k of names) v[k] = k === 'aMat' || k === 'aBone' ? a[k] : a[k].map((x, j) => (x + b[k][j]) / 2); return v; };
  const d = (a, b) => Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1], a.position[2] - b.position[2]);
  const cut = (a, b, c, depth) => {
    const ab = d(a, b), bc = d(b, c), ca = d(c, a), m = Math.max(ab, bc, ca);
    if (m <= max || depth > 9) { for (const v of [a, b, c]) for (const k of names) out[k].push(...v[k]); return; }
    if (m === ab) { const q = mid(a, b); cut(a, q, c, depth + 1); cut(q, b, c, depth + 1); }
    else if (m === bc) { const q = mid(b, c); cut(a, b, q, depth + 1); cut(a, q, c, depth + 1); }
    else { const q = mid(c, a); cut(a, b, q, depth + 1); cut(q, b, c, depth + 1); }
  };
  const n = I ? I.count : P.count;
  for (let t = 0; t < n; t += 3) cut(read(I ? I.getX(t) : t), read(I ? I.getX(t + 1) : t + 1), read(I ? I.getX(t + 2) : t + 2), 0);
  const g = new THREE.BufferGeometry();
  for (const k of names) { const A = src.attributes[k]; g.setAttribute(k, new THREE.BufferAttribute(new A.array.constructor(out[k]), A.itemSize, A.normalized)); }
  return g;
}

/** Blotches fixed to the gun, so the pattern does not swim as it moves. */
export function paint(geo, camo) {
  const A = geo.attributes, C = A.color, P = A.position, pal = GUN_CAMOS[camo][1], textured = !!A.uv;
  for (let i = 0; i < C.count; i++) {
    const mat = Math.floor(A.aMat.getX(i) + 0.02); if (mat === 5 || mat === 7) continue; // glass and lights stay as they are
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), n = Math.sin(z * 61 + Math.sin(y * 83) * 2) + Math.sin(y * 97 + x * 71 + Math.sin(z * 43) * 2);
    const c = pal[n > 0.55 ? 2 : n < -0.35 ? 1 : 0];
    for (let k = 0; k < 3; k++) C.array[i * 3 + k] = textured ? C.array[i * 3 + k] * c[k] * 24 : c[k]; // a scanned gun keeps its own wear under the paint
  }
}

// ---------------------------------------------------------------- ghillie cover
// One shaggy cover laid over the top of the gun. The gun's outline is measured slice by slice, a cloth is hung over
// each slice, and strands of jute run down that cloth. Muzzle is -Z, butt +Z, the firing hand near the origin.

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t;
const ease = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
/** Smooth noise in 0..1. */
const noise = (x, seed = 0) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return mix(hash(i + seed * 57.3), hash(i + 1 + seed * 57.3), u); };
const fbm = (x, seed) => noise(x, seed) * 0.6 + noise(x * 2.3 + 7.1, seed + 1) * 0.28 + noise(x * 5.1 + 3.3, seed + 2) * 0.12;

/** How much of each palette colour goes into the cover, and how strongly the colours are drawn in hand and on others. */
const MIX = [[0.36, 0.3, 0.2, 0.14], [0.36, 0.22, 0.26, 0.16]];
const GAIN = [[0.68, 0.62], [0.85, 0.68]];
const STUFF = 10, MATTE = 250; // plain, fully rough

/** Calls put(x, y, z) for points spread over the surface of a shape. e: matrix elements or null. */
function scatter(geo, e, step, put) {
  const P = geo.attributes.position; if (!P) return; const A = P.array, I = geo.index?.array, n = I ? I.length : P.count, nv = P.count;
  let X = A; if (e) { X = new Float32Array(nv * 3); for (let i = 0; i < nv * 3; i += 3) { const x = A[i], y = A[i + 1], z = A[i + 2]; X[i] = e[0] * x + e[4] * y + e[8] * z + e[12]; X[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; X[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; } }
  if (I) for (let i = 0; i < nv * 3; i += 3) put(X[i], X[i + 1], X[i + 2]);
  const inv = 1 / step;
  for (let t = 0; t + 2 < n; t += 3) {
    let a = (I ? I[t] : t) * 3, b = (I ? I[t + 1] : t + 1) * 3, c = (I ? I[t + 2] : t + 2) * 3;
    if (!I) { put(X[a], X[a + 1], X[a + 2]); put(X[b], X[b + 1], X[b + 2]); put(X[c], X[c + 1], X[c + 2]); }
    const lab = Math.abs(X[b] - X[a]) + Math.abs(X[b + 1] - X[a + 1]) + Math.abs(X[b + 2] - X[a + 2]), lac = Math.abs(X[c] - X[a]) + Math.abs(X[c + 1] - X[a + 1]) + Math.abs(X[c + 2] - X[a + 2]), lbc = Math.abs(X[c] - X[b]) + Math.abs(X[c + 1] - X[b + 1]) + Math.abs(X[c + 2] - X[b + 2]);
    const l = Math.max(lab, lac, lbc); if (l < step) continue;
    // Walk from the corner opposite the shortest edge, so long thin faces cost little.
    const short = Math.min(lab, lac, lbc); let q;
    if (short === lab) { q = a; a = c; c = q; } else if (short === lac) { q = a; a = b; b = q; }
    const ax = X[a], ay = X[a + 1], az = X[a + 2], k = Math.min(80, Math.ceil(l * inv * 0.8)), w = Math.min(24, Math.ceil(short * inv * 0.8));
    for (let i = 1; i <= k; i++) {
      const f = i / k, m = Math.ceil(w * f), bx = ax + (X[b] - ax) * f, by = ay + (X[b + 1] - ay) * f, bz = az + (X[b + 2] - az) * f, cx = ax + (X[c] - ax) * f - bx, cy = ay + (X[c + 1] - ay) * f - by, cz = az + (X[c + 2] - az) * f - bz;
      for (let j = 0; j <= m; j++) { const g = j / m; put(bx + cx * g, by + cy * g, bz + cz * g); }
    }
  }
}

/** Grows typed arrays as corners are added. t adds a face seen from both sides. */
function maker(cap) {
  const o = { n: 0, m: 0, P: new Float32Array(cap * 3), N: new Float32Array(cap * 3), C: new Float32Array(cap * 3), M: new Float32Array(cap), I: new Uint32Array(cap * 8) };
  o.room = (v, i) => {
    if ((o.n + v) > o.M.length) for (const k of ['P', 'N', 'C', 'M']) { const a = new Float32Array(o[k].length * 2); a.set(o[k]); o[k] = a; }
    if (o.m + i > o.I.length) { const a = new Uint32Array(o.I.length * 2); a.set(o.I); o.I = a; }
  };
  o.v = (x, y, z, nx, ny, nz, r, g, b, ao) => { const i = o.n++, j = i * 3, l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); o.P[j] = x; o.P[j + 1] = y; o.P[j + 2] = z; o.N[j] = nx * l; o.N[j + 1] = ny * l; o.N[j + 2] = nz * l; o.C[j] = r; o.C[j + 1] = g; o.C[j + 2] = b; o.M[i] = STUFF + ao; };
  o.one = (a, b, c) => { const I = o.I, m = o.m; I[m] = a; I[m + 1] = b; I[m + 2] = c; o.m = m + 3; };
  o.t = (a, b, c) => { const I = o.I, m = o.m; I[m] = a; I[m + 1] = b; I[m + 2] = c; I[m + 3] = a; I[m + 4] = c; I[m + 5] = b; o.m = m + 6; };
  return o;
}

/** The sights a held gun can be aimed through, and how far behind each the eye is. Same distances as ViewModel.aim in player.js. */
function sightsOf(m, w, t) {
  const v = attOf(t), out = [];
  for (const s of statsFor(w, t).modes) {
    if (s.noads) continue; const q = sightOf(m, v, s, WEAPONS[w].pistol), relief = s.scope ? 0.075 : s.pistol ? 0.42 : s.cant ? (s.dot ? 0.33 : 0.36) : s.dot ? 0.24 : (m.eye || 0.34) + (s.mode === 1 ? 0.12 : 0);
    out.push({ y: q[0], z: q[1], x: q[2], roll: q[3], relief, scope: !!s.scope, dot: s.dot || 0, cant: !!s.cant });
  }
  return out;
}
/** The scope on a gun, if it has one. A magnifier behind a holographic sight is not one: that sight is looked through. */
function scopeSight(m, w, t) {
  const W = WEAPONS[w], v = attOf(t); if (W.pistol || W.melee || !m?.mount) return null;
  const fitted = !!(v[0] && m.mount.o); if (fitted && shapeOf(v[0]) === 7) return null;
  const s = statsFor(w, t).modes.find((q) => q.scope && !q.cant); if (!s) return null;
  const q = sightOf(m, v, s, false); return { y: q[0], z: q[1], fitted };
}

const NA = 16; // directions round a scope; 0 is straight up, NA/4 is to the right
/**
 * Measures a scope: where it starts and ends, its axis, and how far its surface stands from that axis in each
 * slice and direction. The cloth round it spans turrets and mounts as a wrapped cover would.
 */
function scopeOf(src, S0, step) {
  const pts = [], y0 = S0.y;
  for (const q of src) scatter(q.geo, q.e, step, (x, y, z) => { if (y > y0 - 0.06 && y < y0 + 0.09 && x > -0.065 && x < 0.065) pts.push(x, y, z); });
  const n = pts.length / 3; if (n < 20) return null;
  let lo = 9, hi = -9; for (let i = 0; i < n; i++) { const z = pts[i * 3 + 2]; if (z < lo) lo = z; if (z > hi) hi = z; }
  const bin = 0.01, nb = Math.ceil((hi - lo) / bin) + 1, has = new Uint8Array(nb), zA = new Float32Array(nb).fill(9), zB = new Float32Array(nb).fill(-9);
  for (let i = 0; i < n; i++) {
    const x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2]; if (y < y0 - 0.008 || Math.abs(x) > 0.045) continue;
    const b = ((z - lo) / bin) | 0; has[b] = 1; if (z < zA[b]) zA[b] = z; if (z > zB[b]) zB[b] = z;
  }
  const c0 = clamp(((S0.z - lo) / bin) | 0, 0, nb - 1); let st = -1;
  for (let d = 0; d < 20 && st < 0; d++) { if (c0 - d >= 0 && has[c0 - d]) st = c0 - d; else if (c0 + d < nb && has[c0 + d]) st = c0 + d; }
  if (st < 0) return null;
  let ba = st, bb = st; const gap = S0.fitted ? nb : 4;
  for (let b = st; b >= 0 && ba - b <= gap; b--) if (has[b]) ba = b;
  for (let b = st; b < nb && b - bb <= gap; b++) if (has[b]) bb = b;
  const a = zA[ba], b = zB[bb], L = b - a; if (L < 0.04) return null;

  // The axis: the middle of each end's rim, when that is near where the eye is sent.
  const rim = (front) => {
    let xl = 9, xr = -9, top = -9, bot = 9;
    for (let i = 0; i < n; i++) {
      const x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2], d = front ? z - a : b - z; if (d < -0.001 || d > 0.025 || Math.abs(x) > 0.05 || y < y0 - 0.045) continue;
      if (y > y0 - 0.02) { if (x < xl) xl = x; if (x > xr) xr = x; } if (y > top) top = y; if (Math.abs(x) < 0.01 && y < bot) bot = y;
    }
    if (xr - xl < 0.012) return { x: 0, y: y0, r: 0.018 };
    const r = clamp((xr - xl) / 2, 0.012, 0.04), cx = clamp((xl + xr) / 2, -0.008, 0.008);
    let cy = top - r; if (bot > y0 - 0.044 && Math.abs((top - bot) / 2 - r) < r * 0.3) cy = (top + bot) / 2;
    return { x: cx, y: clamp(cy, y0 - 0.012, y0 + 0.012), r };
  };
  const F = rim(true), B = rim(false), cx = (F.x + B.x) / 2, cy = (F.y + B.y) / 2;

  const ns = clamp(Math.round(L / 0.012), 6, 40), ds = L / ns, R = new Float32Array((ns + 1) * NA);
  // Tube radius per slice from the upper half, to tell the tube from the mount under it.
  const up = new Float32Array(ns + 1);
  const ang = (x, y) => { const t = Math.atan2(x, y); return ((t < 0 ? t + Math.PI * 2 : t) / (Math.PI * 2)) * NA; };
  const si = (z) => clamp(Math.round((z - a) / ds), 0, ns);
  const inside = (z) => z >= a - 0.002 && z <= b + 0.002;
  const grow = (o, d) => { if (d > R[o]) R[o] = d; };
  const put = (z, x, y, d) => { const f = clamp((z - a) / ds, 0, ns), o = Math.min(ns - 1, f | 0) * NA, k = (ang(x, y) | 0) % NA, k2 = (k + 1) % NA; grow(o + k, d); grow(o + k2, d); grow(o + NA + k, d); grow(o + NA + k2, d); };
  for (let i = 0; i < n; i++) {
    const z = pts[i * 3 + 2]; if (!inside(z)) continue; const x = pts[i * 3] - cx, y = pts[i * 3 + 1] - cy; if (y < -0.004) continue;
    const d = Math.hypot(x, y); if (d > 0.065) continue; put(z, x, y, d);
  }
  { const v = new Float32Array(9); for (let i = 0; i <= ns; i++) { for (let k = -4; k <= 4; k++) v[k + 4] = R[i * NA + ((k + NA) % NA)]; v.sort(); up[i] = v[3]; } }
  for (let i = 1; i <= ns; i++) if (up[i] < 0.006) up[i] = up[i - 1];
  for (let i = ns - 1; i >= 0; i--) if (up[i] < 0.006) up[i] = up[i + 1];
  for (let i = 0; i <= ns; i++) up[i] = clamp(up[i] || 0.016, 0.011, 0.04);
  for (let i = 0; i < n; i++) {
    const z = pts[i * 3 + 2]; if (!inside(z)) continue; const x = pts[i * 3] - cx, y = pts[i * 3 + 1] - cy; if (y >= -0.004) continue;
    const s = si(z), d = Math.hypot(x, y), cap = up[s] * 1.25 + 0.004; if (d > cap + 0.02) continue;
    put(z, x, y, Math.min(d, cap));
  }
  for (let i = 0; i <= ns; i++) for (let k = 0; k < NA; k++) { const o = i * NA + k; if (R[o] < up[i] * 0.8) R[o] = up[i] * (k > 5 && k < 11 ? 0.95 : 0.85); }
  // Span the gaps beside turrets and between rings.
  const E = R.slice(), drop = 0.7 * ds;
  for (let k = 0; k < NA; k++) {
    for (let i = 1; i <= ns; i++) E[i * NA + k] = Math.max(E[i * NA + k], E[(i - 1) * NA + k] - drop);
    for (let i = ns - 1; i >= 0; i--) E[i * NA + k] = Math.max(E[i * NA + k], E[(i + 1) * NA + k] - drop);
  }
  for (let i = 0; i <= ns; i++) {
    const row = E.slice(i * NA, i * NA + NA);
    for (let k = 0; k < NA; k++) { let v = row[k]; for (let d = 1; d <= 3; d++) { const f = 1 / Math.cos(d * Math.PI * 2 / NA * 0.85); v = Math.max(v, row[(k + d) % NA] / f, row[(k - d + NA) % NA] / f); } E[i * NA + k] = v; }
  }
  const look = (E) => (z, t) => {
    const f = clamp((z - a) / ds, 0, ns - 0.001), i = f | 0, u = f - i; let g = (t / (Math.PI * 2)) * NA; g -= Math.floor(g / NA) * NA; const k = Math.min(NA - 1, g | 0), k2 = (k + 1) % NA, w = g - k, o = i * NA;
    return (E[o + k] * (1 - w) + E[o + k2] * w) * (1 - u) + (E[o + NA + k] * (1 - w) + E[o + NA + k2] * w) * u;
  };
  const tube = (z) => up[si(z)];
  return { a, b, L, cx, cy, ns, ds, rad: look(E), skin: look(R), tube, rf: F.r, rb: B.r, fitted: S0.fitted };
}

const measured = new WeakMap();
/** scopeOf, remembered for the shape it was measured on. */
function scopeFor(src, S0, step) {
  if (!src.length) return null; const key = src.length + ':' + S0.y + ':' + S0.z + ':' + step + ':' + (src[0].e ? src[0].e[13] + ':' + src[0].e[14] : '');
  let c = measured.get(src[0].geo); if (!c) measured.set(src[0].geo, c = new Map());
  if (!c.has(key)) c.set(key, scopeOf(src, S0, step)); return c.get(key);
}

const plainOf = (o) => (o.userData.made && o.geometry === o.userData.made ? o.userData.plain : o.geometry);

/** Everything the cover of a held gun has to know: its parts where they rest, what is fitted, and its sights. */
function heldGun(entry, V) {
  const w = V.cur, t = V.curT, W = WEAPONS[w], m = entry.m, v = attOf(t), parts = [];
  const add = (o, kind, parent) => {
    if (!o || !o.visible || o.userData.ghillie) return; o.updateMatrix(); const e = new THREE.Matrix4().multiplyMatrices(parent, o.matrix);
    if (o.isMesh && o.geometry?.attributes.position) parts.push({ geo: plainOf(o), e: e.elements, kind });
    for (const c of o.children) add(c, kind, e);
  };
  for (const k of ['body', 'bolt', 'extra', 'irons']) { const o = entry.p[k]; if (o && (o.visible || k === 'body')) parts.push({ geo: plainOf(o), e: null, kind: k === 'irons' ? 'iron' : 'body' }); }
  if (entry.mag && !W.rocket) { const e = new THREE.Matrix4().makeTranslation(0, entry.magY || 0, 0); for (const c of entry.mag.children) add(c, 'mag', e); }
  for (const i of SHOWN) {
    // A magnifier that swings aside is measured swung aside, so flipping it does not rebuild the cover.
    if (i === 3) continue; const f = i === 0 && v[0] && shapeOf(v[0]) === 7 && !W.pistol ? V.fits?.['0.' + shapeOf(ASIDE)] || V.att?.[0]?.[ASIDE] || V.fit[0] : V.fit[i], at = v[i] ? attPlace(m, i, W.pistol) : null; if (!f || !at) continue;
    const s = i === 1 && W.pistol ? 0.84 : 1, e = new THREE.Matrix4().makeRotationZ(i === 9 ? -CANT : 0).scale(new THREE.Vector3(s, s, s)).setPosition(at[0], at[1], at[2]);
    const kind = i === 0 ? 'optic' : i === 1 ? 'muzzle' : i === 2 ? 'under' : 'side';
    if (f.isMesh) parts.push({ geo: plainOf(f), e: e.elements, kind }); else for (const c of f.children) add(c, kind, e);
  }
  const hip = W.pistol ? [0.09, -0.125, -0.5] : W.rocket ? [0.13, -0.16, -0.26] : [0.136, -0.134, -0.385]; if (m.hip) for (let k = 0; k < 3; k++) hip[k] += m.hip[k];
  return { parts, pistol: !!W.pistol, bore: m.muzzle[1], tip: m.muzzle[2] - (MUZZLE_L[v[1]] || 0) * (W.pistol ? 0.84 : 1), sights: sightsOf(m, w, t), eyeZ: -hip[2], scope: scopeSight(m, w, t), through: throughOf(entry, V) };
}

/** Where the eye sits behind a scope that is looked through on the gun, [x, y, z, radius of the glass], or null. */
function throughOf(entry, V) {
  const w = V.cur, W = WEAPONS[w], v = attOf(V.curT); if (W.pistol || W.melee) return null;
  const s = statsFor(w, V.curT).modes.find((q) => !q.noads && q.scope); if (!s) return null;
  const real = v[0] && entry.m.mount.o ? (V.fits ? !!V.fits['0.' + shapeOf(v[0])] : false) : !!entry.skin, e = eyepieceOf(W.id, entry.m, v, sightOf(entry.m, v, s, false), real);
  return e && [e[0], e[1], e[2] + e[3] / GLASS_K, e[3]];
}

/** How far below the middle of the glass the muzzle sits, and the nearest anything on the gun may come to it, in radii of the glass. */
export const BARREL_AT = 0.42, BARREL_CLEAR = 0.22;
/**
 * Where a camera stands to see the front of the held gun through its scope: { x, y, z, near, t } in gun space, t the
 * slope from the middle of the glass to its rim. The view is framed for each gun, so short and long barrels both show.
 */
export function barrelView(entry, V) {
  if (!V.eye) return null; const v = attOf(V.curT), wrap = entry.wrap?.geometry, key = [V.cur, ...v, V.fits ? 1 : 0].join('.'), was = entry.fore;
  if (was && was.key === key && was.m === entry.m && was.wrap === wrap) return was; // flipping sights asks again
  const gun = heldGun(entry, V), m = entry.m, fitted = !!(v[0] && m.mount.o), bx = new THREE.Box3(), mx = new THREE.Matrix4(), cx = m.muzzle[0];
  let front = V.eye[2], tip = gun.tip;
  const box = (geo, e) => { if (!geo.boundingBox) geo.computeBoundingBox(); bx.copy(geo.boundingBox); if (e) bx.applyMatrix4(mx.fromArray(e)); return bx; };
  for (const q of gun.parts) { if (q.kind === 'optic') front = Math.min(front, box(q.geo, q.e).min.z); else if (q.kind === 'body' || q.kind === 'muzzle') tip = Math.min(tip, box(q.geo, q.e).min.z); }
  if (!fitted) { const G = scopeFor(gun.parts.filter((q) => q.kind === 'body'), { y: m.sight[0], z: m.sight[1], fitted: false }, 0.008); front = (G ? G.a : m.sight[1] - 0.34) - 0.012; }
  // A fitted scope is left out of this view, so on a short gun the view may begin behind its front. Cloth round the scope stays out too.
  const D = clamp((front - tip) * 1.05, 0.45, 0.8), cz = tip + D, from = clamp(fitted ? (wrap ? front - 0.03 : Math.max(front, tip + 0.28)) : front, tip + 0.06, cz - 0.05);
  const dz = 0.01, n = Math.max(4, Math.ceil((from - tip) / dz)), TOP = new Float32Array(n).fill(-9), WID = new Float32Array(n), at = (z) => clamp(((z - tip) / dz) | 0, 0, n - 1);
  const put = (x, y, z) => { if (z > from || z < tip - 0.01) return; const i = at(z), a = Math.abs(x - cx); if (a < 0.035 && y > TOP[i]) TOP[i] = y; if (y > gun.bore - 0.012 && a > WID[i]) WID[i] = a; };
  for (const q of gun.parts) if (q.kind === 'body' || q.kind === 'iron' || q.kind === 'muzzle' || q.kind === 'mag') { const b = box(q.geo, q.e); if (b.min.z <= from && b.max.y > gun.bore - 0.012) scatter(ahead(q.geo, q.e, from, gun.bore - 0.012), q.e, dz, put); }
  // The muzzle: the top of the first few centimetres, and how wide it is.
  const end = []; let wid = 0.008; for (let i = 0; i < Math.min(n, 8); i++) { if (TOP[i] > -8) end.push(TOP[i]); wid = Math.max(wid, Math.min(WID[i], 0.04)); } end.sort((a, b) => a - b);
  let ref = Math.max(end.length ? end[end.length >> 1] : 0, gun.bore + 0.006); const rz = tip + 0.03;
  if (wrap) { // cloth lies over the barrel and is framed with it, loose strands aside
    const C = new Float32Array(n).fill(-9); scatter(wrap, null, 0.015, (x, y, z) => { if (z > from || z < tip || Math.abs(x - cx) > 0.03) return; const i = at(z); if (y > C[i]) C[i] = y; });
    for (let i = 0; i < n; i++) if (TOP[i] > -8) TOP[i] = Math.max(TOP[i], Math.min(C[i], TOP[i] + 0.025)); ref += 0.012;
  }
  let peak = ref; for (let i = 0; i < n; i++) peak = Math.max(peak, TOP[i]);
  const slope = (cy) => { let s = 9; for (let i = 0; i < n; i++) if (TOP[i] > -8) s = Math.min(s, (cy - TOP[i]) / (cz - (tip + (i + 0.5) * dz))); return s; };
  // High enough that the top of the barrel shows and a fat muzzle does not fill the glass, and higher still where a post would reach the middle.
  let cy = Math.max(ref + Math.max(0.06, D * 0.13, wid / 0.2 * BARREL_AT), peak + 0.02), t = 0;
  for (let k = 0; k < 60; k++) { t = (cy - ref) / (cz - rz) / BARREL_AT; if (slope(cy) >= t * BARREL_CLEAR) break; cy += 0.005; }
  t = Math.min(t, slope(cy) / BARREL_CLEAR);
  // Where the view is cut off, slide the camera along until the cut lies below the rim.
  let y = -9; for (let i = Math.max(0, n - 4); i < n; i++) y = Math.max(y, TOP[i]);
  const back = y > -8 ? clamp(cz - from - (cy - y) / (t * 1.05), 0, Math.min(Math.max(0, cz - from - 0.03), D * 0.35)) : 0;
  return entry.fore = { x: cx, y: cy, z: cz - back, near: Math.max(0.02, cz - back - from), t: t * (cz - rz) / (cz - back - rz), wrap, key, m };
}
/** Only the faces of a shape that reach ahead of z and above y, for scatter to measure. */
function ahead(geo, e, z, y) {
  const A = geo.attributes.position.array, I = geo.index?.array, n = I ? I.length : A.length / 3, out = [], Y = e ? (i) => e[1] * A[i] + e[5] * A[i + 1] + e[9] * A[i + 2] + e[13] : (i) => A[i + 1], Z = e ? (i) => e[2] * A[i] + e[6] * A[i + 1] + e[10] * A[i + 2] + e[14] : (i) => A[i + 2];
  for (let t = 0; t + 2 < n; t += 3) { const a = (I ? I[t] : t) * 3, b = (I ? I[t + 1] : t + 1) * 3, c = (I ? I[t + 2] : t + 2) * 3; if ((Z(a) > z && Z(b) > z && Z(c) > z) || (Y(a) < y && Y(b) < y && Y(c) < y)) continue; for (const i of [a, b, c]) out.push(A[i], A[i + 1], A[i + 2]); }
  return { attributes: { position: { array: Float32Array.from(out), count: out.length / 3 } }, index: null };
}

const covers = new Map();
/** Which fitted scope the cover on someone else's gun has to go round. 0: none. S: the soldiers that draw it. Asked every frame. */
export function coverOptic(S, w, t) {
  const o = t ? attOf(t)[0] : 0; if (!o || !S.att?.[0]?.[o]) return 0;
  const k = w * 64 + o, m = S.models[w]; let c = covers.get(k);
  if (!c || c.m !== m) covers.set(k, c = { m, o: scopeSight(m, w, o)?.fitted ? shapeOf(o) : 0 });
  return c.o;
}
/** What the cover of a gun in someone else's hands has to know. o: from coverOptic. */
export function seenGun(S, w, o, geo) {
  const m = S.models[w], W = WEAPONS[w], parts = [{ geo, e: null, kind: 'body' }], scope = scopeSight(m, w, o);
  if (o && scope) { const at = attPlace(m, 0, false); parts.push({ geo: S.att[0][o].geometry, e: new THREE.Matrix4().makeTranslation(at[0], at[1], at[2]).elements, kind: 'optic' }); }
  // The coarse far shape keeps too little of a built-in scope to measure, so the near one is measured for both.
  return { parts, seen: true, pistol: !!W.pistol, bore: m.muzzle[1], tip: m.muzzle[2], sights: [], scope, measure: scope && !scope.fitted ? S.near[w].geometry : null };
}

/**
 * A ghillie cover for one gun. soldiers.js asks for 260 nearby and 80 far away and hands over seenGun;
 * dressGun hands over the whole held gun in `gun`.
 */
export function ghillie(body, pal, mat, sight, tufts = 420, thick = 1, bright = 1, gun = null) {
  const held = (!!gun && !gun.seen) || tufts >= 400, lod = held ? 0 : tufts <= 100 ? 2 : 1;
  let seed = 1234567; const r = () => { seed = (seed + 0x6D2B79F5) | 0; let q = Math.imul(seed ^ (seed >>> 15), 1 | seed); q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q; return ((q ^ (q >>> 14)) >>> 0) / 4294967296; };
  const rr = (a, b) => a + (b - a) * r();
  const parts = gun ? gun.parts : [{ geo: body.geometry, e: null, kind: 'body' }];
  const out = maker(lod === 0 ? 64000 : lod === 1 ? 14000 : 3000);
  const done = () => {
    if (!out.n) { out.v(0, 0, 0, 0, 1, 0, 0, 0, 0, 0); out.one(0, 0, 0); }
    const g = new THREE.BufferGeometry(), n = out.n; g.setAttribute('position', new THREE.BufferAttribute(out.P.slice(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(out.N.slice(0, n * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(out.C.slice(0, n * 3), 3));
    g.setAttribute('aMat', new THREE.BufferAttribute(out.M.slice(0, n), 1)); g.setAttribute('aBone', new THREE.BufferAttribute(new Float32Array(n).fill(MATTE), 1));
    g.setIndex(new THREE.BufferAttribute(n < 65536 ? Uint16Array.from(out.I.subarray(0, out.m)) : out.I.slice(0, out.m), 1)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.userData.ghillie = true; return m;
  };

  // ---- the scope gets a cover of its own, so the cloth over the gun passes under it
  const glass = gun?.scope ? scopeFor(gun.scope.fitted ? parts.filter((q) => q.kind === 'optic') : gun.measure ? [{ geo: gun.measure, e: null }] : parts.filter((q) => q.kind === 'body'), gun.scope, lod ? 0.008 : 0.006) : null;
  const under = glass && gun.sights.find((s) => !s.scope && !s.cant && !s.dot && s.y < glass.cy - 0.015); // irons looked through beneath it
  // ---- extent
  let z0 = 9, z1 = -9, y0 = 9, y1 = -9; const bx = new THREE.Box3(), mx = new THREE.Matrix4();
  for (const q of parts) {
    if (glass && q.kind === 'optic') continue;
    if (!q.geo.boundingBox) q.geo.computeBoundingBox(); bx.copy(q.geo.boundingBox); if (bx.isEmpty()) continue; if (q.e) bx.applyMatrix4(mx.fromArray(q.e));
    if (q.kind !== 'mag' && q.kind !== 'under' && q.kind !== 'side') { z0 = Math.min(z0, bx.min.z); z1 = Math.max(z1, bx.max.z); }
    y0 = Math.min(y0, bx.min.y); y1 = Math.max(y1, bx.max.y);
  }
  if (!(z1 - z0 > 0.05)) return done();
  const len = z1 - z0, pistol = gun ? gun.pistol : len < 0.42, S = pistol ? 0.5 : clamp(0.6 + len * 0.42, 0.78, 1.12);

  // ---- measure the outline: for each slice the top, the half width at each height, and the height across
  const dz = (pistol ? 0.006 : 0.012) * (lod === 2 ? 2 : 1), dy = pistol ? 0.004 : 0.007, dx = pistol ? 0.003 : 0.005;
  const nz = Math.max(6, Math.ceil(len / dz)), yLo = Math.max(y0, -0.25), ny = Math.max(4, Math.ceil((y1 - yLo) / dy) + 1), nx = 14, xMax = nx * dx - 1e-4;
  const HW = [new Float32Array(nz * ny), new Float32Array(nz * ny)], OCC = new Uint8Array(nz * ny), TOP = new Float32Array(nz).fill(-9), MT = new Float32Array(nz).fill(-9), TY = [new Float32Array(nz * nx).fill(-9), new Float32Array(nz * nx).fill(-9)];
  let flag = 1;
  const put = (x, y, z) => {
    if (z < z0 || z > z1 || y < yLo) return; if (glass && z > glass.a - 0.004 && z < glass.b + 0.004 && y > glass.cy - glass.tube(z) * 0.9) return; const i = Math.min(nz - 1, ((z - z0) / dz) | 0), j = Math.min(ny - 1, ((y - yLo) / dy) | 0), s = x < 0 ? 0 : 1, ax = Math.min(x < 0 ? -x : x, xMax), c = i * ny + j;
    if (ax > HW[s][c]) HW[s][c] = ax; OCC[c] |= flag; if (flag === 2) return;
    if (flag === 8) { if (y > MT[i]) MT[i] = y; return; }
    if (y > TOP[i]) TOP[i] = y; const k = i * nx + ((ax / dx) | 0); if (y > TY[s][k]) TY[s][k] = y;
  };
  for (const q of parts) { if (q.kind === 'iron' || (glass && q.kind === 'optic')) continue; flag = q.kind === 'mag' ? 8 : q.kind === 'under' ? 2 : q.kind === 'optic' ? 4 : q.kind === 'side' ? 2 : 1; scatter(q.geo, q.e, dz, put); }
  const zi = (z) => clamp(Math.floor((z - z0) / dz), 0, nz - 1), zc = (i) => z0 + (i + 0.5) * dz, yj = (y) => clamp(Math.floor((y - yLo) / dy), 0, ny - 1), yc = (j) => yLo + (j + 0.5) * dy;
  // A magazine that lies along the top carries the cover too.
  if (held && gun) for (let i = 0; i < nz; i++) if (MT[i] > TOP[i] && MT[i] > gun.bore && TOP[i] > -8) { TOP[i] = MT[i]; for (let j = yj(gun.bore); j < ny; j++) if (OCC[i * ny + j] & 8) OCC[i * ny + j] |= 1; }
  for (let i = 0; i < nz; i++) if (TOP[i] < -8) {
    let f = i - 1; if (f < 0) { f = i + 1; while (f < nz && TOP[f] < -8) f++; if (f >= nz) return done(); }
    TOP[i] = TOP[f]; for (let s = 0; s < 2; s++) { HW[s].copyWithin(i * ny, f * ny, f * ny + ny); TY[s].copyWithin(i * nx, f * nx, f * nx + nx); } OCC.copyWithin(i * ny, f * ny, f * ny + ny);
  }
  // Irons only widen the cloth a little; it does not climb their posts.
  for (const q of parts) if (q.kind === 'iron') scatter(q.geo, q.e, dz, (x, y, z) => { const i = zi(z), c = i * ny + yj(y), s = x < 0 ? 0 : 1; if (y < TOP[i] + 0.004 && Math.abs(x) > HW[s][c]) HW[s][c] = Math.min(Math.abs(x), 0.03); });

  let bore = gun?.bore; if (bore === undefined) { let lo = 9, hi = -9; for (let i = 0; i < 3; i++) for (let j = 0; j < ny; j++) if (OCC[i * ny + j]) { lo = Math.min(lo, yc(j)); hi = Math.max(hi, yc(j)); } bore = hi < lo ? 0.05 : hi - lo > 0.08 ? hi - 0.02 : (lo + hi) / 2; }

  // Underside of the main mass in each slice: down from the top, across small gaps.
  const UND = new Float32Array(nz), gap = Math.ceil((pistol ? 0.02 : 0.05) / dy);
  for (let i = 0; i < nz; i++) { let j = yj(TOP[i]), last = j, miss = 0; for (; j >= 0; j--) { if (OCC[i * ny + j] & 5) { last = j; miss = 0; } else if (++miss > gap) break; } UND[i] = yc(last) - dy / 2; }

  // ---- the cover runs from just behind the muzzle tip to just short of the butt
  const tip = gun ? Math.max(gun.tip, z0) : z0;
  const za = tip + (pistol ? 0.016 : clamp(len * 0.065, 0.04, 0.08)); let zb = z1 - (pistol ? 0.014 : 0.02);
  // Stop where the top of the butt turns down.
  if (!pistol) { let i = zi(zb); const ref = TOP[zi(zb - 0.08)]; while (i > nz / 2 && TOP[i] < ref - 0.05) i--; zb = Math.min(zb, zc(i)); }
  else for (let i = zi(Math.max(za, -0.03)); i < nz; i++) if (TOP[i] < bore - 0.004) { zb = Math.min(zb, zc(i) - 0.004); break; }
  if (zb - za < 0.03) return done();
  const ia = zi(za), ib = zi(zb), span = zb - za;

  // The resting line: thin posts and knobs are passed by.
  const T = new Float32Array(nz), R = Math.max(1, Math.round((pistol ? 0.014 : 0.036) / dz)), win = [];
  for (let i = 0; i < nz; i++) { win.length = 0; for (let k = -R; k <= R; k++) win.push(TOP[clamp(i + k, 0, nz - 1)]); win.sort((a, b) => a - b); T[i] = Math.min(TOP[i], win[Math.floor(win.length * 0.5)] + 0.014 * S); }
  const raw = T.slice();

  // ---- sights. Open sights and dots get a ceiling under the line of sight.
  const sights = gun ? gun.sights : [], CEIL = new Float32Array(nz).fill(1);
  // A scope that is also looked through at 1x keeps its lens open, which is all that view needs.
  const open = sights.filter((s) => !s.scope && !s.cant && !(glass && s !== under)), tunnels = sights.filter((s) => s.cant);
  const thin = 0.006 * S, SIDE = new Float32Array(nz), ROOM = new Float32Array(nz).fill(1); // SIDE: how much higher the flanks may rise beside the sight line
  for (const s of open) {
    const ez = s.z + s.relief, m0 = pistol ? (s.dot ? 0.009 : 0.0032) : s.dot === 2 ? 0.018 : s.dot ? 0.015 : 0.0065;
    // Posts of iron sights: short things near the line of sight that stand up from what is on both sides of them.
    const post = new Float32Array(nz);
    if (!s.dot && !pistol) for (let i = 0; i < nz; i++) {
      const z = zc(i); if (z > s.z + 0.06) break; let lo = 9, hi = 9; for (let k = 2; k <= 7; k++) { lo = Math.min(lo, TOP[clamp(i - k, 0, nz - 1)]); hi = Math.min(hi, TOP[clamp(i + k, 0, nz - 1)]); }
      const up = TOP[i] > s.y - 0.012 && TOP[i] - Math.max(lo, hi) > 0.01, rear = Math.abs(z - s.z) < 0.025;
      if (up || rear) { const reachP = up ? 4 : 2; for (let k = -reachP; k <= reachP; k++) { const q = clamp(i + k, 0, nz - 1); post[q] = Math.max(post[q], (up ? 1 : 0.6) * (1 - ease(reachP * 0.5, reachP + 1, Math.abs(k)))); } }
    }
    for (let i = 0; i < nz; i++) {
      const z = zc(i), d = Math.max(0, ez - z), back = ease(-0.02, 0.1, z - s.z);
      const drop = pistol ? m0 : Math.max(m0, mix((s.dot ? 0.045 : 0.028) * d, (s.dot ? 0.3 : 0.22) * d, back));
      // Not so low that the cloth sinks into the gun, but always under the line of sight.
      let c = Math.min(s.y - m0 * (s.dot ? 0.8 : 1), Math.max(s.y - drop, raw[i] + thin));
      if (post[i] > 0) c = mix(c, Math.min(c, Math.max(s.y - 0.03, Math.min(raw[i] - 0.008, s.y - 0.014))), post[i]);
      if (c < CEIL[i]) { CEIL[i] = c; SIDE[i] = pistol ? 0 : (s.dot ? Math.min(0.02, 0.035 * d) : clamp(s.y - 0.006 - c, 0, 0.008)) * (1 - post[i]) * (1 - back); }
    }
  }
  // Behind a scope that stays in view the eye is close, so the cover keeps low and snug round it.
  const thru = held && gun?.through;
  if (glass && !under) for (let i = 0; i < nz; i++) {
    // Nothing rises across either lens. Beside that lane the cover may stand higher.
    const z = zc(i), d = z < glass.a ? glass.a - z : z > glass.b ? z - glass.b : 0, rim = z < (glass.a + glass.b) / 2 ? glass.rf : glass.rb;
    const c = d > 0 ? glass.cy - rim * 0.75 + Math.max(0, d - (z < glass.a ? 0.04 : 0.08)) * 0.8 : glass.cy - glass.tube(z) * 0.5;
    CEIL[i] = d > 0 ? Math.max(c, Math.min(raw[i] + 0.012, glass.cy - rim * 0.3)) : c; SIDE[i] = d > 0 ? 0.04 : 0.015;
    if (thru) { const far = Math.max(0, thru[2] - z); CEIL[i] = Math.min(CEIL[i], Math.max(thru[1] - Math.max(thru[3] * 1.3, far * 0.3), raw[i] + thin)); SIDE[i] = Math.min(0.012, far * 0.03); }
  }
  for (let i = 0; i < nz; i++) ROOM[i] = CEIL[i] - raw[i];

  // ---- the cloth bridges dips and falls off high places in a slope
  const sunk = 0.007 * S, lim = (i) => Math.min(CEIL[i] - (pistol ? 0.0012 : 0.003 * S), Math.max(CEIL[i] - sunk, raw[i] - 0.001));
  for (let i = 0; i < nz; i++) T[i] = Math.min(T[i], lim(i));
  const fall = (open.length ? 1.6 : 1.0) * dz, fallF = 1.0 * dz;
  const lift0 = 0.035 * S;
  for (let i = 1; i < nz; i++) T[i] = Math.max(T[i], Math.min(T[i - 1] - fall, raw[i] + lift0));
  for (let i = nz - 2; i >= 0; i--) T[i] = Math.max(T[i], Math.min(T[i + 1] - fallF, raw[i] + lift0));
  for (let i = 0; i < nz; i++) T[i] = Math.min(T[i], lim(i));
  const blur = (A, n) => { for (let p = 0; p < n; p++) { const B = A.slice(); for (let i = 1; i < nz - 1; i++) A[i] = (B[i - 1] + 2 * B[i] + B[i + 1]) / 4; } };
  blur(T, 2);

  // How full the cover is along the gun: less at the ends and near the eye.
  const BULK = new Float32Array(nz), LOFT = new Float32Array(nz), FULL = new Float32Array(nz), SNUG = new Float32Array(nz);
  const nearEye = Math.min(thru ? thru[2] : 9, ...sights.filter((s) => !s.scope && !(glass && !s.cant && s !== under)).map((s) => s.z + s.relief));
  for (let i = 0; i < nz; i++) {
    const z = zc(i); let b = (0.7 + 0.3 * ease(0, 0.1 * S, z - za)) * (0.8 + 0.2 * ease(0, 0.06 * S, zb - z));
    if (held && gun && !pistol) {
      b *= 1 - 0.45 * ease(gun.eyeZ - 0.5, gun.eyeZ - 0.12, z);
      if (nearEye < 9) { SNUG[i] = ease(nearEye - 0.4, nearEye - 0.14, z); b *= 1 - 0.65 * SNUG[i]; }
    }
    BULK[i] = b;
    const l1 = fbm(z * 9 / S + 3, 1), l2 = noise(z * 21 / S, 5), l3 = fbm(z * 8 / S + 40, 8);
    LOFT[i] = (0.005 + 0.032 * ease(0.35, 0.7, l1) + 0.01 * l2) * S * b * (1 - 0.5 * ease(0.07, 0.1, raw[i] - bore));
    FULL[i] = (0.004 + 0.012 * ease(0.25, 0.8, l3)) * S * b;
  }

  // ---- hem
  const HEM = [new Float32Array(nz), new Float32Array(nz)], base = new Float32Array(nz), gz = 0;
  const gripY = pistol ? bore - 0.022 : Math.min(0.014, bore - 0.035), g0 = gz + (pistol ? -0.085 : -0.09), g1 = gz + (pistol ? 0.3 : 0.065);
  const gripK = (z) => ease(g0 - 0.04 * S, g0, z) * (1 - ease(g1, g1 + 0.05 * S, z));
  for (let i = 0; i < nz; i++) { const z = zc(i), floor = bore - (pistol ? 0.03 : (z > gz + 0.08 ? 0.1 : 0.075) * S); base[i] = Math.min(Math.max(UND[i], floor), raw[i] - 0.02 * S); }
  blur(base, 6);
  for (let s = 0; s < 2; s++) for (let i = 0; i < nz; i++) {
    const z = zc(i), n1 = fbm(z * 8 / S + s * 13, 11 + s), n2 = noise(z * 27 / S + s * 5, 21 + s);
    let hang = (pistol ? 0.036 : 0.095 * S) * (0.4 + 1.2 * n1) + (n2 - 0.5) * 0.03 * S;
    hang *= (pistol ? 0.7 + 0.3 * ease(0, 0.04, z - za) : 0.6 + 0.4 * ease(0, 0.1 * S, z - za)) * (0.7 + 0.3 * BULK[i]);
    let h = clamp(base[i] - hang, pistol ? T[i] - 0.075 : Math.max(T[i] - 0.24 * S, Math.min(base[i], bore - (z > gz + 0.08 ? 0.19 : 0.16) * S - 0.03 * n1)), T[i] - (pistol ? 0.035 : 0.05 * S));
    HEM[s][i] = mix(h, Math.max(h, Math.min(gripY + (n2 - 0.5) * 0.016 * S, T[i] - 0.024 * S)), gripK(z));
  }

  // Thin things that jut sideways, like charging handles, do not push the whole cloth out.
  for (let s = 0; s < 2; s++) { const A = HW[s], B = A.slice(); for (let i = 2; i < nz - 2; i++) for (let j = 0; j < ny; j++) { const o = i * ny + j, a = Math.max(B[o - ny], B[o - 2 * ny]), b = Math.max(B[o + ny], B[o + 2 * ny]); const give = SNUG[i] * 0.008; A[o] = Math.min(B[o], Math.max(a, b) + 0.006 * S + give, Math.min(a, b) + 0.012 * S + give); } }
  // ---- cross-sections. Going down, the cloth only widens, and it leans out ahead of anything that juts.
  const CW = [new Float32Array(nz * ny), new Float32Array(nz * ny)], wCap = pistol ? 0.026 : 0.045;
  for (let s = 0; s < 2; s++) {
    const A = HW[s], C = CW[s];
    for (let i = 0; i < nz; i++) {
      const jt = yj(T[i]), jb = yj(HEM[s][i] - 0.05 * S); let c = 0;
      for (let j = Math.min(ny - 1, jt + 2); j > jt; j--) c = Math.max(c, Math.min(A[i * ny + j], wCap));
      for (let j = jt; j >= 0; j--) { const o = i * ny + j; c = Math.max(j < jb ? 0 : Math.min(A[o], wCap), c - dy * 0.1); C[o] = c; }
      for (let j = jt + 1; j < ny; j++) C[i * ny + j] = C[i * ny + jt];
      for (let j = jb + 1; j <= jt; j++) { const o = i * ny + j; C[o] = Math.max(C[o], C[o - 1] - dy * 1.3); }
    }
    const sl = dz * 1.1;
    for (let j = 0; j < ny; j++) { for (let i = 1; i < nz; i++) C[i * ny + j] = Math.max(C[i * ny + j], C[(i - 1) * ny + j] - sl); for (let i = nz - 2; i >= 0; i--) C[i * ny + j] = Math.max(C[i * ny + j], C[(i + 1) * ny + j] - sl); }
  }

  // Each half section as K points evenly spaced from the crown down.
  const K = 32, LMAX = pistol ? 0.14 : 0.42 * S, ds = LMAX / (K - 1), pad = 0.0035 * S;
  const SEC = [new Float32Array(nz * K * 2), new Float32Array(nz * K * 2)], HL = [new Float32Array(nz), new Float32Array(nz)];
  const px = new Float32Array(ny + nx + 8), py = new Float32Array(ny + nx + 8);
  for (let s = 0; s < 2; s++) for (let i = 0; i < nz; i++) {
    const top = T[i], jt = yj(top), C = CW[s]; let n = 0;
    px[n] = 0; py[n++] = top + pad;
    // Over the shoulder, following what is there.
    const js = Math.max(0, jt - Math.round(0.014 * S / dy)), wS = Math.max(C[i * ny + js], 0.01 * S), yS = Math.min(yc(js), top - 0.006 * S);
    for (let k = 1; k <= 4; k++) {
      const f = k / 5, x = wS * f, col = Math.min(nx - 1, (x / dx) | 0), round = top - (top - yS) * f * f * f;
      const y = clamp(Math.max(round, Math.min(TY[s][i * nx + col], top)), yS, py[n - 1] - pad);
      px[n] = x + pad * f; py[n++] = y + pad;
    }
    let cx = wS + pad, cy = yS; px[n] = cx; py[n++] = cy;
    for (let j = js - 1; j >= 0 && cy > top - LMAX; j--) { cx = Math.max(C[i * ny + j] + pad, cx - dy * 0.12); cy = yc(j); px[n] = cx; py[n++] = cy; }
    for (let p = 0; p < 3; p++) for (let k = 1; k < n - 1; k++) { px[k] = Math.max(px[k] - 0.0008, mix(px[k], (px[k - 1] + px[k + 1]) / 2, 0.5)); py[k] = mix(py[k], (py[k - 1] + py[k + 1]) / 2, 0.5); }
    px[n] = cx + 0.01 * S; py[n++] = cy - LMAX;
    let acc = 0, k = 0, l = Math.hypot(px[1] - px[0], py[1] - py[0]); const O = SEC[s];
    for (let q = 0; q < K; q++) {
      const want = q * ds; while (k < n - 2 && acc + l < want) { acc += l; k++; l = Math.hypot(px[k + 1] - px[k], py[k + 1] - py[k]); }
      const f = clamp((want - acc) / (l || 1), 0, 1); O[(i * K + q) * 2] = mix(px[k], px[k + 1], f); O[(i * K + q) * 2 + 1] = mix(py[k], py[k + 1], f);
    }
  }
  for (let s = 0; s < 2; s++) {
    const O = SEC[s];
    for (let p = 0; p < 3; p++) { const B = O.slice(); for (let i = 1; i < nz - 1; i++) for (let q = 0; q < K * 2; q++) { const o = i * K * 2 + q; O[o] = (B[o - K * 2] + 2 * B[o] + B[o + K * 2]) / 4; } }
    for (let i = 0; i < nz; i++) { let q = 1; while (q < K - 1 && O[(i * K + q) * 2 + 1] > HEM[s][i]) q++; const ya = O[(i * K + q - 1) * 2 + 1], yb = O[(i * K + q) * 2 + 1]; HL[s][i] = (q - 1 + clamp((ya - HEM[s][i]) / ((ya - yb) || 1), 0, 1)) * ds; }
  }
  // Normals of the cloth, smoothed.
  const NRM = SEC.map((O) => { const N = new Float32Array(O.length); for (let i = 0; i < nz; i++) for (let q = 0; q < K; q++) { const a = (i * K + Math.max(0, q - 1)) * 2, b = (i * K + Math.min(K - 1, q + 1)) * 2, tx = O[b] - O[a], ty = O[b + 1] - O[a + 1], l = Math.hypot(tx, ty) || 1; N[(i * K + q) * 2] = q ? -ty / l : 0; N[(i * K + q) * 2 + 1] = q ? tx / l : 1; } return N; });

  const at1 = (A, z) => { const f = clamp((z - z0) / dz - 0.5, 0, nz - 1.001), i = f | 0; return A[i] + (A[i + 1] - A[i]) * (f - i); };
  const hemAt = (z, sg) => at1(HL[sg < 0 ? 0 : 1], z);
  // Point and outward normal on the cloth. u < 0 is the left side.
  let fx = 0, fy = 0, fnx = 0, fny = 1;
  const surf = (z, u) => {
    const s = u < 0 ? 0 : 1, sg = u < 0 ? -1 : 1, O = SEC[s], N = NRM[s], f = clamp((z - z0) / dz - 0.5, 0, nz - 1.001), i = f | 0, a = f - i, g = clamp(u * sg / ds, 0, K - 1.001), q = g | 0, b = g - q;
    const o = (i * K + q) * 2, o2 = o + K * 2, w00 = (1 - a) * (1 - b), w01 = (1 - a) * b, w10 = a * (1 - b), w11 = a * b;
    fx = sg * (O[o] * w00 + O[o + 2] * w01 + O[o2] * w10 + O[o2 + 2] * w11); fy = O[o + 1] * w00 + O[o + 3] * w01 + O[o2 + 1] * w10 + O[o2 + 3] * w11;
    fnx = sg * (N[o] * w00 + N[o + 2] * w01 + N[o2] * w10 + N[o2 + 2] * w11); fny = N[o + 1] * w00 + N[o + 3] * w01 + N[o2 + 1] * w10 + N[o2 + 3] * w11;
  };

  // ---- keep clear of the sights
  const tun = tunnels.map((s) => ({ ...s, c: Math.cos(s.roll), sn: Math.sin(s.roll), ez: s.z + s.relief })), soft = (pistol ? 0.0015 : 0.005 * S), flanked = open.length > 0 || !!glass, fl0 = glass && !under ? 0.014 : 0.012;
  const ceilAt = (x, z) => at1(CEIL, z) + (flanked ? at1(SIDE, z) * ease(fl0, fl0 + 0.02, x < 0 ? -x : x) : 0);
  /** Whether a point stands in the lane the eye looks along through a canted sight or through irons under a scope. */
  const lanes = !!glass && (tun.length > 0 || !!under), canted = lanes && tun.length > 0;
  const inLane = (x, y, z, grow = 0, own = true) => {
    for (const t of tun) {
      const ex = x - t.x, ey = y - t.y, d = Math.max(0.05, t.ez - z), lx = ex * t.c - ey * t.sn, ly = ex * t.sn + ey * t.c, back = ease(0, 0.15, z - t.z);
      const hw = Math.max(t.dot ? 0.015 : 0.012, d * 0.04) + 0.006 * back + grow, dn = Math.max(0.011, d * 0.03) + 0.008 * back + grow;
      if (ly > -dn && lx > -hw && lx < hw * 1.4) return true;
      if (lx <= -hw && lx > -hw * 2.2 && ly > -dn + (-hw - lx) * 1.3) return true;
      if (lx >= hw * 1.4 && ly > -dn + (lx - hw * 1.4) * 1.2) return true;
    }
    return own && !!under && inGap(x, y, z, grow);
  };
  const inGap = (x, y, z, grow) => { const d = Math.max(0.05, under.z + under.relief - z), hw = Math.max(0.014, d * 0.035) + grow; return Math.abs(x) < hw && y > under.y - 0.006 - grow && y < under.y + Math.max(0.014, d * 0.035) + grow; };
  /** The middle of that lane, where not even a thin layer on the scope itself may lie. */
  const inCore = (x, y, z, grow = 0) => {
    for (const t of tun) {
      const ex = x - t.x, ey = y - t.y, d = Math.max(0.05, t.ez - z), lx = ex * t.c - ey * t.sn, ly = ex * t.sn + ey * t.c, hw = Math.max(t.dot ? 0.011 : 0.008, d * 0.025) + grow;
      if (lx > -hw && lx < hw && ly > -Math.max(0.008, d * 0.02) - grow) return true;
    }
    return false;
  };
  /** The number of segments of the path in Q left before it enters a lane. */
  const trim = (seg, own) => { if (!lanes || (!own && !tun.length)) return seg; for (let k = 0; k <= seg; k++) { const o = k * 3; if (inLane(Q[o], Q[o + 1], Q[o + 2], 0.002, own) || (k && inLane((Q[o] + Q[o - 3]) / 2, (Q[o + 1] + Q[o - 2]) / 2, (Q[o + 2] + Q[o - 1]) / 2, 0.002, own))) return k - 1; } return seg; };
  const guard = (p, o) => {
    let x = p[o], y = p[o + 1]; const z = p[o + 2], c = ceilAt(x, z) - soft;
    if (y > c) y = c + soft * (1 - Math.exp((c - y) / soft));
    if (!glass) for (const t of tun) {
      const ex = x - t.x, ey = y - t.y, lx = ex * t.c - ey * t.sn, d = Math.max(0.05, t.ez - z); let ly = ex * t.sn + ey * t.c;
      const rad = Math.max(0.018, d * 0.07) + 0.02 * ease(0, 0.1, z - t.z), lim = -rad + Math.max(0, Math.abs(lx) - rad * 1.4) * (lx < 0 ? 1.1 : 0.5); if (ly > lim) ly = lim;
      x = t.x + lx * t.c + ly * t.sn; y = t.y - lx * t.sn + ly * t.c;
    }
    p[o] = x; p[o + 1] = y;
  };

  // ---- colours
  const which = Math.max(0, WRAPS.findIndex((w) => w[1] === pal) - 1), share = MIX[which] || MIX[0], G = GAIN[which] || GAIN[0];
  const gain = held ? G[0] : G[1] * (1 + (bright - 1) * 0.08), total = pal.reduce((a, _, i) => a + (share[i] ?? 0.1), 0);
  const pick = (v = r()) => { v *= total; for (let i = 0; i < pal.length; i++) { v -= share[i] ?? 0.1; if (v <= 0) return i; } return 0; };
  const avg = [0, 1, 2].map((k) => pal.reduce((a, c, i) => a + c[k] * (share[i] ?? 0.1), 0) / total);

  // ---- lumps: the cover swells in loose clumps, with darker creases between them
  let area = 0; for (let i = ia; i <= ib; i++) area += (HL[0][i] + HL[1][i]) * dz;
  const LUMP = [new Float32Array(nz * K), new Float32Array(nz * K)], lumps = [];
  for (let k = 0, n = Math.round(clamp(area / (0.005 * S * S), 10, 80)); k < n; k++) {
    const z = za + r() * span, sg = r() < 0.5 ? -1 : 1, hl = hemAt(z, sg), u = hl * Math.pow(r(), 1.3) * 0.85, rz = rr(0.028, 0.055) * S, ru = rr(0.05, 0.1) * S, h = rr(0.6, 1);
    lumps.push({ z, sg, u, rz, ru, h, dir: rr(-0.45, 0.45), c: pick(r() < 0.6 ? clamp((fbm(z * 11 / S + sg * 3.7 + u * 6, 40) - 0.25) * 2, 0, 0.999) : r()), tone: rr(0.65, 1.35) });
    for (let i = zi(z - rz); i <= zi(z + rz); i++) for (let s = 0; s < 2; s++) for (let q = 0; q < K; q++) {
      const a = (zc(i) - z) / rz, b = ((s ? 1 : -1) * sg * q * ds - u) / ru, d2 = a * a + b * b; if (d2 >= 1) continue;
      const v = h * (1 - d2), o = i * K + q; if (v > LUMP[s][o]) LUMP[s][o] = v;
    }
  }
  // How far the body of the cover stands off the cloth at each point.
  const reach = (held ? 0.04 : 0.042) * S, swell = 0.02 * S, OFF = [new Float32Array(nz * K), new Float32Array(nz * K)];
  for (let s = 0; s < 2; s++) for (let i = 0; i < nz; i++) for (let q = 0; q < K; q++) {
    const o = i * K + q, u = q * ds, crown = 1 - ease(0.015 * S, 0.09 * S, u), free = Math.max(0, u - HL[s][i] * 0.75);
    const v = LOFT[i] * crown + FULL[i] * (1 - crown * 0.5) + LUMP[s][o] * swell * BULK[i] + Math.min(free, 0.08 * S) * 0.12 * (1 - SNUG[i]);
    const cap = reach * (0.4 + 0.6 * BULK[i]) * (1 + crown * 0.4) * (1 - 0.5 * SNUG[i]) * (lanes && tun.length && s === 1 ? 0.5 : 1); OFF[s][o] = cap * (1 - Math.exp(-v / cap));
  }
  let fo = 0, fl = 0;
  const field = (z, u) => {
    const s = u < 0 ? 0 : 1, f = clamp((z - z0) / dz - 0.5, 0, nz - 1.001), i = f | 0, a = f - i, g = clamp((u < 0 ? -u : u) / ds, 0, K - 1.001), q = g | 0, b = g - q, o = i * K + q, o2 = o + K;
    const O = OFF[s], L = LUMP[s], w00 = (1 - a) * (1 - b), w01 = (1 - a) * b, w10 = a * (1 - b), w11 = a * b;
    fo = O[o] * w00 + O[o + 1] * w01 + O[o2] * w10 + O[o2 + 1] * w11; fl = L[o] * w00 + L[o + 1] * w01 + L[o2] * w10 + L[o2 + 1] * w11;
  };
  // Where the sight line runs just over the gun, the cloth parts and hangs from the shoulders.
  const tight = pistol ? 0.0008 : 0.0025 * S, part = (z) => { const room = at1(ROOM, z); return room < tight ? (pistol ? 0.004 : 0.01 * S) + Math.min(0.03, (tight - room) * 1.2) : -1; };

  // ---- backing: overlapping tapered locks, dark at the edges, that close the gaps between strands
  const tmp = new Float32Array(3), Q = new Float32Array(12 * 3), QN = new Float32Array(12 * 3);
  const close = held && gun && !pistol ? Math.max(za + span * 0.4, Math.min(nearEye, gun.eyeZ) - 0.34) : 9;
  // How near the eye a point is when aiming: 1 within a hand's width of it.
  const eyeAt = held && gun && !pistol ? (nearEye < 9 ? nearEye : gun.eyeZ - 0.15) : 9, prox = (z) => (eyeAt < 9 ? ease(eyeAt - 0.42, eyeAt - 0.12, z) : 0);
  // Squeeze the layers under the sight ceiling instead of flattening them onto it, fading out round the shoulder.
  const squeeze = (off, x, y, ny, z) => { if (ny < -0.1) return off; const room = (ceilAt(x, z) - y) / Math.max(ny, 0.3); if (room > 0.3) return off; const rm = room < 0.0012 ? 0.0012 : room; return mix(off, rm * (1 - Math.exp(-off / rm)), ease(-0.1, 0.35, ny)); };
  const culler = (hit) => (a, b, c) => { const P = out.P; a *= 3; b *= 3; c *= 3; if (!hit(P[a], P[a + 1], P[a + 2]) && !hit(P[b], P[b + 1], P[b + 2]) && !hit(P[c], P[c + 1], P[c + 2]) && !hit((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3)) out.t(a / 3, b / 3, c / 3); };
  const face = canted ? culler((x, y, z) => inCore(x, y, z, 0.002)) : out.t;
  const zMin = za - 0.015 * S, zMax = zb + 0.012 * S;
  {
    const pitch = [0.006, 0.016, 0.035][lod] * (pistol ? 0.6 : 1), n = Math.max(6, Math.round(span / pitch));
    for (let ci = 0; ci < n; ci++) for (let sg = -1; sg <= 1; sg += 2) {
      const z = za + span * (ci + r()) / n, hl = hemAt(z, sg), pr = prox(z), rows = pr > 0.05 ? 4 : 3, endK = 0.5 + 0.5 * ease(0, 0.05 * S, Math.min(z - za, zb - z));
      const u0 = Math.max(-0.012 * S, part(z)), L = (hl * (lod === 2 ? rr(0.7, 1) : lod ? rr(0.55, 0.9) : z > close ? rr(0.55, 0.8) : rr(0.55, 0.85)) - u0) * endK; if (L < 0.01 * S) continue;
      const c = pal[pick()], sh = gain * rr(0.3, 0.55) * (1 - 0.15 * pr), hw0 = pitch * rr(0.8, 1.2), skew = rr(-0.25, 0.25), deep = rr(0.25, 0.5) * (1 - 0.3 * pr), first = out.n; out.room(rows * 3 + 1, rows * 24);
      for (let q = 0; q <= rows; q++) {
        const f = q / rows, u = sg * (u0 + L * f), zc0 = z + skew * L * f, hw = hw0 * (q === 0 ? 0.7 : 1 - 0.75 * f * f);
        for (let e = -1; e <= 1; e++) {
          if (q === rows && e) continue;
          const zz = clamp(zc0 + e * hw * sg, za - 0.005, zb + 0.005); surf(zz, u); field(zz, u);
          let off = 0.0008 * S + fo * deep * (e ? 0.5 : 1.1) * (1 - f * 0.5);
          if (canted && inLane(fx + fnx * off, fy + fny * off, zz, 0.004, false)) off = 0.0008;
          if (fny > 0.15) off = Math.min(off, Math.max(0.0005, (ceilAt(fx, zz) - fy) / fny * 0.5));
          const hue = 0.7 - 0.5 * pr;
          tmp[0] = fx + fnx * off; tmp[1] = fy + fny * off; tmp[2] = zz; guard(tmp, 0); const k = sh * (e ? 0.7 : 1.1) * (0.55 + 0.8 * fl);
          out.v(tmp[0], tmp[1], zz, fnx, fny + 0.4, e * sg * 0.5, mix(avg[0], c[0], hue) * k, mix(avg[1], c[1], hue) * k, mix(avg[2], c[2], hue) * k, 0.3);
        }
      }
      for (let q = 0; q < rows - 1; q++) for (let e = 0; e < 2; e++) { const a = first + q * 3 + e; face(a, a + 1, a + 3); face(a + 1, a + 4, a + 3); }
      const a = first + (rows - 1) * 3; face(a, a + 1, a + 3); face(a + 1, a + 2, a + 3);
    }
  }

  // ---- strands
  const budget = Math.round((glass ? (under || tunnels.length ? 0.75 : 0.8) : 1) * (lod === 0 ? clamp(area * (pistol ? 70000 : 20000), 1100, 4200) : lod === 1 ? clamp(area * (pistol ? 14000 : 6000), 300, 1300) : clamp(area * (pistol ? 4000 : 2000), 100, 380)));
  const wid = [0.00145, 0.0028 * clamp(thick / 2.4, 0.8, 1.3), 0.0065][lod] * (pistol ? 0.75 : 1);

  /**
   * One tapered strand of length L from (z, u). head: its heading on the cloth, 0 straight down side sg, +-1.57 along the gun.
   * It bends toward straight down as it goes. form: 0 flat, seen from outside; 1 flat, seen from both sides; 2 round.
   */
  const strand = (z, u, sg, L, head, bend, lift, arch, curl, fr, ph, cr, cg, cb, w, flick, form, seg) => {
    if (lanes && tun.length) for (let i = 0; i < 10; i++) { surf(z, u); if (!inLane(fx + fnx * 0.006, fy + fny * 0.006, z, 0.004, false)) break; u += sg * 0.01; }
    const st = L / seg, pr = prox(z + 0.04), amp = (0.35 + 0.65 * at1(BULK, z)) * (1 - 0.6 * at1(SNUG, z)); let cz = z, cu = u, hd = head;
    for (let k = 0; k <= seg; k++) {
      const f = k / seg, an = ph + f * fr, ch = Math.cos(hd), sh = Math.sin(hd), wave = Math.sin(an) * curl * (0.2 + f);
      const zz = clamp(cz + wave * ch, zMin, zMax), uu = cu - sg * wave * sh * 0.6;
      cz += sh * st; cu += sg * ch * st; hd *= bend;
      surf(zz, uu); field(zz, uu);
      let off = fo * (0.6 + lift) + (arch * Math.sin(Math.PI * f * 0.85) + flick * f * f + Math.cos(an) * curl * 0.4 * f) * amp;
      off = (off < 0 ? 0 : off) + 0.002 * S;
      off = squeeze(off, fx, fy, fny, zz);
      if (lanes && tun.length && inLane(fx + fnx * off, fy + fny * off, zz, 0.006, false)) off *= 0.25;
      const beyond = zz < za ? za - zz : zz > zb ? zz - zb : 0;
      Q[k * 3] = fx + fnx * off; Q[k * 3 + 1] = fy + fny * off - beyond; Q[k * 3 + 2] = zz;
      guard(Q, k * 3); QN[k * 3] = fnx; QN[k * 3 + 1] = fny; QN[k * 3 + 2] = fl;
    }
    if (seg > 3) for (let p = seg > 4 || form === 2 ? 2 : 1; p > 0; p--) for (let k = 1; k < seg; k++) for (let e = 0; e < 3; e++) { const o = k * 3 + e; Q[o] = Q[o] * 0.5 + (Q[o - 3] + Q[o + 3]) * 0.25; }
    emit(trim(seg, false), form, cr, cg, cb, w, pr);
  };
  /** Draws the strand whose path is in Q. */
  const emit = (seg, form, cr, cg, cb, w, pr) => {
    if (seg < 1) return;
    const ring = form === 2 ? 3 : 2; out.room(seg * ring + 1, seg * 18);
    const jx = rr(-0.25, 0.25), jy = rr(-0.1, 0.25), jz = rr(-0.35, 0.35), v0 = out.n, tw = form === 1 ? rr(-1, 1) : rr(-0.5, 0.5), tws = rr(-0.8, 0.8) * (form === 1 ? 1 : 0.4) * (1 - pr);
    for (let k = 0; k <= seg; k++) {
      const o = k * 3, a = (k ? k - 1 : 0) * 3, b = (k < seg ? k + 1 : seg) * 3, f = k / seg;
      let tx = Q[b] - Q[a], ty = Q[b + 1] - Q[a + 1], tz = Q[b + 2] - Q[a + 2]; const tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      const nx = QN[o], ny = QN[o + 1];
      // s = tangent x normal and q = s x tangent, so faces wound from -s to +s and on along the strand face outward.
      let sx = -tz * ny, sy = tz * nx, sz = tx * ny - ty * nx, sl = Math.sqrt(sx * sx + sy * sy + sz * sz); if (sl < 1e-3) { sx = 0; sy = 0; sz = 1; sl = 1; } sx /= sl; sy /= sl; sz /= sl;
      const qx = sy * tz - sz * ty, qy = sz * tx - sx * tz, qz = sx * ty - sy * tx;
      const sh = gain * (0.4 + 0.75 * Math.sqrt(f)) * (0.45 + 1.0 * QN[o + 2]), ao = 0.4 * (1 - f) * (1 - f) + 0.3 * (1 - QN[o + 2]);
      const mx_ = nx * 0.8 + jx, my = ny * 0.8 + 0.45 + jy, mz = jz, x = Q[o], y = Q[o + 1], zz = Q[o + 2];
      if (k === seg) { out.v(x, y, zz, mx_, my, mz, cr * sh, cg * sh, cb * sh, ao); break; }
      const hw = w * (k === 0 ? 0.55 : 1.1 - 0.65 * f * f) * (pr > 0 ? 1 - 0.4 * prox(zz) : 1);
      if (form === 2) {
        for (let e = 0; e < 3; e++) {
          const an = tw * 3 + tws * 2 * f + e * 2.0944, ca = Math.cos(an), sa = Math.sin(an), dx = qx * ca + sx * sa, dy = qy * ca + sy * sa, dz = qz * ca + sz * sa, t1 = sh * (0.85 + 0.35 * ca);
          out.v(x + dx * hw, y + dy * hw, zz + dz * hw, mx_ + dx * 0.9, my + dy * 0.9, mz + dz * 0.9, cr * t1, cg * t1, cb * t1, ao + 0.1 * (1 - ca));
        }
      } else {
        const ang = tw + tws * f, ca = Math.cos(ang), sa = Math.sin(ang), e1 = sh * 1.08, e2 = sh * 0.86;
        sx = sx * ca + qx * sa; sy = sy * ca + qy * sa; sz = sz * ca + qz * sa;
        out.v(x - sx * hw, y - sy * hw, zz - sz * hw, mx_ - sx * 0.5, my - sy * 0.5, mz - sz * 0.5, cr * e1, cg * e1, cb * e1, ao);
        out.v(x + sx * hw, y + sy * hw, zz + sz * hw, mx_ + sx * 0.5, my + sy * 0.5, mz + sz * 0.5, cr * e2, cg * e2, cb * e2, ao);
      }
    }
    if (form === 2) {
      for (let k = 0; k < seg; k++) for (let e = 0; e < 3; e++) {
        const a = v0 + k * 3 + e, b = v0 + k * 3 + (e + 1) % 3;
        if (k === seg - 1) out.one(a, b, v0 + seg * 3); else { out.one(a, b, a + 3); out.one(b, b + 3, a + 3); }
      }
    } else {
      const tri = form ? out.t : out.one;
      for (let k = 0; k < seg - 1; k++) { const a = v0 + k * 2; tri(a, a + 1, a + 2); tri(a + 1, a + 3, a + 2); }
      const a = v0 + (seg - 1) * 2; tri(a, a + 1, a + 2);
    }
  };

  // A coarser, darker under layer first, so the backing stays hidden.
  if (lod < 2) for (let k = 0, n = Math.round(budget * 0.3); k < n; k++) {
    const z = za + r() * span, sg = r() < 0.5 ? -1 : 1, hl = hemAt(z, sg), u0 = Math.max(hl * rr(-0.1, 0.6) * (0.4 + 0.6 * r()), part(z)), c = pal[pick()], near = z > close - 0.06, t = rr(0.55, 0.9) * (near ? 0.8 : 1);
    const L = clamp((hl - u0) * rr(0.5, 0.9), 0.03 * S, 0.09 * S);
    strand(z, sg * u0, sg, L, (r() < 0.5 ? -1 : 1) * rr(0.1, 0.7), 0.85, 0, 0.002 * S, 0.003 * S, 4, r() * 6.3, c[0] * t, c[1] * t, c[2] * t, wid * (near ? 0.9 : 1.8), 0, 0, near ? 4 : 2);
  }

  // Locks of strands. Each lock leaves from one spot, hangs together and draws in toward its tip.
  const per = [9, 6, 4][lod]; let made = 0;
  const nearShare = close < zb ? (zb - close) / span : 0; let rounds = lod ? 0 : 250;
  while (made < budget) {
    const B = lumps[(r() * lumps.length) | 0], loose = r() < 0.25;
    let z = loose ? za + r() * span : clamp(B.z + rr(-0.8, 0.8) * B.rz, za, zb); const sg = loose ? (r() < 0.5 ? -1 : 1) : B.sg;
    if (nearShare && r() < 0.08) z = rr(close, Math.min(zb, eyeAt));
    const hl = hemAt(z, sg), near = z > close - 0.08, kind = near ? r() * 0.9 : r(), ci = loose ? pick() : B.c, tone = (loose ? rr(0.75, 1.2) : B.tone) * rr(0.9, 1.1);
    const n = Math.max(2, Math.round(per * rr(0.6, 1.5))), spread = rr(0.006, 0.014) * S * (lod ? 1.5 : 1), ph = r() * 6.3, dir = loose ? rr(-0.45, 0.45) : B.dir;
    let u0, L, head, bend, lift, arch, curl, flick = 0;
    if (kind < 0.24) { // over the crown, lying along the gun and turning down
      u0 = rr(-0.015, 0.02) * S; L = rr(0.045, 0.1) * S; head = (dir < 0 ? -1 : 1) * rr(0.6, 1.4); bend = rr(0.7, 0.93); lift = rr(0.3, 0.7); arch = rr(0.004, 0.014) * S; curl = rr(0.003, 0.007) * S;
    } else if (kind < 0.64) { // hanging down the side
      u0 = loose ? hl * Math.pow(r(), 1.3) * 0.6 - 0.006 * S : clamp(B.u - B.ru * rr(0.1, 0.8), -0.006 * S, hl * 0.6); L = clamp((hl - u0) * rr(0.7, 1.15), 0.05 * S, 0.19 * S); head = dir + rr(-0.25, 0.25); bend = rr(0.75, 0.95); lift = rr(0.2, 0.7); arch = rr(0.002, 0.01) * S; curl = rr(0.004, 0.011) * S; flick = rr(0, 0.006) * S;
    } else if (kind < 0.9) { // the ragged fringe
      u0 = hl * rr(0.4, 0.7); L = hl - u0 + rr(-0.01, 0.04) * S; head = dir * 0.6 + rr(-0.2, 0.2); bend = 0.85; lift = rr(0.1, 0.5); arch = rr(0, 0.006) * S; curl = rr(0.004, 0.011) * S; flick = rr(-0.004, 0.01) * S;
    } else { // loose strays that break the outline
      u0 = hl * rr(-0.05, 0.55); L = rr(0.04, 0.09) * S; head = rr(-1.3, 1.3); bend = rr(0.9, 1.05); lift = rr(0.5, 0.9); arch = rr(0.01, 0.02) * S; curl = rr(0.007, 0.014) * S; flick = rr(0.005, 0.016) * S;
    }
    if (near) { curl *= 0.6; arch *= 0.6; flick *= 0.5; L = Math.min(L, 0.12); if (kind < 0.64 && u0 < 0.02) { head = (r() < 0.5 ? -1 : 1) * rr(0.3, 1.4); bend = rr(0.8, 0.95); } }
    const gapU = part(z); if (u0 < gapU) { L = Math.max(0.03 * S, L - (gapU - u0) * 0.5); u0 = gapU; }
    const most = Math.max(0.025 * S, (hl - u0 + mix(0.055, 0.012, pistol ? 0.5 : gripK(z)) * S) / Math.max(0.5, Math.cos(head * 0.7))), gather = rr(-0.4, 0.05), cnt = kind >= 0.9 ? Math.ceil(n / 2) : n;
    const fr = rr(3, 6), BS = [0, 0, 2, 4 / 3, 1, 0.8, 4 / 6, 4 / 7, 0.5, 4 / 9].map((e) => Math.pow(bend, e));
    for (let k = 0; k < cnt && made < budget; k++, made++) {
      const c = pal[r() < (ci === 3 && !which ? 0.5 : 0.75) ? ci : pick()], c2 = pal[ci], t = tone * rr(0.7, 1.3), bl = r() * 0.5, oz = rr(-1, 1);
      const len1 = Math.min(L * rr(0.6, 1.2), most * rr(0.85, 1.1)), free = kind >= 0.64 || u0 + len1 * Math.cos(head * 0.7) > hl * 0.6;
      let form = lod > 0 || free ? 1 : 0, seg = lod === 2 ? 2 : lod === 1 ? (len1 > 0.09 * S ? 3 : 2) : len1 > 0.12 * S ? 4 : len1 > 0.07 * S ? 3 : 2;
      if (near) { seg = clamp(Math.round(len1 / 0.02), 4, 6); if (rounds > 0 && u0 < hl * 0.5 && z < eyeAt && r() < 0.35) { form = 2; rounds--; seg = Math.max(5, seg); } }
      const w = wid * rr(0.7, 1.35) * (form > 1 ? 0.6 : near ? 0.75 : 1);
      strand(z + oz * spread, sg * (u0 + rr(-0.6, 0.6) * spread), sg, len1, head + oz * gather + rr(-0.12, 0.12) * (near ? 2.5 : 1), BS[seg], lift * rr(0.6, 1.3), arch * rr(0.5, 1.4), curl * rr(0.6, 1.4), fr * rr(0.85, 1.15), ph + rr(-0.7, 0.7),
        mix(c[0], c2[0], bl) * t, mix(c[1], c2[1], bl) * t, mix(c[2], c2[2], bl) * t, w, flick * rr(0.3, 1.3), form, seg);
    }
  }
  // Close to the eye, a nap of fine fibres in small loose tufts lies over the crown and hides the coarser layers.
  if (nearShare) for (let k = 0, zEnd = Math.min(zb, eyeAt), n = Math.round(clamp((zEnd - close) * 2400, 300, 800)); k < n;) {
    const z = rr(close - 0.03, zEnd), sg = r() < 0.5 ? -1 : 1, hl = hemAt(z, sg), u0 = Math.max(Math.min(hl * 0.6, 0.055) * Math.pow(r(), 1.3) - 0.012, part(z)), ci = pick(r() < 0.5 ? clamp((fbm(z * 16 + sg, 40) - 0.25) * 2, 0, 0.999) : r());
    const head = (r() < 0.5 ? -1 : 1) * rr(0.2, 1.5), bend = rr(0.86, 0.98), L = rr(0.035, 0.075), curl = rr(0.002, 0.006), ph = r() * 6.3, lift = rr(0.2, 0.8), tone = rr(0.75, 1.15);
    for (let j = 0, m = 3 + ((r() * 5) | 0); j < m; j++, k++) {
      const c = pal[r() < 0.7 ? ci : pick()], t = tone * rr(0.75, 1.2), round = j === 0;
      strand(z + rr(-0.006, 0.006), sg * (u0 + rr(-0.005, 0.005)), sg, L * rr(0.6, 1.2), head + rr(-0.35, 0.35), bend, lift * rr(0.6, 1.3), rr(0, 0.005), curl * rr(0.6, 1.4), 4, ph + rr(-1, 1), c[0] * t, c[1] * t, c[2] * t, wid * rr(0.55, 0.9), 0, round ? 2 : 1, 5);
    }
  }
  // ---- the cover round the scope, from rim to rim, leaving both lenses open
  if (glass) {
    const G = glass, inset = lod === 2 ? 0 : 0.002, s0 = G.a + inset, s1 = G.b - inset, padG = [0.0025, 0.0035, 0.005][lod];
    const loose = !under && !thru; // with irons under the scope, or the eye right behind it, nothing hangs down across the view
    const lumpG = (z, t) => ease(0.25, 0.75, 0.6 * noise(z * 22 + Math.cos(t) * 1.1 + Math.sin(t) * 0.8, 61) + 0.4 * noise(z * 50 + Math.sin(t) * 1.6, 67));
    const endG = (z) => 0.4 + 0.6 * ease(0, 0.03, Math.min(z - G.a, G.b - z));
    const thickG = thru ? 0.006 : loose ? 0.016 : 0.01;
    // Beside a canted sight the cover lies flat on the metal, so the scope stays covered and the sight clear.
    let FLAT = null;
    if (canted) {
      FLAT = new Float32Array((G.ns + 1) * NA);
      for (let i = 0; i <= G.ns; i++) for (let k = 0; k < NA; k++) {
        const z = G.a + i * G.ds, t = (k / NA) * Math.PI * 2, r0 = G.rad(z, t) + padG, sx = Math.sin(t), sy = Math.cos(t);
        for (let j = 0; j <= 4; j++) { const q = r0 + j * 0.007; if (inLane(G.cx + sx * q, G.cy + sy * q, z, 0.006)) { FLAT[i * NA + k] = 1 - j * 0.2; break; } }
      }
      const B = FLAT.slice(); for (let i = 0; i <= G.ns; i++) for (let k = 0; k < NA; k++) for (let a = -2; a <= 2; a++) for (let b = -1; b <= 1; b++) { const v = B[clamp(i + a, 0, G.ns) * NA + ((k + b + NA) % NA)] - 0.25 * Math.max(Math.abs(a), Math.abs(b)); if (v > FLAT[i * NA + k]) FLAT[i * NA + k] = v; }
    }
    const flatAt = (z, t) => { if (!FLAT) return 0; const f = clamp((z - G.a) / G.ds, 0, G.ns - 0.001), i = f | 0, u = f - i; let g = (t / (Math.PI * 2)) * NA; g -= Math.floor(g / NA) * NA; const k = Math.min(NA - 1, g | 0), k2 = (k + 1) % NA, w = g - k, o = i * NA; return (FLAT[o + k] * (1 - w) + FLAT[o + k2] * w) * (1 - u) + (FLAT[o + NA + k] * (1 - w) + FLAT[o + NA + k2] * w) * u; };
    const place = (z, t, off, o) => {
      let rr0 = G.rad(z, t) + padG + off; const sx = Math.sin(t), sy = Math.cos(t);
      if (thru) rr0 = mix(rr0, Math.max(G.skin(z, t), G.tube(z)) + 0.0018 + Math.min(off, 0.02) * 0.35, 0.85);
      if (FLAT) { const f = flatAt(z, t); if (f > 0) rr0 = mix(rr0, G.skin(z, t) + 0.0015 + Math.min(off, 0.02) * 0.12, ease(0, 0.7, f)); }
      Q[o] = G.cx + sx * rr0; Q[o + 1] = G.cy + sy * rr0; Q[o + 2] = z; QN[o] = sx; QN[o + 1] = sy;
    };
    const stopG = (x, y, z, grow = 0) => (canted && inCore(x, y, z, grow)) || (!!under && inGap(x, y, z, grow));
    const faceG = lanes ? culler((x, y, z) => stopG(x, y, z)) : out.t;
    const trimG = (seg, from) => { if (!lanes) return seg; for (let k = 0; k <= seg; k++) { const o = k * 3, hit = k >= from ? inLane : stopG; if (hit(Q[o], Q[o + 1], Q[o + 2], 0.002) || (k && hit((Q[o] + Q[o - 3]) / 2, (Q[o + 1] + Q[o - 2]) / 2, (Q[o + 2] + Q[o - 1]) / 2, 0.002))) return k - 1; } return seg; };
    // A snug lining, so no metal shows between the strands.
    const nzG = lod === 0 ? G.ns : lod === 1 ? Math.max(4, Math.ceil(G.ns / 2)) : Math.max(3, Math.ceil(G.ns / 4)), naG = lod === 2 ? 8 : lod === 1 ? 12 : NA, first = out.n;
    out.room((nzG + 1) * (naG + 1), nzG * naG * 12);
    for (let i = 0; i <= nzG; i++) for (let k = 0; k <= naG; k++) {
      const t = (k / naG) * Math.PI * 2, edge = (i === 0 || i === nzG) && lod < 2 ? noise(k * 0.9 + i, 71) * 0.006 : 0, z = mix(s0, s1, i / nzG) + (i === 0 ? edge : -edge);
      const l = lumpG(z, t); place(z, t, (lod === 2 ? 0.006 : 0.001) * l, 0);
      const c = pal[pick(clamp((fbm(z * 14 + Math.cos(t) * 0.8, 44) - 0.25) * 2, 0, 0.999))], sh = gain * ((lod === 2 ? 0.4 : 0.25) + 0.25 * l + 0.12 * flatAt(z, t));
      out.v(Q[0], Q[1], z, QN[0], QN[1] + 0.4, 0, mix(avg[0], c[0], 0.6) * sh, mix(avg[1], c[1], 0.6) * sh, mix(avg[2], c[2], 0.6) * sh, 0.3);
    }
    for (let i = 0; i < nzG; i++) for (let k = 0; k < naG; k++) { const p = first + i * (naG + 1) + k, q = p + naG + 1; faceG(p, p + 1, q); faceG(p + 1, q + 1, q); }
    // Far off, fitted scopes are not drawn and built-in ones are coarse, so dark ends stand in for the lenses.
    if (lod === 2) for (const [i, z, d] of [[0, s0, -1], [nzG, s1, 1]]) {
      out.room(1, naG * 6); const c = out.n, ring = first + i * (naG + 1); out.v(G.cx, G.cy, z - d * 0.01, 0, 0.3, d, 0.01, 0.012, 0.014, 0.5);
      for (let k = 0; k < naG; k++) out.t(c, ring + k, ring + k + 1);
    }

    /** One strand round the scope from (z, t). hang: how far it falls free once past the side. */
    const wrapS = (z, t, sg, L, head, bend, lift, curl, ph, hang, arch, cr, cg, cb, w, form, seg) => {
      const st = L / seg, R0 = G.tube(z) + padG; let cz = z, ct = t, hd = head, fell = 0, hx = 0, hy = 0, from = 99;
      if (lanes) for (let i = 0; i < 8; i++) { place(cz, ct, 0.004, 0); if (!stopG(Q[0], Q[1], cz, 0.003)) break; ct += sg * 0.3; }
      const turn = loose ? 1.7 : 2.0;
      for (let k = 0; k <= seg; k++) {
        const f = k / seg, o = k * 3, ch = Math.cos(hd), sh = Math.sin(hd), wave = Math.sin(ph + f * 4.5) * curl * (0.2 + f);
        const zz = clamp(cz + wave * ch, G.a - 0.004, thru ? Math.min(G.b, thru[2] - thru[3] / GLASS_K) - 0.006 : G.b + 0.004);
        if (k === 0 || (fell === 0 && (hang <= 0 || ct * sg < turn))) {
          const tt = ct - sg * wave * sh / R0 * 0.6, l = lumpG(zz, tt);
          place(zz, tt, 0.0015 + (thickG * (0.15 + 0.85 * l) * (0.5 + lift) * (0.6 + 0.4 * Math.max(0, Math.cos(tt))) + arch * Math.sin(Math.PI * f * 0.8)) * endG(zz), o); QN[o + 2] = l; hx = Q[o]; hy = Q[o + 1];
          if (hang > 0 && ct * sg >= turn - 0.001) fell = 1e-6;
        } else {
          if (from > k) from = k; fell += st; Q[o] = hx + sg * (0.006 + fell * 0.15 + lift * 0.008) * Math.min(1, fell * 40); Q[o + 1] = hy - fell; Q[o + 2] = clamp(cz + wave, G.a - 0.01, G.b + 0.01); QN[o] = sg; QN[o + 1] = 0.1; QN[o + 2] = 0.6;
        }
        cz += sh * st; ct += sg * ch * st / R0; hd *= bend;
        if (hang <= 0 && ct * sg > 3.1) { ct = sg * 3.1; hd = (hd < 0 ? -1 : 1) * 1.4; }
      }
      emit(trimG(seg, from), form, cr, cg, cb, w, prox(z + 0.04));
    };
    const perG = [7, 4, 3][lod], wG = wid * [0.8, 0.9, 0.9][lod] * (thru ? 0.7 : 1);
    // A close layer of broader strands over the lining.
    if (lod < 2) for (let k = 0, n = Math.round(clamp(G.L * [1500, 450][lod], 60, 450)); k < n; k++) {
      const sg = r() < 0.5 ? -1 : 1, c = pal[pick()], tn = rr(0.55, 0.95);
      wrapS(rr(s0, s1), sg * rr(-0.4, 2.4), sg, rr(0.04, 0.07), (r() < 0.5 ? -1 : 1) * rr(0.2, 1.3), 0.9, -0.3, 0.003, r() * 6.3, 0, 0.001, c[0] * tn, c[1] * tn, c[2] * tn, wG * 1.7, 0, lod ? 2 : 3);
    }
    if (FLAT) for (let k = 0, n = Math.round(clamp(G.L * 2500, 200, 700)); k < n; k++) {
      const z = rr(s0, s1), t = rr(-Math.PI, Math.PI); if (flatAt(z, t) < 0.3) continue;
      const sg = t < 0 ? -1 : 1, c = pal[pick()], tn = rr(0.6, 1.1);
      wrapS(z, t, sg, rr(0.025, 0.05), (r() < 0.5 ? -1 : 1) * rr(0.3, 1.4), 0.95, rr(-0.2, 0.5), 0.002, r() * 6.3, 0, 0.001, c[0] * tn, c[1] * tn, c[2] * tn, wG * rr(0.8, 1.3), 1, 3);
    }
    const count = Math.round(clamp(G.L * [3200, 1000, 450][lod], [400, 130, 60][lod], [1050, 340, 150][lod]));
    for (let madeG = 0; madeG < count;) {
      const kind = r(), sg = r() < 0.5 ? -1 : 1, tone = rr(0.7, 1.3);
      let z = rr(s0, s1), t0, L, head, hang = 0, bend = rr(0.8, 0.95);
      const near = z > close - 0.08;
      if (kind < 0.18) { // along the rims
        const front = r() < 0.5; z = front ? s0 + rr(0, 0.02) : s1 - rr(0, 0.02); t0 = sg * rr(-0.3, 1.8); L = rr(0.03, 0.06); head = (front ? 1 : -1) * rr(0.1, 0.6); bend = 0.95;
      } else if (kind < 0.4) { // lying along the top
        t0 = sg * rr(-0.6, 0.9); L = rr(0.04, 0.09); head = (r() < 0.5 ? -1 : 1) * rr(0.5, 1.45);
      } else if (kind < (loose ? 0.9 : 0.6)) { // falling off the side onto the gun
        t0 = sg * rr(0, 1.4); hang = loose ? rr(0.04, 0.13) * S : thru ? 0 : rr(0.01, 0.03); L = ((loose ? 1.7 : 2.0) - t0 * sg) * 0.024 + hang; head = rr(-0.45, 0.45);
      } else { // round the side and under
        t0 = sg * rr(0.3, 2.2); L = rr(0.03, 0.07); head = (r() < 0.5 ? -1 : 1) * rr(0.3, 1.3);
      }
      const ci = pick(r() < 0.6 ? clamp((fbm(z * 14 + sg * 3 + t0, 44) - 0.25) * 2, 0, 0.999) : r()), lift = rr(0.1, 0.8), curl = rr(0.003, 0.008) * (near ? 0.7 : 1), arch = rr(0.001, 0.009), ph = r() * 6.3, c2 = pal[ci];
      for (let k = 0, m = Math.max(2, Math.round(perG * rr(0.6, 1.4))); k < m && madeG < count; k++, madeG++) {
        const c = pal[r() < (ci === 3 && !which ? 0.5 : 0.75) ? ci : pick()], tn = tone * rr(0.7, 1.3), bl = r() * 0.5, len1 = L * rr(0.65, 1.2);
        const seg = lod === 2 ? 2 : lod === 1 ? (len1 > 0.08 ? 3 : 2) : clamp(Math.round(len1 / (near ? 0.02 : 0.026)), 3, 5);
        const form = lod === 0 && near && k === 0 ? 2 : 1;
        wrapS(clamp(z + rr(-0.008, 0.008) * (lod ? 1.5 : 1), s0, s1), t0 + rr(-0.25, 0.25), sg, len1, head + rr(-0.2, 0.2), Math.pow(bend, 4 / seg), lift * rr(0.6, 1.3), curl * rr(0.6, 1.4), ph + rr(-0.8, 0.8), hang, arch * rr(0.5, 1.4),
          mix(c[0], c2[0], bl) * tn, mix(c[1], c2[1], bl) * tn, mix(c[2], c2[2], bl) * tn, wG * rr(0.7, 1.3) * (form === 2 ? 0.75 : 1), form, seg);
      }
    }
  }
  return done();
}

const live = new Set(); // guns that carry a cover, so the cover of one put away is freed

/** Brings the held gun up to the chosen look. Cheap when nothing has changed. V: the view model holding it, for its sights and fittings. */
export function dressGun(entry, camo, wrap, mat, sight, V = null) {
  const body = entry?.p?.body; if (!body) return false;
  let changed = false;
  // The gun itself, then whatever is fitted to it.
  const skinOne = (o) => {
    if (!o.isMesh || o.userData.ghillie || !o.geometry.attributes.aMat || !o.geometry.attributes.color) return;
    const u = o.userData;
    // Someone else gave this mesh a new shape, so start again from that one.
    if (u.made && o.geometry !== u.made) { u.made.dispose(); u.made = null; u.camo = 0; }
    if ((u.camo || 0) === camo) return;
    if (u.made) { o.geometry = u.plain; u.made.dispose(); u.made = null; }
    // A painted copy is a new shape, so the renderer is certain to send its colours to the screen.
    if (GUN_CAMOS[camo]?.[1]) { u.plain = o.geometry; u.made = fine(u.plain); paint(u.made, camo); o.geometry = u.made; }
    u.camo = camo; changed = true;
  };
  for (const part of [entry.g, ...(entry.fit || [])]) part?.traverse(skinOne);
  const known = V && V.E === entry && WEAPONS[V.cur];
  if (V && !known) return changed; // another gun is still on screen for a moment
  const shape = body.userData.made && body.geometry === body.userData.made ? body.userData.plain : body.geometry;
  // Ammunition changes nothing that shows, so it does not rebuild the cover.
  const v = known ? attOf(V.curT) : null, build = v ? `${V.cur}.${v[0]}.${v[1]}.${v[2]}.${v[3]}.${v[4]}.${v[5]}.${v[6]}.${v[7]}.${v[9]}.${V.fits ? 1 : 0}` : '';
  const key = WRAPS[wrap]?.[1] && !(known && WEAPONS[V.cur].melee) ? `${wrap}:${shape.uuid}:${build}` : '';
  if ((entry.wrapKey || '') === key && (!entry.wrap || entry.wrap.material === mat)) return changed;
  entry.wrapKey = key;
  for (const e of live) if (!e.g?.parent) { live.delete(e); if (e.wrap) { e.wrap.removeFromParent(); e.wrap.geometry.dispose(); V?.gfx?.drop?.(e.wrap.geometry); e.wrap = null; } if (e !== entry) e.wrapKey = ''; }
  const old = entry.wrap?.geometry;
  if (!key) { live.delete(entry); if (entry.wrap) { entry.wrap.removeFromParent(); entry.wrap = null; } }
  else {
    const m = ghillie({ geometry: shape }, WRAPS[wrap][1], mat, sight, 420, 1, 1, known ? heldGun(entry, V) : null);
    // The same mesh takes the new shape, so a renderer that lists meshes once keeps drawing it.
    if (entry.wrap) { entry.wrap.geometry = m.geometry; entry.wrap.material = mat; } else body.add(entry.wrap = m);
    live.add(entry);
  }
  if (old) { old.dispose(); V?.gfx?.drop?.(old); }
  return true; // the shapes in hand changed
}
