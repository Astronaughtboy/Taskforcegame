// Ground, buildings, trees, grass, people, guns and marks. One pipeline each; no variants per map.
import { HEAD, FRAME, NOISE, SCENE, GROUND } from './lib.js';
import { GLOVES } from '../../kit.js';
import { TILE_K } from '../../core.js';

const f3 = (c) => `vec3f(${c.map((v) => v.toFixed(4)).join(',')})`;

// ---------------------------------------------------------------- where every corner of the static world is
const PLACE = /* wgsl */`
struct PO { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) l: vec3f, @location(3) ln: vec3f, @location(4) @interpolate(flat) id: u32 };
@vertex fn propV(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) id: u32) -> PO { let I = inst[id]; let sc = vec3f(length(vec3f(I.a.x, I.b.x, I.c.x)), length(vec3f(I.a.y, I.b.y, I.c.y)), length(vec3f(I.a.z, I.b.z, I.c.z))); let q = vec4f(p, 1.); let w = vec3f(dot(I.a, q), dot(I.b, q), dot(I.c, q)); let m = n / max(sc * sc, vec3f(1e-6)); return PO(V.vp * vec4f(w, 1.), w, vec3f(dot(I.a.xyz, m), dot(I.b.xyz, m), dot(I.c.xyz, m)), p * sc, n, id); }
`;
/** Bend of a tree: the trunk leans with the wind, boughs lag, needles flutter. */
const SWAY = /* wgsl */`
fn sway(w0: vec3f, root: vec3f, k: f32, t: f32) -> vec3f { let s = F.wind.z * (.7 + .5 * F.wind.w); let ph = root.x * .13 + root.z * .17; let tr = dot(root.xz, F.wind.xy) * .05 - t * .9; let a = min(s * .012, .22); let g = .55 + .45 * sin(tr) + .25 * sin(tr * 2.3 + ph); let hi = max(w0.y - root.y, 0.); let lean = a * hi * hi * .012 * g * min(1., 9. / max(hi, 1.));
  let f = k * min(s * .02, .3); return w0 + vec3f(F.wind.x * lean, 0., F.wind.y * lean) + vec3f(F.wind.x * g + .5 * sin(t * 3.1 + ph * 3. + w0.y * 1.3), .5 * sin(t * 2.3 + ph + w0.x * 1.7), F.wind.y * g + .5 * cos(t * 2.7 + ph * 2. + w0.z)) * f; }
`;

