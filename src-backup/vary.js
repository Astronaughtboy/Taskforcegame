// One scanned gun, many builds: a shorter or longer barrel, another stock, another grip, and whole guns of the same family.
// Everything is worked out on the corners once, when the gun is put together. In play it is still one body and one small mesh of added parts.
import * as THREE from 'three';
import { Parts, M, WEAPONS } from './weapons.js';

const STEEL = [0.075, 0.078, 0.082], POLY = [0.045, 0.047, 0.05], RUB = [0.026, 0.027, 0.029], DARK = [0.03, 0.031, 0.034], VOID = [0.012, 0.012, 0.013];
/**
 * Where each gun can be changed, in metres along the gun from the pistol grip (muzzle negative).
 * bar: the bare barrel that grows, shrinks or gets thicker. cut: where the stock starts. gy, gz: below and ahead of these it is the grip, not the stock.
 * y: height of the tube a new stock sits on. rx: the receiver keeps its buffer tube whatever the stock. grip: [front, back, top, bottom].
 */
const SHAPE = {
  kr74: { bar: [-0.54, -0.487], cut: 0.04, gy: -0.012, gz: 0.07, y: 0.022, grip: [-0.034, 0.06, -0.022, -0.092] }, tc4: { bar: [-0.53, -0.362], cut: 0.04, gy: -0.004, gz: 0.075, y: 0.058, rx: 1, grip: [-0.012, 0.07, -0.012, -0.078] },
  hr17: { bar: [-0.57, -0.425], cut: 0.092, gy: -0.02, gz: 0.1, y: 0.058, grip: [-0.012, 0.085, -0.012, -0.08] }, gx36: { bar: [-0.572, -0.463], cut: 0.024, gy: -0.018, gz: 0.09, y: 0.024, grip: [-0.02, 0.075, -0.025, -0.09] },
  fs58: { bar: [-0.598, -0.512], cut: 0.09, gy: -0.01, gz: 0.1, y: 0.03, grip: [-0.012, 0.075, -0.012, -0.085] }, pm9: { bar: [-0.36, -0.207], cut: 0.097, gy: -0.02, gz: 0.1, y: 0.062, grip: [-0.005, 0.085, -0.008, -0.088] },
  v45: { cut: 0.032, gy: -0.02, gz: 0.075, y: 0.006, grip: [-0.02, 0.07, -0.03, -0.1] }, mg5: { bar: [-0.57, -0.53], cut: 0.115, gy: -0.02, gz: 0.12, y: 0.045, grip: [-0.01, 0.075, -0.012, -0.085] },
  dm14: { bar: [-0.83, -0.72] }, wr30: { bar: [-0.925, -0.835] }, rp46: { grip: [-0.01, 0.08, -0.008, -0.085] }, bx5: { grip: [-0.03, 0.045, -0.012, -0.083] },
  p9: { grip: [-0.02, 0.06, -0.012, -0.066] }, hc45: { grip: [-0.02, 0.06, -0.012, -0.066] }, mp18: { grip: [-0.02, 0.065, -0.012, -0.072] }, rv44: { grip: [-0.02, 0.06, -0.018, -0.09] },
  kr54: { cut: 0.046, gy: -0.002, gz: 0.075, y: 0.046, grip: [-0.02, 0.055, 0.012, -0.08] }, rk74: { cut: 0.056, gy: 0.002, gz: 0.08, y: 0.036, grip: [-0.005, 0.062, 0.006, -0.084] },
  tc16: { bar: [-0.57, -0.47], cut: 0.042, gy: 0.004, gz: 0.09, y: 0.058, rx: 1, grip: [0, 0.08, -0.008, -0.09] }, tc9: { cut: 0.05, gy: 0.01, gz: 0.075, y: 0.062, grip: [-0.005, 0.066, -0.012, -0.088] },
  tm110: { bar: [-0.65, -0.515], cut: 0.054, gy: 0.012, gz: 0.09, y: 0.062, rx: 1, grip: [0.005, 0.1, -0.008, -0.104] }, pm9k: { cut: 0.05, gy: 0.022, gz: 0.085, y: 0.068, grip: [0, 0.07, 0, -0.076] },
  gx36c: { cut: 0.044, gy: 0.012, gz: 0.08, y: 0.052, grip: [0, 0.07, 0.002, -0.088] }, hr16: { bar: [-0.54, -0.462], cut: 0.058, gy: 0.004, gz: 0.09, y: 0.062, grip: [-0.005, 0.08, -0.008, -0.09] },
  mg7: { cut: 0.118, gy: 0, gz: 0.125, y: 0.04, grip: [-0.005, 0.085, -0.004, -0.1] }, gp11: { grip: [-0.02, 0.055, -0.004, -0.07] }, an50: { grip: [-0.03, 0.055, -0.004, -0.076] },
};
/**
 * Guns made from another of the same family. win: [front, back, change] for each stretch that grows or shrinks. stock: the one it comes with. s: overall size.
 * mag: how its magazine differs, across, up and along. fat: a barrel this thick from the muzzle back to z.
 */
