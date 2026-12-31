// Paint and ghillie wrap for the gun in your hands.
import * as THREE from 'three';

export const GUN_CAMOS = [['Factory', null], ['Woodland', [[0.07, 0.1, 0.035], [0.13, 0.09, 0.045], [0.02, 0.02, 0.015]]], ['Desert', [[0.4, 0.29, 0.15], [0.24, 0.16, 0.08], [0.55, 0.45, 0.28]]], ['Winter', [[0.6, 0.62, 0.65], [0.25, 0.27, 0.3], [0.8, 0.82, 0.84]]], ['Urban', [[0.16, 0.17, 0.18], [0.06, 0.065, 0.07], [0.3, 0.31, 0.32]]], ['Red tiger', [[1, 0, 1], [1, 0, 1], [1, 0, 1]]]];
export const WRAPS = [['None', null], ['Woodland ghillie', [[0.06, 0.09, 0.03], [0.11, 0.13, 0.05], [0.04, 0.035, 0.02], [0.3, 0.26, 0.14]]], ['Desert ghillie', [[0.52, 0.4, 0.21], [0.66, 0.53, 0.31], [0.3, 0.23, 0.11], [0.2, 0.19, 0.08]]]];

/** A copy with its big faces cut small, so blotches show on smooth parts that have few corners. */
export function fine(src) {
  const names = Object.keys(src.attributes), P = src.attributes.position, I = src.index, out = {}, max = 0.012;
  names.forEach((k) => { out[k] = []; });
  const read = (i) => { const v = {}; for (const k of names) { const A = src.attributes[k]; v[k] = Array.from(A.array.subarray(i * A.itemSize, (i + 1) * A.itemSize)); } return v; };
  // Positions, colours and the like are blended. Material, bone and picture place codes are whole numbers or flags, so they are copied.
  const mid = (a, b) => { const v = {}; for (const k of names) v[k] = k === 'aMat' || k === 'aBone' ? a[k] : a[k].map((x, j) => (x + b[k][j]) / 2); return v; };
  const d = (a, b) => Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1], a.position[2] - b.position[2]);
  const cut = (a, b, c, depth) => {
    const ab = d(a, b), bc = d(b, c), ca = d(c, a), m = Math.max(ab, bc, ca);
    if (m <= max || depth > 9) { for (const v of [a, b, c]) for (const k of names) out[k].push(...v[k]); return; }
    if (m === ab) { const q = mid(a, b); cut(a, q, c, depth + 1); cut(q, b, c, depth + 1); }
    else if (m === bc) { const q = mid(b, c); cut(a, b, q, depth + 1); cut(a, q, c, depth + 1); }
    else { const q = mid(c, a); cut(a, b, q, depth + 1); cut(q, b, c, depth + 1); }
  };
  const n = I ? I.count : P.count;
  for (let t = 0; t < n; t += 3) cut(read(I ? I.getX(t) : t), read(I ? I.getX(t + 1) : t + 1), read(I ? I.getX(t + 2) : t + 2), 0);
  const g = new THREE.BufferGeometry();
  for (const k of names) { const A = src.attributes[k]; g.setAttribute(k, new THREE.BufferAttribute(new A.array.constructor(out[k]), A.itemSize, A.normalized)); }
  return g;
}

/** Blotches fixed to the gun, so the pattern does not swim as it moves. */
export function paint(geo, camo) {
  const A = geo.attributes, C = A.color, P = A.position, pal = GUN_CAMOS[camo][1], textured = !!A.uv;
  for (let i = 0; i < C.count; i++) {
    const mat = Math.floor(A.aMat.getX(i) + 0.02); if (mat === 5 || mat === 7) continue; // glass and lights stay as they are
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), n = Math.sin(z * 61 + Math.sin(y * 83) * 2) + Math.sin(y * 97 + x * 71 + Math.sin(z * 43) * 2);
    const c = pal[n > 0.55 ? 2 : n < -0.35 ? 1 : 0];
    for (let k = 0; k < 3; k++) C.array[i * 3 + k] = textured ? C.array[i * 3 + k] * c[k] * 24 : c[k]; // a scanned gun keeps its own wear under the paint
  }
}

