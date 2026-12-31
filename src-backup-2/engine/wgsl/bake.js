// Everything the ground, walls and trees are made of: scans unpacked on the graphics card while the game loads, and a painted
// stand-in for each, used when its file is late or missing.
// Colour is kept as the square root of linear light, so eight bits are enough in the dark.
import { NOISE } from './lib.js';

/** Per surface: metres across one tile, relief in metres. The order is core.js's L. */
export const SURFACE = [[3.2, 0.034], [2.9, 0.017], [3.7, 0.035], [4.3, 0.03], [7.7, 0.32], [5.2, 0.06], [2, 0.007], [2, 0.012], [2, 0.012], [2, 0.012], [2, 0.03], [2, 0.05], [2, 0.022], [2, 0.012], [2, 0.004], [2, 0.05]];

const TILE = /* wgsl */`
fn wr(p: vec2i, n: vec2i) -> vec2i { return p - n * vec2i(floor((vec2f(p) + .5) / vec2f(n))); } // whole-number remainders compile three times slower
fn r1(p: vec2i, n: vec2i, s: i32) -> f32 { return hi(wr(p, n) + vec2i(s * 131 + 7, s * 577 + 13)); }
fn vn(p: vec2f, n: vec2i, s: i32) -> f32 { let c = floor(p); var f = p - c; f = f * f * f * (f * (f * 6. - 15.) + 10.); let i = vec2i(c); return mix(mix(r1(i, n, s), r1(i + vec2i(1, 0), n, s), f.x), mix(r1(i + vec2i(0, 1), n, s), r1(i + vec2i(1, 1), n, s), f.x), f.y); }
/** Sum of noise, 0..1, with an even spread. */
fn fb(uv: vec2f, n0: vec2i, oct: i32, s: i32) -> f32 { var n = n0; var a = .5; var t = 0.; var o = 0.; for (var i = 0; i < oct; i++) { o += a * vn(uv * vec2f(n), n, s + i); t += a; a *= .52; n *= 2; } return clamp((o / t - .5) * 1.75 + .5, 0., 1.); }
fn ridged(uv: vec2f, n0: vec2i, oct: i32, s: i32) -> f32 { var n = n0; var a = .5; var t = 0.; var o = 0.; for (var i = 0; i < oct; i++) { let v = 1. - abs(vn(uv * vec2f(n), n, s + i) * 2. - 1.); o += a * v * v; t += a; a *= .52; n *= 2; } return o / t; }
/** Cells: nearest distance, second nearest, a random per cell, distance to the edge between them. */
fn cel(uv: vec2f, n: vec2i, s: i32) -> vec4f { let p = uv * vec2f(n); let c = vec2i(floor(p)); var a = 9.; var b = 9.; var id = 0.; for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) { let q = c + vec2i(i, j); let d = length(vec2f(q) + vec2f(r1(q, n, s), r1(q, n, s + 1)) - p); if (d < a) { b = a; a = d; id = r1(q, n, s + 2); } else if (d < b) { b = d; } } } return vec4f(a, b, id, b - a); }
struct Bit { h: f32, id: f32, x: f32, y: f32 };
/** Scatter bits over the tile, the highest on top. k: 0 blade, 1 leaf, 2 stone, 3 needle or twig. len, wid in cells. */
fn bits(uv: vec2f, n: i32, len: f32, wid: f32, s: i32, k: i32, dens: f32) -> Bit {
  let N = vec2i(n); let p = uv * f32(n); let c = vec2i(floor(p)); var o = Bit(0., 0., 0., 0.); let R = i32(ceil(len));
  for (var j = -R; j <= R; j++) { for (var i = -R; i <= R; i++) { let q = c + vec2i(i, j); let e = r1(q, N, s); if (e > dens) { continue; }
    let an = r1(q, N, s + 1) * 6.2832; let id = r1(q, N, s + 4); var d = p - vec2f(q) - vec2f(r1(q, N, s + 2), r1(q, N, s + 3)); d = vec2f(d.x * cos(an) + d.y * sin(an), -d.x * sin(an) + d.y * cos(an)); let z = .55 + .45 * r1(q, N, s + 5);
    var x = d.x / (len * z); if (abs(x) >= 1.) { continue; } if (k == 0 || k == 3) { d.y += (r1(q, N, s + 6) - .5) * x * x * len * select(.9, .22, k == 3); } var y = d.y / wid; var w = 1.;
    if (k == 0) { w = sqrt(max((1. - x) * .5, 0.)); } else if (k == 1) { w = (1. - x * x) * (1. + .3 * x); } else if (k == 2) { w = sqrt(max(1. - x * x, 0.)) * (.85 + .3 * vn(d * 1.7 + id * 40., vec2i(4096), s)); }
    y /= max(w, .001); if (abs(y) >= 1.) { continue; } var h = 0.; if (k == 2) { h = sqrt(max(1. - x * x - y * y * .9, 0.)) * z; } else if (k == 1) { h = .35 + .5 * id + .15 * abs(y) + x * .1; } else { h = .3 + .55 * id + .15 * sqrt(1. - y * y); }
    if (h > o.h) { o = Bit(h, id, x, y); } } }
  return o; }
`;

