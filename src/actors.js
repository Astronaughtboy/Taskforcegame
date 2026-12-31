// People (players, squad bots, militia) and everything they fire.
import { gait, sideStep } from './soldiers.js';
import * as THREE from 'three';
import { clamp, damp, wrapPi, L, SURF, CAL, TAU } from './core.js';
import { wpn } from './weapons.js';
import { clearCare } from './medic.js';
import { statsFor } from './kit.js';
import { step, power, roundOf, onPlate } from './ballistics.js';
import { BOUND } from './terrain.js';
import { gearMat } from './shaders.js';
import { Parts } from './weapons.js';
import { beginFall, stepFall } from './ragdoll.js';

export const HEIGHT = [1.8, 1.28, 0.62], EYE = [1.64, 1.14, 0.36], RAD = 0.34, STEP = 0.46;
export const MAXHP = 100, MAXARMOR = 60;
const HANDLES = ['kestrel_41', 'mudlark', 'nordhund', 'tallow', 'coldharbor', 'ridgeback7', 'saltpan', 'vesper', 'oldboots', 'quarrel', 'juniper', 'halfmast', 'dustoff', 'marrow', 'tinderbox', 'lowtide', 'brackish', 'crowfeather', 'slate_', 'hinterland', 'fernweh', 'gravelroad', 'sundog', 'moth', 'northlight', 'peatbog', 'latchkey', 'bramble12', 'overcast', 'wick'];

/** What a soldier's hands are doing besides holding the gun, as others see it. The number travels in three spare bits of every pose. */
export const DID = { throw: 1, heal: 2, care: 2, eat: 3, plate: 4, build: 5, aid: 6, loot: 7, sign: 7 }, DID_LEN = [0, 0.8, 2.6, 2.4, 2, 1.4, 1.8, 0.6];
export class Actor {
  constructor(id, team, name) {
    this.id = id; this.team = team; this.name = name; this.human = false; this.seat = -1; this.brain = null; this.local = false;
    this.x = 0; this.y = 0; this.z = 0; this.vx = 0; this.vy = 0; this.vz = 0; this.grounded = true; this.yaw = 0; this.pitch = 0; this.stance = 0; this.sprint = false;
    this.hp = MAXHP; this.armor = 0; this.bleed = 0; this.alive = false; this.respawn = 0; this.weapon = 0; this.shotAt = -9; this.lastHurt = -99; this.lastBy = -1; this.reloading = 0;
    this.kills = 0; this.deaths = 0; this.tks = 0; this.att = 0; this.look = 0; this.caps = 0; this.points = 0; this.regenT = 0; this.spawnGrace = 0; this.cash = 0; this.shock = 0; this.shockT = 0; this.downT = 0; this.downN = 0; this.wndT = 0; this.hits = null; this.main = -1; this.mainT = 0; this.holdT = 0; this.want = null; this.kits = null; this.ail = 0; this.armHurt = 0; this.legHurt = 0; clearCare(this);
    this.rx = this.ry = this.rz = 0; this.ryaw = 0; this.pitchV = 0; this.stanceV = 0; this.phase = 0; this.animSpd = 0; this.animF = 0; this.animS = 0; this.recoil = 0; this.sprintV = 0; this.reloadV = 0; this.deadT = -1; this.fall = this.rag = null; this.sink = 0; this.noGun = false; this.mx = this.my = this.mz = 0; this.muzAt = 0; this.stepAcc = 0; this.net = null; this.hidden = true; this.veh = -1; this.vs = 0; this.seatK = 0; this.vm = null; this.vrel = 0; this.chute = false; this.spawnT = 0;
  }
  eye() { return EYE[this.stance]; }
  /** Begin (or, with nothing, drop) such an act. what: the thing in hand. */
  start(kind, dur, what) { this.did = DID[kind] || 0; this.didT = dur; this.didW = what; }
  spawn(x, y, z, yaw) { this.did = this.didT = this.dk = this.dkT = this.dw = this.swapV = this.steerV = 0; this.didW = null; this.wd = -1; this.flT = 9; this.x = this.rx = x; this.y = this.ry = y; this.z = this.rz = z; this.yaw = this.ryaw = yaw; this.pitch = 0; this.vx = this.vy = this.vz = 0; this.hp = MAXHP; this.armor = 0; this.bleed = 0; this.armHurt = this.legHurt = 0; this.ail = 0; clearCare(this); this.shock = this.downT = this.holdT = 0; this.hits = null; this.alive = true; this.deadT = -1; this.fall = this.rag = null; this.sink = 0; this.stance = 0; this.stanceV = 0; this.hidden = false; this.reloading = 0; this.spawnGrace = 1.5; this.animSpd = 0; this.veh = -1; this.seatK = 0; this.vm = null; this.chute = false; if (this.net) this.net.n = 0; }
}
export function handlePicker(r) { const l = HANDLES.slice(); return () => l.splice(Math.floor(r() * l.length), 1)[0] || 'recruit' + Math.floor(r() * 99); }

