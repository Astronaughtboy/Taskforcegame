// Every sound is synthesised at load into short buffers, then mixed through one limited chain.
// Shots carry distance: a crack up close, a low report far off, arriving late at the speed of sound.
import { clamp } from './core.js';
import { SR, synth } from './synth.js';

export class Audio {
  constructor(settings) { this.s = settings; this.b = {}; this.ctx = null; this.v = 0; this.last = {}; this.lx = this.ly = this.lz = 0; this.paused = false; this.host = false; this.make(); }
  /** The sounds are made on another thread while the world is built. Where a page may not have one, they are made here between frames. */
  make() {
    const got = (o) => { if (this.raw || this.ctx) return; Object.assign(this, o); if (this.cx) this.wire(); }, here = async () => { if (here.on) return; here.on = true; const o = {}; for (const _ of synth(o)) await new Promise((r) => setTimeout(r, 30)); got(o); };
    try { const w = new Worker(new URL('./synth.worker.js', import.meta.url), { type: 'module' }); const slow = setTimeout(() => { w.terminate(); here(); }, 9000); w.onmessage = (e) => { clearTimeout(slow); got(e.data); w.terminate(); }; w.onerror = (e) => { e.preventDefault?.(); w.terminate(); here(); }; } catch { here(); }
  }
  /** Called from the first press. */
  start() {
    if (this.ctx) { this.ctx.resume?.(); return; } if (!this.cx) { try { this.cx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); } catch { return; } } this.cx.resume?.(); if (this.raw) this.wire();
  }
  /** Joins the finished sounds to the speakers. Waits for whichever comes second, the first press or the last sound. */
  wire() {
    const c = this.ctx = this.cx, mk = (d) => { const b = c.createBuffer(1, d.length, SR); b.copyToChannel(d, 0); return b; }; for (const k in this.raw) this.b[k] = this.raw[k].map(mk); this.raw = null;
    this.master = c.createGain(); const lim = c.createDynamicsCompressor(); lim.threshold.value = -7; lim.ratio.value = 14; lim.attack.value = 0.002; lim.release.value = 0.12; lim.knee.value = 4; this.master.connect(lim); lim.connect(c.destination); const bus = (g) => { const n = c.createGain(); n.gain.value = g; n.connect(this.master); return n; }; this.guns = bus(1); this.sfx = bus(0.85); this.amb = bus(0.5); this.ui = bus(0.7); this.mus = bus(0);
    const gl = c.createDynamicsCompressor(); gl.threshold.value = -12; gl.ratio.value = 5; gl.attack.value = 0.003; gl.release.value = 0.09; gl.connect(this.guns); this.gunIn = gl; const loop = (d, to) => { const s = c.createBufferSource(); s.buffer = mk(d); s.loop = true; s.connect(to); s.start(); }; this.windG = c.createGain(); this.windG.connect(this.amb); loop(this.wind, this.windG); this.rainG = c.createGain(); this.rainG.gain.value = 0; this.rainF = c.createBiquadFilter(); this.rainF.type = 'lowpass'; this.rainF.frequency.value = 8000; this.rainF.connect(this.rainG); this.rainG.connect(this.amb); loop(this.rain, this.rainF); this.rain = null; loop(this.pad, this.mus); this.wind = this.pad = null; this.eng = {}; for (const k in this.motors) { const b = mk(this.motors[k]); this.eng[k] = [0, 1, 2].slice(0, k === 'car' ? 3 : 2).map(() => { const s = c.createBufferSource(), f = c.createBiquadFilter(), p = c.createStereoPanner(), g = c.createGain(); s.buffer = b; s.loop = true; f.type = 'lowpass'; f.frequency.value = 900; g.gain.value = 0; s.connect(f); f.connect(p); p.connect(g); g.connect(this.sfx); s.start(0, Math.random()); return { s, f, p, g, on: false }; }); } this.motors = null; this.apply(); c.resume?.(); this.music(this.mOn);
  }
  apply() { if (!this.ctx) return; const t = this.ctx.currentTime; this.master.gain.setTargetAtTime(this.host || this.paused ? 0 : this.s.volume * this.s.volume, t, 0.05); }
  /** Under a roof the hiss goes and the drumming stays. */
  weather(rain, wind, roofed) { const n = this.ctx?.currentTime; if (!n || !this.rainG || n - (this.wxT || 0) < 0.15) return; this.wxT = n; this.rainG.gain.setTargetAtTime(rain * (roofed ? 0.75 : 0.95), n, 0.3); this.rainF.frequency.setTargetAtTime(roofed ? 850 : 7500, n, 0.12); this.windG.gain.setTargetAtTime(clamp(wind * (roofed ? 0.45 : 0.8), 0.15, 1.7), n, 0.6); }
  /** The nearest few running engines, retuned twenty times a second. */
  engines(list, mine = -1) {
    const n = this.ctx?.currentTime; if (!n || !this.eng) return; if (!list) { if (this.engOff) return; this.engOff = true; for (const k in this.eng) for (const q of this.eng[k]) { q.g.gain.setTargetAtTime(0, n, 0.06); q.on = false; } return; } if (n - (this.enT || 0) < 0.05) return; this.enT = n; this.engOff = false;
    for (const k in this.eng) { const near = []; for (const v of list) { if ((v.K.air ? 'heli' : v.K.track ? 'tank' : 'car') !== k || v.eng < 0.03) continue; const d = this.spat(v.x, v.y + 1, v.z), max = v.K.air ? 480 : v.K.track ? 210 : 130; if (d < max) near.push([d, this.p, v, max]); } near.sort((a, b) => a[0] - b[0]);
      this.eng[k].forEach((q, i) => { const e = near[i]; if (!e) { if (q.on) { q.on = false; q.g.gain.setTargetAtTime(0, n, 0.12); } return; } q.on = true; const [d, p, v, max] = e, me = v.id === mine, ref = v.K.air ? 26 : v.K.track ? 13 : 8, sp = Math.hypot(v.vx, v.vz), load = Math.min(1, Math.abs(v.in.thr) * 0.5 + sp / v.K.v * 0.6), gear = v.K.air ? 0 : v.K.track ? sp / v.K.v * 0.75 : (sp < 7 ? sp / 7 * 0.75 : sp < 14 ? 0.3 + (sp - 7) / 7 * 0.5 : 0.42 + (sp - 14) / 12 * 0.55), rate = v.K.air ? 0.35 + v.eng * 0.65 + v.pitch * -0.06 : 0.72 + gear * 0.95 + Math.abs(v.in.thr) * 0.08;
        q.g.gain.setTargetAtTime((me ? (v.K.air ? 0.42 : 0.4) : 0.8 * ref / (ref + d) * (1 - d / max)) * v.eng * (v.K.air ? 1 : 0.55 + load * 0.45), n, 0.07); q.s.playbackRate.setTargetAtTime(rate, n, 0.09); q.p.pan.setTargetAtTime(me ? 0 : p, n, 0.05); q.f.frequency.setTargetAtTime(me ? 1500 + load * 900 : 6500 / (1 + d * 0.045), n, 0.08); }); }
  }
  thunder(far) { this.play(far < 900 ? 'thunder' : 'thunderfar', clamp(1.15 - far / 3200, 0.3, 1), this.sfx, { top: 1, delay: far / 343, lp: clamp(5200 - far * 2.6, 500, 5000), pan: Math.random() * 0.8 - 0.4 }); }
  music(on) { this.mOn = on; if (this.ctx) this.mus.gain.setTargetAtTime(on ? 0.32 * this.s.music : 0, this.ctx.currentTime, 0.8); }
  pick(k) { const a = this.b[k]; if (!a) return null; const i = a.length > 1 ? ((this.last[k] ?? 0) + 1 + ((Math.random() * (a.length - 1)) | 0)) % a.length : 0; this.last[k] = i; return a[i]; }
  play(k, gain, bus, o = {}) {
    if (!this.ctx || !gain || this.ctx.state !== 'running') return; if (this.v > 30 && !o.top) return; const b = this.pick(k); if (!b) return; const c = this.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = (o.rate || 1) * (0.965 + Math.random() * 0.07); g.gain.value = gain; let n = s; if (o.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; n.connect(f); n = f; } if (o.pan !== undefined) { const p = c.createStereoPanner(); p.pan.value = clamp(o.pan, -0.9, 0.9); n.connect(p); n = p; } n.connect(g); g.connect(bus); s.start(c.currentTime + (o.delay || 0)); this.v++; s.onended = () => { this.v--; g.disconnect(); };
  }
  listener(x, y, z, yaw) { this.lx = x; this.ly = y; this.lz = z; this.cy = Math.cos(yaw); this.sy = Math.sin(yaw); }
  spat(x, y, z) { const dx = x - this.lx, dy = y - this.ly, dz = z - this.lz, d = Math.hypot(dx, dy, dz); this.d = d; this.p = d < 0.5 ? 0 : (dx * this.cy - dz * this.sy) / d * 0.85; return d; }
  at(k, x, y, z, gain, ref = 6, max = 90, rate = 1) { const d = this.spat(x, y, z); if (d > max) return; const g = gain * ref / (ref + d) * (1 - d / max); this.play(k, g, this.sfx, { pan: this.p, delay: d / 343, lp: d > 18 ? 9000 / (1 + d * 0.05) : 0, rate }); }
  shot(a, snd, x, y, z, quiet) { if (quiet) { if (a.local) this.play('sup', 0.8, this.gunIn, { top: 1, rate: snd === 'amr' || snd === 'dmr' || snd === 'br' ? 0.8 : 1 }); else { const d = this.spat(x, y, z); if (d < 85) this.play('sup', 9 / (9 + d) * (1 - d / 85), this.gunIn, { pan: this.p, delay: d / 343, lp: 9000 / (1 + d * 0.08) }); } return; } if (a.local) { this.play('g_' + snd, 0.95, this.gunIn, { top: 1 }); this.amb && this.duck(); return; } const d = this.spat(x, y, z); if (d > 620) return; const near = clamp(1 - d / 95, 0, 1), g = 26 / (26 + d); if (near > 0.02) this.play('g_' + snd, g * near * 0.85, this.gunIn, { pan: this.p, delay: d / 343, lp: 14000 / (1 + d * 0.06) }); if (d > 30) this.play('f_' + snd, Math.min(1, d / 90) * (75 / (75 + d)) * 0.75, this.gunIn, { pan: this.p * 0.8, delay: d / 343 }); }
  duck() { const t = this.ctx?.currentTime; if (!t) return; for (const [b, v] of [[this.amb, 0.5]]) { b.gain.cancelScheduledValues(t); b.gain.setTargetAtTime(v * 0.45, t, 0.01); b.gain.setTargetAtTime(v, t + 0.12, 0.25); } }
  boom(x, y, z) { const d = this.spat(x, y, z); if (d < 170) this.play('boom', 38 / (38 + d), this.gunIn, { pan: this.p * 0.7, delay: d / 343, lp: 16000 / (1 + d * 0.05), top: 1 }); if (d > 50 && d < 900) this.play('boomfar', 200 / (200 + d) * 0.8, this.gunIn, { pan: this.p * 0.6, delay: d / 343 }); }
  step(a, surf, gain) { if (a.local) this.play('s_' + surf, gain * 0.55, this.sfx); else this.at('s_' + surf, a.rx, a.ry, a.rz, gain * 1.25, 7, 38); }
  impact(x, y, z, snd) { this.at('i_' + snd, x, y, z, 0.6, 6, 60); }
  hitFlesh(x, y, z) { this.at('flesh', x, y, z, 0.5, 6, 45); }
  whizz(x, y, z, fast) { const n = this.ctx?.currentTime || 0; if (n - (this.wz || 0) < 0.05) return; this.wz = n; this.spat(x, y, z); this.play(fast ? 'crack' : 'whizz', fast ? 0.62 : 0.55, this.sfx, { pan: this.p }); }
  ui2(k, g = 1) { this.play(k, g, this.ui, { top: 1 }); }
}
