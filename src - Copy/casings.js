// Spent brass: thrown out of the ejection port, bounces, lies where it lands. One instanced mesh per calibre.
import * as THREE from 'three';
import { Parts, M } from './weapons.js';
import { gearMat, U } from './shaders.js';
import { CAL } from './core.js';

const R = Math.random, PER = 64, LIFE = 120, G = 9.8;
/** Drawn a little over life size, or a pistol case on the ground is a speck. */
const BIG = 1.6;
const BRASS = [0.42, 0.27, 0.08], NICKEL = [0.4, 0.4, 0.38], LACQ = [0.11, 0.12, 0.065], COPPERED = [0.34, 0.15, 0.06], DARK = [0.012, 0.01, 0.008];
/** Case only, mm: radius, length, neck radius (equal to radius for a straight case), metal. */
const CASE = {
  p9: [4.9, 19, 4.9, BRASS], p45: [6, 23, 6, NICKEL], p57: [3.9, 29, 3.2, BRASS], m44: [5.8, 33, 5.8, NICKEL], ae50: [6.9, 33, 6.9, BRASS],
  i556: [4.8, 45, 3.2, BRASS], i545: [5, 39, 3.2, LACQ], r762: [5.6, 39, 4.3, LACQ], s9: [5.6, 39, 4.9, LACQ],
  n308: [6, 51, 4.4, BRASS], r54: [6.6, 54, 4.3, COPPERED], m338: [7.4, 70, 4.8, BRASS], b50: [10.2, 99, 7.1, BRASS],
};
/** Shotgun hulls by load. */
const HULL = { buck: [0.42, 0.03, 0.02], slug: [0.05, 0.22, 0.07], dart: [0.05, 0.1, 0.32] };

