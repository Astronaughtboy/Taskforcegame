// A body that has been killed: joints on fixed lengths, falling under gravity from the pose it died in.
// The knees give first, the weight goes on with the shot and the run, arms and head hang loose, and the gun falls out of the hands.
import { clamp, lerp, smooth, rng } from './core.js';
import { wpn } from './weapons.js';
import { lookOf } from './kit.js';
import { BOUND } from './terrain.js';

const [PEL, CHE, HEA, UAL, FAL, HAL, UAR, FAR, HAR, THL, SHL, FOL, THR, SHR, FOR] = [...Array(15).keys()];
const LU = 0.285, LF = 0.265, LT = 0.445, LS = 0.445;
const W = 0, HL = 1, HR = 2, SL = 3, SR = 4, NK = 5, HD = 6, EL = 7, WL = 8, ER = 9, WR = 10, KL = 11, AL = 12, KR = 13, AR = 14, G0 = 15, G1 = 16, NB = 15, NP = 17;
const H = 1 / 120, GRAV = 10.5, NECK = 0.15, PIV = 0.1, HIPY = -(PIV + 0.11);
const INV = [0.25, 0.3, 0.3, 0.3, 0.3, 0.35, 1.4, 1.8, 2.2, 1.8, 2.2, 1.1, 1.3, 1.1, 1.3, 1.2, 1.2];
const RAD = [0.13, 0.11, 0.11, 0.1, 0.1, 0.1, 0.115, 0.05, 0.04, 0.05, 0.04, 0.075, 0.065, 0.075, 0.065, 0.035, 0.035];
const PARENT = [-1, W, W, W, W, W, NK, SL, EL, SR, ER, HL, KL, HR, KR, -1, -1];
const TRUNK = [W, HL, HR, SL, SR, NK], E_OF = (S) => (S === SR ? ER : EL);
const BLAST = new Set(['frag', 'charge', 'barrel', 'tank', 'wreck', 'rocket', 'shell', 'hydra']);
const QUIET = new Set(['fall', 'crash', 'bleed', 'thirst', 'cold', 'hunger']);

let poser = null;
/** soldiers.js hands over the way to read a living pose: (a) => { b: 15 bones in the world, g: the gun's 3x4 or null, w, box: [min, max] }. */
export const setPoser = (fn) => { poser = fn; };

// ---- small vector helpers on flat arrays
const V = () => new Float64Array(3);
const set = (o, x, y, z) => { o[0] = x; o[1] = y; o[2] = z; return o; };
const norm = (o) => { const l = Math.hypot(o[0], o[1], o[2]); if (l < 1e-9) return set(o, 0, 1, 0); o[0] /= l; o[1] /= l; o[2] /= l; return o; };
const cross = (o, a, b) => set(o, a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (o, p, i, j) => set(o, p[i * 3] - p[j * 3], p[i * 3 + 1] - p[j * 3 + 1], p[i * 3 + 2] - p[j * 3 + 2]);
/** Take out of o whatever lies along n, and make it unit length. */
const ortho = (o, n) => { const d = dot(o, n); o[0] -= n[0] * d; o[1] -= n[1] * d; o[2] -= n[2] * d; return norm(o); };
const mix = (o, a, ka, b, kb) => set(o, a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb);

/** A bone into B: origin, its +Y, and roughly where its -Z looks. */
function bone(B, b, ox, oy, oz, u, f) {
  let ux = u[0], uy = u[1], uz = u[2], l = Math.hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l;
  const d = f[0] * ux + f[1] * uy + f[2] * uz; let zx = -(f[0] - ux * d), zy = -(f[1] - uy * d), zz = -(f[2] - uz * d); l = Math.hypot(zx, zy, zz);
  if (l < 1e-4) { zx = Math.abs(ux) < 0.9 ? 1 : 0; zy = 0; zz = zx ? 0 : 1; const e = zx * ux + zz * uz; zx -= ux * e; zy -= uy * e; zz -= uz * e; l = Math.hypot(zx, zy, zz); }
  zx /= l; zy /= l; zz /= l; const o = b * 12;
  B[o] = uy * zz - uz * zy; B[o + 1] = ux; B[o + 2] = zx; B[o + 3] = ox;
  B[o + 4] = uz * zx - ux * zz; B[o + 5] = uy; B[o + 6] = zy; B[o + 7] = oy;
  B[o + 8] = ux * zy - uy * zx; B[o + 9] = uz; B[o + 10] = zz; B[o + 11] = oz;
}
const at = (B, b, x, y, z) => { const o = b * 12; return [B[o] * x + B[o + 1] * y + B[o + 2] * z + B[o + 3], B[o + 4] * x + B[o + 5] * y + B[o + 6] * z + B[o + 7], B[o + 8] * x + B[o + 9] * y + B[o + 10] * z + B[o + 11]]; };
const axis = (B, b, c, s = 1) => { const o = b * 12; return norm(set(V(), B[o + c] * s, B[o + 4 + c] * s, B[o + 8 + c] * s)); };

/** A plain standing pose, for when nothing can read the real one. */
function plainPose(a) {
  const B = new Float32Array(180), c = Math.cos(a.ryaw), s = Math.sin(a.ryaw), up = [0, 1, 0], f = [-s, 0, -c], hy = a.stanceV > 0.5 ? 0.55 : 0.9;
  const put = (b, x, y, z) => bone(B, b, a.rx + x * c + z * s, a.ry + y, a.rz - x * s + z * c, up, f);
  put(PEL, 0, hy, 0); put(CHE, 0, hy + 0.09, 0); put(HEA, 0, hy + 0.59, 0);
  for (const k of [-1, 1]) { const A = k < 0 ? UAL : UAR, L = k < 0 ? THL : THR; put(A, k * 0.2, hy + 0.5, 0); put(A + 1, k * 0.2, hy + 0.5 - LU, 0); put(A + 2, k * 0.2, hy + 0.5 - LU - LF, 0); put(L, k * 0.095, hy - 0.02, 0); put(L + 1, k * 0.095, hy - 0.02 - LT, 0); put(L + 2, k * 0.095, hy - 0.02 - LT - LS, 0); }
  return { b: B, g: null, w: a.weapon, box: null, real: false };
}

/** Note how a body died. The joints are read from its pose on the next step. dir: [x, z] the blow travelled; cause: weapon number or a name. */
export function beginFall(a, dir, zone = 1, cause = -1) {
  a.rag = null; a.fall = { x: +dir?.[0] || 0, z: +dir?.[1] || 0, zone: zone | 0, cause, loot: null };
}

// ---- the world around one body
function gather(R, w) {
  const p = R.p, x = p[0], y = p[1], z = p[2], E = 3.2; R.gx = x; R.gy = y; R.gz = z; const L = R.cols = [];
  if (w.grid && w._g) {
    const st = ++w.stamp, x0 = w._g(x - E), x1 = w._g(x + E), z0 = w._g(z - E), z1 = w._g(z + E);
    for (let gz = z0; gz <= z1; gz++) for (let gx = x0; gx <= x1; gx++) for (const c of w.grid[gz * 128 + gx]) {
      if (!c.on || c.soft || c.st === st) continue; c.st = st;
      const r = c.k === 1 ? c.hx : Math.hypot(c.hx, c.hz); if (Math.abs(c.x - x) > r + E || Math.abs(c.z - z) > r + E || c.y - c.hy > y + 3 || c.y + c.hy < y - 6) continue;
      const k = c.k === 4 ? 0.84 : 1, hx = c.hx * k, hy = c.k === 4 ? c.hy * 0.9 : c.hy, hz = c.k === 1 ? hx : c.hz * k;
      // A tread: a thin slab with air under it. It is filled in below so that no hand slips between two steps.
      const tread = c.k === 0 && hy <= 0.13 && Math.min(hx, hz) >= 0.12 && Math.min(hx, hz) <= 0.4 && Math.max(hx, hz) < 1.2;
      L.push({ k: c.k, x: c.x, y: c.y, z: c.z, hx, hy, hz, c: c.c ?? 1, s: c.s ?? 0, r: r + 0.3, src: c, tread, thin: c.k !== 1 && Math.min(hx, hz) < 0.3 && hy > 0.2 });
    }
    // A lone slab is a table top or a shelf.
    const T = L.filter((c) => c.tread);
    for (const c of T) if (!T.some((o) => o !== c && Math.abs(o.y - c.y) > 0.08 && Math.abs(o.y - c.y) < 0.45 && Math.hypot(o.x - c.x, o.z - c.z) < 0.8)) { c.tread = false; c.slab = true; }
  }
  if (w.fleet?.list) for (const v of w.fleet.list) { const K = v.K; if (!K || Math.abs(v.x - x) > K.hl + E || Math.abs(v.z - z) > K.hl + E) continue; L.push({ k: 0, x: v.x, y: v.y + K.h * 0.5, z: v.z, hx: K.hw, hy: K.h * 0.5, hz: K.hl, c: Math.cos(v.yaw), s: Math.sin(v.yaw), r: Math.hypot(K.hw, K.hl) + 0.3, src: null, tread: false, thin: false }); }
}

/** Where the segment a->b enters a box, as a share of the way, or -1. */
function enter(c, ax, ay, az, bx, by, bz) {
  let t0 = 0, t1 = 1; const dx = ax - c.x, dz = az - c.z, ex = bx - c.x, ez = bz - c.z;
  for (let i = 0; i < 3; i++) {
    const o = i === 0 ? dx * c.c - dz * c.s : i === 1 ? ay - c.y : dx * c.s + dz * c.c, e = i === 0 ? ex * c.c - ez * c.s : i === 1 ? by - c.y : ex * c.s + ez * c.c, h = i === 0 ? c.hx : i === 1 ? c.hy : c.hz, d = e - o;
    if (Math.abs(d) < 1e-9) { if (Math.abs(o) > h) return -1; continue; }
    let u = (-h - o) / d, v = (h - o) / d; if (u > v) { const q = u; u = v; v = q; } if (u > t0) t0 = u; if (v < t1) t1 = v; if (t0 > t1) return -1;
  }
  return t0;
}
const solid = (c) => c.k !== 1 && c.k !== 2 && !c.tread && (!c.src || c.src.on);

/** Keep joint i on the same side of any wall as the point (ax, ay, az). */
function sameSide(R, i, ax, ay, az, r) {
  const p = R.p, o = i * 3; let hit = false;
  for (const c of R.cols) {
    if (!solid(c) || Math.abs(c.x - ax) > c.r + 1.2 || Math.abs(c.z - az) > c.r + 1.2) continue;
    const t = enter(c, ax, ay, az, p[o], p[o + 1], p[o + 2]); if (t <= 0) continue;
    const dx = p[o] - ax, dy = p[o + 1] - ay, dz = p[o + 2] - az, l = Math.hypot(dx, dy, dz) || 1, k = Math.max(0, t - (r + 0.01) / l);
    p[o] = ax + dx * k; p[o + 1] = ay + dy * k; p[o + 2] = az + dz * k; hit = true;
  }
  return hit;
}

/** Height of whatever is under a point, no higher than `top` above it. */
function under(R, w, x, y, z, top = 0.3) {
  let g = w.t.height(x, z);
  for (const c of R.cols) {
    if (c.src && !c.src.on) continue; const t = c.y + c.hy; if (t <= g || t > y + top) continue;
    const dx = x - c.x, dz = z - c.z; if (c.k === 1) { if (dx * dx + dz * dz > c.hx * c.hx) continue; } else if (Math.abs(dx * c.c - dz * c.s) > c.hx || Math.abs(dx * c.s + dz * c.c) > c.hz) continue;
    g = t;
  }
  return g;
}

function touch(R, i, nx, ny, nz) { const n = R.n, o = i * 3; if (ny > 0.55) { n[o] = nx; n[o + 1] = ny; n[o + 2] = nz; R.hit[i] |= 1; } else { R.hit[i] |= 2; R.wn[o] = nx; R.wn[o + 1] = ny; R.wn[o + 2] = nz; } }

/** Push joint i out of the ground and everything solid. rv: its thickness when resting on something. */
function collide(R, w, i, r, rv) {
  const p = R.p, q = R.q, o = i * 3;
  for (let ci = 0; ci < R.cols.length; ci++) {
    const c = R.cols[ci]; if (c.src && !c.src.on) continue;
    const dx = p[o] - c.x, dz = p[o + 2] - c.z; if (dx > c.r || dx < -c.r || dz > c.r || dz < -c.r) continue;
    let ly = p[o + 1] - c.y; const hy = c.hy; if (ly > hy + rv + 0.012) continue;
    const qy = q[o + 1] - c.y, bot = c.tread && qy > -hy - 0.05 ? hy + 0.3 : hy; if (ly < -bot - r) continue;
    if (c.k === 1) {
      const d = Math.hypot(dx, dz); if (d > c.hx + r) continue;
      if (qy >= hy - 0.04 || (ly > hy - 0.12 && hy - (ly - rv) < 0.3 && d < c.hx)) { if (d < c.hx + r * 0.4 && ly < hy + rv + 0.012) { if (ly < hy + rv) p[o + 1] = c.y + hy + rv; touch(R, i, 0, 1, 0); } continue; }
      if (qy <= -hy + 0.02 && d < c.hx) { p[o + 1] = c.y - hy - r; touch(R, i, 0, -1, 0); continue; }
      const nx = d > 1e-5 ? dx / d : 1, nz = d > 1e-5 ? dz / d : 0; p[o] = c.x + nx * (c.hx + r); p[o + 2] = c.z + nz * (c.hx + r); touch(R, i, nx, 0, nz); continue;
    }
    let lx = dx * c.c - dz * c.s, lz = dx * c.s + dz * c.c; const hx = c.hx, hz = c.hz;
    const ex = q[o] - c.x, ez = q[o + 2] - c.z, qx = ex * c.c - ez * c.s, qz = ex * c.s + ez * c.c;
    if (c.k === 2) { // a roof or a wedge: two slopes meeting over the middle
      if (Math.abs(lx) > hx + r || Math.abs(lz) > hz + r) continue;
      const sl = Math.hypot(2 * hy, hx), A = 2 * hy / sl, Bn = hx / sl, sg = lx < 0 ? -1 : 1, ds = sg * lx * A + ly * Bn - Bn * hy, db = -ly - hy, dc = Math.abs(lz) - hz;
      if (ds >= rv || db >= r || dc >= r) continue;
      let nx = 0, ny = 0, nz = 0;
      if (ds >= db && ds >= dc) { const m = rv - ds; nx = sg * A; ny = Bn; lx += nx * m; ly += ny * m; } else if (db >= dc) { ny = -1; ly = -hy - r; } else { nz = lz < 0 ? -1 : 1; lz = nz * (hz + r); }
      p[o] = c.x + lx * c.c + lz * c.s; p[o + 1] = c.y + ly; p[o + 2] = c.z - lx * c.s + lz * c.c; touch(R, i, nx * c.c + nz * c.s, ny, -nx * c.s + nz * c.c); continue;
    }
    // Came from one side of a thin wall and ended past its middle: go back the way it came.
    const inX = Math.abs(lx) < hx + r, inZ = Math.abs(lz) < hz + r;
    const crossedX = Math.abs(qx) >= hx - 1e-3 && lx * qx < 0 && Math.abs(lx) < hx + r + 0.2 && Math.abs(lz) < hz, crossedZ = Math.abs(qz) >= hz - 1e-3 && lz * qz < 0 && Math.abs(lz) < hz + r + 0.2 && Math.abs(lx) < hx;
    if (!(inX && inZ) && !crossedX && !crossedZ) continue;
    const over = Math.abs(lx) < hx && Math.abs(lz) < hz, rise = hy - (ly - rv);
    // Resting on top, or climbing a low step.
    const climb = c.tread ? 0.34 : 0.3;
    if ((qy >= hy - 0.03 && (over || (Math.abs(lx) < hx + r * 0.5 && Math.abs(lz) < hz + r * 0.5))) || (rise < climb && ly > -bot && (over || (Math.abs(lx) < hx + r * 0.6 && Math.abs(lz) < hz + r * 0.6)) && (c.tread || hy * 2 < 0.4 || c.y + hy - w.t.height(p[o], p[o + 2]) < 0.45 || rise < 0.12))) {
      if (ly < hy + rv) {
        const up = hy + rv - ly;
        if (qy < hy - 0.03 && up > 0.04) { // ease up over the edge without being thrown
          const m = over && Math.abs(qx) < hx && Math.abs(qz) < hz ? up : Math.min(up, 0.025); p[o + 1] += m; q[o + 1] += m; if (c.tread || up > 0.06) { touch(R, i, 0, 1, 0); continue; }
        }
        p[o + 1] = c.y + hy + rv; touch(R, i, 0, 1, 0);
      } else touch(R, i, 0, 1, 0);
      continue;
    }
    if (ly > hy + r) continue;
    if (qy <= -hy + 0.03 && over) { p[o + 1] = c.y - hy - r; touch(R, i, 0, -1, 0); continue; }
    let nx = 0, nz = 0;
    if (crossedX && !crossedZ) { nx = qx < 0 ? -1 : 1; lx = nx * (hx + r); }
    else if (crossedZ && !crossedX) { nz = qz < 0 ? -1 : 1; lz = nz * (hz + r); }
    else {
      const cx = clamp(lx, -hx, hx), cz = clamp(lz, -hz, hz), ox = lx - cx, oz = lz - cz, d = Math.hypot(ox, oz);
      if (d > 1e-5) { if (d >= r) continue; nx = ox / d; nz = oz / d; lx = cx + nx * r; lz = cz + nz * r; }
      else {
        // Inside: leave by the face it came through, or the nearest.
        const fx = hx - Math.abs(lx), fz = hz - Math.abs(lz), fromX = Math.abs(qx) >= hx - 1e-3, fromZ = Math.abs(qz) >= hz - 1e-3;
        if (hy - ly < Math.min(fx, fz) && !fromX && !fromZ && ly > 0) { p[o + 1] = c.y + hy + rv; touch(R, i, 0, 1, 0); continue; }
        if ((fromX && !fromZ) || (fromX === fromZ && fx < fz)) { nx = (fromX ? qx : lx) < 0 ? -1 : 1; lx = nx * (hx + r); } else { nz = (fromZ ? qz : lz) < 0 ? -1 : 1; lz = nz * (hz + r); }
      }
    }
    p[o] = c.x + lx * c.c + lz * c.s; p[o + 2] = c.z - lx * c.s + lz * c.c; touch(R, i, nx * c.c + nz * c.s, 0, -nx * c.s + nz * c.c);
  }
  const g = w.t.height(p[o], p[o + 2]), n = R.tn, lift = rv / Math.max(n[1], 0.6);
  if (p[o + 1] < g + lift + 0.012) { if (p[o + 1] < g + lift) p[o + 1] = g + lift; touch(R, i, n[0], n[1], n[2]); if (n[1] <= 0.55) { R.n[o] = n[0]; R.n[o + 1] = n[1]; R.n[o + 2] = n[2]; R.hit[i] |= 1; } }
}

// ---- constraints
function link(R, i, j, lo, hi, k = 1, share = -1) {
  const p = R.p, a = i * 3, b = j * 3, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d < 1e-6) return; const t = d < lo ? lo : d > hi ? hi : d; if (t === d) return;
  const m = (d - t) / d * k, s = share < 0 ? R.inv[j] / (R.inv[i] + R.inv[j]) : share, si = m * (1 - s), sj = m * s;
  p[a] += dx * si; p[a + 1] += dy * si; p[a + 2] += dz * si; p[b] -= dx * sj; p[b + 1] -= dy * sj; p[b + 2] -= dz * sj;
}
const dist = (p, i, j) => Math.hypot(p[i * 3] - p[j * 3], p[i * 3 + 1] - p[j * 3 + 1], p[i * 3 + 2] - p[j * 3 + 2]);
const along = (p, i, j, n) => (p[i * 3] - p[j * 3]) * n[0] + (p[i * 3 + 1] - p[j * 3 + 1]) * n[1] + (p[i * 3 + 2] - p[j * 3 + 2]) * n[2];
const move = (p, i, d, k) => { p[i * 3] += d[0] * k; p[i * 3 + 1] += d[1] * k; p[i * 3 + 2] += d[2] * k; };
/** Keep joint i at least `min` along n from joint j. Only i gives way. */
function plane(R, i, j, n, min, k = 1) { const d = along(R.p, i, j, n); if (d < min) move(R.p, i, n, Math.min(min - d, 0.03) * k); }
/** Keep joint i out of the capsule a-b. */
function capsule(R, i, a, b, r) {
  const p = R.p, A = a * 3, B = b * 3, I = i * 3, ux = p[B] - p[A], uy = p[B + 1] - p[A + 1], uz = p[B + 2] - p[A + 2];
  const t = clamp(((p[I] - p[A]) * ux + (p[I + 1] - p[A + 1]) * uy + (p[I + 2] - p[A + 2]) * uz) / (ux * ux + uy * uy + uz * uz || 1), 0, 1);
  const dx = p[I] - p[A] - ux * t, dy = p[I + 1] - p[A + 1] - uy * t, dz = p[I + 2] - p[A + 2] - uz * t, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d >= r || d < 1e-6) return; const m = Math.min(r - d, 0.03) / d; p[I] += dx * m; p[I + 1] += dy * m; p[I + 2] += dz * m;
}
const t1 = V(), t2 = V(), t3 = V(), t4 = V(), t5 = V(), t6 = V();
/** The trunk's frame: right, up, forward. */
function frames(R) { const p = R.p; norm(sub(R.u, p, NK, W)); ortho(sub(R.r, p, SR, SL), R.u); cross(R.f, R.u, R.r); }

