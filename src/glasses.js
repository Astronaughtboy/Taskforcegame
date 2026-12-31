// The sunglasses of the match intro: a real object in the player's view, so the fingers can close round the frame.
// Its own space: x to the right, y up, z toward the wearer. Life size, in metres.
import * as THREE from 'three';
import { bend, lie } from './hands.js';
import { Parts } from './weapons.js';
import { lensMats } from './shaders.js';
import { clamp, lerp, smooth } from './core.js';

const GOLD = [0.95, 0.72, 0.36], HORN = [0.035, 0.02, 0.012], PAD = [0.3, 0.28, 0.25], METAL = 0, PLASTIC = 1;
/** Index finger and thumb closed on something as thick as the frame; solved on the hand model. The other fingers curl loosely. */
const PINCH = [0, 39, 44, 44, 0, 40, 50, 30, -2, 48, 56, 34, -5, 54, 60, 36, -10, 1, 37, 44];
/** The same hand letting go. */
const LOOSE = [3, 22, 26, 18, 1, 30, 38, 24, -2, 38, 44, 28, -5, 44, 50, 30, -4, -4, 14, 18];

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** Outline of the right lens, from the bridge over the brow and round. */
const EDGE = [[0.0095, 0.012], [0.016, 0.0215], [0.03, 0.0245], [0.048, 0.0245], [0.061, 0.0215], [0.0675, 0.013], [0.067, 0.0], [0.061, -0.014], [0.05, -0.024], [0.036, -0.0275], [0.024, -0.0245], [0.0155, -0.015], [0.0105, -0.002]];
const MID = [0.038, 0.0], BOW = 0.11; // middle of a lens, and the radius its glass is curved to
/** The front of the frame wraps a little round the face, and each lens bulges forward. */
const wrap = (x) => 1.6 * x * x;
const bow = (x, y) => { const dx = Math.abs(x) - MID[0], dy = y - MID[1]; return wrap(x) + (dx * dx + dy * dy) / (2 * BOW) - 0.003; };
const HINGE = [0.0705, 0.0125, 0.0125];
/** Where the fingers hold: the left temple, a little behind its hinge. */
const GRIP = V3(-0.0722, 0.0123, 0.042);

function wire(p, pts, r, closed = false, color = GOLD, mat = METAL, n = 0, flat = 1) {
  const c = new THREE.CatmullRomCurve3(pts.map((q) => (q.isVector3 ? q : V3(...q))), closed, 'centripetal'), g = new THREE.TubeGeometry(c, n || (closed ? 72 : 20), r, 8, closed);
  if (flat !== 1) { const P = g.attributes.position, N = g.attributes.normal, seg = n || 20; for (let i = 0; i <= seg; i++) { const o = c.getPointAt(i / seg); for (let j = 0; j <= 8; j++) { const k = i * 9 + j; P.setX(k, o.x + (P.getX(k) - o.x) * flat); _v.set(N.getX(k) / flat, N.getY(k), N.getZ(k)).normalize(); N.setXYZ(k, _v.x, _v.y, _v.z); } } }
  p.put(g, color, mat); return c;
}
const _v = V3(), _w = V3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');

