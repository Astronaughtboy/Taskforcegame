// How the hands use the medical kit. acts.js plays these like any other act. Whatever goes on the left forearm is built in that
// forearm's own frame, off the same measured sleeve as the dressing, and the right hand's path is worked out from it.
import * as THREE from 'three';
import { clamp, lerp, smooth } from './core.js';
import { Parts } from './weapons.js';
import { lie } from './hands.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = Math.PI / 2, TAU = 6.2832;
const span = (k, a, b) => clamp((k - a) / (b - a), 0, 1);
const BLACK = [0.045, 0.045, 0.048], GREY = [0.16, 0.16, 0.17], RED = [0.62, 0.05, 0.04], PAPER = [0.78, 0.77, 0.72], ORANGE = [0.78, 0.3, 0.05], BLUE = [0.1, 0.24, 0.55], FOAM = [0.5, 0.5, 0.48];
const ELR = [0.32, -0.56, 0.02], ELL = [-0.3, -0.56, 0.02], ELW = [0.38, -0.48, -0.04];

export const GRIPS = {
  pen: [1, 62, 72, 40, 0, 66, 76, 42, -1, 68, 78, 44, -2, 70, 80, 44, -24, 28, 22, 34],
  squeeze: [3, 34, 36, 20, 0, 36, 38, 22, -2, 38, 40, 22, -5, 40, 42, 24, 4, 26, 14, 18],
};