/** A hinge: the middle joint must stand out on the side of `dir` from the line between its ends. */
function hinge(R, a, j, b, dir, min, k = 1) {
  const p = R.p, A = a * 3, J = j * 3; norm(sub(t1, p, b, a));
  const s = along(p, j, a, t1); set(t2, p[J] - p[A] - t1[0] * s, p[J + 1] - p[A + 1] - t1[1] * s, p[J + 2] - p[A + 2] - t1[2] * s);
  set(t3, dir[0], dir[1], dir[2]); const e = dot(t3, t1); t3[0] -= t1[0] * e; t3[1] -= t1[1] * e; t3[2] -= t1[2] * e; const l = Math.hypot(t3[0], t3[1], t3[2]); if (l < 0.15) return; t3[0] /= l; t3[1] /= l; t3[2] /= l;
  const d = dot(t2, t3); if (d >= min) return; move(p, j, t3, Math.min(min - d, 0.03) * k);
}

/** How far across the stair from its middle a point lies. */
const across = (F, x, z) => (x - F[0]) * -F[3] + (z - F[1]) * F[2];
/** Bring a target point in over the treads. */
function onFlight(R, x, z) { const F = R.flight, c = across(F, x, z), m = clamp(c, -F[4], F[4]) - c; ON[0] = x - F[3] * m; ON[1] = z + F[2] * m; }
const ON = [0, 0];

const _n = { x: 0, y: 1, z: 0 };
function terrainN(R, w) { if (w.t.normal) { w.t.normal(R.p[0], R.p[2], _n); set(R.tn, _n.x, _n.y, _n.z); } }

/** How far the way lies open from the waist, up to `far`. */
function room(R, x, z, y, far) {
  const p = R.p; let free = far;
  for (const c of R.cols) {
    if (c.src && !c.src.on) continue; if (c.tread || c.y + c.hy < y - 0.15 || c.y - c.hy > y + (c.slab ? 0.55 : 0.3)) continue;
    if (c.k === 1) { const ox = c.x - p[0], oz = c.z - p[2], t = ox * x + oz * z; if (t > 0 && Math.abs(ox * z - oz * x) < c.hx + 0.15) free = Math.min(free, Math.max(0, t - c.hx)); continue; }
    const yy = c.slab ? c.y : y; for (const s of [-0.15, 0.15]) { const ox = p[0] - z * s, oz = p[2] + x * s, t = enter(c, ox, yy, oz, ox + x * far, yy, oz + z * far); if (t >= 0) free = Math.min(free, t * far); }
  }
  return free;
}
/** The way out from whatever stands close around the waist, into o[0], o[1]. Returns how hemmed in it is. */
function away(R, y, o, far = 1) {
  let ax = 0, az = 0, hem = 0;
  for (let i = 0; i < 12; i++) { const an = i / 12 * Math.PI * 2, x = Math.cos(an), z = Math.sin(an), k = 1 - room(R, x, z, y, far) / far; ax -= x * k; az -= z * k; hem = Math.max(hem, k); }
  const l = Math.hypot(ax, az); o[0] = l > 0.05 ? ax / l : 0; o[1] = l > 0.05 ? az / l : 0; return hem;
}
const AW = [0, 0];
/** The freest way to fall from here, leaning toward the way it was going. */
function openWay(R, w, keep) {
  const p = R.p, g0 = under(R, w, p[0], p[1], p[2], 0.2), y = g0 + 0.45; let best = -1e9, bx = R.dx, bz = R.dz;
  away(R, y, AW, 1.2);
  for (let i = 0; i < 32; i++) {
    const an = i / 32 * Math.PI * 2, x = Math.cos(an), z = Math.sin(an), free = room(R, x, z, y, 2.0), back = room(R, -x, -z, y, 0.9), out = x * AW[0] + z * AW[1];
    const g = under(R, w, p[0] + x * 0.8, g0 + 0.3, p[2] + z * 0.8, 0.3);
    // Room for the whole body counts: what the legs lack behind, the hips can make up by going on ahead.
    const whole = Math.min(free + back, 2.1);
    const s = Math.min(free, 1.3) * 2 + whole * 1.6 + back * 0.5 + (out < 0 ? out * 2.5 : Math.min(out, 0.3)) + (x * R.dx + z * R.dz) * keep + (g0 - g > 0.9 ? -1.2 : clamp(g0 - g, -0.6, 0.6) * 0.8);
    if (s > best) { best = s; bx = x; bz = z; }
  }
  R.dx = bx; R.dz = bz;
}

