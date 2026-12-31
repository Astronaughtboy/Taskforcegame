// The ghillie suit a soldier wears: short strips of jute laid close over the measured outline of each limb, the trunk and a snug hood.
// The cloth underneath takes the suit's colour (see the people shaders), so no uniform shows between the strips.
// Under the hood sits a knitted balaclava with one narrow opening for the eyes.
import * as THREE from 'three';

const [PEL, CHE, HEA, UAL, FAL, , UAR, FAR, , THL, SHL, , THR, SHR] = [...Array(15).keys()];
const TAU = Math.PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const PAL = [[0.038, 0.055, 0.024], [0.062, 0.082, 0.032], [0.09, 0.1, 0.04], [0.12, 0.105, 0.046], [0.07, 0.058, 0.03], [0.1, 0.078, 0.036], [0.05, 0.048, 0.026], [0.11, 0.09, 0.038]];

/** Each covered piece: bone, the span along it, the neighbours whose cloth may shape it, the widest it may reach, strip length, half width, lift at the tip, and how far strips may run past its lower end. */
const PIECES = [
  { b: PEL, y0: -0.07, y1: 0.08, near: [CHE, THL, THR], max: 0.25, len: 0.09, w: 0.014, lift: 0.024, over: 0.02 },
  { b: CHE, y0: -0.02, y1: 0.53, near: [PEL], max: 0.235, len: 0.1, w: 0.015, lift: 0.026, over: 0.04 },
  { b: HEA, y0: -0.03, y1: 0.27, near: [], max: 0.16, len: 0.07, w: 0.012, lift: 0.017, over: 0.05, hood: 1 },
  ...[[UAL, FAL], [UAR, FAR]].flatMap(([U, F]) => [
    { b: U, y0: -0.29, y1: 0.04, near: [F, CHE], max: 0.085, len: 0.075, w: 0.012, lift: 0.018, over: 0.025 },
    { b: F, y0: -0.275, y1: 0.03, near: [U], max: 0.075, len: 0.05, w: 0.01, lift: 0.008, over: 0.012 },
  ]),
  ...[[THL, SHL, -1], [THR, SHR, 1]].flatMap(([T, K, s]) => [
    { b: T, y0: -0.45, y1: -0.02, near: [PEL, K], max: 0.13, len: 0.1, w: 0.014, lift: 0.024, over: 0.03, s },
    { b: K, y0: -0.41, y1: 0.03, near: [T], max: 0.12, len: 0.09, w: 0.013, lift: 0.022, over: 0.035, s },
  ]),
];

/** Solves the 3x4 map from rest space to a bone's space out of points known in both. */
function solve(A, L) {
  const n = A.length / 3; if (n < 8) return null; const M = new Float64Array(28);
  for (let i = 0; i < n; i++) { const r = [A[i * 3], A[i * 3 + 1], A[i * 3 + 2], 1]; for (let j = 0; j < 4; j++) { for (let k = 0; k < 4; k++) M[j * 7 + k] += r[j] * r[k]; for (let k = 0; k < 3; k++) M[j * 7 + 4 + k] += r[j] * L[i * 3 + k]; } }
  for (let c = 0; c < 4; c++) {
    let p = c; for (let r = c + 1; r < 4; r++) if (Math.abs(M[r * 7 + c]) > Math.abs(M[p * 7 + c])) p = r;
    if (Math.abs(M[p * 7 + c]) < 1e-9) return null; if (p !== c) for (let k = 0; k < 7; k++) { const t = M[c * 7 + k]; M[c * 7 + k] = M[p * 7 + k]; M[p * 7 + k] = t; }
    const d = M[c * 7 + c]; for (let k = 0; k < 7; k++) M[c * 7 + k] /= d;
    for (let r = 0; r < 4; r++) if (r !== c) { const f = M[r * 7 + c]; for (let k = 0; k < 7; k++) M[r * 7 + k] -= f * M[c * 7 + k]; }
  }
  const T = new Float64Array(12); for (let k = 0; k < 3; k++) for (let j = 0; j < 4; j++) T[k * 4 + j] = M[j * 7 + 4 + k]; return T;
}

/** A real body (see openPeople in models.js) as triangles in rest space, with each corner's bone and each bone's map. */
export function realBody(P, k = 0) {
  const b = P.list[k], d = new DataView(P.v.buffer, P.v.byteOffset, P.v.byteLength), half = THREE.DataUtils.fromHalfFloat, n = b.n, at = new Float32Array(n * 3), own = new Int8Array(n).fill(-1), skin = new Uint8Array(n), A = [], L = [];
  for (let i = 0; i < 15; i++) { A.push([]); L.push([]); }
  for (let i = 0; i < n; i++) {
    const o = (b.v + i) * 44, bn = d.getUint32(o + 28, true), e = bn & 15, f = (bn >> 4) & 15, pv = (bn >> 8) & 15, kind = (bn >> 12) & 7, w = d.getInt8(o + 15) / 127;
    if (pv || kind === 3 || e > 14 || f > 14) continue;
    const x = d.getInt16(o + 36, true) / 32767 * 2, y = d.getInt16(o + 38, true) / 32767 * 2, z = d.getInt16(o + 40, true) / 32767 * 2; at[i * 3] = x; at[i * 3 + 1] = y; at[i * 3 + 2] = z; own[i] = w >= 0.5 ? e : f; skin[i] = kind === 2 ? 1 : kind === 0 && y > 1.64 ? 2 : 0;
    if (A[e].length < 900) { A[e].push(x, y, z); L[e].push(d.getFloat32(o, true), d.getFloat32(o + 4, true), d.getFloat32(o + 8, true)); }
    if (f !== e && A[f].length < 900) { A[f].push(x, y, z); L[f].push(half(d.getUint16(o + 16, true)), half(d.getUint16(o + 18, true)), half(d.getUint16(o + 20, true))); }
  }
  const tris = []; for (let t = b.i; t < b.i + b.t; t += 3) { const i = P.i[t], j = P.i[t + 1], m = P.i[t + 2]; if (own[i] >= 0 && own[j] >= 0 && own[m] >= 0) tris.push(i, j, m); }
  return { at, own, skin, tris, map: A.map((a, i) => solve(a, L[i])) };
}