const P = { x: 0, y: 0, z: 0 }, Nn = { x: 0, y: 1, z: 0 };
/** Walk a body through the world. Wish is a horizontal velocity. */
export function moveActor(w, a, wx, wz, dt) {
  const h = HEIGHT[a.stance], acc = a.grounded ? 11 : 1.6; a.vx = damp(a.vx, wx, acc, dt); a.vz = damp(a.vz, wz, acc, dt);
  const n = Math.max(1, Math.ceil(Math.hypot(a.vx, a.vz) * dt / 0.16)), sd = dt / n;
  for (let i = 0; i < n; i++) {
    P.x = a.x + a.vx * sd; P.y = a.y; P.z = a.z + a.vz * sd; if (w.resolve(P, RAD, h, STEP)) { const ax = (P.x - a.x) / sd, az = (P.z - a.z) / sd; if (Math.hypot(ax, az) < Math.hypot(a.vx, a.vz)) { a.vx = ax; a.vz = az; } } if (w.fleet) w.fleet.push(P, RAD, a);
    if (a.grounded) { w.t.normal(P.x, P.z, Nn); if (Nn.y < 0.66 && w.t.height(P.x, P.z) > a.y + 0.02 && w.t.height(P.x, P.z) > a.y - 0.05) { P.x = a.x + Nn.x * sd * 1.5; P.z = a.z + Nn.z * sd * 1.5; } }
    a.x = clamp(P.x, -BOUND, BOUND); a.z = clamp(P.z, -BOUND, BOUND);
  }
  const g = w.ground(a.x, a.z, RAD, a.y, a.grounded ? STEP : 0.12); a.groundLayer = w.groundLayer;
  if (a.grounded && a.vy <= 0) { if (g >= a.y - 0.5) { a.y = g; a.vy = 0; } else { a.grounded = false; a.vy = 0; a.fallFrom = a.y; } }
  if (!a.grounded) { a.vy -= 16 * dt; if (a.chute && a.vy < -4.8) a.vy = damp(a.vy, -4.8, 6, dt); if (a.vy > 0) { const c = w.ceiling(a.x, a.z, RAD, a.y); if (a.y + h + a.vy * dt > c) a.vy = 0; } a.y += a.vy * dt; if (a.y > (a.fallFrom || 0)) a.fallFrom = a.y; if (a.y <= g) { a.y = g; a.land = -a.vy; a.fell = a.chute ? 0 : (a.fallFrom || g) - g; if (a.chute) { a.land = 3; a.chute = false; } a.vy = 0; a.grounded = true; } }
}
export { beginFall };
/** A dead body falls as loose joints (see ragdoll.js), lies a while, then sinks away. */
function stepDead(a, dt, w) {
  if (a.deadT < 0) a.deadT = 0; a.deadT += dt; a.recoil = 0; stepFall(a, dt, w);
  if (a.deadT > 36) { a.sink = (a.deadT - 36) * 0.3; if (a.sink > 0.7) a.hidden = true; }
}
/** Drawn state follows the simulated state. */
export function animate(a, dt, w) {
  if (a.hidden) return;
  if (!a.alive) { stepDead(a, dt, w); return; }
  const px = a.rx, pz = a.rz; if (a.net && !a.local) { /* placed by the interpolator */ } else { a.rx = a.x; a.rz = a.z; a.ry = Math.abs(a.y - a.ry) > 1 ? a.y : damp(a.ry, a.y, 18, dt); }
  const vx = (a.net && !a.local) ? a.vx : (dt > 0 ? (a.rx - px) / dt : 0), vz = (a.net && !a.local) ? a.vz : (dt > 0 ? (a.rz - pz) / dt : 0), sp = Math.min(Math.hypot(vx, vz), 7); a.animSpd = damp(a.animSpd, sp, 12, dt);
  a.ryaw += wrapPi(a.yaw - a.ryaw) * (1 - Math.exp(-14 * dt)); a.pitchV = damp(a.pitchV, a.pitch, 14, dt); a.stanceV = damp(a.stanceV, a.stance, 9, dt);
  if (sp > 0.2) { const c = Math.cos(a.ryaw), s = Math.sin(a.ryaw), f = (-vx * s - vz * c) / sp, r = (vx * c - vz * s) / sp; a.animF = damp(a.animF, f, 10, dt); a.animS = damp(a.animS, r, 10, dt); }
  a.phase += a.animSpd * dt * (a.stance === 2 ? 3.4 : TAU / (gait(a.animSpd).D * sideStep(a.animS))); a.reloadT = a.reloading > 0 ? (a.reloadT || 0) + dt : a.reloadV > 0.02 ? a.reloadT : 0; a.recoil = damp(a.recoil, 0, wpn(a.weapon)?.melee ? 7 : 16, dt); a.sprintV = damp(a.sprintV, a.sprint && sp > 3.4 ? 1 : 0, 9, dt); a.reloadV = damp(a.reloadV, a.reloading > 0 ? 1 : 0, 9, dt); if (a.spawnGrace > 0) a.spawnGrace -= dt;
  // The act at hand: eased in and out, one at a time, so that a pose never jumps.
  if (a.did && (a.didT -= dt) <= 0) a.did = 0; if (a.did && (a.dk === a.did || a.dw < 0.12)) { if (a.dk !== a.did || a.dw < 0.01) { a.dk = a.did; a.dkT = 0; } a.dw = damp(a.dw, 1, 13, dt); } else a.dw = a.dw < 0.004 ? 0 : damp(a.dw, 0, 10, dt); a.dkT += dt;
  // Another gun comes up only after the last one has gone down.
  if (a.wd < 0) a.wd = a.weapon; if (a.wd !== a.weapon) { a.swapV = Math.min(1, a.swapV + dt / 0.16); if (a.swapV >= 1) a.wd = a.weapon; } else if (a.swapV > 0) a.swapV = Math.max(0, a.swapV - dt / 0.22); a.flT += dt;
}