/** Loose strands tied round the gun. The sight line and the two places the hands go are left clear. */
export function ghillie(body, pal, mat, sight, tufts = 380, thick = 1, bright = 1) {
  const P = body.geometry.attributes.position, pos = [], nor = [], col = [];
  let seed = 11; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const quad = (a, b, c, d, rgb) => { for (const v of [a, b, c, b, d, c, a, c, b, b, c, d]) { pos.push(v.x, v.y, v.z); nor.push(0, 1, 0); col.push(...rgb); } };
  // Roots are spread by surface area, so long flat tops with few corners are covered as well as fiddly parts.
  const I = body.geometry.index, n3 = (I ? I.count : P.count) / 3, A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3(), at = new THREE.Vector3(), tris = [], sum = [];
  let total = 0;
  for (let t = 0; t < n3; t++) {
    const k = [0, 1, 2].map((j) => (I ? I.getX(t * 3 + j) : t * 3 + j)); A.fromBufferAttribute(P, k[0]); B.fromBufferAttribute(P, k[1]); C.fromBufferAttribute(P, k[2]);
    const area = N.subVectors(B, A).cross(at.subVectors(C, A)).length(), y = (A.y + B.y + C.y) / 3, z = (A.z + B.z + C.z) / 3;
    if (!area || y < 0.008 || y > sight - 0.008 || z > 0.32) continue;
    total += area * (Math.abs(N.y) / area > 0.5 ? 3 : 1); tris.push(k); sum.push(total); // favour what faces up or down
  }
  // Tufts: a bunch of long blades from one knot, standing up and then falling over the sides.
  for (let tuft = 0; tuft < tufts && total; tuft++) {
    const want = r() * total; let lo = 0, hi = sum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (sum[m] < want) lo = m + 1; else hi = m; }
    let u = r(), v0 = r(); if (u + v0 > 1) { u = 1 - u; v0 = 1 - v0; }
    A.fromBufferAttribute(P, tris[lo][0]); at.copy(A).addScaledVector(B.fromBufferAttribute(P, tris[lo][1]).sub(A), u).addScaledVector(C.fromBufferAttribute(P, tris[lo][2]).sub(A), v0);
    const base = pal[Math.floor(r() * pal.length)], shade = (0.7 + r() * 0.6) * bright, rgb = base.map((c) => c * shade), out = at.x > 0 ? 1 : -1;
    for (let blade = 0; blade < 9; blade++) {
      let p = at.clone(); const v = new THREE.Vector3(out * r() * 0.012 + (r() - 0.5) * 0.012, 0.006 + r() * 0.014, (r() - 0.3) * 0.02);
      for (let s = 0; s < 3; s++) {
        const q = p.clone().add(v);
        // The strip under the sight line stays low. Out to the sides the blades can stand taller.
        const top = Math.abs(q.x) < 0.012 ? sight - 0.006 : sight + 0.012; if (q.y > top) q.y = top - r() * 0.004;
        const side = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(0.0014 * thick * (1 - s * 0.28));
        quad(p.clone().sub(side), p.clone().add(side), q.clone().sub(side), q.clone().add(side), rgb); p = q; v.y -= 0.009 + r() * 0.007; v.x += out * r() * 0.003;
      }
    }
  }
  const g = new THREE.BufferGeometry(), f = (k, a, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)), n = pos.length / 3;
  f('position', pos, 3); f('normal', nor, 3); f('color', col, 3); f('aMat', new Float32Array(n).fill(1), 1); f('aBone', new Float32Array(n), 1);
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.userData.ghillie = true; return m;
}

/** Brings the held gun up to the chosen look. Cheap when nothing has changed. */
export function dressGun(entry, camo, wrap, mat, sight) {
  const body = entry?.p?.body; if (!body) return false;
  let changed = false;
  // The gun itself, then whatever is fitted to it.
  const skinOne = (o) => {
    if (!o.isMesh || o.userData.ghillie || !o.geometry.attributes.aMat || !o.geometry.attributes.color) return;
    const u = o.userData;
    // Someone else gave this mesh a new shape, so start again from that one.
    if (u.made && o.geometry !== u.made) { u.made.dispose(); u.made = null; u.camo = 0; }
    if ((u.camo || 0) === camo) return;
    if (u.made) { o.geometry = u.plain; u.made.dispose(); u.made = null; }
    // A painted copy is a new shape, so the renderer is certain to send its colours to the screen.
    if (GUN_CAMOS[camo]?.[1]) { u.plain = o.geometry; u.made = fine(u.plain); paint(u.made, camo); o.geometry = u.made; }
    u.camo = camo; changed = true;
  };
  for (const part of [entry.g, ...(entry.fit || [])]) part?.traverse(skinOne);
  const key = WRAPS[wrap]?.[1] ? `${wrap}:${body.geometry.uuid}` : '';
  if (entry.wrapKey === key && (!entry.wrap || entry.wrap.material === mat)) return changed;
  if (entry.wrap) { entry.wrap.removeFromParent(); entry.wrap.geometry.dispose(); entry.wrap = null; }
  entry.wrapKey = key; if (key) body.add(entry.wrap = ghillie(body, WRAPS[wrap][1], mat, sight));
  return true; // the shapes in hand changed
}