const PROP = SCENE + PLACE + /* wgsl */`
fn axisUV(ax: i32, v: vec3f) -> vec2f { return select(select(v.xy, v.xz, ax == 1), v.zy, ax == 0); }
fn relief(t: vec4f, k: f32) -> vec2f { let q = (t.xy * 2. - 1.); return q / max(sqrt(max(1. - dot(q, q), .04)), .2) * k; }
struct Sk { c: vec3f, h: f32, s: vec2f, r: f32, o: f32 };
fn skin(l: i32, uv: vec2f, dx: vec2f, dy: vec2f) -> Sk { let a = textureSampleGrad(tAlb, samR, uv, l, dx, dy); let n = textureSampleGrad(tNrm, samR, uv, l, dx, dy); return Sk(a.rgb * a.rgb, a.a, relief(n, 1.), n.b, n.a); }
@fragment fn propF(i: PO) -> @location(0) vec4f {
  let I = inst[i.id]; var lay = i32(I.info.x + .5); let sh = i32(I.tint.w + .5); let gn = normalize(i.n); let an = abs(i.ln); let X = normalize(vec3f(I.a.x, I.b.x, I.c.x)); let Y = normalize(vec3f(I.a.y, I.b.y, I.c.y)); let Z = normalize(vec3f(I.a.z, I.b.z, I.c.z));
  let sc = vec3f(length(vec3f(I.a.x, I.b.x, I.c.x)), length(vec3f(I.a.y, I.b.y, I.c.y)), length(vec3f(I.a.z, I.b.z, I.c.z))); let hs = sc * .5; let seed = I.info.w - floor(I.info.w * .125) * 8.; var tk = array<f32, 16>(${TILE_K.map((v) => v.toFixed(4)).join(', ')}); let k = I.info.y * tk[lay]; let off = vec2f(seed * .37, seed * .61); let cen = vec3f(I.a.w, I.b.w, I.c.w); let edge = select(1., .28, seed > 6.5);
  var ax = 2; if (an.y > an.x && an.y > an.z) { ax = 1; } else if (an.x > an.z) { ax = 0; }
  if (sh == 2 && lay == 11 && (ax == 2 || gn.y < -.5)) { lay = 9; }
  let lx = dpdx(i.l); let ly = dpdy(i.l); var m: Sk; var n = gn; let ds = distance(i.w, F.eye.xyz);
  if (sh == 4) { // stone: three faces blended, so there is no seam to find
    var bw = pow(an, vec3f(5.)); bw /= bw.x + bw.y + bw.z; let A = skin(lay, i.l.zy * k + off, lx.zy * k, ly.zy * k); let B = skin(lay, i.l.xz * k + off, lx.xz * k, ly.xz * k); let C = skin(lay, i.l.xy * k + off, lx.xy * k, ly.xy * k);
    m.c = A.c * bw.x + B.c * bw.y + C.c * bw.z; m.h = A.h * bw.x + B.h * bw.y + C.h * bw.z; m.r = A.r * bw.x + B.r * bw.y + C.r * bw.z; m.o = A.o * bw.x + B.o * bw.y + C.o * bw.z; let g = vec3f(0., A.s.y, A.s.x) * bw.x + vec3f(B.s.x, 0., B.s.y) * bw.y + vec3f(C.s, 0.) * bw.z; n = normalize(gn + (X * g.x + Y * g.y + Z * g.z));
  } else if (sh == 1 && ax != 1) { // round things are wrapped, not projected
    let R = max(hs.x, hs.z); let r2 = max(dot(i.l.xz, i.l.xz), 1e-6); let u = atan2(i.l.z, i.l.x) * R; let du = vec2f(i.l.x * lx.z - i.l.z * lx.x, i.l.x * ly.z - i.l.z * ly.x) / r2 * R; let q = max(round(6.2832 * R * k), 1.) / (6.2832 * R); m = skin(lay, vec2f(u * q, i.l.y * k) + off, vec2f(du.x * q, lx.y * k), vec2f(du.y * q, ly.y * k)); let T = normalize(cross(gn, Y)); n = normalize(gn + (T * -m.s.x + Y * m.s.y));
  } else { let uv = axisUV(ax, i.l + select(vec3f(0.), vec3f(dot(cen, X), dot(cen, Y), dot(cen, Z)), seed > 6.5)) * k + off; let ux = axisUV(ax, lx) * k; let uy = axisUV(ax, ly) * k; m = skin(lay, uv, ux, uy);
    if (lay == 6 || lay == 7 || lay == 12) { let ws = vec2f(-.73, .73); var q = skin(lay, uv * ws + vec2f(.31, .57), ux * ws, uy * ws); q.s.x = -q.s.x; let wq = select(vec2f(i.w.x + i.w.z, i.w.y), i.w.xz, ax == 1); let b = ss(.45, .57, tn(wq * 9. + 3.).x * .75 + tn(wq * 31.).y * .25); m = Sk(mix(m.c, q.c, b), mix(m.h, q.h, b), mix(m.s, q.s, b), mix(m.r, q.r, b), mix(m.o, q.o, b)); }
    let T = select(X, Z, ax == 0); let B = select(Y, Z, ax == 1); n = normalize(gn + (T * m.s.x + B * m.s.y)); }
  var worn = vec4f(0.); // colour and share of what the years did
  if (sh != 4 && (lay == 7 || lay == 10 || lay == 14 || lay == 6)) { let wp = axisUV(ax, i.l + vec3f(dot(cen, X), dot(cen, Y), dot(cen, Z))); let wq = wp * select(vec2f(.62, .62), vec2f(.9, .34), lay == 10); let a = tn(wq + 3.); let b = tn(wq * 3.7 + 11.); let c = tn(wq * 13. + 5.); let f = a.x * .56 + b.y * .28 + c.z * .16 + (m.h - .5) * .1;
    if (lay == 10) { let r = ss(.565, .61, f); let e = ss(.5, .565, f) * (1. - r); worn = vec4f(mix(vec3f(.1, .045, .022), vec3f(.27, .105, .036), b.z * .6 + m.h * .4), r * .92 + e * .3); }
    else if (lay == 14) { let r = ss(.645, .675, f); worn = vec4f(mix(vec3f(.085, .035, .018), vec3f(.24, .095, .035), c.x), r * .95); }
    else if (lay == 6) { let r = ss(.52, .66, f); m.c *= mix(vec3f(1.), vec3f(.62, .6, .56), r * .75); let p = ss(.635, .65, a.y * .6 + b.w * .3 + c.x * .1); m.c *= 1. - .28 * p; m.r = mix(m.r, .95, r); }
    else { let r = ss(.622, .632, f); if (f > .575) { let bk = 1.75 * vec2f(1.); let q = skin(8, wp * bk * .5, axisUV(ax, lx) * bk * .5, axisUV(ax, ly) * bk * .5); let lip = ss(.6, .622, f) * (1. - r); m.c = mix(m.c * (1. - .1 * ss(.575, .62, f)), q.c * vec3f(.92, .9, .9), r); m.c *= 1. - .35 * lip * ss(.4, .6, c.y); m.s = mix(m.s, q.s, r); m.r = mix(m.r, q.r, r); m.o = mix(m.o, q.o, r) * (1. - .5 * r * ss(.66, .632, f)); let T = select(X, Z, ax == 0); let B = select(Y, Z, ax == 1); n = normalize(gn + (T * m.s.x + B * m.s.y)); } } }
  let mac = tn(i.w.xz * .4 + i.w.y * .7); let big = tn(i.w.xz * .07 + i.w.y * .11 + seed * 9.); var alb = m.c * I.tint.rgb * mix(.8, 1.16, mac.x) * mix(.86, 1.12, big.y); var rough = m.r; var ao = m.o; var metal = 0.; let ferr = lay == 10 || lay == 14; if (ferr) { metal = ss(.74, .5, rough) * select(1., .8, lay == 10) * (1. - worn.a); rough = mix(rough, .93, worn.a); alb = mix(alb, worn.rgb * mix(.8, 1.16, mac.x), worn.a); }
  if (lay == 13 && sh == 0 && hs.y > .6 && ax != 1 && ds < 30.) { let g = abs(fract(axisUV(ax, i.l) / .076) - .5); let e = max(g.x, g.y); let wire = ss(.43, .465, e) * ss(26., 9., ds); alb = mix(alb * mix(1., .72, ss(.33, .43, e) * ss(20., 6., ds)), vec3f(.33, .33, .32), wire); metal = wire * .7; rough = mix(rough, .42, wire); }
  let up = max(gn.y, 0.); let gh = i.w.y - I.info.z;
  // Edges: worn round, and lighter where the face has come off.
  if (sh == 0 && ds < 45.) { let t = hs - abs(i.l); var e1 = 9.; var d1 = vec3f(0.); var e2 = 9.; var d2 = vec3f(0.); let sg = sign(i.l); if (ax == 0) { e1 = t.y; d1 = Y * sg.y; e2 = t.z; d2 = Z * sg.z; } else if (ax == 1) { e1 = t.x; d1 = X * sg.x; e2 = t.z; d2 = Z * sg.z; } else { e1 = t.x; d1 = X * sg.x; e2 = t.y; d2 = Y * sg.y; }
    let lim = min(min(hs.x, hs.y), hs.z); let ra = min(select(.014, .035, lay == 6 || lay == 4 || lay == 12), lim * .5) * ss(45., 25., ds); let nz = tn((axisUV(ax, i.l) + seed) * 23.).x; n = normalize(n + (d1 * ss(ra, 0., e1) + d2 * ss(ra, 0., e2)) * .85 * edge); let e = min(e1, e2); let hard = lay >= 6 && lay != 13; if (hard) { let w = ss(ra * (.6 + 2.2 * nz * nz), 0., e) * ss(.35, .75, nz + (m.h - .5) * .5); alb = mix(alb, alb * 1.35 + .03, w * .7 * edge); rough = mix(rough, .9, w * .5); ao *= 1. - .12 * w * edge; } }
  // Damp and dirt climb a wall from the ground and run down it from the top.
  let d1 = ss(1.25, 0., gh + tn(i.w.xz * 2. + i.w.y).x * .7 - .25) * (1. - up); alb = mix(alb, alb * vec3f(.52, .45, .37), d1); alb *= mix(1., .6, ss(.2, 0., gh) * (1. - up)); rough = mix(rough, .95, d1 * .6); ao *= mix(1., .62, ss(.3, 0., gh) * (1. - up));
  var snow = 0.; if (i.w.z < F.snow.x + 35.) { snow = select(1., 0., i.w.y < textureLoad(tCover, vec2i(clamp(floor(i.w.xz + gn.xz * .6 + 512.), vec2f(0.), vec2f(1023.))), 0).r) * snowLine(i.w) * ss(.42, .72, gn.y + (m.h - .5) * .5 + (mac.z - .5) * .25); } else if (gn.y < .5) { let s = tn(vec2f((i.w.x + i.w.z) * 2.6, i.w.y * .3)).y; alb *= 1. - .3 * ss(.5, .92, s); }
  if (snow > 0.) { alb = mix(alb, vec3f(.74, .78, .84) * mix(.9, 1.05, mac.y), snow); rough = mix(rough, .7, snow); metal *= 1. - snow; n = normalize(mix(n, gn, snow * .75)); ao = mix(ao, 1., snow); }
  //CUT
  var hao = 1.; //HAO
  let wt = wetAt(i.w, gn) * (1. - snow); if (wt > 0.) { let po = 1. - metal; alb *= mix(1., .55, wt * (.45 + .55 * up) * po * ss(.3, .8, m.r)); let wet = ss(.45, .1, m.h) * up; rough = mix(rough, mix(.42, .07, max(wet, up * .55)), wt * mix(.55, 1., up)); if (up > .8) { n = normalize(mix(n, gn + vec3f(ripple(i.w.xz), 0.).xzy * .14 * F.sky.w * ss(16., 6., ds), wt * (.35 + .55 * wet))); } }
  var o: Mat; o.alb = alb; o.n = n; o.g = gn; o.rough = clamp(rough, .05, 1.); o.metal = metal; o.ao = ao * hao; o.f0 = .04; o.tr = 0.; return fogged(shade(o, i.w), i.w); }
`;
// Holes are cut per pixel: each has a chipped rim, walls and either a floor or daylight behind it.
const CUT = /* wgsl */`
  { let row = i32(i.id); let cnt = i32(I.info.w * .125 + .01); let q0 = F.eye.xyz - vec3f(I.a.w, I.b.w, I.c.w); let el = vec3f(dot(q0, X), dot(q0, Y), dot(q0, Z)); let dl = normalize(i.l - el); let sd = select(select(sign(i.ln.z), sign(i.ln.y), ax == 1), sign(i.ln.x), ax == 0); let p2 = axisUV(ax, i.l); let d2 = axisUV(ax, dl); let dz = max(abs(select(select(dl.z, dl.y, ax == 1), dl.x, ax == 0)), .03); let th = 2. * select(select(hs.z, hs.y, ax == 1), hs.x, ax == 0); let px = length(abs(axisUV(ax, lx)) + abs(axisUV(ax, ly))); var ring = 0.; var soot = 0.; var cz = -1.; var rr = 1.; var bore = 0.; var rn = vec2f(0.);
    for (var h = 0; h < cnt; h++) { let a = textureLoad(tHoles, vec2i(h * 2, row), 0); if (i32(a.w + .1) != ax) { continue; } let e = p2 - a.xy; let l = length(e); if (l > a.z) { continue; } let b = textureLoad(tHoles, vec2i(h * 2 + 1, row), 0); let sp = select(b.z, b.y, sd > 0.); if (sp <= 0.) { continue; } let q = e / max(l, 1e-4); let rs = sp * (.72 + .5 * vnoise(q * 1.9 + a.xy * 37. + 7.)); let rc = b.x * (.84 + .32 * vnoise(q * 2.7 + a.xy * 53.)); if (b.x <= 0.) { soot = max(soot, 1. - l / a.z); }
      if (l < rs) { let kk = 1. - l / rs; if (kk > ring) { ring = kk; rn = q; } } if (l < rc) { let D = min(abs(b.w), th); let A = dot(d2, d2); let B = dot(e, d2); let t = select(1e3, (-B + sqrt(max(B * B - A * (l * l - rc * rc), 0.))) / A, A > 1e-6); let zw = dz * t; if (D >= th - .001 && zw >= D && px < rc * 1.3) { discard; } let z = min(zw, D); if (z > cz) { cz = z; rr = rc; bore = select(0., 1., zw < D); rn = q; } } }
    if (ring > 0. || soot > 0.) { var raw = vec3f(.34, .33, .3); if (lay == 7) { raw = vec3f(.44, .38, .29); } else if (lay == 8) { raw = vec3f(.3, .12, .07); } else if (lay == 9) { raw = vec3f(.36, .25, .13); } else if (lay == 10) { raw = vec3f(.3, .3, .31); } else if (lay == 11) { raw = vec3f(.3, .14, .08); } else if (lay == 12) { raw = vec3f(.34, .25, .15); } else if (lay == 13) { raw = vec3f(.1, .08, .05); } else if (lay == 14) { raw = vec3f(.28); }
      let g = vnoise(p2 * 90.) * .6 + vnoise(p2 * 37.) * .4; raw *= mix(.6, 1.15, g); alb *= mix(1., .3, soot * soot); let rl = select(select(X * rn.x + Y * rn.y, X * rn.x + Z * rn.y, ax == 1), Z * rn.x + Y * rn.y, ax == 0);
      if (ring > 0.) { alb = mix(alb, raw * select(1., .5, soot > 0.), ss(0., .16, ring)); rough = mix(rough, .92, ss(0., .2, ring) * (1. - metal)); n = normalize(n - rl * (.75 * ss(0., .25, ring) * (1. - ss(.55, 1., ring))) + (g - .5) * .35 * ss(0., .3, ring)); cutAo = 1. - .4 * ss(.1, .8, ring); }
      if (cz >= 0.) { alb = select(raw * .8, vec3f(.2, .08, .045), lay == 7); metal = 0.; if (bore > .5) { n = normalize(n * .25 - rl); } cutAo = exp(-1.15 * cz / max(rr, .004)) * .75; if (px > rr * 1.3) { cutAo = .12; } } } }`;
