// Choosing what to draw, contact shade, the resolve, bloom, the meter and the finish.
import { FRAME, NOISE, SCENE } from './lib.js';

/** One pass per view over every static thing in the zone. Writes lists of rows and the draws that use them. */
export const CULL = /* wgsl */`
struct Inst { a: vec4f, b: vec4f, c: vec4f, info: vec4f, tint: vec4f };
struct Shape { s: vec4f, d: vec4f, n: vec4u }; // centre height, radius, scales evenly, smallest worth drawing; far swap from, to, end; slots near, far, none in shadow
struct Cull { pl: array<vec4f, 6>, eye: vec4f, k: vec4u, q: vec4f }; // k: first slot of this view, count, is shadow; q: size a pixel covers at one metre
@group(0) @binding(0) var<storage, read> inst: array<Inst>;
@group(0) @binding(1) var<uniform> S: array<Shape, 20>;
@group(0) @binding(2) var<storage, read_write> out: array<u32>;
@group(0) @binding(3) var<storage, read_write> args: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read> base: array<u32>;
@group(1) @binding(0) var<uniform> C: Cull;
fn put(slot: u32, v: u32) { let s = C.k.x + slot; let i = atomicAdd(&args[s * 5u + 1u], 1u); out[base[s] + i] = v; }
@compute @workgroup_size(64) fn cull(@builtin(global_invocation_id) g: vec3u) { let i = g.x; if (i >= C.k.y) { return; } let I = inst[i]; let x2 = I.a.x * I.a.x + I.b.x * I.b.x + I.c.x * I.c.x; if (x2 < 1e-6) { return; } let y2 = I.a.y * I.a.y + I.b.y * I.b.y + I.c.y * I.c.y; let z2 = I.a.z * I.a.z + I.b.z * I.b.z + I.c.z * I.c.z; let sh = S[u32(I.tint.w + .5)];
  let r = select(.5 * sqrt(x2 + y2 + z2), sh.s.y * sqrt(x2), sh.s.z > .5); let c = vec3f(I.a.w + I.a.y * sh.s.x, I.b.w + I.b.y * sh.s.x, I.c.w + I.c.y * sh.s.x); for (var k = 0; k < 6; k++) { if (dot(C.pl[k].xyz, c) + C.pl[k].w < -r) { return; } }
  let far = sh.n.x != sh.n.y; if (C.k.z == 1u) { if (sh.n.z == 0u || r < C.q.x) { return; } put(select(sh.n.x, sh.n.y, far && C.k.w == 1u), i | select(0u, 0x80000000u, far && C.k.w == 1u)); return; }
  let d = distance(vec3f(I.a.w, I.b.w, I.c.w), C.eye.xyz); if (d > sh.d.z || r < d * C.q.x) { return; } if (!far) { put(sh.n.x, i); return; } let e = d / 1.; if (e < sh.d.y) { put(sh.n.x, i); } if (e > sh.d.x) { put(sh.n.y, i | 0x80000000u); } }
`;