// ---- hit volumes: head, torso, arms and legs. Returns distance along the ray or -1; zone in hz. 0 legs, 1 torso, 2 head, 3 arms.
export const hz = { zone: 0 };
function capsule(ox, oy, oz, dx, dy, dz, ax, ay, az, bx, by, bz, r, max) {
  const ux = bx - ax, uy = by - ay, uz = bz - az, wx = ox - ax, wy = oy - ay, wz = oz - az, b = dx * ux + dy * uy + dz * uz, c = ux * ux + uy * uy + uz * uz, d = dx * wx + dy * wy + dz * wz, e = ux * wx + uy * wy + uz * wz, D = c - b * b;
  let t = D < 1e-6 ? e / c : (e - b * d) / D; t = clamp(t, 0, 1); let s = b * t - d; if (s < 0 || s > max) { s = clamp(s, 0, max); t = clamp((b * s + e) / c, 0, 1); }
  const x = wx + dx * s - ux * t, y = wy + dy * s - uy * t, z = wz + dz * s - uz * t, q = x * x + y * y + z * z; return q <= r * r ? Math.max(s - Math.sqrt(r * r - q), 0) : -1;
}
export function hitActor(a, ox, oy, oz, dx, dy, dz, max) {
  const X = a.rx - ox, Y = a.ry + 0.9 - oy, Z = a.rz - oz, k = X * dx + Y * dy + Z * dz; if (k < -2 || k > max + 2 || X * X + Y * Y + Z * Z - k * k > 3.2) return -1;
  const fx = -Math.sin(a.ryaw), fz = -Math.cos(a.ryaw), st = a.stanceV; let hy, hf, t0y, t0f, t1y, t1f, l1y, l1f;
  if (st > 1.5) { hy = 0.36; hf = 0.62; t0y = 0.24; t0f = 0.38; t1y = 0.2; t1f = -0.28; l1y = 0.13; l1f = -1.15; } else { const c = clamp(st, 0, 1); hy = 1.63 - 0.4 * c; hf = 0.06 + 0.12 * c; t0y = 1.4 - 0.37 * c; t0f = 0.04 + 0.08 * c; t1y = 0.96 - 0.36 * c; t1f = -0.1 * c; l1y = 0.12; l1f = 0; }
  const bx = a.rx, by = a.ry, bzz = a.rz, rx = Math.cos(a.ryaw), rz = -Math.sin(a.ryaw); let best = -1; const A = (s, z) => { if (s >= 0 && (best < 0 || s < best)) { best = s; hz.zone = z; } };
  A(capsule(ox, oy, oz, dx, dy, dz, bx + fx * hf, by + hy - 0.05, bzz + fz * hf, bx + fx * hf, by + hy + 0.05, bzz + fz * hf, 0.125, max), 2);
  A(capsule(ox, oy, oz, dx, dy, dz, bx + fx * t0f, by + t0y, bzz + fz * t0f, bx + fx * t1f, by + t1y, bzz + fz * t1f, 0.235, max), 1);
  const shY = st > 1.5 ? 0.32 : 1.38 - 0.34 * clamp(st, 0, 1), hdY = st > 1.5 ? 0.26 : 1.1 - 0.28 * clamp(st, 0, 1);
  for (const s of [-1, 1]) A(capsule(ox, oy, oz, dx, dy, dz, bx + rx * 0.26 * s, by + shY, bzz + rz * 0.26 * s, bx + rx * 0.2 * s + fx * 0.28, by + hdY, bzz + rz * 0.2 * s + fz * 0.28, 0.09, max), 3);
  A(capsule(ox, oy, oz, dx, dy, dz, bx + fx * t1f, by + t1y - 0.1, bzz + fz * t1f, bx + fx * l1f, by + l1y, bzz + fz * l1f, 0.17, max), 0); return best;
}
export const ZONE_MUL = [0.72, 1, 4, 0.8];

