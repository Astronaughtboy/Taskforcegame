// The tablet on your chest. Esc lifts it into view and the pause menu runs on its screen.
// Its own space: x to the right, y up, z out of the screen. Life size, in metres.
import * as THREE from 'three';
import { Parts, M } from './weapons.js';
import { bend, lie } from './hands.js';
import { smooth } from './core.js';

const TAN = [0.19, 0.135, 0.082], TAN2 = [0.135, 0.095, 0.058], BLACK = [0.012, 0.012, 0.013], WHITE = [0.62, 0.62, 0.6], RED = [0.35, 0.025, 0.015], WEB = [0.05, 0.052, 0.03], GLASS = [0.003, 0.006, 0.008];
/** The glass: width, height, middle height and how far proud of the middle plane. */
const SW = 0.21, SH = 0.125, SY = 0.003, SZ = 0.0135;
/** Width to height of the screen, for whoever lays a page on it. */
export const SCREEN_ASPECT = SW / SH;

function build() {
  const p = new Parts(), P = M.PAINT;
  const box = (w, h, l, x, y, z, c, m = P, o = { b: 0.005 }) => p.box(w, h, l, x, y, z, c, m, o);
  // Shell, raised rim and the corner guards.
  box(0.294, 0.182, 0.018, 0, 0, -0.002, TAN, P, { b: 0.008 });
  box(0.236, 0.016, 0.01, 0, SY + SH / 2 + 0.013, 0.01, TAN); box(0.236, 0.018, 0.01, 0, SY - SH / 2 - 0.014, 0.01, TAN);
  box(0.012, SH + 0.012, 0.01, -SW / 2 - 0.007, SY, 0.01, TAN); box(0.012, SH + 0.012, 0.01, SW / 2 + 0.007, SY, 0.01, TAN);
  for (const x of [-1, 1]) for (const y of [-1, 1]) box(0.042, 0.026, 0.024, x * 0.13, y * 0.081, -0.001, TAN2, P, { b: 0.007 });
  box(0.05, 0.012, 0.02, 0, 0.094, 0, TAN2); box(0.022, 0.012, 0.012, 0, 0.103, -0.001, [0.3, 0.27, 0.2]);
  box(SW + 0.003, SH + 0.003, 0.004, 0, SY, SZ - 0.0026, BLACK, M.POLY, { b: 0.001 });
  box(SW, SH, 0.001, 0, SY, SZ - 0.0006, GLASS, M.LENS, { b: 0.0002 });
  // Buttons: four lettered on the right under a stick, four marked on the left.
  const cap = (x, y) => p.cyl(0.0092, 0.008, x, y, 0.01, BLACK, M.POLY, { n: 16 });
  const line = (x, y, x0, y0, x1, y1, c = WHITE) => { const dx = x1 - x0, dy = y1 - y0; box(Math.hypot(dx, dy) * 0.001 + 0.0012, 0.0014, 0.001, x + (x0 + x1) * 0.0005, y + (y0 + y1) * 0.0005, 0.0146, c, M.PAINT, { rz: Math.atan2(dy, dx), b: 0.0002 }); };
  const marks = (x, y, list, c) => { for (const s of list) line(x, y, ...s, c); };
  const R = 0.1315, L = -0.1315;
  p.cyl(0.013, 0.008, R, 0.058, 0.009, TAN2, P, { n: 18 }); p.cyl(0.0085, 0.018, R, 0.058, 0.017, BLACK, M.POLY, { n: 18 });
  const letters = [
    [[-4, -5, 0, 5], [0, 5, 4, -5], [-2.2, -1, 2.2, -1]], // A
    [[-3, -5, -3, 5], [-3, 5, 2, 5], [2, 5, 3, 3], [3, 3, 2, 0], [-3, 0, 2, 0], [2, 0, 3.4, -2.5], [3.4, -2.5, 2, -5], [2, -5, -3, -5]], // B
    [[-3.5, -5, 3.5, 5], [-3.5, 5, 3.5, -5]], // X
    [[-3.5, 5, 0, 0], [3.5, 5, 0, 0], [0, 0, 0, -5]], // Y
  ];
  letters.forEach((s, i) => { const y = 0.028 - i * 0.026; cap(R, y); marks(R, y, s); });
  for (let i = 0; i < 4; i++) cap(L, 0.026 - i * 0.026);
  marks(L, 0.026, [[-4, 1, -2, 4], [-2, 4, 2, 4], [2, 4, 4, 1], [4, 1, 3, -3], [3, -3, 0, -4.5], [0, -4.5, -3, -3], [-3, -3, -4, 1]]);
  marks(L, 0, [[-4.5, -2, 0, 3], [0, 3, 4.5, -2], [-4.5, -2, 4.5, -2]]);
  marks(L, -0.026, [[-4, -4, 2, -4], [2, -4, 2, 2], [2, 2, -4, 2], [-4, 2, -4, -4], [-1, 2, -1, 4.5], [-1, 4.5, 4.5, 4.5], [4.5, 4.5, 4.5, -1], [4.5, -1, 2, -1]]);
  marks(L, -0.052, [[-4, -4, -4, 3], [-4, 3, -1.5, 4], [-5, 0, -1.5, 0], [1, -4, 1, 1], [1, 1, 4, 1], [4, 1, 4, -4]], RED);
  // The back of the lid, which is all there is to see while it is shut: a plate, four screws, two ribs and the tab you pull.
  box(0.21, 0.12, 0.006, 0, 0.004, -0.013, TAN2);
  for (const x of [-1, 1]) for (const y of [-1, 1]) p.cyl(0.0045, 0.003, x * 0.092, 0.004 + y * 0.047, -0.0165, BLACK, M.STEEL, { n: 10 });
  for (const y of [-0.012, 0.012]) box(0.12, 0.007, 0.003, 0, 0.004 + y, -0.0165, TAN, P, { b: 0.0015 });
  box(0.04, 0.022, 0.004, 0, 0.078, -0.014, WEB, M.WEB, { b: 0.0015 });
  const lid = p.build(), m = new Parts(), part = (w, h, l, x, y, z, c, mm = P, o = { b: 0.005 }) => m.box(w, h, l, x, y, z, c, mm, o);
  // The chest mount it hinges on: a bracket, two clips and webbing down to the vest.
  part(0.07, 0.05, 0.014, 0, -0.112, -0.01, TAN2); part(0.13, 0.022, 0.02, 0, -0.103, -0.006, BLACK, M.POLY);
  for (const s of [-1, 1]) {
    part(0.075, 0.03, 0.018, s * 0.102, -0.108, -0.008, BLACK, M.POLY); part(0.032, 0.006, 0.004, s * 0.1, -0.108, 0.002, [0.09, 0.09, 0.095], M.STEEL, { b: 0.0015 });
    part(0.026, 0.13, 0.005, s * 0.082, -0.17, -0.02, WEB, M.WEB, { b: 0.002, rz: s * 0.12 });
  }
  part(0.19, 0.07, 0.01, 0, -0.165, -0.026, WEB, M.WEB);
  return [lid, m.build()];
}

