// Everything solid. Pieces are drawn and collided from the same record, so what you see is what
// stops you, and destroying one removes both together.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp, rng, smooth, SURF, L, noise2, TREE_HP } from './core.js';
import { HALF, BOUND } from './terrain.js';
import { PointGrid, FineCell } from './spatial.js';
import { SITES, MAP } from './maps.js';
import { BUILD2 } from './sites.js';
import { U, propMat, propDepth, foliageMat, foliageDepth } from './shaders.js';

const GEO = {}; // shapes shared by every zone
const GC = 8, GN = 128; // collider grid
const CROWD = 8, PAD = 0.65; // colliders in one cell before it is cut finer; how far a body may reach in the finer cells
const CN = 128, HN = 24, HW = HN * 2, TOUGH = 2.4; // panels that can carry holes at once, holes on each
export const BOX = 0, CYL = 1, PRISM = 2, BAG = 3, ROCK = 4;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

function shapeGeos() {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1);
  const pr = new THREE.BufferGeometry(); {
    const a = [-.5, -.5], b = [.5, -.5], c = [0, .5], P = [], Nn = [], tri = (...v) => { for (const q of v) P.push(...q); };
    const quad = (p, q, z0, z1) => { tri([...p, z0], [...q, z0], [...q, z1]); tri([...p, z0], [...q, z1], [...p, z1]); };
    quad(b, a, .5, -.5); quad(c, b, .5, -.5); quad(a, c, .5, -.5); tri([...a, .5], [...b, .5], [...c, .5]); tri([...b, -.5], [...a, -.5], [...c, -.5]);
    pr.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); pr.computeVertexNormals(); pr.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); void Nn;
  }
  const bag = new RoundedBoxGeometry(1, 1, 1, 2, 0.32);
  let rock = mergeVertices(new THREE.IcosahedronGeometry(0.5, 2).deleteAttribute('uv').deleteAttribute('normal'));
  const rp = rock.attributes.position; for (let i = 0; i < rp.count; i++) { const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i), k = 0.86 + noise2(x * 3.1 + 4, y * 3.1 + z * 2.7) * 0.3 + noise2(x * 7 + z * 6, y * 7) * 0.12; rp.setXYZ(i, clamp(x * k, -.47, .47), clamp(y * k, -.46, .46), clamp(z * k, -.47, .47)); }
  rock = rock.toNonIndexed(); rock.computeVertexNormals(); { const s = mergeVertices(rock.clone().deleteAttribute('normal')); s.computeVertexNormals(); const f = rock.attributes.normal, sm = s.toNonIndexed().attributes.normal; for (let i = 0; i < f.count; i++) { _p.set(f.getX(i) + sm.getX(i), f.getY(i) + sm.getY(i), f.getZ(i) + sm.getZ(i)).normalize(); f.setXYZ(i, _p.x, _p.y, _p.z); } }
  return [box, cyl, pr, bag, rock];
}

