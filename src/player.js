// The local player: input, movement feel, inventory, and the first-person weapon.
import * as THREE from 'three';
import { clamp, damp, lerp, smooth, wrapPi, SURF, CAL, L } from './core.js';
import { WEAPONS, W_IDX, KNIFE, fireModesFor, gunModel, handModel, Parts, M } from './weapons.js';
import { attModel, attPlace, sightOf, gripOf, hasPart, fitTrim, fitZ, REAL_FIT, MUZZLE_L, SHOWN, CANT } from './parts.js';
import { vary, holdFor, baseOf } from './vary.js';
import { SLOTS, attOf, packAtt, optName, statsFor, savedAtt, fixAtt, attNames, CAMOS, GLOVES, lookOf } from './kit.js';
import { Acts } from './acts.js';
import { moveActor, hitActor, EYE, HEIGHT, RAD, STEP, MAXARMOR } from './actors.js';
import { gearMat, U } from './shaders.js';
import { zeros, lift, sightH } from './ballistics.js';
import { Needs, CAP } from './economy.js';
import { isReal, fetchGun, openGun, openArm, openFits } from './models.js';
import { Arms, lie } from './hands.js';
import { HOLDS } from './holds.js';

/** Rounds of the second kind carried for a gun, if it takes one: two magazines at the start, three at most. */
export const spareOf = (w, t, n = 2) => (attOf(t)[10] ? statsFor(w, t).mag * n : 0);
const topUp = (s) => { s.res2 = Math.min(spareOf(s.w, s.t, 3), (s.res2 || 0) + spareOf(s.w, s.t, 1)); }, RING = [['zoomIn', 1], ['zoomOut', -1]];
export const KEYS = { fwd: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', sprint: 'ShiftLeft', jump: 'Space', crouch: 'KeyC', prone: 'KeyZ', leanL: 'KeyQ', leanR: 'KeyE', use: 'KeyF', reload: 'KeyR', ammo: 'KeyK', frag: 'KeyG', smoke: 'KeyH', charge: 'KeyB', heal: 'KeyX', plate: 'KeyV', w1: 'Digit1', w2: 'Digit2', w3: 'Digit3', w4: 'Digit4', orders: 'KeyT', map: 'KeyM', score: 'Tab', ping: 'KeyY', zoom: 'KeyN', look: 'AltLeft', sight: 'Backquote', zeroUp: 'PageUp', zeroDn: 'PageDown', zoomIn: 'Equal', zoomOut: 'Minus', eat: 'KeyJ', shop: 'KeyU', bags: 'Digit5', wall: 'Digit6', light: 'KeyL', mode: 'KeyP' };
const short = (k) => KEYS[k].replace(/^(Key|Digit)/, '');
export class Input {
  constructor(el) {
    this.el = el; this.down = new Set(); this.hit = new Set(); this.tap = new Set(); this.dx = 0; this.dy = 0; this.mb = [false, false, false]; this.mbHit = [false, false, false]; this.wheel = 0; this.locked = false; this.on = false; this.wantLock = false;
    addEventListener('keydown', (e) => { if (!this.on || (e.target.tagName === 'INPUT')) return; if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Quote', 'Slash', 'AltLeft'].includes(e.code) || e.altKey || (e.ctrlKey && e.code !== 'KeyC')) e.preventDefault(); if (!e.repeat) { this.down.add(e.code); this.hit.add(e.code); } });
    addEventListener('keyup', (e) => { if (this.on && e.code === 'AltLeft') e.preventDefault(); this.down.delete(e.code); }); addEventListener('blur', () => this.release()); document.addEventListener('visibilitychange', () => document.hidden && this.release());
    addEventListener('mousedown', (e) => { if (!this.on || !this.locked) return; e.preventDefault(); this.mb[e.button] = true; this.mbHit[e.button] = true; }); addEventListener('mouseup', (e) => { this.mb[e.button] = false; }); addEventListener('contextmenu', (e) => e.preventDefault());
    // Some browsers report a large false jump right after the pointer locks.
    addEventListener('mousemove', (e) => { if (!this.locked || !this.on) return; const mx = e.movementX, my = e.movementY; const since = performance.now() - this.lockAt, top = since < 300 ? 420 : 4000; if (since < 60 || Math.abs(mx) > top || Math.abs(my) > top) return; this.dx += mx; this.dy += my; });
    addEventListener('wheel', (e) => { if (this.on) { e.preventDefault(); this.wheel += Math.sign(e.deltaY); } }, { passive: false });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === el; this.lockAt = performance.now(); if (!this.locked) { this.mb.fill(false); this.onUnlock?.(); } else { this.soft = false; this.ever = true; this.fails = 0; this.onLock?.(); } });
    this.fails = 0; document.addEventListener('pointerlockerror', () => this.failed()); this.pad = [];
  }
  /** Where the page refuses pointer lock, play on with the plain cursor. */
  failed() { if (!this.ever) this.refused = true; if (this.locked || this.ever || ++this.fails < 2) return; // a browser that has locked before is only asking for a moment after Esc
    this.fails = 0; this.soft = true; this.locked = true; this.lockAt = performance.now(); this.onLock?.(); }
  unlock() { if (this.soft) { this.soft = this.locked = false; this.mb.fill(false); this.onUnlock?.(); } else if (document.pointerLockElement) document.exitPointerLock(); }
  /** Standard gamepad: sticks and buttons feed the same actions the keys do. */
  poll(ui) {
    const g = [...(navigator.getGamepads?.() || [])].find((q) => q && q.mapping === 'standard'); if (!g) return; const P = this.pad, on = (i) => !!g.buttons[i]?.pressed, edge = (i) => on(i) && !P[i], ax = (i) => (Math.abs(g.axes[i]) > 0.16 ? g.axes[i] : 0);
    if (ui.scr) { if (ui.mod && ui.scr === 'kit') { if (edge(15)) ui.side(1); if (edge(14)) ui.side(-1); } if (edge(13)) ui.move(1); if (edge(12)) ui.move(-1); if (edge(0)) { this.padGo = performance.now(); document.activeElement?.click?.(); } if (edge(1)) ui.back?.(); }
    else if (this.on) {
      const K = (k, v) => { const c = KEYS[k], was = P['k' + k]; if (v && !was) { this.down.add(c); this.hit.add(c); } else if (!v && was) this.down.delete(c); P['k' + k] = v; }, B = (b, v) => { if (v && !P['m' + b]) { this.mb[b] = this.mbHit[b] = true; } else if (!v && P['m' + b]) this.mb[b] = false; P['m' + b] = v; };
      K('fwd', ax(1) < -0.3); K('back', ax(1) > 0.3); K('left', ax(0) < -0.3); K('right', ax(0) > 0.3); P.run = on(10) || (P.run && ax(1) < -0.3); K('sprint', P.run); K('jump', on(0)); K('crouch', on(1)); K('reload', on(2)); K('use', on(2)); K('frag', on(5)); K('smoke', on(4)); K('prone', on(11)); const L = on(6); K('ping', !L && on(12)); K('orders', !L && on(13)); K('heal', on(14)); K('plate', !L && on(15)); K('zoomIn', L && on(12)); K('zoomOut', L && on(13)); K('ammo', L && on(15)); K('score', on(8)); if (edge(3)) { if (on(6)) this.hit.add(KEYS.sight); else this.wheel = 1; } B(0, on(7)); B(2, on(6));
      const c = (v) => v * Math.abs(v) * 17, x = c(ax(2)), y = c(ax(3)) * 0.7; this.dx += x; this.dy += y; if ((x || y || on(7)) && !this.locked) this.soft = this.locked = true; if (edge(9)) { this.soft = this.locked = true; this.unlock(); }
    }
    for (let i = 0; i < 17; i++) P[i] = on(i);
  }
  /** Asks for the mouse. A gamepad does not need it, and a page that has refused it before gets the plain cursor at once. */
  lock() { const pad = performance.now() - (this.padGo ?? -1e9) < 300; if (pad || this.refused) { this.soft = this.locked = true; this.lockAt = performance.now(); this.onLock?.(); if (pad) return; } try { const p = this.el.requestPointerLock({ unadjustedMovement: true }); p?.catch?.(() => { try { this.el.requestPointerLock()?.catch?.(() => {}); } catch { /* denied */ } }); } catch { try { this.el.requestPointerLock(); } catch { /* denied */ } } }
  release() { this.down.clear(); this.mb.fill(false); }
  key(k) { return this.down.has(KEYS[k]); }
  pressed(k) { return this.hit.has(KEYS[k]); }
  /** The display reads its keys after the simulation, which on a slow frame runs in several steps: a press used up by the first step still counts here. */
  tapped(k) { return this.hit.has(KEYS[k]) || this.tap.has(KEYS[k]); }
  step() { if (this.hit.size) { for (const c of this.hit) this.tap.add(c); this.hit.clear(); } this.mbHit.fill(false); this.dx = this.dy = 0; this.wheel = 0; }
  end() { this.hit.clear(); this.tap.clear(); this.mbHit.fill(false); this.dx = this.dy = 0; this.wheel = 0; }
}

const SPOTS = ['optic', 'muzzle', 'under', 'mag', 'tac', 'barrel', 'receiver', 'hand', 'grip', 'stock', 'ammo', 'offset', 'ammo2'];
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), DOWN = new THREE.Vector3(0, -1, 0), _up = new THREE.Vector3();
/** Where along the gun the middle of a magazine is at height y. */
function midAt(g, y) { const P = g.attributes.position.array; let a = 9, b = -9; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1] - y) < 0.016) { a = Math.min(a, P[i + 2]); b = Math.max(b, P[i + 2]); } return a > b ? 0 : (a + b) / 2; }
/** The middle of a magazine's floor: [height, along]. */
function foot(g) {
  if (g.userData.foot) return g.userData.foot; const P = g.attributes.position.array; let lo = 9, a = 9, b = -9, l = 9; for (let i = 1; i < P.length; i += 3) lo = Math.min(lo, P[i]);
  for (let i = 0; i < P.length; i += 3) if (P[i + 1] < lo + 0.026) { a = Math.min(a, P[i + 2]); b = Math.max(b, P[i + 2]); } const c = (a + b) / 2; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 2] - c) < 0.008) l = Math.min(l, P[i + 1]);
  return g.userData.foot = [Math.min(l, lo + 0.02) + 0.004, c];
}
class ViewModel {
  constructor() {
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(48, 1, 0.01, 6); this.rig = new THREE.Group(); this.scene.add(this.rig); this.gun = new THREE.Group(); this.rig.add(this.gun); this.mat = gearMat(); this.w = [];
    this.w = WEAPONS.map(() => null); this.grown = true; this.real = new Map(); this.asked = new Set(); this.gfx = null; this.keep = 4; this.E = null; this.curT = 0; this.clock = 0;
    // One mesh per attachment, moved to whichever gun is in hand.
    Parts.round = 2; this.att = SLOTS.map((s, i) => s.opts.map((_, n) => { if (!hasPart(i, n)) return null; const m = new THREE.Mesh(attModel(i, n), this.mat); m.visible = false; this.gun.add(m); return m; })); { const m = this.att[0][12] = new THREE.Mesh(attModel(0, 12), this.mat); m.visible = false; this.gun.add(m); } this.mini = new THREE.Mesh(attModel(0, 1, true, Parts.round = 1), this.mat); this.mini.visible = false; this.gun.add(this.mini); this.fit = SLOTS.map(() => null); this.sv = [0, 0, 0, 0, 0]; this.svW = -1; this.key = -1;
    const R = handModel(1), Lh = handModel(-1), Lp = handModel(-1, true); this.hr = new THREE.Mesh(R.hand, this.mat); this.sr = new THREE.Mesh(R.sleeve, this.mat); this.hl = new THREE.Mesh(Lh.hand, this.mat); this.hlp = new THREE.Mesh(Lp.hand, this.mat); this.sl = new THREE.Mesh(Lh.sleeve, this.mat); this.gun.add(this.hr, this.sr, this.hl, this.hlp, this.sl);
    this.flash = new THREE.Mesh((() => { const p = new Parts(); for (let i = 0; i < 5; i++) { const g = new THREE.ConeGeometry(0.012, 0.075, 5, 1); g.translate(0, 0.036, 0); g.rotateZ(i * 1.257); g.rotateX(-0.5); p.put(g, [1, 0.62, 0.26], M.GLOW); } const c = new THREE.ConeGeometry(0.02, 0.13, 7, 1); c.rotateX(-Math.PI / 2); c.translate(0, 0, -0.06); p.put(c, [1, 0.72, 0.36], M.GLOW); return p.build(); })(), this.mat); this.gun.add(this.flash); this.flash.visible = false;
    this.lamp = true; this.acts = new Acts(this.gun, this.mat); this.acts.warm(); this.scene.traverse((o) => { o.frustumCulled = false; }); this.cur = -1; this.lx = this.ly = 0; this.kz = this.kr = this.kv = 0; this.bob = 0; this.flT = 0;
  }
  /** A gun is put together the first time it is wanted. The menus do the rest between frames. */
  arm(w) {
    if (this.w[w]) return this.w[w]; const m = gunModel(WEAPONS[w].id, true), g = new THREE.Group(), body = new THREE.Mesh(m.body, this.mat), mag = new THREE.Mesh(m.mag, this.mat), bolt = new THREE.Mesh(m.bolt, this.mat), irons = m.irons ? new THREE.Mesh(m.irons, this.mat) : null, well = new THREE.Group(); well.add(mag); g.add(body, well, bolt); if (irons) g.add(irons); g.traverse((q) => { q.frustumCulled = false; }); g.visible = false; this.gun.add(g); this.grown = true; return this.w[w] = { raw: m, m, g, mag: well, bolt, irons, p: { body, mag, bolt, irons, extra: null }, k: 0, mg: 0, magY: 0, H: HOLDS[baseOf(WEAPONS[w].id)] };
  }
  /** Bring gun e to the build in v: barrel, stock and grip change its shape, the magazine what hangs in the well. Does nothing when it is so already. */
  build(e, w, v) {
    const id = WEAPONS[w].id, k = v[5] * 64 + v[6] * 8 + v[7], gfx = this.gfx, P = e.p;
    if (e.k !== k) {
      e.k = k; const o = e.m = vary(e.raw, id, v[5], v[6], v[7]); e.H = holdFor(HOLDS[baseOf(id)], id, v[5]); this.grown = true;
      for (const n in P) { let q = P[n]; const g = o[n]; if (!g) { if (n === 'extra' && q) q.visible = false; continue; } if (!q) { if (n !== 'extra') continue; q = P[n] = new THREE.Mesh(g, this.mat); q.frustumCulled = false; e.g.add(q); gfx?.hold(g); } else if (q.geometry !== g) { gfx?.drop(q.geometry); q.geometry = g; gfx?.hold(g); } if (n === 'extra') q.visible = true; }
      if (e.twin) e.twin.geometry = P.mag.geometry;
    }
    this._mag(e, v[3]);
  }
  /** What hangs in the magazine well: the gun's own magazine, longer, shorter, with a loop or a partner, or a drum in its place. */
  _mag(e, n) {
    const m = e.m, q = e.p.mag, s = n === 1 ? 1.32 : n === 3 ? 0.7 : 1, x = m.magAt[0]; e.mg = n; for (const o of this.att[3]) if (o && o.parent === e.mag) { o.visible = false; this.gun.add(o); } if (e.twin) e.twin.visible = false; if (!q) return;
    q.scale.y = s; q.position.y = m.magTop * (1 - s); q.visible = n !== 4; const o = this.att[3][n]; if (!o) return; o.visible = true; o.rotation.set(0, 0, 0); o.scale.setScalar(1); e.mag.add(o);
    if (n === 2) { const f = foot(q.geometry); o.position.set(x, f[0], f[1]); } else if (n === 4) o.position.set(x, Math.max(m.magTop - 0.062, m.magLow + 0.05), m.magAt[2] + (m.magLowZ - m.magAt[2]) * 0.2);
    else { q.geometry.computeBoundingBox(); const b = q.geometry.boundingBox, d = b.max.x - b.min.x + 0.0035; if (!e.twin) { e.twin = new THREE.Mesh(q.geometry, q.material); e.twin.skin = q.skin; e.twin.frustumCulled = false; e.mag.add(e.twin); this.grown = true; } e.twin.visible = true; e.twin.position.set(d, -0.014, 0); o.scale.x = d / 0.026; const y = m.magLow + 0.082; o.position.set(x, y, midAt(q.geometry, y - 0.036)); }
  }
  /** The files of the next real gun, then the next one that is built here. False when there are none left. */
  more() { for (let i = 0; i < WEAPONS.length; i++) if (isReal(i) && !this.asked.has(i)) { this.asked.add(i); return fetchGun(i); } const i = this.w.findIndex((q, k) => !q && !isReal(k)); if (i < 0) return false; this.arm(i); return true; }
  /** Says whether weapon w can be shown as it should be, and starts on it if not. A gun with no model, or whose files did not come, is built here. */
  want(w, t = 0) { if (!isReal(w) || !this.gfx) return true; const r = this.real.get(w); if (r) { r.used = ++this.clock; return r.state !== 'load'; } this.asked.add(w); const n = { state: 'load', used: ++this.clock, t: performance.now(), a: t, done: null }; this.real.set(w, n); n.done = this._open(w, n); return false; }
  async _open(w, r) {
    const gfx = this.gfx; try {
      const q = await openGun(w); if (!q) throw new Error('files missing'); const s = await gfx.skin(q.im), id = WEAPONS[w].id, v = attOf(r.a), m = vary(q.m, id, v[5], v[6], v[7]), g = new THREE.Group(), well = new THREE.Group(), mk = (geo, plain) => { if (!geo) return null; const o = new THREE.Mesh(geo, plain ? this.mat : s.mat || this.mat); if (!plain) o.skin = s; o.frustumCulled = false; (geo === m.mag ? well : g).add(o); return o; }, body = mk(m.body), mag = mk(m.mag), bolt = mk(m.bolt), irons = mk(m.irons), extra = m === q.m ? null : mk(m.extra, true), p = { body, mag, bolt, irons, extra }; g.add(well); for (const n in p) if (p[n]) { gfx.hold(p[n].geometry); await new Promise((f) => setTimeout(f, 4)); }
      if (this.gfx !== gfx) { s.free(); this.real.delete(w); return; } g.visible = false; this.gun.add(g); this.grown = true; r.e = { raw: q.m, m, g, mag: well, bolt: bolt || new THREE.Group(), irons, skin: s, p, k: v[5] * 64 + v[6] * 8 + v[7], mg: 0, magY: 0, H: holdFor(HOLDS[baseOf(id)], id, v[5]) }; r.state = 'ready';
      // Only so many sheets on the card at once: the one longest out of use goes.
      const L = [...this.real].filter(([, a]) => a.state === 'ready' && a.e !== this.E && a !== r).sort((a, b) => a[1].used - b[1].used); while (L.length >= this.keep) { const [k, a] = L.shift(); this._shut(a.e); this.real.delete(k); }
    } catch (e) { r.state = 'none'; console.info('[taskforce] real gun', WEAPONS[w].id, 'not used:', e.message); }
  }
  _shut(e) { this._mag(e, 0); this.gun.remove(e.g); for (const n in e.p) if (e.p[n]) this.gfx.drop(e.p[n].geometry); e.skin.free(); this.grown = true; }
  /** A renderer that has gone took its pictures along: start again with the new one. */
  use(gfx, keep) { this.keep = keep; if (this.gfx === gfx) return; if (this.gfx) for (const [, r] of this.real) if (r.e) { this._mag(r.e, 0); this.gun.remove(r.e.g); } this.real.clear(); this.E = null; this.key = this.cur = -1; if (this.arms) this.arms.free(this.gun); this.arms = null; this.gfx = gfx; this.grown = true; this.armed = this._arm(); if (this.fits) for (const k in this.fits) this.gun.remove(this.fits[k]); this.fits = null; this.fitted = this._fits(); }
  /** The real sights and fittings, one pair of pictures for all. Until they are here the built ones are shown. */
  async _fits() { const gfx = this.gfx; try { const q = await openFits(); if (!q) throw new Error('files missing'); const s = await gfx.skin(q.im); if (this.gfx !== gfx) { s.free(); return; } const F = {}; Parts.round = 2; for (const k in REAL_FIT) { const [i, n] = k.split('.').map(Number), g = new THREE.Group(), m = new THREE.Mesh(q.g[REAL_FIT[k]], s.mat || this.mat), t = fitTrim(i, n); m.skin = s; m.position.z = fitZ(i, n); m.frustumCulled = false; g.add(m); gfx.hold(m.geometry); if (t) { const o = g.trim = new THREE.Mesh(t, this.mat); o.frustumCulled = false; g.add(o); gfx.hold(t); } g.visible = false; this.gun.add(g); F[k] = g; await new Promise((f) => setTimeout(f, 2)); } Parts.round = 1; if (this.gfx !== gfx) return; this.fits = F; this.key = -1; this.grown = true; } catch (e) { console.info('[taskforce] real fittings not used:', e.message); } }
  /** The real hands and sleeves. Until they are here, or when their files do not come, the built ones do the work. */
  async _arm() { const gfx = this.gfx; try { const q = await openArm(); if (!q) throw new Error('files missing'); const s = await gfx.skin(q.im); if (this.gfx !== gfx) { s.free(); return; } this.arms = new Arms(q.H, s, this.mat, this.gun); this.arms.r.o = this.acts.h.r.o; this.arms.l.o = this.acts.h.l.o; for (const h of [this.arms.r, this.arms.l]) gfx.hold(h.m.geometry); this.glove = -1; this.grown = true; } catch (e) { console.info('[taskforce] real hands not used:', e.message); } }
  /** Every gun that exists right now, built or loaded. */
  *each() { for (const q of this.w) if (q) yield q; for (const r of this.real.values()) if (r.e) yield r.e; }
  /** Put weapon w with attachments t in the frame, and hide everything else. */
  dress(w, t, free = false, mode = 0) {
    // A model that has just arrived takes the built one's place only while the gun is out of sight.
    // While its files are still on the way the old gun stays down there, and nothing is built in its place.
    const r = this.real.get(w); if (free && this.E && w !== this.cur && r?.state === 'load' && performance.now() - r.t < 1500) return; const on = r?.state === 'ready' && (w !== this.cur || this.E === r.e || free), key = ((t * 64 + w) * 2 + (on ? 1 : 0)) * 4 + mode; if (this.key === key) return; this.key = key; if (this.E) this.E.g.visible = false; this.cur = w; this.curT = t; const G = this.E = on ? r.e : this.arm(w), v = attOf(t), W = WEAPONS[w]; this.build(G, w, v); G.g.visible = true;
    for (const f of this.fit) if (f) f.visible = false; for (const i of SHOWN) { if (i === 3) continue; const p = v[i] ? attPlace(G.m, i, W.pistol) : null, n = i === 0 && v[0] === 7 && !mode ? 12 : v[i], m = p ? (i === 0 && W.pistol ? this.mini : this.fits?.[i + '.' + n] || this.att[i][n]) : null; this.fit[i] = m; if (m) { m.visible = true; m.position.set(p[0], p[1], p[2]); m.rotation.set(0, 0, i === 9 ? -CANT : 0); m.scale.setScalar(i === 1 && W.pistol ? 0.84 : 1); } }
    if (G.irons) G.irons.visible = !v[0] || v[0] === 10 || v[0] === 11; const S = statsFor(w, t); this.sight = sightOf(G.m, v, S.modes[mode] || S, W.pistol); this.muzZ = G.m.muzzle[2] - MUZZLE_L[v[1]] * (W.pistol ? 0.84 : 1); const u = gripOf(v[2]); this.vgrip = u === 'vg' && G.m.mount.u; this.agrip = u === 'ag' && G.m.mount.u;
  }
  /** Where the eye goes on this gun and how far off: [height, along, across, roll, relief]. Changing sights slides over; another gun is simply there. */
  aim(w, dt) { const s = this.sight, v = this.sv, e = w.scope ? 0.075 : w.pistol ? 0.42 : w.cant ? (w.dot ? 0.33 : 0.36) : w.dot ? 0.24 : (this.E.m.eye || 0.34) + (w.mode === 1 ? 0.12 : 0), now = this.svW !== this.cur; this.svW = this.cur; for (let i = 0; i < 5; i++) { const t = i === 4 ? e : s[i]; v[i] = now ? t : damp(v[i], t, 15, dt); } return v; }
  /** Sleeves and gloves follow the chosen look. */
  wear(look, team) {
    const v = lookOf(look), c = CAMOS[v[0]], U2 = this.mat.uniforms, a = c.a || team.a, b = c.b || team.b; U2.uTA.value.setRGB(a[0] + c.p * 2, a[1], a[2]); U2.uTB.value.setRGB(...b); if (this.glove === v[6]) return; this.glove = v[6]; const g = GLOVES[v[6]].c, g0 = GLOVES[0].c; if (this.arms) this.arms.tint([g[0] / g0[0], g[1] / g0[1], g[2] / g0[2]]);
    for (const m of [this.hr, this.hl, this.hlp, this.sr, this.sl]) { const at = m.geometry.attributes, C = at.color, A = at.aMat.array, o = (m.geometry.userData.c0 ||= C.array.slice()); for (let i = 0; i < A.length; i++) if (Math.floor(A[i] + 0.02) === 4 && o[i * 3] > 0.1) for (let k = 0; k < 3; k++) C.array[i * 3 + k] = o[i * 3 + k] * g[k] / g0[k]; C.needsUpdate = true; }
  }
  /** The loadout screen: the weapon alone, side on, as large as its place allows. o.bay: that place, in shares of the screen. */
  showcase(w, t, cam, aspect, time, o) {
    if (!this.want(w) && this.E && this.cur !== w && performance.now() - this.real.get(w).t < 2500) { w = this.cur; t = this.curT; } this.dress(w, t, true, 1); for (const m of [this.hr, this.hl, this.hlp, this.sr, this.sl, this.flash]) m.visible = false; this.acts.hide(); this.arms?.show(false, false); const G = this.E; G.mag.position.set(0, G.magY, 0); G.mag.rotation.set(0, 0, 0); G.mag.visible = true; G.bolt.position.set(0, 0, 0); G.bolt.rotation.z = 0; this.svW = -1;
    this.scene.visible = true; this.gun.visible = true; const C = this.cam, f = 0.19; C.aspect = aspect; C.fov = Math.atan(f) * 114.59156; C.updateProjectionMatrix(); C.position.copy(cam.position); C.quaternion.copy(cam.quaternion); this.rig.position.copy(cam.position); this.rig.quaternion.copy(cam.quaternion);
    // The place is measured with a muzzle device and an optic allowed for, so fitting one never moves the gun.
    const { box, P } = o.of(this.cur), z0 = Math.min(box.min.z, G.m.muzzle[2]) - (WEAPONS[this.cur].pistol ? 0.03 : 0.07), z1 = box.max.z, y0 = box.min.y, y1 = Math.max(box.max.y, G.m.sight[0] + 0.03, G.m.mount.o ? G.m.mount.o[0] + (WEAPONS[this.cur].pistol ? 0.036 : 0.075) : 0), B = o.bay, d = Math.max((z1 - z0) / (B.w * 2 * f * aspect), (y1 - y0) / (B.h * 2 * f), WEAPONS[this.cur].pistol ? 1.35 : 0.9) / o.zoom, sway = o.still ? 0 : Math.sin(time * 0.45) * 0.045;
    this.gun.rotation.set(0.09 + o.pitch, 1.5 + o.yaw + sway, 0, 'XYZ'); _v.set(0, (y0 + y1) / 2, (z0 + z1) / 2).applyEuler(this.gun.rotation); this.gun.position.set((B.x - 0.5) * 2 * f * aspect * d - _v.x, (0.5 - B.y) * 2 * f * d - _v.y, -d - _v.z);
    this.rig.updateMatrixWorld(true); C.updateMatrixWorld(true); const N = this.pins ||= {}; N.w = this.cur; for (const k of SPOTS) { const p = P[k]; if (!p) { N[k] = null; continue; } _v.set(p[0], p[1], p[2]).applyMatrix4(this.gun.matrixWorld).project(C); const q = N[k] ||= [0, 0]; q[0] = _v.x * 0.5 + 0.5; q[1] = 0.5 - _v.y * 0.5; }
  }
  aimArm(sleeve, hand, ex, ey, ez) { _v.set(ex - hand.position.x, ey - hand.position.y, ez - hand.position.z).normalize(); sleeve.quaternion.setFromUnitVectors(DOWN, _v); sleeve.position.copy(hand.position); }
}

