// A smartwatch on the left arm. Raise it to read it; click to change the page.
// The screen is a page element laid over the watch's glass, as the menus are over the tablet.
import * as THREE from 'three';
import { Parts, M } from './weapons.js';
import { forearm, lie } from './hands.js';
import { quadMatrix } from './tablet.js';
import { arenaMode } from './match.js';

const TAU = Math.PI * 2;
const APPS = ['WATCH', 'MAP', 'SQUAD', 'COMMAND', 'ALERTS', 'VITALS'], ZOOM = [60, 140, 320];
const SW = 0.05, SH = 0.062, FRONT = 0.0074, PW = 360, PH = 446; // glass and page size
const TITAN = [0.2, 0.19, 0.175], DARK = [0.012, 0.013, 0.015], GLASS = [0.003, 0.004, 0.005], RUBBER = [0.022, 0.025, 0.018], ORANGE = [0.6, 0.16, 0.01];
// Where the hand goes when the watch is raised (camera space): back of the hand to the eye, fingers to the right.
const AT = new THREE.Vector3(0.068, -0.012, -0.22), TURN = lie([0, -0.12, -1], [1, 0.14, -0.08], true), ELBOW = new THREE.Vector3(-1, -0.38, 0.22).normalize();
const EASY = [0, 22, 30, 18, 0, 24, 34, 18, -1, 28, 36, 20, -3, 30, 38, 22, -8, 16, 8, 12];
const _m = new THREE.Matrix4(), _o = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _t = new THREE.Vector3(), _e = new THREE.Vector3(), _q = new THREE.Quaternion(), _i = new THREE.Quaternion(), _0 = new THREE.Vector3(), _a = new Float32Array(20);

export class Watch {
  constructor() { this.open = false; this.k = 0; this.mode = 0; this.group = null; this.el = null; this.at = 0; this.drawn = -1; this.log = []; this.unread = 0; this.sel = 0; this.zoom = 1; this.tap = 0; this.slide = 0; }
  /** While the watch is up, the wheel moves through apps and commands and the left button presses. */
  _hook(P) {
    this.P = P;
    P.watchKeys = (free, down) => {
      const i = P.i, a = P.a, can = free && !down && a.veh < 0 && !P.busy && P.swapTo < 0 && !a.sprint && P.ads < 0.05 && !P.g.ui.shopOpen;
      if (!can || i.mbHit[2]) this.open = false;
      if (can && i.pressed('watch')) { this.open = !this.open; P.g.audio.ui2('cloth', 0.5); }
      if (!this.open) return;
      if (i.wheel) this._scroll(Math.sign(i.wheel));
      if (i.mbHit[0]) this._press(P);
      i.wheel = 0; i.mb[0] = i.mbHit[0] = false; P.fireBuf = P.burstLeft = 0;
    };
    const ui = P.g.ui, log = (text) => { this.log.unshift({ text, at: new Date() }); this.log.length = Math.min(this.log.length, 7); this.unread++; this.drawn = -1; };
    for (const k of ['toast', 'banner']) { const f = ui[k].bind(ui); ui[k] = (...v) => { log(k === 'banner' ? v[0] : v[0]); return f(...v); }; }
  }
  _orders(P) {
    const M = P.g.match, list = [['Follow me', 'follow'], ['Hold my aim point', 'hold']];
    if (!arenaMode(M.modeId)) M.sectors.forEach((q, k) => list.push([`Take ${'ABC'[k]}: ${q.name}`, 'attack', { s: k }]));
    list.push(['Act on your own', 'free']); return list;
  }
  _scroll(d) {
    if (APPS[this.mode] === 'COMMAND') { const n = this._orders(this.P).length, k = this.sel + d; if (k >= 0 && k < n) { this.sel = k; this.drawn = -1; this.tap = 0.5; return; } }
    this.mode = (this.mode + d + APPS.length) % APPS.length; this.slide = d; this.sel = 0; this.tap = 1; this.P.g.audio.ui2('ui', 0.3);
  }
  _press(P) {
    const g = P.g, app = APPS[this.mode]; this.tap = 1; this.drawn = -1; g.audio.ui2('ui', 0.5);
    if (app === 'MAP') this.zoom = (this.zoom + 1) % ZOOM.length;
    else if (app === 'ALERTS') { this.log.length = 0; }
    else if (app === 'COMMAND') {
      const [name, k, o] = this._orders(P)[this.sel]; let at = o;
      if (k === 'hold') { const p = g.ui.aim(); if (!p) { g.ui.toast('Aim at the ground first'); return; } at = { x: Math.round(p[0]), z: Math.round(p[2]) }; }
      g.order(k, at); g.ui.toast(`Squad: ${name}`);
    } else this._scroll(1);
  }

