// The graphics card: opening it, building pipelines and counting them, buffers, textures and timings.

/** Null when this browser or machine has no WebGPU worth using. Nothing touches the canvas until this has succeeded. */
export async function openGpu(low = false) {
  try {
    if (!navigator.gpu) return null; const ad = await navigator.gpu.requestAdapter({ powerPreference: low ? 'low-power' : 'high-performance' }); if (!ad) return null; const i = ad.info || {};
    if (ad.isFallbackAdapter || i.isFallbackAdapter || /swiftshader|llvmpipe|basic render/i.test(`${i.vendor} ${i.architecture} ${i.description}`)) return null; // drawn by the processor: WebGL is quicker
    const L = ad.limits; if (L.maxSampledTexturesPerShaderStage < 16 || L.maxTextureArrayLayers < 16 || L.maxTextureDimension2D < 4096) return null;
    const dev = await ad.requestDevice({ label: 'ridgeline', requiredFeatures: ['timestamp-query'].filter((f) => ad.features.has(f)) }); return new Gpu(dev, [i.vendor, i.architecture, i.description].filter(Boolean).join(' ') || 'unknown');
  } catch (e) { console.info('[taskforce] WebGPU not used:', e.message); return null; }
}

export class Gpu {
  constructor(dev, name) {
    this.dev = dev; this.q = dev.queue; this.name = name; this.built = 0; this.errors = 0; this.lost = null; this.onLost = null; this.bytes = 0; this.mods = new Map(); this.fly = [];
    dev.addEventListener('uncapturederror', (e) => { if (this.errors++ < 12) console.error('[ridgeline]', e.error.message); });
    dev.lost.then((i) => { if (i.reason === 'destroyed') return; this.lost = i.message || i.reason; this.onLost?.(this.lost); });
    this.ts = dev.features.has('timestamp-query') ? this._clock() : null;
  }
  mod(code, label) { let m = this.mods.get(code); if (!m) { m = this.dev.createShaderModule({ code, label }); this.mods.set(code, m); m.getCompilationInfo().then((i) => { for (const x of i.messages) if (x.type === 'error') console.error(`[wgsl ${label}] ${x.lineNum}:${x.linePos} ${x.message}\n${code.split('\n')[x.lineNum - 1]?.slice(Math.max(0, x.linePos - 90), x.linePos + 90)}`); }); } return m; }
  compute(code, entryPoint, layout = 'auto', label = entryPoint) { this.built++; return this.dev.createComputePipelineAsync({ label, layout, compute: { module: this.mod(code, label), entryPoint } }); }
  render(d) { this.built++; return this.dev.createRenderPipelineAsync(d); }
  layout(...groups) { return this.dev.createPipelineLayout({ bindGroupLayouts: groups }); }
  groupLayout(entries) { return this.dev.createBindGroupLayout({ entries }); }
  /** r: {binding: resource} */
  group(layout, r) { return this.dev.createBindGroup({ layout, entries: Object.entries(r).map(([k, v]) => ({ binding: +k, resource: v instanceof GPUBuffer ? { buffer: v } : v })) }); }
  buf(size, usage, label) { this.bytes += size; return this.dev.createBuffer({ size: Math.max(16, (size + 3) & ~3), usage: usage | GPUBufferUsage.COPY_DST, label }); }
  /** A buffer that starts full: mapped, so nothing waits in the queue's staging ring. */
  fill(data, usage, label) { const n = (data.byteLength + 3) & ~3, b = this.dev.createBuffer({ size: Math.max(16, n), usage: usage | GPUBufferUsage.COPY_DST, mappedAtCreation: true, label }); new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)); b.unmap(); this.bytes += n; return b; }
  tex(w, h, format, usage, o = {}) { return this.dev.createTexture({ size: [w, h, o.layers || 1], format, usage, mipLevelCount: o.mips || 1, sampleCount: o.samples || 1, dimension: o.dim || '2d', label: o.label }); }
  /** Rows of plain data into a texture, a few megabytes at a time. */
  write(t, data, w, h, bpp, y0 = 0, y1 = h) { const row = w * bpp, step = Math.max(1, Math.floor(3e6 / row)), src = new Uint8Array(data.buffer, data.byteOffset, data.byteLength); for (let y = y0; y < y1; y += step) { const n = Math.min(step, y1 - y); this.q.writeTexture({ texture: t, origin: [0, y, 0] }, src, { offset: y * row, bytesPerRow: row, rowsPerImage: n }, [w, n, 1]); } }

  // ---------------------------------------------------------------- timings, when the browser allows them
  _clock() { const N = 32, set = this.dev.createQuerySet({ type: 'timestamp', count: N }), res = this.dev.createBuffer({ size: N * 8, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }), rb = [0, 1, 2].map(() => ({ b: this.dev.createBuffer({ size: N * 8, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }), busy: false })); return { N, set, res, rb, n: 0, names: [], ms: {}, total: 0, hist: [] }; }
  /** Timestamp writes for the pass about to begin. */
  time(name) { const t = this.ts; if (!t || t.n + 2 > t.N) return undefined; const i = t.n; t.n += 2; t.names.push(name); return { querySet: t.set, beginningOfPassWriteIndex: i, endOfPassWriteIndex: i + 1 }; }
  endTimes(enc) { const t = this.ts; if (!t || !t.n) return null; const r = t.rb.find((x) => !x.busy), n = t.n, names = t.names; t.n = 0; t.names = []; if (!r) return null; enc.resolveQuerySet(t.set, 0, n, t.res, 0); enc.copyBufferToBuffer(t.res, 0, r.b, 0, n * 8); r.busy = true; return () => r.b.mapAsync(GPUMapMode.READ, 0, n * 8).then(() => { const v = new BigInt64Array(r.b.getMappedRange(0, n * 8)); let sum = 0; const ms = {}; for (let i = 0; i < names.length; i++) { const d = Math.max(0, Number(v[i * 2 + 1] - v[i * 2]) / 1e6); if (d < 1000) { ms[names[i]] = (ms[names[i]] || 0) + d; sum += d; } } r.b.unmap(); r.busy = false; for (const k in ms) t.ms[k] = (t.ms[k] ?? ms[k]) * 0.9 + ms[k] * 0.1; t.total = sum; t.hist.push(sum); if (t.hist.length > 600) t.hist.shift(); }).catch(() => { r.busy = false; }); }
  /** Never more than two pictures on their way to the screen, and none started while the oldest is late. */
  get late() {
    const n = performance.now(), L = this.fly.length >= 2 && n - this.fly[0] > 50; if (!L || this.fly[0] !== this.head) { this.head = this.fly[0]; this.held = 0; } else this.held += Math.min(n - this.lateAt, 100); this.lateAt = n;
    if (this.held > 5000 && !this.lost) { this.lost = 'no answer'; this.onLost?.(this.lost, 'The graphics card stopped answering. Your settings are saved.'); } return L;
  }
  sent() { this.fly.push(performance.now()); this.q.onSubmittedWorkDone().then(this._land, this._land); }
  _land = () => { this.age = performance.now() - this.fly.shift(); };
}
