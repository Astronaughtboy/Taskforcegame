// How a bullet flies: one drag law for every round, gravity, and the wind of the moment. The player's
// zero, the bots' holdover, the HUD and the rounds themselves all read this file, so they cannot disagree.
import { CAL } from './core.js';

export const G = 9.80665, SOUND = 340.3;
/** The G1 standard projectile: drag coefficient by Mach number. */
const CD = [0, 0.2629, 0.5, 0.2032, 0.6, 0.2034, 0.7, 0.2165, 0.75, 0.2313, 0.8, 0.2546, 0.85, 0.2901, 0.9, 0.3415, 0.95, 0.4084, 1, 0.4805, 1.05, 0.5427, 1.1, 0.5883, 1.15, 0.6191, 1.2, 0.6393, 1.3, 0.6589, 1.4, 0.6625, 1.5, 0.6573, 1.6, 0.6474, 1.8, 0.621, 2, 0.5934, 2.2, 0.5685, 2.5, 0.5397, 2.8, 0.5211, 3, 0.5133, 3.5, 0.504, 4, 0.5006];
const DV = 5, N = 280, TAB = new Float32Array(N + 1);
// The standard projectile weighs a pound and is an inch across; a real one is its ballistic coefficient times harder to slow.
for (let i = 0; i <= N; i++) { const v = i * DV, m = Math.min(v / SOUND, 3.999); let k = 0; while (CD[k + 2] <= m) k += 2; const c = CD[k + 1] + (CD[k + 3] - CD[k + 1]) * (m - CD[k]) / (CD[k + 2] - CD[k]); TAB[i] = 0.5 * 1.225 * c * v * v * 5.0671e-4 / 0.45359; }
/** Deceleration in m/s2 of a round with ballistic coefficient 1 at v metres a second. */
export const slow = (v) => { const k = Math.min(v / DV, N - 0.001), i = k | 0; return TAB[i] + (TAB[i + 1] - TAB[i]) * (k - i); };

/** One step of flight. s: [vx, vy, vz] in and out; m: metres moved, out. The wind only acts through drag, which is why it pushes slow rounds more. */
export function step(s, m, bc, wx, wz, dt) {
  const x = s[0], y = s[1], z = s[2]; let a = x - wx, c = z - wz, q = Math.sqrt(a * a + y * y + c * c) || 1, k = slow(q) / (bc * q); const ax = -a * k, ay = -y * k - G, az = -c * k, x1 = x + ax * dt, y1 = y + ay * dt, z1 = z + az * dt;
  a = x1 - wx; c = z1 - wz; q = Math.sqrt(a * a + y1 * y1 + c * c) || 1; k = slow(q) / (bc * q); const h = dt * 0.5; s[0] = x + (ax - a * k) * h; s[1] = y + (ay - y1 * k - G) * h; s[2] = z + (az - c * k) * h; m[0] = (x + s[0]) * h; m[1] = (y + s[1]) * h; m[2] = (z + s[2]) * h;
}

const R = 10, M = 121, arcs = new Map(); // a row every ten metres to 1200
/** Level fire in still air, tabled once for each muzzle speed and calibre: time, drop, speed and lag against distance. */
export function arc(v0, bc) {
  const key = v0 * 1000 + bc; let A = arcs.get(key); if (A) return A; A = { v0, t: new Float32Array(M), d: new Float32Array(M), v: new Float32Array(M), l: new Float32Array(M) }; const s = [v0, 0, 0], m = [0, 0, 0], dt = 0.001; let x = 0, y = 0, t = 0, n = 1; A.v[0] = v0;
  while (n < M && t < 12) { const x0 = x, y0 = y; step(s, m, bc, 0, 0, dt); x += m[0]; y += m[1]; t += dt; while (n < M && x >= n * R) { const k = (n * R - x0) / (x - x0); A.t[n] = t - dt + k * dt; A.d[n] = -(y0 + (y - y0) * k); A.v[n] = Math.hypot(s[0], s[1]); A.l[n] = A.t[n] - n * R / v0; n++; } } for (; n < M; n++) { A.t[n] = A.t[n - 1] + 0.1; A.d[n] = A.d[n - 1] * 1.05; A.v[n] = A.v[n - 1]; A.l[n] = A.l[n - 1]; } arcs.set(key, A); return A;
}
const read = (a, d) => { const k = Math.min(Math.max(d / R, 0), M - 1.001), i = k | 0; return a[i] + (a[i + 1] - a[i]) * (k - i); };
/** The flight of a gun's own round. w: weapon numbers with attachments worked in. */
export const flight = (w) => (w.arc?.v0 === w.v ? w.arc : (w.arc = arc(w.v, CAL[w.cal].bc)));
export const timeTo = (w, d) => read(flight(w).t, d), dropAt = (w, d) => read(flight(w).d, d), speedAt = (w, d) => read(flight(w).v, d);
/** Metres sideways at d for each metre a second of wind across the line of fire. */
export const driftAt = (w, d) => read(flight(w).l, d);
/** What is left of a round's killing power at a speed. Wounding follows energy, but not all of it. */
export const power = (v, v0) => Math.max(0.12, Math.min(1, Math.pow(v / v0, 1.35)));
/** Metres at which a round still does this share of its damage. */
export const reach = (w, k = 0.7) => { const A = flight(w); let i = 0; while (i < M - 1 && power(A.v[i], w.v) > k) i++; return i * R; };

/** What a round does to walls: its calibre, harder or softer by how it is made. */
export const roundOf = (w) => { if (!w.pen || w.pen === 1) return CAL[w.cal]; if (w.rd?.of !== w.cal) { const K = CAL[w.cal]; w.rd = { ...K, pow: K.pow * w.pen, hp: K.hp * Math.sqrt(w.pen), of: w.cal }; } return w.rd; };
/** Hard points go through a plate, soft ones spread on it. */
export const onPlate = (w, a, zone) => (a.armor > 0 && zone === 1 && w.pen ? (w.pen > 1 ? 1.25 : w.pen < 0.6 ? 0.76 : 1) : 1);

/** Sight settings, metres, by class. The first is how the gun comes. */
const STEPS = { pis: [25, 50, 100], smg: [50, 100, 150, 200], sg: [25, 50, 100], ar: [100, 200, 300, 400, 500], br: [100, 200, 300, 400, 500, 600], lmg: [100, 200, 300, 400, 500, 600], dmr: [100, 200, 300, 400, 500, 600, 700, 800], sr: [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000] };
export const zeros = (w) => {
  if (w.rocket || w.melee) return null;
  const s = STEPS[w.cls] || null;
  // A slow round on a long zero is still climbing at fighting range, so the shot lands high. Start those sights closer.
  return s && w.v < 420 && s[0] >= 100 ? [50, ...s] : s;
};
/** The sight sits above the bore. */
export const sightH = (w) => (w.pistol ? 0.018 : 0.042);
/** Angle between the bore and the sight line for a round to cross it at d metres. */
export const lift = (w, d, pitch = 0) => Math.atan((dropAt(w, d) * Math.cos(pitch) + sightH(w)) / d);
