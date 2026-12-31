// The player's own hands: one jointed arm by the artist named in credits.js, bent on the page to the hold worked out for each gun
// (tools/hands.js closes every finger until it touches; the answers are in holds.js). The left arm is the right one in a mirror.
// The open hand's own space: palm looks along +x, fingers hang down -y, the thumb is on +z, the palm's middle is the origin.
import * as THREE from 'three';

/** Joints: 0 palm, then index, middle, ring and little by threes, 13-14 thumb, 15 wrist, which carries the forearm. */
export const JOINTS = 16;
const PAR = [-1, 0, 1, 2, 0, 4, 5, 0, 7, 8, 0, 10, 11, 0, 13, 0];
/** A hold's angles in degrees: each finger's [spread, knuckle, middle, end], then the thumb's [across, along, base, end]. */
export const ANGLES = 20;
const D = Math.PI / 180, _a = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Quaternion(), M = Array.from({ length: JOINTS }, () => new THREE.Matrix4()), one = new THREE.Matrix4(), G = new THREE.Matrix4(), MIR = new THREE.Matrix4().makeScale(-1, 1, 1), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), I3 = new THREE.Vector3(1, 1, 1), E = new Float32Array(JOINTS * 12);

/** The packed arm: corners, the joints they hang on, and where each joint sits. */
export function openHands(buf) {
  const L = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, L))), at = (L + 7) & ~3, n = h.n, take = (T, k, c) => new T(buf, at + h.at[k], c);
  // The sleeve runs on past the elbow, so that its open end is never in the picture.
  const pos = take(Float32Array, 'pos', n * 3); for (let i = 1; i < n * 3; i += 3) if (pos[i] > 0.3) pos[i] = 0.3 + (pos[i] - 0.3) * 4;
  return { n, joints: h.joints, flex: h.flex, thumb: h.thumb, pos, nor: take(Float32Array, 'nor', n * 3), uv: take(Uint16Array, 'uv', n * 2), ao: take(Uint8Array, 'ao', n), kind: take(Uint8Array, 'kind', n), bi: take(Uint8Array, 'bi', n * 4), bw: take(Uint8Array, 'bw', n * 4), idx: take(Uint16Array, 'idx', h.t) };
}
/** Turns every joint of the open hand: ang as above, wrist a turn [x, y, z, w]. */
export function bend(H, ang, wrist) {
  M[0].identity(); for (let j = 1; j < JOINTS; j++) {
    const c = H.joints[j]; if (j === 15) _q.fromArray(wrist); else if (j < 13) { const f = (j - 1) / 3 | 0, k = (j - 1) % 3; _q.setFromAxisAngle(_a.fromArray(H.flex[f]), ang[f * 4 + 1 + k] * D); if (!k) _q.premultiply(_s.setFromAxisAngle(X, ang[f * 4] * D)); }
    else { _q.setFromAxisAngle(_a.fromArray(H.thumb), ang[5 + j] * D); if (j === 13) { _q.premultiply(_s.setFromAxisAngle(Y, ang[16] * D)); _q.premultiply(_s.setFromAxisAngle(X, ang[17] * D)); } }
    one.makeRotationFromQuaternion(_q); _p.fromArray(c).applyMatrix4(one); one.setPosition(c[0] - _p.x, c[1] - _p.y, c[2] - _p.z); M[j].multiplyMatrices(M[PAR[j]], one);
  } return M;
}
/** Bends the hand and writes its corners. q, t: how the hand lies on the gun. Allocates nothing. */
export function shapeHand(H, g, ang, wrist, q, t, left) {
  const P = g.attributes.position.array, N = g.attributes.normal.array, B = bend(H, ang, wrist); G.compose(_p.set(t[0], t[1], t[2]), _q.set(q[0], q[1], q[2], q[3]), I3); if (left) G.multiply(MIR);
  for (let j = 0; j < JOINTS; j++) { const e = one.multiplyMatrices(G, B[j]).elements, o = j * 12; for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) E[o + c * 3 + r] = e[c * 4 + r]; }
  for (let i = 0, k = 0; i < H.n; i++, k += 3) {
    const x = H.pos[k], y = H.pos[k + 1], z = H.pos[k + 2], a = H.nor[k], b = H.nor[k + 1], c = H.nor[k + 2]; let u = 0, v = 0, w = 0, d = 0, e = 0, f = 0;
    for (let s = i * 4, m = s + 4; s < m; s++) { const W = H.bw[s] / 255; if (!W) continue; const o = H.bi[s] * 12; u += W * (E[o] * x + E[o + 3] * y + E[o + 6] * z + E[o + 9]); v += W * (E[o + 1] * x + E[o + 4] * y + E[o + 7] * z + E[o + 10]); w += W * (E[o + 2] * x + E[o + 5] * y + E[o + 8] * z + E[o + 11]); d += W * (E[o] * a + E[o + 3] * b + E[o + 6] * c); e += W * (E[o + 1] * a + E[o + 4] * b + E[o + 7] * c); f += W * (E[o + 2] * a + E[o + 5] * b + E[o + 8] * c); }
    const l = 1 / (Math.sqrt(d * d + e * e + f * f) || 1); P[k] = u; P[k + 1] = v; P[k + 2] = w; N[k] = d * l; N[k + 1] = e * l; N[k + 2] = f * l;
  }
}
/** An empty shape with the arm's corners and picture places. The glove's colour is a tint; a sleeve corner has where it was on the open arm there, for the camouflage. */
export function blankHand(H, left) {
  const n = H.n, x = H.idx.slice(), g = new THREE.BufferGeometry(), C = new Float32Array(n * 3), A = new Float32Array(n), B = new Uint32Array(n), T = new Float32Array(n * 2); if (left) for (let t = 0; t < x.length; t += 3) { const q = x[t]; x[t] = x[t + 1]; x[t + 1] = q; }
  for (let i = 0; i < n; i++) { const u = H.uv[i * 2], w = H.uv[i * 2 + 1]; T[i * 2] = u / 65535; T[i * 2 + 1] = w / 65535; B[i] = (u | w << 16) >>> 0; const s = H.kind[i] === 8; A[i] = s ? 11 : 10; for (let k = 0; k < 3; k++) C[i * 3 + k] = s ? H.pos[i * 3 + k] : 1; }
  const f = (k, a, c) => g.setAttribute(k, new THREE.BufferAttribute(a, c)); f('position', new Float32Array(n * 3), 3); f('normal', new Float32Array(n * 3), 3); f('color', C, 3); f('aMat', A, 1); f('aBone', B, 1); f('uv', T, 2); g.setIndex(new THREE.BufferAttribute(x, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0.6); return g;
}
const REST = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3();
/** The wrist turn that points the forearm along d (gun space, from wrist to elbow), as far as a wrist goes: 62 degrees. */
export function wristTo(d, q, left, out, lim = 1.08) {
  _d.copy(d).applyQuaternion(_q.set(-q[0], -q[1], -q[2], q[3])); if (left) _d.x = -_d.x; _s.setFromUnitVectors(REST, _d.normalize()); const a = 2 * Math.acos(Math.min(1, Math.abs(_s.w))); if (a > lim) _s.slerp(_q.identity(), 1 - lim / a); return _s.toArray(out);
}
/** How a hand lies when its palm looks along N and its fingers point along F. */
export function lie(N, F, left) { const n = new THREE.Vector3(...N).normalize(), f = new THREE.Vector3(...F); f.addScaledVector(n, -f.dot(n)).normalize(); const u = left ? n.clone().cross(f) : f.clone().cross(n); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(left ? n.clone().negate() : n, f.clone().negate(), u)); }
/** Hands that hold nothing worked out: open on the way somewhere, on a bolt knob, hooked over a slide or handle, with a round between the fingers. */
const OPEN = [6, 10, 14, 9, 1, 8, 12, 9, -3, 10, 14, 9, -7, 14, 18, 11, -12, 12, 2, 6], KNOB = [0, 58, 62, 36, 0, 56, 66, 40, -1, 58, 68, 40, -2, 60, 70, 40, -24, 26, 18, 30], ROUND = [0, 46, 32, 16, 0, 52, 36, 16, -1, 64, 60, 36, -3, 68, 66, 40, 8, 26, 16, 22];
const KQ = lie([-0.74, 0.6, 0.2], [-0.2, 0.36, -0.9], false), UQ = lie([0.25, 0.97, 0], [0.62, 0.16, -0.76], true), W4 = [0, 0, 0, 1], Q4 = [0, 0, 0, 1], O3 = [0, 0, 0], I4 = [0, 0, 0, 1], RD = new THREE.Vector3(0.2, -0.34, 0.42), _e = new THREE.Euler(), _r = new THREE.Quaternion(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), A2 = [new Float32Array(20), new Float32Array(20)], spot = () => ({ q: new THREE.Quaternion(), t: new THREE.Vector3(), a: OPEN }), S = [spot(), spot()];
const _ot = new THREE.Vector3(), _oe = new THREE.Vector3(), _oq = new THREE.Quaternion(), A3 = new Float32Array(20);
const mix = (out, a, b, k) => { for (let i = 0; i < 20; i++) out[i] = a[i] + (b[i] - a[i]) * k; };
/** Both arms in the player's view. Each frame says where the hands belong; the skin is only worked out again when a finger or a wrist has moved. */
export class Arms {
  constructor(H, skin, mat, parent) {
    this.H = H; this.skin = skin; const mk = (left) => { const m = new THREE.Mesh(blankHand(H, left), skin.mat || mat); m.skin = skin; m.frustumCulled = false; parent.add(m); const h = { m, left, a: new Float32Array(20), w: new Float32Array(4) }; for (const k of ['position', 'normal']) m.geometry.attributes[k].setUsage(THREE.DynamicDrawUsage); this.put(h, OPEN, m.quaternion, m.position, RD); return h; }; if (skin.mat) { skin.mat.uniforms.uTA.value = mat.uniforms.uTA.value; skin.mat.uniforms.uTB.value = mat.uniforms.uTB.value; } this.r = mk(false); this.l = mk(true);
  }
  show(r, l) { this.r.m.visible = r; this.l.m.visible = l; }
  put(h, a, q, t, elbow, lim) {
    // On the way to or from something that is not the gun (acts.js), a hand is that much of the way there.
    const o = h.o; if (o && o.w > 0) { _ot.copy(t).lerp(o.t, o.w); _oe.copy(o.e).sub(_ot).normalize(); _oe.lerp(elbow, 1 - o.w).normalize(); _oq.copy(q).slerp(o.q, o.w); mix(A3, a, o.a, o.w); t = _ot; q = _oq; elbow = _oe; a = A3; lim = 1.08 + ((lim || 1.08) - 1.08) * (1 - o.w); }
    h.m.position.copy(t); h.m.quaternion.copy(q); wristTo(elbow, q.toArray(Q4), h.left, W4, lim); let d = 0; for (let i = 0; i < 20; i++) d = Math.max(d, Math.abs(a[i] - h.a[i])); for (let i = 0; i < 4; i++) d = Math.max(d, Math.abs(W4[i] - h.w[i]) * 110); if (d < 0.12) return; for (let i = 0; i < 20; i++) h.a[i] = a[i]; for (let i = 0; i < 4; i++) h.w[i] = W4[i];
    shapeHand(this.H, h.m.geometry, h.a, h.w, I4, O3, h.left); const g = h.m.geometry.attributes; g.position.needsUpdate = g.normal.needsUpdate = true;
  }
  tint(k) { for (const h of [this.r, this.l]) { const C = h.m.geometry.attributes.color, K = this.H.kind; for (let i = 0; i < K.length; i++) if (K[i] === 1) C.setXYZ(i, k[0], k[1], k[2]); C.needsUpdate = true; } }
  /** The firing hand on its grip, or on the way to the bolt: on 0 to 1, knob where the bolt's knob is now. */
  fire(h, on, knob, elbow, point, ads, give = 0) {
    const s = S[0]; s.t.fromArray(h.t); s.q.fromArray(h.q); let a = h.a;
    // Behind a straight stock the hand sits right under the eye when aiming: it sinks out of the sight picture.
    if (ads > 0 && h.t[2] > 0.06) { s.t.y -= ads * ads * 0.085; s.t.x -= ads * ads * 0.02; } if (on > 0) { _u.set(knob[0] + 0.03, knob[1] - 0.03, knob[2] + 0.042); s.t.lerp(_u, on); s.t.x += Math.sin(on * Math.PI) * 0.018; s.q.slerp(KQ, on); a = A2[0]; const o = Math.sin(on * Math.PI); mix(a, h.a, KNOB, on); mix(a, a, OPEN, o * 0.8); } this.put(this.r, a, s.q, s.t, point ? _d2.copy(elbow).sub(s.t).normalize() : elbow, 1.08 + (ads || 0) * 0.5 + give);
  }
  /** Where the supporting hand is: 0 its place on the gun, 1 the magazine, 2 the bolt, 3 a loose round. c: this frame's reload. */
  _at(k, s, h, c) {
    if (k === 0) { s.t.fromArray(h.t).add(_w.fromArray(c.at)); s.t.z += c.dz; s.q.fromArray(h.q); s.a = h.a; if (c.tip) { _r.setFromEuler(_e.set(c.tip, 0, 0)); s.q.premultiply(_r); } }
    else if (k === 1) { if (c.m) { s.t.fromArray(c.m.t); s.q.fromArray(c.m.q); s.a = c.m.a; } else { s.t.set(c.T[0] - 0.012, c.T[1] - 0.082, c.T[2] + 0.02); s.q.copy(UQ); s.a = ROUND; } if (c.rot) { _r.setFromEuler(_e.set(c.rot, 0, 0)); s.t.applyQuaternion(_r); s.q.premultiply(_r); } s.t.x += c.D[0] * c.drop; s.t.y += c.D[1] * c.drop; s.t.z += c.D[2] * c.drop; }
    else if (k === 2) { s.t.fromArray(c.hb.t); s.t.z += c.pull; s.t.x -= c.tap * 0.045; s.q.fromArray(c.hb.q); s.a = c.hb.a; }
    else { s.t.set(c.x - 0.012, c.y - 0.04, c.z + 0.035); s.q.copy(UQ); s.a = ROUND; }
  }
  help(h, c, elbow, give = 0) {
    const [a, b] = S; this._at(c.a, a, h, c); let A = a.a; if (c.b !== c.a && c.u > 0) { this._at(c.b, b, h, c); const k = c.u, o = Math.sin(k * Math.PI); a.t.lerp(b.t, k); a.q.slerp(b.q, k); a.t.x -= o * 0.035; a.t.y += o * (c.a === 2 || c.b === 2 ? 0.03 : -0.025); A = A2[1]; mix(A, a.a, b.a, k); mix(A, A, OPEN, o * 0.85); } _d2.copy(elbow).sub(a.t).normalize(); this.put(this.l, A, a.q, a.t, _d2, give ? 1.08 + give : undefined);
  }
  /** The left hand with nothing to do: out of the picture, by the hip. */
  idle(h, gun) { _r.copy(gun.quaternion).invert(); _u.set(h.left ? -0.2 : 0.2, -0.46, -0.3).sub(gun.position).applyQuaternion(_r); _w.set(h.left ? -0.3 : 0.3, -0.85, 0.05).sub(gun.position).applyQuaternion(_r).sub(_u).normalize(); this.put(h, OPEN, _oq2.copy(_r), _u, _w); }
  free(parent) { parent.remove(this.r.m, this.l.m); }
}
const _d2 = new THREE.Vector3(), _oq2 = new THREE.Quaternion();
/** How the forearm of a placed hand lies in the space of its parent: carries points of the open arm there, mirrored for the left. */
export function forearm(H, wrist, q, t, left, out) { const c = H.joints[15]; out.compose(_p.set(0, 0, 0), _q.fromArray(wrist), I3); _a.fromArray(c).applyMatrix4(out); out.setPosition(c[0] - _a.x, c[1] - _a.y, c[2] - _a.z); G.compose(t, q, I3); if (left) G.multiply(MIR); return out.premultiply(G); }
/** Where a point of the open hand hanging on joint j has gone (hand space), after bend(). */
export const moved = (j, p, out) => out.set(p[0], p[1], p[2]).applyMatrix4(M[j]);
