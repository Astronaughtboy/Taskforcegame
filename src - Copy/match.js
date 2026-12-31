// Contested Zone: hold sectors, scavenge, and finish with an extraction that can swing the result.
// State here is written only by the match authority and mirrored to everyone else.
import { clamp, dist2, rng } from './core.js';
import { SITES, BASES, MAP } from './maps.js';
import { Brain } from './bots.js';
import { WEAPONS } from './weapons.js';
import { randomAtt } from './kit.js';
import { PRICE } from './economy.js';

export const MODES = {
  short: { name: 'Skirmish', mins: 5, target: 290, ext: 60, hot: 70, drop: 110 },
  normal: { name: 'Operation', mins: 12, target: 720, ext: 90, hot: 110, drop: 140 },
  long: { name: 'Campaign', mins: 25, target: 2200, ext: 120, hot: 140, drop: 160 },
  snd: { name: 'Search and Destroy', mins: 12, target: 4, ext: 0, hot: 0, drop: 0, arena: true, hint: 'One life a round. A big bomb is armed at A or B. Defenders crouch beside it to disarm it with their chest tablet; attackers guard it. First to 4 rounds, sides swap every 3.' },
  tdm: { name: 'Team Deathmatch', mins: 8, target: 40, ext: 0, hot: 0, drop: 0, arena: true },
  hp: { name: 'Hardpoint', mins: 8, target: 150, ext: 0, hot: 45, drop: 0, arena: true, online: true, hint: 'Hold the moving hardpoint. First to 150, or the higher score after 8 minutes.' },
  ffa: { name: 'Free-for-all', mins: 8, target: 25, ext: 0, hot: 0, drop: 0, arena: true, online: true, hint: 'Every soldier for themselves. First to 25 eliminations, or the most when time runs out.' },
  ctf: { name: 'Capture the Flag', mins: 10, target: 3, ext: 0, hot: 0, drop: 0, arena: true, online: true, hint: 'Take the enemy flag home while yours is on its stand. First to 3 captures.' },
  dom: { name: 'Domination', mins: 8, target: 200, ext: 0, hot: 0, drop: 0, arena: true, online: true, hint: 'Capture and hold three points. First to 200, or the higher score after 8 minutes.' },
};
export const SECTOR_R = 30, EXT_R = 13;
export const arenaMode = (id) => !!MODES[id]?.arena;
export const onlineOnly = (id) => !!MODES[id]?.online;
export const modeHint = (id) => MODES[id]?.hint || (id === 'tdm' ? `First to ${MODES.tdm.target} team eliminations or highest score after ${MODES.tdm.mins} minutes. Compact arena.` : `About ${MODES[id]?.mins || 0} minutes`);
const DROPS = 44; // things on the ground at once that somebody let go of
const site = (id) => SITES.find((s) => s.id === id);
export { BASES };
const TIER = [null,
  [['ammo', 4], ['med', 4], ['tourn', 1.4], ['splint', 1.2], ['morph', 0.8], ['epi', 0.6], ['food', 4], ['cash', 2.2], ['frag', 2], ['smoke', 2], ['plate', 2], [0, 0.7], [1, 0.7], [2, 0.6], [8, 0.6], [10, 0.6], [3, 0.7], [13, 0.5], [14, 0.5], [15, 0.6], [18, 0.5], [19, 0.5], [24, 0.6], [27, 0.5]],
  [['plate', 3.5], ['med', 2], ['tourn', 0.8], ['splint', 0.8], ['morph', 1.2], ['epi', 1.2], ['saline', 1.4], ['ammo', 2], ['food', 1.6], ['cash', 3], ['bags', 1.2], [3, 1.6], [12, 1.5], [4, 1.6], [9, 1.3], [1, 0.8], [8, 0.8], ['charge', 2], ['frag', 1.5], [6, 0.6], [11, 0.5], [16, 1.2], [17, 1.1], [20, 1.1], [21, 1.1], [22, 1.3], [23, 1.2]],
  [['cash', 3], ['wall', 1.2], ['saline', 1], ['epi', 0.8], [5, 2.4], [21, 1.2], [4, 1.4], [11, 2], [23, 1.4], [25, 1.6], [26, 1.2], [12, 1.2], [6, 3], ['plate', 2], ['charge', 1.5]]];

