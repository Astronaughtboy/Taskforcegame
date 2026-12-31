// Every sound in the game, synthesised into short buffers. A generator, so that it can run on a worker in one go or between frames.
import { rng } from './core.js';

export const SR = 32000;
const buf = (sec) => new Float32Array(Math.floor(sec * SR));
const lp = (d, f0, f1 = f0) => { let y = 0; const n = d.length; for (let i = 0; i < n; i++) { const f = f0 * Math.pow(f1 / f0, i / n), a = 1 - Math.exp(-6.283 * f / SR); y += a * (d[i] - y); d[i] = y; } return d; };
const hp = (d, f) => { let y = 0; const a = 1 - Math.exp(-6.283 * f / SR); for (let i = 0; i < d.length; i++) { y += a * (d[i] - y); d[i] -= y; } return d; };
const noise = (sec, r, env) => { const d = buf(sec); for (let i = 0; i < d.length; i++) d[i] = (r() * 2 - 1) * env(i / SR); return d; };
const add = (a, b, g = 1, at = 0) => { const o = Math.floor(at * SR); for (let i = 0; i < b.length && i + o < a.length; i++) a[i + o] += b[i] * g; return a; };
const norm = (d, p = 0.9) => { let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); if (m > 0) for (let i = 0; i < d.length; i++) d[i] *= p / m; const f = Math.min(240, d.length); for (let i = 0; i < f; i++) d[d.length - 1 - i] *= i / f; return d; };
const drive = (d, k) => { for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * k); return d; };
const tone = (sec, f0, f1, env) => { const d = buf(sec); let p = 0; for (let i = 0; i < d.length; i++) { const t = i / SR; p += 6.283 * f0 * Math.pow(f1 / f0, t / sec) / SR; d[i] = Math.sin(p) * env(t); } return d; };
const ex = (k) => (t) => Math.exp(-t * k);

function shot(r, o) { const d = buf(o.len); add(d, hp(noise(0.03, r, ex(170)), 1800), o.crack); add(d, lp(noise(0.24, r, ex(o.body)), o.f, o.f * 0.22), 1.6); add(d, tone(0.2, o.th, o.th * 0.36, ex(23)), o.thump); add(d, lp(noise(o.len, r, (t) => Math.exp(-t * o.tail) * Math.min(t * 60, 1)), 1500, 240), o.tg); add(d, lp(noise(0.12, r, ex(40)), 900), 0.35, 0.075 + r() * 0.02); return norm(drive(d, 1.7), 0.94); }
function far(r, o) { const d = buf(1.7); add(d, lp(noise(1.7, r, (t) => Math.exp(-t * 3.4) * Math.min(t * 90, 1)), 620, 130), 2.4); add(d, tone(0.32, o.th * 0.8, 38, ex(11)), 0.8); add(d, lp(noise(0.8, r, ex(6)), 380, 120), 0.8, 0.24 + r() * 0.1); return norm(d, 0.85); }
const GUN = { ar: { crack: 0.85, body: 27, f: 3400, th: 125, thump: 1.1, tail: 6.5, tg: 0.85, len: 0.85 }, car: { crack: 1, body: 33, f: 4300, th: 150, thump: 0.8, tail: 7.5, tg: 0.7, len: 0.75 }, smg: { crack: 0.6, body: 42, f: 3000, th: 165, thump: 0.6, tail: 11, tg: 0.42, len: 0.5 }, sg: { crack: 0.8, body: 17, f: 2500, th: 92, thump: 1.6, tail: 5, tg: 1, len: 1.05 }, dmr: { crack: 1.15, body: 19, f: 3700, th: 104, thump: 1.4, tail: 4.2, tg: 1.05, len: 1.25 }, lmg: { crack: 0.85, body: 25, f: 3000, th: 112, thump: 1.25, tail: 6, tg: 0.9, len: 0.9 }, pis: { crack: 0.7, body: 38, f: 3100, th: 185, thump: 0.7, tail: 10, tg: 0.5, len: 0.5 }, rl: { crack: 0.3, body: 6, f: 2100, th: 82, thump: 1, tail: 3, tg: 1.3, len: 1.3 }, br: { crack: 1.05, body: 22, f: 3300, th: 108, thump: 1.45, tail: 5, tg: 1, len: 1.05 }, amr: { crack: 1.25, body: 14, f: 3000, th: 84, thump: 1.9, tail: 3.2, tg: 1.2, len: 1.6 }, smg45: { crack: 0.5, body: 34, f: 2300, th: 128, thump: 1, tail: 10, tg: 0.45, len: 0.55 }, pis45: { crack: 0.75, body: 30, f: 2600, th: 132, thump: 1.25, tail: 8, tg: 0.6, len: 0.65 } };
/** Suppressed: the blast is gone; what is left is gas, action and a short thud. */
function sup(r) { const d = buf(0.34); add(d, lp(noise(0.16, r, ex(44)), 1500, 420), 1.5); add(d, tone(0.12, 150, 62, ex(34)), 0.75); add(d, hp(noise(0.02, r, ex(210)), 2400), 0.28); add(d, hp(lp(noise(0.05, r, ex(80)), 3200), 700), 0.3, 0.035); return norm(drive(d, 1.3), 0.62); }