export class World {
  constructor(terrain, scene) {
    this.t = terrain; this.scene = scene; this.casters = [];
    this.grid = Array.from({ length: GN * GN }, () => []); this.fine = new Array(GN * GN).fill(null); this.coverGrid = new PointGrid(16, HALF); this.indexed = false;
    this.pieces = []; this.trees = []; this.loot = []; this.cover = []; this.queue = []; this.sites = {}; this.lamps = [];
    this.stamp = 0; this.onBreak = null; this.onTree = null; this.shadowDirty = true; this.brokenLog = [];
    this.hit = { t: 0, col: null, nx: 0, ny: 1, nz: 0, layer: 0, terrain: false }; this.seen = { t: 0, col: null, nx: 0, ny: 1, nz: 0, layer: 0, terrain: false };
    this.navDirty = []; this.doors = []; this.treeLod = []; this.small = []; this.fat = 0; this.bit = { len: 0, drawn: false };
  }
  // ------------------------------------------------------------- colliders
  addCol(c) {
    c.on = true; c.st = 0; const r = c.k === CYL ? c.hx : Math.hypot(c.hx, c.hz);
    const x0 = this._g(c.x - r), x1 = this._g(c.x + r), z0 = this._g(c.z - r), z1 = this._g(c.z + r);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { this.grid[z * GN + x].push(c); if (this.indexed) this._refine(z * GN + x); }
    return c;
  }
  _g(v) { return clamp(Math.floor((v + HALF) / GC), 0, GN - 1); }
  /** Once the zone stands: finer cells where it is crowded, and cover by place. */
  _index() {
    this.indexed = true; for (let k = 0; k < GN * GN; k++) this._refine(k);
    this.cover.forEach((c, i) => { c.i = i; c.cell = -1; if (c.side === undefined) this.coverGrid.add(c); });
  }
  _refine(k) { const l = this.grid[k]; this.fine[k] = l.length > CROWD ? new FineCell(l, (k % GN) * GC - HALF, ((k / GN) | 0) * GC - HALF, GC, PAD, (c) => c.k === CYL || c.soft) : null; }
  /** The colliders of cell k that something reaching `r` from (x, z) could touch, in the cell's own order. */
  near(k, x, z, r) { const f = this.fine[k]; return f && r <= PAD ? f.at(x, z) : this.grid[k]; }
  /** Mark as seen everything the full walk would have passed before collider c of cell (gx, gz). */
  _passed(st, x0, x1, z0, gx, gz, c) {
    for (let z = z0; z <= gz; z++) for (let x = x0; x <= (z < gz ? x1 : gx); x++) { const l = this.grid[z * GN + x]; for (let i = 0; i < l.length; i++) { if (z === gz && x === gx && l[i] === c) return i; l[i].st = st; } }
    return 0;
  }
  /** Cover points in and around the square of half width r. The list is reused by the next call. */
  coverNear(x, z, r) { return this.coverGrid.near(x, z, r); }
  /** Push a standing cylinder out of everything around it. Mutates p. */
  resolve(p, r, h, step) {
    let touched = false;
    for (let it = 0; it < 3; it++) {
      let moved = false; const st = ++this.stamp, x0 = this._g(p.x - r), x1 = this._g(p.x + r), z0 = this._g(p.z - r), z1 = this._g(p.z + r);
      for (let gz = z0; gz <= z1; gz++) for (let gx = x0; gx <= x1; gx++) {
        const all = this.grid[gz * GN + gx]; let l = moved ? all : this.near(gz * GN + gx, p.x, p.z, r);
        for (let i = 0; i < l.length; i++) {
          const c = l[i]; if (!c.on || c.soft || c.st === st) continue; c.st = st;
          if (c.y + c.hy <= p.y + step || c.y - c.hy >= p.y + h) continue;
          const dx = p.x - c.x, dz = p.z - c.z;
          if (c.k === CYL) { const R = c.hx + r, d = Math.hypot(dx, dz); if (!(d < R)) continue; const k = d > 1e-4 ? (R - d) / d : R; p.x += (d > 1e-4 ? dx : 1) * k; p.z += dz * k; }
          else {
            const lx = dx * c.c - dz * c.s, lz = dx * c.s + dz * c.c, hx = c.k === ROCK ? c.hx * 0.82 : c.hx, hz = c.k === ROCK ? c.hz * 0.82 : c.hz, qx = clamp(lx, -hx, hx), qz = clamp(lz, -hz, hz); let ox = lx - qx, oz = lz - qz, d = Math.hypot(ox, oz);
            if (d >= r) continue;
            if (d > 1e-5) { const k = (r - d) / d; ox *= k; oz *= k; } else { const px = hx - Math.abs(lx), pz = hz - Math.abs(lz); if (px < pz) { ox = (lx < 0 ? -1 : 1) * (px + r); oz = 0; } else { oz = (lz < 0 ? -1 : 1) * (pz + r); ox = 0; } }
            p.x += ox * c.c + oz * c.s; p.z += -ox * c.s + oz * c.c;
          }
          if (!moved) { moved = true; const at = this._passed(st, x0, x1, z0, gx, gz, c); if (l !== all) { i = at; l = all; } } // pushed somewhere new: the rest of this pass looks at everything
        }
      }
      if (!moved) break; touched = true;
    }
    return touched;
  }
  /** Highest surface under a body that it could stand on. */
  ground(x, z, r, feet, step) {
    let y = this.t.height(x, z); this.groundLayer = -1; const st = ++this.stamp, x0 = this._g(x - r), x1 = this._g(x + r), z0 = this._g(z - r), z1 = this._g(z + r);
    for (let gz = z0; gz <= z1; gz++) for (let gx = x0; gx <= x1; gx++) { const l = this.near(gz * GN + gx, x, z, r); for (let i = 0; i < l.length; i++) {
      const c = l[i]; if (!c.on || c.soft || c.st === st) continue; c.st = st; const top = c.y + c.hy; if (top <= y || top > feet + step) continue;
      const dx = x - c.x, dz = z - c.z;
      if (c.k === CYL) { if (dx * dx + dz * dz > (c.hx + r * 0.5) ** 2) continue; } else { const lx = Math.abs(dx * c.c - dz * c.s), lz = Math.abs(dx * c.s + dz * c.c); if (lx > c.hx + r * 0.5 || lz > c.hz + r * 0.5) continue; }
      y = top; this.groundLayer = c.lay;
    } }
    return y;
  }
  /** Lowest underside above the feet, for standing up and jumping. */
  ceiling(x, z, r, feet) {
    let y = 1e9; const st = ++this.stamp, x0 = this._g(x - r), x1 = this._g(x + r), z0 = this._g(z - r), z1 = this._g(z + r);
    for (let gz = z0; gz <= z1; gz++) for (let gx = x0; gx <= x1; gx++) { const l = this.near(gz * GN + gx, x, z, r); for (let i = 0; i < l.length; i++) {
      const c = l[i]; if (!c.on || c.soft || c.st === st || c.k === CYL) continue; c.st = st; const b = c.y - c.hy; if (b < feet + 0.5 || b > y) continue;
      const dx = x - c.x, dz = z - c.z, lx = Math.abs(dx * c.c - dz * c.s), lz = Math.abs(dx * c.s + dz * c.c); if (lx < c.hx + r * 0.7 && lz < c.hz + r * 0.7) y = b;
    } }
    return y;
  }
  /** Ray against terrain and pieces. Result in this.hit; returns true on a hit. `vision` also stops at bushes. */
  ray(ox, oy, oz, dx, dy, dz, max, vision = false, skip = null) {
    const H = this.hit; H.t = max; H.col = null; H.terrain = false; const st = ++this.stamp;
    // Terrain: march, then bisect.
    let pt = 0, step = 1.5; const T = this.t;
    if (!(dy > 0.6 && oy > T.height(ox, oz))) for (let t = 0.5; t < max + step; t += step) {
      const tt = t > max ? max : t, y = oy + dy * tt, g = T.height(ox + dx * tt, oz + dz * tt);
      if (y < g) { let a = pt, b = tt; for (let i = 0; i < 7; i++) { const m = (a + b) / 2; if (oy + dy * m < T.height(ox + dx * m, oz + dz * m)) b = m; else a = m; } H.t = b; H.terrain = true; T.normal(ox + dx * b, oz + dz * b, _p); H.nx = _p.x; H.ny = _p.y; H.nz = _p.z; break; }
      pt = tt; if (tt >= max) break; step = clamp((y - g) * 0.45, 0.9, 9);
    }
    // Pieces: walk the grid.
    let gx = Math.floor((ox + HALF) / GC), gz = Math.floor((oz + HALF) / GC); const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, ix = Math.abs(dx) > 1e-9 ? 1 / Math.abs(dx) : 1e9, iz = Math.abs(dz) > 1e-9 ? 1 / Math.abs(dz) : 1e9;
    let tx = (dx > 0 ? (gx + 1) * GC - (ox + HALF) : ox + HALF - gx * GC) * ix, tz = (dz > 0 ? (gz + 1) * GC - (oz + HALF) : oz + HALF - gz * GC) * iz, t0 = 0;
    for (let g = 0; g < 300 && t0 < H.t; g++) {
      if (gx >= 0 && gz >= 0 && gx < GN && gz < GN) for (const c of this.grid[gz * GN + gx]) {
        if (c.st === st) continue; c.st = st; if (!c.on || c === skip || (c.soft && !vision) || (vision && c.glass)) continue;
        this._rayCol(c, ox, oy, oz, dx, dy, dz, H);
      }
      if (tx < tz) { t0 = tx; tx += GC * ix; gx += sx; } else { t0 = tz; tz += GC * iz; gz += sz; }
    }
    if (H.t < max || H.terrain) { if (H.terrain) { const x = ox + dx * H.t, z = oz + dz * H.t; H.layer = T.snow(x, z) > 0.5 ? L.SNOW : H.ny < 0.74 ? L.ROCK : T.path(x, z) > 0.5 ? L.MUD : T.dry(x, z) > 0.5 ? L.SAND : L.GRASS; } return true; }
    return false;
  }
  _rayCol(c, ox, oy, oz, dx, dy, dz, H) {
    const px = ox - c.x, py = oy - c.y, pz = oz - c.z;
    if (c.k === CYL || c.soft) {
      if (c.soft) { const b = px * dx + py * dy + pz * dz, q = px * px + py * py + pz * pz - c.hx * c.hx, D = b * b - q; if (D < 0) return; const t = -b - Math.sqrt(D); if (t > 0 && t < H.t) { H.t = t; H.col = c; H.terrain = false; } return; }
      const a = dx * dx + dz * dz, b = px * dx + pz * dz, q = px * px + pz * pz - c.hx * c.hx; if (a > 1e-9) { const D = b * b - a * q; if (D > 0) { const t = (-b - Math.sqrt(D)) / a; if (t > 0 && t < H.t && Math.abs(py + dy * t) <= c.hy) { H.t = t; H.col = c; H.terrain = false; H.layer = c.lay; H.nx = (px + dx * t) / c.hx; H.ny = 0; H.nz = (pz + dz * t) / c.hx; } } }
      if (Math.abs(dy) > 1e-6) { const t = ((dy < 0 ? c.hy : -c.hy) - py) / dy; if (t > 0 && t < H.t) { const x = px + dx * t, z = pz + dz * t; if (x * x + z * z < c.hx * c.hx) { H.t = t; H.col = c; H.terrain = false; H.layer = c.lay; H.nx = 0; H.ny = dy < 0 ? 1 : -1; H.nz = 0; } } } return;
    }
    const lx = px * c.c - pz * c.s, lz = px * c.s + pz * c.c, ex = dx * c.c - dz * c.s, ez = dx * c.s + dz * c.c;
    if (c.k === PRISM) { // Convex: three side planes and two caps.
      const sl = Math.hypot(2 * c.hy, c.hx), a = 2 * c.hy / sl, b = c.hx / sl; let t0 = 0, t1 = H.t, nx = 0, ny = 0, nz = 0;
      const P = [[a, b, 0, b * c.hy], [-a, b, 0, b * c.hy], [0, -1, 0, c.hy], [0, 0, 1, c.hz], [0, 0, -1, c.hz]];
      for (const [A, B, C, D] of P) { const dn = ex * A + dy * B + ez * C, ds = D - (lx * A + py * B + lz * C); if (Math.abs(dn) < 1e-9) { if (ds < 0) return; continue; } const t = ds / dn; if (dn < 0) { if (t > t0) { t0 = t; nx = A; ny = B; nz = C; } } else if (t < t1) t1 = t; if (t0 > t1) return; }
      if (t0 <= 0) return; H.t = t0; H.col = c; H.terrain = false; H.layer = c.lay; H.nx = nx * c.c + nz * c.s; H.ny = ny; H.nz = -nx * c.s + nz * c.c; return;
    }
    let t0 = -1e9, t1 = 1e9, ax = 0, sg = 1; const k = c.k === ROCK ? 0.9 : 1;
    for (let i = 0; i < 3; i++) {
      const o = i === 0 ? lx : i === 1 ? py : lz, d = i === 0 ? ex : i === 1 ? dy : ez, h = (i === 0 ? c.hx : i === 1 ? c.hy : c.hz) * k;
      if (Math.abs(d) < 1e-9) { if (Math.abs(o) > h) return; continue; }
      let a = (-h - o) / d, b = (h - o) / d, s = -1; if (a > b) { const q = a; a = b; b = q; s = 1; } if (a > t0) { t0 = a; ax = i; sg = s; } if (b < t1) t1 = b; if (t0 > t1) return;
    }
    if (t0 <= 0 || t0 >= H.t) return; if (c.pc && c.pc.hn && this._open(c.pc, ax, ax === 0 ? lz + ez * t0 : lx + ex * t0, ax === 1 ? lz + ez * t0 : py + dy * t0, ax === 0 ? lz + ez * t1 : lx + ex * t1, ax === 1 ? lz + ez * t1 : py + dy * t1)) return;
    H.t = t0; H.col = c; H.terrain = false; H.layer = c.lay;
    const nx = ax === 0 ? sg : 0, nz = ax === 2 ? sg : 0; H.ny = ax === 1 ? sg : 0; H.nx = nx * c.c + nz * c.s; H.nz = -nx * c.s + nz * c.c;
  }
  /** Clear line between two points; bushes block sight but not bullets. */
  clear(ax, ay, az, bx, by, bz, vision = true) {
    const x = bx - ax, y = by - ay, z = bz - az, d = Math.hypot(x, y, z); if (d < 0.01) return true;
    // The same walk as ray(), but the first thing in the way ends it. Pieces go first: they are what usually blocks.
    const dx = x / d, dy = y / d, dz = z / d, max = d - 0.05, H = this.seen, st = ++this.stamp; H.t = max; H.col = null;
    let gx = Math.floor((ax + HALF) / GC), gz = Math.floor((az + HALF) / GC); const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, ix = Math.abs(dx) > 1e-9 ? 1 / Math.abs(dx) : 1e9, iz = Math.abs(dz) > 1e-9 ? 1 / Math.abs(dz) : 1e9;
    let tx = (dx > 0 ? (gx + 1) * GC - (ax + HALF) : ax + HALF - gx * GC) * ix, tz = (dz > 0 ? (gz + 1) * GC - (az + HALF) : az + HALF - gz * GC) * iz, t0 = 0;
    for (let g = 0; g < 300 && t0 < max; g++) {
      if (gx >= 0 && gz >= 0 && gx < GN && gz < GN) {
        const k = gz * GN + gx, f = this.fine[k];
        if (f) {
          const t1 = Math.min(tx, tz, max), px = ax + dx * t0, pz = az + dz * t0, qx = ax + dx * t1, qz = az + dz * t1, i0 = f._i(Math.min(px, qx) - 0.02, f.x0), i1 = f._i(Math.max(px, qx) + 0.02, f.x0), j0 = f._i(Math.min(pz, qz) - 0.02, f.z0), j1 = f._i(Math.max(pz, qz) + 0.02, f.z0);
          for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const l = f.shot[j * 4 + i]; for (let n = 0; n < l.length; n++) { const c = l[n]; if (c.st === st) continue; c.st = st; if (!c.on || (c.soft && !vision) || (vision && c.glass)) continue; this._rayCol(c, ax, ay, az, dx, dy, dz, H); if (H.t < max) return false; } }
        } else { const l = this.grid[k]; for (let n = 0; n < l.length; n++) { const c = l[n]; if (c.st === st) continue; c.st = st; if (!c.on || (c.soft && !vision) || (vision && c.glass)) continue; this._rayCol(c, ax, ay, az, dx, dy, dz, H); if (H.t < max) return false; } }
      }
      if (tx < tz) { t0 = tx; tx += GC * ix; gx += sx; } else { t0 = tz; tz += GC * iz; gz += sz; }
    }
    const T = this.t; if ((dy > 0.6 && ay > T.height(ax, az))) return true;
    for (let t = 0.5, step = 1.5; t < max + step; t += step) { const tt = t > max ? max : t, h = ay + dy * tt, g = T.height(ax + dx * tt, az + dz * tt); if (h < g) return false; if (tt >= max) break; step = clamp((h - g) * 0.45, 0.9, 9); }
    return true;
  }

  // ------------------------------------------------------------- bullet holes
  // A panel that gets shot moves from its site's mesh to this one, whose material cuts holes. Undamaged scenery pays nothing.
  _carver() {
    const g = this.geos[BOX].clone(), tex = this.ht = new THREE.DataTexture(this.hd = new Float32Array(CN * HW * 4), HW, CN, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true; const im = this.cm = new THREE.InstancedMesh(g, propMat(tex), CN); im.material.uniforms.uHoles.value = tex; for (let i = 0; i < CN; i++) im.setMatrixAt(i, ZERO);
    g.setAttribute('iInfo', new THREE.InstancedBufferAttribute(new Float32Array(CN * 4), 4)); g.setAttribute('iTint', new THREE.InstancedBufferAttribute(new Float32Array(CN * 3), 3)); im.count = 1; im.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); im.matrixAutoUpdate = false; im.frustumCulled = false; this.scene.add(im); this.casters.push({ mesh: im, depth: this.pd }); this.cp = new Array(CN).fill(null); this.cu = 0;
  }
  _slot(p) {
    p.used = ++this.cu; if (p.cv >= 0) return p.cv; let s = this.cp.indexOf(null); if (s < 0) { s = 0; for (let i = 1; i < CN; i++) if (this.cp[i].used < this.cp[s].used) s = i; this.uncarve(this.cp[s]); }
    this.cp[s] = p; p.cv = s; p.hn = 0; const m = this.cm, g = m.geometry.attributes; p.mesh.getMatrixAt(p.i, _m); m.setMatrixAt(s, _m); p.mesh.setMatrixAt(p.i, ZERO); g.iTint.array.set(p.tint, s * 3); g.iTint.needsUpdate = true; g.iInfo.array.set([p.lay, p.uv, p.gy, p.sd], s * 4); p.mesh.instanceMatrix.needsUpdate = m.instanceMatrix.needsUpdate = true; m.count = Math.max(m.count, s + 1); return s;
  }
  /** Back to the plain mesh, whole again. dead: it is gone, so leave nothing. */
  uncarve(p, dead = false) { const s = p.cv; if (!(s >= 0)) return; const m = this.cm; if (!dead) { m.getMatrixAt(s, _m); p.mesh.setMatrixAt(p.i, _m); p.mesh.instanceMatrix.needsUpdate = true; } m.setMatrixAt(s, ZERO); m.instanceMatrix.needsUpdate = true; this.cp[s] = null; p.cv = -1; p.hn = 0; }
  clearHoles() { for (const p of this.cp) if (p) this.uncarve(p, p.dead); this.cm.count = 1; }
  /** Is there a hole right through where this ray enters and leaves? fat: radius of what wants to pass. */
  _open(p, ax, u0, v0, u1, v1) { const D = this.hd, b = p.cv * HW * 4, th = ax === 0 ? p.sx : ax === 1 ? p.sy : p.sz; for (let i = 0; i < p.hn; i++) { const o = b + i * 8; if (D[o + 3] !== ax || Math.abs(D[o + 7]) < th - 0.001) continue; const r = D[o + 4] * 0.94 - this.fat; if (r > 0 && (u0 - D[o]) ** 2 + (v0 - D[o + 1]) ** 2 < r * r && (u1 - D[o]) ** 2 + (v1 - D[o + 1]) ** 2 < r * r) return true; } return false; }
  /** Cut one hole in face `side` of axis ax. core 0 is a blast scar. False when the panel has no room for another. */
  hole(p, ax, side, u, v, core, sp, depth, cap) {
    const hu = (ax === 0 ? p.sz : p.sx) / 2, hv = (ax === 1 ? p.sz : p.sy) / 2, lim = Math.min(hu, hv), th = ax === 0 ? p.sx : ax === 1 ? p.sy : p.sz, D = this.hd; core = Math.min(core, lim * 0.45); sp = Math.min(sp, core ? lim * 0.8 : 0.6);
    const s = this._slot(p), b = s * HW * 4; let at = -1, near = 1e9; for (let i = 0; i < p.hn; i++) { const o = b + i * 8; if (D[o + 3] !== ax || (D[o + 4] > 0) !== core > 0) continue; const d = Math.hypot(u - D[o], v - D[o + 1]) - (core ? (core + D[o + 4]) * 1.35 : 0.22); if (d < near) { near = d; at = o; } }
    if (at >= 0 && (near < 0 || (p.hn >= HN && core && near < 0.05))) { // widen and deepen the one already there
      const r0 = D[at + 4], r = core ? Math.max(r0, Math.min(Math.sqrt(r0 * r0 + core * core * 1.1), cap, lim * 0.6)) : 0, k = core ? core * core / (r0 * r0 + core * core) * 0.6 : 0.3, q = side > 0 ? 5 : 6, was = D[at + 7]; D[at] += (u - D[at]) * k; D[at + 1] += (v - D[at + 1]) * k; D[at + 4] = r; D[at + q] = Math.min(Math.max(D[at + q], sp) + (r - r0) * 1.1 + 0.002, lim * 0.95, 0.6);
      if (core) { const d = Math.min(Math.abs(was) + depth, th); D[at + 7] = was < 0 ? -d : d; if (d >= th - 0.001) { D[at + 7] = th; const w = q === 5 ? 6 : 5; D[at + w] = Math.max(D[at + w], Math.min(D[at + q] * 1.15, lim * 0.95)); } } 
      // Thin webs between neighbours do not stand: the wider bore takes them in.
      if (core) for (let i = p.hn - 1; i >= 0; i--) { const o = b + i * 8; if (o === at || D[o + 3] !== ax || !(D[o + 4] > 0)) continue; const R0 = D[at + 4], R1 = D[o + 4], d = Math.hypot(D[at] - D[o], D[at + 1] - D[o + 1]); if (d > (R0 + R1) * 1.08) continue; const w = R1 * R1 / (R0 * R0 + R1 * R1), R = Math.max(R0, Math.min(Math.max(Math.sqrt(R0 * R0 + R1 * R1), (d + R0 + R1) * 0.46), cap, lim * 0.6)); if (R >= Math.min(cap, lim * 0.6) - 1e-4 && d > R0 * 0.9) continue;
        D[at] += (D[o] - D[at]) * w; D[at + 1] += (D[o + 1] - D[at + 1]) * w; D[at + 4] = R; for (const j of [5, 6]) D[at + j] = D[at + j] || D[o + j] ? Math.min(Math.max(D[at + j], D[o + j], R * 1.25), lim * 0.95) : 0; if (Math.abs(D[o + 7]) > Math.abs(D[at + 7])) D[at + 7] = D[o + 7]; const e = b + --p.hn * 8; if (e !== o) for (let j = 0; j < 8; j++) D[o + j] = D[e + j]; if (at === e) at = o; const f = this.cm.geometry.attributes.iInfo; f.array[s * 4 + 3] = p.sd + 8 * p.hn; f.needsUpdate = true; }
      D[at + 2] = Math.max(D[at + 5], D[at + 6]) * 1.24 + (core ? 0 : 0.25); this.ht.needsUpdate = true; return true;
    }
    if (p.hn >= HN) return false; const o = b + p.hn++ * 8, thr = depth >= th - 0.001, out = thr ? Math.min(sp * 1.25, lim * 0.95) : 0; D[o] = u; D[o + 1] = v; D[o + 3] = ax; D[o + 4] = core; D[o + 5] = side > 0 ? sp : out; D[o + 6] = side > 0 ? out : sp; D[o + 7] = thr ? th : side * depth; D[o + 2] = Math.max(sp, out) * 1.24 + (core ? 0 : 0.25);
    const f = this.cm.geometry.attributes.iInfo; f.array[s * 4 + 3] = p.sd + 8 * p.hn; f.needsUpdate = true; this.ht.needsUpdate = true; return true;
  }
  /** A round meets a piece. K: calibre, f: what is left of the round. Returns what is left after it, 0 if it stopped.
   *  bit.len is how far through it came out, bit.drawn whether the hole is cut (else the caller marks the surface). */
  bite(c, x, y, z, nx, ny, nz, dx, dy, dz, K, f, dry) {
    const p = c.pc, S = SURF[c.lay], B = this.bit, box = p.shape === BOX && !p.tilt, thin = Math.min(p.sx, p.sy, p.sz), hollow = (box || p.shape === CYL) && thin > 0.6 && (c.lay === L.PLANKS || c.lay === L.CORRUGATED || c.lay === L.METAL); B.drawn = false; let len = thin, cost;
    const px = x - c.x, py = y - c.y, pz = z - c.z, lx = px * c.c - pz * c.s, lz = px * c.s + pz * c.c, ex = dx * c.c - dz * c.s, ez = dx * c.s + dz * c.c; let oa = 0;
    if (box) { len = 1e9; for (let i = 0; i < 3; i++) { const o = i === 0 ? lx : i === 1 ? py : lz, d = i === 0 ? ex : i === 1 ? dy : ez, h = i === 0 ? c.hx : i === 1 ? c.hy : c.hz; if (Math.abs(d) < 1e-6) continue; const t = ((d > 0 ? h : -h) - o) / d; if (t < len) { len = t; oa = i; } } len = Math.max(len, 0.005); } else if (p.shape === CYL) len = Math.max(0.05, 2 * c.hx * Math.abs(nx * dx + nz * dz)); else if (p.shape === PRISM) len = 0.3;
    cost = p.cloth ? 0.03 : hollow ? (c.lay === L.METAL ? 0.6 : c.lay === L.PLANKS ? 0.09 : 0.12) : len * S.res; const left = p.shape === PRISM && !p.cloth && c.lay !== L.TILES ? f : f - cost / K.pow; B.len = len + 0.01;
    const pass = left > 0.06 ? Math.min(left, f) : 0;
    if (box && !p.cloth && !dry) {
      const nlx = nx * c.c - nz * c.s, nlz = nx * c.s + nz * c.c, ax = Math.abs(nlx) > 0.5 ? 0 : Math.abs(ny) > 0.5 ? 1 : 2, side = (ax === 0 ? nlx : ax === 1 ? ny : nlz) > 0 ? 1 : -1, th = ax === 0 ? p.sx : ax === 1 ? p.sy : p.sz, q = 0.55 + 0.45 * f, core = K.hole * S.core * q, sp = K.hole * S.sp * q;
      const depth = hollow ? 0.045 : pass ? 1e3 : Math.min(K.pow * f / S.res * 0.6, th * 0.9);
      B.drawn = this.hole(p, ax, side, ax === 0 ? lz : lx, ax === 1 ? lz : py, core, sp, pass && !hollow ? th : depth, S.cap);
      if (pass && hollow) { const u = lx + ex * len, v = py + dy * len, w = lz + ez * len; this.hole(p, oa, (oa === 0 ? ex : oa === 1 ? dy : ez) > 0 ? 1 : -1, oa === 0 ? w : u, oa === 1 ? w : v, core * 1.15, sp * 1.3, 0.045, S.cap); }
    }
    return pass;
  }
  /** A blast that did not bring a panel down still leaves its mark on it. */
  scar(x, y, z, r) {
    const st = ++this.stamp, x0 = this._g(x - r), x1 = this._g(x + r), z0 = this._g(z - r), z1 = this._g(z + r); let n = 0;
    for (let gz = z0; gz <= z1; gz++) for (let gx = x0; gx <= x1; gx++) for (const c of this.grid[gz * GN + gx]) {
      const p = c.pc; if (!c.on || c.st === st || !p || p.shape !== BOX || p.tilt || p.cloth) continue; c.st = st; if (n > 14) return; const px = x - c.x, py = y - c.y, pz = z - c.z, lx = px * c.c - pz * c.s, lz = px * c.s + pz * c.c, ox = Math.abs(lx) - c.hx, oy = Math.abs(py) - c.hy, oz = Math.abs(lz) - c.hz, d = Math.hypot(Math.max(ox, 0), Math.max(oy, 0), Math.max(oz, 0)); if (d > r || d < 1e-3) continue;
      const ax = ox >= oy && ox >= oz ? 0 : oy >= oz ? 1 : 2, k = 1 - d / r, u = ax === 0 ? lz : lx, v = ax === 1 ? lz : py, hu = ax === 0 ? c.hz : c.hx, hv = ax === 1 ? c.hz : c.hy; if (Math.min(hu, hv) < 0.12 || k < 0.2) continue; this.hole(p, ax, (ax === 0 ? lx : ax === 1 ? py : lz) > 0 ? 1 : -1, clamp(u, -hu * 0.9, hu * 0.9), clamp(v, -hv * 0.9, hv * 0.9), 0, (0.08 + 0.34 * k) * Math.min(1, r / 2.6), 0, 0.6); n++;
    }
  }

  // ------------------------------------------------------------- destruction
  damage(p, dmg) { if (!p || p.dead || p.hp > 1e8) return false; p.hp -= dmg; if (p.hp <= 0) { this.breakPiece(p); return true; } return false; }
  breakPiece(p, quiet = false) {
    if (p.dead) return; p.dead = true; if (p.col) { p.col.on = false; this.navDirty.push(p.col); }
    if (p.cv >= 0) this.uncarve(p, true); p.mesh.setMatrixAt(p.i, ZERO); p.mesh.instanceMatrix.needsUpdate = true; this.shadowDirty = true; this.brokenLog.push(p.id);
    if (p.roof) { const q = this.roofRect ||= [1e9, 1e9, -1e9, -1e9], r = Math.hypot(p.sx, p.sz) / 2 + 1; q[0] = Math.min(q[0], p.x - r); q[1] = Math.min(q[1], p.z - r); q[2] = Math.max(q[2], p.x + r); q[3] = Math.max(q[3], p.z + r); this.roofT ||= 0.5; }
    if (this.onBreak) this.onBreak(p, quiet);
    if (p.sup) for (const u of p.sup) if (!u.dead) { if (u.needs) { u.needs--; if (u.needs > u.need0 * 0.45) continue; } if (quiet) this.breakPiece(u, true); else this.queue.push({ p: u, t: 0.08 + Math.random() * 0.25 }); }
    const b = p.bld; if (b && p.wall) { b.broken++; if (!b.gone && b.broken > b.walls * 0.68) { b.gone = true; for (const u of b.all) if (!u.dead && !u.floor) { if (quiet) this.breakPiece(u, true); else this.queue.push({ p: u, t: 0.2 + Math.random() * 1.1 }); } } }
  }
  fellTree(tr, dx, dz, quiet = false) { if (tr.dead) return; tr.dead = true; tr.col.on = false; this.navDirty.push(tr.col); tr.mesh.setMatrixAt(tr.i, ZERO); tr.mesh.instanceMatrix.needsUpdate = true; this.shadowDirty = true; this.brokenLog.push(-tr.id - 1); if (this.onTree) this.onTree(tr, dx, dz, quiet); }
  explode(x, y, z, r, dmg) {
    const st = ++this.stamp, x0 = this._g(x - r), x1 = this._g(x + r), z0 = this._g(z - r), z1 = this._g(z + r), list = [];
    for (let gz = z0; gz <= z1; gz++) for (let gx = x0; gx <= x1; gx++) for (const c of this.grid[gz * GN + gx]) { if (c.on && c.st !== st && (c.pc || c.tree)) { c.st = st; list.push(c); } }
    for (const c of list) {
      const dx = c.x - x, dz = c.z - z, dy = clamp(y, c.y - c.hy, c.y + c.hy) - y, lx = Math.abs(dx * c.c - dz * c.s) - c.hx, lz = c.k === CYL ? Math.hypot(dx, dz) - c.hx : Math.abs(dx * c.s + dz * c.c) - c.hz;
      const d = c.k === CYL ? Math.hypot(Math.max(lz, 0), dy) : Math.hypot(Math.max(lx, 0), Math.max(lz, 0), dy); if (d > r) continue; const k = 1 - d / r, amt = dmg * k * k * 1.6;
      if (c.tree) { c.tree.hp -= amt; if (c.tree.hp <= 0) this.fellTree(c.tree, dx, dz); } else this.damage(c.pc, amt);
    }
  }
  /** Trees far from the eye use a third of the triangles; ground scrub stops being drawn. */
  updateLod(x, z) { for (const c of this.treeLod) { const d = Math.hypot(Math.max(Math.abs(c.x - x) - 64, 0), Math.max(Math.abs(c.z - z) - 64, 0)), n = d < (c.near.visible ? 62 : 52); if (n !== c.near.visible) { c.near.visible = n; c.far.visible = !n; } } for (const c of this.small) c.im.visible = Math.hypot(Math.max(Math.abs(c.x - x) - 64, 0), Math.max(Math.abs(c.z - z) - 64, 0)) < c.r; }
  update(dt) { if (this.roofT > 0 && (this.roofT -= dt) <= 0) { this.roofT = 0; this.cover_(...this.roofRect); this.roofRect = null; } for (let i = this.queue.length - 1; i >= 0; i--) { const q = this.queue[i]; q.t -= dt; if (q.t <= 0) { this.queue.splice(i, 1); this.breakPiece(q.p); } } }

  /** Give everything this zone put on the graphics card back. Materials and base shapes stay. */
  dispose() { for (const o of [...this.scene.children]) if (o.isInstancedMesh && (this.owned.has(o))) { this.scene.remove(o); o.geometry.dispose(); o.dispose(); } this.owned.clear(); this.ht.dispose(); this.covTex.dispose(); }
  own() { this.owned = new Set(); for (const k of this.casters) if (k.mesh.isInstancedMesh) this.owned.add(k.mesh); for (const c of this.treeLod) this.owned.add(c.far); }

  // ------------------------------------------------------------- building
  async build(progress) {
    this.geos = GEO.shape ||= shapeGeos(); this.pm = propMat(); this.pd = propDepth();
    let n = 0;
    for (const s of SITES) { const b = new SiteBuilder(this, s); const k = s.b || s.id; const build = BUILD[k] || BUILD2[k]; if (!build) console.warn('[taskforce] missing site builder', k); else build(b); b.finish(); this.sites[s.id] = b; if (n++ % 4 === 3) await progress(); }
    this._roofs(); this._rocks(); this._carver(); this._works(); await progress(); this._trees(); this._thickets(); this._index(); this.own(); await progress();
  }
  /** Cover the squads put up themselves. Every set is made with the zone and waits out of sight, so raising one costs the frame nothing. */
  _works() {
    this.works = []; const by = [[], [], [], [], []], from = this.pieces.length, r = rng(77); const add = (w, shape, lx, y, sx, sy, sz, o) => { const p = this.piece(shape, 0, -500, 0, sx, sy, sz, 0, { gy: -500, col: false, ...o }); p.work = w; p.lx = lx; p.ly = y; p.turn = r.range(-0.05, 0.05) * (shape === BAG ? 1 : 0); if (o.solid) p.col = { k: BOX, x: 0, y: -500, z: 0, hx: sx / 2, hy: sy / 2, hz: sz / 2, c: 1, s: 0, lay: p.lay, pc: p, on: false, st: 0 }; by[shape].push(p); w.list.push(p); return p; };
    for (let i = 0; i < 26; i++) {
      const wall = i >= 14, w = { id: i, k: wall ? 'wall' : 'bags', up: false, x: 0, z: 0, yaw: 0, len: wall ? 2.4 : 3, list: [], cov: [] };
      if (wall) for (let c = 0; c < 2; c++) { const b = add(w, BOX, (c - 0.5) * 1.2, 0.85, 1.2, 1.7, 1.1, { lay: L.BURLAP, uv: 0.7, tint: [0.88, 0.86, 0.8], hp: 900, solid: 1 }), t = add(w, BAG, (c - 0.5) * 1.2, 1.72, 1.06, 0.3, 1.0, { lay: L.SAND, uv: 0.8, hp: 900 }); b.sup = [t]; }
      else { const rows = []; for (let j = 0; j < 4; j++) { rows[j] = []; for (let c = 0; c < 4 - (j & 1); c++) { const v = r.range(0.82, 1.1); rows[j].push(add(w, BAG, (c - 1.5 + (j & 1) * 0.5) * 0.74, 0.14 + j * 0.27, 0.78, 0.31, 0.46, { lay: L.BURLAP, uv: 1.4, tint: [v, v, v * 0.95], hp: 150, solid: 1 })); } } for (let j = 0; j < 3; j++) for (const q of rows[j + 1]) { const under = rows[j].filter((p) => Math.abs(p.lx - q.lx) < 0.6); q.needs = q.need0 = under.length; for (const p of under) (p.sup ||= []).push(q); } }
      for (const s of [-1, 1]) { const c = { x: 1e6, z: 1e6, nx: 0, nz: 0, col: w.list[wall ? 0 : 1].col, by: -1, side: s }; w.cov.push(c); this.cover.push(c); } this.works.push(w);
    }
    this.workFrom = from; by.forEach((l, i) => { if (!l.length) return; const m = this.mesh(i, l, 'works' + i); for (const p of l) { m.setMatrixAt(p.i, ZERO); p.dead = true; } m.frustumCulled = false; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); });
  }
  dropCol(c) { const r = Math.hypot(c.hx, c.hz), x0 = this._g(c.x - r), x1 = this._g(c.x + r), z0 = this._g(c.z - r), z1 = this._g(c.z + r); for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const l = this.grid[z * GN + x], i = l.indexOf(c); if (i >= 0) { l.splice(i, 1); this._refine(z * GN + x); } } c.on = false; }
  /** Room for a wall here: ground near level, nothing solid in the way, open sky. */
  canRaise(kind, x, z, yaw) {
    if (Math.abs(x) > BOUND - 4 || Math.abs(z) > BOUND - 4) return false; const T = this.t, c = Math.cos(yaw), s = Math.sin(yaw), len = kind === 'wall' ? 2.4 : 3, y = T.height(x, z), e = len / 2; if (Math.abs(T.height(x + c * e, z - s * e) - T.height(x - c * e, z + s * e)) > len * 0.42 || Math.abs(T.height(x + s * 0.5, z + c * 0.5) - T.height(x - s * 0.5, z - c * 0.5)) > 0.55 || this.roofed(x, y + 1.5, z)) return false;
    for (let u = -e + 0.2; u <= e - 0.15; u += 0.52) { _p.set(x + c * u, 0, z - s * u); _p.y = T.height(_p.x, _p.z); if (this.resolve(_p, 0.3, 1.5, 0.22)) return false; } if (this.fleet) for (const v of this.fleet.list) if (!v.dead && Math.hypot(v.x - x, v.z - z) < v.K.hl + 2) return false; return true;
  }
  /** Which set goes up next: one that is down, else the oldest. */
  nextWork(kind) { let b = null; for (const w of this.works) if (w.k === kind && (!b || (w.up ? w.t : 0) < (b.up ? b.t : 0))) b = w; return b.id; }
  raise(id, x, z, yaw, mask = null) {
    const w = this.works[id]; if (!w) return null; this.lower(w); const T = this.t, c = Math.cos(yaw), s = Math.sin(yaw), e = w.len / 2, h0 = T.height(x - c * e, z + s * e), h1 = T.height(x + c * e, z - s * e), tilt = Math.atan2(h1 - h0, w.len); w.up = true; w.x = x; w.z = z; w.yaw = yaw; w.t = ++this.workN || (this.workN = 1);
    w.list.forEach((p, i) => { p.x = x + c * p.lx; p.z = z - s * p.lx; const g = Math.min(h0 + (h1 - h0) * (p.lx / w.len + 0.5), T.height(p.x, p.z) + 0.06); p.y = g + p.ly - 0.05; p.dead = !!mask && !mask[i]; p.hp = p.hp0 ?? p.hp; if (p.need0) p.needs = p.need0; _e.set(0, yaw + p.turn, tilt, 'YXZ'); p.mesh.setMatrixAt(p.i, p.dead ? ZERO : _m.compose(_p.set(p.x, p.y, p.z), _q.setFromEuler(_e), _s.set(p.sx, p.sy, p.sz))); const a = p.mesh.geometry.attributes.iInfo; a.array[p.i * 4 + 2] = g; a.needsUpdate = true; p.mesh.instanceMatrix.needsUpdate = true; if (p.col && !p.dead) { const q = p.col; q.x = p.x; q.y = p.y; q.z = p.z; q.c = c; q.s = s; this.addCol(q); this.navDirty.push(q); } });
    for (const q of w.cov) { const d = 1.0; q.x = x + s * d * q.side; q.z = z + c * d * q.side; q.nx = -s * q.side; q.nz = -c * q.side; q.by = -1; this.coverGrid.add(q); } this.shadowDirty = true; return w;
  }
  lower(w) { if (!w.up) return; w.up = false; for (const p of w.list) { if (p.cv >= 0) this.uncarve(p, true); if (!p.dead || p.col?.on) p.mesh.setMatrixAt(p.i, ZERO); p.dead = true; if (p.col) { this.navDirty.push({ ...p.col, on: false }); this.dropCol(p.col); } p.mesh.instanceMatrix.needsUpdate = true; } for (const q of w.cov) { q.x = q.z = 1e6; q.by = -1; this.coverGrid.drop(q); } this.shadowDirty = true; }
  clearWorks() { for (const w of this.works) this.lower(w); }
  /** Which square metres have something overhead, and how high. Rain, wet surfaces and the sound of rain all read this. */
  _roofs() {
    const a = this.cov = new Uint16Array(1024 * 1024), tx = this.covTex = new THREE.DataTexture(a, 1024, 1024, THREE.RedFormat, THREE.HalfFloatType); U.uCover.value = tx; this.roofs = []; this.roofRect = null; this.roofT = 0;
    for (const p of this.pieces) { if (!p.col || (p.shape !== BOX && p.shape !== PRISM)) continue; p.mesh.getMatrixAt(p.i, _m); const e = _m.elements, det = e[0] * e[10] - e[8] * e[2], lx = Math.hypot(e[0], e[2]), lz = Math.hypot(e[8], e[10]); if (Math.min(lx, lz) < 0.8 || Math.abs(det) < 0.8) continue; const g = this.t.height(p.x, p.z), low = e[13] - e[5] / 2 < g + 1.7; if (low && (p.shape !== PRISM || p.sy < 1.4)) continue;
      const rx = (Math.abs(e[0]) + Math.abs(e[8])) / 2 + 0.6, rz = (Math.abs(e[2]) + Math.abs(e[10])) / 2 + 0.6; p.roof = true; this.roofs.push({ p, e: Array.from(e), det, lx, lz, low, x0: e[12] - rx, x1: e[12] + rx, z0: e[14] - rz, z1: e[14] + rz }); }
    this.cover_(-512, -512, 512, 512);
  }
  cover_(x0, z0, x1, z1) {
    const a = this.cov, c = (v) => clamp(Math.floor(v + 512), 0, 1023), X0 = c(x0), X1 = c(x1), Z0 = c(z0), Z1 = c(z1), none = THREE.DataUtils.toHalfFloat(-1000); for (let j = Z0; j <= Z1; j++) a.fill(none, j * 1024 + X0, j * 1024 + X1 + 1); this.covY = this.covY ? [Math.min(this.covY[0], Z0), Math.max(this.covY[1], Z1 + 1)] : [Z0, Z1 + 1];
    for (const r of this.roofs) { if (r.p.dead || r.x1 < x0 || r.x0 > x1 || r.z1 < z0 || r.z0 > z1) continue; const e = r.e, ma = 0.5 + 0.45 / r.lx, mb = 0.5 + 0.45 / r.lz;
      for (let j = Math.max(c(r.z0), Z0), J = Math.min(c(r.z1), Z1); j <= J; j++) for (let i = Math.max(c(r.x0), X0), I = Math.min(c(r.x1), X1); i <= I; i++) { const dx = i - 511.5 - e[12], dz = j - 511.5 - e[14], u = (dx * e[10] - dz * e[8]) / r.det, v = (dz * e[0] - dx * e[2]) / r.det; if (Math.abs(u) > ma || Math.abs(v) > mb) continue;
        const uu = clamp(u, -0.5, 0.5), h = r.low ? e[13] + e[5] * (0.5 - 2 * Math.abs(uu)) - 0.45 : e[13] - e[5] / 2 + uu * e[1] + clamp(v, -0.5, 0.5) * e[9] + 0.04, o = j * 1024 + i; if (h > THREE.DataUtils.fromHalfFloat(a[o])) a[o] = THREE.DataUtils.toHalfFloat(h); } }
    this.covTex.needsUpdate = true;
  }
  /** Is there a roof over this point? */
  roofed(x, y, z) { const i = clamp(Math.floor(x + 512), 0, 1023), j = clamp(Math.floor(z + 512), 0, 1023); return y < THREE.DataUtils.fromHalfFloat(this.cov[j * 1024 + i]); }
  mesh(shape, recs, name) {
    const g = this.geos[shape].clone(), n = recs.length, info = new Float32Array(n * 4), tint = new Float32Array(n * 3), im = new THREE.InstancedMesh(g, this.pm, n); im.name = name; im.wg = shape;
    recs.forEach((p, i) => { im.setMatrixAt(i, p.mx); info.set([p.lay, p.uv, p.gy, p.sd = p.wall && (p.lay === L.CONCRETE || p.lay === L.PLASTER || p.lay === L.BRICK || p.lay === L.ADOBE) ? 7 : p.id % 7], i * 4); tint.set(p.tint, i * 3); p.mesh = im; p.i = i; p.mx = null; });
    g.setAttribute('iInfo', new THREE.InstancedBufferAttribute(info, 4)); g.setAttribute('iTint', new THREE.InstancedBufferAttribute(tint, 3));
    im.computeBoundingSphere(); im.matrixAutoUpdate = false; this.scene.add(im); this.casters.push({ mesh: im, depth: this.pd }); return im;
  }
  piece(shape, x, y, z, sx, sy, sz, yaw, o = {}) {
    const lay = o.lay ?? L.CONCRETE, area = Math.max(sx * sy, sy * sz, 0.3), p = { id: this.pieces.length, shape, lay, uv: o.uv ?? 0.5, tint: o.tint || [1, 1, 1], hp: o.hp ? (o.boom || o.hp > 1e8 ? o.hp : o.hp * TOUGH) : SURF[lay].hp * Math.min(area, 5) * 0.55, cv: -1, hn: 0, used: 0, tilt: !!(o.rx || o.rz), cloth: !!o.cloth, gy: o.gy ?? y - sy / 2, x, y, z, sx, sy, sz, sup: null, dead: false, boom: o.boom || 0, wall: !!o.wall, floor: !!o.floor };
    _e.set(o.rx || 0, yaw, o.rz || 0, 'YXZ'); _q.setFromEuler(_e); p.mx = _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)).clone();
    if (o.col !== false) {
      const k = shape === CYL && !o.lie ? CYL : shape === PRISM ? PRISM : shape === ROCK ? ROCK : BOX; let hx = sx / 2, hy = sy / 2, hz = sz / 2; if (o.lie) { if (o.rz) { hx = sy / 2; hy = sx / 2; } else { hz = sy / 2; hy = sz / 2; } }
      p.col = this.addCol({ k, x, y, z, hx, hy, hz, c: Math.cos(yaw), s: Math.sin(yaw), lay, pc: p });
      if (o.cover !== false && hy * 2 > 0.65 && hy * 2 < 1.9 && Math.max(hx, hz) > 0.4 && y - hy < this.t.height(x, z) + 0.5) { const along = hx < hz, d = (along ? hx : hz) + 0.65; for (const s of [-1, 1]) { const ax = along ? s * d : 0, az = along ? 0 : s * d, cx = x + ax * p.col.c + az * p.col.s, cz = z - ax * p.col.s + az * p.col.c; this.cover.push({ x: cx, z: cz, nx: (x - cx) / d, nz: (z - cz) / d, col: p.col, by: -1 }); } }
    }
    this.pieces.push(p); return p;
  }
  _rocks() {
    const M = MAP.cur, r = rng(4242 + M.seed), cells = new Map(), T = this.t;
    for (let i = 0; i < 1500; i++) {
      const x = r.range(-470, 470), z = r.range(-470, 470); if (T.path(x, z) > 0.25 || this.nearSite(x, z, 1)) continue; const dry = T.dry(x, z), sn = T.snow(x, z); if (r() > (0.14 + dry * 0.7 + sn * 0.25) * M.rocks) continue;
      const big = r() < 0.32, s = big ? r.range(1.8, 4.6) : r.range(0.6, 1.5), sy = s * r.range(0.55, 0.95), tn = dry > 0.5 ? [1.15, 0.97, 0.76] : [0.92, 0.92, 0.9];
      const p = this.piece(ROCK, x, T.height(x, z) + sy * 0.2, z, s * r.range(0.9, 1.5), sy, s, r() * 6.28, { lay: L.ROCK, tint: tn, uv: 0.3, hp: 1e9, rx: r.range(-0.15, 0.15), cover: s > 1.1 }); const k = (Math.floor((x + 512) / 171) * 6 + Math.floor((z + 512) / 171)); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(p);
    }
    for (const [k, v] of cells) this.mesh(ROCK, v, 'rocks' + k);
  }
  /** Clumps of brush tall enough to hide a standing person: round every site, along the roads and out in the open. */
  _thickets() {
    const T = this.t, M = MAP.cur, r = rng(991 + M.seed), n = { x: 0, y: 1, z: 0 }, cells = new Map(), geos = this.treeGeos;
    const open = (x, z, R) => { const st = ++this.stamp; for (let gz = this._g(z - R - 1); gz <= this._g(z + R + 1); gz++) for (let gx = this._g(x - R - 1); gx <= this._g(x + R + 1); gx++) for (const c of this.grid[gz * GN + gx]) { if (c.st === st || (c.soft && !c.thick)) continue; c.st = st; const dx = x - c.x, dz = z - c.z; if (c.thick) { if (dx * dx + dz * dz < 1.7) return false; continue; } if (c.k === CYL) { if (Math.hypot(dx, dz) < c.hx + R) return false; } else if (Math.abs(dx * c.c - dz * c.s) < c.hx + R && Math.abs(dx * c.s + dz * c.c) < c.hz + R) return false; } return true; };
    const put = (x, z) => {
      const s = r.range(0.86, 1.28); if (Math.abs(x) > BOUND - 4 || Math.abs(z) > BOUND - 4 || T.path(x, z) > 0.12 || this.nearSite(x, z, 1)?.clean) return; T.normal(x, z, n); if (n.y < 0.8 || !open(x, z, s)) return;
      const sp = T.snow(x, z) > 0.5 ? 9 : T.dry(x, z) > 0.5 ? 8 : 7, y = T.height(x, z) - 0.1, v = r.range(0.82, 1.12), tint = sp === 8 ? [v * 1.05, v, v * 0.72] : sp === 9 ? [v, v, v] : [0.66 * v, 0.84 * v, 0.6 * v], k = sp + '_' + Math.floor((x + 512) / 256) + '_' + Math.floor((z + 512) / 256);
      if (!cells.has(k)) cells.set(k, { sp, list: [] }); cells.get(k).list.push({ x, y, z, s, yaw: r() * 6.28, tint }); this.addCol({ k: CYL, soft: true, thick: true, x, y: y + 0.95 * s, z, hx: 1.45 * s, hy: 1, hz: 1.42 * s, c: 1, s: 0, lay: L.GRASS });
    };
    const clump = (x, z, m) => { put(x, z); for (let i = 1; i < m; i++) { const a = r() * 6.28, d = 1.5 + Math.sqrt(i) * r.range(0.7, 1.3); put(x + Math.cos(a) * d, z + Math.sin(a) * d); } }, many = () => 2 + ((r() * 5) | 0);
    for (const s of SITES) { if (s.id.startsWith('base')) continue; const m = Math.round(4 + s.r * 0.2); for (let i = 0; i < m; i++) { const a = (i + r()) / m * 6.283, d = s.r * r.range(0.72, 1.3); clump(s.x + Math.cos(a) * d, s.z + Math.sin(a) * d, many()); } if (s.r > 40) for (let i = 0; i < 9; i++) { const a = r() * 6.28, d = s.r * r.range(0.15, 0.7); clump(s.x + Math.cos(a) * d, s.z + Math.sin(a) * d, 2); } }
    for (const l of T.roads) for (let i = 2; i < l.length - 2; i += 3) { const [x, z] = l[i], a = Math.atan2(l[i + 1][1] - z, l[i + 1][0] - x) + (r() < 0.5 ? 1.571 : -1.571), d = r.range(5.5, 10); clump(x + Math.cos(a) * d, z + Math.sin(a) * d, many()); }
    for (let i = 0; i < 150; i++) { const x = r.range(-430, 430), z = r.range(-400, 400); if (T.forest(x, z) > 0.75 && r() < 0.6) continue; clump(x, z, many()); }
    for (const { sp, list } of cells.values()) {
      const g = geos[sp].clone(), im = Object.assign(new THREE.InstancedMesh(g, this.folMat, list.length), { wg: 6 + sp }), tint = new Float32Array(list.length * 3); list.forEach((t, i) => { _q.setFromAxisAngle(_p.set(0, 1, 0), t.yaw); im.setMatrixAt(i, _m.compose(_p.set(t.x, t.y, t.z), _q, _s.setScalar(t.s))); tint.set(t.tint, i * 3); });
      g.setAttribute('iTint', new THREE.InstancedBufferAttribute(tint, 3)); im.computeBoundingSphere(); im.matrixAutoUpdate = false; this.scene.add(im); this.casters.push({ mesh: im, depth: foliageDepth() });
    }
  }
  /** Is this point inside brush? */
  hidden(x, y, z) { for (const c of this.grid[this._g(z) * GN + this._g(x)]) if (c.thick && (x - c.x) ** 2 + (y - c.y) ** 2 + (z - c.z) ** 2 < c.hx * c.hx) return true; return false; }
  nearSite(x, z, k) { for (const s of SITES) if ((x - s.x) ** 2 + (z - s.z) ** 2 < (s.r * k) ** 2) return s; return null; }
  _trees() {
    const T = this.t, M = MAP.cur, r = rng(777 + M.seed), geos = GEO.tree ||= treeGeos(), fm = foliageMat(), fd = foliageDepth(), cells = new Map(); this.treeGeos = geos; this.folMat = fm;
    const put = (sp, x, z, s, tint) => { const k = sp + '_' + Math.floor((x + 512) / 128) + '_' + Math.floor((z + 512) / 128); if (!cells.has(k)) cells.set(k, { sp, list: [] }); const y = T.height(x, z) - 0.12, tr = { id: this.trees.length, sp, x, y, z, s, yaw: r() * 6.28, tint, hp: TREE_HP * s, dead: false }; cells.get(k).list.push(tr); this.trees.push(tr);
      if (sp < 3) tr.col = this.addCol({ k: CYL, x, y: y + 5, z, hx: [0.24, 0.17, 0.2][sp] * s, hy: 5, hz: 0.3, c: 1, s: 0, lay: L.BARK, tree: tr }); else this.addCol({ k: CYL, soft: true, x, y: y + 0.6 * s, z, hx: 0.75 * s, hy: 0.8, hz: 1, c: 1, s: 0, lay: L.GRASS });
      if (sp < 3 && s > 0.8) this.cover.push({ x: x + 0.7, z, nx: -1, nz: 0, col: tr.col, by: -1 }, { x: x - 0.7, z, nx: 1, nz: 0, col: tr.col, by: -1 }); };
    const n = { x: 0, y: 1, z: 0 };
    for (let gz = -500; gz < 500; gz += 6.2) for (let gx = -500; gx < 500; gx += 6.2) {
      const x = gx + r.range(-2.7, 2.7), z = gz + r.range(-2.7, 2.7); if (T.path(x, z) > 0.12 || this.nearSite(x, z, 0.98)) { r(); continue; } T.normal(x, z, n); if (n.y < 0.76) continue;
      const f = T.forest(x, z), d = T.dry(x, z), s = T.snow(x, z), q = r();
      if (d > 0.5) { if (q < 0.028) put(2, x, z, r.range(0.75, 1.15), [1.05, 1, 0.7]); else if (q < 0.16) put(3, x, z, r.range(0.7, 1.4), [1, 1, 1]); }
      else if (q < f * (0.52 - s * 0.2) + 0.015) { const v = r.range(0.82, 1.2); if (s < 0.4 && r() < M.leaf) put(1, x, z, r.range(0.8, 1.2), [v, v * r.range(0.8, 1), v * 0.75]); else put(0, x, z, r.range(0.65, 1.3), [v, v, v * 0.95]); }
      else if (q > 0.93 && s < 0.6) put(4, x, z, r.range(0.7, 1.3), [0.72, 0.85, 0.68]);
    }
    for (const { sp, list } of cells.values()) {
      const g = geos[sp].clone(), im = Object.assign(new THREE.InstancedMesh(g, fm, list.length), { wg: 6 + sp }), tint = new Float32Array(list.length * 3);
      list.forEach((t, i) => { _q.setFromAxisAngle(_p.set(0, 1, 0), t.yaw); im.setMatrixAt(i, _m.compose(_p.set(t.x, t.y, t.z), _q, _s.setScalar(t.s))); tint.set(t.tint, i * 3); t.mesh = im; t.i = i; });
      g.setAttribute('iTint', new THREE.InstancedBufferAttribute(tint, 3)); im.computeBoundingSphere(); im.matrixAutoUpdate = false; this.scene.add(im); this.casters.push({ mesh: im, depth: fd });
      if (sp < 2) { const fg = geos[5 + sp].clone(); fg.setAttribute('iTint', g.attributes.iTint); const fi = new THREE.InstancedMesh(fg, fm, list.length); fi.instanceMatrix = im.instanceMatrix; fi.boundingSphere = im.boundingSphere; fi.matrixAutoUpdate = false; fi.visible = false; this.scene.add(fi); this.treeLod.push({ near: im, far: fi, x: Math.floor((list[0].x + 512) / 128) * 128 - 448, z: Math.floor((list[0].z + 512) / 128) * 128 - 448 }); }
      else this.small.push({ im, r: sp === 2 ? 1e9 : 150, x: Math.floor((list[0].x + 512) / 128) * 128 - 448, z: Math.floor((list[0].z + 512) / 128) * 128 - 448 });
    }
  }
}