export const PROPS = PROP;
export const CARVED = PROP.replace('let sh = i32(I.tint.w + .5);', 'let sh = 0;').replace('//CUT', 'var cutAo = 1.;' + CUT).replace('var hao = 1.; //HAO', 'let hao = cutAo;');

const D_HEAD = HEAD + FRAME + /* wgsl */`
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var samR: sampler;
@group(0) @binding(7) var tFol: texture_2d<f32>;
@group(0) @binding(9) var tHeight: texture_2d<f32>;
struct Inst { a: vec4f, b: vec4f, c: vec4f, info: vec4f, tint: vec4f };
@group(0) @binding(15) var<storage, read> inst: array<Inst>;
@group(0) @binding(16) var<storage, read> bones: array<vec4f>;
struct View { vp: mat4x4f, eye: vec4f };
@group(1) @binding(0) var<uniform> V: View;
`;
export const PROP_D = D_HEAD + /* wgsl */`@vertex fn propD(@location(0) p: vec3f, @location(2) id: u32) -> @builtin(position) vec4f { let I = inst[id]; let q = vec4f(p, 1.); return V.vp * vec4f(dot(I.a, q), dot(I.b, q), dot(I.c, q), 1.); }`;

// ---------------------------------------------------------------- terrain: a grid that reads its height, one draw per level
const TERR_V = /* wgsl */`
struct TO { @builtin(position) pos: vec4f, @location(0) w: vec3f };
@vertex fn terrV(@location(0) g: vec3f, @location(1) o: vec2f) -> TO { let c = vec2i(o + g.xy); let h = hAt(c); let w = vec3f(f32(c.x) * 2. - 512., h - g.z, f32(c.y) * 2. - 512.); return TO(V.vp * vec4f(w, 1.), w); }
`;
export const TERR = SCENE + TERR_V + /* wgsl */`
struct G { c: vec3f, h: f32, s: vec2f, r: f32, o: f32 };
fn lay(l: i32, p: vec2f, dx: vec2f, dy: vec2f, k: f32, v: f32, near: bool) -> G { // two reads at unrelated sizes and angles, mixed by noise, so no repeat lines up
  let a = textureSampleGrad(tAlb, samR, p * k, l, dx * k, dy * k); let n = textureSampleGrad(tNrm, samR, p * k, l, dx * k, dy * k); let R = mat2x2f(.8, .6, -.6, .8) * (k * .83); let b = textureSampleGrad(tAlb, samR, R * p, l, R * dx, R * dy); var q = n.xy * 2. - 1.; q = q / max(sqrt(max(1. - dot(q, q), .04)), .2);
  let ca = a.rgb * a.rgb; let cb = b.rgb * b.rgb; let w = clamp(v + (b.a - a.a) * .5, 0., 1.); return G(mix(ca, cb, w), mix(a.a, b.a, w * .6), q * (1. - .45 * w), n.b, mix(n.a, 1., w * .3)); }
@fragment fn terrF(i: TO) -> @location(0) vec4f {
  let p = i.w.xz; let dx = dpdx(p); let dy = dpdy(p); let ds = distance(i.w, F.eye.xyz); let uv = p / 1024. + .5; let tm = textureSampleLevel(tTerrN, samC, uv, 0.); let gn = normalize(tm.xyz * 2. - 1.); let k = textureSampleLevel(tCtrl, samC, uv, 0.);
  let nA = tn(p * .21); let nB = tn(p * .93); let nC = tn(p * .031); let nz = nA.x * .6 + nB.y * .4; let big = nC.x * .6 + tn(p * .083).z * .4;
  let dry = ss(.35, .65, k.r + (nz - .5) * .35); var snow = ss(.3, .6, k.g + (nz - .5) * .4); var path = ss(.35, .7, k.b + (nz - .5) * .45); let fl = ss(.3, .7, k.a + (nz - .5) * .5); let rock = ss(.80, .66, gn.y + (nz - .5) * .14); snow *= ss(.62, .8, gn.y + (nz - .5) * .1) * (1. - path * .55);
  var w = array<f32, 6>(); w[4] = rock; var r = 1. - rock; w[5] = snow * r; r *= 1. - snow; w[2] = path * r; r *= 1. - path; w[3] = dry * r; r *= 1. - dry; w[1] = fl * r; w[0] = r * (1. - fl);
  var K = array<f32, 6>(.385, .32, .455, .335, .19, .24); let v = ss(.35, .65, tn(p * .37 + 5.).w); var c = vec3f(0.); var h = 0.; var s = vec2f(0.); var ro = 0.; var ao = 0.; var tw = 0.;
  for (var l = 0; l < 6; l++) { if (l == 4 || w[l] < .02) { continue; } let g = lay(l, p, dx, dy, K[l], v, true); let q = w[l] * (.35 + g.h * 1.3); c += g.c * q; h += g.h * q; s += g.s * q * select(1., .42, l == 0); ro += g.r * q; ao += g.o * q; tw += q; }
  var n = gn; if (w[4] > .02) { let a = abs(gn); let sx = a.x > a.z; let u = select(i.w.xy, i.w.zy, sx); let du = select(dpdx(i.w.xy), dpdx(i.w.zy), sx); let dv = select(dpdy(i.w.xy), dpdy(i.w.zy), sx); let g = lay(4, u, du, dv, K[4], v, true); let q = w[4] * (.35 + g.h * 1.3); c += g.c * mix(vec3f(1.), vec3f(1.2, 1., .78), dry) * q; h += g.h * q; ro += g.r * q; ao += g.o * q; tw += q; let gr = select(vec3f(g.s.x, g.s.y, 0.), vec3f(0., g.s.y, g.s.x), sx) * q; n = normalize(n + gr / max(tw, .01)); }
  tw = max(tw, .01); c /= tw; h /= tw; s /= tw; ro /= tw; ao /= tw; n = normalize(n + vec3f(s.x, 0., s.y));
  // Beyond the drawn blades the ground itself carries the colour of the grass.
  let turf = w[0] + w[1] * .35; let far = ss(F.snow.z * .55, F.snow.z * 1.05, ds); let lush = tn(p * .11).x; let blade = mix(mix(vec3f(.058, .078, .022), vec3f(.118, .118, .044), lush), vec3f(.2, .155, .078), dry); c = mix(c, blade * (.55 + .8 * h), turf * far * .8); ro = mix(ro, .85, turf * far);
  c *= mix(.7, 1.2, big) * mix(.88, 1.12, nz); let cav = textureSampleLevel(tVis, samC, uv, 0.).r; c *= mix(1., .78, cav * (1. - w[5])); var o: Mat; o.f0 = .04; ao = mix(ao, 1., .15);
  if (F.sunC.w > .01) { let wt = wetAt(i.w, gn) * (1. - w[5]); let pd = ss(.985, .997, gn.y) * ss(.60, .74, tn(p * .23 + 9.).x * .66 + nB.x * .12 + (1. - h) * .22 + path * .06 + wt * .05) * wt * (1. - rock); c *= mix(1., .5, wt * ss(.3, .9, ro)); ro = mix(ro, ro * .62, wt); n = normalize(mix(n, gn, wt * .25));
    if (pd > .01) { var f = vec3f(0., 1., 0.); if (F.sky.w > .02 && ds < 22.) { let q = ripple(p) * .13 * F.sky.w * ss(22., 8., ds); f = vec3f(q.x, 1., q.y); } n = normalize(mix(n, normalize(f), pd)); c *= mix(1., .32, pd); ro = mix(ro, .03, pd); ao = mix(ao, 1., pd); } }
  o.alb = c; o.n = n; o.g = gn; o.rough = clamp(ro, .03, 1.); o.metal = 0.; o.ao = ao; o.tr = 0.; return fogged(shade(o, i.w), i.w); }
`;
export const TERR_D = D_HEAD + GROUND + /* wgsl */`@vertex fn terrD(@location(0) g: vec3f, @location(1) o: vec2f) -> @builtin(position) vec4f { let c = vec2i(o + g.xy); return V.vp * vec4f(f32(c.x) * 2. - 512., hAt(c) - g.z, f32(c.y) * 2. - 512., 1.); }`;

