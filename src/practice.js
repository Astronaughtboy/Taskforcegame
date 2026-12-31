// The firing range: endless drones and RC cars, targets that stand up again, and a lap timer for the track.
import { L } from './core.js';

/** The four gates, in order. The first one is the start and finish line. */
const GATES = [[0, 15], [41, 28], [0, 41], [-41, 28]];
const BACK_UP = 3; // seconds before a broken target stands again
const fresh = () => ({ time: 0, down: new Map(), at: -1, dir: 0, start: 0, best: Infinity, kind: null });
const runs = new WeakMap();

function standUp(W, p) {
  W.uncarve(p, true); p.dead = false; p.hp = p.hp0 ?? p.hp;
  if (p.col) { p.col.on = true; W.navDirty.push(p.col); }
  p.mesh.setMatrixAt(p.i, p.mx); p.mesh.instanceMatrix.needsUpdate = true; W.shadowDirty = true;
}

/** Runs every step of a solo game on the range. */
export function practice(g, dt) {
  // A new match gets a new clock and a clean lap record.
  let s = runs.get(g); if (!s || s.match !== g.actors) runs.set(g, s = Object.assign(fresh(), { match: g.actors }));
  s.time += dt; g.match.t = g.match.mode.mins * 60; // the range never closes

  const inv = g.player.inv; if (inv) { inv.drone = 2; inv.rccar = 2; }

  const W = g.world;
  for (const p of W.pieces) {
    if (!p.dead || p.lay !== L.PLANKS || p.sx !== 0.08) continue; // only the target boards
    const since = s.down.get(p);
    if (since === undefined) s.down.set(p, s.time);
    else if (s.time - since > BACK_UP) { standUp(W, p); s.down.delete(p); }
  }

  const r = g.remotes.on;
  if (!r) { s.at = -1; s.kind = null; return; }
  r.t = Math.min(r.t, 1); // the battery never runs down here
  if (s.kind !== r) { s.kind = r; s.at = -1; }
  const gate = GATES.findIndex(([x, z]) => Math.hypot(r.x - x, r.z - z) < 6);
  if (gate < 0 || r.y - g.terrain.height(r.x, r.z) > 3.2) return; // flying over a gate does not count

  if (s.at < 0) { // waiting at the start line
    if (gate === 0) { s.at = 0; s.dir = 0; s.start = s.time; g.ui.toast('Lap started'); }
    return;
  }
  if (gate === s.at) return;
  if (!s.dir) { if (gate === 1) s.dir = 1; else if (gate === 3) s.dir = 3; else return; } // either way round
  if (gate !== (s.at + s.dir) % 4) return; // a missed gate has to be gone back for
  s.at = gate;
  if (gate !== 0) return;
  const lap = s.time - s.start, record = lap < s.best; if (record) s.best = lap;
  g.ui.toast(`Lap ${lap.toFixed(2)} s${record ? ', best so far' : `, best ${s.best.toFixed(2)} s`}`);
  s.start = s.time; s.dir = 0;
}
