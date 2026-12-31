// What a player can choose: attachments and appearance. Plain data, shared by the game, the menus and
// the netcode. Each choice packs into one small integer, and every integer in range is a valid choice.
import { WEAPONS } from './weapons.js';

// ------------------------------------------------------------- attachments
const scale = (o) => (w) => { for (const k in o) w[k] *= o[k]; };
/** A sight picture: how much it magnifies and what is drawn. `cant`: the rifle rolls to use it. */
const see = (zoom, dot = 0, scope = 0, cant = 0, lens = 0, reticle = '') => ({ zoom, dot, scope, cant, lens, reticle, zr: null });
/** Glass with a zoom ring: how far it turns out and in, and the numbers printed at each end. */
const ring = (m, lo, hi, a, b) => { m.zr = [lo, hi, a, b]; return m; }, RINGS = { lr338: [3.9, 9, 5, 12], kv98: [2.6, 7.7, 3.5, 10], hs50: [3.8, 9, 5, 12], sa50: [3.1, 9, 4, 12] };
const printed = (r, z) => r[2] + (r[3] - r[2]) * (z - r[0]) / (r[1] - r[0]);
export const powerOf = (r, z) => { const p = printed(r, z); return (p < 9.95 ? p.toFixed(1).replace('.0', '') : Math.round(p)) + 'x'; };
/** The power printed on a scope turned to z. Fixed scopes of 3x magnify 3 times or less, stronger ones more, so what they magnify stands in for it. */
export const zoomOf = (w, z) => (w.zr ? printed(w.zr, z) : z);
/** Whether a scope turned to z is low power, 3x or less as printed: the front of the gun shows in the bottom of its glass. */
export const LOW_ZOOM = 3;
export const lowZoom = (w, z) => !!w.scope && zoomOf(w, z) < LOW_ZOOM + 0.05;
/** f: what it does to the weapon's numbers. n: the line the loadout screen shows. g: grams, and every hundred of them slows the gun a little. */
export const SLOTS = [
  { k: 'optic', name: 'Optic', opts: [
    { name: 'Iron sights', n: 'Nothing in the way' },
    { name: 'Tube red dot', n: 'Clear, fast sight picture', g: 200, f: (w) => { w.modes = [see(Math.max(w.zoom, 1.3), 1)]; } },
    { name: 'Holographic', n: 'Wide window, ring and dot', g: 290, f: (w) => { w.modes = [see(Math.max(w.zoom, 1.5), 2)]; w.adsT *= 1.04; } },
    { name: 'Prism 3x', n: 'Etched 3x sight, slower to raise', g: 330, f: (w) => { w.modes = [see(2.8, 0, 2, 0, 0, 'acog')]; w.adsT *= 1.2; w.ads *= 0.7; } },
    { name: 'Scope 3-9x', n: 'Zooms for long range, poor up close', g: 640, f: (w) => { w.modes = [ring(see(4.6, 0, 1, 0, 0, 'sniper'), 2.3, 6.9, 3, 9)]; w.adsT *= 1.34; w.ads *= 0.45; w.hip *= 1.1; } },
    { name: 'Micro dot', n: 'The lightest dot, on a riser', g: 105, f: (w) => { w.modes = [see(Math.max(w.zoom, 1.25), 1)]; w.adsT *= 0.97; } },
    { name: 'Open reflex', n: 'Single lens, nothing to look through', g: 60, f: (w) => { w.modes = [see(Math.max(w.zoom, 1.2), 1)]; w.adsT *= 0.95; w.ads *= 1.06; } },
    { name: 'Holographic + 3x', n: 'Magnifier flips in and out', g: 590, f: (w) => { w.modes = [see(Math.max(w.zoom, 1.5), 2), see(3, 2, 2, 0, 1, 'ta11')]; w.adsT *= 1.1; } },
    { name: 'Combat 4x', n: 'Fixed 4x with drop marks', g: 435, f: (w) => { w.modes = [see(3.6, 0, 2, 0, 0, 'acog')]; w.adsT *= 1.24; w.ads *= 0.6; } },
    { name: 'Variable 1-6x', n: 'Zooms from near to far, heavy', g: 730, f: (w) => { w.modes = [see(1.35, 1, 2, 0, 2), ring(see(4.6, 0, 1, 0, 1, 'sniper'), 1.9, 4.6, 2, 6)]; w.adsT *= 1.26; w.ads *= 0.62; } },
    { name: 'Side-mount 4x', n: 'Clamps to the receiver, irons stay clear', g: 580, f: (w) => { w.modes = [see(3.4, 0, 1, 0, 0, 'sniper'), see(w.zoom)]; w.adsT *= 1.22; w.ads *= 0.6; } },
    { name: 'Side-mount dot', n: 'Clamps to the receiver, small bright dot', g: 380, f: (w) => { w.modes = [see(Math.max(w.zoom, 1.25), 1)]; w.adsT *= 1.02; } },
    { name: 'TA01 ACOG', n: 'Fixed 4x prism, fine crosshair', g: 390, f: (w) => { w.modes = [see(3.7, 0, 2, 0, 0, 'ta01')]; w.adsT *= 1.22; w.ads *= 0.62; } },
    { name: 'TA11 ACOG', n: 'Fixed 3.5x prism, illuminated centre', g: 410, f: (w) => { w.modes = [see(3.3, 0, 2, 0, 0, 'ta11')]; w.adsT *= 1.2; w.ads *= 0.65; } },
    { name: 'Prism Arms 3x', n: 'Compact prism with horseshoe reticle', g: 340, f: (w) => { w.modes = [see(2.8, 0, 2, 0, 0, 'prism')]; w.adsT *= 1.16; } },
    { name: 'PSO 4x', n: 'Russian-style rangefinding scope', g: 480, f: (w) => { w.modes = [see(3.8, 0, 1, 0, 0, 'pso')]; w.adsT *= 1.24; w.ads *= 0.58; } },
    { name: 'PU 3.5x', n: 'Compact vintage crosshair scope', g: 360, f: (w) => { w.modes = [see(3.2, 0, 1, 0, 0, 'pu')]; w.adsT *= 1.18; } },
    { name: 'FF 3-12x', n: 'Variable precision optic', g: 690, f: (w) => { w.modes = [ring(see(4.6, 0, 1, 0, 0, 'ff'), 2.2, 7.2, 3, 12)]; w.adsT *= 1.3; w.ads *= 0.48; } },
    { name: 'HAMR 4x', n: 'Combat optic with mil marks', g: 510, f: (w) => { w.modes = [see(3.8, 0, 1, 0, 0, 'hamr')]; w.adsT *= 1.24; w.ads *= 0.58; } },
    { name: 'BRAVO 4x', n: 'Illuminated drop-compensating reticle', g: 500, f: (w) => { w.modes = [see(3.8, 0, 1, 0, 0, 'bravo')]; w.adsT *= 1.24; w.ads *= 0.58; } },
    { name: 'Burris TAC 30', n: 'Low-power variable optic', g: 560, f: (w) => { w.modes = [ring(see(3.1, 0, 1, 0, 0, 'tac30'), 1.2, 3.1, 1, 4)]; w.adsT *= 1.18; } },
    { name: 'HHS-1', n: 'Holographic sight with magnifier', g: 590, f: (w) => { w.modes = [see(1.5, 2), see(3, 2, 2, 0, 1, 'hhs')]; w.adsT *= 1.1; } },
    { name: 'Leupold Mk4', n: 'Precision variable-power scope', g: 720, f: (w) => { w.modes = [ring(see(5, 0, 1, 0, 0, 'mk4'), 2.5, 8, 3, 10)]; w.adsT *= 1.34; w.ads *= 0.44; } },
    { name: 'Elcan Specter', n: 'Switchable 1x and 4x optic', g: 650, f: (w) => { w.modes = [see(1.35, 1), see(3.8, 0, 1, 0, 1, 'elcan')]; w.adsT *= 1.22; } },
    { name: 'March Tactical', n: 'High-magnification precision scope', g: 760, f: (w) => { w.modes = [ring(see(6, 0, 1, 0, 0, 'march'), 3, 10, 5, 20)]; w.adsT *= 1.4; w.ads *= 0.4; } },
    { name: 'VUDU 1-6x', n: 'Variable low-power combat optic', g: 610, f: (w) => { w.modes = [see(1.35, 1), ring(see(3.8, 0, 1, 0, 1, 'vudu'), 1.2, 3.8, 1, 6)]; w.adsT *= 1.2; } },
    { name: 'Nightforce ATACR', n: 'Precision variable-power scope', g: 780, f: (w) => { w.modes = [ring(see(6, 0, 1, 0, 0, 'atacr'), 2.5, 10, 4, 25)]; w.adsT *= 1.38; w.ads *= 0.4; } },
    { name: 'Valday 1P87', n: 'Compact illuminated optic', g: 320, f: (w) => { w.modes = [see(1.5, 2, 0, 0, 0, 'valday')]; w.adsT *= 1.06; } }] },
  { k: 'muzzle', name: 'Muzzle', opts: [
    { name: 'Factory', n: 'As it left the factory' },
    { name: 'Suppressor', n: 'Quiet, no flash, long', g: 520, f: (w) => { w.quiet = 1; w.v = Math.round(w.v * 1.01); scale({ kick: 0.88, fall: 0.92, adsT: 1.05 })(w); } },
    { name: 'Compensator', n: 'Less sideways kick, louder', g: 110, f: scale({ side: 0.55, kick: 0.92 }) },
    { name: 'Muzzle brake', n: 'Least climb, big side blast', g: 130, f: scale({ kick: 0.74, side: 1.12 }) },
    { name: 'Short suppressor', n: 'Handy, some of the noise stays', g: 340, f: (w) => { w.quiet = 1; scale({ kick: 0.93, fall: 0.86, adsT: 1.02 })(w); } },
    { name: 'Flash hider', n: 'Three prongs, almost no flash', g: 85, f: (w) => { w.hide = 1; w.side *= 0.94; } },
    { name: 'Tight choke', n: 'Keeps the pattern together', g: 70, f: scale({ ads: 0.66, hip: 0.8, fall: 1.2 }) },
    { name: 'Duckbill', n: 'Spreads shot wide and flat', g: 120, f: scale({ ads: 1.35, hip: 1.18, fall: 0.86, kick: 0.94 }) }] },
  { k: 'under', name: 'Underbarrel', opts: [
    { name: 'None', n: 'Lightest' },
    { name: 'Vertical grip', n: 'Less climb', g: 110, f: scale({ kick: 0.84, adsT: 1.02 }) },
    { name: 'Angled grip', n: 'Faster aim, less sideways kick', g: 85, f: scale({ side: 0.76, adsT: 0.88 }) },
    { name: 'Bipod', n: 'Very steady when low and still', g: 390, f: (w) => { w.bipod = 1; w.adsT *= 1.05; } },
    { name: 'Stubby grip', n: 'A little of everything, small', g: 65, f: scale({ kick: 0.92, side: 0.92, adsT: 0.96 }) },
    { name: 'Hand stop', n: 'Quickest to raise', g: 25, f: scale({ side: 0.93, adsT: 0.91 }) },
    { name: 'Grip with legs', n: 'A grip that opens into a bipod', g: 250, f: (w) => { w.bipod = 1; scale({ kick: 0.9, adsT: 1.06 })(w); } }] },
  { k: 'mag', name: 'Magazine', opts: [
    { name: 'Standard', n: 'Factory magazine' },
    { name: 'Extended', n: 'Half as many rounds again', g: 260, f: (w) => { w.mag = Math.round(w.mag * 1.5); w.rel *= 1.14; w.relE *= 1.14; } },
    { name: 'Quick-pull', n: 'Loop on the base, faster reload', g: 20, f: scale({ rel: 0.8, relE: 0.8 }) },
    { name: 'Short', n: 'Light and clear of the ground', g: -150, f: (w) => { w.mag = Math.max(4, Math.round(w.mag * 0.667 / 5) * 5); scale({ rel: 0.9, relE: 0.9, adsT: 0.95 })(w); } },
    { name: 'Drum', n: 'Most rounds, heavy, slow to change', g: 980, f: (w) => { w.mag = Math.round(w.mag * 2.5); w.rel *= 1.42; w.relE *= 1.42; w.kick *= 0.95; } },
    { name: 'Coupled pair', n: 'Two clamped together, very quick swap', g: 400, f: scale({ rel: 0.64, relE: 0.7, adsT: 1.03 }) }] },
  { k: 'tac', name: 'Side rail', opts: [
    { name: 'None', n: 'Lightest' },
    { name: 'Red laser', n: 'Tighter hip fire, marks your aim', g: 120, f: (w) => { w.hip *= 0.66; w.laser = 1; } },
    { name: 'Green laser', n: 'Seen better by day, heavier box', g: 210, f: (w) => { w.hip *= 0.6; w.laser = 2; } },
    { name: 'Rangefinder', n: 'Reads the distance while you aim', g: 240, f: (w) => { w.range = 1; } },
    { name: 'Weapon light', n: 'Lights up dark places where you point', g: 190, f: (w) => { w.hip *= 0.86; w.light = 1; } }] },
  { k: 'barrel', name: 'Barrel', opts: [
    { name: 'Factory', n: 'As it left the factory' },
    { name: 'Short', n: 'Handy, slower rounds, more flash', g: -240, f: (w) => { w.v = Math.round(w.v * 0.91); scale({ adsT: 0.9, kick: 1.1, ads: 1.15, fall: 0.84 })(w); } },
    { name: 'Long', n: 'Faster, flatter rounds, slow to swing', g: 230, f: (w) => { w.v = Math.round(w.v * 1.06); scale({ adsT: 1.1, kick: 0.94, ads: 0.88, fall: 1.15 })(w); } },
    { name: 'Heavy', n: 'Steadiest, holds its aim in long bursts', g: 520, f: scale({ kick: 0.86, side: 0.84, ads: 0.84, adsT: 1.04 }) }] },
  { k: 'stock', name: 'Stock', opts: [
    { name: 'Factory', n: 'As it left the factory' },
    { name: 'Collapsible', n: 'Six positions, light', g: -40, f: scale({ adsT: 0.95, kick: 1.03 }) },
    { name: 'Skeleton', n: 'Bare frame, quick but it kicks', g: -210, f: scale({ adsT: 0.89, kick: 1.12, side: 1.06 }) },
    { name: 'Precision', n: 'Cheek rest and butt spike, steadiest', g: 460, f: scale({ kick: 0.84, side: 0.86, ads: 0.86, adsT: 1.09 }) },
    { name: 'No stock', n: 'Shortest, hard to hold down', g: -420, f: scale({ adsT: 0.78, kick: 1.42, side: 1.36, ads: 1.8, hip: 1.08 }) },
    { name: 'Recoil pad', n: 'Soft rubber over the butt', g: 90, f: scale({ kick: 0.9 }) },
    { name: 'Cheek riser', n: 'Head stays behind the glass', g: 130, f: scale({ side: 0.88, ads: 0.93 }) }] },
  { k: 'grip', name: 'Pistol grip', opts: [
    { name: 'Factory', n: 'As it left the factory' },
    { name: 'Rubber sleeve', n: 'Soaks up some kick', g: 45, f: scale({ kick: 0.95, side: 0.95 }) },
    { name: 'Grip tape', n: 'Sure hold, quicker to the shoulder', g: 8, f: scale({ adsT: 0.96 }) },
    { name: 'Palm shelf', n: 'Rests the hand for careful shots', g: 95, f: scale({ ads: 0.88, side: 0.96, adsT: 1.02 }) }] },
  { k: 'ammo', name: 'Ammunition', opts: [
    { name: 'Ball', n: 'Standard issue' },
    { name: 'Armour piercing', n: 'Goes through walls and metal, small wound', f: (w) => { w.dmg *= 0.93; w.pen = 1.7; w.v = Math.round(w.v * 1.02); } },
    { name: 'Hollow point', n: 'Bigger wound, stopped by thin cover', f: (w) => { w.dmg *= 1.13; w.pen = 0.45; w.v = Math.round(w.v * 0.98); } },
    { name: 'Subsonic', n: 'No crack, drops a lot', f: (w) => { w.v = Math.min(w.v, 315); w.dmg *= 0.82; w.kick *= 0.78; w.pen = 0.7; w.hush = 1; } },
    { name: 'Match', n: 'Hand picked, tightest groups', f: scale({ ads: 0.62, kick: 1.02 }) },
    { name: 'Slug', n: 'One heavy ball in place of shot', f: (w) => { w.cal = 'slug'; w.dmg = Math.round(w.dmg * (w.pellets || 1) * 0.64); w.pellets = 0; w.ads *= 0.11; w.hip *= 0.85; w.fall = Math.round(w.fall * 2.6); w.v = 450; w.kick *= 1.1; } },
    { name: 'Flechette', n: 'Steel darts, longer reach, less stop', f: (w) => { w.cal = 'dart'; w.dmg *= 0.72; w.pellets = Math.round(w.pellets * 1.35); w.ads *= 0.72; w.v = 550; w.fall = Math.round(w.fall * 1.6); } },
    { name: 'Tracer', n: 'Every round glows: easy to aim, easy to be seen', f: (w) => { w.trace = 1; w.dmg *= 0.93; } }] },
  { k: 'offset', name: 'Second sight', opts: [
    { name: 'None', n: 'Lightest' },
    { name: 'Canted irons', n: 'Roll the gun for close work', g: 90, f: (w) => { w.modes.push(see(1.2, 0, 0, 1)); } },
    { name: 'Canted dot', n: 'A small dot beside the main glass', g: 70, f: (w) => { w.modes.push(see(1.25, 1, 0, 1)); } }] },
];
// The other kind of round carried for the same gun. The same list again, with the plain round last because 0 means none.
SLOTS.push({ k: 'ammo2', name: 'Second ammo', opts: [{ name: 'None', n: 'Every magazine is the same' }, ...SLOTS[8].opts.slice(1).map((o) => ({ name: o.name, n: o.n })), { name: 'Ball', n: 'Standard issue' }] });
SLOTS.push({ k: 'reticle', name: 'Reticle', opts: [
  { name: 'Optic default', n: 'Use the reticle etched for this optic' },
  { name: 'Fine crosshair', n: 'Thin centre cross with fine stadia' },
  { name: 'Mil-dot', n: 'Crosshair with evenly spaced range dots' },
  { name: 'Duplex', n: 'Fine centre with thicker outer posts' },
  { name: 'Red chevron', n: 'Illuminated upward chevron' },
  { name: 'Horseshoe dot', n: 'Open circle with a centre point' },
  { name: 'German 4', n: 'Heavy outer posts and fine centre' },
  { name: 'Range ladder', n: 'Vertical drop marks below centre' },
] });
const R = (n) => Array.from({ length: n }, (_, i) => i), N0 = [0];
// What fits is decided by the real thing: the rail or dovetail on top, the thread and bore at the muzzle, whether the stock comes off, and which rounds are loaded in that calibre.
const GLASS = R(28), NEAR = [0, 1, 2, 5, 6], HANDY = [0, 1, 2, 5, 6, 3, 7], MUZ = [0, 1, 2, 3, 4, 5], RAIL = [0, 1, 2, 4, 5, 3, 6], HOLD = [0, 1, 2, 4, 5], LEGS = [0, 3, 6], TAC = R(5), LAS = R(4), SIDE = [...R(10), 10, 11], BAR = R(4), ANY = [0, 1, 2, 3, 4], PAD = [0, 5, 6], GR = R(4), OFF = R(3);
const RIFLE = [0, 1, 2, 3, 4, 7], MID = [0, 1, 2, 7], FAR = [0, 1, 4, 7], SHOT = [0, 5, 6], ALLM = R(6);
/** Which options each weapon takes, slot by slot: optic, muzzle, under, mag, side rail, barrel, stock, grip, rounds, second sight. */
const FIT = {
  kr74: [SIDE, MUZ, RAIL, ALLM, TAC, BAR, ANY, GR, RIFLE, OFF], tc4: [GLASS, MUZ, RAIL, ALLM, TAC, BAR, ANY, GR, RIFLE, OFF], bx5: [GLASS, MUZ, HOLD, [0, 1, 2, 5], TAC, N0, [0, 5], GR, RIFLE, OFF], hr17: [GLASS, MUZ, RAIL, [0, 1, 2, 3], TAC, BAR, ANY, GR, RIFLE, OFF],
  gx36: [GLASS, MUZ, RAIL, ALLM, TAC, BAR, ANY, GR, RIFLE, OFF], vk9: [SIDE, N0, HOLD, [0, 1, 2], TAC, N0, PAD, N0, [0, 1, 7], OFF], fs58: [GLASS, MUZ, RAIL, [0, 1, 2, 3], TAC, BAR, ANY, GR, RIFLE, OFF],
  pm9: [HANDY, MUZ, HOLD, [0, 1, 2, 3, 5], TAC, [0, 1], ANY, GR, RIFLE, N0], v45: [HANDY, MUZ, HOLD, [0, 1, 2, 3], TAC, N0, ANY, GR, MID, OFF], pd57: [HANDY, [0, 1, 4], N0, [0, 2], TAC, N0, N0, N0, [0, 2, 3, 7], N0], ks19: [HANDY, MUZ, N0, N0, TAC, N0, N0, N0, RIFLE, N0],
  br12: [NEAR, [0, 1, 6, 7], N0, N0, TAC, N0, PAD, N0, SHOT, N0], as12: [HANDY, [0, 1, 3, 6, 7], HOLD, [0, 1, 2, 4], TAC, N0, N0, N0, SHOT, N0], sl12: [GLASS, [0, 1, 4], N0, N0, TAC, N0, PAD, N0, [0, 4], N0],
  rp46: [HANDY, MUZ, LEGS, N0, TAC, N0, PAD, GR, [0, 1, 7], N0], mg5: [GLASS, MUZ, [0, 1, 3, 6], N0, TAC, BAR, [0, 5], GR, [0, 1, 7], OFF],
  sv10: [N0, MUZ, [0, 1, 2, 4, 3], [0, 1, 2], TAC, N0, PAD, N0, FAR, N0], dm14: [GLASS, MUZ, [0, 1, 4, 5, 3, 6], [0, 1, 2, 3], TAC, BAR, PAD, N0, FAR, OFF],
  lr338: [GLASS, [0, 1, 3], LEGS, [0, 1, 2], TAC, N0, PAD, N0, FAR, OFF], kv98: [GLASS, MUZ, LEGS, [0, 1, 2], TAC, N0, PAD, N0, [0, 1, 3, 4, 7], OFF], wr30: [GLASS, [0, 1, 4], N0, N0, N0, BAR, PAD, N0, [0, 1, 2, 4], N0], hs50: [GLASS, [0, 1], LEGS, [0, 2], TAC, N0, PAD, N0, FAR, OFF], sa50: [GLASS, [0, 1], LEGS, [0, 2], TAC, N0, PAD, N0, FAR, OFF],
  p9: [[0, 1], [0, 1, 2, 4], N0, [0, 1, 2], LAS, N0, N0, [0, 1, 2], [0, 1, 2, 3, 7], N0], hc45: [[0, 1], [0, 1, 2, 4], N0, [0, 1, 2], LAS, N0, N0, [0, 1, 2], [0, 1, 2, 7], N0], mp18: [[0, 1], [0, 1, 2, 4], N0, [0, 1, 2], LAS, N0, N0, [0, 1, 2], [0, 1, 2, 3, 7], N0], rv44: [[0, 1], N0, N0, N0, LAS, N0, N0, [0, 1, 2], [0, 1, 2], N0],
  rl7: SLOTS.map(() => N0), knife: SLOTS.map(() => N0), sledge: SLOTS.map(() => N0), hatchet: SLOTS.map(() => N0), machete: SLOTS.map(() => N0), shovel: SLOTS.map(() => N0), crow: SLOTS.map(() => N0),
  kr54: [SIDE, MUZ, HOLD, ALLM, TAC, N0, ANY, GR, RIFLE, OFF], rk74: [SIDE, MUZ, RAIL, [0, 2, 4, 5], TAC, N0, ANY, GR, FAR, OFF], tc16: [GLASS, MUZ, RAIL, ALLM, TAC, [0, 1, 3], ANY, GR, RIFLE, OFF], tc9: [HANDY, MUZ, HOLD, [0, 1, 2, 3, 5], TAC, N0, ANY, GR, RIFLE, OFF],
  tm110: [GLASS, MUZ, RAIL, [0, 1, 2, 3], TAC, [0, 1, 3], ANY, GR, FAR, OFF], pm9k: [HANDY, [0, 1, 2, 4, 5], N0, [0, 1, 2, 3, 5], TAC, N0, [0, 1, 2], GR, RIFLE, N0], gx36c: [GLASS, MUZ, HOLD, ALLM, TAC, N0, ANY, GR, RIFLE, OFF], hr16: [GLASS, MUZ, RAIL, ALLM, TAC, BAR, ANY, GR, RIFLE, OFF],
  ax7: [GLASS, MUZ, N0, [0, 1, 2, 5], TAC, N0, [0, 5], N0, RIFLE, OFF], sx10: [N0, [0, 1, 4, 2], N0, [0, 1, 2, 3], N0, N0, N0, N0, MID, N0], mg7: [GLASS, MUZ, [0, 1, 3, 4, 6], N0, TAC, N0, [0, 1, 2, 3], GR, [0, 1, 7], OFF],
  cs45: [[0, 1, 2, 5, 6, 3, 4, 10, 11], [0, 1, 2, 3, 4], N0, N0, TAC, N0, PAD, N0, RIFLE, N0], tg38: [[0, 1, 2, 5, 6, 3, 4, 8, 9], [0, 1, 4], N0, N0, TAC, N0, PAD, N0, [0, 1, 2, 4], N0],
  gp11: [[0, 1], [0, 1, 2, 4], N0, [0, 1, 2], LAS, N0, N0, [0, 1, 2], [0, 1, 2, 7], N0], an50: [[0, 1], [0, 1, 2], N0, [0, 1, 2], LAS, N0, N0, [0, 1, 2], [0, 1, 2, 4, 7], N0], ms12: [NEAR, [0, 1, 6, 7], N0, N0, TAC, N0, PAD, N0, SHOT, N0],
  ks12: [[...NEAR, 3, 10, 11], [0, 1, 3, 6, 7], HOLD, [0, 1, 2, 4], TAC, N0, ANY, GR, SHOT, N0], fs58p: [GLASS, MUZ, HOLD, [0, 1, 2, 3], TAC, N0, ANY, GR, RIFLE, OFF],
};
for (const k in FIT) { const o = FIT[k][8]; FIT[k].push(o.length > 1 ? [0, ...o.filter((x) => x), 8] : N0); FIT[k].push(R(8)); }
export const fits = (w, slot) => FIT[WEAPONS[w].id][slot];
const pack = (v, sizes) => { let n = 0; for (let i = sizes.length - 1; i >= 0; i--) n = n * sizes[i] + (v[i] || 0); return n; }, unpack = (n, sizes) => sizes.map((s) => { const v = n % s; n = Math.floor(n / s); return v; });
const AS = SLOTS.map((s) => s.opts.length), AN = AS.reduce((a, b) => a * b, 1);
export const packAtt = (v) => pack(v, AS);
const attC = new Map();
/** Attachment number to its choices, one per slot. Shared arrays: do not write to them. */
export const attOf = (n) => { let v = attC.get(n); if (!v) { if (attC.size > 4000) attC.clear(); attC.set(n, v = unpack(n, AS)); } return v; };
/** A second sight only goes with glass it can sit beside, and shotgun chokes do not take a slug or a suppressor. One place to say so. */
export const clash = (w, v) => (v[9] && !WEAPONS[w].scope && [0, 1, 5, 6, 11].includes(v[0]) ? 9 : (v[1] === 6 || v[1] === 7) && v[8] === 5 ? 1 : v[10] && (v[10] % 8 === v[8] || (v[10] === 5 && (v[1] === 6 || v[1] === 7))) ? 10 : -1);
const settle = (w, v) => { v = v.map((q, i) => (fits(w, i).includes(q) ? q : 0)); for (let c; (c = clash(w, v)) >= 0;) v[c] = 0; return packAtt(v); };
/** Anything from a save file or another player goes through here first. */
export const fixAtt = (w, n) => (!Number.isInteger(n) || n < 0 || n >= AN || !WEAPONS[w] ? 0 : settle(w, attOf(n)));
/** A number saved before barrels, stocks, grips, rounds and second sights existed. */
export const oldAtt = (n) => (Number.isInteger(n) && n >= 0 && n < 480 ? packAtt(unpack(n, [5, 4, 4, 3, 2])) : 0);
/** A number saved before tracers and a second kind of round existed. */
export const oldAtt2 = (w, n) => (Number.isInteger(n) && n >= 0 && w >= 0 ? settle(w, spare(w, unpack(n, [11, 8, 7, 6, 4, 4, 7, 4, 7, 3]))) : 0);
/** A number saved before the side-mount dot and the weapon light existed. */
export const oldAtt3 = (w, n) => (Number.isInteger(n) && n >= 0 && w >= 0 ? settle(w, unpack(n, [11, 8, 7, 6, 4, 4, 7, 4, 8, 3, 9])) : 0);
export const oldAtt4 = (w, n) => (Number.isInteger(n) && n >= 0 && w >= 0 ? settle(w, unpack(n, [12, 8, 7, 6, 4, 4, 7, 4, 8, 3, 9])) : 0);
/** Fills an empty second-ammunition slot with the most useful round the gun takes. */
const spare = (w, v) => { if (!v[10]) v[10] = [7, 5, 1, 4, 8, 6].find((x) => fits(w, 10).includes(x) && clash(w, Object.assign([...v], { 10: x })) < 0) || 0; return v; };
/** What each weapon wears until the player changes it. */
export const STOCK = Object.fromEntries(Object.entries({ tc4: [1], pm9: [5], bx5: [2], hr17: [1, 0, 1], v45: [6], rp46: [0, 0, 3], gx36: [2], vk9: [1], pd57: [2], ks19: [5], mg5: [1, 0, 3], dm14: [3], wr30: [4], hs50: [0, 0, 3], sa50: [0, 0, 3], kr54: [11], ms12: [0, 0, 0, 0, 4], rk74: [0, 0, 3], tc16: [8], tc9: [5], tm110: [9, 0, 3], gx36c: [6, 0, 4], hr16: [7, 0, 2], fs58p: [1], ax7: [8], mg7: [1, 0, 3], cs45: [10] }).map(([k, v]) => [k, v]));
WEAPONS.forEach((g, w) => { STOCK[g.id] = FIT[g.id] ? packAtt(spare(w, SLOTS.map((_, i) => STOCK[g.id]?.[i] || 0))) : 0; });
export const stock = (w) => STOCK[WEAPONS[w].id] || 0;
export const savedAtt = (s, w) => fixAtt(w, s.att[WEAPONS[w].id] ?? stock(w));
const OFTEN = [1, 0.8, 0.8, 0.6, 0.6, 0.4, 0.5, 0.4, 0.35, 0.25, 0];
export const randomAtt = (w, r = Math.random, chance = 0.45) => settle(w, SLOTS.map((_, i) => { const o = fits(w, i); return r() < chance * OFTEN[i] ? o[(r() * o.length) | 0] : attOf(stock(w))[i]; }));
export const attNames = (n) => attOf(n).map((v, i) => (v && i < 10 ? SLOTS[i].opts[v].name : '')).filter(Boolean);
/** What an option is called on this gun: magazines by how many they hold, rounds by their calibre. */
export const optName = (w, i, v) => { if (i === 10 && v === 8) return optName(w, 8, 0); const o = SLOTS[i].opts[v], W = WEAPONS[w]; if (i === 3 && W.mag) { const q = { mag: W.mag, rel: 1, relE: 1, kick: 1, adsT: 1 }; o.f?.(q); return v === 0 ? q.mag + '-round' : v === 2 ? 'Quick-pull ' + q.mag : v === 4 ? q.mag + '-round drum' : v === 5 ? 'Coupled ' + q.mag + 's' : q.mag + '-round ' + (v === 3 ? 'short' : 'long'); } if (i === 8 && v === 0) return W.cal === 'buck' ? 'Buckshot' : W.cal === 'slug' ? 'Rifled slug' : 'Ball'; return o.name; };
/** Kilograms, empty, of the real pattern each is built on. */
const KG = { kr74: 3.4, tc4: 2.9, pm9: 2.9, br12: 3.3, sv10: 4.3, rp46: 7.5, rl7: 7, p9: 0.7, bx5: 3.7, hr17: 3.6, v45: 2.7, lr338: 6.9, as12: 5.2, hc45: 1.1, mp18: 0.8, gx36: 3.6, vk9: 2.6, fs58: 4.3, pd57: 2.6, ks19: 2.1, sl12: 3.2, mg5: 7.5, dm14: 4.9, kv98: 5.8, wr30: 3.2, hs50: 12.4, sa50: 13.5, rv44: 1.3, knife: 0.3, sledge: 4.2, hatchet: 0.9, machete: 0.7, shovel: 1.1, crow: 1.4, kr54: 2.7, rk74: 4.7, tc16: 3.4, tc9: 2.6, tm110: 5.2, pm9k: 2, gx36c: 2.8, hr16: 3.3, ks12: 3.6, fs58p: 3.8, ax7: 3.6, sx10: 2.8, mg7: 5.9, cs45: 3.8, tg38: 3.4, gp11: 1.1, an50: 2, ms12: 3.1 };
const statC = new Map();
/** A weapon with its attachments worked in. Cached, so it costs a lookup. modes: its sight pictures, one sheet of numbers each. */
export function statsFor(w, n = 0) {
  const k = n * 64 + w; let s = statC.get(k); if (s) return s; if (statC.size > 2000) statC.clear();
  s = { ...WEAPONS[w], pen: 1 }; s.modes = [see(s.zoom, 0, s.scope || 0, 0, 0, s.cls === 'sr' ? 'sniper' : s.cls === 'dmr' ? 'marksman' : '')]; if (RINGS[s.id]) ring(s.modes[0], ...RINGS[s.id]); let g = 0; attOf(n).forEach((v, i) => { const o = SLOTS[i].opts[v]; g += o.g || 0; o.f?.(s); });
  s.kg = KG[s.id] + g / 1000; const over = g / 1000 / Math.sqrt(KG[s.id] / 3); s.adsT *= 1 + 0.07 * over; s.move *= 1 - 0.014 * over;
  const rv = attOf(n)[11]; if (rv) { const styles = ['', 'sniper', 'mil-dot', 'duplex', 'acog', 'horseshoe', 'german4', 'ladder']; s.modes.forEach((o) => { o.reticle = styles[rv] || o.reticle; }); } const m = s.modes; s.modes = null; const sheets = m.map((o, i) => Object.assign(i ? { ...s } : s, o, { mode: i })); for (const o of sheets) o.modes = sheets;
  statC.set(k, s); return s;
}