// ---------------------------------------------------------------- trees and brush. The top bit of the row says it is the far version.
const FADE = /* wgsl */`fn lodFade(id: u32, w: vec3f, t: f32) -> f32 { if (t > 1.5) { return 1.; } let d = distance(w, F.eye.xyz); let k = ss(58., 68., d); return select(1. - k, k, (id >> 31u) == 1u); }`;
export const FOL = SCENE + SWAY + FADE + /* wgsl */`
struct FO { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) ao: f32, @location(4) @interpolate(flat) t: vec4f, @location(5) @interpolate(flat) card: f32, @location(6) @interpolate(flat) x: vec3f, @location(7) @interpolate(flat) y: vec3f };
@vertex fn folV(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) sa: vec2f, @location(4) id: u32) -> FO { let I = inst[id & 0x7fffffffu]; let q = vec4f(p, 1.); let r = vec3f(I.a.w, I.b.w, I.c.w); let w = sway(vec3f(dot(I.a, q), dot(I.b, q), dot(I.c, q)), r, sa.x, F.eye.w); let sp = I.tint.w - 6.;
  return FO(V.vp * vec4f(w, 1.), w, vec3f(dot(I.a.xyz, n), dot(I.b.xyz, n), dot(I.c.xyz, n)), uv, sa.y, vec4f(I.tint.rgb, lodFade(id, r, sp)), step(.001, sa.x), normalize(vec3f(I.a.x, I.b.x, I.c.x)), normalize(vec3f(I.a.z, I.b.z, I.c.z))); }
@fragment fn folF(i: FO) -> @location(0) vec4f { let t = textureSample(tFol, samR, i.uv); let nm = textureSample(tFolN, samR, i.uv); var a = 1.; let ds = distance(i.w, F.eye.xyz); if (i.card > .5) { a = (t.a - .42) / max(fwidth(t.a), .0001) + .5; a *= ss(.3, 1.5, ds) * ss(.03, .24, abs(dot(normalize(cross(dpdx(i.w), dpdy(i.w))), F.eye.xyz - i.w)) / ds); } a = clamp(a, 0., 1.); let ig = fract(52.9829189 * fract(dot(floor(i.pos.xy), vec2f(.06711056, .00583715)))); a = min(a, clamp(i.t.w * 1.5 - ig * .5, 0., 1.)); if (a < .05) { discard; }
  var gn = normalize(i.n); let v = normalize(F.eye.xyz - i.w); var q = nm.xy * 2. - 1.; let tw = nm.b * i.card; var alb = t.rgb * t.rgb; var bao = 1.; if (i.card < .5) { let bu = vec2f((i.uv.x - .52) * 2.1739, i.w.y * .55); let bx = vec2f(dpdx(i.uv.x) * 2.1739, dpdx(i.w.y) * .55); let by = vec2f(dpdy(i.uv.x) * 2.1739, dpdy(i.w.y) * .55); let bc = textureSampleGrad(tAlb, samR, bu, 15, bx, by); let bn = textureSampleGrad(tNrm, samR, bu, 15, bx, by); alb = bc.rgb * bc.rgb; q = bn.xy * 2. - 1.; bao = bn.a; } let T = normalize(cross(vec3f(0., 1., 0.), gn) + vec3f(1e-4, 0., 0.)); let B = cross(gn, T); var n = normalize(gn + (T * q.x + B * q.y) * mix(1.1, 1.05, i.card)); if (i.card < .5) { alb *= .85 + .3 * tn(i.w.xz * 9. + i.w.y * 3.).x; let U = normalize(cross(vec3f(0., 1., 0.), gn)); n = normalize(gn + U * q.x * 1.2 + vec3f(0., q.y, 0.)); }
  alb *= mix(vec3f(1.), i.t.rgb, i.card); let hue = tn(i.w.xz * .19 + i.w.y * .23); alb *= mix(vec3f(1.), mix(vec3f(.8, .92, .86), vec3f(1.22, 1.08, .82), hue.x), i.card);
  var rough = mix(.92, .56, i.card); var tr = tw * .62; let snow = snowLine(i.w) * ss(.15, .6, gn.y + (tn(i.w.xz * 1.7 + i.w.y * 2.).x - .5) * .8) * i.card * step(i.w.z, F.snow.x + 35.); if (snow > 0.) { alb = mix(alb, vec3f(.72, .76, .83), snow * mix(.4, .92, ss(.02, .13, lum(t.rgb * t.rgb)))); tr *= 1. - snow; rough = mix(rough, .75, snow); }
  alb *= mix(1., .7, F.sunC.w); rough = mix(rough, .32, F.sunC.w * i.card); var o: Mat; o.alb = alb; o.n = n; o.g = select(gn, normalize(mix(gn, F.sun.xyz, .45)), i.card > .5); o.rough = rough; o.metal = 0.; o.ao = i.ao * bao * mix(1., mix(.72, 1.05, ss(.05, .16, lum(t.rgb * t.rgb) / .55)), i.card); o.f0 = .035; o.tr = tr * i.ao; let c = fogged(shade(o, i.w), i.w); _ = v; return vec4f(c.rgb, a); }
`;
export const FOL_D = D_HEAD + SWAY + /* wgsl */`
struct DO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) f: f32 };
@vertex fn folD(@location(0) p: vec3f, @location(2) uv: vec2f, @location(3) sa: vec2f, @location(4) id: u32) -> DO { let I = inst[id & 0x7fffffffu]; let q = vec4f(p, 1.); let r = vec3f(I.a.w, I.b.w, I.c.w); return DO(V.vp * vec4f(sway(vec3f(dot(I.a, q), dot(I.b, q), dot(I.c, q)), r, sa.x, F.eye.w), 1.), uv, 1.); }
@fragment fn folDF(i: DO) { if (textureSample(tFol, samR, i.uv).a < .4) { discard; } }
`;