// ---------------------------------------------------------------- things in the hand
const TIP = 0.118, TOP = 0.082; // from the middle of the fist to the injector's tip and to its cap
function pen(body, label, nose, cap) {
  return (p) => {
    p.lathe([[-TIP, 0], [-TIP, 0.008], [-TIP + 0.004, 0.0115], [-0.075, 0.0135], [-0.07, 0.0135]], nose, 1, { n: 16 });
    p.lathe([[-0.072, 0.0138], [0.06, 0.0138], [0.066, 0.011], [0.067, 0]], body, 1, { n: 16 });
    p.cyl(0.0143, 0.03, 0, -0.052, 0, label, 1, { rx: UP, n: 16 }); p.cyl(0.0147, 0.005, 0, -0.046, 0, PAPER, 1, { rx: UP, n: 16 }); p.cyl(0.0147, 0.003, 0, -0.056, 0, PAPER, 1, { rx: UP, n: 16 });
    p.cyl(0.0146, 0.006, 0, -0.07, 0, cap, 1, { rx: UP, n: 16 }); p.cyl(0.0143, 0.012, 0, 0.052, 0, label, 1, { rx: UP, n: 16 });
    p.box(0.008, 0.016, 0.004, 0, -0.088, 0.0122, [0.12, 0.14, 0.16], 1, { b: 0.001 });
  };
}
const capOf = (c) => (p) => { p.cyl(0.0145, 0.026, 0, 0, 0, c, 1, { rx: UP, n: 14 }); p.box(0.036, 0.008, 0.016, 0, 0.012, 0, c, 1, { b: 0.003 }); };
const PORT = -0.125; // where the line leaves the saline bag
export const MAKE = {
  morph: pen([0.62, 0.63, 0.6], [0.3, 0.13, 0.52], [0.3, 0.13, 0.52], [0.2, 0.2, 0.22]),
  epi: pen([0.78, 0.6, 0.08], [0.75, 0.28, 0.04], [0.8, 0.3, 0.04], [0.1, 0.3, 0.7]),
  morphCap: capOf([0.3, 0.13, 0.52]), epiCap: capOf([0.1, 0.3, 0.7]),
  rod: (p) => { p.cyl(0.0075, 0.115, 0, 0, 0, GREY, 1, { rx: UP, n: 10 }); for (const s of [-1, 1]) { p.cyl(0.0095, 0.03, 0, s * 0.042, 0, BLACK, 1, { rx: UP, n: 10 }); for (let i = 0; i < 3; i++) p.cyl(0.0105, 0.003, 0, s * (0.032 + i * 0.01), 0, GREY, 1, { rx: UP, n: 10 }); } p.cyl(0.011, 0.02, 0, 0, 0, BLACK, 1, { rx: UP, n: 10 }); },
  tail: (p) => { p.box(0.036, 1, 0.003, 0, 0.5, 0, BLACK, 4, { b: 0.001 }); p.box(0.037, 0.25, 0.0045, 0, 0.875, 0, RED, 4, { b: 0.001 }); },
  strap: (p) => { p.box(0.03, 1, 0.003, 0, 0.5, 0, [0.5, 0.42, 0.3], 4, { b: 0.001 }); },
  tourn: (p) => { p.box(0.045, 0.1, 0.05, 0, 0, 0, BLACK, 4, { b: 0.01 }); p.box(0.047, 0.025, 0.052, 0, 0.03, 0, RED, 4, { b: 0.004 }); p.cyl(0.008, 0.11, 0, 0, 0.03, GREY, 1, { rx: UP, n: 8 }); },
  splint: (p) => { p.cyl(0.035, 0.1, 0, 0, 0, ORANGE, 1, { rx: UP, n: 16 }); p.cyl(0.026, 0.103, 0, 0, 0, BLUE, 1, { rx: UP, n: 16 }); p.cyl(0.037, 0.02, 0, 0, 0, BLACK, 4, { rx: UP, n: 16 }); },
  saline: (p) => {
    const CLEAR = [0.46, 0.58, 0.66], EDGE = [0.62, 0.7, 0.74];
    p.lathe([[-0.084, 0.008], [-0.08, 0.03], [-0.07, 0.046], [-0.055, 0.052], [0.05, 0.052], [0.066, 0.046], [0.076, 0.03], [0.08, 0.01]], CLEAR, 1, { n: 24, sz: 0.34 });
    p.lathe([[0.07, 0.03], [0.078, 0.05], [0.09, 0.046], [0.094, 0.02], [0.095, 0]], EDGE, 1, { n: 20, sz: 0.08 });
    p.lathe([[-0.09, 0.01], [-0.084, 0.04], [-0.074, 0.05], [-0.07, 0.04]], EDGE, 1, { n: 20, sz: 0.08 });
    for (const s of [-1, 1]) { p.box(0.05, 0.064, 0.004, 0, 0.002, s * 0.0168, PAPER, 1, { b: 0.001 }); p.box(0.05, 0.014, 0.005, 0, 0.024, s * 0.0172, BLUE, 1, { b: 0.001 }); for (let i = 0; i < 3; i++) p.box(0.034 - i * 0.007, 0.004, 0.005, -0.003 - i * 0.003, 0.006 - i * 0.011, s * 0.0172, GREY, 1, { b: 0.0005 }); }
    p.cyl(0.007, 0.02, 0, -0.092, 0, PAPER, 1, { rx: UP, n: 10 }); p.cyl(0.01, 0.028, 0, -0.112, 0, EDGE, 1, { rx: UP, n: 10 }); p.cyl(0.006, 0.02, 0.022, -0.092, 0, BLUE, 1, { rx: UP, n: 8 });
  },
  line: (p) => { const pts = []; for (let i = 0; i <= 12; i++) { const u = i / 12; pts.push(V(Math.sin(u * Math.PI) * 0.045, u, 0)); } p.put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.0032, 6), [0.7, 0.76, 0.78], 1); },
};

const PEN = [0.03, -0.03, 0.004], PINCH = [0.045, -0.07, 0.02], FLAT = [0.03, -0.01, 0], BAG = [0.035, -0.07, 0.0];
/** The bag hangs upright whichever way the hand on it lies: its turn in the hand undoes the hand's own. */
const BAG_N = [-0.85, -0.05, -0.5], BAG_F = [-0.5, 0.5, 0.7], BAG_Q = lie(BAG_N, BAG_F, false).invert();
export const SEAT = {
  morph: [...PEN, UP, 0, 0], epi: [...PEN, UP, 0, 0], morphCap: [...PINCH, 0, 0, 0], epiCap: [...PINCH, 0, 0, 0],
  tourn: [0.05, -0.05, 0, UP, 0, 0], splint: [0.055, -0.045, 0, UP, 0, 0], saline: [...BAG, ...new THREE.Euler().setFromQuaternion(BAG_Q).toArray().slice(0, 3)],
};