export const DERIVE = {
  ks12: { win: [[-0.54, -0.487, -0.03]], mag: [1.45, 0.82, 1.12], straight: 1, fat: [0.0122, -0.46] }, fs58p: { win: [[-0.598, -0.512, -0.07], [-0.455, -0.215, -0.05]], stock: 2 },
};
export const baseOf = (id) => DERIVE[id] ? WEAPONS.find((w) => w.id === id).from : id;
export const shapeOf = (id) => SHAPE[baseOf(id)] || {};

const slide = (W) => (z) => { let s = 0; for (const [a, b, d] of W) if (z < b) s -= z <= a ? d : d * (b - z) / (b - a); return z + s; };
/** Every stretch that applies to gun `id` with barrel choice `b`. */
function windows(id, b) {
  const L = (DERIVE[id]?.win || []).slice(), q = shapeOf(id).bar; if (q && (b === 1 || b === 2)) { const l = q[1] - q[0]; L.push([q[0], q[1], b === 2 ? 0.09 : -Math.min(0.085, l * 0.78)]); }
  return L;
}
/** Where a place on the plain gun ends up on this build. */
export function placer(id, b = 0) { const f = slide(windows(id, b)), s = DERIVE[id]?.s || 1; return (p) => (p.length === 2 ? [p[0] * s, f(p[1]) * s] : [p[0] * s, p[1] * s, f(p[2]) * s, ...p.slice(3)]); }