/** The built soldier's bare body, each piece already in its bone's space. */
export function builtBody(g) {
  const P = g.attributes.position.array, B = g.attributes.aBone.array, own = new Int8Array(B.length).fill(-1), tris = [];
  for (let i = 0; i < B.length; i += 3) if (B[i] < 16) { own[i] = own[i + 1] = own[i + 2] = B[i]; tris.push(i, i + 1, i + 2); }
  return { at: P, own, tris, map: null };
}

const NA = 24, DY = 0.02;
/** The outline of one piece: for each height and bearing, how far out the cloth reaches from a middle line. */
function outline(body, pc) {
  const T = body.map ? body.map[pc.b] : null; if (body.map && !T) return null;
  const { at, own, tris } = body, S = [], Q = new Float64Array(9), ok = new Uint8Array(16); ok[pc.b] = 1; if (T) for (const o of pc.near) ok[o] = 1;
  const ya = pc.y0 - DY, yb = pc.y1 + DY; let top = -9, bot = 9;
  for (let t = 0; t < tris.length; t += 3) {
    const i = tris[t], j = tris[t + 1], k = tris[t + 2]; if (!ok[own[i]] || !ok[own[j]] || !ok[own[k]]) continue;
    for (let m = 0; m < 3; m++) { const q = tris[t + m] * 3, x = at[q], y = at[q + 1], z = at[q + 2]; if (T) for (let r = 0; r < 3; r++) Q[m * 3 + r] = T[r * 4] * x + T[r * 4 + 1] * y + T[r * 4 + 2] * z + T[r * 4 + 3]; else { Q[m * 3] = x; Q[m * 3 + 1] = y; Q[m * 3 + 2] = z; } }
    if (Math.max(Q[1], Q[4], Q[7]) < ya || Math.min(Q[1], Q[4], Q[7]) > yb) continue;
    const lim = pc.max * (own[i] === pc.b || own[j] === pc.b || own[k] === pc.b ? 1.25 : 1), lim2 = lim * lim, ax = Q[0], ay = Q[1], az = Q[2], ux = Q[3] - ax, uy = Q[4] - ay, uz = Q[5] - az, vx = Q[6] - ax, vy = Q[7] - ay, vz = Q[8] - az;
    const e = Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, (ux - vx) ** 2 + (uy - vy) ** 2 + (uz - vz) ** 2)), s = clamp(Math.ceil(e / 0.022), 1, 12);
    for (let u = 0; u <= s; u++) for (let v = 0; v <= s - u; v++) {
      const fu = u / s, fv = v / s, y = ay + uy * fu + vy * fv; if (y < ya || y > yb) continue;
      const x = ax + ux * fu + vx * fv, z = az + uz * fu + vz * fv; if (x * x + z * z > lim2) continue;
      S.push(x, y, z); if (y > top) top = y; if (y < bot) bot = y;
    }
  }
  if (S.length < 60) return null;
  const y0 = pc.b === FAL || pc.b === FAR ? pc.y0 : Math.max(pc.y0, bot), y1 = pc.hood ? top + 0.018 : Math.min(pc.y1, top), NY = Math.max(4, Math.round((y1 - y0) / DY) + 1), dy = (y1 - y0) / (NY - 1);
  // The middle line of each height, smoothed along the piece. The trunk and head stay on the centre.
  const lo = new Float32Array(NY * 2).fill(9), hi = new Float32Array(NY * 2).fill(-9), row = (y) => clamp(Math.round((y - y0) / dy), 0, NY - 1);
  for (let i = 0; i < S.length; i += 3) { const r = row(S[i + 1]) * 2; lo[r] = Math.min(lo[r], S[i]); hi[r] = Math.max(hi[r], S[i]); lo[r + 1] = Math.min(lo[r + 1], S[i + 2]); hi[r + 1] = Math.max(hi[r + 1], S[i + 2]); }
  let C = new Float32Array(NY * 2); const has = (r) => hi[r * 2] - lo[r * 2] > 0.03 && hi[r * 2 + 1] - lo[r * 2 + 1] > 0.03;
  for (let r = 0; r < NY; r++) { let q = -1; for (let o = 0; o < NY && q < 0; o++) { if (r - o >= 0 && has(r - o)) q = r - o; else if (r + o < NY && has(r + o)) q = r + o; } if (q >= 0) { C[r * 2] = pc.b > HEA ? (lo[q * 2] + hi[q * 2]) / 2 : 0; C[r * 2 + 1] = (lo[q * 2 + 1] + hi[q * 2 + 1]) / 2; } }
  for (let it = 0; it < 6; it++) { const N = C.slice(); for (let r = 1; r < NY - 1; r++) for (let a = 0; a < 2; a++) N[r * 2 + a] = (C[r * 2 - 2 + a] + 2 * C[r * 2 + a] + C[r * 2 + 2 + a]) / 4; C = N; }
  if (pc.hood) { let m = 0; for (let r = 0; r < NY; r++) m += C[r * 2 + 1] / NY; for (let r = 0; r < NY; r++) C[r * 2 + 1] = m; }
  let R = new Float32Array(NY * NA);
  for (let i = 0; i < S.length; i += 3) {
    const r = row(S[i + 1]), x = S[i] - C[r * 2], z = S[i + 2] - C[r * 2 + 1], a = ((Math.round(Math.atan2(x, z) / TAU * NA) % NA) + NA) % NA, q = r * NA + a, d = Math.min(Math.hypot(x, z), pc.max);
    if (d > R[q]) R[q] = d;
  }
  // Gaps close from the nearest known reach around the ring, then along the piece.
  const full = new Uint8Array(NY);
  for (let r = 0; r < NY; r++) {
    const o = r * NA; let cnt = 0, mx = 0; for (let a = 0; a < NA; a++) { if (R[o + a] > 0) cnt++; mx = Math.max(mx, R[o + a]); }
    if (cnt < NA * 0.25) { R.fill(0, o, o + NA); continue; } full[r] = 1;
    for (let a = 0; a < NA; a++) if (R[o + a] < mx * 0.45) R[o + a] = 0;
    const src = R.slice(o, o + NA);
    for (let a = 0; a < NA; a++) if (!src[a]) { let l = 1, h = 1; while (!src[(a - l + NA) % NA]) l++; while (!src[(a + h) % NA]) h++; R[o + a] = src[(a - l + NA) % NA] + (src[(a + h) % NA] - src[(a - l + NA) % NA]) * l / (l + h); }
  }
  for (let r = 0; r < NY; r++) if (!full[r]) { let l = r, h = r; while (l >= 0 && !full[l]) l--; while (h < NY && !full[h]) h++; if (l < 0 && h >= NY) return null; for (let a = 0; a < NA; a++) R[r * NA + a] = l < 0 ? R[h * NA + a] : h >= NY ? R[l * NA + a] : R[l * NA + a] + (R[h * NA + a] - R[l * NA + a]) * (r - l) / (h - l); }
  const raw = R.slice(), at2 = (G, r, a) => G[clamp(r, 0, NY - 1) * NA + ((a + NA) % NA)];
  for (let it = 0; it < 2; it++) { const N = new Float32Array(R.length); for (let r = 0; r < NY; r++) for (let a = 0; a < NA; a++) { const m = (at2(R, r, a) * 4 + at2(R, r, a - 1) * 2 + at2(R, r, a + 1) * 2 + at2(R, r - 1, a) * 2 + at2(R, r + 1, a) * 2) / 12; N[r * NA + a] = Math.max(m, raw[r * NA + a] * 0.97); } R = N; }
  if (pc.hood) {
    // A hood is an even oval round the skull: it hangs from the crown past the ears to the collar and sits close over the chin.
    let sx = 0, sf = 0, sb = 0; for (let r = 0; r < NY; r++) { sx = Math.max(sx, R[r * NA + NA / 4], R[r * NA + NA * 3 / 4]); sb = Math.max(sb, R[r * NA]); sf = Math.max(sf, R[r * NA + NA / 2 - 3], R[r * NA + NA / 2 + 3]); }
    sx = Math.min(sx, 0.095) + 0.012; sf = Math.min(sf, 0.1) + 0.012; sb += 0.012; const mid = y0 + (y1 - y0) * 0.55;
    for (let r = 0; r < NY; r++) {
      const y = y0 + r * dy, t = clamp((y - mid) / (y1 - mid), 0, 1), k = Math.max(0.1, Math.sqrt(1 - t ** 2.1)), low = clamp((mid - 0.04 - y) / 0.1, 0, 1);
      for (let a = 0; a < NA; a++) { const th = a / NA * TAU, c = Math.cos(th), e = Math.sin(th), fr = Math.max(0, -c), rz = (c > 0 ? sb : sf) * (1 - low * fr * 0.12) * (1 + low * (1 - fr) * 0.04); R[r * NA + a] = k / Math.sqrt((e / sx) ** 2 + (c / rz) ** 2);
        // The hood stands clear of the balaclava and draws in onto it beside the jaw.
        const H = body.head; if (H && c < 0.5 && y < H.eye + 0.06) { const tuck = smooth(H.eye - 0.01, H.eye - 0.09, y) * smooth(-0.5, 0.3, -c) * 0.6, cz = C[r * 2 + 1], d0 = R[r * NA + a]; let d = d0; for (let i = 0; i < 3; i++) { const x = e * d, z = cz + c * d - MZ, want = H.cloth(Math.atan2(x, -z), y) + 0.014; d *= want / Math.max(0.02, Math.hypot(x, z)); } R[r * NA + a] = d < d0 ? d0 + (d - d0) * tuck : Math.min(d, d0 + 0.008 * smooth(H.eye + 0.06, H.eye + 0.02, y)); } }
    }
  }
  if (pc.b === CHE) for (let r = 0; r < NY; r++) { const t = clamp((y0 + r * dy - 0.46) / 0.07, 0, 1); if (t > 0) for (let a = 0; a < NA; a++) R[r * NA + a] = Math.min(R[r * NA + a], 0.2 - t * 0.095); }
  // Distance along each meridian, so strips keep their length over shoulders and the crown.
  const D = new Float32Array(NY * NA); for (let r = 1; r < NY; r++) for (let a = 0; a < NA; a++) D[r * NA + a] = D[(r - 1) * NA + a] + Math.hypot(dy, R[r * NA + a] - R[(r - 1) * NA + a]);
  return { y0, y1, dy, NY, C, R, D };
}