function lensGeo(outlines) {
  const pos = [], nor = [], col = [], idx = [], RINGS = 7;
  for (const [s, E] of outlines) {
    const base = pos.length / 3, n = E.length, put = (x, y, r) => { const dx = Math.abs(x) - MID[0], dy = y - MID[1]; pos.push(x, y, bow(x, y)); _v.set(s * (3.2 * Math.abs(x) + dx / BOW), dy / BOW, -1).normalize(); nor.push(_v.x, _v.y, _v.z); col.push(clamp((Math.abs(x) - 0.009) / 0.059, 0, 1), clamp((y + 0.028) / 0.053, 0, 1), r); };
    put(s * MID[0], MID[1], 0);
    for (let i = 1; i <= RINGS; i++) { const r = i === RINGS ? 1 : (i / (RINGS - 1)) * 0.9; for (const e of E) put(lerp(s * MID[0], e.x, r), lerp(MID[1], e.y, r), r); }
    for (let k = 0; k < n; k++) { const k2 = (k + 1) % n; idx.push(base, base + 1 + k, base + 1 + k2); for (let i = 0; i < RINGS - 1; i++) { const a = base + 1 + i * n, b = a + n; idx.push(a + k, b + k, b + k2, a + k, b + k2, a + k2); } }
  }
  const g = new THREE.BufferGeometry(), c = pos.length / 3; g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aMat', new THREE.Float32BufferAttribute(new Float32Array(c).fill(5), 1)); g.setIndex(idx); g.computeBoundingSphere(); return g;
}

export function makeGlasses() {
  const group = new THREE.Group(), p = new Parts(), outlines = [], temples = [], [tint, sheen, mat] = lensMats();
  const add = (g, m, to = group, order = 9) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; to.add(o); return o; };
  const on = (s, x, y, dz = 0) => V3(s * x, y, bow(x, y) + dz);
  for (const s of [-1, 1]) {
    const flat = new THREE.CatmullRomCurve3(EDGE.map(([x, y]) => V3(x, y, 0)), true, 'centripetal'), E = flat.getSpacedPoints(72).slice(0, 72).map((q) => on(s, q.x, q.y));
    wire(p, E, 0.0012, true); outlines.push([s, E]);
    // End piece and hinge.
    const [hx, hy, hz] = HINGE; wire(p, [on(s, 0.0655, 0.0165), V3(s * 0.0695, 0.0145, hz - 0.002), V3(s * hx, hy, hz)], 0.0013, false, GOLD, METAL, 8);
    wire(p, [on(s, 0.0672, 0.008), V3(s * 0.0698, 0.0105, hz - 0.002), V3(s * hx, hy - 0.001, hz)], 0.001, false, GOLD, METAL, 8);
    p.cyl(0.0017, 0.0055, s * hx, hy, hz, GOLD, METAL, { rx: Math.PI / 2, n: 10 });
    // Nose pad on its little arm.
    wire(p, [on(s, 0.0112, 0.004), V3(s * 0.0125, 0.006, 0.006), V3(s * 0.0118, 0.001, 0.0105), V3(s * 0.0102, -0.003, 0.011)], 0.0006, false, GOLD, METAL, 12);
    { const g = new THREE.SphereGeometry(1, 12, 8); g.scale(0.0011, 0.0068, 0.0038); g.rotateZ(s * 0.28); g.rotateY(s * -0.35); g.translate(s * 0.0098, -0.004, 0.0112); p.put(g, PAD, PLASTIC); }
    // Temple, turning on its hinge.
    const t = new Parts(), T = new THREE.Group(); T.position.set(s * hx, hy, hz);
    wire(t, [[0, 0, 0], [s * 0.0017, -0.0002, 0.03], [s * 0.0022, -0.001, 0.058], [s * 0.002, -0.002, 0.084]], 0.0015, false, GOLD, METAL, 16, 0.5);
    wire(t, [[s * 0.002, -0.0018, 0.08], [s * 0.0018, -0.0026, 0.094], [s * 0.001, -0.0062, 0.106], [s * -0.001, -0.014, 0.115], [s * -0.0026, -0.022, 0.12]], 0.0017, false, HORN, PLASTIC, 16, 0.7);
    t.ball(0.00165, s * -0.0026, -0.022, 0.12, HORN, PLASTIC, { sx: 0.7, n: 8, k: 6 });
    add(t.build(), mat, T); group.add(T); temples.push(T);
  }
  // Double bridge.
  wire(p, [on(-1, 0.0102, 0.011), V3(-0.006, 0.0155, 0.0005), V3(0, 0.0168, 0.001), V3(0.006, 0.0155, 0.0005), on(1, 0.0102, 0.011)], 0.0011);
  wire(p, [on(-1, 0.024, 0.0238), V3(-0.012, 0.0246, 0.0012), V3(0, 0.0248, 0.001), V3(0.012, 0.0246, 0.0012), on(1, 0.024, 0.0238)], 0.00095);
  add(p.build(), mat); const g = lensGeo(outlines); add(g, tint, group, 10); add(g, sheen, group, 11);
  group.userData = { temples, fade: tint.uniforms.uTA.value, solid: mat.uniforms.uTA.value, nod: 0 }; group.visible = false; return group;
}