// ---------------------------------------------------------------- grass: blades are chosen by a compute pass, this only bends them
export const GRASS = SCENE + /* wgsl */`
struct GO { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) c: vec3f, @location(3) t: f32 };
@vertex fn grassV(@builtin(vertex_index) vi: u32, @location(0) A: vec4f, @location(1) B: vec4f) -> GO { // A: foot, height; B: angle, lean, width, tone
  let k = f32(vi >> 1u) / 3.; let side = select(-1., 1., (vi & 1u) == 1u); let H = A.w; let d = vec2f(cos(B.x), sin(B.x)); let f = vec2f(-d.y, d.x); let W = F.wind.xy; let sp = F.wind.z; let tr = dot(A.xz, W) * .32 - F.eye.w * (1.1 + sp * .22); let gu = tn(A.xz * .22 - F.go.xy * .12).x; let push = min(sp * .055, .95) * (.35 + 1.1 * gu * gu) + sin(tr * 1.9 + B.x) * .05 * min(sp * .3, 1.);
  let bend = f * B.y + W * push; let l = length(bend); let kk = k * k; let th = min(l, 1.35); let wx = bend / max(l, 1e-4); var w = A.xyz; w += vec3f(wx.x * sin(th * k) * k * H, cos(th * k * .9) * k * H, wx.y * sin(th * k) * k * H); let dist = distance(A.xyz, F.eye.xyz); let wd = B.z * (1. - kk * k) * (1. + dist * .035 * min(1., F.up.w / .5)); w += vec3f(d.x, 0., d.y) * side * wd;
  var n = normalize(vec3f(f.x, 0., f.y) + vec3f(d.x, 0., d.y) * side * .55 + vec3f(0., .55 + kk * .35, 0.)); let toE = F.eye.xyz - w; if (dot(n.xz, toE.xz) < 0.) { n = vec3f(-n.x, n.y, -n.z); } n = normalize(mix(n, vec3f(0., 1., 0.), ss(6., 30., dist) * .6 + .15));
  let c = textureSampleLevel(tCtrl, samC, A.xz / 1024. + .5, 0.); let lu = tn(A.xz * .11).x; let dryish = max(c.r, ss(.72, .95, B.w)); let col = mix(mix(vec3f(.066, .1, .026), vec3f(.15, .165, .052), lu * .6 + B.w * .4), vec3f(.34, .27, .15), dryish * .9) * mix(mix(.62, 1.3, fract(B.w * 7.3)), 1., dryish * .5); let hue = mix(vec3f(1.42, 1.1, 1.05), vec3f(1.), ss(0., .45, k)) * mix(vec3f(1.), vec3f(1.3, 1.08, 1.02), ss(.55, 1., k) * fract(B.w * 13.7)); return GO(V.vp * vec4f(w, 1.), w, n, col * hue * mix(.55, 1.25, k), k); }
@fragment fn grassF(i: GO) -> @location(0) vec4f { var o: Mat; o.alb = i.c * mix(1., .72, F.sunC.w); let n = normalize(i.n); o.n = n; o.g = vec3f(0., 1., 0.); o.rough = mix(.92, .5, F.sunC.w); o.metal = 0.; o.ao = mix(.5, 1., ss(0., .6, i.t)); o.f0 = .02; o.tr = .62 * i.t; return fogged(shade(o, i.w), i.w); }
`;
export const GRASS_C = FRAME + NOISE + /* wgsl */`
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var tHeight: texture_2d<f32>;
@group(0) @binding(2) var tCtrl: texture_2d<f32>;
@group(0) @binding(3) var tVis: texture_2d<f32>;
@group(0) @binding(4) var samC: sampler;
struct Bl { a: vec4f, b: vec4f };
@group(0) @binding(5) var<storage, read_write> out: array<Bl>;
struct Dr { n: u32, inst: atomic<u32>, first: u32, base: u32, fi: u32 };
@group(0) @binding(6) var<storage, read_write> dr: Dr;
struct GC { grid: vec4f, cap: vec4u };
@group(0) @binding(7) var<uniform> G: GC; // spacing, reach, cells across
` + GROUND + /* wgsl */`
@compute @workgroup_size(8, 8) fn grow(@builtin(global_invocation_id) g: vec3u) {
  let N = i32(G.cap.y); let zm = clamp(.6 / F.up.w, 1., 8.); let zk = clamp((zm - 1.2) / 1.2, 0., 1.); let ctr = F.eye.xz + normalize(F.fwd.xz + vec2f(1e-5)) * G.grid.y * .92 * zk; let c = vec2i(floor(ctr / G.grid.x)) + vec2i(g.xy) - N / 2; let r0 = hi(c); let r1 = hi(c + 7919); let r2 = hi(c + vec2i(104729, 31)); let r3 = hi(c + vec2i(17, 65537)); var p = (vec2f(c) + vec2f(r0, r1)) * G.grid.x; let tc = floor(p * 3.1); let t1 = hi(vec2i(tc) + 911); let t2 = hi(vec2i(tc) + vec2i(37, 5003)); let mid = (tc + .2 + .6 * vec2f(t1, t2)) / 3.1; p = mix(p, mid, .62 * r2 * step(.25, t2)); let dc = length(p - ctr); let d = length(p - F.eye.xz) / mix(1., zm, zk); let R = G.grid.y; if (dc > R || abs(p.x) > 508. || abs(p.y) > 508.) { return; }
  // Thin with distance; the blades that stay grow wider, so the sward keeps its weight.
  let keep = mix(1., .16, ss(R * .12, R * .8, d)) * ss(R, R * mix(.72, .9, zk), dc) * mix(1., .42, zk); let y = groundH(p); let q = vec3f(p.x, y + .15, p.y); let v = q - F.eye.xyz; let z = dot(v, F.fwd.xyz); if (z < -1. || abs(dot(v, F.right.xyz)) > (max(z, 0.) + 1.) * F.right.w * 1.05 + .6 || abs(dot(v, F.up.xyz)) > (max(z, 0.) + 1.) * F.up.w * 1.05 + 1.) { return; }
  let k = textureSampleLevel(tCtrl, samC, p / 1024. + .5, 0.); let n = vnoise(p * .11); let m = vnoise(p * .47 + 9.); let roof = textureSampleLevel(tVis, samC, p / 1024. + .5, 0.); let dens = (1. - ss(.2, .5, k.b + (m - .5) * .25)) * (1. - k.g * 1.05) * mix(1., select(.06, 1.5, t1 > .74), ss(.3, .8, k.r)) * mix(1., .55, k.a) * (.5 + .5 * n + .5 * m) * mix(.55, 1.25, t1) * ss(.75, .4, roof.g); if (r2 > dens * keep) { return; }
  let i = atomicAdd(&dr.inst, 1u); if (i >= G.cap.x) { return; } let tall = ss(.62, .85, m) * (1. - k.r * .5); let h = mix(.1, .3, n * (.35 + .65 * r3) + .1) * mix(1., 1.35, k.r) * (1. + tall * .75) * (.55 + .5 * r1) * (.7 + .65 * t2); let away = p - mid; out[i] = Bl(vec4f(p.x, y - .015, p.y, h), vec4f(select(r0 * 6.2832, atan2(away.y, away.x) - 1.5708 + (r1 - .5) * 1.4, r3 > .3), .2 + .75 * r3, mix(.0035, .0068, r1) * G.grid.z * (1. + 1.7 * ss(R * .12, R * .8, d)), fract(r2 * 91.7 + r0 * 3.1))); }
@compute @workgroup_size(1) fn trim() { let n = atomicLoad(&dr.inst); if (n > G.cap.x) { atomicStore(&dr.inst, G.cap.x); } }
`;

