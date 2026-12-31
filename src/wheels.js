// RC car wheels: separate meshes so they can roll and steer.
import * as THREE from 'three';
import { Parts } from './weapons.js';
import { gearMat } from './shaders.js';

const RADIUS = 0.1, X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), _v = new THREE.Vector3(), _q = new THREE.Quaternion();
const AT = [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]]; // across, along; the first pair steers
let GEO, MAT;

/** One wheel with its axle along x. */
function wheel() {
  const p = new Parts(), tyre = [0.018, 0.018, 0.02], rim = [0.05, 0.052, 0.058], silver = [0.6, 0.62, 0.66];
  // rounded tyre: its cross-section spun round the axle
  const g = new THREE.LatheGeometry([[0.056, -0.043], [0.074, -0.05], [0.087, -0.046], [0.093, -0.033], [0.095, 0], [0.093, 0.033], [0.087, 0.046], [0.074, 0.05], [0.056, 0.043]].map(([r, x]) => new THREE.Vector2(r, x)), 32); g.rotateZ(-Math.PI / 2); p.put(g, tyre, 1);
  for (let k = 0; k < 18; k++) for (const s of [-1, 1]) { // chevron tread
    const b = new THREE.BoxGeometry(0.043, 0.01, 0.014); b.rotateY(s * 0.5); b.translate(s * 0.022, 0.096, 0); b.rotateX((k + (s > 0 ? 0.5 : 0)) * Math.PI / 9); p.put(b, tyre, 1);
  }
  p.cyl(0.057, 0.07, 0, 0, 0, rim, 1, { rz: Math.PI / 2, n: 24 });
  for (const s of [-1, 1]) {
    const ring = new THREE.TorusGeometry(0.051, 0.006, 6, 28); ring.rotateY(Math.PI / 2); ring.translate(s * 0.042, 0, 0); p.put(ring, silver, 1);
    for (let k = 0; k < 6; k++) { const b = new THREE.BoxGeometry(0.008, 0.05, 0.012); b.translate(s * 0.039, 0.027, 0); b.rotateX(k * Math.PI / 3); p.put(b, silver, 1); }
    p.cyl(0.015, 0.02, s * 0.043, 0, 0, silver, 1, { rz: Math.PI / 2 });
  }
  return p.build();
}

export class Wheels {
  constructor(scene, body) {
    GEO ||= wheel(); MAT ||= gearMat(); this.body = body; this.spin = this.steer = 0; this.was = null;
    this.m = AT.map(() => { const m = new THREE.Mesh(GEO, MAT); m.visible = false; m.frustumCulled = false; scene.add(m); return m; });
  }
  /** Follow the body; how far and which way it moved sets the roll and the steering, for any player's car. */
  update(dt) {
    const b = this.body; if (!b.visible) { if (this.was) for (const m of this.m) m.visible = false; this.was = null; return; }
    const p = b.position, yaw = b.rotation.y, w = this.was ||= { x: p.x, z: p.z, yaw };
    const along = -(p.x - w.x) * Math.sin(yaw) - (p.z - w.z) * Math.cos(yaw), turn = Math.atan2(Math.sin(yaw - w.yaw), Math.cos(yaw - w.yaw));
    w.x = p.x; w.z = p.z; w.yaw = yaw;
    if (dt > 0) { this.spin = (this.spin - along / RADIUS) % (Math.PI * 2); const to = Math.max(-0.5, Math.min(0.5, turn / dt * 0.2 * (along < -1e-4 ? -1 : 1))); this.steer += (to - this.steer) * Math.min(1, dt * 12); }
    this.m.forEach((m, i) => {
      const [x, z] = AT[i]; m.visible = true; m.position.copy(_v.set(x, RADIUS, z).applyQuaternion(b.quaternion)).add(p);
      m.quaternion.copy(b.quaternion); if (i < 2) m.quaternion.multiply(_q.setFromAxisAngle(Y, this.steer)); m.quaternion.multiply(_q.setFromAxisAngle(X, this.spin)); m.updateMatrixWorld();
    });
  }
}