const SURF = /* wgsl */`
struct S { c: vec3f, h: f32, r: f32 };
fn grass(uv: vec2f) -> S { let n = fb(uv, vec2i(4), 6, 1); let f = fb(uv, vec2i(60), 3, 11); var o = S(mix(vec3f(.055, .041, .026), vec3f(.105, .08, .05), f), n * .22 + f * .08, .95); let st = bits(uv, 40, .5, .34, 20, 2, .12); if (st.h > .1) { o = S(mix(vec3f(.12, .11, .095), vec3f(.2, .185, .16), st.id), o.h + st.h * .14, .8); }
  let g1 = bits(uv, 104, 2.8, .13, 30, 0, .85); if (g1.h > 0.) { o.c = mix(vec3f(.12, .1, .045), vec3f(.055, .072, .02), ss(.25, .7, g1.id)) * (.6 + .7 * (g1.x * .5 + .5)); o.h = .2 + n * .2 + g1.h * .3; o.r = .78; }
  let g2 = bits(uv + .37, 84, 2.8, .12, 40, 0, .35 + .75 * n); if (g2.h > .1) { o.c = mix(vec3f(.17, .145, .07), mix(vec3f(.06, .085, .02), vec3f(.095, .125, .032), g2.id), ss(.12, .35, g2.id)) * (.6 + .65 * (g2.x * .5 + .5)); o.h = .38 + n * .2 + g2.h * .42; o.r = .7; } return o; }
fn litter(uv: vec2f) -> S { let n = fb(uv, vec2i(4), 6, 2); let f = fb(uv, vec2i(50), 4, 12); var o = S(mix(vec3f(.032, .023, .015), vec3f(.075, .053, .034), f), n * .3 + f * .1, .95);
  for (var i = 0; i < 3; i++) { let b = bits(uv + f32(i) * .29, 58 + i * 9, 2., .035, 50 + i * 9, 3, .9); if (b.h > 0.) { o.c = mix(vec3f(.075, .04, .02), vec3f(.18, .105, .05), b.id) * (.75 + .4 * f); o.h = .22 + n * .3 + b.h * .16 + f32(i) * .07; o.r = .8; } }
  let lf = bits(uv + .61, 52, 1.05, .5, 80, 1, .62); if (lf.h > 0.) { let v = ss(.0, .05, abs(lf.y)) * .3 + .7; o.c = mix(vec3f(.058, .036, .02), vec3f(.118, .078, .04), lf.id) * v; o.h = .42 + n * .3 + lf.h * .2; o.r = .72; }
  let tw = bits(uv + .13, 15, 1.5, .035, 90, 3, .3); if (tw.h > 0.) { o.c = vec3f(.085, .066, .05) * (.7 + .5 * f); o.h = .6 + n * .25 + tw.h * .25 * (1. - tw.y * tw.y); o.r = .88; }
  let m = ss(.56, .78, fb(uv + .5, vec2i(5), 5, 22)) * ss(.2, .55, f + .2); o.c = mix(o.c, mix(vec3f(.03, .042, .012), vec3f(.075, .095, .025), f), m * .85); o.h += m * .12; return o; }
fn mud(uv: vec2f) -> S { let n = fb(uv, vec2i(4), 6, 3); let f = fb(uv, vec2i(48), 4, 13); var o = S(mix(vec3f(.095, .068, .044), vec3f(.185, .14, .096), n * .6 + f * .4), n * .45 + f * .12, .93 - n * .1); o.c *= mix(.72, 1.05, ss(.25, .6, n));
  let a = bits(uv, 90, .42, .32, 100, 2, .4 + .35 * n); if (a.h > .1) { o.c = mix(vec3f(.115, .1, .082), vec3f(.27, .245, .21), a.id) * (.8 + .3 * f); o.h += a.h * .13; o.r = .8; } let b = bits(uv + .3, 26, .46, .36, 110, 2, .3); if (b.h > .1) { o.c = mix(vec3f(.12, .11, .096), vec3f(.26, .235, .2), b.id) * (.75 + .4 * f); o.h += b.h * .4; o.r = .76; }
  let g = bits(uv + .71, 40, 1.8, .06, 120, 0, .14); if (g.h > 0.) { o.c = vec3f(.2, .165, .09); o.h += .08; } return o; }
fn sand(uv: vec2f) -> S { let n = fb(uv, vec2i(3), 6, 4); let f = fb(uv, vec2i(90), 3, 14); let p = uv + (vec2f(fb(uv, vec2i(6), 3, 71), fb(uv, vec2i(6), 3, 72)) - .5) * .05; let e = cel(p, vec2i(11), 130); let cz = ss(.5, .66, fb(uv + .3, vec2i(3), 4, 24)); let cr = (1. - ss(.02, .1, e.w)) * cz;
  var o = S(mix(vec3f(.24, .165, .1), vec3f(.42, .315, .205), n * .5 + f * .5), n * .35 + f * .1 + cz * .12 * (1. - ss(0., .5, e.x)), .92); o.c = mix(o.c, o.c * vec3f(1.06, 1.05, 1.03) + .02, cz); o.c *= 1. - .62 * cr; o.h -= cr * .3;
  let a = bits(uv, 70, .42, .33, 140, 2, .22 + .3 * n); if (a.h > .1) { o.c = mix(vec3f(.2, .15, .1), vec3f(.42, .34, .25), a.id) * (.8 + .3 * f); o.h += a.h * .22; o.r = .82; } let b = bits(uv + .4, 13, .42, .34, 150, 2, .24); if (b.h > .1) { o.c = mix(vec3f(.2, .16, .12), vec3f(.36, .3, .23), b.id) * (.75 + .4 * f); o.h += b.h * .75; o.r = .8; } return o; }
fn rock(uv: vec2f) -> S { let q = uv + (vec2f(fb(uv, vec2i(3), 4, 73), fb(uv, vec2i(3), 4, 74)) - .5) * .12; let r = ridged(q, vec2i(3, 5), 6, 5); let e = cel(q, vec2i(4, 6), 160); let e2 = cel(q + .2, vec2i(11, 16), 170); let f = fb(uv, vec2i(40), 5, 15); let st = fb(q, vec2i(2, 22), 4, 25);
  let cr = 1. - ss(0., .06, e.w); let c2 = (1. - ss(0., .07, e2.w)) * .6; var o = S(mix(vec3f(.12, .112, .1), vec3f(.29, .27, .24), r * .45 + f * .35 + e.z * .2), r * .4 + e.z * .28 + st * .12 + f * .07 + e2.z * .08, .88); o.c = mix(o.c, o.c * vec3f(1.15, .98, .8), ss(.5, .8, st) * .5); o.c *= 1. - .55 * max(cr, c2); o.h -= cr * .22 + c2 * .1;
  let li = ss(.6, .74, fb(uv + .2, vec2i(9), 5, 35)) * ss(.35, .7, f + .15); o.c = mix(o.c, mix(vec3f(.21, .22, .13), vec3f(.36, .35, .27), f), li * .6); let mo = ss(.62, .8, fb(uv + .7, vec2i(4), 5, 45)) * ss(.3, .7, 1. - o.h); o.c = mix(o.c, vec3f(.055, .066, .024) * (.6 + f), mo * .7); return o; }
fn snow(uv: vec2f) -> S { let n = fb(uv, vec2i(3), 6, 6); let q = uv + (fb(uv, vec2i(4), 3, 76) - .5) * .09; let w = vn(vec2f(q.x * 9., q.y * 42.), vec2i(9, 42), 16); let f = fb(uv, vec2i(110), 2, 26); let c = fb(uv + .5, vec2i(22), 4, 36); var o = S(mix(vec3f(.68, .73, .81), vec3f(.84, .86, .89), n * .55 + f * .45), n * .5 + w * .16 + f * .06 + ss(.6, .8, c) * .1, .62 + f * .25); o.c *= .93 + .1 * c; return o; }
fn stain(uv: vec2f, s: i32) -> f32 { return ss(.35, .85, fb(uv, vec2i(14, 2), 5, s)); }
fn concrete(uv: vec2f) -> S { let n = fb(uv, vec2i(4), 6, 7); let f = fb(uv, vec2i(80), 3, 17); let b = uv.y * 8.; let bi = floor(b); let bf = fract(b); let br = hi(vec2i(i32(bi) & 7, 91)); let gr = fb(uv + br, vec2i(5, 160), 3, 27); let seam = 1. - ss(0., .035, min(bf, 1. - bf));
  var o = S(mix(vec3f(.235, .228, .21), vec3f(.395, .382, .352), n * .6 + f * .2 + br * .2), .66 + br * .1 + gr * .07 + f * .06 + n * .08, .86); o.c *= .92 + .16 * gr; o.c *= 1. - .3 * seam; o.h -= seam * .22; let e = cel(uv + (fb(uv, vec2i(8), 3, 77) - .5) * .05, vec2i(3), 180); let cr = (1. - ss(.002, .016, e.w)) * ss(.45, .62, fb(uv + .1, vec2i(3), 3, 37)); o.c *= 1. - .72 * cr; o.h -= cr * .5;
  let p = cel(uv, vec2i(44), 190); let ho = ss(.2, .1, p.x) * step(.68, p.z); o.c *= 1. - .5 * ho; o.h -= ho * .42; let sp = ss(.705, .73, fb(uv + .4, vec2i(5), 6, 47)); if (sp > 0.) { let ag = cel(uv, vec2i(60), 200); o.c = mix(o.c, mix(vec3f(.17, .16, .145), vec3f(.32, .3, .27), ag.z), sp); o.h = mix(o.h, .22 + .2 * (1. - ag.x), sp); o.r = mix(o.r, .93, sp); } o.c *= 1. - .34 * stain(uv, 57); return o; }
fn plaster(uv: vec2f) -> S { let n = fb(uv, vec2i(4), 6, 8); let f = fb(uv, vec2i(70), 3, 18); let t = fb(uv + vec2f(n * .03), vec2i(16, 24), 4, 28); var o = S(mix(vec3f(.42, .375, .295), vec3f(.62, .575, .48), n * .6 + t * .4), .7 + t * .14 + f * .05, .9);
  let k = fb(uv + .3, vec2i(4), 6, 38) * .75 + fb(uv, vec2i(18), 4, 48) * .25; let ch = ss(.655, .672, k); if (ch > 0.) { let row = floor(uv.y * 26.); let bx = uv.x * 8. + (row % 2.) * .5; let by = fract(uv.y * 26.); let m = min(min(fract(bx), 1. - fract(bx)) * 3., min(by, 1. - by)); let mo = 1. - ss(.05, .16, m); o.c = mix(o.c, mix(mix(vec3f(.22, .11, .07), vec3f(.32, .17, .11), hi(vec2i(i32(floor(bx)) & 7, i32(row)))), vec3f(.36, .33, .27), mo) * (.75 + .4 * f), ch); o.h = mix(o.h, .22 + .14 * (1. - mo) + f * .06, ch); }
  o.c = mix(o.c, vec3f(.3, .25, .19), ss(.61, .655, k) * (1. - ch) * .45); let e = cel(uv + (fb(uv, vec2i(7), 4, 78) - .5) * .07, vec2i(4), 210); let cr = (1. - ss(.002, .014, e.w)) * ss(.42, .6, n); o.c *= 1. - .62 * cr; o.h -= cr * .34 * (1. - ch); o.c *= 1. - .3 * stain(uv + .2, 58); return o; }
fn brick(uv: vec2f) -> S { let f = fb(uv, vec2i(90), 3, 19); let w = (vec2f(fb(uv, vec2i(24), 3, 79), fb(uv, vec2i(24), 3, 69)) - .5) * .012; let q = uv + w; let row = floor(q.y * 26.); let bx = q.x * 8. + (row % 2.) * .5; let by = fract(q.y * 26.); let id = hi(vec2i(i32(floor(bx)) & 7, i32(row) + 300)); let i2 = hi(vec2i(i32(floor(bx)) & 7, i32(row) + 700));
  let m = min(min(fract(bx), 1. - fract(bx)) * 3., min(by, 1. - by)); let mo = 1. - ss(.055, .14, m + (f - .5) * .09); var c = mix(vec3f(.17, .075, .045), vec3f(.34, .16, .095), id); c = mix(c, vec3f(.13, .08, .065), step(.86, i2)); c *= .72 + .5 * fb(uv, vec2i(40, 60), 3, 29); let ef = ss(.55, .8, fb(uv + .6, vec2i(5), 5, 39)); c = mix(c, vec3f(.42, .38, .33), ef * .35);
  var o = S(mix(c, mix(vec3f(.26, .24, .2), vec3f(.42, .39, .33), f), mo), mix(.72 + id * .12 + f * .12, .28 + f * .1, mo), mix(.84, .95, mo)); let sp = ss(.72, .76, fb(uv + .15, vec2i(10), 5, 49)) * (1. - mo); o.c = mix(o.c, vec3f(.34, .17, .105) * (.7 + .5 * f), sp); o.h -= sp * .28; o.c *= 1. - .34 * stain(uv + .4, 59); return o; }
fn planks(uv: vec2f) -> S { let b = uv.x * 10.; let i = i32(floor(b)); let id = hi(vec2i(i, 401)); let i2 = hi(vec2i(i, 402)); let bf = fract(b); let gap = 1. - ss(.012, .04, min(bf, 1. - bf)); let kn = cel(vec2f(uv.x + id, uv.y + i2), vec2i(10, 5), 220); let ks = ss(.24, 0., kn.x * .55) * step(.72, kn.z);
  let wa = (fb(vec2f(uv.x, uv.y + id), vec2i(20, 3), 4, 31) - .5) * .03 + ks * .018; let g = vn(vec2f((uv.x + wa) * 230., (uv.y + id) * 5.), vec2i(230, 5), 32); let g2 = vn(vec2f((uv.x + wa * 1.5) * 90., (uv.y + i2) * 3.), vec2i(90, 3), 33); let gr = g * .55 + g2 * .45; var c = mix(vec3f(.12, .085, .055), vec3f(.33, .265, .195), gr * .7 + id * .3); c = mix(c, vec3f(.27, .255, .23) * (.65 + .6 * gr), .35 + .4 * i2); c = mix(c, vec3f(.055, .034, .022), ks * .8);
  var o = S(c * (1. - gap * .92), .62 + gr * .2 + id * .14 - gap * .7 - ks * .06, .84); let ny = abs(fract(uv.y * 2. + .5) - .5) * 1000.; let nx = abs(abs(bf - .5) - .3) * 100.; let nl = ss(4.6, 2.8, length(vec2f(nx * 1.0, ny * .5))); o.c = mix(o.c, vec3f(.05, .03, .022), nl); let ru = ss(.1, .0, abs(abs(bf - .5) - .3)) * ss(.09, .0, fract(uv.y * 2.)) * .5; o.c = mix(o.c, o.c * vec3f(.6, .42, .3), ru); o.c *= 1. - .3 * stain(uv + .6, 60); return o; }
fn corrugated(uv: vec2f) -> S { let n = fb(uv, vec2i(4), 6, 9); let f = fb(uv, vec2i(80), 3, 21); let w = sin(uv.x * 6.28318 * 16.) * .5 + .5; let rs = fb(uv + .2, vec2i(5, 3), 6, 41) * .7 + stain(uv, 61) * .3 + (1. - w) * .06; let r = ss(.52, .66, rs + (f - .5) * .16); let sp = cel(uv, vec2i(26, 20), 230); let z = mix(.33, .47, sp.z * .6 + f * .4); var o = S(vec3f(z, z * 1.015, z * 1.02), w * .92 + f * .02, .34 + .18 * sp.z + .1 * n);
  o.c = mix(o.c, mix(vec3f(.085, .035, .018), vec3f(.26, .115, .05), f * .7 + n * .3), r); o.r = mix(o.r, .92, r); o.h += r * f * .05; let sc = abs(fract(uv.y * 2.) - .5); let sx = abs(fract(uv.x * 4.) - .0625); let s = ss(.011, .006, length(vec2f(sx * .5, (sc - .46) * 1.))); o.c = mix(o.c, vec3f(.16, .15, .14), s); o.h += s * .1; o.c *= .8 + .2 * w; return o; }
fn tiles(uv: vec2f) -> S { let f = fb(uv, vec2i(70), 3, 42); let ry = uv.y * 6.; let row = i32(floor(ry)); let t = fract(ry); let cx = uv.x * 10.; let col = i32(floor(cx)); let id = hi(vec2i(col, row + 500)); let i2 = hi(vec2i(col, row + 900)); let u = fract(cx) - .5; let cv = sqrt(max(1. - pow(abs(u) * 2.1, 2.), 0.)); let edge = t + (id - .5) * .07; let lip = ss(.0, .05, edge); var c = mix(vec3f(.2, .085, .05), vec3f(.4, .2, .12), id * .7 + f * .3); c = mix(c, vec3f(.24, .17, .12), step(.8, i2)); let li = ss(.56, .75, fb(uv + .3, vec2i(7), 5, 43)); c = mix(c, vec3f(.19, .185, .11) * (.7 + .6 * f), li * .6); var o = S(c * mix(.35, 1., cv) * mix(.4, 1., lip), cv * .62 + (1. - t) * .3 * lip + f * .04, .86); return o; }
fn adobe(uv: vec2f) -> S { let n = fb(uv, vec2i(4), 6, 10); let f = fb(uv, vec2i(60), 4, 44); let t = fb(uv, vec2i(12), 4, 54); var o = S(mix(vec3f(.27, .185, .115), vec3f(.45, .335, .225), n * .5 + f * .3 + t * .2), .55 + t * .28 + f * .1, .94); let st = bits(uv, 60, 1.9, .05, 240, 3, .5); if (st.h > .3) { o.c = mix(o.c, vec3f(.48, .38, .22), .65); o.h += .06; } let e = cel(uv + (fb(uv, vec2i(9), 3, 80) - .5) * .05, vec2i(6), 250); let cr = (1. - ss(.004, .03, e.w)) * ss(.46, .66, fb(uv + .8, vec2i(4), 4, 55)); o.c *= 1. - .6 * cr; o.h -= cr * .42; let sp = ss(.68, .71, fb(uv + .1, vec2i(4), 6, 56)); o.c = mix(o.c, vec3f(.25, .17, .11) * (.75 + .5 * f), sp); o.h -= sp * .3; o.c *= 1. - .3 * stain(uv + .7, 62); return o; }
fn burlap(uv: vec2f) -> S { let n = fb(uv, vec2i(5), 5, 63); let q = uv * 150. + (vec2f(fb(uv, vec2i(9), 3, 64), fb(uv, vec2i(9), 3, 65)) - .5) * 3.; let a = abs(sin(q.x * 3.14159)); let b = abs(sin(q.y * 3.14159)); let ov = f32((i32(floor(q.x)) + i32(floor(q.y))) & 1); let th = mix(a * .75 + b * .2, b * .75 + a * .2, ov); let id = hi(vec2i(i32(floor(mix(q.y, q.x, ov))), 640)); var o = S(mix(vec3f(.2, .155, .095), vec3f(.42, .345, .225), th * .6 + id * .25 + n * .15), .3 + th * .22 + n * .4, .95); o.c *= mix(.72, 1.06, ss(.2, .6, n)); return o; }
fn metal(uv: vec2f) -> S { let n = fb(uv, vec2i(4), 6, 66); let f = fb(uv, vec2i(90), 3, 67); let k = fb(uv + .3, vec2i(7), 6, 68) * .7 + stain(uv, 81) * .3; let r = ss(.6, .68, k + (f - .5) * .1); let ch = ss(.55, .6, k + (f - .5) * .1) * (1. - r); var o = S(mix(vec3f(.105, .112, .112), vec3f(.18, .185, .182), n * .7 + f * .3), .72 + f * .05, .76 + f * .06); o.c = mix(o.c, vec3f(.3, .295, .285), ch); o.r = mix(o.r, .42, ch); o.h -= ch * .1; o.c = mix(o.c, mix(vec3f(.075, .03, .016), vec3f(.24, .1, .045), f), r); o.r = mix(o.r, .92, r); o.h = mix(o.h, .5 + f * .3, r); let sc = ss(.93, .97, vn(vec2f(uv.x * 7. + uv.y * 3., uv.y * 260. - uv.x * 20.), vec2i(4096), 82)) * .4; o.c = mix(o.c, vec3f(.26), sc * (1. - r)); return o; }
fn bark(uv: vec2f) -> S { let w = (vec2f(fb(uv, vec2i(5), 4, 83), fb(uv, vec2i(5), 4, 84)) - .5) * .1; let e = cel(uv + w, vec2i(13, 4), 260); let e2 = cel(uv + w * 1.4, vec2i(30, 11), 270); let f = fb(uv, vec2i(90, 30), 4, 85); let fi = ss(0., .22, e.w); let f2 = ss(0., .16, e2.w); var o = S(mix(vec3f(.05, .037, .027), vec3f(.2, .16, .122), fi * .45 + f * .35 + e.z * .2), fi * .55 + f2 * .16 + f * .2, .93); o.c *= mix(.45, 1., fi) * mix(.8, 1., f2); let li = ss(.6, .8, fb(uv + .4, vec2i(8), 5, 86)) * fi; o.c = mix(o.c, vec3f(.17, .185, .115) * (.7 + .6 * f), li * .6); return o; }
`;

