// Makes every surface, the leaf atlas and the noise on the graphics card while the game loads: from the scans that ship
// with the game, or painted from nothing where a scan has not come.
import { rng } from '../core.js';
import { SURFACE, paint, CARVE, MIP, LEAF, PULL, PUSH, CUBE, SCAN, LEAFSCAN } from './wgsl/bake.js';
import { scan, leafScan, close, LAYERS } from './scans.js';

const PLAIN = (l) => paint(0).replace(/return; \} let s = \w+\([^;]*;/, `return; } let s = S(${l === 18 ? 'vec3f(.248, .091, .033)' : 'vec3f(.5)'}, .5, .7);`);

const T = () => GPUTextureUsage, B = () => GPUBufferUsage;
const levels = (n) => Math.floor(Math.log2(n)) + 1;

/** One tool for half-size copies of any texture that shaders may write. */
export async function mipper(gpu) {
  const code = (fmt, fold) => MIP.replace('FORMAT', fmt).replace('FOLD', fold), pipe = {};
  await Promise.all([['colour', 'rgba8unorm', 'rootly'], ['slope', 'rgba8unorm', 'slopes'], ['light', 'rgba16float', 'plain']].map(async ([k, f, fold]) => { pipe[k] = await gpu.compute(code(f, fold), 'mip', 'auto', 'mip ' + k); }));
  return (enc, tex, kind, w, h, mips, layer = 0) => { const p = pipe[kind], pass = enc.beginComputePass(), v = (l) => tex.createView({ dimension: '2d', baseMipLevel: l, mipLevelCount: 1, baseArrayLayer: layer, arrayLayerCount: 1 }); pass.setPipeline(p); for (let l = 1; l < mips; l++) { w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); pass.setBindGroup(0, gpu.group(p.getBindGroupLayout(0), { 0: v(l - 1), 1: v(l) })); pass.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)); } pass.end(); };
}

/** Two pictures from the page to the card, through one pair of textures that every scan shares. */
function unpacker(gpu, N) {
  const use = T().TEXTURE_BINDING | T().COPY_DST | T().RENDER_ATTACHMENT, c = gpu.tex(N, N, 'rgba8unorm', use), d = gpu.tex(2 * N, 2 * N, 'rgba8unorm', use);
  return { put(im) { gpu.q.copyExternalImageToTexture({ source: im.c }, { texture: c }, [N, N]); gpu.q.copyExternalImageToTexture({ source: im.d }, { texture: d }, [2 * N, 2 * N]); close(im); }, group: (pipe, a, n) => gpu.group(pipe.getBindGroupLayout(0), { 0: c.createView(), 1: d.createView(), 2: a, 3: n }), end() { c.destroy(); d.destroy(); } };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** The tiling surfaces: colour with height, and slope with roughness and cavity. late() swaps in scans that came after the game was ready. */
export async function surfaces(gpu, S, mip) {
  const n = LAYERS, m = levels(S), use = T().TEXTURE_BINDING | T().STORAGE_BINDING | T().COPY_SRC, alb = gpu.tex(S, S, 'rgba8unorm', use, { layers: n, mips: m, label: 'surface colour' }), nrm = gpu.tex(S, S, 'rgba8unorm', use, { layers: n, mips: m, label: 'surface slope' }), g = Math.ceil(S / 8), pipe = await gpu.compute(SCAN, 'scan'), un = unpacker(gpu, 1024), slow = []; let H = null, carve = null; const one = (t, l) => t.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1, baseMipLevel: 0, mipLevelCount: 1 });
  const lay = (l, im) => { un.put(im); const enc = gpu.dev.createCommandEncoder(), p = enc.beginComputePass(); p.setPipeline(pipe); p.setBindGroup(0, un.group(pipe, one(alb, l), one(nrm, l))); p.dispatchWorkgroups(g, g); p.end(); mip(enc, alb, 'colour', S, S, m, l); mip(enc, nrm, 'slope', S, S, m, l); gpu.q.submit([enc.finish()]); };
  const byHand = async (l) => { // cloth, leather and gun wood have no painted twin: a plain grey changes nothing in their shaders
    H ||= gpu.tex(S, S, 'rg32float', T().TEXTURE_BINDING | T().STORAGE_BINDING); carve ||= gpu.compute(CARVE, 'carve'); const pp = await gpu.compute(l < SURFACE.length ? paint(l) : PLAIN(l), 'paint', 'auto', 'surface ' + l), cv = await carve;
    const d = new ArrayBuffer(16); new Uint32Array(d).set([l, S]); new Float32Array(d).set(SURFACE[l] || [1, 0.001], 2); const ub = gpu.fill(new Uint8Array(d), B().UNIFORM), enc = gpu.dev.createCommandEncoder();
    let p = enc.beginComputePass(); p.setPipeline(pp); p.setBindGroup(0, gpu.group(pp.getBindGroupLayout(0), { 0: ub, 1: one(alb, l), 2: H.createView() })); p.dispatchWorkgroups(g, g); p.end();
    p = enc.beginComputePass(); p.setPipeline(cv); p.setBindGroup(0, gpu.group(cv.getBindGroupLayout(0), { 0: ub, 1: one(nrm, l), 2: H.createView() })); p.dispatchWorkgroups(g, g); p.end();
    mip(enc, alb, 'colour', S, S, m, l); mip(enc, nrm, 'slope', S, S, m, l); gpu.q.submit([enc.finish()]);
  };
  // Three at a time: a picture is 20 MB while it is open.
  let at = 0; const hand = []; await Promise.all([0, 1, 2].map(async () => { while (at < n) { const l = at++, im = await scan(l); if (im) lay(l, im); else { if (im === undefined) slow.push(l); hand.push(l); } } })); await Promise.all(hand.map(byHand)); await gpu.q.onSubmittedWorkDone(); H?.destroy(); if (!slow.length) un.end();
  return { alb, nrm, painted: hand, late: async () => { if (!slow.length) return; for (const l of slow.splice(0)) { const im = await scan(l, true); if (gpu.lost) return; if (im) { lay(l, im); hand.splice(hand.indexOf(l), 1); await wait(250); } } un.end(); } };
}