function build(a, w) {
  const F = a.fall || { x: 0, z: 0, zone: 1, cause: -1, loot: null };
  const pose = (poser && poser(a)) || plainPose(a), B0 = Float32Array.from(pose.b);
  const rnd = rng((Math.random() * 2 ** 31) | 0), rr = (lo, hi) => lo + (hi - lo) * rnd();
  const R = { p: new Float64Array(NP * 3), q: new Float64Array(NP * 3), v: new Float64Array(NP * 3), n: new Float64Array(NP * 3), wn: new Float64Array(NP * 3), hit: new Uint8Array(NP), inv: Float64Array.from(INV), rad: Float64Array.from(RAD),
    t: 0, acc: 0, still: 0, asleep: false, down: -1, cols: [], tn: set(V(), 0, 1, 0), u: V(), r: V(), f: V(), links: [], b0: B0, b: new Float32Array(180), off: new Float32Array(45), real: !!pose.real, gun: null, stuck: 0, tries: 0, ticks: 0, walled: 0 };
  const p = R.p, v = R.v, put = (i, x) => { p[i * 3] = x[0]; p[i * 3 + 1] = x[1]; p[i * 3 + 2] = x[2]; };

  // One frame for the trunk, between the way the hips and the chest were turned.
  const u0 = norm(mix(V(), axis(B0, PEL, 1), 0.35, axis(B0, CHE, 1), 0.65)), r0 = ortho(norm(mix(V(), axis(B0, PEL, 0), 0.4, axis(B0, CHE, 0), 0.6)), u0), f0 = cross(V(), u0, r0);
  const c0 = at(B0, CHE, 0, PIV, 0), loc = (x, y) => [c0[0] + r0[0] * x + u0[0] * y, c0[1] + r0[1] * x + u0[1] * y, c0[2] + r0[2] * x + u0[2] * y];
  put(W, c0); put(HL, loc(-0.095, HIPY)); put(HR, loc(0.095, HIPY)); put(SL, loc(-0.2, 0.41 - PIV)); put(SR, loc(0.2, 0.41 - PIV)); put(NK, loc(0, 0.5 - PIV));
  const h0 = at(B0, HEA, 0, 0.13, -0.02), n0 = at(B0, CHE, 0, 0.5, 0), hd = norm(mix(V(), norm(set(V(), h0[0] - n0[0], h0[1] - n0[1], h0[2] - n0[2])), 0.6, u0, 0.4));
  put(HD, [p[15] + hd[0] * NECK, p[16] + hd[1] * NECK, p[17] + hd[2] * NECK]);
  const chain = (root, j, e, b1, l1, l2) => { const d1 = axis(B0, b1, 1, -1), d2 = axis(B0, b1 + 1, 1, -1), o = root * 3; put(j, [p[o] + d1[0] * l1, p[o + 1] + d1[1] * l1, p[o + 2] + d1[2] * l1]); put(e, [p[j * 3] + d2[0] * l2, p[j * 3 + 1] + d2[1] * l2, p[j * 3 + 2] + d2[2] * l2]); };
  chain(SL, EL, WL, UAL, LU, LF); chain(SR, ER, WR, UAR, LU, LF); chain(HL, KL, AL, THL, LT, LS); chain(HR, KR, AR, THR, LT, LS);
  const L = (i, j) => { const d = dist(p, i, j); R.links.push([i, j, d]); };
  for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) L(i, j);
  L(NK, HD); L(SL, EL); L(EL, WL); L(SR, ER); L(ER, WR); L(HL, KL); L(KL, AL); L(HR, KR); L(KR, AR);
  frames(R);

  // What the body wears decides how thick it lies.
  const lk = lookOf(a.look || 0), suit = lk[7], vest = !suit && lk[3] === 0, pack = !suit && lk[4] < 2;
  R.front = suit ? 0.15 : vest ? 0.155 : 0.13; R.back = suit ? 0.14 : pack ? 0.19 : vest ? 0.16 : 0.125;

  // ---- what killed it
  const cause = F.cause, W_ = typeof cause === 'number' && cause >= 0 ? wpn(cause) : null;
  const blast = BLAST.has(cause) || !!W_?.rocket, ram = cause === 'ram', thrown = blast || ram;
  let hx = F.x, hz = F.z; const hl = Math.hypot(hx, hz); if (hl > 1e-4) { hx /= hl; hz /= hl; } else hx = hz = 0;
  const quiet = !thrown && (QUIET.has(cause) || hl < 1e-4), zone = thrown ? 1 : F.zone, head = zone === 2 && !quiet, legs = zone === 0 && !quiet;
  R.thrown = thrown; R.head = head;
  let power = 1; if (W_) power = W_.melee ? 0.8 : W_.cls === 'sg' ? 1.5 : W_.pistol ? 0.8 : clamp(0.75 + (W_.dmg || 30) / 100, 0.9, 1.7);
  let vx = a.vx || 0, vz = a.vz || 0; const sp0 = Math.hypot(vx, vz); if (sp0 > 7) { vx *= 7 / sp0; vz *= 7 / sp0; } const sp = Math.min(sp0, 7), vy = clamp(a.vy || 0, -14, 4);
  const prone = R.prone = a.stanceV > 1.5 || u0[1] < 0.5, crouch = !prone && a.stanceV > 0.5;

  // The way the weight goes: with the blow, with the run, and a little off true each time.
  const fx = -Math.sin(a.ryaw), fz = -Math.cos(a.ryaw), rot = (x, z, an) => [x * Math.cos(an) - z * Math.sin(an), x * Math.sin(an) + z * Math.cos(an)];
  let dx, dz; const sgn = rnd() < 0.5 ? -1 : 1;
  if (quiet) [dx, dz] = rot(fx, fz, rr(-1.4, 1.4) + (rnd() < 0.25 ? Math.PI : 0));
  else {
    [dx, dz] = rot(hx, hz, rr(-1, 1) * (thrown ? 0.15 : head ? 0.6 : 0.45) / power);
    if (head && power < 1.3 && rnd() < 0.3) [dx, dz] = rot(fx, fz, sgn * rr(0.3, 1.3)); // sometimes the knees just go and it folds over
    else if (legs) [dx, dz] = rot(dx, dz, sgn * rr(0.3, 0.9));
  }
  if (!thrown && sp > 0.3) { const mw = sp * 0.45; dx = dx * power + vx / sp * mw; dz = dz * power + vz / sp * mw; }
  let dl = Math.hypot(dx, dz); if (dl < 0.2) { [dx, dz] = rot(fx, fz, sgn * 1.6); dl = 1; } R.dx = dx / dl; R.dz = dz / dl;

  gather(R, w); terrainN(R, w);
  const g0 = under(R, w, p[0], p[1], p[2], 0.2); R.air = p[1] - g0 > 1.6;
  // A wall close behind turns the fall along it.
  R.h0 = clamp(p[1] - g0, 0.5, 1.15);
  const step = R.cols.find((c) => c.tread && Math.abs(c.y + c.hy - g0) < 0.05 && Math.hypot(c.x - p[0], c.z - p[2]) < 0.8); R.steps = !!step;
  if (step && !prone && !thrown) { // On a stair the fall runs along the flight.
    const nb = R.cols.find((c) => c !== step && c.tread && Math.abs(c.y - step.y) > 0.1 && Math.abs(c.y - step.y) < 0.4 && Math.hypot(c.x - step.x, c.z - step.z) < 0.7);
    if (nb) { let ax = nb.x - step.x, az = nb.z - step.z; const l = Math.hypot(ax, az) || 1, dn = nb.y > step.y ? -1 : 1; ax *= dn / l; az *= dn / l; const d = R.dx * ax + R.dz * az; let k = d < -0.3 ? -1 : 1;
      // Not off the end of the flight into a drop.
      const drop = (m) => { let y = g0; for (let i = 1; i <= 6; i++) { const g = under(R, w, p[0] + ax * m * i * 0.25, y + 0.3, p[2] + az * m * i * 0.25, 0.1); if (y - g > 0.6) return true; y = g; } return false; };
      if (drop(k) && !drop(-k)) k = -k;
      [R.dx, R.dz] = rot(ax * k, az * k, rr(-0.1, 0.1)); R.flight = [step.x, step.z, ax * k, az * k, Math.max(step.hx, step.hz) - 0.15]; }
  } else if (!prone && !thrown && R.cols.length) {
    const hem = away(R, g0 + 0.45, AW, 1.0); R.ax = AW[0]; R.az = AW[1]; R.hemmed = hem > 0.2;
    if (room(R, R.dx, R.dz, g0 + 0.45, 1.2) < 1.0) {
      // Driven at a wall: the blow still knocks it that way, and the weight goes down along the wall.
      R.knock = [R.dx, R.dz]; openWay(R, w, 1.0); R.hemmed = true; R.calm = 0.6;
    }
    if (R.hemmed) { const back = room(R, -R.dx, -R.dz, g0 + 0.3, 1.0), fore = room(R, R.dx, R.dz, g0 + 0.45, 2.0); R.room = clamp(Math.min(0.95 - back, fore - 1.1), 0, 0.6); }
  }

  const weak = R.weak = rnd() < 0.5 ? 0 : 1; R.side = sgn;
  // Timing: how long the legs hold anything, and how long the whole fall takes.
  R.T = (thrown ? 0.5 : head ? rr(0.5, 0.6) : quiet ? rr(0.85, 1.05) : rr(0.6, 0.78) / Math.sqrt(power)) * (crouch ? 0.7 : 1) * (sp > 3 ? 0.9 : 1);
  R.sup = thrown || R.air ? 0 : 1;
  // Some drop at the knees before they go over; others are carried straight over.
  const style = R.style = thrown ? 1 : head ? rr(0, 0.5) : quiet ? rr(0, 0.4) : sp > 2.5 ? rr(0.6, 1) : clamp(rr(0, 1) + (power - 1) * 0.6, 0, 1);
  R.lag = crouch ? 0 : lerp(0.08, 0, style) + rr(0, 0.04); R.carry = rr(0.7, 1.3) * (quiet || head ? 0.6 : 1) * Math.sqrt(power);
  R.hold = [0, 0]; R.hold[weak] = legs ? 0.04 : R.T * rr(0.12, 0.25); R.hold[1 - weak] = R.T * rr(0.25, 0.4); if (sp > 2.5 || crouch) { R.hold[0] *= 0.5; R.hold[1] *= 0.5; }
  R.lean0 = clamp(Math.asin(clamp(u0[0] * R.dx + u0[2] * R.dz, -1, 1)), 0, 0.6);
  // How it comes to lie: on its back, its face, or part way onto a side.
  const fwd = R.dx * f0[0] + R.dz * f0[2]; R.run = !thrown && sp > 2.5;
  R.lie = Math.abs(fwd) > 0.45 ? (fwd > 0 ? -1 : 1) : rnd() < 0.5 ? -1 : 1;
  R.roll = (Math.abs(fwd) > 0.45 ? rr(0, 0.5) : rr(0.3, 0.8)) * (rnd() < 0.5 ? -1 : 1);
  // Turned aside by a wall, it still goes down on the side the blow sent it.
  if (R.knock && Math.abs(fwd) < 0.7) { const was = R.knock[0] * f0[0] + R.knock[1] * f0[2]; if (Math.abs(was) > 0.3) R.lie = was > 0 ? -1 : 1; }
  if (rnd() < 0.2) R.roll = sgn * rr(1.25, 1.45);
  // Going forward, both knees meeting the ground together reads as kneeling: the trunk leads and one leg trails.
  R.fore = R.lie < 0 && !thrown && !prone && !R.hemmed && !R.steps;
  if (R.fore) { R.style = Math.max(R.style, rr(0.5, 0.8)); R.lag *= 0.4; R.hold[1 - weak] = Math.min(R.hold[1 - weak], 0.1); }
  if (R.flight) R.roll = clamp(R.roll, -0.3, 0.3);
  if (R.hemmed) { R.roll *= 0.4 / 1.45; R.lag = 0; R.style = Math.max(R.style, 0.6); if (R.knock) R.lean0 = Math.max(R.lean0, 0.05); }
  R.curl = rr(0.15, 0.38);
  R.splay = [rr(0.1, 0.6), rr(0.1, 0.6)]; R.reach = [rr(0.7, 0.87), rr(0.7, 0.87)]; if (rnd() < 0.75) R.reach[weak] = rr(0.55, 0.7); if (rnd() < 0.15) R.reach[1 - weak] = rr(0.6, 0.72);
  R.kneeSide = rnd() < 0.45 && R.lie > 0 ? (R.reach[0] < R.reach[1] ? -1 : 1) : 0; R.spread = [rr(0.04, 0.24), rr(0.04, 0.24)]; R.skew = rr(-0.3, 0.3); if (R.steps) { R.skew *= 0.3; R.spread = [0.05, 0.08]; R.splay = [0.15, 0.15]; }
  // Face down, one knee is often left drawn up to the side.
  R.drawn = -1; if (R.lie < 0 && !R.steps && !R.hemmed && !thrown && rnd() < 0.7) { R.drawn = weak; R.reach[weak] = rr(0.5, 0.64); R.reach[1 - weak] = rr(0.8, 0.88); R.spread[weak] = rr(0.16, 0.28); if (Math.abs(R.roll) < 1) R.roll = (weak ? -1 : 1) * rr(0.25, 0.6); }
  R.trail = [rr(0.7, 1.2), rr(0.7, 1.2)];
  R.look = (rnd() < 0.5 ? -1 : 1) * rr(0.5, 1.15);
  // Where each hand comes to rest, in the trunk's frame: out, up the body, forward.
  R.arm = [0, 1].map(() => { const k = rnd(); return k < 0.4 ? [rr(0.18, 0.4), rr(-0.45, -0.25), rr(-0.05, 0.15)] : k < 0.7 ? [rr(0.3, 0.45), rr(-0.2, 0.15), rr(0, 0.2)] : k < 0.88 ? [rr(-0.12, 0.05), rr(-0.4, -0.2), 0.22] : [rr(0.25, 0.4), rr(0.1, 0.28), rr(0, 0.15)]; }); if (R.steps) for (const q of R.arm) q[0] = Math.min(q[0], 0.2);

  // ---- starting speeds
  const foot = Math.min(p[AL * 3 + 1], p[AR * 3 + 1]), tall = Math.max(p[HD * 3 + 1] - foot, 0.3);
  const kick = quiet ? 0.2 : blast ? rr(3, 4.2) : ram ? clamp(hl * 0.45, 2.5, 6) : (head ? 0.5 : legs ? 0.4 : 1.0) * power * rr(0.85, 1.15) * (prone ? 0.4 : 1);
  const lift = blast ? rr(1.5, 2.4) : ram ? 1.6 : 0;
  for (let i = 0; i < NB; i++) {
    const o = i * 3, h = clamp((p[o + 1] - foot) / tall, 0, 1), keep = thrown ? 1 : 0.3 + 0.6 * h, k = thrown ? 0.7 + 0.4 * h : 0.2 + 0.8 * h;
    const kx = thrown ? hx : R.knock ? R.knock[0] * 0.6 : R.dx, kz = thrown ? hz : R.knock ? R.knock[1] * 0.6 : R.dz;
    v[o] = vx * keep + kx * kick * k; v[o + 1] = vy + lift; v[o + 2] = vz * keep + kz * kick * k;
  }
  const add = (i, x, y, z) => { v[i * 3] += x; v[i * 3 + 1] += y; v[i * 3 + 2] += z; };
  if (!quiet && !thrown) {
    if (head) { add(HD, hx * 2.4 * power, 0.3, hz * 2.4 * power); }
    else if (legs) { const K = weak ? KR : KL; add(K, hx * 1.4, 0, hz * 1.4); add(K + 1, hx * 0.8, 0.3, hz * 0.8); }
    else { const S = sgn < 0 ? SL : SR; add(S, hx * 0.8 * power, 0, hz * 0.8 * power); if (zone === 3) { add(S === SL ? EL : ER, hx * 2, 0.3, hz * 2); add(S === SL ? WL : WR, hx * 2, 0.3, hz * 2); } }
  }
  if (!prone) for (let s = 0; s < 2; s++) { const K = s ? KR : KL, sg = s ? 1 : -1, m = (s === weak ? 0.9 : 0.5) * (R.lie < 0 ? 0.3 : 0.8); add(K, f0[0] * m + r0[0] * sg * 0.3, 0, f0[2] * m + r0[2] * sg * 0.3); }
  for (let s = 0; s < 2; s++) { // arms come off the gun
    const E = s ? ER : EL, sg = s ? 1 : -1, m = rr(0.3, 1.1) * (thrown ? 2 : 1) * (prone ? 0.3 : 1);
    for (const j of [E, E + 1]) add(j, r0[0] * sg * m, prone ? 0 : -1.2, r0[2] * sg * m);
  }

  // ---- the gun
  if (pose.g && pose.box) {
    const G = pose.g, [mn, mx] = pose.box, ext = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]], ax = ext[1] > ext[2] ? 1 : 2, mid = [0, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2];
    const half = Math.max(ext[ax] / 2 - 0.04, 0.06), A = [0, 0, 0], e0 = mid.slice(), e1 = mid.slice(); A[ax] = ax === 2 ? -1 : 1; e0[ax] -= A[ax] * half; e1[ax] += A[ax] * half;
    put(G0, at(G, 0, ...e0)); put(G1, at(G, 0, ...e1)); R.rad[G0] = R.rad[G1] = clamp(ext[0] / 2, 0.02, 0.07) + 0.008;
    const gs = sub(V(), p, G1, G0), gl = Math.hypot(gs[0], gs[1], gs[2]); norm(gs); const gt = clamp(dot(sub(V(), p, WR, G0), gs) / gl, 0, 1);
    const gd = Math.hypot(p[WR * 3] - lerp(p[G0 * 3], p[G1 * 3], gt), p[WR * 3 + 1] - lerp(p[G0 * 3 + 1], p[G1 * 3 + 1], gt), p[WR * 3 + 2] - lerp(p[G0 * 3 + 2], p[G1 * 3 + 2], gt));
    const keepIt = !thrown && !head && !prone && gd < 0.25 && rnd() < 0.35;
    R.gun = { w: pose.w, att: a.att || 0, gl: pose.gl || 0, m: new Float32Array(12), len: gl, mid, ax, side: axis(G, 0, 0), spin: rr(2, 6) * sgn, flip: sgn, gt, gd: Math.min(gd, 0.12), keep: keepIt, hold: thrown || gd > 0.25 ? 0 : head ? rr(0, 0.06) : keepIt ? 99 : rr(0.06, 0.2), landed: -1, show: true };
    for (const i of [G0, G1]) { const o = i * 3; v[o] = vx * 0.8 + (thrown ? hx * kick : 0); v[o + 1] = vy + lift - 0.8; v[o + 2] = vz * 0.8 + (thrown ? hz * kick : 0); }
    add(G1, rr(-0.5, 0.5), -rr(1.4, 2.4), rr(-0.5, 0.5));
  }

  // ---- out of any wall it was reaching through
  for (let i = 1; i < NB; i++) { const j = PARENT[i] * 3; sameSide(R, i, p[j], p[j + 1], p[j + 2], R.rad[i]); }
  if (R.gun) { sameSide(R, G0, p[0], p[1] + 0.2, p[2], 0.05); sameSide(R, G1, p[G0 * 3], p[G0 * 3 + 1], p[G0 * 3 + 2], 0.05); }
  R.q.set(p);
  for (let it = 0; it < 8; it++) { for (const l of R.links) link(R, l[0], l[1], l[2], l[2]); if (R.gun) link(R, G0, G1, R.gun.len, R.gun.len); for (let i = 0; i < (R.gun ? NP : NB); i++) collide(R, w, i, R.rad[i], R.rad[i]); R.q.set(p); }
  R.hit.fill(0); frames(R);

  R.lf = [UAL, UAR, THL, THR].map((b) => axis(B0, b, 2, -1));
  R.hf = axis(B0, HEA, 2, -1); R.ff = [axis(B0, FOL, 2, -1), axis(B0, FOR, 2, -1)]; R.fu = [axis(B0, FOL, 1), axis(B0, FOR, 1)];
  R.hand = [axis(B0, HAL, 2, -1), axis(B0, HAR, 2, -1)];
  pose_(R, 0);
  for (let b = 0; b < 15; b++) for (let c = 0; c < 3; c++) R.off[b * 3 + c] = B0[b * 12 + c * 4 + 3] - R.b[b * 12 + c * 4 + 3];
  R.b.set(B0); if (R.gun) R.gun.m.set(pose.g);
  a.rag = R; return R;
}