export class Match {
  constructor(game) { this.g = game; this.sectors = SITES.filter((s) => s.sector !== undefined).sort((a, b) => a.sector - b.sector).map((s) => ({ id: s.sector, name: s.name, site: s.id, x: s.x, z: s.z, y: s.y, r: 24, owner: -1, prog: 0, by: -1, n: [0, 0] })); this.loot = []; this.score = [0, 0]; this.phase = 'idle'; this.t = 0; this.hot = -1; this.hotT = 0; this.ext = null; this.mode = MODES.normal; this.over = null; }
  start(modeId, seed = (Math.random() * 1e9) | 0, sky = 'dynamic') {
    // Rebuild from the zone that is loaded now (compact maps may have 1 sector, not 3).
    this.sectors = SITES.filter((s) => s.sector !== undefined).sort((a, b) => a.sector - b.sector).map((s) => ({ id: s.sector, name: s.name, site: s.id, x: s.x, z: s.z, y: s.y, r: s.r || 24, owner: -1, prog: 0, by: -1, n: [0, 0] }));
    this.modeId = modeId; this.mode = MODES[modeId] || MODES.normal; this.t = this.mode.mins * 60; this.score = [0, 0]; this.phase = 'play'; this.over = null; this.r = rng(seed); this.ext = null; this.warned = 0; this.tick = 0; this.elapsed = 0; this.g.weather.start(seed | 0, sky, this.mode.mins); for (const s of this.sectors) { s.owner = -1; s.prog = 0; s.by = -1; s.n = [0, 0]; }
    this.arena = arenaMode(modeId) ? (() => { const q = MAP.cur.sites.filter((s) => s.sector !== undefined), n = Math.max(1, q.length); return { x: q.reduce((v, s) => v + s.x, 0) / n, z: q.reduce((v, s) => v + s.z, 0) / n, r: Math.max(40, (MAP.cur.sites.find((s) => s.sector !== undefined)?.r || 34) + 20) }; })() : null;
    this.hot = arenaMode(modeId) || !this.sectors.length ? -1 : this.sectors[(this.r() * this.sectors.length) | 0].id; this.hotT = this.mode.hot; this.hill = null; this.hillI = 0; this.flags = null; this.dom = null;
    this.bomb = null; if (modeId === 'snd') this.newRound(1);
    if (modeId === 'hp') this.placeHill();
    if (modeId === 'ctf') this.resetFlags();
    if (modeId === 'dom') this.dom = this.spots().map((s) => ({ ...s, r: this.pointR(), owner: -1, prog: 0, n: [0, 0] }));
    this.extSite = site(this.r.pick(MAP.cur.ext?.length ? MAP.cur.ext : this.sectors.map((s) => s.site))) || this.sectors[0] || SITES[0]; this.loot = this.g.world.loot.map((l, i) => ({ id: i, x: l.x, y: l.y, z: l.z, tier: l.tier, item: null, t: 0 })); for (const l of this.loot) if (this.r() < 0.82) l.item = this.roll(l.tier); this.baseLoot = this.loot.length; for (let i = 0; i < DROPS; i++) this.loot.push({ id: this.baseLoot + i, x: 0, y: -99, z: 0, tier: 0, item: null, t: 0, drop: true }); this.dropN = 0;
  }
  roll(tier) { const T = TIER[tier]; let s = 0; for (const x of T) s += x[1]; let q = this.r() * s; for (const [k, w] of T) { q -= w; if (q <= 0) return typeof k === 'number' ? { k: 'w', w: k, t: randomAtt(k, this.r, 0.4) } : k === 'cash' ? { k, n: Math.round((30 + this.r() * 50) * tier / 5) * 5 } : { k }; } return { k: 'ammo' }; }
  drop(x, y, z, item, keep = 75) { const l = this.loot[this.baseLoot + this.dropN++ % DROPS]; l.x = x; l.y = y; l.z = z; l.item = item; l.t = keep; this.g.sendLoot(l); return l; }
  /** True when these two can shoot each other. Free-for-all treats every other soldier as hostile. */
  foe(a, b) { if (!a || !b || a === b) return false; if (this.modeId === 'ffa') return a.team < 2 && b.team < 2; return a.team !== b.team; }
  pointR() { return MAP.cur.foot ? Math.max(5.5, (MAP.cur.flank ?? 12) * 0.52) : 14; }
  spots() { const push = MAP.cur.push ?? 34, ax = this.arena?.x ?? 0, az = this.arena?.z ?? 0; return [{ id: 0, name: 'Centre', x: ax, z: az }, { id: 1, name: 'North', x: ax, z: az - push }, { id: 2, name: 'South', x: ax, z: az + push }]; }
  placeHill() { const s = this.spots()[this.hillI % 3]; this.hill = { ...s, r: this.pointR(), hold: -1, n: [0, 0] }; }
  stand(team) { const x = (this.arena?.x ?? 0) + (team === 0 ? -1 : 1) * (MAP.cur.spawn ?? 64), z = this.arena?.z ?? 0; return { x, z }; }
  resetFlags() { this.flags = [0, 1].map((team) => { const h = this.stand(team); return { team, hx: h.x, hz: h.z, x: h.x, z: h.z, home: true, carrier: -1, dropT: 0 }; }); }
  carrying(a) { return this.flags?.find((f) => f.carrier === a.id) || null; }
  returnFlag(f) { f.home = true; f.carrier = -1; f.dropT = 0; f.x = f.hx; f.z = f.hz; }
  dropCarrier(a) { const f = this.flags?.find((q) => q.carrier === a?.id); if (!f) return; f.carrier = -1; f.home = false; f.x = a.x; f.z = a.z; f.dropT = 18; this.g.feed({ k: 'flag', n: 'drop', team: f.team }); }
  inside(a, x, z, r) { return a && a.alive && a.team < 2 && dist2(a.x, a.z, x, z) < r * r && !this.g.fleet.aloft(a); }
  /** What a squad bot should be working on. */
  newRound(n) {
    const atk = ((n - 1) / 3 | 0) % 2, x = this.arena.x, dz = (MAP.cur.flank ?? 24) * 0.7;
    this.age = 0; this.bomb = { round: n, atk, sites: [{ x, z: this.arena.z - dz }, { x, z: this.arena.z + dz }], at: (this.r() * 2) | 0, by: -1, p: 0, wait: 0, won: -1 }; this.t = 150;
  }
  /** Who is on the bomb: a crouched player first. Bot defenders leave it to a living player until the last 40 seconds. */
  working(def, s) {
    const men = this.g.actors.filter((a) => a && a.team === def && a.alive), near = (a) => !(a.downT > 0) && a.veh < 0 && dist2(a.x, a.z, s.x, s.z) < 12.25;
    let a = men.find((q) => !q.brain && q.stance === 1 && near(q));
    if (!a && (this.t < 40 || men.every((q) => q.brain))) a = men.find((q) => q.brain && near(q));
    return a ? a.id : -1;
  }
  bombTick(dt) {
    const B = this.bomb, def = 1 - B.atk, alive = (t) => this.g.actors.some((a) => a && a.team === t && a.alive);
    if (B.wait > 0) { B.wait -= dt; if (B.wait <= 0) { this.newRound(B.round + 1); this.g.deployAll(); } return; }
    this.age += dt; const by = this.working(def, B.sites[B.at]); B.p = by >= 0 && by === B.by ? B.p + dt : 0; B.by = by; let won = -1;
    if (B.p >= 7) won = def; else if (this.t <= 0 || (this.age > 3 && !alive(def))) won = B.atk;
    if (won < 0) return; this.score = this.score.map((v, i) => v + (i === won ? 1 : 0)); B.won = won; B.p = 0;
    if (this.score[won] >= this.mode.target) this.finish(); else B.wait = 5;
  }
  objectiveFor(a) {
    if (this.modeId === 'snd' && this.bomb) { const B = this.bomb, s = B.sites[B.at]; return { x: s.x, z: s.z, r: a.team === B.atk ? 10 : 2.5 }; }
    if (this.modeId === 'tdm' && this.arena) return { x: this.arena.x + (a.team === 0 ? 1 : -1) * (MAP.cur.push ?? 34), z: this.arena.z, r: 52 };
    if (this.modeId === 'hp' && this.hill) return { x: this.hill.x, z: this.hill.z, r: this.hill.r + 4 };
    if (this.modeId === 'dom' && this.dom) { let best = this.dom[0], bs = 1e9; for (const s of this.dom) { const v = Math.sqrt(dist2(a.x, a.z, s.x, s.z)) + (s.owner === a.team ? 80 : 0) + ((a.id * 17 + s.id * 31) % 40); if (v < bs) { bs = v; best = s; } } return { x: best.x, z: best.z, r: best.r + 3 }; }
    if (this.modeId === 'ffa' && this.arena) { const push = MAP.cur.push ?? 18, flank = MAP.cur.flank ?? 16; return { x: this.arena.x + ((a.id % 2) ? push : -push) * 0.4, z: this.arena.z + ((a.id % 3) - 1) * flank * 0.6, r: 14 }; }
    if (this.modeId === 'ctf' && this.flags) { const own = this.flags[a.team], en = this.flags[1 - a.team]; if (this.carrying(a)) return { x: own.hx, z: own.hz, r: 7 }; if (!own.home && own.carrier < 0) return { x: own.x, z: own.z, r: 6 }; if (en.carrier >= 0) { const c = this.g.actors[en.carrier]; if (c?.alive) return { x: c.x, z: c.z, r: 10 }; } if (a.id % 3 === 0) return { x: own.hx, z: own.hz, r: 12 }; return { x: en.x, z: en.z, r: 8 }; }
    if (this.phase === 'extract') return { x: this.ext.x, z: this.ext.z, r: EXT_R - 3 }; if (a.obj && a.objT > this.g.time) return a.obj; let best = null, bs = 1e9; const T = a.team;
    for (const s of this.sectors) { let crowd = 0; for (const o of this.g.actors) if (o && o !== a && o.team === T && o.alive && o.obj === s) crowd++; const mine = s.owner === T, enemy = s.n[1 - T] > 0, d = Math.sqrt(dist2(a.x, a.z, s.x, s.z)); const hot = s.id === this.hot, v = d * 0.55 + (mine ? (enemy ? 20 : 190) : 0) + crowd * (mine ? 90 : hot ? 12 : 34) - (hot ? (mine && !enemy ? 130 : 200) : 0) + ((a.id * 37 + s.id * 53) % 60); if (v < bs) { bs = v; best = s; } }
    a.obj = best; a.objT = this.g.time + 14 + Math.random() * 8; return best;
  }
  militia() { if (arenaMode(this.modeId)) return []; const out = []; for (const [id, n] of MAP.cur.militia) for (let i = 0; i < n; i++) out.push(id); return out; }
  /** A drop short of the ground that matters, on your own side of it, clear of anybody hostile. Null when the base is as near, or every way in is watched. */
  front(team) {
    const s = this.phase === 'extract' ? this.ext : this.sectors[this.hot], b = BASES[team], nav = this.g.nav, R = this.mode.drop; if (!s || !nav || dist2(b.x, b.z, s.x, s.z) < (R + 40) ** 2) return null; const q = Math.atan2(b.x - s.x, b.z - s.z);
    for (const d of [0, 0.35, -0.35, 0.7, -0.7]) { const x = s.x + Math.sin(q + d) * R, z = s.z + Math.cos(q + d) * R; if (!nav.free(x, z)) continue; let ok = true; for (const a of this.g.actors) if (a && a.alive && a.team !== team && dist2(a.x, a.z, x, z) < 55 * 55) { ok = false; break; } if (ok) return { k: 'drop', name: 'Drop near ' + s.name, x, z }; } return null;
  }
  spawnPoints(team) {
    if (this.modeId === 'ffa' && this.arena) { const hx = MAP.cur.spawn ?? 64, fl = MAP.cur.flank ?? 24, ax = this.arena.x, az = this.arena.z; return [{ k: 'base', name: 'West', x: ax - hx, z: az }, { k: 'east', name: 'East', x: ax + hx, z: az }, { k: 'north', name: 'North', x: ax, z: az - fl }, { k: 'south', name: 'South', x: ax, z: az + fl }]; }
    if (arenaMode(this.modeId) && this.arena) { const x = this.arena.x + (team === 0 ? -1 : 1) * (MAP.cur.spawn ?? 64), z = this.arena.z; return [{ k: 'base', name: 'Team spawn', x, z }, { k: 'flankA', name: 'North side', x, z: z - (MAP.cur.flank ?? 24) }, { k: 'flankB', name: 'South side', x, z: z + (MAP.cur.flank ?? 24) }]; }
    const p = [{ k: 'base', name: BASES[team].name, x: BASES[team].x, z: BASES[team].z }], f = this.front(team); if (f) p.push(f); for (const s of this.sectors) if (s.id !== this.hot && s.owner === team && !s.n[1 - team]) p.push({ k: 's' + s.id, name: s.name, x: s.x, z: s.z }); return p;
  }
  countIn(x, z, r) { const n = [0, 0]; for (const a of this.g.actors) if (this.inside(a, x, z, r)) n[a.team]++; return n; }
  hillTick(k) {
    const h = this.hill; if (!h) return; const n = this.countIn(h.x, h.z, h.r); h.n = n; const lead = n[0] && !n[1] ? 0 : n[1] && !n[0] ? 1 : -1; h.hold = n[0] && n[1] ? -2 : lead;
    if (lead >= 0) { this.score[lead] += k; for (const a of this.g.actors) if (this.inside(a, h.x, h.z, h.r) && a.team === lead) { a.holdT = (a.holdT || 0) + k; if (a.holdT >= 8) { a.holdT = 0; this.g.award(a, 15, 'HOLDING HARDPOINT'); } } }
    if ((this.hotT -= k) <= 0) { this.hillI = (this.hillI + 1 + ((this.r() * 2) | 0)) % 3; if (this.hillI === h.id) this.hillI = (this.hillI + 1) % 3; this.placeHill(); this.hotT = this.mode.hot; for (const a of this.g.actors) if (a) a.obj = null; this.g.feed({ k: 'hill', name: this.hill.name }); }
  }
  domTick(k) {
    if (!this.dom) return;
    for (const s of this.dom) {
      const n = this.countIn(s.x, s.z, s.r); s.n = n; const lead = n[0] > n[1] ? 0 : n[1] > n[0] ? 1 : -1;
      if (lead >= 0 && !n[1 - lead]) { const dir = lead === 0 ? 1 : -1; s.prog = clamp(s.prog + dir * k * (0.28 + 0.08 * Math.min(n[lead], 4)), -1, 1); if (Math.abs(s.prog) >= 1 && s.owner !== lead) { s.owner = lead; for (const a of this.g.actors) if (this.inside(a, s.x, s.z, s.r) && a.team === lead) this.g.award(a, 120, 'POINT TAKEN'); this.g.feed({ k: 'dom', team: lead, name: s.name }); } }
      else if (!n[0] && !n[1] && s.owner >= 0) { const rest = s.owner === 0 ? 1 : -1; s.prog += clamp(rest - s.prog, -k * 0.08, k * 0.08); }
      if (s.owner >= 0) this.score[s.owner] += k;
    }
  }
  flagsTick(dt) {
    if (!this.flags) return; const R2 = 2.5 * 2.5, C2 = 3.8 * 3.8;
    for (const f of this.flags) { if (f.carrier >= 0) { const a = this.g.actors[f.carrier]; if (!a || !a.alive) this.dropCarrier(a || { id: f.carrier, x: f.x, z: f.z }); else { f.x = a.x; f.z = a.z; } } else if (!f.home && (f.dropT -= dt) <= 0) { this.returnFlag(f); this.g.feed({ k: 'flag', n: 'back', team: f.team }); } }
    for (const a of this.g.actors) {
      if (!a || !a.alive || a.team > 1 || this.g.fleet.aloft(a)) continue; const own = this.flags[a.team], en = this.flags[1 - a.team];
      if (own && !own.home && own.carrier < 0 && dist2(a.x, a.z, own.x, own.z) < R2) { this.returnFlag(own); this.g.award(a, 50, 'FLAG RETURNED'); this.g.feed({ k: 'flag', n: 'back', team: a.team }); }
      if (en && en.carrier < 0 && !this.carrying(a) && dist2(a.x, a.z, en.x, en.z) < R2) { en.carrier = a.id; en.home = false; en.dropT = 0; this.g.award(a, 80, 'FLAG TAKEN'); this.g.feed({ k: 'flag', n: 'take', team: a.team }); }
      if (this.carrying(a) === en && own.home && dist2(a.x, a.z, own.hx, own.hz) < C2) { this.score[a.team]++; this.g.award(a, 250, 'FLAG CAPTURED'); this.g.feed({ k: 'flag', n: 'cap', team: a.team }); this.resetFlags(); if (this.score[a.team] >= this.mode.target) this.finish(); return; }
    }
  }
  update(dt) { // authority only
    if (this.phase === 'idle' || this.phase === 'end') return; const g = this.g; this.t -= dt; this.elapsed += dt;
    if (arenaMode(this.modeId)) {
      if (this.modeId === 'snd') { this.bombTick(dt); return; }
      if (this.modeId === 'ctf') this.flagsTick(dt);
      this.tick += dt; if (this.tick >= 0.25) { const k = this.tick; this.tick = 0; if (this.modeId === 'hp') this.hillTick(k); if (this.modeId === 'dom') this.domTick(k); }
      if (this.modeId === 'ffa') { if (g.actors.some((a) => a && a.team < 2 && a.kills >= this.mode.target)) this.finish(); else if (this.t <= 0) this.finish(); return; }
      if (this.t <= 0 || Math.max(...this.score) >= this.mode.target) this.finish(); return;
    }
    this.tick += dt;
    if (this.tick >= 0.25) {
      const k = this.tick; this.tick = 0;
      for (const s of this.sectors) {
        const n = [0, 0, 0]; for (const a of g.actors) if (a && a.alive && dist2(a.x, a.z, s.x, s.z) < SECTOR_R * SECTOR_R && !g.fleet.aloft(a)) n[a.team]++; s.n = [n[0], n[1]]; s.mil = n[2]; const lead = n[0] > n[1] ? 0 : n[1] > n[0] ? 1 : -1, hot = s.id === this.hot;
        if (s.owner >= 0 && !n[1 - s.owner]) for (const a of g.actors) if (a && a.alive && a.team === s.owner && dist2(a.x, a.z, s.x, s.z) < SECTOR_R * SECTOR_R && !g.fleet.aloft(a)) { a.holdT = (a.holdT || 0) + k; if (a.holdT >= 15) { a.holdT = 0; g.award(a, hot ? 20 : 10, hot ? 'HOLDING HOT' : 'HOLDING'); } }
        if (lead >= 0 && !n[2] && !(n[1 - lead] > 0)) { const dir = lead === 0 ? 1 : -1, before = s.prog; s.prog = clamp(s.prog + dir * k * (0.075 + 0.03 * Math.min(n[lead], 4)), -1, 1); if (s.owner >= 0 && s.owner !== lead && Math.sign(s.prog) === dir && Math.sign(before) !== dir) { const was = s.owner; s.owner = -1; g.feed({ k: 'lost', team: was, s: s.id }); } if (Math.abs(s.prog) >= 1 && s.owner !== lead) { s.owner = lead; this.score[lead] += hot ? 25 : 15; for (const a of g.actors) if (a && a.alive && a.team === lead && dist2(a.x, a.z, s.x, s.z) < SECTOR_R * SECTOR_R) { a.caps++; g.award(a, hot ? 250 : 150, hot ? 'HOT SECTOR SECURED' : 'SECTOR SECURED'); } g.feed({ k: 'cap', team: lead, s: s.id }); } }
        else if (!n[0] && !n[1]) { const rest = s.owner === 0 ? 1 : s.owner === 1 ? -1 : 0; s.prog += clamp(rest - s.prog, -k * 0.03, k * 0.03); }
        if (s.owner >= 0) this.score[s.owner] += k * (hot ? 1.2 : 0.6) * (1 + 0.6 * clamp((this.score[1 - s.owner] - this.score[s.owner]) / (this.mode.target * 0.2), 0, 1));
      }
      if (this.phase === 'play' && (this.hotT -= k) <= 0) this.heat();
      for (const l of this.loot) { if (l.drop) { if (l.item && (l.t -= k) <= 0) { l.item = null; g.sendLoot(l); } } else if (!l.item && (l.t -= k) <= 0) { l.item = this.roll(l.tier); g.sendLoot(l); } }
      if (this.phase === 'play' && (this.t <= this.mode.ext || Math.max(...this.score) >= this.mode.target * 0.85)) { this.phase = 'extract'; this.hot = -1; this.t = Math.min(this.t, this.mode.ext); if (!this.extSite) { this.finish(); return; } this.ext = { x: this.extSite.x, z: this.extSite.z, y: this.extSite.y, name: this.extSite.name, n: [0, 0] }; for (const a of g.actors) if (a) a.obj = null; g.feed({ k: 'extract' }); }
      if (this.phase === 'extract') { const n = [0, 0]; for (const a of g.actors) if (a && a.alive && a.team < 2 && dist2(a.x, a.z, this.ext.x, this.ext.z) < EXT_R * EXT_R && !g.fleet.aloft(a)) n[a.team]++; this.ext.n = n; if (!n[0] !== !n[1]) this.score[n[0] ? 0 : 1] += k * 0.55 * Math.min(Math.max(...n), 4); }
      if (this.t <= 0) this.finish();
    }
  }
  /** The money moves. Never to where it already is, and rather to ground nobody has settled on. */
  heat() {
    const others = this.sectors.filter((s) => s.id !== this.hot);
    if (!others.length) { this.hotT = this.mode.hot; return; } // one-sector maps: keep the same hot sector
    others.sort((a, b) => (a.owner >= 0) - (b.owner >= 0) || this.r() - 0.5);
    this.hot = others[Math.min(others.length - 1, this.r() < 0.7 ? 0 : 1)].id;
    this.hotT = this.mode.hot;
    for (const a of this.g.actors) if (a && Math.random() < 0.7) a.obj = null;
    this.g.feed({ k: 'hot', s: this.hot });
  }
  finish() {
    if (this.phase === 'end') return;
    if (this.modeId === 'ffa') { const men = this.g.actors.filter((a) => a && a.team < 2), best = Math.max(0, ...men.map((a) => a.kills)), win = men.filter((a) => a.kills === best); this.phase = 'end'; this.over = { win: win.length === 1 ? win[0].team : -1, who: win.length === 1 ? win[0].id : -1, score: [best, best], bonus: [0, 0], ffa: 1 }; this.g.onOver(this.over); return; }
    const n = this.ext ? this.ext.n : [0, 0], bonus = arenaMode(this.modeId) ? [0, 0] : [n[0] * 12, n[1] * 12]; this.score[0] += bonus[0]; this.score[1] += bonus[1]; if (this.ext) for (const q of this.g.actors) if (q && q.alive && q.team < 2 && dist2(q.x, q.z, this.ext.x, this.ext.z) < EXT_R * EXT_R && !this.g.fleet.aloft(q)) this.g.award(q, 100, 'EXTRACTED'); const a = Math.round(this.score[0]), b = Math.round(this.score[1]); this.phase = 'end'; this.over = { win: a === b ? -1 : a > b ? 0 : 1, score: [a, b], bonus }; this.g.onOver(this.over);
  }
  pack() { return { b: this.bomb, p: this.phase, t: Math.round(this.t * 10) / 10, m: this.modeId, c: this.score.map((s) => Math.round(s * 10) / 10), s: this.sectors.map((s) => [s.owner, Math.round(s.prog * 100) / 100, s.n[0], s.n[1], s.mil || 0]), e: this.ext, h: [this.hot, Math.round(this.hotT)], x: this.extSite?.id, o: this.over, w: [this.g.weather.seed, this.g.weather.kind, Math.round(this.elapsed * 10) / 10], u: this.hill ? [Math.round(this.hill.x * 10) / 10, Math.round(this.hill.z * 10) / 10, this.hill.r, this.hill.hold, Math.round(this.hotT * 10) / 10, this.hill.n[0], this.hill.n[1], this.hillI, this.hill.name] : 0, f: this.flags ? this.flags.map((f) => [f.home ? 1 : 0, f.carrier, Math.round(f.x * 10) / 10, Math.round(f.z * 10) / 10, Math.round(f.hx * 10) / 10, Math.round(f.hz * 10) / 10, Math.round(f.dropT * 10) / 10]) : 0, d: this.dom ? this.dom.map((s) => [s.owner, Math.round(s.prog * 100) / 100, s.n[0], s.n[1], Math.round(s.x * 10) / 10, Math.round(s.z * 10) / 10, s.r, s.name]) : 0 }; }
  unpack(d) { this.bomb = d.b; this.phase = d.p; this.t = d.t; this.modeId = d.m; this.mode = MODES[d.m] || MODES.normal; this.score = d.c; d.s.forEach((v, i) => { const s = this.sectors[i]; if (!s) return; s.owner = v[0]; s.prog = v[1]; s.n = [v[2], v[3]]; s.mil = v[4]; }); this.ext = d.e; if (Array.isArray(d.h)) { this.hot = d.h[0]; this.hotT = d.h[1]; } this.extSite = SITES.find((s) => s.id === d.x) || SITES[5]; if (Array.isArray(d.w)) { const W = this.g.weather; if (W.seed !== d.w[0] || W.kind !== d.w[1]) { W.start(d.w[0] | 0, String(d.w[1]), this.mode.mins); this.elapsed = +d.w[2] || 0; W.t = -1; W.update(this.elapsed); this.g.wet = W.v.rain; } else if (Math.abs(this.elapsed - d.w[2]) > 0.7) this.elapsed = +d.w[2] || 0; }
    if (arenaMode(this.modeId) && !this.arena) { const q = MAP.cur.sites.filter((s) => s.sector !== undefined), n = Math.max(1, q.length); this.arena = { x: q.reduce((v, s) => v + s.x, 0) / n, z: q.reduce((v, s) => v + s.z, 0) / n, r: 112 }; }
    if (Array.isArray(d.u)) { this.hillI = d.u[7] | 0; this.hill = { id: this.hillI, name: d.u[8] || 'Hardpoint', x: d.u[0], z: d.u[1], r: d.u[2], hold: d.u[3], n: [d.u[5], d.u[6]] }; this.hotT = d.u[4]; } else if (this.modeId !== 'hp') this.hill = null;
    if (Array.isArray(d.f)) { if (!this.flags) this.resetFlags(); d.f.forEach((v, i) => { const f = this.flags[i]; if (!f) return; f.home = !!v[0]; f.carrier = v[1]; f.x = v[2]; f.z = v[3]; f.hx = v[4]; f.hz = v[5]; f.dropT = v[6]; }); } else if (this.modeId !== 'ctf') this.flags = null;
    if (Array.isArray(d.d)) { this.dom = d.d.map((v, i) => ({ id: i, owner: v[0], prog: v[1], n: [v[2], v[3]], x: v[4], z: v[5], r: v[6], name: v[7] || this.spots()[i].name })); } else if (this.modeId !== 'dom') this.dom = null;
    if (d.o && !this.over) { this.over = d.o; this.g.onOver(d.o); } if (!this.r) this.r = rng((Math.random() * 1e9) | 0); }
}
export function makeBrain(game, a, r) { return new Brain(game, a, { skill: game.difficulty + (r() - 0.5) * 0.22 }); }
export { WEAPONS, PRICE };
