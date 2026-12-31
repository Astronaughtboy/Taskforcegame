import { MAP as ZONE } from './maps.js';
// Navigation (time-sliced A* on a 2 m grid) and the soldiers that use it. Bots move, aim and shoot
// through the same body, ballistics and sight lines a player has. Runs only on the match authority.
import { clamp, wrapPi, damp, dist2, smooth } from './core.js';
import { moveActor, EYE } from './actors.js';
import { statsFor } from './kit.js';
import { W_IDX } from './weapons.js';
import { timeTo, dropAt, driftAt } from './ballistics.js';

const G = 480, C = 2, O = G * C / 2; // cells, size, offset
export class Nav {
  constructor(world) { this.w = world; this.block = new Uint8Array(G * G); this.main = new Uint8Array(G * G); this.edge = new Uint8Array(G * G); this.hug = new Uint8Array(G * G); this.links = new Map(); this.cost = new Uint8Array(G * G); this.g = new Float32Array(G * G); this.f = new Float32Array(G * G); this.from = new Int32Array(G * G); this.mark = new Uint32Array(G * G); this.st = 0; this.heap = new Int32Array(G * G); this.hn = 0; this.queue = []; this.job = null; }
  build() {
    this.links.clear(); this.hug.fill(0);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) this.cell(i, j);
    // A doorway joins the nearest open cell on each side of it.
    for (const d of this.w.doors) { const y = d.y + 1, side = (k) => { const ox = d.x + d.nx * k * 0.75, oz = d.z + d.nz * k * 0.75; let m = -1, bs = 1e9; for (let q = -2; q <= 2; q++) for (let p = -2; p <= 2; p++) { const i = this.idx(ox) + p, j = this.idx(oz) + q; if (i < 1 || j < 1 || i > G - 2 || j > G - 2 || this.block[j * G + i]) continue; const x = i * C - O + 1, z = j * C - O + 1, l = (x - d.x) * d.nx * k + (z - d.z) * d.nz * k, e = Math.hypot(x - ox, z - oz); if (l < 0.6 || e >= bs || !this.w.clear(ox, y, oz, x, y, z, false) || !this.w.clear(ox, y - 0.45, oz, x, y - 0.45, z, false)) continue; bs = e; m = j * G + i; } return m; };
      const a = side(1), b = side(-1); if (a < 0 || b < 0 || a === b) continue; const v = [[d.x + d.nx * 0.75, d.z + d.nz * 0.75, 0.4], [d.x - d.nx * 0.75, d.z - d.nz * 0.75, 0.4]], put = (p, to, via) => { const l = this.links.get(p); if (l) l.push({ to, via }); else this.links.set(p, [{ to, via }]); }; put(a, b, v); put(b, a, [v[1], v[0]]); }
    // Rooms with no way in and ledges on a rock face are pockets. The largest piece is the zone; the rest is never spawned on or walked to.
    const seen = new Uint8Array(G * G); let best = 0, at = -1; for (let s = 0; s < G * G; s++) if (!this.block[s] && !seen[s]) { const n = this._flood(s, seen); if (n > best) { best = n; at = s; } } if (ZONE.cur.inside) { const [x, z] = ZONE.cur.inside, c = this.idx(z) * G + this.idx(x); if (!this.block[c]) at = c; } this.main.fill(0); if (at >= 0) this._flood(at, this.main);
  }
  /** Mark every open cell joined to this one. How many there were. */
  _flood(s, m) { const h = this.heap, b = this.block, e = this.edge; let n = 0, k = 1; h[0] = s; m[s] = 1; while (k) { const c = h[--k], i = c % G; n++; if (i && !b[c - 1] && !m[c - 1] && !(e[c - 1] & 1)) { m[c - 1] = 1; h[k++] = c - 1; } if (i < G - 1 && !b[c + 1] && !m[c + 1] && !(e[c] & 1)) { m[c + 1] = 1; h[k++] = c + 1; } if (c >= G && !b[c - G] && !m[c - G] && !(e[c - G] & 2)) { m[c - G] = 1; h[k++] = c - G; } if (c < G * G - G && !b[c + G] && !m[c + G] && !(e[c] & 2)) { m[c + G] = 1; h[k++] = c + G; } const l = this.links.get(c); if (l) for (const q of l) if (!b[q.to] && !m[q.to]) { m[q.to] = 1; h[k++] = q.to; } } return n; }
  /** Is there something solid between this open cell and the one beside it (bit 1: +x, bit 2: +z)? */
  _edges(i, j, y) {
    const W = this.w, x = i * C - O + 1, z = j * C - O + 1; let e = 0; for (let q = W._g(z - 1); q <= W._g(z + 3) && e < 3; q++) for (let p = W._g(x - 1); p <= W._g(x + 3); p++) for (const c of W.grid[q * 128 + p]) {
      if (!c.on || c.soft || c.y + c.hy < y + 0.5 || c.y - c.hy > y + 1.7) continue; const dx = x - c.x, dz = z - c.z;
      for (let k = 1; k <= 2; k++) { if (e & k) continue; const vx = k === 1 ? C : 0, vz = C - vx; if (c.k === 1) { const t = clamp(-(dx * vx + dz * vz) / (C * C), 0, 1); if (Math.hypot(dx + vx * t, dz + vz * t) < c.hx + 0.3) e |= k; continue; }
        const px = dx * c.c - dz * c.s, pz = dx * c.s + dz * c.c, ux = vx * c.c - vz * c.s, uz = vx * c.s + vz * c.c, hx = c.hx + 0.3, hz = c.hz + 0.3; let a = 0, b = 1; if (Math.abs(ux) < 1e-6) { if (Math.abs(px) > hx) continue; } else { const s = (-hx * Math.sign(ux) - px) / ux, t = (hx * Math.sign(ux) - px) / ux; a = Math.max(a, s); b = Math.min(b, t); } if (Math.abs(uz) < 1e-6) { if (Math.abs(pz) > hz) continue; } else { const s = (-hz * Math.sign(uz) - pz) / uz, t = (hz * Math.sign(uz) - pz) / uz; a = Math.max(a, s); b = Math.min(b, t); } if (a <= b) e |= k; }
    } const o = j * G + i; this.edge[o] = e; if (e) { this.hug[o] = 1; if (e & 1 && i < G - 1) this.hug[o + 1] = 1; if (e & 2 && j < G - 1) this.hug[o + G] = 1; }
  }
  cell(i, j) {
    const W = this.w, x = i * C - O + 1, z = j * C - O + 1, T = W.t, y = T.height(x, z), o = j * G + i; let s = 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) s = Math.max(s, Math.abs(T.height(x + a, z + b) - y)); let bl = s > 0.92 ? 1 : 0;
    if (!bl) { const gx = W._g(x), gz = W._g(z); for (let q = Math.max(0, W._g(z - 1)); q <= W._g(z + 1) && !bl; q++) for (let p = W._g(x - 1); p <= W._g(x + 1) && !bl; p++) for (const c of W.near(q * 128 + p, x, z, 0.6)) { if (!c.on || c.soft || c.y + c.hy < y + 0.5 || c.y - c.hy > y + 1.7) continue; const dx = x - c.x, dz = z - c.z; if (c.k === 1) { if (dx * dx + dz * dz < (c.hx + 0.42) ** 2) { bl = 1; break; } } else { const lx = Math.abs(dx * c.c - dz * c.s), lz = Math.abs(dx * c.s + dz * c.c); if (lx < c.hx + 0.42 && lz < c.hz + 0.42) { bl = 1; break; } } } void gx; void gz; }
    this.block[o] = bl; if (bl) this.edge[o] = 0; else this._edges(i, j, y); this.cost[o] = Math.min(255, s * 60 + (T.path(x, z) > 0.4 ? 0 : 8));
  }
  /** Re-test cells after something was destroyed. Between searches, since both use the same scratch space. */
  refresh() { if (this.job) return; const d = this.w.navDirty; let n = 0; while (d.length && n++ < 6) { const c = d.pop(), r = Math.hypot(c.hx, c.hz) + 3, i0 = this.idx(c.x - r), i1 = this.idx(c.x + r), j0 = this.idx(c.z - r), j1 = this.idx(c.z + r); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.cell(i, j); if (!this.job) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const o = j * G + i, M = this.main; if (this.block[o]) M[o] = 0; else if (!M[o] && ((i && M[o - 1] && !(this.edge[o - 1] & 1)) || (i < G - 1 && M[o + 1] && !(this.edge[o] & 1)) || (j && M[o - G] && !(this.edge[o - G] & 2)) || (j < G - 1 && M[o + G] && !(this.edge[o] & 2)))) this._flood(o, M); } } }
  /** Drop every search and take in all changes now. For a zone reset, never during play. */
  settle() { this.job = null; for (const b of this.queue) b.queued = false; this.queue.length = 0; for (let k = 0; k < 9999 && this.w.navDirty.length; k++) this.refresh(); }
  idx(v) { return clamp(Math.floor((v + O) / C), 0, G - 1); }
  free(x, z) { return !!this.main[this.idx(z) * G + this.idx(x)]; }
  nearest(x, z, R = 9, y = this.w.t.height(x, z)) { const ci = this.idx(x), cj = this.idx(z), at = cj * G + ci, see = (m) => { const [u, v] = this.mid(m); return this.w.clear(x, y + 1, z, u, y + 1, v, false); }; if (this.main[at] && (!this.hug[at] || see(at))) return at; for (let r = 1; r <= 2; r++) for (let q = -r; q <= r; q++) for (let p = -r; p <= r; p++) { if (Math.max(Math.abs(p), Math.abs(q)) !== r) continue; const i = ci + p, j = cj + q; if (i >= 0 && j >= 0 && i < G && j < G && this.main[j * G + i] && see(j * G + i)) return j * G + i; } if (this.main[at]) return at; for (let r = 1; r <= R; r++) for (let q = -r; q <= r; q++) for (let p = -r; p <= r; p++) { if (Math.max(Math.abs(p), Math.abs(q)) !== r) continue; const i = ci + p, j = cj + q; if (i >= 0 && j >= 0 && i < G && j < G && this.main[j * G + i]) return j * G + i; } return -1; }
  /** The middle of a cell. */
  mid(m) { return [(m % G) * C - O + 1, ((m / G) | 0) * C - O + 1]; }
  request(b, x, z) { b.want = { x, z }; if (!b.queued) { b.queued = true; this.queue.push(b); } }
  _push(n) { const h = this.heap, f = this.f; let i = this.hn++; while (i > 0) { const p = (i - 1) >> 1; if (f[h[p]] <= f[n]) break; h[i] = h[p]; i = p; } h[i] = n; }
  _pop() { const h = this.heap, f = this.f, r = h[0], n = h[--this.hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= this.hn) break; if (c + 1 < this.hn && f[h[c + 1]] < f[h[c]]) c++; if (f[h[c]] >= f[n]) break; h[i] = h[c]; i = c; } h[i] = n; return r; }
  update(budget = 1400) {
    this.refresh();
    while (budget > 0) {
      if (!this.job) { if (this.w.navDirty.length) this.refresh(); const b = this.queue.shift(); if (!b) return; b.queued = false; if (!b.a.alive) continue; const s = this.nearest(b.a.x, b.a.z, 14, b.a.y), e = this.nearest(b.want.x, b.want.z); if (s < 0 || e < 0) { b.path = null; b.noPath = 2; continue; } this.st++; this.hn = 0; this.g[s] = 0; this.f[s] = 0; this.from[s] = -1; this.mark[s] = this.st; this._push(s); this.job = { b, s, e, ei: e % G, ej: (e / G) | 0, n: 0, best: s, bh: 1e9 }; }
      const J = this.job, { g, f, from, mark, block, cost, hug, edge } = this;
      while (budget-- > 0) {
        if (!this.hn || J.n > 42000) { this._finish(J, J.best); break; } const n = this._pop(); J.n++; if (n === J.e) { this._finish(J, n); break; }
        const i = n % G, j = (n / G) | 0;
        for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { if (!p && !q) continue; const a = i + p, b = j + q; if (a < 0 || b < 0 || a >= G || b >= G) continue; const m = b * G + a; if (block[m] || (p && q && (block[j * G + a] || block[b * G + i]))) continue; if (hug[n] || hug[m]) { const X = j * G + (p < 0 ? a : i), Z = (q < 0 ? b : j) * G + i; if ((p && edge[X] & 1) || (q && edge[Z] & 2)) continue; if (p && q && (edge[(q < 0 ? b : j) * G + a] & 2 || edge[b * G + (p < 0 ? a : i)] & 1)) continue; } const ng = g[n] + (p && q ? 1.414 : 1) * (1 + cost[m] * 0.014); if (mark[m] === this.st && ng >= g[m]) continue; const dx = Math.abs(a - J.ei), dy = Math.abs(b - J.ej), h = Math.max(dx, dy) + 0.414 * Math.min(dx, dy); mark[m] = this.st; g[m] = ng; f[m] = ng + h * 1.35; from[m] = n; if (h < J.bh) { J.bh = h; J.best = m; } this._push(m); if (this.hn > G * G - 9) { J.n = 1e9; } }
        const L = J.b.big ? null : this.links.get(n); if (L) for (const { to: m } of L) { if (block[m]) continue; const ng = g[n] + 3; if (mark[m] === this.st && ng >= g[m]) continue; const dx = Math.abs(m % G - J.ei), dy = Math.abs(((m / G) | 0) - J.ej), h = Math.max(dx, dy) + 0.414 * Math.min(dx, dy); mark[m] = this.st; g[m] = ng; f[m] = ng + h * 1.35; from[m] = n; if (h < J.bh) { J.bh = h; J.best = m; } this._push(m); }
      }
    }
  }
  _finish(J, n) { const raw = []; while (n >= 0 && raw.length < 4000) { raw.push(n); n = this.from[n]; } raw.reverse(); const out = [], P = (m) => this.mid(m); if (J.s !== this.idx(J.b.a.z) * G + this.idx(J.b.a.x)) out.push(P(J.s)); let a = 0; while (a < raw.length - 1) { const d = this.links.get(raw[a])?.find((q) => q.to === raw[a + 1]); if (d) { out.push(...d.via, P(raw[++a])); continue; } let k = a + 1; for (const e = Math.min(a + 14, raw.length - 1); k < e && !(this.links.has(raw[k]) && this.links.get(raw[k]).some((q) => q.to === raw[k + 1])); k++); while (k > a + 1 && !this.line(raw[a], raw[k])) k--; const w = P(raw[k]); if (this.hug[raw[k]]) w[2] = 0.7; out.push(w); a = k; } J.b.path = out; J.b.pi = 0; J.b.noPath = 0; this.job = null; }
  line(a, b) { let x0 = a % G, y0 = (a / G) | 0; const x1 = b % G, y1 = (b / G) | 0, n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2; for (let i = 1; i < n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t; const p = Math.floor(y) * G + Math.floor(x), q = Math.ceil(y) * G + Math.ceil(x); if (this.block[p] || this.block[q] || this.hug[p] || this.hug[q]) return false; } return true; }
}