// The balaclava. KNIT is its stuff in the gear shaders; the people shaders draw the same knit and opening on the skin beneath it.
const KNIT = 12, WOOL = [0.07, 0.071, 0.034], MZ = -0.012, MR = 0.1, MA = 96, MD = 0.004, MY = -0.08, MN = 90;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Half the height of the eye opening, above and below its middle, at x across the face. The lower edge rides up over the nose. */
const SW = 0.054, slit = (x) => { const t = Math.min(1, Math.abs(x) / SW), k = Math.sqrt(1 - t ** 4); return [0.0145 * k * (1 - 0.35 * Math.exp(-((x / 0.014) ** 2))), 0.0155 * k]; };

/** How far the head reaches from an upright line through it, and how far cloth stretched over it stands. */
function headFit(body) {
  const T = body.map ? body.map[HEA] : null; if (body.map && !T) return null;
  const { at, own, skin, tris } = body, raw = new Float32Array(MA * MN), Q = new Float64Array(9); let top = -9, ey = 0, en = 0;
  const put = (x, y, z) => { const r = Math.round((y - MY) / MD); if (r < 0 || r >= MN) return; const d = Math.sqrt(x * x + (z - MZ) ** 2); if (d > 0.16) return; const q = r * MA + ((Math.round(Math.atan2(x, MZ - z) / TAU * MA) % MA) + MA) % MA; if (d > raw[q]) raw[q] = d; };
  for (let t = 0; t < tris.length; t += 3) {
    const i = tris[t], j = tris[t + 1], k = tris[t + 2]; if (T ? !skin[i] || !skin[j] || !skin[k] : own[i] !== HEA) continue;
    for (let m = 0; m < 3; m++) { const q = tris[t + m] * 3, x = at[q], y = at[q + 1], z = at[q + 2]; if (T) for (let r = 0; r < 3; r++) Q[m * 3 + r] = T[r * 4] * x + T[r * 4 + 1] * y + T[r * 4 + 2] * z + T[r * 4 + 3]; else { Q[m * 3] = x; Q[m * 3 + 1] = y; Q[m * 3 + 2] = z; } }
    if (T && skin[i] === 2) { ey += Q[1]; en++; continue; }
    const ax = Q[0], ay = Q[1], az = Q[2], ux = Q[3] - ax, uy = Q[4] - ay, uz = Q[5] - az, vx = Q[6] - ax, vy = Q[7] - ay, vz = Q[8] - az;
    top = Math.max(top, ay, Q[4], Q[7]);
    const s = clamp(Math.ceil(Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, (ux - vx) ** 2 + (uy - vy) ** 2 + (uz - vz) ** 2)) / 0.0035), 1, 24);
    for (let u = 0; u <= s; u++) for (let v = 0; v <= s - u; v++) put(ax + (ux * u + vx * v) / s, ay + (uy * u + vy * v) / s, az + (uz * u + vz * v) / s);
  }
  if (top < 0.1) return null;
  const last = Math.min(MN - 1, Math.floor((top - MY) / MD)), full = new Uint8Array(MN);
  for (let r = 0; r <= last; r++) {
    const o = r * MA, src = raw.slice(o, o + MA); let cnt = 0; for (const v of src) if (v > 0) cnt++;
    if (cnt < MA * 0.3) continue; full[r] = 1;
    for (let a = 0; a < MA; a++) if (!src[a]) { let l = 1, h = 1; while (!src[(a - l + MA) % MA]) l++; while (!src[(a + h) % MA]) h++; raw[o + a] = src[(a - l + MA) % MA] + (src[(a + h) % MA] - src[(a - l + MA) % MA]) * l / (l + h); }
  }
  const first = full.indexOf(1); if (first < 0) return null;
  for (let r = 0; r < MN; r++) if (!full[r]) { let l = r, h = r; while (l >= 0 && !full[l]) l--; while (h < MN && !full[h]) h++; for (let a = 0; a < MA; a++) raw[r * MA + a] = l < 0 ? raw[h * MA + a] : h >= MN ? raw[l * MA + a] * clamp(1 - (r - l) / (last - l + 2), 0, 1) : raw[l * MA + a] + (raw[h * MA + a] - raw[l * MA + a]) * (r - l) / (h - l); }
  // Both sides alike, and each point as far out as its neighbours, so nothing pokes through between points.
  const S = raw.slice(), I = (r, a) => clamp(r, 0, MN - 1) * MA + ((a + MA) % MA);
  for (let r = 0; r < MN; r++) for (let a = 0; a < MA; a++) { const m = Math.max(S[I(r, a)], S[I(r, -a)]); raw[I(r, a)] = m; }
  const eye = en ? ey / en : 0.132;
  // Stretched cloth spans hollows: from the nose out to the cheeks and down to the lip, from the chin back to the neck.
  let R = raw.slice();
  const span = (r, a) => { const q = r * MA + a, arc = Math.max(R[q], 0.03) * TAU / MA, y = MY + r * MD, fall = y < eye - 0.1 ? 1.1 : y < eye - 0.035 ? 0.85 : 1.3, side = arc * (y < eye - 0.02 && y > eye - 0.1 ? 0.55 : 0.45); R[q] = Math.max(R[q], R[I(r, a - 1)] - side, R[I(r, a + 1)] - side, R[I(r + 1, a)] - MD * fall, R[I(r - 1, a)] - MD * 1.1); };
  for (let it = 0; it < 3; it++) { for (let r = 0; r < MN; r++) for (let a = 0; a < MA; a++) span(r, a); for (let r = MN - 1; r >= 0; r--) for (let a = MA - 1; a >= 0; a--) span(r, a); }
  for (let it = 0; it < 10; it++) { const N = new Float32Array(R.length); for (let r = 0; r < MN; r++) for (let a = 0; a < MA; a++) N[r * MA + a] = Math.max(raw[r * MA + a], (R[r * MA + a] * 2 + R[I(r, a - 1)] + R[I(r, a + 1)] + R[I(r - 1, a)] + R[I(r + 1, a)]) / 6); R = N; }
  const look = (G) => (th, y) => { const f = clamp((y - MY) / MD, 0, MN - 1.001), r = f | 0, t = f - r, g = (((th / TAU * MA) % MA) + MA) % MA, a = (g | 0) % MA, b = (a + 1) % MA, s = g - (g | 0), o = r * MA; return (G[o + a] * (1 - s) + G[o + b] * s) * (1 - t) + (G[o + MA + a] * (1 - s) + G[o + MA + b] * s) * t; };
  return { skin: look(raw), cloth: look(R), top, eye };
}