const NAMES = ['grass', 'litter', 'mud', 'sand', 'rock', 'snow', 'concrete', 'plaster', 'brick', 'planks', 'corrugated', 'tiles', 'adobe', 'burlap', 'metal', 'bark'];
/** One layer: colour and height out, with the exact height kept aside for the next pass. A pipeline each, so they compile side by side. */
export const paint = (l) => NOISE + TILE + SURF + /* wgsl */`
struct P { layer: u32, size: u32, tile: f32, relief: f32 };
@group(0) @binding(0) var<uniform> P0: P;
@group(0) @binding(1) var oA: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(2) var oH: texture_storage_2d<rg32float, write>;
@compute @workgroup_size(8, 8) fn paint(@builtin(global_invocation_id) g: vec3u) { if (g.x >= P0.size || g.y >= P0.size) { return; } let s = ${NAMES[l]}((vec2f(g.xy) + .5) / f32(P0.size)); let h = clamp(s.h, 0., 1.); textureStore(oA, g.xy, vec4f(sqrt(clamp(s.c, vec3f(0.), vec3f(1.))), h)); textureStore(oH, g.xy, vec4f(s.h, s.r, 0., 0.)); }
`;
/** Slope, roughness and cavity from the height the first pass left. */
export const CARVE = /* wgsl */`
struct P { layer: u32, size: u32, tile: f32, relief: f32 };
@group(0) @binding(0) var<uniform> P0: P;
@group(0) @binding(1) var oN: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(2) var iH: texture_2d<f32>;
fn H(p: vec2i) -> f32 { let s = i32(P0.size); return textureLoad(iH, ((p % s) + s) % s, 0).r; }
@compute @workgroup_size(8, 8) fn carve(@builtin(global_invocation_id) g: vec3u) { if (g.x >= P0.size || g.y >= P0.size) { return; } let p = vec2i(g.xy); let m = P0.tile / f32(P0.size); let k = P0.relief / m; let h = H(p);
  let dx = (H(p + vec2i(1, 0)) - H(p - vec2i(1, 0))) * .5 + (H(p + vec2i(1, 1)) - H(p + vec2i(-1, 1)) + H(p + vec2i(1, -1)) - H(p + vec2i(-1, -1))) * .25; let dy = (H(p + vec2i(0, 1)) - H(p - vec2i(0, 1))) * .5 + (H(p + vec2i(1, 1)) - H(p + vec2i(1, -1)) + H(p + vec2i(-1, 1)) - H(p + vec2i(-1, -1))) * .25;
  var sl = vec2f(dx, dy) * .5 * k; let L = length(sl); sl *= min(1., 1.7 / max(L, 1e-4)); let n = normalize(vec3f(-sl, 1.));
  var oc = 0.; for (var i = 0; i < 8; i++) { let a = f32(i) * .7854 + .3; let d = vec2f(cos(a), sin(a)); var mx = 0.; for (var r = 2.; r < 30.; r *= 1.9) { let q = r * f32(P0.size) / 1024.; mx = max(mx, (H(p + vec2i(round(d * q))) - h) * P0.relief / (max(q, 1.) * m)); } oc += mx / sqrt(1. + mx * mx); }
  let ao = clamp(1. - oc / 8. * 1.15, .12, 1.); textureStore(oN, g.xy, vec4f(n.xy * .5 + .5, clamp(textureLoad(iH, p, 0).g, .04, 1.), ao)); }
`;
/** Half-size copies. k 0: colour kept as a square root. 1: normals, where lost slope turns into roughness. 2: plain. */
export const MIP = /* wgsl */`
@group(0) @binding(0) var s: texture_2d<f32>;
@group(0) @binding(1) var o: texture_storage_2d<FORMAT, write>;
@compute @workgroup_size(8, 8) fn mip(@builtin(global_invocation_id) g: vec3u) { let z = textureDimensions(o); if (g.x >= z.x || g.y >= z.y) { return; } let m = vec2i(textureDimensions(s)) - 1; let p = vec2i(g.xy) * 2; let a = textureLoad(s, min(p, m), 0); let b = textureLoad(s, min(p + vec2i(1, 0), m), 0); let c = textureLoad(s, min(p + vec2i(0, 1), m), 0); let d = textureLoad(s, min(p + vec2i(1, 1), m), 0); textureStore(o, g.xy, FOLD(a, b, c, d)); }
fn sq(v: vec4f) -> vec4f { return vec4f(v.rgb * v.rgb, v.a); }
fn rootly(a: vec4f, b: vec4f, c: vec4f, d: vec4f) -> vec4f { let v = (sq(a) + sq(b) + sq(c) + sq(d)) * .25; return vec4f(sqrt(v.rgb), v.a); }
fn up(v: vec4f) -> vec3f { let n = v.xy * 2. - 1.; return vec3f(n, sqrt(max(1. - dot(n, n), 0.))); }
fn slopes(a: vec4f, b: vec4f, c: vec4f, d: vec4f) -> vec4f { let v = (a + b + c + d) * .25; let n = (up(a) + up(b) + up(c) + up(d)) * .25; let l = length(n); let r = v.b; return vec4f(n.xy / max(l, 1e-3) * .5 + .5, sqrt(clamp(r * r + (1. - l) * .85, 0., 1.)), v.a); }
fn plain(a: vec4f, b: vec4f, c: vec4f, d: vec4f) -> vec4f { return (a + b + c + d) * .25; }
`;