/** A knee caught under the hip slides out along the ground, so the thigh cannot hold the body up. */
function splay(R, hip, K, sg, give) {
  const p = R.p, a = hip * 3, b = K * 3; if (!(R.hit[K] & 1)) return;
  let dx = p[b] - p[a], dz = p[b + 2] - p[a + 2]; const dy = p[a + 1] - p[b + 1], h = Math.hypot(dx, dz);
  if (dy <= 0.05 || dy * dy + h * h >= LT * LT) return;
  const need = Math.sqrt(Math.max(LT * LT - dy * dy, 0)), bx = R.down >= 0 ? -R.u[0] : -R.dx, bz = R.down >= 0 ? -R.u[2] : -R.dz;
  dx += (bx + R.r[0] * sg * 0.5) * 0.25; dz += (bz + R.r[2] * sg * 0.5) * 0.25; const l = Math.hypot(dx, dz) || 1, m = Math.min(need - h, 0.02) * give;
  p[b] += dx / l * m; p[b + 2] += dz / l * m;
}

function solve(R, it) {
  const p = R.p, t = R.t, ease = smooth(0, 0.2, t), lying = R.down >= 0, give = R.give || 0;
  const all = () => { if (give > 0) { splay(R, HL, KL, -1, give); splay(R, HR, KR, 1, give); } for (const l of R.links) link(R, l[0], l[1], l[2], l[2]); };
  all();
  if (it === 1 || it === 3) {
    frames(R);
    // Neck.
    norm(sub(t4, p, HD, NK)); const c = dot(t4, R.u), lim = 0.6;
    if (c < lim) { ortho(set(t5, t4[0], t4[1], t4[2]), R.u); mix(t5, R.u, lim, t5, Math.sqrt(1 - lim * lim)); for (let k = 0; k < 3; k++) p[HD * 3 + k] += (p[NK * 3 + k] + t5[k] * NECK - p[HD * 3 + k]) * ease; }
    for (let s = 0; s < 2; s++) {
      const hip = s ? HR : HL, K = s ? KR : KL, A = K + 1, sg = s ? 1 : -1;
      link(R, hip, A, 0.4, 9, ease, 1);
      // Knees bend forward. Face down on the ground there is nowhere for them to go, so they turn out instead.
      const out = R.kneeSide && lying ? R.kneeSide * 0.8 : sg * R.splay[s], flop = lying ? smooth(0, 0.35, t - R.down) * smooth(0.3, 0.7, R.f[1]) : 0;
      norm(mix(t4, R.f, 1 - 0.8 * flop, R.r, out + (R.kneeSide ? R.kneeSide : sg) * 1.5 * flop));
      const faceDown = R.lie < 0 && !R.thrown && !lying;
      if (t4[1] < -0.3 && p[K * 3 + 1] - R.gnd < 0.3) { t4[1] *= 0.1; t4[0] += R.r[0] * sg * 1.6; t4[2] += R.r[2] * sg * 1.6; norm(t4); }
      hinge(R, hip, K, A, t4, 0.04, (faceDown ? 0.5 * (1 - give * 0.8) : 0.5) * ease);
      const flatDown = lying && R.f[1] < -0.5;
      if (!flatDown) plane(R, K, hip, R.f, faceDown ? lerp(-0.14, -0.5, give) : R.f[1] < -0.2 || (lying && R.tn[1] < 0.95) ? -0.4 : -0.14, ease);
      const loose = lying && R.near;
      mix(t5, R.r, sg, R.u, 0); plane(R, K, hip, t5, loose ? -0.25 : -0.08, ease); plane(R, A, hip, t5, loose ? -0.3 : -0.14, ease);
      mix(t5, R.r, -sg, R.u, 0); plane(R, K, hip, t5, loose ? -0.6 : lying ? -0.4 : -0.26, ease); plane(R, A, hip, t5, loose ? -1 : lying ? -0.6 : -0.45, ease);
      mix(t5, R.u, -1, R.f, 0); plane(R, K, hip, t5, -0.05, ease);
    }
    link(R, KL, KR, 0.15, lying ? (R.near ? 1.2 : 0.8) : 0.6, ease); link(R, AL, AR, 0.13, lying ? (R.near ? 1.6 : 1.0) : 0.85, ease); link(R, KL, AR, 0.14, 9, ease); link(R, KR, AL, 0.14, 9, ease);
    for (let s = 0; s < 2; s++) {
      const S = s ? SR : SL, E = s ? ER : EL, Wr = E + 1, sg = s ? 1 : -1;
      link(R, S, Wr, 0.22, 9, ease, 1);
      norm(mix(t5, R.r, sg, R.f, 0.3)); plane(R, E, S, t5, -0.06, ease);
      // Falling backward the arms stay in front of the chest; falling forward they do not reach out ahead.
      const bk = !lying && !R.thrown && R.lie > 0 ? smooth(0.1, 0.6, R.f[1]) : 0, fd = !lying && !R.thrown && R.lie < 0 ? smooth(0.15, 0.6, -R.f[1]) : 0;
      if (!(lying && R.f[1] < -0.5)) { plane(R, E, S, R.f, lerp(-0.14, -0.02, bk), ease); plane(R, Wr, S, R.f, lerp(-0.25, 0.06, bk), ease); }
      if (fd > 0) { mix(t5, R.f, -1, R.u, 0); plane(R, Wr, S, t5, lerp(-0.6, -0.16, fd), ease); plane(R, E, S, t5, lerp(-0.4, -0.1, fd), ease); }
      mix(t5, R.u, -1, R.f, 0); plane(R, E, S, t5, -0.18, ease);
      capsule(R, E, W, NK, 0.2); capsule(R, Wr, W, NK, 0.18); capsule(R, Wr, HL, HR, 0.16); capsule(R, E, HL, HR, 0.16);
      link(R, Wr, HD, 0.16, 9, 1, 0); link(R, E, HD, 0.17, 9, 1, 0);
      capsule(R, Wr, HL, KL, 0.12); capsule(R, Wr, HR, KR, 0.12);
      const eb = 0.5 * (1 - bk); norm(set(t4, R.r[0] * sg * 0.8 - R.f[0] * eb - R.u[0] * 0.4, R.r[1] * sg * 0.8 - R.f[1] * eb - R.u[1] * 0.4, R.r[2] * sg * 0.8 - R.f[2] * eb - R.u[2] * 0.4));
      hinge(R, S, E, Wr, t4, 0.03, 0.3 * ease);
    }
    link(R, WL, WR, 0.08, 9, ease);
    all();
  }
  const G = R.gun; if (G) {
    link(R, G0, G1, G.len, G.len);
    if (t < G.hold) { // still in the right hand, loosely
      const k = G.keep ? 0.3 : 0.3 * (1 - smooth(G.hold * 0.4, G.hold, t));
      for (let c = 0; c < 3; c++) t1[c] = p[WR * 3 + c] - lerp(p[G0 * 3 + c], p[G1 * 3 + c], G.gt);
      const d = Math.hypot(t1[0], t1[1], t1[2]);
      if (d > G.gd) { const m = (d - G.gd) / d * k, a0 = 1 - G.gt, a1 = G.gt, nn = a0 * a0 + a1 * a1; for (let c = 0; c < 3; c++) { p[G0 * 3 + c] += t1[c] * m * 0.7 * a0 / nn; p[G1 * 3 + c] += t1[c] * m * 0.7 * a1 / nn; p[WR * 3 + c] -= t1[c] * m * 0.3; } }
    }
    if (t > 0.25 && it === 3) { capsule(R, G0, W, NK, 0.18); capsule(R, G1, W, NK, 0.18); }
  }
}