export class Player {
  constructor(game, input, settings) { this.g = game; this.i = input; this.s = settings; this.a = null; this.vm = new ViewModel(); this.kn = [0, 0, 0]; this.elL = new THREE.Vector3(); this.elR = new THREE.Vector3(); this.rl = { a: 0, b: 0, u: 0, drop: 0, rot: 0, pull: 0, dz: 0, x: 0, y: 0, z: 0, tip: 0, tap: 0, hb: null, D: MAGOUT, T: MAGOUT, m: null, at: [0, 0, 0] }; this.cam = new THREE.PerspectiveCamera(72, 1, 0.08, 1500); this.cam.rotation.order = 'YXZ'; this.eyeY = 1.64; this.ads = 0; this.lean = 0; this.stam = 1; this.recP = 0; this.recY = 0; this.shake = 0; this.inv = null; this.start = 1; this.busy = null; this.fireBuf = 0; this.burstLeft = 0; this.roll = 0; this.landK = 0; this.hurtK = 0; this.moveSpd = 0; this.dist = 0; this.spec = null; this.prompt = null; this.fovK = 0; this.lkY = this.lkP = 0; this.zk = 0; this.zNow = 1; this.hid = false; this.hidT = 0; this.spawnIntro = false; this.aimQ = new THREE.Quaternion(); this.needs = new Needs(); this.air = { dry: 0, snow: 0, rain: 0, wind: 0, roof: false }; this.airT = 0; }
  equip(primary, side) { const mk = (w) => { const t = savedAtt(this.s, w), q = statsFor(w, t); return { w, t, mag: q.mag, res: q.res, res2: spareOf(w, t) }; }; this.inv = { slots: [mk(primary), null, mk(side ?? W_IDX.p9), { w: KNIFE, t: 0, mag: 0, res: 0 }], cur: 0, frag: 1, smoke: 1, charge: 0, med: 1, plate: 0, food: 0, bags: 1, wall: 0 }; this.needs.reset(this.a.deaths > 0 && this.g.match.modeId !== 'short'); this.next = 0; this.burstLeft = 0; this.cut = null; this.lkY = this.lkP = this.zk = 0; this.zNow = 1; this.raise = 0; this.busy = null; this.swapTo = -1; this.recP = this.recY = this.kp = this.ky = 0; this.shots = 0; this.cyc = 9; this.ads = 0; this.stam = 1; this.then = null; this.thenT = 0; this.slow = this.spent = false; this.a.look = this.s.look; this.wield(); }
  /** What the sights are set to, metres; 0 for things that are not aimed that way. */
  /** How far the ring on this scope is turned; other sights only have the one power. */
  get power() { const w = this.wep, z = this.slot.zx; return w.zr ? clamp(z || w.zoom, w.zr[0], w.zr[1]) : w.zoom; }
  get rings() { const w = this.wep; return !!(w.zr || (!this.mode && w.modes?.[1]?.zr)); }
  /** One notch of the zoom ring. A variable sight goes from its dot straight into the glass and back. */
  twist(d) {
    if (this.swapTo >= 0 || !this.rings || this.zt > 0) return; const s = this.slot, w = this.wep, r = w.zr || w.modes[1].zr, was = this.power; this.zt = 0.045;
    if (!w.zr) { if (d < 0) return; this.mode = 1; s.zx = r[0]; } else if (d < 0 && was <= r[0] + 0.01 && this.mode === 1) this.mode = 0; else { s.zx = clamp(was * (d > 0 ? 1.17 : 1 / 1.17), r[0], r[1]); if (s.zx === was) return; }
    this.g.audio.ui2('ui', 0.22);
  }
  get zero() { const z = zeros(this.wep); return z ? z[Math.min(this.slot.z || 0, z.length - 1)] : 0; }
  dial(n) { const z = zeros(this.wep), s = this.slot; if (!z) return; const k = clamp((s.z || 0) + n, 0, z.length - 1); if (k === (s.z || 0)) return; s.z = k; this.g.audio.ui2('ui', 0.35); }
  /** Everyone else needs to know what is in hand and what is bolted to it. */
  wield() { const a = this.a, s = this.slot; this.mode = 0; this.modeT = 0; a.weapon = s.w; a.att = s.t; this.g.net?.all({ e: 'kit', i: a.id, w: s.w, t: s.t, k: a.look }); }
  get slot() { return this.inv.slots[this.inv.cur]; }
  /** The numbers of what is in hand, as seen through the sight in use. */
  get wep() { const s = statsFor(this.slot.w, this.slot.t); return s.modes[this.mode] || s; }
  /** The next way to aim this gun: magnifier in or out, irons under the glass, the sight on the side. */
  flip() { const n = statsFor(this.slot.w, this.slot.t).modes.length; if (n < 2 || this.swapTo >= 0) return false; this.mode = (this.mode + 1) % n; this.modeT = 0.2; this.g.audio.ui2('ui', 0.4); return true; }
  swap(n) { if (!this.inv.slots[n] || (n === this.inv.cur && this.swapTo < 0)) return; this.cancel(); this.swapTo = n; this.g.audio.ui2('swap', 0.5); }
  /** Asked for now, or while the hands were busy with something else. The last thing asked for is done when they are free. */
  /** Take the magazine out and put in one filled with the other kind of round. */
  change() {
    const s = this.slot, w = this.wep, v = attOf(s.t); if (this.busy || this.swapTo >= 0 || w.melee) return; if (!v[10]) { this.g.ui.toast('This gun carries one kind of ammunition'); return; }
    const n = optName(s.w, 10, v[10]); if (!(s.res2 > 0)) { this.g.ui.toast(`No ${n.toLowerCase()} rounds left`); return; }
    this.act('reload', w.tube ? 0.55 + 0.42 * Math.min(w.mag, s.res2) : w.relE); this.busy.empty = this.busy.sw = true; this.a.reloading = this.busy.dur; this.g.net?.act?.('reload'); this.g.ui.toast(`Loading ${n.toLowerCase()}`);
  }
  /** The other kind of round is now the one in the gun: what was left in the old magazine goes back in the bag. */
  turn() { const s = this.slot, v = attOf(s.t).slice(), a = v[8]; v[8] = v[10] % 8; v[10] = a || 8; s.t = packAtt(v); s.res += s.mag; s.mag = 0; [s.res, s.res2] = [s.res2, s.res]; this.a.att = s.t; this.g.net?.all({ e: 'kit', i: this.a.id, w: s.w, t: s.t, k: this.a.look }); }
  asked(k) { const wait = this.swapTo >= 0 || (this.busy && this.busy.kind !== k); if (this.i.pressed(k)) { if (wait) { this.then = k; this.thenT = 3; return false; } return true; } if (!this.busy && !wait && this.then === k) { this.then = null; return true; } return false; }
  cancel() { this.cut = null; this.then = null; this.show = null; if (this.busy) { if (this.busy.kind !== 'reload') this.a.start(null, 0); this.busy = null; this.a.reloading = 0; } }
  act(kind, dur, what) { this.busy = { kind, t: 0, dur, cues: 0, what }; this.show = null; this.a.start(kind, dur, what); }
  /** A small thing done with the supporting hand while the gun stays up: picking something up, pointing. It holds nothing else back. */
  gesture(kind, dur, what) { if (this.busy || this.cut || this.a.veh >= 0) return; this.show = { kind, t: 0, dur, what }; this.a.start(kind, dur, what); }