export function makeTablet(mat) {
  const g = new THREE.Group(), [lid, mount] = build().map((geo) => { const o = new THREE.Mesh(geo, mat); o.frustumCulled = false; g.add(o); return o; });
  g.userData.lid = lid; g.userData.mount = mount; g.visible = false; return g;
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _qc = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
/** How far the shut lid stands up from the open one: 1.3 is plumb; a little more leans its top into the chest, so the screen is out of sight. */
const SHUT = 1.7;
/** The hinge along the lid's bottom edge, at the face of the glass. */
const HINGE = new THREE.Vector3(0, -0.095, 0.012);
/** k from 0 to 1. Shut, it stands upright on the chest, screen inward; folded down and away over the hinge; then up in front of the eyes.
    The group is where the open lid would be: the mount never turns, only the lid does. eye: the player's camera, already tipped down. */
export function poseTablet(tab, eye, yaw, k, aspect) {
  const flip = smooth(0.2, 0.68, k), rise = smooth(0.62, 1, k), far = Math.max(1, 1.65 / aspect), lid = tab.userData.lid;
  _a.set(0, -0.52, -0.37).applyEuler(_e.set(0, yaw, 0)).add(eye.position); _qc.setFromEuler(_e.set(-1.3, yaw, 0));
  _b.set(0, 0.006, -0.232 * far).applyQuaternion(eye.quaternion).add(eye.position); _q.copy(eye.quaternion).multiply(_qc.clone().setFromEuler(_e.set(-0.05, 0.015, 0.008)));
  tab.position.lerpVectors(_a, _b, rise); tab.quaternion.copy(_qc).slerp(_q, rise);
  lid.rotation.x = SHUT * (1 - flip); lid.position.copy(HINGE).sub(_a.copy(HINGE).applyEuler(lid.rotation)); tab.updateMatrixWorld(true);
}
const held = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };
/** Where the left hand takes hold: it goes with the lid's corner as that swings, without turning over with it. */
export function gripFrame(tab) {
  held.quaternion.copy(tab.quaternion); held.position.copy(AT).applyMatrix4(tab.userData.lid.matrixWorld).sub(_b.copy(AT).applyQuaternion(tab.quaternion)); return held;
}