// The trunk as one turning body.
const C = V(), CV = V(), OM = V();
function trunkMotion(R) {
  const p = R.p, v = R.v; set(C, 0, 0, 0); set(CV, 0, 0, 0);
  for (const i of TRUNK) for (let c = 0; c < 3; c++) { C[c] += p[i * 3 + c] / 6; CV[c] += v[i * 3 + c] / 6; }
  set(OM, 0, 0, 0); let I = 0;
  for (const i of TRUNK) { set(t1, p[i * 3] - C[0], p[i * 3 + 1] - C[1], p[i * 3 + 2] - C[2]); set(t2, v[i * 3] - CV[0], v[i * 3 + 1] - CV[1], v[i * 3 + 2] - CV[2]); cross(t3, t1, t2); OM[0] += t3[0]; OM[1] += t3[1]; OM[2] += t3[2]; I += dot(t1, t1); }
  I = I * 0.6 || 1; OM[0] /= I; OM[1] /= I; OM[2] /= I;
}
function spinTrunk(R, x, y, z, low = 0) {
  const p = R.p, v = R.v; set(t6, x, y, z); const cx = lerp(C[0], (p[3] + p[6]) / 2, low), cy = lerp(C[1], (p[4] + p[7]) / 2, low), cz = lerp(C[2], (p[5] + p[8]) / 2, low);
  for (const i of TRUNK) { set(t1, p[i * 3] - cx, p[i * 3 + 1] - cy, p[i * 3 + 2] - cz); cross(t3, t6, t1); v[i * 3] += t3[0]; v[i * 3 + 1] += t3[1]; v[i * 3 + 2] += t3[2]; }
}
function pushTrunk(R, x, y, z) { for (const i of TRUNK) { R.v[i * 3] += x; R.v[i * 3 + 1] += y; R.v[i * 3 + 2] += z; } }
/** Draw a joint's speed toward carrying it to a point. */
function seek(R, i, x, y, z, gain, k, max = 3, vert = 1) {
  const o = i * 3, p = R.p, v = R.v; let dx = (x - p[o]) * gain, dy = (y - p[o + 1]) * gain, dz = (z - p[o + 2]) * gain; const l = Math.hypot(dx, dy, dz); if (l > max) { dx *= max / l; dy *= max / l; dz *= max / l; }
  v[o] += (dx + CV[0] - v[o]) * k; v[o + 1] += (dy + CV[1] - v[o + 1]) * k * vert; v[o + 2] += (dz + CV[2] - v[o + 2]) * k;
}

