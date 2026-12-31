// The sky over one match. Everything here follows from a seed and the time played, so every machine
// in a match sees the same front arrive and the same lightning without being told twice.
import { clamp, rng, smooth, noise2 } from './core.js';
import { MAP } from './maps.js';

/** cloud: how much sun is lost; rain: how hard it falls; fog: times the usual haze; wind: times the usual; st: storm. */
const KIND = {
  clear: { cloud: 0.05, rain: 0, fog: 1, wind: 0.9, st: 0 },
  cloudy: { cloud: 0.78, rain: 0, fog: 1.3, wind: 1.15, st: 0 },
  fog: { cloud: 0.72, rain: 0, fog: 6, wind: 0.45, st: 0 },
  rain: { cloud: 0.92, rain: 0.62, fog: 2.3, wind: 1.35, st: 0 },
  storm: { cloud: 1, rain: 1, fog: 3.1, wind: 2.1, st: 1 },
};
const NEXT = { clear: [['cloudy', 5], ['fog', 1.5]], cloudy: [['rain', 4], ['storm', 2.5], ['fog', 1.8], ['clear', 1.7]], fog: [['cloudy', 2], ['clear', 1.5], ['rain', 2]], rain: [['storm', 3], ['cloudy', 3], ['fog', 1]], storm: [['rain', 4], ['cloudy', 2]] };
export const SKIES = [['dynamic', 'Changing', 'Clear, fog, rain and storms'], ['clear', 'Clear', 'Good light all match'], ['rain', 'Rain', 'Wet, grey, harder to hear'], ['storm', 'Storm', 'Lightning and high wind'], ['fog', 'Fog', 'Short sight lines']];
/** Metres a second for a wind of 1 in the table above. */
export const WIND = 3.3;
const SLOT = 8; // seconds; at most one lightning strike in each

export class Weather {
  constructor() { this.v = { ...KIND.clear }; this.wind = { x: 0.88, z: 0.47, ms: 3, gust: 0 }; this.onChange = null; this.onStrike = null; this.start(1, 'clear', 5); }
  start(seed, kind, mins) {
    if (kind !== 'dynamic' && !KIND[kind]) kind = 'dynamic'; this.seed = seed; this.kind = kind; this.mins = mins; this.t = -1; this.idx = -1; this.slot = -1; const r = rng(seed ^ 0x5f3a), plan = this.plan = [], q = rng(seed ^ 0x3c91); this.w0 = q() * 6.283; this.wk = (0.72 + q() * 0.56) * (MAP.cur?.windy ?? 1); this.ws = q() * 200;
    if (kind !== 'dynamic') plan.push({ t: 0, k: kind }); else {
      const lo = mins <= 6 ? 48 : mins <= 13 ? 75 : 110, hi = mins <= 6 ? 80 : mins <= 13 ? 135 : 200; let k = r() < 0.55 ? 'clear' : r() < 0.6 ? 'cloudy' : 'fog';
      for (let t = 0; t < mins * 60 + 60;) { plan.push({ t, k }); t += r.range(lo, hi); const N = NEXT[k]; let q = r() * N.reduce((s, n) => s + n[1], 0); for (const [n, w] of N) { k = n; if ((q -= w) <= 0) break; } }
    }
    this.blend = mins <= 6 ? 18 : 28; this.update(0);
  }
  get now() { return this.plan[this.idx].k; }
  /** t: seconds played. */
  update(t) {
    const P = this.plan, first = this.t < 0; let i = 0; while (i + 1 < P.length && P[i + 1].t <= t) i++; if (i !== this.idx) { this.idx = i; if (!first) this.onChange?.(P[i].k, i ? P[i - 1].k : null); }
    const a = KIND[P[Math.max(i - 1, 0)].k], b = KIND[P[i].k], u = i ? smooth(0, this.blend, t - P[i].t) : 1, v = this.v; for (const n in b) v[n] = a[n] + (b[n] - a[n]) * u;
    // Cloud leads the rain in, and the rain stops before the sky opens.
    v.cloud = a.cloud + (b.cloud - a.cloud) * (b.cloud > a.cloud ? smooth(0, 0.6, u) : smooth(0.3, 1, u)); v.rain = a.rain + (b.rain - a.rain) * (b.rain > a.rain ? smooth(0.35, 1, u) : smooth(0, 0.6, u));
    // One wind for the whole zone: it wanders slowly, gusts quickly, and grass, smoke, rain and bullets all read it.
    { const o = this.ws, g = noise2(t * 0.19, o) * 0.6 + noise2(t * 0.57, o + 9.5) * 0.35, a2 = this.w0 + noise2(t * 0.012, o + 31) * 1.1 + noise2(t * 0.16, o + 47) * 0.13, w = this.wind; w.ms = v.wind * WIND * this.wk * (1 + 0.55 * g); w.gust = Math.max(0, g); w.x = Math.cos(a2); w.z = Math.sin(a2); }
    const s = Math.floor(t / SLOT); if (s !== this.slot) { this.slot = s; const r = rng((this.seed ^ (s * 7919)) >>> 0); r(); this.hit = r() < 0.62 ? s * SLOT + r() * (SLOT - 1) : -1; this.az = r() * 6.283; this.far = 260 + r() * r() * 2300; this.bs = r() * 60; }
    if (this.hit >= 0 && t >= this.hit) { if (v.st > 0.6 && t - this.hit < 0.5) this.onStrike?.(this.far, this.az, this.bs); this.hit = -1; } this.t = t;
  }
  /** Share of the usual range at which anyone can be picked out. dry: storms raise dust there. */
  sight(dry = 0) { return clamp(Math.pow(this.v.fog + dry * this.v.st * 1.3, -0.5), 0.35, 1); }
}