const DEPTH = /* wgsl */`
fn linZ(d: f32) -> f32 { return select(F.fwd.w * ZW / max(d, 1e-7), -1., d > ZW); }
`;
/** Half-size distance in metres. The weapon in hand is marked -1: it neither gives nor takes contact shade here. */
export const HALF = FRAME + DEPTH + /* wgsl */`
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var tD: texture_depth_multisampled_2d;
@group(0) @binding(2) var oZ: texture_storage_2d<r32float, write>;
@compute @workgroup_size(8, 8) fn half(@builtin(global_invocation_id) g: vec3u) { let z = textureDimensions(oZ); if (g.x >= z.x || g.y >= z.y) { return; } let p = vec2i(g.xy) * 2 + vec2i(i32(g.y & 1u), i32(g.x & 1u)); let m = vec2i(textureDimensions(tD)) - 1; textureStore(oZ, g.xy, vec4f(linZ(textureLoad(tD, min(p, m), 0)), 0., 0., 0.)); }
`;
/** r: how much of the sky each point can see past its neighbours. g: sunlight hanging in the air on the way there. b: how much of the sun a near neighbour hides. */
export const SHADE = SCENE + /* wgsl */`
@group(2) @binding(0) var tZ: texture_2d<f32>;
@group(2) @binding(1) var oA: texture_storage_2d<rgba8unorm, write>;
fn zAt(p: vec2i) -> f32 { return textureLoad(tZ, clamp(p, vec2i(0), vec2i(textureDimensions(tZ)) - 1), 0).r; }
fn pos(p: vec2f, z: f32) -> vec3f { let s = vec2f(textureDimensions(tZ)); let q = (p / s * 2. - 1.) * vec2f(F.right.w, -F.up.w); return vec3f(q * z, z); }
fn at(p: vec2i) -> vec3f { return pos(vec2f(p) + .5, zAt(p)); }
fn arc(h: f32, n: f32, c: f32, s: f32) -> f32 { return .25 * (-cos(2. * h - n) + c + 2. * h * s); }
@compute @workgroup_size(8, 8) fn shadeC(@builtin(global_invocation_id) g: vec3u) { let sz = textureDimensions(oA); if (g.x >= sz.x || g.y >= sz.y) { return; } let p = vec2i(g.xy); let z = zAt(p); if (z < 0. || z > 900.) { textureStore(oA, p, vec4f(1., 0., 0., 1.)); if (z < 0.) { return; } }
  let ig = fract(52.9829189 * fract(dot(vec2f(p), vec2f(.06711056, .00583715)))); let jt = f32((p.x * 2 + p.y * 3) & 3) * .25 + .125; var ao = 1.; var cs = 0.; let P = pos(vec2f(p) + .5, z);
  if (z < 160.) { let l = at(p - vec2i(1, 0)); let r = at(p + vec2i(1, 0)); let u = at(p - vec2i(0, 1)); let d = at(p + vec2i(0, 1)); let dx = select(P - l, r - P, abs(r.z - P.z) < abs(l.z - P.z)); let dy = select(P - u, d - P, abs(d.z - P.z) < abs(u.z - P.z)); var N = normalize(cross(dy, dx)); if (dot(N, P) > 0.) { N = -N; } let Vw = -normalize(P); let R = mix(1.3, 3.4, sat(z / 60.)); let pr = clamp(R / z * f32(sz.y) / (2. * F.up.w), 3., 110.); var vis = 0.;
    for (var s = 0; s < 2; s++) { let ph = (f32(s) + ig) * 1.5708; let dir = vec2f(cos(ph), sin(ph)); let D3 = vec3f(dir.x, -dir.y, 0.); let oD = D3 - dot(D3, Vw) * Vw; let ax = normalize(cross(oD, Vw)); let pn = N - ax * dot(N, ax); let ln = max(length(pn), 1e-4); let cn = clamp(dot(pn, Vw) / ln, -1., 1.); let n = sign(dot(oD, pn)) * acos(cn); var h0 = cos(n - 1.5708); var h1 = cos(n + 1.5708); let l0 = h0; let l1 = h1;
      for (var k = 0; k < 4; k++) { let q = (f32(k) + jt) / 4.; let o = dir * (q * q * pr + 1.2); let a = at(p + vec2i(round(o))); let b = at(p - vec2i(round(o))); if (a.z > 0.) { let e = a - P; let m = length(e); h1 = max(h1, mix(l1, dot(e / m, Vw), sat(1.6 - 1.6 * m / R))); } if (b.z > 0.) { let e = b - P; let m = length(e); h0 = max(h0, mix(l0, dot(e / m, Vw), sat(1.6 - 1.6 * m / R))); } }
      let H0 = n + clamp(-acos(clamp(h0, -1., 1.)) - n, -1.5708, 1.5708); let H1 = n + clamp(acos(clamp(h1, -1., 1.)) - n, -1.5708, 1.5708); vis += ln * (arc(H0, n, cn, sin(n)) + arc(H1, n, cn, sin(n))); }
    ao = mix(pow(sat(vis * .5), 1.7), 1., ss(110., 160., z));
    // A short walk towards the sun through the picture itself catches what the shadow maps are too coarse for.
    if (F.fine.y > .5 && z < 45.) { let Lv = vec3f(dot(F.sun.xyz, F.right.xyz), dot(F.sun.xyz, F.up.xyz), dot(F.sun.xyz, F.fwd.xyz)); if (dot(N, Lv) > -.1) { let len = .35 + z * .025; let th = .12 + z * .02; let o = P + N * (.015 + z * .004); let S2 = vec2f(sz);
      for (var k = 0; k < 10; k++) { let t = (f32(k) + ig) / 10.; let Q = o + Lv * len * (.04 + t * (.4 + .6 * t)); if (Q.z < .2) { break; } let s = (Q.xy / Q.z / vec2f(F.right.w, -F.up.w) * .5 + .5) * S2; if (any(s < vec2f(0.)) || any(s >= S2)) { break; } let dz = Q.z - textureLoad(tZ, vec2i(s), 0).r; if (dz > .012 + z * .002 && dz < th + t * .2) { cs = max(cs, 1. - t * .6); } }
      cs *= ss(45., 25., z) * (1. - ss(.5, .9, F.sun.w)); } } }
  var sh = 0.; if (F.opt.x > .5) { let q = (vec2f(p) + .5) / vec2f(sz) * 2. - 1.; let dir = F.fwd.xyz + F.right.xyz * q.x * F.right.w - F.up.xyz * q.y * F.up.w; let L = min(z, 95.); for (var i = 0; i < 12; i++) { let t = (f32(i) + ig) / 12.; let w = F.eye.xyz + dir * L * t; var v = 1.; for (var c = 1; c < 3; c++) { let m = F.cm[c] * vec4f(w, 1.); let e = abs(m.xy - .5); if (max(e.x, e.y) < .49 && m.z < 1.) { v = textureSampleCompareLevel(tShadow, samS, m.xy, c, m.z - .0006); break; } } sh += v; } sh = sh / 12. * (1. - exp(-L * (F.fog.w * 1.6 + .0016))); }
  textureStore(oA, p, vec4f(ao, sqrt(sat(sh)), cs, 1.)); }
`;
export const BLUR = /* wgsl */`
@group(0) @binding(0) var tZ: texture_2d<f32>;
@group(0) @binding(1) var tA: texture_2d<f32>;
@group(0) @binding(2) var oA: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn blur(@builtin(global_invocation_id) g: vec3u) { let s = vec2i(textureDimensions(oA)); let p = vec2i(g.xy); if (p.x >= s.x || p.y >= s.y) { return; } let z = textureLoad(tZ, p, 0).r; var a = vec3f(0.); var w = 0.; for (var j = -2; j < 2; j++) { for (var i = -2; i < 2; i++) { let q = clamp(p + vec2i(i, j), vec2i(0), s - 1); let k = exp(-abs(textureLoad(tZ, q, 0).r - z) / max(abs(z) * .035, .02)) + 1e-4; a += textureLoad(tA, q, 0).rgb * k; w += k; } } textureStore(oA, p, vec4f(a / w, 1.)); }
`;
/** Four samples to one, each weighted by how bright it will look, with contact shade taken only from sky light. */
export const RESOLVE = FRAME + NOISE + DEPTH + /* wgsl */`
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var tC: texture_multisampled_2d<f32>;
@group(0) @binding(2) var tD: texture_depth_multisampled_2d;
@group(0) @binding(3) var tZ: texture_2d<f32>;
@group(0) @binding(4) var tA: texture_2d<f32>;
@vertex fn full(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((v << 1u) & 2u), f32(v & 2u)) * 2. - 1., 0., 1.); }
/** Behind a gun on the workbench: a dark room, its lamps far out of focus. */
fn room(p: vec2f) -> vec3f { let a = F.res.x / F.res.y; let u = vec2f((p.x * F.res.z - .5) * a, p.y * F.res.w - .5); let d = u - vec2f(.12, -.04); var c = mix(vec3f(.0085, .0095, .0105), vec3f(.05, .052, .053), exp(-dot(d, d) * 3.4));
  c += vec3f(.05, .047, .04) * exp(-pow(abs(u.x + u.y * .35 - .52 * a * .62), 2.) * 26.) * ss(.35, -.5, u.y);
  for (var i = 0; i < 7; i++) { let f = f32(i); let h = fract(sin(vec3f(f * 12.99 + 1.7, f * 78.23 + 4.1, f * 37.72 + 2.3)) * 43758.5453); let o = u - vec2f((h.x - .5) * a, h.y * .5 - .56); let r = .05 + .1 * h.z; let q = length(o) / r; c += mix(vec3f(.075, .056, .034), vec3f(.034, .046, .06), step(.6, h.z)) * (.12 + .2 * h.x) * ss(1.2, .55, q); }
  return c; }
@fragment fn resolve(@builtin(position) p: vec4f) -> @location(0) vec4f { let i = vec2i(p.xy); let z = linZ(textureLoad(tD, i, 0)); var sa = vec3f(1., 0., 0.); if (z > 0. && F.opt.y > .5) { let h = (p.xy - 1.) * .5; let b = vec2i(floor(h)); let f = h - vec2f(b); let m = vec2i(textureDimensions(tZ)) - 1; var a = vec3f(0.); var w = 0.; for (var k = 0; k < 4; k++) { let o = vec2i(k & 1, k >> 1u); let q = clamp(b + o, vec2i(0), m); let g = mix(1. - f.x, f.x, f32(o.x)) * mix(1. - f.y, f.y, f32(o.y)) + .02; let e = g * (exp(-abs(textureLoad(tZ, q, 0).r - z) / max(z * .03, .02)) + 1e-4); a += textureLoad(tA, q, 0).rgb * e; w += e; } sa = a / w; }
  var c = vec3f(0.); var w = 0.; let bench = F.go.z > .5; var back = vec3f(0.); if (bench) { back = room(p.xy); } for (var k = 0; k < 4; k++) { var s = textureLoad(tC, i, k); if (bench && textureLoad(tD, i, k) < .9) { s = vec4f(back, 0.); } // Leaves carry 1: they take a share of the shade whatever lit them. Everything else carries 2 and its share of sky light.
    let leaf = s.a > .5 && s.a < 1.5; let sh = select(sat(s.a - 2.), .4, leaf); let occ = (1. - sa.x) * select(max(sh * .9, .15), sh, leaf) * step(.5, s.a); let q = min(max(s.rgb, vec3f(0.)), vec3f(400.)) * (1. - occ) * (1. - sa.z * select((1. - sh) * .6 * step(.5, s.a), .2, leaf)); let l = 1. / (1. + max(q.r, max(q.g, q.b)) * F.opt.z); c += q * l; w += l; } c /= w;
  if (F.opt.x > .5 && F.opt.y > .5) { let q = p.xy * F.res.zw * 2. - 1.; let d = normalize(F.fwd.xyz + F.right.xyz * q.x * F.right.w - F.up.xyz * q.y * F.up.w); let mu = max(dot(d, F.sun.xyz), 0.); c += F.sunC.rgb * sa.y * sa.y * (1. - ss(.3, .75, F.sun.w)) * (.012 + .14 * pow(mu, 5.) + .3 * pow(mu, 32.)); } return vec4f(c, 1.); }
`;

