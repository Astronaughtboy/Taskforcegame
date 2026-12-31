// The title scene: a crewman in the open door of a Kestrel, high over the zone. Everything in it is
// the game's own model, so it costs a handful of draws; two small meshes exist only here.
import * as THREE from 'three';
import { U, gearMat } from './shaders.js';
import { Parts, M, W_IDX } from './weapons.js';
import { packLook } from './kit.js';
import { Actor } from './actors.js';
import { MAP } from './maps.js';

const INK = [0.0055, 0.0055, 0.006], PAD = [0.014, 0.0135, 0.012], WEBB = [0.1, 0.09, 0.06], SHELL = [0.17, 0.18, 0.125], TRIM = [0.05, 0.05, 0.052];
/** Eye and target in the helicopter's own metres (nose is -Z, right side +X), lens, and how far the frame tilts. */
const SHOTS = {
  door: { eye: [5.6, 0.45, -0.7], at: [0.9, 1.68, -0.93], fov: 24, roll: 0.3 },
  wing: { eye: [7.4, 0.2, 8.6], at: [0.6, 2.3, 3.6], fov: 36, roll: 0.2 },
};
const _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), _v = new THREE.Vector3(), _t = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _o = new THREE.Vector3(1, 1, 1);

/** The cabin with its far door shut and its lining in: dark, so the man in the door stands out. */
function cabin() {
  const p = new Parts(); p.box(0.06, 1.48, 2.24, -0.98, 1.7, -0.4, INK, M.GLOVE); p.box(1.84, 1.46, 0.04, 0, 1.7, 0.98, INK, M.GLOVE); p.box(1.84, 1.46, 0.04, 0, 1.7, -1.27, INK, M.GLOVE); p.box(1.86, 0.03, 2.5, 0, 2.4, -0.3, INK, M.GLOVE); p.box(1.9, 0.02, 2.4, 0, 0.995, -0.3, INK, M.POLY);
  for (let i = 0; i < 4; i++) p.box(0.02, 1.3, 0.05, -0.93, 1.7, -1.15 + i * 0.5, PAD, M.WEB, { b: 0.006 }); for (let i = 0; i < 3; i++) p.box(0.02, 0.05, 1.7, -0.92, 1.2 + i * 0.4, -0.4, PAD, M.WEB, { b: 0.006 }); p.box(0.4, 0.34, 0.5, -0.62, 1.18, 0.6, [0.055, 0.062, 0.035], M.POLY, { b: 0.012 });
  p.box(0.035, 0.62, 0.012, 0.8, 1.95, 0.9, WEBB, M.WEB, { b: 0.004, rx: 0.12 }); p.box(0.05, 0.06, 0.02, 0.8, 1.62, 0.86, TRIM, M.STEEL, { b: 0.006 }); return p.build();
}
/** Flight helmet over whatever the head wears: shell, visor down, visor cover, ear cups, boom. */
function helmet() {
  const p = new Parts(); p.ball(0.142, 0, 0.142, 0.018, SHELL, M.POLY, { sx: 0.93, sy: 0.98, sz: 1.05, th: 1.78, n: 26, k: 16 }); p.lathe([[0.02, 0.118], [0.035, 0.129], [0.075, 0.135], [0.12, 0.134]], SHELL, M.POLY, { sx: 0.96, sz: 1.02, z: 0.03, n: 26 });
  p.ball(0.126, 0, 0.128, -0.026, [0.012, 0.013, 0.016], M.LENS, { sx: 0.93, sy: 0.8, sz: 0.98, n: 26, k: 16 }); p.box(0.17, 0.05, 0.05, 0, 0.212, -0.118, SHELL, M.POLY, { b: 0.02, rx: -0.5 }); p.box(0.028, 0.06, 0.04, 0, 0.25, -0.075, TRIM, M.POLY, { b: 0.008, rx: -0.9 }); p.box(0.012, 0.03, 0.11, 0, 0.277, 0.02, TRIM, M.POLY, { b: 0.004 });
  for (const s of [-1, 1]) { p.ball(0.052, s * 0.112, 0.098, 0.022, SHELL, M.POLY, { sx: 0.55, sy: 1.2, n: 16, k: 10 }); p.cyl(0.02, 0.018, s * 0.142, 0.13, -0.02, TRIM, M.STEEL, { ry: Math.PI / 2, n: 12 }); p.box(0.012, 0.09, 0.02, s * 0.098, 0.03, -0.035, WEBB, M.WEB, { b: 0.004, rx: 0.4 }); }
  p.cyl(0.004, 0.1, -0.075, 0.05, -0.08, TRIM, M.POLY, { ry: -0.55, n: 6 }); p.box(0.024, 0.018, 0.016, -0.03, 0.048, -0.122, TRIM, M.GLOVE, { b: 0.006 }); return p.build();
}

