// What the player's hands do besides holding a gun: throwing, dressing a wound, eating, fitting a plate, building cover, treating a
// friend, picking things up, pointing. Each act is a set of poses over its length k = 0 to 1, in the eye's own frame (right, up, back),
// with a curve laid through them. A hand travels from the gun to its first pose and back again at the end, whenever that end comes.
import * as THREE from 'three';
import { clamp, lerp, smooth } from './core.js';
import { Parts, M } from './weapons.js';
import { lie, wristTo, forearm } from './hands.js';
import * as CARE from './medacts.js';

// Holds for things that are not guns: each finger's [spread, knuckle, middle, end], then the thumb's [across, along, base, end].
export const GRIPS = {
  open: [6, 10, 14, 9, 1, 8, 12, 9, -3, 10, 14, 9, -7, 14, 18, 11, -12, 12, 2, 6], flat: [2, 4, 6, 4, 0, 3, 5, 4, -1, 4, 6, 4, -3, 6, 8, 5, -6, 8, 2, 4],
  ball: [5, 42, 44, 28, 1, 44, 48, 30, -3, 47, 50, 32, -8, 50, 52, 34, -18, 22, 14, 22], tube: [3, 48, 56, 34, 0, 52, 60, 36, -1, 54, 62, 38, -4, 56, 64, 38, -22, 24, 18, 28],
  fist: [1, 72, 84, 46, 0, 76, 88, 48, -1, 78, 88, 48, -2, 80, 88, 48, -26, 30, 26, 40], pinch: [0, 46, 32, 16, 0, 52, 36, 16, -1, 64, 60, 36, -3, 68, 66, 40, 8, 26, 16, 22],
  hook: [2, 52, 58, 30, 0, 54, 60, 32, -1, 55, 60, 32, -3, 57, 60, 32, -8, 14, 6, 10], point: [0, 6, 6, 4, 0, 70, 84, 46, -1, 76, 86, 48, -2, 78, 88, 48, -24, 30, 26, 38],
  pat: [3, 14, 20, 12, 0, 14, 20, 12, -2, 15, 22, 13, -5, 17, 24, 14, -8, 10, 4, 6],
  edge: [3, 26, 22, 12, 0, 27, 23, 12, -2, 28, 24, 13, -5, 30, 26, 14, 6, 24, 6, 8],
  ...CARE.GRIPS,
};
const ELR = [0.3, -0.56, 0.02], ELL = [-0.3, -0.56, 0.02];
const spin = (k, a, b) => clamp((k - a) / (b - a), 0, 1);

// key: [k, [x, y, z], where the palm looks, where the fingers point, hold, elbow]. up: when the gun starts back; out: when each hand does.
const DRESS = { r: [], l: [[0, [0.02, -0.4, -0.36], [0, -0.35, 1], [1, 0.3, -0.1], 'open', [-0.4, -0.5, -0.12]], [0.13, [0.115, -0.135, -0.43], [0, -0.5, 1], [1, 0.16, -0.08], 'fist', [-0.34, -0.27, -0.33]], [0.5, [0.118, -0.14, -0.43], [0, -0.4, 1], [1, 0.16, -0.08], 'fist', [-0.34, -0.28, -0.33]], [0.93, [0.115, -0.138, -0.43], [0, -0.5, 1], [1, 0.16, -0.08], 'fist', [-0.34, -0.27, -0.33]], [1, [0.1, -0.2, -0.42], [0, -0.4, 1], [1, 0.1, -0.1], 'open', [-0.34, -0.36, -0.3]]] };
const WIND = [0.2, 0.76, 3]; // from, to, turns
const PRESS = [0, -1, 0];
/** Keys of the winding hand. on(u, a, off): the point at share u of the winding, angle a round the forearm (0 on top, growing toward the eye) and off its surface.
 *  out(a): which way is outward there. The roll goes over the top toward the eye, under, and up the far side. */
