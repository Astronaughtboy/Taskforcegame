// Remote-controlled bombs: an FPV drone (key 7) and an RC car (key 8).
import * as THREE from 'three';
import { clamp, damp } from './core.js';
import { Parts } from './weapons.js';
import { gearMat } from './shaders.js';
import { Nose, Hud } from './hud.js';
import { Wheels } from './wheels.js';

const KIND = {
  drone: { key: 'Digit7', name: 'Drone', item: 'drone', life: 35, speed: 14, blast: 'frag' },
  car: { key: 'Digit8', name: 'RC car', item: 'rccar', life: 45, speed: 10, blast: 'charge' },
};
const _f = new THREE.Vector3();
const RANGE = 200, DARK = [0.05, 0.055, 0.06], OLIVE = [0.12, 0.14, 0.07], RED = [0.5, 0.03, 0.02];

/** An off-road buggy, nose toward -z, wheels resting on the ground. */
function buggy(p) {
  const tyre = [0.018, 0.018, 0.02], black = [0.04, 0.042, 0.045], steel = [0.55, 0.57, 0.6], white = [0.65, 0.66, 0.68], red = [0.55, 0.02, 0.015];
  const box = (w, h, l, x, y, z, c, rx = 0, ry = 0, rz = 0) => { const g = new THREE.BoxGeometry(w, h, l); g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x, y, z); p.put(g, c, 1); };
  /** A round bar from one point to another. */
  const rod = (a, b, rad, c) => { const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), g = new THREE.CylinderGeometry(rad, rad, d.length(), 8); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); g.translate(...A.addScaledVector(d, 0.5).toArray()); p.put(g, c, 1); };
  for (const sx of [-1, 1]) for (const z of [-0.18, 0.18]) {
    const x = sx * 0.2;
    rod([sx * 0.06, 0.085, z * 0.85], [x, 0.1, z], 0.012, black); rod([sx * 0.06, 0.12, z], [x, 0.11, z], 0.007, black); // arms
    const foot = [sx * 0.14, 0.11, z * 1.08], head = [sx * 0.07, 0.22, z * 0.9]; rod(foot, head, 0.008, steel); // shock and its spring
    const d = new THREE.Vector3(...head).sub(new THREE.Vector3(...foot)).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d), A = new THREE.Vector3(...foot), len = A.distanceTo(new THREE.Vector3(...head));
    const coil = new THREE.CatmullRomCurve3(Array.from({ length: 57 }, (_, k) => new THREE.Vector3(Math.cos(k * Math.PI / 4) * 0.017, Math.sin(k * Math.PI / 4) * 0.017, len * (0.1 + 0.8 * k / 56)).applyQuaternion(turn).add(A)));
    p.put(new THREE.TubeGeometry(coil, 112, 0.0032, 5), white, 1);
  }
  box(0.13, 0.035, 0.44, 0, 0.085, 0, black); box(0.11, 0.06, 0.1, 0, 0.11, 0.19, black); box(0.2, 0.025, 0.035, 0, 0.09, -0.245, black); // chassis, gearbox, bumper
  box(0.17, 0.06, 0.27, 0, 0.165, -0.02, red); box(0.15, 0.035, 0.13, 0, 0.165, -0.2, red, -0.22); // shell and nose
  box(0.13, 0.055, 0.12, 0, 0.215, 0.01, black); box(0.11, 0.014, 0.07, 0, 0.248, 0.02, red); box(0.12, 0.052, 0.012, 0, 0.215, -0.057, [0.1, 0.16, 0.22], 0.6); // cab and screen
  for (const sx of [-1, 1]) { box(0.006, 0.026, 0.15, sx * 0.087, 0.172, -0.02, white, 0.22); box(0.007, 0.012, 0.12, sx * 0.088, 0.15, 0.03, black, -0.18); } // flashes
  for (const sx of [-1, 1]) { rod([sx * 0.055, 0.13, 0.19], [sx * 0.07, 0.29, 0.25], 0.008, black); box(0.012, 0.065, 0.1, sx * 0.19, 0.3, 0.265, black); }
  box(0.38, 0.012, 0.085, 0, 0.292, 0.262, black, -0.12); box(0.3, 0.004, 0.012, 0, 0.301, 0.3, red); // wing
  rod([0.045, 0.19, 0.09], [0.045, 0.47, 0.11], 0.0035, black); p.ball(0.008, 0.045, 0.47, 0.11, black, 1); // aerial
}

