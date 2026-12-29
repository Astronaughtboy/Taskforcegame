// What the player's hands do besides holding a gun: throwing, dressing a wound, eating, fitting a plate, building cover, treating a
// friend, picking things up, pointing. Each act is a set of poses over its length k = 0 to 1, in the eye's own frame (right, up, back),
// with a curve laid through them. A hand travels from the gun to its first pose and back again at the end, whenever that end comes.
import * as THREE from 'three';
import { clamp, lerp, smooth } from './core.js';
import { Parts, M } from './weapons.js';
import { lie } from './hands.js';

// Holds for things that are not guns: each finger's [spread, knuckle, middle, end], then the thumb's [across, along, base, end].
export const GRIPS = {
  open: [6, 10, 14, 9, 1, 8, 12, 9, -3, 10, 14, 9, -7, 14, 18, 11, -12, 12, 2, 6], flat: [2, 4, 6, 4, 0, 3, 5, 4, -1, 4, 6, 4, -3, 6, 8, 5, -6, 8, 2, 4],
  ball: [5, 42, 44, 28, 1, 44, 48, 30, -3, 47, 50, 32, -8, 50, 52, 34, -18, 22, 14, 22], tube: [3, 48, 56, 34, 0, 52, 60, 36, -1, 54, 62, 38, -4, 56, 64, 38, -22, 24, 18, 28],
  fist: [1, 72, 84, 46, 0, 76, 88, 48, -1, 78, 88, 48, -2, 80, 88, 48, -26, 30, 26, 40], pinch: [0, 46, 32, 16, 0, 52, 36, 16, -1, 64, 60, 36, -3, 68, 66, 40, 8, 26, 16, 22],
  hook: [2, 52, 58, 30, 0, 54, 60, 32, -1, 55, 60, 32, -3, 57, 60, 32, -8, 14, 6, 10], point: [0, 6, 6, 4, 0, 70, 84, 46, -1, 76, 86, 48, -2, 78, 88, 48, -24, 30, 26, 38],
  edge: [3, 26, 22, 12, 0, 27, 23, 12, -2, 28, 24, 13, -5, 30, 26, 14, 6, 24, 6, 8],
};
const ELR = [0.3, -0.56, 0.02], ELL = [-0.3, -0.56, 0.02];
const spin = (k, a, b) => clamp((k - a) / (b - a), 0, 1);

