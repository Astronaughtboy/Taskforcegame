// Dead Derrick, Shellfall Square and Blown Depot: three compact online maps.
// Import after newmaps.js. Team 0 starts on the left (-x), team 1 on the right.
import { L } from './core.js';
import { MAPS, MAP_IDS } from './maps.js';
import { BUILD2 } from './sites.js';

const BOX = 0, CYL = 1, H = Math.PI / 2;
const RUST = [1.15, 0.65, 0.5], STEEL = [0.7, 0.74, 0.8], YELLOW = [1.6, 0.9, 0.3], BLUE = [0.6, 0.85, 1.05], CREAM = [0.9, 0.86, 0.7], SOOT = [0.45, 0.43, 0.42];
const both = (fn) => { fn(1); fn(-1); };
const solid = (b, x, y, z, w, h, d, lay, tint, o = {}) => b.add(BOX, x, y, z, w, h, d, { lay, tint, uv: 0.35, hp: 1e9, cover: false, ...o });
const pipe = (b, x, y, z, d, h, tint) => b.add(CYL, x, y, z, d, h, d, { lay: L.METAL, tint, uv: 0.3, hp: 1e9, cover: false });

/** A wall round the whole map that cannot be broken. */
function wall(b, hx, hz, h, lay, tint) {
  const run = (len, at) => { const n = Math.ceil(len / 8), w = len / n; for (let i = 0; i < n; i++) at(-len / 2 + w * (i + 0.5), w); };
  for (const s of [-1, 1]) {
    run(hx * 2 + 1.2, (x, w) => solid(b, x, h / 2, s * hz, w, h, 1.2, lay, tint));
    run(hz * 2 - 1.2, (z, w) => solid(b, s * hx, h / 2, z, 1.2, h, w, lay, tint));
  }
}

const BUILD = {
  derrick(b) {
    wall(b, 34, 30, 5.2, L.CORRUGATED, STEEL);
    // The rig: four legs, a deck overhead and a tapering mast.
    for (const x of [-5, 5]) for (const z of [-5, 5]) solid(b, x, 3, z, 0.8, 6, 0.8, L.METAL, RUST);
    solid(b, 0, 6.2, 0, 11.6, 0.4, 11.6, L.METAL, SOOT);
    for (let i = 0; i < 4; i++) { const r = 3.6 - i * 0.8; for (const x of [-r, r]) for (const z of [-r, r]) solid(b, x, 8 + i * 3, z, 0.35, 3.2, 0.35, L.METAL, YELLOW, { col: false }); solid(b, 0, 9.5 + i * 3, 0, r * 2 + 0.35, 0.25, r * 2 + 0.35, L.METAL, YELLOW, { col: false }); }
    pipe(b, 0, 3, 0, 1.1, 6, STEEL); // the drill string: breaks the sight line under the deck
    both((s) => {
      b.container(-14 * s, -12 * s, H, s > 0 ? BLUE : RUST); b.container(-12 * s, 14 * s, 0, CREAM); b.container(-20 * s, 3 * s, H, SOOT);
      for (const [x, z] of [[9, -20], [13.5, -20]]) pipe(b, x * s, 1.8, z * s, 3.8, 3.6, RUST); // storage tanks
      for (let i = 0; i < 3; i++) solid(b, -2 * s, 0.3 + i * 0.5, (19 + i * 0.1) * s, 9, 0.45, 0.45, L.METAL, STEEL); // pipe rack
      b.crate(-8 * s, -3 * s, 1.2); b.crate(-8 * s, -4.6 * s, 1); b.crate(4 * s, -13 * s, 1.3); b.barrel(-6 * s, 7 * s, true); b.barrel(-22 * s, -20 * s, false); b.bags(-10 * s, 2 * s, H, 4); b.jersey(2 * s, -25 * s, H, 2);
    });
    b.loot(0, 0, 3, 3); b.loot(-20, 0, -24, 1); b.loot(20, 0, 24, 1);
  },
  shellfall(b) {
    const BR = { lay: L.BRICK, roof: 'flat', uv: 0.35, th: 0.35, floor: L.CONCRETE, h: 3 };
    wall(b, 48, 38, 5, L.BRICK, SOOT);
    both((s) => {
      for (const [x, z, st, tint] of [[-24, -22, 2, [0.9, 0.8, 0.74]], [2, -27, 1, [1, 0.94, 0.86]], [-27, 20, 1, [0.8, 0.82, 0.85]]]) {
        const h = b.house(x * s, z * s, z * s < 0 ? 0 : Math.PI, 10.5, 7.5, { ...BR, st, tint }); b.furnish(h, 10.5, 7.5, 3); b.loot(x * s, 0.2, z * s, 1);
      }
      // Broken walls round the square, with gaps to shoot and run through.
      for (const [x, z, w, h] of [[-13, -9, 4, 2.6], [-13, -4.5, 2.5, 1.1], [-12, 11, 5, 1.2], [-5, -14, 3, 2.2], [15, -13, 4.5, 1.4]]) solid(b, x * s, h / 2, z * s, w > 3.5 && h < 2 ? w : 0.5, h, w > 3.5 && h < 2 ? 0.5 : w, L.BRICK, SOOT);
      for (const [x, z, d] of [[-8, -2, 1.6], [-19, 6, 2.2], [9, -19, 1.9], [-4, 24, 2.4]]) b.add(BOX, x * s, d * 0.2, z * s, d * 1.6, d * 0.4, d, { yaw: x, lay: L.ROCK, uv: 0.4, tint: SOOT, hp: 1e9 }); // rubble
      b.car(-18 * s, -6 * s, 0.7, SOOT); b.bags(-7 * s, 8 * s, 0.9, 4); b.jersey(-32 * s, -8 * s, H, 2); b.crate(-34 * s, 9 * s, 1.2); b.barrel(12 * s, -32 * s, true);
    });
    // The fountain in the middle, with what is left of its column.
    b.add(CYL, 0, 0.55, 0, 5, 1.1, 5, { lay: L.CONCRETE, uv: 0.4, hp: 1e9 }); pipe(b, 0, 2.2, 0, 1.2, 2.4, CREAM);
    b.truck(4, 14, 0.5, [0.55, 0.62, 0.45], true); b.loot(0, 0, -6, 3); b.loot(0, 0, 32, 2); b.loot(0, 0, -34, 2);
  },
  blown(b) {
    wall(b, 52, 34, 5.2, L.CONCRETE, [0.66, 0.66, 0.68]);
    both((s) => {
      // A gutted shed on each side: posts and half its back wall still standing.
      for (const x of [-26, -18, -10]) for (const z of [-24, -10]) solid(b, x * s, 2.5, z * s, 0.6, 5, 0.6, L.METAL, RUST);
      solid(b, -22 * s, 1.8, -24.4 * s, 7.4, 3.6, 0.4, L.CORRUGATED, SOOT); solid(b, -13 * s, 0.6, -24.4 * s, 6, 1.2, 0.4, L.CORRUGATED, SOOT);
      solid(b, -14 * s, 5.2, -17 * s, 9, 0.25, 14.6, L.CORRUGATED, RUST, { col: false });
      b.container(-18 * s, -17 * s, 0.25, SOOT); b.container(-26 * s, 12 * s, 0, s > 0 ? BLUE : RUST); b.container(-26 * s, 12 * s, 0, CREAM, 2.6);
      b.container(-10 * s, 6 * s, H, RUST); b.container(-3 * s, 20 * s, -0.35, CREAM); b.container(-36 * s, -2 * s, H, STEEL); b.container(8 * s, -27 * s, 0.1, BLUE);
      b.truck(-34 * s, 24 * s, 0.2, [0.55, 0.62, 0.45], true); b.crate(-17 * s, -1 * s, 1.3); b.crate(-17 * s, 0.6 * s, 1); b.crate(-4 * s, -12 * s, 1.2); b.barrel(-30 * s, -28 * s, true); b.barrel(2 * s, 28 * s, false); b.jersey(-6 * s, -3 * s, H, 2); b.bags(-39 * s, 14 * s, H, 4);
    });
    // The crater where it went up.
    for (let i = 0; i < 9; i++) { const a = i * 0.698, r = 6.2; b.add(BOX, Math.cos(a) * r, 0.35, Math.sin(a) * r - 2, 2.4, 0.7, 1.2, { yaw: -a + H, lay: L.ROCK, uv: 0.4, tint: SOOT, hp: 1e9 }); }
    b.truck(0, -2, 2.3, SOOT, true); b.loot(0, 0, 2, 3); b.loot(-22, 0, -14, 2); b.loot(22, 0, 14, 2);
  },
};