function model(kind) {
  const p = new Parts();
  if (kind === 'drone') {
    p.box(0.16, 0.06, 0.22, 0, 0, 0, DARK, 1); p.box(0.08, 0.07, 0.13, 0, -0.065, 0, OLIVE, 1);
    for (const x of [-0.19, 0.19]) for (const z of [-0.19, 0.19]) { p.box(Math.abs(x), 0.018, 0.03, x / 2, 0, z, DARK, 1); p.cyl(0.11, 0.006, x, 0.045, z, DARK, 1); }
  } else buggy(p);
  const m = new THREE.Mesh(p.build(), gearMat()); m.visible = false; m.frustumCulled = false; return m;
}

export class Remotes {
  constructor(game) {
    this.g = game; this.on = null; this.mesh = { drone: model('drone'), car: model('car') }; game.scene.add(this.mesh.drone, this.mesh.car); this.inv = null; this.sendT = 0; this.nose = new Nose(game.scene); this.wheels = new Wheels(game.scene, this.mesh.car); this.screen = new Hud();
    this.peers = Array.from({ length: 10 }, () => { const mesh = {}; for (const k in KIND) { const m = mesh[k] = this.mesh[k].clone(); game.scene.add(m); } return { mesh, wheels: new Wheels(game.scene, mesh.car), k: null, p: [0, 0, 0, 0], age: 9 }; });
  }

  /** Runs after the player's own update, on the same input. */
  update(dt) {
    const g = this.g, P = g.player, a = g.me, i = g.input;
    this.stepPeers(dt);
    if (!a || !P.inv) return this.stop();
    if (P.inv !== this.inv) { this.inv = P.inv; this.stop(); } // a new life
    const free = i.on && !g.ui.modal && !P.spawnIntro;
    if (!a.alive || a.downT > 0 || a.veh >= 0 || g.state !== 'play') return this.stop();
    const r = this.on;
    if (!r) {
      if (free) for (const k in KIND) if (i.hit.has(KIND[k].key)) return this.deploy(k);
      return;
    }
    const K = KIND[r.kind], W = g.world;
    let fwd = 0, side = 0, rise = 0, boost = 1;
    if (free) {
      if (i.hit.has(K.key)) { P.inv[K.item]++; return this.stop(); } // recall
      if (r.kind === 'drone' && i.wheel) r.zoom = clamp(r.zoom * (i.wheel < 0 ? 1.25 : 0.8), 1, 4);
      r.yaw -= i.dx * 0.002 / r.zoom; r.pitch = clamp(r.pitch - i.dy * 0.002 / r.zoom, -1.3, 1.0);
      fwd = i.key('fwd') - i.key('back'); side = i.key('right') - i.key('left'); rise = i.key('jump') - i.key('crouch'); boost = i.key('sprint') ? 1.5 : 1;
    }
    r.t += dt;
    if (r.t > K.life || (free && r.t > 0.4 && (i.mbHit[0] || i.pressed('use')))) return this.detonate();
    const s = Math.sin(r.yaw), c = Math.cos(r.yaw), v = K.speed * boost, drone = r.kind === 'drone';
    if (!drone) r.yaw -= side * 2.4 * dt * (fwd < 0 ? -1 : 1);
    const flat = drone ? Math.cos(r.pitch) : 1;
    r.vx = damp(r.vx, -s * fwd * v * flat + (drone ? c * side * v * 0.6 : 0), 4, dt);
    r.vz = damp(r.vz, -c * fwd * v * flat - (drone ? s * side * v * 0.6 : 0), 4, dt);
    r.vy = drone ? damp(r.vy, Math.sin(r.pitch) * fwd * v + rise * 5, 4, dt) : r.vy - 9.8 * dt;
    let dx = r.vx * dt, dy = r.vy * dt, dz = r.vz * dt;
    const d = Math.hypot(dx, drone ? dy : 0, dz);
    if (d > 1e-4 && W.ray(r.x, r.y + (drone ? 0 : 0.2), r.z, dx / d, drone ? dy / d : 0, dz / d, d + 0.25)) {
      if (drone && Math.hypot(r.vx, r.vy, r.vz) > 6) return this.detonate(); // flew into something hard
      if (!drone) r.vx = r.vz = 0; else r.vx = r.vy = r.vz = 0;
      dx = dy = dz = 0;
    }
    r.x += dx; r.y += dy; r.z += dz;
    const floor = W.ground(r.x, r.z, 0.15, r.y + 0.4, 0);
    if (r.y <= floor + (drone ? 0.12 : 0)) {
      if (drone && r.vy < -5) return this.detonate();
      r.y = floor + (drone ? 0.12 : 0); r.vy = 0;
    }
    // Out of radio range: the link holds it at the edge.
    const ox = r.x - a.x, oz = r.z - a.z, far = Math.hypot(ox, oz);
    if (far > RANGE) { r.x = a.x + ox * RANGE / far; r.z = a.z + oz * RANGE / far; r.vx = r.vz = 0; }
    const m = this.mesh[r.kind]; m.position.set(r.x, r.y, r.z); m.rotation.set(0, r.yaw, drone ? -side * 0.2 : 0); m.updateMatrixWorld();
    if (g.net && (this.sendT -= dt) <= 0) { this.sendT = 1 / 15; g.net.all({ e: 'rcs', i: a.id, k: r.kind, p: [r.x, r.y, r.z, r.yaw].map((q) => Math.round(q * 100) / 100) }); }
  }

