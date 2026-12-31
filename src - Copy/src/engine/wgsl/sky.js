// The sky: clouds marched into a panorama a thirty-second at a time, a small lit copy of it for
// reflections and haze, the picture behind everything, and everything loose in the air.
import { FRAME, NOISE, SCENE } from './lib.js';

const AIR = /* wgsl */`
fn horiz(d: vec3f) -> vec3f { let s = max(dot(d, F.sun.xyz), 0.); return F.fog.rgb + F.sunC.rgb * (pow(s, 6.) * .1 + pow(s, 40.) * .12); }
/** Air with nothing in it. The horizon is exactly the colour of the haze, so far ground runs into it. */
fn clearSky(d: vec3f) -> vec3f { let h = max(d.y, 0.); let c = F.sun.w; let sl = dot(F.sky.rgb, vec3f(.3, .6, .1)); let zen = sl * mix(vec3f(.15, .35, .82), vec3f(.62, .66, .72), c); let b = mix(vec3f(.66, .86, 1.16), vec3f(.95), c) * sl; let k = 1. - exp(-h * 3.6); let s = max(dot(d, F.sun.xyz), 0.); let glow = F.sunC.rgb * (pow(s, 8.) * .05 + pow(s, 48.) * .08) * ss(0., .12, h);
  return mix(mix(horiz(vec3f(d.x, h, d.z)), b, ss(0., .14, h) * .8 * (1. - c * .6)), zen, k * .9) + glow; }
fn panoDir(uv: vec2f) -> vec3f { let a = (uv.x - .5) * 6.2831853; let y = (1. - uv.y) * (1. - uv.y); let r = sqrt(max(1. - y * y, 0.)); return vec3f(cos(a) * r, y, sin(a) * r); }
`;
export const CLOUDS = FRAME + NOISE + AIR + /* wgsl */`
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var samR: sampler;
@group(0) @binding(2) var tCube: texture_3d<f32>;
@group(0) @binding(3) var oC: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var<uniform> T: vec4u; // which texel of each 8 x 4 tile, steps, light steps
const LO = 1400.; const HI = 2900.;
fn white(c: vec3f) -> vec3f { return mix(c, vec3f(dot(c, vec3f(.2126, .7152, .0722))), .6); }
fn nz(p: vec3f) -> vec4f { return textureSampleLevel(tCube, samR, p, 0.); }
fn dens(p: vec3f, h: f32, fine: i32) -> f32 { let c = F.sun.w; let q = p - vec3f(F.go.x, 0., F.go.y) * 3.2 + vec3f(F.wind.x, 0., F.wind.y) * h * 320.;
  // Heaps gather in loose groups, with open sky between.
  let w = nz(vec3f(q.xz / 26000., .37)).w; let cov = clamp(.2 + c * .86 + (w - .53) * 1.5 * (1. - c * .6) - F.air.x * .03 * (1. - c), 0., 1.); if (cov <= .01) { return 0.; }
  let b = nz(q / vec3f(7000., 5000., 7000.)); let s = b.x * .5 + b.y * .5;
  // Flat underneath, rounded on top; under overcast the underside sags and lifts.
  let base = mix(.08, .05 + .25 * b.w, c); let sh = ss(base - .08, base + .04, h) * ss(1., mix(.3, .6, c), h);
  var d = clamp((s * sh - (1. - cov) * .8) / max(cov, .12), 0., 1.) * ss(.04, .14, cov); if (d <= 0.) { return 0.; }
  if (fine > 0) { let e = nz(q / 1700. + b.xyz * .1); var er = (1. - e.z) * .45 + (1. - e.y) * .4; if (fine > 1) { let e2 = nz(q / 520.); er += (1. - e2.z) * .15; } else { er += .078; } er = sat((er - .36) / .3); d = clamp((d - er * mix(.45, .4, c) * (1. - d * .6)) * 2., 0., 1.); }
  return d; }
fn hg(c: f32, g: f32) -> f32 { let g2 = g * g; return (1. - g2) / pow(max(1. + g2 - 2. * g * c, 1e-3), 1.5); }
@compute @workgroup_size(8, 8) fn clouds(@builtin(global_invocation_id) g: vec3u) { let z = textureDimensions(oC); let px = g.xy * vec2u(8u, 8u) + T.xy; if (px.x >= z.x || px.y >= z.y) { return; } let d = panoDir((vec2f(px) + .5) / vec2f(z)); if (d.y < .012) { textureStore(oC, px, vec4f(0., 0., 0., 1.)); return; }
  let c = F.sun.w; let t0 = LO / (d.y + .035); let t1 = min(HI / (d.y + .035), t0 + 10000.); let n = i32(T.z); let dt = (t1 - t0) / f32(n); let jit = f32(px.x & 1u) * .5 + f32((px.x ^ px.y) & 1u) * .25 + .125; var t = t0 + dt * jit; var tr = 1.; var col = vec3f(0.); let L = F.sun.xyz; let mu = dot(d, L);
  let ph0 = mix(hg(mu, .65), hg(mu, -.2), .55); let ph1 = mix(hg(mu, .3), hg(mu, -.1), .5); let sun = white(F.sunC.rgb) / max(1. - .95 * c, .05) * mix(1.1, .3, c); let skyA = mix(F.sky.rgb, vec3f(lum(F.sky.rgb)), .3); var dist = 0.; var wt = 0.;
  let fine = select(1, 2, T.z > 40u); let ov = ss(.4, .9, c);
  for (var i = 0; i < n; i++) { let p = d * t; let h = (p.y + .035 * t - LO) / (HI - LO); let a = dens(p, h, fine);
    if (a > .002) { let ext = a * mix(.022, .016, c); var od = 0.; var s = 60.; var q = p; for (var j = 0; j < i32(T.w); j++) { q += L * s; let hh = (q.y + .035 * t - LO) / (HI - LO); if (hh > 1.) { break; } od += dens(q, hh, 0) * s * .026; s *= 2.; }
      // Light bounces about inside: each further bounce reaches deeper and spreads wider.
      let li = exp(-od) * ph0 + exp(-od * .4) * ph1 * .4 + exp(-od * .15) * .1; let pw = mix(.6, 1., sat(a * 1.2 + od * .4));
      var amb = mix(skyA * .4 + F.gnd.rgb * .5, skyA * 1.05, sat(h * 1.6));
      // Under overcast the thicker parts of the deck are darker from below.
      if (ov > 0.) { let o2 = p.xz - F.go.xy * 3.2; let th = nz(vec3f(o2 / 11000., .6)); let t2 = nz(vec3f(o2 / 3500., .2)); amb *= mix(1., mix(1.05, .38, sat((th.y * .45 + th.w * .3 + t2.y * .25 - .4) / .2)), ov); }
      let sc = sun * li * pw * .55 + amb; let st = exp(-ext * dt); col += tr * (1. - st) * sc; dist += t * tr * (1. - st); wt += tr * (1. - st); tr *= st; if (tr < .03) { break; } } t += dt; }
  // Far cloud sinks into the haze.
  let far = select(0., 1. - exp(-pow(dist / max(wt, 1e-4) / 18000., 1.5) * (1. + F.fog.w * 130.)), wt > 0.); let hz = max(far, ss(.08, .012, d.y)); col = mix(col, horiz(d) * (1. - tr), hz);
  let cw = normalize(F.wind.xy + vec2f(1e-4, 0.)); let cp = d.xz / (d.y + .16); let cq = vec2f(dot(cp, cw), dot(cp, vec2f(-cw.y, cw.x))) - F.go.xy * .00002; let c1 = textureSampleLevel(tCube, samR, vec3f(cq * vec2f(.11, .17), .7), 0.); let c2 = textureSampleLevel(tCube, samR, vec3f(cq * vec2f(.3, 1.15) + (c1.xy - .5) * .5, .2), 0.); let c3 = textureSampleLevel(tCube, samR, vec3f(cq * vec2f(.9, 4.1) + (c2.xy - .5) * .42, .45), 0.); let cr = ss(.4, .8, c1.w * .62 + c1.x * .38) * ss(.3, .85, c2.x * .6 + c3.x * .4) * .3 * (1. - F.sun.w) * ss(.04, .3, d.y); col += tr * cr * (sun * .32 + F.sky.rgb * .5) * .8; tr *= 1. - cr; textureStore(oC, px, vec4f(col, tr)); }
`;
export const ENVMAP = FRAME + NOISE + AIR + /* wgsl */`
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var samR: sampler;
@group(0) @binding(2) var tCloud: texture_2d<f32>;
@group(0) @binding(3) var oE: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn env(@builtin(global_invocation_id) g: vec3u) { let z = textureDimensions(oE); let uv = (vec2f(g.xy) + .5) / vec2f(z); let d = panoDir(uv); let c = textureSampleLevel(tCloud, samR, uv, 0.); let s = max(dot(d, F.sun.xyz), 0.); textureStore(oE, g.xy, vec4f(clearSky(d) * c.a + c.rgb + F.sunC.rgb * pow(s, 60.) * .5 * c.a, 1.)); }
`;
const SKYF = /* wgsl */`
struct SO { @builtin(position) pos: vec4f, @location(0) q: vec2f };
@vertex fn skyV(@builtin(vertex_index) v: u32) -> SO { let q = vec2f(f32((v << 1u) & 2u), f32(v & 2u)) * 2. - 1.; return SO(vec4f(q, 0., 1.), q); }
@group(2) @binding(0) var tCloud: texture_2d<f32>;
@fragment fn skyF(i: SO) -> @location(0) vec4f { let d = normalize(F.fwd.xyz + F.right.xyz * i.q.x * F.right.w + F.up.xyz * i.q.y * F.up.w); var c = clearSky(d); let uv = skyUV(d); let s = max(dot(d, F.sun.xyz), 0.);
  let disc = F.sunC.rgb * (ss(.99994, .999965, s) * 60. + pow(s, 900.) * 1.6); c += F.sunC.rgb * pow(s, 22.) * .1; if (d.y > .008) { let tx = .4 / vec2f(textureDimensions(tCloud)); var k = (textureSampleLevel(tCloud, samR, uv + tx, 0.) + textureSampleLevel(tCloud, samR, uv - tx, 0.) + textureSampleLevel(tCloud, samR, uv + vec2f(tx.x, -tx.y), 0.) + textureSampleLevel(tCloud, samR, uv + vec2f(-tx.x, tx.y), 0.)) * .25; let q = d.xz / (d.y + .08) * 34.; let e = (tn(q - F.go.xy * .01).x * .6 + tn(q * 2.7).y * .4 - .5) * k.a * (1. - k.a) * 1.5; let a = clamp(k.a + e, 0., 1.); let sc = select(1., (1. - a) / max(1. - k.a, .02), k.a < .98); c = c * a + k.rgb * min(sc, 1.6) + disc * a * a * a; c = mix(c, horiz(d), 1. - exp(-pow(F.fog.w / .0031, 1.5) * mix(.032, .018, F.fine.z) / (d.y + .03))); } else { c += disc; }
  if (F.bolt.w > .001) { let f = dot(d.xz, F.bolt.xy); if (f > .05) { let X = dot(d.xz, vec2f(-F.bolt.y, F.bolt.x)) / f; let Y = d.y / f; let e = (vnoise(vec2f(Y * 9., F.bolt.z)) - .5) * .2 + (vnoise(vec2f(Y * 43., F.bolt.z + 3.)) - .5) * .045; let e2 = e + (.42 - Y) * .35 * step(Y, .42) + (vnoise(vec2f(Y * 31., F.bolt.z + 9.)) - .5) * .05; let w = min(abs(X - e), abs(X - e2) + .0012); c += vec3f(.78, .87, 1.) * F.bolt.w * ss(.62, .5, Y) * (ss(.0042, .0008, w) * 14. + .012 / (w + .02)); } }
  return vec4f(c, 0.); }
`;
export const SKY = SCENE + AIR + SKYF;