  /** The arm's own size where a watch sits, so that it goes round the sleeve or glove and not through it. */
  _fit(H) {
    const c = H.joints[15]; let a = 9, b = -9, d = 9, e = -9;
    for (let i = 0; i < H.n * 3; i += 3) { const y = H.pos[i + 1] - c[1]; if (y < 0.012 || y > 0.065) continue; a = Math.min(a, H.pos[i]); b = Math.max(b, H.pos[i]); d = Math.min(d, H.pos[i + 2]); e = Math.max(e, H.pos[i + 2]); }
    if (a > b) { a = c[0] - 0.024; b = c[0] + 0.024; d = c[2] - 0.033; e = c[2] + 0.033; }
    return { y: c[1] + 0.036, x: (a + b) / 2, z: (d + e) / 2, rx: (b - a) / 2 + 0.0015, rz: (e - d) / 2 + 0.0015 };
  }

  _build(V) {
    if (this.group) { this.group.removeFromParent(); this.group.traverse((o) => { if (o.isMesh) { V.gfx?.drop(o.geometry); o.geometry.dispose(); } }); }
    const F = this.F = this._fit(V.arms.H), g = this.group = new THREE.Group(); g.matrixAutoUpdate = false; this.arm = V.arms;
    const p = new Parts(), W = SW + 0.008, H = SH + 0.008;
    p.box(W, H, 0.011, 0, 0, 0, TITAN, M.STEEL, { b: 0.005 }); // brushed case
    p.box(W - 0.004, H - 0.004, 0.003, 0, 0, 0.0052, DARK, M.POLY, { b: 0.0014 }); // bezel
    p.box(SW + 0.001, SH + 0.001, 0.001, 0, 0, 0.0068, GLASS, M.STEEL);
    p.cyl(0.0058, 0.005, W / 2 + 0.002, 0.015, 0, TITAN, M.STEEL, { ry: Math.PI / 2, n: 24 }); // crown
    p.cyl(0.0042, 0.0056, W / 2 + 0.002, 0.015, 0, DARK, M.POLY, { ry: Math.PI / 2, n: 24 });
    p.box(0.004, 0.018, 0.005, W / 2 + 0.001, -0.009, 0, ORANGE, M.PAINT, { b: 0.0018 }); // action button
    for (let i = -2; i <= 2; i++) p.box(0.0016, 0.0022, 0.0022, -W / 2 - 0.0002, i * 0.004, 0, DARK, M.POLY); // speaker
    for (const x of [-1, 1]) for (const y of [-1, 1]) p.cyl(0.0014, 0.001, x * (W / 2 - 0.004), y * (H / 2 - 0.0022), 0.0068, TITAN, M.STEEL, { rx: Math.PI / 2, n: 8 });
    for (let i = 0; i < 44; i++) { const t = i / 44 * TAU, sn = Math.sin(t), cs = Math.cos(t), len = TAU * Math.max(F.rx, F.rz) / 44 * 1.18; if (cs > 0.93) continue; const q = new THREE.BoxGeometry(i % 4 ? 0.032 : 0.035, len, 0.0038); q.rotateX(-Math.atan2(F.rx * sn, F.rz * cs)); q.translate(0, F.rz * sn, -F.rx - 0.0055 + F.rx * cs); p.put(q, RUBBER, M.POLY); }
    const m = new THREE.Mesh(p.build(), V.mat); m.frustumCulled = false; g.add(m); V.gfx?.hold(m.geometry);
    V.arms.l.m.add(g); V.grown = true;
  }

