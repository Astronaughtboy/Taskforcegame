// Shared by every drawn material: the frame's constants, noise, sun shadows, one lighting model and the fog.
// Units: metres, seconds, linear light. The sun's colour is irradiance divided by pi, so a white wall facing it reads uSunCol.

export const FRAME = /* wgsl */`
struct Frame {
  vp: mat4x4f,
  right: vec4f, up: vec4f, fwd: vec4f,   // camera axes; w: tan of half the width, tan of half the height, near
  eye: vec4f,                             // w: time
  sun: vec4f, sunC: vec4f,                // towards the sun, w: cloud cover; colour, w: how wet the ground is
  sky: vec4f, gnd: vec4f, fog: vec4f,     // w: rain; fade to grey; fog density
  wind: vec4f, go: vec4f,                 // direction x z, metres a second, gust 0 to 1; metres the air has travelled, x z
  snow: vec4f,                            // snow line start and end; grass reach; gust
  res: vec4f, opt: vec4f,                 // drawn size and its inverse; shafts on, detail, exposure, frame number
  flk: vec4f, sel: vec4f, fallR: vec4f, fallS: vec4f, velR: vec4f, bolt: vec4f,
  pl: array<vec4f, 4>, pc: array<vec4f, 4>,
  cm: array<mat4x4f, 3>, cr: vec4f,       // sun shadow matrices; world size of one texel in each, w: texels across
  air: vec4f,                             // how dry and how snowy it is here; how far indoors the eye is; 1 in the world, 0 on the title and the bench
  fine: vec4f,                            // tier 0, 1, 2; contact shadows on; how clear the air is; how hard the daylight is
};
const ZW = 0.9; // the world has the far 90 % of the depth range, the weapon in hand the rest
`;
/** Floats in Frame, by name. Kept beside the struct so the two are edited together. */
export const FO = (() => { const o = {}; let n = 0; const a = (k, c) => { o[k] = n; n += c; }; a('vp', 16); for (const k of ['right', 'up', 'fwd', 'eye', 'sun', 'sunC', 'sky', 'gnd', 'fog', 'wind', 'go', 'snow', 'res', 'opt', 'flk', 'sel', 'fallR', 'fallS', 'velR', 'bolt']) a(k, 4); a('pl', 16); a('pc', 16); a('cm', 48); a('cr', 4); a('air', 4); a('fine', 4); o.size = n; return o; })();

export const NOISE = /* wgsl */`
fn hi(p: vec2i) -> f32 { var h = u32(p.x) * 374761393u + u32(p.y) * 668265263u; h = (h ^ (h >> 13u)) * 1274126177u; return f32(h ^ (h >> 16u)) * 2.3283064e-10; }
fn h21(p: vec2f) -> f32 { return hi(vec2i(floor(p))); }
fn vnoise(p: vec2f) -> f32 { let c = floor(p); var f = p - c; f = f * f * (3. - 2. * f); let i = vec2i(c); return mix(mix(hi(i), hi(i + vec2i(1, 0)), f.x), mix(hi(i + vec2i(0, 1)), hi(i + vec2i(1, 1)), f.x), f.y); }
fn sat(x: f32) -> f32 { return clamp(x, 0., 1.); }
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(.2126, .7152, .0722)); }
fn p5(x: f32) -> f32 { let q = x * x; return q * q * x; }
fn mirror(v: vec3f, n: vec3f) -> vec3f { return v - 2. * dot(v, n) * n; }
// A step that also accepts its edges the wrong way round, which WGSL leaves undefined.
fn ss(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
`;