// ---------------------------------------------------------------- gear: guns, hands, people, vehicles. m: 0 steel 1 polymer 2 camo 3 skin 4 leather 5 lens 6 wood 7 glow 8 webbing 9 paint 10 a real model's light copy
const GEAR_F = /* wgsl */`
/** Dark metal mirrors the whole sky, not only its blue: grey things stay grey. */
fn plain(c: vec4f, a: vec3f, k: f32) -> vec4f { let hi = max(a.r, max(a.g, a.b)); let s = (hi - min(a.r, min(a.g, a.b))) / max(hi, .004); return vec4f(mix(c.rgb, vec3f(lum(c.rgb)) * vec3f(1.02, 1., .97), k * ss(.6, .2, s)), c.a); }
fn cloth(p: vec3f) -> vec2f { return vec2f(vnoise(vec2f(p.x * 9. + p.z * 7., p.y * 30.)) * .65 + vnoise(vec2f(p.x * 31. - p.z * 27., p.y * 17. + 4.)) * .35, tn(vec2f(p.x * 44. + p.z * 38., p.y * 13. + tn(p.xz * 21.).x * 9.)).x); }
/** The three patterns and the plain cloth, on a point of the garment. */
fn camo(vP: vec3f, A: vec3f, B: vec3f, d: f32) -> vec3f { let pt = floor(A.x * .5 + .01); let cA = vec3f(A.x - pt * 2., A.yz); var q = vP.xy * vec2f(17., 13.) + vP.z * vec2f(12., 15.); q += tn(q * .8 + 5.).x * 1.5; var k: vec3f; if (pt > 2.5) { k = mix(cA, B, .4) * .84; } else { var w = .05; if (pt > 1.5) { if (d < 18.) { q = (floor(q * 4.5) + .5) / 4.5; } w = .012; } let tg = pt > .5 && pt < 1.5; let a = select(vnoise(q), vnoise(vec2f(vP.x * 5. + vP.z * 6. + tn(vP.xy * 11.).x * 1.6, vP.y * 27. + tn(vP.xz * 9. + 3.).x * 3.)), tg); k = mix(cA * .8, mix(cA, B, .62) * .86, ss(.49 - w, .49 + w, a)); k = mix(k, cA * .4, ss(.635 - w * .7, .635 + w * .7, vnoise(select(q.yx * 1.7 + 9., vec2f(vP.x * 7. - vP.z * 5., vP.y * 33. + tn(vP.xy * 8.).x * 4.), tg))) * .85); } return k; }
// GEAR_CUT
struct Sc { c: vec3f, h: f32, n: vec3f, r: f32, o: f32 };
/** A scan on a part that has no unwrapping: from the side its face looks to. Its slope is turned to lie on that face. */
fn onto(l: i32, p: vec3f, w: vec3f, n: vec3f, k: f32, amt: f32) -> Sc { let px = dpdx(p); let py = dpdy(p); let N = abs(cross(px, py)); let ax = N.x >= N.y && N.x >= N.z; let ay = !ax && N.y >= N.z; let uv = select(select(p.xy, p.zx, ay), p.zy, ax) * k; let du = select(select(px.xy, px.zx, ay), px.zy, ax) * k; let dv = select(select(py.xy, py.zx, ay), py.zy, ax) * k;
  let a = textureSampleGrad(tAlb, samR, uv, l, du, dv); let b = textureSampleGrad(tNrm, samR, uv, l, du, dv); let s = (b.xy * 2. - 1.) * amt; let wx = dpdx(w); let wy = -dpdy(w); let c1 = cross(wy, n); let c2 = cross(n, wx); let T = c1 * du.x - c2 * dv.x; let B = c1 * du.y - c2 * dv.y; let q = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-24)); return Sc(a.rgb * a.rgb, a.a, normalize(n + (T * s.x + B * s.y) * q), b.b, b.a); }
struct EO { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) c: vec3f, @location(3) p: vec3f, @location(4) @interpolate(flat, either) m: f32, @location(5) ao: f32, @location(6) @interpolate(flat, either) A: vec3f, @location(7) @interpolate(flat, either) B: vec3f };
@fragment fn gearF(i: EO) -> @location(0) vec4f { let gn = normalize(i.n); var n = gn; var alb = i.c; let mt = i32(i.m + .5); if (mt == 7) { let c = i.c * 9.; return fogged(vec4f(c, 0.), i.w); }
  let pt = floor(i.A.x * .5 + .01); let cA = vec3f(i.A.x - pt * 2., i.A.yz); let vP = i.p; let fw = length(abs(dpdx(vP)) + abs(dpdy(vP))); let d = min(distance(F.eye.xyz, i.w), max(fw * 620., .4)); let nr = d < 16.; var ao = 1. - clamp(i.ao, 0., .9) * .92; var rough = .6; var metal = 0.; var f0 = .04; var tr = 0.;
  var g = .5; var g2 = .5; if (nr) { g = tn(vP.xy * 90. + vP.z * 70.).x; g2 = tn(vP.zy * 34. + vP.x * 21.).y; } var edge = 0.; if (d < 6.) { edge = ss(170., 430., length(fwidth(gn)) / max(length(fwidth(vP)), 1e-5)) * ss(6., 2.5, d); }
  if (mt == 0) { // parkerised steel: dark coat, bare on the corners
    let sc = select(0., ss(.8, .97, tn(vec2f(vP.z * 22., (vP.y + vP.x) * 330.)).x) * .4, d < 2.5); let w = clamp(edge * (.1 + .9 * ss(.46, .76, g * .4 + g2 * .65)) + sc * ss(.45, .7, g2), 0., 1.); let hp = tn(vP.zy * 11. + vP.x * 13.).x; let gr = ss(.4, .72, hp * .6 + g2 * .4); alb = mix(i.c * (.24 + .14 * g2 + .16 * hp), vec3f(.4, .385, .365), w * .8); alb = mix(alb, vec3f(.06, .052, .04), gr * (1. - w) * .2); metal = mix(.3, .95, w); rough = mix(.4 + .1 * g + .22 * hp + .08 * gr, .3 + .16 * g, w); f0 = .03; if (d < 1.6) { let tl = tn(vec2f(vP.z * 9., atan2(vP.y, vP.x + 1e-4) * 34.)).x; n = bump(n, i.w, tn(vP.zy * 620. + vP.x * 480.).x * .7 + tl * .5, .00008 * ss(1.6, .8, d)); } }
  else if (mt == 1) { let b1 = tn(vP.zy * 7. + vP.x * 9.).x; let b2 = tn(vP.zy * 23. - vP.x * 17.).z; let gr = ss(.42, .74, b1 * .6 + b2 * .4); let sc = select(0., ss(.86, .985, tn(vec2f(vP.z * 14. + vP.x * 6., (vP.y - vP.x) * 240.)).x) * ss(.4, .7, b2), d < 2.5); let ch = clamp(edge * ss(.42, .72, g * .5 + g2 * .5), 0., 1.);
    alb = i.c * mix(.5, .28, gr * .75) * (.86 + .24 * g); alb = mix(alb, alb * vec3f(1.05, .92, .74) * .8 + vec3f(.007, .006, .004), gr * .5); alb = mix(alb, i.c + .02, clamp(sc * .4 + ch * .75, 0., 1.)); rough = mix(.5, .76, gr) + .1 * (g - .5) + .1 * ch; f0 = .021;
    if (d < 2.) { let q = vP.zy * 410. + vP.x * 330.; n = bump(n, i.w, tn(q).x * .65 + tn(q * 2.3 + 7.).y * .35, .00019 * ss(2., .9, d)); } }
  else if (mt == 2) { var k = camo(vP, i.A, i.B, d);
    if (nr) { let cl = cloth(vP); let f = cl.x; let fo = cl.y; let h0 = f * .7 + fo * .8; let hx = cloth(vP + dpdx(vP)); let hy = cloth(vP + dpdy(vP)); n = slope(n, i.w, hx.x * .7 + hx.y * .8 - h0, hy.x * .7 + hy.y * .8 - h0, .034); k *= (.56 + .42 * f + .2 * fo); if (d < 7.) { let q = onto(16, vP, i.w, n, 3.4, .8 * ss(7., 3., d)); n = q.n; k *= mix(1., clamp(q.c.r * 2., .4, 1.5), .85 * ss(7., 4., d)); } } alb *= k; rough = .88; f0 = .03; tr = .02; }
  else if (mt == 3) { alb *= mix(vec3f(.93, .84, .8), vec3f(1.08, 1.02, 1.), g) * mix(vec3f(1.), vec3f(1.12, .88, .84), g2 * .4); rough = .47 + .14 * g; f0 = .028; tr = .1; if (d < 4.) { n = bump(n, i.w, tn(vP.xy * 420. + vP.z * 380.).x, .00022); } }
  else if (mt == 4) { alb *= .7 + .4 * g; rough = .74 + .14 * g; if (d < 6.) { let q = onto(17, vP, i.w, n, 3.2, 1.1 * ss(6., 3., d)); n = bump(q.n, i.w, tn(vP.yx * 46. + vP.z * 31.).x, .0009); alb *= mix(1., clamp(q.c.r * 2., .35, 1.7), ss(6., 3., d)); rough = mix(rough, clamp(q.r + .16, .4, .95), .8); ao *= mix(1., q.o, .7); } }
  else if (mt == 5) { rough = .05; f0 = .05; alb *= .35; }
  else if (mt == 6) { let a = vnoise(vec2f(vP.x * 46. + vP.y * 60., vP.z * 5.)); var b = select(.5, vnoise(vec2f(vP.y * 310. + vP.x * 240., vP.z * 17.)), nr); alb *= (.4 + .6 * a) * (.74 + .42 * b); if (d < 8.) { let q = onto(18, vP, i.w, n, 1.3, .32 * ss(8., 3., d)); let f = ss(8., 4., d); let gl = clamp(lum(q.c) / .12, .2, 2.2); alb = mix(alb, i.c * pow(mix(vec3f(gl), clamp(q.c / vec3f(.248, .091, .033), vec3f(.2), vec3f(2.2)), .25), vec3f(.7)) * (.62 + .3 * a), f); n = q.n; b = mix(b, q.h, f); } alb = mix(alb, vec3f(.24, .16, .09), edge * .5 * g); rough = .36 + .2 * b; }
  else if (mt == 9) { let b = tn(vP.zy * 2.6 + vP.x * 3.1).x; let s = tn(vec2f(vP.z * 8.5 + vP.x * 3., vP.y * 1.1)).y; let du = ss(1.4, .1, vP.y) * .5 + ss(.55, .9, b) * .3; alb *= (.84 + .2 * b + .06 * g) * (1. - .2 * ss(.52, .86, s)); alb = mix(alb, vec3f(.2, .165, .12), clamp(du, 0., .75) * (.5 + .5 * g2)); let w = edge * ss(.35, .6, g); alb = mix(alb, vec3f(.32, .31, .29), w * .7); metal = w * .6; rough = .34 + .2 * b + du * .42; f0 = .045; if (d < 30.) { let q = onto(14, vP, i.w, n, .55, ss(30., 10., d)); let f = ss(30., 18., d); let rust = ss(.12, .5, (q.c.r - q.c.b) / max(q.c.g, .02) - .3) * f; alb = mix(alb * mix(1., clamp(q.c.g / .142, .5, 1.6), .7 * f), q.c, rust); metal *= 1. - rust; rough = mix(rough, .92, rust); n = q.n; if (nr) { n = bump(n, i.w, tn(vP.zy * 3.3 + vP.x * 2.7).z, .0022); } } }
  else if (mt == 10) { rough = clamp(vP.x, .22, 1.); metal = vP.y; }
  else { alb *= mix(cA, i.B, .45) * (.7 + .3 * g); rough = .85; if (nr) { let r = fract(vP.y * 21.); var s = ss(0., .1, r) * ss(.62, .52, r); let t = abs(fract((vP.x + vP.z) * 26.) - .5); s *= .55 + .45 * ss(.02, .1, t); alb *= .7 + .36 * s; n = bump(n, i.w, s, .0022); if (d < 5.) { let q = onto(16, vP, i.w, n, 5.5, .9 * ss(5., 2.5, d)); n = q.n; alb *= mix(1., clamp(q.c.r * 2., .4, 1.5), .8 * ss(5., 3., d)); } } }
  let wt = wetAt(i.w, gn); if (wt > 0. && i.pos.z < ZW) { alb *= mix(1., .68, wt * ss(.5, .9, rough)); rough = mix(rough, rough * .5, wt * .8); }
  let s2 = min(dot(fwidth(gn), fwidth(gn)) * .5, .25); rough = sqrt(clamp(rough * rough + s2, 0., 1.)); _ = fw; var o: Mat; o.alb = alb; o.n = n; o.g = gn; o.rough = rough; o.metal = metal; o.ao = ao; o.f0 = f0; o.tr = tr; return fogged(plain(shade(o, i.w), alb, select(0., .5, mt < 2)), i.w); }
`;
const VERTEX = '@location(0) p: vec3f, @location(1) n: vec4f, @location(2) c: vec4f, @location(3) bn: u32, ', ROWS = '@location(4) a: vec4f, @location(5) b: vec4f, @location(6) cc: vec4f, @location(7) tA: vec4f, @location(8) tB: vec4f';
export const GEAR = SCENE + GEAR_F + /* wgsl */`@vertex fn gearV(${VERTEX}${ROWS}) -> EO { let q = vec4f(p, 1.); let w = vec3f(dot(a, q), dot(b, q), dot(cc, q)); let mt = floor(c.a + .02); return EO(V.vp * vec4f(w, 1.), w, vec3f(dot(a.xyz, n.xyz), dot(b.xyz, n.xyz), dot(cc.xyz, n.xyz)), c.rgb, select(p, unpack4x8unorm(bn).xyz, mt == 10.), mt, c.a - mt, tA.rgb, tB.rgb); }`;
/** A real gun in hand: an artist's model with a picture of its colour (metal in the last channel) and one of its slope, roughness and cavity. */
export const HELD = SCENE + GEAR_F.slice(0, GEAR_F.indexOf('struct Sc')) + /* wgsl */`
@group(2) @binding(0) var hA: texture_2d<f32>;
@group(2) @binding(1) var hN: texture_2d<f32>;
struct HO { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) ao: f32, @location(4) c: vec3f, @location(5) @interpolate(flat, either) A: vec3f, @location(6) @interpolate(flat, either) B: vec3f, @location(7) @interpolate(flat, either) s: f32, @location(8) p: vec3f };
@vertex fn heldV(${VERTEX}${ROWS}) -> HO { let q = vec4f(p, 1.); let w = vec3f(dot(a, q), dot(b, q), dot(cc, q)); let sl = step(10.98, c.a); return HO(V.vp * vec4f(w, 1.), w, vec3f(dot(a.xyz, n.xyz), dot(b.xyz, n.xyz), dot(cc.xyz, n.xyz)), unpack2x16unorm(bn), c.a - 10. - sl, c.rgb, tA.rgb, tB.rgb, sl, p); }
@fragment fn heldF(i: HO) -> @location(0) vec4f { let gn = normalize(i.n); let k = textureSample(hA, samR, i.uv); let b = textureSample(hN, samR, i.uv); let s = b.xy * 2. - 1.; let du = dpdx(i.uv); let dv = dpdy(i.uv); let wx = dpdx(i.w); let wy = -dpdy(i.w); let c1 = cross(wy, gn); let c2 = cross(gn, wx);
  let T = c1 * du.x - c2 * dv.x; let B = c1 * du.y - c2 * dv.y; let q = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-24)); let n = normalize(gn + (T * s.x - B * s.y) * q); // the artist's green points up the sheet, and its rows run down
  let s2 = min(dot(fwidth(gn), fwidth(gn)) * .5, .25); var r = clamp(b.z, .2, 1.); var alb = k.rgb * k.rgb * mix(i.c, vec3f(1.), i.s); var metal = k.a; var N = n; let P = i.p; let px = length(abs(dpdx(P)) + abs(dpdy(P)));
  let ed = ss(110., 420., length(fwidth(n)) / max(px, 1e-5)) * ss(.0032, .0011, px); let g1 = tn(P.zy * 74. + P.x * 58.).x; let g2 = tn(P.zy * 21. + P.x * 25.).y; let g3 = tn(P.zy * 6.5 + P.x * 9. + 3.).z;
  if (i.s > .5) { // a sleeve: the wearer's camouflage in place of the painted one, whose weave and seams stay
    let wide = textureSampleBias(hA, samR, i.uv, 3.5).rgb; let f = clamp((k.g + .06) / (wide.g + .06), .6, 1.3); alb = camo(i.c, i.A, i.B, 1.) * f * mix(.5, .78, g3 * .6 + g2 * .4); alb = mix(vec3f(lum(alb)), alb, .82); r = max(r, .8); }
  else { // use: bare steel on the corners, dirt in the hollows, a sheen that hands have made uneven, the coat's own grain
    let hol = 1. - b.w; let gr = ss(.38, .74, g3 * .6 + g2 * .4); let L = lum(alb); alb = mix(vec3f(L), alb, .86) * mix(1.06, .8, gr) + .024 * ss(.07, .0, L); let w = ed * ss(.4, .68, g1 * .4 + g2 * .35 + g3 * .25); let sc = ss(.82, .97, tn(vec2f(P.z * 17. + P.x * 5., (P.y - P.x) * 260.)).x) * ss(.45, .7, g2) * ss(.0022, .0009, px);
    let bare = clamp(w * .8 + sc * .3, 0., 1.) * ss(.12, .45, metal); alb = mix(alb, vec3f(.4, .385, .365), bare); metal = mix(metal, .95, bare); alb = mix(alb, alb * 1.45 + .022, clamp(w * .7 + sc * .35, 0., 1.) * (1. - ss(.12, .45, k.a)) * ss(.2, .06, L));
    let du = clamp(ss(.12, .6, hol) * .55 + ss(.62, .84, g3) * ss(.35, .8, g1) * .22 + ss(.3, .95, gn.y) * gr * .1, 0., .6); alb = mix(alb, vec3f(.105, .09, .068), du * .5); metal *= 1. - du * .7; r = clamp(r + (g2 - .5) * .24 + (g3 - .5) * .16 + du * .25 - bare * .14, .24, 1.); N = bump(n, i.w, tn(P.zy * 430. + P.x * 350.).x, .00011 * (1. - bare)); }
  var o: Mat; o.alb = alb; o.n = N; o.g = gn; o.rough = sqrt(clamp(r * r + s2, 0., 1.)); o.metal = metal; o.ao = (1. - clamp(i.ao, 0., .9) * .92) * b.w; o.f0 = .04; o.tr = 0.; return fogged(plain(shade(o, i.w), alb, .8), i.w); }`;