const flat = () => 15, plain = () => [0, 0];
function compact(id, name, note, seed, hx, r, spread, flank, push) {
  const spawn = hx - 6;
  return {
    name, note, seed, windy: 0.6, snowL: [-4000, -4100], sun: [0.55, 0.62, 0.35], rocks: 0.1, wood: -0.2, leaf: 0.3,
    foot: true, inside: [1, 9], spawn, spread, flank, push,
    sites: [
      { id: 'base0', b: 'bare', name: 'Viper Start', x: -spawn, z: 0, r: 6, clean: true },
      { id: 'base1', b: 'bare', name: 'Raven Start', x: spawn, z: 0, r: 6, clean: true },
      { id: 'mid', b: id, name, x: 0, z: 0, r, sector: 0, clean: true },
    ],
    roads: [], militia: [], ext: ['mid'], cars: [],
    shots: [[-hx + 4, -r * 0.25, 9, 0, 0, 2], [hx * 0.3, r * 0.3, 8, 0, 0, 2]], stage: [1, 9],
    biome: plain, relief: flat,
  };
}
const ADD = {
  derrick: compact('derrick', 'Dead Derrick', 'Online only. A shot-up oil rig, fast and close', 71, 34, 46, 4, 14, 10),
  shellfall: compact('shellfall', 'Shellfall Square', 'Online only. A shelled town square', 73, 48, 60, 5, 18, 16),
  blown: compact('blown', 'Blown Depot', 'Online only. A bombed freight depot', 79, 52, 62, 5, 20, 17),
};
// Drop any half-defined entry with the same name, so no card shows twice.
for (const [id, m] of Object.entries(MAPS)) if (Object.values(ADD).some((a) => a.name === m.name)) { delete MAPS[id]; const i = MAP_IDS.indexOf(id); if (i >= 0) MAP_IDS.splice(i, 1); }
Object.assign(BUILD2, BUILD);
for (const [id, m] of Object.entries(ADD)) { MAPS[id] = m; if (!MAP_IDS.includes(id)) MAP_IDS.push(id); }