/** Every needle, leaf and twig as a small shape: centre, half length, half width; angle, kind, shade, seed; colour, cell. */
function leaves() {
  const r = rng(77), out = [], put = (x, y, l, w, a, k, v, c, cell) => out.push(x, y, l, w, a, k, v, r(), ...c, cell), TW = [0.075, 0.052, 0.034];
  const pine = (x, y, a, len, dep) => {
    const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len; put((x + ex) / 2, (y + ey) / 2, len / 2, 0.0025 + dep * 0.003, a, 2, 1, TW, 0);
    if (dep > 0) for (let i = 1; i < 11; i++) { const t = i / 11, s = i & 1 ? 1 : -1; pine(x + (ex - x) * t, y + (ey - y) * t, a + s * r.range(0.5, 0.85), len * (0.5 - t * 0.28), dep - 1); }
    const n = Math.floor(len * 560); for (let i = 0; i < n; i++) { const t = (i + r()) / n, s = i & 1 ? 1 : -1, na = a + s * r.range(0.35, 1.05), nl = r.range(0.034, 0.056) * (1 - t * 0.3), v = r.range(0.55, 1.25), b = t > 0.75 ? 1.25 : 1; put(x + (ex - x) * t + Math.cos(na) * nl / 2, y + (ey - y) * t + Math.sin(na) * nl / 2, nl / 2, r.range(0.0013, 0.002), na, 0, v, [0.034 * b, 0.062 * b, 0.022], 0); }
  };
  pine(0.01, 0.5, 0, 0.9, 1); pine(0.04, 0.5, 0.33, 0.56, 1); pine(0.04, 0.5, -0.33, 0.56, 1); pine(0.12, 0.5, 0.12, 0.6, 1);
  const spray = [], twig = (x, y, a, len, w, dep) => { const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len; put((x + ex) / 2, (y + ey) / 2, len / 2, w, a, 2, 1, TW, 1); if (dep) for (let i = 0; i < 5; i++) { const t = 0.25 + i * 0.17; twig(x + (ex - x) * t, y + (ey - y) * t, a + (i & 1 ? 1 : -1) * r.range(0.45, 0.95), len * r.range(0.42, 0.62), w * 0.6, dep - 1); } const n = Math.round(len * (dep ? 34 : 62)); for (let i = 0; i <= n; i++) { const t = 0.15 + 0.9 * (i / n), s = i & 1 ? 1 : -1; spray.push([x + (ex - x) * t, y + (ey - y) * t, i === n ? a : a + s * r.range(0.5, 1.15)]); } };
  for (let k = 0; k < 9; k++) twig(0.5, 0.5, k * 0.698 + r.range(-0.22, 0.22), r.range(0.27, 0.4), 0.0048, 1);
  const far = spray.map((q) => [Math.hypot(q[0] - 0.5, q[1] - 0.5) + r() * 0.12, q]).sort((p, q) => p[0] - q[0]); for (const [d, [x, y, a]] of far) { const l = r.range(0.024, 0.038), v = r.range(0.72, 1.18) * Math.min(1.1, 0.55 + d * 1.35), t = r(), cx = x + Math.cos(a) * l, cy = y + Math.sin(a) * l; if (Math.hypot(cx - 0.5, cy - 0.5) > 0.465) continue; put(cx, cy, l, l * r.range(0.4, 0.5), a, 1, v, [0.052 + 0.04 * t * t, 0.077 + 0.022 * t, 0.023 + 0.008 * t], 1); }
  const dry = (x, y, a, len, w) => { const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len, v = r.range(0.75, 1.2); put((x + ex) / 2, (y + ey) / 2, len / 2, w, a, 2, v, [0.17, 0.125, 0.078], 2); if (w > 0.0017) for (let i = 0; i < 5; i++) { const t = r.range(0.3, 1); dry(x + (ex - x) * t, y + (ey - y) * t, a + r.range(-0.75, 0.75), len * r.range(0.42, 0.68), w * 0.62); } else for (let i = 0; i < 4; i++) { const t = r(); put(ex + r.range(-0.022, 0.022), ey + r.range(-0.022, 0.022), r.range(0.009, 0.017), r.range(0.0035, 0.006), r() * 6.283, 1, r.range(0.7, 1.2), [0.2 + 0.05 * t, 0.17 + 0.03 * t, 0.075], 2); } };
  for (let i = 0; i < 13; i++) dry(0.5 + r.range(-0.1, 0.1), 0.996, -Math.PI / 2 + r.range(-0.85, 0.85), r.range(0.24, 0.4), 0.0068);
  return new Float32Array(out);
}
export async function foliage(gpu, S, surf) {
  const F = 'rgba8unorm', st = T().TEXTURE_BINDING | T().STORAGE_BINDING, m = Math.min(levels(S), 9), out = [0, 1].map(() => gpu.tex(S, S, F, st, { mips: m, label: 'leaf atlas' })), [im, pull, push] = await Promise.all([leafScan(), gpu.compute(PULL, 'pull'), gpu.compute(PUSH, 'push')]);
  const scanned = async (q) => { const pipe = await gpu.compute(LEAFSCAN, 'leafscan'), un = unpacker(gpu, 2048), rs = [0, 1].map(() => gpu.tex(S, S, F, st)); un.put(q); const enc = gpu.dev.createCommandEncoder(), p = enc.beginComputePass(); p.setPipeline(pipe); p.setBindGroup(0, un.group(pipe, rs[0].createView(), rs[1].createView())); p.dispatchWorkgroups(Math.ceil(S / 8), Math.ceil(S / 8)); p.end(); finish(gpu, S, m, enc, rs, out, surf, pull, push); await gpu.q.onSubmittedWorkDone(); un.end(); };
  if (im) await scanned(im); else await drawn(gpu, S, m, out, surf, pull, push);
  return { fol: out[0], folN: out[1], painted: !im, late: async () => { if (im !== undefined) return; const q = await leafScan(true); if (q && !gpu.lost) await scanned(q); } };
}
async function drawn(gpu, S, m, out, surf, pull, push) {
  const rt = T().RENDER_ATTACHMENT, F = 'rgba8unorm', list = leaves(), vb = gpu.fill(list, B().VERTEX), mod = gpu.mod(LEAF, 'leaf');
  const draw = await gpu.render({ label: 'leaf', layout: 'auto', vertex: { module: mod, entryPoint: 'leafV', buffers: [{ arrayStride: 48, stepMode: 'instance', attributes: [0, 1, 2].map((i) => ({ shaderLocation: i, offset: i * 16, format: 'float32x4' })) }] }, fragment: { module: mod, entryPoint: 'leafF', targets: [{ format: F }, { format: F }] }, primitive: { topology: 'triangle-list' }, multisample: { count: 4 } });
  const ms = [0, 1].map(() => gpu.tex(S, S, F, rt, { samples: 4 })), rs = [0, 1].map(() => gpu.tex(S, S, F, rt | T().TEXTURE_BINDING));
  const enc = gpu.dev.createCommandEncoder(); const p = enc.beginRenderPass({ colorAttachments: ms.map((t, i) => ({ view: t.createView(), resolveTarget: rs[i].createView(), loadOp: 'clear', storeOp: 'discard', clearValue: [0, 0, 0, 0] })) }); p.setPipeline(draw); p.setVertexBuffer(0, vb); p.draw(6, list.length / 12); p.end();
  finish(gpu, S, m, enc, rs, out, surf, pull, push); await gpu.q.onSubmittedWorkDone(); for (const t of ms) t.destroy(); vb.destroy();
}
/** Bark into its quarter, then smaller copies weighed by what they cover, then colour bled into the clear parts. */
function finish(gpu, S, m, enc, rs, out, surf, pull, push) {
  const F = 'rgba8unorm', tmp = []; for (let k = 0; k < 2; k++) {
    const a = gpu.tex(S, S, F, T().TEXTURE_BINDING | T().STORAGE_BINDING, { mips: m }), o = out[k], v = (t, l) => t.createView({ baseMipLevel: l, mipLevelCount: 1 }), bark = (k ? surf.nrm : surf.alb).createView({ dimension: '2d', baseArrayLayer: 15, arrayLayerCount: 1 }), u = (d) => gpu.fill(new Float32Array(d), B().UNIFORM), dim = (l) => Math.ceil((S >> l) / 8), c = enc.beginComputePass();
    c.setPipeline(pull); for (let l = 0; l < m; l++) { c.setBindGroup(0, gpu.group(pull.getBindGroupLayout(0), { 0: l ? v(a, l - 1) : rs[k].createView(), 1: v(a, l), 2: u([l ? 0 : 1, k, 0, 0]), 3: bark })); c.dispatchWorkgroups(dim(l), dim(l)); }
    c.setPipeline(push); for (let l = m - 1; l >= 0; l--) { c.setBindGroup(0, gpu.group(push.getBindGroupLayout(0), { 0: v(a, l), 1: v(o, l), 2: u([l, l === m - 1 ? 1 : 0, 0, 0]), 3: l === m - 1 ? v(a, l) : v(o, l + 1) })); c.dispatchWorkgroups(dim(l), dim(l)); } c.end(); tmp.push(a);
  }
  gpu.q.submit([enc.finish()]); gpu.q.onSubmittedWorkDone().then(() => { for (const t of [...rs, ...tmp]) t.destroy(); });
}

export async function cube(gpu, S = 64) { const t = gpu.dev.createTexture({ size: [S, S, S], dimension: '3d', format: 'rgba8unorm', usage: T().TEXTURE_BINDING | T().STORAGE_BINDING, label: 'cloud noise' }), p = await gpu.compute(CUBE, 'cube'), enc = gpu.dev.createCommandEncoder(), c = enc.beginComputePass(); c.setPipeline(p); c.setBindGroup(0, gpu.group(p.getBindGroupLayout(0), { 0: t.createView() })); c.dispatchWorkgroups(S / 4, S / 4, S / 4); c.end(); gpu.q.submit([enc.finish()]); await gpu.q.onSubmittedWorkDone(); return t; }

/** A page of random values with smooth steps between them: the cheap noise every material reads. */
export function noisePage(gpu) { const N = 256, d = new Uint8Array(N * N * 4), r = rng(4242); for (let i = 0; i < d.length; i++) d[i] = r() * 256; const t = gpu.tex(N, N, 'rgba8unorm', T().TEXTURE_BINDING | T().COPY_DST, { label: 'noise' }); gpu.write(t, d, N, N, 4); return t; }