export const GEAR_D = D_HEAD + /* wgsl */`@vertex fn gearD(@location(0) p: vec3f, @location(4) a: vec4f, @location(5) b: vec4f, @location(6) cc: vec4f) -> @builtin(position) vec4f { let q = vec4f(p, 1.); return V.vp * vec4f(dot(a, q), dot(b, q), dot(cc, q), 1.); }`;
/** People: 15 bones of three rows each, one row of the table per person. Parts not worn are thrown away. */
export const SOLD = SCENE + GEAR_F + /* wgsl */`
@vertex fn soldV(${VERTEX}@location(4) A: vec4f, @location(5) B: vec4f, @location(6) S: vec4f) -> EO { var GL = array<vec3f, 4>(${GLOVES.map((g) => f3(g.c)).join(', ')}); var BD = array<vec3f, 3>(vec3f(.05, .17, .36), vec3f(.5, .13, .03), vec3f(.3, .24, .05));
  let k = i32(bn & 15u); let pv = i32(bn >> 4u); let bits = i32(S.w + .5); let b = (i32(A.w + .5) * 45 + k * 3); if (pv > 0 && ((bits >> u32(pv - 1)) & 1) == 0) { return EO(vec4f(2., 2., 2., 1.), vec3f(0.), vec3f(0.), vec3f(0.), vec3f(0.), 0., 0., vec3f(0.), vec3f(0.)); }
  let x = bones[b]; let y = bones[b + 1]; let z = bones[b + 2]; let q = vec4f(p, 1.); let w = vec3f(dot(x, q), dot(y, q), dot(z, q)); let mt = floor(c.a + .02); var col = c.rgb; if (mt == 3.) { col *= S.rgb; } else if (mt == 4. && c.r > .95) { if (pv == 15) { col = BD[(bits >> 18u) & 3]; } else if (k == 5 || k == 8) { col = GL[(bits >> 16u) & 3] * 1.15; } }
  return EO(V.vp * vec4f(w, 1.), w, vec3f(dot(x.xyz, n.xyz), dot(y.xyz, n.xyz), dot(z.xyz, n.xyz)), col, p, mt, c.a - mt, A.rgb, B.rgb); }`;