function model(cal) {
  const p = new Parts(), k = 0.001 * BIG, cy = (r, l, z, c, o = {}) => p.cyl(r * k, l * k, 0, 0, z * k, c, M.STEEL, { n: 9, ...o });
  if (HULL[cal]) { // brass base, a plastic tube opened out at the mouth
    cy(11.2, 2, 34, BRASS); cy(10.3, 15, 26, BRASS); cy(10, 52, -8, HULL[cal]); cy(8.6, 0.6, -34.2, DARK);
    return { geo: p.build(), r: 10.3 * k, len: 70 * k };
  }
  const [r, len, neck, metal] = CASE[cal] || CASE.i556, h = len / 2;
  cy(r, 1.4, h - 0.7, metal); cy(r * 0.82, 1.6, h - 2.2, metal); // rim and groove
  if (neck < r) { const sh = len * 0.12, nl = len * 0.18, body = len - 3 - sh - nl; cy(r, body, h - 3 - body / 2, metal); for (let i = 0; i < 3; i++) cy(r - (r - neck) * (i + 0.5) / 3, sh / 3, h - 3 - body - sh * (i + 0.5) / 3, metal); cy(neck, nl, -h + nl / 2, metal); }
  else cy(r, len - 3, -1.5, metal);
  cy(neck * 0.82, 0.6, -h - 0.2, DARK);
  return { geo: p.build(), r: r * k, len: len * k };
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _n = new THREE.Vector3();

export class Casings {
  constructor(game) {
    this.g = game; this.sets = {}; this.scan = 0; this.tink = 0;
    const mat = gearMat();
    for (const cal in CAL) {
      const m = model(cal), mesh = new THREE.InstancedMesh(m.geo, mat, PER);
      mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); game.scene.add(mesh);
      this.sets[cal] = { cal, mesh, r: m.r, head: 0, live: 0, list: Array.from({ length: PER }, () => ({ on: false, rest: false, age: 0, bounces: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), axis: new THREE.Vector3(), spin: 0 })) };
    }
  }
  clear() { for (const k in this.sets) { const s = this.sets[k]; for (const c of s.list) c.on = false; s.head = s.live = 0; s.mesh.count = 0; s.mesh.visible = false; } }
  /** One case leaving a gun. pos and vel are THREE.Vector3; yaw: which way the gun points. */
  eject(cal, pos, vel, yaw) {
    const s = this.sets[cal] || this.sets.i556, i = s.head, c = s.list[i]; s.head = (i + 1) % PER;
    c.on = true; c.rest = false; c.age = 0; c.bounces = 0; c.p.copy(pos); c.v.copy(vel);
    c.q.setFromAxisAngle(_up, yaw); c.axis.set(R() - 0.5, R() - 0.5, R() - 0.5).normalize(); c.spin = 14 + R() * 18;
    if (i >= s.mesh.count) s.mesh.count = i + 1; s.mesh.visible = true; this.write(s, i, c);
  }
  write(s, i, c) { const k = c.on ? Math.min(1, (LIFE - c.age) * 0.5) : 0; s.mesh.setMatrixAt(i, _m.compose(c.p, c.q, _s.setScalar(Math.max(k, 0)))); s.mesh.instanceMatrix.needsUpdate = true; }
  floor(c, from) { return this.g.world.ground(c.p.x, c.p.z, 0.01, from, 0.02); }
  /** Down flat on its side, turned however it happened to stop. */
  settle(c, y, r) {
    c.rest = true; c.p.y = y + r; _q.setFromAxisAngle(_up, R() * 6.283); c.q.copy(_q);
    const t = this.g.world.t; if (Math.abs(y - t.height(c.p.x, c.p.z)) < 0.03) { t.normal(c.p.x, c.p.z, _n); c.q.premultiply(_q.setFromUnitVectors(_up, _n)); }
  }
  update(dt) {
    this.tink -= dt; const W = this.g.world; if (!W) return;
    // Other people's revolvers empty their cylinders when they are seen to start reloading.
    for (const a of this.g.actors) if (a && !a.local && a.spent && a.reloading > 0) { for (; a.spent > 0; a.spent--) this.eject(a.spentCal, _v.set(a.rx + Math.cos(a.yaw) * 0.12 - Math.sin(a.yaw) * 0.35, a.ry + (a.stanceV > 1.5 ? 0.3 : a.stanceV > 0.5 ? 0.9 : 1.3), a.rz - Math.sin(a.yaw) * 0.12 - Math.cos(a.yaw) * 0.35), _n.set((R() - 0.5) * 0.5, -0.4 - R() * 0.4, (R() - 0.5) * 0.5), a.yaw); }
    // A few resting cases a frame check that what they lie on is still there.
    const check = (this.scan = (this.scan + 1) % PER);
    for (const k in this.sets) {
      const s = this.sets[k]; if (!s.mesh.count) continue;
      for (let i = 0; i < s.mesh.count; i++) {
        const c = s.list[i]; if (!c.on) continue; c.age += dt;
        if (c.age >= LIFE) { c.on = false; this.write(s, i, c); continue; }
        if (c.rest) {
          if (i === check && this.floor(c, c.p.y) < c.p.y - s.r - 0.05) { c.rest = false; c.v.set(0, 0, 0); c.spin = 4; } else if (c.age > LIFE - 2) this.write(s, i, c);
          continue;
        }
        const from = c.p.y - s.r; c.v.y -= G * dt;
        const sp = c.v.length(), step = sp * dt;
        if (step > 0.004 && c.v.y > -12 && W.ray(c.p.x, c.p.y, c.p.z, c.v.x / sp, c.v.y / sp, c.v.z / sp, step + s.r) && !W.hit.terrain && Math.abs(W.hit.ny) < 0.7) { c.v.x *= -0.3; c.v.z *= -0.3; c.spin *= 0.6; }
        c.p.addScaledVector(c.v, dt); c.q.premultiply(_q.setFromAxisAngle(c.axis, c.spin * dt));
        const y = this.floor(c, from);
        if (c.p.y - s.r <= y) {
          c.p.y = y + s.r;
          if (c.v.y < -0.9 && c.bounces < 3) { c.bounces++; this.clink(s, c); c.v.y *= -0.32; c.v.x *= 0.55; c.v.z *= 0.55; c.spin *= 0.65; c.axis.set(R() - 0.5, R() - 0.5, R() - 0.5).normalize(); }
          else this.settle(c, y, s.r);
        }
        this.write(s, i, c);
      }
    }
  }
  clink(s, c) {
    if (c.bounces > 2 || this.tink > 0) return; const e = U.uEye.value; if (e.distanceToSquared(c.p) > 100) return; this.tink = 0.045;
    const hull = !!HULL[s.cal], big = s.r > 0.009;
    this.g.audio.at(hull ? 'hull' : 'brass', c.p.x, c.p.y, c.p.z, (hull ? 0.55 : big ? 0.6 : 0.4) / c.bounces, 2.5, 12, !hull && big ? 0.72 : 1);
  }
}
