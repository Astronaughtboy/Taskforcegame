// What things cost, what acts pay, and what the zone takes out of a body. Numbers only: the match authority applies
// the money, and each player's own machine runs their thirst.
import { clamp, dist2 } from './core.js';
import { WEAPONS, W_IDX, CLASSES } from './weapons.js';
import { MEDS, MED_IDS } from './medic.js';

/** The rifle nobody is ever refused. */
export const ISSUE = W_IDX.kr74;
/** Cash at the first drop, the least you are sent back with, and the share of it that falls with you. */
export const START = 2000, FLOOR = 400, SPILL = 0.5;
const COST = { ax7: 380, sx10: 210, mg7: 700, cs45: 380, tg38: 400, gp11: 60, an50: 260, ms12: 160, kr54: 180, rk74: 500, tc16: 350, tc9: 170, tm110: 800, pm9k: 120, gx36c: 330, hr16: 420, ks12: 300, fs58p: 520, kr74: 0, tc4: 250, bx5: 300, gx36: 320, vk9: 400, hr17: 450, fs58: 500, pm9: 150, v45: 180, pd57: 260, ks19: 200, br12: 120, as12: 350, sl12: 200, rp46: 600, mg5: 650, sv10: 550, dm14: 600, wr30: 450, kv98: 700, lr338: 950, hs50: 1500, sa50: 1900, rl7: 700, p9: 0, hc45: 80, mp18: 140, rv44: 160, knife: 0, sledge: 0, hatchet: 0, machete: 0, shovel: 0, crow: 0 };
export const PRICE = WEAPONS.map((w) => COST[w.id] ?? 300);

/** Every act that pays: cash, then the words that go with it. */
export const PAY = {
  'ENEMY DOWN': [150, 'Enemy down'], HEADSHOT: [200, 'Headshot'], 'MILITIA DOWN': [60, 'Militia down'], ASSIST: [75, 'Assist'],
  'SECTOR SECURED': [300, 'Sector secured'], 'HOT SECTOR SECURED': [600, 'Hot sector secured'], HOLDING: [40, 'Holding the sector'], 'HOLDING HOT': [80, 'Holding the hot sector'],
  'VEHICLE DESTROYED': [400, 'Vehicle destroyed'], TREATED: [75, 'Squadmate treated'], 'COVER BUILT': [50, 'Cover built where it counts'], SCAVENGED: [15, 'Scavenged'],
  'FOUND CASH': [1, 'Found cash'], 'TOOK CASH': [1, 'Taken off the dead'], EXTRACTED: [500, 'Extracted'], 'FRIENDLY FIRE': [-150, 'Friendly fire'], SPENT: [-1, 'Spent'],
};

/** Shop shelves. it: what is handed over. v: a vehicle is driven or flown in instead. */
export const GOODS = [
  { id: 'med', n: 'Field dressing', p: 60, it: { k: 'med' } }, { id: 'plate', n: 'Armour plate', p: 150, it: { k: 'plate' } }, { id: 'ammo', n: 'Ammunition', p: 80, it: { k: 'ammo' } },
  { id: 'food', n: 'Water and rations', p: 40, it: { k: 'food' } }, { id: 'frag', n: 'Two frags', p: 120, it: { k: 'frag' } }, { id: 'smoke', n: 'Two smokes', p: 80, it: { k: 'smoke' } }, { id: 'charge', n: 'Breaching charge', p: 180, it: { k: 'charge' } }];
export const WORKS = [{ id: 'bags', n: 'Sandbag wall', p: 120, it: { k: 'bags' } }, { id: 'wall', n: 'Gabion wall', p: 260, it: { k: 'wall' } }];
export const RIDES = [{ id: 'v_car', n: 'Field Pickup', p: 500, v: 'car' }, { id: 'v_jeep', n: 'Warden 4x4', p: 900, v: 'jeep' }, { id: 'v_heli', n: 'Kestrel', p: 2400, v: 'heli' }, { id: 'v_tank', n: 'Bastion', p: 2800, v: 'tank' }];
export const REMOTE = [{ id: 'drone', n: 'Attack drone', p: 400, pic: 'heli', it: { k: 'drone' } }, { id: 'rccar', n: 'RC bomb car', p: 300, pic: 'car', it: { k: 'rccar' } }];
export const ARMS = CLASSES.map((c) => ({ k: c.k, n: c.name, list: c.guns.map((w) => ({ id: 'w' + w, n: WEAPONS[w].name, p: PRICE[w] || 100, w })) }));
export const CARE = [GOODS[0], ...MED_IDS.map((k) => ({ id: k, n: MEDS[k].n, p: MEDS[k].p, it: { k } }))];
const ALL = new Map([...GOODS, ...CARE, ...WORKS, ...REMOTE, ...RIDES, ...ARMS.flatMap((c) => c.list)].map((q) => [q.id, q]));
/** One line of the price list, or undefined for anything that is not on it. */
export const ware = (id) => ALL.get(String(id));
export const money = (n) => '$' + Math.round(n).toLocaleString('en-US');