/** Real people: every corner hangs on two bones, and its stuff says where its colour comes from: 0 the picture, 1 the wearer's camouflage, 2 skin, 3 glove, 4 webbing. */
const MAN = '@location(0) p1: vec3f, @location(1) n1: vec4f, @location(2) p2: vec4f, @location(3) n2: vec4f, @location(7) bn: u32, @location(8) uv: vec2f, @location(9) at: vec4f, @location(4) A: vec4f, @location(5) B: vec4f, @location(6) S: vec4f';
export const CROWD = SCENE + GEAR_F.slice(0, GEAR_F.indexOf('struct Sc')) + /* wgsl */`
@group(2) @binding(0) var hA: texture_2d<f32>;
@group(2) @binding(1) var hN: texture_2d<f32>;
struct CO { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) p: vec3f, @location(4) @interpolate(flat, either) c: vec3f, @location(5) @interpolate(flat, either) A: vec3f, @location(6) @interpolate(flat, either) B: vec3f, @location(7) @interpolate(flat, either) k: i32, @location(8) bd: f32 };
@vertex fn crowdV(${MAN}) -> CO { var GL = array<vec3f, 4>(${GLOVES.map((g) => f3(g.c)).join(', ')}); let pv = (bn >> 8u) & 15u; let kind = i32((bn >> 12u) & 7u); let bits = i32(S.w + .5);
  if (pv > 0u && ((bits >> (pv - 1u)) & 1) == 0) { return CO(vec4f(2., 2., 2., 1.), vec3f(0.), vec3f(0.), vec2f(0.), vec3f(0.), vec3f(0.), vec3f(0.), vec3f(0.), 0, 0.); }
  let r = i32(A.w + .5) * 45; let i = r + i32(bn & 15u) * 3; let j = r + i32((bn >> 4u) & 15u) * 3; let a = vec4f(p1, 1.); let b = vec4f(p2.xyz, 1.); let m = n1.w; let w = mix(vec3f(dot(bones[j], b), dot(bones[j + 1], b), dot(bones[j + 2], b)), vec3f(dot(bones[i], a), dot(bones[i + 1], a), dot(bones[i + 2], a)), m);
  let n = mix(vec3f(dot(bones[j].xyz, n2.xyz), dot(bones[j + 1].xyz, n2.xyz), dot(bones[j + 2].xyz, n2.xyz)), vec3f(dot(bones[i].xyz, n1.xyz), dot(bones[i + 1].xyz, n1.xyz), dot(bones[i + 2].xyz, n1.xyz)), m);
  // How far down the upper arm this corner sits, for the band: on past the elbow, and nowhere near it on the trunk.
  let ba = bn & 15u; let bb = (bn >> 4u) & 15u; var bd = 1.; if (pv == 0u && kind == 1 && ((bits >> 8u) & 1) == 1) { var u = -1; if (ba == 3u || ba == 6u) { u = i; } else if (bb == 3u || bb == 6u) { u = j; } else if (ba == 4u || ba == 7u) { bd = -1.; } if (u >= 0) { let X = bones[u]; let Y = bones[u + 1]; let Z = bones[u + 2]; bd = dot(vec3f(X.y, Y.y, Z.y), w - vec3f(X.w, Y.w, Z.w)); } }
  var c = vec3f(1.); if (kind == 2) { c = S.rgb * vec3f(2.7, 4.7, 6.4); } else if (kind == 3) { c = GL[(bits >> 16u) & 3] * 3.2; } else if (kind == 4) { let pt = floor(A.x * .5 + .01); c = mix(vec3f(A.x - pt * 2., A.yz), B.rgb, .45) * 2.3; }
  return CO(V.vp * vec4f(w, 1.), w, n, uv, at.xyz * 2., c, A.rgb, B.rgb, kind | (((bits >> 18u) & 3) << 3u) | (((bits >> 4u) & 1) << 5u), bd); }
/** Where a beard grows: jaw and lip up to the ears, thin at its edge, not on the mouth. */
fn stubble(p: vec3f) -> f32 { let t = 1.632 + max(0., p.z + .075) * .35; let e = length((p.xy - vec2f(0., 1.6165)) / vec2f(.023, .0075)); return .86 * (1. - ss(t - .012, t + .003, p.y)) * ss(1.555, 1.578, p.y) * (1. - ss(.004, .024, p.z)) * ss(.75, 1.4, e); }
@fragment fn crowdF(i: CO) -> @location(0) vec4f { let gn = normalize(i.n); let k = textureSample(hA, samR, i.uv); let b = textureSample(hN, samR, i.uv); let s = b.xy * 2. - 1.; let du = dpdx(i.uv); let dv = dpdy(i.uv); let wx = dpdx(i.w); let wy = -dpdy(i.w); let c1 = cross(wy, gn); let c2 = cross(gn, wx);
  let T = c1 * du.x - c2 * dv.x; let B = c1 * du.y - c2 * dv.y; let q = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-24)); let n = normalize(gn + (T * s.x - B * s.y) * q); let s2 = min(dot(fwidth(gn), fwidth(gn)) * .5, .25);
  let kd = i.k & 7; var alb = k.rgb * k.rgb; if (kd == 1) { alb = camo(i.p, i.A, i.B, distance(F.eye.xyz, i.w)) * alb.g * 2.78; if (i.bd < -.1 && i.bd > -.145) { var BD = array<vec3f, 3>(vec3f(.05, .17, .36), vec3f(.5, .13, .03), vec3f(.3, .24, .05)); alb = BD[(i.k >> 3u) & 3] * k.g * k.g * 2.78; } } else { alb *= i.c; if (i.k > 31 && kd == 2) { alb *= mix(vec3f(1.), vec3f(.2, .165, .15), stubble(i.p)); } } var rough = clamp(b.z, .2, 1.); let wt = wetAt(i.w, gn); if (wt > 0.) { alb *= mix(1., .68, wt * ss(.5, .9, rough)); rough = mix(rough, rough * .5, wt * .8); }
  var o: Mat; o.alb = alb; o.n = n; o.g = gn; o.rough = sqrt(clamp(rough * rough + s2, 0., 1.)); o.metal = k.a; o.ao = b.w; o.f0 = select(.035, .028, kd == 2); o.tr = select(.02, .1, kd == 2); return fogged(shade(o, i.w), i.w); }`;
export const CROWD_D = D_HEAD + /* wgsl */`@vertex fn crowdD(${MAN}) -> @builtin(position) vec4f { let pv = (bn >> 8u) & 15u; let bits = i32(S.w + .5); if (pv > 0u && ((bits >> (pv - 1u)) & 1) == 0) { return vec4f(2., 2., 2., 1.); } let r = i32(A.w + .5) * 45; let i = r + i32(bn & 15u) * 3; let j = r + i32((bn >> 4u) & 15u) * 3; let a = vec4f(p1, 1.); let b = vec4f(p2.xyz, 1.); return V.vp * vec4f(mix(vec3f(dot(bones[j], b), dot(bones[j + 1], b), dot(bones[j + 2], b)), vec3f(dot(bones[i], a), dot(bones[i + 1], a), dot(bones[i + 2], a)), n1.w), 1.); }`;
export const SOLD_D = D_HEAD + /* wgsl */`@vertex fn soldD(@location(0) p: vec3f, @location(3) bn: u32, @location(4) A: vec4f, @location(6) S: vec4f) -> @builtin(position) vec4f { let k = i32(bn & 15u); let pv = i32(bn >> 4u); let bits = i32(S.w + .5); let b = (i32(A.w + .5) * 45 + k * 3); if (pv > 0 && ((bits >> u32(pv - 1)) & 1) == 0) { return vec4f(2., 2., 2., 1.); } let q = vec4f(p, 1.); return V.vp * vec4f(dot(bones[b], q), dot(bones[b + 1], q), dot(bones[b + 2], q), 1.); }`;

// ---------------------------------------------------------------- marks on surfaces
export const DECAL = SCENE + /* wgsl */`
struct KO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) w: vec3f, @location(2) @interpolate(flat) n: vec3f, @location(3) @interpolate(flat) i: vec4f };
@vertex fn decalV(@builtin(vertex_index) vi: u32, @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f, @location(3) inf: vec4f) -> KO { let q = vec2f(select(-1., 1., vi == 1u || vi == 2u || vi == 4u), select(-1., 1., vi == 2u || vi == 4u || vi == 5u)); let p = vec4f(q * .5, 0., 1.); let w = vec3f(dot(a, p), dot(b, p), dot(c, p)); var o = V.vp * vec4f(w, 1.); o.z *= 1.006; return KO(o, q, w, vec3f(a.z, b.z, c.z), inf); }
@fragment fn decalF(i: KO) -> @location(0) vec4f { let r = length(i.uv); let n = vnoise(i.uv * 4. + i.i.w * 17.); if (r > 1. || i.i.y < .004) { discard; } let dn = normalize(i.n); var a = 0.; var o: Mat; o.n = dn; o.g = dn; o.rough = .92; o.metal = 0.; o.ao = 1.; o.f0 = .03; o.tr = 0.;
  if (i.i.x > 1.5) { return vec4f(vec3f(0.), ss(1., 0., r) * .34 * i.i.y); } if (i.i.x > .5) { let g = vnoise(i.uv * 23. + i.i.w * 9.); a = ss(1., .1, r + n * .6 + g * .12) * .86; o.alb = vec3f(.012) + .02 * g; }
  else { let m = i.i.z; let rim = ss(.34, .46, r + n * .12); var k = vec3f(.05, .04, .03); if (m < 5.5) { k = vec3f(.05, .042, .03); } else if (m < 8.5) { k = vec3f(.3, .28, .24); } else if (abs(m - 10.) < .4 || abs(m - 14.) < .4) { k = vec3f(.3); } else if (m > 14.5 || m < 9.5) { k = vec3f(.3, .19, .09); } else if (m < 12.5) { k = vec3f(.3, .19, .11); } o.alb = mix(vec3f(.008), k, rim); o.ao = mix(.15, 1., rim); a = ss(1., .72, r + n * .34) * mix(1., .8, rim); o.n = normalize(dn + (vec3f(i.uv.x, 0., i.uv.y) * .4) * (1. - rim)); }
  a *= i.i.y; if (a < .01) { discard; } let c = fogged(shade(o, i.w), i.w); return vec4f(c.rgb, a); }
`;