export class Stage {
  constructor(game) {
    this.g = game; const mt = gearMat(), mk = (g) => { const m = new THREE.Mesh(g, mt); m.matrixAutoUpdate = false; m.frustumCulled = false; m.visible = false; game.scene.add(m); return m; };
    this.cabin = mk(cabin()); this.helm = mk(helmet()); this.m = new THREE.Matrix4(); this.t = 0; this.rot = 0; this.on = false; this.shots = SHOTS; this.az = 0.2; this.seat = [0.83, 0.5, -0.5];
    const a = this.man = new Actor(4, 0, ''); a.seatK = 4; a.vm = this.m; a.vrel = -Math.PI / 2; a.animSpd = a.phase = a.sprintV = a.stanceV = 0; a.look = packLook([6, 3, 0, 1, 2, 1, 2]); a.weapon = W_IDX.hr17 ?? 0; a.att = 0; a.noBlob = true;
  }
  /** Aim the camera and set the machine for this frame. */
  view(cam, kind, dt, aspect) {
    const g = this.g, s = SHOTS[kind] || SHOTS.door, still = g.s.reduced; this.on = true; if (!still) this.t += dt; const t = this.t; this.rot = (this.rot + dt * 7) % 6.2832;
    const [X, Z] = MAP.cur.stage, y = 62, sun = U.uSunDir.value, yaw = Math.atan2(sun.x, sun.z) - this.az; _e.set(0.012 * Math.sin(t * 0.43), yaw, 0.014 * Math.sin(t * 0.31 + 1)); this.m.compose(_v.set(X, g.terrain.height(X, Z) + y + Math.sin(t * 0.52) * 0.035, Z), _q.setFromEuler(_e), _o);
    const a = this.man; _v.set(...this.seat).applyMatrix4(this.m); a.x = a.rx = _v.x; a.y = a.ry = _v.y; a.z = a.rz = _v.z; a.pitchV = (this.pit ?? 0.1) + Math.sin(t * 0.37) * 0.03; a.headV = (this.hd ?? -0.25) + Math.sin(t * 0.21) * 0.12; a.footV = Math.sin(t * 0.9);
    // The lens is set by the frame's height; a wide window sees more sky, a narrow one steps back.
    const k = Math.max(1, 1.6 / aspect); _v.set(s.eye[0] * k, s.eye[1], s.eye[2] * k).add(_t.set(Math.sin(t * 0.17) * 0.05, Math.sin(t * 0.23) * 0.04, 0)).applyMatrix4(this.m); _t.set(...s.at).applyMatrix4(this.m); cam.up.set(0, 1, 0); cam.position.copy(_v); cam.lookAt(_t); cam.rotateZ(s.roll + Math.sin(t * 0.19) * 0.004); if (cam.fov !== s.fov) cam.fov = s.fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); return a;
  }
  /** Called while the fleet is being drawn. */
  machine() { const F = this.g.fleet; F._put('heli', 'near', 0, this.m); _n.makeRotationY(this.rot); _n.setPosition(0, 3.56, -0.1); F._put('rotor', 'near', 0, _m.multiplyMatrices(this.m, _n)); _n.makeRotationX(this.rot * 2.1); _n.setPosition(0.24, 3.3, 6.88); F._put('tail', 'near', 0, _m.multiplyMatrices(this.m, _n)); _n.makeTranslation(0, 0.62, -2.95); F._put('hmg', 'near', 0, _m.multiplyMatrices(this.m, _n)); this.cabin.matrix.copy(this.m); this.cabin.matrixWorldNeedsUpdate = true; this.g.soldiers.head(this.helm.matrix); this.helm.matrixWorldNeedsUpdate = true; this.cabin.visible = this.helm.visible = true; }
  /** Late, warm light and thin colour. The light is the same over every zone; the sky and haze are the zone's own. */
  grade() { const s = U.uSunCol.value, k = U.uSkyCol.value, f = U.uFogCol.value, n = U.uGndCol.value, l = (c) => c.r * 0.3 + c.g * 0.59 + c.b * 0.11, mix = (c, r, g, b, q) => { const v = l(c); c.setRGB(c.r + (v * r - c.r) * q, c.g + (v * g - c.g) * q, c.b + (v * b - c.b) * q); }; s.setRGB(4.6, 3.75, 2.6); k.setRGB(0.15, 0.175, 0.2); n.setRGB(0.05, 0.045, 0.035); mix(f, 0.92, 1, 1.06, 0.7); f.multiplyScalar(0.62); U.uDamage.value = 0.28; U.uExposure.value *= 0.76; }
  off() { if (!this.on) return; this.on = false; this.cabin.visible = this.helm.visible = false; }
}
