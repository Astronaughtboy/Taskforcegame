// Hands on the controls: the steering wheel, a helicopter's stick and lever, the grips of a mounted gun. One set of sums places the
// hands for the driver's own eyes (the arms by the weapon camera) and for everybody looking on (the soldier's arm bones).
import * as THREE from 'three';
import { clamp, damp, lerp, smooth, wrapPi } from './core.js';
import { GRIPS } from './acts.js';

/** Where the controls are, vehicle space. wheel: middle of the rim, r, tilt back from upright. stick, lever: their feet. */
export const CTRL = {
  jeep: { wheel: [-0.42, 1.25, -0.4], r: 0.178, tilt: 0.52 }, car: { wheel: [-0.42, 1.24, -0.54], r: 0.18, tilt: 0.5 },
  heli: { stick: [-0.46, 1.13, -2.32], lever: [-0.74, 1.12, -1.86] },
};
export const TURN = 1.95; // how far the wheel goes round at full lock, radians
const BAR = [3, 56, 66, 38, 0, 58, 68, 40, -1, 60, 70, 40, -3, 62, 70, 40, -20, 20, 26, 34], REACH = 0.07;
// A hand works its own side of the wheel; past the end it lets go and takes hold again further back.
const ZONE = { r: [-0.75, 1.3, 0.42], l: [Math.PI - 1.3, Math.PI + 0.75, Math.PI - 0.42] };
const side = () => ({ q: new THREE.Quaternion(), t: new THREE.Vector3(), a: new Float32Array(20), g: 0, from: 0, to: 0, k: 1, idle: 0 });
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _n = new THREE.Vector3(), _f = new THREE.Vector3(), _c = new THREE.Vector3(), _o = new THREE.Vector3(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), V0 = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
/** Lay a hand round a bar through c: palm looks along n, fingers go along f. */
function grab(h, left, c, n, f, a = BAR, thick = 0.02) {
  f.addScaledVector(n, -f.dot(n)).normalize(); h.t.copy(c).addScaledVector(n, -thick).addScaledVector(f, -0.03); if (left) { _x.copy(n).negate(); _z.crossVectors(n, f); } else { _x.copy(n); _z.crossVectors(f, n); } _y.copy(f).negate(); h.q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)); for (let i = 0; i < 20; i++) h.a[i] = a[i];
}
const mk = () => ({ r: side(), l: side(), who: -1, sx: 0, sz: 0, up: 0, m: new THREE.Matrix4(), m2: new THREE.Matrix4() });

/** The wheel as it is turned now, vehicle space. */
export function wheelAt(v, out) { const C = CTRL[v.kind]; _e.set(-C.tilt, 0, -v.st * TURN, 'XYZ'); return out.compose(_p.fromArray(C.wheel), _q.setFromEuler(_e), ONE); }

/** Work out both hands of whoever sits at the wheel or stick. Once a frame for each vehicle near enough to see. */
export function drive(v, dt) {
  const H = v.hd ||= mk(), C = CTRL[v.kind], a = v.seats[0]; if (!C) return null; const fresh = H.who !== a; H.who = a;
  if (C.wheel) {
    wheelAt(v, H.m); const th = -v.st * TURN, st = Math.sin(C.tilt), ct = Math.cos(C.tilt), still = Math.abs(v.st) < 0.06; _c.fromArray(C.wheel);
    for (const s of ['r', 'l']) {
      const h = H[s], o = H[s === 'r' ? 'l' : 'r'], [lo, hi, rest] = ZONE[s]; if (fresh) { h.g = rest - th; h.k = 1; } let ph = h.g + th, lift = 0;
      if (h.k >= 1) {
        h.idle = still && Math.abs(ph - rest) > 0.22 ? h.idle + dt : 0; let to = null; if (o.k >= 1) { if (ph < lo) to = hi - 0.35; else if (ph > hi) to = lo + 0.35; else if (h.idle > 0.35) to = rest; }
        if (to !== null) { h.k = 0; h.from = clamp(ph, lo, hi); h.to = to; h.idle = 0; } else if (ph < lo || ph > hi) { ph = clamp(ph, lo, hi); h.g = ph - th; } // the rim runs through the fingers until the other hand has hold
      }
      if (h.k < 1) { h.k = Math.min(1, h.k + dt / 0.24); const k = smooth(0, 1, h.k); ph = lerp(h.from, h.to, k); lift = Math.sin(k * Math.PI); if (h.k >= 1) h.g = h.to - th; }
      const cp = Math.cos(ph), sp = Math.sin(ph); _o.set(cp, sp * ct, -sp * st); _n.set(0, st, ct); // out from the hub; toward the driver
      const c = _p.copy(_c).addScaledVector(_o, C.r + lift * 0.012).addScaledVector(_n, lift * 0.045), A = 1.12; _s.copy(_o).multiplyScalar(-Math.cos(A)).addScaledVector(_n, -Math.sin(A)); _f.copy(_n).multiplyScalar(-Math.cos(A)).addScaledVector(_o, Math.sin(A)); grab(h, s === 'l', c, _s, _f); if (lift) for (let i = 0; i < 20; i++) h.a[i] = lerp(h.a[i], GRIPS.open[i], lift * 0.6);
    }
  } else {
    const near = v.net === null, I = v.in, sx = near ? I.steer : clamp(-v.roll * 2.2, -1, 1), sz = near ? I.thr : clamp(-v.pitch * 2.6, -1, 1), up = near ? I.up : clamp(v.vy / 8, -1, 1); H.sx = damp(H.sx, sx, 9, dt); H.sz = damp(H.sz, sz, 9, dt); H.up = damp(H.up, up, 7, dt);
    _e.set(-H.sz * 0.2 - 0.03, 0, -H.sx * 0.2, 'XYZ'); H.m.compose(_p.fromArray(C.stick), _q.setFromEuler(_e), ONE); _p.set(0, 0.515, 0.035).applyMatrix4(H.m); _s.set(-0.97, 0, -0.24).applyQuaternion(_q); _f.set(0.24, -0.12, -0.97).applyQuaternion(_q); grab(H.r, false, _p, _s, _f, BAR, 0.024);
    _e.set(0.62 + H.up * 0.17, 0, 0, 'XYZ'); H.m2.compose(_p.fromArray(C.lever), _q.setFromEuler(_e), ONE); _p.set(0, 0, -0.4).applyMatrix4(H.m2); _s.set(0.8, -0.6, 0).applyQuaternion(_q); _f.set(-0.45, -0.6, -0.66).applyQuaternion(_q); grab(H.l, true, _p, _s, _f, BAR, 0.022);
  }
  return H;
}
/** Both hands on the spade grips of gun i. */
export function man(v, i) {
  const H = v.hg ||= mk(), D = v.K.guns[i], G = v.guns[i]; _e.set(G.pitch, G.yaw, 0, 'YXZ'); H.m.compose(_p.fromArray(D.p), _q.setFromEuler(_e), ONE); H.m.multiply(_m.makeTranslation(0, 0, G.kick * 0.03));
  for (const s of ['r', 'l']) { const k = s === 'r' ? 1 : -1; _p.set(k * 0.075, 0.005, 0.5).applyMatrix4(H.m); _s.set(-k * 0.9, 0.1, -0.42).applyQuaternion(_q); _f.set(k * 0.42, 0, -0.9).applyQuaternion(_q); grab(H[s], s === 'l', _p, _s, _f, BAR, 0.02); }
  return H;
}
/** A hand as the soldier's hand bone takes it: three columns and the wrist, in the soldier's own space. o: the seat's origin, yaw: turned from the hull. */
export function bone(h, o, yaw, out) {
  _q.setFromAxisAngle(_y.set(0, 1, 0), -yaw); _p.copy(h.t).sub(o).applyQuaternion(_q); _q.multiply(h.q); _m.makeRotationFromQuaternion(_q); const e = _m.elements; for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) out[c * 3 + r] = e[c * 4 + r]; out[9] = _p.x + out[3] * 0.0734 - out[6] * 0.00205; out[10] = _p.y + out[4] * 0.0734 - out[7] * 0.00205; out[11] = _p.z + out[5] * 0.0734 - out[8] * 0.00205; return out;
}

