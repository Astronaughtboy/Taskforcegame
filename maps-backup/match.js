// Contested Zone: hold sectors, scavenge, and finish with an extraction that can swing the result.
// State here is written only by the match authority and mirrored to everyone else.
import { clamp, dist2, rng } from './core.js';
import { SITES, BASES, MAP } from './maps.js';
import { Brain } from './bots.js';
import { WEAPONS } from './weapons.js';
import { randomAtt } from './kit.js';
import { PRICE } from './economy.js';

export const MODES = { short: { name: 'Skirmish', mins: 5, target: 290, ext: 60, hot: 70, drop: 110 }, normal: { name: 'Operation', mins: 12, target: 720, ext: 90, hot: 110, drop: 140 }, long: { name: 'Campaign', mins: 25, target: 2200, ext: 120, hot: 140, drop: 160 }, tdm: { name: 'Team Deathmatch', mins: 8, target: 40, ext: 0, hot: 0, drop: 0 } };
export const SECTOR_R = 30, EXT_R = 13;
const DROPS = 44; // things on the ground at once that somebody let go of
const site = (id) => SITES.find((s) => s.id === id);
export { BASES };
const TIER = [null,
  [['ammo', 4], ['med', 4], ['food', 4], ['cash', 2.2], ['frag', 2], ['smoke', 2], ['plate', 2], [0, 0.7], [1, 0.7], [2, 0.6], [8, 0.6], [10, 0.6], [3, 0.7], [13, 0.5], [14, 0.5], [15, 0.6], [18, 0.5], [19, 0.5], [24, 0.6], [27, 0.5]],
  [['plate', 3.5], ['med', 2], ['ammo', 2], ['food', 1.6], ['cash', 3], ['bags', 1.2], [3, 1.6], [12, 1.5], [4, 1.6], [9, 1.3], [1, 0.8], [8, 0.8], ['charge', 2], ['frag', 1.5], [6, 0.6], [11, 0.5], [16, 1.2], [17, 1.1], [20, 1.1], [21, 1.1], [22, 1.3], [23, 1.2]],
  [['cash', 3], ['wall', 1.2], [5, 2.4], [21, 1.2], [4, 1.4], [11, 2], [23, 1.4], [25, 1.6], [26, 1.2], [12, 1.2], [6, 3], ['plate', 2], ['charge', 1.5]]];

