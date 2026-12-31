// Surface art for the fallback renderer: one texture array for every opaque surface (so a whole village is one material),
// one foliage atlas, one particle atlas. Scans where they have loaded, painted here where they have not.
import * as THREE from 'three';
import { rng, clamp, smooth } from './core.js';
import { scan, leafScan, close } from './engine/scans.js';

const S = 512, LAYERS = 16;

/** Tileable fbm field, 0..1. */
function field(freq, oct, seed) {
  const out = new Float32Array(S * S);
  let amp = 0.5, tot = 0;
  for (let o = 0; o < oct; o++) {
    const P = freq << o; if (P > S / 2) break;
    const r = rng(seed * 131 + o * 7919), lat = new Float32Array(P * P);
    for (let i = 0; i < lat.length; i++) lat[i] = r();
    const k = P / S;
    const x0 = new Int32Array(S), x1 = new Int32Array(S), wx = new Float32Array(S);
    for (let x = 0; x < S; x++) { const f = x * k, i = Math.floor(f), t = f - i; x0[x] = i % P; x1[x] = (i + 1) % P; wx[x] = t * t * (3 - 2 * t); }
    for (let y = 0; y < S; y++) {
      const a = x0[y] * P, b = x1[y] * P, wy = wx[y];
      for (let x = 0; x < S; x++) {
        const p = lat[a + x0[x]], q = lat[a + x1[x]], u = lat[b + x0[x]], v = lat[b + x1[x]], w = wx[x];
        const t = p + (q - p) * w;
        out[y * S + x] += amp * (t + (u + (v - u) * w - t) * wy);
      }
    }
    tot += amp; amp *= 0.55;
  }
  for (let i = 0; i < out.length; i++) out[i] = clamp(((out[i] / tot) - 0.5) * 1.7 + 0.5, 0, 1);
  return out;
}
/** Tileable cellular field: distance to nearest edge, 0 at a crack. */
function cells(n, seed) {
  const r = rng(seed), px = new Float32Array(n * n), py = new Float32Array(n * n), out = new Float32Array(S * S);
  for (let i = 0; i < n * n; i++) { px[i] = r(); py[i] = r(); }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const fx = x * n / S, fy = y * n / S, cx = Math.floor(fx), cy = Math.floor(fy);
    let d1 = 9, d2 = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const gx = (cx + i + n) % n, gy = (cy + j + n) % n, k = gy * n + gx;
      const dx = cx + i + px[k] - fx, dy = cy + j + py[k] - fy, d = Math.sqrt(dx * dx + dy * dy);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    out[y * S + x] = clamp(d2 - d1, 0, 1);
  }
  return out;
}

/** Scans keep the square root of light; this renderer wants sRGB. */
const TO_SRGB = Uint8Array.from({ length: 256 }, (_, i) => { const v = (i / 255) ** 2; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });
const read = (im, x, y, n, N) => { const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(im, x, y, n, n, 0, 0, N, N); return g.getImageData(0, 0, N, N).data; };