// ---------------------------------------------------------------- keys
const arr = (v) => (Array.isArray(v) ? v : v.toArray()), add = (p, x, y, z) => V(p.x + x, p.y + y, p.z + z);
/** A key that brings point `seat` of the hand to p. */
function reach(k, p, n, f, g, seat, e, left = false) { const q = lie(arr(n), arr(f), left), o = V(left ? -seat[0] : seat[0], seat[1], seat[2]).applyQuaternion(q); return [k, p.clone().sub(o).toArray(), arr(n), arr(f), g, e || (left ? ELL : ELW)]; }
/** A key for the fist on an injector: its tip at p, its top toward u, the knuckles toward f. */
function jab(k, p, u, f, e) { const z = V(...arr(u)).normalize(), y = V(...arr(f)); y.addScaledVector(z, -y.dot(z)).normalize(); const n = z.clone().cross(y); return reach(k, p.clone().addScaledVector(z, TIP), n, y, 'pen', PEN, e); }
const AWAY_R = (k, g = 'open') => [k, [0.2, -0.44, -0.34], [-1, 0, 0], [0, 0.4, -1], g, ELR], AWAY_L = (k, g = 'open') => [k, [-0.18, -0.44, -0.34], [1, 0, 0], [0.2, 0.4, -1], g, ELL];

// Where along the forearm each thing goes, and how far round from the top toward the eye.
const AT = { jab: [0.2, 0.6], tourn: [0.205, 0.45], splint: [0.2, 0.6], drip: [0.2, 0.7] };
/** How far each act moves the held-out arm from where a dressing has it. */
const MOVE = { jab: V(0.03, 0.0, -0.03), cinch: V(0.04, 0.06, -0.04), brace: V(0.04, 0.06, -0.04), drip: V(-0.02, 0.01, -0.03) };
const SPL = { y0: 0.125, y1: 0.275, half: 1.25, off: 0.004, thick: 0.008, straps: [0.16, 0.24] };
const T = { land: 0.16, pull: [0.2, 0.34], twist: [[0.4, 0.5], [0.56, 0.66]], lock: 0.76, lay: [0.08, 0.28], wrap: [[0.38, 0.52], [0.62, 0.76]], patch: 0.24, lift: 0.4, cap: 0.24, hit: 0.56 };
const CARRY = V(0.12, 0.07, 0.04), FROM = V(0.24, -0.3, 0.08); // where the splint is carried from, off its place on the arm

/** The left arm held out as for a dressing, from `from` on. kicks: [k, how far it gives]. */
function held(L, m, from, kicks = []) {
  const [, p, n, f, , e] = L[2], at = (k, d = 0, g = 'fist') => [k, [p[0] + m.x, p[1] + m.y - d, p[2] + m.z - d * 0.4], n, f, g, [e[0] + m.x, e[1] + m.y - d, e[2] + m.z - d * 0.4]];
  return [at(from), ...kicks.map(([k, d, g]) => at(k, d, g)), at(0.93), at(1, 0.08, 'open')];
}