/** Group 0 of everything drawn into the scene. The depth-only passes bind the subset they need under the same numbers. */
export const BIND = /* wgsl */`
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var samR: sampler;
@group(0) @binding(2) var samC: sampler;
@group(0) @binding(3) var samS: sampler_comparison;
@group(0) @binding(4) var tShadow: texture_depth_2d_array;
@group(0) @binding(5) var tAlb: texture_2d_array<f32>;
@group(0) @binding(6) var tNrm: texture_2d_array<f32>;
@group(0) @binding(7) var tFol: texture_2d<f32>;
@group(0) @binding(8) var tFolN: texture_2d<f32>;
@group(0) @binding(9) var tHeight: texture_2d<f32>;
@group(0) @binding(10) var tCtrl: texture_2d<f32>;
@group(0) @binding(11) var tCover: texture_2d<f32>;
@group(0) @binding(12) var tHoles: texture_2d<f32>;
@group(0) @binding(13) var tNoise: texture_2d<f32>;
@group(0) @binding(14) var tSky: texture_2d<f32>;
struct Inst { a: vec4f, b: vec4f, c: vec4f, info: vec4f, tint: vec4f };
@group(0) @binding(15) var<storage, read> inst: array<Inst>;
@group(0) @binding(16) var<storage, read> bones: array<vec4f>;
@group(0) @binding(17) var tVis: texture_2d<f32>;
@group(0) @binding(18) var tTerrN: texture_2d<f32>;
struct View { vp: mat4x4f, eye: vec4f };
@group(1) @binding(0) var<uniform> V: View;
`;

export const GROUND = /* wgsl */`
fn hAt(i: vec2i) -> f32 { return textureLoad(tHeight, clamp(i, vec2i(0), vec2i(512)), 0).r; }
fn groundH(w: vec2f) -> f32 { let p = (w + 512.) * .5; let i = vec2i(clamp(floor(p), vec2f(0.), vec2f(511.))); let f = clamp(p - vec2f(i), vec2f(0.), vec2f(1.));
  let a = hAt(i); let b = hAt(i + vec2i(1, 0)); let c = hAt(i + vec2i(0, 1)); let d = hAt(i + vec2i(1, 1));
  return select(d + (c - d) * (1. - f.x) + (b - d) * (1. - f.y), a + (b - a) * f.x + (c - a) * f.y, f.x + f.y <= 1.); }
`;

