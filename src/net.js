// Client side of the relay. The host page runs bots, score and damage; everyone runs their own body.
import { ALL, HOST, K, VERSION, validCode } from './protocol.js';
import { wrapPi, lerp } from './core.js';
import { WEAPONS } from './weapons.js';

const enc = new TextEncoder(), dec = new TextDecoder(), PS = 60; // position scale for bots: 1/60 m
export class Net {
  constructor(game, url) { this.g = game; this.url = url; this.ws = null; this.seat = -1; this.host = -1; this.code = null; this.open = false; this.tP = 0; this.tS = 0; this.tM = 0; this.brk = 0; this.buf = new ArrayBuffer(720); this.dv = new DataView(this.buf); this.bytes = 0; this.retry = 0; this.token = null; }
  get isHost() { return this.open && this.seat === this.host; }
  /** Resolves once seated; rejects with a message a player can read. */
  connect(code, name, make, pub) {
    if (!this.url) return Promise.reject(new Error('Online play is not set up on this build yet. Solo works.')); if (code && !validCode(code)) return Promise.reject(new Error('That code does not look right. Codes are six letters and digits.')); this.name = name;
    return new Promise((ok, no) => {
      let done = false; const fail = (m) => { if (!done) { done = true; this.close(); no(new Error(m)); } }; let ws; try { ws = new WebSocket(`${this.url}/room/${code || 'NEW'}?v=${VERSION}&make=${make ? 1 : 0}&pub=${pub ? 1 : 0}`); } catch { fail('Could not reach the game server. Solo still works.'); return; } this.ws = ws; ws.binaryType = 'arraybuffer'; const to = setTimeout(() => fail('The game server did not answer. Solo still works.'), 7000);
      const beat = setInterval(() => { if (ws.readyState === 1) ws.send('ping'); }, 20000); ws.onmessage = (e) => { if (e.data === 'pong') return; if (typeof e.data === 'string') { const m = JSON.parse(e.data); if (m.t === 'welcome') { clearTimeout(to); done = true; this.seat = m.seat; this.host = m.host; this.code = m.code; this.open = true; ok(m); } else if (m.t === 'no') fail(m.why); else this.control(m); } else this.data(e.data); };
      ws.onerror = () => fail('Could not reach the game server. Solo still works.'); ws.onclose = () => { clearTimeout(to); clearInterval(beat); const was = this.open; this.open = false; fail('The connection closed.'); if (was && !this.bye) this.g.onNetLost(); };
    });
  }
  close() { this.bye = true; this.open = false; try { this.ws?.close(1000); } catch { /* already closed */ } }
  control(m) { const g = this.g; if (m.t === 'join') { if (this.isHost) g.onJoin(m.seat); } else if (m.t === 'leave') { if (this.isHost) g.onLeave(m.seat); } else if (m.t === 'host') { const was = this.host; this.host = m.seat; g.onHost(was); } }
  json(dest, o) { if (!this.open) return; const b = enc.encode(JSON.stringify(o)), u = new Uint8Array(b.length + 2); u[0] = dest; u[1] = K.JSON; u.set(b, 2); this.ws.send(u); this.bytes += u.length; }
  all(o) { this.json(ALL, o); }
  toHost(o) { this.json(HOST, o); }
  away() { if (this.isHost) try { this.ws.send(JSON.stringify({ t: 'away' })); } catch { /* closing */ } }
  fire(id, w, ox, oy, oz, dx, dy, dz, spread, seed) { if (!this.open) return; const d = this.dv; d.setUint8(0, ALL); d.setUint8(1, K.FIRE); d.setUint8(2, id); d.setUint8(3, w); d.setFloat32(4, ox); d.setFloat32(8, oy); d.setFloat32(12, oz); d.setInt16(16, dx * 32000); d.setInt16(18, dy * 32000); d.setInt16(20, dz * 32000); d.setUint8(22, Math.min(spread * 20, 255)); d.setUint32(23, seed); this.ws.send(new Uint8Array(this.buf, 0, 27)); }
  flags(a) { return a.stance | (a.sprint ? 4 : 0) | (a.reloading > 0 ? 8 : 0) | (a.alive ? 16 : 0) | (a.did << 5); }
  /** Hulls this machine is moving: 13 bytes each. */
  vehicles(list) { if (!this.open || !list.length || this.ws.bufferedAmount > 60000) return; const d = this.dv; let o = 3; d.setUint8(0, ALL); d.setUint8(1, K.VEH); d.setUint8(2, list.length); for (const v of list) { d.setUint8(o, v.id); d.setInt16(o + 1, v.x * PS); d.setInt16(o + 3, v.y * PS); d.setInt16(o + 5, v.z * PS); d.setInt16(o + 7, wrapPi(v.yaw) * 10000); d.setInt16(o + 9, v.pitch * 10000); d.setInt16(o + 11, v.roll * 10000); o += 13; } this.ws.send(new Uint8Array(this.buf, 0, o)); }
  update(dt) {
    if (!this.open) return; const g = this.g, me = g.me, d = this.dv; this.tP -= dt; if (this.tP <= 0 && me && me.alive && this.ws.bufferedAmount < 60000) { this.tP = 1 / 20; d.setUint8(0, ALL); d.setUint8(1, K.POSE); d.setUint8(2, me.id); d.setUint8(3, this.flags(me)); d.setUint8(4, me.weapon); d.setFloat32(5, me.x); d.setFloat32(9, me.y); d.setFloat32(13, me.z); d.setInt16(17, me.yaw * 10000); d.setInt16(19, me.pitch * 10000); this.ws.send(new Uint8Array(this.buf, 0, 21)); }
    if (this.isHost) {
      this.tS -= dt; if (this.tS <= 0 && this.ws.bufferedAmount < 60000) { this.tS = 1 / 14; let o = 3, n = 0; d.setUint8(0, ALL); d.setUint8(1, K.SNAP); for (const a of g.actors) { if (!a || a.human) continue; d.setUint8(o, a.id); d.setUint8(o + 1, this.flags(a)); d.setUint8(o + 2, a.weapon); d.setInt16(o + 3, a.x * PS); d.setInt16(o + 5, a.y * PS); d.setInt16(o + 7, a.z * PS); d.setInt8(o + 9, a.yaw / Math.PI * 127); d.setInt8(o + 10, a.pitch * 60); o += 11; n++; } d.setUint8(2, n); this.ws.send(new Uint8Array(this.buf, 0, o)); }
      this.tM -= dt; if (this.tM <= 0) { this.tM = 0.5; this.all({ e: 'st', d: g.match.pack(), v: g.fleet.pack(), a: g.purse() }); } const L = g.world.brokenLog; if (L.length > this.brk) { this.all({ e: 'brk', b: L.slice(this.brk, this.brk + 400) }); this.brk = Math.min(L.length, this.brk + 400); }
    }
  }
  data(ab) {
    const d = new DataView(ab), src = d.getUint8(0), k = d.getUint8(1), g = this.g, now = performance.now() * 0.001;
    if (k !== K.JSON && (g.loading || g.swapping)) return;
    if (k === K.POSE) { const a = g.actors[d.getUint8(2)]; if (!a || a.local || a.seat !== src || (this.isHost && (!a.alive || !g.stride(a, now, d.getFloat32(5), d.getFloat32(9), d.getFloat32(13))))) return; if (this.isHost) { if (d.getUint8(3) & 8) a.rlOn = true; else if (a.rlOn) g.refill(a, a.weapon); } this.put(a, now, d.getFloat32(5), d.getFloat32(9), d.getFloat32(13), d.getInt16(17) / 10000, d.getInt16(19) / 10000, d.getUint8(3), d.getUint8(4)); }
    else if (k === K.SNAP) { if (src !== this.host || this.isHost) return; const n = d.getUint8(2); for (let i = 0, o = 3; i < n; i++, o += 11) { const a = g.actors[d.getUint8(o)]; if (a && !a.human) this.put(a, now, d.getInt16(o + 3) / PS, d.getInt16(o + 5) / PS, d.getInt16(o + 7) / PS, d.getInt8(o + 9) / 127 * Math.PI, d.getInt8(o + 10) / 60, d.getUint8(o + 1), d.getUint8(o + 2)); } }
    else if (k === K.FIRE) { const a = g.actors[d.getUint8(2)]; if (!a || a.local || (a.human ? a.seat !== src : src !== this.host)) return; g.remoteFire(a, d.getUint8(3), d.getFloat32(4), d.getFloat32(8), d.getFloat32(12), d.getInt16(16) / 32000, d.getInt16(18) / 32000, d.getInt16(20) / 32000, d.getUint8(22) / 20, d.getUint32(23)); }
    else if (k === K.VEH) { const n = Math.min(d.getUint8(2), 19); for (let i = 0, o = 3; i < n; i++, o += 13) g.fleet.sample(d.getUint8(o), src, src === this.host, d.getInt16(o + 1) / PS, d.getInt16(o + 3) / PS, d.getInt16(o + 5) / PS, d.getInt16(o + 7) / 10000, d.getInt16(o + 9) / 10000, d.getInt16(o + 11) / 10000); }
    else if (k === K.JSON) { let o; try { o = JSON.parse(dec.decode(new Uint8Array(ab, 2))); } catch { return; } g.onEvent(o, src, src === this.host); }
  }
  /** Buffer of the last few poses; bodies are drawn a fixed 110 ms behind so gaps never show as jumps. */
  put(a, t, x, y, z, yaw, pitch, fl, w) { if (!a.net) a.net = { q: Array.from({ length: 6 }, () => new Float64Array(6)), n: 0 }; const N = a.net, s = N.q[N.n % 6]; s[0] = t; s[1] = x; s[2] = y; s[3] = z; s[4] = yaw; s[5] = pitch; N.n++; a.x = x; a.y = y; a.z = z; a.yaw = yaw; a.pitch = pitch; a.stance = fl & 3; a.sprint = !!(fl & 4); a.reloading = fl & 8 ? 1 : 0; if (a.did !== fl >> 5) { a.did = fl >> 5; a.didT = a.did ? 4 : 0; } if (WEAPONS[w] && a.weapon !== w) { a.weapon = w; if (!a.human) a.att = 0; } }
  static place(a, t) {
    const N = a.net; if (!N || !N.n) return; t -= 0.11; const c = Math.min(N.n, 6); let hi = null, lo = null; for (let i = 0; i < c; i++) { const s = N.q[(N.n - 1 - i) % 6]; if (s[0] <= t) { lo = s; break; } hi = s; } if (!lo) lo = hi; const px = a.rx, pz = a.rz;
    if (hi && lo !== hi) { const k = (t - lo[0]) / Math.max(hi[0] - lo[0], 1e-3); a.rx = lerp(lo[1], hi[1], k); a.ry = lerp(lo[2], hi[2], k); a.rz = lerp(lo[3], hi[3], k); a.yaw = lo[4] + wrapPi(hi[4] - lo[4]) * k; a.vx = (hi[1] - lo[1]) / Math.max(hi[0] - lo[0], 1e-3); a.vz = (hi[3] - lo[3]) / Math.max(hi[0] - lo[0], 1e-3); } else { const e = Math.min(Math.max(t - lo[0], 0), 0.15); a.rx = lo[1] + a.vx * e; a.ry = lo[2]; a.rz = lo[3] + a.vz * e; if (t - lo[0] > 0.3) a.vx = a.vz = 0; } void px; void pz;
  }
}