/** A copy of g with its corners moved. o.stock(y, z): true for what comes off. Keeps the size of the hole that leaves in o.cap. */
function warp(g, f, s, o = {}) {
  if (!g) return null; const n = new THREE.BufferGeometry(); for (const k in g.attributes) { const a = g.attributes[k]; n.setAttribute(k, k === 'position' ? new THREE.BufferAttribute(a.array.slice(), 3) : a.clone()); }
  const P = n.attributes.position.array, V = P.length / 3; let I = g.index ? g.index.array.slice() : null;
  if (o.stock) {
    const off = new Uint8Array(V); for (let i = 0; i < V; i++) off[i] = o.stock(P[i * 3 + 1], P[i * 3 + 2]) ? 1 : 0; if (!I) { I = new (V > 65535 ? Uint32Array : Uint16Array)(V); for (let i = 0; i < V; i++) I[i] = i; }
    const c = o.cap = [9, -9, 9, -9]; let k = 0; const seen = new Uint8Array(V);
    for (let i = 0; i < I.length; i += 3) { const a = off[I[i]] + off[I[i + 1]] + off[I[i + 2]]; if (a === 3) continue; for (let j = 0; j < 3; j++) { const v = I[k++] = I[i + j]; if (a && off[v]) seen[v] = 1; } }
    I = I.slice(0, k); for (let v = 0; v < V; v++) if (seen[v]) { const x = P[v * 3], y = P[v * 3 + 1]; P[v * 3 + 2] = Math.min(P[v * 3 + 2], o.at); if (y > o.gy) { c[0] = Math.min(c[0], x); c[1] = Math.max(c[1], x); c[2] = Math.min(c[2], y); c[3] = Math.max(c[3], y); } }
    if (c[0] > c[1]) o.cap = null;
  }
  if (I) n.setIndex(new THREE.BufferAttribute(I, 1));
  if (o.straight) { const cy = o.mag[3], b = o.bend = unbend(P, cy); for (let i = 0; i < P.length; i += 3) P[i + 2] += b(cy - P[i + 1]); }
  if (o.mag) { const [mx, my, mz, cy, cz] = o.mag; for (let i = 0; i < P.length; i += 3) { P[i] *= o.straight ? 1 + (mx - 1) * Math.max(0, Math.min(1, (cy - P[i + 1] - 0.02) / 0.006)) : mx; P[i + 1] = cy + (P[i + 1] - cy) * my; P[i + 2] = cz + (P[i + 2] - cz) * mz; } }
  for (let i = 0; i < P.length; i += 3) { P[i] *= s; P[i + 1] *= s; P[i + 2] = f(P[i + 2]) * s; }
  n.computeBoundingSphere(); return n;
}
/** Takes the curve out of a magazine: a shotgun's is nearly straight. Returns how far a corner at depth d slides along the gun. */
function unbend(P, cy) {
  let lo = 0; for (let i = 1; i < P.length; i += 3) lo = Math.max(lo, cy - P[i]); const N = 9, a = Array.from({ length: N }, () => [9, -9]);
  for (let i = 0; i < P.length; i += 3) { const d = cy - P[i + 1]; if (d <= 0) continue; const b = a[Math.min(N - 1, d / lo * N | 0)]; b[0] = Math.min(b[0], P[i + 2]); b[1] = Math.max(b[1], P[i + 2]); }
  const q = a.map((b, i) => [(i + 0.5) / N, (b[0] + b[1]) / 2]).filter((_, i) => a[i][0] < 9), [A, B, C] = [q[0], q[q.length >> 1], q[q.length - 1]], s1 = (B[1] - A[1]) / (B[0] - A[0]), s2 = (C[1] - B[1]) / (C[0] - B[0]), c = (s2 - s1) / (C[0] - A[0]), b = s1 - c * (A[0] + B[0]);
  return (d) => { const t = Math.max(0, Math.min(1, d / lo)); return -(c * t * t + (b + 0.1 * lo) * t); };
}
/** How thick the barrel really is, a share of the way along a stretch: half its widest reach from its own middle. */
function girth(g, a, b, y) {
  const P = g.attributes.position.array, I = g.index?.array, n = I ? I.length : P.length / 3, z = (a + b) / 2; let r = 0;
  for (let i = 0; i < n; i += 3) for (let k = 0; k < 3; k++) { const p = (I ? I[i + k] : i + k) * 3, q = (I ? I[i + (k + 1) % 3] : i + (k + 1) % 3) * 3, za = P[p + 2], zb = P[q + 2]; if ((za - z) * (zb - z) > 0 || za === zb) continue; const t = (z - za) / (zb - za), x = P[p] + (P[q] - P[p]) * t, h = P[p + 1] + (P[q + 1] - P[p + 1]) * t - y, d = Math.hypot(x, h); if (d < 0.0145 && d > r) r = d; }
  return r || 0.0075;
}
const rod = (p, r, y0, z0, y1, z1, c, m, x = 0) => { const l = Math.hypot(y1 - y0, z1 - z0); p.cyl(r, l, x, (y0 + y1) / 2, (z0 + z1) / 2, c, m, { rx: -Math.atan2(y1 - y0, z1 - z0), n: 10 }); };