function guide(R, w) {
  const p = R.p, v = R.v, t = R.t; trunkMotion(R);
  let ground = under(R, w, p[0], p[1], p[2], 0.25);
  // Bridging a gap: what holds the rest of the trunk up is the ground.
  if (p[1] - ground > 1.2 && R.cols.length && !R.air) for (const i of TRUNK) { const g = under(R, w, p[i * 3], p[i * 3 + 1], p[i * 3 + 2], 0.25); if (p[i * 3 + 1] - g < 0.6 && g > ground) ground = g; }
  R.gnd = ground; const hW = p[1] - ground;
  const gN = under(R, w, p[NK * 3], p[NK * 3 + 1], p[NK * 3 + 2], 0.25), hN = p[NK * 3 + 1] - (ground - gN > 0.8 && !R.air ? ground : gN);
  const trunkHit = (R.hit[SL] | R.hit[SR] | R.hit[NK]) & 1;
  // How the ground climbs the way the body is going.
  if (R.ticks % 12 === 1) { const ax = R.down >= 0 ? R.u[0] : R.dx, az = R.down >= 0 ? R.u[2] : R.dz, l = Math.hypot(ax, az) || 1, g1 = under(R, w, p[0] + ax / l * 0.7, ground + 0.3, p[2] + az / l * 0.7, 0.4), g2 = under(R, w, p[0] - ax / l * 0.7, ground + 0.3, p[2] - az / l * 0.7, 0.4); const a1 = ground - g1 > 0.9 ? ground : g1, a2 = ground - g2 > 0.9 ? ground : g2; R.slope = clamp(Math.atan2(a1 - a2, 1.4), -0.7, 0.7); }
  const slope = R.slope || 0;
  if (R.air && hW < 1.4) { R.air = false; R.t0 = t; }
  if (R.down < 0 && !R.air && (R.prone || hN < 0.34 || (trunkHit && R.u[1] - Math.max(slope, 0) * 0.8 < 0.6))) R.down = t;
  if ((R.hit[SL] | R.hit[SR] | R.hit[NK] | R.hit[HD] | R.hit[W]) & 2) R.walled = t;
  // Slid off an edge after landing: fall again and settle below.
  if (R.down >= 0 && hW > 1.2 && CV[1] < -2 && t < 8) { R.down = -1; R.air = true; R.sup = 0; R.stuck = 0; R.tries = 0; R.prone = false; R.near = undefined; R.legAt = undefined; R.steps = false; R.flight = null; R.hemmed = false; R.shift = R.ease = false; R.straight = null; R.still = 0; }
  const rate = (r) => 1 - Math.exp(-r * H);

  if (R.down < 0 && !R.air) {
    const tt = t - (R.t0 || 0), ph = clamp((tt - R.lag) / R.T, 0, 1.5), full = 1.57 - slope;
    // The hips sink and the trunk goes over together, so the body never sits down on its knees first.
    const sunk = clamp((R.h0 - hW) / (R.h0 - 0.2), 0, 1), lead = lerp(0.22, 0, R.style);
    const q = clamp(ph, 0, 1), sink = clamp(q * (1 + lead * 0.6) + lead * 0.4 * smooth(0, 0.12, tt), 0, 1), tip = Math.max((q * q * 0.55 + q * 0.5) * (R.run || R.fore ? 1.25 : 1), (sunk - lead * 0.6) * (R.fore ? 1.6 : 1.3));
    R.give = R.thrown ? 0.5 : R.stuck ? 1 : R.fore ? smooth(0.05, 0.35, Math.max(q, sunk)) : smooth(0.15, 0.5, Math.max(q, sunk));
    if (!R.thrown) {
      const hDes = lerp(R.h0, 0.18, R.run || R.fore ? sink * sink : sink * sink * 0.6 + sink * 0.4);
      if (R.sup && !R.stuck && ph < 1 && hW < hDes + 0.05 && CV[1] < 0 && !R.steps && R.u[1] - Math.max(slope, 0) > 0.55) pushTrunk(R, 0, clamp(GRAV + (hDes - hW) * 80 - CV[1] * 6, 0, GRAV * 2) * H, 0);
      else if (hW > hDes && hW > 0.22 && ph > 0.2) pushTrunk(R, 0, -Math.min(14, 4 + (hW - hDes) * 40) * H, 0);
      // Weight carries on the way it was going.
      const along_ = CV[0] * R.dx + CV[2] * R.dz, go = R.carry * (1 - 0.5 * q) * (R.steps ? 0.5 : 1);
      if (along_ < go && !R.stuck) pushTrunk(R, R.dx * 5 * H, 0, R.dz * 5 * H);
      if (R.hemmed && !R.stuck) {
        // Hemmed in: the hips come off the wall as they drop, and go on far enough to leave the legs room.
        const off = CV[0] * R.ax + CV[2] * R.az; if (tt > 0.08 && off < 0.5 && room(R, -R.ax, -R.az, ground + 0.4, 0.6) < 0.45) pushTrunk(R, R.ax * 6 * H, 0, R.az * 6 * H);
        if (R.room > 0 && along_ < 1 + R.room * 2 && room(R, -R.dx, -R.dz, ground + 0.3, 1.0) < 0.95) pushTrunk(R, R.dx * 8 * H, 0, R.dz * 8 * H);
      }
    }
    // The trunk goes over the way the weight went, gathering speed.
    let want = Math.min(R.lean0 + 0.1 + (R.h0 < 0.9 ? 0.12 : 0) + (full - R.lean0) * tip, full);
    // The trunk does not lie out flat in the air while the hips are still up: the hips come down first.
    if (!R.thrown && !R.stuck && !R.steps && !R.hemmed && !R.run && ph < 1.3) {
      const cap = 1.75 - Math.max(slope, 0) - Math.max(hW - 0.3, 0) * 1.7;
      if (want > cap) { want = Math.max(cap, 0.6); if (hW > 0.3) pushTrunk(R, 0, -10 * H, 0); }
    }
    set(t4, R.dx * Math.sin(want), Math.cos(want), R.dz * Math.sin(want));
    cross(t5, R.u, t4); const ang = Math.asin(clamp(Math.hypot(t5[0], t5[1], t5[2]), 0, 1)) + (dot(R.u, t4) < 0 ? 1 : 0); norm(t5);
    const gain = R.thrown && !R.stuck ? 4 : 20, sp = Math.min(ang * 10 + (ph > 0.2 ? 1.8 : 0.8), 6);
    // Roll about the spine toward the side it will lie on.
    let roll = 0; const early = R.hemmed ? 0.97 : 0.8; if (R.u[1] < early) { restFace(R, t4); ortho(t4, R.u); cross(t1, R.f, t4); const lim = R.hemmed ? 5 : 3; roll = clamp(Math.atan2(dot(t1, R.u), dot(R.f, t4)) * (R.hemmed ? 7 : 4), -lim, lim) * (1 - smooth(early - 0.4, early, R.u[1])); }
    const k = rate(gain), wx = t5[0] * sp + R.u[0] * roll, wy = t5[1] * sp + R.u[1] * roll, wz = t5[2] * sp + R.u[2] * roll;
    spinTrunk(R, (wx - OM[0]) * k, (wy - OM[1]) * k, (wz - OM[2]) * k, R.thrown && !R.stuck ? 0 : 0.8);
    // Legs drag the run out of it.
    if (R.run && hW < 0.9) { const d = rate(1.6); pushTrunk(R, -CV[0] * d, 0, -CV[2] * d); }
    // Held up by a wall or sat on its heels: find another way down.
    if ((tt > R.T + (R.calm ? 0.55 : 0.4) || R.stuck || (R.walled && tt > (R.thrown ? 0.15 : 0.3) && !(t < R.calm) && t - R.walled < 0.05 && R.u[1] - Math.max(slope, 0) > 0.55))) {
      if (R.stuck > 2.5 || (R.stuck > 0.3 && R.u[1] < 0.3 && hW < 0.6)) R.down = t;
      else if (R.stuck >= R.tries * 0.6 && R.tries < 5) { R.tries++; if ((R.walled || R.tries > 1) && !(R.steps && R.tries === 1)) { openWay(R, w, R.tries === 1 ? 0.3 : -0.2); R.hemmed = !R.steps; R.ax = AW[0]; R.az = AW[1]; R.roll = clamp(R.roll, -0.4, 0.4); const fw = R.dx * R.f[0] + R.dz * R.f[2]; if (Math.abs(fw) > 0.3) R.lie = fw > 0 ? -1 : 1; } }
      R.stuck += H; if (CV[0] * R.dx + CV[2] * R.dz < 1.5) pushTrunk(R, R.dx * 4 * H, 0, R.dz * 4 * H); pushTrunk(R, 0, -2 * H, 0);
      if (R.hemmed && R.ax !== undefined && CV[0] * R.ax + CV[2] * R.az < 0.6 && room(R, -R.ax, -R.az, ground + 0.4, 0.6) < 0.45) pushTrunk(R, R.ax * 6 * H, 0, R.az * 6 * H);
    }
    // Feet stay under the body at first, then slide out behind the fall.
    for (let s = 0; s < 2; s++) {
      const hip = s ? HR : HL, K = s ? KR : KL, A = K + 1, sg = s ? 1 : -1, o = A * 3;
      if (R.thrown && hW > 0.6 && !R.stuck) continue;
      const ga = Math.max(under(R, w, p[o], p[o + 1], p[o + 2], 0.15), ground - 1);
      if (tt < R.hold[s] && !R.stuck && sunk < 0.45) { const f = rate(14); v[o] -= v[o] * f; v[o + 2] -= v[o + 2] * f; if (p[o + 1] - ga > 0.1) v[o + 1] -= 6 * H; }
      else {
        const prog = Math.max(q, sunk), dr = R.drawn === s, ext = Math.max(R.reach[s], 0.6) * (R.fore && s !== R.weak ? 0.5 + 0.5 * smooth(0, 0.6, prog) : (0.3 + 0.65 * smooth(0, 0.85, prog)) * (R.drawn >= 0 && !dr ? 1.2 : 1)), wide = 0.06 + R.spread[s] * 0.5 + (dr ? 0.14 * prog : 0), sx = R.r[0] * sg * wide, sz = R.r[2] * sg * wide;
        const back = R.stuck ? 0.7 : 1;
        ON[0] = p[hip * 3] - R.dx * ext * back + sx; ON[1] = p[hip * 3 + 2] - R.dz * ext * back + sz; if (R.flight) onFlight(R, ON[0], ON[1]);
        seek(R, A, ON[0], ga + 0.06, ON[1], 9, rate(R.stuck ? 14 : 12), 3.5, 0.3);
        // Knees trail behind the hips as well, or the thighs would prop them up.
        if (R.lie < 0 || R.stuck) { const kb = 0.42 * (0.4 + 0.6 * prog) * (dr ? 0.6 : 1), kw = dr ? 1.4 : 0.8; seek(R, K, p[hip * 3] - R.dx * kb + sx * kw, ga + 0.1 + (1 - prog) * 0.25, p[hip * 3 + 2] - R.dz * kb + sz * kw, 9, rate(10) * R.give, 3, 0.3); }
        else { const ko = K * 3, ahead = (p[ko] - p[hip * 3]) * R.dx + (p[ko + 2] - p[hip * 3 + 2]) * R.dz + 0.2 * prog; if (ahead > 0) { v[ko] -= R.dx * ahead * 40 * H; v[ko + 2] -= R.dz * ahead * 40 * H; } }
      }
      if (v[o + 1] > 0.3 && p[o + 1] - ga > 0.12) v[o + 1] *= 0.8;
      if (!R.thrown && !R.steps && p[o + 1] - ga > 0.14 && v[o + 1] > -1.5) v[o + 1] -= 15 * H;
      if (R.hemmed && p[o + 1] - ga > 0.12) { if (v[o + 1] > -0.5) v[o + 1] -= 20 * H; const ko = K * 3; if (v[ko + 1] > 0) v[ko + 1] *= 0.8; }
      // Knees lead the buckle.
      if (tt < Math.min(R.hold[s], 0.2) && R.f[1] < 0.3) { const m = (s === R.weak ? 5 : 3) * H * (R.lie > 0 ? 0.6 : 0.3); v[K * 3] += R.f[0] * m; v[K * 3 + 2] += R.f[2] * m; }
    }
  }
  if (R.down >= 0) {
    const s = t - R.down, act = 1 - smooth(0.7, 1.5, s); R.give = hW > 0.2 ? 1 : 0;
    // Stop turning over; settle onto the chosen side.
    if (R.cols.length && !R.steps && !R.prone && (R.near === undefined || R.ticks % 20 === 0)) {
      const hem = away(R, ground + 0.35, AW, 0.8); R.near = R.near || hem > 0.25; R.nx = AW[0]; R.nz = AW[1];
      if (R.near) { if (Math.abs(R.roll) > 0.4) R.roll *= 0.4 / Math.abs(R.roll); const side = R.nx * R.r[0] + R.nz * R.r[2]; if (Math.abs(side) > 0.3) R.kneeSide = side > 0 ? 1 : -1; }
    }
    let roll = 0; if (!R.prone && act > 0) { restFace(R, t4); ortho(t4, R.u); cross(t1, R.f, t4); const err = Math.atan2(dot(t1, R.u), dot(R.f, t4)); roll = Math.abs(err) > 0.5 || Math.abs(R.roll) > 1 ? clamp(err * 5, -3, 3) * act : 0; }
    // Propped on a shoulder against a wall: come off it far enough to lie flat.
    if (R.near && roll && s < 0.8 && (CV[0] * R.nx + CV[2] * R.nz) < 0.6 && room(R, -R.nx, -R.nz, ground + 0.3, 0.6) < 0.4) { pushTrunk(R, R.nx * 5 * H, 0, R.nz * 5 * H); R.ease = true; } else R.ease = false;
    // On a stair the body stays in line with the flight and over its middle.
    let yaw = 0; const F = R.flight;
    if (F && act > 0) {
      const ul = Math.hypot(R.u[0], R.u[2]) || 1, ux = R.u[0] / ul, uz = R.u[2] / ul; if (ux * F[2] + uz * F[3] > -0.2) yaw = clamp(Math.atan2(uz * F[2] - ux * F[3], ux * F[2] + uz * F[3]) * 6, -3, 3) * act;
      const c = across(F, p[0], p[2]); if (Math.abs(c) > 0.2) { const m = -c * 14 * H * act; pushTrunk(R, -F[3] * m, 0, F[2] * m); }
    }
    const k = rate(10); spinTrunk(R, (R.u[0] * roll - OM[0]) * k, (R.u[1] * roll + yaw - OM[1]) * rate(30), (R.u[2] * roll - OM[2]) * k);
    // Still reared up after landing.
    if (R.u[1] - Math.max(slope, 0) * 0.9 > 0.55 && hN > 0.45 && s > 0.3 && t < 4 && (R.again || 0) < 2) { R.again = (R.again || 0) + 1; R.down = -1; R.t0 = t - R.T - 0.4; R.sup = 0; R.stuck = 0; R.tries = 1; R.prone = false; if (R.cols.length && !R.steps) { openWay(R, w, -0.5); R.hemmed = true; R.ax = AW[0]; R.az = AW[1]; R.roll = clamp(R.roll, -0.4, 0.4); } }
    const drag = rate(R.tn[1] < 0.8 ? 2 : (R.steps || R.run) && s < 0.4 ? 3 : 6) * (hW < 0.6 ? 1 : 0.2); pushTrunk(R, -CV[0] * drag, 0, -CV[2] * drag);
    if (hW > 0.22 && hW < 0.7) pushTrunk(R, 0, -10 * H * act, 0);
    if (act > 0) {
      // Along the ground, away from the head.
      let bx = -R.u[0], bz = -R.u[2]; const bl = Math.hypot(bx, bz) || 1; bx /= bl; bz /= bl; if (!R.prone) { const c = Math.cos(R.skew), sn = Math.sin(R.skew), x0 = bx; bx = x0 * c - bz * sn; bz = x0 * sn + bz * c; }
      // No room behind for the legs: swing them round to where there is.
      if (R.cols.length && !R.steps && (R.legAt === undefined || R.ticks % 24 === 0)) {
        const was = R.legAt || 0; R.legAt = 0; const y = ground + 0.2;
        if (room(R, bx, bz, y, 1.1) < 1.05) { let best = -1e9; for (const an of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2]) { const c = Math.cos(an), sn = Math.sin(an), sc = room(R, bx * c - bz * sn, bx * sn + bz * c, y, 1.1) - Math.abs(an) * 0.25 + (an === was ? 0.15 : 0); if (sc > best) { best = sc; R.legAt = an; } } }
      }
      if (F && bx * F[2] + bz * F[3] < 0.2) { bx = -F[2]; bz = -F[3]; }
      if (R.legAt) { const c = Math.cos(R.legAt), sn = Math.sin(R.legAt), x0 = bx; bx = x0 * c - bz * sn; bz = x0 * sn + bz * c; }
      // Feet jammed against a wall: the hips give a little ground.
      R.shift = false; if (R.cols.length && !R.steps && s < 1 && !R.prone) { const free = room(R, bx, bz, ground + 0.2, 1.0); if (free < 0.95 && room(R, -bx, -bz, ground + 0.3, 0.9) > 0.85) { R.shift = true; pushTrunk(R, -bx * 8 * H, 0, -bz * 8 * H); } }
      const steep = R.tn[1] < 0.93;
      for (let i = 0; i < 2; i++) {
        const hip = i ? HR : HL, K = i ? KR : KL, A = K + 1, sg = i ? 1 : -1;
        let rx = R.r[0] * sg, rz = R.r[2] * sg; const rl = Math.hypot(rx, rz); if (rl < 0.35) { rx = -bz * sg * 0.5; rz = bx * sg * 0.5; } else { rx /= rl; rz /= rl; }
        const o = K * 3, up = p[o + 1] - under(R, w, p[o], p[o + 1], p[o + 2], 0.1);
        if ((R.near && s > 0.35 && up > 0.24) || (!R.steps && !R.prone && s > 0.6 && up > 0.27 && R.f[1] > 0.5)) (R.straight ||= [false, false])[i] = true;
        const str = R.straight?.[i];
        const len = Math.min(Math.max(R.reach[i], str ? 0.88 : steep ? 0.8 : R.near || R.legAt ? 0.74 : 0) * (R.prone ? 1.05 : 1), 0.88) * (steep ? R.tn[1] : 1), side = R.spread[i] * (R.f[1] > 0.3 || R.f[1] < -0.3 ? 1 : 0.3) * (R.f[1] < -0.3 && R.reach[i] < 0.7 && R.drawn !== i ? 0.5 : 1);
        let tx = p[hip * 3] + bx * len + rx * side, tz = p[hip * 3 + 2] + bz * len + rz * side;
        if (Math.abs(R.f[1]) < 0.6) { const fl = Math.hypot(R.f[0], R.f[2]) || 1, fw = (0.88 - R.reach[i]) * 1.2; tx += R.f[0] / fl * fw; tz += R.f[2] / fl * fw; }
        if (F) { onFlight(R, tx, tz); tx = ON[0]; tz = ON[1]; }
        let ga = under(R, w, tx, p[hip * 3 + 1], tz, F ? 0.8 : 0.3);
        if (ground - ga > 0.8) { tx = lerp(tx, p[hip * 3] + bx * len, 0.8); tz = lerp(tz, p[hip * 3 + 2] + bz * len, 0.8); ga = Math.max(under(R, w, tx, p[hip * 3 + 1], tz, 0.3), ground - 0.5); }
        seek(R, A, tx, ga + 0.06, tz, 6, rate(str ? 12 : 7) * act, 2.5, steep || R.near ? 1 : 0.5);
        // A knee left in the air rolls over.
        if (R.drawn === i && !str && !steep && R.f[1] < -0.3) { const kx = p[hip * 3] + bx * 0.22 + rx * 0.38, kz = p[hip * 3 + 2] + bz * 0.22 + rz * 0.38; seek(R, K, kx, under(R, w, kx, p[hip * 3 + 1], kz, 0.3) + 0.08, kz, 6, rate(8) * act, 2.5, 0.5); }
        const sd = R.kneeSide ? R.kneeSide * sg : 1;
        if (up > 0.14) { const m = 26 * act * smooth(0.12, 0.26, up) * H; v[o] += rx * sd * m; v[o + 2] += rz * sd * m; v[o + 1] -= m; }
        // Hands come to rest.
        const S = i ? SR : SL, E = i ? ER : EL, Wr = E + 1, q = R.arm[i];
        let ax = p[S * 3] + R.r[0] * sg * q[0] + R.u[0] * q[1] + R.f[0] * q[2], ay = p[S * 3 + 1] + R.r[1] * sg * q[0] + R.u[1] * q[1] + R.f[1] * q[2], az = p[S * 3 + 2] + R.r[2] * sg * q[0] + R.u[2] * q[1] + R.f[2] * q[2];
        if (F) { onFlight(R, ax, az); ax = ON[0]; az = ON[1]; }
        let gh = under(R, w, ax, p[S * 3 + 1], az, F ? 0.6 : 0.3);
        if (ground - gh > 0.8) { ax = p[S * 3] - R.u[0] * 0.45 + R.r[0] * sg * 0.08; az = p[S * 3 + 2] - R.u[2] * 0.45 + R.r[2] * sg * 0.08; gh = Math.max(under(R, w, ax, p[S * 3 + 1], az, 0.3), ground - 0.4); } ay = Math.max(gh + 0.04, Math.min(ay, gh + (q[0] < 0.1 && R.f[1] > 0.5 ? 0.34 : 0.08)));
        if (R.prone) { ax = p[Wr * 3]; az = p[Wr * 3 + 2]; ay = gh; }
        seek(R, Wr, ax, ay, az, 5, rate(6) * act, 2.2, 0.6);
        const ue = p[E * 3 + 1] - under(R, w, p[E * 3], p[E * 3 + 1], p[E * 3 + 2], 0.1); if (ue > 0.16) v[E * 3 + 1] -= 10 * H * act;
      }
    }
  }
  // The head hangs heavier than the neck can hold.
  if (R.down < 0 && !R.thrown) { v[HD * 3 + 1] -= 8 * H; v[HD * 3] += R.r[0] * Math.sign(R.look) * 3 * H; v[HD * 3 + 2] += R.r[2] * Math.sign(R.look) * 3 * H; }
  // Limp arms drop; they do not float up past the shoulders.
  if (!R.thrown || t > 0.6) for (const [S, j] of [[SL, EL], [SL, WL], [SR, ER], [SR, WR]]) {
    const o = j * 3, lean = smooth(0.97, 0.6, R.u[1]); if (R.down < 0) v[o + 1] -= 7 * H * (1 - lean);
    const rel = v[o + 1] - v[S * 3 + 1]; if (R.down < 0 && rel > 0.4 && p[o + 1] > p[S * 3 + 1] - 0.25) v[o + 1] -= (rel - 0.4) * 0.25;
    if (R.down < 0 && t > 0.1) {
      // They hang at first, then trail along the body as it goes over, so no hand reaches out to catch it.
      const sg = S === SR ? 1 : -1, d = j === E_OF(S) ? 0.27 : 0.5, tl = R.trail[sg > 0 ? 1 : 0], ow = 0.12 + 0.1 * (tl - 0.7) * 2 * lean + (R.lie < 0 ? 0.08 * lean : 0), fo = (R.lie > 0 ? 0.4 : 0) * d * lean * (1.9 - tl);
      for (let c = 0; c < 3; c++) t4[c] = lerp(c === 1 ? -1 : 0, -R.u[c], lean);
      norm(t4);
      for (let c = 0; c < 3; c++) t5[c] = p[S * 3 + c] + t4[c] * d + R.r[c] * sg * ow + R.f[c] * fo;
      seek(R, j, t5[0], t5[1], t5[2], 8, rate(4 + 12 * lean), 4, 0.3 + 0.7 * lean); v[o + 1] += GRAV * 0.7 * lean * H;
    }
    if (R.down >= 0 && v[o + 1] > 0.5) v[o + 1] *= 0.85;
  }
  if (R.flight && t < 3) { const F = R.flight; for (let j = EL; j < NB; j++) { const o = j * 3, c = across(F, p[o], p[o + 2]), e = c - clamp(c, -F[4], F[4]); if (e) { const m = clamp(e * 60, -20, 20) * H; v[o] += F[3] * m; v[o + 2] -= F[2] * m; } } }
  if (R.down >= 0) for (const j of [KL, AL, KR, AR]) { if (v[j * 3 + 1] > 0.4) v[j * 3 + 1] *= 0.85; if ((R.near || R.hemmed) && v[j * 3 + 1] > 0) v[j * 3 + 1] *= 0.5; if (!(R.hit[j] & 1) && t - R.down > 0.2 && v[j * 3 + 1] > -1.5) v[j * 3 + 1] -= 8 * H; }
  return hW;
}
/** Which way the chest faces once down. */
function restFace(R, o) {
  let ux = R.u[0], uz = R.u[2]; const l = Math.hypot(ux, uz); if (l < 0.2) { ux = R.dx; uz = R.dz; } else { ux /= l; uz /= l; }
  const c = Math.cos(R.roll) * R.lie, s = Math.sin(R.roll); return set(o, -uz * s, c, ux * s);
}

