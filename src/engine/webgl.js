// The renderer for browsers without WebGPU: the same zone, people and rules, drawn with WebGL 2.
import * as THREE from 'three';
import { rng, dist2 } from '../core.js';
import { buildSurfaceArray, buildFoliageAtlas } from '../textures.js';
import { fetchScans } from './scans.js';
import { U, skyMat, grassMat, heldMat, layMat } from '../shaders.js';

const _v = new THREE.Vector3(), _c = new THREE.Color();
export class WebGL {
  constructor(canvas, settings) {
    this.kind = 'webgl2'; const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: settings.tier !== 'low', powerPreference: 'high-performance', stencil: false, alpha: false }); r.autoClear = false; r.info.autoReset = false; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.shadowMap.enabled = false; r.setPixelRatio(1);
    const dbg = r.getContext().getExtension('WEBGL_debug_renderer_info'); this.gpu = dbg ? String(r.getContext().getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'unknown';
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.onLost?.('context lost'); });
  }
  get programs() { return this.r.info.programs.length; }
  busy() { return false; }
  async load(game, progress) { this.low = game.tierName === 'low'; if (game.world) fetchScans(); await progress(0.05, 'Painting surfaces'); U.uSurf.value = await buildSurfaceArray(() => progress(0.2, 'Painting surfaces')); U.uFol.value = await buildFoliageAtlas(); }
  /** The ground needs meshes here, and casters a layer of their own for the shadow camera. */
  async zone(game) {
    game.terrain.buildMesh(game.scene, game.world.casters); for (const k of game.world.casters) k.mesh.layers.enable(1); this.shAt = { x: 1e9, z: 0, t: -1 };
    if (!this.sky) { const sky = this.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), skyMat()); sky.frustumCulled = false; sky.renderOrder = 1; game.scene.add(sky); this._grass(game); this._shadow(game); } return true;
  }
  _grass(game) { if (this.grass) { game.scene.remove(this.grass); this.grass.geometry.dispose(); this.grass.material.dispose(); } const t = game.tier, n = t.grass, r = rng(8), P = [], T = [], I = []; const nb = game.tierName === 'low' ? 4 : 6; for (let b = 0; b < nb; b++) { const a = b * 2.4, s = 0.04 + 0.035 * b, ox = Math.cos(a) * s, oz = Math.sin(a) * s, dx = Math.cos(a + 1.3) * 0.012, dz = Math.sin(a + 1.3) * 0.012, k = 0.12 + (b % 4) * 0.04, lx = Math.cos(a) * k, lz = Math.sin(a) * k, h = [1, 0.72, 0.86, 0.58, 0.8, 0.66][b], q = P.length / 3; P.push(ox - dx * 0.8, 0, oz - dz * 0.8, ox + dx * 0.8, 0, oz + dz * 0.8, ox - dx + lx * 0.3, h * 0.52, oz - dz + lz * 0.3, ox + dx + lx * 0.3, h * 0.52, oz + dz + lz * 0.3, ox + lx, h, oz + lz); T.push(0, 0, 0.52, 0.52, 1); I.push(q, q + 1, q + 2, q + 1, q + 3, q + 2, q + 2, q + 3, q + 4); } const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aTip', new THREE.Float32BufferAttribute(T, 1)); g.setIndex(I); const ip = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) ip[i] = r(); g.setAttribute('iPos', new THREE.InstancedBufferAttribute(ip, 4)); g.instanceCount = n; this.grass = new THREE.Mesh(g, grassMat(t.gr)); this.grass.frustumCulled = false; game.scene.add(this.grass); if (U.uSurf.value.anisotropy !== t.aniso) { U.uSurf.value.anisotropy = t.aniso; U.uSurf.value.needsUpdate = true; } }
  _shadow(game) { const n = game.tier.shadow; this.shadowRT?.dispose(); const dt = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); dt.compareFunction = THREE.LessEqualCompare; dt.minFilter = dt.magFilter = THREE.LinearFilter; const rt = new THREE.WebGLRenderTarget(n, n, { depthTexture: dt, depthBuffer: true, stencilBuffer: false, generateMipmaps: false }); this.shadowRT = rt; U.uShadowMap.value = dt; const c = new THREE.OrthographicCamera(-78, 78, 78, -78, 1, 520); c.layers.set(1); this.shadowCam = c; this.shAt = { x: 1e9, z: 0, t: -1 }; for (const k of game.world.casters) k.mesh.layers.enable(1); }
  /** The static world's sun shadows are redrawn only after the player has moved or something broke. */
  _shadows(game, x, y, z) {
    const s = this.shAt, now = performance.now(), W = game.world, moved = dist2(x, z, s.x, s.z) > 49; if (!moved && !(W.shadowDirty && now - s.t > 130)) return; W.shadowDirty = false; s.x = x; s.z = z; s.t = now; const c = this.shadowCam, d = U.uSunDir.value, r = this.r; c.position.set(x + d.x * 260, y + d.y * 260, z + d.z * 260); c.up.set(0, 1, 0); c.lookAt(x, y, z); c.updateMatrixWorld();
    // Snap to whole texels so edges hold still.
    const tx = 156 / game.tier.shadow; _v.set(0, 0, 0).applyMatrix4(c.matrixWorldInverse); const ox = _v.x - Math.round(_v.x / tx) * tx, oy = _v.y - Math.round(_v.y / tx) * tx; c.position.add(_v.set(ox, oy, 0).applyQuaternion(c.quaternion)); c.updateMatrixWorld(); c.updateProjectionMatrix(); U.uShadowMat.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    const vis = []; for (const k of W.casters) { k.mat = k.mesh.material; k.mesh.material = k.depth; vis.push(k.mesh.visible); k.mesh.visible = true; } r.setRenderTarget(this.shadowRT); r.clear(true, true, false); r.render(game.scene, c); r.setRenderTarget(null); W.casters.forEach((k, i) => { k.mesh.material = k.mat; k.mesh.visible = vis[i]; });
  }
  setTier(game) { this._grass(game); this._shadow(game); }
  size(W, H) { this.r.setSize(W, H, false); }
  /** The loadout screen: a gun in a dark room, and none of the world. */
  _room(vm) {
    if (!this.room) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); const q = new THREE.Mesh(g, new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { a: { value: 1 } }, vertexShader: 'varying vec2 u; void main(){ u=position.xy*.5; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: `varying vec2 u; uniform float a; void main(){ vec2 p=vec2(u.x*a,-u.y), d=p-vec2(.12,-.04); vec3 c=mix(vec3(.0085,.0095,.0105),vec3(.05,.052,.053),exp(-dot(d,d)*3.4));
      for(int i=0;i<7;i++){ float f=float(i); vec3 h=fract(sin(vec3(f*12.99+1.7,f*78.23+4.1,f*37.72+2.3))*43758.5453); float r=.05+.1*h.z,q=length(p-vec2((h.x-.5)*a,h.y*.5-.56))/r; c+=mix(vec3(.075,.056,.034),vec3(.034,.046,.06),step(.6,h.z))*(.12+.2*h.x)*(1.-smoothstep(.55,1.2,q)); }
      gl_FragColor=vec4(pow(c*.8,vec3(.4545))+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.,1.); }` })); q.frustumCulled = false; this.room = { s: new THREE.Scene(), c: new THREE.Camera(), q }; this.room.s.add(q); }
    const r = this.r, R = this.room, so = U.uShadowOn.value; R.q.material.uniforms.a.value = vm.cam.aspect; r.info.reset(); r.clear(); r.render(R.s, R.c); U.uShadowOn.value = 0; r.clearDepth(); r.render(vm.scene, vm.cam); U.uShadowOn.value = so;
  }
  /** What the air is like here, and how far the eye has opened: there is no meter, so it goes by the ground, the weather and whether a roof is overhead. */
  _air(game, o) {
    const tier = game.tierName === 'low' ? 0 : game.tierName === 'medium' ? 1 : 2; if (o.star) { U.uAir.value.set(0, 0, 0, 1); U.uLook.value.set(tier, 0); return; }
    const e = U.uEye.value, T = game.terrain, W = game.world, dry = T.dry(e.x, e.z), sn = T.snow(e.x, e.z), cl = U.uCloud.value, wf = game.weather?.v?.fog ?? 1, c01 = (v) => Math.min(1, Math.max(0, v));
    let inn = 0; if (W.cov) for (let j = 0; j < 5; j++) if (W.roofed(e.x + (j === 1 ? 1.5 : j === 2 ? -1.5 : 0), e.y, e.z + (j === 3 ? 1.5 : j === 4 ? -1.5 : 0))) inn += 0.2;
    const now = performance.now(), dt = Math.min(0.1, (now - (this.airT || now)) / 1000); this.airT = now; this.inn = this.inn === undefined ? inn : this.inn + (inn - this.inn) * (1 - Math.exp(-dt * 3));
    const ex = (1 - 0.15 * dry - 0.08 * sn) * (1 + 0.05 * cl) * (1 + 0.8 * this.inn); U.uAir.value.set(dry, sn, c01(1 - (wf - 1) * 1.6) * (1 - c01(cl) * 0.7), ex); U.uLook.value.set(tier, 1);
  }
  /** o.vm: what is in hand, drawn over everything. */
  frame(game, cam, o = {}) {
    if (o.bench) { U.uAir.value.set(0, 0, 0, 1); U.uLook.value.y = 0; this._room(o.vm); return; }
    this._air(game, o);
    const r = this.r, e = U.uEye.value, W = game.world; game.terrain.updateLod(e.x, e.z); W.updateLod(e.x, e.z); this.grass.visible = !o.star; this.sky.position.copy(e); r.info.reset(); this._shadows(game, e.x + (o.ahead ? -Math.sin(o.ahead.yaw) * 28 : 0), e.y - 2, e.z + (o.ahead ? -Math.cos(o.ahead.yaw) * 28 : 0)); r.clear(); r.render(game.scene, cam); game.draws = r.info.render.calls; game.tris = r.info.render.triangles; game.shadowDraws = 0;
    if (o.vm) { r.clearDepth(); if (o.vm.lens) { const G = this._glass(), u = G.q.material.uniforms, B = o.vm.barrel; u.c.value.fromArray(o.vm.lens); u.k.value = B ? B.k : 0; if (B) this._fore(o.vm, B, G); r.render(G.s, G.c); } r.render(o.vm.scene, o.vm.cam); }
  }
  /** The front of the gun, seen from its scope: everything else in hand is put away for that one picture. */
  _fore(vm, B, G) {
    const r = this.r, off = G.off; off.length = 0; for (const up of [vm.rig, vm.gun]) for (const o of up.children) if (o.visible && o !== vm.gun && !B.parts.includes(o)) { o.visible = false; off.push(o); }
    r.getClearColor(_c); const a = r.getClearAlpha(); r.setRenderTarget(G.rt); r.setClearColor(0x000000, 0); r.clear(true, true, false); r.render(vm.scene, B.cam); r.setRenderTarget(null); r.setClearColor(_c, a); for (const o of off) o.visible = true;
  }
  /** A disc that writes depth at the near plane, so nothing in hand covers the glass of a scope, and lays the barrel into it when that shows. */
  _glass() {
    if (this.glass) return this.glass; const q = new THREE.Mesh(new THREE.CircleGeometry(1, 96), new THREE.ShaderMaterial({ depthFunc: THREE.AlwaysDepth, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { c: { value: new THREE.Vector4() }, k: { value: 0 }, pic: { value: null } }, vertexShader: 'uniform vec4 c; varying vec2 u; void main(){ u=position.xy*.5+.5; gl_Position=vec4(c.xy+position.xy*c.zw,-1.,1.); }', fragmentShader: 'uniform float k; uniform sampler2D pic; varying vec2 u; void main(){ vec4 s=vec4(0.); if(k>0.) for(int i=0;i<12;i++){ float f=float(i), a=f*2.39996; s+=texture2D(pic,u+vec2(cos(a),sin(a))*sqrt((f+.5)/12.)*.007); } gl_FragColor=s/12.*k*.95*smoothstep(.1,.2,1.-u.y*2.); }' })); q.frustumCulled = false; const rt = new THREE.WebGLRenderTarget(384, 384, { samples: this.low ? 0 : 4, depthBuffer: true, stencilBuffer: false, generateMipmaps: false }); q.material.uniforms.pic.value = rt.texture; this.glass = { s: new THREE.Scene(), c: new THREE.Camera(), q, rt, off: [] }; this.glass.s.add(q); return this.glass;
  }
  /** A gun's two pictures, a strip at a time, turned into the two its shader reads. */
  /** The real bodies, for the meshes soldiers.js keeps ready. */
  async people(P, S) {
    const { out } = await this.skin(P.im), d = new DataView(P.v.buffer, P.v.byteOffset, P.v.byteLength), half = THREE.DataUtils.fromHalfFloat; P.list.forEach((b, k) => { const n = b.n, geo = S.real[k].geo, p = new Float32Array(n * 3), n1 = new Int8Array(n * 4), p2 = new Float32Array(n * 3), n2 = new Int8Array(n * 4), bn = new Float32Array(n), uv = new Uint16Array(n * 2), at = new Int16Array(n * 4);
      for (let i = 0; i < n; i++) { const o = (b.v + i) * 44; for (let a = 0; a < 3; a++) { p[i * 3 + a] = d.getFloat32(o + a * 4, true); p2[i * 3 + a] = half(d.getUint16(o + 16 + a * 2, true)); } for (let a = 0; a < 4; a++) { n1[i * 4 + a] = d.getInt8(o + 12 + a); n2[i * 4 + a] = d.getInt8(o + 24 + a); at[i * 4 + a] = d.getInt16(o + 36 + a * 2, true); } bn[i] = d.getUint32(o + 28, true); uv[i * 2] = d.getUint16(o + 32, true); uv[i * 2 + 1] = d.getUint16(o + 34, true); }
      const f = (q, a, c, z) => geo.setAttribute(q, new THREE.BufferAttribute(a, c, z)); f('position', p, 3); f('n1', n1, 4, true); f('p2', p2, 3); f('n2', n2, 4, true); f('bn', bn, 1); f('uv', uv, 2, true); f('at', at, 4, true); geo.setIndex(new THREE.BufferAttribute(P.i.slice(b.i, b.i + b.t), 1)); });
    S.crowd.uniforms.uA.value = out[0].texture; S.crowd.uniforms.uN.value = out[1].texture;
  }
  async skin(im) {
    const r = this.r, gl = r.getContext(), st = r.state, N = im.c.width, S = this.low ? N / 2 : N, nap = () => new Promise((q) => setTimeout(q, 8)), src = [];
    for (const b of [im.c, im.d]) { const t = new THREE.DataTexture(null, b.width, b.height); t.minFilter = t.magFilter = THREE.LinearFilter; t.source.dataReady = false; t.needsUpdate = true; r.initTexture(t); src.push(t); for (let y = 0; y < b.height; y += 256) { const h = Math.min(256, b.height - y); st.activeTexture(gl.TEXTURE0); st.bindTexture(gl.TEXTURE_2D, r.properties.get(t).__webglTexture); st.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); st.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); st.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); st.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); st.pixelStorei(gl.UNPACK_SKIP_ROWS, y); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, b.width, h, gl.RGBA, gl.UNSIGNED_BYTE, b); st.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); await nap(); } b.close(); }
    this._lay(); const L = this.lay, u = L.m.uniforms, out = [0, 1].map((k) => { const t = new THREE.WebGLRenderTarget(S, S, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false, anisotropy: this.low ? 2 : 4 }); u.c.value = src[0]; u.d.value = src[1]; u.N.value = N; u.R.value = N / S; u.which.value = k; r.setRenderTarget(t); r.render(L.s, L.c); return t; }); r.setRenderTarget(null); for (const t of src) t.dispose(); await nap(); const mat = heldMat(out[0].texture, out[1].texture); return { mat, out, free() { mat.dispose(); for (const t of out) t.dispose(); } };
  }
  _lay() { if (this.lay) return; const m = layMat(), s = new THREE.Scene(), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); const q = new THREE.Mesh(g, m); q.frustumCulled = false; s.add(q); this.lay = { m, s, c: new THREE.Camera() }; }
  hold() {}
  drop(q) { q.dispose(); }
  /** Hands every shader to the driver at once and waits without holding the page, so the first frame finds them done. */
  async prep(game, cam) {
    const r = this.r, W = game.world, vm = game.player.vm; this._lay(); const G = this._glass(); if (!this.spare) { const g = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2], ['aMat', 1]]) g.setAttribute(k, new THREE.Float32BufferAttribute(new Float32Array(3 * n), n)); this.spare = new THREE.Mesh(g, heldMat(new THREE.Texture(), new THREE.Texture())); this.spare.visible = false; } vm.scene.add(this.spare); const all = [r.compileAsync(this.lay.s, this.lay.c), r.compileAsync(G.s, G.c), r.compileAsync(game.scene, cam), r.compileAsync(vm.scene, vm.cam)]; for (const k of W.casters) { k.mat = k.mesh.material; k.mesh.material = k.depth; } all.push(r.compileAsync(game.scene, cam)); for (const k of W.casters) k.mesh.material = k.mat;
    await Promise.race([Promise.allSettled(all), new Promise((q) => setTimeout(q, 6000))]);
  }
  warm(game, cam) { for (const q of game.world.casters) q.mesh.frustumCulled = false; this.frame(game, cam, { vm: game.player.vm }); for (const q of game.world.casters) q.mesh.frustumCulled = true; this.r.getContext().finish(); }
  stats() { return { renderer: 'webgl2', gpuMs: null, draws: this.r.info.render.calls, programs: this.programs, errors: 0 }; }
}
