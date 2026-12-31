// Three compact maps for close-quarters play: a container yard, a three-lane town and a suburban street.
// Sizes are in metres from the middle of the map. Team 0 starts on the left (-x), team 1 on the right.
import { L } from './core.js';
import { MAPS, MAP_IDS, SMALL_IDS } from './maps.js';
import { BUILD2 } from './sites.js';

const BOX = 0, PI = Math.PI, H = PI / 2;
const BLUE = [0.6, 0.85, 1.05], ORANGE = [1.15, 0.65, 0.5], GREEN = [0.5, 0.78, 0.6], CREAM = [0.9, 0.86, 0.7];
/** Place a thing and its twin turned half a circle, so both teams get the same ground. */
const both = (fn) => { fn(1); fn(-1); };

/** A wall round the whole map that cannot be broken. */
function wall(b, hx, hz, h, lay, tint) {
  const run = (len, at) => { const n = Math.ceil(len / 8), w = len / n; for (let i = 0; i < n; i++) at(-len / 2 + w * (i + 0.5), w); };
  for (const s of [-1, 1]) {
    run(hx * 2 + 1.2, (x, w) => b.add(BOX, x, h / 2, s * hz, w, h, 1.2, { lay, tint, uv: 0.35, hp: 1e9, cover: false }));
    run(hz * 2 - 1.2, (z, w) => b.add(BOX, s * hx, h / 2, z, 1.2, h, w, { lay, tint, uv: 0.35, hp: 1e9, cover: false }));
  }
}

const SOOT = [0.42, 0.38, 0.35], DUST = [0.88, 0.8, 0.68], RUST = [0.85, 0.48, 0.3], CHAR = [0.2, 0.17, 0.15];
/** Loose lumps of what used to stand here. Too low to snag anybody's feet. */
function rubble(b, x, z, n, spread, lay, tint) {
  for (let i = 0; i < n; i++) { const s = 0.18 + b.r() * 0.45, h = s * (0.35 + b.r() * 0.5); b.add(BOX, x + (b.r() - 0.5) * spread, h / 2, z + (b.r() - 0.5) * spread, s, h, s * (0.6 + b.r()), { yaw: b.r() * PI, lay, tint, uv: 0.6, col: false, cover: false }); }
}
/** A shelled wall: every length stands to a different height, and one in five is gone. */
function ruin(b, x, z, yaw, len, h, lay, tint) {
  const f = b.frame(x, z, yaw), n = Math.ceil(len / 1.4), w = len / n;
  for (let i = 0; i < n; i++) {
    const [px, pz] = f.at((i - (n - 1) / 2) * w, 0), gone = i % 5 === 3, t = gone ? 0.3 : h * (i % 3 === 0 ? 1 : 0.4 + b.r() * 0.5);
    b.add(BOX, px, t / 2, pz, w, t, 0.4, { yaw, lay, tint, uv: 0.4, hp: 900 });
    if (i % 2) rubble(b, px, pz, 4, 2, lay, tint);
  }
}