export async function buildSurfaceArray(progress) {
  let A, B, C, D, E, F, G; const fields = async () => { A = field(3, 7, 1); B = field(8, 6, 2); C = field(40, 3, 3); D = field(96, 2, 4); await progress(); E = cells(7, 5); F = cells(26, 6); G = field(5, 6, 9); await progress(); };
  const data = new Uint8Array(S * S * 4 * LAYERS);
  let c0 = 0, c1 = 0, c2 = 0, h = 0;
  const mix = (r, g, b, t) => { c0 += (r - c0) * t; c1 += (g - c1) * t; c2 += (b - c2) * t; };
  const set = (r, g, b) => { c0 = r; c1 = g; c2 = b; };
  const px = [
    (i) => { const n = B[i], f = C[i], d = D[i]; set(74, 82, 44); mix(104, 104, 58, n * 0.8); mix(48, 56, 30, (1 - f) * 0.75); mix(120, 108, 70, smooth(0.62, 0.85, A[i]) * 0.5); h = f * 0.4 + d * 0.15 + n * 0.4; },
    (i) => { const n = B[i], f = C[i], d = D[i]; set(80, 66, 49); mix(54, 45, 34, n); mix(116, 90, 62, smooth(0.5, 0.9, d) * 0.35); mix(66, 72, 40, smooth(0.5, 0.75, A[i]) * 0.7); h = d * 0.15 + f * 0.35 + n * 0.4; },
    (i) => { const n = A[i], f = C[i], k = F[i]; set(98, 82, 64); mix(70, 58, 45, n); mix(130, 116, 98, smooth(0.72, 0.9, f) * 0.6); mix(60, 48, 36, 1 - smooth(0, 0.12, k)); h = B[i] * 0.6 + f * 0.4; },
    (i) => { const n = A[i], f = D[i], k = F[i]; set(150, 126, 96); mix(124, 102, 77, n); mix(170, 148, 118, B[i] * 0.4); mix(112, 96, 76, smooth(0.35, 0.6, k) * smooth(0.55, 0.75, G[i]) * 0.6); h = f * 0.12 + C[i] * 0.2 + B[i] * 0.2 + smooth(0.3, 0.6, k) * smooth(0.55, 0.7, G[i]) * 0.5; },
    (i) => { const n = A[i], e = E[i], b = B[i]; set(124, 116, 106); mix(84, 78, 72, n); mix(150, 142, 128, b * 0.5); const cr = 1 - smooth(0, 0.09, e); mix(48, 44, 41, cr * 0.8); mix(98, 102, 74, smooth(0.66, 0.85, G[i]) * 0.4); h = b * 0.5 + (1 - cr) * 0.35 + C[i] * 0.15; },
    (i) => { const n = A[i]; set(222, 228, 238); mix(198, 208, 224, n * 0.7); mix(238, 241, 247, D[i] * 0.4); h = B[i] * 0.55 + D[i] * 0.2; },
    (i, x, y) => { const n = A[i], e = E[i]; set(142, 139, 131); mix(108, 106, 101, n); mix(164, 160, 150, C[i] * 0.35); const cr = 1 - smooth(0, 0.025, e); mix(62, 60, 57, cr * 0.75); const j = Math.min(y % 256, 256 - y % 256); mix(84, 82, 79, 1 - smooth(0, 4, j)); mix(96, 88, 74, smooth(0.6, 0.9, G[i]) * 0.4); h = 0.6 + D[i] * 0.2 - cr * 0.4 - (j < 3 ? 0.4 : 0); },
    (i, x, y) => { const n = A[i]; set(196, 187, 167); mix(168, 156, 134, n); const chip = smooth(0.68, 0.72, B[i] * 0.5 + G[i] * 0.35 + C[i] * 0.15); mix(134, 104, 84, chip * 0.8); mix(116, 108, 94, smooth(0.6, 0.95, A[(i + 9000) % A.length]) * 0.5); h = 0.65 + D[i] * 0.12 - chip * 0.4; },
    (i, x, y) => { const row = Math.floor(y / 32), xx = (x + (row & 1) * 32) % 512, bx = Math.min(xx % 64, 64 - xx % 64), by = Math.min(y % 32, 32 - y % 32), m = Math.min(bx, by), id = ((Math.floor(xx / 64) * 7 + row * 13) % 17) / 17; set(130, 80, 62); mix(98, 60, 48, id); mix(152, 106, 84, C[i] * 0.4); const mo = 1 - smooth(1.5, 4, m + B[i] * 2); mix(150, 142, 128, mo * 0.85); mix(80, 66, 58, smooth(0.6, 0.9, A[i]) * 0.5); h = (1 - mo) * 0.7 + D[i] * 0.2; },
    (i, x, y) => { const p = Math.floor(x / 64), e = Math.min(x % 64, 64 - x % 64), gy = ((y >> 2) + p * 37) & 511, g = C[((y >> 3) * S + ((x * 3 + p * 91) & 511))], id = ((p * 5) % 8) / 8; set(132, 108, 80); mix(92, 74, 55, id * 0.7); mix(158, 134, 104, g * 0.5); const gap = 1 - smooth(1, 3.5, e); mix(30, 24, 19, gap); mix(88, 84, 74, smooth(0.5, 0.9, A[i]) * 0.55); const nail = ((y % 256) < 6 && Math.abs(e - 14) < 3) ? 1 : 0; mix(50, 46, 42, nail); h = 0.6 + g * 0.3 - gap * 0.6 + gy * 0; },
    (i, x) => { const w = Math.sin(x / 512 * Math.PI * 2 * 16) * 0.5 + 0.5, r = smooth(0.52, 0.72, A[i] * 0.6 + B[i] * 0.4); set(136, 142, 140); mix(100, 104, 103, G[i] * 0.6); mix(124, 72, 44, r * 0.85); mix(78, 48, 34, r * C[i] * 0.8); h = w * 0.9; },
    (i, x, y) => { const row = Math.floor(y / 64), t = (y % 64) / 64, xx = (x + (row & 1) * 21) % 512, cv = Math.sin((xx % 42.67) / 42.67 * Math.PI), id = ((Math.floor(xx / 42.67) * 5 + row * 11) % 13) / 13; set(136, 84, 64); mix(98, 62, 50, id); mix(92, 90, 70, smooth(0.55, 0.85, A[i]) * 0.6); mix(48, 34, 28, (1 - smooth(0, 0.14, t)) * 0.8); mix(58, 38, 30, (1 - cv) * 0.5); h = cv * 0.55 + t * 0.4; },
    (i, x, y) => { const n = A[i], e = E[i]; set(158, 130, 98); mix(130, 104, 77, n); mix(176, 150, 118, C[i] * 0.35); const cr = (1 - smooth(0, 0.02, e)) * smooth(0.5, 0.75, B[i] * 0.5 + G[i] * 0.5); mix(98, 78, 58, cr * 0.6); mix(124, 96, 64, smooth(0.62, 0.8, G[i]) * 0.6); h = 0.5 + B[i] * 0.35 - cr * 0.35; },
    (i, x, y) => { const w = ((x >> 2) + (y >> 2)) & 1, v = ((x >> 1) & 1) ^ ((y >> 1) & 1); set(160, 140, 104); mix(118, 101, 73, w * 0.05 + v * 0.04); mix(98, 84, 62, A[i] * 0.7); mix(178, 160, 124, B[i] * 0.3); h = w * 0.012 + v * 0.008 + B[i] * 0.45 + 0.2; },
    (i) => { const r = smooth(0.62, 0.8, A[i] * 0.55 + C[i] * 0.45); set(92, 95, 96); mix(72, 74, 76, G[i]); mix(112, 114, 115, D[i] * 0.3); mix(98, 58, 38, r * 0.7); h = 0.6 + D[i] * 0.03 - r * 0.08; },
    (i, x, y) => { const g = C[(((y >> 2) * S) + ((x * 2) & 511))], k = E[i]; set(98, 80, 62); mix(58, 46, 36, 1 - g); mix(126, 106, 84, B[i] * 0.4); mix(38, 30, 24, 1 - smooth(0, 0.1, k)); h = g * 0.7 + smooth(0, 0.12, k) * 0.3; },
  ];
  // Scans hold height at full range; this renderer's relief was tuned to the painted ones, which are shallower.
  const DEEP = [0.5, 0.5, 0.55, 0.4, 0.7, 0.4, 0.22, 0.14, 0.6, 0.6, 0.9, 0.8, 0.3, 0.3, 0.05, 0.75];
  for (let l = 0; l < LAYERS; l++) {
    const im = await scan(l); let o = l * S * S * 4; if (im) { const c = read(im.c, 0, 0, 1024, S), q = read(im.d, 0, 1024, 1024, S); close(im); for (let i = 0; i < c.length; i += 4, o += 4) { data[o] = TO_SRGB[c[i]]; data[o + 1] = TO_SRGB[c[i + 1]]; data[o + 2] = TO_SRGB[c[i + 2]]; data[o + 3] = 128 + (q[i] - 128) * DEEP[l]; } await progress(); continue; }
    if (!A) await fields(); const fn = px[l];
    for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++, o += 4) {
      fn(i, x, y); data[o] = c0; data[o + 1] = c1; data[o + 2] = c2; data[o + 3] = clamp(h, 0, 1) * 255;
    }
    if ((l & 3) === 3) await progress();
  }
  const t = new THREE.DataArrayTexture(data, S, S, LAYERS);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/** Foliage atlas, 2x2: pine bough | broadleaf spray / dry scrub | bark. */