export const BLOOM = /* wgsl */`
@group(0) @binding(0) var sam: sampler;
@group(0) @binding(1) var a: texture_2d<f32>;
@group(0) @binding(2) var o: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var b: texture_2d<f32>;
@group(0) @binding(4) var<storage, read> E: array<f32, 4>;
fn lm(c: vec3f) -> f32 { return max(c.r, max(c.g, c.b)); }
fn bright(c0: vec3f) -> vec4f { let c = min(c0 * E[0], vec3f(26.)); let l = lm(c); let s = clamp(l - .85, 0., .9); let k = max(s * s / 1.8, l - 1.3) / max(l, 1e-4); let w = 1. / (1. + l); return vec4f(c * k * w, w); }
@compute @workgroup_size(8, 8) fn first(@builtin(global_invocation_id) g: vec3u) { let z = textureDimensions(o); if (g.x >= z.x || g.y >= z.y) { return; } let uv = (vec2f(g.xy) + .5) / vec2f(z); let t = 1. / vec2f(textureDimensions(a)); var s = vec4f(0.); for (var j = -1; j <= 1; j += 2) { for (var i = -1; i <= 1; i += 2) { s += bright(textureSampleLevel(a, sam, uv + vec2f(f32(i), f32(j)) * t, 0.).rgb); } } textureStore(o, g.xy, vec4f(s.rgb / max(s.a, 1e-4), 1.)); }
@compute @workgroup_size(8, 8) fn down(@builtin(global_invocation_id) g: vec3u) { let z = textureDimensions(o); if (g.x >= z.x || g.y >= z.y) { return; } let uv = (vec2f(g.xy) + .5) / vec2f(z); let t = 1. / vec2f(textureDimensions(a)); var s = textureSampleLevel(a, sam, uv, 0.).rgb * .25; for (var j = -1; j <= 1; j += 2) { for (var i = -1; i <= 1; i += 2) { s += textureSampleLevel(a, sam, uv + vec2f(f32(i), f32(j)) * t * 1.5, 0.).rgb * .1875; } } textureStore(o, g.xy, vec4f(s, 1.)); }
@compute @workgroup_size(8, 8) fn up(@builtin(global_invocation_id) g: vec3u) { let z = textureDimensions(o); if (g.x >= z.x || g.y >= z.y) { return; } let uv = (vec2f(g.xy) + .5) / vec2f(z); let t = 1. / vec2f(textureDimensions(b)); var s = textureSampleLevel(b, sam, uv, 0.).rgb * .25; for (var k = 0; k < 4; k++) { let d = vec2f(f32(k & 1) * 2. - 1., f32(k >> 1u) * 2. - 1.); s += textureSampleLevel(b, sam, uv + d * t, 0.).rgb * .0625; s += textureSampleLevel(b, sam, uv + select(vec2f(d.x, 0.), vec2f(0., d.x), k > 1) * t, 0.).rgb * .125; } textureStore(o, g.xy, vec4f(textureSampleLevel(a, sam, uv, 0.).rgb + s * .8, 1.)); }
`;
/** The eye: opens slowly in the dark, closes faster in the light, and only within a range that keeps weather readable. */
export const METER = FRAME + /* wgsl */`
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var t: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> E: array<f32, 4>;
struct Mt { dt: f32, snap: f32, key: f32, x: f32 };
@group(0) @binding(3) var<uniform> M: Mt;
@compute @workgroup_size(1) fn meter() { let s = vec2f(textureDimensions(t)); var a = 0.; var w = 0.; for (var j = 0; j < 18; j++) { for (var i = 0; i < 32; i++) { let uv = (vec2f(f32(i), f32(j)) + .5) / vec2f(32., 18.); let c = textureLoad(t, vec2i(uv * s), 0).rgb; let l = clamp(dot(c, vec3f(.2126, .7152, .0722)), .002, 6.); let d = uv - .5; let k = exp(-dot(d, d) * 3.5) * (1. - .6 * step(.8, uv.y)); a += log2(l) * k; w += k; } } let av = exp2(a / w);
  // Outdoors the eye follows only part of the way, so shade stays shade and sun stays sun; under a roof it opens all the way.
  let inn = F.air.z; let key = M.key * (1. + .05 * F.air.x + .45 * F.air.y) * (1. - .12 * F.sun.w * (1. - inn)); let world = clamp(pow(key / av, mix(.68, .82, inn)), .88, mix(2.9, 4.6, inn)); let to = select(select(clamp(pow(M.key / av, .72), .82, 3.2), world, F.air.w > .5), 1., F.go.z > .5) * F.opt.z; let r = select(1.6, 3.4, to < E[0]); let v = select(mix(E[0], to, 1. - exp(-M.dt * r)), to, M.snap > .5 || !(E[0] > 0.)); E[0] = v; E[1] = av; }
`;
/** One tone curve, one grade. */
export const FINISH = FRAME + NOISE + /* wgsl */`
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var sam: sampler;
@group(0) @binding(2) var tC: texture_2d<f32>;
@group(0) @binding(3) var tB: texture_2d<f32>;
@group(0) @binding(4) var<storage, read> E: array<f32, 4>;
struct Gr { lift: vec4f, gain: vec4f, k: vec4f, e: vec4f }; // w: saturation, contrast; k: drained, edge, sharpen, bloom; e: suppression, hurt, cold, flash
@group(0) @binding(5) var<uniform> G: Gr;
@vertex fn full(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((v << 1u) & 2u), f32(v & 2u)) * 2. - 1., 0., 1.); }
// A film-like curve: a soft toe, a firm middle and a long shoulder. Contrast 1.2, middle grey .18 to .2, white at 8.
fn film(x: vec3f) -> vec3f { let q = pow(max(x, vec3f(0.)), vec3f(1.2)); return clamp(q / (q * .9574 + .5164), vec3f(0.), vec3f(1.)); }
fn srgb(c: vec3f) -> vec3f { return select(1.055 * pow(c, vec3f(1. / 2.4)) - .055, c * 12.92, c <= vec3f(.0031308)); }
/** Each channel on its own, eased a little towards its brightness so strong colour does not turn; what is very bright goes to white as on film. */
fn curve(c0: vec3f) -> vec3f { let c = max(c0, vec3f(0.)); let l = dot(c, vec3f(.2126, .7152, .0722)); let m = mix(vec3f(l), c, .88); let per = film(m); let lm2 = film(vec3f(l)).x; let keep = clamp(m * (lm2 / max(l, 1e-5)), vec3f(0.), vec3f(1.)); let o = mix(per, keep, .3); let l2 = dot(o, vec3f(.2126, .7152, .0722)); return srgb(clamp(mix(vec3f(l2), o, 1.06), vec3f(0.), vec3f(1.))); }
fn lm(c: vec3f) -> f32 { return dot(c, vec3f(.2126, .7152, .0722)); }
fn sq(c: vec3f) -> vec3f { return c / (1. + max(c.r, max(c.g, c.b))); }
@fragment fn finish(@builtin(position) p: vec4f) -> @location(0) vec4f { let i = vec2i(p.xy); let m = vec2i(textureDimensions(tC)) - 1; let uv = p.xy * F.res.zw; let ex = E[0]; var c = textureLoad(tC, i, 0).rgb * ex;
  if (G.k.z > 0.) { let a = sq(textureLoad(tC, max(i - vec2i(1, 0), vec2i(0)), 0).rgb * ex); let b = sq(textureLoad(tC, min(i + vec2i(1, 0), m), 0).rgb * ex); let d = sq(textureLoad(tC, max(i - vec2i(0, 1), vec2i(0)), 0).rgb * ex); let e = sq(textureLoad(tC, min(i + vec2i(0, 1), m), 0).rgb * ex); let s = sq(c); let lo = min(min(a, b), min(d, min(e, s))); let hi2 = max(max(a, b), max(d, max(e, s))); let q = clamp(s + (s - (a + b + d + e) * .25) * G.k.z, lo, hi2); c = q / max(1. - max(q.r, max(q.g, q.b)), .004); }
  c += textureSampleLevel(tB, sam, uv, 0.).rgb * G.k.w; let v = uv - .5; let vr = dot(v * vec2f(1.05, .95), v * vec2f(1.05, .95)); c *= 1. - G.k.y * ss(.08, .62, vr);
  var o = curve(c); let l = lm(o); o = l + (o - l) * G.lift.w; o = pow(max(o, vec3f(0.)), vec3f(G.gain.w)); o = o + G.lift.rgb * (1. - o) * (1. - ss(0., .5, l)); o *= mix(vec3f(1.), G.gain.rgb, ss(.2, .8, l));
  let l2 = lm(o); o = mix(o, vec3f(l2), G.k.x); let edge = ss(.06, .42, vr); o = mix(o, vec3f(l2) * vec3f(.62, .1, .06), edge * G.e.y * .85); o = mix(o, vec3f(l2) * vec3f(.8, .95, 1.12) + .02, edge * G.e.z * .6); o *= 1. - edge * G.e.x * .7;
  o += (hi(i + vec2i(i32(F.opt.w) * 37, i32(F.opt.w) * 17)) - .5) * (.008 + .008 * (1. - l)); return vec4f(clamp(o, vec3f(0.), vec3f(1.)), 1.); }
`;
/** Which ground lies under trees or a roof, softened so doorways and forest edges grade into the open. */
export const VIS = /* wgsl */`
@group(0) @binding(0) var tCover: texture_2d<f32>;
@group(0) @binding(1) var tCan: texture_2d<f32>;
@group(0) @binding(2) var tHeight: texture_2d<f32>;
@group(0) @binding(3) var o: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn vis(@builtin(global_invocation_id) g: vec3u) { let p = vec2i(g.xy) * 2; var n = 0.; var h = 0.; var w = 0.; for (var j = -3; j <= 4; j++) { for (var i = -3; i <= 4; i++) { let q = p + vec2i(i, j); let e = vec2f(f32(i), f32(j)) - .5; let k = exp(-dot(e, e) * .09); let c = textureLoad(tCover, clamp(q, vec2i(0), vec2i(1023)), 0).r; w += k; if (c > -900.) { n += k; h += c * k; } } } textureStore(o, g.xy, vec4f(textureLoad(tCan, vec2i(g.xy), 0).r, n / w, select(-1000., h / max(n, .001), n > .001), textureLoad(tHeight, vec2i(g.xy), 0).r)); }
`;
/** Slope of the ground, smoothed over the 2 m cells so light rolls across it. a: how open to the sky it is; gullies and hollows see less. */
export const TNORM = /* wgsl */`
@group(0) @binding(0) var tHeight: texture_2d<f32>;
@group(0) @binding(1) var o: texture_storage_2d<rgba16float, write>;
fn h(p: vec2f) -> f32 { let q = clamp(p, vec2f(0.), vec2f(511.999)); let i = vec2i(floor(q)); let f = q - floor(q); let a = textureLoad(tHeight, i, 0).r; let b = textureLoad(tHeight, i + vec2i(1, 0), 0).r; let c = textureLoad(tHeight, i + vec2i(0, 1), 0).r; let d = textureLoad(tHeight, i + vec2i(1, 1), 0).r; return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
@compute @workgroup_size(8, 8) fn tnorm(@builtin(global_invocation_id) g: vec3u) { let p = (vec2f(g.xy) + .5) * .5; let e = 1.; let dx = h(p + vec2f(e, 0.)) - h(p - vec2f(e, 0.)); let dy = h(p + vec2f(0., e)) - h(p - vec2f(0., e)); let n = normalize(vec3f(-dx, 4. * e, -dy)); let h0 = h(p); var occ = 0.; for (var k = 0; k < 8; k++) { let a = f32(k) * .7854 + .3; let d = vec2f(cos(a), sin(a)); var top = -1.; for (var j = 0; j < 5; j++) { let r = 1.5 * exp2(f32(j)); top = max(top, (h(p + d * r) - h0) / (r * 2.)); } let base = -dot(n.xz, d) / max(n.y, .2); occ += max(atan(top) - atan(base), 0.); }
  textureStore(o, g.xy, vec4f(n * .5 + .5, clamp(1. - occ / 8. * 1.6, 0., 1.))); }
`;