const BUILD = {
  bare() {},
  // An oil rig in the desert, shot to pieces.
  derrick(b) {
    wall(b, 28, 24, 4.6, L.CORRUGATED, RUST);
    for (const x of [-2.4, 2.4]) for (const z of [-2.4, 2.4]) b.add(BOX, x, 5, z, 0.45, 10, 0.45, { lay: L.METAL, tint: RUST, hp: 1e9 });
    for (const y of [4.5, 10]) b.add(BOX, 0, y, 0, 5.6, 0.25, 5.6, { lay: L.METAL, tint: SOOT, hp: 1e9, col: false });
    both((s) => {
      ruin(b, -13 * s, -12 * s, 0, 8, 3, L.CORRUGATED, RUST); ruin(b, -10 * s, 8 * s, H, 6, 2.8, L.CONCRETE, DUST);
      b.add(BOX, -7 * s, 0.55, -1 * s, 0.8, 1.1, 7, { lay: L.METAL, tint: SOOT, hp: 1e9 });
      b.container(9 * s, 19 * s, 0.2, RUST); b.barrel(-4 * s, 14 * s, true); b.barrel(-3 * s, 14.6 * s, false); b.crate(-16 * s, 3 * s, 1.2); b.bags(-15 * s, 17 * s, 0.5, 4);
      rubble(b, 8 * s, -15 * s, 16, 6, L.CONCRETE, SOOT);
    });
    b.truck(12, -8, 0.8, CHAR, true); b.loot(0, 0, 0, 3); b.loot(-20, 0, -18, 1); b.loot(20, 0, 18, 1);
  },
  // A town square after the shelling.
  shellfall(b) {
    wall(b, 34, 28, 5.4, L.ADOBE, SOOT);
    both((s) => {
      ruin(b, -17 * s, -18 * s, 0, 12, 4.2, L.ADOBE, DUST); ruin(b, -11 * s, -22 * s, H, 8, 3.6, L.ADOBE, DUST);
      ruin(b, -15 * s, 7 * s, H, 9, 3.8, L.CONCRETE, SOOT); ruin(b, 8 * s, 19 * s, 0.15, 10, 3, L.ADOBE, DUST);
      b.jersey(-5 * s, 0, H, 2); b.car(-19 * s, -7 * s, 0.4, CHAR); b.bags(-9 * s, 15 * s, 0.3, 4); b.crate(12 * s, -13 * s, 1.2);
      rubble(b, -7 * s, -15 * s, 30, 7, L.ADOBE, SOOT); rubble(b, 16 * s, 3 * s, 20, 6, L.CONCRETE, DUST);
    });
    for (let i = 0; i < 8; i++) if (i !== 2) b.add(BOX, Math.cos(i * PI / 4) * 2.6, 0.4, Math.sin(i * PI / 4) * 2.6, 0.5, 0.8, 1.9, { yaw: -i * PI / 4, lay: L.CONCRETE, tint: DUST, hp: 1400 }); // the dry fountain
    rubble(b, 0, 0, 14, 4, L.CONCRETE, SOOT); b.loot(0, 0, 0, 3); b.loot(-26, 0, 22, 2); b.loot(26, 0, -22, 2);
  },
  // A freight depot with its roof blown off. Not called 'depot': world.js already has a site of that name.
  blowndepot(b) {
    wall(b, 30, 22, 5.2, L.CONCRETE, SOOT);
    both((s) => {
      ruin(b, -8 * s, -13 * s, H, 10, 4, L.CONCRETE, DUST); ruin(b, -12 * s, 6 * s, 0, 8, 3.2, L.CONCRETE, DUST);
      b.container(-4 * s, -2.8 * s, 0.1, CHAR); b.container(10 * s, 16 * s, 0, RUST); b.container(10 * s, 16 * s, 0.08, SOOT, 2.6); b.container(-17 * s, -10 * s, H + 0.3, RUST);
      for (const x of [-12, 12]) b.add(BOX, x * s, 3, 18 * s, 0.5, 6, 0.5, { lay: L.METAL, tint: RUST, hp: 1e9 });
      b.add(BOX, 5 * s, 0.2, -16 * s, 9, 0.4, 0.5, { yaw: 0.5, lay: L.METAL, tint: RUST, hp: 1e9 }); // a fallen beam
      b.crate(15 * s, -4 * s, 1.3); b.crate(15 * s, -2.4 * s, 1); b.barrel(-21 * s, 17 * s, true); b.bags(6 * s, -6 * s, H, 4);
      rubble(b, -10 * s, -3 * s, 22, 6, L.CONCRETE, SOOT);
    });
    b.truck(1, 14, 0.1, CHAR, true); b.loot(0, 0, 0, 3); b.loot(-24, 0, -17, 2); b.loot(24, 0, 17, 2);
  },
  boxyard(b) {
    wall(b, 23, 21, 5.2, L.CORRUGATED, [0.72, 0.76, 0.8]);
    both((s) => {
      const c = (x, z, yaw, tint, y) => b.container(x * s, z * s, yaw, tint, y);
      c(-9, -10.5, 0, ORANGE); c(-10.5, 3.5, H, BLUE); c(-3, -3, 0.6, GREEN); c(-5, 12.5, 0, CREAM); c(-5, 12.5, 0, ORANGE, 2.6); c(4, -15, H, BLUE);
      b.crate(-1.5 * s, 7 * s, 1.2); b.crate(-15 * s, -13 * s, 1.1); b.barrel(8.5 * s, -5 * s, s > 0); b.bags(-14 * s, 9.5 * s, 0.4, 4);
    });
    b.loot(0, 0, 0, 3); b.loot(-20, 0, -18, 1); b.loot(20, 0, 18, 1);
  },
  dustline(b) {
    const AD = { lay: L.ADOBE, roof: 'flat', uv: 0.3, th: 0.32, trim: [0.62, 0.55, 0.45], floor: L.ADOBE, h: 3 }, SAND = [1.06, 1, 0.92], CLAY = [0.98, 0.88, 0.76], LIME = [1.1, 1.06, 1];
    wall(b, 66, 36, 5, L.ADOBE, SAND);
    both((s) => {
      // Two rows of buildings divide the map into three lanes. The gaps between them are the crossings.
      for (const [x, z, st, tint] of [[-34, -12, 1, CLAY], [-12, -12, 2, LIME], [-34, 12, 2, SAND], [-12, 12, 1, CLAY]]) {
        const h = b.house(x * s, z * s, z * s < 0 ? 0 : PI, 10.5, 7.5, { ...AD, st, tint }); b.furnish(h, 10.5, 7.5, 2); b.loot(x * s, 0.2, z * s, 1);
      }
      b.car(-44 * s, -27 * s, 0.15, [0.7, 0.72, 0.75]); b.bags(-24 * s, -23 * s, H, 4); b.jersey(-8 * s, -28 * s, H, 2); b.crate(-36 * s, -31 * s, 1.2);
      b.jersey(-24 * s, 2 * s, H, 2); b.crate(-46 * s, 5 * s, 1.3); b.crate(-46 * s, 6.6 * s, 1); b.bags(-8 * s, -4 * s, 1.1, 4);
      b.container(-23 * s, 27 * s, 0.15, s > 0 ? BLUE : ORANGE); b.barrel(-40 * s, 30 * s, true); b.bags(-6 * s, 22 * s, H, 4);
      b.container(-49 * s, -11 * s, H, s > 0 ? GREEN : CREAM);
    });
    b.truck(0, 0, 0.35, [0.95, 0.85, 0.62], true); b.jersey(0, -20, H, 2); b.jersey(0, 20, H, 2); b.loot(0, 0, 5, 3); b.loot(0, 0, -31, 2); b.loot(0, 0, 31, 2);
  },
  maple(b) {
    const WOOD = { lay: L.PLANKS, uv: 0.5, roofLay: L.PLANKS, roofTint: [0.5, 0.42, 0.36] };
    wall(b, 46, 32, 4.6, L.PLANKS, [0.9, 0.86, 0.8]);
    both((s) => {
      let h = b.house(-14 * s, -17 * s, s > 0 ? 0 : PI, 10.5, 9, { ...WOOD, st: 2, tint: s > 0 ? [1.05, 0.85, 0.5] : [0.55, 0.7, 0.95] }); b.furnish(h, 10.5, 9, 4); b.loot(-14 * s, 0.2, -17 * s, 2);
      h = b.house(14 * s, -19 * s, s > 0 ? 0 : PI, 7.5, 6, { ...WOOD, tint: [1.15, 1.12, 1.05] }); b.furnish(h, 7.5, 6, 2); b.loot(14 * s, 0.2, -19 * s, 1);
      b.fence(-28 * s, -10 * s, -22 * s, -10 * s); b.fence(-6 * s, -10 * s, 6 * s, -10 * s); b.fence(3 * s, -29 * s, 3 * s, -18 * s);
      b.car(-22 * s, -4 * s, 0.1, s > 0 ? [0.9, 0.3, 0.25] : [0.3, 0.5, 0.9]); b.car(19 * s, -9 * s, H, [0.7, 0.72, 0.75]);
      b.bags(-30 * s, 8 * s, H, 4); b.crate(-4 * s, -25 * s, 1.1); b.barrel(26 * s, -24 * s, s > 0);
    });
    // Two vehicles stalled across the middle of the street.
    b.truck(-4, 2.5, 0.5, [1.2, 0.95, 0.4], true); b.truck(5, -3, 3.5, [0.7, 0.75, 0.78], true); b.loot(0, 0, 7, 3);
  },
  // Container Terminal, rebuilt: long aisles of stacked freight with a loading crane over the middle.
  terminal(b) {
    wall(b, 62, 42, 5.2, L.CONCRETE, [0.8, 0.82, 0.84]);
    const tints = [BLUE, ORANGE, GREEN, CREAM];
    both((s) => {
      [[-34, -27], [-27.8, -27], [-4, -27], [20, -27], [26.2, -27], [-22, -13], [-15.8, -13], [12, -13], [36, -13]].forEach(([x, z], i) => { b.container(x * s, z * s, 0, tints[i % 4]); if (i % 3 === 0) b.container(x * s, z * s, 0, tints[(i + 1) % 4], 2.6); });
      [[-40, -7], [2, -35], [40, -30], [-13, -2], [-47, -1], [-45, -24], [-45, 22]].forEach(([x, z], i) => { b.container(x * s, z * s, H, tints[(i + 2) % 4]); });
      b.crate(-30 * s, -5 * s, 1.3); b.crate(-30 * s, -3.4 * s, 1); b.crate(24 * s, -20 * s, 1.2); b.barrel(-52 * s, -36 * s, true); b.jersey(-4 * s, -18 * s, H, 2); b.bags(-46 * s, 12 * s, H, 4);
      b.truck(-24 * s, 3 * s, 0.1, [0.95, 0.85, 0.62]);
      for (const z of [-7, 7]) b.add(BOX, 6 * s, 4.5, z, 0.7, 9, 0.7, { lay: L.METAL, tint: [1.6, 0.9, 0.3], hp: 1e9, cover: false });
      b.add(BOX, 6 * s, 9.3, 0, 0.8, 0.6, 15, { lay: L.METAL, tint: [1.6, 0.9, 0.3], hp: 1e9, col: false });
    });
    b.add(BOX, 0, 9.9, 0, 14, 0.6, 1.2, { lay: L.METAL, tint: [1.6, 0.9, 0.3], hp: 1e9, col: false });
    b.loot(0, 0, 0, 3); b.loot(-30, 0, 20, 2); b.loot(30, 0, -20, 2);
  },
};