function tick(R, w) {
  const p = R.p, v = R.v, q = R.q, n = R.gun ? NP : NB; R.t += H; R.ticks++; const t = R.t; frames(R);
  const hW = guide(R, w), lying = R.down >= 0;
  const late = lying ? smooth(0.8, 2.0, t - R.down) : 0, drag = Math.exp(-(0.2 + late * 6) * H);
  for (let i = 0; i < n; i++) {
    const o = i * 3; v[o + 1] -= GRAV * H; v[o] *= drag; v[o + 1] *= drag; v[o + 2] *= drag;
    const sp = Math.hypot(v[o], v[o + 1], v[o + 2]); if (sp > 12) { const m = 12 / sp; v[o] *= m; v[o + 1] *= m; v[o + 2] *= m; }
    q[o] = p[o]; q[o + 1] = p[o + 1]; q[o + 2] = p[o + 2]; p[o] += v[o] * H; p[o + 1] += v[o + 1] * H; p[o + 2] += v[o + 2] * H;
  }
  // Joint limits reshape the body; they never shove the whole of it along.
  let cx = 0, cy = 0, cz = 0, M = 0; for (let i = 0; i < NB; i++) { const m = 1 / R.inv[i]; M += m; cx -= p[i * 3] * m; cy -= p[i * 3 + 1] * m; cz -= p[i * 3 + 2] * m; }
  for (let it = 0; it < 5; it++) solve(R, it);
  for (let i = 0; i < NB; i++) { const m = 1 / R.inv[i]; cx += p[i * 3] * m; cy += p[i * 3 + 1] * m; cz += p[i * 3 + 2] * m; }
  cx /= M; cy /= M; cz /= M; for (let i = 0; i < NB; i++) { p[i * 3] -= cx; p[i * 3 + 1] -= cy; p[i * 3 + 2] -= cz; }
  frames(R);

  R.hit.fill(0);
  const fy = R.f[1], flat = Math.abs(fy), depth = fy > 0 ? R.back : R.front;
  for (let i = 0; i < n; i++) {
    const r = R.rad[i]; let rv = r;
    if (i === W) rv = lerp(0.16, 0.13, flat); else if (i === HL || i === HR) rv = lerp(0.09, 0.12, flat);
    else if (i === SL || i === SR) rv = lerp(0.08, depth, flat); else if (i === NK) rv = lerp(0.11, depth * 0.9, flat);
    else if (i === AL || i === AR) rv = 0.065;
    collide(R, w, i, i <= NK ? 0.13 : r, rv);
  }
  if (R.cols.length && R.ticks % 3 === 0) {
    for (let i = 1; i < NB; i++) { const j = PARENT[i] * 3, o = i * 3; if (sameSide(R, i, p[j], p[j + 1], p[j + 2], 0.03)) { q[o] = p[o]; q[o + 1] = p[o + 1]; q[o + 2] = p[o + 2]; } }
    if (R.gun) sameSide(R, G1, p[G0 * 3], p[G0 * 3 + 1], p[G0 * 3 + 2], 0.02);
  }

  let energy = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 3; let vx = (p[o] - q[o]) / H, vy = (p[o + 1] - q[o + 1]) / H, vz = (p[o + 2] - q[o + 2]) / H;
    if (!(R.hit[i])) { const ex = vx - v[o], ey = vy - v[o + 1], ez = vz - v[o + 2], el = Math.hypot(ex, ey, ez); if (el > 1) { const m = 1 / el; vx = v[o] + ex * m; vy = v[o + 1] + ey * m; vz = v[o + 2] + ez * m; } }
    if (R.hit[i] & 1) {
      const nx = R.n[o], ny = R.n[o + 1], nz = R.n[o + 2]; let vn = vx * nx + vy * ny + vz * nz, tx = vx - nx * vn, ty = vy - ny * vn, tz = vz - nz * vn;
      const push = Math.max(-(v[o] * nx + v[o + 1] * ny + v[o + 2] * nz), GRAV * H), ts = Math.hypot(tx, ty, tz);
      const limb = i > HD && i < NB; let mu = i >= G0 ? 1 : lying ? (limb && t - R.down < 1.0 ? 0.4 : (R.shift || R.ease) && t - R.down < 1 ? 0.3 : R.run && t - R.down < 0.3 ? 0.7 : 1.2) : 0.8; if ((R.stuck && !lying) || (!lying && i >= KL && i <= AR)) mu = lerp(0.8, 0.2, R.stuck ? 1 : R.give || 0); else if (!lying && i >= EL && i <= WR) mu = 0.15;
      if (ts > 1e-6) { const f = Math.max(0, 1 - mu * push / ts) * Math.exp(-(lying ? 4 : 1) * H); tx *= f; ty *= f; tz *= f; }
      vn = vn > 0 ? Math.min(vn, 0.5) * 0.2 : 0; if (i >= G0 && push > 2.5) vn = push * 0.15;
      vx = tx + nx * vn; vy = ty + ny * vn; vz = tz + nz * vn;
    }
    if (R.hit[i] & 2) { const nx = R.wn[o], ny = R.wn[o + 1], nz = R.wn[o + 2], vn = vx * nx + vy * ny + vz * nz; vx -= nx * vn; vy -= ny * vn; vz -= nz * vn; const f = Math.exp(-3 * H); vx *= f; vy *= f; vz *= f; }
    v[o] = vx; v[o + 1] = vy; v[o + 2] = vz;
    if (i < NB) energy = Math.max(energy, vx * vx + vy * vy + vz * vz);
  }
  // Flesh resists: each joint's speed is drawn toward its neighbour's.
  const jd = 1 - Math.exp(-(lying ? 8 : 4) * H);
  for (let i = HD; i < NB; i++) { const a = PARENT[i] * 3, b = i * 3, wa = R.inv[PARENT[i]], wb = R.inv[i], s = jd / (wa + wb); for (let c = 0; c < 3; c++) { const d = (v[b + c] - v[a + c]) * s; v[b + c] -= d * wb; v[a + c] += d * wa; } }

  const G = R.gun; if (G) {
    norm(sub(t1, p, G1, G0)); ortho(G.side, t1);
    const on = (R.hit[G0] | R.hit[G1]) & 1;
    if (on && G.landed < 0) { G.landed = t; if (!G.keep) G.hold = Math.min(G.hold, t + 0.05); }
    if (G.keep && lying && t - R.down > 0.8) G.hold = 0;
    if (G.landed < 0) { cross(t2, t1, G.side); const an = G.spin * H; norm(mix(G.side, G.side, Math.cos(an), t2, Math.sin(an))); }
    else { // tip over onto its flat
      const i = (R.hit[G0] & 1) ? G0 : G1; if (on) set(t3, R.n[i * 3], R.n[i * 3 + 1], R.n[i * 3 + 2]); else set(t3, 0, 1, 0);
      if (Math.abs(dot(t3, t1)) < 0.95) { ortho(t3, t1); const d = dot(G.side, t3), sg = Math.abs(d) < 0.2 ? G.flip : Math.sign(d); cross(t2, t1, G.side); const an = Math.atan2(dot(t2, t3) * sg, d * sg), st = clamp(an, -10 * H, 10 * H); norm(mix(G.side, G.side, Math.cos(st), t2, Math.sin(st))); }
      // A gun stood on end against something falls flat too.
      if (t - G.landed > 0.3 && Math.abs(t1[1]) > 0.5) { const hi = t1[1] > 0 ? G1 : G0, lo = hi === G1 ? G0 : G1; let x = p[hi * 3] - p[lo * 3], z = p[hi * 3 + 2] - p[lo * 3 + 2]; const l = Math.hypot(x, z); if (l < 0.05) { x = R.dx; z = R.dz; } else { x /= l; z /= l; } v[hi * 3] += x * 8 * H; v[hi * 3 + 2] += z * 8 * H; v[lo * 3] -= x * 8 * H; v[lo * 3 + 2] -= z * 8 * H; }
      for (let c = 0; c < 3; c++) { const m = (v[G0 * 3 + c] + v[G1 * 3 + c]) / 2; v[G0 * 3 + c] = lerp(v[G0 * 3 + c], m, 0.03); v[G1 * 3 + c] = lerp(v[G1 * 3 + c], m, 0.03); }
    }
  }
  if (lying && t - R.down > 0.9 && energy < 0.12) R.still += H; else R.still = Math.max(0, R.still - H * 0.5);
  if (R.still > 0.3 || (lying && t - R.down > 2.6) || (t > 6 && hW < 1) || t > 14) { R.asleep = true; v.fill(0); }
}