const CORNERS = [[-1, 1], [1, 1], [1, -1], [-1, -1]], _c = new THREE.Vector3();
/** The four corners of the glass on the page, clockwise from top left, in the pixels of a w by h picture. */
export function screenCorners(tab, cam, w, h) {
  cam.updateMatrixWorld(true);
  return CORNERS.map(([x, y]) => { _c.set(x * SW / 2, SY + y * SH / 2, SZ).applyMatrix4(tab.userData.lid.matrixWorld).project(cam); return [(_c.x + 1) * w / 2, (1 - _c.y) * h / 2]; });
}

// ---------------------------------------------------------------- the left hand, holding the top left corner
/** Fingers half curled behind the shell, thumb laid over the front. */
const GRIP = [2, 30, 34, 22, 0, 34, 40, 26, -2, 38, 44, 28, -4, 42, 48, 30, -6, 6, 16, 18];
const AT = new THREE.Vector3(-0.118, 0.048, 0.019), HOLD = lie([0.25, 0.05, 1], [1, 0.05, -0.25], true);
/** Where the end of the thumb is on the closed hand, in the hand's own space. */
function thumbTip(H) {
  const B = bend(H, GRIP, [0, 0, 0, 1]), j = 14, at = new THREE.Vector3(...H.joints[j]), p = new THREE.Vector3(), best = at.clone(); let far = -1;
  for (let i = 0; i < H.n; i++) { let w = 0; for (let s = i * 4; s < i * 4 + 4; s++) if (H.bi[s] === j) w += H.bw[s]; if (w < 200) continue; p.fromArray(H.pos, i * 3); const d = p.distanceTo(at); if (d > far) { far = d; best.copy(p); } }
  best.applyMatrix4(B[j]); best.x = -best.x; return best;
}
const _h = new THREE.Vector3(), _d = new THREE.Vector3(), _hq = new THREE.Quaternion(), tips = new WeakMap();
/** The artist's left arm, in the space the tablet is in. */
export function holdTablet(arms, tab, eye, k) {
  let tip = tips.get(arms.H); if (!tip) tips.set(arms.H, tip = thumbTip(arms.H));
  _hq.copy(tab.quaternion).multiply(HOLD); _h.copy(AT).applyQuaternion(tab.quaternion).add(tab.position).sub(_c.copy(tip).applyQuaternion(_hq));
  // On its way up the hand comes in from low on the left.
  const off = 1 - smooth(0.15, 1, k); _h.add(_c.set(-0.12, -0.16, 0).multiplyScalar(off).applyQuaternion(eye.quaternion));
  _d.set(-0.55, -0.8, 0.22).applyQuaternion(eye.quaternion).normalize(); arms.l.m.scale.setScalar(1); arms.put(arms.l, GRIP, _hq, _h, _d, 1.3);
}
const DOWN = new THREE.Vector3(0, -1, 0);
/** The plain built hand, for when the artist's arm has not loaded. */
export function holdTabletPlain(hand, sleeve, tab, eye) {
  hand.position.set(-0.19, 0.035, -0.006).applyQuaternion(tab.quaternion).add(tab.position); hand.quaternion.copy(tab.quaternion).multiply(_qc.setFromEuler(_e.set(0.2, -0.5, -0.5)));
  sleeve.position.copy(hand.position); sleeve.quaternion.setFromUnitVectors(DOWN, _d.set(-0.55, -0.8, 0.22).applyQuaternion(eye.quaternion).normalize());
}

/** The CSS matrix3d that lays a w by h element over the four points. */
export function quadMatrix(w, h, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3, den = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / den, i = (dx1 * sy - sx * dy1) / den;
  return `matrix3d(${[(x1 - x0 + g * x1) / w, (y1 - y0 + g * y1) / w, 0, g / w, (x3 - x0 + i * x3) / h, (y3 - y0 + i * y3) / h, 0, i / h, 0, 0, 1, 0, x0, y0, 0, 1].join(',')})`;
}