const flat = () => 15, plain = () => [0, 0];
function compact(id, name, note, seed, hx, r, spread, flank, push) {
  const spawn = hx - 6;
  return {
    name, note, seed, windy: 0.6, snowL: [-4000, -4100], sun: [0.55, 0.62, 0.35], rocks: 0.1, wood: -0.2, leaf: 0.3,
    // What makes these different from the big zones: no parked vehicles, and everyone starts inside the wall.
    small: true, foot: true, inside: [1, 9], spawn, spread, flank, push,
    sites: [
      { id: 'base0', b: 'bare', name: 'Viper Start', x: -spawn, z: 0, r: 6, clean: true },
      { id: 'base1', b: 'bare', name: 'Raven Start', x: spawn, z: 0, r: 6, clean: true },
      { id: 'mid', b: id === 'depot' ? 'blowndepot' : id, name, x: 0, z: 0, r, sector: 0, clean: true },
    ],
    roads: [], militia: [], ext: ['mid'], cars: [],
    shots: [[-hx + 4, -r * 0.25, 9, 0, 0, 2], [hx * 0.3, r * 0.3, 8, 0, 0, 2]], stage: [1, 9],
    biome: plain, relief: flat,
  };
}
export const NEW_MAPS = {
  derrick: compact('derrick', 'Dead Derrick', 'Online only. A shot-up oil rig, fast and close', 97, 28, 34, 4, 13, 9),
  shellfall: compact('shellfall', 'Shellfall Square', 'Online only. A shelled town square', 101, 34, 42, 5, 15, 11),
  depot: compact('depot', 'Blown Depot', 'Online only. A bombed freight depot', 103, 30, 36, 4, 11, 9),
  boxyard: compact('boxyard', 'Boxyard', 'Tiny container yard, nonstop fighting', 81, 23, 34, 4, 12, 7),
  dustline: compact('dustline', 'Dustline', 'Three lanes through a desert town', 83, 66, 78, 6, 24, 22),
  maple: compact('maple', 'Maple Court', 'Suburban street, houses and back yards', 89, 46, 58, 5, 17, 15),
  terminal: compact('terminal', 'Container Terminal', 'Long aisles of stacked freight under a crane', 67, 62, 74, 5, 24, 20),
};
Object.assign(BUILD2, BUILD);
for (const [id, m] of Object.entries(NEW_MAPS)) { MAPS[id] = m; if (!MAP_IDS.includes(id)) MAP_IDS.push(id); if (m.small) SMALL_IDS.add(id); }