  /** Where another player's machine is, as their own computer reports it. */
  peer(m) {
    const q = this.peers[m.i]; if (!q) return;
    if (!KIND[m.k] || !Array.isArray(m.p) || m.p.length !== 4 || !m.p.every(Number.isFinite)) { this.drop(q); return; }
    const fresh = q.k !== m.k; if (fresh) { this.drop(q); q.k = m.k; }
    q.p = m.p; q.age = 0;
    if (fresh) { const o = q.mesh[q.k]; o.position.set(m.p[0], m.p[1], m.p[2]); o.visible = true; o.updateMatrixWorld(); }
  }

  drop(q) { if (q.k) q.mesh[q.k].visible = false; q.k = null; }

  stepPeers(dt) {
    for (const q of this.peers) {
      if (!q.k) continue;
      if ((q.age += dt) > 1 || this.g.state !== 'play') { this.drop(q); continue; } // gone quiet
      const o = q.mesh[q.k], s = 1 - Math.exp(-18 * dt);
      o.position.x += (q.p[0] - o.position.x) * s; o.position.y += (q.p[1] - o.position.y) * s; o.position.z += (q.p[2] - o.position.z) * s;
      o.rotation.y = q.p[3]; o.updateMatrixWorld();
    }
  }

  /** The first machine a bullet meets within max metres, if its shooter is allowed to hurt the owner. */
  ray(ox, oy, oz, dx, dy, dz, max, shooter) {
    let hit = null;
    const test = (id, kind, x, y, z) => {
      const owner = this.g.actors[id]; if (!owner || owner === shooter || !this.g.canHurt(shooter, owner)) return;
      const cy = y + (kind === 'car' ? 0.14 : 0), t = (x - ox) * dx + (cy - oy) * dy + (z - oz) * dz;
      if (t < 0 || t > max || Math.hypot(ox + dx * t - x, oy + dy * t - cy, oz + dz * t - z) > 0.32) return;
      max = t; hit = { t, id };
    };
    this.peers.forEach((q, id) => { if (q.k) { const p = q.mesh[q.k].position; test(id, q.k, p.x, p.y, p.z); } });
    const r = this.on; if (r && this.g.me) test(this.g.me.id, r.kind, r.x, r.y, r.z);
    return hit;
  }

  /** A real hit: ours goes up where it is; otherwise tell its owner. */
  damage(hit) {
    if (hit.id === this.g.me?.id) this.shotDown();
    else { this.drop(this.peers[hit.id]); this.g.net?.all({ e: 'rchit', i: hit.id }); }
  }

  shotDown() { if (!this.on) return; this.g.ui.toast(`${KIND[this.on.kind].name} shot down`); this.detonate(); }

