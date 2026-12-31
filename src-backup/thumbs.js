// Small side-on pictures of guns and parts for the loadout screen, drawn from the light models the game already holds.
const done = new Map(), Lx = -0.5, Ly = 0.78, Lz = -0.38, Hx = -0.8, Hy = 0.55, Hz = -0.24;
export const have = (key) => done.get(key);
/** geo: position, normal, colour. The muzzle points left. win [z0, z1, y0, y1] cuts out one place; without it the whole thing fits. */
export function thumb(key, geo, W, H, win) {
  let url = done.get(key); if (url) return url; const S = 2, w = W * S, h = H * S, P = geo.attributes.position, N = geo.attributes.normal, C = geo.attributes.color, ix = geo.index?.array, T = ix ? ix.length : P.count;
  if (!geo.boundingBox) geo.computeBoundingBox(); const b = geo.boundingBox, [z0, z1, y0, y1] = win || [b.min.z, b.max.z, b.min.y, b.max.y], k = Math.min(w / (z1 - z0), h / (y1 - y0)) * (win ? 1 : 0.92), ox = w / 2 - (z0 + z1) / 2 * k, oy = h / 2 + (y0 + y1) / 2 * k;
  const V = new Float32Array(P.count * 6); for (let i = 0; i < P.count; i++) { const nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i), d = 0.3 + 1.15 * Math.max(0, nx * Lx + ny * Ly + nz * Lz), s = Math.max(0, nx * Hx + ny * Hy + nz * Hz) ** 22 * 0.13, o = i * 6; V[o] = P.getZ(i) * k + ox; V[o + 1] = oy - P.getY(i) * k; V[o + 2] = P.getX(i); V[o + 3] = C.getX(i) * 1.8 * d + s; V[o + 4] = C.getY(i) * 1.8 * d + s; V[o + 5] = C.getZ(i) * 1.8 * d + s; }
  const Z = new Float32Array(w * h).fill(1e9), cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'), im = g.createImageData(w, h), D = im.data, tone = (v) => 255 * Math.min(1, Math.max(v, 0)) ** 0.4545;
  for (let t = 0; t < T; t += 3) {
    const a = (ix ? ix[t] : t) * 6, q = (ix ? ix[t + 1] : t + 1) * 6, c = (ix ? ix[t + 2] : t + 2) * 6, ax = V[a], ay = V[a + 1], bx = V[q], by = V[q + 1], cx = V[c], cy = V[c + 1], A = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Math.abs(A) < 1e-6) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx))), Y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), Y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = Y0; y <= Y1; y++) for (let x = x0; x <= x1; x++) { const u = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / A, v = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / A; if (u < -0.001 || v < -0.001 || u + v > 1.001) continue; const e = 1 - u - v, d = V[a + 2] * e + V[q + 2] * u + V[c + 2] * v, i = y * w + x; if (d >= Z[i]) continue; Z[i] = d; for (let j = 0; j < 3; j++) D[i * 4 + j] = tone(V[a + 3 + j] * e + V[q + 3 + j] * u + V[c + 3 + j] * v); D[i * 4 + 3] = 255; }
  }
  g.putImageData(im, 0, 0); const o = document.createElement('canvas'); o.width = W; o.height = H; const f = o.getContext('2d'); f.imageSmoothingQuality = 'high'; f.drawImage(cv, 0, 0, W, H); url = o.toDataURL(); done.set(key, url); return url;
}
