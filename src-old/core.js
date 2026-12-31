// Shared maths, seeded randomness and noise. No allocation in anything called per frame.
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Frame-rate independent approach to a target. */
export const damp = (a, b, rate, dt) => b + (a - b) * Math.exp(-rate * dt);
export const TAU = Math.PI * 2;
export const wrapPi = (a) => { a = (a + Math.PI) % TAU; return a < 0 ? a + Math.PI : a - Math.PI; };
export const dist2 = (ax, az, bx, bz) => { const x = ax - bx, z = az - bz; return x * x + z * z; };

export function rng(seed) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.int = (lo, hi) => Math.floor(lo + (hi - lo + 1) * f());
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  return f;
}

const PERM = new Uint8Array(512);
const GRAD = new Float32Array(256);
{
  const r = rng(90210);
  for (let i = 0; i < 256; i++) { PERM[i] = i; GRAD[i] = r() * 2 - 1; }
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = PERM[i]; PERM[i] = PERM[j]; PERM[j] = t; }
  for (let i = 0; i < 256; i++) PERM[i + 256] = PERM[i];
}
/** Value noise, -1..1. */
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const X = xi & 255, Y = yi & 255;
  const a = GRAD[PERM[X + PERM[Y]]], b = GRAD[PERM[((X + 1) & 255) + PERM[Y]]];
  const c = GRAD[PERM[X + PERM[(Y + 1) & 255]]], d = GRAD[PERM[((X + 1) & 255) + PERM[(Y + 1) & 255]]];
  const t = a + (b - a) * fx;
  return t + (c + (d - c) * fx - t) * fy;
}
export function fbm(x, y, oct) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise2(x, y); n += a; x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; a *= 0.5; }
  return s / n;
}
export function ridge(x, y, oct) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { const v = 1 - Math.abs(noise2(x, y)); s += a * v * v; n += a; x = x * 2.1 + 5.3; y = y * 2.1 + 11.9; a *= 0.5; }
  return s / n;
}

/** Texture-array layers; also the surface id used for impacts and footsteps. */
export const L = { GRASS: 0, NEEDLES: 1, MUD: 2, SAND: 3, ROCK: 4, SNOW: 5, CONCRETE: 6, PLASTER: 7, BRICK: 8, PLANKS: 9, CORRUGATED: 10, TILES: 11, ADOBE: 12, BURLAP: 13, METAL: 14, BARK: 15 };
/** per layer: hit points per m2; res: how much round a metre of it eats (pine = 1); core, sp: width of a bullet's
 *  bore and of the chipped rim around it, times the calibre's hole; cap: widest a bore can be shot out to, metres;
 *  debris colour; sound family */
export const SURF = [];
SURF[L.GRASS] = { hp: 1e9, res: 99, core: 0.8, sp: 2.4, cap: 0.1, dust: [0.23, 0.2, 0.13], snd: 'dirt' };
SURF[L.NEEDLES] = { hp: 1e9, res: 99, core: 0.8, sp: 2.4, cap: 0.1, dust: [0.24, 0.19, 0.13], snd: 'dirt' };
SURF[L.MUD] = { hp: 1e9, res: 99, core: 0.8, sp: 2.4, cap: 0.1, dust: [0.27, 0.21, 0.15], snd: 'dirt' };
SURF[L.SAND] = { hp: 1e9, res: 99, core: 0.8, sp: 2.4, cap: 0.1, dust: [0.56, 0.46, 0.32], snd: 'dirt' };
SURF[L.ROCK] = { hp: 1e9, res: 99, core: 0.8, sp: 2.4, cap: 0.1, dust: [0.42, 0.4, 0.37], snd: 'stone' };
SURF[L.SNOW] = { hp: 1e9, res: 99, core: 0.8, sp: 2.4, cap: 0.1, dust: [0.85, 0.88, 0.93], snd: 'snow' };
SURF[L.CONCRETE] = { hp: 2000, res: 8, core: 0.8, sp: 2.4, cap: 0.09, dust: [0.5, 0.49, 0.46], snd: 'stone' };
SURF[L.PLASTER] = { hp: 1150, res: 1.5, core: 0.9, sp: 2.6, cap: 0.13, dust: [0.66, 0.62, 0.55], snd: 'stone' };
SURF[L.BRICK] = { hp: 1500, res: 5, core: 0.8, sp: 2.4, cap: 0.1, dust: [0.46, 0.27, 0.2], snd: 'stone' };
SURF[L.PLANKS] = { hp: 320, res: 0.55, core: 0.55, sp: 1.6, cap: 0.11, dust: [0.42, 0.32, 0.21], snd: 'wood' };
SURF[L.CORRUGATED] = { hp: 480, res: 0.4, core: 0.5, sp: 1.3, cap: 0.08, dust: [0.34, 0.31, 0.29], snd: 'metal' };
SURF[L.TILES] = { hp: 240, res: 1, core: 0.8, sp: 2.4, cap: 0.1, dust: [0.42, 0.26, 0.2], snd: 'stone' };
SURF[L.ADOBE] = { hp: 1350, res: 2.5, core: 1, sp: 2.8, cap: 0.14, dust: [0.58, 0.46, 0.33], snd: 'dirt' };
SURF[L.BURLAP] = { hp: 700, res: 6, core: 0.5, sp: 1.4, cap: 0.06, dust: [0.55, 0.47, 0.34], snd: 'dirt' };
SURF[L.METAL] = { hp: 1700, res: 40, core: 0.45, sp: 1.3, cap: 0.05, dust: [0.25, 0.25, 0.26], snd: 'metal' };
SURF[L.BARK] = { hp: 420, res: 1.3, core: 0.6, sp: 1.7, cap: 0.1, dust: [0.33, 0.25, 0.17], snd: 'wood' };