function treeGeos() {
  const out = [], r = rng(31);
  const make = (fn) => {
    const P = [], Nn = [], Uv = [], S = [], A = [], I = [];
    const quad = (c, u, v, n, uv, sway, ao0, ao1) => { const b = P.length / 3; for (const [i, j] of [[0, -1], [1, -1], [1, 1], [0, 1]]) { P.push(c[0] + u[0] * i + v[0] * j, c[1] + u[1] * i + v[1] * j, c[2] + u[2] * i + v[2] * j); Nn.push(...(typeof n === 'function' ? n(P[P.length - 3], P[P.length - 2], P[P.length - 1]) : n)); Uv.push(uv[0] + uv[2] * i, uv[1] + uv[3] * (j * 0.5 + 0.5)); S.push(Math.max(sway * (0.4 + 0.6 * i), 0.002)); A.push(i ? ao1 : ao0); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    const trunk = (r0, r1, h, bx = 0, bz = 0, ox = 0, oy = 0, oz = 0, rep = 3) => { const b = P.length / 3, k = 6; for (let j = 0; j < 2; j++) for (let i = 0; i <= k; i++) { const a = i / k * 6.283, R = j ? r1 : r0; P.push(ox + Math.cos(a) * R + bx * j, oy + h * j, oz + Math.sin(a) * R + bz * j); Nn.push(Math.cos(a), 0.1, Math.sin(a)); Uv.push(0.52 + 0.46 * i / k, 0.52 + 0.46 * (j ? 1 : 0)); S.push(0); A.push(j ? 0.8 : 0.65); } for (let i = 0; i < k; i++) { const a = b + i, c = a + k + 1; I.push(a, c, a + 1, a + 1, c, c + 1); } void rep; };
    fn(quad, trunk);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(Uv, 2)); g.setAttribute('aSway', new THREE.Float32BufferAttribute(S, 1)); g.setAttribute('aAo', new THREE.Float32BufferAttribute(A, 1)); g.setIndex(I); out.push(g);
  };
  const pine = (tiers, per, wide, uvp) => (quad, trunk) => {
    trunk(0.24, 0.03, 12.6);
    for (let t = 0; t < tiers; t++) { const k = t / (tiers - 1), y = 1.7 + k * 10.6, len = 2.9 * Math.pow(1 - k, 0.8) + 0.5, n = k > 0.8 ? 3 : per; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + t * 1.13 + r() * 0.5, dr = -0.42 + k * 0.62 + r.range(-0.12, 0.12), roll = r.range(-0.5, 0.5), ca = Math.cos(a), sa = Math.sin(a), L2 = len * r.range(0.82, 1.15), w = L2 * wide * (1 + k * 0.3), cd = Math.cos(dr); quad([ca * 0.05, y, sa * 0.05], [ca * cd * L2, Math.sin(dr) * L2, sa * cd * L2], [-sa * Math.cos(roll) * w, Math.sin(roll) * w, ca * Math.cos(roll) * w], nrm(ca * 0.7, 0.8, sa * 0.7), uvp, 0.35 + k * 0.5, 0.5, 1); } }
    quad([0, 11.4, 0], [0, 1.9, 0], [0.5, 0, 0], [0, 1, 0], uvp, 0.9, 0.7, 1); quad([0, 11.4, 0], [0, 1.9, 0], [0, 0, 0.5], [0, 1, 0], uvp, 0.9, 0.7, 1);
  }, UVP = [0.004, 0.004, 0.492, 0.492];
  const nrm = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
  make(pine(17, 5, 0.58, UVP));
  const crown = (quad, n, cx, cy, cz, rx, ry, size, uv) => { for (let i = 0; i < n; i++) { const a = r() * 6.283, u = r.range(-1, 1), q = Math.sqrt(1 - u * u), k = r.range(0.45, 1), dx = Math.cos(a) * q, dz = Math.sin(a) * q, c = [cx + dx * rx * k, cy + u * ry * k, cz + dz * rx * k], b = r() * 6.283, e = r.range(-0.9, 0.9), s = size * r.range(0.8, 1.25), U1 = [Math.cos(b) * Math.cos(e) * s, Math.sin(e) * s, Math.sin(b) * Math.cos(e) * s], f = r() * 6.283; let V = nrm(Math.cos(f), Math.sin(f) * 0.8, 0.4); const dt = V[0] * U1[0] + V[1] * U1[1] + V[2] * U1[2]; V = nrm(V[0] - U1[0] * dt / (s * s), V[1] - U1[1] * dt / (s * s), V[2] - U1[2] * dt / (s * s)); quad([c[0] - U1[0] / 2, c[1] - U1[1] / 2, c[2] - U1[2] / 2], U1, [V[0] * s / 2, V[1] * s / 2, V[2] * s / 2], nrm(dx, u + 0.45, dz), uv, 0.5 + 0.3 * k, 0.5 + 0.45 * (u * 0.5 + 0.5) * k, 0.55 + 0.45 * (u * 0.5 + 0.5)); } };
  const clumps = (quad, m, per, cx, cy, cz, rx, ry, cr, size, uv, low = 0) => { for (let q = 0; q < m; q++) {
    const u = 1 - 2 * (q + 0.5) / m, a = q * 2.4 + r() * 0.5, w = Math.sqrt(1 - u * u), k = r.range(0.62, 0.95), X = cx + Math.cos(a) * w * rx * k, Y = Math.max(cy + u * ry * k, low), Z = cz + Math.sin(a) * w * rx * k, R = cr * r.range(0.8, 1.2);
    for (let i = 0; i < per; i++) { const b = r() * 6.283, v = r.range(-0.75, 1), p = Math.sqrt(1 - v * v), d = R * r.range(0.35, 1), c = [X + Math.cos(b) * p * d, Y + v * d * 0.8, Z + Math.sin(b) * p * d], s = size * r.range(0.75, 1.25), n0 = nrm(Math.cos(b) * p + r.range(-0.7, 0.7), v + r.range(-0.4, 0.8), Math.sin(b) * p + r.range(-0.7, 0.7)), t = r() * 6.283; let U1 = nrm(Math.cos(t), r.range(-0.5, 0.5), Math.sin(t)); const g = U1[0] * n0[0] + U1[1] * n0[1] + U1[2] * n0[2]; U1 = nrm(U1[0] - n0[0] * g, U1[1] - n0[1] * g, U1[2] - n0[2] * g); const V = [n0[1] * U1[2] - n0[2] * U1[1], n0[2] * U1[0] - n0[0] * U1[2], n0[0] * U1[1] - n0[1] * U1[0]], out = Math.min(1, Math.hypot((c[0] - cx) / rx, (c[1] - cy) / ry, (c[2] - cz) / rx)), ao = 0.3 + 0.5 * out * (d / R) + 0.2 * (v * 0.5 + 0.5);
      quad([c[0] - U1[0] * s / 2, c[1] - U1[1] * s / 2, c[2] - U1[2] * s / 2], U1.map((e) => e * s), V.map((e) => e * s / 2), (x, y, z) => nrm((x - X) * 1.1 + (x - cx) * 0.5 + n0[0] * 0.35, (y - Y) * 1.1 + (y - cy) * 0.5 + 0.35 + n0[1] * 0.35, (z - Z) * 1.1 + (z - cz) * 0.5 + n0[2] * 0.35), uv, 0.5 + 0.3 * out, ao, Math.min(1, ao + 0.12)); } } };
  const leaf = [0.504, 0.004, 0.492, 0.492];
  make((quad, trunk) => { trunk(0.17, 0.05, 7.6, 0.3, 0.1); trunk(0.07, 0.02, 2.6, 1.3, 0.5, 0.12, 3.6, 0); trunk(0.07, 0.02, 2.4, -1.1, -0.8, 0.16, 4.3, 0); trunk(0.05, 0.015, 1.9, 0.5, -1.2, 0.2, 5, 0); clumps(quad, 13, 11, 0.15, 6.2, 0, 2.25, 2.75, 1.15, 1.3, leaf); });
  make((quad, trunk) => { trunk(0.2, 0.09, 2.7, 0.35, 0.2); trunk(0.09, 0.03, 1.6, 1.5, 0.6, 0.35, 2.6, 0.2); trunk(0.09, 0.03, 1.5, -1.4, 0.3, 0.35, 2.6, 0.2); trunk(0.08, 0.03, 1.5, 0.2, -1.4, 0.35, 2.6, 0.2); clumps(quad, 11, 9, 0.3, 4.35, 0.1, 2.75, 0.75, 0.95, 1.2, leaf); });
  make((quad) => { for (let i = 0; i < 3; i++) { const a = i * 1.047 + 0.3, c = Math.cos(a), s = Math.sin(a), b = 1.15; quad([-c * b / 2, 0.55, -s * b / 2], [c * b, 0, s * b], [0, -0.62, 0], [0, 1, 0], [0.004, 0.504, 0.492, 0.492], 0.12, 0.8, 0.8); } });
  make((quad) => clumps(quad, 4, 6, 0, 0.6, 0, 0.55, 0.4, 0.5, 0.78, leaf, 0.3));
  // Distant versions, same order as the first two.
  make(pine(9, 3, 1.0, UVP)); make((quad, trunk) => { trunk(0.17, 0.05, 7.6, 0.3, 0.1); clumps(quad, 9, 3, 0.15, 6.2, 0, 2.1, 2.6, 1, 2.35, leaf); });
  // Thickets: leafy, dry scrub, young firs.
  make((quad) => { clumps(quad, 9, 8, 0, 1.3, 0, 1, 0.85, 0.62, 0.95, leaf); clumps(quad, 6, 6, 0, 0.5, 0, 1.15, 0.35, 0.55, 0.9, leaf, 0.3); clumps(quad, 5, 7, 0, 1.1, 0, 0.6, 0.55, 0.6, 0.9, leaf); });
  make((quad) => { for (let i = 0; i < 15; i++) { const a = r() * 6.283, q = Math.sqrt(r()) * 1.05, x = Math.cos(a) * q, z = Math.sin(a) * q, e = r() * 3.14, c = Math.cos(e), s = Math.sin(e), b = 1.35, h = r.range(0.8, 1.08); quad([x - c * b / 2, h - 0.05, z - s * b / 2], [c * b, 0, s * b], [0, -h, 0], [0, 1, 0], [0.004, 0.504, 0.492, 0.492], 0.2, 0.75, 0.85); } clumps(quad, 7, 7, 0, 1.15, 0, 0.92, 0.75, 0.55, 0.85, leaf); clumps(quad, 4, 6, 0, 0.95, 0, 0.5, 0.5, 0.55, 0.85, leaf); });
  make((quad) => { crown(quad, 30, 0, 1.25, 0, 1.08, 0.95, 1.6, UVP); crown(quad, 16, 0, 0.5, 0, 1.25, 0.4, 1.35, UVP); });
  return out;
}