function windKeys(on, out, mid) {
  const R = [[0, [0.2, -0.42, -0.34], [-1, 0, 0], [0, 0.4, -1], 'pinch', ELR], [0.12, on(0, 0.3, 0.05).add(new THREE.Vector3(0.1, 0.0, 0.02)).toArray(), [-0.5, -0.8, -0.2], [-0.6, 0.1, -0.8], 'pinch', ELR]];
  const N = 26, seat = new THREE.Vector3(0.048, -0.052, 0.012);
  for (let i = 0; i <= N; i++) {
    const u = i / N, a = u * WIND[2] * 6.2832, s = Math.sin(a), c = Math.cos(a), n = [-0.25, -0.55 - c * 0.4, -s * 0.55], f = [-0.85, 0.15 + c * 0.15, -0.5];
    // The roll itself rides this path; the hand sits wherever that puts it.
    const p = on(u, a + LEAD, 0.04 + 0.012 * Math.max(c, 0)).sub(seat.clone().applyQuaternion(lie(n, f, false))); R.push([lerp(WIND[0], WIND[1], u), p.toArray(), n, f, 'pinch', [0.36, -0.5, -0.02]]);
  }
  const top = out(0.55), down = top.clone().negate().toArray(), f = [-0.92, 0, -0.38], rest = (off, dx = 0) => mid(0.7, off).add(new THREE.Vector3(dx, 0, 0)).toArray();
  R.push([0.83, mid(0.6, 0.11).add(new THREE.Vector3(0.09, 0.03, 0)).toArray(), [-0.6, -0.7, 0.1], [-0.7, 0.2, -0.7], 'pinch', ELR], [0.875, rest(0.075, 0.02), down, f, 'flat', ELR], [0.915, rest(PALM), down, f, 'pat', ELR], [0.95, rest(PALM - 0.003, 0.006), down, f, 'pat', ELR], [1, rest(0.06, 0.04), PRESS, [-0.7, 0, -0.7], 'open', ELR]);
  return R;
}
const LEAD = 0.75, PALM = 0.034; // how far the roll runs ahead of where the strip lands; palm middle off what it presses on
{ // until the arm has been measured
  const on = (u, a, off) => new THREE.Vector3(lerp(-0.035, 0.0, u), -0.158 + Math.cos(a) * (0.055 + off), -0.418 + Math.sin(a) * (0.055 + off));
  DRESS.r = windKeys(on, (a) => new THREE.Vector3(0, Math.cos(a), Math.sin(a)), (a, off) => on(0.5, a, off));
}
// The hammer in the right fist: its handle (+y) leaves on the thumb side leaning toward the knuckles, its face (+z) looks the way the knuckles do.
const aimed = (u, f) => { const y = new THREE.Vector3(...u).normalize(), z = new THREE.Vector3(...f); z.addScaledVector(y, -z.dot(y)).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z)); };
const HAFT = aimed([0.05, -0.6, 0.8], [0.2, -0.77, -0.6]), UNHAFT = HAFT.clone().invert(), FIST = new THREE.Vector3(0.034, -0.028, 0.004), REACH = 0.22, NOSE = 0.097, ELH = [0.4, -0.45, -0.05];
/** A key for the hand on the hammer. at: the fist, or with hit where the face lands. u: along the handle to the head. f: where the face looks. */
function swing(k, at, u, f, hit = false, e = ELH) {
  const q = aimed(u, f), p = new THREE.Vector3(...at), ax = (x, y, z, r) => new THREE.Vector3(x, y, z).applyQuaternion(r); if (hit) p.addScaledVector(ax(0, 1, 0, q), -REACH).addScaledVector(ax(0, 0, 1, q), -NOSE);
  q.multiply(UNHAFT); p.sub(FIST.clone().applyQuaternion(q)); return [k, p.toArray(), ax(1, 0, 0, q).toArray(), ax(0, -1, 0, q).toArray(), 'tube', e];
}
const lift = (k, at) => swing(k, at, [0.2, 0.95, 0.25], [-0.7, 0.3, -0.65]), strike = (k, at) => swing(k, at, [-0.6, 0.4, -0.69], [0, -1, 0], true, [0.42, -0.46, -0.06]), ease = (k, at) => swing(k, at, [-0.4, 0.7, -0.6], [-0.6, -0.5, -0.4]);
export const ACTS = {
  throw: { up: 0.62, out: { r: 0.72, l: 0.5 }, prop: { thing: 'r', till: 0.45, pin: [0.2, 0.62] },
    r: [[0, [0.17, -0.38, -0.32], [-1, 0, -0.2], [0, 0.6, -0.8], 'ball', ELR], [0.15, [0.075, -0.1, -0.4], [-0.95, 0.05, -0.25], [-0.15, 0.72, -0.7], 'ball', ELR], [0.22, [0.08, -0.096, -0.395], [-0.95, 0.05, -0.25], [-0.15, 0.75, -0.66], 'ball', ELR], [0.35, [0.25, 0.015, -0.27], [-0.35, 0.15, -0.95], [0.1, 1, 0.12], 'ball', [0.42, -0.34, 0.06]], [0.45, [0.07, 0.055, -0.6], [-0.2, -0.5, -0.85], [-0.05, 0.75, -0.65], 'open', [0.3, -0.24, -0.1]], [0.57, [-0.05, -0.15, -0.56], [-0.25, -1, 0], [-0.25, -0.35, -0.9], 'open', [0.3, -0.42, -0.06]], [0.78, [0.02, -0.4, -0.42], [-0.5, -0.9, 0], [-0.2, -0.3, -0.9], 'open', ELR]],
    l: [[0, [-0.16, -0.38, -0.34], [0.8, 0, -0.4], [0.3, 0.5, -0.8], 'open', ELL], [0.15, [0.004, -0.062, -0.415], [0.25, -0.35, -0.9], [0.93, 0.1, -0.2], 'pinch', ELL], [0.2, [0.006, -0.06, -0.415], [0.25, -0.35, -0.9], [0.93, 0.1, -0.2], 'pinch', ELL], [0.31, [-0.17, -0.085, -0.37], [0.45, -0.4, -0.8], [0.7, 0.35, -0.5], 'pinch', ELL], [0.5, [-0.23, -0.3, -0.36], [0.7, -0.3, -0.5], [0.4, 0.3, -0.8], 'open', ELL]] },
  // The breaching charge is a satchel: both hands, underarm.
  toss: { up: 0.64, out: { r: 0.72, l: 0.72 }, prop: { thing: 'mid', till: 0.45 },
    r: [[0, [0.14, -0.4, -0.34], [-1, 0.2, 0], [0, 0.1, -1], 'edge', ELR], [0.16, [0.125, -0.2, -0.42], [-1, 0.15, 0], [0, 0.15, -1], 'edge', ELR], [0.3, [0.13, -0.245, -0.35], [-1, 0.25, 0], [0, -0.05, -1], 'edge', ELR], [0.45, [0.12, -0.075, -0.6], [-1, 0.35, 0], [0, 0.45, -0.9], 'open', ELR], [0.6, [0.13, -0.16, -0.56], [-0.8, 0.5, 0], [0.1, 0.3, -0.9], 'open', ELR], [0.8, [0.14, -0.4, -0.4], [-1, 0, 0], [0, 0.1, -1], 'open', ELR]] },
  heal: { up: 0.9, out: { r: 0.95, l: 0.95 }, prop: { roll: ['r', 0, 0.86], band: [WIND[0], WIND[1]], strip: [WIND[0], 0.84] }, r: DRESS.r, l: DRESS.l },
  eat: { up: 0.9, out: { r: 0.62, l: 0.95 }, prop: { flask: ['r', 0, 0.75], cap: ['l', 0.17, 0.4], bar: ['l', 0.6, 1.1] },
    r: [[0, [0.17, -0.42, -0.34], [-1, 0, -0.1], [0, 0.3, -1], 'tube', ELR], [0.1, [0.085, -0.165, -0.4], [-0.95, 0, -0.3], [-0.3, 0.1, -0.95], 'tube', ELR], [0.19, [0.088, -0.16, -0.395], [-0.95, 0, -0.3], [-0.3, 0.1, -0.95], 'tube', ELR], [0.3, [0.062, -0.165, -0.255], [-1, 0, -0.15], [-0.03, 0.97, 0.2], 'tube', [0.32, -0.44, -0.1]], [0.36, [0.06, -0.146, -0.26], [-1, 0, -0.15], [-0.03, 0.95, 0.28], 'tube', [0.32, -0.44, -0.1]], [0.42, [0.062, -0.155, -0.255], [-1, 0, -0.15], [-0.03, 0.97, 0.2], 'tube', [0.32, -0.44, -0.1]], [0.48, [0.06, -0.138, -0.265], [-1, 0, -0.15], [-0.03, 0.93, 0.34], 'tube', [0.32, -0.44, -0.1]], [0.56, [0.1, -0.19, -0.36], [-0.95, 0, -0.2], [-0.3, 0.2, -0.95], 'tube', ELR], [0.68, [0.18, -0.44, -0.34], [-1, 0, -0.1], [0, 0.2, -1], 'tube', ELR]],
    l: [[0, [-0.16, -0.4, -0.36], [0.8, 0, -0.4], [0.4, 0.4, -0.8], 'open', ELL], [0.1, [0.045, -0.038, -0.41], [0.1, -1, 0], [0.75, -0.1, -0.7], 'pinch', ELL], [0.14, [0.048, -0.036, -0.41], [0.1, -1, 0.05], [0.95, -0.1, -0.35], 'pinch', ELL], [0.17, [0.045, -0.034, -0.41], [0.1, -1, 0], [0.7, -0.05, -0.75], 'pinch', ELL], [0.25, [-0.13, -0.11, -0.39], [0.3, -0.9, 0], [0.7, 0.1, -0.7], 'pinch', ELL], [0.42, [-0.2, -0.42, -0.34], [0.6, -0.5, 0], [0.4, 0.2, -0.8], 'pinch', ELL], [0.58, [-0.18, -0.42, -0.34], [0.8, 0, 0.3], [0.5, 0.7, -0.4], 'pinch', ELL], [0.7, [-0.055, -0.13, -0.29], [0.5, -0.1, 0.8], [0.8, 0.5, -0.1], 'pinch', [-0.36, -0.42, -0.08]], [0.76, [-0.04, -0.125, -0.22], [0.5, 0, 0.85], [0.8, 0.55, 0.1], 'pinch', [-0.36, -0.42, -0.08]], [0.81, [-0.085, -0.15, -0.3], [0.5, -0.1, 0.8], [0.8, 0.5, -0.1], 'pinch', [-0.36, -0.42, -0.08]], [0.95, [-0.2, -0.44, -0.34], [0.6, -0.2, 0.5], [0.5, 0.4, -0.7], 'pinch', ELL]] },
  // In over the collar of the vest, then two slaps to seat it.
  plate: { up: 0.88, out: { r: 0.94, l: 0.66 }, prop: { plate: [0, 0.7] },
    r: [[0, [0.15, -0.44, -0.4], [-1, 0, 0.1], [0, 0.5, -0.9], 'edge', ELR], [0.18, [0.142, -0.135, -0.42], [-1, 0, 0.1], [-0.05, 0.55, -0.85], 'edge', ELR], [0.32, [0.142, -0.125, -0.39], [-1, 0, 0.1], [-0.05, 0.5, -0.85], 'edge', ELR], [0.44, [0.14, -0.22, -0.29], [-1, 0, 0.1], [-0.05, 0.2, -0.95], 'edge', ELR], [0.58, [0.14, -0.42, -0.26], [-1, 0, 0.1], [0, 0, -1], 'edge', ELR], [0.68, [0.11, -0.17, -0.38], [-0.4, -0.3, 0.9], [-0.7, 0.7, -0.1], 'flat', [0.36, -0.46, -0.1]], [0.74, [0.06, -0.225, -0.27], [-0.2, -0.5, 0.85], [-0.8, 0.55, 0.2], 'flat', [0.36, -0.46, -0.1]], [0.81, [0.1, -0.17, -0.36], [-0.4, -0.3, 0.9], [-0.7, 0.7, -0.1], 'flat', [0.36, -0.46, -0.1]], [0.87, [0.06, -0.225, -0.27], [-0.2, -0.5, 0.85], [-0.8, 0.55, 0.2], 'flat', [0.36, -0.46, -0.1]], [1, [0.14, -0.3, -0.34], [-0.6, -0.3, 0.6], [-0.5, 0.5, -0.5], 'open', ELR]],
    l: [[0, [-0.18, -0.44, -0.4], [1, 0, 0.1], [0, 0.5, -0.9], 'open', ELL], [0.24, [-0.143, -0.15, -0.41], [1, 0, 0.1], [0.05, 0.55, -0.85], 'edge', ELL], [0.32, [-0.142, -0.14, -0.39], [1, 0, 0.1], [0.05, 0.5, -0.85], 'edge', ELL], [0.44, [-0.14, -0.235, -0.29], [1, 0, 0.1], [0.05, 0.2, -0.95], 'edge', ELL], [0.6, [-0.14, -0.44, -0.26], [1, 0, 0.1], [0, 0, -1], 'edge', ELL]],
    p: [[0, 0, -0.46, -0.43, 0.1], [0.18, 0, -0.15, -0.46, 0.18], [0.32, 0, -0.14, -0.43, 0.12], [0.44, 0, -0.235, -0.325, -0.05], [0.58, 0, -0.435, -0.29, -0.1], [0.7, 0, -0.62, -0.26, -0.1]] },
  // Set a filled bag down, then swing a hammer into it three times.
  bags: { up: 0.92, out: { r: 0.94, l: 0.94 }, prop: { bag: [0, 0.94], hammer: ['r', 0.46, 0.96] },
    r: [[0, [0.2, -0.44, -0.4], [-0.9, 0.5, 0], [-0.1, 0.1, -1], 'edge', ELR], [0.18, [0.19, -0.2, -0.5], [-0.9, 0.5, 0], [-0.1, 0.1, -1], 'edge', ELR], [0.4, [0.19, -0.27, -0.68], [-0.9, 0.5, 0], [-0.1, -0.1, -1], 'edge', ELR], lift(0.48, [0.2, -0.08, -0.6]), strike(0.56, [0.03, -0.21, -0.66]), lift(0.62, [0.19, -0.07, -0.6]), strike(0.68, [-0.01, -0.21, -0.68]), lift(0.74, [0.2, -0.08, -0.6]), strike(0.8, [0.05, -0.21, -0.65]), ease(0.9, [0.18, -0.22, -0.52]), [1, [0.16, -0.24, -0.46], [-0.4, -0.9, 0], [-0.2, 0, -1], 'open', ELR]],
    l: [[0, [-0.16, -0.42, -0.36], [0.8, 0, -0.3], [0.3, 0.2, -0.9], 'open', ELL], [0.22, [-0.08, -0.26, -0.6], [0.4, -0.6, -0.4], [0.2, -0.1, -0.95], 'flat', ELL], [0.5, [-0.11, -0.28, -0.64], [0.15, -0.95, -0.2], [0.25, -0.15, -0.95], 'flat', ELL], [0.86, [-0.1, -0.28, -0.64], [0.15, -0.95, -0.2], [0.25, -0.15, -0.95], 'flat', ELL], [1, [-0.14, -0.28, -0.48], [0.5, -0.6, -0.3], [0.2, 0, -1], 'open', ELL]],
    p: [[0, 0, -0.47, -0.43, 0], [0.18, 0, -0.22, -0.52, 0.1], [0.4, 0, -0.27, -0.68, 0], [1, 0, -0.28, -0.68, 0]] },
  // A folded basket set down and opened, then driven in with a hammer.
  wall: { up: 0.93, out: { r: 0.95, l: 0.95 }, prop: { basket: [0, 0.95], hammer: ['r', 0.48, 0.97] },
    r: [[0, [0.23, -0.46, -0.44], [-0.9, 0.5, 0], [-0.1, 0.1, -1], 'hook', ELR], [0.16, [0.22, -0.2, -0.54], [-0.9, 0.5, 0], [-0.1, 0.1, -1], 'hook', ELR], [0.34, [0.22, -0.31, -0.72], [-0.9, 0.5, 0], [-0.1, -0.1, -1], 'hook', ELR], [0.44, [0.2, -0.24, -0.68], [-0.2, -0.95, -0.2], [-0.15, -0.2, -0.95], 'hook', ELR], lift(0.52, [0.22, -0.06, -0.62]), strike(0.58, [0.03, -0.15, -0.72]), lift(0.64, [0.21, -0.05, -0.62]), strike(0.7, [-0.01, -0.155, -0.73]), lift(0.76, [0.22, -0.06, -0.62]), strike(0.82, [0.05, -0.16, -0.71]), ease(0.92, [0.2, -0.2, -0.52]), [1, [0.18, -0.2, -0.5], [-0.4, -0.9, 0], [-0.2, 0, -1], 'open', ELR]],
    l: [[0, [-0.16, -0.42, -0.38], [0.8, 0, -0.3], [0.3, 0.2, -0.9], 'open', ELL], [0.2, [-0.1, -0.26, -0.64], [0.4, -0.6, -0.4], [0.2, -0.1, -0.95], 'hook', ELL], [0.52, [-0.12, -0.3, -0.68], [0.15, -0.95, -0.2], [0.25, -0.15, -0.95], 'flat', ELL], [0.88, [-0.11, -0.3, -0.68], [0.15, -0.95, -0.2], [0.25, -0.15, -0.95], 'flat', ELL], [1, [-0.15, -0.28, -0.5], [0.5, -0.6, -0.3], [0.2, 0, -1], 'open', ELL]],
    p: [[0, 0, -0.5, -0.47, 0, 0.16], [0.16, 0, -0.24, -0.56, 0.1, 0.16], [0.34, 0, -0.34, -0.72, 0, 0.16], [0.46, 0, -0.4, -0.74, 0, 0.4], [0.52, 0, -0.48, -0.76, 0, 1], [1, 0, -0.49, -0.76, 0, 0.97]] },
  // One hand holds the wound, the other winds the dressing on.
  aid: { up: 0.9, out: { r: 0.94, l: 0.94 }, prop: { roll: ['r', 0, 0.8] }, r: [[0, [0.18, -0.42, -0.4], [-1, 0, 0], [0, 0.3, -1], 'pinch', ELR], [0.16, [0.12, -0.13, -0.56], [-0.7, -0.5, -0.4], [-0.4, 0.1, -0.9], 'pinch', ELR], [0.26, [0.02, -0.055, -0.62], [-0.3, -0.9, -0.3], [-0.5, -0.1, -0.85], 'pinch', ELR], [0.34, [-0.1, -0.13, -0.6], [0, -0.9, -0.4], [-0.6, -0.1, -0.8], 'pinch', ELR], [0.42, [0.01, -0.21, -0.57], [-0.5, -0.4, -0.7], [-0.5, 0.1, -0.85], 'pinch', ELR], [0.5, [0.1, -0.13, -0.58], [-0.7, -0.5, -0.4], [-0.4, 0.1, -0.9], 'pinch', ELR], [0.58, [0.02, -0.06, -0.62], [-0.3, -0.9, -0.3], [-0.5, -0.1, -0.85], 'pinch', ELR], [0.66, [-0.09, -0.13, -0.6], [0, -0.9, -0.4], [-0.6, -0.1, -0.8], 'pinch', ELR], [0.76, [0.05, -0.19, -0.57], [-0.4, -0.5, -0.7], [-0.4, 0.2, -0.85], 'pinch', ELR], [0.84, [0.05, -0.115, -0.66], [-0.1, -0.35, -0.95], [-0.35, 0.85, -0.3], 'flat', ELR], [0.93, [0.05, -0.12, -0.67], [-0.1, -0.35, -0.95], [-0.35, 0.85, -0.3], 'flat', ELR], [1, [0.1, -0.2, -0.54], [-0.3, -0.6, -0.6], [-0.3, 0.6, -0.6], 'open', ELR]],
    l: [[0, [-0.18, -0.42, -0.4], [1, 0, 0], [0, 0.3, -1], 'open', ELL], [0.18, [-0.055, -0.145, -0.64], [0.1, -0.4, -0.95], [0.55, 0.75, -0.3], 'flat', ELL], [0.5, [-0.052, -0.15, -0.65], [0.1, -0.4, -0.95], [0.55, 0.75, -0.3], 'flat', ELL], [0.8, [-0.055, -0.145, -0.645], [0.1, -0.4, -0.95], [0.55, 0.75, -0.3], 'flat', ELL], [0.93, [-0.06, -0.15, -0.65], [0.1, -0.4, -0.95], [0.5, 0.78, -0.3], 'flat', ELL], [1, [-0.12, -0.24, -0.52], [0.3, -0.6, -0.6], [0.3, 0.6, -0.6], 'open', ELL]] },
  // These two only borrow the supporting hand: the gun stays up.
  loot: { keep: true, out: { l: 0.86 }, prop: { item: ['l', 0.42, 1.2] },
    l: [[0, [-0.08, -0.22, -0.46], [0.3, -0.9, -0.2], [0.2, 0.1, -1], 'open', ELL], [0.38, [-0.055, -0.2, -0.64], [0.2, -0.85, -0.5], [0.25, -0.35, -0.9], 'open', ELL], [0.48, [-0.06, -0.205, -0.635], [0.3, -0.85, -0.4], [0.25, -0.4, -0.9], 'hook', ELL], [0.68, [-0.085, -0.15, -0.47], [0.85, 0.05, 0.5], [0.35, 0.45, -0.8], 'hook', ELL], [0.86, [-0.2, -0.4, -0.32], [0.7, -0.6, 0], [0.3, -0.1, -0.9], 'hook', [-0.42, -0.5, 0.1]]] },
  sign: { keep: true, out: { l: 0.66 }, prop: {},
    l: [[0, [-0.12, -0.2, -0.4], [0.5, -0.8, 0], [0.1, 0.3, -0.95], 'open', ELL], [0.28, [-0.13, -0.075, -0.45], [0.72, -0.55, -0.4], [0.1, 0.62, -0.78], 'point', [-0.27, -0.42, -0.14]], [0.42, [-0.115, -0.06, -0.54], [0.72, -0.6, -0.35], [0.1, 0.4, -0.9], 'point', [-0.27, -0.4, -0.18]], [0.66, [-0.117, -0.062, -0.525], [0.72, -0.6, -0.35], [0.1, 0.42, -0.9], 'point', [-0.27, -0.4, -0.18]]] },
};
{ // the medical kit, until the arm has been measured
  const K = CARE.keys((y, a, off) => new THREE.Vector3(0.17 - y, -0.158 - (y - 0.185) * 0.25 + Math.cos(a) * (0.045 + off), -0.418 + Math.sin(a) * (0.045 + off)), (a) => new THREE.Vector3(0, Math.cos(a), Math.sin(a)), DRESS.l);
  for (const k in CARE.ACTS) ACTS[k] = { ...CARE.ACTS[k], ...K[k] };
}
// The left hand mirrors the right where an act only gives one side.
const flip = (K) => K.map(([k, p, n, f, g, e]) => [k, [-p[0], p[1], p[2]], [-n[0], n[1], n[2]], [-f[0], f[1], f[2]], g, e && [-e[0], e[1], e[2]]]);
const track = (K, s) => K.map(([k, p, n, f, g, e]) => ({ k, p, q: lie(n, f, s === 'l'), g: GRIPS[g], e: e || (s === 'r' ? ELR : ELL) }));
for (const A of Object.values(ACTS)) { if (!A.l) A.l = flip(A.r); for (const s of ['r', 'l']) if (A[s]) A[s] = track(A[s], s); }