/** Things that fly straight and go off where they hit, with how hard they drop. */
const SHOT = { rocket: 1.2, shell: 4.5, hydra: 1.5 };
const BN = 320, BS = 16; // x y z dx dy dz v - owner weapon dist flags(1 cosmetic, 2 local, 4 a faint streak, 8 a tracer round) life pen v0
const _s = [0, 0, 0], _m = [0, 0, 0];
export class Combat {
  constructor(game) {
    this.g = game; this.b = new Float32Array(BN * BS); this.of = new Array(BN).fill(null); /* the gun as it was set up when each round left it */ this.bh = 0; this.nades = []; this.pool = [];
    const mk = (fn) => { const p = new Parts(); fn(p); return p.build(); }, gm = gearMat();
    this.geos = { frag: mk((p) => { p.ball(0.034, 0, 0, 0, [0.09, 0.11, 0.06], 1, { sy: 1.2 }); p.cyl(0.012, 0.03, 0, 0.045, 0, [0.3, 0.3, 0.3], 0, { rx: Math.PI / 2 }); }), smoke: mk((p) => p.cyl(0.03, 0.12, 0, 0, 0, [0.35, 0.36, 0.36], 1, { rx: Math.PI / 2 })), rocket: mk((p) => { p.cyl(0.045, 0.26, 0, 0, 0, [0.17, 0.2, 0.1], 1); p.cyl(0.045, 0.14, 0, 0, -0.2, [0.17, 0.2, 0.1], 1, { r2: 0.008 }); }), shell: mk((p) => { p.cyl(0.05, 0.3, 0, 0, 0, [0.3, 0.28, 0.2], 0); p.cyl(0.05, 0.2, 0, 0, -0.25, [0.3, 0.28, 0.2], 0, { r2: 0.01 }); }), hydra: mk((p) => { p.cyl(0.035, 0.5, 0, 0, 0, [0.3, 0.31, 0.3], 1); p.cyl(0.035, 0.12, 0, 0, -0.31, [0.3, 0.3, 0.1], 1, { r2: 0.008 }); }), charge: mk((p) => { p.box(0.2, 0.06, 0.14, 0, 0.03, 0, [0.33, 0.29, 0.18], 1, { b: 0.01 }); p.box(0.05, 0.03, 0.05, 0, 0.07, 0, [0.9, 0.08, 0.05], 7); }) };
    this.meshes = {}; for (const k in this.geos) this.meshes[k] = Array.from({ length: 8 }, () => { const m = new THREE.Mesh(this.geos[k], gm); m.visible = false; game.scene.add(m); return m; });
  }
  bullet(ox, oy, oz, dx, dy, dz, owner, wi, cosmetic, local, tracer, w = wpn(wi)) { const i = this.bh * BS, b = this.b, v0 = w.v; this.of[this.bh] = w; this.bh = (this.bh + 1) % BN; b[i] = ox; b[i + 1] = oy; b[i + 2] = oz; b[i + 3] = dx; b[i + 4] = dy; b[i + 5] = dz; b[i + 6] = b[i + 14] = v0; b[i + 7] = 0; b[i + 8] = owner; b[i + 9] = wi; b[i + 10] = 0; b[i + 11] = (cosmetic ? 1 : 0) | (local ? 2 : 0) | tracer; b[i + 12] = 4; b[i + 13] = 1; }
  /** One trigger pull. Direction already includes spread seeds, so every machine draws the same shot. */
  fire(a, wi, ox, oy, oz, dx, dy, dz, spread, seed, cosmetic) {
    const w = wi < 100 && a.weapon === wi ? statsFor(wi, a.att) : wpn(wi); a.sh = w; a.shotAt = this.g.time; a.recoil = 1; if (w.melee) return; if (w.rocket) { this.throwNade(w.proj || 'rocket', a.id, ox, oy, oz, dx * w.v, dy * w.v, dz * w.v, cosmetic); return; }
    const n = w.pellets || 1, belt = w.cls === 'lmg' || w.heat, lit = w.trace || (belt && (a.belt = (a.belt || 0) + 1) % 4 === 0) ? 8 : 0; let s = seed >>> 0; const rnd = () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; };
    const l = Math.hypot(dx, dz) || 1, rx = -dz / l, rz = dx / l, ux = -rz * dy, uy = rz * dx - rx * dz, uz = rx * dy;
    for (let i = 0; i < n; i++) { const r = Math.sqrt(rnd()) * spread * 0.01745, t = rnd() * 6.283, p = Math.cos(t) * r, q = Math.sin(t) * r; let x = dx + rx * p + ux * q, y = dy + uy * q, z = dz + rz * p + uz * q; const m = Math.hypot(x, y, z); this.bullet(ox, oy, oz, x / m, y / m, z / m, a.id, wi, cosmetic, a.local, lit || ((n > 1 ? i < 3 : (seed & 3) === 0 || !a.local) ? 4 : 0), w); }
  }
  throwNade(kind, owner, x, y, z, vx, vy, vz, cosmetic, fuse) { const m = this.meshes[kind].find((q) => !q.visible); if (m) m.visible = true; this.nades.push({ kind, owner, x, y, z, vx, vy, vz, t: fuse ?? (kind === 'frag' ? 3.4 : kind === 'smoke' ? 2.0 : kind === 'charge' ? 4 : 6), cosmetic, m, spin: 0, stuck: false, trail: 0 }); }
  update(dt) {
    const g = this.g, W = g.world, b = this.b, H = W.hit, wd = g.weather.wind, wx = wd.x * wd.ms, wz = wd.z * wd.ms;
    for (let j = 0, i = 0; j < BN; j++, i += BS) {
      if (b[i + 12] <= 0) continue; b[i + 12] -= dt; let guard = 0; const flags = b[i + 11], wi = b[i + 9], w = this.of[j] || wpn(wi), owner = g.actors[b[i + 8]], sx = b[i], sy = b[i + 1], sz = b[i + 2], v = b[i + 6];
      // Drag, wind and gravity bend the path; this step is the chord of the curve.
      _s[0] = b[i + 3] * v; _s[1] = b[i + 4] * v; _s[2] = b[i + 5] * v; step(_s, _m, CAL[w.cal].bc, wx, wz, dt); let left = Math.hypot(_m[0], _m[1], _m[2]) || 1e-6; b[i + 3] = _m[0] / left; b[i + 4] = _m[1] / left; b[i + 5] = _m[2] / left; const nx = _s[0], ny = _s[1], nz = _s[2], nv = Math.hypot(nx, ny, nz);
      while (left > 0.01 && b[i + 12] > 0 && guard++ < 4) {
        const ox = b[i], oy = b[i + 1], oz = b[i + 2], dx = b[i + 3], dy = b[i + 4], dz = b[i + 5]; let hw = W.ray(ox, oy, oz, dx, dy, dz, left); const hc = H.col, h0 = H.nx, h1 = H.ny, h2 = H.nz, ly = H.layer; let t = hw ? H.t : left, best = null, zone = 0; let vh = g.fleet.ray(ox, oy, oz, dx, dy, dz, t, owner ? owner.veh : -1); if (vh) { t = g.fleet.H.t; hw = false; }
        for (const a of g.actors) { if (!a || !a.alive || a === owner || a.hidden || (a.veh >= 0 && (g.fleet.list[a.veh].K.shut || (owner && owner.veh === a.veh)))) continue; const s = hitActor(a, ox, oy, oz, dx, dy, dz, t); if (s >= 0) { t = s; best = a; zone = hz.zone; } }
        const rc = g.remotes?.ray(ox, oy, oz, dx, dy, dz, t, owner); if (rc) { t = rc.t; hw = false; vh = null; best = null; }
        const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t; b[i] = x; b[i + 1] = y; b[i + 2] = z; b[i + 10] += t; left -= t;
        if (!(flags & 1) || !owner?.local) g.whizz(ox, oy, oz, dx, dy, dz, t, owner, v);
        if (rc) { g.fx.impact(x, y, z, -dx, -dy, -dz, L.METAL, CAL[w.cal], true); g.audio.impact(x, y, z, 'metal'); if (!(flags & 1)) g.remotes.damage(rc); b[i + 12] = 0; break; }
        if (best) { g.fx.blood(x, y, z, dx, dy, dz); g.audio.hitFlesh(x, y, z); if (!(flags & 1)) { g.bulletHit(owner, best, w.dmg * power(nv, w.v) * ZONE_MUL[zone] * b[i + 13] * onPlate(w, best, zone), wi, zone, b[i + 10]); } b[i + 12] = 0; break; }
        if (vh) { const V = g.fleet.H; if (g.camDist2(x, y, z) < 20000) { g.fx.impact(x, y, z, V.nx, V.ny, V.nz, L.METAL, CAL[w.cal], true); g.audio.impact(x, y, z, 'metal'); } if (!(flags & 1)) g.fleet.bullet(owner, vh, w.dmg * power(nv, w.v) * b[i + 13], wi, x, y, z); b[i + 12] = 0; break; }
        if (hw) {
          const near = g.camDist2(x, y, z) < 14000; const K = roundOf(w), pc = hc && hc.pc; let rest = 0, drawn = false; if (pc) { rest = W.bite(hc, x, y, z, h0, h1, h2, dx, dy, dz, K, b[i + 13] * power(nv, w.v)); drawn = W.bit.drawn; }
          if (near) { g.fx.impact(x, y, z, h0, h1, h2, ly, K, drawn ? null : pc || true); g.audio.impact(x, y, z, SURF[ly].snd); } if (pc && g.auth) { if (pc.boom) g.lastBoomBy = owner ? owner.id : -1; W.damage(pc, pc.boom ? w.dmg * 0.55 : K.hp * b[i + 13]); }
          if (rest) { const L3 = W.bit.len; b[i + 13] = Math.min(b[i + 13], rest / power(nv, w.v)); b[i] += dx * L3; b[i + 1] += dy * L3; b[i + 2] += dz * L3; b[i + 10] += L3; left -= L3; if (near) g.fx.spit(b[i], b[i + 1], b[i + 2], dx, dy, dz, ly, K); } else b[i + 12] = 0;
        }
      }
      if (flags & 4) { const L2 = Math.hypot(b[i] - sx, b[i + 1] - sy, b[i + 2] - sz); if (L2 > 1 && b[i + 10] > 6) { const k = Math.min(1, 9 / L2); g.fx.tracer(b[i] - (b[i] - sx) * k, b[i + 1] - (b[i + 1] - sy) * k, b[i + 2] - (b[i + 2] - sz) * k, b[i], b[i + 1], b[i + 2], 0.42); } }
      // A burning tracer is as long at any frame rate, and each side loads its own colour.
      else if (flags & 8 && b[i + 10] > 8) { const k = Math.min(18, b[i + 10] - 6), T = owner ? owner.team : 2; g.fx.tracer(b[i] - b[i + 3] * k, b[i + 1] - b[i + 4] * k, b[i + 2] - b[i + 5] * k, b[i], b[i + 1], b[i + 2], (T === 0 ? 2 : T === 1 ? 4 : 6) + 1); }
      if (b[i + 10] > 1200 || nv < 60) b[i + 12] = 0; b[i + 3] = nx / nv; b[i + 4] = ny / nv; b[i + 5] = nz / nv; b[i + 6] = nv;
    }
    W.fat = 0.045; for (let k = this.nades.length - 1; k >= 0; k--) {
      const n = this.nades[k], shot = SHOT[n.kind]; n.t -= dt; let boom = n.t <= 0; if (n.on) { n.on.at(n.lx, n.ly, n.lz, n); }
      if (!n.stuck && !boom) {
        n.vy -= (shot || 9.8) * dt; { const k = (shot ? 0.03 : 0.012) * dt; n.vx += wx * k; n.vz += wz * k; } const v = Math.hypot(n.vx, n.vy, n.vz); if (v > 0.05) {
          const dx = n.vx / v, dy = n.vy / v, dz = n.vz / v, d = v * dt; let hit = W.ray(n.x, n.y, n.z, dx, dy, dz, d + 0.05); let who = null, T = hit ? H.t : d; let hx = H.nx, hy = H.ny, hzz = H.nz; const vh = g.fleet.ray(n.x, n.y, n.z, dx, dy, dz, T, shot ? g.actors[n.owner]?.veh ?? -1 : -1); if (vh) { T = g.fleet.H.t; hit = true; hx = g.fleet.H.nx; hy = g.fleet.H.ny; hzz = g.fleet.H.nz; }
          if (shot) for (const a of g.actors) if (a && a.alive && a.id !== n.owner && (a.veh < 0 || (!g.fleet.list[a.veh].K.shut && a.veh !== g.actors[n.owner]?.veh))) { const s = hitActor(a, n.x, n.y, n.z, dx, dy, dz, T); if (s >= 0) { T = s; who = a; } }
          if (hit || who) { const s = Math.max(T - 0.06, 0); n.x += dx * s; n.y += dy * s; n.z += dz * s; if (vh && !who) n.direct = vh.id; if (shot) boom = true; else if (n.kind === 'charge') { n.stuck = true; if (vh) { n.on = vh; const q = new THREE.Vector3(); vh.dir(n.x - vh.x, n.y - vh.y, n.z - vh.z, q); n.lx = q.x; n.ly = q.y; n.lz = q.z; } } else { const q = n.vx * hx + n.vy * hy + n.vz * hzz; n.vx = (n.vx - 1.45 * q * hx) * 0.55; n.vy = (n.vy - 1.45 * q * hy) * 0.55; n.vz = (n.vz - 1.45 * q * hzz) * 0.55; if (v > 2) g.audio.at('clink', n.x, n.y, n.z, 0.5); if (Math.hypot(n.vx, n.vy, n.vz) < 0.5 && hy > 0.6) n.stuck = true; } } else { n.x += n.vx * dt; n.y += n.vy * dt; n.z += n.vz * dt; }
          if (shot) { n.trail += dt; const gap = n.kind === 'shell' ? 0.03 : 0.012; while (n.trail > gap) { n.trail -= gap; g.fx.emit(n.x - dx * 0.4, n.y, n.z - dz * 0.4, 0, 0, 0, 1.4, 0.25, 0.9, -0.05, 1, 0.6, 0.6, 0.58, 0.32, 0, 0); } g.fx.emit(n.x - dx * 0.25, n.y - dy * 0.25, n.z - dz * 0.25, 0, 0, 0, 0.05, 0.5, 0, 0, 0, 1, 0.6, 0.25, 0.9, 1, 1); }
        }
      } else if (n.stuck && n.kind !== 'charge' && !boom) { const y = W.ground(n.x, n.z, 0.05, n.y + 0.1, 0.1); if (n.y > y + 0.08) { n.stuck = false; } }
      if (n.m) { n.spin += dt * (n.stuck ? 0 : 9); n.m.position.set(n.x, n.y + 0.03, n.z); if (shot) n.m.rotation.set(Math.asin(clamp(n.vy / Math.max(Math.hypot(n.vx, n.vy, n.vz), 0.01), -1, 1)), Math.atan2(-n.vx, -n.vz), 0, 'YXZ'); else if (n.kind !== 'charge') n.m.rotation.set(n.spin, n.spin * 0.4, 0); }
      if (boom) { this.nades.splice(k, 1); if (n.m) n.m.visible = false; if (n.kind === 'smoke') { g.fx.smokeCloud(n.x, n.y, n.z, 17); g.audio.at('hiss', n.x, n.y, n.z, 0.7); } else if (g.auth) g.explode(n.x, n.y + 0.1, n.z, n.kind, n.owner, n.direct ?? -1); }
    } W.fat = 0;
  }
  clear() { this.b.fill(0); for (const n of this.nades) if (n.m) n.m.visible = false; this.nades.length = 0; }
}
export { L };