/** The point between the thumb and first fingertip of the left hand, in the hand's own space. */
export function pinchPoint(H) {
  const B = bend(H, PINCH, [0, 0, 0, 1]), tip = (j) => {
    const at = V3(...H.joints[j]), p = V3(), best = V3(), mid = V3(); let far = -1, n = 0;
    for (let i = 0; i < H.n; i++) { let w = 0; for (let s = i * 4; s < i * 4 + 4; s++) if (H.bi[s] === j) w += H.bw[s]; if (w < 200) continue; p.fromArray(H.pos, i * 3); mid.add(p); n++; const d = p.distanceTo(at); if (d > far) { far = d; best.copy(p); } }
    mid.divideScalar(n || 1); const a = best.lerp(mid, 0.35).applyMatrix4(B[j]); a.x = -a.x; return a;
  };
  const a = tip(3), b = tip(14); return { H, mid: a.clone().add(b).multiplyScalar(0.5), gap: a.distanceTo(b) };
}

// ---------------------------------------------------------------- the motion, k from 0 to 1 over three seconds
/** [k, x, y, z, pitch, yaw, roll]. Up from the chest, a flick that throws the far temple open, a look through the glass, then home to the face. */
const KEYS = [
  [0.0, -0.06, -0.2, -0.21, 0.7, 0.3, 0.45],
  [0.07, -0.035, -0.1, -0.25, 0.5, 0.35, 0.28],
  [0.16, 0.005, -0.03, -0.265, 0.32, 0.4, 0.1],
  [0.21, -0.005, -0.036, -0.255, 0.26, 0.62, 0.18], // wind up
  [0.265, 0.02, -0.016, -0.275, 0.36, -0.05, -0.08], // flick
  [0.33, 0.016, -0.022, -0.265, 0.26, 0.16, 0.02],
  [0.43, 0.012, -0.018, -0.25, 0.14, -0.24, -0.06], // look it over
  [0.53, 0.01, -0.016, -0.24, 0.04, 0.12, 0.03],
  [0.6, 0.01, -0.012, -0.228, 0.08, 0.06, 0.04],
  [0.69, 0.012, 0.004, -0.165, 0.14, 0.12, 0.07], // the held side leads
  [0.77, 0.003, 0.006, -0.125, 0.07, 0.04, 0.025],
  [0.81, 0.001, 0.003, -0.108, 0.03, 0.01, 0.01], // onto the nose
  [0.86, 0, -0.002, -0.088, 0, 0, 0], // pushed home
  [1, 0, -0.002, -0.088, 0, 0, 0],
];
const SIZE = 1.2, GONE = 0.87; // by then the tint of .sg-tint in ui.css has taken over
function along(k, c) {
  let i = 0; while (i < KEYS.length - 2 && k > KEYS[i + 1][0]) i++;
  const A = KEYS[Math.max(i - 1, 0)], B = KEYS[i], C = KEYS[i + 1], D = KEYS[Math.min(i + 2, KEYS.length - 1)], h = C[0] - B[0], u = clamp((k - B[0]) / h, 0, 1), b = B[c + 1], d = C[c + 1];
  const m0 = i > 0 ? (d - A[c + 1]) / (C[0] - A[0]) * h : 0, m1 = i + 2 < KEYS.length ? (D[c + 1] - b) / (D[0] - B[0]) * h : 0, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * b + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * d + (u3 - u2) * m1;
}
/** A temple thrown open: swings out, knocks against its stop and settles. 0 folded, 1 open. */
function swing(k, at) { const t = (k - at) * 3; if (t <= 0) return 0; const T = 0.2; if (t < T) { const u = t / T; return u * u * (1.6 - 0.6 * u); } const r = t - T; return 1 - 0.07 * Math.exp(-r * 9) * Math.abs(Math.sin(r * 22)); }
const STILL = 0.5;