// key: [k, [x, y, z], where the palm looks, where the fingers point, hold, elbow]. up: when the gun starts back; out: when each hand does.
const DRESS = { r: [], l: [[0, [0.02, -0.4, -0.36], [0, -0.35, 1], [1, 0.3, -0.1], 'open', [-0.4, -0.5, -0.12]], [0.13, [0.115, -0.135, -0.43], [0, -0.5, 1], [1, 0.16, -0.08], 'fist', [-0.34, -0.27, -0.33]], [0.5, [0.118, -0.14, -0.43], [0, -0.4, 1], [1, 0.16, -0.08], 'fist', [-0.34, -0.28, -0.33]], [0.93, [0.115, -0.138, -0.43], [0, -0.5, 1], [1, 0.16, -0.08], 'fist', [-0.34, -0.27, -0.33]], [1, [0.1, -0.2, -0.42], [0, -0.4, 1], [1, 0.1, -0.1], 'open', [-0.34, -0.36, -0.3]]] };
const WIND = [0.2, 0.76, 3.25]; // from, to, turns
{ // the roll goes round the forearm: over the top toward the eye, under, and up the far side
  const R = DRESS.r; R.push([0, [0.2, -0.42, -0.34], [-1, 0, 0], [0, 0.4, -1], 'pinch', ELR], [0.12, [0.09, -0.1, -0.36], [-0.5, -0.8, -0.2], [-0.6, 0.1, -0.8], 'pinch', ELR]);
  for (let i = 0; i <= 13; i++) { const u = i / 13, a = u * WIND[2] * 6.2832, s = Math.sin(a), c = Math.cos(a); R.push([lerp(WIND[0], WIND[1], u), [lerp(-0.055, 0.03, u) + 0.02, -0.158 + c * 0.082, -0.418 + s * 0.082], [-0.25, -0.55 - c * 0.4, -s * 0.55], [-0.85, 0.15 + c * 0.15, -0.5], 'pinch', [0.36, -0.5, -0.02]]); }
  R.push([0.84, [0.16, -0.035, -0.37], [-0.6, -0.7, 0.1], [-0.7, 0.2, -0.7], 'pinch', ELR], [0.92, [0.045, -0.092, -0.412], [0, -1, 0], [-0.8, -0.05, -0.6], 'flat', ELR], [1, [0.09, -0.12, -0.38], [0, -1, 0], [-0.7, 0, -0.7], 'open', ELR]);
}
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
  // Set a filled bag down and beat it flat.
  bags: { up: 0.9, out: { r: 0.92, l: 0.92 }, prop: { bag: [0, 1.1] },
    r: [[0, [0.2, -0.44, -0.4], [-0.9, 0.5, 0], [-0.1, 0.1, -1], 'edge', ELR], [0.2, [0.19, -0.2, -0.5], [-0.9, 0.5, 0], [-0.1, 0.1, -1], 'edge', ELR], [0.45, [0.19, -0.27, -0.68], [-0.9, 0.5, 0], [-0.1, -0.1, -1], 'edge', ELR], [0.55, [0.2, -0.275, -0.68], [-0.9, 0.45, 0], [-0.1, -0.1, -1], 'open', ELR], [0.68, [0.11, -0.12, -0.6], [-0.1, -1, 0.1], [-0.3, 0.1, -0.95], 'flat', ELR], [0.77, [0.09, -0.19, -0.63], [-0.1, -1, 0.1], [-0.3, -0.05, -0.95], 'flat', ELR], [0.87, [0.13, -0.13, -0.58], [-0.1, -1, 0.1], [-0.3, 0.1, -0.95], 'open', ELR], [1, [0.16, -0.24, -0.46], [-0.4, -0.9, 0], [-0.2, 0, -1], 'open', ELR]],
    p: [[0, 0, -0.47, -0.43, 0], [0.2, 0, -0.225, -0.54, 0.1], [0.45, 0, -0.295, -0.72, 0], [0.66, 0, -0.3, -0.72, 0], [0.77, 0, -0.312, -0.72, 0], [0.9, 0, -0.33, -0.72, 0], [1, 0, -0.42, -0.72, 0]] },
  // A folded basket set down, then drawn up to its height.
  wall: { up: 0.92, out: { r: 0.94, l: 0.94 }, prop: { basket: [0, 1.1] },
    r: [[0, [0.23, -0.46, -0.44], [-0.9, 0.5, 0], [-0.1, 0.1, -1], 'hook', ELR], [0.18, [0.22, -0.2, -0.54], [-0.9, 0.5, 0], [-0.1, 0.1, -1], 'hook', ELR], [0.36, [0.22, -0.31, -0.72], [-0.9, 0.5, 0], [-0.1, -0.1, -1], 'hook', ELR], [0.46, [0.2, -0.24, -0.68], [-0.2, -0.95, -0.2], [-0.15, -0.2, -0.95], 'hook', ELR], [0.7, [0.21, -0.06, -0.7], [-0.2, -0.95, -0.2], [-0.15, 0.05, -0.95], 'hook', ELR], [0.78, [0.21, -0.04, -0.66], [-0.2, -1, 0], [-0.15, 0.1, -0.95], 'open', ELR], [0.86, [0.2, -0.085, -0.68], [-0.1, -1, 0.1], [-0.2, 0, -0.95], 'flat', ELR], [1, [0.18, -0.2, -0.5], [-0.4, -0.9, 0], [-0.2, 0, -1], 'open', ELR]],
    p: [[0, 0, -0.5, -0.47, 0, 0.16], [0.18, 0, -0.25, -0.58, 0.1, 0.16], [0.36, 0, -0.375, -0.78, 0, 0.16], [0.46, 0, -0.378, -0.78, 0, 0.2], [0.7, 0, -0.378, -0.78, 0, 1], [0.86, 0, -0.378, -0.78, 0, 0.97], [0.93, 0, -0.4, -0.78, 0, 0.97], [1, 0, -0.5, -0.78, 0, 0.97]] },
  // One hand holds the wound, the other winds the dressing on.
  aid: { up: 0.9, out: { r: 0.94, l: 0.94 }, prop: { roll: ['r', 0, 0.8] }, r: [[0, [0.18, -0.42, -0.4], [-1, 0, 0], [0, 0.3, -1], 'pinch', ELR], [0.16, [0.12, -0.13, -0.56], [-0.7, -0.5, -0.4], [-0.4, 0.1, -0.9], 'pinch', ELR], [0.26, [0.02, -0.055, -0.62], [-0.3, -0.9, -0.3], [-0.5, -0.1, -0.85], 'pinch', ELR], [0.34, [-0.1, -0.13, -0.6], [0, -0.9, -0.4], [-0.6, -0.1, -0.8], 'pinch', ELR], [0.42, [0.01, -0.21, -0.57], [-0.5, -0.4, -0.7], [-0.5, 0.1, -0.85], 'pinch', ELR], [0.5, [0.1, -0.13, -0.58], [-0.7, -0.5, -0.4], [-0.4, 0.1, -0.9], 'pinch', ELR], [0.58, [0.02, -0.06, -0.62], [-0.3, -0.9, -0.3], [-0.5, -0.1, -0.85], 'pinch', ELR], [0.66, [-0.09, -0.13, -0.6], [0, -0.9, -0.4], [-0.6, -0.1, -0.8], 'pinch', ELR], [0.76, [0.05, -0.19, -0.57], [-0.4, -0.5, -0.7], [-0.4, 0.2, -0.85], 'pinch', ELR], [0.84, [0.05, -0.115, -0.66], [-0.1, -0.35, -0.95], [-0.35, 0.85, -0.3], 'flat', ELR], [0.93, [0.05, -0.12, -0.67], [-0.1, -0.35, -0.95], [-0.35, 0.85, -0.3], 'flat', ELR], [1, [0.1, -0.2, -0.54], [-0.3, -0.6, -0.6], [-0.3, 0.6, -0.6], 'open', ELR]],
    l: [[0, [-0.18, -0.42, -0.4], [1, 0, 0], [0, 0.3, -1], 'open', ELL], [0.18, [-0.055, -0.145, -0.64], [0.1, -0.4, -0.95], [0.55, 0.75, -0.3], 'flat', ELL], [0.5, [-0.052, -0.15, -0.65], [0.1, -0.4, -0.95], [0.55, 0.75, -0.3], 'flat', ELL], [0.8, [-0.055, -0.145, -0.645], [0.1, -0.4, -0.95], [0.55, 0.75, -0.3], 'flat', ELL], [0.93, [-0.06, -0.15, -0.65], [0.1, -0.4, -0.95], [0.5, 0.78, -0.3], 'flat', ELL], [1, [-0.12, -0.24, -0.52], [0.3, -0.6, -0.6], [0.3, 0.6, -0.6], 'open', ELL]] },
  // These two only borrow the supporting hand: the gun stays up.
  loot: { keep: true, out: { l: 0.86 }, prop: { item: ['l', 0.42, 1.2] },
    l: [[0, [-0.08, -0.22, -0.46], [0.3, -0.9, -0.2], [0.2, 0.1, -1], 'open', ELL], [0.38, [-0.055, -0.2, -0.64], [0.2, -0.85, -0.5], [0.25, -0.35, -0.9], 'open', ELL], [0.48, [-0.06, -0.205, -0.635], [0.3, -0.85, -0.4], [0.25, -0.4, -0.9], 'hook', ELL], [0.68, [-0.085, -0.15, -0.47], [0.85, 0.05, 0.5], [0.35, 0.45, -0.8], 'hook', ELL], [0.86, [-0.2, -0.4, -0.32], [0.7, -0.6, 0], [0.3, -0.1, -0.9], 'hook', [-0.42, -0.5, 0.1]]] },
  sign: { keep: true, out: { l: 0.66 }, prop: {},
    l: [[0, [-0.12, -0.2, -0.4], [0.5, -0.8, 0], [0.1, 0.3, -0.95], 'open', ELL], [0.28, [-0.13, -0.075, -0.45], [0.72, -0.55, -0.4], [0.1, 0.62, -0.78], 'point', [-0.27, -0.42, -0.14]], [0.42, [-0.115, -0.06, -0.54], [0.72, -0.6, -0.35], [0.1, 0.4, -0.9], 'point', [-0.27, -0.4, -0.18]], [0.66, [-0.117, -0.062, -0.525], [0.72, -0.6, -0.35], [0.1, 0.42, -0.9], 'point', [-0.27, -0.4, -0.18]]] },

  // Put on ballistic goggles: both hands reach up, place the glasses on the face, then return.
  // Prop is held by the right hand until ~0.55, then the head model takes over.
  goggles: {
    up: 0.78,
    out: { r: 0.92, l: 0.88 },
    prop: { goggles: ['r', 0.08, 0.58] },
    r: [
      // start near gun
      [0,    [0.18, -0.40, -0.36], [-0.9, 0.1, -0.2], [0.1, 0.5, -0.85], 'open',  ELR],
      // lift toward face
      [0.18, [0.10, -0.12, -0.42], [-0.7, -0.4, -0.5], [0.2, 0.6, -0.7],  'pinch', ELR],
      // bring glasses to eye level
      [0.32, [0.06,  0.02, -0.38], [-0.3, -0.7, -0.6], [0.5, 0.5, -0.7],  'pinch', [0.28, -0.22, -0.18]],
      // press onto face
      [0.48, [0.02,  0.06, -0.32], [0.0,  -0.85, -0.5], [0.6, 0.3, -0.7],  'flat',  [0.22, -0.18, -0.22]],
      // hold / adjust
      [0.58, [0.01,  0.05, -0.33], [0.0,  -0.8,  -0.5], [0.55, 0.35, -0.7], 'flat',  [0.22, -0.18, -0.22]],
      // release and drop
      [0.72, [0.08, -0.08, -0.40], [-0.5, -0.5, -0.6], [0.3, 0.4, -0.85], 'open',  ELR],
      // back to gun
      [1,    [0.16, -0.38, -0.36], [-0.9, 0.0, -0.2],  [0.1, 0.4, -0.9],  'open',  ELR],
    ],
    l: [
      // left hand comes up to help seat the glasses
      [0,    [-0.16, -0.40, -0.36], [0.8, 0.1, -0.3],  [0.3, 0.5, -0.8],  'open',  ELL],
      [0.22, [-0.08, -0.10, -0.44], [0.4, -0.5, -0.7], [0.6, 0.4, -0.6],  'pinch', ELL],
      [0.38, [-0.04,  0.00, -0.36], [0.2, -0.75, -0.6],[0.7, 0.3, -0.6],  'flat',  [-0.26, -0.22, -0.18]],
      [0.52, [-0.03,  0.04, -0.32], [0.1, -0.85, -0.5],[0.65, 0.25, -0.7], 'flat',  [-0.24, -0.18, -0.20]],
      [0.65, [-0.05, -0.02, -0.36], [0.3, -0.6, -0.7], [0.5, 0.4, -0.7],  'open',  ELL],
      [0.85, [-0.14, -0.30, -0.38], [0.7, -0.2, -0.5], [0.3, 0.4, -0.8],  'open',  ELL],
      [1,    [-0.16, -0.40, -0.36], [0.8, 0.0, -0.3],  [0.3, 0.4, -0.85], 'open',  ELL],
    ],
  },
};
// The left hand mirrors the right where an act only gives one side.
const flip = (K) => K.map(([k, p, n, f, g, e]) => [k, [-p[0], p[1], p[2]], [-n[0], n[1], n[2]], [-f[0], f[1], f[2]], g, e && [-e[0], e[1], e[2]]]);
for (const A of Object.values(ACTS)) { if (!A.l) A.l = flip(A.r); for (const s of ['r', 'l']) if (A[s]) A[s] = A[s].map(([k, p, n, f, g, e]) => ({ k, p, q: lie(n, f, s === 'l'), g: GRIPS[g], e: e || (s === 'r' ? ELR : ELL) })); }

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
  band: (p) => { for (let i = 0; i < 5; i++) { const g = new THREE.CylinderGeometry(1 + (i & 1) * 0.03, 1 + ((i + 1) & 1) * 0.03, 0.27, 18, 1, true); g.translate(0, (i - 2) * 0.2, 0); p.put(g, WHITE.map((c) => c * (1 - (i & 1) * 0.08)), 4); } },
  strip: (p) => { p.box(0.042, 1, 0.0016, 0, 0.5, 0, WHITE, 4, { b: 0.0005 }); },
  flask: (p) => { p.lathe([[-0.095, 0.03], [-0.09, 0.036], [0.05, 0.036], [0.07, 0.026], [0.078, 0.014], [0.096, 0.014], [0.0965, 0.01]], [0.135, 0.13, 0.085], 1, { n: 20 }); p.cyl(0.0372, 0.055, 0, -0.03, 0, OD, 8, { rx: Math.PI / 2, n: 20 }); },
  cap: (p) => { p.cyl(0.0165, 0.018, 0, 0, 0, [0.05, 0.05, 0.05], 1, { rx: Math.PI / 2, n: 14 }); },
  bar: (p) => { p.box(0.034, 0.085, 0.014, 0, 0.012, 0, [0.24, 0.15, 0.08], 6, { b: 0.004 }); p.box(0.038, 0.055, 0.018, 0, -0.012, 0, [0.35, 0.33, 0.27], 0, { b: 0.004 }); },
  plate: (p) => { p.box(0.25, 0.3, 0.026, 0, 0, 0, [0.19, 0.185, 0.14], 4, { b: 0.012 }); p.box(0.18, 0.05, 0.003, 0, 0.07, 0.0145, [0.1, 0.1, 0.08], 8); p.box(0.13, 0.03, 0.002, 0, -0.06, 0.0145, [0.5, 0.47, 0.36], 1); },
  bag: (p) => { p.box(0.36, 0.13, 0.2, 0, 0, 0, [0.38, 0.33, 0.22], 4, { b: 0.05 }); p.box(0.05, 0.05, 0.1, 0.19, 0.01, 0, [0.35, 0.3, 0.2], 4, { b: 0.018 }); p.box(0.3, 0.004, 0.006, 0, 0.066, 0, [0.25, 0.21, 0.14], 8); },
  basket: (p) => { p.box(0.44, 0.34, 0.2, 0, 0.17, 0, [0.42, 0.38, 0.29], 4, { b: 0.01 }); for (let i = -2; i < 3; i++) p.box(0.004, 0.345, 0.21, i * 0.105, 0.172, 0, [0.34, 0.34, 0.33], 0); for (let i = 0; i < 4; i++) p.box(0.45, 0.005, 0.212, 0, 0.012 + i * 0.108, 0, [0.34, 0.34, 0.33], 0); },
  mag: (p) => { p.box(0.024, 0.12, 0.062, 0, 0, 0, [0.07, 0.07, 0.065], 1, { b: 0.004, rx: 0.12 }); p.box(0.026, 0.012, 0.066, 0, -0.06, 0.004, [0.05, 0.05, 0.05], 1, { rx: 0.12 }); },
  pouch: (p) => { p.box(0.1, 0.12, 0.05, 0, 0, 0, OD, 4, { b: 0.018 }); p.box(0.102, 0.04, 0.054, 0, 0.034, 0.001, [0.1, 0.115, 0.07], 4, { b: 0.012 }); p.box(0.02, 0.05, 0.056, 0, 0.01, 0.002, [0.06, 0.06, 0.05], 8); },
  cash: (p) => { p.box(0.075, 0.15, 0.03, 0, 0, 0, [0.31, 0.37, 0.27], 4); p.box(0.078, 0.028, 0.032, 0, 0, 0, [0.7, 0.66, 0.52], 1); },

  // Simple held goggles for the put-on animation (matches the improved head model style)
  goggles: (p) => {
    // frame
    p.box(0.14, 0.042, 0.038, 0, 0, 0, [0.04, 0.04, 0.04], 1, { b: 0.01 });
    // left + right lens
    for (const s of [-1, 1]) {
      p.box(0.052, 0.032, 0.01, s * 0.034, 0, -0.016, [0.035, 0.03, 0.022], 9, { b: 0.003 });
    }
    // nose bridge
    p.box(0.024, 0.018, 0.014, 0, -0.01, -0.012, [0.04, 0.04, 0.04], 1, { b: 0.004 });
    // short strap ends
    for (const s of [-1, 1]) {
      p.box(0.01, 0.014, 0.04, s * 0.072, 0, 0.01, [0.05, 0.05, 0.05], 8, { b: 0.003 });
    }
  },
};
export const prop = (k) => { const p = new Parts(); MAKE[k](p); return p.build(); };
/** What is lifted from the ground, by kind of loot. */
const LIFT = { ammo: 'mag', med: 'pouch', plate: 'plate', frag: 'frag', smoke: 'smoke', charge: 'charge', food: 'flask', cash: 'cash', bags: 'pouch', wall: 'pouch', pack: 'pouch', w: 'pouch' };
/** Where a thing sits in the hand that holds it: off the palm, then its turn. */
const SEAT = { frag: [0.034, -0.02, 0, Math.PI / 2, 0, 0], smoke: [0.031, -0.022, 0, Math.PI / 2, 0, 0], roll: [0.048, -0.052, 0.012, Math.PI / 2, 0, 0], flask: [0.037, -0.022, 0, Math.PI / 2, 0, 0], cap: [0.052, -0.062, 0.02, 0, 0, Math.PI / 2], bar: [0.05, -0.066, 0.02, 0, 0, Math.PI / 2],
  // goggles sit across the palm, lenses facing away from the player
  goggles: [0.0, -0.01, 0.02, 0, Math.PI / 2, 0],
};