/** The rider's own view of all that: the arms and what they hold, drawn by the weapon camera over the world. */
export class Cab {
  constructor(fleet, vm) {
    this.vm = vm; this.on = false; const add = (k, i = 0) => { const m = new THREE.Mesh(fleet.mesh[k].near[i].geometry, vm.mat); m.frustumCulled = false; m.visible = false; vm.gun.add(m); return m; };
    this.m = { helm: add('helm'), stick: add('stick'), lever: add('lever'), hmg: add('hmg') }; this.shield = [0, 1, 2].map((i) => add('shield', i)); this.w = 0; vm.grown = true;
  }
  hide() { if (!this.on) return; this.on = false; for (const k in this.m) this.m[k].visible = false; for (const s of this.shield) s.visible = false; this.vm.key = -1; }
  /** v: the vehicle, H: its hands, gun: number of the gun being worked, or -1. cam: the picture's own camera. */
  show(v, H, gun, cam, a, vr, team) {
    const V = this.vm, M = this.m; if (!this.on) { this.on = true; V.acts.hide(); if (V.E) V.E.g.visible = false; for (const f of V.fit) if (f) f.visible = false; } V.hr.visible = V.sr.visible = V.hl.visible = V.hlp.visible = V.sl.visible = V.flash.visible = false; V.scene.visible = V.gun.visible = true;
    V.cam.aspect = cam.aspect; V.cam.fov = cam.fov; V.cam.updateProjectionMatrix(); V.cam.position.copy(cam.position); V.cam.quaternion.copy(cam.quaternion); v.m.decompose(V.rig.position, V.rig.quaternion, _s); V.gun.position.set(0, 0, 0); V.gun.rotation.set(0, 0, 0);
    const put = (o, m, on) => { o.visible = on; if (on) m.decompose(o.position, o.quaternion, o.scale); }, W = gun < 0 && !!CTRL[v.kind]?.wheel; put(M.helm, H.m, W); put(M.stick, H.m, gun < 0 && !W); put(M.lever, H.m2, gun < 0 && !W); put(M.hmg, H.m, gun >= 0); this.shield.forEach((s, i) => put(s, H.m, gun >= 0 && v.kind === 'jeep' && i === vr));
    if (!V.arms) return; V.arms.show(true, true); const S = v.K.seats[a.vs]; for (const s of ['r', 'l']) { // elbows by the ribs of whoever sits there
      const k = s === 'r' ? 1 : -1, h = H[s]; if (gun < 0) _o.set(S.x + k * 0.3, S.y + 0.42, S.z + (W ? -0.02 : -0.02)); else { const D = v.K.guns[gun], y = v.guns[gun].yaw, c = Math.cos(y), n = Math.sin(y); _o.set(D.p[0] + k * 0.32 * c + 0.72 * n, D.p[1] - 0.36, D.p[2] - k * 0.32 * n + 0.72 * c); } _o.sub(h.t).normalize(); V.arms.put(s === 'r' ? V.arms.r : V.arms.l, h.a, h.q, h.t, _o); }
    V.wear(a.look, team); void V0; void wrapPi;
  }
}