/** A curve through three numbers at uneven times: no corners, and at rest at both ends. */
const curve = (K, i, u, get, c) => { const A = K[Math.max(i - 1, 0)], B = K[i], C = K[i + 1], D = K[Math.min(i + 2, K.length - 1)], at = (q) => (Array.isArray(q) ? q[0] : q.k), h = at(C) - at(B), b = get(B, c), d = get(C, c), m0 = i > 0 ? (d - get(A, c)) / (at(C) - at(A)) * h : 0, m1 = i + 2 < K.length ? (get(D, c) - b) / (at(D) - at(B)) * h : 0, u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * b + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * d + (u3 - u2) * m1; };
const at = (K, k) => { let i = 0; while (i < K.length - 2 && k > (K[i + 1].k ?? K[i + 1][0])) i++; const a = K[i].k ?? K[i][0], b = K[i + 1].k ?? K[i + 1][0]; return [i, clamp((k - a) / (b - a), 0, 1)]; };
const gp = (q, c) => q.p[c], ge = (q, c) => q.e[c], gn = (q, c) => q[c + 1] ?? 0;
/** Where a hand is at k of its track. */
export function posed(K, k, out) { const [i, u] = at(K, k); out.t.set(curve(K, i, u, gp, 0), curve(K, i, u, gp, 1), curve(K, i, u, gp, 2)); out.e.set(curve(K, i, u, ge, 0), curve(K, i, u, ge, 1), curve(K, i, u, ge, 2)); const s = u * u * (3 - 2 * u), A = K[i], B = K[i + 1]; out.q.copy(A.q).slerp(B.q, s); for (let j = 0; j < 20; j++) out.a[j] = A.g[j] + (B.g[j] - A.g[j]) * s; return out; }

