// The four zones. Each entry says where things are, what the ground does and how the light falls;
// SITES, ROADS and BASES always describe the zone that is loaded.
import { smooth, fbm, ridge } from './core.js';

export const SITES = [], ROADS = [], BASES = [], MAP = { id: '', cur: null };
const far = (x, z, a, b) => Math.hypot(x - a, z - b), bump = (x, z, a, b, w) => Math.exp(-((x - a) ** 2 + (z - b) ** 2) / w);
/** Where each side parks: kind, metres towards the middle of the zone, metres across. */
export const PARK = [['jeep', 23, 5], ['jeep', 23, -3], ['tank', 24, -14], ['heli', 21, 21]];

export const MAPS = {
  kolvik: {
    name: 'Kolvik Gap', note: 'Forest, desert ridge and snow', seed: 0, snowL: [-150, -215], sun: [0.55, 0.62, 0.35], rocks: 1, wood: 0.08, leaf: 0.2,
    sites: [
      { id: 'mill', name: 'Pinewood Mill', x: -180, z: 130, r: 52, sector: 0 }, { id: 'ridge', name: 'Qasr Ridge', x: 190, z: 120, r: 46, sector: 1 }, { id: 'post', name: 'Post Kolvik', x: 0, z: -190, r: 50, sector: 2 },
      { id: 'base0', name: 'Viper LZ', x: -330, z: -50, r: 36 }, { id: 'base1', name: 'Raven LZ', x: 330, z: -50, r: 36 }, { id: 'radio', name: 'Radio Hill', x: 8, z: 62, r: 20 }, { id: 'farm', name: 'Old Farm', x: -100, z: -52, r: 26 }, { id: 'crash', name: 'Crash Site', x: 118, z: -58, r: 17 },
      { id: 'chapel', name: 'Chapel', x: -62, z: 236, r: 19 }, { id: 'depot', name: 'Fuel Depot', x: 92, z: 228, r: 24 }, { id: 'bunker', name: 'Bunker 9', x: -175, z: -205, r: 18 }, { id: 'cabin', name: 'Ranger Cabin', x: 178, z: -205, r: 16 }, { id: 'camp', name: 'Hunter Camp', x: -322, z: 172, r: 13 }, { id: 'watch', name: 'Wadi Watch', x: 322, z: 176, r: 14 }],
    roads: [['base0', 'farm'], ['farm', 'radio'], ['base0', 'mill'], ['mill', 'chapel'], ['chapel', 'depot'], ['depot', 'ridge'], ['ridge', 'base1'], ['base1', 'crash'], ['crash', 'radio'], ['base0', 'bunker'], ['bunker', 'post'], ['post', 'cabin'], ['cabin', 'base1'], ['farm', 'post'], ['crash', 'post'], ['mill', 'radio'], ['radio', 'ridge'], ['camp', 'mill'], ['watch', 'ridge']],
    militia: [['mill', 3], ['ridge', 3], ['post', 3], ['radio', 2], ['depot', 2], ['bunker', 2], ['farm', 1], ['crash', 1]], ext: ['radio', 'farm', 'crash'], cars: [['farm', 20, 14], ['depot', -4, 20], ['cabin', 14, -8], ['chapel', -14, -4]],
    shots: [[-232, 176, 7, -172, 122, 5], [238, 176, 13, 186, 112, 4], [-52, -146, 9, 6, -196, 5], [-30, 104, 7, 8, 62, 13]], stage: [214, 128],
    biome(x, z) { const w = fbm(x * 0.008 + 3, z * 0.008 - 8, 3) * 70, snow = smooth(-85, -150, z + w * 0.7 + Math.abs(x) * 0.03); return [smooth(45, 120, x + w) * smooth(-75, -10, z + w * 0.5) * (1 - snow), snow]; },
    relief: (x, z, base, rd, dry, snow) => 14 + base + dry * (rd * rd * 34 - 4) + snow * (13 + ridge(x * 0.007, z * 0.007 + 3, 4) * 17) + 24 * bump(x, z, 8, 62, 5200),
  },
  basin: {
    name: 'Dust Basin', note: 'Open desert, made for armour', seed: 11, windy: 1.15, snowL: [-4000, -4100], sun: [0.62, 0.46, -0.42], rocks: 0.5, wood: -0.4, leaf: 0.2, tint: { sun: [1.12, 0.98, 0.8], sky: [0.98, 0.97, 0.98], fog: [1.06, 0.98, 0.88] },
    sites: [
      { id: 'zahra', b: 'souk', name: 'Zahra Town', x: -165, z: -115, r: 60, sector: 0 }, { id: 'strip', b: 'airstrip', name: 'Airstrip', x: 0, z: 140, r: 74, sector: 1 }, { id: 'works', b: 'refinery', name: 'Basin Refinery', x: 170, z: -120, r: 56, sector: 2 },
      { id: 'base0', name: 'Viper LZ', x: -338, z: 70, r: 36 }, { id: 'base1', name: 'Raven LZ', x: 338, z: 70, r: 36 }, { id: 'oasis', b: 'oasis', name: 'Green Well', x: 0, z: -28, r: 30 }, { id: 'fort', b: 'fort', name: 'Old Fort', x: 4, z: -240, r: 34 },
      { id: 'gate', b: 'checkpoint', name: 'West Checkpoint', x: -190, z: 62, r: 20 }, { id: 'relay', b: 'radio', name: 'Relay Mast', x: 196, z: 50, r: 20 }, { id: 'scrap', b: 'crash', name: 'Crash Site', x: 158, z: 262, r: 18 }, { id: 'dune', b: 'watch', name: 'Dune Watch', x: -168, z: 262, r: 16 }, { id: 'tents', b: 'camp', name: 'Nomad Camp', x: -330, z: -210, r: 14 }, { id: 'pumps', b: 'depot', name: 'Pump Station', x: 330, z: -215, r: 26 }],
    roads: [['base0', 'gate'], ['gate', 'zahra'], ['base0', 'zahra'], ['zahra', 'oasis'], ['oasis', 'works'], ['works', 'base1'], ['base1', 'relay'], ['relay', 'works'], ['gate', 'strip'], ['relay', 'strip'], ['strip', 'oasis'], ['zahra', 'fort'], ['fort', 'works'], ['strip', 'dune'], ['strip', 'scrap'], ['tents', 'zahra'], ['pumps', 'works'], ['pumps', 'base1'], ['dune', 'base0']],
    militia: [['zahra', 3], ['strip', 3], ['works', 3], ['oasis', 2], ['fort', 2], ['pumps', 2], ['gate', 1], ['relay', 1]], ext: ['oasis', 'relay', 'gate'], cars: [['oasis', 20, 14], ['fort', 0, 26], ['pumps', -8, 21], ['zahra', 2, 6], ['strip', 30, -4]],
    shots: [[-212, -74, 11, -160, -116, 4], [62, 176, 9, -8, 118, 4], [218, -66, 12, 168, -122, 8], [-52, 4, 8, 4, -30, 3]], stage: [-14, 150],
    biome(x, z) { return [1 - smooth(58, 24, far(x, z, 0, -28) + fbm(x * 0.03, z * 0.03, 2) * 16) * 0.95, 0]; },
    relief: (x, z, base) => 12 + base * 0.45 + ridge(x * 0.011 + z * 0.004, z * 0.0062 - x * 0.002, 3) ** 2 * 9 + smooth(0.16, 0.25, fbm(x * 0.0046 + 40, z * 0.0046 - 12, 3)) * (22 + fbm(x * 0.03, z * 0.03, 2) * 5) - 5 * bump(x, z, 0, -28, 5000),
  },
  frost: {
    name: 'Frostline', note: 'Pine slopes and deep snow', seed: 23, windy: 1.3, snowL: [4000, 3900], sun: [-0.6, 0.38, 0.5], rocks: 0.9, wood: 0.02, leaf: 0, tint: { sun: [1.2, 1.02, 0.86], sky: [0.86, 0.95, 1.06], fog: [0.95, 0.99, 1.05] },
    sites: [
      { id: 'radar', b: 'radar', name: 'Radar Station', x: 0, z: -140, r: 52, sector: 2 }, { id: 'hval', b: 'village', name: 'Hvalsund', x: -165, z: 125, r: 56, sector: 0 }, { id: 'ore', b: 'mine', name: 'Ore Works', x: 170, z: 120, r: 54, sector: 1 },
      { id: 'base0', name: 'Viper LZ', x: -338, z: -60, r: 36 }, { id: 'base1', name: 'Raven LZ', x: 338, z: -60, r: 36 }, { id: 'pass', b: 'checkpoint', name: 'Pass Gate', x: 0, z: 40, r: 22 }, { id: 'lodge', b: 'cabin', name: 'Ski Lodge', x: -140, z: -70, r: 18 }, { id: 'vault', b: 'bunker', name: 'Bunker 4', x: 150, z: -72, r: 18 },
      { id: 'kirk', b: 'chapel', name: 'Stave Church', x: -20, z: 232, r: 19 }, { id: 'tanks', b: 'depot', name: 'Heating Plant', x: 190, z: 258, r: 26 }, { id: 'trap', b: 'camp', name: 'Trapper Camp', x: -200, z: -232, r: 14 }, { id: 'peak', b: 'watch', name: 'Peak Watch', x: 205, z: -240, r: 14 }, { id: 'mast', b: 'radio', name: 'Fjord Mast', x: -305, z: 226, r: 18 }],
    roads: [['base0', 'lodge'], ['lodge', 'radar'], ['radar', 'vault'], ['vault', 'base1'], ['base0', 'hval'], ['hval', 'pass'], ['pass', 'ore'], ['ore', 'base1'], ['lodge', 'pass'], ['vault', 'pass'], ['hval', 'kirk'], ['kirk', 'tanks'], ['tanks', 'ore'], ['mast', 'hval'], ['trap', 'lodge'], ['peak', 'vault'], ['pass', 'radar']],
    militia: [['radar', 3], ['hval', 3], ['ore', 3], ['pass', 2], ['vault', 2], ['tanks', 2], ['lodge', 1], ['mast', 1]], ext: ['pass', 'lodge', 'vault'], cars: [['lodge', 14, 8], ['kirk', -14, 4], ['tanks', -4, 21], ['hval', 2, 4], ['ore', -34, -18]],
    shots: [[-52, -96, 13, 4, -144, 8], [-222, 168, 9, -164, 122, 4], [226, 166, 15, 168, 116, 9], [-20, 84, 8, 2, 40, 3]], stage: [-151, 126],
    biome: () => [0, 1],
    relief: (x, z, base) => 18 + base * 1.1 + ridge(x * 0.0062 + 8, z * 0.0062 - 3, 4) ** 2 * 44 - 14 + 22 * bump(x, z, 0, -140, 9000),
  },
  vale: {
    name: 'Harrow Vale', note: 'Fields, brick towns and a quarry', seed: 37, windy: 0.9, snowL: [-4000, -4100], sun: [-0.5, 0.5, -0.55], rocks: 0.35, wood: -0.13, leaf: 0.72, tint: { sun: [1.1, 1, 0.86], sky: [1, 1, 1], fog: [1.02, 1, 0.94] },
    sites: [
      { id: 'market', b: 'market', name: 'Harrow Market', x: -165, z: 120, r: 58, sector: 0 }, { id: 'plant', b: 'factory', name: 'Brickworks', x: 0, z: -160, r: 56, sector: 2 }, { id: 'quarry', b: 'quarry', name: 'Stone Quarry', x: 172, z: 122, r: 46, sector: 1 },
      { id: 'base0', name: 'Viper LZ', x: -338, z: -50, r: 36 }, { id: 'base1', name: 'Raven LZ', x: 338, z: -50, r: 36 }, { id: 'fuel', b: 'station', name: 'Roadside Fuel', x: 0, z: 36, r: 24 }, { id: 'farm', name: 'Lower Farm', x: -142, z: -62, r: 27 }, { id: 'farm2', b: 'farm', name: 'Upper Farm', x: 146, z: -64, r: 27 },
      { id: 'chapel', name: 'St Orrin', x: -10, z: 236, r: 20 }, { id: 'yard', b: 'depot', name: 'Rail Yard', x: -210, z: -232, r: 26 }, { id: 'camp', name: 'Poacher Camp', x: 330, z: 190, r: 14 }, { id: 'hut', b: 'cabin', name: 'Forester Hut', x: 214, z: -236, r: 17 }, { id: 'hill', b: 'watch', name: 'Beacon Hill', x: -322, z: 206, r: 14 }],
    roads: [['base0', 'farm'], ['farm', 'fuel'], ['fuel', 'farm2'], ['farm2', 'base1'], ['base0', 'market'], ['market', 'fuel'], ['fuel', 'quarry'], ['quarry', 'base1'], ['farm', 'plant'], ['farm2', 'plant'], ['fuel', 'plant'], ['market', 'chapel'], ['chapel', 'quarry'], ['yard', 'plant'], ['yard', 'base0'], ['hut', 'plant'], ['hut', 'base1'], ['camp', 'quarry'], ['hill', 'market']],
    militia: [['market', 3], ['plant', 3], ['quarry', 3], ['fuel', 2], ['yard', 2], ['chapel', 1], ['farm', 1], ['farm2', 1]], ext: ['fuel', 'farm', 'farm2'], cars: [['fuel', 16, 14], ['farm', 20, -14], ['farm2', -20, -14], ['yard', -6, 21], ['market', 2, 5], ['chapel', -15, 0]],
    shots: [[-216, 166, 10, -164, 116, 4], [58, -112, 14, 0, -164, 6], [226, 172, 20, 172, 122, 3], [-34, 68, 7, 2, 36, 3]], stage: [-151, 121],
    biome(x, z) { return [smooth(92, 58, far(x, z, 172, 122) + fbm(x * 0.03, z * 0.03, 2) * 14) * 0.95, 0]; },
    relief: (x, z, base) => 16 + base * 0.62 - 19 * smooth(96, 52, far(x, z, 172, 122)) + 14 * bump(x, z, -322, 206, 5200),
  },
  arena: {
    name: 'Depot Yard', note: 'Compact industrial combat zone', small: true, seed: 51, windy: 0.75, snowL: [-4000, -4100], sun: [0.55, 0.62, 0.35], rocks: 0.25, wood: -0.2, leaf: 0.25,
    sites: [
      { id: 'base0', b: 'checkpoint', name: 'Viper Gate', x: -112, z: 0, r: 34 }, { id: 'base1', b: 'checkpoint', name: 'Raven Gate', x: 112, z: 0, r: 34 },
      { id: 'yard', b: 'factory', name: 'Central Depot', x: 0, z: 0, r: 54, sector: 1 },
      { id: 'north', b: 'depot', name: 'North Loading Bay', x: 0, z: -82, r: 25, sector: 0 }, { id: 'south', b: 'camp', name: 'South Service Yard', x: 0, z: 82, r: 25, sector: 2 },
      { id: 'west', b: 'bunker', name: 'West Storehouse', x: -76, z: -68, r: 22 }, { id: 'east', b: 'cabin', name: 'East Storehouse', x: 76, z: 68, r: 22 },
    ],
    roads: [['base0', 'yard'], ['base1', 'yard'], ['yard', 'north'], ['yard', 'south'], ['north', 'west'], ['south', 'east'], ['west', 'yard'], ['east', 'yard']],
    militia: [], ext: ['yard'], cars: [], shots: [[-48, -18, 7, 42, 18, 7], [0, -48, 6, 0, 42, 6]], stage: [0, 0],
    biome: () => [0, 0],
    relief: (x, z, base) => 15 + base * 0.12 + 1.8 * Math.sin(x * 0.025) * Math.cos(z * 0.022) + 3 * bump(x, z, 0, 0, 18000),
  },
  terminal: {
    name: 'Container Terminal', note: 'Tight lanes, cargo stacks and loading sheds', small: true, seed: 67, windy: 0.7, snowL: [-4000, -4100], sun: [0.55, 0.62, 0.35], rocks: 0.12, wood: -0.25, leaf: 0.08,
    sites: [
      { id: 'base0', b: 'checkpoint', name: 'Viper Gate', x: -118, z: 0, r: 30 },
      { id: 'base1', b: 'checkpoint', name: 'Raven Gate', x: 118, z: 0, r: 30 },
      { id: 'yard', b: 'factory', name: 'Container Exchange', x: 0, z: 0, r: 48, sector: 1 },
      { id: 'north', b: 'depot', name: 'North Loading Shed', x: 0, z: -82, r: 23, sector: 0 },
      { id: 'south', b: 'depot', name: 'South Freight Shed', x: 0, z: 82, r: 23, sector: 2 },
      { id: 'west', b: 'bunker', name: 'West Cargo Store', x: -76, z: -62, r: 20 },
      { id: 'east', b: 'cabin', name: 'East Cargo Store', x: 76, z: 62, r: 20 },
    ],
    roads: [['base0', 'yard'], ['base1', 'yard'], ['yard', 'north'], ['yard', 'south'], ['north', 'west'], ['south', 'east'], ['west', 'yard'], ['east', 'yard'], ['north', 'east'], ['south', 'west']],
    militia: [], ext: ['yard'], cars: [], shots: [[-42, -18, 7, 38, 18, 7], [0, -44, 6, 0, 42, 6]], stage: [0, 0],
    biome: () => [0, 0],
    relief: (x, z, base) => 15 + base * 0.08 + 1.2 * Math.sin(x * 0.021) * Math.cos(z * 0.024),
  },
  derrick: {
    name: 'Dead Derrick', note: 'Burnt-out oil field under a broken rig', small: true, seed: 79, windy: 1.1, snowL: [-4000, -4100], sun: [0.62, 0.4, -0.45], rocks: 0.3, wood: -0.4, leaf: 0.1, tint: { sun: [1.16, 0.96, 0.76], sky: [0.97, 0.95, 0.95], fog: [1.07, 0.96, 0.85] },
    sites: [
      { id: 'base0', b: 'checkpoint', name: 'Viper Gate', x: -130, z: 0, r: 30 }, { id: 'base1', b: 'checkpoint', name: 'Raven Gate', x: 130, z: 0, r: 30 },
      { id: 'north', b: 'oiltanks', name: 'Tank Battery', x: 0, z: -80, r: 30, sector: 0 },
      { id: 'mid', b: 'derrick', name: 'The Derrick', x: 0, z: 0, r: 40, sector: 1 },
      { id: 'south', b: 'oilcamp', name: 'Rig Camp', x: 0, z: 80, r: 30, sector: 2 },
    ],
    roads: [['base0', 'mid'], ['base1', 'mid'], ['mid', 'north'], ['mid', 'south'], ['base0', 'north'], ['base1', 'north'], ['base0', 'south'], ['base1', 'south']],
    militia: [], ext: ['mid'], cars: [], shots: [[-44, -30, 9, 0, 0, 8], [34, 46, 8, 0, 78, 3]], stage: [-64, 8],
    biome: () => [1, 0],
    relief: (x, z, base) => 14 + base * 0.14,
  },
  shellfall: {
    name: 'Shellfall Square', note: 'A town square broken by artillery', small: true, seed: 83, windy: 0.8, snowL: [-4000, -4100], sun: [-0.5, 0.42, -0.5], rocks: 0.15, wood: -0.2, leaf: 0.5, tint: { sun: [1.02, 0.97, 0.9], sky: [0.93, 0.95, 0.98], fog: [0.98, 0.97, 0.95] },
    sites: [
      { id: 'base0', b: 'checkpoint', name: 'Viper Gate', x: -130, z: 0, r: 30 }, { id: 'base1', b: 'checkpoint', name: 'Raven Gate', x: 130, z: 0, r: 30 },
      { id: 'north', b: 'shellchurch', name: 'Fallen Church', x: 0, z: -84, r: 30, sector: 0 },
      { id: 'mid', b: 'shellsquare', name: 'The Square', x: 0, z: 0, r: 46, sector: 1 },
      { id: 'south', b: 'shellrow', name: 'Market Row', x: 0, z: 84, r: 30, sector: 2 },
    ],
    roads: [['base0', 'mid'], ['base1', 'mid'], ['mid', 'north'], ['mid', 'south'], ['base0', 'north'], ['base1', 'north'], ['base0', 'south'], ['base1', 'south']],
    militia: [], ext: ['mid'], cars: [], shots: [[-40, -22, 11, 4, 4, 3], [36, -52, 9, 0, -86, 6]], stage: [-64, 8],
    biome: () => [0, 0],
    relief: (x, z, base) => 15 + base * 0.1,
  },
  blown: {
    name: 'Blown Depot', note: 'A supply depot after the magazine went up', small: true, seed: 89, windy: 0.9, snowL: [-4000, -4100], sun: [0.5, 0.45, 0.55], rocks: 0.2, wood: -0.3, leaf: 0.15, tint: { sun: [1.06, 0.95, 0.86], sky: [0.92, 0.93, 0.95], fog: [0.97, 0.94, 0.91] },
    sites: [
      { id: 'base0', b: 'checkpoint', name: 'Viper Gate', x: -130, z: 0, r: 30 }, { id: 'base1', b: 'checkpoint', name: 'Raven Gate', x: 130, z: 0, r: 30 },
      { id: 'north', b: 'blownfuel', name: 'Fuel Point', x: 0, z: -82, r: 30, sector: 0 },
      { id: 'mid', b: 'blownhall', name: 'Ground Zero', x: 0, z: 0, r: 44, sector: 1 },
      { id: 'south', b: 'blownyard', name: 'Loading Dock', x: 0, z: 82, r: 30, sector: 2 },
    ],
    roads: [['base0', 'mid'], ['base1', 'mid'], ['mid', 'north'], ['mid', 'south'], ['base0', 'north'], ['base1', 'north'], ['base0', 'south'], ['base1', 'south']],
    militia: [], ext: ['mid'], cars: [], shots: [[-44, -28, 10, 0, 0, 3], [34, 50, 8, 0, 82, 2]], stage: [-64, 8],
    biome: () => [0.55, 0],
    relief: (x, z, base) => 15 + base * 0.1,
  },
};
export const MAP_IDS = Object.keys(MAPS);
/** Maps compact enough to host with friends. */
export const SMALL_IDS = new Set(MAP_IDS.filter((k) => MAPS[k].small));

/** Point the shared tables at one zone. Site heights are filled in when its ground is generated. */
export function useMap(id) {
  const m = MAPS[id] || MAPS.kolvik; MAP.id = MAPS[id] ? id : 'kolvik'; MAP.cur = m; SITES.length = 0; SITES.push(...m.sites); ROADS.length = 0; ROADS.push(...m.roads); BASES.length = 0; BASES.push(SITES.find((s) => s.id === 'base0'), SITES.find((s) => s.id === 'base1')); return m;
}
useMap('kolvik');