// ---------------------------------------------------------------- drawn over the finished surfaces, each testing depth for itself
const OVER = (ms) => SCENE + /* wgsl */`
@group(2) @binding(0) var tDepth: texture_depth_multisampled_2d;
@group(2) @binding(1) var tAtlas: texture_2d<f32>;
fn viewZ(p: vec4f) -> f32 { let d = textureLoad(tDepth, vec2i(p.xy), 0); return select(F.fwd.w * ZW / max(d, 1e-7), .01 * (1. - ZW) / max(d - ZW, 1e-7), d > ZW); }
fn eyeZ(w: vec3f) -> f32 { return dot(w - F.eye.xyz, F.fwd.xyz); }
fn cut(v: vec2f, n: vec2f) -> vec2f { return v * n; }
`.replace('texture_depth_multisampled_2d', ms ? 'texture_depth_multisampled_2d' : 'texture_depth_2d');
const PART = /* wgsl */`
struct QO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) q: vec2f, @location(2) @interpolate(flat) c: vec4f, @location(3) w: vec3f, @location(4) @interpolate(flat) e: vec3f, @location(5) @interpolate(flat) sv: f32, @location(6) @interpolate(flat) pl: vec3f };
@vertex fn partV(@builtin(vertex_index) vi: u32, @location(0) P: vec4f, @location(1) C: vec4f, @location(2) X: vec4f) -> QO { let k = vec2f(select(-.5, .5, vi == 1u || vi == 2u || vi == 4u), select(-.5, .5, vi == 2u || vi == 4u || vi == 5u)); let c = cos(X.x); let s = sin(X.x); let h = k * vec2f(select(1., .45, X.z < -.5), 1.); let q = vec2f(c * h.x - s * h.y, s * h.x + c * h.y) * P.w; let w = P.xyz + F.right.xyz * q.x + F.up.xyz * q.y; let sv = sunVis(P.xyz + F.sun.xyz * .3, F.sun.xyz) * cloudShade(P.xyz); var pl = vec3f(0.); for (var i = 0; i < 4; i++) { let p = F.pl[i]; if (p.w > 0.) { let d = p.xyz - P.xyz; let a = max(1. - dot(d, d) / (p.w * p.w), 0.); pl += F.pc[i].rgb * a * a * .5; } } return QO(V.vp * vec4f(w, 1.), vec2f((k.x + .5 + X.y) * .25, k.y + .5), q / max(P.w, 1e-3) * 2., C, w, vec3f(X.z, P.w, X.x * 2.6), sv, pl); }
@fragment fn partF(i: QO) -> @location(0) vec4f { let z = eyeZ(i.w); let sz = viewZ(i.pos); let soft = clamp((sz - z) / max(i.e.y * .35, .012), 0., 1.) * select(ss(.3, 1.5, z), ss(.1, .2, z), i.e.x < -.5); var a = textureSampleLevel(tAtlas, samC, i.uv, 0.).a; let puff = i.uv.x < .25; let nz = tn(i.q * 1.9 + i.e.z).x * .5 + tn(i.q * 4.3 - i.e.z * 1.4).y * .32 + tn(i.q * 9.7 + i.e.z).z * .18;
  if (puff && i.e.x > .5) { let k = sat(a * 1.9 - nz * 1.15) * soft; let h = sat(k * 1.3) * sat(i.c.a * 1.6); let al = sat(k * 1.6) * sat(i.c.a * 2.4); if (al < .003) { discard; } return vec4f(mix(vec3f(.35, .03, .004), mix(vec3f(3.2, .75, .09), vec3f(11., 6.4, 2.4), h), sat(h * 2.2)) * al, al * .9); }
  if (puff) { a = a * mix(.35, 1.5, ss(.28, .7, nz + a * .22)); } a = sat(a) * i.c.a * soft; if (a < .003) { discard; }
  if (i.e.x > .5) { let c = i.c.rgb * i.c.rgb * 11.; return vec4f(c * a, a * .12); } let v = normalize(i.w - F.eye.xyz); let r2 = dot(i.q, i.q); let n = normalize(F.right.xyz * i.q.x + F.up.xyz * i.q.y - F.fwd.xyz * sqrt(max(1.2 - r2, .1))); let nl = dot(n, F.sun.xyz); let fw = pow(sat(dot(v, F.sun.xyz)), 6.); let alb = i.c.rgb * i.c.rgb * .82 + i.c.rgb * .1; let lit = F.sunC.rgb * i.sv * (sat(nl * .6 + .4) * .75 + fw * .9 * (1. - a)) + mix(F.gnd.rgb, F.sky.rgb, n.y * .5 + .5) * around(i.w).x + i.pl; let c = fogged(vec4f(alb * lit, 0.), i.w).rgb; return vec4f(c * a, a); }
`;
const TRAC = /* wgsl */`
struct RO { @builtin(position) pos: vec4f, @location(0) k: f32, @location(1) s: f32, @location(2) w: vec3f, @location(3) @interpolate(flat) c: f32 };
@vertex fn tracV(@builtin(vertex_index) vi: u32, @location(0) A: vec3f, @location(1) B: vec4f) -> RO { let sd = select(-1., 1., vi == 1u || vi == 2u || vi == 4u); let e = select(0., 1., vi == 2u || vi == 4u || vi == 5u); let w = mix(A, B.xyz, e); let v = normalize(w - F.eye.xyz); let ax = normalize(B.xyz - A + vec3f(1e-5)); let r = normalize(cross(ax, v) + vec3f(0., 1e-5, 0.)); let c = floor(B.w * .5); let ds = distance(w, F.eye.xyz); let wd = select(max(.009, ds * .001), max(.03, ds * .003), c > .5); let up = cross(r, v); let q = w + r * sd * wd + up * select(-1., 1., dot(up, ax) > 0.) * (e * 2. - 1.) * wd * select(0., 2., c > .5); return RO(V.vp * vec4f(q, 1.), (B.w - c * 2.) * e, sd, q, c); }
@fragment fn tracF(i: RO) -> @location(0) vec4f { if (viewZ(i.pos) < eyeZ(i.w)) { discard; } let c = 1. - abs(i.s); let a = i.k * c; if (i.c > .5) { let q = select(select(vec3f(1., .5, .08), vec3f(.14, 1., .16), i.c < 2.5), vec3f(1., .13, .04), i.c < 1.5); let g = min(1., a * 1.5); return vec4f((q * g * 5. + vec3f(1., .92, .8) * a * a * c * c * c * c * 5.) * (1. - fogK(i.w)), g); } return vec4f((vec3f(1., .42, .1) * a + vec3f(1., .85, .6) * a * c * c * c * 2.) * 9. * (1. - fogK(i.w)), 0.); }
`;
const FALL = /* wgsl */`
struct FO { @builtin(position) pos: vec4f, @location(0) f: vec4f, @location(1) w: vec3f };
fn roof(p: vec2f) -> f32 { return textureLoad(tCover, vec2i(clamp(floor(p + 512.), vec2f(0.), vec2f(1023.))), 0).r; }
fn wrap(x: vec3f, m: vec3f) -> vec3f { return x - m * floor(x / m); }
@vertex fn fallV(@builtin(vertex_index) vi: u32, @location(0) P: vec4f) -> FO { let q = vec2f(select(-1., 1., vi == 1u || vi == 2u || vi == 4u), select(-1., 1., vi == 2u || vi == 4u || vi == 5u)); let no = FO(vec4f(2., 2., 2., 1.), vec4f(0.), vec3f(0.)); let mixK = F.velR.w; let fl = P.w < mixK; let k = .82 + .36 * fract(P.w * 91.7); var a = 0.; let b = select(vec3f(11., 7., 11.), vec3f(9., 5.5, 9.), fl); var p: vec3f; var w: vec3f; var o = vec4f(0.); let R = F.right.xyz; let U = F.up.xyz; let rain = F.sky.w;
  if (!fl && fract(P.w * 37.3) < .3) { var t = F.eye.w * 2.4 + P.y * 9.; let n = floor(t); t -= n; let g = (fract(P.xz + vec2f(n * .317, n * .571)) - .5) * 18.; p = vec3f(F.eye.x + g.x, 0., F.eye.z + g.y); p.y = groundH(p.xz) + .02; let c = textureSampleLevel(tCtrl, samC, p.xz / 1024. + .5, 0.); a = rain * (1. - t) * .25 * (1. - c.g) * (1. - c.r * .5) * ss(9., 6., length(g)); let s = q * (.014 + .06 * t); w = p + vec3f(s.x, 0., s.y); o = vec4f(q, a, 2.); }
  else { p = wrap(P.xyz * 2. * b + select(F.fallR.xyz, F.fallS.xyz, fl) * k - F.eye.xyz + b, 2. * b) - b + F.eye.xyz; if (fl) { p += vec3f(sin(F.eye.w * .8 + P.y * 40.), 0., sin(F.eye.w * .8 + P.x * 40.)) * .3; } let c = textureSampleLevel(tCtrl, samC, p.xz / 1024. + .5, 0.); let z = eyeZ(p);
    if (fl) { a = F.flk.a * ss(.25, .6, dot(c.rg, F.sel.xy)) * ss(9., 5., z) * ss(.5, 1.6, z); let s = q * max(.0085 * k, z * .0015); w = p + R * s.x + U * s.y; o = vec4f(q, a * .95, 0.); }
    else { a = rain * (1. - ss(.3, .6, c.g)) * (1. - c.r * .55) * ss(11., 5.5, z) * ss(.5, 1.7, z); let e = p - F.velR.xyz * .05 * k; let v = normalize(p - F.eye.xyz); let sd = normalize(cross(F.velR.xyz, v)); w = mix(p, e, q.y * .5 + .5) + sd * q.x * max(.0026, z * .0009); o = vec4f(q, a * .5, 1.); } }
  if (p.y < roof(p.xz) || a < .004) { return no; } return FO(V.vp * vec4f(w, 1.), o, w); }
@fragment fn fallF(i: FO) -> @location(0) vec4f { if (viewZ(i.pos) < eyeZ(i.w)) { discard; } let f = i.f; var s = ss(1., .5, length(f.xy)); if (f.w < .5) { s = ss(1., .2, length(f.xy)); } else if (f.w < 1.5) { s = (1. - abs(f.x)) * ss(-1., -.2, f.y) * ss(1., .6, f.y); } else { let e = length(f.xy); s = ss(.6, .82, e) * ss(1., .9, e); } let a = f.z * s; if (a < .005) { discard; } let c = select(F.sky.rgb * 1.35 + F.sunC.rgb * .12, F.flk.rgb * (F.sky.rgb * 1.7 + F.sunC.rgb * .35), f.w < .5); return vec4f(fogged(vec4f(c, 0.), i.w).rgb * a, a); }
`;
export const PARTICLES = (ms) => OVER(ms) + PART, TRACERS = (ms) => OVER(ms) + TRAC, FALLING = (ms) => OVER(ms) + FALL;