// ----------------------------------------------------------------- site builder
class SiteBuilder {
  constructor(w, s) { this.w = w; this.s = s; this.r = rng(s.x * 31 + s.z * 17 + 99); this.by = [[], [], [], [], []]; this.y = s.y; }
  add(shape, x, y, z, sx, sy, sz, o = {}) { const p = this.w.piece(shape, this.s.x + x, this.y + y, this.s.z + z, sx, sy, sz, o.yaw || 0, { gy: this.y, ...o }); this.by[shape].push(p); return p; }
  finish() { this.by.forEach((l, i) => l.length && this.w.mesh(i, l, this.s.id + i)); }
  loot(x, y, z, tier = 1) { this.w.loot.push({ x: this.s.x + x, y: this.y + y, z: this.s.z + z, tier, site: this.s.id }); }
  /** Local frame: place children around (cx, cz) turned by yaw. */
  frame(cx, cz, yaw) { const c = Math.cos(yaw), s = Math.sin(yaw); return { yaw, at: (x, z) => [cx + x * c + z * s, cz - x * s + z * c] }; }

  wallRun(b, f, x0, z0, x1, z1, y0, h, o, holes) {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 1.5)), w = len / n, ax = Math.abs(x1 - x0) > Math.abs(z1 - z0), th = o.th || 0.24, tops = [];
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, lx = x0 + (x1 - x0) * t, lz = z0 + (z1 - z0) * t, [px, pz] = f.at(lx, lz), hole = holes && holes[i];
      const seg = (yy, hh, lay = o.lay) => { const p = this.add(BOX, px, yy + hh / 2, pz, ax ? w : th, hh, ax ? th : w, { yaw: f.yaw, lay, tint: o.tint, uv: o.uv, wall: true, cover: false }); p.bld = b; b.walls++; b.all.push(p); return p; };
      const trim = (yy, hh, ww) => { const p = this.add(BOX, px, yy, pz, ax ? ww : th + 0.08, hh, ax ? th + 0.08 : ww, { yaw: f.yaw, lay: L.PLANKS, tint: o.trim || [0.8, 0.8, 0.8], uv: 0.8, col: false }); p.bld = b; b.all.push(p); return p; };
      let top;
      if (hole === 'd' && y0 < 1) { const c = Math.cos(f.yaw), s = Math.sin(f.yaw); this.w.doors.push({ x: this.s.x + px, y: this.y + y0, z: this.s.z + pz, nx: ax ? s : c, nz: ax ? c : -s }); }
      if (hole === 'd') { top = seg(y0 + 2.15, h - 2.15); top.sup = [trim(y0 + 2.12, 0.1, w)]; }
      else if (hole === 'w') { const lo = seg(y0, 0.95); top = seg(y0 + 2.0, h - 2.0); const a = trim(y0 + 0.97, 0.08, w), c = trim(y0 + 1.98, 0.08, w); lo.sup = [a]; top.sup = [c]; }
      else { const lo = seg(y0, h / 2); top = seg(y0 + h / 2, h / 2); lo.sup = [top]; }
      if (b.prev) for (const q of b.prev) if (Math.hypot(q.x - this.s.x - px, q.z - this.s.z - pz) < 0.9) (q.sup ||= []).push(...(hole ? [] : [this.w.pieces[this.w.pieces.length - 2]]));
      tops.push(top);
    }
    b.tops.push(...tops);
  }
  /** A walkable building made of panels. `holes` per side: string of . w d */
  house(cx, cz, yaw, W, D, o = {}) {
    const f = this.frame(cx, cz, yaw), b = { walls: 0, broken: 0, all: [], tops: [], prev: null }, h = o.h || 2.9, st = o.st || 1, lay = o.lay ?? L.PLASTER, wo = { lay, tint: o.tint || [1, 1, 1], uv: o.uv || 0.35, th: o.th, trim: o.trim }, r = this.r, base = 0.14;
    const P = (x, y, z, sx, sy, sz, q = {}) => { const [px, pz] = f.at(x, z); const p = this.add(q.shape ?? BOX, px, y, pz, sx, sy, sz, { yaw: yaw + (q.ry || 0), ...q }); p.bld = b; b.all.push(p); return p; };
    P(0, base - 0.6, 0, W + 0.3, 1.2, D + 0.3, { lay: o.floor ?? L.CONCRETE, tint: [0.8, 0.8, 0.8], uv: 0.3, hp: 1e9, floor: true });
    const nx = Math.round(W / 1.5), nz = Math.round((D - 0.48) / 1.5), side = (n, spec) => { const a = {}; if (spec) for (const [k, v] of Object.entries(spec)) a[+k < 0 ? n + +k : +k] = v; else for (let i = 1; i < n - 1; i += 2) if (r() < 0.75) a[i] = 'w'; open.push(a); return a; }, open = [], decks = [];
    for (let s = 0; s < st; s++) {
      const y = base + s * (h + 0.2); if (s) { b.prev = b.tops; b.tops = []; }
      const H = o.holes && o.holes[s] || [];
      this.wallRun(b, f, -W / 2, -D / 2 + 0.12, W / 2, -D / 2 + 0.12, y, h, wo, side(nx, H[0] || (s ? null : { [nx >> 1]: 'd', 0: 'w', '-1': 'w' })));
      this.wallRun(b, f, -W / 2, D / 2 - 0.12, W / 2, D / 2 - 0.12, y, h, wo, side(nx, H[1] || (s ? null : { 1: 'd', '-2': 'w' })));
      this.wallRun(b, f, -W / 2 + 0.12, -D / 2 + 0.24, -W / 2 + 0.12, D / 2 - 0.24, y, h, wo, side(nz, H[2]));
      this.wallRun(b, f, W / 2 - 0.12, -D / 2 + 0.24, W / 2 - 0.12, D / 2 - 0.24, y, h, wo, side(nz, H[3]));
      if (s < st - 1) { // Upper floor with a stairwell along the +x wall, and the stairs that reach it.
        const sw = 1.35, run = 4.2, fy = y + h + 0.1, fl = { lay: L.PLANKS, uv: 0.4, cover: false }, zEnd = D / 2 - 0.4;
        const n = Math.max(2, Math.round((W - 0.5 - sw) / 2.2)), cw = (W - 0.5 - sw) / n, slabs = [];
        for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) slabs.push(P(-W / 2 + 0.25 + cw * (i + 0.5) - (i ? 0 : 0.04), fy, (j - 0.5) * (D - 0.4) / 2, cw + (i ? 0 : 0.08), 0.2, (D - 0.4) / 2, fl));
        const hz = zEnd - run - 0.9; if (hz > -D / 2 + 0.4) slabs.push(P(W / 2 - 0.22 - sw / 2, fy, (-D / 2 + 0.2 + hz) / 2, sw + 0.06, 0.2, hz + D / 2 - 0.2, fl));
        const bm = { lay: lay === L.PLANKS ? L.PLANKS : L.CONCRETE, uv: 0.5, cover: false, tint: lay === L.ADOBE ? [1.05, 0.88, 0.68] : [0.9, 0.88, 0.84] }, bn = Math.max(1, Math.round(W / 3)), bk = Math.max(1, Math.round((D - 0.5) / 3)); for (const e of [-1, 1]) { for (let i = 0; i < bn; i++) slabs.push(P(-W / 2 + W * (i + 0.5) / bn, fy, e * (D / 2 - 0.12), W / bn, 0.21, 0.27, bm)); for (let i = 0; i < bk; i++) slabs.push(P(e * (W / 2 - 0.12), fy, -(D - 0.5) / 2 + (D - 0.5) * (i + 0.5) / bk, 0.27, 0.21, (D - 0.5) / bk, bm)); }
        for (const q of slabs) { const near = b.tops.filter((t2) => Math.hypot(t2.x - q.x, t2.z - q.z) < Math.max(W, D) * 0.6); q.needs = q.need0 = Math.max(near.length, 1); for (const t2 of near) (t2.sup ||= []).push(q); } decks.push(slabs);
        const steps = Math.ceil((h + 0.2) / 0.26); for (let i = 0; i < steps; i++) { const top = (i + 1) * (h + 0.2) / steps; P(W / 2 - 0.25 - sw / 2, y + top - 0.09, zEnd - (i + 0.5) * run / steps, sw - 0.05, 0.18, run / steps + 0.06, { lay: L.PLANKS, uv: 0.6, cover: false }); }
        P(W / 2 - 0.25 - sw - 0.03, fy + 0.6, zEnd - run / 2 + 0.2, 0.06, 0.9, run - 0.6, { lay: L.PLANKS, uv: 0.8, cover: false });
      }
    }
    const topY = base + st * h + (st - 1) * 0.2, roof = [];
    if (o.roof === 'flat') {
      const n = Math.max(1, Math.round(W / 2.6)), m = Math.max(1, Math.round(D / 2.6)); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) roof.push(P(-W / 2 + W * (i + 0.5) / n, topY + 0.12, -D / 2 + D * (j + 0.5) / m, W / n, 0.24, D / m, { lay, tint: wo.tint, uv: 0.35, cover: false }));
      const pp = (x, z, sx, sz) => roof.push(P(x, topY + 0.5, z, sx, 0.52, sz, { lay, tint: wo.tint, uv: 0.35, cover: false })); for (let i = 0; i < n; i++) { const x = -W / 2 + W * (i + 0.5) / n; pp(x, -D / 2 + 0.12, W / n, 0.24); pp(x, D / 2 - 0.12, W / n, 0.24); } for (let j = 0; j < m; j++) { const z = -D / 2 + D * (j + 0.5) / m, dz = D / m - (m === 1 ? 0.48 : 0.24); pp(-W / 2 + 0.12, z, 0.24, dz); pp(W / 2 - 0.12, z, 0.24, dz); }
    } else if (o.roof !== 'none') {
      const lx = W >= D, len = (lx ? W : D) + 0.8, wid = (lx ? D : W) + 1.0, rh = o.rh || wid * 0.36, n = Math.max(2, Math.round(len / 2.8));
      for (let i = 0; i < n; i++) { const t = -len / 2 + len * (i + 0.5) / n; roof.push(P(lx ? t : 0, topY + rh / 2, lx ? 0 : t, wid, rh, len / n, { shape: PRISM, ry: lx ? Math.PI / 2 : 0, lay: o.roofLay ?? L.TILES, tint: o.roofTint || [1, 1, 1], uv: 0.4 })); }
      if (o.chimney !== false) { const c = P(W * 0.28, topY + rh * 0.7, D * 0.12, 0.6, rh * 1.2, 0.6, { lay: L.BRICK, uv: 0.5, cover: false }); roof[lx ? n - 1 : n >> 1].sup = [c]; }
    }
    for (const q of roof) { const near = b.tops.filter((t2) => Math.hypot(t2.x - q.x, t2.z - q.z) < Math.max(3.2, Math.min(W, D) * 0.62)); q.needs = q.need0 = Math.max(near.length, 1); for (const t2 of near) (t2.sup ||= []).push(q); }
    const dressed = !o.holes && W * D > 17; if (dressed) this.dress(P, W, D, st, h, base, lay, open, decks, roof, 0.13 + (o.th || 0.24) / 2, o.roof !== 'flat');
    return { f, P, base, h, b, dressed };
  }
  /** What people left behind. Its own dice, so the rest of the zone does not move. open: holes in the four walls of each storey. */
  dress(P, W, D, st, h, base, lay, open, decks, roof, off, home) {
    this.homes = (this.homes || 0) + 1; const r = rng((Math.abs(this.s.x * 131 + this.s.z * 257) | 0) + this.homes * 7919), nx = Math.round(W / 1.5), nz = Math.round((D - 0.48) / 1.5), army = lay === L.CONCRETE || lay === L.CORRUGATED, mud = lay === L.ADOBE, no = { col: false }, WD = L.PLANKS, MT = L.METAL, CL = L.BURLAP;
    const hang = (list, m) => { let b = null, d = 1e9; for (const q of list) { const e = (q.x - m.x) ** 2 + (q.z - m.z) ** 2; if (e < d) { d = e; b = q; } } if (b) (b.sup ||= []).push(m); }, pick = (l) => l[(r() * l.length) | 0], cloth = () => pick([[0.62, 0.7, 0.5], [0.5, 0.62, 0.85], [0.95, 0.42, 0.34], [1, 0.86, 0.6], [0.85, 0.85, 0.82]]);
    if (home && !mud && !army) P(0, base + 0.007, 0, W - off * 2 + 0.02, 0.014, D - off * 2 + 0.02, { lay: WD, uv: 0.45, tint: [0.78, 0.68, 0.58], col: false });
    for (let s = 0; s < st; s++) {
      const Y = base + s * (h + 0.2) + (home && !mud && !army && !s ? 0.014 : 0), sd = open.slice(s * 4, s * 4 + 4), spots = [], step = [W / nx, W / nx, (D - 0.48) / nz, (D - 0.48) / nz];
      for (let k = 0; k < 4; k++) { if (k === 3 && st > 1) continue; const n = k < 2 ? nx : nz; for (let i = 0; i < n; i++) {
        const c = k < 2 ? -W / 2 + (i + 0.5) * step[k] : -D / 2 + 0.24 + (i + 0.5) * step[k]; if (sd[k][i] === 'd' || (n > 4 && (sd[k][i - 1] === 'd' || sd[k][i + 1] === 'd'))) continue;
        if (k > 1) { if (!i || i === n - 1) continue; } else { const e = k ? nz - 1 : 0; if ((!i && sd[2][e] === 'd') || (i === n - 1 && sd[3][e] === 'd') || (st > 1 && c > W / 2 - 2.5)) continue; } spots.push({ k, i, c, win: sd[k][i] === 'w', used: false }); } }
      for (let i = spots.length - 1; i > 0; i--) { const j = (r() * (i + 1)) | 0; [spots[i], spots[j]] = [spots[j], spots[i]]; }
      const want = army ? (s ? ['cot', 'locker', 'cot', 'chest', 'desk'] : ['desk', 'locker', 'shelf', 'cot', 'chest', 'locker', 'cot', 'desk']) : mud ? ['shelf', 'jars', 'bed', 'chest', 'table', 'jars', 'bed'] : s ? ['bed', 'wardrobe', 'chest', 'bed', 'table'] : ['stove', 'table', 'shelf', 'cupboard', 'wardrobe', 'bed', 'chest', 'shelf'];
      let left = clamp(Math.round(W * D / 10), 2, s ? 4 : 7);
      for (const kind of want) {
        if (left <= 0) break; const tall = kind === 'wardrobe' || kind === 'shelf' || kind === 'locker' || kind === 'stove', long = kind === 'bed' || kind === 'cot'; let sp = null, two = null; for (const q of spots) { if (q.used || (tall && q.win)) continue; if (long) { two = spots.find((e) => e.k === q.k && e.i === q.i + 1 && !e.used); if (!two) continue; } sp = q; break; } if (!sp) continue; sp.used = true; if (two) two.used = true; left--;
        const c = sp.c + (two ? step[sp.k] / 2 : 0), A = (u, y, v, su, sy, sv, q = {}) => { const e = sp.k & 1 ? 1 : -1; return sp.k < 2 ? P(c + u, Y + y, e * (D / 2 - off - v), su, sy, sv, q) : P(e * (W / 2 - off - v), Y + y, c + u, sv, sy, su, q); }, a = [], tins = (y, v, n, span) => { for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * span / n + r.range(-0.03, 0.03); if (r() < 0.62) { const q = r.range(0.08, 0.13); a.push(A(u, y + q * 0.65, v, q, q * 1.3, q, { shape: CYL, lay: MT, uv: 2, tint: pick([[1.6, 0.5, 0.4], [0.7, 0.9, 0.7], [1.3, 1.25, 1.1], [0.5, 0.6, 0.75]]), ...no })); } else { const q = r.range(0.14, 0.22); a.push(A(u, y + q / 2, v, q, q, 0.15, { lay: CL, uv: 2, tint: cloth(), ...no })); } } };
        let m; const oak = pick([[0.72, 0.56, 0.42], [0.88, 0.76, 0.62], [0.6, 0.47, 0.37], [0.8, 0.85, 0.78]]);
        if (kind === 'table' || kind === 'desk') { const t = kind === 'desk' ? [0.7, 0.78, 0.62] : oak; m = A(0, 0.75, 0.4, 1.25, 0.05, 0.7, { lay: WD, uv: 0.8, tint: t, cover: false }); for (const e of [-1, 1]) a.push(A(e * 0.56, 0.36, 0.4, 0.05, 0.73, 0.62, { lay: WD, uv: 0.8, tint: t, ...no })); a.push(A(r.range(-0.3, 0.3), 0.23, 0.98, 0.33, 0.46, 0.33, { shape: CYL, lay: WD, uv: 1.4, tint: oak, ...no })); if (kind === 'desk') { a.push(A(-0.32, 0.9, 0.24, 0.42, 0.25, 0.26, { lay: MT, uv: 1.5, tint: [0.62, 0.74, 0.5], ...no }), A(-0.48, 1.25, 0.2, 0.012, 0.5, 0.012, { shape: CYL, lay: MT, tint: [0.3, 0.3, 0.3], ...no }), A(0.2, 0.78, 0.42, 0.3, 0.008, 0.21, { lay: L.PLASTER, tint: [1.5, 1.48, 1.35], ...no }), A(0.4, 0.782, 0.5, 0.21, 0.008, 0.3, { lay: L.PLASTER, tint: [1.4, 1.36, 1.2], ...no })); } else tins(0.775, 0.36, 2, 0.7); }
        else if (long) { const g = kind === 'cot', L2 = 1.92; m = A(0, g ? 0.4 : 0.2, 0.46, L2, g ? 0.05 : 0.34, 0.86, { lay: g ? CL : WD, uv: 0.8, tint: g ? [0.6, 0.68, 0.48] : oak, cover: false }); if (g) for (const e of [-0.85, 0, 0.85]) for (const q of [0.08, 0.84]) a.push(A(e, 0.19, q, 0.035, 0.38, 0.035, { shape: CYL, lay: MT, tint: [0.6, 0.62, 0.6], ...no })); else a.push(A(-L2 / 2 - 0.02, 0.5, 0.46, 0.05, 0.92, 0.88, { lay: WD, uv: 0.8, tint: oak, ...no }), A(0, 0.43, 0.46, L2 - 0.05, 0.14, 0.82, { lay: CL, uv: 1.2, tint: [1.35, 1.32, 1.22], ...no })); const y = g ? 0.44 : 0.52; a.push(A(0.24, y, 0.47, 1.35, 0.045, 0.88, { lay: CL, uv: 1.2, tint: g ? [0.5, 0.56, 0.42] : cloth(), ...no }), A(-0.72, y + 0.05, 0.46, 0.34, 0.13, 0.56, { shape: BAG, lay: CL, uv: 1.4, tint: [1.4, 1.38, 1.3], ...no })); }
        else if (kind === 'wardrobe') { m = A(0, 0.95, 0.28, 1.06, 1.9, 0.52, { lay: WD, uv: 0.7, tint: oak, cover: false }); a.push(A(0, 1.93, 0.29, 1.14, 0.06, 0.6, { lay: WD, uv: 0.8, tint: oak, ...no }), A(0, 0.98, 0.543, 0.014, 1.72, 0.012, { lay: MT, tint: [0.08, 0.07, 0.06], ...no })); for (const e of [-1, 1]) a.push(A(e * 0.07, 0.98, 0.555, 0.022, 0.12, 0.026, { lay: MT, tint: [0.7, 0.62, 0.42], ...no })); }
        else if (kind === 'locker') { m = A(0, 0.93, 0.26, 0.92, 1.86, 0.47, { lay: MT, uv: 0.8, tint: [0.74, 0.92, 0.8], cover: false }); a.push(A(0, 0.93, 0.5, 0.012, 1.8, 0.01, { lay: MT, tint: [0.1, 0.1, 0.1], ...no })); for (const e of [-1, 1]) for (let i = 0; i < 3; i++) a.push(A(e * 0.23, 1.5 + i * 0.06, 0.498, 0.24, 0.016, 0.01, { lay: MT, tint: [0.12, 0.14, 0.13], ...no })); }
        else if (kind === 'shelf') { m = A(0, 0.26, 0.2, 1.1, 0.52, 0.36, { lay: WD, uv: 0.8, tint: oak, cover: false }); for (const e of [-1, 1]) a.push(A(e * 0.535, 1.18, 0.17, 0.03, 1.32, 0.3, { lay: WD, uv: 0.8, tint: oak, ...no })); a.push(A(0, 1.18, 0.02, 1.06, 1.32, 0.02, { lay: WD, uv: 0.8, tint: oak.map((e) => e * 0.7), ...no })); for (const y of [0.98, 1.4, 1.82]) a.push(A(0, y, 0.17, 1.06, 0.028, 0.3, { lay: WD, uv: 0.8, tint: oak, ...no })); tins(0.52, 0.2, 3, 0.95); tins(0.994, 0.17, 3 + ((r() * 2) | 0), 0.95); tins(1.414, 0.17, 2 + ((r() * 3) | 0), 0.95); }
        else if (kind === 'stove') { m = A(0, 0.4, 0.36, 0.64, 0.74, 0.52, { lay: MT, uv: 0.9, tint: [0.34, 0.33, 0.34], cover: false }); a.push(A(0, 0.78, 0.36, 0.7, 0.04, 0.58, { lay: MT, uv: 0.9, tint: [0.24, 0.24, 0.25], ...no }), A(0.16, (h + 0.76) / 2, 0.2, 0.13, h - 0.78, 0.13, { shape: CYL, lay: MT, uv: 0.9, tint: [0.36, 0.35, 0.35], ...no }), A(-0.02, 0.48, 0.625, 0.32, 0.26, 0.02, { lay: MT, tint: [0.15, 0.15, 0.16], ...no }), A(-0.14, 0.87, 0.4, 0.25, 0.15, 0.25, { shape: CYL, lay: MT, uv: 1.4, tint: [1.1, 1.05, 1], ...no })); for (let i = 0; i < 4; i++) a.push(A(0.55 + (i & 1) * 0.14, 0.07 + (i >> 1) * 0.13, 0.3, 0.12, 0.12, 0.42, { lay: L.BARK, uv: 1.2, ...no })); }
        else if (kind === 'cupboard') { m = A(0, 0.42, 0.28, 1.25, 0.82, 0.5, { lay: WD, uv: 0.8, tint: [1.02, 1.08, 1], cover: false }); a.push(A(0, 0.85, 0.29, 1.32, 0.045, 0.56, { lay: WD, uv: 0.8, tint: [0.6, 0.5, 0.42], ...no }), A(0, 0.42, 0.533, 0.012, 0.74, 0.01, { lay: MT, tint: [0.1, 0.09, 0.08], ...no }), A(0.32, 0.93, 0.28, 0.36, 0.11, 0.36, { shape: CYL, lay: MT, uv: 1.2, tint: [1.4, 1.42, 1.4], ...no })); tins(0.872, 0.24, 2, 0.5); }
        else if (kind === 'chest') { const t = army ? [0.55, 0.66, 0.44] : oak; m = A(0, 0.23, 0.3, 0.95, 0.46, 0.48, { lay: WD, uv: 0.9, tint: t, cover: false }); for (const e of [-1, 1]) a.push(A(e * 0.3, 0.235, 0.3, 0.05, 0.48, 0.5, { lay: MT, tint: [0.3, 0.3, 0.29], ...no })); if (army && r() < 0.6) a.push(A(0.06, 0.62, 0.3, 0.82, 0.32, 0.4, { lay: WD, uv: 0.9, tint: t, ...no })); }
        else { m = A(-0.28, 0.32, 0.28, 0.42, 0.64, 0.42, { shape: CYL, lay: L.ADOBE, uv: 0.9, tint: [0.95, 0.68, 0.5], cover: false }); a.push(A(-0.28, 0.68, 0.28, 0.24, 0.1, 0.24, { shape: CYL, lay: L.ADOBE, uv: 1.2, tint: [0.85, 0.6, 0.45], ...no }), A(0.22, 0.21, 0.24, 0.32, 0.42, 0.32, { shape: CYL, lay: L.ADOBE, uv: 1, tint: [1.1, 0.86, 0.66], ...no }), A(0.52, 0.13, 0.32, 0.24, 0.26, 0.24, { shape: CYL, lay: L.ADOBE, uv: 1.2, tint: [0.8, 0.55, 0.42], ...no })); }
        m.sup = a; if (s) hang(decks[s - 1], m);
      }
      const off2 = st > 1 ? -0.7 : 0, flat = []; if (!army || r() < 0.3) flat.push(P(off2, Y + 0.006, r.range(-0.3, 0.3), Math.min(2.3, W * 0.3), 0.012, Math.min(1.6, D * 0.26), { lay: CL, uv: 0.9, tint: pick([[1, 0.36, 0.28], [0.62, 0.5, 0.42], [0.45, 0.55, 0.75], [1.1, 0.8, 0.45]]), ry: r.range(-0.12, 0.12), ...no }));
      for (let i = 0; i < 5; i++) flat.push(P(r.range(-W / 2 + 0.8, W / 2 - (st > 1 ? 2.4 : 0.8)), Y + 0.004 + i * 0.0015, r.range(-D / 2 + 0.8, D / 2 - 0.8), r.range(0.12, 0.3), 0.006, r.range(0.09, 0.22), { lay: r() < 0.6 ? L.PLASTER : WD, uv: 1.6, tint: pick([[1.4, 1.36, 1.2], [0.8, 0.75, 0.66], [1.1, 0.9, 0.7]]), ry: r() * 3, ...no })); if (s) for (const q of flat) hang(decks[s - 1], q);
      const shade = P(off2, Y + h - 0.56, 0, 0.36, 0.12, 0.36, { shape: CYL, lay: MT, uv: 1, tint: [0.42, 0.5, 0.44], ...no }); shade.sup = [P(off2, Y + h - 0.25, 0, 0.018, 0.5, 0.018, { shape: CYL, lay: MT, tint: [0.12, 0.12, 0.12], ...no }), P(off2, Y + h - 0.64, 0, 0.07, 0.1, 0.07, { shape: CYL, lay: L.PLASTER, uv: 2, tint: [1.6, 1.55, 1.35], ...no })]; hang(s < st - 1 ? decks[s] : roof, shade);
    }
  }
  furnish(H, W, D, n = 4) { const r = this.r; if (H.dressed) { for (let i = 0; i < n * 3; i++) r(); return; } for (let i = 0; i < n; i++) { const x = r.range(-W / 2 + 1, W / 2 - 1.9), z = r.range(-D / 2 + 1.6, D / 2 - 1.3), k = r(); if (k < 0.35) { H.P(x, H.base + 0.76, z, 1.4, 0.07, 0.8, { lay: L.PLANKS, uv: 0.7, cover: false }); for (const [a, c] of [[-0.6, -0.3], [0.6, -0.3], [-0.6, 0.3], [0.6, 0.3]]) H.P(x + a, H.base + 0.37, z + c, 0.07, 0.74, 0.07, { lay: L.PLANKS, col: false }); } else if (k < 0.65) H.P(x, H.base + 0.5, z, 1, 1, 0.5, { lay: L.PLANKS, uv: 0.7, tint: [0.8, 0.7, 0.6], cover: false }); else H.P(x, H.base + 0.27, z, 0.95, 0.4, 1.9, { lay: L.BURLAP, tint: [0.8, 0.85, 0.8], cover: false }); } }

  crate(x, z, s = 1, y = 0, yaw) { this.add(BOX, x, y + s / 2, z, s, s, s, { yaw: yaw ?? this.r() * 1.5, lay: L.PLANKS, uv: 0.75, tint: [0.95, 0.85, 0.7] }); }
  barrel(x, z, red) { this.add(CYL, x, 0.46, z, 0.62, 0.92, 0.62, { lay: L.METAL, tint: red ? [1.9, 0.38, 0.24] : [0.75, 0.95, 1.1], uv: 0.8, hp: red ? 60 : 200, boom: red ? 1 : 0 }); }
  bags(x, z, yaw, n = 4, rows = 3) { const f = this.frame(x, z, yaw), r = this.r; for (let j = 0; j < rows; j++) for (let i = 0; i < n - (j & 1); i++) { const [px, pz] = f.at((i - (n - 1) / 2 + (j & 1) * 0.5) * 0.72, r.range(-0.03, 0.03)), v = r.range(0.82, 1.1); this.add(BAG, px, 0.14 + j * 0.27, pz, 0.76, 0.31, 0.44, { yaw: yaw + r.range(-0.05, 0.05), lay: L.BURLAP, uv: 1.4, tint: [v, v, v * 0.95], cover: j === 2, hp: 150 }); } }
  hesco(x, z, yaw, n = 3, h = 1.4) { const f = this.frame(x, z, yaw); for (let i = 0; i < n; i++) { const [px, pz] = f.at((i - (n - 1) / 2) * 1.2, 0); this.add(BOX, px, h / 2, pz, 1.2, h, 1.1, { yaw, lay: L.BURLAP, uv: 0.7, tint: [0.88, 0.86, 0.8], hp: 900 }); this.add(BAG, px, h + 0.02, pz, 1.06, 0.3, 1.0, { yaw, lay: L.SAND, uv: 0.8, col: false }); } }
  jersey(x, z, yaw, n = 2) { const f = this.frame(x, z, yaw); for (let i = 0; i < n; i++) { const [px, pz] = f.at((i - (n - 1) / 2) * 2.05, 0); const a = this.add(BOX, px, 0.18, pz, 2, 0.36, 0.62, { yaw, lay: L.CONCRETE, uv: 0.5, cover: false }), b = this.add(BOX, px, 0.66, pz, 2, 0.62, 0.3, { yaw, lay: L.CONCRETE, uv: 0.5, cover: true, hp: 380 }); a.sup = [b]; } }
  fence(x0, z0, x1, z1, o = {}) { const len = Math.hypot(x1 - x0, z1 - z0), n = Math.round(len / 2.2), yaw = -Math.atan2(z1 - z0, x1 - x0), T = this.w.t; for (let i = 0; i < n; i++) { if (o.gap && Math.abs(i - o.gap) < 1.1) continue; const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, y = T.height(this.s.x + x, this.s.z + z) - this.y; if (o.metal) this.add(BOX, x, y + 0.95, z, len / n, 1.9, 0.07, { yaw, lay: L.CORRUGATED, uv: 0.5, tint: o.tint }); else { const p = this.add(BOX, x - Math.cos(yaw) * len / n / 2, y + 0.6, z + Math.sin(yaw) * len / n / 2, 0.13, 1.35, 0.13, { yaw, lay: L.PLANKS, cover: false }); p.sup = [0.45, 0.95].map((q) => this.add(BOX, x, y + q, z, len / n, 0.13, 0.05, { yaw, lay: L.PLANKS, uv: 0.8, cover: false, hp: 40 })); } } }
  tent(x, z, yaw) { const f = this.frame(x, z, yaw); for (let i = 0; i < 2; i++) { const [a, b] = f.at(0, (i - 0.5) * 2.4); this.add(PRISM, a, 1.15, b, 3.6, 2.3, 2.4, { yaw, lay: L.BURLAP, uv: 0.6, tint: [0.62, 0.68, 0.5], hp: 160, cloth: 1 }); } }
  container(x, z, yaw, tint, y = 0) { this.add(BOX, x, y + 1.3, z, 6.1, 2.6, 2.44, { yaw, lay: L.CORRUGATED, uv: 0.4, tint, hp: 2600, cover: false }); }
  truck(x, z, yaw, tint = [0.55, 0.62, 0.45], wreck = false) { const f = this.frame(x, z, yaw), A = (lx, y, lz, sx, sy, sz, o = {}) => { const [a, b] = f.at(lx, lz); return this.add(o.shape ?? BOX, a, y, b, sx, sy, sz, { yaw, lay: L.METAL, tint, uv: 0.5, hp: 1500, cover: false, ...o }); }; if (wreck) tint = [0.42, 0.33, 0.27];
    A(0, 0.85, 0, 6.2, 0.3, 1.9); A(2.35, 1.75, 0, 1.5, 1.5, 2.2); A(3.35, 1.3, 0, 0.8, 0.75, 1.9); A(2.7, 2.05, 0, 0.86, 0.55, 2.22, { lay: L.METAL, tint: [0.12, 0.14, 0.16], col: false }); A(-1.0, 1.35, 1.1, 4.2, 0.7, 0.08); A(-1.0, 1.35, -1.1, 4.2, 0.7, 0.08); if (!wreck) A(-1.0, 2.3, 0, 4.2, 1.3, 2.25, { lay: L.BURLAP, tint: [0.6, 0.66, 0.48], hp: 200, cloth: 1 });
    for (const lx of [2.6, -1.2, -2.5]) for (const s of [-1, 1]) A(lx, 0.5, s * 0.95, 1.0, 0.34, 1.0, { shape: CYL, rx: Math.PI / 2, col: false, tint: [0.2, 0.2, 0.2], lay: L.BURLAP }); A(0.0, 0.45, 0, 6.0, 0.6, 1.7, { col: true, tint: [0.2, 0.2, 0.2] }); }
  car(x, z, yaw, tint) { const f = this.frame(x, z, yaw), A = (lx, y, lz, sx, sy, sz, o = {}) => { const [a, b] = f.at(lx, lz); this.add(o.shape ?? BOX, a, y, b, sx, sy, sz, { yaw, lay: L.METAL, tint, uv: 0.5, hp: 800, cover: false, ...o }); }; A(0, 0.66, 0, 4.1, 0.62, 1.7, { cover: true, shape: BAG }); A(-0.25, 1.18, 0, 2.2, 0.56, 1.45, { shape: BAG }); A(-0.25, 1.2, 0, 2.0, 0.36, 1.5, { tint: [0.13, 0.15, 0.17], col: false }); for (const lx of [1.25, -1.25]) for (const s of [-1, 1]) A(lx, 0.33, s * 0.78, 0.66, 0.24, 0.66, { shape: CYL, rx: Math.PI / 2, col: false, tint: [0.2, 0.2, 0.2], lay: L.BURLAP }); }
  tower(x, z, yaw, h = 5.2, lay = L.PLANKS) { const f = this.frame(x, z, yaw), b = { walls: 0, broken: 0, all: [], tops: [] }, A = (lx, y, lz, sx, sy, sz, o = {}) => { const [a, c] = f.at(lx, lz); const p = this.add(o.shape ?? BOX, a, y, c, sx, sy, sz, { yaw, lay, uv: 0.6, cover: false, ...o }); p.bld = b; b.all.push(p); return p; };
    const legs = []; for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const p = A(i * 1.15, h / 2, j * 1.15, 0.22, h, 0.22, { wall: true, hp: 130 }); b.walls++; legs.push(p); }
    const deck = [A(0, h + 0.08, 0, 2.9, 0.16, 2.9), A(0, h + 0.75, -1.4, 2.9, 0.95, 0.08), A(-1.4, h + 0.75, 0, 0.08, 0.95, 2.7), A(1.4, h + 0.75, 0, 0.08, 0.95, 2.7), A(0, h + 2.7, 0, 3.4, 0.7, 3.4, { shape: PRISM, lay: L.CORRUGATED })]; for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) deck.push(A(i * 1.3, h + 1.35, j * 1.3, 0.12, 2.2, 0.12)); for (const p of deck) { p.needs = p.need0 = 4; for (const l of legs) (l.sup ||= []).push(p); }
    const n = Math.ceil((h + 0.16) / 0.27); for (let i = 0; i < n; i++) A(0, (i + 1) * (h + 0.16) / n - 0.08, 1.5 + (n - 1 - i) * 0.3 + 0.12, 0.95, 0.14, 0.34, { hp: 60 }); this.loot(f.at(0, 0)[0], h + 0.16, f.at(0, 0)[1], 2); }
  logs(x, z, yaw, n = 4) { let y = 0.24; for (let r = n; r > 0; r--) { for (let i = 0; i < r; i++) { const f = this.frame(x, z, yaw), [a, b] = f.at(0, (i - (r - 1) / 2) * 0.5); this.add(CYL, a, y, b, 0.48, 5, 0.48, { yaw, rz: Math.PI / 2, lie: true, lay: L.BARK, uv: 0.7, hp: 260, cover: false }); } y += 0.43; } }
}