const spot = () => ({ t: new THREE.Vector3(), q: new THREE.Quaternion(), e: new THREE.Vector3(), a: new Float32Array(20) }), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _x = new THREE.Vector3(1, 0, 0), _e = new THREE.Euler();
const WHITE = [0.62, 0.6, 0.54], OD = [0.13, 0.15, 0.09], STEEL = [0.42, 0.42, 0.42];
/** Things held, made once and hidden until wanted. Long axis up, middle at the origin. */
const MAKE = {
  frag: (p) => { p.ball(0.033, 0, 0, 0, [0.1, 0.12, 0.065], 1, { sy: 1.22, n: 18, k: 12 }); for (const y of [-0.016, 0, 0.016]) p.cyl(0.0338 - Math.abs(y) * 0.12, 0.0022, 0, y, 0, [0.07, 0.085, 0.045], 1, { rx: Math.PI / 2, n: 18 }); p.cyl(0.0125, 0.02, 0, 0.044, 0, STEEL, 0, { rx: Math.PI / 2 }); p.box(0.012, 0.004, 0.028, 0, 0.056, 0.008, STEEL, 0); p.box(0.012, 0.062, 0.003, 0, 0.026, 0.036, STEEL, 0, { rx: -0.12 }); p.box(0.03, 0.008, 0.001, 0, 0.018, -0.031, [0.72, 0.6, 0.12], 1); },
  smoke: (p) => { p.cyl(0.029, 0.118, 0, 0, 0, [0.36, 0.38, 0.36], 1, { rx: Math.PI / 2, n: 18 }); p.cyl(0.0296, 0.018, 0, 0.028, 0, [0.66, 0.66, 0.62], 9, { rx: Math.PI / 2, n: 18 }); p.cyl(0.013, 0.022, 0, 0.069, 0, STEEL, 0, { rx: Math.PI / 2 }); p.box(0.012, 0.004, 0.024, 0, 0.081, 0.008, STEEL, 0); p.box(0.012, 0.085, 0.003, 0, 0.038, 0.034, STEEL, 0, { rx: -0.06 }); },
  charge: (p) => { p.box(0.2, 0.13, 0.055, 0, 0, 0, [0.33, 0.29, 0.18], 4, { b: 0.014 }); p.box(0.03, 0.132, 0.058, 0.055, 0, 0, OD, 8); p.box(0.03, 0.132, 0.058, -0.055, 0, 0, OD, 8); p.box(0.045, 0.04, 0.014, 0, 0.012, 0.032, [0.06, 0.06, 0.06], 1); p.box(0.01, 0.01, 0.004, 0.01, 0.02, 0.04, [0.9, 0.08, 0.05], 7); },
  pin: (p) => { const g = new THREE.TorusGeometry(0.011, 0.0013, 5, 16); p.put(g, STEEL, 0); p.box(0.0024, 0.026, 0.0024, 0, -0.022, 0, STEEL, 0); },
  roll: (p) => { p.cyl(0.024, 0.052, 0, 0, 0, WHITE, 4, { rx: Math.PI / 2, n: 18 }); p.cyl(0.008, 0.0535, 0, 0, 0, [0.3, 0.29, 0.26], 1, { rx: Math.PI / 2 }); },
  strip: (p) => { p.box(0.048, 1, 0.0016, 0, 0.5, 0, WHITE, 4, { b: 0.0005 }); },
  flask: (p) => { p.lathe([[-0.095, 0.03], [-0.09, 0.036], [0.05, 0.036], [0.07, 0.026], [0.078, 0.014], [0.096, 0.014], [0.0965, 0.01]], [0.135, 0.13, 0.085], 1, { n: 20 }); p.cyl(0.0372, 0.055, 0, -0.03, 0, OD, 8, { rx: Math.PI / 2, n: 20 }); },
  cap: (p) => { p.cyl(0.0165, 0.018, 0, 0, 0, [0.05, 0.05, 0.05], 1, { rx: Math.PI / 2, n: 14 }); },
  bar: (p) => { p.box(0.034, 0.085, 0.014, 0, 0.012, 0, [0.24, 0.15, 0.08], 6, { b: 0.004 }); p.box(0.038, 0.055, 0.018, 0, -0.012, 0, [0.35, 0.33, 0.27], 0, { b: 0.004 }); },
  plate: (p) => { p.box(0.25, 0.3, 0.026, 0, 0, 0, [0.19, 0.185, 0.14], 4, { b: 0.012 }); p.box(0.18, 0.05, 0.003, 0, 0.07, 0.0145, [0.1, 0.1, 0.08], 8); p.box(0.13, 0.03, 0.002, 0, -0.06, 0.0145, [0.5, 0.47, 0.36], 1); },
  bag: (p) => { const TAN = [0.46, 0.38, 0.24], DARK = [0.34, 0.28, 0.17], SEAM = [0.28, 0.22, 0.13]; p.box(0.4, 0.14, 0.24, 0, 0, 0, TAN, 4, { b: 0.055 }); p.box(0.34, 0.05, 0.2, 0, 0.055, 0, DARK, 4, { b: 0.028 }); p.box(0.07, 0.055, 0.09, 0.21, 0.01, 0, TAN, 4, { b: 0.02 }); p.box(0.07, 0.055, 0.09, -0.21, 0.01, 0, TAN, 4, { b: 0.02 }); p.box(0.3, 0.007, 0.01, 0, 0.072, 0, SEAM, 8); p.box(0.012, 0.12, 0.2, 0, 0.01, 0, SEAM, 8); },
  basket: (p) => { const FILL = [0.4, 0.36, 0.27], WIRE = [0.42, 0.42, 0.4]; p.box(0.44, 0.34, 0.2, 0, 0.17, 0, FILL, 4, { b: 0.012 }); for (let i = -2; i < 3; i++) p.box(0.006, 0.345, 0.212, i * 0.105, 0.172, 0, WIRE, 0); for (let i = 0; i < 4; i++) p.box(0.45, 0.006, 0.214, 0, 0.012 + i * 0.108, 0, WIRE, 0); for (const s of [-1, 1]) p.box(0.008, 0.34, 0.008, s * 0.22, 0.17, 0.1, WIRE, 0); },
  // Origin in the fist, head REACH up, face NOSE out along +z, claw curling down toward the handle behind.
  hammer: (p) => { const WOOD = [0.42, 0.24, 0.1], GRIP = [0.07, 0.05, 0.035], HEAD = [0.34, 0.35, 0.36], FACE = [0.74, 0.74, 0.72], CLAW = [0.28, 0.28, 0.29], y = REACH; p.cyl(0.013, 0.27, 0, 0.07, 0, WOOD, 6, { rx: Math.PI / 2, n: 10 }); p.cyl(0.016, 0.11, 0, -0.015, 0, GRIP, 1, { rx: Math.PI / 2, n: 10 }); p.box(0.046, 0.05, 0.11, 0, y, 0.022, HEAD, 0, { b: 0.005 }); p.cyl(0.028, 0.022, 0, y, NOSE - 0.011, FACE, 0, { n: 16 }); p.box(0.044, 0.04, 0.03, 0, y + 0.002, -0.04, CLAW, 0, { b: 0.004, rx: -0.12 }); for (const s of [-1, 1]) p.prof([[-0.03, 0.022], [-0.056, 0.018], [-0.078, 0.006], [-0.096, -0.014], [-0.106, -0.036], [-0.1, -0.04], [-0.084, -0.024], [-0.066, -0.016], [-0.03, -0.02]].map(([z, h]) => [z, y + h]), 0.015, CLAW, 0, { b: 0.002, x: s * 0.0135 }); },
  mag: (p) => { p.box(0.024, 0.12, 0.062, 0, 0, 0, [0.07, 0.07, 0.065], 1, { b: 0.004, rx: 0.12 }); p.box(0.026, 0.012, 0.066, 0, -0.06, 0.004, [0.05, 0.05, 0.05], 1, { rx: 0.12 }); },
  pouch: (p) => { p.box(0.1, 0.12, 0.05, 0, 0, 0, OD, 4, { b: 0.018 }); p.box(0.102, 0.04, 0.054, 0, 0.034, 0.001, [0.1, 0.115, 0.07], 4, { b: 0.012 }); p.box(0.02, 0.05, 0.056, 0, 0.01, 0.002, [0.06, 0.06, 0.05], 8); },
  ...CARE.MAKE,
  cash: (p) => { p.box(0.075, 0.15, 0.03, 0, 0, 0, [0.31, 0.37, 0.27], 4); p.box(0.078, 0.028, 0.032, 0, 0, 0, [0.7, 0.66, 0.52], 1); },
};
export const prop = (k) => { const p = new Parts(); MAKE[k](p); return p.build(); };
/** What is lifted from the ground, by kind of loot. */
const LIFT = { ammo: 'mag', med: 'pouch', plate: 'plate', frag: 'frag', smoke: 'smoke', charge: 'charge', food: 'flask', cash: 'cash', bags: 'pouch', wall: 'pouch', pack: 'pouch', w: 'pouch', ...CARE.GIVEN };
/** Where a thing sits in the hand that holds it: off the palm, then its turn. */
const SEAT = { ...CARE.SEAT, frag: [0.034, -0.02, 0, Math.PI / 2, 0, 0], smoke: [0.031, -0.022, 0, Math.PI / 2, 0, 0], roll: [0.048, -0.052, 0.012, Math.PI / 2, 0, 0], flask: [0.037, -0.022, 0, Math.PI / 2, 0, 0], cap: [0.052, -0.062, 0.02, 0, 0, Math.PI / 2], bar: [0.05, -0.066, 0.02, 0, 0, Math.PI], pin: [0.05, -0.072, 0.02, 0, 0, 0], plate: [0.05, -0.1, 0, 0, Math.PI / 2, 0], mag: [0.03, -0.04, 0, Math.PI / 2, 0, 0], pouch: [0.04, -0.05, 0, Math.PI / 2, 0, 0], cash: [0.03, -0.05, 0, Math.PI / 2, 0, 0], charge: [0.05, -0.05, 0, Math.PI / 2, 0, 0], hammer: [...FIST.toArray(), ...new THREE.Euler().setFromQuaternion(HAFT).toArray().slice(0, 3)] };

