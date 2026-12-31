// What the drone and RC car operator sees: an overlay, and the front of the drone in its own camera.
import * as THREE from 'three';
import { Parts } from './weapons.js';
import { gearMat } from './shaders.js';

const W = 1672, H = 941, WHITE = '#f2f5f5', GREEN = '#4be34b';
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), _v = new THREE.Vector3(), _q = new THREE.Quaternion();

/** The front arms, motors, propellers and camera nose, placed in front of the lens. */
export class Nose {
  constructor(scene) {
    const mat = gearMat(); this.parts = [];
    const add = (f, x, y, z, q, spin) => { const p = new Parts(); f(p); const m = new THREE.Mesh(p.build(), mat); m.visible = false; m.frustumCulled = false; scene.add(m); this.parts.push({ m, at: new THREE.Vector3(x, y, z), q: q || new THREE.Quaternion(), spin }); };
    const dark = [0.05, 0.055, 0.06], grey = [0.16, 0.17, 0.18];
    for (const s of [-1, 1]) {
      const a = new THREE.Vector3(s * 0.25, -0.15, -0.32), b = new THREE.Vector3(s * 0.11, -0.27, -0.23), d = a.clone().sub(b), mid = a.clone().add(b).multiplyScalar(0.5);
      add((p) => p.box(d.length(), 0.014, 0.022, 0, 0, 0, dark, 1), mid.x, mid.y, mid.z, new THREE.Quaternion().setFromUnitVectors(X, d.normalize()));
      add((p) => p.cyl(0.02, 0.035, 0, 0, 0, grey, 1), a.x, a.y, a.z);
      add((p) => { p.box(0.19, 0.003, 0.016, 0, 0, 0, grey, 1); p.cyl(0.008, 0.012, 0, 0, 0, dark, 1); }, a.x, a.y + 0.024, a.z, null, s * 47);
    }
    add((p) => { p.box(0.09, 0.035, 0.06, 0, 0, 0, dark, 1); p.ball(0.017, 0, 0.02, -0.015, grey, 1); }, 0, -0.25, -0.29);
  }
  show(cam, zoom, t) {
    const k = 1 / zoom, wide = Math.min(1, cam.aspect / 1.78); // the same size on screen at any zoom
    for (const p of this.parts) {
      p.m.visible = true; p.m.position.copy(_v.set(p.at.x * k * wide, p.at.y * k, p.at.z).applyQuaternion(cam.quaternion)).add(cam.position);
      p.m.quaternion.copy(cam.quaternion).multiply(p.q); if (p.spin) p.m.quaternion.multiply(_q.setFromAxisAngle(Y, t * p.spin)); p.m.scale.set(k, k, 1); p.m.updateMatrixWorld();
    }
  }
  hide() { for (const p of this.parts) p.m.visible = false; }
}