/** A stock built onto the back of the receiver. y: the tube's height, c: where the receiver ends, cap: its outline there. */
function stock(p, k, y, c, cap, rx) {
  const [x0, x1, y0, y1] = cap || [-0.016, 0.016, y - 0.02, y + 0.02], w = Math.max(0.02, x1 - x0), h = Math.max(0.02, y1 - y0), my = (y0 + y1) / 2;
  p.box(w * 0.99, h * 0.99, 0.012, (x0 + x1) / 2, my, c + 0.0045, DARK, M.STEEL, { b: 0.002 });
  if (k === 4) { if (rx) { p.cyl(0.0145, 0.15, 0, y, c + 0.085, DARK, M.STEEL, { n: 18 }); p.cyl(0.0182, 0.009, 0, y, c + 0.016, STEEL, M.STEEL, { n: 18 }); p.cyl(0.0158, 0.007, 0, y, c + 0.158, RUB, M.POLY, { n: 18 }); } else { p.box(w * 0.8, h * 0.72, 0.008, (x0 + x1) / 2, my, c + 0.013, POLY, M.POLY, { b: 0.003 }); p.tube(0.0085, 0.0062, 0.0035, 0, my - h * 0.18, c + 0.0195, STEEL, M.STEEL, 12); } return; }
  const e = c + (k === 7 ? 0.262 : k === 3 ? 0.268 : 0.236);
  if (k === 1 || k === 3 || k === 7) {
    p.cyl(0.0146, k === 7 ? 0.03 : 0.158, 0, y, c + (k === 7 ? 0.02 : 0.084), DARK, M.STEEL, { n: 18 }); p.cyl(0.0185, 0.009, 0, y, c + 0.0155, STEEL, M.STEEL, { n: 18 }); p.box(0.03, 0.036, 0.003, 0, y - 0.002, c + 0.0095, STEEL, M.STEEL, { b: 0.001 });
    if (k !== 7) for (let i = 0; i < 5; i++) p.box(0.0035, 0.0016, 0.007, 0, y - 0.0142, c + 0.036 + i * 0.014, VOID, M.STEEL, { b: 0.0005 });
  }
  if (k === 1) { // A sliding stock on its tube: sleeve, web down to the toe, lever, rubber butt.
    p.tube(0.021, 0.0142, 0.132, 0, y, e - 0.076, POLY, M.POLY, 18); p.prof([[e - 0.146, y + 0.0205], [e - 0.148, y - 0.008], [e - 0.132, y - 0.031], [e - 0.108, y - 0.036], [e - 0.078, y - 0.041], [e - 0.03, y - 0.098], [e - 0.009, y - 0.108], [e - 0.004, y + 0.0215]], 0.031, POLY, M.POLY, { b: 0.0055, k: 3, hole: [[e - 0.088, y - 0.0255], [e - 0.07, y - 0.0295], [e - 0.03, y - 0.076], [e - 0.0225, y - 0.076], [e - 0.0225, y - 0.0255]] });
    p.box(0.012, 0.0075, 0.045, 0, y - 0.0395, e - 0.106, DARK, M.POLY, { b: 0.002, rx: 0.12 }); p.cyl(0.003, 0.034, 0, y - 0.0255, e - 0.118, STEEL, M.STEEL, { ry: Math.PI / 2, n: 8 });
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) p.box(0.0016, 0.0024, 0.058, s * 0.0158, y + 0.0075 - i * 0.0068, e - 0.052, DARK, M.POLY, { b: 0.0005 });
    butt(p, y + 0.022, y - 0.109, e, 0.033);
  } else if (k === 7) { // A fixed rifle stock.
    p.prof([[c + 0.018, y + 0.0185], [c + 0.018, y - 0.0185], [c + 0.05, y - 0.03], [c + 0.12, y - 0.052], [e - 0.014, y - 0.103], [e - 0.004, y - 0.104], [e - 0.004, y + 0.0165], [c + 0.13, y + 0.0215], [c + 0.05, y + 0.0215]], 0.037, POLY, M.POLY, { b: 0.01, k: 4 }); butt(p, y + 0.017, y - 0.106, e, 0.036, STEEL);
    p.tube(0.0075, 0.0055, 0.003, 0, y - 0.075, e - 0.065, STEEL, M.STEEL, 10);
  } else if (k === 3) { // A precision stock: skeleton chassis, cheek piece on two posts, butt that moves up, down and back.
    const yb = y - 0.076; p.prof([[c + 0.074, y + 0.017], [c + 0.074, y - 0.024], [c + 0.112, y - 0.036], [e - 0.062, yb - 0.017], [e - 0.034, yb - 0.02], [e - 0.034, y + 0.017]], 0.03, POLY, M.POLY, { b: 0.004, k: 3, hole: [[c + 0.128, y - 0.026], [e - 0.066, yb], [e - 0.052, yb], [e - 0.052, y - 0.02], [c + 0.128, y - 0.02]] });
    p.box(0.034, 0.015, 0.098, 0, y + 0.0335, c + 0.146, RUB, M.POLY, { b: 0.0065 }); for (const q of [0.112, 0.18]) p.cyl(0.0042, 0.024, 0, y + 0.021, c + q, STEEL, M.STEEL, { rx: Math.PI / 2, n: 10 }); p.cyl(0.0085, 0.0075, 0.0185, y + 0.007, c + 0.146, STEEL, M.STEEL, { ry: Math.PI / 2, n: 14 });
    for (const q of [y - 0.004, yb - 0.002]) p.cyl(0.0048, 0.034, 0, q, e - 0.024, STEEL, M.STEEL, { n: 10 }); p.cyl(0.0088, 0.007, 0.0185, y - 0.047, e - 0.046, STEEL, M.STEEL, { ry: Math.PI / 2, n: 14 });
    p.box(0.03, 0.118, 0.009, 0, y - 0.035, e - 0.0065, POLY, M.POLY, { b: 0.003 }); butt(p, y + 0.026, y - 0.098, e + 0.003, 0.034); p.box(0.022, 0.0065, 0.056, 0, yb - 0.0225, e - 0.068, DARK, M.STEEL, { b: 0.001 });
  } else { // A folding frame stock: hinge block, two bars, brace and a hooked butt plate.
    const t = Math.min(y + 0.012, y1 - 0.007), b = t - 0.027; p.box(Math.min(w, 0.03), Math.min(h, 0.05), 0.022, 0, (t + b) / 2, c + 0.0165, DARK, M.STEEL, { b: 0.003 }); p.cyl(0.0062, 0.052, Math.min(w, 0.03) / 2, (t + b) / 2, c + 0.0215, STEEL, M.STEEL, { rx: Math.PI / 2, n: 12 });
    rod(p, 0.0058, t, c + 0.026, t - 0.004, e - 0.006, STEEL, M.STEEL); rod(p, 0.0058, b, c + 0.026, t - 0.112, e - 0.008, STEEL, M.STEEL); rod(p, 0.0045, t - 0.002, c + 0.138, b - 0.047, c + 0.138, STEEL, M.STEEL);
    p.prof([[e - 0.011, t + 0.011], [e - 0.011, t - 0.113], [e - 0.005, t - 0.123], [e + 0.004, t - 0.121], [e - 0.001, t - 0.06], [e + 0.005, t + 0.007], [e, t + 0.014]], 0.027, DARK, M.STEEL, { b: 0.003 }); for (let i = 0; i < 6; i++) p.box(0.023, 0.0026, 0.0035, 0, t - 0.012 - i * 0.017, e + 0.0015, STEEL, M.STEEL, { b: 0.0008 });
  }
}
const butt = (p, y1, y0, z, w, c = RUB) => { p.box(w, y1 - y0, 0.016, 0, (y0 + y1) / 2, z + 0.002, c, M.POLY, { b: 0.006 }); if (c === RUB) for (let i = 0; i < 6; i++) p.box(w * 0.82, 0.0022, 0.003, 0, y0 + (y1 - y0) * (0.14 + i * 0.145), z + 0.0098, DARK, M.POLY, { b: 0.0006 }); };
/** Corners of g between two places along the gun: how wide, how low, how high. */
function span(L, z0, z1) { const r = [9, -9, 9, -9]; for (const g of L) { const P = g.attributes.position.array; for (let i = 0; i < P.length; i += 3) if (P[i + 2] >= z0 && P[i + 2] <= z1) { r[0] = Math.min(r[0], P[i]); r[1] = Math.max(r[1], P[i]); r[2] = Math.min(r[2], P[i + 1]); r[3] = Math.max(r[3], P[i + 1]); } } return r[0] > r[1] ? null : r; }
/** A skin over the grip: its own faces, cut clean at the edges of box b, lifted off by t. Corners that meet are lifted as one, so sharp edges stay closed. */
function skin(p, g, b, t, c) {
  const P = g.attributes.position.array, N = g.attributes.normal.array, I = g.index?.array, n = I ? I.length : P.length / 3, o = [], q = [], up = new Map(), F = [], key = (x, y, z) => Math.round(x * 2e4) + ',' + Math.round(y * 2e4) + ',' + Math.round(z * 2e4);
  const cut = (L, ax, at, s) => { const R = []; for (let i = 0; i < L.length; i++) { const A = L[i], B = L[(i + 1) % L.length], da = (A[ax] - at) * s, db = (B[ax] - at) * s; if (da >= 0) R.push(A); if ((da >= 0) !== (db >= 0)) { const k = da / (da - db); R.push(A.map((v, j) => v + (B[j] - v) * k)); } } return R; };
  for (let i = 0; i < n; i += 3) {
    const v = [0, 1, 2].map((k) => (I ? I[i + k] : i + k) * 3), Y = v.map((k) => P[k + 1]), Z = v.map((k) => P[k + 2]); if (Math.min(...Y) > b[2] || Math.max(...Y) < b[3] || Math.min(...Z) > b[1] || Math.max(...Z) < b[0]) continue;
    F.push(v.map((k) => { const m = key(P[k], P[k + 1], P[k + 2]); let u = up.get(m); if (!u) up.set(m, u = [0, 0, 0]); for (let j = 0; j < 3; j++) u[j] += N[k + j]; return [P[k], P[k + 1], P[k + 2], N[k], N[k + 1], N[k + 2], u]; }));
  }
  for (const T of F) {
    let L = T.map((v) => { const u = v[6], l = Math.hypot(u[0], u[1], u[2]) || 1; return [v[0], v[1], v[2], v[3], v[4], v[5], u[0] / l, u[1] / l, u[2] / l]; }); L = cut(L, 1, b[2], -1); L = cut(L, 1, b[3], 1); L = cut(L, 2, b[0], 1); L = cut(L, 2, b[1], -1);
    for (let i = 1; i + 1 < L.length; i++) for (const v of [L[0], L[i], L[i + 1]]) { o.push(v[0] + v[6] * t, Math.max(b[3], Math.min(b[2], v[1] + v[7] * t)), v[2] + v[8] * t); q.push(v[3], v[4], v[5]); }
  }
  if (!o.length) return; const e = new THREE.BufferGeometry(); e.setAttribute('position', new THREE.Float32BufferAttribute(o, 3)); e.setAttribute('normal', new THREE.Float32BufferAttribute(q, 3)); p.put(e, c, M.POLY);
}