/** Leaves and needles, drawn one by one into the atlas as shapes with their own tilt. a: centre, half length, half width; b: angle, kind, shade, layer. */
export const LEAF = NOISE + /* wgsl */`
struct O { @builtin(position) p: vec4f, @location(0) q: vec2f, @location(1) @interpolate(flat) b: vec4f, @location(2) @interpolate(flat) t: vec3f, @location(3) @interpolate(flat) cell: vec4f };
@vertex fn leafV(@builtin(vertex_index) v: u32, @location(0) a: vec4f, @location(1) b: vec4f, @location(2) t: vec4f) -> O { let q = vec2f(f32((v << 1u) & 2u), f32(v & 2u)) - 1.; let k = vec2f(select(-1., 1., v == 1u || v == 2u || v == 4u), select(-1., 1., v == 2u || v == 4u || v == 5u)); let c = cos(b.x); let s = sin(b.x); let e = k * a.zw * 1.04; let w = a.xy + vec2f(e.x * c - e.y * s, e.x * s + e.y * c); let cell = vec2f(t.w % 2., floor(t.w * .5)); let u = (cell + clamp(w, vec2f(0.), vec2f(1.))) * .5; _ = q;
  return O(vec4f(u.x * 2. - 1., 1. - u.y * 2., b.w, 1.), k * 1.04, b, t.rgb, vec4f(cell * .5, cell * .5 + .5)); }
struct T { @location(0) c: vec4f, @location(1) n: vec4f };
@fragment fn leafF(i: O) -> T { let q = i.q; if (max(abs(q.x), abs(q.y)) >= 1.) { discard; } let c = cos(i.b.x); let s = sin(i.b.x); let k = i.b.y; var w = 1.; var n = vec3f(0., 0., 1.); var col = i.t * i.b.z; let id = fract(i.b.w * 917.3 + i.b.x);
  if (k < .5) { w = sqrt(max(1. - q.x * q.x * q.x * q.x, 0.)); if (abs(q.y) > w) { discard; } n = normalize(vec3f(0., q.y * .85, .55)); col *= .75 + .5 * (1. - abs(q.y)) + .15 * q.x; }                // needle
  else if (k < 1.5) { w = sqrt(max(1. - q.x * q.x, 0.)) * (1. - .28 * q.x) * (.93 + .07 * abs(sin(q.x * 21.))); if (abs(q.y) > w) { discard; } let y = q.y / max(w, .01); let v = abs(fract((q.x * 3.2 - abs(y) * 1.5) + .5) - .5); let mid = 1. - ss(.02, .09, abs(y)); col *= .82 + .22 * id + .1 * v; col = mix(col, col * vec3f(1.5, 1.45, 1.2), max(mid * .6, ss(.1, .02, v) * .28)); n = normalize(vec3f((id - .5) * 1.3 + q.x * .3, sign(y) * .32 + (fract(id * 7.1) - .5) * 1.2, 1.)); }                                                                                       // leaf
  else { if (abs(q.y) > 1. - .35 * (q.x * .5 + .5)) { discard; } n = normalize(vec3f(0., q.y, .45)); let g = vnoise(vec2f(q.x * 24. + id * 50., q.y * 3.)); col *= .65 + .6 * g; }                       // twig
  let m = vec3f(n.x * c - n.y * s, n.x * s + n.y * c, n.z); return T(vec4f(sqrt(max(col, vec3f(0.))), 1.), vec4f(m.xy * .5 + .5, select(1., 0., k > 1.5), 1.)); }
`;
/** One scan, as tools/pack.js left it, into the engine's two layers. c: colour. d: slope across, slope up, height, then roughness and cavity at half size. */
export const SCAN = /* wgsl */`
@group(0) @binding(0) var c: texture_2d<f32>;
@group(0) @binding(1) var d: texture_2d<f32>;
@group(0) @binding(2) var oA: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(3) var oN: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn scan(@builtin(global_invocation_id) g: vec3u) { let z = textureDimensions(oA); if (g.x >= z.x || g.y >= z.y) { return; } let N = i32(textureDimensions(c).x); let r = max(1, N / i32(z.x)); let p = vec2i(g.xy) * r; var a = vec4f(0.); var n = vec2f(0.);
  for (var j = 0; j < r; j++) { for (var i = 0; i < r; i++) { let q = p + vec2i(i, j); let k = textureLoad(c, q, 0).rgb; a += vec4f(k * k, textureLoad(d, q + vec2i(0, N), 0).r); n += vec2f(textureLoad(d, q, 0).r, textureLoad(d, q + vec2i(N, 0), 0).r); } } a /= f32(r * r); n /= f32(r * r);
  let h = N / 2; let f = (vec2f(p) + .5 * f32(r)) * .5 - .5; let b = vec2i(floor(f)); let t = f - floor(f); var m = vec2f(0.); for (var i = 0; i < 4; i++) { let e = vec2i(i & 1, i >> 1u); let q = (b + e + h) % h + N; let w = mix(1. - t, t, vec2f(e)); m += vec2f(textureLoad(d, q, 0).r, textureLoad(d, q + vec2i(h, 0), 0).r) * w.x * w.y; }
  textureStore(oA, g.xy, vec4f(sqrt(a.rgb), a.a)); textureStore(oN, g.xy, vec4f(n, clamp(m.x, .04, 1.), m.y)); }
`;
/** A real gun's two pictures, as tools/models.js left them. c: colour. d: slope across, slope up; then roughness, metal and cavity at half size. */
export const GUNSCAN = /* wgsl */`
@group(0) @binding(0) var c: texture_2d<f32>;
@group(0) @binding(1) var d: texture_2d<f32>;
@group(0) @binding(2) var oA: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(3) var oN: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn gunscan(@builtin(global_invocation_id) g: vec3u) { let z = textureDimensions(oA); if (g.x >= z.x || g.y >= z.y) { return; } let N = i32(textureDimensions(c).x); let r = max(1, N / i32(z.x)); let p = vec2i(g.xy) * r; var a = vec3f(0.); var n = vec2f(0.);
  for (var j = 0; j < r; j++) { for (var i = 0; i < r; i++) { let q = p + vec2i(i, j); let k = textureLoad(c, q, 0).rgb; a += k * k; n += vec2f(textureLoad(d, q, 0).r, textureLoad(d, q + vec2i(N, 0), 0).r); } } a /= f32(r * r); n /= f32(r * r);
  let h = N / 2; let f = (vec2f(p) + .5 * f32(r)) * .5 - .5; let b = vec2i(floor(f)); let t = f - floor(f); var m = vec3f(0.); for (var i = 0; i < 4; i++) { let e = vec2i(i & 1, i >> 1u); let q = clamp(b + e, vec2i(0), vec2i(h - 1)) + vec2i(0, N); let w = mix(1. - t, t, vec2f(e)); m += vec3f(textureLoad(d, q, 0).r, textureLoad(d, q + vec2i(h, 0), 0).r, textureLoad(d, q + vec2i(N, 0), 0).r) * w.x * w.y; }
  textureStore(oA, g.xy, vec4f(sqrt(a), m.y)); textureStore(oN, g.xy, vec4f(n, m.x, m.z)); }
`;
/** The scanned leaf sheet, weighed by what it covers, ready for the same finishing as the painted one. */
export const LEAFSCAN = /* wgsl */`
@group(0) @binding(0) var c: texture_2d<f32>;
@group(0) @binding(1) var d: texture_2d<f32>;
@group(0) @binding(2) var oA: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(3) var oN: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn leafscan(@builtin(global_invocation_id) g: vec3u) { let z = textureDimensions(oA); if (g.x >= z.x || g.y >= z.y) { return; } let N = i32(textureDimensions(c).x); let r = max(1, N / i32(z.x)); let p = vec2i(g.xy) * r; var a = vec4f(0.); var n = vec4f(0.);
  for (var j = 0; j < r; j++) { for (var i = 0; i < r; i++) { let q = p + vec2i(i, j); let w = textureLoad(d, q + vec2i(0, N), 0).r; a += vec4f(textureLoad(c, q, 0).rgb, 1.) * w; n += vec4f(textureLoad(d, q, 0).r, textureLoad(d, q + vec2i(N, 0), 0).r, textureLoad(d, q + vec2i(N, N), 0).r, 1.) * w; } } let k = 1. / f32(r * r); textureStore(oA, g.xy, a * k); textureStore(oN, g.xy, n * k); }
`;
/** Bark fills its own quarter of the atlas from the bark surface. */
export const PULL = /* wgsl */`
@group(0) @binding(0) var s: texture_2d<f32>;
@group(0) @binding(1) var o: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(2) var<uniform> u: vec4f; // first level, normals, bark
@group(0) @binding(3) var bk: texture_2d<f32>;
fn dec(v: vec4f) -> vec4f { if (u.y > .5) { return v; } return vec4f(v.rgb * v.rgb, v.a); }
fn enc(v: vec4f) -> vec4f { if (u.y > .5) { return v; } return vec4f(sqrt(max(v.rgb, vec3f(0.))), v.a); }
// Coverage-weighted halves: clear texels carry no colour of their own.
@compute @workgroup_size(8, 8) fn pull(@builtin(global_invocation_id) g: vec3u) { let z = textureDimensions(o); if (g.x >= z.x || g.y >= z.y) { return; } let p = vec2i(g.xy);
  if (u.x > .5) { if (g.x * 2u >= z.x && g.y * 2u >= z.y) { let b = textureLoad(bk, vec2i((vec2f(g.xy) * 2. / vec2f(z) - 1.) * vec2f(textureDimensions(bk))), 0); if (u.y > .5) { textureStore(o, p, vec4f(b.xy, 0., 1.)); } else { textureStore(o, p, vec4f(b.rgb, 1.)); } return; } let v = textureLoad(s, p, 0); let a = max(v.a, 1e-3); textureStore(o, p, select(vec4f(0.), vec4f(v.rgb / a, v.a), v.a > .002)); return; }
  var t = vec4f(0.); for (var j = 0; j < 2; j++) { for (var i = 0; i < 2; i++) { let v = textureLoad(s, p * 2 + vec2i(i, j), 0); let d = dec(v); t += vec4f(d.rgb * d.a, d.a); } } let a = t.a * .25; textureStore(o, p, select(vec4f(0.), enc(vec4f(t.rgb / max(t.a, 1e-4), a)), a > .0005)); }
`;
/** Coarse to fine: clear texels take the colour of the nearest leaf, so no mip has a dark rim. */
export const PUSH = /* wgsl */`
@group(0) @binding(0) var s: texture_2d<f32>;
@group(0) @binding(1) var o: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(2) var<uniform> u: vec4f; // level, last
@group(0) @binding(3) var c: texture_2d<f32>;
@compute @workgroup_size(8, 8) fn push(@builtin(global_invocation_id) g: vec3u) { let z = textureDimensions(o); if (g.x >= z.x || g.y >= z.y) { return; } let p = vec2i(g.xy); let v = textureLoad(s, p, 0); var r = v.rgb; if (u.y < .5) { let k = textureLoad(c, p / 2, 0); r = mix(k.rgb, v.rgb, clamp(v.a * 6., 0., 1.)); } textureStore(o, p, vec4f(r, min(1., v.a * (1. + u.x * .16)))); }
`;

