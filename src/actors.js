// People (players, squad bots, militia) and everything they fire.
import * as THREE from 'three';
import { clamp, damp, wrapPi, L, SURF, CAL } from './core.js';
import { wpn } from './weapons.js';
import { statsFor } from './kit.js';
import { step, power, roundOf, onPlate } from './ballistics.js';
import { BOUND } from './terrain.js';
import { gearMat } from './shaders.js';
import { Parts } from './weapons.js';

export const HEIGHT = [1.8, 1.28, 0.62], EYE = [1.64, 1.14, 0.36], RAD = 0.34, STEP = 0.46;
export const MAXHP = 100, MAXARMOR = 60;
const HANDLES = ['kestrel_41', 'mudlark', 'nordhund', 'tallow', 'coldharbor', 'ridgeback7', 'saltpan', 'vesper', 'oldboots', 'quarrel', 'juniper', 'halfmast', 'dustoff', 'marrow', 'tinderbox', 'lowtide', 'brackish', 'crowfeather', 'slate_', 'hinterland', 'fernweh', 'gravelroad', 'sundog', 'moth', 'northlight', 'peatbog', 'latchkey', 'bramble12', 'overcast', 'wick'];

/** What a soldier's hands are doing besides holding the gun, as others see it. The number travels in three spare bits of every pose. */
export const DID = { throw: 1, heal: 2, eat: 3, plate: 4, build: 5, aid: 6, loot: 7, sign: 7, goggles: 8 }, DID_LEN = [0, 0.8, 2.6, 2.4, 2, 1.4, 1.8, 0.6, 1.4];
export class Actor {
  constructor(id, team, name) {
    this.id = id; this.team = team; this.name = name; this.human = false; this.seat = -1; this.brain = null; this.local = false;
    this.x = 0; this.y = 0; this.z = 0; this.vx = 0; this.vy = 0; this.vz = 0; this.grounded = true; this.yaw = 0; this.pitch = 0; this.stance = 0; this.sprint = false;
    this.hp = MAXHP; this.armor = 0; this.bleed = 0; this.alive = false; this.respawn = 0; this.weapon = 0; this.shotAt = -9; this.lastHurt = -99; this.lastBy = -1; this.reloading = 0;
    this.kills = 0; this.deaths = 0; this.tks = 0; this.att = 0; this.look = 0; this.caps = 0; this.points = 0; this.regenT = 0; this.spawnGrace = 0; this.cash = 0; this.shock = 0; this.shockT = 0; this.downT = 0; this.downN = 0; this.wndT = 0; this.hits = null; this.main = -1; this.mainT = 0; this.holdT = 0; this.want = null; this.kits = null; this.ail = false;
    this.rx = this.ry = this.rz = 0; this.ryaw = 0; this.pitchV = 0; this.stanceV = 0; this.phase = 0; this.animSpd = 0; this.animF = 0; this.animS = 0; this.recoil = 0; this.sprintV = 0; this.reloadV = 0; this.deadT = -1; this.fallDir = 1; this.sink = 0; this.noGun = false; this.mx = this.my = this.mz = 0; this.muzAt = 0; this.stepAcc = 0; this.net = null; this.hidden = true; this.veh = -1; this.vs = 0; this.seatK = 0; this.vm = null; this.vrel = 0; this.chute = false; this.spawnT = 0;
  }
  eye() { return EYE[this.stance]; }
  /** Begin (or, with nothing, drop) such an act. what: the thing in hand. */
  start(kind, dur, what) { this.did = DID[kind] || 0; this.didT = dur; this.didW = what; }
  spawn(x, y, z, yaw) { this.did = this.didT = this.dk = this.dkT = this.dw = this.swapV = this.steerV = 0; this.didW = null; this.wd = -1; this.flT = 9; this.x = this.rx = x; this.y = this.ry = y; this.z = this.rz = z; this.yaw = this.ryaw = yaw; this.pitch = 0; this.vx = this.vy = this.vz = 0; this.hp = MAXHP; this.armor = 0; this.bleed = 0; this.shock = this.downT = this.holdT = 0; this.hits = null; this.alive = true; this.deadT = -1; this.sink = 0; this.stance = 0; this.stanceV = 0; this.hidden = false; this.reloading = 0; this.spawnGrace = 1.5; this.animSpd = 0; this.veh = -1; this.seatK = 0; this.vm = null; this.chute = false; if (this.net) this.net.n = 0; }
}