/**
 * The build of gun `id` with barrel b, stock k and grip r, from the plain parts q of the gun it is based on: { body, mag, bolt, irons, extra, ...places }.
 * Gives q itself back when there is nothing to change. fine: worth baking the shade into the added parts.
 */
export function vary(q, id, b = 0, k = 0, r = 0, fine = true) {
  const D = DERIVE[id], S = shapeOf(id), st = k >= 1 && k <= 4 ? k : D?.stock || 0; if (!D && !b && !k && !r) return q;
  const f = slide(windows(id, b)), s = D?.s || 1, p = new Parts(), at = placer(id, b), cut = st && S.cut !== undefined ? { at: S.cut, gy: S.gy, stock: (y, z) => z > S.cut && (y > S.gy || z > S.gz) } : {}, low = Parts.low; Parts.low = !fine;
  const body = warp(q.body, f, s, cut), how = D?.mag ? { mag: [...D.mag, q.magTop, q.magLowZ], straight: D.straight } : {}, mag = q.mag ? warp(q.mag, f, s, how) : null, mv = (y) => q.magTop + (y - q.magTop) * (D?.mag?.[1] || 1);
  const o = { ...q, body, mag, bolt: warp(q.bolt, f, s), irons: warp(q.irons, f, s), extra: null, muzzle: at(q.muzzle), sight: at(q.sight), fore: at(q.fore), magAt: at(q.magAt), eject: at(q.eject), mount: {}, magTop: q.magTop * s, magLow: mv(q.magLow) * s, magLowZ: f(q.magLowZ + (how.bend?.(q.magTop - q.magLow) || 0)) * s };
  for (const m in q.mount) o.mount[m] = at(q.mount[m]); if (q.knob) o.knob = at(q.knob); if (q.axis) o.axis = q.axis * s;
  if (D?.fat) { const z1 = f(D.fat[1]) * s, z0 = o.muzzle[2] + 0.004; p.cyl(D.fat[0], z1 - z0, 0, o.muzzle[1], (z0 + z1) / 2, STEEL, M.STEEL, { n: 18 }); }
  if (b === 3 && S.bar) { const y = q.muzzle[1], g = D?.fat?.[0] || girth(q.body, S.bar[0], S.bar[1], y), z0 = f(S.bar[0]) * s, z1 = f(S.bar[1]) * s, l = z1 - z0, R = Math.min(0.0142, g * 1.42 + 0.0008) * s; p.cyl(R, l - 0.002, 0, y * s, (z0 + z1) / 2, STEEL, M.STEEL, { n: 20 }); if (fine) for (let i = 0; i < 6; i++) { const a = i / 6 * 6.2832; p.box(0.0026, 0.0012, l * 0.8, Math.cos(a + 1.5708) * -R * 0.985 + 0, y * s + Math.sin(a + 1.5708) * R * 0.985, (z0 + z1) / 2, VOID, M.STEEL, { rz: a, b: 0.0004 }); } }
  if (cut.stock) stock(p, st, S.y * s, S.cut * s, cut.cap, S.rx);
  if (k === 5 || k === 6) {
    const L = [body], z1 = (() => { let z = -9; const P = body.attributes.position.array; for (let i = 2; i < P.length; i += 3) if (P[i] > z) z = P[i]; return z; })();
    if (k === 5) { const e = span(L, z1 - 0.016, z1 + 0.001); if (e) { const w = Math.max(0.03, Math.min(0.044, e[1] - e[0])), h = e[3] - e[2], x = (e[0] + e[1]) / 2; p.box(w + 0.003, h + 0.004, 0.007, x, (e[2] + e[3]) / 2, z1 - 0.001, DARK, M.POLY, { b: 0.003 }); p.box(w + 0.002, h + 0.003, 0.021, x, (e[2] + e[3]) / 2, z1 + 0.0125, RUB, M.POLY, { b: 0.0085 }); for (let i = 0; i < 7; i++) p.box(w + 0.0032, 0.0052, 0.007, x, e[2] + h * (0.12 + i * 0.127), z1 + 0.0115, VOID, M.POLY, { b: 0.0015 }); } }
    else { const A = span(L, z1 - 0.165, z1 - 0.145), B = span(L, z1 - 0.055, z1 - 0.035); if (A && B) { const y = (A[3] + B[3]) / 2, a = Math.atan2(A[3] - B[3], 0.11), w = 0.0335, x = (A[0] + A[1]) / 2; p.box(w, 0.0135, 0.118, x, y + 0.0062, z1 - 0.1, RUB, M.POLY, { rx: a, b: 0.006 }); for (const d of [-0.036, 0.036]) { const yy = y - d * Math.tan(a); p.box(w + 0.006, 0.034, 0.016, x, yy - 0.0065, z1 - 0.1 + d, DARK, M.WEB, { b: 0.004 }); } } }
  }
  if (r && S.grip) { const [z0, z1, y1, y0] = S.grip.map((v) => v * s), h = y1 - y0; if (r === 1) skin(p, body, [z0, z1, y1 - h * 0.08, y0 + h * 0.2], 0.0016, RUB); else if (r === 2) skin(p, body, [z0, z1, y1 - h * 0.02, y0 + h * 0.08], 0.0006, VOID); else { skin(p, body, [z0, z1, y0 + h * 0.3, y0], 0.0022, RUB); const e = span([body], z0, z1), t = foot(body, z0, z1, y0, h); if (e && t) p.box(t[1] - t[0] + 0.02, 0.0085, t[3] - t[2] + 0.012, (t[0] + t[1]) / 2, y0 + 0.004, (t[2] + t[3]) / 2 + 0.002, DARK, M.POLY, { b: 0.0035 }); } }
  o.extra = p.build(fine ? 0.006 : 0); Parts.low = low; return o;
}
/** The outline of the grip's lowest finger's width: [left, right, front, back]. */
function foot(g, z0, z1, y0, h) { const P = g.attributes.position.array, r = [9, -9, 9, -9]; for (let i = 0; i < P.length; i += 3) if (P[i + 1] > y0 - 0.004 && P[i + 1] < y0 + h * 0.22 && P[i + 2] > z0 && P[i + 2] < z1) { r[0] = Math.min(r[0], P[i]); r[1] = Math.max(r[1], P[i]); r[2] = Math.min(r[2], P[i + 2]); r[3] = Math.max(r[3], P[i + 2]); } return r[0] > r[1] ? null : r; }

