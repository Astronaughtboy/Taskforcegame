// Paint and ghillie wrap for the gun in your hands.
import * as THREE from 'three';

export const GUN_CAMOS = [['Factory', null], ['Woodland', [[0.07, 0.1, 0.035], [0.13, 0.09, 0.045], [0.02, 0.02, 0.015]]], ['Desert', [[0.4, 0.29, 0.15], [0.24, 0.16, 0.08], [0.55, 0.45, 0.28]]], ['Winter', [[0.6, 0.62, 0.65], [0.25, 0.27, 0.3], [0.8, 0.82, 0.84]]], ['Urban', [[0.16, 0.17, 0.18], [0.06, 0.065, 0.07], [0.3, 0.31, 0.32]]], ['Red tiger', [[0.35, 0.03, 0.02], [0.02, 0.01, 0.01], [0.5, 0.12, 0.02]]]];
export const WRAPS = [['None', null], ['Woodland ghillie', [[0.06, 0.09, 0.03], [0.11, 0.13, 0.05], [0.04, 0.035, 0.02], [0.3, 0.26, 0.14]]], ['Desert ghillie', [[0.52, 0.4, 0.21], [0.66, 0.53, 0.31], [0.3, 0.23, 0.11], [0.2, 0.19, 0.08]]]];

/** Blotches fixed to the gun, so the pattern does not swim as it moves. */
function paint(geo, camo) {
  const A = geo.attributes, C = A.color, P = A.position, base = geo.userData.base ||= C.array.slice(), pal = GUN_CAMOS[camo][1], textured = !!A.uv;
  if (!pal) C.array.set(base);
  else for (let i = 0; i < C.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), n = Math.sin(z * 61 + Math.sin(y * 83) * 2) + Math.sin(y * 97 + x * 71 + Math.sin(z * 43) * 2);
    const c = pal[n > 0.55 ? 2 : n < -0.35 ? 1 : 0];
    for (let k = 0; k < 3; k++) C.array[i * 3 + k] = textured ? base[i * 3 + k] * c[k] * 24 : c[k]; // a scanned gun keeps its own wear under the paint
  }
  C.needsUpdate = true;
}

/** Loose strands tied round the gun. The sight line and the two places the hands go are left clear. */
function ghillie(body, pal, mat, sight) {
  const P = body.geometry.attributes.position, pos = [], nor = [], col = [];
  let seed = 11; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const quad = (a, b, c, d, rgb) => { for (const v of [a, b, c, b, d, c, a, c, b, b, c, d]) { pos.push(v.x, v.y, v.z); nor.push(0, 1, 0); col.push(...rgb); } };
  const at = new THREE.Vector3();
  for (let made = 0, tries = 0; made < 1100 && tries < 12000; tries++) {
    at.fromBufferAttribute(P, Math.floor(r() * P.count));
    if (at.y > sight - 0.022 || (at.z > -0.05 && at.z < 0.16 && at.y < 0) || at.z > 0.2) continue;
    made++; const rgb = pal[Math.floor(r() * pal.length)], side = new THREE.Vector3(r() - 0.5, 0, r() - 0.5).normalize().multiplyScalar(0.0009);
    let p = at.clone(); const v = new THREE.Vector3((at.x > 0 ? 1 : -1) * (0.3 + r()) * 0.012, (r() - 0.35) * 0.008, (r() - 0.5) * 0.016);
    for (let s = 0; s < 3; s++) { const q = p.clone().add(v); if (q.y > sight - 0.018) q.y = sight - 0.018; quad(p.clone().sub(side), p.clone().add(side), q.clone().sub(side), q.clone().add(side), rgb); p = q; v.y -= 0.007 + r() * 0.006; v.x *= 0.6; v.x += (r() - 0.5) * 0.006; }
  }
  const g = new THREE.BufferGeometry(), f = (k, a, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)), n = pos.length / 3;
  f('position', pos, 3); f('normal', nor, 3); f('color', col, 3); f('aMat', new Float32Array(n).fill(1), 1); f('aBone', new Float32Array(n), 1);
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.userData.ghillie = true; return m;
}

/** Brings the held gun up to the chosen look. Cheap when nothing has changed. */
export function dressGun(entry, camo, wrap, mat, sight) {
  if (!entry?.p?.body) return;
  entry.g.traverse((o) => { if (!o.isMesh || o.userData.ghillie || !o.geometry.attributes.aMat) return; const q = o.geometry; if ((q.userData.camo || 0) !== camo) { paint(q, camo); q.userData.camo = camo; } });
  const key = WRAPS[wrap]?.[1] ? `${wrap}:${entry.p.body.geometry.uuid}` : '';
  if (entry.wrapKey === key && (!entry.wrap || entry.wrap.material === mat)) return false;
  if (entry.wrap) { entry.wrap.removeFromParent(); entry.wrap.geometry.dispose(); entry.wrap = null; }
  entry.wrapKey = key; if (key) entry.p.body.add(entry.wrap = ghillie(entry.p.body, WRAPS[wrap][1], mat, sight));
  return true; // the shapes in hand changed
}