  look() { // Applied on the frame the mouse is read.
    const a = this.a, i = this.i, z = lerp(1, 1 / this.power, smooth(0, 1, this.ads)), k = 0.00115 * this.s.sens * (this.ads > 0.5 && this.wep.scope ? z * 1.1 * this.s.adsSens : lerp(1, z * this.s.adsSens, this.ads)); const dx = i.dx * k / this.zNow, dy = i.dy * k / this.zNow * (this.s.invertY ? -1 : 1); this.looking = i.key('look') && this.ads < 0.5; if (this.looking) { this.lkY = clamp(this.lkY - dx, -2.4, 2.4); this.lkP = clamp(this.lkP - dy, -1.45 - a.pitch, 1.45 - a.pitch); return; } a.yaw = wrapPi(a.yaw - dx); a.pitch = clamp(a.pitch - dy, -1.5, 1.5); this.vm.lx = clamp(this.vm.lx + dx * 0.55, -0.09, 0.09); this.vm.ly = clamp(this.vm.ly + dy * 0.55, -0.07, 0.07);
    if (this.recP > 0 && dy > 0) this.recP = Math.max(0, this.recP - dy); // pulling down cancels the climb instead of overshooting
  }
  update(dt) {
    const a = this.a, i = this.i, g = this.g, inv = this.inv; this.prompt = null; if (!a.alive || !inv) return; const w = this.wep, slot = this.slot, free = i.on && !g.ui.modal && !this.spawnIntro, down = a.downT > 0; this.body(dt); if (down && a.stance !== 2 && a.veh < 0) { this.cancel(); a.stance = 2; this.landK = 0.16; this.shake = 0.03; }
    this.looking = false; if (free) this.look(); this.zoomKey = free && (i.key('zoom') || i.mb[1]) && !a.sprint; this.hidT -= dt; if (this.hidT <= 0) { this.hidT = 0.15; this.hid = g.world.hidden(a.x, a.y + EYE[a.stance], a.z); }
    const riding = a.veh >= 0; if (riding && !g.fleet.ride(this, dt, free)) { this.lean = 0; this.hid = false; return; } if (riding) this.hid = false;
    // ---- stance and movement
    if (free && !riding && !down) { if (i.pressed('crouch')) { this.setStance(a.stance === 1 ? 0 : 1); this.slow = a.stance > 0; } if (i.pressed('prone')) { this.setStance(a.stance === 2 ? 0 : 2); this.slow = a.stance > 0; } if (i.pressed('sprint') && this.busy && this.busy.kind !== 'throw') { this.cancel(); this.raise = Math.min(this.raise, 0.5); } } if (!i.key('sprint')) this.slow = false; if (this.stam <= 0.02) this.spent = true; else if (this.stam > 0.22) this.spent = false;
    let mx = 0, mz = 0; if (free && !riding) { mx = (i.key('right') ? 1 : 0) - (i.key('left') ? 1 : 0); mz = (i.key('fwd') ? 1 : 0) - (i.key('back') ? 1 : 0); } const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml; const wantAds = free && i.mb[2] && !w.noads && this.raise >= 0.6 && !down && (!this.busy || this.busy.kind === 'reload' || this.busy.kind === 'throw');
    let sprint = free && !riding && !down && i.key('sprint') && mz > 0.4 && !this.spent && !this.slow && !wantAds && (!this.busy || this.busy.kind === 'throw') && a.grounded !== null; if (sprint && a.stance > 0) this.setStance(0); if (a.stance) sprint = false; if (sprint && i.mb[0] && !w.rocket && !w.melee) sprint = false;
    a.sprint = sprint; this.stam = clamp(this.stam + (sprint ? -dt / 11 : dt / (ml && (mx || mz) ? 9 : 5.5) * this.needs.rest), 0, Math.max(this.needs.wind, 0.4)); const sp = [3.4, 1.9, 0.85][a.stance] * (sprint ? 1.72 : 1) * w.move * (this.ads > 0.4 ? 0.62 : 1) * (mz < 0 ? 0.8 : 1) * (1 - Math.min(a.bleed, 4) * 0.035) * (down ? 0.5 : 1) * (this.hid ? 0.72 : 1), sy = Math.sin(a.yaw), cy = Math.cos(a.yaw);
    if (free && !riding && !down && (i.pressed('jump') || this.jumpBuf > 0)) { this.jumpBuf = i.pressed('jump') ? 0.12 : this.jumpBuf - dt; if (a.stance) { if (i.pressed('jump')) { this.setStance(0); this.jumpBuf = 0; } } else if ((a.grounded || this.coyote > 0) && this.stam > 0.08) { a.vy = 4.9; a.grounded = false; a.fallFrom = a.y; this.stam -= 0.07; this.jumpBuf = 0; this.coyote = 0; g.audio.step(a, 'dirt', 0.5); } } this.coyote = a.grounded ? 0.1 : (this.coyote || 0) - dt;
    // Mantle low walls and window sills.
    if (free && !riding && !a.grounded && mz > 0.3 && a.vy < 3.2) { const fx = -sy * 0.62, fz = -cy * 0.62, top = g.world.ground(a.x + fx, a.z + fz, 0.12, a.y + 1.15, 0); if (top > a.y + STEP && g.world.ceiling(a.x + fx, a.z + fz, 0.2, top) > top + HEIGHT[1]) { a.vy = Math.max(a.vy, 4.2); a.vx = -sy * 2.6; a.vz = -cy * 2.6; } }
    const px = a.x, pz = a.z; a.land = 0; if (!riding) moveActor(g.world, a, (mx * cy - mz * sy) * sp, (-mx * sy - mz * cy) * sp, dt); const mv = Math.hypot(a.x - px, a.z - pz); this.moveSpd = damp(this.moveSpd, mv / Math.max(dt, 1e-4), 12, dt); if (a.grounded) this.dist += mv; const stride = a.stance === 2 ? 1.1 : sprint ? 2.15 : 1.55; if (this.dist - (this.lastStep || 0) > stride && a.grounded) { this.lastStep = this.dist; g.audio.step(a, this.surface(), sprint ? 0.62 : a.stance ? 0.14 : 0.34); if (this.hid) g.audio.ui2('cloth', sprint ? 0.6 : 0.3); g.noise(a, sprint ? 24 : a.stance ? 5 : 12); }
    if (a.land > 5) { this.landK = Math.min(a.land * 0.012, 0.16); g.audio.step(a, this.surface(), 0.8); if (a.fell > 4.2) g.selfDamage(a, (a.fell - 4) * 13, 'fall'); }
    // Lean, blocked by walls.
    let ln = free && !riding && a.stance < 2 && !sprint ? (i.key('leanR') ? 1 : 0) - (i.key('leanL') ? 1 : 0) : 0; if (ln) { const ey = a.y + EYE[a.stance]; if (g.world.ray(a.x, ey, a.z, cy * ln, 0, -sy * ln, 0.75)) ln *= clamp((g.world.hit.t - 0.2) / 0.55, 0, 1); } this.lean = damp(this.lean, ln, 11, dt);
    // ---- weapon state
    for (const s of inv.slots) if (s) this.vm.want(s.w, s.t); this.low = this.raise <= 0; this.next -= dt; this.cyc += dt; if (this.next < -0.08) this.shots = Math.max(0, this.shots - dt * 15); if (this.spawnIntro) { this.raise = 0; this.ads = 0; } else if (this.swapTo >= 0) { this.raise -= dt / 0.2; if (this.raise <= 0) { inv.cur = this.swapTo; this.swapTo = -1; this.wield(); this.next = 0.1; this.shots = 0; this.cyc = 9; this.ads = 0; } } else if (this.raise <= 0 && !this.vm.want(inv.slots[inv.cur].w, inv.slots[inv.cur].t) && (this.hold = (this.hold || 0) + dt) < 1.5) this.ads = 0; else this.hold = 0, this.raise = Math.min(1, this.raise + dt / (inv.cur === 3 ? 0.18 : inv.cur === 2 ? 0.26 : 0.4));
    this.ads = clamp(this.ads + (wantAds && this.busy?.kind !== 'reload' && !sprint ? dt / w.adsT : -dt / (w.adsT * 0.75)), 0, 1);
    if (free && !down) {
      if (!riding) { if (i.pressed('w1')) this.swap(0); if (i.pressed('w2')) this.swap(1); if (i.pressed('w3')) this.swap(2); if (i.pressed('w4')) this.swap(3); } if (i.pressed('sight')) this.flip(); const near = this.ads > 0.6, rg = this.rings; this.zt = Math.max(0, (this.zt || 0) - dt); if (rg && near && i.wheel) this.twist(-i.wheel); for (const [k, d] of RING) if (i.pressed(k)) { this.zh = 0.3; this.twist(d); } else if (i.key(k) && (this.zh -= dt) <= 0) { this.zh = 0.11; this.twist(d); }
      if (i.pressed('zeroUp') || (i.wheel < 0 && near && !rg)) this.dial(1); else if (i.pressed('zeroDn') || (i.wheel > 0 && near && !rg)) this.dial(-1); if (i.wheel && !this.ads) { let n = inv.cur; for (let k = 0; k < 4; k++) { n = (n + (i.wheel > 0 ? 1 : 3)) % 4; if (inv.slots[n]) break; } this.swap(n); }
      if (!this.busy && this.swapTo < 0 && (this.thenT -= dt) <= 0) this.then = null; if (i.mbHit[0] && this.busy && this.busy.kind !== 'reload' && this.busy.kind !== 'throw') { this.cancel(); this.raise = Math.min(this.raise, 0.5); this.fireBuf = 0.5; }
      if (this.asked('light') && this.wep.light) { this.lamp = !this.lamp; g.audio.ui2('ui', 0.35); } if (this.asked('ammo')) this.change(); if (this.asked('reload') || (slot.mag === 0 && i.mbHit[0])) this.reload(true); if (this.asked('heal') && !this.busy && (a.hp < 99.5 || a.bleed > 0)) { if (inv.med > 0) { this.act('heal', 2.6); g.audio.ui2('cloth', 0.6); } else g.ui.toast('No field dressings left. Buy one, or search a post'); }
      if (this.asked('eat') && !this.busy) { const N = this.needs; if (!inv.food) g.ui.toast('No water or rations. Buy some, or search a post'); else if (Math.min(N.water, N.food, N.warm) < 90) { this.act('eat', 2.4); g.audio.ui2('cloth', 0.6); } }
      if (!riding) for (const k of ['bags', 'wall']) if (this.asked(k) && !this.busy) this.dig(k); if (this.asked('plate') && inv.plate > 0 && a.armor < MAXARMOR && !this.busy) { this.act('plate', 2.0); g.audio.ui2('cloth', 0.6); }
      for (const [k, n] of [['frag', 'frag'], ['smoke', 'smoke'], ['charge', 'charge']]) if (i.pressed(k) && inv[n] > 0 && this.busy?.kind !== 'throw') { this.cancel(); this.act('throw', 0.8, n); g.audio.ui2('pin', 0.5); }
      const modes = fireModesFor(w), mode = modes.includes(slot.fireMode) ? slot.fireMode : (w.auto ? 'auto' : 'semi');
      if (i.pressed('mode') && modes.length > 1 && !this.busy) {
        const at = modes.indexOf(mode); slot.fireMode = modes[(at + 1) % modes.length];
        this.fireBuf = 0; this.burstLeft = 0; g.audio.ui2('ui', 0.45);
      }
      if (i.mbHit[0]) {
        this.fireBuf = Math.max(this.fireBuf, this.swapTo >= 0 || this.raise < 0.95 ? 0.7 : 0.14);
        if (mode === 'burst' && this.burstLeft <= 0) this.burstLeft = 3;
      } else this.fireBuf -= dt;
      const trig = (mode === 'auto' && i.mb[0]) || (mode === 'burst' && this.burstLeft > 0) || this.fireBuf > 0;
      if (trig && this.busy?.kind === 'reload' && slot.mag > 0 && w.tube) this.cancel();
      if (w.melee) { const cut = i.mb[0] || this.fireBuf > 0; if ((cut || i.mb[2] || i.mbHit[2]) && this.next <= 0 && !this.cut && !this.busy && this.raise >= 0.9 && this.swapTo < 0) { if (riding) this.swap(0); else this.strike(!cut); } }
      else if (trig && this.next <= 0 && !this.busy && this.raise >= 0.95 && this.swapTo < 0 && !sprint) {
        if (slot.mag > 0) {
          this.shoot(w, slot);
          if (mode === 'auto') this.fireBuf = 0;
          if (mode === 'burst') { this.burstLeft = Math.max(0, this.burstLeft - 1); if (!this.burstLeft) this.fireBuf = 0; }
        } else if (i.mbHit[0]) { this.burstLeft = 0; g.audio.ui2('dry', 0.7); }
      }
      if (!riding) this.interact();
      // Somebody on our side under the sight, checked ten times a second.
      this.ffT = (this.ffT || 0) - dt; if (this.ffT <= 0) { this.ffT = 0.1; const c = this.cam.position, cp = Math.cos(a.pitch); this.friend = g.friendAt(a, c.x, c.y, c.z, -Math.sin(a.yaw) * cp, Math.sin(a.pitch), -Math.cos(a.yaw) * cp); }
    }
    if (this.busy) this.runBusy(dt); if (this.cut) { const c = this.cut; c.t += dt; if (!c.done && c.t >= c.at) { c.done = true; this.land(c.heavy); } if (c.t >= c.dur) this.cut = null; }
  }
  /** Thirst, hunger and cold. Each player's own machine runs them; the harm goes through the host. */
  body(dt) {
    const a = this.a, g = this.g, N = this.needs, A = this.air; if ((this.airT -= dt) <= 0) { this.airT = 0.5; const T = g.terrain, W = g.weather; A.dry = T.dry(a.x, a.z); A.snow = T.snow(a.x, a.z); A.rain = W.v.rain; A.wind = W.wind.ms; A.roof = a.veh >= 0 || g.world.roofed(a.x, a.y + 1.75, a.z); const s = N.word(short('eat')); if (s) { g.ui.toast(s); g.audio.ui2('heart', 0.5); } }
    if (g.match.phase === 'end') return; const why = N.step(dt, a.sprint, A); if (why) g.selfDamage(a, 2, why);
  }
  /** Start putting cover up in front, if the ground allows it. */
  dig(k) {
    const a = this.a, g = this.g, name = k === 'wall' ? 'gabion wall' : 'sandbags'; if (!this.inv[k]) { g.ui.toast(`No ${name} left. Supply sells them`); return; } if (!a.grounded) return; const d = k === 'wall' ? 1.75 : 1.45, x = a.x - Math.sin(a.yaw) * d, z = a.z - Math.cos(a.yaw) * d;
    if (!g.roomFor(k, x, z, a.yaw)) { g.ui.toast('No room for cover here. Find open, level ground'); g.audio.ui2('dry', 0.5); return; } this.act('build', k === 'wall' ? 1.6 : 1.1, k); Object.assign(this.busy, { x, z, yaw: a.yaw }); g.audio.ui2('cloth', 0.9);
  }
  /** Why another of these would be wasted, or null. */
  full(it) { return it && this.inv && CAP[it.k] && this.inv[it.k] >= CAP[it.k] ? 'You cannot carry any more of those' : null; }
  setStance(n) { const a = this.a; if (n < a.stance) { const c = this.g.world.ceiling(a.x, a.z, RAD, a.y); if (c < a.y + HEIGHT[n]) { if (n === 0 && c > a.y + HEIGHT[1]) n = 1; else return; } } if (n !== a.stance) { a.stance = n; this.g.audio.ui2('cloth', 0.35); } }
  surface() { const a = this.a, l = a.groundLayer; if (l >= 0 && l !== undefined) return SURF[l].snd; const T = this.g.world.t; return T.snow(a.x, a.z) > 0.5 ? 'snow' : T.path(a.x, a.z) > 0.5 || T.dry(a.x, a.z) > 0.5 ? 'gravel' : 'grass'; }
  reload(by) { const s = this.slot, w = this.wep; if (s.res <= 0 && s.mag === 0 && s.res2 > 0) { this.change(); return; } if (this.busy || this.swapTo >= 0 || s.res <= 0 || s.mag >= w.mag + (w.rocket || w.tube || w.wheel || w.cls === 'lmg' ? 0 : 1) || (s.mag >= w.mag && !by)) return; const e = s.mag === 0; this.act('reload', w.tube ? 0.55 + 0.42 * Math.min(w.mag - s.mag, s.res) : e ? w.relE : w.rel); this.busy.empty = e; this.a.reloading = this.busy.dur; this.g.net?.act?.('reload'); }
  runBusy(dt) {
    const b = this.busy, g = this.g, s = this.slot, w = this.wep, inv = this.inv; b.t += dt; const k = b.t / b.dur;
    if (b.kind === 'reload') { if (w.tube) { if (b.sw && !b.out && b.t > 0.3) { b.out = true; this.turn(); g.audio.ui2('magout', 0.6); } const n = Math.floor((b.t - 0.3) / 0.42); if (n > (b.n || 0) && s.mag < w.mag && s.res > 0) { b.n = n; s.mag++; s.res--; g.audio.ui2('shell', 0.7); } } else { const cues = b.empty ? [[0.16, 'magout'], [0.55, 'magin'], [0.8, 'bolt']] : [[0.2, 'magout'], [0.72, 'magin']]; if (b.cues < cues.length && k > cues[b.cues][0]) g.audio.ui2(cues[b.cues++][1], 0.75); } }
    if (b.kind === 'throw' && !b.done && k > 0.45) { b.done = true; const n = b.what; inv[n]--; const a = this.a, cp = Math.cos(a.pitch), dx = -Math.sin(a.yaw) * cp, dy = Math.sin(a.pitch), dz = -Math.cos(a.yaw) * cp, v = n === 'charge' ? 7 : 17; g.launch(a, n, a.x + dx * 0.4, this.eyeY + dy * 0.4 - 0.05, a.z + dz * 0.4, dx * v + a.vx * 0.5, dy * v + 2.6, dz * v + a.vz * 0.5); g.audio.ui2('throw', 0.6); }
    if (k < 1) return; this.busy = null; this.a.reloading = 0; if (b.kind === 'reload' && b.sw && !b.out) this.turn(); if (b.kind === 'reload' && !w.tube) { const cap = w.mag + (b.empty || w.rocket || w.wheel || w.cls === 'lmg' ? 0 : 1), n = Math.min(cap - s.mag, s.res); s.mag += n; s.res -= n; } if (b.kind === 'reload' && w.tube) g.audio.ui2('bolt', 0.6); if (b.kind === 'heal') { inv.med--; g.heal(this.a); } if (b.kind === 'eat') { inv.food--; this.needs.eat(); } if (b.kind === 'aid' && b.who.alive) { inv.med--; g.aid(this.a, b.who); } if (b.kind === 'build') { if (g.build(this.a, b.what, b.x, b.z, b.yaw)) inv[b.what]--; else g.ui.toast('Something got in the way'); } if (b.kind === 'plate') { inv.plate--; g.plate(this.a); }
  }
  /** Swing the knife: a quick cut that alternates sides, or a slower thrust that kills from the front. */
  strike(heavy) {
    const a = this.a, c = this.cam.position, f = _v.set(0, 0, -1).applyQuaternion(this.aimQ); this.side = -(this.side || -1); this.cut = { heavy, t: 0, at: heavy ? 0.27 : 0.12, dur: heavy ? 0.86 : 0.44, side: this.side, done: false }; this.next = this.cut.dur; this.fireBuf = 0; this.g.fire(a, this.slot.w, c.x, c.y, c.z, f.x, f.y, f.z, heavy ? 1 : 0);
  }
  /** The blade arrives. A fan of short rays, straight ahead first, so a swing does not need a marksman. */
  land(heavy) {
    const a = this.a, g = this.g, W = g.world, H = W.hit, c = this.cam.position, w = WEAPONS[KNIFE], R = heavy ? 2.15 : 1.95; let wall = null, hull = null;
    for (const [u, v] of FAN) {
      const d = _v.set(u, v, -1).normalize().applyQuaternion(this.aimQ), hit = W.ray(c.x, c.y, c.z, d.x, d.y, d.z, R); let max = hit ? H.t : R; if (hit && !wall) wall = [d.x * H.t, d.y * H.t, d.z * H.t, H.nx, H.ny, H.nz, H.layer]; if (g.fleet.ray(c.x, c.y, c.z, d.x, d.y, d.z, max, -1)) { const V = g.fleet.H; max = V.t; hull ||= [d.x * V.t, d.y * V.t, d.z * V.t, V.nx, V.ny, V.nz, L.METAL]; }
      let who = null; for (const o of g.actors) { if (!o || o === a || !o.alive || o.hidden || (o.veh >= 0 && g.fleet.list[o.veh].K.shut)) continue; const s = hitActor(o, c.x, c.y, c.z, d.x, d.y, d.z, max); if (s >= 0) { max = s; who = o; } } if (!who) continue;
      const x = c.x + d.x * max, y = c.y + d.y * max, z = c.z + d.z * max, tx = who.x - a.x, tz = who.z - a.z, back = who.veh < 0 && (-Math.sin(who.yaw) * tx - Math.cos(who.yaw) * tz) / (Math.hypot(tx, tz) || 1) > 0.3, kill = heavy || back;
      g.fx.blood(x, y, z, d.x, d.y, d.z); g.audio.ui2('stab', 0.9); this.shake = Math.min(this.shake + 0.006, 0.02); g.bulletHit(a, who, kill ? w.dmg * 2.2 : w.dmg, KNIFE, kill ? 0 : 1, max); return; // zone 0: under the plates
    }
    const q = hull || wall; if (!q) return; const x = c.x + q[0], y = c.y + q[1], z = c.z + q[2]; g.fx.impact(x, y, z, q[3], q[4], q[5], q[6], CAL.p9, null); g.audio.impact(x, y, z, SURF[q[6]].snd); g.noise(a, 14); this.shake = Math.min(this.shake + 0.004, 0.02);
  }
  shoot(w, slot) {
    const a = this.a, g = this.g; slot.mag--; this.next = 60 / w.rpm; this.fireBuf = 0; const c = this.cam, f = _v.set(0, 0, -1).applyQuaternion(this.aimQ), st = [1, 0.8, 0.62][a.stance], ad = smooth(0.2, 1, this.ads), mvk = 1 + Math.min(this.moveSpd / 3.4, 1.6) * 0.8 + (a.grounded ? 0 : 1.6), spread = lerp(w.hip * mvk, w.ads * (1 + this.moveSpd * 0.12), ad) * st;
    { // Start the projectile at the actual muzzle, but keep the sight as the aiming reference.
      const z = this.zero, u = _up.set(0, 1, 0).applyQuaternion(this.aimQ), k = z ? lift(w, z, a.pitch) : 0, ck = Math.cos(k), sk = Math.sin(k);
      const ax = f.x * ck + u.x * sk, ay = f.y * ck + u.y * sk, az = f.z * ck + u.z * sk;
      // The camera defines the intended point of aim; the muzzle-to-point vector defines the shot.
      const range = z > 0 ? z : 1000;
      // Save the sight-line target as scalar coordinates before reusing the shared scratch vector.
      const tx = c.position.x + ax * range, ty = c.position.y + ay * range, tz = c.position.z + az * range;
      const V = this.vm, G = V.E;
      V.rig.updateMatrixWorld(true); V.gun.updateMatrixWorld(true);
      const muzzle = _v.set(G.m.muzzle[0], G.m.muzzle[1], V.muzZ).applyMatrix4(V.gun.matrixWorld);
      const dx = tx - muzzle.x, dy = ty - muzzle.y, dz = tz - muzzle.z;
      const len = Math.hypot(dx, dy, dz) || 1;
      g.fire(a, slot.w, muzzle.x, muzzle.y, muzzle.z, dx / len, dy / len, dz / len, spread);
    } const n = Math.floor(this.shots), R = Math.random, low = w.bipod && a.stance && this.moveSpd < 0.4 ? 0.45 : 1, rs = st * low * lerp(1, 0.88, ad) * this.s.recoil * 0.0215; this.shots = n + 1; this.cyc = 0;
    this.kp += w.kick * (n ? Math.max(0.52, 1.14 - n * 0.055) : 1.34) * (0.9 + R() * 0.2) * rs; this.ky -= w.side * (w.pat[0] * Math.min(n / 3, 1.2) + Math.sin(n * w.pat[1]) * 0.85 + (R() - 0.5) * 0.7) * rs;
    const vm = this.vm, kk = Math.min(w.kick, 3.6); vm.kz += 0.017 + kk * 0.0135; vm.kv += kk * 0.4; vm.kr += (R() - 0.5) * 0.03 * (0.6 + kk); vm.ksv = (vm.ksv || 0) + (R() - 0.5) * kk * 0.16; vm.flT = w.quiet ? 0 : w.hide ? 0.012 : 0.035; vm.boltT = 1; this.shake = Math.min(this.shake + kk * 0.0021, 0.022);
    if (!w.rocket) { _v.set(0.12, -0.08, -0.35).applyQuaternion(c.quaternion).add(c.position); const r = _q.copy(c.quaternion); const R = { x: 1 - 2 * (r.y * r.y + r.z * r.z), y: 2 * (r.x * r.y + r.z * r.w), z: 2 * (r.x * r.z - r.y * r.w) }; g.fx.casing(_v.x, _v.y, _v.z, R.x, R.y, R.z); }
    _v.set(0.05, -0.05, -0.9).applyQuaternion(c.quaternion).add(c.position); const d = f; void d; if (!w.quiet) g.fx.muzzle(_v.x, _v.y, _v.z, -Math.sin(a.yaw), Math.sin(a.pitch), -Math.cos(a.yaw), w.kick > 1.5 ? 1.3 : 0.8, true); g.noise(a, w.quiet ? (w.hush ? 24 : 42) : w.hush ? 95 : 130); if (w.tube) setTimeout(() => g.audio.ui2('pump', 0.6), 330); if (w.bolt) { setTimeout(() => g.audio.ui2('bolt', 0.75), 420); setTimeout(() => g.audio.ui2('magin', 0.5), 900); }
  }
  interact() { const g = this.g, a = this.a, cp = Math.cos(a.pitch), dx = -Math.sin(a.yaw) * cp, dy = Math.sin(a.pitch), dz = -Math.cos(a.yaw) * cp; let best = null, bs = 0.80; for (const l of g.match.loot) { if (!l.item) continue; const x = l.x - a.x, y = l.y + 0.15 - this.eyeY, z = l.z - a.z, d = Math.hypot(x, y, z); if (d > 2.7) continue; const s = d < 1.1 ? 0.9 : (x * dx + y * dy + z * dz) / d; if (s > bs) { bs = s; best = l; } } if (best) { this.prompt = best; if (this.i.pressed('use')) { this.gesture('loot', 0.62, best.item.k); g.takeLoot(best); } return; } if (this.inv.med > 0 && !this.busy) for (const o of g.actors) { if (!o || o === a || !o.alive || o.team !== a.team || o.veh >= 0 || !g.needsAid(o)) continue; const x = o.x - a.x, z = o.z - a.z, d = Math.hypot(x, z); if (d > 2.3 || Math.abs(o.y - a.y) > 1.6 || (x * dx + z * dz) / (d || 1) < 0.72) continue; this.prompt = this.pAid ||= { aid: null }; this.pAid.aid = o; if (this.i.pressed('use')) { this.act('aid', 1.8); this.busy.who = o; g.audio.ui2('cloth', 0.7); } return; } { const v = g.fleet.door(a, dx, dz); if (v) { const s = g.fleet.freeSeat(v, a); this.prompt = { veh: v, seat: v.K.seats[s].n }; if (this.i.pressed('use')) g.fleet.ask(v, s); } } }
  /** Give an item. Returns the item left behind, if any. */
  receive(it) {
    const v = this.inv, g = this.g; if (it.k === 'w') { const w = WEAPONS[it.w], have = v.slots.findIndex((s) => s && s.w === it.w); if (have >= 0) { v.slots[have].res = Math.min(w.res * 1.5 | 0, v.slots[have].res + w.mag * 2 + (w.rocket ? 1 : 0)); topUp(v.slots[have]); g.ui.toast(`+ ${w.name} ammo`); return null; } const n = w.pistol ? 2 : v.slots[1] ? (v.cur > 1 ? 1 : v.cur) : 1, t = fixAtt(it.w, it.t ?? 0), q = statsFor(it.w, t), old = v.slots[n]; v.slots[n] = { w: it.w, t, mag: it.mag ?? q.mag, res: it.res ?? (w.rocket ? 1 : w.mag * 2), res2: it.res2 ?? Math.min(w.mag, spareOf(it.w, t)) }; const at = attNames(t); g.ui.toast(`${w.name}${at.length ? ' with ' + at.join(', ').toLowerCase() : ''}`); if (n === v.cur) { this.cancel(); this.raise = 0; this.wield(); } else this.swap(n); return old ? { k: 'w', w: old.w, t: old.t, mag: old.mag, res: old.res, res2: old.res2 } : null; }
    if (it.k === 'ammo') { for (const s of v.slots) if (s) { const w = WEAPONS[s.w]; s.res = Math.min(w.res * 1.5 | 0, s.res + (w.rocket ? 1 : w.mag * 2)); topUp(s); } g.ui.toast('Ammunition restocked'); } else if (it.k === 'med') { v.med = Math.min(5, v.med + 1); g.ui.toast('Field dressing'); } else if (it.k === 'plate') { v.plate = Math.min(4, v.plate + 1); g.ui.toast('Armour plate'); } else if (it.k === 'frag') { v.frag = Math.min(4, v.frag + 2); g.ui.toast('Frag grenades'); } else if (it.k === 'smoke') { v.smoke = Math.min(4, v.smoke + 2); g.ui.toast('Smoke grenades'); } else if (it.k === 'charge') { v.charge = Math.min(3, v.charge + 1); g.ui.toast(`Breaching charge · place with ${short('charge')}`); } else if (it.k === 'food') { v.food = Math.min(CAP.food, v.food + 1); g.ui.toast(`Water and rations · ${short('eat')} to eat`); } else if (it.k === 'bags') { v.bags = Math.min(CAP.bags, v.bags + 1); g.ui.toast(`Sandbags · put up with ${short('bags')}`); } else if (it.k === 'wall') { v.wall = Math.min(CAP.wall, v.wall + 1); g.ui.toast(`Gabion wall · put up with ${short('wall')}`); } else if (it.k === 'pack') { if (it.items) for (const q of it.items) this.receive(q); } return null;
  }
  /** What the hands are doing right now, by its name in acts.js, and how far along it is. */
  doing(dt) {
    const b = this.busy; if (b && b.kind !== 'reload') { this.actK = clamp(b.t / b.dur, 0, 1); this.actW = b.what; return b.kind === 'throw' && b.what === 'charge' ? 'toss' : b.kind === 'build' ? b.what : b.kind; }
    const s = this.show; if (!s || b) return this.show = null; s.t += dt; if (s.t >= s.dur) return this.show = null; this.actK = s.t / s.dur; this.actW = s.what; return s.kind;
  }
  /** Camera and weapon follow the simulated body. Runs every drawn frame. */
  view(dt, aspect) {
    const a = this.a, c = this.cam, S = this.s, vm = this.vm; if (!a) return; if (a.veh >= 0 && this.g.fleet.view(this, dt, aspect)) return; this.g.fleet.cab?.hide(); const w = this.inv ? this.wep : statsFor(0), motion = S.reduced ? 0.25 : 1, ads = smooth(0, 1, this.ads);
    // Recoil settles back to where the player was aiming.
    if (this.kp || this.ky) { const q = 1 - Math.exp(-42 * dt), u = this.kp * q, y = this.ky * q; this.kp = this.kp - u < 1e-5 ? 0 : this.kp - u; this.ky = Math.abs(this.ky - y) < 1e-5 ? 0 : this.ky - y; a.pitch = clamp(a.pitch + u, -1.5, 1.5); a.yaw = wrapPi(a.yaw + y); this.recP += u * 0.55; }
    if (this.recP > 1e-5 && this.next < 0.02) { const r = this.recP * (1 - Math.exp(-6.5 * dt)); this.recP -= r; a.pitch -= r; }
    this.eyeY = a.veh >= 0 ? a.y + 1.42 : damp(this.eyeY, a.y + EYE[a.stance], Math.abs(this.eyeY - a.y - EYE[a.stance]) > 1.2 ? 60 : 14, dt); this.landK = damp(this.landK, 0, 9, dt); this.shake = damp(this.shake, 0, 9, dt); this.hurtK = damp(this.hurtK, 0, 8, dt); const t = performance.now() * 0.001, run = clamp(this.moveSpd / 5.8, 0, 1), st = a.sprint ? 2.15 : 1.55, ph = this.dist / st * Math.PI, bob = run * (1 - ads * 0.85) * motion;
    const sh = this.shake * motion; c.position.set(a.x + Math.cos(a.yaw) * this.lean * 0.42, this.eyeY - this.landK + Math.abs(Math.sin(ph)) * 0.03 * bob - Math.abs(this.lean) * 0.06, a.z - Math.sin(a.yaw) * this.lean * 0.42);
    c.rotation.set(a.pitch + (Math.sin(t * 71) * sh) - this.landK * 0.2 + this.hurtK * 0.03 * motion, a.yaw + Math.sin(t * 63) * sh, -this.lean * 0.16 + Math.sin(ph) * 0.004 * bob + this.hurtK * 0.03 * motion); { const k = a.alive ? this.needs.cold * 0.0021 : 0; if (k) { c.rotation.x += Math.sin(t * 21) * k; c.rotation.y += Math.sin(t * 17.3 + 1) * k; } } this.aimQ.copy(c.quaternion);
    if (!this.looking) { this.lkY = damp(this.lkY, 0, 14, dt); this.lkP = damp(this.lkP, 0, 14, dt); if (Math.abs(this.lkY) + Math.abs(this.lkP) < 0.002) this.lkY = this.lkP = 0; } if (this.lkY || this.lkP) c.rotation.set(c.rotation.x + this.lkP, c.rotation.y + this.lkY, c.rotation.z * Math.cos(this.lkY)); this.zk = damp(this.zk, this.zoomKey ? 1 : 0, 13, dt); this.zNow = lerp(1, lerp(1.9, 1.5, ads), this.zk);
    this.fovK = damp(this.fovK, a.sprint && this.moveSpd > 4 ? 1 : 0, a.sprint ? 6 : 10, dt); const hf = S.fov + this.fovK * 5 * motion, base = 2 * Math.atan(Math.tan(hf * 0.00873) / Math.max(aspect, 1.2)) / 0.01745, zoom = lerp(1, this.zm = ads > 0 && this.zm ? damp(this.zm, this.power, 17, dt) : this.power, ads) * this.zNow; c.fov = 2 * Math.atan(Math.tan(base * 0.00873) / zoom) / 0.01745; c.aspect = aspect; if (a.alive) this.g.fleet.glide(c, dt); c.updateProjectionMatrix(); c.updateMatrixWorld();
    // ---- weapon
    const V = vm; V.cam.aspect = aspect; V.cam.fov = aspect < 1.5 ? 64 : 58; V.cam.updateProjectionMatrix(); V.cam.position.copy(c.position); V.cam.quaternion.copy(c.quaternion); V.rig.position.copy(c.position); V.rig.quaternion.copy(this.aimQ); if (!this.inv) return;
    if (this.spawnIntro) {
      // Use the same skinned first-person arm meshes used during gameplay, not CSS stand-ins.
      V.scene.visible = !!V.arms;
      V.gun.visible = false;
      V.flash.visible = false;
      for (const m of [V.hr, V.hl, V.hlp, V.sr, V.sl]) m.visible = false;
      if (V.arms) {
        // Reach immediately, hold the outer temples while the optics power on, then lower.
        this.glassesT = Math.min(1, (this.glassesT || 0) + dt / 3.35);
        const k = this.glassesT;
        const reach = smooth(0.08, 0.48, k) * (1 - smooth(0.76, 0.90, k));
        // The palm surfaces face the player/camera while the fingertips reach the glasses' outer temples.
        const poseL = lie([-0.12, 0, 1], [0, 1, 0], true).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2));
        const poseR = lie([0.12, 0, 1], [0, 1, 0], false).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2));
        const left = V.arms.l, right = V.arms.r;
        if (left.m.parent !== V.rig) V.rig.add(left.m);
        if (right.m.parent !== V.rig) V.rig.add(right.m);
        // Slightly enlarge the real arm meshes for the close-up glasses interaction.
        left.m.scale.setScalar(1.5);
        right.m.scale.setScalar(1.5);
        const lx = lerp(-0.43, -0.205, reach), rx = lerp(0.43, 0.205, reach);
        const y = lerp(-0.78, 0.005, reach);
        const z = lerp(-0.5, -0.64, reach);
        // Place each palm at the matching outer glasses arm, keeping the wrists separated and elbows low.
        V.arms.put(left, left.a, poseL, new THREE.Vector3(lx, y, z), new THREE.Vector3(-0.18, -0.92, 0.12));
        V.arms.put(right, right.a, poseR, new THREE.Vector3(rx, y, z), new THREE.Vector3(0.18, -0.92, 0.12));
        V.arms.show(true, true);
      } else V.scene.visible = false;
      return;
    }
    // Return the real arm meshes to the weapon rig after the glasses are seated.
    if (V.arms) { V.gun.add(V.arms.r.m, V.arms.l.m); V.arms.r.m.scale.setScalar(1); V.arms.l.m.scale.setScalar(1); this.glassesT = 0; }
    if (w.melee) { this.viewKnife(dt, ph, bob, t); return; } const wi = this.slot.w; V.dress(wi, this.slot.t, this.low || this.raise <= 0, this.mode); this.modeT = Math.max(0, (this.modeT || 0) - dt); const G = V.E, m = G.m, b = this.busy, pistol = !!w.pistol, S0 = V.aim(w, dt);
    V.lx = damp(V.lx, 0, 11, dt); V.ly = damp(V.ly, 0, 11, dt); const n2 = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n2; for (let q = 0; q < n2; q++) { V.kv += (-V.kk * 420 || 0) * h; V.kv *= Math.exp(-26 * h); V.kk = (V.kk || 0) + V.kv * h; } V.ksv = (V.ksv || 0) * Math.exp(-20 * dt) - (V.ks || 0) * 260 * dt; V.ks = clamp((V.ks || 0) + V.ksv * dt, -0.06, 0.06); V.kz = damp(V.kz, 0, 15, dt); V.kr = damp(V.kr, 0, 12, dt); V.spr = damp(V.spr || 0, a.sprint && this.moveSpd > 3 && !b ? 1 : 0, 10, dt); const on = this.doing(dt), acts = V.acts; V.lo = damp(V.lo || 0, V.arms ? (on && acts.lowers(on, this.actK) ? 1 : 0) : b && b.kind !== 'reload' ? 1 : 0, 13, dt);
    const rz = smooth(0, 1, this.raise), hip = pistol ? [0.09, -0.125, -0.5] : w.rocket ? [0.13, -0.16, -0.26] : [0.136, -0.134, -0.385], cR = Math.cos(S0[3]), sR = Math.sin(S0[3]), ax = S0[0] * sR - S0[2] * cR, ay = -S0[0] * cR - S0[2] * sR, az = -S0[4] - S0[1]; const k1 = 1 - ads; if (m.hip) for (let k = 0; k < 3; k++) hip[k] += m.hip[k];
    V.gun.position.set(lerp(hip[0], ax, ads) + Math.sin(ph) * 0.011 * bob * k1 - V.lx * 0.32 * (1 - ads * 0.7) - V.spr * 0.04, lerp(hip[1], ay, ads) - Math.abs(Math.cos(ph)) * 0.011 * bob * k1 + V.ly * 0.26 * (1 - ads * 0.7) - (1 - rz) * 0.24 - V.lo * 0.26 - V.spr * 0.055 - this.landK * 0.25 + Math.sin(t * 1.3) * 0.0009 * k1, lerp(hip[2], az, ads) + V.kz * (1 - ads * 0.35) + V.spr * 0.05);
    let rx = -V.ly * 0.6 * (1 - ads * 0.6) + (V.kk || 0) * (1 - ads * 0.78) - (1 - rz) * 0.7 - V.lo * 0.5 - V.spr * 0.16, ry = -V.lx * 0.7 * (1 - ads * 0.6) + V.spr * 0.68 + (V.ks || 0) * (1 - ads * 0.8), rr = -V.lx * 0.9 * k1 + V.kr * k1 + V.spr * 0.22 - this.lean * 0.1 * k1 + S0[3] * ads;
    // Support hand and moving parts, beat by beat.
    const vg = !pistol && V.vgrip, ag = !pistol && V.agrip, wrap = pistol || (!!vg && !(b && b.kind === 'reload')), f = vg ? [0, vg[0] - 0.012, vg[1] - 0.002] : ag ? [m.fore[0], ag[0] - 0.014, ag[1] + 0.012] : m.fore, H = wrap ? V.hlp : V.hl; V.hr.visible = V.sr.visible = V.sl.visible = true; V.hl.visible = !wrap; V.hlp.visible = wrap; H.position.set(f[0], f[1], f[2]); H.rotation.set(0, 0, 0); if (vg && wrap) H.rotation.x = 0.27; else if (ag) H.rotation.x = 0.16; if (pistol) H.position.set(-0.004, -0.002, 0.002); G.mag.position.set(0, G.magY, 0); G.mag.rotation.set(0, 0, 0); G.mag.visible = !w.rocket || this.slot.mag > 0; V.boltT = damp(V.boltT || 0, 0, w.tube ? 5 : 30, dt); G.bolt.position.z = w.bolt ? 0 : w.tube ? Math.sin(clamp((1 - V.boltT) * 1.02, 0, 1) * Math.PI) * 0.085 * (V.boltT > 0.01 ? 1 : 0) : V.boltT * (w.wheel ? 0.006 : pistol ? 0.035 : 0.05); if (pistol && !w.wheel && this.slot.mag === 0 && !b) G.bolt.position.z = 0.035; const R = this.rl; R.tap = R.a = R.b = R.u = R.drop = R.rot = R.pull = R.dz = 0; if (w.tube && V.boltT > 0.01) { H.position.z += G.bolt.position.z; R.dz = G.bolt.position.z; }
    // Bolt action: the firing hand leaves the grip, throws the bolt and comes back.
    let hrx = 0, hry = 0, hrz = 0, turn = 0; const kn = this.kn; if (w.bolt && this.cyc < 1.3 && !b) { const c = this.cyc, on = smooth(0.26, 0.42, c) * (1 - smooth(1.02, 1.24, c)), up = smooth(0.4, 0.5, c) * (1 - smooth(0.9, 0.99, c)), z = smooth(0.5, 0.66, c) * (1 - smooth(0.74, 0.9, c)) * 0.082, K = m.knob; this.throwBolt(G, m, up, z); if (K) { hrx = on * (kn[0] + 0.012); hry = on * (kn[1] + 0.004); hrz = on * (kn[2] + 0.03); } else { hrx = on * 0.05; hry = on * (0.075 + up * 0.012); hrz = on * 0.03 + z * on; } turn = on; rr += on * 0.17 * k1; rx += on * 0.05 * k1; } else if (w.bolt) { G.bolt.position.x = G.bolt.position.y = 0; G.bolt.rotation.z = 0; }
    if (b && b.kind === 'reload') {
      const k = b.t / b.dur, T = m.magAt; const cant = V.arms ? 1 : 0, rkn = cant && b.empty && !w.tube && G.H.k, p0 = rkn ? 0.6 : 0.8, u0 = bump(k, 0.02, 0.17, p0, rkn ? 0.72 : 0.98), u1 = bump(k, 0.02, 0.17, 0.82, 0.98);
      // The gun comes up and turns its left side to the eye, so the magazine well is in the picture; for a handle on the right it rolls back the other way.
      if (cant) { rx += (pistol ? 0.42 : 0.3) * u1; rr -= (pistol ? 0.5 : 0.62) * u0; ry += (pistol ? 0.3 : 0.26) * u1; V.gun.position.y += (pistol ? 0.05 : 0.055) * u1; V.gun.position.x -= (pistol ? 0.03 : 0.045) * u1; V.gun.position.z -= (pistol ? 0.02 : 0.05) * u1; if (rkn) { const on = smooth(0.64, 0.74, k) * (1 - smooth(0.9, 0.98, k)), r = m.knob; rr += on * 0.42; if (r) this.throwBolt(G, m, smooth(0.73, 0.77, k) * (1 - smooth(0.87, 0.9, k)), (smooth(0.76, 0.81, k) - smooth(0.82, 0.87, k)) * 0.082); else { G.bolt.position.z = (smooth(0.75, 0.81, k) - smooth(0.82, 0.86, k)) * 0.06; kn[0] = rkn[0]; kn[1] = rkn[1]; kn[2] = rkn[2] + G.bolt.position.z; } turn = on; } }
      else { rx += 0.24 * u1; rr += (pistol ? 0.25 : 0.42) * u1; ry += 0.12 * u1; V.gun.position.y -= 0.018 * u1; V.gun.position.x -= 0.03 * u1; }
      if (w.tube) { const c2 = ((b.t - 0.3) / 0.42) % 1, p = b.t < 0.3 ? smooth(0, 0.3, b.t) : k > 0.93 ? 1 - smooth(0.93, 1, k) : 1, u = Math.sin(clamp(c2, 0, 1) * Math.PI); H.position.set(lerp(f[0], -0.02, p), lerp(f[1], -0.05 - (1 - u) * 0.12, p), lerp(f[2], -0.07 + (1 - u) * 0.05, p)); H.rotation.set(-0.5 * p, 0, 0); R.b = 3; R.u = p; R.x = -0.02; R.y = -0.05 - (1 - u) * 0.12; R.z = -0.07 + (1 - u) * 0.05; } else {
        const hk = G.H, rk = hk.k, e2 = b.empty && !!(rk || hk.b), o0 = e2 ? 0.12 : 0.16, o1 = e2 ? 0.18 : 0.24, i0 = e2 ? 0.46 : 0.6, i1 = e2 ? 0.56 : 0.73, back = e2 ? 0.68 : 0.95; const gx = T[0] - 0.01, gy = T[1] - 0.055, gz = T[2] + 0.005; let hx, hy, hz, drop = 0; const D = m.drop || MAGOUT;
        if (k < o0) { const u = smooth(0, o0, k); R.b = 1; R.u = u; hx = lerp(H.position.x, gx, u); hy = lerp(H.position.y, gy, u); hz = lerp(H.position.z, gz, u); } else if (k < i1) { R.a = R.b = 1; drop = k < o1 ? smooth(o0, o1 + 0.06, k) : k < i0 ? 1 : 1 - smooth(i0, i1, k); drop = k < i0 ? smooth(o0, o1 + 0.07, k) : drop; hx = gx + D[0] * drop; hy = gy + D[1] * drop; hz = gz + D[2] * drop; } else if (e2 && k < 0.92) { const u = smooth(i1, back, k), v = smooth(0.74, 0.82, k) - smooth(0.82, 0.87, k); R.a = 1; R.b = rk ? 0 : 2; R.u = u; R.pull = rk || hk.tap ? 0 : v * 0.06; R.tap = hk.tap ? 1 - smooth(0.72, 0.79, k) + smooth(0.82, 0.88, k) : 0; const bx = pistol ? 0 : -0.035, by = pistol ? 0.065 : 0.055, bz = (pistol ? 0.03 : -0.06) + v * 0.07; hx = lerp(gx, bx, u); hy = lerp(gy, by, u); hz = lerp(gz, bz, u); if (!turn) G.bolt.position.z = v * 0.06; } else { const s0 = e2 ? 0.9 : i1, u = smooth(s0, 1, k); R.a = e2 ? (rk ? 0 : 2) : 1; R.b = 0; R.u = u; hx = lerp(e2 ? 0.02 : gx, H.position.x, u); hy = lerp(e2 ? 0.05 : gy, H.position.y, u); hz = lerp(e2 ? -0.05 : gz, H.position.z, u); }
        H.position.set(hx, hy, hz); R.D = D; R.T = T; R.drop = drop; R.rot = w.wheel ? 0 : drop * 0.35; if (w.wheel) R.drop = drop * 0.5; G.mag.position.set(D[0] * drop, G.magY + D[1] * drop, D[2] * drop); G.mag.rotation.x = drop * 0.35; if (w.wheel) { G.mag.position.set(-0.038 * drop, -0.012 * drop, 0); G.mag.rotation.x = 0; } if (w.rocket) G.mag.visible = k > 0.35; }
    }
    // Parts that ride on something that moves
    if (pistol && !w.wheel && V.fit[0]) V.fit[0].position.z = m.mount.o[1] + G.bolt.position.z;
    const hr = m.hipR || HIPR, hk = k1 * (1 - V.spr) * (pistol || w.rocket ? 0.4 : 1); rx += hr[0] * hk; ry += hr[1] * hk; rr += hr[2] * hk; V.gun.rotation.set(rx, ry, rr, 'XYZ');
    if (V.arms) { // the elbows stay by the body while the gun turns
      _q.copy(V.gun.quaternion).invert(); if (pistol) { this.elL.set(-0.2, -0.8, -0.2); this.elR.set(0.26, -0.8, -0.14); } else { this.elL.set(-0.2, -0.56, -0.06); this.elR.set(lerp(0.36, 0.2, ads), lerp(-0.58, -0.8, ads), lerp(0.1, -0.36, ads)); } this.elL.sub(V.gun.position).applyQuaternion(_q); this.elR.sub(V.gun.position).applyQuaternion(_q);
      const sx = Math.sin(ph) * 0.008 * bob - V.lx * 0.22, sy = V.ly * 0.2 - Math.abs(Math.cos(ph)) * 0.008 * bob; acts.step(dt, on, this.actK, this.actW, V.gun, sx, sy); const h = G.H, u = vg ? HOLDS.vg : ag ? HOLDS.ag : h; R.m = h.m; R.hb = h.b; if (vg || ag) { R.at[1] = (vg || ag)[0]; R.at[2] = (vg || ag)[1]; } else R.at[1] = R.at[2] = 0; V.arms.show(true, true); V.arms.fire(h.r, turn, kn, this.elR, true, pistol ? 0 : ads); V.arms.help(u.l, R, this.elL); acts.hold(V.arms, V.gun, sx, sy); V.hr.visible = V.sr.visible = V.sl.visible = V.hl.visible = V.hlp.visible = false; }
    let hrt = 0; if (m.hold) { const o = m.hold, u = 1 - turn; hrx += o[0] * u; hry += o[1] * u; hrz += o[2] * u; hrt = o[3] * u; }
    V.hr.position.set(hrx, hry, hrz); V.hr.rotation.set(-0.5 * turn - hrt, 0, -0.5 * turn); V.sr.position.set(0.012 + hrx, -0.05 + hry, 0.062 + hrz); _v.set(0.2, -0.34, 0.42).normalize(); V.sr.quaternion.setFromUnitVectors(DOWN, _v); V.sl.position.set(H.position.x + (pistol ? -0.026 : -0.012), H.position.y - 0.05, H.position.z + (pistol ? 0.06 : 0.05)); _v.set(-0.26 - H.position.x, -0.42 - H.position.y, 0.34 - H.position.z).normalize(); V.sl.quaternion.setFromUnitVectors(DOWN, _v);
    V.flT -= dt; V.flash.visible = V.flT > 0; if (V.flash.visible) { V.flash.position.set(m.muzzle[0], m.muzzle[1], V.muzZ - 0.02); V.flash.rotation.z = V.flT * 900 % 6.28; const q = (w.kick > 1.5 ? 1.25 : 0.85) * lerp(1, 0.6, ads); V.flash.scale.set(q, q, q); } this.scoped = !!w.scope && this.ads > 0.86 && !this.modeT; V.scene.visible = !this.scoped; V.gun.visible = a.alive;
    V.wear(a.look, this.g.teamCol(a.team)); void U; void L;
  }
  /** A turning bolt, up 0 to 1 and z back; kn gets where its knob is. */
  throwBolt(G, m, up, z) { const K = m.knob, kn = this.kn; G.bolt.position.z = z; if (K) { const th = up * 1.05, s = Math.sin(th), q = Math.cos(th), y = K[1] - m.axis; G.bolt.rotation.z = th; G.bolt.position.x = m.axis * s; G.bolt.position.y = m.axis * (1 - q); kn[0] = K[0] * q - y * s; kn[1] = m.axis + K[0] * s + y * q; kn[2] = K[2] + z; } else { G.bolt.position.y = up * 0.01; kn[0] = 0.038; kn[1] = 0.071 + up * 0.012; kn[2] = z; } }
  /** The knife in the right hand, low and ready. A strike runs through a few poses and back to rest. */
  viewKnife(dt, ph, bob, t) {
    const V = this.vm, a = this.a, b = this.busy, c = this.cut; V.dress(KNIFE, 0, this.low || this.raise <= 0); V.lx = damp(V.lx, 0, 11, dt); V.ly = damp(V.ly, 0, 11, dt); V.kz = V.kr = V.kk = V.kv = V.ks = V.ksv = 0; V.spr = damp(V.spr || 0, a.sprint && this.moveSpd > 3 && !b && !c ? 1 : 0, 10, dt); const on = this.doing(dt), acts = V.acts; V.lo = damp(V.lo || 0, V.arms ? (on && acts.lowers(on, this.actK) ? 1 : 0) : b ? 1 : 0, 13, dt);
    const o = V.kp ||= new Float32Array(6); if (!c) o.set(REST); else { const K = c.heavy ? THRUST : c.side > 0 ? FORE : BACK; let i = 0; while (i < K.length - 2 && c.t > K[i + 1][0]) i++; const p = K[i], q = K[i + 1], k = clamp((c.t - p[0]) / (q[0] - p[0]), 0, 1), e = q[2] ? k * k * (2.2 - 1.2 * k) : k * k * (3 - 2 * k); for (let j = 0; j < 6; j++) o[j] = lerp(p[1][j], q[1][j], e); }
    const rz = smooth(0, 1, this.raise), sw = Math.sin(ph); V.gun.position.set(o[0] + sw * 0.012 * bob - V.lx * 0.3 - V.spr * 0.015, o[1] - Math.abs(Math.cos(ph)) * 0.012 * bob + V.ly * 0.24 - (1 - rz) * 0.26 - V.lo * 0.28 - V.spr * (0.035 - sw * 0.022) - this.landK * 0.25 + Math.sin(t * 1.3) * 0.0011, o[2] + V.spr * (0.03 + sw * 0.045));
    V.gun.rotation.set(o[3] - V.ly * 0.6 + (1 - rz) * 0.9 + V.spr * 0.32 - V.lo * 0.4, o[4] - V.lx * 0.7 + V.spr * 0.12, o[5] - V.lx * 0.8 - this.lean * 0.1 + V.spr * 0.1, 'XYZ');
    const G = V.E; G.mag.position.set(0, G.magY, 0); G.mag.rotation.set(0, 0, 0); G.mag.visible = true; G.bolt.position.set(0, 0, 0); V.hl.visible = V.hlp.visible = V.sl.visible = false; V.hr.visible = V.sr.visible = true; V.hr.position.set(0, 0, 0); V.hr.rotation.set(0, 0, 0); V.sr.position.set(0.01, -0.044, 0.056);
    // The forearm comes from the shoulder, whatever the wrist is doing.
    _q.copy(V.gun.quaternion).invert(); _v.set(0.3, -0.56, 0.06).sub(V.gun.position).normalize().applyQuaternion(_q); V.sr.quaternion.setFromUnitVectors(DOWN, _v); if (V.arms) { const sx = sw * 0.008 * bob - V.lx * 0.22, sy = V.ly * 0.2; acts.step(dt, on, this.actK, this.actW, V.gun, sx, sy); V.arms.show(true, acts.busy('l')); V.arms.fire(HOLDS[WEAPONS[KNIFE].id].r, 0, null, _v, false, 0.3); if (acts.busy('l')) V.arms.idle(V.arms.l, V.gun); acts.hold(V.arms, V.gun, sx, sy); V.hr.visible = V.sr.visible = false; } V.flT = 0; V.flash.visible = false; this.scoped = false; V.scene.visible = true; V.gun.visible = a.alive; V.wear(a.look, this.g.teamCol(a.team));
  }
}
/** Which way a magazine leaves the gun, unless the gun says otherwise. */
const MAGOUT = [-0.05, -0.3, 0.1];
/** Knife poses: right, up, back, then turns about those axes. Each key is [seconds, pose, 1 if it whips]. */
/** How a long gun lies at the hip: pitch, yaw toward the middle, lean. */
export const HIPR = [0, 0.085, 0.035];
const REST = [0.15, -0.135, -0.4, -0.72, 0.3, 0.16];
const FORE = [[0, REST], [0.07, [0.22, -0.08, -0.4, -0.3, -0.1, -0.35]], [0.15, [0.0, -0.12, -0.47, -0.7, 0.45, 0.6], 1], [0.21, [-0.14, -0.19, -0.43, -0.85, 0.75, 0.8]], [0.44, REST]];
const BACK = [[0, REST], [0.07, [-0.1, -0.09, -0.42, -0.6, 0.8, 0.8]], [0.15, [0.07, -0.11, -0.47, -0.72, 0.3, 0.15], 1], [0.21, [0.22, -0.17, -0.42, -0.65, -0.12, -0.25]], [0.44, REST]];
const THRUST = [[0, REST], [0.17, [0.17, -0.15, -0.31, -0.85, 0.2, 0.2]], [0.28, [0.05, -0.1, -0.6, -1.0, 0.12, 0.3], 1], [0.4, [0.055, -0.11, -0.58, -0.98, 0.12, 0.34]], [0.86, REST]];
/** Where a swing reaches, as slopes off the line of sight. */
const FAN = [[0, 0], [-0.12, 0], [0.12, 0], [0, -0.16], [-0.28, -0.05], [0.28, -0.05], [0, -0.4], [0, 0.18], [-0.2, -0.3], [0.2, -0.3], [0, -0.75]];
const bump = (k, a, b, c, d) => smooth(a, b, k) * (1 - smooth(c, d, k));