/** Puts the glasses where they are at time k (0 to 1). aspect keeps them in view on narrow screens. */
export function poseGlasses(glasses, k, calm, aspect) {
  const U = glasses.userData, t = calm ? STILL : k, far = Math.max(1, 1.6 / aspect), near = smooth(0.6, 0.8, t), s = t * 3;
  const live = calm ? 0 : 1 - near, sway = (f, o) => Math.sin(s * f + o) * live;
  glasses.position.set(along(t, 0) + sway(5.1, 0) * 0.0015, along(t, 1) + sway(6.3, 1) * 0.0015, along(t, 2) * lerp(far, 1, near));
  glasses.rotation.set(along(t, 3) + sway(4.3, 2) * 0.012, along(t, 4) + sway(3.7, 0.5) * 0.015, along(t, 5) + sway(5.7, 3) * 0.01, 'YXZ');
  // Worn, the frame falls outside what the eyes see: it melts away as the tint over the whole picture takes over from the glass.
  glasses.scale.setScalar(SIZE); U.fade.r = calm ? 1 : 1 - smooth(0.76, GONE, k); U.solid.r = calm ? 1 : 1 - smooth(0.8, GONE, k);
  // The left temple is the one in hand and came out open; the flick throws the right one open.
  U.temples[0].rotation.y = 0; U.temples[1].rotation.y = -(1 - (calm ? 1 : swing(k, 0.235))) * 1.5;
  U.nod = calm ? 0 : -0.012 * smooth(0.05, 0.25, k) * (1 - smooth(0.5, 0.7, k)) - 0.014 * Math.sin(Math.PI * clamp((k - 0.66) / 0.3, 0, 1)) ** 2;
  glasses.visible = calm || k < GONE; glasses.updateMatrix();
}

const ELBOW = V3(-0.3, -0.36, -0.02), ANG = new Float32Array(20), _d = V3(), _h = V3(), NONE = new THREE.Quaternion();
/** How the hand lies on the temple: palm inward, thumb on the wearer's side, reaching up from below. */
const HOLD = lie([0.9, 0.4, 0.1], [0.3, 0.9, -0.3], true);
/** The left hand follows the grip on the frame, then lets go and drops away. */
export function holdGlasses(arms, glasses, P, k, calm) {
  const off = calm ? 0 : smooth(0.8, 0.99, k), open = calm ? 0 : smooth(0.8, 0.87, k);
  // The temple turns a little between the fingers, so the wrist takes only part of each turn.
  _q.slerpQuaternions(NONE, glasses.quaternion, 0.6).multiply(HOLD); _h.copy(GRIP).multiplyScalar(SIZE).applyQuaternion(glasses.quaternion).add(glasses.position);
  _h.sub(_w.copy(P.mid).applyQuaternion(_q));
  if (off > 0) { const e = off * off; _h.x -= 0.05 * smooth(0.8, 0.88, k) + 0.1 * e; _h.y -= 0.5 * off * (0.4 + 0.6 * off); _h.z -= 0.1 * off; _q.premultiply(_q2.setFromEuler(_e.set(0.5 * off, 0, 0.3 * off))); }
  for (let i = 0; i < 20; i++) ANG[i] = lerp(PINCH[i], LOOSE[i], open);
  arms.l.m.scale.setScalar(1); arms.put(arms.l, ANG, _q, _h, _d.copy(ELBOW).sub(_h).normalize());
}
