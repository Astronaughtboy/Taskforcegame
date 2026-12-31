// Where things are, so that a search near one spot looks only near that spot.
import { clamp } from './core.js';

const NONE = [];

/** Points that mostly stay put, sorted into square cells over the whole zone. Each point gets `i`, its place in the list it came from. */
export class PointGrid {
  constructor(size = 16, half = 512) { this.size = size; this.half = half; this.n = Math.ceil(half * 2 / size); this.cells = new Array(this.n * this.n).fill(NONE); this.out = []; }
  at(v) { return clamp(Math.floor((v + this.half) / this.size), 0, this.n - 1); }
  add(p, i = p.i) { p.i = i; const k = p.cell = this.at(p.z) * this.n + this.at(p.x); if (this.cells[k] === NONE) this.cells[k] = [p]; else this.cells[k].push(p); }
  drop(p) { if (p.cell === undefined || p.cell < 0) return; const l = this.cells[p.cell], k = l.indexOf(p); if (k >= 0) l.splice(k, 1); p.cell = -1; }
  /** Every point in the cells that the square around (x, z) touches. The list is reused by the next call. */
  near(x, z, r) {
    const out = this.out, n = this.n, x0 = this.at(x - r), x1 = this.at(x + r), z0 = this.at(z - r), z1 = this.at(z + r); out.length = 0;
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) { const l = this.cells[j * n + i]; for (let k = 0; k < l.length; k++) out.push(l[k]); }
    return out;
  }
}

/** Half the width and depth, along the world's axes, of the ground a turned box covers. */
const reachX = (c) => Math.abs(c.c * c.hx) + Math.abs(c.s * c.hz);
const reachZ = (c) => Math.abs(c.s * c.hx) + Math.abs(c.c * c.hz);

/**
 * One crowded square of the collider grid, cut into 4 x 4 smaller ones. Each holds, in the order of the whole list,
 * whatever a body standing in it could touch (`near`, solid only, `pad` to spare) and whatever a ray through it could hit (`shot`).
 * A point outside the square reads the nearest small one, which holds everything out that way.
 */
export class FineCell {
  constructor(list, x0, z0, size, pad, round) {
    this.x0 = x0; this.z0 = z0; this.k = 4 / size; this.near = []; this.shot = [];
    for (let i = 0; i < 16; i++) { this.near.push([]); this.shot.push([]); }
    for (const c of list) {
      const r = round(c), ex = (r ? Math.abs(c.hx) : reachX(c)) + 0.01, ez = (r ? Math.abs(c.hx) : reachZ(c)) + 0.01;
      this._put(this.shot, c, ex, ez); if (!c.soft) this._put(this.near, c, ex + pad, ez + pad);
    }
  }
  _i(v, o) { const i = Math.floor((v - o) * this.k); return i > 0 ? (i > 3 ? 3 : i) : 0; }
  _put(cells, c, ex, ez) { const a = this._i(c.x - ex, this.x0), b = this._i(c.x + ex, this.x0), d = this._i(c.z - ez, this.z0), e = this._i(c.z + ez, this.z0); for (let j = d; j <= e; j++) for (let i = a; i <= b; i++) cells[j * 4 + i].push(c); }
  /** What a body at (x, z) could touch. */
  at(x, z) { return this.near[this._i(z, this.z0) * 4 + this._i(x, this.x0)]; }
}