// ------------------------------------------------------------- appearance
/** p: pattern 0 woodland, 1 tiger, 2 digital, 3 plain. Null colours mean the side's own issue. */
export const CAMOS = [
  { name: 'Side issue', p: 0, a: null, b: null, sw: '#5b5d40' },
  { name: 'Woodland', p: 0, a: [0.1, 0.145, 0.065], b: [0.27, 0.22, 0.13], sw: '#46502c' },
  { name: 'Highland', p: 0, a: [0.25, 0.235, 0.15], b: [0.42, 0.37, 0.25], sw: '#8b8060' },
  { name: 'Desert digital', p: 2, a: [0.42, 0.33, 0.21], b: [0.58, 0.5, 0.36], sw: '#b59c74' },
  { name: 'Tiger stripe', p: 1, a: [0.085, 0.1, 0.05], b: [0.27, 0.27, 0.15], sw: '#3f4429' },
  { name: 'Urban digital', p: 2, a: [0.17, 0.18, 0.19], b: [0.38, 0.39, 0.4], sw: '#6d7073' },
  { name: 'Ranger green', p: 3, a: [0.15, 0.17, 0.105], b: [0.17, 0.19, 0.12], sw: '#4c5139' },
  { name: 'Coyote', p: 3, a: [0.31, 0.23, 0.14], b: [0.34, 0.26, 0.16], sw: '#7f674a' },
  { name: 'Black', p: 3, a: [0.05, 0.052, 0.056], b: [0.06, 0.062, 0.066], sw: '#26282a' },
  { name: 'Winter', p: 0, a: [0.62, 0.64, 0.66], b: [0.44, 0.46, 0.47], sw: '#c4c8ca' },
];
export const SKIN = [[0.5, 0.33, 0.25], [0.4, 0.255, 0.185], [0.31, 0.19, 0.125], [0.22, 0.13, 0.082], [0.135, 0.078, 0.05], [0.082, 0.047, 0.032]];
const hex = (c) => '#' + c.map((v) => Math.round(255 * Math.pow(v, 1 / 2.2)).toString(16).padStart(2, '0')).join('');
export const GLOVES = [{ name: 'Tan', c: [0.135, 0.112, 0.08] }, { name: 'Black', c: [0.04, 0.041, 0.044] }, { name: 'Olive', c: [0.075, 0.085, 0.05] }, { name: 'Grey', c: [0.13, 0.133, 0.138] }];
export const LOOK = [
  { k: 'camo', name: 'Uniform', opts: CAMOS.map((c) => ({ name: c.name, sw: c.sw })) },
  { k: 'head', name: 'Headgear', opts: [{ name: 'Helmet' }, { name: 'Boonie hat' }, { name: 'Cap' }, { name: 'Watch cap' }] },
  { k: 'face', name: 'Face', opts: [{ name: 'Glasses and mask' }, { name: 'Glasses' }, { name: 'Mask' }, { name: 'Scarf' }, { name: 'Beard' }, { name: 'Bare' }] },
  { k: 'vest', name: 'Vest', opts: [{ name: 'Plate carrier' }, { name: 'Chest rig' }] },
  { k: 'pack', name: 'Back', opts: [{ name: 'Assault pack' }, { name: 'Radio pack' }, { name: 'Nothing' }] },
  { k: 'skin', name: 'Skin', opts: SKIN.map((c, i) => ({ name: `Tone ${i + 1}`, sw: hex(c) })) },
  { k: 'glove', name: 'Gloves', opts: GLOVES.map((g) => ({ name: g.name, sw: hex(g.c.map((v) => v * 1.4)) })) },
  { k: 'suit', name: 'Suit', opts: [{ name: 'Uniform' }, { name: 'Woodland ghillie', sw: '#4d5734' }, { name: 'Desert ghillie', sw: '#b59a62' }] },
];
const LS = LOOK.map((l) => l.opts.length), LN = LS.reduce((a, b) => a * b, 1), lookC = new Map();
export const packLook = (v) => pack(v, LS);
export const lookOf = (n) => { let v = lookC.get(n); if (!v) lookC.set(n, v = unpack(n, LS)); return v; };
export const withGun = (look, camo = 0, wrap = 0) => (look % LN) + LN * ((camo % 8) + 8 * (wrap % 4));
export const gunLookOf = (n) => Math.floor((n || 0) / LN) % 32;
export const fixLook = (n) => (Number.isInteger(n) && n >= 0 && n < LN * 32 ? n : packLook([0, 0, 0, 0, 0, 1, 0, 0]));
/** Squad bots wear the side's issue with their own small differences; militia wear what they own. */
export const randomLook = (team, r = Math.random) => { const q = (...a) => a[(r() * a.length) | 0]; return team === 2 ? packLook([0, q(1, 2, 3, 3), q(2, 3, 3, 4, 4, 5), q(1, 1, 1, 0), q(2, 2, 2, 0), q(0, 1, 1, 2, 3), q(0, 1, 2), q(0, 0, 0, 1, 2)]) : packLook([0, q(0, 0, 0, 0, 1, 2), q(0, 0, 1, 2, 4), q(0, 0, 0, 1), q(0, 0, 1, 2), q(0, 1, 2, 3, 4, 5), q(0, 1, 2, 3), 0]); };