/** A light copy for other hands and the ground, added parts and all, as one mesh. */
export function varyLight(g, m, id, b = 0, k = 0, r = 0) {
  const o = vary({ ...m, body: g, mag: null, bolt: null, irons: null }, id, b, k, r, false); if (!o.extra) return [o.body, o]; const A = o.body, B = o.extra, na = A.attributes.position.count, nb = B.attributes.position.count, n = new THREE.BufferGeometry();
  for (const k in A.attributes) { const a = A.attributes[k], c = new a.array.constructor((na + nb) * a.itemSize); c.set(a.array); if (B.attributes[k] && k !== 'aBone') c.set(B.attributes[k].array, na * a.itemSize); n.setAttribute(k, new THREE.BufferAttribute(c, a.itemSize)); }
  const I = A.index ? A.index.array : Uint16Array.from({ length: na }, (_, i) => i), J = new (na + nb > 65535 ? Uint32Array : Uint16Array)(I.length + nb); J.set(I); for (let i = 0; i < nb; i++) J[I.length + i] = na + i; n.setIndex(new THREE.BufferAttribute(J, 1)); n.computeBoundingSphere(); return [n, o];
}
/** How the hands lie on it: the same hold, moved along with what they are on. */
export function holdFor(H, id, b = 0) {
  if (!H || (!DERIVE[id] && !b)) return H; const at = placer(id, b), o = {}; for (const k in H) { const v = H[k]; o[k] = Array.isArray(v) ? at(v) : v?.t ? { ...v, t: at(v.t) } : v; } return o;
}