export class Match {
  constructor(game) { this.g = game; this.sectors = SITES.filter((s) => s.sector !== undefined).sort((a, b) => a.sector - b.sector).map((s) => ({ id: s.sector, name: s.name, site: s.id, x: s.x, z: s.z, y: s.y, r: 24, owner: -1, prog: 0, by: -1, n: [0, 0] })); this.loot = []; this.score = [0, 0]; this.phase = 'idle'; this.t = 0; this.hot = -1; this.hotT = 0; this.ext = null; this.mode = MODES.normal; this.over = null; }
  start(modeId, seed = (Math.random() * 1e9) | 0, sky = 'dynamic') {
    this.modeId = modeId; this.mode = MODES[modeId]; this.t = this.mode.mins * 60; this.score = [0, 0]; this.phase = 'play'; this.over = null; this.r = rng(seed); this.ext = null; this.warned = 0; this.tick = 0; this.elapsed = 0; this.g.weather.start(seed | 0, sky, this.mode.mins); for (const s of this.sectors) { s.owner = -1; s.prog = 0; s.by = -1; s.n = [0, 0]; }
    this.arena = modeId === 'tdm' ? (() => { const q = MAP.cur.sites.filter((s) => s.sector !== undefined), n = Math.max(1, q.length); return { x: q.reduce((v, s) => v + s.x, 0) / n, z: q.reduce((v, s) => v + s.z, 0) / n, r: 112 }; })() : null; this.hot = modeId === 'tdm' ? -1 : (this.r() * 3) | 0; this.hotT = this.mode.hot;
    this.extSite = site(this.r.pick(MAP.cur.ext)); this.loot = this.g.world.loot.map((l, i) => ({ id: i, x: l.x, y: l.y, z: l.z, tier: l.tier, item: null, t: 0 })); for (const l of this.loot) if (this.r() < 0.82) l.item = this.roll(l.tier); this.baseLoot = this.loot.length; for (let i = 0; i < DROPS; i++) this.loot.push({ id: this.baseLoot + i, x: 0, y: -99, z: 0, tier: 0, item: null, t: 0, drop: true }); this.dropN = 0;
  }
  roll(tier) { const T = TIER[tier]; let s = 0; for (const x of T) s += x[1]; let q = this.r() * s; for (const [k, w] of T) { q -= w; if (q <= 0) return typeof k === 'number' ? { k: 'w', w: k, t: randomAtt(k, this.r, 0.4) } : k === 'cash' ? { k, n: Math.round((30 + this.r() * 50) * tier / 5) * 5 } : { k }; } return { k: 'ammo' }; }
  drop(x, y, z, item, keep = 75) { const l = this.loot[this.baseLoot + this.dropN++ % DROPS]; l.x = x; l.y = y; l.z = z; l.item = item; l.t = keep; this.g.sendLoot(l); }
  /** What a squad bot should be working on. */
  objectiveFor(a) {
    if (this.modeId === 'tdm' && this.arena) return { x: this.arena.x + (a.team === 0 ? 34 : -34), z: this.arena.z, r: 52 };
    if (this.phase === 'extract') return { x: this.ext.x, z: this.ext.z, r: EXT_R - 3 }; if (a.obj && a.objT > this.g.time) return a.obj; let best = null, bs = 1e9; const T = a.team;
    for (const s of this.sectors) { let crowd = 0; for (const o of this.g.actors) if (o && o !== a && o.team === T && o.alive && o.obj === s) crowd++; const mine = s.owner === T, enemy = s.n[1 - T] > 0, d = Math.sqrt(dist2(a.x, a.z, s.x, s.z)); const hot = s.id === this.hot, v = d * 0.55 + (mine ? (enemy ? 20 : 190) : 0) + crowd * (mine ? 90 : hot ? 12 : 34) - (hot ? (mine && !enemy ? 130 : 200) : 0) + ((a.id * 37 + s.id * 53) % 60); if (v < bs) { bs = v; best = s; } }
    a.obj = best; a.objT = this.g.time + 14 + Math.random() * 8; return best;
  }
  militia() { if (this.modeId === 'tdm') return []; const out = []; for (const [id, n] of MAP.cur.militia) for (let i = 0; i < n; i++) out.push(id); return out; }
  /** A drop short of the ground that matters, on your own side of it, clear of anybody hostile. Null when the base is as near, or every way in is watched. */
  front(team) {
    const s = this.phase === 'extract' ? this.ext : this.sectors[this.hot], b = BASES[team], nav = this.g.nav, R = this.mode.drop; if (!s || !nav || dist2(b.x, b.z, s.x, s.z) < (R + 40) ** 2) return null; const q = Math.atan2(b.x - s.x, b.z - s.z);
    for (const d of [0, 0.35, -0.35, 0.7, -0.7]) { const x = s.x + Math.sin(q + d) * R, z = s.z + Math.cos(q + d) * R; if (!nav.free(x, z)) continue; let ok = true; for (const a of this.g.actors) if (a && a.alive && a.team !== team && dist2(a.x, a.z, x, z) < 55 * 55) { ok = false; break; } if (ok) return { k: 'drop', name: 'Drop near ' + s.name, x, z }; } return null;
  }
  spawnPoints(team) { if (this.modeId === 'tdm' && this.arena) { const x = this.arena.x + (team === 0 ? -64 : 64), z = this.arena.z; return [{ k: 'base', name: 'Team spawn', x, z }, { k: 'flankA', name: 'North side', x, z: z - 24 }, { k: 'flankB', name: 'South side', x, z: z + 24 }]; } const p = [{ k: 'base', name: BASES[team].name, x: BASES[team].x, z: BASES[team].z }], f = this.front(team); if (f) p.push(f); for (const s of this.sectors) if (s.id !== this.hot && s.owner === team && !s.n[1 - team]) p.push({ k: 's' + s.id, name: s.name, x: s.x, z: s.z }); return p; }
  update(dt) { // authority only
    if (this.phase === 'idle' || this.phase === 'end') return; const g = this.g; this.t -= dt; this.elapsed += dt; if (this.modeId === 'tdm') { if (this.t <= 0 || Math.max(...this.score) >= this.mode.target) this.finish(); return; } this.tick += dt;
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
      if (this.phase === 'play' && (this.t <= this.mode.ext || Math.max(...this.score) >= this.mode.target * 0.85)) { this.phase = 'extract'; this.hot = -1; this.t = Math.min(this.t, this.mode.ext); this.ext = { x: this.extSite.x, z: this.extSite.z, y: this.extSite.y, name: this.extSite.name, n: [0, 0] }; for (const a of g.actors) if (a) a.obj = null; g.feed({ k: 'extract' }); }
      if (this.phase === 'extract') { const n = [0, 0]; for (const a of g.actors) if (a && a.alive && a.team < 2 && dist2(a.x, a.z, this.ext.x, this.ext.z) < EXT_R * EXT_R && !g.fleet.aloft(a)) n[a.team]++; this.ext.n = n; if (!n[0] !== !n[1]) this.score[n[0] ? 0 : 1] += k * 0.55 * Math.min(Math.max(...n), 4); }
      if (this.t <= 0) this.finish();
    }
  }
  /** The money moves. Never to where it already is, and rather to ground nobody has settled on. */
  heat() { const l = this.sectors.filter((s) => s.id !== this.hot).sort((a, b) => (a.owner >= 0) - (b.owner >= 0) || this.r() - 0.5); this.hot = l[this.r() < 0.7 ? 0 : 1].id; this.hotT = this.mode.hot; for (const a of this.g.actors) if (a && Math.random() < 0.7) a.obj = null; this.g.feed({ k: 'hot', s: this.hot }); }
  finish() { const n = this.ext ? this.ext.n : [0, 0], bonus = [n[0] * 12, n[1] * 12]; this.score[0] += bonus[0]; this.score[1] += bonus[1]; if (this.ext) for (const q of this.g.actors) if (q && q.alive && q.team < 2 && dist2(q.x, q.z, this.ext.x, this.ext.z) < EXT_R * EXT_R && !this.g.fleet.aloft(q)) this.g.award(q, 100, 'EXTRACTED'); const a = Math.round(this.score[0]), b = Math.round(this.score[1]); this.phase = 'end'; this.over = { win: a === b ? -1 : a > b ? 0 : 1, score: [a, b], bonus }; this.g.onOver(this.over); }
  pack() { return { p: this.phase, t: Math.round(this.t * 10) / 10, m: this.modeId, c: this.score.map((s) => Math.round(s * 10) / 10), s: this.sectors.map((s) => [s.owner, Math.round(s.prog * 100) / 100, s.n[0], s.n[1], s.mil || 0]), e: this.ext, h: [this.hot, Math.round(this.hotT)], x: this.extSite?.id, o: this.over, w: [this.g.weather.seed, this.g.weather.kind, Math.round(this.elapsed * 10) / 10] }; }
  unpack(d) { this.phase = d.p; this.t = d.t; this.modeId = d.m; this.mode = MODES[d.m] || MODES.normal; this.score = d.c; d.s.forEach((v, i) => { const s = this.sectors[i]; s.owner = v[0]; s.prog = v[1]; s.n = [v[2], v[3]]; s.mil = v[4]; }); this.ext = d.e; if (Array.isArray(d.h)) { this.hot = d.h[0]; this.hotT = d.h[1]; } this.extSite = SITES.find((s) => s.id === d.x) || SITES[5]; if (Array.isArray(d.w)) { const W = this.g.weather; if (W.seed !== d.w[0] || W.kind !== d.w[1]) { W.start(d.w[0] | 0, String(d.w[1]), this.mode.mins); this.elapsed = +d.w[2] || 0; W.t = -1; W.update(this.elapsed); this.g.wet = W.v.rain; } else if (Math.abs(this.elapsed - d.w[2]) > 0.7) this.elapsed = +d.w[2] || 0; } if (d.o && !this.over) { this.over = d.o; this.g.onOver(d.o); } if (!this.r) this.r = rng((Math.random() * 1e9) | 0); }
}
export function makeBrain(game, a, r) { return new Brain(game, a, { skill: game.difficulty + (r() - 0.5) * 0.22 }); }
export { WEAPONS, PRICE };