/** Fills o with raw, wind, rain, pad and motors. */
export function* synth(o) {
  const r = rng(1234), B = o.raw = {}; const set = (k, ...v) => { B[k] = v; };
  yield;
  for (const k in GUN) { set('g_' + k, shot(r, GUN[k]), shot(r, GUN[k]), shot(r, GUN[k])); set('f_' + k, far(r, GUN[k]), far(r, GUN[k])); yield; }
  yield;
  set('sup', sup(r), sup(r), sup(r)); const boom = () => { const d = buf(2.6); add(d, hp(noise(0.05, r, ex(60)), 500), 0.8); add(d, lp(noise(2.6, r, (t) => Math.exp(-t * 2.4)), 1700, 90), 2.8); add(d, tone(0.9, 78, 26, ex(5)), 1.7); add(d, lp(noise(1.7, r, (t) => Math.exp(-t * 3) * Math.min(1, t * 4)), 700, 200), 0.8, 0.3); return norm(drive(d, 2.1)); }; set('boom', boom(), boom()); set('boomfar', norm(lp(boom(), 300, 90), 0.9));
  yield;
  const step = (f, q, g2, crunch) => { const d = buf(0.24); add(d, lp(noise(0.24, r, (t) => Math.exp(-t * q) * Math.min(1, t * 300)), f, f * 0.4), 1.4); add(d, tone(0.08, 95, 48, ex(38)), g2); if (crunch) for (let i = 0; i < crunch; i++) add(d, hp(noise(0.02, r, ex(260)), 1300), 0.22 * r(), r() * 0.12); return norm(d, 0.7); }; const four = (...a) => [0, 1, 2, 3].map(() => step(...a));
  yield;
  set('s_grass', ...four(1500, 26, 0.5, 5)); set('s_dirt', ...four(900, 30, 0.8, 3)); set('s_gravel', ...four(2300, 25, 0.45, 13)); set('s_snow', ...four(2700, 17, 0.25, 17)); set('s_stone', ...four(1900, 42, 0.6, 2)); set('s_wood', ...four(750, 27, 1.2, 1)); set('s_metal', ...four(2700, 21, 0.8, 1));
  yield;
  const im = (f, q, ring) => { const d = buf(0.32); add(d, lp(noise(0.2, r, ex(q)), f, f * 0.4), 1.2); if (ring) { add(d, tone(0.3, ring * (0.9 + r() * 0.3), ring * 0.95, ex(17)), 0.34); add(d, tone(0.2, ring * 2.63, ring * 2.6, ex(26)), 0.16); } return norm(d, 0.72); }; const three = (...a) => [0, 1, 2].map(() => im(...a));
  yield;
  set('i_dirt', ...three(1100, 34)); set('i_snow', ...three(1700, 28)); set('i_stone', ...three(3600, 55)); set('i_wood', ...three(1300, 42, 260)); set('i_metal', ...three(3400, 46, 1150)); set('flesh', ...three(720, 36));
  yield;
  // A spent case landing: brass rings high and bright, a plastic hull only clacks.
  const brass = (f) => { const d = buf(0.22); add(d, tone(0.2, f, f * 0.995, ex(26)), 0.55); add(d, tone(0.16, f * 1.51, f * 1.5, ex(36)), 0.3); add(d, tone(0.1, f * 2.32, f * 2.3, ex(48)), 0.16); add(d, hp(noise(0.008, r, ex(500)), 3000), 0.3); return norm(d, 0.45); };
  set('brass', brass(4100), brass(4700), brass(5300));
  const hull = (f) => { const d = buf(0.14); add(d, lp(noise(0.05, r, ex(120)), f, f * 0.5), 1.2); add(d, tone(0.07, f * 0.33, f * 0.3, ex(60)), 0.4); return norm(d, 0.45); };
  set('hull', hull(1900), hull(2400));
  const click = (parts) => { const d = buf(0.36); for (const [at, f, g2] of parts) { add(d, hp(lp(noise(0.05, r, ex(95)), f), 240), g2, at); add(d, tone(0.045, f * 0.42, f * 0.32, ex(75)), g2 * 0.3, at); } return norm(d, 0.55); };
  yield;
  set('magout', click([[0, 2300, 0.9], [0.09, 1500, 0.5]])); set('magin', click([[0, 1500, 0.8], [0.07, 2700, 1]])); set('bolt', click([[0, 2500, 0.8], [0.13, 3000, 1]])); set('pump', click([[0, 1700, 0.9], [0.15, 2100, 1]])); set('shell', click([[0, 1900, 0.8]])); set('dry', click([[0, 3100, 0.6]])); set('swap', click([[0, 1200, 0.5], [0.1, 1700, 0.4]])); set('pin', click([[0, 3600, 0.6], [0.07, 3100, 0.4]])); set('clink', click([[0, 2700, 1], [0.05, 2200, 0.3]]));
  yield;
  set('cloth', norm(lp(noise(0.32, r, (t) => Math.sin(Math.min(t / 0.32, 1) * 3.14)), 900), 0.4)); set('throw', norm(lp(noise(0.24, r, (t) => Math.sin(Math.min(t / 0.24, 1) * 3.14)), 1500, 600), 0.45)); set('swish', ...[0, 1, 2].map((i) => norm(hp(lp(noise(0.2, r, (t) => Math.sin(Math.min(t / 0.2, 1) * 3.14) ** 3), 2600 + i * 500, 1100), 500), 0.5))); set('stab', ...[0, 1].map(() => { const d = buf(0.3); add(d, lp(noise(0.2, r, ex(30)), 850, 260), 1.3); add(d, hp(noise(0.05, r, ex(70)), 1700), 0.4, 0.004); add(d, tone(0.12, 120, 58, ex(30)), 0.7); add(d, lp(noise(0.16, r, (t) => Math.sin(Math.min(t / 0.16, 1) * 3.14)), 1500, 700), 0.25, 0.1); return norm(d, 0.7); })); set('hiss', norm(lp(noise(3, r, (t) => Math.exp(-t * 0.9)), 3200, 1400), 0.5)); set('whizz', ...[0, 1, 2].map(() => norm(hp(lp(noise(0.13, r, (t) => Math.sin(Math.min(t / 0.13, 1) * 3.14) ** 2), 5200, 1500), 900), 0.62))); set('crack', ...[0, 1, 2].map(() => { const d = buf(0.2); add(d, hp(noise(0.012, r, ex(420)), 2200), 1.5); add(d, hp(lp(noise(0.16, r, ex(34)), 3400, 900), 500), 0.5, 0.004); return norm(drive(d, 1.6), 0.8); })); set('collapse', norm(lp(noise(1.7, r, (t) => Math.exp(-t * 2.2) * (0.6 + 0.4 * Math.sin(t * 61))), 1100, 190), 0.85)); set('tree', norm(add(lp(noise(2, r, (t) => Math.min(t * 0.8, 1) * Math.exp(-Math.max(t - 1.2, 0) * 6)), 1500, 700), tone(0.4, 92, 46, ex(9)), 1.3, 1.35), 0.8));
  yield;
  const beep = (fs, dur, q = 14) => { const d = buf(dur * fs.length + 0.12); fs.forEach((f, i) => add(d, tone(dur + 0.1, f, f, (t) => Math.min(t * 200, 1) * Math.exp(-t * q)), 0.6, i * dur)); return norm(lp(d, 3400), 0.45); };
  yield;
  // A grunt through clenched teeth: a falling voice with two throat resonances and a little breath.
  const grunt = (f0, len) => { const v = buf(len); let ph = 0; for (let i = 0; i < v.length; i++) { const k = i / v.length; ph = (ph + f0 * (1 - 0.35 * k) * (1 + (r() - 0.5) * 0.08) / SR) % 1; v[i] = (ph * 2 - 1) * Math.min(1, k * 14) * Math.pow(1 - k, 1.4); } const low = hp(lp(Float32Array.from(v), 750), 300), mid = hp(lp(Float32Array.from(v), 1500), 900), d = buf(len); add(d, low, 1.6); add(d, mid, 1.1); add(d, lp(v, 260), 0.7); add(d, hp(lp(noise(len, r, (t) => Math.sin(Math.min(t / len, 1) * 3.14)), 2200), 500), 0.18); return norm(drive(d, 1.8), 0.6); };
  set('grunt', grunt(128, 0.34), grunt(112, 0.46), grunt(140, 0.26));
  set('hit', norm(add(hp(noise(0.035, r, ex(130)), 1500), tone(0.05, 1500, 1050, ex(65)), 0.6), 0.5)); set('head', norm(tone(0.13, 2300, 1800, ex(32)), 0.5)); set('kill', beep([620, 930], 0.075, 18)); set('ui', beep([880], 0.05, 40)); set('ok', beep([520, 780], 0.08)); set('radio', norm(add(beep([1050, 1050], 0.07, 25), lp(noise(0.2, r, ex(12)), 2200), 0.25), 0.4)); set('cap', beep([392, 523, 659], 0.14, 7)); set('lost', beep([440, 330, 262], 0.15, 7)); set('win', beep([392, 523, 659, 784], 0.2, 4)); set('lose', beep([392, 349, 311, 262], 0.24, 4)); set('hurt', norm(lp(noise(0.22, r, ex(16)), 520, 180), 0.8)); set('heart', norm(add(tone(0.36, 62, 42, ex(18)), tone(0.2, 56, 40, ex(18)), 0.7, 0.17), 0.8));
  yield;
  const wind = buf(13); { let a = 0, b = 0; for (let i = 0; i < wind.length; i++) { a += (r() * 2 - 1 - a) * 0.09; b += (a - b) * 0.12; const t = i / wind.length * 6.283; wind[i] = b * (0.62 + 0.22 * Math.sin(t * 2 + 1) + 0.16 * Math.sin(t * 5 + 2)); } const n = SR; for (let i = 0; i < n; i++) { const k = i / n; wind[i] = wind[i] * k + wind[wind.length - n + i] * (1 - k); } } o.wind = norm(wind.slice(0, wind.length - SR), 0.5);
  yield;
  // Rain: a steady wash with single drops in it, looped with a crossfade like the wind.
  yield;
  const rain = lp(hp(noise(6, r, () => 1), 500), 6500); for (let i = 0; i < 900; i++) add(rain, hp(noise(0.012, r, ex(330)), 1600), 0.25 + r() * 0.8, r() * 5.9); { const n = SR; for (let i = 0; i < n; i++) { const k = i / n; rain[i] = rain[i] * k + rain[rain.length - n + i] * (1 - k); } } o.rain = norm(rain.slice(0, rain.length - SR), 0.6);
  yield;
  const roll = (near) => { const d = buf(5.5); if (near) { add(d, hp(noise(0.5, r, (t) => Math.exp(-t * 9) * (0.4 + 0.6 * Math.abs(Math.sin(t * 90 + Math.sin(t * 37) * 3)))), 700), 1.1); add(d, lp(noise(1.4, r, ex(3.2)), 1500, 160), 2.4, 0.03); } for (let i = 0; i < 6; i++) add(d, lp(noise(2.4, r, (t) => Math.min(t * 5, 1) * Math.exp(-t * 2)), 260, 70), 1.5 + r(), 0.1 + r() * 2.6); add(d, tone(3, 46, 30, (t) => Math.min(t * 3, 1) * Math.exp(-t * 1.3)), 0.5, 0.15); return norm(drive(d, 1.4), 0.9); }; set('thunder', roll(true), roll(true)); set('thunderfar', roll(false), roll(false));
  yield;
  // Engines: two-second loops whose every part repeats a whole number of times, so the join is silent.
  yield;
  const peak = (d, p) => { let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); for (let i = 0; i < d.length; i++) d[i] *= p / m; return d; }; // norm() fades the tail, which a loop must not do
  yield;
  const motor = (f0, H, rough, nf, ng) => { const n = SR * 2, d = new Float32Array(n), ns = lp(hp(noise(2.5, r, () => 1), 60), nf); for (let i = 0; i < n; i++) { const t = i / SR; let v = 0; for (let h = 0; h < H.length; h++) v += Math.sin(6.2832 * f0 * (h + 1) * 0.5 * t + h * h * 1.3) * H[h]; const k = 0.62 + 0.38 * Math.sin(6.2832 * f0 * t); let w = ns[i]; if (i < SR / 2) { const q = i / (SR / 2); w = w * q + ns[n + i] * (1 - q); } d[i] = Math.tanh(v * (1 + rough * Math.sin(6.2832 * f0 * 0.25 * t))) + w * k * ng; } return peak(d, 0.7); };
  yield;
  const rotorL = () => { const n = SR * 2, d = new Float32Array(n), ns = lp(noise(2, r, () => 1), 700, 700), hs = hp(lp(noise(2, r, () => 1), 3000, 3000), 900), T = n / 22; for (let i = 0; i < n; i++) { const t = i / SR, p = (i % T) / T, e = Math.exp(-p * 7) * Math.min(1, p * 26); d[i] = ns[i] * (e * 3 + 0.25) + Math.sin(6.2832 * 62 * t) * e * 0.7 + hs[i] * 0.09 + Math.sin(6.2832 * 930 * t) * 0.022 + Math.sin(6.2832 * 1410 * t) * 0.012; } return peak(d, 0.8); };
  yield;
  o.motors = { car: motor(44, [0.5, 1, 0.45, 0.6, 0.28, 0.25, 0.14, 0.1], 0.12, 1500, 0.8), tank: motor(26, [0.8, 1, 0.8, 0.55, 0.5, 0.35, 0.3, 0.2, 0.16], 0.25, 2300, 1.5), heli: rotorL() };
  yield;
  const pad = buf(24); for (const [f, g2, ph] of [[55, 0.5, 0], [82.5, 0.3, 1], [110.2, 0.24, 2], [130.9, 0.16, 3], [164.6, 0.12, 4.2]]) { const F = Math.round(f * 24) / 24; for (let i = 0; i < pad.length; i++) { const t = i / SR; pad[i] += Math.sin(6.283 * F * t + ph) * g2 * (0.5 + 0.5 * Math.sin(6.283 * t / 24 * (1 + (ph | 0)) + ph)); } } o.pad = norm(lp(pad, 700), 0.5);
  yield;
}