// ---------------------------------------------------------------- the dressing on the left forearm
const WRAP = { from: 0.215, to: 0.155, wide: 0.05, seg: 40, rows: 7 }; // where along the open arm the winding starts and ends, strip width
const _b3 = new THREE.Matrix4(), _ax = new THREE.Vector3(), _n1 = new THREE.Vector3(), _n2 = new THREE.Vector3(), _c = new THREE.Vector3(), _t = new THREE.Vector3(), _w4 = [0, 0, 0, 1];
/** The left forearm's frame for a pose of that hand, without the mirror: points of the open arm go in with x negated. */
function sleeve(H, q, t, wrist, out) { forearm(H, wrist, q, t, true, out); return out.multiply(_mir); }
const _mir = new THREE.Matrix4().makeScale(-1, 1, 1);

/** Measures the sleeve ring by ring and lays a spiral of dressing over it. */
function fitDressing(H) {
  const P = H.pos, I = H.idx, y0 = WRAP.to - WRAP.wide / 2 - 0.01, y1 = WRAP.from + WRAP.wide / 2 + 0.01, NS = 16, NA = 32, rings = [];
  const tris = []; for (let t = 0; t < I.length; t += 3) { const a = P[I[t] * 3 + 1], b = P[I[t + 1] * 3 + 1], c = P[I[t + 2] * 3 + 1]; if (Math.max(a, b, c) >= y0 && Math.min(a, b, c) <= y1) tris.push(t); }
  for (let s = 0; s < NS; s++) {
    const y = lerp(y0, y1, s / (NS - 1)), E = []; let x0 = 9, x1 = -9, z0 = 9, z1 = -9;
    for (const t of tris) {
      const hit = []; for (let e = 0; e < 3; e++) { const a = I[t + e] * 3, b = I[t + (e + 1) % 3] * 3, da = P[a + 1] - y, db = P[b + 1] - y; if ((da < 0) === (db < 0)) continue; const u = da / (da - db), x = -lerp(P[a], P[b], u), z = lerp(P[a + 2], P[b + 2], u); hit.push(x, z); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      if (hit.length === 4) E.push(hit);
    }
    if (!E.length) return null; const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = new Float32Array(NA);
    for (let k = 0; k < NA; k++) { const a = k / NA * 6.2832, dx = Math.cos(a), dz = Math.sin(a); for (const [ax, az, bx, bz] of E) { const ex = bx - ax, ez = bz - az, den = dx * ez - dz * ex; if (Math.abs(den) < 1e-12) continue; const ox = ax - cx, oz = az - cz, d = (ox * ez - oz * ex) / den, w = (ox * dz - oz * dx) / den; if (d > 0 && w >= -0.001 && w <= 1.001) r[k] = Math.max(r[k], d); } }
    rings.push({ cx, cz, r });
  }
  // Cloth pulled tight bridges hollows and runs straight across its width: a smooth oval per direction, tapering evenly along the arm.
  const A = rings[2], B = rings[NS - 3], ya = lerp(y0, y1, 2 / (NS - 1)), yb = lerp(y0, y1, (NS - 3) / (NS - 1));
  const line = (y, o) => { const u = (y - ya) / (yb - ya); return o.set(lerp(A.cx, B.cx, u), y, lerp(A.cz, B.cz, u)); }, c = new THREE.Vector3(), ym = (y0 + y1) / 2;
  const raw = rings.map((g, s) => { line(lerp(y0, y1, s / (NS - 1)), c); return Array.from(g.r, (r, k) => { const a = k / NA * 6.2832; return r + (g.cx - c.x) * Math.cos(a) + (g.cz - c.z) * Math.sin(a); }); });
  const mean = raw.map((r) => r.reduce((p, q) => p + q, 0) / NA), avg = mean.reduce((p, q) => p + q, 0) / NS; let sxy = 0, sxx = 0; mean.forEach((m, s) => { const d = lerp(y0, y1, s / (NS - 1)) - ym; sxy += d * (m - avg); sxx += d * d; }); const taper = clamp(sxy / sxx, 0, 0.12);
  let shape = Array.from({ length: NA }, (_, k) => { let v = 0; raw.forEach((r, s) => { v = Math.max(v, r[k] - taper * (lerp(y0, y1, s / (NS - 1)) - ym)); }); return v; });
  const peak = shape.slice(); for (let pass = 0; pass < 12; pass++) shape = shape.map((v, k) => Math.max(peak[k] - 0.001, (v * 2 + shape[(k + 1) % NA] + shape[(k + NA - 1) % NA]) / 4));
  const rad = (y, a) => { const g = (((a / 6.2832) % 1) + 1) % 1 * NA, k = (g | 0) % NA; line(y, c); return lerp(shape[k], shape[(k + 1) % NA], g - (g | 0)) + taper * (y - ym); };
  // Which way is up on the sleeve while it is held out to be dressed.
  const K = ACTS.heal.l[2], q = K.q, t = new THREE.Vector3(...K.p), e = new THREE.Vector3(...K.e).sub(t).normalize(); wristTo(e, q.toArray(), true, _w4);
  const F = sleeve(H, q, t, _w4, new THREE.Matrix4()), inv = F.clone().invert(), up = new THREE.Vector3(0, 1, 0).transformDirection(inv), eye = new THREE.Vector3(0, 0, 1).transformDirection(inv);
  const a0 = Math.atan2(up.z, up.x), dir = -Math.sin(a0) * eye.x + Math.cos(a0) * eye.z > 0 ? 1 : -1, ang = (a) => a0 + dir * a;
  const along = (u) => lerp(WRAP.from, WRAP.to, u), thick = (u) => 0.0015 + 0.002 * u * WIND[2];
  const skin = (y, a, off, o) => { const b = ang(a), r = rad(y, b) + off; return line(y, o).set(c.x + Math.cos(b) * r, y, c.z + Math.sin(b) * r); };
  const total = WIND[2] * 6.2832, n = Math.round(WIND[2] * WRAP.seg), R = WRAP.rows, pos = [], nor = [], col = [], idx = [], p = new THREE.Vector3();
  // Across the strip: the trailing edge tucked in, the leading edge standing proud of the turn before.
  const prof = [[0, -0.004, 0.7, 0.7], [0.04, 0, 0.95, 0.3], [0.28, 0.0004, 1, 0], [0.4, 0.0006, 0.6, 0.5], [0.9, 0.0014, 1, -0.1], [0.97, 0.0016, 0.8, -0.8], [1, -0.004, 0.55, -1.2]];
  for (let i = 0; i <= n; i++) {
    const u = i / n, a = u * total, b = ang(a), y = along(u) + Math.sin(a + 0.6) * 0.0025, wob = Math.sin(a * 3 + 1) * 0.0003, tone = 0.9 + 0.1 * Math.sin(a + 1);
    for (let j = 0; j < R; j++) { const [v, h, sh, tilt] = prof[j], yy = y + (0.5 - v) * WRAP.wide; skin(yy, a, thick(u) + h + wob, p); pos.push(p.x, p.y, p.z); _n1.set(Math.cos(b), tilt, Math.sin(b)).normalize(); nor.push(_n1.x, _n1.y, _n1.z); col.push(WHITE[0] * sh * tone, WHITE[1] * sh * tone, WHITE[2] * sh * tone); }
    if (i) for (let j = 0; j < R - 1; j++) { const A1 = (i - 1) * R + j, B1 = i * R + j; if (dir < 0) idx.push(A1, A1 + 1, B1, B1, A1 + 1, B1 + 1); else idx.push(A1, B1, A1 + 1, B1, B1 + 1, A1 + 1); }
  }
  const g = new THREE.BufferGeometry(), cnt = pos.length / 3; g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aMat', new THREE.Float32BufferAttribute(new Float32Array(cnt).fill(4), 1)); g.setAttribute('aBone', new THREE.Float32BufferAttribute(new Float32Array(cnt), 1)); g.setIndex(idx); g.computeBoundingSphere();
  const out = (a, o) => { const b = ang(a); return o.set(Math.cos(b), 0, Math.sin(b)); }, midY = along(0.5);
  const keys = windKeys((u, a, off) => skin(along(u), a, thick(u) + off, new THREE.Vector3()).applyMatrix4(F), (a) => out(a, new THREE.Vector3()).transformDirection(F), (a, off) => skin(midY, a, thick(1) + off, new THREE.Vector3()).applyMatrix4(F));
  const D = { H, g, n, per: (R - 1) * 6, dir, along, thick, rad, line, skin, out, F, keys: track(keys, 'r') };
  D.wear = CARE.wear(D); D.care = CARE.keys((y, a, off) => skin(y, a, off, new THREE.Vector3()).applyMatrix4(F), (a) => out(a, new THREE.Vector3()).transformDirection(F), DRESS.l);
  for (const k in D.care) for (const s of ['r', 'l']) D.care[k][s] = track(D.care[k][s], s);
  return D;
}

export class Acts {
  constructor(parent, mat) { this.parent = parent; this.mat = mat; this.kind = null; this.k = 0; this.fx = 0; this.what = 'frag'; this.lo = 0; this.h = { r: { w: 0, on: 0, s: spot(), was: spot(), o: spot() }, l: { w: 0, on: 0, s: spot(), was: spot(), o: spot() } }; this.m = {}; this.worn = []; }
  mesh(k) { let m = this.m[k]; if (!m) { m = this.m[k] = new THREE.Mesh(prop(k), this.mat); m.frustumCulled = false; m.visible = false; this.parent.add(m); this.grown = true; } return m; }
  /** Everything a match can call for, made ahead so that nothing is built or sent to the card in play. */
  warm() { for (const k in MAKE) this.mesh(k); }
  /** Fits the dressing to the arm that will wear it, and the winding hand's path to that. Returns the new shape. */
  fit(H) {
    if (this.dress?.H === H) return this.dress.g; const D = fitDressing(H); if (!D) return null; if (this.m.band) this.parent.remove(this.m.band); this.dress = D; ACTS.heal.r = D.keys; for (const k in D.care) Object.assign(ACTS[k], D.care[k]); this.worn = []; for (const k in D.wear.G) { if (this.m[k]) this.parent.remove(this.m[k]); const w = this.m[k] = new THREE.Mesh(D.wear.G[k], this.mat); w.frustumCulled = false; w.visible = false; w.matrixAutoUpdate = false; this.parent.add(w); this.worn.push(w.geometry); }
    const m = this.m.band = new THREE.Mesh(D.g, this.mat); m.frustumCulled = false; m.visible = false; m.matrixAutoUpdate = false; this.parent.add(m); this.grown = true; return D.g;
  }
  busy(s) { return this.h[s].w > 0.001; }
  /** True while this act wants the gun out of the way. */
  lowers(kind, k) { const A = ACTS[kind]; return !!A && !A.keep && k < A.up; }
  hide() { for (const k in this.m) this.m[k].visible = false; this.kind = null; this.h.r.w = this.h.l.w = this.h.r.o.w = this.h.l.o.w = 0; }
  /** This frame's act, or none. Hands leave the gun and come back at the same pace whatever cut the act short. gun: where the gun is. */
  step(dt, kind, k, what, gun, sx, sy) {
    const A = kind ? ACTS[kind] : null; if (A && kind !== this.kind) { if (this.h.r.w > 0.01 || this.h.l.w > 0.01) { this.fx = 1; for (const s of ['r', 'l']) { const H = this.h[s]; H.was.t.copy(H.s.t); H.was.q.copy(H.s.q); H.was.e.copy(H.s.e); H.was.a.set(H.s.a); } } this.kind = kind; } if (A) { this.k = k; if (what) this.what = what; }
    this.fx = Math.max(0, this.fx - dt / 0.16); const C = ACTS[this.kind]; this.live = A; _q.copy(gun.quaternion).invert(); let any = false;
    for (const s of ['r', 'l']) {
      const H = this.h[s], on = A && A[s] && k < A.out[s]; H.w = clamp(H.w + (on ? dt / 0.13 : -dt / 0.24), 0, 1); H.on = smooth(0, 1, H.w); H.o.w = H.on; if (H.w <= 0) continue; any = true;
      if (C && C[s]) posed(C[s], this.k, H.s); if (this.fx > 0) { const f = smooth(0, 1, this.fx); H.s.t.lerp(H.was.t, f); H.s.q.slerp(H.was.q, f); H.s.e.lerp(H.was.e, f); for (let j = 0; j < 20; j++) H.s.a[j] = lerp(H.s.a[j], H.was.a[j], f); }
      const o = H.o; o.t.copy(H.s.t); o.t.x += sx; o.t.y += sy; o.e.copy(H.s.e); o.t.sub(gun.position).applyQuaternion(_q); o.e.sub(gun.position).applyQuaternion(_q); o.q.copy(_q).multiply(H.s.q); o.a = H.s.a; o.w = H.on;
    }
    if (!any && !A) { this.kind = null; } return any;
  }
  /** After the arms are placed: put what is held where the hands are. */
  hold(arms, gun, sx, sy) {
    for (const k in this.m) this.m[k].visible = false; const A = ACTS[this.kind]; if (!A) return; const k = this.k, P = A.prop, live = this.live, C = arms;
    const inHand = (name, s) => { const h = C[s].m, m = this.mesh(name), d = SEAT[name], left = s === 'l'; const w = smooth(0.35, 0.75, this.h[s].w); if (w < 0.02) return m; m.visible = true; m.scale.setScalar(w); m.position.set(left ? -d[0] : d[0], d[1], d[2]).applyQuaternion(h.quaternion).add(h.position); m.quaternion.copy(h.quaternion).multiply(_q.setFromEuler(_e.set(d[3], left ? -d[4] : d[4], left ? -d[5] : d[5]))); return m; };
    // rig to gun space
    const free = (name, x, y, z, rx, sc = 1) => { const m = this.mesh(name); m.visible = true; _q.copy(gun.quaternion).invert(); m.position.set(x + sx, y + sy, z).sub(gun.position).applyQuaternion(_q); m.quaternion.copy(_q).multiply(_seat.setFromAxisAngle(_x, rx)); m.scale.set(1, sc, 1); return m; };
    if (P.thing === 'r' && k < P.till && this.h.r.w > 0) inHand(this.what === 'charge' ? 'frag' : this.what, 'r'); if (P.pin && k > P.pin[0] && k < P.pin[1] && this.h.l.w > 0) inHand('pin', 'l'); if (P.thing === 'mid' && k < P.till && this.h.r.w > 0) { const a = this.h.r.s.t, b = this.h.l.s.t; free('charge', (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2 - 0.02, -0.25); }
    if (P.care) { const D = this.dress; CARE.hold(this, this.kind, k, inHand, D ? sleeve(D.H, C.l.m.quaternion, C.l.m.position, C.l.w, _arm) : null, C, gun); return; }
    for (const n of ['roll', 'flask', 'cap', 'bar', 'hammer']) { const q = P[n]; if (q && k >= q[1] && k < q[2] && this.h[q[0]].w > 0) inHand(n, q[0]); }
    if (P.item && k > P.item[1] && this.h.l.w > 0.02) inHand(LIFT[this.what] || 'pouch', 'l');
    if (P.band && k > P.band[0] && this.h.l.w > 0 && this.dress) { // on the forearm itself, laid down turn by turn behind the roll
      const D = this.dress, u = spin(k, P.band[0], P.band[1]), h = C.l, m = this.m.band, seg = Math.max(2, Math.round(u * D.n)); m.visible = true; D.g.setDrawRange(0, seg * D.per); sleeve(D.H, h.m.quaternion, h.m.position, h.w, m.matrix); m.matrixWorldNeedsUpdate = true;
      if (P.strip && k < P.strip[1] && this.m.roll?.visible) {
        // The strip leaves the dressing where a line from the roll grazes it.
        const y = D.along(u), t = this.mesh('strip'); t.visible = true; _b3.copy(m.matrix).invert(); _v.copy(this.m.roll.position).applyMatrix4(_b3); D.line(y, _c);
        const dx = _v.x - _c.x, dz = _v.z - _c.z, d = Math.hypot(dx, dz) || 1e-4, b = Math.atan2(dz, dx), r = D.rad(y, b) + D.thick(u), a = b - D.dir * Math.acos(clamp(r / d, 0, 1)), r2 = D.rad(y, a) + D.thick(u);
        _w.set(_c.x + Math.cos(a) * r2, y, _c.z + Math.sin(a) * r2).applyMatrix4(m.matrix); _ax.set(0, 1, 0).transformDirection(m.matrix);
        _t.copy(this.m.roll.position).sub(_w); const L = _t.length() || 1e-4; _t.divideScalar(L); _n1.crossVectors(_ax, _t); if (_n1.lengthSq() < 1e-6) _n1.set(1, 0, 0); _n1.normalize(); _n2.crossVectors(_t, _n1);
        t.position.copy(_w); t.quaternion.setFromRotationMatrix(_b3.makeBasis(_n2, _t, _n1)); t.scale.set(1, Math.max(L - 0.012, 0.004), 1); } }
    for (const n of ['plate', 'bag', 'basket']) { const q = P[n]; if (!q || k < q[0] || k >= q[1] || !(this.h.r.w > 0) || (!live && k < 0.9 && this.h.r.w < 0.4)) continue; const [i, u] = at(A.p, k), g = (c) => curve(A.p, i, u, gn, c), sink = live ? 0 : (1 - this.h.r.on) * 0.5; free(n, g(0), g(1) - sink, g(2), g(3), n === 'basket' ? Math.max(0.1, g(4)) : 1); }
  }
}
const _seat = new THREE.Quaternion(), _arm = new THREE.Matrix4();
