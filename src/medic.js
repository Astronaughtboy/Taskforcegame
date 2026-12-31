// The medical kit: what each thing in it does, when it is of any use, and how long it lasts. Numbers only. The match authority
// applies what touches health; each player's own machine runs what touches wind and pace.
import { clamp } from './core.js';

const MAXHP = 100;
/** In the order the kit lists them. t: seconds to use. act: how the hands do it. last: seconds it keeps working. give: health over `over` seconds. */
export const MEDS = {
  tourn: { n: 'Tourniquet', p: 50, cap: 3, t: 1.5, act: 'cinch', doing: 'Tightening tourniquet', give2: 'Tie off wound', giving: 'Tightening their tourniquet', says: 'Stops all bleeding fast. No health back', cues: [[0.2, 'cloth', 0.6], [0.45, 'shell', 0.4], [0.6, 'shell', 0.4], [0.75, 'dry', 0.5]] },
  splint: { n: 'Splint', p: 70, cap: 2, t: 3.2, act: 'brace', doing: 'Fitting splint', give2: 'Fit splint', giving: 'Fitting their splint', says: 'Mends hurt limbs and fractures', cues: [[0.2, 'cloth', 0.6], [0.45, 'swish', 0.35], [0.7, 'swish', 0.35]] },
  morph: { n: 'Morphine', p: 110, cap: 2, t: 1.7, act: 'jab', doing: 'Injecting morphine', give2: 'Give morphine', giving: 'Giving morphine', last: 45, give: 15, over: 15, says: 'No pain for 45 s, +15 health. Wind returns slower', cues: [[0.24, 'pin', 0.35], [0.56, 'dry', 0.7]] },
  epi: { n: 'Epinephrine', p: 130, cap: 2, t: 1.3, act: 'jab', doing: 'Injecting epinephrine', give2: 'Give epinephrine', giving: 'Giving epinephrine', last: 20, now: 10, says: 'Speed and wind for 20 s, +10 health. Tires you after', cues: [[0.24, 'pin', 0.35], [0.56, 'dry', 0.7]] },
  saline: { n: 'Saline bag', p: 120, cap: 2, t: 4, act: 'drip', doing: 'Running saline', give2: 'Give saline', giving: 'Running their saline', give: 70, over: 20, says: '+70 health over 20 s. Pauses while you bleed', cues: [[0.25, 'shell', 0.4], [0.5, 'cloth', 0.4]] },
};
export const MED_IDS = Object.keys(MEDS);
export const isMed = (k) => typeof k === 'string' && Object.hasOwn(MEDS, k);
/** What everybody drops in with. */
export const issued = () => ({ tourn: 1, splint: 1, morph: 1, epi: 1, saline: 0 });
export const medCount = (inv) => { let n = 0; for (const k of MED_IDS) n += inv[k] || 0; return n; };

/** Seconds of tiredness after epinephrine, the pace it lends, and how much of a limb's hurt a fracture keeps through a dressing. */
export const CRASH = 10, RUSH = 1.1, BROKE = 0.4;
/** Damage from a fall or a blast that breaks a leg. A limb hit again before it has healed breaks too. */
export const BREAK = { fall: 20, blast: 40, again: 15 };
/** Seconds to jab epinephrine while lying knocked down. */
export const FLOORED = 0.6;
/** In the order the kit lists them, the dressing first. */
export const KIT = ['med', ...MED_IDS];
export const DRESSING = { n: 'Field dressing', t: 2.6, says: '+45 health, closes two wounds, eases hurt limbs' };

/** What is working in one body. */
export const clearCare = (a) => { a.morphT = a.epiT = a.crashT = a.mendL = a.mendR = a.dripL = a.careT = 0; a.armBrk = a.legBrk = false; };

/** Why this would do nothing for a, or null when it would help. other: it is for somebody else. */
export function unfit(a, k, other = false) {
  if (k === 'med') return a.hp < 99.5 || a.bleed > 0 || (!a.armBrk && a.armHurt > 0) || (!a.legBrk && a.legHurt > 0) || a.armHurt > BROKE || a.legHurt > BROKE ? null : 'No wounds to dress';
  if (k === 'tourn') return a.bleed > 0 ? null : 'No bleeding';
  if (k === 'splint') return a.armHurt > 0 || a.legHurt > 0 ? null : 'No hurt limbs';
  if (k === 'morph') return a.morphT > 0 ? 'Morphine is still working' : a.pain > 20 || a.hp < 99.5 || a.armHurt > 0 || a.legHurt > 0 ? null : 'No pain to dull';
  if (k === 'epi') return a.epiT > 0 ? 'Epinephrine is still working' : other && a.hp >= 99.5 ? 'No wounds' : null;
  if (k === 'saline') return a.dripL > 0 ? 'Saline is still running' : a.hp < 99.5 ? null : 'Health is full';
  return 'Unknown';
}
/** The thing in inv that answers what is worst with a. Epinephrine is kept for a body that is down or badly hurt. */
export function bestMed(a, inv) {
  const has = (k) => inv[k] > 0 && !unfit(a, k);
  if (a.downT > 0) return has('epi') ? 'epi' : null;
  if (a.bleed > 2 && has('tourn')) return 'tourn';
  if ((a.armBrk || a.legBrk) && a.bleed <= 0 && has('splint')) return 'splint';
  if (has('med')) return 'med';
  if (has('tourn')) return 'tourn';
  if (a.hp < 35 && has('epi')) return 'epi';
  if (has('splint') && !(a.morphT > 0 && a.hp <= 60 && has('saline'))) return 'splint';
  if (a.hp <= 60 && has('saline')) return 'saline';
  if (has('morph')) return 'morph';
  if (has('saline')) return 'saline';
  return a.hp < 60 && has('epi') ? 'epi' : null;
}