export class Hud {
  constructor() {
    const c = this.el = document.createElement('canvas'); c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:5;display:none'; document.body.appendChild(c); this.c = c.getContext('2d');
  }
  hide() { this.el.style.display = 'none'; }
  /** d: what to show; map: the game's own map picture (920 m across). */
  draw(d, map) {
    const c = this.c, el = this.el, w = el.clientWidth || innerWidth, h = el.clientHeight || innerHeight; el.style.display = 'block';
    if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h); c.fillStyle = 'rgba(0,0,0,.09)'; for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1);
    const k = Math.min(w / W, h / H), L = 0, R = w / k, B = h / k, MX = R / 2, MY = B / 2; c.setTransform(k, 0, 0, k, 0, 0);
    const text = (s, x, y, size = 23, align = 'left', col = WHITE) => { c.fillStyle = col; c.font = `600 ${size}px Inter,sans-serif`; c.textAlign = align; c.fillText(s, x, y); };
    const line = (...p) => { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); };
    const tri = (x, y, dx, dy, col = WHITE) => { c.fillStyle = col; c.beginPath(); c.moveTo(x, y); c.lineTo(x - dx - dy, y - dy - dx); c.lineTo(x - dx + dy, y - dy + dx); c.fill(); };
    const panel = (x, y, pw, ph) => { c.fillStyle = 'rgba(8,12,14,.5)'; c.fillRect(x, y, pw, ph); };
    c.strokeStyle = WHITE; c.lineWidth = 3; c.shadowColor = 'rgba(0,0,0,.7)'; c.shadowBlur = 4;
    // corners
    for (const [x, sx] of [[L + 22, 1], [R - 22, -1]]) for (const [y, sy] of [[22, 1], [B - 22, -1]]) line(x, y + sy * 140, x, y + sy * 30, x + sx * 30, y, x + sx * 110, y);
    if (!d.drone) {
      panel(46, 40, 262, 46); panel(46, 94, 262, 46); line(48, 90, 306, 90);
      // little car
      c.fillStyle = WHITE; c.fillRect(56, 60, 72, 14); line(70, 58, 84, 47, 112, 47, 122, 60); for (const x of [72, 114]) { c.beginPath(); c.arc(x, 74, 9, 0, 7); c.fillStyle = '#111'; c.fill(); c.stroke(); }
      text('R/C CAR v1.0', 142, 72, 25);
      text(`BATTERY: ${Math.round(d.battery * 100)}%`, 56, 126, 23); c.strokeRect(232, 106, 58, 23); c.fillStyle = WHITE; c.fillRect(291, 113, 5, 9); c.fillStyle = d.battery < 0.25 ? '#ff6b52' : GREEN; c.fillRect(235, 109, 52 * d.battery, 17);
      c.fillStyle = '#e8131f'; c.beginPath(); c.arc(R - 150, 66, 15, 0, 7); c.fill(); text('REC', R - 52, 79, 36, 'right');
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) line(MX + sx * 165, MY + sy * 133 - sy * 42, MX + sx * 165, MY + sy * 133, MX + sx * 122, MY + sy * 133);
      line(MX - 18, MY, MX + 18, MY); line(MX, MY - 18, MX, MY + 18);
      const sx = R - 82, kmh = (d.speed * 3.6).toFixed(1);
      line(sx, MY - 155, sx, MY - 65); tri(sx, MY - 160, 0, -13); line(sx, MY + 52, sx, MY + 140); tri(sx, MY + 148, 0, 13); line(sx - 18, MY - 48, sx, MY - 60, sx + 18, MY - 48, sx - 18, MY - 48);
      text('SPEED', sx, MY - 15, 21, 'center'); text(kmh, sx, MY + 17, 30, 'center'); text('km/h', sx, MY + 39, 18, 'center');
      c.strokeRect(46, B - 172, 240, 118); text(`SPD:  ${kmh} km/h`, 60, B - 137); text(`DIR:  ${Math.round(d.heading) % 360}° ${['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(d.heading / 45) % 8]}`, 60, B - 104); text(`ALT:  ${d.alt.toFixed(1)} m`, 60, B - 71);
      text(`Click: detonate   ${d.key}: recall   WASD + mouse`, MX, B - 34, 19, 'center');
      return;
    }
    // name, battery, signal
    panel(48, 44, 274, 55); panel(48, 116, 274, 76); c.lineWidth = 3; line(68, 62, 112, 82); line(112, 62, 68, 82); for (const [x, y] of [[68, 62], [112, 62], [68, 82], [112, 82]]) { c.beginPath(); c.ellipse(x, y, 11, 4, 0, 0, 7); c.stroke(); }
    text(`${d.name} v1.0`, 140, 81, 26);
    const low = d.battery < 0.25; text(`BATTERY: ${Math.round(d.battery * 100)}%`, 60, 142, 21); for (let i = 0; i < 7; i++) if (i < Math.ceil(d.battery * 7)) { c.fillStyle = low ? '#ff6b52' : GREEN; c.fillRect(228 + i * 11, 124, 8, 21); }
    text(`SIGNAL: ${Math.round(d.signal * 100)}%`, 60, 177, 21); for (let i = 0; i < 4; i++) { c.fillStyle = i < Math.ceil(d.signal * 4) ? GREEN : 'rgba(255,255,255,.2)'; c.fillRect(228 + i * 13, 174 - i * 5, 9, 6 + i * 5); }
    // compass
    c.lineWidth = 2; line(MX - 370, 56, MX + 370, 56); tri(MX, 36, 0, 14);
    const N = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    for (let a = Math.ceil((d.heading - 95) / 22.5) * 22.5; a <= d.heading + 95; a += 22.5) { const x = MX + (a - d.heading) * 3.4, q = ((a % 360) + 360) % 360, big = q % 45 === 0; line(x, big ? 44 : 49, x, 68); if (big) text(N[q / 45], x, 92, 20, 'center'); }
    // map, centred on the machine
    const mx = R - 322, my = 44; panel(mx, my, 270, 220);
    if (map) { const n = map.width, span = 260 / 920 * n, hh = span * 220 / 270; c.globalAlpha = 0.85; c.drawImage(map, (d.x / 920 + 0.5) * n - span / 2, (d.z / 920 + 0.5) * n - hh / 2, span, hh, mx, my, 270, 220); c.globalAlpha = 1; }
    c.strokeRect(mx, my, 270, 220); c.save(); c.translate(mx + 135, my + 110); c.rotate(d.heading * Math.PI / 180); c.fillStyle = GREEN; c.beginPath(); c.moveTo(0, -15); c.lineTo(12, 12); c.lineTo(-12, 12); c.fill(); c.restore();
    if (d.drone) {
      // height
      const top = MY - 135, bot = MY + 125; line(68, top, 48, top, 48, bot, 68, bot); for (let i = 1; i < 4; i++) line(48, top + i * 65, i === 2 ? 68 : 62, top + i * 65);
      text('100', 78, top + 9); text('50', 78, MY + 3); text('0', 78, bot + 9); tri(112, bot - Math.max(0, Math.min(1, d.alt / 100)) * 260, -16, 0);
      // zoom
      const zx = R - 32, zt = MY - 30, zb = MY + 155; line(zx, zt, zx, zb); line(zx - 9, zb, zx + 5, zb); tri(zx, zb - (d.zoom - 1) / 3 * (zb - zt), 0, -15);
      text('ZOOM', R - 85, MY - 40, 22, 'center'); text(`${d.zoom.toFixed(1)}x`, R - 85, MY, 29, 'center');
    }
    // sight and range
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) line(MX + sx * 117, MY + sy * 87 - sy * 36, MX + sx * 117, MY + sy * 87, MX + sx * 81, MY + sy * 87);
    line(MX - 17, MY, MX + 17, MY); line(MX, MY - 17, MX, MY + 17); text(d.range ? `RANGE: ${d.range}m` : 'RANGE: ---', MX, MY + 157, 23, 'center');
    // numbers
    c.strokeRect(48, B - 158, 218, 112); text(`SPD:  ${d.speed.toFixed(1)} m/s`, 60, B - 126); text(`ALT:  ${d.alt.toFixed(1)} m`, 60, B - 94); text(`DIR:  ${Math.round(d.heading) % 360}° ${N[Math.round(d.heading / 45) % 8]}`, 60, B - 62);
    line(MX - 184, B - 86, MX - 184, B - 70, MX + 184, B - 70, MX + 184, B - 86); for (let i = -5; i < 6; i++) line(MX + i * 30.6, B - 70, MX + i * 30.6, B - (i % 2 ? 78 : 86)); tri(MX, B - 94, 0, 14);
    text(`Click: detonate   ${d.key}: recall   WASD + mouse${d.drone ? '   Space/C: height   Wheel: zoom' : ''}`, MX, B - 34, 19, 'center');
    c.strokeRect(R - 232, B - 100, 172, 52); text('MODE: STRIKE', R - 222, B - 66, 21); c.fillStyle = GREEN; c.beginPath(); c.arc(R - 40, B - 74, 9, 0, 7); c.fill();
  }
}