/** What a round does to a wall. hole: base bore radius in masonry, m. pow: metres of pine it goes through. hp: what it takes
 *  off the panel as a whole, which is next to nothing: bullets drill holes, explosives bring walls down. bc: how well it keeps its speed (G1). */
export const CAL = {
  p9: { bc: 0.145, n: '9 mm', hole: 0.011, pow: 0.2, hp: 0.32 }, p45: { bc: 0.19, n: '.45', hole: 0.014, pow: 0.15, hp: 0.4 }, p57: { bc: 0.18, n: '5.7 mm', hole: 0.0095, pow: 0.28, hp: 0.32 }, m44: { bc: 0.19, n: '.44 Magnum', hole: 0.017, pow: 0.3, hp: 0.64 }, ae50: { bc: 0.13, n: '.50 pistol', hole: 0.02, pow: 0.34, hp: 0.8 },
  i556: { bc: 0.304, n: '5.56 mm', hole: 0.0125, pow: 0.36, hp: 0.48 }, r762: { bc: 0.3, n: '7.62 x 39', hole: 0.017, pow: 0.52, hp: 0.8 }, s9: { bc: 0.38, n: '9 x 39', hole: 0.018, pow: 0.42, hp: 0.8 }, n308: { bc: 0.393, n: '7.62 x 51', hole: 0.021, pow: 0.76, hp: 1.2 }, r54: { bc: 0.4, n: '7.62 x 54', hole: 0.021, pow: 0.78, hp: 1.2 },
  m338: { bc: 0.67, n: '.338 Magnum', hole: 0.03, pow: 1.25, hp: 2.4 }, b50: { bc: 0.67, n: '.50 cal', hole: 0.048, pow: 2.3, hp: 5.6 }, i545: { bc: 0.33, n: '5.45 mm', hole: 0.012, pow: 0.36, hp: 0.47 }, dart: { bc: 0.075, n: '12 gauge flechette', hole: 0.007, pow: 0.16, hp: 0.3 }, buck: { bc: 0.045, n: '12 gauge buckshot', hole: 0.0105, pow: 0.09, hp: 0.36 }, slug: { bc: 0.09, n: '12 gauge slug', hole: 0.034, pow: 0.4, hp: 3.2 },
};
export const TREE_HP = 420;

export const TEAM = [
  { name: 'VIPER', hud: '#6fb3ff', a: [0.2, 0.22, 0.14], b: [0.34, 0.31, 0.2] },
  { name: 'RAVEN', hud: '#ff8a5c', a: [0.105, 0.115, 0.13], b: [0.2, 0.205, 0.215] },
  { name: 'MILITIA', hud: '#e4c65a', a: [0.27, 0.2, 0.13], b: [0.19, 0.17, 0.15] },
];

/** How much finer than two metres a tile each surface of L is built with, so bricks, boards and weave are life size. */
export const TILE_K = [2.6, 3.1, 2.2, 3, 2.7, 4, 2.2, 1.7, 1.2, 1.8, 1.8, 2.4, 2.2, 0.62, 1.7, 2].map((metres) => 2 / metres);
