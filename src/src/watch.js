// The wrist watch. Press its key to lift the left wrist; the mouse works it.
// Its own space: x to the right, y up, z out of the face. Life size, in metres.
import * as THREE from 'three';
import { Parts, M } from './weapons.js';
import { lie } from './hands.js';
import { quadMatrix } from './tablet.js';
import { smooth } from './core.js';

/** The glass: width, height and how far proud of the middle of the case. */
const SW = 0.04, SZ = 0.0075, SIZE = 300;
/** Fingers loosely closed. */
const FIST = [2, 36, 44, 26, 0, 42, 50, 30, -2, 46, 54, 32, -4, 50, 56, 34, -8, 14, 14, 20];
/** Back of the hand to the eye, fingers pointing right, so the forearm comes in from the left. */
const HOLD = lie([0, -0.12, -1], [1, 0.2, 0], true);

export function makeWatch(mat) {
  const p = new Parts(), CASE = [0.02, 0.021, 0.022], BAND = [0.05, 0.052, 0.03], GLASS = [0.003, 0.006, 0.008];
  p.box(0.05, 0.05, 0.012, 0, 0, 0, CASE, M.POLY, { b: 0.006 });
  p.box(SW, SW, 0.001, 0, 0, SZ - 0.001, GLASS, M.LENS, { b: 0.0002 });
  for (const y of [-1, 1]) p.box(0.03, 0.022, 0.006, 0, y * 0.034, -0.006, BAND, M.WEB, { b: 0.002 }); // strap, over the sides of the wrist
  for (const x of [-1, 1]) for (const y of [-0.012, 0.012]) p.box(0.005, 0.008, 0.006, x * 0.027, y, 0, CASE, M.STEEL, { b: 0.0015 });
  const m = new THREE.Mesh(p.build(), mat), g = new THREE.Group(); m.frustumCulled = false; g.add(m); g.visible = false; return g;
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
/** k from 0 to 1: up from low on the left to in front of the eyes. eye: the player's camera. */
export function poseWatch(w, eye, k, aspect) {
  const up = smooth(0, 1, k), far = Math.max(1, 1.35 / aspect);
  _a.set(-0.2, -0.24, -0.22); _b.set(-0.012, -0.022, -0.19 * far);
  w.position.lerpVectors(_a, _b, up).applyQuaternion(eye.quaternion).add(eye.position);
  w.quaternion.copy(eye.quaternion).multiply(_q.setFromEuler(_e.set(-0.06, 0.05, 0.12 + (1 - up) * 0.9)));
  w.updateMatrixWorld(true);
}

const _h = new THREE.Vector3(), _w = new THREE.Vector3(), _d = new THREE.Vector3(), _hq = new THREE.Quaternion();
/** The artist's left arm under the watch. w is in the arm's parent space. */
export function holdWatch(arms, w) {
  const j = arms.H.joints[15]; // the wrist, in the open hand's space; the left hand is its mirror
  _hq.copy(w.quaternion).multiply(HOLD);
  _w.set(0, 0, -0.03).applyQuaternion(w.quaternion).add(w.position); // middle of the wrist, under the case
  _h.set(-j[0], j[1], j[2]).applyQuaternion(_hq).negate().add(_w);
  _d.set(-1, -0.2, -0.05).applyQuaternion(w.quaternion).normalize();
  arms.l.m.scale.setScalar(1); arms.put(arms.l, FIST, _hq, _h, _d, 1.3);
}
const DOWN = new THREE.Vector3(0, -1, 0);
/** The plain built hand, for when the artist's arm has not loaded. */
export function holdWatchPlain(hand, sleeve, w) {
  hand.position.set(0.045, 0, -0.03).applyQuaternion(w.quaternion).add(w.position); hand.quaternion.copy(w.quaternion).multiply(_q.setFromEuler(_e.set(0, 0, -1.4)));
  sleeve.position.copy(hand.position); sleeve.quaternion.setFromUnitVectors(DOWN, _d.set(-1, -0.2, -0.05).applyQuaternion(w.quaternion).normalize());
}

const CORNERS = [[-1, 1], [1, 1], [1, -1], [-1, -1]], _c = new THREE.Vector3();
/** The four corners of the glass on the page, clockwise from top left. */
export function watchCorners(w, cam, width, height) {
  cam.updateMatrixWorld(true);
  return CORNERS.map(([x, y]) => { _c.set(x * SW / 2, y * SW / 2, SZ).applyMatrix4(w.matrixWorld).project(cam); return [(_c.x + 1) * width / 2, (1 - _c.y) * height / 2]; });
}

// ---------------------------------------------------------------- what the face shows
export const PAGES = ['time', 'vitals', 'compass', 'stopwatch'];
const clock = (s) => `${(s / 60) | 0}:${String((s | 0) % 60).padStart(2, '0')}`;
export class WatchFace {
  constructor() { this.page = 0; this.from = null; this.held = 0; this.el = null; this.html = ''; }
  turn(d) { this.page = (this.page + d + PAGES.length) % PAGES.length; }
  /** The stopwatch runs on match time, so a paused match stops it. Start, stop, then reset. */
  press(now) {
    if (PAGES[this.page] !== 'stopwatch') return;
    if (this.from !== null) { this.held = now - this.from; this.from = null; } else if (this.held) this.held = 0; else this.from = now;
  }
  reset() { this.from = null; this.held = 0; this.page = 0; }
  /** d: what there is to tell. */
  body(d) {
    const big = (t) => `<div style="font-size:74px;line-height:1.1">${t}</div>`, line = (t) => `<div>${t}</div>`, id = PAGES[this.page];
    if (id === 'time') { const n = new Date(); return big(clock(Math.max(0, Math.ceil(d.left)))) + line('MATCH TIME LEFT') + line(`Local ${n.getHours()}:${String(n.getMinutes()).padStart(2, '0')}`); }
    if (id === 'vitals') return big(Math.max(0, Math.ceil(d.hp))) + line(`HEALTH · ARMOUR ${Math.round(d.armor)}`) + line(d.bleed > 0 ? '<span style="color:#ff7a63">BLEEDING</span>' : 'No bleeding') + line(`Water ${Math.ceil(d.water)} · Food ${Math.ceil(d.food)}`) + line(`Warmth ${Math.ceil(d.warm)}`);
    if (id === 'compass') { const h = ((Math.round(d.heading) % 360) + 360) % 360; return big(`${h}°`) + line(['NORTH', 'NORTH-EAST', 'EAST', 'SOUTH-EAST', 'SOUTH', 'SOUTH-WEST', 'WEST', 'NORTH-WEST'][Math.round(h / 45) % 8]) + `<div style="margin-top:8px;font-size:18px">${d.goal}</div>`; }
    const t = this.from !== null ? d.now - this.from : this.held;
    return big(`${clock(t)}<span style="font-size:36px">.${Math.floor((t % 1) * 10)}</span>`) + line('STOPWATCH') + line(`Right click: ${this.from !== null ? 'stop' : this.held ? 'reset' : 'start'}`);
  }
  /** q: the corners of the glass, or null to take the face away. */
  show(q, alpha, d) {
    let e = this.el; if (!q || alpha <= 0) { if (e) e.style.display = 'none'; return; }
    if (!e) {
      e = this.el = document.createElement('div'); e.id = 'watchface';
      e.style.cssText = `position:fixed;left:0;top:0;width:${SIZE}px;height:${SIZE}px;transform-origin:0 0;pointer-events:none;box-sizing:border-box;padding:14px;border-radius:34px;background:#04141a;color:#7ff5c8;font:600 20px/1.45 Inter,sans-serif;text-align:center;overflow:hidden;display:none`;
      document.querySelector('#ui').append(e);
    }
    const html = `<div style="height:222px;display:flex;flex-direction:column;justify-content:center">${this.body(d)}</div><div style="font-size:15px;opacity:.7">${PAGES.map((_, i) => (i === this.page ? '●' : '○')).join(' ')}<br>Left click or wheel: next</div>`;
    if (html !== this.html) e.innerHTML = this.html = html;
    e.style.display = ''; e.style.opacity = alpha; e.style.transform = quadMatrix(SIZE, SIZE, q);
  }
}