export const LIGHT = /* wgsl */`
fn tn(p: vec2f) -> vec4f { return textureSampleLevel(tNoise, samR, p * .00390625, 0.); }
// 5 x 5 tent from nine filtered taps: smooth without noise, so edges hold still while the camera turns.
fn pcf(l: i32, uv: vec2f, z: f32) -> f32 {
  let S = F.cr.w; let p = uv * S; let b = floor(p + .5); let s = p + .5 - b; let o = (b - .5) / S; let q = 1. / S;
  let uw = vec3f(4. - 3. * s.x, 7., 1. + 3. * s.x); let vw = vec3f(4. - 3. * s.y, 7., 1. + 3. * s.y);
  let u = vec3f((3. - 2. * s.x) / uw.x - 2., (3. + s.x) / uw.y, s.x / uw.z + 2.) * q; let v = vec3f((3. - 2. * s.y) / vw.x - 2., (3. + s.y) / vw.y, s.y / vw.z + 2.) * q;
  var r = 0.; for (var j = 0; j < 3; j++) { for (var i = 0; i < 3; i++) { r += uw[i] * vw[j] * textureSampleCompareLevel(tShadow, samS, o + vec2f(u[i], v[j]), l, z); } }
  return r / 144.; }
fn cascade(i: i32, wp: vec3f, n: vec3f) -> vec4f { let sl = max(dot(n, F.sun.xyz), 0.); let p = F.cm[i] * vec4f(wp + n * F.cr[i] * (.8 + 2.4 * sqrt(1. - sl * sl)), 1.); let e = abs(p.xy - .5); return vec4f(p.xyz, max(e.x, e.y)); }
/** How much of the sun reaches a point: 1 all of it. */
fn sunVis(wp: vec3f, n: vec3f) -> f32 {
  for (var i = 0; i < 3; i++) { let c = cascade(i, wp, n); if (c.w > .485 || c.z >= 1. || c.z <= 0.) { continue; }
    let v = pcf(i, c.xy, c.z - .0003); let k = ss(.40, .48, c.w); if (k <= 0.) { return v; }
    if (i == 2) { return mix(v, 1., k); } let d = cascade(i + 1, wp, n); if (d.w > .485) { return v; } return mix(v, pcf(i + 1, d.xy, d.z - .0004), k); }
  return 1.; }
/** Shade of drifting clouds on the ground. */
fn cloudShade(wp: vec3f) -> f32 { let c = F.sun.w; let k = sat(4.2 * c * (1.02 - c) + .16); let p = (wp.xz - F.sun.xz / max(F.sun.y, .2) * wp.y - F.go.xy * 1.6); let n = tn(p * .55).x * .6 + tn(p * 1.7 + 31.).y * .4; return 1. - k * .72 * ss(.5, .72, n); }
/** x: share of the sky that lights this point, y: share of roof overhead. Under trees and roofs it falls. */
fn around(wp: vec3f) -> vec2f { let v = textureSampleLevel(tVis, samC, wp.xz / 1024. + .5, 0.); let r = v.g * ss(v.b + .5, v.b - .5, wp.y); let t = v.r * ss(11., 4., wp.y - v.a); return vec2f((1. - .52 * t) * mix(1., .3, ss(.25, .95, r)), r); }
fn skyUV(d: vec3f) -> vec2f { return vec2f(atan2(d.z, d.x) * .15915494 + .5, clamp(1. - sqrt(max(d.y, 0.)), .002, .998)); }
/** The workbench: soft boxes in a dark room. A long one overhead, one behind the viewer's left shoulder, a cool one low on the right, a thin one behind. */
fn studio(r: vec3f, rough: f32) -> vec3f { let w = .05 + rough * .62; let k = 1. / (1. + rough * 1.6);
  let top = ss(.62 - w, .62 + w, r.y) * ss(.95 + w, .5 - w * .4, abs(r.z - .1)); let key = ss(.28 + w, .28 - w * .5, abs(r.x - .55)) * ss(.3 + w, .3 - w * .5, abs(r.y - .32)) * ss(.1, -.35, r.z);
  let cool = ss(.22 + w, .22 - w * .5, abs(r.x + .72)) * ss(.36 + w, .36 - w * .5, abs(r.y - .05)); let rim = ss(.16 + w, .16 - w * .5, abs(r.y - .3)) * ss(.3, .9, r.z);
  return (vec3f(3.9, 3.7, 3.4) * top + vec3f(1.35, 1.2, 1.) * key + vec3f(.6, .8, 1.05) * cool + vec3f(1.9, 2., 2.1) * rim) * k + mix(vec3f(.03, .031, .033), vec3f(.13, .135, .14), sat(r.y * .5 + .5)); }
fn envAt(r: vec3f, rough: f32) -> vec3f { if (F.go.z > .5) { return studio(r, rough); } let s = textureSampleLevel(tSky, samR, skyUV(vec3f(r.x, max(r.y, .012), r.z)), rough * 6.5).rgb; let w = .05 + rough * .3; return mix(F.gnd.rgb + F.sunC.rgb * .05, s, ss(-.08 - w * .5, .02 + w * .4, r.y)); }
/** What a gun in hand mirrors outdoors: sky broken up by a ragged line of trees and roofs, so its metal has form. */
fn envHeld(r: vec3f, rough: f32) -> vec3f { let s = envAt(r, rough); if (F.go.z > .5) { return s; } let a = atan2(r.z, r.x + 1e-5); let w = .03 + rough * .35; let line = .1 + .22 * tn(vec2f(a * 5.1, 3.)).x + .1 * tn(vec2f(a * 17., 9.)).y; let open = ss(line - w, line + w, r.y); let low = (F.gnd.rgb + F.sunC.rgb * .04) * (.7 + .6 * tn(vec2f(a * 9., r.y * 14.)).z); let hi = s * (1. + .9 * ss(.35, .95, r.y) * (1. - rough * .7)); return mix(low * .75, hi, open); }

/** leaf: 1 for foliage and grass; their depth also dims the sun, and light through them is warmer. fill: extra sky light, so people read in shade. held: 1 for what is in hand. */
struct Mat { alb: vec3f, n: vec3f, g: vec3f, rough: f32, metal: f32, ao: f32, f0: f32, tr: f32, leaf: f32, fill: f32, held: f32 };
/** Lit colour, and in w how much of it came from the sky rather than the sun: contact shade is applied to that share later. */
fn shade(m: Mat, wp: vec3f) -> vec4f {
  let E = F.eye.xyz - wp; let dist = length(E); let v = E / max(dist, 1e-4); let nv = clamp(dot(m.n, v), .03, 1.); let L = F.sun.xyz;
  let bench = F.go.z > .5; let ar = select(around(wp), vec2f(1., 0.), bench); let sv = select(mix(sunVis(wp, m.g), .62, ss(.6, .95, F.sun.w) * .85) * cloudShade(wp), 1., bench); let nl = max(dot(m.n, L), 0.) * ss(-.04, .14, dot(m.g, L));
  let f0 = mix(vec3f(m.f0), m.alb, m.metal); let dif = m.alb * (1. - m.metal); let a = max(m.rough * m.rough, .012); let a2 = a * a; let k = a * .5;
  let h = normalize(v + L); let nh = sat(dot(m.n, h)); let vh = sat(dot(v, h)); let q = nh * nh * (a2 - 1.) + 1.;
  // Rough, porous stuff (soil, grass, leaves) hides its own sheen; a bright edge belongs to smooth things.
  let sheen = select(max(sat(m.f0 * 50.), m.metal) * mix(1., .5, ss(.55, 1., m.rough) * (1. - m.metal)) * mix(1., .45, m.leaf), 1., bench);
  let fr = f0 + (max(vec3f(select(1. - m.rough * .6, 1., bench)), f0) - f0) * p5(1. - vh) * sheen; let sp = min(a2 / (q * q) * .25 / ((nl * (1. - k) + k) * (nv * (1. - k) + k)), 60.);
  var sunL = (dif * (1. - fr) + fr * sp * mix(1., .5, m.leaf)) * nl;
  if (m.tr > 0.) { let back = p5(sat(-dot(v, L))); sunL += m.alb * mix(vec3f(1.), vec3f(1.3, 1.12, .6), m.leaf) * m.tr * sat(.45 - dot(m.n, L) * .7) * (mix(.42, .36, m.leaf) + mix(1.5, 2., m.leaf) * back); }
  var dir = F.sunC.rgb * sv * sunL * mix(1., mix(.55, 1.08, sat(m.ao)), m.leaf);
  let up = m.n.y * .5 + .5; let hemi = mix(F.gnd.rgb + F.sunC.rgb * .035, F.sky.rgb, up) * mix(.86, 1.06, sv) * (1. - .04 * F.fine.w) * (1. + m.fill * F.air.w);
  let r = mirror(-v, m.n); let c0 = vec4f(-1., -.0275, -.572, .022); let c1 = vec4f(1., .0425, 1.04, -.04); let rr = m.rough * c0 + c1; let a004 = min(rr.x * rr.x, exp2(-9.28 * nv)) * rr.x + rr.y; let ab = vec2f(-1.04, 1.04) * a004 + rr.zw;
  let ho = sat(1. + 1.4 * dot(r, m.g)); let so = sat(m.ao * 1.15) * ho * ho;
  var env: vec3f; if (m.held > .5) { env = envHeld(r, m.rough); } else { env = envAt(r, m.rough); }
  let amb = (dif * hemi + env * (f0 * ab.x * mix(1., .6, m.leaf) + ab.y * sheen) * so * (1. - .55 * ar.y)) * mix(ar.x, 1., m.fill * F.air.w) * m.ao;
  // A light under a roof does not reach the open, nor the other way round. pc.w: how much of the light is under one.
  for (var i = 0; i < 4; i++) { let p = F.pl[i]; if (p.w <= 0.) { continue; } let d = p.xyz - wp; let q2 = dot(d, d); var at = max(1. - q2 / (p.w * p.w), 0.); if (at <= 0.) { continue; } let un = select(0., 1., wp.y < textureLoad(tCover, vec2i(clamp(floor(wp.xz + m.g.xz * .9 + 512.), vec2f(0.), vec2f(1023.))), 0).r); at *= sqrt(max(mix(1. - F.pc[i].w, F.pc[i].w, un), .08)); let l = d * inverseSqrt(q2 + .001);
    let hh = normalize(v + l); let qq = sat(dot(m.n, hh)); let g2 = qq * qq * (a2 - 1.) + 1.; dir += F.pc[i].rgb * at * at * (dif * (max(dot(m.n, l), 0.) * .8 + .2) + f0 * min(a2 / (g2 * g2) * .2, 8.) * max(dot(m.n, l), 0.)); }
  let c = dir + amb; return vec4f(c, sat(lum(amb) / max(lum(c), 1e-5))); }

fn horizon(d: vec3f) -> vec3f { let s = max(dot(d, F.sun.xyz), 0.); return F.fog.rgb + F.sunC.rgb * (pow(s, 6.) * .1 + pow(s, 40.) * .12); }
fn fogK(wp: vec3f) -> f32 { let l = distance(wp, F.eye.xyz); let k = l * F.fog.w; return sat(1. - exp(-k * sqrt(k) * mix(1.35, .75, sat((wp.y - 4.) / 60.)) * mix(1., .7, F.fine.z))); }
/** Clear air scatters blue first: thin haze is cooler and dimmer than the horizon it ends in. */
fn haze(d: vec3f, k: f32) -> vec3f { let thin = mix(vec3f(.62, .78, 1.05), vec3f(.92, .88, .9), F.air.x * .8); return horizon(d) * mix(vec3f(1.), thin, F.fine.z * (1. - ss(.3, .95, k))); }
fn fogged(c: vec4f, wp: vec3f) -> vec4f { let k = fogK(wp) * step(F.go.z, .5); let d = normalize(wp - F.eye.xyz); return vec4f(mix(c.rgb, haze(d, k), k), 2. + c.a * (1. - k)); }

fn wetAt(wp: vec3f, n: vec3f) -> f32 { if (F.sunC.w < .01) { return 0.; } let q = wp.xz + n.xz * .6 + (tn(wp.xz * 1.7).x - .5) * .5; return select(F.sunC.w, 0., wp.y < textureLoad(tCover, vec2i(clamp(floor(q + 512.), vec2f(0.), vec2f(1023.))), 0).r); }
fn ripple(p: vec2f) -> vec2f { var o = vec2f(0.); for (var i = 0; i < 2; i++) { let q = p * (2.6 + f32(i) * 1.3) + f32(i) * 5.3; let g = floor(q); let h = h21(g); let t = fract(F.eye.w * 1.35 + h * 7.); let e = fract(q) - .5 - (vec2f(h21(g + 3.), h21(g + 7.)) - .5) * .5; let r = length(e); let k = r - t * .42; o += e / max(r, .01) * sin(k * 46.) * ss(.09, 0., abs(k)) * (1. - t); } return o; }
/** Relief from a height that is not in a texture. Fades out where a pixel covers more of it than it can show. */
fn slope(n: vec3f, wp: vec3f, hx: f32, hy: f32, k: f32) -> vec3f { let dx = dpdx(wp); let dy = -dpdy(wp); let r1 = cross(dy, n); let r2 = cross(n, dx); let det = dot(dx, r1); let q = sqrt(max(dot(dx, dx), dot(dy, dy))); let fade = ss(.022, .003, q) / (1. + distance(wp, F.eye.xyz) * .08); let g = sign(det) * (hx * r1 - hy * r2) * k * fade; let m = abs(det) * n - g * min(1., 1.1 * abs(det) / max(length(g), 1e-24)); let l = dot(m, m); return select(n, m * inverseSqrt(l), l > 1e-24); }
fn bump(n: vec3f, wp: vec3f, h: f32, k: f32) -> vec3f { let dx = dpdx(wp); let dy = -dpdy(wp); let hx = dpdx(h); let hy = -dpdy(h); let r1 = cross(dy, n); let r2 = cross(n, dx); let det = dot(dx, r1); let g = sign(det) * (hx * r1 + hy * r2); let q = sqrt(max(dot(dx, dx), dot(dy, dy))); let fade = ss(.022, .003, q) / (1. + distance(wp, F.eye.xyz) * .08); let m = abs(det) * n - g * k * fade; let l = dot(m, m); return select(n, m * inverseSqrt(l), l > 1e-24); }
fn snowLine(wp: vec3f) -> f32 { return ss(F.snow.x, F.snow.y, wp.z + (tn(wp.xz * .05).x - .5) * 60.); }
`;
export const HEAD = 'diagnostic(off, derivative_uniformity);\n';
export const SCENE = HEAD + FRAME + BIND + NOISE + GROUND + LIGHT;