  deploy(kind) {
    const g = this.g, a = g.me, K = KIND[kind];
    const inv = g.player.inv; if (!(inv[K.item] > 0)) { g.ui.toast(`No ${K.name} left. Buy one at supply (U)`); return; }
    if (!a.grounded) return;
    const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw), drone = kind === 'drone';
    if (g.world.ray(a.x, a.y + 0.5, a.z, fx, 0, fz, 1.1)) { g.ui.toast('No room to launch here'); return; }
    const x = a.x + fx * 0.9, z = a.z + fz * 0.9;
    inv[K.item]--; g.player.cancel();
    this.on = { kind, x, z, y: drone ? a.y + 1.5 : g.world.ground(x, z, 0.15, a.y + 0.6, 0), yaw: a.yaw, pitch: 0, vx: 0, vy: 0, vz: 0, t: 0, zoom: 1 };
    const m = this.mesh[kind]; m.visible = true; m.position.set(x, this.on.y, z);
    g.ui.toast(`${K.name}: WASD drive, mouse steer${drone ? ', Space/C up and down' : ''}, click to detonate, ${K.key.slice(-1)} to recall`);
  }

  detonate() {
    const g = this.g, r = this.on; if (!r) return;
    const k = KIND[r.kind].blast, y = r.y + 0.15; this.stop();
    if (g.auth) g.explode(r.x, y, r.z, k, g.me.id);
    else g.net.toHost({ e: 'rc', k, p: [r.x, y, r.z].map((v) => Math.round(v * 100) / 100) });
  }

  stop() { this.nose.hide(); this.screen.hide(); if (this.on) { this.mesh[this.on.kind].visible = false; this.on = null; this.g.net?.all({ e: 'rcs', i: this.g.me?.id, k: null }); } }

  /** Puts the camera on the machine being driven. */
  view(cam) {
    const r = this.on; if (!r) return;
    const drone = r.kind === 'drone', up = drone ? 0.1 : 0.46, yaw = r.yaw;
    let back = drone ? 0.05 : 0.95;
    if (!drone) { const W = this.g.world, l = Math.hypot(back, up - 0.15); if (W.ray(r.x, r.y + 0.15, r.z, Math.sin(yaw) * back / l, (up - 0.15) / l, Math.cos(yaw) * back / l, l)) back *= Math.max(0.15, (W.hit.t - 0.1) / l); }
    cam.position.set(r.x + Math.sin(yaw) * back, r.y + up, r.z + Math.cos(yaw) * back);
    cam.rotation.set(drone ? r.pitch : -0.19 + r.pitch * 0.3, yaw, 0, 'YXZ');
    this.mesh[r.kind].visible = !drone; // first person from the drone
    cam.fov = 2 * Math.atan(Math.tan((drone ? 40 : 30) * Math.PI / 180) / r.zoom) * 180 / Math.PI; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    if (drone) this.nose.show(cam, r.zoom, performance.now() * 0.001); else this.nose.hide();
    this.cam = cam; this.g.ui.hud.style.display = 'none';
  }

  /** Called every drawn frame: the overlay is up only while actually driving. */
  hud() {
    const r = this.on, g = this.g, cam = this.cam, t = performance.now(), dt = Math.min(0.1, (t - (this.rolledAt || t)) / 1000); this.rolledAt = t;
    this.wheels.update(dt); for (const q of this.peers) q.wheels.update(dt);
    if (!r || !cam || g.state !== 'play' || g.ui.scr || g.paused && !g.net) return this.screen.hide();
    const now = performance.now(); if (now - (this.drawnAt || 0) < 33) return; this.drawnAt = now;
    _f.set(0, 0, -1).applyQuaternion(cam.quaternion);
    const range = g.world.ray(cam.position.x, cam.position.y, cam.position.z, _f.x, _f.y, _f.z, 500) ? Math.round(g.world.hit.t) : 0;
    const K = KIND[r.kind], far = Math.hypot(r.x - g.me.x, r.z - g.me.z);
    this.screen.draw({
      drone: r.kind === 'drone', name: r.kind === 'drone' ? 'DRONE' : 'RC CAR', key: K.key.slice(-1), x: r.x, z: r.z, zoom: r.zoom, range,
      battery: clamp(1 - r.t / K.life, 0, 1), signal: clamp(1 - 0.75 * far / RANGE, 0, 1),
      heading: ((-r.yaw * 180 / Math.PI) % 360 + 360) % 360,
      speed: Math.hypot(r.vx, r.kind === 'drone' ? r.vy : 0, r.vz), alt: Math.max(0, r.y - g.terrain.height(r.x, r.z)),
    }, g.ui.mapC);
  }
}