/** The most of each thing one man carries, and how many come at a time. */
export const CAP = { med: 5, plate: 4, frag: 4, smoke: 4, charge: 3, food: 4, bags: 3, wall: 2, drone: 2, rccar: 2, ...Object.fromEntries(MED_IDS.map((k) => [k, MEDS[k].cap])) }, EACH = { frag: 2, smoke: 2 };
/** What a man with this much money goes in with: what he asked for, else the free rifle. */
export function kitFor(want, cash) {
  const pis = CLASSES.find((c) => c.k === 'pis').guns, s = pis.includes(want?.s) ? want.s : W_IDX.p9, w = WEAPONS[want?.w] && !pis.includes(want.w) && WEAPONS[want.w].cls !== 'rl' && !WEAPONS[want.w].melee ? want.w : ISSUE;
  if (PRICE[w] + PRICE[s] <= cash) return [w, s, PRICE[w] + PRICE[s]]; if (PRICE[w] <= cash) return [w, W_IDX.p9, PRICE[w]]; return [ISSUE, W_IDX.p9, 0];
}

// ------------------------------------------------------------- wounds
export const WOUNDS = 5;
/** Hit points a second lost through n open wounds. */
export const bleedRate = (n) => (n <= 0 ? 0 : 0.4 * n + 0.11 * n * n);
/** A hit this heavy, on a body already this shaken, puts a man on the ground for DOWN seconds. */
export const SHOCK = { hit: 46, sum: 60, down: 1.9, again: 14, fade: 16 };

// ------------------------------------------------------------- the zone
/** Water, food and warmth of one body, 0 to 100. Slow enough that a short match never notices. */
export class Needs {
  constructor() { this.reset(); }
  /** keep: a later life in a long match. The zone does not forget, but nobody drops in already dying. */
  reset(keep) { if (keep) { this.water = clamp(this.water, 35, 100); this.food = clamp(this.food, 35, 100); this.warm = clamp(this.warm, 45, 100); } else { this.water = 90; this.food = 90; this.warm = 88; } this.out = 0; this.said = {}; }
  /** place: { dry, snow, rain, wind, roof }. Returns why a point of health is lost now, or null. */
  step(dt, sprint, place) {
    const { dry, snow, rain, wind, roof } = place; this.water = Math.max(0, this.water - dt * (0.095 + (sprint ? 0.07 : 0)) * (1 + 0.35 * dry)); this.food = Math.max(0, this.food - dt * (0.058 + (sprint ? 0.03 : 0)));
    const chill = roof ? -1.3 : snow * Math.min(0.2, 0.1 + 0.05 * rain + 0.007 * wind) + (1 - snow) * (rain * 0.13 * (1 - 0.6 * dry) - 0.12 * (1 - rain)) - (sprint ? 0.05 : 0); this.warm = clamp(this.warm - chill * dt, 0, 100);
    if (this.water > 0 && this.food > 0 && this.warm > 0) { this.out = 0; return null; } this.out += dt; if (this.out < 3) return null; this.out = 0; return this.water <= 0 ? 'thirst' : this.warm <= 0 ? 'cold' : 'hunger';
  }
  eat() { this.water = Math.min(100, this.water + 45); this.food = Math.min(100, this.food + 45); this.warm = Math.min(100, this.warm + 25); this.said = {}; }
  /** A line to say when something first runs low, once each time it does. */
  word(key) {
    for (const [k, lo, a, b] of [['water', 30, 'You are thirsty. Your wind comes back slowly', 'You are badly dehydrated'], ['food', 30, 'You are hungry. You tire sooner', 'You are starving'], ['warm', 30, 'You are cold and your hands shake. Get under a roof, or eat', 'You are freezing. Get indoors']]) {
      const v = this[k]; if (v > 45) { this.said[k] = 0; continue; } const s = v < 10 ? 2 : v < lo ? 1 : 0; if (s > (this.said[k] || 0)) { this.said[k] = s; return (s > 1 ? b : a) + (k === 'warm' ? '' : `. ${key} to eat and drink`); }
    } return null;
  }
  /** 0 to 1: how much of a man's wind is left to him, and how fast it returns. */
  get wind() { return this.food < 30 ? 0.4 + 0.6 * this.food / 30 : 1; }
  get rest() { return this.water < 30 ? 0.4 + 0.6 * this.water / 30 : 1; }
  get cold() { return clamp(1 - this.warm / 30, 0, 1); }
}

/** Where a man can spend: 'base', 'sector', or null. */
export function shopAt(a, match, bases, r) { if (!a || !a.alive || match.phase === 'end' || match.phase === 'idle' || a.team > 1) return null; const b = bases[a.team]; if (dist2(a.x, a.z, b.x, b.z) < 3600) return 'base'; for (const s of match.sectors) if (s.owner === a.team && !s.n[1 - a.team] && dist2(a.x, a.z, s.x, s.z) < r * r) return 'sector'; return null; }