/** Lays the balaclava over the head. hood(th, y) is how far out the hood's lining stands, seen(x, y, z) how far inside its opening a point is. */
function balaclava(F, real, low, hood, seen, vert, tri) {
  const { skin, cloth, top, eye } = F, y0 = real ? -0.02 : -0.068, y1 = top - 0.004, gap = low ? 0.006 : 0.0042;
  // Columns, closer together across the face. Each column inside the opening splits in two at the eyes.
  const nf = low ? 5 : 16, ns = low ? 9 : 20, thE = Math.asin(Math.min(0.95, SW / 0.086)), half = [];
  for (let i = 0; i <= nf; i++) half.push(thE * (0.6 * i / nf + 0.4 * Math.sin(i / nf * Math.PI / 2)));
  for (let i = 1; i <= ns; i++) half.push(thE + (Math.PI - thE) * (i / ns) ** 1.25);
  const cols = [...half.slice(1, -1).reverse().map((t) => -t), ...half], NC = cols.length;
  const reach = (th, y) => {
    const s = skin(th, y), c = cloth(th, y), x = c * Math.sin(th), z = MZ - c * Math.cos(th);
    // Close on the skin round the eyes, looser over the rest.
    const [lo, hi] = slit(clamp(x, -SW, SW)), dy = y < eye ? eye - lo - y : y - eye - hi, dx = Math.max(0, Math.abs(x) - SW), near = z < MZ - 0.03 ? 1 - smooth(0.004, 0.03, Math.hypot(dx, Math.max(0, dy))) : 0;
    let d = c + (s - c) * near * 0.7 + gap * (1 - near * 0.5);
    if (!low) d += 0.0008 * (0.5 + 0.5 * Math.sin(y * 230 + Math.abs(x) * 60 + Math.sin(th * 3) * 1.2)) * smooth(eye - 0.03, eye - 0.07, y); // soft folds across the lower face
    const v = seen(x, y, z); if (v < 1) d = Math.min(d, Math.max(s + 0.002, d + (hood(th, y) - 0.004 - d) * (1 - v)));
    if (real) d += (s - 0.006 - d) * smooth(y0 + 0.035, y0 + 0.004, y); // the lower edge sinks into the neck, which wears the same knit
    return d;
  };
  const H = low ? 1 : 3, nb = low ? 8 : 22, na = low ? 7 : 16, NR = nb + na + 2 * H + 2, hem = 0.0075;
  const P = new Float32Array(NC * NR * 3), K = new Float32Array(NC * NR * 2), open = new Uint8Array(NC);
  for (let c = 0; c < NC; c++) {
    const th = cols[c], sn = Math.sin(th), cs = Math.cos(th), x = 0.086 * sn, inside = Math.abs(th) < thE - 1e-6; open[c] = inside ? 1 : 0;
    let [lo, hi] = inside ? slit(x) : [0, 0]; if (!real) lo *= 1 - 0.6 * Math.exp(-((x / 0.018) ** 2)); const e0 = eye - lo, e1 = eye + hi, hw = inside ? Math.min(hem, 0.003 + (lo + hi)) : 0.003, b0 = e0 - hw, b1 = e1 + hw;
    const rows = []; // [y, lift, shade, ao]
    for (let i = 0; i < nb; i++) { const t = i / nb; rows.push([y0 + (b0 - y0) * (1 - (1 - t) ** 1.15), 0, 1, 0.1]); }
    const roll = (i, e, sg) => { const t = i / H, k = inside ? 1 : 0; return [e + sg * hw * (1 - t), k * (0.0028 * Math.sin(t * Math.PI * 0.85)), 1 - k * 0.22, 0.1 + k * 0.1]; };
    for (let i = 0; i <= H; i++) rows.push(roll(i, e0, -1));
    for (let i = H; i >= 0; i--) rows.push(roll(i, e1, 1));
    for (let i = 1; i <= na; i++) { const t = i / na; rows.push([b1 + (y1 - b1) * t ** 1.2, 0, 1, 0.1]); }
    for (let r = 0; r < NR; r++) {
      const [y, lift, sh, ao] = rows[r], d = reach(th, y) + lift, q = c * NR + r, x2 = d * sn, z2 = MZ - d * cs;
      P[q * 3] = x2; P[q * 3 + 1] = y; P[q * 3 + 2] = z2;
      const shade = 0.55 + 0.45 * seen(x2, y, z2), under = 1 - 0.25 * smooth(0.03, -0.01, y);
      K[q * 2] = sh * shade * under; K[q * 2 + 1] = ao + (1 - seen(x2, y, z2)) * 0.3;
    }
  }
  const split = nb + H, G = (c, r) => (((c % NC) + NC) % NC) * NR + clamp(r, 0, NR - 1), base = [];
  for (let c = 0; c < NC; c++) for (let r = 0; r < NR; r++) {
    const q = G(c, r) * 3, A = G(c - 1, r) * 3, B = G(c + 1, r) * 3, lo = open[c] && r === split + 1 ? r : r - 1, hi = open[c] && r === split ? r : r + 1, D = G(c, lo) * 3, U = G(c, hi) * 3;
    const ux = P[B] - P[A], uy = P[B + 1] - P[A + 1], uz = P[B + 2] - P[A + 2], vx = P[U] - P[D], vy = P[U + 1] - P[D + 1], vz = P[U + 2] - P[D + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; if (nx * P[q] + nz * (P[q + 2] - MZ) < 0) { nx = -nx; ny = -ny; nz = -nz; }
    base.push(vert(P[q], P[q + 1], P[q + 2], nx, ny, nz, WOOL, K[q / 3 * 2], K[q / 3 * 2 + 1], KNIT));
  }
  const V = (c, r) => base[G(c, r)];
  for (let c = 0; c < NC; c++) for (let r = 0; r < NR - 1; r++) {
    if (r === split) continue;
    tri(V(c, r), V(c + 1, r), V(c, r + 1)); tri(V(c + 1, r), V(c + 1, r + 1), V(c, r + 1));
  }
  const tip = vert(0, top + gap, MZ, 0, 1, 0, WOOL, 0.55, 0.4, KNIT); for (let c = 0; c < NC; c++) tri(V(c, NR - 1), V(c + 1, NR - 1), tip);
  // The hem turns in to the skin, so the opening has thickness.
  for (const [r, sg] of [[split, 1], [split + 1, -1]]) {
    let prev = -1, pi = -1;
    for (let c = 0; c < NC; c++) {
      if (!open[c] && !open[c - 1] && !open[c + 1]) continue;
      const q = G(c, r) * 3, th = cols[c], y = P[q + 1] + (open[c] ? sg * 0.001 : 0), d = skin(th, y) - 0.01, i = vert(d * Math.sin(th), y, MZ - d * Math.cos(th), Math.sin(th), sg * 1.5, -Math.cos(th), WOOL, 0.5, 0.4, KNIT);
      if (prev >= 0) { tri(prev, V(c, r), pi); tri(V(c, r), i, pi); }
      prev = V(c, r); pi = i;
    }
  }
}

/** The suit for a body: indexed corners with position, normal, colour, stuff and bone. tag is added to every bone number. */
export function ghillieSuit(body, low, tag) {
  if (body.head === undefined) body.head = headFit(body); body.fit ||= PIECES.map((pc) => outline(body, pc));
  const cap = low ? 13000 : 52000, pos = new Float32Array(cap * 3), nor = new Float32Array(cap * 3), col = new Float32Array(cap * 3), mat = new Float32Array(cap), bone = new Float32Array(cap), idx = []; let nv = 0;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let cur = 0;
  const vert = (x, y, z, nx, ny, nz, c, k, ao, m = 4) => { const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1), o = nv * 3; pos[o] = x; pos[o + 1] = y; pos[o + 2] = z; nor[o] = nx * l; nor[o + 1] = ny * l; nor[o + 2] = nz * l; col[o] = c[0] * k; col[o + 1] = c[1] * k; col[o + 2] = c[2] * k; mat[nv] = m + ao; bone[nv] = cur + tag; return nv++; };
  const tri = (a, b, c, both) => {
    const A = a * 3, B = b * 3, C = c * 3, ux = pos[B] - pos[A], uy = pos[B + 1] - pos[A + 1], uz = pos[B + 2] - pos[A + 2], vx = pos[C] - pos[A], vy = pos[C + 1] - pos[A + 1], vz = pos[C + 2] - pos[A + 2];
    const f = (uy * vz - uz * vy) * nor[A] + (uz * vx - ux * vz) * nor[A + 1] + (ux * vy - uy * vx) * nor[A + 2];
    if (f >= 0) idx.push(a, b, c); else idx.push(a, c, b); if (both) idx.push(a, f >= 0 ? c : b, f >= 0 ? b : c);
  };
  for (let n0 = 0; n0 < PIECES.length; n0++) {
    const pc = PIECES[n0], O = body.fit[n0]; if (!O) continue; cur = pc.b;
    const { y0, dy, NY, C, R, D } = O, p = new Float64Array(7);
    /** Point on the outline at row f (fractional) and bearing a (in sectors), pushed out by `out`: x y z, outward x z, reach, slope. */
    const on = (f, a, out, o = p) => {
      const fc = clamp(f, 0, NY - 1), r = Math.min(NY - 2, fc | 0), t = fc - r, aa = ((a % NA) + NA) % NA, i = (aa | 0) % NA, j = (i + 1) % NA, s = aa - (aa | 0);
      const r0 = R[r * NA + i] + (R[r * NA + j] - R[r * NA + i]) * s, r1 = R[(r + 1) * NA + i] + (R[(r + 1) * NA + j] - R[(r + 1) * NA + i]) * s, th = aa / NA * TAU, sx = Math.sin(th), sz = Math.cos(th), d = r0 + (r1 - r0) * t;
      const sl = clamp((r0 - r1) / dy, -3, 3), e = out / Math.sqrt(1 + sl * sl);
      o[0] = C[r * 2] + (C[r * 2 + 2] - C[r * 2]) * t + sx * (d + e); o[1] = y0 + f * dy + sl * e; o[2] = C[r * 2 + 1] + (C[r * 2 + 3] - C[r * 2 + 1]) * t + sz * (d + e); o[3] = sx; o[4] = sz; o[5] = d; o[6] = sl; return o;
    };
    /** The row reached by going `len` down the meridian from row f. */
    const down = (f, a, len) => {
      const i = ((Math.round(a) % NA) + NA) % NA; let r = clamp(Math.floor(f), 0, NY - 2), g = f;
      while (len > 0) { if (g <= 0) return g - len / dy; r = Math.max(0, Math.ceil(g) - 1); const seg = D[(r + 1) * NA + i] - D[r * NA + i], left = (g - r) * seg; if (len <= left) return g - len / seg; len -= left; g = r; }
      return g;
    };
    // The window in the hood, from the brow to the chin, where the balaclava shows.
    const eye = body.head ? body.head.eye : 0.136, mid = eye - 0.036, win = (x, y) => Math.abs(x / 0.068) ** 2.4 + Math.abs((y - mid) / 0.074) ** 2.4, open = (x, y, z, m = 1) => pc.hood && z < -0.03 && win(x / m, mid + (y - mid) / m) < 1;
    if (pc.hood && body.head) {
      const cz = C[1], hood = (th, y) => { const f = clamp((y - y0) / dy, 0, NY - 1), sx = Math.sin(th), sz = -Math.cos(th); let d = 0.1; for (let i = 0; i < 3; i++) { const x = sx * d, z = MZ + sz * d - cz; on(f, Math.atan2(x, z) / TAU * NA, 0.002); d = Math.hypot(p[0], p[2] - MZ); } return d; };
      balaclava(body.head, !!body.map, low, hood, (x, y, z) => (z < -0.03 ? 1 - smooth(0.7, 1.6, win(x, y)) : 0) * smooth(-0.03, -0.05, z), vert, tri);
    }
    if (pc.hood || !body.map) { // a lining, so the hood (and the built body, whose cloth keeps its own colour) is whole between the strips
      const base = nv, st = low ? 2 : 1, M = NA / st, rows = []; for (let r = 0; r < NY; r += st) rows.push(r); if (rows[rows.length - 1] !== NY - 1) rows.push(NY - 1);
      for (const r of rows) for (let a = 0; a < M; a++) { on(r, a * st, 0.002); vert(p[0], p[1], p[2], p[3], p[6], p[4], PAL[0], 0.8 + rnd() * 0.5, 0.35); }
      for (let r = 0; r < rows.length - 1; r++) for (let a = 0; a < M; a++) { const i = base + r * M + a, j = base + r * M + (a + 1) % M; on((rows[r] + rows[r + 1]) / 2, (a + 0.5) * st, 0); if (open(p[0], p[1], p[2], 1.1)) continue; tri(i, j, i + M); tri(j, j + M, i + M); }
      if (pc.hood) { const tip = vert(C[(NY - 1) * 2], O.y1 + 0.006, C[(NY - 1) * 2 + 1], 0, 1, 0, PAL[1], 1, 0.2), last = base + (rows.length - 1) * M; for (let a = 0; a < M; a++) tri(last + a, last + (a + 1) % M, tip); }
    }
    const W = pc.w * (low ? 2.1 : 0.85), LEN = pc.len * (low ? 1.3 : 1), cover = low ? 1.6 : 3.1, per = 1 / (W * 1.5 * LEN) * cover;
    for (let r = 0; r < NY - 1; r++) for (let a = 0; a < NA; a++) {
      const area = (D[(r + 1) * NA + a] - D[r * NA + a]) * (R[r * NA + a] + R[(r + 1) * NA + a]) * 0.5 * TAU / NA;
      for (let n = Math.floor(area * per + rnd()); n > 0 && nv < cap - 1200; n--) {
        const f = r + rnd(), b0 = a + rnd(); on(f, b0, 0);
        if (open(p[0], p[1], p[2], 1.12)) continue;
        // Between the legs the strips lie flat, so each leg keeps its own outline.
        const inner = pc.s ? clamp(-p[3] * pc.s * 1.3, 0, 1) : 0, long = rnd() < 0.2, len = LEN * (long ? 1.25 + rnd() * 0.35 : 0.6 + rnd() * 0.6) * (1 - inner * 0.3), w = W * (0.6 + rnd() * 0.8) * (long ? 0.8 : 1);
        const tuft = rnd() < 0.25, waist = pc.b === CHE ? 0.6 + 0.4 * clamp((p[1] - 0.12) / 0.15, 0, 1) : pc.b === PEL ? 0.7 : 1, lift = pc.lift * waist * (0.4 + rnd() * 0.9) * (tuft ? 1.6 : 1) * (1 - inner * 0.85), root = 0.004 + rnd() * 0.01, drift = (rnd() - 0.5) * len * 0.6;
        let g2 = down(f, b0, len); const floor = -(pc.over * (0.4 + rnd() * 0.8)) / dy; if (g2 < floor) g2 = floor; if (f - g2 < 0.6) continue;
        const sec = (m, d) => m / Math.max(d, 0.035) / TAU * NA, d0 = p[5], b2 = b0 + sec(drift, d0), b1 = b0 + (b2 - b0) * (0.2 + rnd() * 0.5);
        let g1 = (f + g2) / 2; if (g2 > 0) g1 = down(f, b0, len * 0.5);
        if (pc.hood) { // strips stop at the edge of the window and leave the eyes clear
          const m = 0.92 + rnd() * 0.18; let hit = 0; for (let i = 1; i <= 6 && !hit; i++) { on(f + (g2 - f) * i / 6, b0 + (b2 - b0) * i / 6, 0); if (open(p[0], p[1], p[2], m)) hit = i; }
          if (hit) { g2 = f + (g2 - f) * (hit - 0.5) / 6; g1 = (f + g2) / 2; if (f - g2 < 0.5) continue; }
        }
        // Broad patches of one shade, as on real jute, with each strip a little its own.
        const patch = Math.sin(p[0] * 23 + p[1] * 17 + pc.b) + Math.sin(p[2] * 29 - p[1] * 13 + pc.b * 2), c = PAL[rnd() < 0.6 ? clamp(Math.floor((patch + 2) * 2), 0, 7) : (rnd() * PAL.length) | 0];
        const k = 0.7 + rnd() * 0.7, jx = (rnd() - 0.5) * 0.7, jy = 0.1 + rnd() * 0.4, jz = (rnd() - 0.5) * 0.7, roll = (rnd() - 0.5) * lift;
        const pair = (g, b, out, hw, sh, ao) => {
          on(g, b, out); const h = sec(hw, p[5]), nx = p[3] + jx, ny = clamp(p[6], -0.6, 2) + jy, nz = p[4] + jz;
          on(g, b - h, Math.max(0.002, out - roll)); const i = vert(p[0], p[1], p[2], nx, ny, nz, c, k * sh, ao);
          on(g, b + h, Math.max(0.002, out + roll)); vert(p[0], p[1], p[2], nx, ny, nz, c, k * sh, ao); return i;
        };
        const i0 = pair(f, b0, root, w * 0.85, 0.65, 0.35);
        if (low) { const i2 = pair(g2, b2, root + lift, w * 0.55, 1.1, 0.05); tri(i0, i0 + 1, i2, tuft); tri(i0 + 1, i2 + 1, i2, tuft); continue; }
        const i1 = pair(g1, b1, root + lift * 0.65, w, 0.95, 0.12); tri(i0, i0 + 1, i1); tri(i0 + 1, i1 + 1, i1);
        if (rnd() < 0.45) { on(g2, b2 + sec((rnd() - 0.5) * w, d0), root + lift); const t = vert(p[0], p[1], p[2], nor[i1 * 3], nor[i1 * 3 + 1], nor[i1 * 3 + 2], c, k * 1.15, 0); tri(i1, i1 + 1, t, tuft || long); }
        else { const i2 = pair(g2, b2, root + lift, w * (0.35 + rnd() * 0.35), 1.12, 0); tri(i1, i1 + 1, i2, tuft || long); tri(i1 + 1, i2 + 1, i2, tuft || long); }
      }
    }
  }
  return { pos: pos.subarray(0, nv * 3), nor: nor.subarray(0, nv * 3), col: col.subarray(0, nv * 3), mat: mat.subarray(0, nv), bone: bone.subarray(0, nv), idx };
}

/** Adds a suit to a soldier's geometry. flat: one corner per triangle end, for geometry without an index. */
export function withSuit(g, s, flat) {
  const keys = [['position', s.pos, 3], ['normal', s.nor, 3], ['color', s.col, 3], ['aMat', s.mat, 1], ['aBone', s.bone, 1]], n0 = g.attributes.position.count, n1 = flat ? s.idx.length : s.bone.length, o = new THREE.BufferGeometry();
  for (const [k, src, w] of keys) {
    const d = new Float32Array((n0 + n1) * w); d.set(g.attributes[k].array);
    if (flat) for (let i = 0; i < n1; i++) for (let c = 0; c < w; c++) d[(n0 + i) * w + c] = src[s.idx[i] * w + c]; else d.set(src, n0 * w);
    o.setAttribute(k, new THREE.BufferAttribute(d, w));
  }
  if (!flat) { const I = g.index.array, d = new (n0 + n1 > 65535 ? Uint32Array : Uint16Array)(I.length + s.idx.length); d.set(I); for (let i = 0; i < s.idx.length; i++) d[I.length + i] = s.idx[i] + n0; o.setIndex(new THREE.BufferAttribute(d, 1)); } else o.computeBoundingSphere();
  return o;
}