  /** Runs after the arms have been placed for this frame. */
  update(P, dt) {
    if (this.P !== P) this._hook(P);
    this.tap = Math.max(0, this.tap - dt * 5); this.slide *= Math.exp(-14 * dt);
    const V = P.vm, A = V.arms, a = P.a, can = !!(a?.alive && a.veh < 0 && P.inv);
    if (!can) this.open = false;
    this.k = Math.max(0, Math.min(1, this.k + (this.open ? dt : -dt) / 0.24));
    if (!can) { this._hide(); return; }
    if (!A) { this._read(P); return; } // no arm model: the readout alone
    if (this.arm !== A || this.group.parent !== A.l.m) this._build(V);
    const k = this.k * this.k * (3 - 2 * this.k), L = A.l;
    if (k > 0) {
      if (!L.m.visible) A.idle(L, V.gun);
      // From wherever the hand is now, in the camera's space, to the watch pose.
      _t.copy(L.m.position); _q.copy(L.m.quaternion); if (L.m.parent === V.gun) { _t.applyQuaternion(V.gun.quaternion).add(V.gun.position); _q.premultiply(V.gun.quaternion); }
      _t.lerp(AT, k); _t.y += Math.sin(k * Math.PI) * 0.018 - Math.sin(this.tap * Math.PI) * 0.004; _q.slerp(TURN, k); for (let i = 0; i < 20; i++) _a[i] = L.a[i] + (EASY[i] - L.a[i]) * k;
      V.rig.add(L.m); A.put(L, _a, _q, _t, _e.copy(ELBOW), 1.08); L.m.visible = true;
      V.gun.position.x += 0.09 * k; V.gun.position.y -= 0.085 * k; // the gun drops out of the way
    }
    // Sit the watch on the forearm, in the arm's own space, so it goes wherever the arm goes.
    const F = this.F; forearm(A.H, L.w, _i, _0, true, _m);
    _o.set(F.x - F.rx - 0.004, F.y, F.z).applyMatrix4(_m); _z.set(F.x - F.rx - 1, F.y, F.z).applyMatrix4(_m).sub(_t.set(F.x - F.rx, F.y, F.z).applyMatrix4(_m)).normalize();
    _x.set(F.x, F.y - 1, F.z).applyMatrix4(_m).sub(_t.set(F.x, F.y, F.z).applyMatrix4(_m)).normalize(); _x.addScaledVector(_z, -_x.dot(_z)).normalize(); _y.crossVectors(_z, _x);
    this.group.matrix.makeBasis(_x, _y, _z).setPosition(_o); this.group.matrixWorldNeedsUpdate = true;
    this._read(P);
  }

  /** Draws the page a few times a second and lays it over the glass. */
  _read(P) {
    const g = P.g, hidden = g.ui.modal || g.free || g.state !== 'play';
    if (hidden || this.k < 0.6) { this._hide(); return; }
    if (!this.el) { const e = this.el = document.createElement('canvas'); e.width = PW; e.height = PH; e.style.cssText = `position:fixed;left:0;top:0;width:${PW}px;height:${PH}px;transform-origin:0 0;pointer-events:none;z-index:5;border-radius:40px;box-shadow:0 0 22px rgba(120,220,180,.16)`; document.getElementById('ui').append(e); }
    const now = performance.now(); if (this.mode !== this.drawn || Math.abs(this.slide) > 0.01 || now - this.at > 150) { this.drawn = this.mode; this.at = now; this._draw(P); }
    let t;
    if (P.vm.arms) { // the four corners of the glass, on screen
      const V = P.vm; V.rig.updateMatrixWorld(true); V.cam.updateMatrixWorld();
      t = quadMatrix(PW, PH, [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([x, y]) => { _o.set(x * SW / 2, y * SH / 2, FRONT).applyMatrix4(this.group.matrixWorld).project(V.cam); return [(_o.x * 0.5 + 0.5) * innerWidth, (0.5 - _o.y * 0.5) * innerHeight]; }));
    } else t = `translate(${innerWidth * 0.3 - PW / 2}px, ${innerHeight / 2 - PH / 2}px)`; // no arm model: the screen alone
    this.el.style.transform = t; this.el.style.opacity = Math.min(1, (this.k - 0.6) / 0.3); this.el.style.display = '';
  }

