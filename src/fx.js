// Pooled effects: one draw for particles, one for tracers, one for decals. Nothing is allocated in play.
import * as THREE from 'three';
import { U, particleMat, tracerMat, decalMat, fallMat, gearMat } from './shaders.js';
import { SURF, L, clamp } from './core.js';
import { buildParticleAtlas } from './textures.js';

const PN = 900, TN = 64, DN = 320, DB = 96;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const R = Math.random;

const _bq = new THREE.Quaternion();
export class Fx {
  constructor(scene, terrain) {
    this.t = terrain; const quad = new THREE.PlaneGeometry(1, 1);
    // particles: x y z vx vy vz life max size grow grav drag r g b a rot vrot tile emissive
    this.p = new Float32Array(PN * 20); this.head = 0; this.scale = 1;
    const g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('uv', quad.attributes.uv);
    this.iP = new THREE.InstancedBufferAttribute(new Float32Array(PN * 4), 4).setUsage(THREE.DynamicDrawUsage); this.iC = new THREE.InstancedBufferAttribute(new Float32Array(PN * 4), 4).setUsage(THREE.DynamicDrawUsage); this.iX = new THREE.InstancedBufferAttribute(new Float32Array(PN * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('iP', this.iP); g.setAttribute('iC', this.iC); g.setAttribute('iX', this.iX); g.instanceCount = 0; this.pg = g;
    this.pm = new THREE.Mesh(g, particleMat(buildParticleAtlas())); this.pm.frustumCulled = false; this.pm.renderOrder = 5; scene.add(this.pm);
    // tracers
    const tg = new THREE.InstancedBufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); tg.setIndex([0, 1, 2, 0, 2, 3]); this.tA = new THREE.InstancedBufferAttribute(new Float32Array(TN * 3), 3).setUsage(THREE.DynamicDrawUsage); this.tB = new THREE.InstancedBufferAttribute(new Float32Array(TN * 4), 4).setUsage(THREE.DynamicDrawUsage); tg.setAttribute('iA', this.tA); tg.setAttribute('iB', this.tB); tg.instanceCount = 0; this.tg = tg; this.tn = 0;
    this.tm = new THREE.Mesh(tg, tracerMat()); this.tm.frustumCulled = false; this.tm.renderOrder = 6; scene.add(this.tm);
    // decals: ring buffer
    const dg = quad.clone(); this.dI = new THREE.InstancedBufferAttribute(new Float32Array(DN * 4), 4).setUsage(THREE.DynamicDrawUsage); dg.setAttribute('iInfo', this.dI); this.dm = new THREE.InstancedMesh(dg, decalMat(), DN); this.dm.count = DN; for (let i = 0; i < DN; i++) this.dm.setMatrixAt(i, _m.makeScale(0, 0, 0)); this.dm.frustumCulled = false; this.dm.renderOrder = 2; scene.add(this.dm); this.dn = 0; this.dp = new Array(DN).fill(null);
    // blob shadows under soldiers
    const bg = new THREE.PlaneGeometry(1, 1); this.bI = new THREE.InstancedBufferAttribute(new Float32Array(DB * 4), 4).setUsage(THREE.DynamicDrawUsage); bg.setAttribute('iInfo', this.bI); this.bm = new THREE.InstancedMesh(bg, decalMat(), DB); this.bm.count = 0; this.bm.frustumCulled = false; this.bm.renderOrder = 1; scene.add(this.bm);
    // debris: small boxes that tumble and settle
    { const N = this.dropN = 5000, g = new THREE.InstancedBufferGeometry(), ip = new Float32Array(N * 4); for (let i = 0; i < ip.length; i++) ip[i] = R(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iP', new THREE.InstancedBufferAttribute(ip, 4)); this.fg = g; this.falling = 0; this.fall = new THREE.Mesh(g, fallMat()); this.fall.frustumCulled = false; this.fall.renderOrder = 7; this.fall.visible = false; scene.add(this.fall); }
    // Spent brass casings use a small instanced cylinder mesh and remain where they land.
    this.casingN = 256; this.casings = Array.from({ length: this.casingN }, () => ({ active: false, settled: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, life: 0 }));
    // Lathed cartridge silhouette with a distinct base rim and gently tapered shoulder.
    // This is a visual prop only; weapon-specific dimensions are applied per instance.
    const casingGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.0042, -0.0220),
      new THREE.Vector2(0.0061, -0.0220),
      new THREE.Vector2(0.0068, -0.0212),
      new THREE.Vector2(0.0068, -0.0194),
      new THREE.Vector2(0.0060, -0.0188),
      new THREE.Vector2(0.0059, -0.0168),
      new THREE.Vector2(0.0058,  0.0105),
      new THREE.Vector2(0.0054,  0.0155),
      new THREE.Vector2(0.0045,  0.0185),
      new THREE.Vector2(0.0038,  0.0192),
      new THREE.Vector2(0.0038,  0.0210),
      new THREE.Vector2(0.0030,  0.0210)
    ], 24);
    const casingColour = new Float32Array(casingGeo.attributes.position.count * 3);
    const casingType = new Float32Array(casingGeo.attributes.position.count);
    for (let i = 0; i < casingGeo.attributes.position.count; i++) {
      // Warm brass body; the broad extractor rim is slightly brighter.
      const y = casingGeo.attributes.position.getY(i);
      const base = y < -0.0185 ? 0.88 : 0.72;
      casingColour[i * 3] = base; casingColour[i * 3 + 1] = base * 0.61; casingColour[i * 3 + 2] = base * 0.22;
      casingType[i] = 0;
    }
    casingGeo.setAttribute('color', new THREE.BufferAttribute(casingColour, 3));
    casingGeo.setAttribute('aMat', new THREE.BufferAttribute(casingType, 1));
    // Use the game's gear material: the custom WebGPU renderer collects and draws
    // meshes with color/aMat attributes and the uTA/uTB uniforms.
    this.casingMesh = new THREE.InstancedMesh(casingGeo, gearMat(), this.casingN);
    this.casingMesh.count = 0; this.casingMesh.frustumCulled = false; this.casingMesh.renderOrder = 4; scene.add(this.casingMesh);
    // Shotgun shells get their own wide, straight-sided hull instead of a scaled rifle case.
    const shellGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.0100, -0.022), new THREE.Vector2(0.0115, -0.021),
      new THREE.Vector2(0.0115, -0.018), new THREE.Vector2(0.0108, -0.017),
      new THREE.Vector2(0.0108,  0.014), new THREE.Vector2(0.0102,  0.018),
      new THREE.Vector2(0.0102,  0.021), new THREE.Vector2(0.0092,  0.022)
    ], 24);
    const shellColour = new Float32Array(shellGeo.attributes.position.count * 3);
    const shellType = new Float32Array(shellGeo.attributes.position.count);
    for (let i = 0; i < shellGeo.attributes.position.count; i++) {
      const y = shellGeo.attributes.position.getY(i), brass = y < -0.016;
      shellColour[i * 3] = brass ? 0.82 : 0.62;
      shellColour[i * 3 + 1] = brass ? 0.55 : 0.12;
      shellColour[i * 3 + 2] = brass ? 0.22 : 0.055;
      shellType[i] = 0;
    }
    shellGeo.setAttribute('color', new THREE.BufferAttribute(shellColour, 3));
    shellGeo.setAttribute('aMat', new THREE.BufferAttribute(shellType, 1));
    this.shotgunMesh = new THREE.InstancedMesh(shellGeo, gearMat(), this.casingN);
    this.shotgunMesh.count = 0; this.shotgunMesh.frustumCulled = false; this.shotgunMesh.renderOrder = 4; scene.add(this.shotgunMesh);
    this.casingHead = 0;
    this.lights = [0, 0, 0].map(() => ({ t: 0, d: 1, k: 0 })); this.smokes = [];
  }
  emit(x, y, z, vx, vy, vz, life, size, grow, grav, drag, r, g, b, a, tile, em) { const i = this.head * 20, p = this.p; this.head = (this.head + 1) % PN; p[i] = x; p[i + 1] = y; p[i + 2] = z; p[i + 3] = vx; p[i + 4] = vy; p[i + 5] = vz; p[i + 6] = life; p[i + 7] = life; p[i + 8] = size; p[i + 9] = grow; p[i + 10] = grav; p[i + 11] = drag; p[i + 12] = r; p[i + 13] = g; p[i + 14] = b; p[i + 15] = a; p[i + 16] = R() * 6.28; p[i + 17] = (R() - 0.5) * 1.4; p[i + 18] = tile; p[i + 19] = em; }
  light(x, y, z, r, g, b, rad, dur) { let k = 0; for (let i = 1; i < 3; i++) if (this.lights[i].t < this.lights[k].t) k = i; const l = this.lights[k]; l.t = l.d = dur; U.uPL.value[k].set(x, y, z, rad); l.r = r; l.g = g; l.b = b; }
  muzzle(x, y, z, dx, dy, dz, big = 1, fp = false) { this.light(x, y, z, 5 * big, 3.3 * big, 1.6 * big, 8, 0.05); if (!fp) { this.emit(x + dx * 0.1, y + dy * 0.1, z + dz * 0.1, 0, 0, 0, 0.045, 0.42 * big, 0, 0, 0, 1, 0.75, 0.4, 0.9, 2, 1); } this.emit(x + dx * 0.25, y + dy * 0.25, z + dz * 0.25, dx * 2.2 + (R() - 0.5), dy * 2 + 0.4, dz * 2.2 + (R() - 0.5), 0.6, 0.14, 1.1, -0.2, 3, 0.6, 0.6, 0.6, fp ? 0.05 : 0.13, 0, 0); }
  /** A spent case sized to the weapon family; dimensions are relative to the base rifle case. */
  casing(x, y, z, rx, ry, rz, weapon = {}) {
    const c = this.casings[this.casingHead++ % this.casingN];
    const cls = weapon.cls, cal = weapon.cal;
    // x/z are case diameter; y is case length. Keep each silhouette distinct.
    let sx = 1, sy = 1, sz = 1;
    if (cls === 'sg') { sx = 1.65; sy = 1.72; sz = 1.65; }             // 12-gauge shell
    else if (cal === 'b50' || cal === 'm338' || cal === 'ae50') { sx = 1.32; sy = 1.72; sz = 1.32; } // large rifle case
    else if (cls === 'sr' || cls === 'dmr' || cls === 'br' || cal === 'n308' || cal === 'r762' || cal === 'r54') { sx = 1.12; sy = 1.18; sz = 1.12; }
    else if (cls === 'pis' || cls === 'smg' || cal?.startsWith('p')) { sx = 0.76; sy = 0.78; sz = 0.76; }
    c.active = true; c.settled = false; c.shotgun = cls === 'sg'; c.x = x; c.y = y; c.z = z; c.life = 0;
    c.sx = sx; c.sy = sy; c.sz = sz;
    c.vx = rx * 2.2 + (R() - 0.5) * 0.6; c.vy = 1.6 + ry + R() * 0.6; c.vz = rz * 2.2 + (R() - 0.5) * 0.6;
    c.rx = R() * 6.28; c.ry = R() * 6.28; c.rz = R() * 6.28;
  }
  /** K: calibre. mark: what to leave a mark on, or null when the hole is already cut. */
  impact(x, y, z, nx, ny, nz, layer, K, mark = true) {
    const s = SURF[layer] || SURF[0], d = s.dust, n = (2.4 + K.hole * 130) * this.scale; for (let i = 0; i < n; i++) this.emit(x + nx * 0.05, y + ny * 0.05, z + nz * 0.05, nx * (1 + R() * 2.4) + (R() - 0.5) * 1.3, ny * (1 + R() * 2.4) + R() * 1.1, nz * (1 + R() * 2.4) + (R() - 0.5) * 1.3, 0.45 + R() * 0.6, 0.1 + R() * 0.1, 0.9, 0.6, 3.4, d[0], d[1], d[2], 0.42, 0, 0);
    for (let i = 0; i < n; i++) this.emit(x, y, z, nx * 3 + (R() - 0.5) * 4, ny * 3 + R() * 2.6, nz * 3 + (R() - 0.5) * 4, 0.4 + R() * 0.4, 0.025 + R() * 0.03, 0, 9.8, 0.4, d[0] * 0.8, d[1] * 0.8, d[2] * 0.8, 1, 3, 0);
    if (s.snd === 'metal') for (let i = 0; i < 5; i++) this.emit(x, y, z, nx * 4 + (R() - 0.5) * 5, ny * 4 + R() * 3, nz * 4 + (R() - 0.5) * 5, 0.16 + R() * 0.16, 0.03, 0, 9, 0, 1, 0.7, 0.35, 1, 1, 1);
    if (mark && layer !== L.SNOW) this.decal(x, y, z, nx, ny, nz, K.hole * s.sp * (2.3 + R() * 0.5), 0, layer, mark === true ? null : mark);
  }
  /** The far side of something a round went clean through. */
  spit(x, y, z, dx, dy, dz, layer, K) { const d = SURF[layer].dust, n = (1.6 + K.hole * 110) * this.scale; for (let i = 0; i < n; i++) { this.emit(x, y, z, dx * (2 + R() * 5) + (R() - 0.5) * 2, dy * 4 + (R() - 0.3) * 2, dz * (2 + R() * 5) + (R() - 0.5) * 2, 0.4 + R() * 0.4, 0.018 + R() * 0.03, 0, 9.8, 0.4, d[0] * 0.8, d[1] * 0.8, d[2] * 0.8, 1, 3, 0); if (i & 1) this.emit(x, y, z, dx * 2 + (R() - 0.5), dy * 2 + R() * 0.6, dz * 2 + (R() - 0.5), 0.5 + R() * 0.4, 0.08, 0.7, 0.4, 3, d[0], d[1], d[2], 0.34, 0, 0); } }
  /** Marks go with the thing they were on. */
  forget(p) { const a = this.dI.array; let n = 0; for (let i = 0; i < DN; i++) if (this.dp[i] === p) { this.dp[i] = null; a[i * 4 + 1] = 0; n++; } if (n) this.dI.needsUpdate = true; }
  clearMarks() { this.dp.fill(null); for (let i = 0; i < DN; i++) this.dI.array[i * 4 + 1] = 0; this.dI.needsUpdate = true; }
  blood(x, y, z, dx, dy, dz) { for (let i = 0; i < 5; i++) this.emit(x, y, z, dx * 1.6 + (R() - 0.5) * 1.6, 0.5 + R(), dz * 1.6 + (R() - 0.5) * 1.6, 0.35 + R() * 0.2, 0.09, 0.8, 4, 2, 0.3, 0.02, 0.015, 0.5, 0, 0); void dy; }
  decal(x, y, z, nx, ny, nz, size, type, layer = 0, on = null) { const i = this.dn; this.dn = (this.dn + 1) % DN; _q.setFromUnitVectors(_z, _v.set(nx, ny, nz)); _q2.setFromAxisAngle(_z, R() * 6.28); _q.multiply(_q2); this.dm.setMatrixAt(i, _m.compose(_p.set(x + nx * 0.012, y + ny * 0.012, z + nz * 0.012), _q, _s.setScalar(size))); const a = this.dI.array; a[i * 4] = type; a[i * 4 + 1] = 1; a[i * 4 + 2] = layer; a[i * 4 + 3] = R(); this.dp[i] = on; this.dm.instanceMatrix.needsUpdate = true; this.dI.needsUpdate = true; }
  explosion(x, y, z, r = 6) {
    const k = r / 6, s = this.scale; this.light(x, y + 1, z, 11, 6.8, 3.6, 22 * k, 0.2); const g = this.t.height(x, z), dust = this.t.snow(x, z) > 0.5 ? [0.72, 0.75, 0.8] : this.t.dry(x, z) > 0.5 ? [0.5, 0.41, 0.29] : [0.28, 0.24, 0.18];
    for (let i = 0; i < 9 * s; i++) this.emit(x + (R() - 0.5) * k, y + 0.4 + R() * k, z + (R() - 0.5) * k, (R() - 0.5) * 8 * k, 1 + R() * 7 * k, (R() - 0.5) * 8 * k, 0.2 + R() * 0.34, 1.3 * k, 3.8 * k, -2, 5, 1, 0.55 + R() * 0.2, 0.2, 0.75, 0, 1);
    for (let i = 0; i < 18 * s; i++) { const h = R(), q = 0.35 + 0.4 * R(); this.emit(x + (R() - 0.5) * 1.6 * k, y + 0.4 + h * 1.4 * k, z + (R() - 0.5) * 1.6 * k, (R() - 0.5) * 2.6 * k, 1.2 + h * 6.5 * k, (R() - 0.5) * 2.6 * k, 2.8 + R() * 2.6, 1.3 * k, 3.4 * k, -0.22, 1.7, 0.13 + dust[0] * q * 0.6, 0.125 + dust[1] * q * 0.6, 0.12 + dust[2] * q * 0.6, 0.62, 0, 0); }
    if (y - g < 3) { for (let i = 0; i < 16 * s; i++) { const a = R() * 6.28; const v = (2.5 + R() * 5) * k; this.emit(x + Math.cos(a) * 0.5 * k, g + 0.3, z + Math.sin(a) * 0.5 * k, Math.cos(a) * v, 0.5 + R() * 1.4, Math.sin(a) * v, 2 + R() * 2.2, 1 * k, 3.2 * k, 0.05, 2.6, dust[0], dust[1], dust[2], 0.5, 0, 0); } this.t.normal(x, z, _s); this.decal(x, g, z, _s.x, _s.y, _s.z, 5 * k, 1); }
    for (let i = 0; i < 26 * s; i++) this.emit(x, y + 0.3, z, (R() - 0.5) * 20 * k, 4 + R() * 12 * k, (R() - 0.5) * 20 * k, 1 + R(), 0.05 + R() * 0.09, 0, 12, 0.3, dust[0] * 0.7, dust[1] * 0.7, dust[2] * 0.7, 1, 3, 0);
  }
  break(p) { const d = SURF[p.lay].dust, n = 8 * this.scale; for (let i = 0; i < n; i++) { const x = p.x + (R() - 0.5) * p.sx, y = p.y + (R() - 0.5) * p.sy, z = p.z + (R() - 0.5) * p.sz; this.emit(x, y, z, (R() - 0.5) * 2, R() * 1.2, (R() - 0.5) * 2, 1.1 + R() * 1.3, 0.6, 1.5, 0.15, 1.6, d[0], d[1], d[2], 0.4, 0, 0); this.emit(x, y, z, (R() - 0.5) * 5, R() * 4, (R() - 0.5) * 5, 1.3, 0.1 + R() * 0.16, 0, 10, 0.2, d[0] * 0.75, d[1] * 0.75, d[2] * 0.75, 1, 3, 0); } }
  smokeCloud(x, y, z, dur) { this.smokes.push({ x, y, z, t: dur, max: dur, acc: 0, r: 0 }); }
  /** Smoke grenades hide people: how much of a sight line is blocked. */
  smokeBlocks(ax, ay, az, bx, by, bz) { const ox = U.uWindV.value.x * 0.22, oz = U.uWindV.value.y * 0.22; for (const s of this.smokes) { const X = s.x + ox, Z = s.z + oz, dx = bx - ax, dy = by - ay, dz = bz - az, l2 = dx * dx + dy * dy + dz * dz, t = clamp(((X - ax) * dx + (s.y + 1 - ay) * dy + (Z - az) * dz) / l2, 0, 1), x = ax + dx * t - X, y = ay + dy * t - s.y - 1, z = az + dz * t - Z; if (x * x + y * y + z * z < s.r * s.r) return true; } return false; }
  /** k: brightness under 2, plus 2, 4 or 6 for a real tracer round in red, green or amber. */
  tracer(ax, ay, az, bx, by, bz, k) { if (this.tn >= TN) return; const i = this.tn++; this.tA.array.set([ax, ay, az], i * 3); const b = this.tB.array; b[i * 4] = bx; b[i * 4 + 1] = by; b[i * 4 + 2] = bz; b[i * 4 + 3] = k; }
  blobs(list) { let n = 0; const a = this.bI.array, nr = _s; for (const o of list) { if (n >= DB || o.hidden) continue; this.t.normal(o.rx, o.rz, nr); const y = this.t.height(o.rx, o.rz), up = o.ry - y; if (up > (o.blob ? 14 : 1.5)) continue; const lie = o.deadT >= 0 || o.stanceV > 1.5, S = lie ? 1.9 : 1.15; _q.setFromUnitVectors(_z, _v.copy(nr)); if (o.blob) _q.multiply(_bq.setFromAxisAngle(_z, o.yaw)); this.bm.setMatrixAt(n, _m.compose(_p.set(o.rx + nr.x * 0.03, Math.max(y, o.ry - 0.05) + 0.03, o.rz + nr.z * 0.03), _q, o.blob ? _v.set(o.blob[0], o.blob[1], 1) : _v.set(S, S, S))); a[n * 4] = 2; a[n * 4 + 1] = clamp(1 - up * (o.blob ? 0.075 : 0.7), 0, 1) * (o.sink ? clamp(1 - o.sink * 3, 0, 1) : 1); n++; } this.bm.count = n; this.bm.visible = n > 0; if (n) { this.bm.instanceMatrix.needsUpdate = true; this.bI.needsUpdate = true; } }
  update(dt) {
    for (let i = 0; i < 3; i++) { const l = this.lights[i], c = U.uPC.value[i]; if (l.t > 0) { l.t -= dt; const k = Math.max(l.t / l.d, 0); c.setRGB(l.r * k, l.g * k, l.b * k); if (l.t <= 0) { U.uPL.value[i].w = 0; l.t = 0; } } }
    for (let i = this.smokes.length - 1; i >= 0; i--) { const s = this.smokes[i]; s.t -= dt; const k = s.max - s.t; s.r = Math.min(k * 1.6, 4.6) * clamp(s.t / 3, 0, 1); if (s.t <= 0) { this.smokes.splice(i, 1); continue; } if (s.t > 1.6) { s.acc += dt * 25; while (s.acc > 1) { s.acc--; const a = R() * 6.28, q = Math.sqrt(R()) * Math.min(k * 1.2, 3.1); this.emit(s.x + Math.cos(a) * q, s.y + 0.4 + R() * 1.8, s.z + Math.sin(a) * q, Math.cos(a) * 0.4, 0.15, Math.sin(a) * 0.4, 4.4, 1.9, 2.3, -0.05, 0.6, 0.7, 0.71, 0.72, 0.5, 0, 0); } } }
    const p = this.p, P = this.iP.array, C = this.iC.array, X = this.iX.array; let n = 0; const wx = U.uWindV.value.x * 0.24, wz = U.uWindV.value.y * 0.24;
    for (let j = 0, i = 0; j < PN; j++, i += 20) {
      if (p[i + 6] <= 0) continue; p[i + 6] -= dt; if (p[i + 6] <= 0) continue; const dr = Math.exp(-p[i + 11] * dt), t = 1 - p[i + 6] / p[i + 7]; p[i + 3] *= dr; p[i + 4] = p[i + 4] * dr - p[i + 10] * dt; p[i + 5] *= dr; if (p[i + 18] === 0) { p[i + 3] += wx * dt; p[i + 5] += wz * dt; } p[i] += p[i + 3] * dt; p[i + 1] += p[i + 4] * dt; p[i + 2] += p[i + 5] * dt; p[i + 16] += p[i + 17] * dt * (p[i + 18] === 3 ? 6 : 1);
      if (p[i + 18] === 3 && p[i + 4] < 0) { const g = this.t.height(p[i], p[i + 2]) + 0.02; if (p[i + 1] < g) { p[i + 1] = g; p[i + 3] *= 0.4; p[i + 4] *= -0.25; p[i + 5] *= 0.4; p[i + 17] *= 0.3; } }
      const o = n * 4; P[o] = p[i]; P[o + 1] = p[i + 1]; P[o + 2] = p[i + 2]; P[o + 3] = p[i + 8] + p[i + 9] * (1 - (1 - t) * (1 - t)); C[o] = p[i + 12]; C[o + 1] = p[i + 13]; C[o + 2] = p[i + 14]; C[o + 3] = p[i + 15] * (p[i + 18] === 3 ? Math.min(1, (1 - t) * 4) : Math.min(t * 12, 1) * (1 - t)); X[o] = p[i + 16]; X[o + 1] = p[i + 18]; X[o + 2] = p[i + 19]; n++;
    }
    this.pg.instanceCount = n; this.pm.visible = n > 0; if (n) for (const a of [this.iP, this.iC, this.iX]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
    // Update the casing pool separately from short-lived particles. Settled casings remain in place.
    let cn = 0, sn = 0;
    for (const c of this.casings) {
      if (!c.active) continue;
      if (!c.settled) {
        c.life += dt; c.vy -= 9.8 * dt;
        c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
        c.rx += 8.5 * dt; c.ry += 5.2 * dt; c.rz += 7.1 * dt;
        const floor = this.t.height(c.x, c.z) + 0.022;
        if (c.y <= floor) {
          c.y = floor;
          if (Math.abs(c.vy) > 0.65 && c.life < 1.1) c.vy = Math.abs(c.vy) * 0.22;
          else c.vy = 0;
          c.vx *= 0.48; c.vz *= 0.48;
          if (Math.hypot(c.vx, c.vz) < 0.12 && Math.abs(c.vy) < 0.12) c.settled = true;
        }
        if (c.life > 2.5) c.settled = true;
      }
      _p.set(c.x, c.y, c.z); _q.setFromEuler(new THREE.Euler(c.rx, c.ry, c.rz));
      if (c.shotgun) this.shotgunMesh.setMatrixAt(sn++, _m.compose(_p, _q, _s.set(c.sx, c.sy, c.sz)));
      else this.casingMesh.setMatrixAt(cn++, _m.compose(_p, _q, _s.set(c.sx, c.sy, c.sz)));
    }
    this.casingMesh.count = cn; this.casingMesh.visible = cn > 0;
    this.shotgunMesh.count = sn; this.shotgunMesh.visible = sn > 0;
    if (cn) this.casingMesh.instanceMatrix.needsUpdate = true;
    if (sn) this.shotgunMesh.instanceMatrix.needsUpdate = true;
    this.tg.instanceCount = this.tn; this.tm.visible = this.tn > 0; if (this.tn) { this.tA.needsUpdate = this.tB.needsUpdate = true; } this.tn = 0; this.fall.visible = this.falling > 0.02; this.fg.instanceCount = Math.ceil(this.dropN * this.scale * Math.min(1, this.falling) * (U.uMix.value > 0.5 ? 1 : 0.7)); this.count = n;
  }
}