/** Every act's keys. S(y, a, off): a point on the held-out forearm. O(a): outward there. L: the left arm's keys for a dressing. */
export function keys(S0, O, L) {
  const out = {}, on = (k) => (y, a, off) => S0(y, a, off).add(MOVE[k]);
  // ---- injector
  {
    const S = on('jab'), [y, a] = AT.jab, n = O(a), hit = S(y, a, -0.006), u = n.clone().add(V(0.5, 0.4, -0.1)).normalize(), f = [-0.75, 0.1, -0.65], E = [0.5, -0.42, -0.22];
    const show = V(0.07, -0.2, -0.4), su = V(-0.25, 0.95, -0.1).normalize(), sf = [-0.6, 0, -0.8], cap = show.clone().addScaledVector(su, TIP + TOP - 0.005);
    const ln = [0.2, -0.9, -0.4], lf = [0.95, 0.05, -0.3];
    out.jab = {
      r: [jab(0, V(0.18, -0.55, -0.34), su, sf, ELR), jab(0.13, show, su, sf, ELR), jab(T.cap, show, su, sf, ELR), jab(0.3, add(show, 0.01, -0.015, 0), su, sf, ELR), jab(0.46, hit.clone().addScaledVector(u, 0.085), u, f, E), jab(0.5, hit.clone().addScaledVector(u, 0.09), u, f, E), jab(T.hit, hit, u, f, E), jab(0.6, add(hit, 0, -0.012, -0.005), u, f, E), jab(0.68, add(hit, 0, -0.004, -0.001), u, f, E), jab(0.78, add(hit, 0, -0.004, -0.001), u, f, E), jab(0.88, hit.clone().addScaledVector(u, 0.1).add(V(0.06, 0, 0)), u, f, E), jab(1, V(0.22, -0.5, -0.36), su, sf, ELR)],
      l: [AWAY_L(0), reach(0.15, cap, ln, lf, 'pinch', PINCH, ELL, true), reach(T.cap, cap, ln, lf, 'pinch', PINCH, ELL, true), reach(0.31, cap.clone().addScaledVector(su, 0.05).add(V(-0.1, 0, 0.02)), [0.4, -0.8, -0.4], [0.85, 0.3, -0.4], 'pinch', PINCH, ELL, true), ...held(L, MOVE.jab, 0.46, [[T.hit, 0], [0.6, 0.012], [0.68, 0.004], [0.8, 0.004]])],
    };
  }
  // ---- tourniquet
  {
    const S = on('cinch'), [y, a] = AT.tourn, n = O(a), down = n.clone().negate().add(V(0, 0, -0.3)).normalize(), top = S(y, a, 0.026), f = [-0.6, 0.1, -0.8], E = [0.42, -0.5, -0.1], along = S(y - 0.05, a, 0).sub(S(y + 0.05, a, 0)).normalize();
    // The fingers take the near end of the rod and push it round a quarter turn.
    const turn = (k, r, off = 0.004, g = 'pinch') => { const end = along.clone().applyAxisAngle(n, r), ff = V(...f).applyAxisAngle(n, (r - 0.8) * 0.4); return reach(k, top.clone().addScaledVector(end, 0.045).addScaledVector(n, off), down, ff, g, PINCH, E); };
    const [t0, t1] = T.twist;
    out.cinch = {
      r: [AWAY_R(0, 'pinch'), reach(T.land, S(y, a, 0.03), down, f, 'pinch', PINCH), reach(T.pull[0], S(y, a + 0.5, 0.03), [-0.3, -0.8, -0.5], [-0.8, 0, -0.6], 'pinch', PINCH), reach(T.pull[1] - 0.04, S(y, a + 0.6, 0.03).add(V(0.07, 0.1, 0.04)), [-0.5, -0.6, -0.6], [-0.8, -0.2, -0.5], 'pinch', PINCH),
        ...[0, 0.5, 1].map((u) => turn(lerp(t0[0], t0[1], u), u * Math.PI / 2)), turn((t0[1] + t1[0]) / 2, 0.8, 0.04, 'open'), ...[0, 0.5, 1].map((u) => turn(lerp(t1[0], t1[1], u), u * Math.PI / 2)), reach(T.lock, S(y - 0.03, a, 0.03), down, f, 'pat', FLAT), reach(0.82, S(y - 0.03, a, 0.025), down, f, 'pat', FLAT), reach(0.92, S(y, a, 0.1).add(V(0.1, 0, 0.02)), [-0.4, -0.9, 0], [-0.6, 0, -0.8], 'open', FLAT), AWAY_R(1)],
      l: [L[0], ...held(L, MOVE.cinch, 0.12, [[T.pull[0], 0], [0.3, -0.008], [0.38, 0], [t0[1], 0.006], [t1[0], 0.002], [t1[1], 0.007], [0.75, 0]])],
    };
  }
  // ---- splint
  {
    const S = on('brace'), [y, a] = AT.splint, n = O(a), down = n.clone().negate(), f = [-0.8, 0.05, -0.6], mid = S(y, a, SPL.off + SPL.thick + 0.004);
    const R = [reach(0, mid.clone().add(FROM), down, f, 'pat', FLAT), reach(0.16, mid.clone().add(CARRY), down, f, 'pat', FLAT), reach(T.lay[1], mid, down, f, 'pat', FLAT), reach(0.32, mid, down, f, 'flat', FLAT)];
    T.wrap.forEach(([w0, w1], i) => { const s = SPL.straps[i]; for (let j = 0; j <= 4; j++) { const u = j / 4, b = a + lerp(-1.1, 1.5, u), o = O(b); R.push(reach(lerp(w0, w1, u), S(s, b, 0.04), o.negate().add(V(-0.3, -0.3, 0)), [-0.85, 0.1, -0.5], 'pinch', PINCH)); } });
    R.push(reach(0.84, S(y, a, 0.02), down, f, 'flat', FLAT), reach(0.88, S(y, a, 0.016), down, f, 'pat', FLAT), reach(0.95, S(y, a, 0.08).add(V(0.08, 0, 0.02)), [-0.4, -0.9, 0], [-0.6, 0, -0.8], 'open', FLAT), AWAY_R(1));
    out.brace = { r: R, l: [L[0], ...held(L, MOVE.brace, 0.14, [[T.lay[1], 0], [0.32, 0.008], [0.4, 0.002], [0.6, 0.004], [0.85, 0]])] };
  }
  // ---- saline
  {
    const S = on('drip'), [y, a] = AT.drip, n = O(a), down = n.clone().negate(), f = [-0.8, 0.05, -0.6], bag = (k, p, g = 'edge') => reach(k, V(...p), BAG_N, BAG_F, g, BAG, [0.42, -0.42, -0.1]);
    out.drip = {
      r: [AWAY_R(0, 'pinch'), reach(0.14, S(y, a, 0.09).add(V(0.06, 0, 0)), down, f, 'pinch', PINCH), reach(T.patch, S(y, a, 0.008), down, f, 'pinch', PINCH), reach(0.28, S(y, a, 0.004), down, f, 'pat', FLAT), reach(0.32, S(y, a, 0.06).add(V(0.08, -0.04, 0)), [-0.6, -0.7, -0.3], [-0.6, 0.2, -0.7], 'open', FLAT), AWAY_R(0.37, 'edge'),
        bag(0.52, [0.2, 0.03, -0.46]), bag(0.6, [0.2, 0.035, -0.46], 'squeeze'), bag(0.67, [0.202, 0.03, -0.46]), bag(0.74, [0.2, 0.036, -0.46], 'squeeze'), bag(0.82, [0.2, 0.03, -0.46]), bag(1, [0.26, -0.5, -0.4])],
      l: [L[0], ...held(L, MOVE.drip, 0.12, [[T.patch, 0], [0.28, 0.006], [0.4, 0], [0.7, 0.003, 'open']])],
    };
  }
  // ---- to somebody else: one hand steadies them, the other brings the thing over and presses it home
  {
    const u = [0.25, 0.75, 0.6], f = [-0.6, 0.1, -0.8], at = V(0.04, -0.2, -0.66), back = V(0.1, -0.13, -0.5);
    out.give = {
      r: [jab(0, V(0.18, -0.55, -0.36), u, f, ELR), jab(0.16, back, u, f), jab(0.3, at, u, f), jab(0.4, add(at, 0.01, 0.01, 0.02), u, f), jab(0.5, add(at, -0.01, 0, 0), u, f), jab(0.6, add(at, 0.01, 0.01, 0.02), u, f), jab(0.7, at, u, f), jab(0.84, back, u, f), jab(1, V(0.2, -0.52, -0.38), u, f, ELR)],
      l: [AWAY_L(0), [0.2, [-0.1, -0.16, -0.6], [0.1, -0.5, -0.85], [0.55, 0.7, -0.4], 'flat', ELL], [0.55, [-0.1, -0.165, -0.61], [0.1, -0.5, -0.85], [0.55, 0.7, -0.4], 'flat', ELL], [0.85, [-0.1, -0.16, -0.6], [0.1, -0.5, -0.85], [0.5, 0.75, -0.4], 'flat', ELL], AWAY_L(1)],
    };
  }
  return out;
}
export const ACTS = {
  jab: { up: 0.9, out: { r: 0.97, l: 0.95 }, prop: { care: 1 } }, cinch: { up: 0.9, out: { r: 0.96, l: 0.95 }, prop: { care: 1 } },
  brace: { up: 0.92, out: { r: 0.96, l: 0.95 }, prop: { care: 1 } }, drip: { up: 0.92, out: { r: 0.97, l: 0.95 }, prop: { care: 1 } },
  give: { up: 0.9, out: { r: 0.95, l: 0.93 }, prop: { care: 1 } },
};