const u_ = V(), f_ = V(), r_ = V();
/** Joints into bones. */
function pose_(R, dt) {
  const p = R.p, B = R.b; frames(R);
  const X = (i) => p[i * 3], Y = (i) => p[i * 3 + 1], Z = (i) => p[i * 3 + 2], u = u_, f = f_, r = r_;
  // The waist gives a little: the hips tip against the chest while falling and lie a touch straighter after.
  const bend = R.curl * (R.lie < 0 ? 1.2 : 0.8) * smooth(0, 0.3, R.t) * (R.down >= 0 ? lerp(1, 0.45, smooth(0, 0.8, R.t - R.down)) : 1) * (R.prone ? 0.2 : 1);
  norm(mix(u, R.u, 1, R.f, -bend));
  const mx = (X(HL) + X(HR)) / 2, my = (Y(HL) + Y(HR)) / 2, mz = (Z(HL) + Z(HR)) / 2;
  bone(B, PEL, mx + u[0] * 0.02, my + u[1] * 0.02, mz + u[2] * 0.02, u, R.f);
  bone(B, CHE, X(NK) - R.u[0] * 0.5, Y(NK) - R.u[1] * 0.5, Z(NK) - R.u[2] * 0.5, R.u, R.f);
  // Head lolls round to one side.
  norm(sub(u, p, HD, NK)); norm(mix(u, u, 0.85, R.u, 0.15));
  const k = dt ? 1 - Math.exp(-7 * dt) : 1, lie = R.down >= 0 ? 1 : 0.4 * smooth(0, 0.4, R.t), look = R.f[1] < -0.6 ? Math.sign(R.look) * 1.2 : R.look;
  norm(mix(f, R.f, Math.cos(look * lie), R.r, Math.sin(look * lie)));
  if (dt) { norm(mix(R.hf, R.hf, 1 - k, f, k)); ortho(R.hf, u); }
  bone(B, HEA, X(NK), Y(NK), Z(NK), u, dt ? R.hf : f);

  for (let l = 0; l < 4; l++) {
    const arm = l < 2, s = l & 1, sg = s ? 1 : -1, a = arm ? (s ? SR : SL) : (s ? HR : HL), j = arm ? (s ? ER : EL) : (s ? KR : KL), e = j + 1, b = arm ? (s ? UAR : UAL) : (s ? THR : THL);
    norm(sub(t1, p, e, a)); sub(t2, p, j, a); const d = dot(t2, t1); set(t2, t2[0] - t1[0] * d, t2[1] - t1[1] * d, t2[2] - t1[2] * d); const bb = Math.hypot(t2[0], t2[1], t2[2]);
    // Where the front of the limb looks: knees along the bend, elbows against it.
    if (arm) {
      if (R.real) { norm(set(f, R.f[0] - R.r[0] * sg * 0.6 + R.u[0] * 0.3, R.f[1] - R.r[1] * sg * 0.6 + R.u[1] * 0.3, R.f[2] - R.r[2] * sg * 0.6 + R.u[2] * 0.3)); const m = smooth(0.02, 0.1, bb) * 0.85; if (m > 0) norm(mix(f, f, 1 - m, t2, -m / bb)); }
      else set(f, R.f[0], R.f[1], R.f[2]);
    } else { norm(mix(f, R.f, 1, R.r, sg * 0.12)); const m = smooth(0.03, 0.16, bb) * 0.7; if (m > 0) norm(mix(f, f, 1 - m, t2, m / bb)); }
    const F = R.lf[l]; if (dt) { const q = 1 - Math.exp(-14 * dt); norm(mix(F, F, 1 - q, f, q)); } const ff = dt ? F : f;
    norm(sub(u, p, a, j)); bone(B, b, X(a), Y(a), Z(a), u, ff);
    norm(sub(u, p, j, e)); bone(B, b + 1, X(j), Y(j), Z(j), u, ff);
    if (arm) {
      norm(mix(r, ff, 0.6, R.r, -sg * 0.8)); if (dt) norm(mix(R.hand[s], R.hand[s], 1 - k, r, k));
      norm(set(t3, u[0] + r[0] * 0.2, u[1] + r[1] * 0.2 + 0.12, u[2] + r[2] * 0.2));
      bone(B, b + 2, X(e), Y(e), Z(e), t3, dt ? R.hand[s] : r);
    } else {
      // The foot lets go: toes point on along the shin and fall outward.
      const rel = smooth(0.15, 1.0, R.t); ortho(set(t3, ff[0], ff[1], ff[2]), u);
      norm(mix(t4, u, 1 - rel * 0.5, t3, rel * 0.7));
      norm(mix(t5, t3, 1, u, -rel * 0.8)); for (let c = 0; c < 3; c++) t5[c] += R.r[c] * sg * 0.35 * rel; norm(t5);
      if (t5[1] < -0.25) { t5[1] = lerp(t5[1], -0.25, rel); norm(t5); }
      if (dt) { const q = Math.min(1, k * 1.6); norm(mix(R.fu[s], R.fu[s], 1 - q, t4, q)); norm(mix(R.ff[s], R.ff[s], 1 - q, t5, q)); bone(B, b + 2, X(e), Y(e), Z(e), R.fu[s], R.ff[s]); }
      else bone(B, b + 2, X(e), Y(e), Z(e), t4, t5);
    }
  }
  const G = R.gun; if (G) {
    norm(sub(t1, p, G1, G0)); ortho(G.side, t1); const sx = G.side; let Yv, Zv;
    if (G.ax === 2) { Zv = set(t2, -t1[0], -t1[1], -t1[2]); Yv = cross(t3, Zv, sx); } else { Yv = set(t2, t1[0], t1[1], t1[2]); Zv = cross(t3, sx, Yv); }
    const m = G.m; for (let c = 0; c < 3; c++) { m[c * 4] = sx[c]; m[c * 4 + 1] = Yv[c]; m[c * 4 + 2] = Zv[c]; m[c * 4 + 3] = (p[G0 * 3 + c] + p[G1 * 3 + c]) / 2 - (sx[c] * G.mid[0] + Yv[c] * G.mid[1] + Zv[c] * G.mid[2]); }
  }
}

/** Ease out of the drawn pose over the first moments. */
function blend(R) {
  const k = smooth(0, 0.18, R.t); if (k >= 1) return; const B = R.b, A = R.b0, u = u_, f = f_;
  for (let b = 0; b < 15; b++) {
    const o = b * 12;
    set(u, lerp(A[o + 1], B[o + 1], k), lerp(A[o + 5], B[o + 5], k), lerp(A[o + 9], B[o + 9], k));
    set(f, -lerp(A[o + 2], B[o + 2], k), -lerp(A[o + 6], B[o + 6], k), -lerp(A[o + 10], B[o + 10], k));
    if (Math.hypot(f[0], f[1], f[2]) < 0.05) set(f, -B[o + 2], -B[o + 6], -B[o + 10]);
    bone(B, b, B[o + 3] + R.off[b * 3] * (1 - k), B[o + 7] + R.off[b * 3 + 1] * (1 - k), B[o + 11] + R.off[b * 3 + 2] * (1 - k), norm(u), f);
  }
}

/** Advance a dead body. Its place follows the middle of the trunk. */
export function stepFall(a, dt, w) {
  const R = a.rag || build(a, w); if (R.asleep || !(dt > 0)) return;
  const p = R.p;
  if (Math.abs(p[0] - R.gx) > 1.2 || Math.abs(p[2] - R.gz) > 1.2 || Math.abs(p[1] - R.gy) > 1.5 || (w.fleet?.list?.length && (R.re = (R.re || 0) + dt) > 0.3)) { R.re = 0; gather(R, w); }
  terrainN(R, w);
  R.acc = Math.min(R.acc + dt, 0.1); while (R.acc >= H - 1e-6 && !R.asleep) { R.acc -= H; tick(R, w); }
  if (!Number.isFinite(p[0] + p[1] + p[2])) { R.asleep = true; return; }
  pose_(R, dt); blend(R);
  const x = (p[0] + p[NK * 3]) / 2, z = (p[2] + p[NK * 3 + 2]) / 2;
  a.x = a.rx = clamp(x, -BOUND, BOUND); a.z = a.rz = clamp(z, -BOUND, BOUND);
  a.y = a.ry = Math.max(under(R, w, x, p[1], z, 0.1), p[1] - 1.15);
  if (R.asleep) a.vx = a.vy = a.vz = 0;
}

/** Where the dropped gun lies, and a free spot beside the body for the rest of the kit. */
export function restSpots(a, w) {
  const R = a.rag; if (!R) return null; const p = R.p; gather(R, w); const out = { gun: null, kit: null };
  if (R.gun) { const x = (p[G0 * 3] + p[G1 * 3]) / 2, y = (p[G0 * 3 + 1] + p[G1 * 3 + 1]) / 2, z = (p[G0 * 3 + 2] + p[G1 * 3 + 2]) / 2; out.gun = [x, under(R, w, x, y, z, 0.05), z]; }
  let ax = p[NK * 3] - p[0], az = p[NK * 3 + 2] - p[2]; const l = Math.hypot(ax, az) || 1; ax /= l; az /= l;
  let best = -1e9;
  for (let i = 0; i < 24; i++) {
    const an = i / 12 * Math.PI * 2, far = i < 12 ? 0.65 : 0.9, cx = Math.cos(an), cz = Math.sin(an), x = p[0] + cx * far, z = p[2] + cz * far;
    if (room(R, cx, cz, p[1] + 0.15, far + 0.25) < far + 0.25) continue; const g = under(R, w, x, p[1] + 0.1, z, 0.25); let near = 9;
    for (let j = 1; j < NB; j++) { const o = j * 3, q = PARENT[j] * 3; for (const m of [0, 0.5, 1]) near = Math.min(near, Math.hypot(lerp(p[q], p[o], m) - x, lerp(p[q + 2], p[o + 2], m) - z)); }
    if (out.gun) near = Math.min(near, Math.hypot(out.gun[0] - x, out.gun[2] - z));
    const s = Math.min(near, 0.5) - Math.abs(g - (p[1] - 0.15)) - Math.abs(cx * ax + cz * az) * 0.1 - Math.max(0, cx * ax + cz * az) * 0.2 - (far - 0.65) * 0.3; if (s > best) { best = s; out.kit = [x, g, z]; }
  }
  return out;
}