export class Acts {
  constructor(parent, mat) { this.parent = parent; this.mat = mat; this.kind = null; this.k = 0; this.fx = 0; this.what = 'frag'; this.lo = 0; this.h = { r: { w: 0, on: 0, s: spot(), was: spot(), o: spot() }, l: { w: 0, on: 0, s: spot(), was: spot(), o: spot() } }; this.m = {}; }
  mesh(k) { let m = this.m[k]; if (!m) { m = this.m[k] = new THREE.Mesh(prop(k), this.mat); m.frustumCulled = false; m.visible = false; this.parent.add(m); this.grown = true; } return m; }
  /** Everything a match can call for, made ahead so that nothing is built or sent to the card in play. */
  warm() { for (const k in MAKE) this.mesh(k); }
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
    for (const n of ['roll', 'flask', 'cap', 'bar']) { const q = P[n]; if (q && k >= q[1] && k < q[2] && this.h[q[0]].w > 0) inHand(n, q[0]); }
    if (P.item && k > P.item[1] && this.h.l.w > 0.02) inHand(LIFT[this.what] || 'pouch', 'l');
    if (P.band && k > P.band[0] && this.h.l.w > 0) { // round the forearm, a hand's breadth from the wrist, growing as it is wound
      const u = spin(k, P.band[0], P.band[1]), h = C.l.m, L = this.h.l, m = this.mesh('band'); m.visible = true; _v.copy(L.o.e).sub(h.position).normalize(); m.position.copy(h.position).addScaledVector(_v, 0.215 - u * 0.035); m.quaternion.setFromUnitVectors(_up, _v); const w = 0.0475 + u * 0.004; m.scale.set(w, 0.04 + u * 0.07, w); _w.copy(m.position);
      if (P.strip && k < P.strip[1] && this.m.roll?.visible) { const q = this.m.roll.position, t = this.mesh('strip'); t.visible = true; _v.copy(q).sub(_w); const d = _v.length(); t.position.copy(_w).addScaledVector(_v, 0.046 / d); t.quaternion.setFromUnitVectors(_up, _v.normalize()); t.scale.set(1, Math.max(d - 0.066, 0.004), 1); } }
    for (const n of ['plate', 'bag', 'basket']) { const q = P[n]; if (!q || k < q[0] || k >= q[1] || !(this.h.r.w > 0) || (!live && k < 0.9 && this.h.r.w < 0.4)) continue; const [i, u] = at(A.p, k), g = (c) => curve(A.p, i, u, gn, c), sink = live ? 0 : (1 - this.h.r.on) * 0.5; free(n, g(0), g(1) - sink, g(2), g(3), n === 'basket' ? Math.max(0.1, g(4)) : 1); }
  }
}
const _up = new THREE.Vector3(0, 1, 0), _seat = new THREE.Quaternion();