// ---------------------------------------------------------------- things on the forearm
/** A sheet over the sleeve between two places along it and two angles round it, with an edge of its own. */
function sheet(D, y0, y1, a0, a1, off, thick, nu = 24, nv = 4) {
  const pos = [], nor = [], idx = [], p = V(), n = V(), full = a1 - a0 >= TAU - 0.01, rows = [[0, -thick], [0.06, 0], [0.94, 0], [1, -thick]];
  const prof = nv > 4 ? [[0, -thick], [0.03, 0], ...Array.from({ length: nv - 3 }, (_, i) => [lerp(0.03, 0.97, (i + 1) / (nv - 2)), 0]), [0.97, 0], [1, -thick]] : rows, R = prof.length;
  const lift = (y, a) => (typeof off === 'function' ? off(y, a) : off);
  for (let i = 0; i <= nu; i++) {
    const u = i / nu, a = lerp(a0, a1, u), end = !full && (i === 0 || i === nu) ? -thick : 0;
    for (const [v, h] of prof) { const y = lerp(y0, y1, v); D.skin(y, a, lift(y, a) + Math.min(h, end), p); pos.push(p.x, p.y, p.z); D.out(a, n); n.y = h < 0 ? (v < 0.5 ? -1 : 1) : 0; n.normalize(); nor.push(n.x, n.y, n.z); }
    if (i) for (let j = 0; j < R - 1; j++) { const A = (i - 1) * R + j, B = i * R + j; if (D.dir < 0) idx.push(A, B, A + 1, B, B + 1, A + 1); else idx.push(A, A + 1, B, B, A + 1, B + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); g.userData = { n: nu, per: (R - 1) * 6 }; return g;
}
/** A sheet that can be laid down bit by bit. */
function wound(g, c, m) { const n = g.attributes.position.count, col = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aMat', new THREE.BufferAttribute(new Float32Array(n).fill(m), 1)); g.setAttribute('aBone', new THREE.BufferAttribute(new Float32Array(n), 1)); g.computeBoundingSphere(); return g; }
/** Stands on the sleeve at (y, a): y outward, x along the arm toward the elbow. */
function stand(D, y, a, off) { const n = D.out(a, V()), x = V(0, 1, 0), z = x.clone().cross(n); return new THREE.Matrix4().makeBasis(x, n, z).setPosition(D.skin(y, a, off, V())); }
function on(P, M, f) { const q = new Parts(); f(q); for (const g of q.g) { g.applyMatrix4(M); P.g.push(g); } }

/** Builds what is worn. Returns shapes by name, and the points and frames the moving parts hang on. */
export function wear(D) {
  const G = {}, build = (k, f) => { const P = new Parts(); f(P); G[k] = P.build(); };
  const [ty, ta] = AT.tourn, hub = stand(D, ty, ta, 0.01);
  G.cinch = wound(sheet(D, ty - 0.021, ty + 0.021, ta - 0.4, ta - 0.4 + TAU, 0.006, 0.008, 32), [0.03, 0.03, 0.032], 4);
  build('hub', (P) => {
    P.put(sheet(D, ty - 0.03, ty + 0.03, ta - 0.6, ta + 0.6, 0.011, 0.01, 10), [0.07, 0.07, 0.075], 1); P.put(sheet(D, ty - 0.013, ty + 0.013, ta + 0.8, ta + 1.5, 0.0085, 0.003, 8), PAPER, 4); P.put(sheet(D, ty - 0.021, ty + 0.021, ta - 1.3, ta - 0.9, 0.0085, 0.004, 5), RED, 4);
    on(P, hub, (q) => { q.box(0.026, 0.008, 0.03, 0, 0.004, 0, BLACK, 1, { b: 0.003 }); });
    on(P, stand(D, ty + 0.045, ta, 0.0), (q) => { for (const s of [-1, 1]) q.box(0.012, 0.034, 0.008, 0, 0.012, s * 0.016, BLACK, 1, { b: 0.003 }); q.box(0.014, 0.008, 0.04, 0, 0.002, 0, BLACK, 1, { b: 0.003 }); });
  });
  const sa = AT.splint[1], under = (y, a) => { const d = Math.abs(a - sa); return 0.004 + (SPL.off + SPL.thick) * (1 - smooth(SPL.half - 0.1, SPL.half + 0.5, d)); };
  build('shell', (P) => {
    P.put(sheet(D, SPL.y0, SPL.y1, sa - SPL.half, sa + SPL.half, SPL.off + SPL.thick, SPL.thick + 0.004, 16, 8), ORANGE, 1);
    for (const d of [-0.55, 0, 0.55]) P.put(sheet(D, SPL.y0 + 0.012, SPL.y1 - 0.012, sa + d - 0.09, sa + d + 0.09, SPL.off + SPL.thick + 0.003, 0.004, 3, 6), [0.66, 0.24, 0.04], 1);
    P.put(sheet(D, SPL.y0 - 0.002, SPL.y0 + 0.006, sa - SPL.half, sa + SPL.half, SPL.off + SPL.thick + 0.001, SPL.thick + 0.005, 16), FOAM, 4);
  });
  SPL.straps.forEach((y, i) => { G['wrap' + i] = wound(sheet(D, y - 0.016, y + 0.016, sa - 1.1, sa - 1.1 + TAU, under, 0.005, 32), [0.5, 0.42, 0.3], 4); });
  const [dy, da] = AT.drip, port = stand(D, dy, da, 0.004);
  build('patch', (P) => { P.put(sheet(D, dy - 0.025, dy + 0.025, da - 0.6, da + 0.6, 0.003, 0.004, 10), PAPER, 4); on(P, port, (q) => { q.box(0.03, 0.008, 0.012, 0, 0.002, 0, BLUE, 1, { b: 0.003 }); q.box(0.014, 0.003, 0.036, 0, 0, 0, BLUE, 1, { b: 0.001 }); }); });
  const inv = D.F.clone().invert(), off = (v) => v.clone().applyMatrix4(inv).sub(V().applyMatrix4(inv));
  return { G, hub, port: D.skin(dy, da, 0.01, V()), tail: D.skin(ty, ta + 0.3, 0.012, V()), carry: off(CARRY), from: off(FROM), out: D.out(sa, V()), straps: SPL.straps.map((y) => (u) => D.skin(y, sa + lerp(-1.1, 1.5, u) - 0.5, 0.016, _s)) };
}

// ---------------------------------------------------------------- each frame
const _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), _s = V(), _a = V(), _b = V(), _c = V(), _x = V(), _z = V(), _q = new THREE.Quaternion(), _up = V(0, 1, 0), _dn = V(0.1, -0.8, 0.8).normalize();
/** Stretches a thing one long between two points, its sag or its width kept to a side. */
function between(m, a, b, side, keep = true) {
  _c.copy(b).sub(a); const L = _c.length() || 1e-4; _c.divideScalar(L); _x.copy(side).addScaledVector(_c, -side.dot(_c)); if (_x.lengthSq() < 1e-6) _x.set(1, 0, 0).addScaledVector(_c, -_c.x); _x.normalize(); _z.crossVectors(_x, _c);
  m.visible = true; m.position.copy(a); m.quaternion.setFromRotationMatrix(_r.makeBasis(_x, _c, _z)); m.scale.set(keep ? 1 : L, L, 1); return m;
}
const twistAt = (k) => { let r = 0; for (const [a, b] of T.twist) r += smooth(a, b, k) * Math.PI / 2; return r; };

/** inHand(name, side): shows a thing in a hand. F: the forearm's frame, or null. C: the arms. gun: their parent. */
export function hold(A, kind, k, inHand, F, C, gun) {
  const what = A.what, W = A.dress?.wear, R = A.h.r, Lh = A.h.l, live = A.live;
  const grip = (seat, o) => o.set(seat[0], seat[1], seat[2]).applyQuaternion(C.r.m.quaternion).add(C.r.m.position);
  const worn = (n, u = 1) => { const m = A.m[n]; if (!m || Lh.w <= 0) return null; m.visible = true; m.matrix.copy(F); m.matrixWorldNeedsUpdate = true; const d = m.geometry.userData; if (d.n) m.geometry.setDrawRange(0, Math.max(1, Math.round(u * d.n)) * d.per); return m; };
  if (kind === 'jab') {
    const id = what === 'epi' ? 'epi' : 'morph'; if (R.w > 0) { const m = inHand(id, 'r'); if (m.visible && k < T.cap) { const c = A.mesh(id + 'Cap'); c.visible = true; c.scale.copy(m.scale); c.quaternion.copy(m.quaternion); c.position.set(0, (TOP - 0.008) * m.scale.x, 0).applyQuaternion(m.quaternion).add(m.position); } }
    if (k >= T.cap && k < 0.4 && Lh.w > 0) inHand(id + 'Cap', 'l');
  } else if (kind === 'give') { if (k < 0.72 && R.w > 0 && GIVEN[what]) { const m = inHand(GIVEN[what], 'r'); if (what === 'saline') { m.quaternion.copy(gun.quaternion).invert(); m.position.copy(grip(BAG, _a)); } }
  } else if (kind === 'cinch') {
    if (k < T.land) { if (R.w > 0) inHand('tourn', 'r'); return; } if (!W || !F) return;
    worn('cinch', span(k, T.land, T.land + 0.08)); worn('hub');
    if (Lh.w > 0) { const m = A.mesh('rod'); _m.multiplyMatrices(F, W.hub).multiply(_r.makeTranslation(0, 0.016, 0)).multiply(_r.makeRotationY(twistAt(k) - Math.PI)).multiply(_r.makeRotationZ(Math.PI / 2)); _m.decompose(m.position, m.quaternion, m.scale); m.visible = true; }
    if (k > T.pull[0] - 0.02 && k < T.pull[1] + 0.02 && Lh.w > 0) between(A.mesh('tail'), _a.copy(W.tail).applyMatrix4(F), grip(PINCH, _b), _up);
  } else if (kind === 'brace') {
    if (!W || !F) return; const m = worn('shell'); if (!m) return;
    if (k < T.lay[1]) { // carried in: the same path the hand takes
      if (k < 0.16) _a.lerpVectors(W.from, W.carry, smooth(0, 0.16, k)); else _a.copy(W.carry).multiplyScalar(1 - smooth(0.16, T.lay[1], k));
      if (!live) _a.addScaledVector(W.from, 1 - R.on); m.matrix.multiply(_r.makeTranslation(_a.x, _a.y, _a.z)); if (R.w < 0.4) m.visible = false;
    }
    T.wrap.forEach(([w0, w1], i) => { if (k > w0) worn('wrap' + i, span(k, w0, w1 + 0.03)); if (k > w0 && k < w1) between(A.mesh('strap'), _a.copy(W.straps[i](span(k, w0, w1))).applyMatrix4(F), grip(PINCH, _b), _up); });
  } else if (kind === 'drip') {
    if (W && F && k > T.patch) worn('patch');
    if (k > T.lift && R.w > 0) { const m = inHand('saline', 'r'); if (m.visible) { m.scale.z *= 1 - 0.25 * span(k, 0.55, 0.85); if (W && F && Lh.w > 0) { _b.set(0, PORT, 0).applyQuaternion(m.quaternion).add(m.position); _q.copy(gun.quaternion).invert(); const side = _s.copy(_dn).applyQuaternion(_q); between(A.mesh('line'), _a.copy(W.port).applyMatrix4(F), _b, side); } } }
  }
}
/** What is in the hand that treats somebody else. */
export const GIVEN = { tourn: 'tourn', splint: 'splint', morph: 'morph', epi: 'epi', saline: 'saline' };
