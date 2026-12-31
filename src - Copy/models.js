// Real guns: models by the artists named in credits.js, made small by tools/models.mjs and shipped in public/gun. A gun is always shown whole:
// the finished model with its two pictures, or, if its files are late or missing, the complete one that weapons.js builds. Never a mix.
import * as THREE from 'three';
import { REAL } from './real.js';
import { WEAPONS } from './weapons.js';
import { varyLight } from './vary.js';
import { openHands } from './hands.js';
import { attModel, fitTrim, fitZ, REAL_FIT, shapeOf, ASIDE } from './parts.js';

const files = new Map();
/** The build zips the .bin files (vite.config.js); the dev server hands them out as they are. */
const unzip = async (b) => { const m = new Uint8Array(await b.slice(0, 2).arrayBuffer()); return m[0] === 31 && m[1] === 139 ? new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).blob() : b; };
const get = (n) => { let p = files.get(n); if (!p) files.set(n, p = (async () => { for (let k = 0; ; k++) try { const r = await fetch(new URL('gun/' + n, document.baseURI), { priority: 'low' }); if (!r.ok) throw new Error(r.status); const b = await r.blob(); return n.endsWith('.bin') ? await unzip(b) : b; } catch (e) { if (k) { console.info(`[taskforce] ${n} not loaded:`, e.message); return null; } await new Promise((s) => setTimeout(s, 400)); } })()); return p; };
/** The model a gun is built from: its own, or that of the gun it is a version of. */
const from = (w) => WEAPONS[w].from || WEAPONS[w].id;
export const isReal = (w) => from(w) in REAL;
/** Asks for the files of one gun. They stay packed in memory, so nothing is fetched during a match. */
export const fetchGun = (w) => { const id = from(w); return Promise.all(['.bin', '.webp', 'd.webp'].map((x) => get(id + x))); };
export const fetchLight = () => get('guns.bin');
export const fetchHands = () => Promise.all(['hands.bin', 'hands.webp', 'handsd.webp'].map(get));
/** The player's arm and its two pictures. */
export async function openArm() { const [b, c, d] = await fetchHands(); if (!b || !c || !d) return null; const o = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }, [H, ci, di] = await Promise.all([b.arrayBuffer().then(openHands), createImageBitmap(c, o), createImageBitmap(d, o)]); return { H, im: { c: ci, d: di } }; }

let up; const menu = new Promise((r) => up = r);
/** The real fittings wait for the menu: the drawn ones stand in, and the download before the menu stays short. */
export const menuUp = () => up(), fetchFits = () => menu.then(() => Promise.all(['fits.bin', 'fits.webp', 'fitsd.webp'].map(get)));
let small = null;
/** The sights and fittings: each by name, and their one pair of pictures. Light copies stay behind for the loadout's small pictures. */
export async function openFits() { const [b, c, d] = await fetchFits(); if (!b || !c || !d) return null; const o = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }, [buf, ci, di] = await Promise.all([b.arrayBuffer(), createImageBitmap(c, o), createImageBitmap(d, o)]), { h, at } = head(buf), n = h.list.length, g = {}; small ||= {}; h.list.forEach((id, k) => { g[id] = shape(buf, at, h, h.parts[k], false); small[id] ||= shape(buf, at, h, h.parts[n + k], true); }); return { g, im: { c: ci, d: di } }; }
export const picReady = () => !!small;
const pics = new Map();
/** A part as its small picture shows it: the real one where there is one. */
export function attPic(slot, n, mini) {
  if (slot === 0 && !mini) n = shapeOf(n);
  const id = mini ? null : REAL_FIT[slot + '.' + n], a = id && small?.[id]; if (!a) return attModel(slot, slot === 0 && n === 12 ? ASIDE : n, mini); const key = slot + '.' + n; let g = pics.get(key); if (g) return g; const t = fitTrim(slot, n), L = [[a, fitZ(slot, n)], ...(t ? [[t, 0]] : [])], P = [], N = [], C = []; for (const [q, z] of L) { const A = q.attributes, ix = q.index?.array, T = ix ? ix.length : A.position.count; for (let i = 0; i < T; i++) { const j = ix ? ix[i] : i; P.push(A.position.getX(j), A.position.getY(j), A.position.getZ(j) + z); N.push(A.normal.getX(j), A.normal.getY(j), A.normal.getZ(j)); C.push(A.color.getX(j), A.color.getY(j), A.color.getZ(j)); } } g = new THREE.BufferGeometry(); for (const [k, v] of [['position', P], ['normal', N], ['color', C]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(v), 3)); pics.set(key, g); return g;
}