const R = Math.random;
export class Brain {
  constructor(game, a, o = {}) {
    this.g = game; this.a = a; this.skill = o.skill ?? 0.5; this.home = o.home || null; this.guard = !!o.guard; this.path = null; this.pi = 0; this.queued = false; this.want = null; this.noPath = 0;
    this.next = R() * 0.3; this.tgt = null; this.see = 0; this.seen = null; this.aware = new Map(); this.react = 0; this.err = [0, 0]; this.errT = 0; this.burst = 0; this.pause = 0; this.leg = 0; this.sx = 0; this.sz = 0; this.mag = 0; this.goal = null; this.hold = 0; this.cover = null; this.stuck = 0; this.lx = a.x; this.lz = a.z; this.sideT = 0; this.side = 1; this.look = R() * 6; this.lookT = 0; this.nadeT = 8 + R() * 20; this.order = null; this.supp = 0; this.healT = 0; this.vYaw = 0;
  }
  reset() { this.pick = null; this.path = null; this.tgt = null; this.seen = null; this.aware.clear(); this.goal = null; this.hold = 0; this.cover = null; this.mag = statsFor(this.a.weapon, this.a.att).mag; this.stuck = 0; this.supp = 0; this.pause = 0.6; this.a.reloading = 0; this.at = R() < (this.a.team < 2 ? 0.4 : 0.22) ? 2 : 0; this.atT = 2; this.wind = 0; this.own = null; this.mount = null; this.vGoal = null; this.mountN = this.g.time + 1 + R() * 3; }
  hear(x, z, loud) { if (this.tgt) return; const d = Math.sqrt(dist2(x, z, this.a.x, this.a.z)); if (d < loud && (!this.seen || this.seen.t < this.g.time - 2)) this.seen = { x: x + (R() - 0.5) * d * 0.2, z: z + (R() - 0.5) * d * 0.2, y: 0, t: this.g.time, heard: true }; }
  hurt(by) { this.supp = Math.min(this.supp + 0.5, 1.5); if (by && this.g.match.foe(this.a, by) && !this.tgt) { this.seen = { x: by.x, z: by.z, y: by.y, t: this.g.time }; this.aware.set(by.id, 0.8); } }
  think() {
    const g = this.g, a = this.a, ey = a.y + EYE[a.stance]; let best = null, bs = 1e9; const range = g.sight(a.x, a.z), fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw), cand = [];
    for (const o of g.actors) { if (!o || !o.alive || !g.match.foe(a, o) || o.spawnGrace > 0) continue; if (o.veh >= 0 && g.fleet.list[o.veh].K.shut && !this.at && !(a.veh >= 0 && g.fleet.list[a.veh].K.guns.length)) continue; /* no use shooting a rifle at armour */ const d = Math.sqrt(dist2(o.x, o.z, a.x, a.z)); if (d < range) cand.push([d * (o === this.tgt ? 0.6 : 1), o, d]); } cand.sort((p, q) => p[0] - q[0]);
    for (let i = 0; i < cand.length && i < 4; i++) {
      const [, o, d] = cand[i], dx = (o.x - a.x) / (d || 1), dz = (o.z - a.z) / (d || 1), dot = dx * fx + dz * fz, was = this.aware.get(o.id) || 0; let vis = dot > 0.2 || d < 5 || a.veh >= 0 || o.veh >= 0 || (was > 0.7 && dot > -0.3); const ty = o.y + EYE[o.stance] - 0.12;
      const leaf = !(d < 3.2 || (d < 75 && g.time - o.shotAt < 1.3 && !statsFor(o.weapon, o.att).quiet)); /* brush hides you until you fire or they walk into it */ if (vis) vis = g.world.clear(a.x, ey, a.z, o.x, ty, o.z, leaf) || (o.stance < 2 && d < 90 && g.world.clear(a.x, ey, a.z, o.x, o.y + 0.7, o.z, leaf)); if (vis && g.fx.smokeBlocks(a.x, ey, a.z, o.x, ty, o.z)) vis = false;
      const spd = Math.hypot(o.vx, o.vz), rate = vis ? 0.17 * (0.55 + this.skill) * (28 / (d + 9)) * [1, 0.7, 0.38][o.stance] * (0.65 + Math.min(spd, 5) * 0.16) * (g.time - o.shotAt < 0.5 ? (statsFor(o.weapon, o.att).quiet ? 1.7 : 4) : 1) * (dot > 0.8 ? 1.7 : 1) * (this.seen ? 1.7 : 1) + 0.02 : -0.05, n = clamp(was + rate * 1.4, 0, 1); this.aware.set(o.id, n);
      if (vis && n >= 1 && cand[i][0] < bs) { bs = cand[i][0]; best = o; }
    }
    if (best) { if (best !== this.tgt) { this.react = (0.62 - this.skill * 0.34) * (0.8 + R() * 0.5); this.errT = 0; if (!this.tgt) g.shout(a, best); } this.tgt = best; this.seen = { x: best.x, z: best.z, y: best.y, t: g.time }; } else if (this.tgt) { this.tgt = null; }
    if (this.seen && g.time - this.seen.t > (this.guard ? 9 : 7)) this.seen = null;
    this.pickGoal();
  }
  pickGoal() {
    const g = this.g, a = this.a; if (a.veh >= 0) return; if (this.tgt && Math.sqrt(dist2(a.x, a.z, this.tgt.x, this.tgt.z)) < 110) { // Fight: find something to put between us.
      if ((a.hp < 45 || this.supp > 0.8) && !this.cover) this.takeCover(this.tgt); return; }
    if (g.fleet.wants(this)) return; if (a.team < 2 && this.scrounge()) return;
    if (this.seen && !this.order?.hold && (a.hp > 40 || !this.cover)) { if (this.guard && this.home && dist2(this.seen.x, this.seen.z, this.home.x, this.home.z) > 48 * 48) { this.go(this.home.x, this.home.z, 12); return; } if (g.time - this.seen.t > 1.2) this.go(this.seen.x, this.seen.z, 6); return; }
    const o = this.order; if (o) { if (o.k === 'follow' && o.a.alive) { const s = (a.id * 2.399) % 6.283, d2 = dist2(a.x, a.z, o.a.x, o.a.z); if (d2 > 81 || !this.goal) this.go(o.a.x + Math.cos(s) * 5, o.a.z + Math.sin(s) * 5, 3); return; } if (o.k === 'hold') { const s = a.id * 2.399; this.go(o.x + Math.cos(s) * 5, o.z + Math.sin(s) * 5, 2.5); return; } if (o.k === 'attack') { const s = g.match.sectors[o.s]; this.area(s.x, s.z, 24); return; } }
    if (this.guard) { this.area(this.home.x, this.home.z, this.home.r || 18); return; }
    const t = g.match.objectiveFor(a); if (t) this.area(t.x, t.z, t.r || 24);
  }
  /** Packs, cash and plates a few steps away. Nobody touches what a friend at the keyboard dropped, or what they are about to take. */
  scrounge() {
    const g = this.g, a = this.a; if (this.pick) { const l = this.pick; if (!l.item || g.time > this.pickT || this.noPath > 0) { if (l.item) (this.shun ||= new Map()).set(l, g.time + 60); this.pick = null; this.goal = null; return false; } if (dist2(a.x, a.z, l.x, l.z) < 2.9) { this.pick = null; this.goal = null; this.hold = 0; a.start('loot', 0.6); g.giveLoot(a, l, (it) => this.pocket(it)); return false; } this.go(l.x, l.z, 0.9); return true; }
    if (g.time < (this.pickN || 0)) return false; this.pickN = g.time + 2.5 + R() * 2; let best = null, bs = 225; for (const l of g.match.loot) { const it = l.item; if (!it || !(it.k === 'pack' || it.k === 'cash' || (it.k === 'plate' && a.armor < 40)) || it.f === a.team || Math.abs(l.y - a.y) > 1.6 || this.shun?.get(l) > g.time) continue; const q = dist2(l.x, l.z, a.x, a.z); if (q < bs) { bs = q; best = l; } }
    if (!best) return false; for (const o of g.actors) if (o && o.human && o.alive && (typeof g.ally==="function"&&g.ally(o, a)) && dist2(o.x, o.z, best.x, best.z) < 196) return false; this.pick = best; this.pickT = g.time + 9; return this.scrounge();
  }
  pocket(it) { const a = this.a; if (it.k === 'pack') for (const q of it.items || []) this.pocket(q); else if (it.k === 'plate') a.armor = Math.min(60, a.armor + 30); else if (it.k === 'med' && a.hp < 75) this.g.heal(a); return null; }
  /** Occupy an area: travel there, then move between covered positions. */
  area(x, z, r) {
    const a = this.a, g = this.g, d = Math.sqrt(dist2(a.x, a.z, x, z)); if (this.gx !== x || this.gz !== z) { this.gx = x; this.gz = z; this.goal = null; this.hold = 0; } if (d > r + 14) { if (!this.goal || dist2(this.goal.x, this.goal.z, x, z) > r * r) { const s = R() * 6.28; this.go(x + Math.cos(s) * r * 0.6, z + Math.sin(s) * r * 0.6, 5); } return; }
    if (this.hold > g.time) return; this.hold = g.time + 7 + R() * 11; const cs = g.world.cover; let best = null, bs = 1e9; for (let i = 0; i < 26; i++) { const c = cs[(R() * cs.length) | 0]; const q = dist2(c.x, c.z, x, z); if (q > r * r || (c.by >= 0 && c.by !== a.id) || !c.col.on) continue; const s = Math.sqrt(q) * 0.4 + R() * 14; if (s < bs) { bs = s; best = c; } }
    if (best) { if (this.cover) this.cover.by = -1; this.cover = best; best.by = a.id; this.go(best.x, best.z, 1.2); } else { const s = R() * 6.28, q = R() * r; this.go(x + Math.cos(s) * q, z + Math.sin(s) * q, 2); }
  }
  /** Money well spent: a sandbag wall toward the enemy, where this one means to stay a while. */
  dig(dt) {
    this.digT = (this.digT ?? 5 + R() * 14) - dt; if (this.digT > 0) return; this.digT = 45 + R() * 50; const g = this.g, a = this.a, W = g.world, s = g.match.sectors.find((q) => dist2(q.x, q.z, a.x, a.z) < 900); if (!s || a.cash < 220 || W.works.reduce((n, w) => n + (w.up && w.k === 'bags' ? 1 : 0), 0) >= 8) return;
    const out = Math.atan2(a.x - s.x, a.z - s.z); for (const q of [0, 0.6, -0.6]) { const yaw = out + q + Math.PI, x = a.x - Math.sin(yaw) * 1.7, z = a.z - Math.cos(yaw) * 1.7; if (g.build(a, 'bags', Math.round(x * 100) / 100, Math.round(z * 100) / 100, yaw)) { a.cash -= 120; this.look = yaw; a.start('build', 2.2); this.hold = Math.max(this.hold, g.time + 2.2); return; } }
  }
  takeCover(t) { const a = this.a, W = this.g.world; let best = null, bs = 1e9; for (const c of W.coverNear(a.x, a.z, 20)) { const q = dist2(c.x, c.z, a.x, a.z); if (q > 400 || (c.by >= 0 && c.by !== a.id) || !c.col.on) continue; const dx = t.x - c.x, dz = t.z - c.z, l = Math.hypot(dx, dz) || 1, dot = (dx * c.nx + dz * c.nz) / l; if (dot < 0.55) continue; const s = Math.sqrt(q) - dot * 4; if (s < bs || (s === bs && best && c.i < best.i)) { bs = s; best = c; } } if (best) { if (this.cover) this.cover.by = -1; this.cover = best; best.by = a.id; this.coverT = this.g.time + 3 + R() * 3; this.go(best.x, best.z, 0.9); } }
  wedged() {
    const g = this.g, a = this.a, N = g.nav, on = this.path && this.pi < this.path.length; if (this.pick) (this.shun ||= new Map()).set(this.pick, g.time + 60); if (this.mount) { if (this.mount.claim === a.id) this.mount.claim = -1; this.mount.noBot = g.time + 45; this.mountN = g.time + 25; }
    this.pick = this.mount = this.goal = this.path = null; this.hold = 0; if (this.cover) { this.cover.by = -1; this.cover = null; } const m = on || !N.free(a.x, a.z) ? N.nearest(a.x, a.z, 14) : -1; if (m < 0) return; const [x, z] = N.mid(m);
    for (const o of g.actors) if (o && o.human && o.alive && dist2(o.x, o.z, a.x, a.z) < 8100 && g.world.clear(o.x, o.y + 1.5, o.z, a.x, a.y + 1.2, a.z)) return; a.x = a.rx = x; a.z = a.rz = z; a.y = a.ry = a.fallFrom = g.world.ground(x, z, 0.34, g.terrain.height(x, z) + 0.3, 0.3); a.vx = a.vy = a.vz = 0;
  }
  go(x, z, near) { if (this.goal && dist2(this.goal.x, this.goal.z, x, z) < 9 && this.path) { this.goal.near = near; return; } this.goal = { x, z, near }; this.path = null; this.g.nav.request(this, x, z); }
  update(dt) {
    const g = this.g, a = this.a; if (!a.alive) return; if (a.downT > 0 && a.veh < 0) { a.stance = 2; a.sprint = false; this.burst = 0; moveActor(g.world, a, 0, 0, dt); return; } if (this.own && !(this.tgt && this.tgt.veh >= 0)) this.stow(); const riding = a.veh >= 0; if (riding && g.fleet.bot(this, dt)) return; const w = statsFor(a.weapon, a.att); this.next -= dt; if (this.next <= 0) { this.next = this.tgt ? 0.14 : 0.24 + R() * 0.08; this.think(); } this.supp = Math.max(0, this.supp - dt * 0.5);
    const T = this.tgt; let wx = 0, wz = 0, sp = 0, faceX = 0, faceZ = 0, st = 0;
    // Steering
    if (this.path && this.pi < this.path.length) { const p = this.path[this.pi], dx = p[0] - a.x, dz = p[1] - a.z, d = Math.hypot(dx, dz); if (d < (this.pi === this.path.length - 1 ? 0.7 : p[2] || 1.5)) this.pi++; else { wx = dx / d; wz = dz / d; } }
    const gd = this.goal ? Math.sqrt(dist2(a.x, a.z, this.goal.x, this.goal.z)) : 0, arrived = !this.goal || gd < this.goal.near || (this.path && this.pi >= this.path.length); if (arrived) wx = wz = 0;
    if (T) {
      const dx = T.x - a.x, dz = T.z - a.z, d = Math.hypot(dx, dz) || 1, busy = this.cover && !arrived && this.coverT > g.time; st = (d > 38 || (this.cover && arrived)) && this.supp < 1.2 && (a.id + ((g.time / 5) | 0)) % 3 ? 1 : 0;
      if (!busy) { this.leg -= dt; if (this.leg <= 0) { this.leg = 0.7 + R() * 1.1; const s = R() < 0.5 ? -1 : 1, k = d > w.fall * 0.7 ? 0.6 : d < 9 ? -0.5 : 0, still = R() < (d > 45 ? 0.7 : 0.25); this.sx = still ? 0 : -dz / d * s + dx / d * k; this.sz = still ? 0 : dx / d * s + dz / d * k; } wx = this.sx; wz = this.sz; sp = st ? 1.5 : 2.6; } else sp = 4.4; faceX = dx; faceZ = dz;
    } else { const far = gd > 26 && !this.seen; sp = this.guard && !this.seen ? 1.7 : far ? 4.7 : 3.1; if (wx || wz) { faceX = wx; faceZ = wz; if (this.seen && !far) { faceX = this.seen.x - a.x; faceZ = this.seen.z - a.z; } } else { st = this.cover && !this.guard ? 1 : 0; if (this.seen) { faceX = this.seen.x - a.x; faceZ = this.seen.z - a.z; } else { this.lookT -= dt; if (this.lookT <= 0) { this.lookT = 1.6 + R() * 3; this.look = this.cover ? Math.atan2(-this.cover.nx, -this.cover.nz) + (R() - 0.5) * 1.6 : a.yaw + (R() - 0.5) * 2.2; } faceX = -Math.sin(this.look); faceZ = -Math.cos(this.look); } } }
    if (a.reloading > 0) { a.reloading -= dt; if (a.reloading <= 0) this.mag = w.mag; sp = Math.min(sp, 2.6); }
    sp *= 1 - (a.legHurt || 0) * 0.42; if (a.legHurt > 0.3) a.sprint = false; else a.sprint = !T && sp > 4 && a.reloading <= 0;
    // Keep off each other.
    const A = g.actors; for (let i = 0; i < A.length; i++) { const o = A[i]; if (!o) continue; const dx = a.x - o.x; if (dx > 1.5 || dx < -1.5) continue; const dz = a.z - o.z, q = dx * dx + dz * dz; if (q < 2.2 && q > 1e-4 && o !== a && o.alive) { const k = (1.5 - Math.sqrt(q)) * 0.7 / Math.sqrt(q); wx += dx * k; wz += dz * k; if (!sp) sp = 1.4; } }
    // Unstick, smallest step first.
    this.stuck += dt; if (this.stuck > 1) { const mv = Math.sqrt(dist2(a.x, a.z, this.lx, this.lz)); if ((wx || wz) && !T && mv < sp * 0.22) { this.fails = (this.fails || 0) + 1; this.sideT = 0.55; this.side = R() < 0.5 ? -1 : 1; if (a.grounded) { a.vy = 4.6; a.grounded = false; a.fallFrom = a.y; } if (this.fails > 2 && this.goal) { const q = this.goal; this.goal = null; this.go(q.x, q.z, q.near); if (this.fails > 5) { this.goal = null; this.hold = 0; this.fails = 0; } } } else this.fails = 0; this.stuck = 0; this.lx = a.x; this.lz = a.z; }
    if (T || !this.goal || gd < this.goal.near + 1.5 || dist2(a.x, a.z, this.wx ?? 1e4, this.wz) > 6) { this.wx = a.x; this.wz = a.z; this.wt = 0; } else if ((this.wt += dt) > 8) { this.wt = 0; this.wedged(); }
    if (this.sideT > 0) { this.sideT -= dt; const t = wx; wx = wx * 0.4 - wz * this.side; wz = wz * 0.4 + t * this.side; }
    const l = Math.hypot(wx, wz); if (l > 1) { wx /= l; wz /= l; } if (riding) { a.stance = 0; a.sprint = false; } else { a.stance = st; if (st) sp = Math.min(sp, 1.7); } if (!riding) moveActor(g.world, a, wx * sp, wz * sp, dt);
    if (this.noPath > 0) { this.noPath -= dt; if (this.noPath <= 0) this.goal = null; }
    // Aim: turn like a wrist, with an error that shrinks while tracking.
    let ty = Math.atan2(-faceX, -faceZ), tp = 0; if (T) {
      const d = Math.hypot(faceX, faceZ) || 1, lead = timeTo(w, d) * 0.85, wd = g.weather.wind, off = wd.ms * driftAt(w, d) * (0.35 + this.skill * 0.55), ax = T.x + T.vx * lead - wd.x * off - a.x, az = T.z + T.vz * lead - wd.z * off - a.z; this.errT += dt; const base = (T.team === 2 || a.team === 2 ? 1.25 : 1) * (2.9 - this.skill * 1.7), e = base * (0.28 + 0.9 * Math.exp(-this.errT * (0.7 + this.skill))) * (1 + this.supp * 0.7 + Math.hypot(T.vx, T.vz) * 0.08 + wd.ms * Math.min(d, 300) * 0.00022) * (1 + (a.armHurt || 0) * 1.5) * 0.01745;
      this.err[0] = damp(this.err[0], Math.sin(g.time * 1.7 + a.id * 3) * e, 5, dt); this.err[1] = damp(this.err[1], Math.sin(g.time * 2.3 + a.id * 5) * e * 0.6, 5, dt); ty = Math.atan2(-ax, -az) + this.err[0]; const aimY = T.y + [1.18, 0.82, 0.25][T.stance]; tp = Math.atan2(aimY + dropAt(w, d) - (a.y + EYE[a.stance] - 0.03), d) + this.err[1];
    } else if (this.seen) tp = 0;
    const dy = wrapPi(ty - a.yaw), max = (T ? 5.2 + this.skill * 3 : 4) * dt; a.yaw += clamp(dy * (1 - Math.exp(-(T ? 9 : 6) * dt)), -max, max); a.pitch = damp(a.pitch, clamp(tp, -1.2, 1.2), 9, dt);
    if (T) { if (!this.tube(dt, T, Math.abs(dy))) this.shoot(dt, w, Math.abs(dy), T); } else if (this.mag < w.mag * 0.45 && a.reloading <= 0 && !this.seen) a.reloading = w.rel;
    // Patch up when it has gone quiet.
    if ((a.hp < 65 || a.bleed > 0) && !T && g.time - a.lastHurt > 2.5 && !a.reloading) { if (!this.healT) a.start('heal', 2.6); this.healT += dt; if (this.healT > 2.6) { this.healT = 0; g.heal(a); } } else { if (this.healT && a.did === 2) a.start(null, 0); this.healT = 0; }
    if (a.team < 2 && !T && !this.seen && arrived && a.grounded && this.hold > g.time + 3) this.dig(dt);
    this.nadeT -= dt; if (this.nadeT <= 0 && !T && this.seen && !this.seen.heard) { const d = Math.sqrt(dist2(a.x, a.z, this.seen.x, this.seen.z)); if (d > 13 && d < 38 && !g.friendNear(this.seen.x, this.seen.z, a.team, 12)) { this.nadeT = 28 + R() * 30; const v = Math.sqrt(9.8 * d) * 1.02, dx = (this.seen.x - a.x) / d, dz = (this.seen.z - a.z) / d; a.start('throw', 0.8, 'frag'); g.later(0.36, () => { if (a.alive && a.veh < 0) g.launch(a, 'frag', a.x + dx * 0.5, a.y + 1.5, a.z + dz * 0.5, dx * v * 0.707, v * 0.707, dz * v * 0.707); }); } else this.nadeT = 3; }
  }
  /** Shoulder a launcher at a vehicle: a second and a half to bring it up, then one rocket. */
  tube(dt, T, off) {
    const g = this.g, a = this.a; this.atT -= dt; const tv = T.veh >= 0 ? g.fleet.list[T.veh] : null; if (!tv) return false; const d = Math.sqrt(dist2(a.x, a.z, T.x, T.z)), can = this.at > 0 && this.atT <= 0 && a.veh < 0 && d > 13 && d < 180 && a.reloading <= 0; if (!can) { if (this.own) this.stow(); return !!tv.K.shut; }
    if (!this.own) { this.own = [a.weapon, a.att]; a.weapon = W_IDX.rl7; a.att = 0; this.wind = 0; } this.wind += dt; if (this.wind < 1.7 - this.skill * 0.5 || off > 0.05 + 1 / d) return true; if (g.friendInLine(a, d)) return true;
    const ey = a.y + EYE[a.stance], t = d / 120, e = (2.6 - this.skill * 1.6) * (tv.on ? 1 : 2.1) * 0.01745, x = T.x + tv.vx * t - a.x, z = T.z + tv.vz * t - a.z, y = tv.y + 1 + tv.vy * t - ey + 0.6 * t * t, l = Math.hypot(x, y, z), n = (R() - 0.5) * e * 2, m = (R() - 0.5) * e * 1.4; g.fire(a, W_IDX.rl7, a.x, ey, a.z, x / l - z / l * n, y / l + m, z / l + x / l * n, 0.2); this.at--; this.atT = 7 + R() * 6; this.stow(); return true;
  }
  stow() { if (!this.own) return; this.a.weapon = this.own[0]; this.a.att = this.own[1]; this.own = null; this.wind = 0; }
  shoot(dt, w, off, T) {
    const a = this.a, g = this.g; this.react -= dt; this.pause -= dt; if (a.reloading > 0 || this.react > 0) return; if (this.mag <= 0) { a.reloading = w.relE; g.sfxReload(a); return; }
    const d = Math.sqrt(dist2(a.x, a.z, T.x, T.z)); if (this.pause > 0 || off > 0.09 + 0.5 / d || d > w.fall * 1.9 + 20) return; if (g.friendInLine(a, d)) { this.pause = 0.25; if (this.leg > 0.2) this.leg = 0.2; return; }
    this.cd = (this.cd || 0) - dt; if (this.cd > 0) return; this.cd = 60 / w.rpm * (w.auto ? 1 : w.bolt ? 1.15 : 1.7); this.mag--; const ey = a.y + EYE[a.stance], cp = Math.cos(a.pitch); g.fire(a, a.weapon, a.x, ey - 0.03, a.z, -Math.sin(a.yaw) * cp, Math.sin(a.pitch), -Math.cos(a.yaw) * cp, (w.ads + 0.35 + w.hip * 0.12) * (1 + this.supp * 0.4)); this.err[1] += Math.min(w.kick, 3) * 0.0034; this.err[0] += (R() - 0.5) * w.side * 0.008;
    if (++this.burst >= (w.auto ? (d < 15 ? 9 : d < 45 ? 5 : 3) + ((R() * 3) | 0) : 1)) { this.burst = 0; this.pause = w.auto ? 0.2 + R() * 0.35 + d * 0.004 : 0.1 + R() * 0.3; }
  }
}
export { smooth };