/** Billows for the clouds: a wrapping cube of cell noise and value noise. */
export const CUBE = /* wgsl */`
@group(0) @binding(0) var o: texture_storage_3d<rgba8unorm, write>;
fn h3(p: vec3i, n: i32, s: i32) -> f32 { let q = ((p % n) + n) % n; var h = u32(q.x) * 374761393u + u32(q.y) * 668265263u + u32(q.z) * 2147483647u + u32(s) * 1103515245u; h = (h ^ (h >> 13u)) * 1274126177u; h = (h ^ (h >> 16u)) * 2654435761u; return f32(h ^ (h >> 15u)) * 2.3283064e-10; }
fn v3(p: vec3f, n: i32, s: i32) -> f32 { let c = floor(p); var f = p - c; f = f * f * (3. - 2. * f); let i = vec3i(c); var r = array<f32, 4>(); for (var k = 0; k < 4; k++) { let d = vec3i(0, k & 1, k >> 1u); r[k] = mix(h3(i + d, n, s), h3(i + d + vec3i(1, 0, 0), n, s), f.x); } return mix(mix(r[0], r[1], f.y), mix(r[2], r[3], f.y), f.z); }
fn w3(p: vec3f, n: i32, s: i32) -> f32 { let c = vec3i(floor(p)); var m = 9.; for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let q = c + vec3i(x, y, z); let d = vec3f(q) + vec3f(h3(q, n, s), h3(q, n, s + 1), h3(q, n, s + 2)) - p; m = min(m, dot(d, d)); } } } return 1. - clamp(sqrt(m), 0., 1.); }
@compute @workgroup_size(4, 4, 4) fn cube(@builtin(global_invocation_id) g: vec3u) { let z = f32(textureDimensions(o).x); let p = (vec3f(g) + .5) / z; let pf = v3(p * 4., 4, 1) * .5 + v3(p * 8., 8, 2) * .27 + v3(p * 16., 16, 3) * .15 + v3(p * 32., 32, 4) * .08; let w = w3(p * 4., 4, 10) * .6 + w3(p * 8., 8, 20) * .28 + w3(p * 16., 16, 30) * .12; let d = w3(p * 8., 8, 40) * .55 + w3(p * 16., 16, 50) * .3 + w3(p * 32., 32, 60) * .15; textureStore(o, g, vec4f(clamp((pf - (1. - w)) / max(w, .05) * .55 + .45, 0., 1.), w, d, pf)); }
`;