export const fetchPeople = () => Promise.all(['people.bin', 'people.webp', 'peopled.webp'].map(get));
/** The bodies, four of them (a taskforce soldier and a fighter, near and far) in one run of corners, 44 bytes each as the card reads them, and their one pair of pictures. */
export async function openPeople() { const [b, c, d] = await fetchPeople(); if (!b || !c || !d) return null; const o = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }, [buf, ci, di] = await Promise.all([b.arrayBuffer(), createImageBitmap(c, o), createImageBitmap(d, o)]), { h, at } = head(buf), z = h.list[h.list.length - 1], n = z.v + z.n; return { list: h.list, v: new Uint8Array(buf, at, n * 44), i: new Uint16Array(buf, at + n * 44, z.i + z.t), im: { c: ci, d: di } }; }

const head = (buf) => { const L = new DataView(buf).getUint32(0, true); return { h: JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, L))), at: (L + 7) & ~3 }; };
/** One moving part as a mesh. light: colour on the corners in place of the pictures. */
function shape(buf, at, h, p, light) {
  if (!p.t) return null; const d = new DataView(buf), n = p.n, last = h.parts[h.parts.length - 1], I0 = at + (((last.v + last.n) * 14 + 3) & ~3), g = new THREE.BufferGeometry(), P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), M = new Float32Array(n), B = new Uint32Array(n), T = light ? null : new Float32Array(n * 2);
  for (let i = 0, o = at + p.v * 14; i < n; i++, o += 14) {
    for (let k = 0; k < 3; k++) { P[i * 3 + k] = p.lo[k] + d.getUint16(o + k * 2, true) / 65535 * p.ex[k]; N[i * 3 + k] = d.getInt8(o + 6 + k) / 127; }
    if (light) { for (let k = 0; k < 3; k++) C[i * 3 + k] = (d.getUint8(o + 9 + k) / 255) ** 2; const q = d.getUint8(o + 12); B[i] = (q >> 4) * 17 | (q & 15) * 17 << 8; M[i] = 10 + (1 - d.getUint8(o + 13) / 255) * 0.9; }
    else { C.fill(1, i * 3, i * 3 + 3); const u = d.getUint16(o + 10, true), v = d.getUint16(o + 12, true); B[i] = (u | v << 16) >>> 0; T[i * 2] = u / 65535; T[i * 2 + 1] = v / 65535; M[i] = 10 + (1 - d.getUint8(o + 9) / 255) * 0.9; }
  }
  const f = (k, a, c) => g.setAttribute(k, new THREE.BufferAttribute(a, c)); f('position', P, 3); f('normal', N, 3); f('color', C, 3); f('aMat', M, 1); f('aBone', B, 1); if (T) f('uv', T, 2); g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, I0 + p.i * 2, p.t).slice(), 1)); return g;
}
/** The gun in hand: its parts, where things sit on it, and its two pictures. Null when a file did not come. */
export async function openGun(w) {
  const [b, c, d] = await fetchGun(w); if (!b || !c || !d) return null; const buf = await b.arrayBuffer(), { h, at } = head(buf), o = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }, [ci, di] = await Promise.all([createImageBitmap(c, o), createImageBitmap(d, o)]);
  const [body, mag, bolt, irons] = h.parts.map((p) => shape(buf, at, h, p, false)); return { m: { ...REAL[h.id], body, mag, bolt, irons }, im: { c: ci, d: di } };
}
/** The light copies of every real gun, for other people's hands and the ground: [weapon, near, far, places]. */
export async function lightGuns() {
  const b = await fetchLight(); if (!b) return []; const buf = await b.arrayBuffer(), { h, at } = head(buf), out = [];
  h.list.forEach((id, k) => { const w = WEAPONS.findIndex((q) => q.id === id); if (w < 0 || !REAL[id]) return; const a = shape(buf, at, h, h.parts[k * 2], true), b = shape(buf, at, h, h.parts[k * 2 + 1], true); out.push([w, a, b, REAL[id]]);
    WEAPONS.forEach((q, i) => { if (q.from !== id) return; const n = varyLight(a, REAL[id], q.id), f = varyLight(b, REAL[id], q.id), { body, mag, bolt, irons, extra, ...at2 } = n[1]; out.push([i, n[0], f[0], at2]); }); }); return out;
}