  _draw(P) {
    const c = this.el.getContext('2d'), g = P.g, a = P.a, M = g.match, app = APPS[this.mode], d = new Date(), two = (n) => String(n).padStart(2, '0');
    const text = (t, x, y, size = 17, col = '#c9d0c8', align = 'left', w = 600) => { c.fillStyle = col; c.font = `${w} ${size}px Inter,sans-serif`; c.textAlign = align; c.fillText(t, x, y, 332); };
    const box = (x, y, w, h, col, r = 12) => { c.fillStyle = col; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
    const mates = M.modeId === 'ffa' ? [] : g.actors.filter((o) => o && o !== a && o.team === a.team);
    const far = (o) => Math.round(Math.hypot(o.x - a.x, o.z - a.z));
    c.clearRect(0, 0, PW, PH); box(0, 0, PW, PH, '#050807', 40);
    text(`${two(d.getHours())}:${two(d.getMinutes())}`, 24, 34, 17, '#f3f1ea'); text(`${g.net ? '▮▮▮ NET' : '▮▮▮ SOLO'}  87%`, 336, 34, 14, '#9fd28a', 'right');
    APPS.forEach((_, i) => box(130 + i * 18, 46, i === this.mode ? 14 : 7, 6, i === this.mode ? '#e9a23b' : '#3a4440', 3));
    c.save(); c.translate(this.slide * 90, 0); text(app, 24, 80, 15, '#e9a23b');
    if (app === 'WATCH') {
      text(`${two(d.getHours())}:${two(d.getMinutes())}`, 180, 176, 98, '#f6f4ee', 'center', 300);
      text(d.toDateString().toUpperCase(), 180, 208, 17, '#8d998f', 'center');
      const t = Math.max(0, Math.ceil(M.t)); box(16, 228, 328, 58, '#121a17'); text('MATCH', 30, 263, 14, '#8d998f'); text(`${Math.floor(t / 60)}:${two(t % 60)}`, 330, 268, 30, '#e9c56b', 'right');
      const o = g.ui.el.obj; box(16, 294, 328, 82, '#121a17'); text(o?.firstChild.textContent || 'No objective', 30, 325, 19, '#f3f1ea'); text(o?.lastChild.textContent || '', 30, 354, 14, '#8d998f');
      text(this.unread ? `● ${this.unread} new alerts` : 'No new alerts', 180, 408, 15, this.unread ? '#e9a23b' : '#66716a', 'center');
    } else if (app === 'MAP') {
      const R = ZOOM[this.zoom], cx = 180, cy = 250, k = 150 / R, base = g.ui.base;
      c.beginPath(); c.arc(cx, cy, 150, 0, TAU); c.save(); c.clip(); c.translate(cx, cy); c.rotate(a.yaw);
      if (base) { const n = base.width / 920; c.drawImage(base, (a.x - R + 460) * n, (a.z - R + 460) * n, 2 * R * n, 2 * R * n, -150, -150, 300, 300); c.fillStyle = 'rgba(4,14,10,.4)'; c.fillRect(-220, -220, 440, 440); }
      const dot = (x, z, col, r, t) => { let X = (x - a.x) * k, Y = (z - a.z) * k; const l = Math.hypot(X, Y); if (l > 138) { X *= 138 / l; Y *= 138 / l; } box(X - r, Y - r, r * 2, r * 2, col, r); if (t) { c.save(); c.translate(X, Y); c.rotate(-a.yaw); text(t, 0, 5, 13, '#08100c', 'center'); c.restore(); } };
      if (!arenaMode(M.modeId)) M.sectors.forEach((q, i) => dot(q.x, q.z, q.owner < 0 ? '#eee' : q.owner === a.team ? '#8ecbe0' : '#f0834f', 11, 'ABC'[i]));
      if (M.hill) dot(M.hill.x, M.hill.z, '#e9c56b', 11, 'H');
      M.dom?.forEach((q, i) => dot(q.x, q.z, q.owner < 0 ? '#eee' : q.owner === a.team ? '#8ecbe0' : '#f0834f', 11, 'ABC'[i]));
      mates.forEach((o) => o.alive && dot(o.x, o.z, '#8ecbe0', 6));
      c.restore(); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(cx, cy - 11); c.lineTo(cx + 8, cy + 9); c.lineTo(cx - 8, cy + 9); c.fill();
      text(`${R} m  •  click to zoom`, 180, 426, 14, '#8d998f', 'center');
    } else if (app === 'SQUAD') {
      if (!mates.length) text('No squad in this mode', 180, 220, 18, '#8d998f', 'center');
      mates.slice(0, 5).forEach((o, i) => { const y = 94 + i * 66; box(16, y, 328, 58, '#121a17'); box(28, y + 23, 12, 12, o.alive ? '#9fd28a' : '#e0584a', 6); text(o.name, 52, y + 26, 18, '#f3f1ea'); text(o.alive ? `${far(o)} m` : 'DOWN', 330, y + 36, 18, o.alive ? '#8ecbe0' : '#e0584a', 'right'); text(o.human ? 'PLAYER' : 'AI', 52, y + 46, 12, '#66716a'); });
    } else if (app === 'COMMAND') {
      this._orders(P).forEach(([n], i) => { const y = 94 + i * 50, on = i === this.sel; box(16, y, 328, 44, on ? '#e9a23b' : '#121a17'); text(n, 30, y + 28, 17, on ? '#130d03' : '#dfe4de'); });
      text('wheel to choose, click to send', 180, 426, 13, '#66716a', 'center');
    } else if (app === 'ALERTS') {
      this.unread = 0; if (!this.log.length) text('Nothing received', 180, 220, 18, '#8d998f', 'center');
      this.log.slice(0, 6).forEach((q, i) => { const y = 94 + i * 55; box(16, y, 328, 49, '#121a17'); text(`${two(q.at.getHours())}:${two(q.at.getMinutes())}`, 30, y + 18, 12, '#e9a23b'); text(q.text, 30, y + 39, 14); });
    } else {
      const hp = Math.max(0, Math.ceil(a.hp)); text(`✚ ${hp}`, 180, 160, 66, hp < 35 ? '#e0584a' : '#b9d63c', 'center');
      const v = P.inv, N = P.needs, st = (h, b) => (b ? 'FRACTURE' : h > 0 ? 'HURT' : 'OK');
      [['Bleeding', a.bleed || 'No'], ['Arms / legs', `${st(a.armHurt, a.armBrk)} / ${st(a.legHurt, a.legBrk)}`], ['Water / food / warmth', [N.water, N.food, N.warm].map(Math.ceil).join(' / ')], ['Armour', Math.round(a.armor || 0)], ['Dressings / plates', `${v.med || 0} / ${v.plate || 0}`], ['Frag / smoke / charge', `${v.frag || 0} / ${v.smoke || 0} / ${v.charge || 0}`]]
        .forEach(([n, x], i) => { const y = 190 + i * 40; box(16, y, 328, 34, '#121a17', 8); text(n, 28, y + 22, 14, '#8d998f'); text(String(x), 332, y + 23, 15, '#f3f1ea', 'right'); });
    }
    c.restore();
    const gl = c.createLinearGradient(0, 0, PW, PH * 0.7); gl.addColorStop(0, 'rgba(255,255,255,.11)'); gl.addColorStop(0.38, 'rgba(255,255,255,.02)'); gl.addColorStop(0.39, 'rgba(255,255,255,0)'); box(0, 0, PW, PH, gl, 40);
  }

  /** Put it away at once: a menu has opened, or the match is gone. */
  shut() { this.open = false; this.k = 0; this._hide(); }

  _hide() { if (this.el) this.el.style.display = 'none'; }
}
