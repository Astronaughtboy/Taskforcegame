// The sunglasses of the match intro: a real object in the player's view, so the fingers can close round the frame.
import * as THREE from 'three';
import { bend, shapeHand, blankHand, wristTo, lie } from './hands.js';

const GOLD = [0.5, 0.33, 0.09], DARK = [0.022, 0.012, 0.006];
/** Index finger and thumb closed on something as thick as the frame; solved on the hand model. */
export const PINCH = [0, 39, 44, 44, 0, 50, 55, 35, -1, 58, 62, 38, -3, 64, 66, 40, -10, 1, 37, 44];
/** Where the fingers hold: the left temple, just behind the hinge. */
export const GRIP = new THREE.Vector3(-0.136, 0.03, 0.022);

export function makeGlasses(mat) {
  const group = new THREE.Group();
  const add = (geo, color, id) => {
    const g = geo.index ? geo.toNonIndexed() : geo; g.deleteAttribute('uv'); const n = g.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.set(color, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aMat', new THREE.BufferAttribute(new Float32Array(n).fill(id), 1)); g.setAttribute('aBone', new THREE.BufferAttribute(new Float32Array(n), 1));
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; group.add(m);
  };
  const V = (p) => new THREE.Vector3(...p);
  const tube = (pts, r, closed) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(V), closed), closed ? 48 : 16, r, 8, closed), GOLD, 0);
  for (const s of [-1, 1]) {
    const edge = [[0.012, 0.028], [0.06, 0.045], [0.128, 0.038], [0.124, -0.012], [0.09, -0.048], [0.048, -0.048], [0.018, -0.012]].map(([x, y]) => [s * x, y, 0]);
    tube(edge, 0.0045, true);
    const shape = new THREE.Shape(new THREE.CatmullRomCurve3(edge.map(V), true).getPoints(48).map((p) => new THREE.Vector2(p.x, p.y)));
    const front = new THREE.ShapeGeometry(shape), back = front.clone(); // both faces, whichever way the outline winds
    const ix = back.index.array; for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]; const nz = back.attributes.normal.array; for (let i = 2; i < nz.length; i += 3) nz[i] = -nz[i];
    add(front, DARK, 5); add(back, DARK, 5);
    tube([[s * 0.127, 0.032, 0], [s * 0.138, 0.03, 0.015], [s * 0.142, 0.027, 0.07], [s * 0.14, 0.018, 0.12], [s * 0.136, -0.008, 0.138]], 0.0042, false);
  }
  tube([[-0.016, 0.02, 0], [0, 0.033, 0], [0.016, 0.02, 0]], 0.0035, false); tube([[-0.04, 0.043, 0], [0, 0.048, 0], [0.04, 0.043, 0]], 0.003, false);
  return group;
}

const SCALE = 1.1, HOLD = lie([0, -0.75, 0.66], [1, 0.12, -0.1], true), ELBOW = new THREE.Vector3(-0.75, -0.62, 0.22).normalize();
const ease = (k, a, b) => { const t = Math.min(1, Math.max(0, (k - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The point between the thumb and first fingertip of the left hand, in the hand's own space. */
export function pinchPoint(H) {
  const tip = (j) => {
    const at = new THREE.Vector3(...H.joints[j]), p = new THREE.Vector3(), best = new THREE.Vector3(); let far = -1;
    for (let i = 0; i < H.n; i++) { let w = 0; for (let s = i * 4; s < i * 4 + 4; s++) if (H.bi[s] === j) w += H.bw[s]; if (w < 200) continue; const d = p.fromArray(H.pos, i * 3).distanceTo(at); if (d > far) { far = d; best.copy(p); } }
    return best.applyMatrix4(bend(H, PINCH, [0, 0, 0, 1])[j]);
  };
  const a = tip(3), b = tip(14), mid = a.clone().add(b).multiplyScalar(0.5); mid.x = -mid.x; return { mid, gap: a.distanceTo(b) };
}
/** Puts glasses and hand where they are at time k (0 to 1). aspect keeps them in view on narrow screens. */
export function poseGlasses(glasses, k, calm, aspect) {
  const up = calm ? 1 : ease(k, 0, 0.32), on = calm ? 0 : ease(k, 0.62, 0.86), far = 0.24 * Math.max(1, 1.7 / aspect);
  glasses.position.set(0.012 * (1 - on), -0.34 * (1 - up) - 0.012 * (1 - on) + 0.004 * on, -far + (far - 0.07) * on);
  glasses.rotation.set(0.05 * (1 - on), 0, (1 - up) * 0.3); glasses.visible = k < 0.86; glasses.updateMatrix();
}
/** The left hand follows the grip on the frame, then lets go and drops away. */
export function holdGlasses(arms, H, glasses, mid, k) {
  const off = ease(k, 0.7, 0.96), at = GRIP.clone().applyMatrix4(glasses.matrix).sub(mid.clone().multiplyScalar(SCALE).applyQuaternion(HOLD));
  at.x -= off * 0.12; at.y -= off * 0.32; at.z = Math.min(at.z + off * 0.05, -0.1);
  arms.l.m.scale.setScalar(SCALE); arms.put(arms.l, PINCH, HOLD, at, ELBOW);
}