/** Parts of the soldier mesh that only some people wear. The number is the part's bit, from 1. */
export const V = { HELM: 1, BOONIE: 2, CAP: 3, BEANIE: 4, HSET: 5, GOG: 6, MASK: 7, SHEM: 8, BEARD: 9, VEST: 10, RIG: 11, PACK: 12, RADIO: 13, HAIR: 14, BAND: 15, GHILLIE: 16 };
const bit = (...v) => v.reduce((m, i) => m | (1 << (i - 1)), 0);
const HEADS = [bit(V.HELM, V.HSET), bit(V.BOONIE, V.HAIR), bit(V.CAP, V.HSET, V.HAIR), bit(V.BEANIE, V.HAIR)], FACES = [bit(V.GOG, V.MASK), bit(V.GOG), bit(V.MASK), bit(V.SHEM), bit(V.BEARD), 0], VESTS = [bit(V.VEST), bit(V.RIG)], PACKS = [bit(V.PACK), bit(V.RADIO), 0];
/** The pieces a real body carries in its own shape, by bit from 1. Everything else a look asks for is built by soldiers.js and drawn over it. */
export const RV = { VEST: 1, HELM: 2, GOG: 3, MASK: 4, BEARD: 5, RIG: 6, CAP: 7, PACK: 8, BAND: 9 };
const pairC = new Map();
/** [real pieces, built pieces] of a look. rel as in partMask; 2 is the militia, who have a body of their own. */
export const bodyMask = (n, rel) => { const k = n * 4 + rel; let p = pairC.get(k); if (!p) { const [, h, f, ve, pa, , gl] = lookOf(n), mil = rel === 2, r = [RV.BAND], x = []; if (h === 0 && !mil) r.push(RV.HELM); else if (h === 1) x.push(V.BOONIE); else if (h === 2) { if (mil) r.push(RV.CAP); else x.push(V.CAP, V.HSET); } else if (h === 3) x.push(V.BEANIE); if (f < 2) { if (h === 0 && !mil) r.push(RV.GOG); else x.push(V.GOG); } if (f === 0 || f === 2) r.push(RV.MASK); if (f === 3) x.push(V.SHEM); if (f === 4) r.push(RV.BEARD); if (ve === 0) r.push(RV.VEST); else if (mil) r.push(RV.RIG); else x.push(V.RIG); if (pa === 0) { if (mil) r.push(RV.PACK); else x.push(V.PACK); } else if (pa === 1) x.push(V.RADIO); // A ghillie suit takes the place of headgear, vest and pack, and bit 21 dyes the cloth under it.
    const suit = lookOf(n)[7]; if (suit) { r.length = 0; x.length = 0; r.push(RV.BAND); x.push(V.GHILLIE); } const hi = (gl << 16) | (rel << 18) | (suit === 2 ? 1 << 20 : 0) | (suit ? 1 << 21 : 0); pairC.set(k, p = [bit(...r) | hi, bit(...x) | hi]); } return p; };
const maskC = new Map();
/** Bits 0-14 parts, 16-17 gloves, 18-19 arm band (0 friend, 1 enemy, 2 militia). */
export const partMask = (n, rel) => { const k = n * 4 + rel; let m = maskC.get(k); if (m === undefined) { const v = lookOf(n); m = ((v[7] ? bit(V.GHILLIE) : HEADS[v[1]] | FACES[v[2]] | VESTS[v[3]] | PACKS[v[4]] | bit(V.BAND)) | (v[6] << 16) | (rel << 18) | (v[7] === 2 ? 1 << 20 : 0)) >>> 0; maskC.set(k, m); } return m; };