const WH = [1.0, 0.98, 0.94], OCH = [1.06, 0.92, 0.7], BLU = [0.72, 0.84, 0.94], GRN = [0.75, 0.86, 0.72];
const BUILD = {
  mill(b) {
    // Open sawmill shed: posts, saw table, tin roof.
    const f = b.frame(4, -6, 0), bl = { walls: 0, broken: 0, all: [], tops: [] }, posts = [];
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { const p = b.add(BOX, -10 + i * 5 + 4, 2.1, -6 + s * 4.6, 0.28, 4.2, 0.28, { lay: L.PLANKS, wall: true, hp: 120, cover: false }); p.bld = bl; bl.walls++; bl.all.push(p); posts.push(p); }
    for (let i = 0; i < 5; i++) { const p = b.add(PRISM, 4 - 9.2 + i * 4.6, 5.2, -6, 11, 2.0, 4.6, { yaw: Math.PI / 2, lay: L.CORRUGATED, uv: 0.35, tint: [0.95, 0.8, 0.72] }); p.needs = p.need0 = 4; p.bld = bl; bl.all.push(p); for (const q of posts) if (Math.abs(q.x - p.x) < 5.2) (q.sup ||= []).push(p); }
    b.add(BOX, 4, 0.5, -6, 9, 1.0, 1.4, { lay: L.METAL, uv: 0.5 }); b.add(CYL, 5, 1.1, -6, 1.5, 0.05, 1.5, { rx: Math.PI / 2, lay: L.METAL, tint: [1.6, 1.6, 1.6], col: false }); b.loot(0, 0, -4.2, 2); b.loot(9, 0, -7.4, 2); void f;
    let H = b.house(-20, -16, 0.12, 9, 7.5, { st: 2, tint: WH }); b.furnish(H, 9, 7.5); b.loot(-20, 0.2, -16, 1); b.loot(-22, 3.3, -17, 2);
    H = b.house(-26, 10, -0.2, 9, 6.6, { lay: L.BRICK, uv: 0.45 }); b.furnish(H, 9, 6.6, 3); b.loot(-26, 0.2, 10, 1);
    H = b.house(-6, 24, 0.3, 10.5, 7.5, { tint: OCH, st: 2 }); b.furnish(H, 10.5, 7.5, 4); b.loot(-7, 0.2, 24, 1); b.loot(-7, 3.3, 23, 2);
    H = b.house(20, 18, -0.15, 9, 6.6, { lay: L.PLANKS, uv: 0.5, tint: [0.82, 0.76, 0.7], roofLay: L.CORRUGATED }); b.loot(20, 0.2, 18, 1);
    H = b.house(28, -18, 0.05, 7.5, 6, { lay: L.PLASTER, tint: BLU, roofLay: L.TILES }); b.furnish(H, 7.5, 6, 2); b.loot(28, 0.2, -18, 1);
    b.logs(-6, -24, 0.1); b.logs(8, -25, -0.08, 3); b.logs(24, -2, 1.45, 3); b.truck(-4, 7, 0.4); b.car(13, 7, 2.4, [0.9, 0.42, 0.32]); b.car(-15, -2, 1.3, [0.45, 0.6, 0.75]);
    b.tower(38, 6, -1.2); b.bags(0, 13, 0.1, 5); b.bags(-12, 8, 1.4, 4); b.bags(14, -14, 0.5, 5); b.fence(-38, -26, -34, 6, { gap: 7 }); b.fence(-20, 36, 8, 38, { gap: 5 }); b.fence(34, 20, 36, 34);
    [[2, 2, 1], [3.2, 2.4, 0.8], [16, -8, 1.1], [-14, -22, 1], [17, 24, 0.9]].forEach((c) => b.crate(...c)); b.barrel(11, -11, 1); b.barrel(11.8, -11.4); b.barrel(-19, 4, 1); b.barrel(25, 9);
    b.add(CYL, 6, 0.45, 5, 2, 0.9, 2, { lay: L.BRICK, uv: 0.5 });
  },
  ridge(b) {
    const o = { lay: L.ADOBE, roof: 'flat', uv: 0.3, th: 0.34, trim: [0.62, 0.55, 0.45], floor: L.ADOBE, h: 3 };
    let H = b.house(0, 0, 0.1, 12, 10.5, { ...o, st: 2 }); b.furnish(H, 12, 10.5, 5); b.loot(-2, 0.2, 0, 2); b.loot(-3, 3.4, 0, 3);
    H = b.house(-22, 10, -0.25, 9, 7.5, o); b.furnish(H, 9, 7.5, 3); b.loot(-22, 0.2, 10, 1);
    H = b.house(20, 14, 0.3, 9, 9, { ...o, st: 2, tint: [1.06, 1, 0.92] }); b.loot(19, 0.2, 14, 1); b.loot(19, 3.4, 14, 2);
    H = b.house(18, -17, -0.1, 10.5, 7.5, o); b.furnish(H, 10.5, 7.5, 3); b.loot(18, 0.2, -17, 1);
    H = b.house(-18, -18, 0.15, 7.5, 7.5, { ...o, tint: [0.95, 0.93, 0.9] }); b.loot(-18, 0.2, -18, 2);
    // Compound wall, panelled so charges open new doors.
    const bl = { walls: 0, broken: 0, all: [], tops: [] }, f = b.frame(0, 0, 0), wo = { lay: L.ADOBE, tint: [1, 1, 1], uv: 0.3, th: 0.4 };
    const run = (a, c, d, e, n) => { const g = {}; for (const k of n) g[k] = 'd'; b.wallRun({ ...bl, all: [], tops: [], walls: 1e9 }, f, a, c, d, e, -0.1, 2.5, wo, g); };
    run(-34, -31, 34, -31, [21, 22, 23]); run(-34, 31, 34, 31, [10, 11, 34]); run(-34, -30.8, -34, 30.8, [18, 19, 20]); run(34, -30.8, 34, 30.8, [14, 15, 29, 30]);
    b.truck(4, -13, 0.2, [0.95, 0.85, 0.62]); b.car(-8, 17, 0.8, [1.1, 1, 0.8]); b.car(30, -4, 1.5, [0.7, 0.72, 0.75]); b.bags(8, 9, 0.2, 5); b.bags(-11, -7, 1.2, 4); b.bags(0, 27, 0, 5); b.bags(-29, -2, 1.57, 5); b.hesco(26, 25, 0.4); b.hesco(-27, 25, -0.5);
    [[-12, 4, 1], [-12.6, 5.2, 0.8], [9, -8, 1], [10, 20, 0.9], [-25, -10, 1.1]].forEach((c) => b.crate(...c)); b.barrel(12, -9, 1); b.barrel(-14, 19, 1); b.barrel(-14.7, 18.4); b.barrel(26, 5);
    b.add(CYL, -5, 0.5, -9, 1.9, 1, 1.9, { lay: L.ADOBE });
  },
  post(b) {
    let H = b.house(-18, -10, 0, 15, 7.5, { lay: L.CONCRETE, roof: 'flat', uv: 0.3, trim: [0.5, 0.6, 0.7], st: 2 }); b.furnish(H, 15, 7.5, 6); b.loot(-20, 0.2, -10, 2); b.loot(-22, 3.4, -10, 3);
    H = b.house(20, -13, 0.1, 10.5, 7.5, { lay: L.BRICK, roofLay: L.CORRUGATED, roofTint: [0.75, 0.9, 0.8] }); b.furnish(H, 10.5, 7.5, 4); b.loot(20, 0.2, -13, 1);
    H = b.house(-23, 18, -0.1, 10.5, 6.6, { lay: L.CORRUGATED, uv: 0.35, tint: GRN, roofLay: L.CORRUGATED, chimney: false }); b.loot(-23, 0.2, 18, 2);
    H = b.house(5.5, 8, 0, 4.5, 4.2, { lay: L.CONCRETE, roof: 'flat', uv: 0.4, tint: [0.9, 0.95, 1] }); b.loot(5, 0.2, 8, 1);
    H = b.house(26, 16, 0.2, 9, 6.6, { lay: L.PLANKS, tint: [0.7, 0.6, 0.5] }); b.furnish(H, 9, 6.6, 3); b.loot(26, 0.2, 16, 1);
    b.add(BOX, 0.4, 1.05, 11.2, 6.4, 0.12, 0.12, { lay: L.METAL, tint: [2.2, 0.7, 0.6], cover: false, hp: 90 }); b.add(BOX, 3.2, 0.55, 11.2, 0.3, 1.1, 0.3, { lay: L.METAL, tint: [1.4, 1.4, 1.4] });
    b.jersey(-5, 17, 0.1, 2); b.jersey(5, 20, -0.1, 2); b.jersey(-3, -3, 0.2, 2); b.jersey(8, -5, 1.4, 2); b.bags(-7, 9, 0.2, 5); b.bags(12, 2, 1.3, 5); b.bags(0, -20, 0, 5); b.hesco(34, 2, 1.57, 4); b.hesco(-36, 4, 1.57, 4); b.hesco(0, -32, 0, 4);
    b.tower(-34, -26, 0.8, 5.2, L.METAL); b.tower(36, 26, -2.4, 5.2, L.METAL); b.truck(-3, 25, 1.65, [0.7, 0.75, 0.78]); b.car(10, -24, 0.5, [0.6, 0.7, 0.9]); b.container(-8, -26, 0.3, [0.6, 0.85, 1.05]); b.container(33, -26, 1.2, [1.15, 0.65, 0.5]);
    b.fence(-44, -34, -44, 30, { metal: 1, gap: 14, tint: [0.8, 0.85, 0.9] }); b.fence(44, -30, 44, 34, { metal: 1, gap: 9, tint: [0.8, 0.85, 0.9] });
    [[-10, 3, 1], [-10.4, 4.2, 0.9], [14, 9, 1], [17, -24, 1.1]].forEach((c) => b.crate(...c)); b.barrel(-12, -17, 1); b.barrel(15, -6, 1); b.barrel(15.8, -5.6); b.barrel(-29, 11, 1);
  },
  base0(b) { base(b, 1); }, base1(b) { base(b, -1); },
  radio(b) { for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.add(BOX, i * 1.1, 12, j * 1.1, 0.16, 24, 0.16, { lay: L.METAL, tint: [1.6, 0.6, 0.5], hp: 1e9, cover: false }); for (let i = 1; i < 9; i++) for (const [x, z, a] of [[0, -1.1, 0], [0, 1.1, 0], [-1.1, 0, 1.57], [1.1, 0, 1.57]]) b.add(BOX, x, i * 2.7, z, 2.2, 0.09, 0.09, { yaw: a, lay: L.METAL, tint: i & 1 ? [1.6, 1.6, 1.6] : [1.6, 0.6, 0.5], col: i < 2, cover: false }); b.add(CYL, 1.4, 20, 0, 1.6, 0.3, 1.6, { rz: 1.5, lay: L.METAL, tint: [2, 2, 2], col: false });
    const H = b.house(9, 4, 0.3, 6, 6, { lay: L.CONCRETE, roof: 'flat', uv: 0.4 }); b.loot(9, 0.2, 4, 3); void H; b.bags(-7, -7, 0.6, 5); b.bags(-8, 7, -0.7, 5); b.bags(8, -9, 0, 5); b.hesco(-13, 0, 1.57, 3); b.crate(5, 10); b.crate(-3, 5, 0.9); b.barrel(3, 8, 1); b.loot(-3, 0, 7, 2); },
  farm(b) { let H = b.house(-6, -6, 0.2, 10.5, 7.5, { tint: [1, 0.93, 0.8], st: 2 }); b.furnish(H, 10.5, 7.5, 4); b.loot(-7, 0.2, -6, 1); b.loot(-8, 3.3, -7, 2); H = b.house(12, 6, 0.2, 9, 12, { lay: L.PLANKS, tint: [0.85, 0.55, 0.45], h: 3.8, roofLay: L.CORRUGATED, chimney: false, holes: [[{ 2: 'd', 3: 'd' }, { 2: 'd', 3: 'd' }, {}, {}]] }); b.loot(12, 0.2, 7, 2); b.fence(-22, 8, 0, 14, { gap: 4 }); b.fence(-22, 8, -24, -14); b.car(2, 1, 1.9, [0.55, 0.6, 0.5]); for (const [x, z] of [[-14, 6], [-12, 8.5], [6, 18], [21, 0]]) b.add(CYL, x, 0.7, z, 1.4, 1.3, 1.4, { yaw: x, rz: Math.PI / 2, lie: true, lay: L.BURLAP, tint: [1.25, 1.1, 0.6], hp: 200 }); b.crate(5, -3); b.barrel(18, 13, 1); b.bags(0, -14, 0.2, 4); },
  crash(b) { b.add(BAG, 0, 1.3, 0, 7.5, 2.6, 2.5, { yaw: 0.5, rz: 0.12, lay: L.METAL, tint: [0.55, 0.6, 0.48], hp: 1e9, cover: false }); b.add(BOX, -5.6, 1.7, 3.1, 6.5, 0.7, 0.6, { yaw: 0.5, rz: -0.16, lay: L.METAL, tint: [0.55, 0.6, 0.48], hp: 1e9, cover: false }); b.add(BOX, -8.6, 2.6, 4.6, 1.2, 1.9, 0.14, { yaw: 0.5, rz: 0.3, lay: L.METAL, tint: [0.5, 0.55, 0.45], cover: false }); b.add(BOX, 1.4, 2.8, -3, 8, 0.07, 0.42, { yaw: 1.2, rz: 0.28, lay: L.METAL, tint: [0.35, 0.35, 0.35], col: false }); b.add(BOX, 5.5, 0.4, 5.5, 5.5, 0.07, 0.42, { yaw: -0.4, rz: 0.13, lay: L.METAL, tint: [0.35, 0.35, 0.35], col: false }); b.add(BAG, 3.1, 1.4, -1.7, 1.6, 1.4, 1.9, { yaw: 0.5, lay: L.METAL, tint: [0.13, 0.15, 0.17], col: false }); b.loot(1, 0, 3.2, 3); b.loot(-3, 0, -2.6, 2); b.crate(4, 4, 0.8); b.crate(-6, -3, 0.9); b.bags(9, -3, 1.1, 4); b.bags(-3, 10, 0.1, 4); b.barrel(6, -6, 1); },
  chapel(b) { const H = b.house(0, 0, 0.35, 7.5, 13.5, { tint: WH, h: 4.4, rh: 4.2, chimney: false, roofTint: [0.65, 0.7, 0.75], holes: [[{ 2: 'd' }, { 2: 'w' }, null, null]] }); for (let i = -1; i < 3; i++) for (const s of [-1, 1]) H.P(s * 1.6, 0.5, i * 1.9, 2, 0.75, 0.4, { lay: L.PLANKS, cover: false }); b.loot(0.5, 0.2, 4, 2); const [tx, tz] = b.frame(0, 0, 0.35).at(0, -8.4); b.add(BOX, tx, 4.4, tz, 3, 8.8, 3, { yaw: 0.35, lay: L.PLASTER, uv: 0.35, hp: 3000 }).sup = [b.add(PRISM, tx, 10, tz, 3.4, 2.5, 3.4, { yaw: 0.35, lay: L.TILES, tint: [0.65, 0.7, 0.75], cover: false })]; for (let i = 0; i < 12; i++) b.add(BOX, 8 + (i % 4) * 1.8, 0.4, -4 + Math.floor(i / 4) * 2.6, 0.55, 0.85, 0.16, { yaw: 0.1, rz: b.r.range(-0.12, 0.12), lay: L.ROCK, uv: 0.8 }); b.fence(6, -8, 16, -7); b.bags(-7, 6, 1.2, 4); },
  depot(b) { for (const [x, z] of [[-6, -6], [2, -7]]) b.add(CYL, x, 2.4, z, 5.4, 4.8, 5.4, { lay: L.METAL, tint: [1.7, 1.65, 1.5], uv: 0.25, hp: 1400, boom: 4 }); const H = b.house(12, 5, -0.2, 9, 6.6, { lay: L.BRICK, roof: 'flat', uv: 0.4 }); b.furnish(H, 9, 6.6, 3); b.loot(12, 0.2, 5, 2); b.container(-10, 8, 0.1, [1.2, 0.72, 0.35]); b.container(-9.4, 11.2, 0.05, [0.5, 0.78, 0.6]); b.truck(2, 3, 0.9, [0.9, 0.86, 0.75]); b.loot(-4, 0, 9, 3); b.fence(-20, -16, 14, -17, { metal: 1, gap: 8 }); b.fence(-21, -15, -21, 14, { metal: 1, gap: 6 }); b.bags(6, -3, 0.4, 4); b.bags(-3, 15, 0, 5); [[8, 12, 1], [9.2, 12.4, 0.8], [-14, 2, 1]].forEach((c) => b.crate(...c)); b.barrel(-3, -2, 1); b.barrel(-2.2, -2.4, 1); b.barrel(6, -10, 1); b.barrel(16, -2); },
  bunker(b) { b.house(0, 0, 0.4, 9, 7.5, { lay: L.CONCRETE, roof: 'flat', uv: 0.3, th: 0.5, h: 2.6, tint: [0.85, 0.87, 0.9] }); b.loot(0, 0.2, 0, 3); b.loot(2, 0.2, -1.5, 2); b.hesco(-8, -4, 1.9, 4); b.hesco(4, 9, 0.4, 4); b.bags(9, -4, 1.2, 5); b.jersey(-3, -10, 0.3, 2); b.truck(-10, 8, 2.1, undefined, true); b.crate(7, 4); b.barrel(8, 5, 1); },
  cabin(b) { let H = b.house(0, 0, -0.3, 9, 6.6, { lay: L.PLANKS, tint: [0.62, 0.48, 0.38], roofLay: L.PLANKS, roofTint: [0.5, 0.42, 0.36] }); b.furnish(H, 9, 6.6, 4); b.loot(0, 0.2, 0, 2); H = b.house(9.5, 7, 0.5, 4.5, 4.2, { lay: L.PLANKS, tint: [0.6, 0.5, 0.4], roofLay: L.CORRUGATED, chimney: false }); b.loot(9.3, 0.2, 7, 2); b.logs(-8, 5, 0.6, 3); b.car(5, -8, 0.4, [0.5, 0.65, 0.5]); b.fence(-12, -8, -4, -12); b.crate(-5, -5, 0.8); b.bags(3, 10, 0.3, 4); },
  camp(b) { b.tent(-3, -2, 0.5); b.tent(4, 2, -0.7); b.logs(-3, 6, 0.3, 3); b.crate(1, -4, 0.9); b.loot(0, 0, 0, 2); b.bags(6, -5, 0.8, 4); b.barrel(-6, 2); },
  watch(b) { b.tower(0, 0, 2.2); b.tent(-6, 3, 1.2); b.bags(4, 6, 0.2, 5); b.bags(-5, -5, 0.8, 4); b.crate(3, -4); b.loot(-3, 0, 4, 2); b.barrel(5, -5, 1); },
};
function base(b, s) { b.tent(-8 * s, -8, 0.2); b.tent(-9 * s, 2, 0.1); b.tent(-7 * s, 11, -0.2); b.hesco(14 * s, -9, 1.57, 4, 1.7); b.hesco(14 * s, 9, 1.57, 4, 1.7); b.hesco(4, -17, 0.1, 4, 1.7); b.hesco(4, 18, -0.1, 4, 1.7); b.truck(2 * s, 9, 0.3); b.truck(3 * s, -10, -0.2); b.crate(-2 * s, 2); b.crate(-2 * s, 3.3, 0.8); b.container(-15 * s, -2, 1.57, [0.6, 0.68, 0.5]); b.loot(-3 * s, 0, 0, 1); b.loot(5 * s, 0, 3, 1); b.loot(-3 * s, 0, 5, 1); }

export { BOUND, smooth, mergeGeometries, CN, HW };
