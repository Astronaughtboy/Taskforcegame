// Real surfaces: scans from Poly Haven (CC0), packed small by tools/pack.js and shipped with the game in public/tex.
// Asked for once the renderer itself is here, at low priority, so on a slow line they never hold up code. A file that is late or missing never holds the game up: that surface is
// painted instead (bakes.js, textures.js), and changed for the scan if it still arrives.
const WAIT = 4500, all = new Map(); let t0 = -1e9;
/** The first sixteen are core.js's L; then cloth, leather and gun wood, which only people and guns wear. */
export const LAYERS = 19;

const get = (n) => { let p = all.get(n); if (!p) all.set(n, p = (async () => { for (let k = 0; ; k++) try { const r = await fetch(new URL(`tex/${n}.webp`, document.baseURI), { priority: 'low' }); if (!r.ok) throw new Error(r.status); return await r.blob(); } catch (e) { if (k) { console.info(`[taskforce] scan ${n} not loaded:`, e.message); return null; } await new Promise((s) => setTimeout(s, 400)); } })()); return p; };
const open = (b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });

/** Asks for every file. Leaves first: they are most of what is seen. */
export function fetchScans() { t0 = performance.now(); for (const n of ['leaf', 'leafd']) get(n); for (let l = 0; l < LAYERS; l++) { get(String(l)); get(l + 'd'); } }
/** Both pictures of one surface, or null. late: wait however long it takes. The caller closes them. */
async function pair(a, b, late) {
  const both = Promise.all([get(a), get(b)]), r = late ? await both : await Promise.race([both, new Promise((s) => setTimeout(s, Math.max(0, t0 + WAIT - performance.now())))]);
  if (!r) return undefined; all.delete(a); all.delete(b); if (!r[0] || !r[1]) return null; try { const [c, d] = await Promise.all(r.map(open)); return { c, d }; } catch (e) { console.info('[taskforce] scan not read:', e.message); return null; }
}
/** undefined: not here yet. null: it will not come. */
export const scan = (l, late = false) => pair(String(l), l + 'd', late), leafScan = (late = false) => pair('leaf', 'leafd', late);
export const close = (im) => { im.c.close(); im.d.close(); };