export async function buildFoliageAtlas() {
  const N = 1024, H = 512, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), r = rng(77);
  g.clearRect(0, 0, N, N); g.lineCap = 'round';
  const cell = (cx, cy, fn) => { g.save(); g.beginPath(); g.rect(cx * H, cy * H, H, H); g.clip(); g.translate(cx * H, cy * H); fn(); g.restore(); };
  // Pine bough: grows from the left-middle edge toward the right.
  cell(0, 0, () => {
    const spray = (x, y, a, len, depth) => {
      const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
      g.strokeStyle = 'rgb(62,48,34)'; g.lineWidth = 2 + depth * 2.4; g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke();
      const n = Math.floor(len / 1.15);
      for (let i = 0; i < n; i++) {
        const t = i / n, bx = x + (ex - x) * t, by = y + (ey - y) * t, s = (i & 1 ? 1 : -1), na = a + s * r.range(0.5, 1.15), nl = r.range(15, 30) * (1 - t * 0.35);
        const v = r.range(0.6, 1.35), w = r() * 14; g.strokeStyle = `rgb(${56 * v + w | 0},${74 * v + w * 0.6 | 0},${44 * v | 0})`; g.lineWidth = r.range(1.3, 2.3);
        g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + Math.cos(na) * nl, by + Math.sin(na) * nl); g.stroke();
      }
      if (depth > 0) for (let i = 1; i < 8; i++) { const t = i / 8, s = i & 1 ? 1 : -1; spray(x + (ex - x) * t, y + (ey - y) * t, a + s * r.range(0.45, 0.8), len * (0.52 - t * 0.28), depth - 1); }
    };
    spray(4, H / 2, 0, H * 0.9, 1); spray(20, H / 2, 0.32, H * 0.55, 1); spray(20, H / 2, -0.32, H * 0.55, 1);
  });
  // Broadleaf spray.
  cell(1, 0, () => {
    for (let k = 0; k < 15; k++) { const a = r() * 6.28, l = r.range(90, 220); g.strokeStyle = 'rgb(74,62,48)'; g.lineWidth = 4; g.beginPath(); g.moveTo(H / 2, H / 2); g.lineTo(H / 2 + Math.cos(a) * l, H / 2 + Math.sin(a) * l); g.stroke(); }
    for (let k = 0; k < 1250; k++) {
      const a = r() * 6.28, l = Math.sqrt(r()) * 232, x = H / 2 + Math.cos(a) * l, y = H / 2 + Math.sin(a) * l, v = r.range(0.65, 1.3);
      g.fillStyle = `rgb(${96 * v | 0},${98 * v | 0},${46 * v | 0})`; g.beginPath(); g.ellipse(x, y, r.range(6, 11), r.range(3.5, 6), r() * 3.14, 0, 6.28); g.fill();
    }
  });
  // Dry scrub: grows up from the bottom.
  cell(0, 1, () => {
    const tw = (x, y, a, len, w) => {
      const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len, v = r.range(0.75, 1.2);
      g.strokeStyle = `rgb(${112 * v | 0},${96 * v | 0},${66 * v | 0})`; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke();
      if (w > 1.8) for (let i = 0; i < 4; i++) { const t = r.range(0.35, 1); tw(x + (ex - x) * t, y + (ey - y) * t, a + r.range(-0.75, 0.75), len * r.range(0.45, 0.7), w * 0.68); }
      else for (let i = 0; i < 5; i++) { const u = r.range(0.7, 1.2); g.fillStyle = `rgb(${122 * u | 0},${114 * u | 0},${70 * u | 0})`; g.beginPath(); g.ellipse(ex + r.range(-12, 12), ey + r.range(-12, 12), r.range(5, 9), 4, r() * 3, 0, 6.28); g.fill(); }
    };
    for (let i = 0; i < 11; i++) tw(H / 2 + r.range(-46, 46), H - 2, -Math.PI / 2 + r.range(-0.85, 0.85), r.range(120, 200), 7);
  });
  cell(1, 1, () => {
    g.fillStyle = 'rgb(84,68,53)'; g.fillRect(0, 0, H, H);
    for (let i = 0; i < 2600; i++) { const v = r.range(0.5, 1.45); g.fillStyle = `rgba(${84 * v | 0},${68 * v | 0},${53 * v | 0},.6)`; g.fillRect(r() * H, r() * H, r.range(3, 9), r.range(20, 80)); }
  });
  // Bleed colour under transparent texels so mips do not go dark at the edges.
  const im = g.getImageData(0, 0, N, N), d = im.data, sc = await leafScan();
  if (sc) { const q = read(sc.c, 0, 0, 2048, N), a = read(sc.d, 0, 2048, 2048, N); close(sc); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { if (x >= H && y >= H) continue; const o = (y * N + x) * 4; d[o] = TO_SRGB[q[o]]; d[o + 1] = TO_SRGB[q[o + 1]]; d[o + 2] = TO_SRGB[q[o + 2]]; d[o + 3] = a[o]; } }
  const avg = [[52, 72, 42], [98, 98, 50], [114, 100, 66], [84, 68, 53]];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4; if (d[o + 3] < 40) { const q = avg[(y >= H ? 2 : 0) + (x >= H ? 1 : 0)]; d[o] = q[0]; d[o + 1] = q[1]; d[o + 2] = q[2]; } }
  const t = new THREE.DataTexture(new Uint8Array(d.buffer.slice(0)), N, N, THREE.RGBAFormat);
  t.flipY = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/** Particle atlas 4x1: smoke, spark/dot, flash star, shard. Alpha in A, density in RGB. */
export function buildParticleAtlas() {
  const n = 128, c = document.createElement('canvas'); c.width = n * 4; c.height = n; const g = c.getContext('2d'), r = rng(5);
  const blob = (x, y, rad, a) => { const q = g.createRadialGradient(x, y, 0, x, y, rad); q.addColorStop(0, `rgba(255,255,255,${a})`); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); };
  for (let i = 0; i < 30; i++) { const a = r() * 6.28, l = r() * 30; blob(64 + Math.cos(a) * l, 64 + Math.sin(a) * l, r.range(14, 32), 0.2); }
  blob(192, 64, 56, 1); blob(192, 64, 22, 1);
  g.save(); g.translate(320, 64); for (let i = 0; i < 9; i++) { g.rotate(r.range(0.5, 0.9)); const l = r.range(30, 60); const q = g.createLinearGradient(0, 0, l, 0); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(0, -9); g.lineTo(l, 0); g.lineTo(0, 9); g.fill(); } g.restore(); blob(320, 64, 34, 1);
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(410, 30); g.lineTo(486, 48); g.lineTo(470, 100); g.lineTo(424, 88); g.fill();
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.premultiplyAlpha = false; return t;
}