/** Apply k to a. */
export function treat(a, k) {
  const M = MEDS[k];
  if (k === 'tourn') a.bleed = 0;
  else if (k === 'splint') { a.armHurt = a.legHurt = 0; a.armBrk = a.legBrk = false; }
  else if (k === 'morph') { a.morphT = M.last; a.mendL = M.give; a.mendR = M.give / M.over; }
  else if (k === 'epi') { a.epiT = M.last; a.crashT = 0; a.hp = Math.min(MAXHP, a.hp + M.now); a.downT = 0; a.shock = 0; }
  else if (k === 'saline') a.dripL = M.give;
}
/** Time passes. live: health is decided here. Returns the name of what has just worn off, or null. */
export function stepCare(a, dt, live) {
  let done = null;
  if (a.morphT > 0 && (a.morphT -= dt) <= 0) { a.morphT = 0; done = 'morph'; }
  if (a.crashT > 0) a.crashT = Math.max(0, a.crashT - dt);
  if (a.epiT > 0 && (a.epiT -= dt) <= 0) { a.epiT = 0; a.crashT = CRASH; done = 'epi'; }
  if (a.mendL > 0) { const n = Math.min(a.mendL, a.mendR * dt); a.mendL -= n; if (live) a.hp = Math.min(MAXHP, a.hp + n); }
  if (a.dripL > 0 && !(a.bleed > 0)) { const n = Math.min(a.dripL, MEDS.saline.give / MEDS.saline.over * dt); a.dripL = a.dripL - n < 1e-6 ? 0 : a.dripL - n; if (live) a.hp = Math.min(MAXHP, a.hp + n); }
  return done;
}
export const caring = (a) => a.morphT > 0 || a.epiT > 0 || a.crashT > 0 || a.mendL > 0 || a.dripL > 0;
/** How much of a limb's hurt is felt. */
export const felt = (a, v) => (a.morphT > 0 ? 0 : v || 0);
/** How fast wind comes back, and how fast the legs go. */
export const windOf = (a) => (a.morphT > 0 ? 0.7 : 1) * (a.crashT > 0 ? 0.5 : 1);
export const paceOf = (a) => (a.epiT > 0 ? RUSH : a.crashT > 0 ? 0.93 : 1);
/** Seconds of saline left. */
export const dripLeft = (a) => a.dripL * MEDS.saline.over / MEDS.saline.give;

/** What a dressing leaves of a limb's hurt. */
export const eased = (v, broke) => Math.max(broke ? Math.min(v || 0, BROKE) : 0, (v || 0) - 0.6);
/** The state for the wire, and back. */
export const packCare = (a) => [(a.armBrk ? 1 : 0) | (a.legBrk ? 2 : 0), +a.morphT.toFixed(1), +a.epiT.toFixed(1), +a.crashT.toFixed(1), +a.mendL.toFixed(1), +a.dripL.toFixed(1)];
export function unpackCare(a, c) { if (!Array.isArray(c)) return; const n = (i, top) => clamp(+c[i] || 0, 0, top); a.armBrk = !!(c[0] & 1); a.legBrk = !!(c[0] & 2); a.morphT = n(1, MEDS.morph.last); a.epiT = n(2, MEDS.epi.last); a.crashT = n(3, CRASH); a.mendL = n(4, MEDS.morph.give); a.mendR = MEDS.morph.give / MEDS.morph.over; a.dripL = n(5, MEDS.saline.give); }
/** The little others need to know to choose what to give. Bit 1 keeps the old meaning. */
export const ailOf = (a) => (a.hp <= 88 || a.bleed > 0 ? 1 : 0) | (a.bleed > 0 ? 2 : 0) | (a.armHurt > 0 || a.legHurt > 0 ? 4 : 0) | (a.armBrk || a.legBrk ? 8 : 0) | (a.hp <= 88 ? 16 : 0) | (a.morphT > 0 ? 32 : 0) | (a.epiT > 0 ? 64 : 0) | (a.dripL > 0 ? 128 : 0);
/** What to give a squadmate, from ailOf. */
export function aidWith(s, inv) {
  const has = (k) => inv[k] > 0;
  if ((s & 8) && !(s & 2) && has('splint')) return 'splint';
  if ((s & 1) && has('med')) return 'med';
  if ((s & 2) && has('tourn')) return 'tourn';
  if ((s & 8) && has('splint')) return 'splint';
  if (s & 16) { if (!(s & 128) && has('saline')) return 'saline'; if (!(s & 32) && has('morph')) return 'morph'; if (!(s & 64) && has('epi')) return 'epi'; }
  if ((s & 8) && !(s & 32) && has('morph')) return 'morph';
  return null;
}
