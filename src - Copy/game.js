// Ties the world, people and rules together, and owns the frame.
import { Remotes } from './remote.js';
import * as THREE from 'three';
import { clamp, damp, lerp, rng, dist2, TEAM, CAL, TREE_HP } from './core.js';
import { Terrain, BOUND } from './terrain.js';
import { SITES, MAP, MAP_IDS, SMALL_IDS, useMap } from './maps.js';
import { World } from './world.js';
import { U } from './shaders.js';
import { Soldiers } from './soldiers.js';
import { Fx } from './fx.js';
import { Casings } from './casings.js';
import { Actor, Combat, hitActor, animate, beginFall, handlePicker, MAXHP, MAXARMOR, EYE, HEIGHT, RAD, STEP } from './actors.js';
import { restSpots } from './ragdoll.js';
import { Nav, Brain } from './bots.js';
import { Player, spareOf } from './player.js';
import { Fleet } from './vehicles.js';
import { Match, BASES, makeBrain, SECTOR_R, MODES, arenaMode } from './match.js';
import { WEAPONS, PRIMARIES, Parts, botGun, wpn, W_IDX, MELEE, meleeOf } from './weapons.js';
import { gearMat } from './shaders.js';
import { lightGuns, openPeople } from './models.js';
import { Net } from './net.js';
import { Weather, WIND } from './weather.js';
import { speedAt, power, roundOf } from './ballistics.js';
import { Stage } from './stage.js';
import { kitView } from './bench.js';
import { dressGun } from './guncamo.js';
import { openVote, stopVote, castVote, takeOverVote } from './vote.js';
import { statsFor, savedAtt, randomAtt, randomLook, fixAtt, fixLook, attOf, withGun } from './kit.js';
import { CAP, EACH, START, FLOOR, SPILL, PRICE, PAY, ISSUE, WOUNDS, SHOCK, kitFor, bleedRate, shopAt, ware, money } from './economy.js';
import { MEDS, MED_IDS, BREAK, RUSH, isMed, issued, unfit, treat, stepCare, caring, eased, packCare, unpackCare, ailOf } from './medic.js';

/** Harm that opens no wound: a knock, or something the body does to itself. */
const NOCUT = new Set(['fall', 'crash', 'ram', 'bleed', 'thirst', 'cold', 'hunger']);
const _f = new THREE.Frustum(), _pm = new THREE.Matrix4(), _v = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Object3D();
/** sun, sky, ground, fog, density: one row per biome, blended by where the player stands. */
const ENV = { forest: { sun: [2.3, 1.94, 1.42], sky: [0.41, 0.49, 0.57], gnd: [0.15, 0.135, 0.1], fog: [0.46, 0.515, 0.525], den: 0.0031 }, dry: { sun: [2.4, 1.98, 1.42], sky: [0.38, 0.43, 0.52], gnd: [0.22, 0.18, 0.13], fog: [0.62, 0.55, 0.45], den: 0.0023 }, snow: { sun: [1.35, 1.38, 1.42], sky: [0.58, 0.67, 0.78], gnd: [0.38, 0.42, 0.48], fog: [0.62, 0.675, 0.735], den: 0.0038 } };
export const TIERS = { low: { px: 1280 * 720, grass: 3200, gr: 26, fx: 0.55, aniso: 2, shadow: 1024 }, medium: { px: 1600 * 900, grass: 6500, gr: 34, fx: 0.8, aniso: 4, shadow: 2048 }, high: { px: 1920 * 1080, grass: 11000, gr: 42, fx: 1, aniso: 8, shadow: 2048 } };

const _eA = new THREE.Vector3(), _eB = new THREE.Vector3();
export class Game {
  constructor(canvas, settings, input, audio, ui, gfx) {
    this.gfx = gfx; this.gpu = gfx.gpu; this.s = settings; this.input = input; this.audio = audio; this.ui = ui; this.time = 0; this.auth = true; this.actors = []; this.net = null; this.me = null; this.state = 'menu'; this.difficulty = 0.5; this.paused = false; this.lastBoomBy = -1; this.frames = 0; this.hist = new Float32Array(600); this.hn = 0; this.scale = 1; this.gov = { try: null, hit: null, top: null, flat: 0, still: 0, same: 0, twice: 0, idle: 0, stall: 0, t: 0, n: 0, work: 0, slow: 0, bad: 0, good: 0, bar: 0, climb: 0, since: 0 };
    this.canvas = canvas; this.lens = { press: 0, hurt: 0, cold: 0 };
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = true; this.menuCam = new THREE.PerspectiveCamera(46, 1, 0.2, 1500); this.env = {}; for (const k in ENV.forest) this.env[k] = Array.isArray(ENV.forest[k]) ? ENV.forest[k].slice() : ENV.forest[k];
    this.drawn = 0; this.resize();
  }
  get tier() { return TIERS[this.tierName]; }
  get tierName() { return this.s.tier === 'auto' ? (this.autoTier || (this.autoTier = this.guessTier())) : this.s.tier; }
  /** True when the browser is drawing on the processor. */
  get soft() { return /swiftshader|llvmpipe|softpipe|basic render/i.test(this.gpu); }
  guessTier() { if (this.soft) return 'low'; const g = this.gpu.toLowerCase(), weak = /intel|uhd|iris|mali|adreno|swiftshader|llvmpipe|basic render|vega (3|6|7|8)|radeon\(tm\) graphics/.test(g) && !/arc/.test(g); return weak ? ((navigator.hardwareConcurrency || 4) >= 8 ? 'medium' : 'low') : 'high'; }
  async load(progress) {
    await progress(0.12, 'Surveying terrain'); await this.gfx.load(this, progress); this.timers = []; this.fallen = []; await this.zone(this.s.map, (k, t) => progress(0.3 + k * 0.5, t));
    await progress(0.8, 'Issuing kit'); this.fx = new Fx(this.scene, this.terrain); this.casings = new Casings(this); await progress(0.82, 'Issuing kit'); this.soldiers = new Soldiers(this.scene, this.terrain); this.remotes = new Remotes(this); this.combat = new Combat(this); await progress(0.86, 'Fuelling vehicles'); this.fleet = new Fleet(this); this.fleet.reset(); await progress(0.9, 'Issuing weapons'); this.weather = new Weather(); this.wet = 0; this.strike = null; this.weather.onChange = (k, was) => { if (this.state === 'play') this.ui.toast(this.forecast(k, was)); }; this.weather.onStrike = (far, az, bs) => { this.strike = { t: 0, far, az, bs }; this.audio.thunder(far); };
    this.player = new Player(this, this.input, this.s); { const V = this.player.vm, first = [this.s.primary, this.s.side, meleeOf(this.s.melee)]; V.use(this.gfx, this.tierName === 'high' ? 6 : 3); for (const w of first) V.want(w); await progress(0.91, 'Issuing weapons'); await Promise.race([Promise.all([V.armed, ...first.map((w) => V.real.get(w)?.done), lightGuns().then((l) => this.soldiers.adopt(l)), openPeople().then((p) => this.soldiers.dress(p, this.gfx)).catch((e) => console.info('[taskforce] people not loaded:', e.message))]), new Promise((r) => setTimeout(r, 2500))]); for (const w of first) if (V.real.get(w)?.state !== 'ready') V.arm(w); } await progress(0.93, 'Issuing weapons'); this.stage = new Stage(this);
    { const p = new Parts(); p.ball(0.012, 0, 0, 0, [0.7, 0.008, 0.005], 7, { n: 8, k: 6 }); this.dot = new THREE.Mesh(p.build(), gearMat()); this.dot.frustumCulled = false; this.dot.visible = false; this.scene.add(this.dot); const q = new Parts(); q.ball(0.012, 0, 0, 0, [0.02, 0.62, 0.05], 7, { n: 8, k: 6 }); this.dot2 = new THREE.Mesh(q.build(), gearMat()); this.dot2.frustumCulled = false; this.dot2.visible = false; this.scene.add(this.dot2); }
    // A single native Three.js line is simpler and more reliable than a scaled cylinder.
    // Its two endpoints are updated every frame from the active camera.
    const laserGeometry = new THREE.BufferGeometry();
    laserGeometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, -1], 3));
    this.laserLine = new THREE.Line(laserGeometry, new THREE.LineBasicMaterial({ color: 0xff2020, transparent: true, opacity: 1, depthTest: false, depthWrite: false }));
    this.laserLine.visible = false; this.laserLine.frustumCulled = false; this.laserLine.renderOrder = 10000; this.scene.add(this.laserLine);
    this.laserBeam = this.laserGlow = null; this.buildLoot(); this.fx.scale = this.tier.fx;
    await progress(0.95, 'Checking sight lines'); await this.gfx.prep?.(this, this.menuCam); await progress(0.98, 'Checking sight lines'); this.warm(); await progress(1, 'Ready');
  }
  /** Raise one zone and point everything at it. The old one is handed back first, so memory does not grow. */
  async zone(id, progress = async () => {}) {
    const old = this.world, m = useMap(id); this.loading = true;
    try {
      if (old) { this.resetWorld(); this.terrain.dispose(this.scene); old.dispose(); this.nav = this.match = this.mats = this.dummy = null; }
      U.uSnowL.value.set(...m.snowL); U.uSunDir.value.set(...m.sun).normalize();
      await progress(0.05, 'Surveying ' + m.name); this.terrain = new Terrain(); this.terrain.generate(); await progress(0.25, 'Raising the ground'); this.world = new World(this.terrain, this.scene); await progress(0.45, 'Building ' + m.name); await this.world.build(() => progress(0.65, 'Building ' + m.name)); this.nav = new Nav(this.world); this.nav.build(); await progress(0.9, 'Plotting routes');
      if (!(await this.gfx.zone(this))) await this.swapGfx();
      this.match = new Match(this); this.shots = null; this.world.onBreak = (p, quiet) => this.onBreak(p, quiet); this.world.onTree = (t, dx, dz, quiet) => { if (!quiet) this.fallTree(t, dx, dz); }; this.snapshotWorld();
      if (old) { this.fx.t = this.soldiers.t = this.terrain; this.ui.buildMap(); this.fleet.reset(); this.warm(); }
      await progress(1, 'Ready');
    } finally {
      this.loading = false;
    }
  }
  /** The card would not run the engine after all: carry on with the other renderer. The canvas is still unclaimed at this point. */
  async swapGfx() { const { WebGL } = await import('./engine/webgl.js'); this.gfx = new WebGL(this.canvas, this.s); this.gfx.onLost = this.onLost; this.gpu = this.gfx.gpu; this.autoTier = null; await this.gfx.load(this, async () => {}); await this.gfx.zone(this); this.player?.vm.use(this.gfx, this.tierName === 'high' ? 6 : 3); this.canvas.width = 0; this.resize(); }
  onBreak(p, quiet) { this.fx.forget(p); if (quiet) return; if (this.camDist2(p.x, p.y, p.z) < 26000) this.fx.break(p); const n = this.time; if (n - (this.colT || 0) > 0.14) { this.colT = n; this.audio.at(p.lay === 9 || p.lay === 15 ? 'i_wood' : 'collapse', p.x, p.y, p.z, 0.75, 12, 170); } if (p.boom && this.auth) { const by = this.lastBoomBy; this.later(0.05 + Math.random() * 0.12, () => this.explode(p.x, p.y, p.z, p.boom > 1 ? 'tank' : 'barrel', by)); } }
  buildLoot() { const gm = gearMat(), mk = (f, big) => { const p = new Parts(); f(p); const geo = p.build(); if (big) geo.scale(1.4, 1.4, 1.4); const m = new THREE.InstancedMesh(geo, gm, 80); m.count = 0; m.frustumCulled = false; this.scene.add(m); return m; }, G = [0.11, 0.13, 0.075], D = [0.05, 0.05, 0.05]; this.lootMesh = { ammo: mk((p) => { p.box(0.34, 0.2, 0.18, 0, 0.1, 0, G, 0, { b: 0.012 }); p.box(0.35, 0.03, 0.19, 0, 0.2, 0, G, 0); p.box(0.12, 0.02, 0.03, 0, 0.23, 0, D, 0); p.box(0.2, 0.05, 0.004, 0, 0.11, 0.0925, [0.7, 0.6, 0.2], 1); }), med: mk((p) => { p.box(0.3, 0.13, 0.22, 0, 0.065, 0, [0.42, 0.06, 0.05], 4, { b: 0.03 }); p.box(0.1, 0.006, 0.03, 0, 0.132, 0, [0.8, 0.8, 0.8], 1); p.box(0.03, 0.006, 0.1, 0, 0.132, 0, [0.8, 0.8, 0.8], 1); }), plate: mk((p) => { p.box(0.27, 0.05, 0.32, 0, 0.03, 0, [0.28, 0.25, 0.18], 4, { b: 0.02 }); p.box(0.25, 0.05, 0.3, 0.02, 0.075, 0.01, [0.23, 0.21, 0.15], 4, { b: 0.02 }); }), frag: mk((p) => { for (const x of [-0.05, 0.05]) { p.ball(0.036, x, 0.045, 0, [0.09, 0.11, 0.06], 1, { sy: 1.2 }); p.box(0.02, 0.04, 0.02, x, 0.1, 0, [0.4, 0.4, 0.4], 0); } }), smoke: mk((p) => { for (const x of [-0.045, 0.045]) p.cyl(0.03, 0.13, x, 0.07, 0, [0.42, 0.43, 0.43], 1, { rx: Math.PI / 2 }); }), charge: mk((p) => { p.box(0.24, 0.07, 0.16, 0, 0.035, 0, [0.33, 0.29, 0.18], 1, { b: 0.01 }); p.box(0.05, 0.02, 0.05, 0, 0.08, 0, [0.9, 0.08, 0.05], 7); }), food: mk((p) => { p.cyl(0.045, 0.2, -0.07, 0.1, 0, [0.16, 0.27, 0.34], 1, { rx: Math.PI / 2 }); p.cyl(0.02, 0.035, -0.07, 0.215, 0, [0.75, 0.75, 0.72], 1, { rx: Math.PI / 2 }); p.cyl(0.052, 0.1, 0.07, 0.05, 0.02, [0.42, 0.4, 0.36], 0, { rx: Math.PI / 2 }); p.cyl(0.053, 0.06, 0.07, 0.05, 0.02, [0.4, 0.12, 0.07], 9, { rx: Math.PI / 2 }); }), cash: mk((p) => { for (const [x, z, y] of [[-0.05, 0, 0.02], [0.05, 0.03, 0.02], [0, 0.01, 0.055]]) { p.box(0.085, 0.034, 0.17, x, y, z, [0.31, 0.37, 0.27], 4); p.box(0.088, 0.036, 0.03, x, y, z, [0.7, 0.66, 0.52], 1); } }), bags: mk((p) => { for (let k = 0; k < 5; k++) p.box(0.5, 0.035, 0.3, (k & 1) * 0.02, 0.02 + k * 0.036, 0, [0.36 - k * 0.012, 0.31, 0.21], 4, { b: 0.012 }); p.box(0.05, 0.2, 0.31, 0.12, 0.1, 0, [0.1, 0.1, 0.08], 8); p.box(0.05, 0.2, 0.31, -0.12, 0.1, 0, [0.1, 0.1, 0.08], 8); }), wall: mk((p) => { for (let k = 0; k < 4; k++) { p.box(0.8, 0.03, 0.55, 0, 0.02 + k * 0.045, 0, [0.4, 0.37, 0.29], 4, { b: 0.008 }); p.box(0.82, 0.012, 0.57, 0, 0.042 + k * 0.045, 0, [0.32, 0.32, 0.31], 0); } }), tourn: mk((p) => { p.box(0.16, 0.05, 0.08, 0, 0.025, 0, [0.05, 0.05, 0.05], 8, { b: 0.01 }); p.box(0.05, 0.054, 0.084, 0.04, 0.027, 0, [0.6, 0.06, 0.04], 1); p.cyl(0.012, 0.17, 0, 0.062, 0, [0.12, 0.12, 0.12], 1, { ry: Math.PI / 2 }); }, true),
    splint: mk((p) => { p.cyl(0.06, 0.16, 0, 0.06, 0, [0.75, 0.3, 0.05], 1, { ry: Math.PI / 2, n: 16 }); p.cyl(0.045, 0.164, 0, 0.06, 0, [0.12, 0.25, 0.5], 1, { ry: Math.PI / 2, n: 16 }); p.cyl(0.063, 0.03, 0, 0.06, 0, [0.06, 0.06, 0.06], 8, { ry: Math.PI / 2, n: 16 }); }, true),
    morph: mk((p) => { p.box(0.2, 0.05, 0.12, 0, 0.025, 0, [0.62, 0.62, 0.6], 1, { b: 0.01 }); p.box(0.204, 0.054, 0.04, 0, 0.027, 0, [0.3, 0.14, 0.5], 1); }, true),
    epi: mk((p) => { p.box(0.2, 0.05, 0.12, 0, 0.025, 0, [0.75, 0.58, 0.08], 1, { b: 0.01 }); p.box(0.05, 0.054, 0.124, 0.06, 0.027, 0, [0.8, 0.3, 0.04], 1); }, true),
    saline: mk((p) => { p.box(0.16, 0.05, 0.22, 0, 0.025, 0, [0.55, 0.66, 0.72], 1, { b: 0.02 }); p.box(0.1, 0.006, 0.1, 0, 0.052, 0, [0.85, 0.85, 0.85], 1); p.box(0.1, 0.008, 0.025, 0, 0.053, -0.03, [0.1, 0.3, 0.65], 1); p.cyl(0.012, 0.05, 0, 0.02, 0.13, [0.8, 0.8, 0.8], 1); }, true),
    pack: mk((p) => { p.box(0.34, 0.22, 0.44, 0, 0.11, 0, [0.16, 0.16, 0.11], 4, { b: 0.07 }); p.box(0.24, 0.08, 0.26, 0, 0.23, 0, [0.12, 0.12, 0.085], 4, { b: 0.03 }); }) }; }
  /** Draw one of everything, through the real passes, before the cover lifts. */
  warm() {
    const f = this.fx, m = this.menuCam; this.resize(); this.environment(0, 0, 1e3); this.environment(0, -200, 1e3); f.falling = 1; const a = new Actor(0, 0, ''); a.spawn(0, 20, 0, 0); a.net = { n: 0 }; m.position.set(0, 60, 40); m.lookAt(0, 20, 0); m.updateMatrixWorld(); f.explosion(0, 20, 0); f.impact(0, 20, 0, 0, 1, 0, 14, CAL.i556); f.tracer(0, 20, 0, 5, 20, 0, 1); f.update(0.016); U.uEye.value.copy(m.position); this.soldiers.begin(null); this.soldiers.push(a); for (let i = 0; i < WEAPONS.length; i++) this.soldiers.gunAt(i, i - 7, 20, 0, 0); for (const m of this.soldiers.trims) { m.setMatrixAt(0, _pm.makeTranslation(0, 21, 0)); m.count = 1; } this.soldiers.end(); for (const k in this.lootMesh) this.lootMesh[k].count = 1; for (const k in this.combat.meshes) this.combat.meshes[k][0].visible = true; const V = this.player.vm, all = [...V.att.flat(), V.mini].filter(Boolean); for (const w of V.each()) w.g.visible = true; for (const q of all) q.visible = true; V.flash.visible = true; this.dot.visible = this.stage.cabin.visible = this.stage.helm.visible = true; this.fleet.warm(0, 20, 0);
    this.gfx.warm(this, m); for (const w of V.each()) w.g.visible = false; for (const q of all) q.visible = false; V.flash.visible = false; this.dot.visible = this.stage.cabin.visible = this.stage.helm.visible = false; this.fleet.cool(); for (const k in this.combat.meshes) this.combat.meshes[k][0].visible = false; f.p.fill(0); f.dn = 0; f.clearMarks(); for (const l of f.lights) l.t = 0; V.key = -1; // nothing is in hand now, so the next dress() must not be skipped
    this.programs = this.gfx.programs;
  }
  resize() { const w = innerWidth, h = innerHeight, k = Math.min(1, Math.sqrt((this.tier?.px || 1e6) / Math.max(w * h * devicePixelRatio ** 2, 1))) * devicePixelRatio * this.scale; const W = Math.max(320, Math.round(w * k)), H = Math.max(200, Math.round(h * k)); this.aspect = w / Math.max(h, 1); if (this.canvas.width !== W || this.canvas.height !== H) this.gfx.size(W, H); this.menuCam.aspect = this.aspect; this.menuCam.updateProjectionMatrix(); }
  setTier() { this.scale = 1; this.fx.scale = this.tier.fx; this.gfx.setTier(this); this.resize(); this.log('tier'); }
  log(why) { console.info(`[taskforce] ${why}: renderer=${this.gfx.kind} tier=${this.tierName}${this.s.tier === 'auto' ? ' (auto)' : ''} scale=${this.scale.toFixed(2)} buffer=${this.canvas.width}x${this.canvas.height} gpu=${this.gpu}`); }
  environment(x, z, dt) { const T = this.terrain, d = T.dry(x, z), s = T.snow(x, z), f = Math.max(0, 1 - d - s), e = this.env, k = 1 - Math.exp(-0.7 * dt), tn = MAP.cur.tint; for (const n in ENV.forest) { if (n === 'den') { e.den += (ENV.forest.den * f + ENV.dry.den * d + ENV.snow.den * s - e.den) * k; continue; } for (let i = 0; i < 3; i++) e[n][i] += ((ENV.forest[n][i] * f + ENV.dry[n][i] * d + ENV.snow[n][i] * s) * (tn?.[n]?.[i] ?? 1) - e[n][i]) * k; } this.skyNow(d, s, dt); }
  /** What a turn in the weather is called where the player stands. */
  forecast(k, was) {
    const m = this.me, T = this.terrain, sn = m && T.snow(m.x, m.z) > 0.5, dry = m && T.dry(m.x, m.z) > 0.5;
    if (k === 'clear') return 'The sky is clearing'; if (k === 'fog') return 'Fog settling in'; if (k === 'storm') return sn ? 'Snowstorm moving in' : dry ? 'Dust storm moving in' : 'Storm moving in';
    if (k === 'rain') return was === 'storm' ? 'The storm is easing' : sn ? 'Heavier snow moving in' : 'Rain moving in'; return was === 'rain' ? (sn ? 'The snow is easing' : 'The rain is stopping') : was === 'storm' ? 'The storm is passing' : was === 'fog' ? 'The fog is lifting' : 'Cloud moving in';
  }
  /** The weather on top of the biome's own light: what the sun, sky, haze, wind and rain are this frame. */
  skyNow(d, s, dt) {
    const e = this.env, w = this.weather.v, c = w.cloud, dust = d * w.st, lum = (v) => v[0] * 0.3 + v[1] * 0.59 + v[2] * 0.11, q = this.strike; let fl = 0;
    if (q) { q.t += dt; const a = clamp(1.25 - q.far / 2600, 0.3, 1.1); fl = this.s.reduced ? a * 0.16 * Math.max(0, 1 - q.t * 1.4) : a * (Math.exp(-q.t * 10) + (q.t > 0.13 ? 0.7 * Math.exp((0.13 - q.t) * 12) : 0)); U.uBolt.value.set(Math.cos(q.az), Math.sin(q.az), q.bs, this.s.reduced || q.t > 0.32 ? 0 : fl); if (q.t > 1) { this.strike = null; U.uBolt.value.w = 0; } }
    const ls = lum(e.sky), lf = lum(e.fog), sun = 1 - 0.95 * c, dim = 1 - 0.2 * c - 0.2 * w.rain - 0.12 * w.st; U.uSunCol.value.setRGB(...e.sun.map((v, i) => v * sun + fl * [0.5, 0.6, 0.8][i]));
    U.uSkyCol.value.setRGB(...e.sky.map((v, i) => lerp(v, ls * [0.95, 1, 1.06][i], c * 0.8) * (1 + 0.1 * c - 0.14 * w.rain - 0.16 * w.st) + fl * [0.55, 0.65, 0.85][i])); U.uGndCol.value.setRGB(...e.gnd.map((v) => v * (1 - 0.12 * c) + fl * 0.12));
    U.uFogCol.value.setRGB(...e.fog.map((v, i) => lerp(lerp(v, lf * [0.96, 1, 1.05][i], c * 0.85) * dim, [0.47, 0.37, 0.25][i], dust * 0.85) + fl * [0.16, 0.19, 0.25][i])); U.uFogDen.value = lerp(e.den, 0.0031, clamp(w.fog - 1, 0, 1) * 0.8) * (w.fog - 0.38 * clamp(2 - w.fog, 0, 1) + dust * 1.3); U.uExposure.value = 0.92 * (1 + 0.3 * c - 0.1 * w.st); U.uCloud.value = c;
    const wv = this.weather.wind, wind = U.uWind.value = wv.ms / WIND, wx = wv.x * wv.ms, wz = wv.z * wv.ms, tg = w.rain * (1 - s) * (1 - d * 0.35 - dust * 0.4); this.wet += clamp(tg - this.wet, -dt / 90, dt / 22); U.uWet.value = clamp(this.wet * 1.25, 0, 1);
    U.uRain.value = w.rain * (1 - s) * (1 - dust * 0.6); const snow = s > 0.3 ? (s - 0.3) / 0.7 * (0.4 + 0.6 * w.rain) : 0, fk = Math.max(snow, dust); U.uSel.value.set(dust > snow ? 1 : 0, dust > snow ? 0 : 1); if (dust > snow) U.uFlk.value.set(0.3, 0.225, 0.14, dust); else U.uFlk.value.set(0.93, 0.95, 1, Math.min(1, snow * 1.6)); U.uMix.value = damp(U.uMix.value, clamp(s > 0.3 ? s * 1.6 - 0.4 : dust * 0.6, 0, 1), 2, dt); this.fx.falling = Math.max(fk, w.rain);
    const live = this.paused && !this.net ? 0 : dt; U.uWindV.value.set(wx, wz); U.uVelR.value.set(wx * 0.62, -10.5, wz * 0.62); U.uFallR.value.addScaledVector(U.uVelR.value, live); _v.set(...(dust > snow ? [wx * 1.3, -0.3, wz * 1.3] : [wx * 0.45, -1.5 - w.rain * 0.8, wz * 0.45])); U.uFallS.value.addScaledVector(_v, live);
    const E = U.uEye.value; this.audio.weather(this.state === 'menu' ? 0 : U.uRain.value * (1 - d * 0.5), wind, this.world.roofed(E.x, E.y, E.z));
  }
  sight(x, z) { return this.terrain.snow(x, z) > 0.5 ? 125 * this.weather.sight() : this.terrain.dry(x, z) > 0.5 ? 185 * this.weather.sight(1) : 150 * this.weather.sight(); }
  camDist2(x, y, z) { const e = U.uEye.value; return (x - e.x) ** 2 + (y - e.y) ** 2 + (z - e.z) ** 2; }
  teamCol(t) { return TEAM[t]; }
  later(t, fn) { this.timers.push({ t, fn }); }
  fallTree(t, dx, dz) { const l = Math.hypot(dx, dz) || 1, g = this.world.treeGeos[t.sp].clone(); g.setAttribute('iTint', new THREE.InstancedBufferAttribute(new Float32Array(t.tint), 3)); const m = new THREE.InstancedMesh(g, this.world.folMat, 1); m.frustumCulled = false; this.scene.add(m); this.fallen.push({ m, t, ax: dz / l, az: -dx / l, a: 0, v: 0.12 }); if (this.fallen.length > 10) { const o = this.fallen.shift(); this.scene.remove(o.m); o.m.geometry.dispose(); } this.audio.at('tree', t.x, t.y + 3, t.z, 1, 16, 220); }

  // ------------------------------------------------------------- match lifecycle
  setup(modeId, o = {}) {
    this.ui.glassesIntroShown = this.ui.pendingGlassesIntro = false; // every match opens with the sunglasses
    this.resetWorld(); this.fleet.reset(); this.difficulty = o.difficulty ?? 0.5; this.ff = o.ff ?? true; this.time = 0; this.match.start(modeId, o.seed, o.sky); this.fleet.hold(this.match.mode.mins * 20); this.wet = 0; this.strike = null; U.uBolt.value.w = 0; U.uFallR.value.set(0, 0, 0); U.uFallS.value.set(0, 0, 0); const r = rng((Math.random() * 1e9) | 0), pick = handlePicker(r); this.actors = []; for (let i = 0; i < 10; i++) { const a = new Actor(i, i < 5 ? 0 : 1, pick()); this.actors[i] = a; a.look = randomLook(a.team, r); a.cash = START; a.weapon = PRIMARIES[i % PRIMARIES.length]; if (this.auth) a.brain = makeBrain(this, a, r); }
    if (this.auth) { this.match.militia().forEach((id, i) => { const a = new Actor(10 + i, 2, 'Militia'); a.weapon = [0, 2, 24, 3, 0, 19, 17, 10][i % 8]; a.look = randomLook(2, r); const s = SITES.find((q) => q.id === id); a.brain = new Brain(this, a, { skill: this.difficulty * 0.62, home: { x: s.x, z: s.z, r: s.sector !== undefined ? 24 : 13, id }, guard: true }); this.actors[a.id] = a; this.spawnAt(a, s.x, s.z, s.sector !== undefined ? 20 : 9); }); } else for (let i = 10; i < 27; i++) { this.actors[i] = new Actor(i, 2, 'Militia'); this.actors[i].look = randomLook(2, r); }
  }
  resetWorld() { this.combat.clear(); this.timers.length = 0; this.fx.p.fill(0); this.casings.clear(); this.fx.smokes.length = 0; for (const f of this.fallen) { this.scene.remove(f.m); f.m.geometry.dispose(); } this.fallen.length = 0; const W = this.world; W.clearHoles(); W.clearWorks(); if (W.brokenLog.length) { this.restore(); W.roofT = 0; W.roofRect = null; W.cover_(-512, -512, 512, 512); } W.queue.length = 0; W.brokenLog.length = 0; for (const p of W.pieces) { p.hp = p.hp0 ?? p.hp; if (p.need0) p.needs = p.need0; if (p.bld) { p.bld.broken = 0; p.bld.gone = false; } } for (const t of W.trees) t.hp = TREE_HP * t.s; for (const c of W.cover) c.by = -1; this.fx.clearMarks(); }
  snapshotWorld() { const W = this.world; for (const p of W.pieces) p.hp0 = p.hp; this.mats = new Map(); this.scene.traverse((o) => { if (o.isInstancedMesh && (o.name || o.geometry.attributes.aSway)) this.mats.set(o, o.instanceMatrix.array.slice()); }); }
  restore() { const W = this.world; for (const [m, a] of this.mats) { m.instanceMatrix.array.set(a); m.instanceMatrix.needsUpdate = true; } for (const p of W.pieces) if (p.dead && !p.work) { p.dead = false; if (p.col) { p.col.on = true; W.navDirty.push(p.col); } } for (const t of W.trees) if (t.dead) { t.dead = false; t.col.on = true; W.navDirty.push(t.col); } this.nav.settle(); W.shadowDirty = true; }
  take(id, name, seat, local) { const a = this.actors[id]; a.human = true; a.name = name; a.seat = seat; a.local = local; if (a.brain) { if (a.brain.cover) a.brain.cover.by = -1; a.brain = null; } a.net = null; if (local) { this.me = a; this.player.a = a; a.look = withGun(this.s.look, this.s.gunCamo, this.s.wrap); this.soldiers.side = a.team; } return a; }
  startSolo(modeId, o) { if (this.loading || this.going || this.entering) return; if (MODES[modeId]?.online) { this.ui.toast('That mode is for online matches'); return; } if (o.map && o.map !== MAP.id) { this.going = true; return this.ui.cover(o.map).finally(() => { this.going = false; }).then(() => this.lost || this.startSolo(modeId, o), (e) => { console.error(e); this.onLost('zone', 'That zone would not load. Your settings are saved.'); }); } this.auth = true; this.net = null; this.setup(modeId, o); this.take(0, o.name, 0, true); this.deployAll(); void this.enter(); }
  /** A short match opens on the way to the fight; the longer ones open at base, with time to buy and drive. */
  deployAll() { const at = this.match.modeId === 'short' ? 'drop' : 'base'; for (const a of this.actors) if (a.team < 2) this.spawnActor(a, at); }
  ally(a, b) { return a && b && a !== b && a.team === b.team && this.match.modeId !== 'ffa'; }
  async enter() {
    if (this.entering || this.state === 'play') return;
    this.entering = true; this.state = 'play'; this.paused = false; this.input.on = false;
    this.ui.enterPlay(); this.audio.music(false);
    try {
      await this.ui.matchLoading();
      if (this.state !== 'play') return;
      this.ui.startPendingGlassesIntro();
      this.countdown = 4.35; this.ui.countdown(this.countdown);
      this.input.on = true;
      // Ask for the mouse now; if the browser refuses, soft lock still lets you play.
      try { this.input.lock(); } catch { /* ignore */ }
    } finally { this.entering = false; this.paused = false; }
  }
  leave() { stopVote(this); this.swapping = null; this.lostCode = null; this.weather.start(1, 'clear', 5); this.wet = 0; this.strike = null; this.net?.close(); this.net = null; this.auth = true; this.state = 'menu'; this.me = null; this.player.a = null; this.match.phase = 'idle'; this.actors = []; this.input.on = false; if (document.pointerLockElement) document.exitPointerLock(); this.audio.music(true); }

  freeSpot(x, z, r, team) { let best = null, bs = -1; const ffa = this.match.modeId === 'ffa'; for (let k = 0; k < 26; k++) { const s = Math.random() * 6.28, q = Math.sqrt(Math.random()) * r, px = x + Math.cos(s) * q, pz = z + Math.sin(s) * q; if (!this.nav.free(px, pz)) continue; const y = this.world.ground(px, pz, 0.4, this.terrain.height(px, pz) + 0.3, 0.3); if (Math.abs(y - this.terrain.height(px, pz)) > 0.4) continue; let near = 999; for (const a of this.actors) if (a && a.alive) { const d = Math.sqrt(dist2(a.x, a.z, px, pz)), foe = ffa || a.team !== team; if (foe && d < 70 && this.world.clear(a.x, a.y + 1.6, a.z, px, y + 1.4, pz)) near = Math.min(near, d * 0.4); else near = Math.min(near, foe ? d : d * 6); } if (near > bs) { bs = near; best = [px, y, pz]; } } return best || [x, this.terrain.height(x, z), z]; }
  spawnAt(a, x, z, r) { const p = this.freeSpot(x, z, r, a.team), t = this.match.ext || this.match.sectors[this.match.hot] || { x: 0, z: 20 }, to = a.team === 2 ? Math.random() * 6 : Math.atan2(p[0] - t.x, p[2] - t.z); a.spawn(p[0], p[1], p[2], to); a.brain?.reset(); }
  /** The bomb and the two site posts. Built like the drones, so that both renderers draw them. */
  drawBomb(M) {
    const B = M?.modeId === 'snd' ? M.bomb : null; if (!B && !this.bombSet) return;
    if (!this.bombSet) {
      const mk = (f) => { const p = new Parts(); f(p); const o = new THREE.Mesh(p.build(), gearMat()); o.frustumCulled = false; o.visible = false; this.scene.add(o); return o; };
      const steel = [0.09, 0.11, 0.06], dark = [0.02, 0.02, 0.022], yellow = [0.6, 0.42, 0.02], red = [0.5, 0.02, 0.015];
      const bomb = mk((p) => {
        const box = (w, h, l, x, y, z, c) => p.box(w, h, l, x, y, z, c, 1);
        const round = (r0, r1, len, x, c) => { const g = new THREE.CylinderGeometry(r0, r1, len, 24); g.rotateZ(-Math.PI / 2); g.translate(x, 0.85, 0); p.put(g, c, 1); };
        round(0.55, 0.55, 2.0, 0, steel); round(0.12, 0.55, 0.7, 1.35, steel); round(0.55, 0.3, 0.6, -1.3, steel); // body, nose, tail
        for (const x of [-0.7, 0.75]) round(0.565, 0.565, 0.12, x, yellow);
        box(0.55, 0.05, 1.5, -1.5, 0.85, 0, dark); box(0.55, 1.5, 0.05, -1.5, 0.85, 0, dark); // fins
        for (const x of [-0.65, 0.65]) { box(0.2, 0.32, 1.2, x, 0.16, 0, dark); for (const z of [-0.45, 0.45]) box(0.2, 0.3, 0.14, x, 0.42, z, dark); } // cradle
        box(0.6, 0.18, 0.4, 0, 1.46, 0, dark); box(0.34, 0.02, 0.16, -0.05, 1.56, 0.05, [0.05, 0.3, 0.08]); // control box and screen
        [red, [0.02, 0.08, 0.4], yellow].forEach((c, i) => { const z = -0.14 + i * 0.07; box(0.5, 0.025, 0.025, 0.52, 1.45, z, c); box(0.025, 0.3, 0.025, 0.77, 1.3, z, c); });
      });
      this.bombSet = { bomb, lamp: mk((p) => p.ball(0.07, 0.2, 1.62, -0.1, [0.7, 0.008, 0.005], 7, { n: 10, k: 8 })) };
    }
    const S = this.bombSet, put = (o, s, on) => { o.visible = on; if (!on) return; o.position.set(s.x, this.world.ground(s.x, s.z, 0.3, this.terrain.height(s.x, s.z) + 0.2, 0.2), s.z); o.updateMatrixWorld(); };
    const at = B ? B.sites[B.at] : null;
    put(S.bomb, at, !!at); put(S.lamp, at, !!at && performance.now() % (M.t < 10 ? 300 : 1000) < 150);
  }

  /** True while this player is working the bomb with the defusal tablet. */
  defusing() { const B = this.match.bomb; return !!(this.match.modeId === 'snd' && B && B.at >= 0 && B.p > 0 && this.me?.alive && B.by === this.me.id); }

  spawnActor(a, at) {
    const pts = this.match.spawnPoints(a.team); let p = pts.find((q) => q.k === at); if (this.match.modeId === 'ffa') { p = pts.slice().sort((m, n) => { const near = (q) => Math.min(1e9, ...this.actors.filter((o) => o && o.alive && o !== a && o.team < 2).map((o) => dist2(o.x, o.z, q.x, q.z))); return near(n) - near(m); })[0] || pts[0]; } else if (!p) { p = pts[0]; if (a.brain && pts.length > 1 && Math.random() < 0.9) { const o = this.match.objectiveFor(a); p = pts.slice().sort((m, n) => dist2(m.x, m.z, o.x, o.z) - dist2(n.x, n.z, o.x, o.z))[0]; } } const back = a.deaths > 0; if (back) a.cash = Math.max(a.cash, FLOOR); let kit = null;
    if (a.brain) { let w = botGun(); for (let k = 0; k < 4 && PRICE[w] > a.cash; k++) w = botGun(); if (PRICE[w] > a.cash) w = ISSUE; a.cash -= PRICE[w]; a.weapon = w; a.att = randomAtt(w); } else { if (a.local) a.want = { w: this.s.primary, s: this.s.side }; kit = kitFor(a.want, a.cash); a.cash -= kit[2]; a.weapon = kit[0]; a.att = 0; } a.main = a.weapon; a.mainT = a.att; a.kits = { bags: 1, wall: 0, med: 1, plate: 0, frag: 1, smoke: 1, charge: 0, drone: 0, rccar: 0, ...issued() }; a.meter = a.bank = null; a.rlOn = false; a.roam = null; a.guns = kit ? new Set([kit[0], kit[1], ...MELEE]) : null; this.spawnAt(a, p.x, p.z, MAP.cur.spread ?? (p.k === 'base' ? 14 : p.k === 'drop' ? 24 : 20)); if (a.brain && a.team < 2 && a.cash >= 150 && Math.random() < 0.5) { a.cash -= 150; a.armor = 30; }
    this.net?.isHost && this.net.all({ e: 'spawn', i: a.id, p: [a.x, a.y, a.z, a.yaw].map((v) => Math.round(v * 100) / 100), w: a.weapon, t: a.att, s: kit?.[1], m: kit ? a.cash : undefined }); if (a.local) this.localSpawn(kit);
  }
  armLocal() { console.warn('[taskforce] player had no loadout; issuing one'); const m = this.me, P = this.player; P.equip(WEAPONS[m.weapon] ? m.weapon : this.s.primary, this.s.side); P.eyeY = m.y + 1.6; P.spec = null; this.ui.onSpawn(); }
  localSpawn(kit) { const w = kit?.[0] ?? ISSUE, sd = kit?.[1] ?? this.s.side; if (w !== this.s.primary) this.ui.toast(`Not enough cash for the ${WEAPONS[this.s.primary].name}. You were issued a ${WEAPONS[w].name}`); this.player.equip(w, sd); this.player.spawnIntro = !this.ui.glassesIntroShown; this.player.eyeY = this.me.y + 1.6; this.player.spec = null; this.ui.onSpawn(); }

  // ------------------------------------------------------------- combat events
  /** Any actor this machine controls fires. */
  fire(a, w, ox, oy, oz, dx, dy, dz, spread) { const seed = (Math.random() * 4294967295) >>> 0; this.combat.fire(a, w, ox, oy, oz, dx, dy, dz, spread, seed, false); if (w >= 100) this.mountFx(a, w, ox, oy, oz, dx, dy, dz); else this.shotFx(a, w); this.net?.fire(a.id, w, ox, oy, oz, dx, dy, dz, spread, seed); }
  remoteFire(a, w, ox, oy, oz, dx, dy, dz, spread, seed) { const W = wpn(w), veh = w >= 100; if (!W) return; if (veh) { const v = this.fleet.of(a); if (!v || !v.K.guns.some((q) => q.w === w && q.seat === a.vs)) return; } if (this.auth && a.human) { if (!a.alive || (!veh && a.guns && !a.guns.has(w)) || !(Math.hypot(ox - a.x, oz - a.z) <= (veh ? 14 : 6)) || ![oy, dx, dy, dz].every(Number.isFinite) || !this.meter(a, w, W, veh)) return; } this.combat.fire(a, w, ox, oy, oz, dx, dy, dz, spread, seed, true); if (veh) this.mountFx(a, w, ox, oy, oz, dx, dy, dz); else this.shotFx(a, w); }
  /** Sound, flash and alarm for a gun bolted to a vehicle. */
  mountFx(a, w, x, y, z, dx, dy, dz) { const W = wpn(w); this.audio.shot(a, W.snd, x, y, z, false); if (W.proj === 'shell') this.audio.boom(x, y, z); this.fleet.flash(a, w, x, y, z, dx, dy, dz); this.noise(a, 190); }
  shotFx(a, w) { const W = statsFor(w, a.weapon === w ? a.att : 0); if (W.melee) { if (a.local) this.audio.ui2('swish', 0.6); else this.audio.at('swish', a.rx, a.ry + 1.2, a.rz, 0.7, 4, 25); this.noise(a, 5); return; } this.audio.shot(a, W.snd, a.local ? 0 : a.rx, a.ry + 1.4, a.rz, W.quiet); if (!a.local) this.brass(a, W); if (!a.local && !W.quiet) { const c = Math.cos(a.pitch), dx = -Math.sin(a.yaw) * c, dy = Math.sin(a.pitch), dz = -Math.cos(a.yaw) * c, f = performance.now() - a.muzAt < 60, x = f ? a.mx : a.rx + dx * 0.8, y = f ? a.my : a.ry + 1.45, z = f ? a.mz : a.rz + dz * 0.8; if (this.camDist2(x, y, z) < 90000) this.fx.muzzle(x, y, z, dx, dy, dz, (W.kick > 1.6 ? 1.5 : 1) * (W.hide ? 0.45 : 1)); } this.noise(a, (W.quiet ? (W.hush ? 24 : 42) : W.hush ? 90 : 120) * (W.trace ? 1.3 : 1)); }
  /** Someone else's spent case, thrown from about where their ejection port is. Your own come from the gun in your hands. */
  brass(a, W) {
    if (W.rocket) return; if (W.wheel) { a.spent = Math.min(W.mag, (a.spent || 0) + 1); a.spentCal = W.cal; return; } // a revolver keeps them till the reload
    if (this.camDist2(a.rx, a.ry, a.rz) > 2500) return; const toss = () => {
      if (!a.alive) return; const s = Math.sin(a.yaw), c = Math.cos(a.yaw), up = a.stanceV > 1.5 ? 0.3 : a.stanceV > 0.5 ? 0.95 : 1.38, side = 1.2 + Math.random() * 0.8, back = Math.random() * 0.5;
      this.casings.eject(W.cal, _eA.set(a.rx + c * 0.12 - s * 0.35, a.ry + up, a.rz - s * 0.12 - c * 0.35), _eB.set(c * side + s * back, 1 + Math.random() * 0.8, -s * side + c * back), a.yaw);
    };
    if (W.bolt || W.tube) this.later(W.bolt ? 0.6 : 0.36, toss); else toss();
  }
  noise(a, r) { if (!this.auth) return; r *= 1 - 0.35 * this.weather.v.rain; for (const o of this.actors) if (o && o.brain && o.alive && this.match.foe(o, a)) o.brain.hear(a.x, a.z, r); }
  whizz(ox, oy, oz, dx, dy, dz, t, owner, v = 400) { const m = this.me; if (!m || !m.alive || owner === m || !owner || this.ally(owner, m)) return; const e = U.uEye.value, x = e.x - ox, y = e.y - oy, z = e.z - oz, k = x * dx + y * dy + z * dz; if (k < 0 || k > t) return; const q = x * x + y * y + z * z - k * k; if (q < 5) { this.audio.whizz(ox + dx * k, oy + dy * k, oz + dz * k, v > 343); this.player.shake = Math.min(this.player.shake + 0.0022, 0.012); this.ui.suppress(0.35); } }
  /** May `by` hurt `t`? Militia never hurt their own, so a garrison cannot empty itself. */
  canHurt(by, t) { if (!by || by === t) return true; if (this.match.modeId === 'ffa' && by.team < 2 && t.team < 2) return true; return by.team !== t.team || (this.ff && t.team < 2); }
  bulletHit(by, t, dmg, w, zone, dist) { if (!by || !this.canHurt(by, t)) return; if (by.local) { if (this.ally(by, t)) this.ui.friendly(t); else this.ui.hit(zone === 2, false); } if (this.auth) this.hurt(t, dmg, by, w, zone); else if (by.local) this.net.toHost({ e: 'claim', i: t.id, d: Math.round(dmg), w, z: zone, r: Math.round(dist) }); }
  hurt(t, dmg, by, w, zone = 1, dir) {
    if (!this.auth || !t.alive || t.spawnGrace > 0 || this.match.phase === 'end' || !this.canHurt(by, t)) return;
    if (by && this.ally(by, t) && !by.human && t.human) dmg *= 0.5;
    const n = this.time, cut = !NOCUT.has(w), gun = typeof w === 'number'; if (t.armor > 0 && zone === 1) { const s = Math.min(t.armor, dmg * 0.55); t.armor -= s; dmg -= s; } if (gun && zone === 2) dmg = Math.max(dmg, t.hp); t.hp -= dmg; t.lastHurt = n; if (t.flT > 0.18) t.flT = 0; if (by) { t.lastBy = by.id; t.brain?.hurt(by); if (by !== t) { const h = (t.hits ||= {})[by.id] ||= [0, 0]; h[0] = n; h[1] += dmg; } }
    if (t.human && t.hp > 0) { // only people break bones: bots carry no splints
      const blast = cut && dir && zone === 0, again = gun && !blast && dmg >= BREAK.again && n - t.wndT > 0.12;
      if ((w === 'fall' && dmg >= BREAK.fall) || ((blast || w === 'ram') && dmg >= BREAK.blast)) { t.legBrk = true; t.legHurt = Math.max(t.legHurt || 0, 0.8); }
      else if (again && zone === 3 && t.armHurt >= 0.5) t.armBrk = true; else if (again && zone === 0 && t.legHurt >= 0.5) t.legBrk = true; }
    if (gun && t.hp > 0 && zone === 3) t.armHurt = Math.min(1, (t.armHurt || 0) + 0.55); if (gun && t.hp > 0 && zone === 0) t.legHurt = Math.min(1, (t.legHurt || 0) + 0.55);
    if (cut && dmg > 12 && n - t.wndT > 0.12) { t.wndT = n; t.bleed = Math.min(WOUNDS, t.bleed + (dmg > 55 ? 2 : 1)); } // one hole, one wound; a blast of pellets is still one
    if (cut) { t.shock = Math.max(0, t.shock - (n - t.shockT) * SHOCK.fade) + dmg; t.shockT = n; if (t.hp > 0 && dmg >= SHOCK.hit && t.shock >= SHOCK.sum && n >= t.downN && t.veh < 0 && !(t.morphT > 0)) { t.downT = SHOCK.down; t.downN = n + SHOCK.again; this.audio.at('flesh', t.rx, t.ry + 0.6, t.rz, 0.7, 6, 40); } }
    if (t.human) this.tellHp(t, by, dmg); if (t.hp <= 0) this.kill(t, by, w, zone, dir);
  }
  tellHp(t, by, dmg = 0) { if (t.local) { if (dmg) this.onHurt(by, dmg); } else this.net?.json(t.seat, { e: 'hp', h: Math.round(t.hp), a: Math.round(t.armor), b: t.bleed, k: Math.round(t.downT * 10) / 10, d: Math.round(dmg), f: by ? by.id : -1, arm: t.armHurt || 0, leg: t.legHurt || 0, c: packCare(t) }); }
  onHurt(by, dmg) { this.player.hurtPain(dmg); this.audio.ui2('hurt', clamp(dmg / 35, 0.4, 1)); this.player.hurtK = clamp(dmg / 40, 0.3, 1) * (Math.random() < 0.5 ? -1 : 1) * (this.me?.morphT > 0 ? 0.25 : 1); this.ui.hurt(by ? Math.atan2(-(by.x - this.me.x), -(by.z - this.me.z)) : null, dmg); }
  selfDamage(a, d, w) { if (this.auth) this.hurt(a, d, null, w, 0); else this.net.toHost({ e: 'self', d: Math.round(d), w }); }
  /** Tell the host where to send us, and what we would like to carry when it does. */
  tellWant() { if (this.net && !this.auth) this.net.toHost({ e: 'spawn', k: this.ui.wantSpawn, w: this.s.primary, s: this.s.side }); }
  /** What ails somebody, as far as a squadmate can tell. */
  needsAid(t) { return this.auth ? ailOf(t) : t.ail; }
  purse() { const A = this.actors, o = []; for (let i = 0; i < 10; i++) o.push([A[i].cash, A[i].alive ? ailOf(A[i]) : 0, A[i].guns ? [...A[i].guns] : 0]); return o; }
  /** One dressing: two wounds closed and some strength back. */
  heal(a, n = 45) { a.hp = Math.min(MAXHP, a.hp + n); a.bleed = Math.max(0, a.bleed - 2); a.armHurt = eased(a.armHurt, a.armBrk); a.legHurt = eased(a.legHurt, a.legBrk); if (a.local && (a.armHurt > 0 || a.legHurt > 0)) this.ui.toast(a.armBrk || a.legBrk ? 'The fracture needs a splint' : a.legHurt ? 'Still limping' : 'Arms still unsteady'); if (!this.auth) this.net.toHost({ e: 'heal' }); else if (!a.local) this.tellHp(a); else if (a.local) this.tellHp(a); }
  /** One thing from the medical kit, used on oneself. */
  care(a, k) { if (!isMed(k)) return; treat(a, k); if (!this.auth) this.net.toHost({ e: 'care', k }); else if (!a.local) this.tellHp(a); }
  /** Authority: a guest used something from the kit. What would do nothing goes back to them. */
  careFor(a, k, t) {
    if (!isMed(k) || !a.alive || !(a.kits?.[k] > 0)) return; const own = t === a;
    if (this.time - (a.careAt ?? -9) < 0.45) { if (own) this.tellHp(a); this.net.json(a.seat, { e: 'give', it: { k } }); return; }
    a.careAt = this.time; this.spend(a, k);
    if (own) { if (unfit(a, k)) { this.tellHp(a); this.refund(a, k); } else this.care(a, k); } else if (!this.aid(a, t, k)) this.refund(a, k);
  }
  refund(a, k) { this.stock(a, { k }); this.net.json(a.seat, { e: 'give', it: { k } }); }
  /** Dress somebody else's wounds, or give them k from the medical kit. */
  aid(a, t, k) { if (!t || !t.alive || t === a || !this.ally(a, t) || Math.hypot(t.x - a.x, t.z - a.z) > 3.6) return false; if (isMed(k)) { if (!this.auth) { this.net.toHost({ e: 'care', k, i: t.id }); return true; } if (unfit(t, k, true)) return false; treat(t, k); if (t.human) this.tellHp(t); this.award(a, 60, 'TREATED'); this.say(t, a.name + ' treated you: ' + MEDS[k].n.toLowerCase()); return true; } if (!this.auth) { this.net.toHost({ e: 'aid', i: t.id }); return; } if (t.hp > 88 && !t.bleed && !t.armHurt && !t.legHurt) return; this.heal(t); this.award(a, 60, 'TREATED'); if (t.local) this.ui.toast(`${a.name} dressed your wounds`); }
  plate(a) { if (this.auth) { a.armor = Math.min(MAXARMOR, a.armor + 30); if (!a.local) this.tellHp(a); } else { a.armor = Math.min(MAXARMOR, a.armor + 30); this.net.toHost({ e: 'plate' }); } }
  kill(t, by, w, zone, dir) {
    if (!t.alive) return; const d = dir || (by && by !== t ? [t.x - by.x, t.z - by.z] : [0, 0]), foe = by && by !== t && this.match.foe(by, t); if (foe) { by.kills++; if (this.match.modeId !== 'ffa' && by.team < 2 && t.team < 2) this.match.score[by.team] += this.match.modeId === 'tdm' ? 1 : arenaMode(this.match.modeId) ? 0 : 2; this.award(by, t.team === 2 ? 50 : 100, t.team === 2 ? 'MILITIA DOWN' : zone === 2 ? 'HEADSHOT' : 'ENEMY DOWN'); if (by.team < 2) for (const id in t.hits) { const o = this.actors[id], h = t.hits[id]; if (o && o !== by && (this.match.modeId === 'ffa' || o.team === by.team) && this.time - h[0] < 14 && h[1] >= 20) this.award(o, 40, 'ASSIST'); } } else if (by && by !== t && by.team < 2) { by.tks++; this.match.score[by.team] = Math.max(0, this.match.score[by.team] - 4); this.award(by, -100, 'FRIENDLY FIRE'); }
    let l; if (this.auth) { this.match.dropCarrier(t); l = this.spill(t); } const msg = { e: 'die', i: t.id, b: by ? by.id : -1, w: w ?? -1, z: zone, d, l }; this.net?.isHost && this.net.all(msg); this.onDie(msg);
  }
  /** What a man carried stays where he fell: his gun, some of his kit, and half his money. */
  spill(t) {
    const R = Math.random, x = t.x, z = t.z, y = t.veh >= 0 ? this.terrain.height(x, z) : this.world.ground(x, z, 0.3, t.y + 0.3, 0.1), M = this.match, side = t.yaw + 1.2; const cash = t.team < 2 ? Math.floor(t.cash * SPILL / 5) * 5 : 15 + Math.round(R() * 9) * 5; if (t.team < 2) t.cash -= cash;
    const tag = (this.spillN = (this.spillN || 0) + 1), out = [tag, -1, -1], items = [{ k: 'ammo' }]; if (t.armor > 5 || R() < (t.team < 2 ? 0.3 : 0.1)) items.push({ k: 'plate' }); if (R() < (t.team < 2 ? 0.6 : 0.25)) items.push({ k: 'med' }); if (t.team < 2 && R() < 0.4) items.push({ k: 'food' }); if (R() < (t.team < 2 ? 0.4 : 0.15)) items.push({ k: MED_IDS[Math.floor(R() * MED_IDS.length)] }); if (t.team < 2 || R() < 0.6) out[2] = M.drop(x, y, z, { k: 'pack', items, n: cash, f: t.human ? t.team : 9, o: tag }, 120).id;
    let w = t.weapon, a = t.att, mag, res, res2; if (t.brain?.own) [w, a] = t.brain.own; else if (t.human) { if ((WEAPONS[w]?.pistol || WEAPONS[w]?.melee) && t.main >= 0) { w = t.main; a = t.mainT; } if (t.local && this.player.inv) { const l = this.player.inv.slots, s = l.find((q) => q && q.w === w) || l[0]; if (s) { w = s.w; a = s.t; mag = s.mag; res = s.res; res2 = s.res2; } } } if (WEAPONS[w] && !WEAPONS[w].melee && (t.team < 2 || R() < 0.4)) out[1] = M.drop(x + Math.cos(side) * 0.7, y, z - Math.sin(side) * 0.7, { k: 'w', w, t: a, mag, res, res2, o: tag }, 120).id; return out;
  }
  /** What a body dropped follows it down: the gun in its hands is the one to pick up, and the kit ends beside it. */
  tieLoot(t, l) { if (!Array.isArray(l) || t.hidden) return; const L = this.match.loot, tag = l[0], own = (i) => { const q = L[i]; return q?.item && q.item.o === tag ? q : null; }; t.fall.loot = { a: t, tag, gun: own(l[1]), kit: own(l[2]), done: false, at: this.time }; (this.fallenLoot ||= []).push(t.fall.loot); for (const q of [t.fall.loot.gun, t.fall.loot.kit]) if (q) q.fell = t.fall.loot; }
  stepLoot() { const F = this.fallenLoot; if (!F?.length) return; for (let i = F.length - 1; i >= 0; i--) { const f = F[i], R = f.a.fall?.loot === f ? f.a.rag : null; if (R && !f.R) { f.R = R; if (f.gun && R.gun && f.gun.item?.w === R.gun.w) { R.gun.show = false; f.tied = true; } }
    const gone = f.a.fall?.loot !== f || this.time - f.at > 6, put = (q, p) => { if (p && q?.item?.o === f.tag) { [q.x, q.y, q.z] = p; this.sendLoot(q); } };
    if (!f.laid && (gone || (f.R && (f.R.asleep || (f.R.down >= 0 && f.R.t - f.R.down > 0.15) || f.R.t > 2.5)))) { f.laid = this.time || 1e-3; if (R) { f.from = [R.p[0], R.p[1], R.p[2]]; if (this.auth) { const s = restSpots(f.a, this.world); put(f.kit, s.kit); if (f.tied) put(f.gun, s.gun); } } }
    if (!f.done && (gone || f.R?.asleep || f.R?.t > 3.5)) { f.done = true; if (R && this.auth && f.tied) put(f.gun, restSpots(f.a, this.world).gun); else if (!R && f.tied) { if (this.auth) put(f.gun, restSpots({ rag: f.R }, this.world).gun); f.tied = false; } }
    if (f.done && (!f.tied || f.gun.item?.o !== f.tag)) F.splice(i, 1); } }
  onDie(m) {
    const t = this.actors[m.i], by = this.actors[m.b]; if (!t) return; if (t.veh >= 0) { const v = this.fleet.of(t), p = v.dead ? null : this.fleet.exit(t, v); if (p) p[1] = this.world.ground(p[0], p[2], 0.3, p[1] + 0.3, 0.3); t.alive = false; this.fleet.apply(t, -1, 0, p); t.chute = false; t.hidden = v.dead; } t.alive = false; t.hp = 0; t.deaths++; t.deadT = 0; beginFall(t, m.d, m.z, m.w); this.tieLoot(t, m.l); const arena = arenaMode(this.match.modeId); t.respawn = t.team === 2 ? 130 + Math.random() * 60 : arena && t.local ? -1 : arena ? 3 : 7; if (!this.auth && by && this.match.foe(by, t)) by.kills++; if (t.local && by && this.ally(by, t)) this.ui.toast(`${by.name} hit you by mistake`); this.ui.killfeed(by, t, m.w, m.z === 2); if (by && by.local && by !== t) { this.ui.hit(m.z === 2, true); } this.audio.at('flesh', t.rx, t.ry, t.rz, 0.8, 6, 40);
    if (t.local) { this.tellWant(); this.input.mb.fill(false); this.ui.onDeath(by, m.w); this.player.spec = { x: t.x, y: t.y + 1.2, z: t.z, yaw: t.yaw, by, t: 0 }; this.player.busy = null; }
  }
  /** Authority: points for the board and cash for the pocket, with the reason. k scales the cash. */
  award(a, pts, why, k = 1) { if (!this.auth || !a) return; const c = Math.round((PAY[why]?.[0] || 0) * k); a.points = Math.max(0, a.points + pts); a.cash = Math.max(0, a.cash + c); if (a.local) this.ui.score(c, why); else if (a.human) this.net?.json(a.seat, { e: 'pts', p: pts, y: why, c, m: a.cash }); }
  // ------------------------------------------------------------- money and cover
  shop() { return this.me ? shopAt(this.me, this.match, BASES, SECTOR_R) : null; }
  /** Ask for something on the price list. */
  buy(id) { const q = ware(id); if (!q || !this.me) return; const no = this.player.full(q.it); if (no) { this.ui.toast(no); return; } const t = q.w === undefined ? 0 : savedAtt(this.s, q.w); if (this.auth) { const no = this.sell(this.me, id, t, (it) => this.player.receive(it)); if (no) this.ui.toast(no); } else if (this.time - (this.buyAt ?? -9) > 0.15) { this.buyAt = this.time; this.net.toHost({ e: 'buy', i: q.id, t }); } }
  /** Authority: take the money and hand it over. Returns why not, if not. */
  sell(a, id, t, give) {
    const q = ware(id), at = shopAt(a, this.match, BASES, SECTOR_R); if (!q) return 'Not on the list'; if (!at) return 'Supply is open at your base and in sectors your side holds'; if (q.v && at !== 'base') return 'Vehicles are delivered at your base'; if (a.cash < q.p) return `${q.n} costs ${money(q.p)}. You have ${money(a.cash)}`;
    if (q.v) { const v = this.fleet.deliver(a, q.v); if (!v) return `No ${q.n} left to send`; const d = Math.round(Math.hypot(v.x - a.x, v.z - a.z)); this.say(a, `${q.n} delivered, ${d} m away`); } this.award(a, 0, 'SPENT', q.p); if (q.v) return null;
    this.stock(a, q.it); const back = give(q.it || { k: 'w', w: q.w, t: fixAtt(q.w, t | 0) }); if (q.w !== undefined) this.own(a, q.w, fixAtt(q.w, t | 0)); if (back) this.match.drop(a.x, a.y, a.z, back); return null;
  }
  /** The authority's own count of what each man carries. */
  stock(a, it) { if (!it || !a.kits) return; if (it.k === 'pack') { for (const q of it.items || []) this.stock(a, q); return; } if (it.k === 'ammo') for (const w in a.meter) a.meter[w].left += WEAPONS[w]?.rocket ? 1 : (WEAPONS[w]?.mag || 0) * 3; if (it.k in a.kits) a.kits[it.k] = Math.min(CAP[it.k], a.kits[it.k] + (EACH[it.k] || 1)); }
  spend(a, k) { if (!a.kits || !(a.kits[k] > 0)) return false; a.kits[k]--; return true; }
  /** Could a round from here have got there? Thin stuff is passed as the round itself would pass it. */
  through(a, t, w) {
    const W2 = this.world, H = W2.hit, K = CAL[w.cal] && roundOf(w); if (!K) return false;
    for (const [up, at] of [[0.05, 1.1], [0, 1.6], [0, 0.35]]) { let x = a.x, y = a.y + EYE[a.stance] + up, z = a.z, dx = t.x - x, dy = t.y + at - y, dz = t.z - z, left = Math.hypot(dx, dy, dz) || 1, f = 1; dx /= left; dy /= left; dz /= left;
      for (let n = 0; n < 5; n++) { if (left < 0.3 || !W2.ray(x, y, z, dx, dy, dz, left - 0.25, false)) return true; const c = H.col; if (!c?.pc) break; const s = H.t; f = W2.bite(c, x + dx * s, y + dy * s, z + dz * s, H.nx, H.ny, H.nz, dx, dy, dz, K, f, true); if (!f) break; const go = s + W2.bit.len; x += dx * go; y += dy * go; z += dz * go; left -= go; } } return false;
  }
  /** Is this a step a body could have taken since the last one? Its own running pace, feet on something, nothing solid in between. */
  stride(a, now, x, y, z) {
    if (![x, y, z].every(Number.isFinite) || Math.abs(x) > 520 || Math.abs(z) > 520) return false; if (a.veh >= 0) { a.roam = null; return true; } const r = a.roam ||= { t: now, m: 9, u: 4, air: 0 }, dt = now - r.t, W = this.world, h = this.terrain.height(x, z), up = y - a.y; r.m = Math.min(9, r.m) + dt * (a.chute ? 26 : 0.4 + 6.2 * (WEAPONS[a.weapon]?.move || 1) * (a.epiT > 0 || a.crashT > 0 ? RUSH : 1)); r.u = Math.min(4, r.u) + dt * 7; r.t = now; const d = Math.hypot(x - a.x, z - a.z); let bad = d > r.m || up > r.u || y < h - 0.7;
    if (!bad) { const s = W.ground(x, z, RAD, y + 0.1, STEP); if (y - s < 0.6) { r.air = 0; a.chute = false; } else if (y - s > 2.1 && up > -0.02) r.air += dt; if (r.air > 0.9) { bad = true; r.air = 0; const f = W.ground(a.x, a.z, RAD, a.y + 0.1, STEP); a.y = a.ry = f; if (a.net) for (const q of a.net.q) q[2] = f; } }
    if (!(Math.hypot(a.x - r.x, a.z - r.z) < 0.05)) { r.x = a.x; r.z = a.z; } const e = Math.hypot(x - r.x, z - r.z);
    if (!bad && e > 0.02) { const H = HEIGHT[a.stance] || 1.8, solid = (k) => W.ray(r.x, a.y + H * k, r.z, (x - r.x) / e, 0, (z - r.z) / e, e, false) && W.hit.col; bad = !!solid(0.55) && !!solid(0.85); if (!bad) { r.x = x; r.z = z; } }
    if (bad) { if (now - (a.snapT ?? -9) > 1) { a.snapT = now; this.net.json(a.seat, { e: 'snap', p: [a.x, a.y, a.z].map((v) => Math.round(v * 100) / 100) }); } return false; } r.m -= d; if (up > 0) r.u -= up; return true;
  }
  /** The authority's own round counter for a guest's gun. Rounds come out of a magazine, a magazine takes a reload, and both take time out of one bank. */
  meter(a, w, W, veh) {
    const n = performance.now() * 0.001, K = a.bank ||= { t: n, s: 4 }, p = (a.sh?.id === W.id ? a.sh : W).pellets || 1, slow = W.rpm < 150, one = 60 / W.rpm; K.s = Math.min(4, K.s + n - K.t); K.t = n;
    const R = (a.meter ||= {})[w] ||= { r: 0, t: n, c: 0, n: 0, left: Math.round(W.res * 1.5) + W.mag * 5 + 2 }, rate = Math.max(0, R.r - (n - R.t) / one) + 1; if (rate > (slow ? 2.3 : Math.max(7, 0.7 / one))) return false;
    if (!veh && !W.melee) { if (a.rlOn) this.refill(a, w); const q = a.weapon === w ? statsFor(w, a.att).mag : Math.round(W.mag * 1.5); if (R.n >= q + (W.rocket || W.tube || W.wheel || W.cls === 'lmg' ? 0 : 1) || R.left <= 0 || K.s < one * 0.85) return false; R.n++; R.left--; K.s -= one * 0.85; }
    R.r = rate; R.t = n; R.c = Math.min((slow ? 2.5 : 12) * p, R.c + p * 1.25); return true;
  }
  /** A guest has finished, or broken off, a reload. */
  refill(a, w) { a.rlOn = false; const R = a.meter?.[w], K = a.bank, W = WEAPONS[w]; if (!R || !K || !R.n) return; const n = performance.now() * 0.001; K.s = Math.min(4, K.s + n - K.t); K.t = n; const S = statsFor(w, a.att), c = W.tube ? 0.2 + 0.3 * R.n : Math.min(S.rel, S.relE) * 0.9; if (K.s < c) return; K.s -= c; R.n = 0; }
  /** Is there a round of this gun in the air that could have done it? */
  owed(a, w) { const R = a.meter?.[w]; if (!R || !(R.c >= 1) || performance.now() * 0.001 - R.t > 2.2) return false; R.c--; return true; }
  /** The authority remembers which guns a guest was really given. */
  own(a, w, t) { if (a.meter) delete a.meter[w]; a.guns?.add(w); a.backBy = this.time + 5; if (!WEAPONS[w].pistol) { a.main = w; a.mainT = t; } }
  /** A line on one player's own screen. */
  say(a, t) { if (a.local) this.ui.toast(t); else if (a.human) this.net?.json(a.seat, { e: 'say', t }); }
  /** Put cover up in front of somebody. Anyone may ask; the authority checks the ground and what they carry. */
  build(a, kind, x, z, yaw) {
    if (!this.auth) { this.net.toHost({ e: 'build', k: kind, p: [x, z, yaw].map((v) => Math.round(v * 100) / 100) }); return true; } const W = this.world; if (!a.alive || !this.roomFor(kind, x, z, yaw) || Math.hypot(x - a.x, z - a.z) > 6) return false; if (a.human) { if (!a.kits || !(a.kits[kind] > 0)) return false; a.kits[kind]--; }
    const p = [x, z, yaw].map((v) => Math.round(v * 100) / 100), m = { e: 'work', i: W.nextWork(kind), p }; this.net?.isHost && this.net.all(m); this.onWork(m); for (const s of this.match.sectors) if (dist2(s.x, s.z, x, z) < 45 * 45 && this.time - (a.bltT ?? -99) > 20) { a.bltT = this.time; this.award(a, 30, 'COVER BUILT'); break; } return true;
  }
  /** Fit ground, and nobody standing in it. */
  roomFor(kind, x, z, yaw) { const c = Math.cos(yaw), s = Math.sin(yaw), e = (kind === 'wall' ? 1.2 : 1.5) + 0.3; for (const o of this.actors) { if (!o || !o.alive || o.veh >= 0) continue; const X = o.x - x, Z = o.z - z; if (Math.abs(X * c - Z * s) < e && Math.abs(X * s + Z * c) < 0.85) return false; } return this.world.canRaise(kind, x, z, yaw); }
  onWork(m, quiet) { const w = this.world.raise(m.i, ...m.p, m.d); if (!w || quiet) return; const [x, z, yaw] = m.p, y = this.terrain.height(x, z), c = Math.cos(yaw), s = Math.sin(yaw), sn = this.terrain.snow(x, z) > 0.5, q = sn ? [0.82, 0.85, 0.9] : [0.45, 0.38, 0.28]; this.audio.at('i_dirt', x, y + 0.5, z, 1, 10, 90); for (let k = -3; k < 4; k++) this.fx.emit(x + c * k * 0.45, y + 0.25, z - s * k * 0.45, (Math.random() - 0.5) * 0.7, 0.5, (Math.random() - 0.5) * 0.7, 1.1, 0.5, 1.1, 0.1, 1.4, ...q, 0.32, 0, 0); }
  launch(a, kind, x, y, z, vx, vy, vz) { this.combat.throwNade(kind, a.id, x, y, z, vx, vy, vz, !this.auth); this.net?.all({ e: 'nade', i: a.id, k: kind, p: [x, y, z, vx, vy, vz].map((v) => Math.round(v * 100) / 100) }); }
  explode(x, y, z, kind, by, direct = -1) { // authority
    const m = { e: 'boom', p: [x, y, z].map((v) => Math.round(v * 100) / 100), k: kind, b: by }; this.net?.isHost && this.net.all(m); this.onBoom(m); const [r, dmg, brk] = { frag: [8.5, 135, 260], rocket: [6.5, 170, 1500], charge: [5, 150, 2100], barrel: [6.5, 120, 420], tank: [15, 260, 2600], shell: [5.6, 200, 2400], hydra: [4.8, 105, 620], wreck: [7.5, 130, 420] }[kind]; this.lastBoomBy = by; const o = this.actors[by]; this.world.explode(x, y, z, r * 0.62, brk); this.fleet.blast(x, y, z, r, kind, by, direct);
    for (const a of this.actors) { if (!a || !a.alive || (a.veh >= 0 && this.fleet.list[a.veh].K.shut)) continue; const dx = a.x - x, dy = a.y + 0.8 - y, dz = a.z - z, d = Math.hypot(dx, dy, dz); if (d > r || !this.canHurt(o, a)) continue; if (!this.world.clear(x, y + 0.35, z, a.x, a.y + EYE[a.stance] * 0.75, a.z, false) && d > 1.6) continue; const n = dmg * Math.pow(1 - d / r, 1.15) * (a.veh >= 0 ? 0.55 : 1); if (o && o.local && o !== a) { if (this.ally(o, a)) this.ui.friendly(a); else this.ui.hit(false, false); } this.hurt(a, n, o || null, { rocket: W_IDX.rl7, shell: 101, hydra: 103 }[kind] ?? kind, 0, [dx, dz]); } this.noise({ team: 9, x, z }, 160);
  }
  onBoom(m) { const [x, y, z] = m.p, r = { frag: 5.5, rocket: 6.5, charge: 7, barrel: 7, tank: 14, shell: 6.5, hydra: 4.4, wreck: 10 }[m.k] || 6; this.fx.explosion(x, y, z, r); this.later(0.03, () => this.world.scar(x, y, z, r * 0.5)); this.audio.boom(x, y, z); const d = Math.sqrt(this.camDist2(x, y, z)); this.player.shake = Math.min(0.045, this.player.shake + r * 0.02 / (1 + d * 0.16)); if (!this.auth) { const n = this.combat.nades, i = n.findIndex((q) => q.kind === m.k && Math.hypot(q.x - x, q.y - y, q.z - z) < 14); if (i >= 0) { if (n[i].m) n[i].m.visible = false; n.splice(i, 1); } } }
  friendInLine(a, d) { const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw); for (const o of this.actors) { if (!o || o === a || !o.alive || !this.ally(a, o)) continue; const x = o.x + o.vx * 0.12 - a.x, z = o.z + o.vz * 0.12 - a.z, k = x * fx + z * fz; if (k > 0.3 && k < d + 6 && Math.abs(x * fz - z * fx) < 0.7 + k * 0.022) return true; } return false; }
  /** Is somebody on our side under the crosshair? */
  friendAt(a, ox, oy, oz, dx, dy, dz) { let t = 140, f = null; for (const o of this.actors) { if (!o || o === a || !o.alive || o.hidden || !this.ally(a, o)) continue; const s = hitActor(o, ox, oy, oz, dx, dy, dz, t); if (s >= 0) { t = s; f = o; } } return f && !this.world.ray(ox, oy, oz, dx, dy, dz, t) ? f : null; }
  friendNear(x, z, team, r) { for (const o of this.actors) if (o && o.alive && o.team === team && dist2(o.x, o.z, x, z) < r * r) return true; return false; }
  shout(a, t) { if (this.me && this.ally(a, this.me) && !a.human) this.ui.contact(a, t); }
  sfxReload(a) { this.audio.at('magout', a.rx, a.ry + 1, a.rz, 0.5, 4, 22); }

  // ------------------------------------------------------------- loot, orders, feed
  takeLoot(l) { if (this.auth) this.giveLoot(this.me, l, (it) => this.player.receive(it)); else if (this.time - (this.takeAt || -1) > 0.3) { this.takeAt = this.time; this.net.toHost({ e: 'take', l: l.id }); } }
  giveLoot(a, l, fn) { if (!l.item) return; const it = l.item; l.item = null; l.t = l.drop ? 0 : 70 + Math.random() * 50; this.sendLoot(l); if (it.n > 0) this.award(a, it.k === 'cash' ? 10 : 0, it.k === 'cash' ? 'FOUND CASH' : 'TOOK CASH', Math.min(it.n, 20000)); else if (!l.drop) this.award(a, 5, 'SCAVENGED'); this.stock(a, it); if (it.k === 'w') this.own(a, it.w, it.t || 0); const back = fn(it); if (back) this.match.drop(a.x, a.y, a.z, back); }
  sendLoot(l) { this.net?.isHost && this.net.all({ e: 'loot', l: l.id, x: Math.round(l.x * 100) / 100, y: Math.round(l.y * 100) / 100, z: Math.round(l.z * 100) / 100, it: l.item }); }
  feed(m) { this.net?.isHost && this.net.all({ e: 'feed', m }); this.ui.feed(m); }
  order(k, o = {}) { const m = this.me; if (!m) return; this.applyOrder(m, k, o); if (!this.auth) this.net.toHost({ e: 'order', k, o }); this.audio.ui2('radio', 0.8); }
  applyOrder(m, k, o) { let n = 0; if (!['free', 'follow', 'hold', 'attack'].includes(k) || (k === 'hold' && !(Math.abs(+o.x) < 520 && Math.abs(+o.z) < 520))) return 0; for (const a of this.actors) if (a && a.brain && this.ally(a, m)) { a.brain.order = k === 'free' ? null : k === 'follow' ? { k, a: m } : k === 'hold' ? { k, x: +o.x, z: +o.z, hold: true } : { k, s: clamp(o.s | 0, 0, 2) }; a.brain.goal = null; a.brain.hold = 0; n++; } return n; }
  ping(p) { this.ui.ping(p, this.me); this.player.gesture('sign', 0.75); this.net?.all({ e: 'ping', p, i: this.me.id }); this.audio.ui2('ui', 0.7); }

  // ------------------------------------------------------------- network events
  async host(modeId, o) { if (this.loading || this.going) throw new Error('Still moving to the zone'); if (!arenaMode(modeId)) throw new Error('That match type is for solo play'); if (!SMALL_IDS.has(o.map || MAP.id)) throw new Error('Multiplayer is limited to the small maps.'); if (o.map && o.map !== MAP.id) { this.going = true; try { await this.ui.cover(o.map); } finally { this.going = false; } } this.auth = true; const net = new Net(this, o.url); const w = await net.connect(null, o.name, true, o.pub); this.net = net; this.coopPref = o.coop; this.coop = modeId === 'ffa' ? false : o.coop; this.setup(modeId, o); this.take(0, o.name, net.seat, true); this.netName = { [net.seat]: o.name }; this.state = 'lobby'; return w; }
  begin() { this.deployAll(); this.net?.all({ e: 'go' }); void this.enter(); }
  async join(code, o) { const net = new Net(this, o.url); this.net = net; this.auth = false; try { await net.connect(code, o.name, false); } catch (e) { this.net = null; this.auth = true; throw e; } net.toHost({ e: 'hello', n: o.name, k: withGun(this.s.look, this.s.gunCamo, this.s.wrap), w: this.s.primary, s: this.s.side }); this.state = 'lobby'; }
  roster() { return this.actors.slice(0, 10).map((a) => [a.name, a.human ? a.seat : -1, a.kills, a.deaths, a.points, a.alive ? 1 : 0, a.look]); }
  /** Lobby only. A player changes places with a bot on the other side; the host does the moving. */
  swapTeam(a = this.me) {
    const N = this.net; if (!N || this.state !== 'lobby' || !a) return; if (!N.isHost) { N.toHost({ e: 'swap' }); return; }
    const b = this.actors.slice(0, 10).find((q) => q.team !== a.team && !q.human); if (!b) { if (a.local) this.ui.toast('The other team is full'); else N.json(a.seat, { e: 'say', t: 'The other team is full' }); return; }
    const { name, seat, local, look, want } = a, botName = b.name; [a.weapon, b.weapon] = [b.weapon, a.weapon]; [a.att, b.att] = [b.att, a.att];
    a.human = a.local = false; a.seat = -1; a.name = botName; a.want = undefined; a.look = b.look; a.brain = makeBrain(this, a, Math.random); a.brain.reset();
    this.take(b.id, name, seat, local); b.look = look; b.want = want;
    N.all({ e: 'ros', r: this.roster() }); if (!local) N.json(seat, { e: 'moved', me: b.id, r: this.roster() }); this.ui.lobby();
  }
  onJoin() { /* wait for hello, which carries the name */ }
  onLeave(seat) { if (this.swapping) { this.swapping.push(() => this.onLeave(seat)); return; } const a = this.actors.find((q) => q && q.human && q.seat === seat); if (!a) return; this.match.dropCarrier(a); this.ui.toast(`${a.name} left`); a.human = false; a.seat = -1; a.net = null; a.brain = makeBrain(this, a, Math.random); a.brain.reset(); this.net.all({ e: 'ros', r: this.roster() }); this.ui.lobby(); }
  seatPlayer(seat, name) { const hs = this.actors.slice(0, 10), n = [0, 1].map((t) => hs.filter((a) => a.team === t && a.human).length), team = this.coop ? (n[0] < 5 ? 0 : 1) : n[0] <= n[1] ? 0 : 1; let a = hs.find((q) => q.team === team && !q.human) || hs.find((q) => !q.human); if (!a) return null; const live = a.alive; if (a.veh >= 0) this.fleet.tell(a, -1, 0, null); this.take(a.id, name, seat, false); if (this.state === 'play') { if (live) { a.alive = false; } this.later(0.6, () => this.spawnActor(a, 'base')); } return a; }
  /** Everything already broken, for somebody who has just joined. Sent in parts to stay under the message limit. Built cover is left out: its state goes with the works. */
  sendDamage(seat) { const P = this.world.pieces, L = this.world.brokenLog.filter((id) => id < 0 || !P[id]?.work); for (let i = 0; i < L.length; i += 2000) this.net.json(seat, { e: 'brk', b: L.slice(i, i + 2000), q: 1 }); }
  /** Host: everything a guest needs to stand in this match. */
  sendInit(seat, p) { const N = this.net, A = this.actors; N.json(seat, { e: 'init', pu: this.purse(), wk: this.world.works.filter((w) => w.up).map((w) => ({ i: w.id, p: [w.x, w.z, w.yaw], d: w.list.map((q) => (q.dead ? 0 : 1)) })), map: MAP.id, me: p.id, st: this.match.pack(), r: this.roster(), brk: [], loot: this.match.loot.map((l) => [l.item, ...[l.x, l.y, l.z].map((v) => Math.round(v * 100) / 100)]), go: this.state === 'play', dif: this.difficulty, ff: this.ff, w: A.map((q) => q.weapon), t: A.map((q) => q.att), k: A.map((q) => q.look), up: A.map((q) => (q.alive ? 1 : 0)), at: A.map((q) => (q.alive ? [q.x, q.y, q.z, q.yaw].map((v) => Math.round(v * 100) / 100) : 0)), co: this.coop ? 1 : 0, vh: this.fleet.pack() }); this.sendDamage(seat); }
  onEvent(m, src, fromHost) {
    if (this.swapping) { this.swapping.push(() => this.onEvent(m, src, fromHost)); return; }
    const N = this.net, A = this.actors; if (!N) return;
    if (this.auth && N.isHost) { // requests from guests: each is a claim, checked against this copy of the world
      const a = A.find((q) => q && q.human && q.seat === src);
      if (m.e === 'hello') { if (a) return; const nm = String(m.n || 'Guest').replace(/[^\w\- ]/g, '').slice(0, 20) || 'Guest', used = new Set(A.slice(0, 10).map((q) => q.name)); let n2 = nm; for (let i = 2; used.has(n2); i++) n2 = `${nm.slice(0, 17)} ${i}`; const p = this.seatPlayer(src, n2); if (!p) return; p.look = fixLook(m.k); p.want = { w: m.w | 0, s: m.s | 0 }; this.sendInit(src, p); N.all({ e: 'ros', r: this.roster() }); this.ui.toast(`${nm} joined`); this.ui.lobby(); return; }
      if (!a) return; if (m.e === 'vote') { castVote(this, src, m.k, m.v); return; } if (m.e === 'swap') { this.swapTeam(a); return; } if (m.e === 'claim') { const t = A[m.i], w0 = wpn(m.w), w = w0 && a.sh?.id === w0.id ? a.sh : w0; if (!t || !w || !Number.isFinite(m.d) || !t.alive || !a.alive || !this.canHurt(a, t) || (m.w < 100 && a.guns && !a.guns.has(m.w))) return; const d = Math.hypot(t.x - a.x, t.z - a.z), cap = (m.z === 2 ? Math.max(MAXHP, w.dmg * 4) : w.dmg * 2.6) * (w.pen > 1 ? 1.3 : 1.05) * (w.melee ? 1 : Math.min(1, power(speedAt(w, d), w.v) * 1.12)); if (m.d > cap || d > (w.melee ? 5 : 900)) return; if (!w.melee) { if (!this.owed(a, m.w)) return; } else { if (this.time - (a.cutT ?? -9) < 0.25) return; a.cutT = this.time; } if (!w.melee && !this.through(a, t, w)) return; this.hurt(t, Math.max(0, m.d), a, m.w, m.z === 2 ? 2 : m.z === 3 ? 3 : m.z === 1 ? 1 : 0); }
      else if (m.e === 'take') { const l = this.match.loot[m.l]; if (l && l.item && dist2(l.x, l.z, a.x, a.z) < 20) this.giveLoot(a, l, (it) => { N.json(src, { e: 'give', it }); return null; }); } else if (m.e === 'back') { const wi = m.it?.w | 0, gw = WEAPONS[wi]; if (m.it?.k === 'w' && gw && !gw.melee && a.guns?.has(wi) && wi !== a.main && this.time < (a.backBy ?? -1)) a.backBy = -1; else return; a.guns.delete(wi); const at = fixAtt(wi, m.it.t | 0), q = statsFor(wi, at); this.match.drop(a.x, a.y, a.z, { k: 'w', w: wi, t: at, mag: clamp(m.it.mag | 0, 0, q.mag + 1), res: clamp(m.it.res | 0, 0, gw.res * 1.5 | 0), res2: clamp(m.it.res2 | 0, 0, spareOf(wi, at, 3)) }); }
      else if (m.e === 'heal') { if (this.time - (a.healAt ?? -9) > 2 && this.spend(a, 'med')) { a.healAt = this.time; this.heal(a); } } else if (m.e === 'plate') { if (this.time - (a.plateAt ?? -9) > 1.6 && this.spend(a, 'plate')) { a.plateAt = this.time; this.plate(a); } } else if (m.e === 'self') this.hurt(a, clamp(+m.d || 0, 0, 200), null, ['thirst', 'cold', 'hunger'].includes(m.w) ? m.w : 'fall', 0); else if (m.e === 'order') this.applyOrder(a, String(m.k), m.o || {}); else if (m.e === 'spawn') { a.spawnAt = String(m.k); if (m.w !== undefined) a.want = { w: m.w | 0, s: m.s | 0 }; }
      else if (m.e === 'buy') { if (this.time - (a.buyAt ?? -9) < 0.12) return; a.buyAt = this.time; const no = this.sell(a, m.i, m.t | 0, (it) => { N.json(src, { e: 'give', it }); return null; }); if (no) this.say(a, no); }
      else if (m.e === 'care') this.careFor(a, m.k, m.i === undefined ? a : A[m.i]);
      else if (m.e === 'aid') { if (this.time - (a.aidAt ?? -9) > 1.4 && this.spend(a, 'med')) { a.aidAt = this.time; this.aid(a, A[m.i]); } }
      else if (m.e === 'build') { const k = m.k === 'wall' ? 'wall' : 'bags', p = m.p; if (!Array.isArray(p) || !p.every(Number.isFinite) || this.time - (a.bldT ?? -9) < 0.8) return; a.bldT = this.time; if (!this.build(a, k, p[0], p[1], p[2]) && a.kits?.[k] > 0) N.json(src, { e: 'give', it: { k } }); }
      else if (m.e === 'veh') { const v = this.fleet.list[m.v]; if (!a.alive) return; if (m.s < 0) this.fleet.out(a); else if (v && (a.veh === v.id || Math.hypot(v.x - a.x, v.z - a.z) < v.K.hl + 5)) this.fleet.sit(a, v, m.s | 0); }
      else if (m.e === 'rc') { const p = m.p; if (!a.alive || !['frag', 'charge'].includes(m.k) || !Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite) || Math.hypot(p[0] - a.x, p[2] - a.z) > 210 || this.time - (a.rcT ?? -99) < 1) return; if (!this.spend(a, m.k === 'frag' ? 'drone' : 'rccar')) return; a.rcT = this.time; this.explode(...p, m.k, a.id); }
      else if (m.e === 'vhit') { const v = this.fleet.list[m.v], w = wpn(m.w); if (!v || !w || w.rocket || !this.fleet.fair(a, v) || !Number.isFinite(m.d) || !this.owed(a, m.w)) return; this.fleet.hurt(v, clamp(+m.d || 0, 0, w.dmg * 0.5), a, m.w); }
    }
    if (m.e === 'nade') { const a = A[m.i]; if (!a || a.local || (a.human ? a.seat !== src : !fromHost) || !this.combat.geos[m.k] || !Array.isArray(m.p) || !m.p.every(Number.isFinite)) return; if (this.auth && (!['frag', 'smoke', 'charge'].includes(m.k) || !a.alive || this.time - (a.nadeAt ?? -9) < 0.4 || Math.hypot(m.p[0] - a.x, m.p[2] - a.z) > 5 || Math.hypot(m.p[3], m.p[4], m.p[5]) > 30 || !this.spend(a, m.k))) return; a.nadeAt = this.time; this.combat.throwNade(m.k, m.i, ...m.p, !this.auth); return; }
    if (m.e === 'kit') { const a = A[m.i]; if (a && !a.local && a.human && a.seat === src && WEAPONS[m.w] && !(this.auth && a.guns && !a.guns.has(m.w))) { a.weapon = m.w; a.att = fixAtt(m.w, m.t); a.look = fixLook(m.k); } return; }
    if (m.e === 'rcs') { const a = A[m.i]; if (a && !a.local && a.human && a.seat === src) this.remotes.peer(m); return; }
    if (m.e === 'rchit') { if (this.me && m.i === this.me.id) this.remotes.shotDown(); return; }
    if (m.e === 'ping') { const a = A[m.i]; if (a && this.me && this.ally(a, this.me) && a.seat === src) this.ui.ping(m.p, a); return; } if (!fromHost || this.auth) return;
    if (m.e === 'init' && m.map !== MAP.id) { if (!MAP_IDS.includes(m.map)) return; this.held = []; this.ui.cover(m.map).then(() => { const h = this.held; this.held = null; this.onEvent(m, src, true); for (const q of h) this.onEvent(...q); }); return; } if (this.held) { this.held.push([m, src, fromHost]); return; }
    if (m.e === 'tally') { this.ui.voteScreen(m); return; }
    if (m.e === 'init') { if (this.state === 'over') { this.state = 'lobby'; this.ui.show(''); } this.setup(m.st.m, { difficulty: m.dif, ff: !!m.ff }); this.match.unpack(m.st); this.applyRoster(m.r); this.take(m.me, m.r[m.me][0], N.seat, true); m.w.forEach((w, i) => { const q = this.actors[i]; if (q && WEAPONS[w]) { q.weapon = w; q.att = fixAtt(w, m.t[i]); if (!q.local) q.look = fixLook(m.k[i]); } }); m.up.forEach((u, i) => { const a = this.actors[i]; if (a && !a.local && u) { a.alive = true; a.hidden = false; a.deadT = -1; const p = m.at?.[i]; if (p) { a.x = a.rx = p[0]; a.y = a.ry = p[1]; a.z = a.rz = p[2]; a.yaw = p[3]; } } }); this.coop = this.coopPref = !!m.co; this.applyBroken(m.brk, true); m.loot.forEach((l, i) => { const q = this.match.loot[i]; if (q) { q.item = l[0]; q.x = l[1]; q.y = l[2]; q.z = l[3]; } }); this.fleet.unpack(m.vh); this.takePurse(m.pu); for (const w of m.wk || []) this.onWork(w, true); if (m.go) this.enter(); else this.ui.lobby(); }
    else if (m.e === 'go') this.enter(); else if (m.e === 'st') { this.match.unpack(m.d); this.fleet.unpack(m.v); this.takePurse(m.a); } else if (m.e === 'work') this.onWork(m); else if (m.e === 'say') this.ui.toast(String(m.t)); else if (m.e === 'snap') { const a = this.me; if (a && a.alive && a.veh < 0) { [a.x, a.y, a.z] = m.p; a.rx = a.x; a.ry = a.y; a.rz = a.z; a.vx = a.vy = a.vz = 0; a.fallFrom = a.y; } } else if (m.e === 'seat') { if (A[m.i]) this.fleet.apply(A[m.i], m.v, m.s, m.p); } else if (m.e === 'vdie') { const v = this.fleet.list[m.v]; if (v && !v.dead) this.fleet.wreck(v); } else if (m.e === 'vnew') { const v = this.fleet.list[m.v]; if (v) { v.reset(); if (m.p) [v.x, v.z, v.yaw] = m.p; this.fleet.settle(v); } } else if (m.e === 'ros') { this.applyRoster(m.r); this.ui.lobby(); } else if (m.e === 'moved') { const old = this.me; if (old) old.local = false; this.applyRoster(m.r); this.take(m.me, m.r[m.me][0], N.seat, true); this.ui.lobby(); } else if (m.e === 'brk') this.applyBroken(m.b, !!m.q);
    else if (m.e === 'spawn') { const a = A[m.i]; if (!a) return; a.spawn(...m.p); if (WEAPONS[m.w]) { a.weapon = m.w; a.att = fixAtt(m.w, m.t ?? 0); } if (a.local) { if (m.m !== undefined) a.cash = m.m; this.localSpawn([m.w, m.s]); } } else if (m.e === 'die') this.onDie(m); else if (m.e === 'hp') { const a = this.me; if (!a) return; a.hp = m.h; a.armor = m.a; a.bleed = m.b; if (m.arm !== undefined) a.armHurt = m.arm; if (m.leg !== undefined) a.legHurt = m.leg; unpackCare(a, m.c); if (!(m.k > 0) && a.epiT > 0) a.downT = 0; if (m.d) { if (m.k > 0) a.downT = m.k; this.onHurt(A[m.f], m.d); } } else if (m.e === 'boom') this.onBoom(m); else if (m.e === 'loot') { const l = this.match.loot[m.l]; if (l) { l.x = m.x; l.y = m.y; l.z = m.z; l.item = m.it; } } else if (m.e === 'give') { const b = this.player.receive(m.it); if (b) N.toHost({ e: 'back', it: b }); } else if (m.e === 'feed') this.ui.feed(m.m); else if (m.e === 'pts') { this.me.points = Math.max(0, this.me.points + m.p); if (m.m !== undefined) this.me.cash = m.m; this.ui.score(m.c ?? m.p, m.y); }
  }
  applyRoster(r) { r.forEach(([name, seat, k, d, p, , look], i) => { const a = this.actors[i]; if (!a) return; a.name = name; if (!a.local) a.look = fixLook(look); a.human = seat >= 0; a.seat = seat; a.kills = k; a.deaths = d; a.points = p; if (a.net === null && !a.local) a.net = null; }); }
  takePurse(p) { if (Array.isArray(p)) p.forEach(([c, u, g], i) => { const a = this.actors[i]; if (a) { a.cash = c; a.ail = u | 0; if (g) a.guns = new Set(g); } }); }
  applyBroken(list, quiet) { const W = this.world, up = W.sup; void up; for (const id of list) { if (id < 0) { const t = W.trees[-id - 1]; if (t && !t.dead) W.fellTree(t, t.x - (this.me?.x ?? 0), t.z - (this.me?.z ?? 0), quiet); } else { const p = W.pieces[id]; if (p && !p.dead) { const s = p.sup, b = p.bld; p.sup = null; p.bld = null; W.breakPiece(p, quiet); p.sup = s; p.bld = b; } } } }
  /** Another player hosts now: drop the bots' heads here and draw everybody from what that host sends. */
  stepDown() { this.auth = false; for (const a of this.actors) { if (!a || a.local) continue; if (a.brain) { if (a.brain.cover) a.brain.cover.by = -1; a.brain = null; } a.net = null; } }
  onHost() { // the old host left: whoever the relay named carries on from its own copy
    const N = this.net; if (!N.isHost) { stopVote(this); if (this.auth) this.stepDown(); this.ui.toast('Host changed'); this.tellWant(); return; } if (this.state === 'over') { takeOverVote(this); return; } if (this.state !== 'play') { this.ui.toast('The host left the lobby'); this.auth = true; return; } this.auth = true; if (!this.fleet.nav) this.fleet.route(); this.ui.toast('You are now hosting'); const live = new Set(N.seats || []); void live; for (const a of this.actors) { if (!a || a.local) continue; if (a.team === 2) { const s = SITES.slice().sort((p, q) => dist2(p.x, p.z, a.x, a.z) - dist2(q.x, q.z, a.x, a.z))[0]; a.brain = new Brain(this, a, { skill: this.difficulty * 0.62, home: { x: s.x, z: s.z, r: 20 }, guard: true }); a.net = null; a.brain.reset(); } else if (!a.human || performance.now() * 0.001 - (a.net?.q[(a.net.n - 1 + 6) % 6]?.[0] ?? 0) > 2.5 && a.alive) { a.human = false; a.seat = -1; a.net = null; a.brain = makeBrain(this, a, Math.random); a.brain.reset(); } if (!a.alive && a.respawn <= 0) a.respawn = 3; if (a.human) a.kits ||= { bags: 1, wall: 1, med: 2, plate: 1, frag: 1, smoke: 1, charge: 0, drone: 0, rccar: 0, ...issued() }; } N.brk = this.world.brokenLog.length; N.all({ e: 'ros', r: this.roster() });
  }
  onNetLost() { if (this.state === 'menu') return; const code = this.net?.code; this.lostCode = code; this.ui.toast('Connection lost. Carrying on solo. Press Esc to rejoin.'); const was = this.auth; this.net = null; if (!was) { this.auth = true; if (this.state === 'play' && !this.fleet.nav) this.fleet.route(); this.net = null; for (const a of this.actors) if (a && !a.local) { a.human = false; a.net = null; a.brain = a.team === 2 ? new Brain(this, a, { skill: 0.3, home: { x: a.x, z: a.z, r: 18 }, guard: true }) : makeBrain(this, a, Math.random); a.brain.reset(); if (!a.alive && a.respawn <= 0) a.respawn = 4; } } else for (const a of this.actors) if (a && a.human && !a.local) { a.human = false; a.net = null; a.brain = makeBrain(this, a, Math.random); a.brain.reset(); } if (this.state === 'lobby') { this.leave(); this.ui.showMenu(); this.ui.online(code); this.ui.err('Connection lost. Press Join to get back in.'); } }
  onOver(o) { this.state = 'over'; this.input.on = false; if (document.pointerLockElement) document.exitPointerLock(); const w = o.ffa ? (o.who === this.me?.id ? 1 : o.who < 0 ? 0 : -1) : o.win === -1 ? 0 : o.win === this.me?.team ? 1 : -1; this.audio.ui2(w > 0 ? 'win' : 'lose', 0.9); if (this.net?.isHost) this.net.all({ e: 'st', d: this.match.pack() }); if (this.net?.isHost) openVote(this); this.ui.results(o, w); }

  // ------------------------------------------------------------- frame
  sim(dt) {
    this.time += dt; const T = this.timers; for (let i = T.length - 1; i >= 0; i--) if ((T[i].t -= dt) <= 0) { const f = T[i].fn; T.splice(i, 1); f(); }
    if (this.state === 'play' || this.state === 'over') {
      const A = this.actors, t = performance.now() * 0.001; if (this.me) { this.player.update(dt); this.remotes.update(dt); }
      if (this.auth && this.state === 'play') { this.nav.update(1500); for (const a of A) { if (!a) continue; if (a.brain) { try { a.brain.update(dt); } catch (e) { console.warn("[taskforce] bot", a.id, e); a.brain = null; } } if (a.alive && a.bleed > 0) { a.hp -= dt * bleedRate(a.bleed); a.bleedT = (a.bleedT || 0) + dt; if (a.bleedT > 1) { a.bleedT = 0; if (a.human && !a.local) this.tellHp(a); } if (a.hp <= 0) this.kill(a, A[a.lastBy], 'bleed', 1); } if (!a.alive && a.respawn > 0 && !(this.match.modeId === 'snd' && a.team < 2)) { a.respawn -= dt; if (a.respawn <= 0) { if (a.team === 2) { const h = a.brain.home, own = this.match.sectors.find((s) => s.site === h.id); if ((own && own.owner >= 0) || this.friendNear(h.x, h.z, 0, 100) || this.friendNear(h.x, h.z, 1, 100)) a.respawn = 25; else this.spawnAt(a, h.x, h.z, h.r); if (a.alive) this.net?.isHost && this.net.all({ e: 'spawn', i: a.id, p: [a.x, a.y, a.z, a.yaw], w: a.weapon }); } else if (a.local) { if (this.ui.wantSpawn) this.spawnActor(a, this.ui.wantSpawn); else a.respawn = 0.05; } else this.spawnActor(a, a.human ? a.spawnAt || 'drop' : null); } } } if (this.match.arena) { const A0 = this.match.arena; for (const a of A) if (a && a.alive && a.team < 2) { const dx = a.x - A0.x, dz = a.z - A0.z, d = Math.hypot(dx, dz); if (d > A0.r) { const k = A0.r / d, x = A0.x + dx * k, z = A0.z + dz * k; a.x = a.rx = x; a.z = a.rz = z; a.vx = a.vz = 0; a.y = a.ry = this.world.ground(x, z, 0.34, this.terrain.height(x, z) + 0.3, 0.3); } } } try { this.match.update(dt); } catch (e) { console.warn("[taskforce] match", e); } } else if (!this.auth) { for (const a of A) if (a && !a.alive && a.respawn > 0) a.respawn -= dt; this.match.t = Math.max(0, this.match.t - dt); this.match.elapsed += dt; } this.weather.update(this.match.elapsed); this.fleet.update(dt);
      for (const a of A) { if (!a) continue; if (a.downT > 0) a.downT -= dt; if (a.alive && (this.auth || a.local) && caring(a)) { const mending = a.mendL > 0 || a.dripL > 0, done = stepCare(a, dt, this.auth); if (done && a.local) this.ui.toast(done === 'epi' ? 'Epinephrine has worn off. You are worn out' : 'Morphine has worn off'); if (mending && this.auth && a.human && !a.local && ((a.careT += dt) > 1 || !(a.mendL > 0 || a.dripL > 0))) { a.careT = 0; this.tellHp(a); } } if (a.net && a.net.n && !a.local && a.alive) Net.place(a, t); animate(a, dt, this.world); if (a.veh >= 0) this.fleet.seat(a); if (!a.local && a.alive && a.animSpd > 1 && a.grounded && this.camDist2(a.rx, a.ry, a.rz) < 1500) { a.stepAcc += a.animSpd * dt; if (a.stepAcc > (a.sprint ? 2.1 : 1.5)) { a.stepAcc = 0; const G = this.terrain; this.audio.step(a, G.snow(a.rx, a.rz) > 0.5 ? 'snow' : G.path(a.rx, a.rz) > 0.5 || G.dry(a.rx, a.rz) > 0.5 ? 'gravel' : 'grass', a.sprint ? 0.75 : a.stance ? 0.2 : 0.5); } } }
      this.stepLoot(); this.combat.update(dt); this.world.update(dt); this.net?.update(dt);
    }
    for (const f of this.fallen) if (f.a < 1.5) { f.v += (0.35 + f.a * 1.5) * dt; f.a = Math.min(1.5, f.a + f.v * dt); const slope = 1.5; if (f.a >= slope && !f.done) { f.done = true; this.audio.at('i_dirt', f.t.x, f.t.y, f.t.z, 1, 14, 150); for (let k = 2; k < 9; k += 2) this.fx.emit(f.t.x - f.az * k, f.t.y + 0.3, f.t.z + f.ax * k, 0, 0.6, 0, 1.6, 1.2, 1.6, 0.1, 1.4, 0.3, 0.27, 0.2, 0.3, 0, 0); } _d.position.set(f.t.x, f.t.y, f.t.z); _d.quaternion.setFromAxisAngle(_v.set(f.ax, 0, f.az), f.a); _d.scale.setScalar(f.t.s); _d.updateMatrix(); f.m.setMatrixAt(0, _d.matrix); _d.quaternion.identity(); _d.rotateOnAxis(_v.set(0, 1, 0), f.t.yaw); f.m.instanceMatrix.needsUpdate = true; }
  }
  frame(dt) {
    if (this.loading) return; const cpu = performance.now(); dt = Math.min(dt, 0.1); if (this.state === 'play' && this.me?.alive && !this.player.inv) this.armLocal(); /* never leave a live player without a gun and camera */ if (this.countdown > 0) { this.countdown = Math.max(0, this.countdown - dt); this.ui.countdown(this.countdown, this.countdown <= 0); } const online = !!this.net, live = !this.entering && !this.free && (!this.paused || (online && this.state === 'play')) && !(this.countdown > 0);
    if (live) { const n = Math.max(1, Math.ceil(dt / 0.0201)); for (let i = 0; i < n; i++) { this.sim(dt / n); if (i < n - 1) this.input.step(); } this.fx.update(dt); this.casings.update(dt); }
    let cam, show = null, star = null; const P = this.player; if (this.ui.scr === 'custom') this.ui.fitLook(); const pv = this.ui.preview, me = pv ? null : this.me, free = this.freeCam(dt); if (free) cam = free; else if (pv) { cam = this.menuCam; show = this.preview(cam, pv); } else if (me && P.inv && (this.state === 'play' || this.state === 'over')) { P.view((live || this.countdown > 0) ? dt : 0, this.aspect); cam = P.cam; this.remotes.view(cam); if (!me.alive && P.spec) this.deathCam(cam, P.spec, dt); } else if (this.state === 'menu' && this.ui.scene !== 'zone') { cam = this.menuCam; star = this.stage.view(cam, this.ui.scene, dt, this.aspect); } else { cam = this.menuCam; if (cam.fov !== 46) { cam.fov = 46; cam.updateProjectionMatrix(); } this.menuView(dt); }
    const e = U.uEye.value.copy(cam.position); U.uTime.value = (U.uTime.value + (live ? dt : 0)) % 3600; this.remotes.hud(); this.environment(e.x, e.z, dt); if (pv === 'gun') this.benchLight(); if (star) this.stage.grade(); else { this.stage.off(); U.uDamage.value = !pv && (this.state === 'menu' || this.state === 'lobby') ? 0.28 : 0; } cam.updateMatrixWorld(); this.audio.listener(e.x, e.y, e.z, me ? me.yaw + P.lkY : this.menuYaw || 0);
    _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _f.setFromProjectionMatrix(_pm); const S = this.soldiers; S.zoom = me && P.inv ? (1 + (P.power - 1) * P.ads) * P.zNow : 1; S.begin(_f, e); if (show) S.push(show); if (star) { S.side = star.team; S.push(star); } this.fleet.star = star ? () => this.stage.machine() : null; if (star) { /* nobody else up here */ } else if (pv) S.side = show ? show.team : S.side; else if (this.me) S.side = this.match.modeId === 'ffa' ? -1 : this.me.team; if (!pv) for (const a of this.actors) if (a && !a.hidden && !(a.local && a.alive && !free && !this.remotes.on && (!this.fleet.third || this.fleet.tight(a))) && !(a.alive && a.veh >= 0 && !a.seatK)) { if (!a.local && !a.net?.n && !a.rx && !a.rz) continue; S.push(a); } this.drawLoot(e); this.drawMarks(); if (pv) this.fleet.cool(); else this.fleet.draw(_f, e, S.zoom); if (!live || (this.state !== 'play' && this.state !== 'over')) this.audio.engines(null); S.end(); this.drawDot(cam); this.drawLamp(cam); this.fx.blobs(star ? [] : show ? [show] : [...this.actors.filter((a) => a && !a.hidden && a.veh < 0 && !(a.local && a.alive)), ...this.fleet.shades()]);
    { const L = this.lens, on = !free && me && me.alive && this.state === 'play'; L.press = damp(L.press, on ? (me.downT > 0 ? 1 : this.ui.sup * 0.4) : 0, 9, dt); L.hurt = on ? clamp((55 - me.hp) / 55, 0, 1) * (me.morphT > 0 ? 0.45 : 0.9) : 0; L.cold = on ? P.needs.cold : 0; this.painFx(on ? P.pain || 0 : 0, on, dt); if (on && me.downT > 0) U.uDamage.value = Math.min(0.45, me.downT * 0.6); }
    const O = this.shot ||= {}; O.star = !!star; O.bench = pv === 'gun'; O.ahead = me; O.vm = null; if (free) { U.uDamage.value = 0; } else if (me && me.alive && P.inv && P.vm.scene.visible && !this.remotes.on) O.vm = P.vm; else if (pv === 'gun') { P.vm.wear(this.s.look, TEAM[0]); P.vm.showcase(this.ui.pvW ?? this.s.primary, this.ui.pvA ?? savedAtt(this.s, this.ui.pvW ?? this.s.primary), cam, this.aspect, this.pvT, kitView(this.ui)); const held = P.vm.E; if (held) { held.fit = P.vm.fit; if (dressGun(held, this.s.gunCamo, WEAPONS[P.vm.cur]?.melee ? 0 : this.s.wrap, P.vm.mat, WEAPONS[P.vm.cur]?.modes?.[0]?.scope ? 0.075 : 0.065, P.vm)) P.vm.grown = true; } O.vm = P.vm; } this.gfx.frame(this, cam, O); this.ui.tabletFrame(); if (O.bench) U.uSunDir.value.copy(this.sunWas); this.cpu = damp(this.cpu || 0, performance.now() - cpu, 3, dt); this.frames++; if (!free) this.ui.update(dt, cam); this.input.end();
  }
  /** The pain bar, and eyes that will not focus: a little when it is nearly full, badly when it is full. */
  painFx(p, on, dt) {
    const b = this.blurEl ||= this.canvas.parentNode.insertBefore(Object.assign(document.createElement('div'), { id: 'painblur' }), this.canvas.nextSibling);
    const want = !on || this.ui.scr || p < 75 ? 0 : p >= 95 ? 18 : 1.5 + (p - 75) * 0.22; this.blur = on && !this.ui.scr ? damp(this.blur || 0, want, 7, dt || 0.016) : 0;
    const px = this.blur < 0.15 ? 0 : Math.round(this.blur * 10) / 10; if (px !== this.blurPx) { this.blurPx = px; b.style.display = px ? 'block' : 'none'; b.style.backdropFilter = b.style.webkitBackdropFilter = `blur(${px}px)`; }
    const w = Math.round(p); if (w !== this.painW) { this.painW = w; const e = document.querySelector('#pain'); if (e) { e.querySelector('i').style.width = w + '%'; e.classList.toggle('bad', w >= 75); } }
  }
  /** Camera mode: solo only. O freezes the match and lets the camera fly, with nothing on screen but the world. */
  freeCam(dt) {
    const i = this.input, P = this.player, m = this.me, ok = this.s.camUnlocked && this.s.camMode && !this.net && this.state === 'play' && m && m.alive && !this.entering && !(this.countdown > 0);
    if (ok && !this.paused && (i.hit.has('KeyO') || i.tap.has('KeyO'))) { if (this.free) this.free = null; else { const cam = P.cam.clone(), r = new THREE.Euler().setFromQuaternion(cam.quaternion, 'YXZ'); cam.fov = 70; this.free = { cam, yaw: r.y, pitch: r.x }; } }
    if (!ok) this.free = null;
    const F = this.free; this.ui.hud.style.display = F ? 'none' : ''; if (!F) return null;
    const c = F.cam, p = c.position;
    if (!this.paused) {
      const k = 0.0012 * this.s.sens; F.yaw -= i.dx * k; F.pitch = clamp(F.pitch - i.dy * k * (this.s.invertY ? -1 : 1), -1.55, 1.55);
      const fwd = (i.key('fwd') ? 1 : 0) - (i.key('back') ? 1 : 0), side = (i.key('right') ? 1 : 0) - (i.key('left') ? 1 : 0), up = (i.key('jump') ? 1 : 0) - (i.key('crouch') ? 1 : 0), v = (i.key('sprint') ? 30 : 9) * dt, s = Math.sin(F.yaw), co = Math.cos(F.yaw), cp = Math.cos(F.pitch);
      p.x = clamp(p.x + (-s * cp * fwd + co * side) * v, -540, 540); p.z = clamp(p.z + (-co * cp * fwd - s * side) * v, -540, 540); p.y = clamp(p.y + (Math.sin(F.pitch) * fwd + up) * v, this.terrain.height(p.x, p.z) + 0.3, 300);
      c.fov = clamp(c.fov + i.wheel * 3, 20, 100);
    }
    c.rotation.set(F.pitch, F.yaw, 0, 'YXZ'); c.aspect = this.aspect; c.updateProjectionMatrix(); return c;
  }
  /** The light on the gun: a soft pool a little short of whatever the barrel points at. It has a place of its own among the lights, so shots never put it out. */
  drawLamp(cam) {
    const P = this.player, m = this.me, L = U.uPL.value[3], on = !this.free && m && m.alive && P.inv && P.wep.light && P.lamp && m.veh < 0; if (P.fits) P.fits['4.4'].trim.visible = P.lamp; if (!on) { L.w = 0; return; }
    _v.set(0, 0, -1).applyQuaternion(P.aimQ); const c = cam.position, W = this.world; let t = W.ray(c.x, c.y, c.z, _v.x, _v.y, _v.z, 40) ? W.hit.t : 40; for (const a of this.actors) if (a && a.alive && a !== m && !a.hidden) { const s = hitActor(a, c.x, c.y, c.z, _v.x, _v.y, _v.z, t); if (s >= 0) t = s; }
    // The beam is a cone: one more feeler a frame, round the rim in turn, so aiming out of a window still lights the wall beside it.
    const R = this.lampR ||= [40, 40, 40, 40], i = this.lampI = ((this.lampI | 0) + 1) & 3, e = 0.13, x = i === 0 ? e : i === 1 ? -e : 0, y = i === 2 ? e : i === 3 ? -e : 0, w = this.lampV ||= _v.clone(); w.set(x, y, -1).normalize().applyQuaternion(P.aimQ); R[i] = W.ray(c.x, c.y, c.z, w.x, w.y, w.z, 40) ? W.hit.t : 40; t = Math.min(t, R[0], R[1], R[2], R[3]);
    const d = Math.min(Math.max(t * 0.86 - 0.35, 0.25), 14); this.lampD = this.lampD ? this.lampD + (d - this.lampD) * 0.3 : d; const q = this.lampD, k = 1.75 / (1 + q * 0.05); L.set(c.x + _v.x * q, c.y + _v.y * q, c.z + _v.z * q, 2.2 + q * 0.42); U.uPC.value[3].setRGB(k, k * 0.97, k * 0.88);
  }
  drawDot(cam) {
    const P = this.player, m = this.me, line = this.laserLine;
    this.dot.visible = this.dot2.visible = false;
    if (line) line.visible = false;
    if (!m || !m.alive || !P.inv || !line || P.ready < 0.5) return;
    // Read the Side rail choice directly from the equipped slot.
    const laserMode = attOf(P.slot.t)[4];
    if (!laserMode) return;
    // Use the actual rendered camera direction, not the weapon's aim quaternion.
    cam.getWorldDirection(_v);
    const c = cam.position, W = this.world;
    let t = W.ray(c.x, c.y, c.z, _v.x, _v.y, _v.z, 90) ? W.hit.t : 90;
    for (const a of this.actors) if (a && a.alive && a !== m && !a.hidden) {
      const s = hitActor(a, c.x, c.y, c.z, _v.x, _v.y, _v.z, t);
      if (s >= 0) t = s;
    }
    const start = 0.16, end = Math.max(start + 0.08, Math.min(90, t) * 0.985);
    const p = line.geometry.attributes.position;
    p.setXYZ(0, c.x + _v.x * start, c.y + _v.y * start, c.z + _v.z * start);
    p.setXYZ(1, c.x + _v.x * end, c.y + _v.y * end, c.z + _v.z * end);
    p.needsUpdate = true;
    line.geometry.computeBoundingSphere();
    line.material.color.setHex(laserMode === 2 ? 0x20ff55 : 0xff2020);
    line.visible = true;
  }
  /** The bench's own lamp, whatever the weather outside. The sun is put back after the picture. */
  benchLight() { const d = U.uSunDir.value; (this.sunWas ||= d.clone()).copy(d); d.set(0.42, 0.86, -0.27).normalize(); U.uSunCol.value.setRGB(3.6, 3.25, 2.75); U.uSkyCol.value.setRGB(0.2, 0.215, 0.24); U.uGndCol.value.setRGB(0.05, 0.046, 0.041); U.uExposure.value = 1; }
  /** The kit screens: one soldier, or one gun, in front of the camera. */
  preview(cam, kind) {
    const s = this.s, T = this.terrain, [x, z] = MAP.cur.stage; this.pvT = (this.pvT || 0) + 0.016; const y = T.height(x, z); if (!this.dummy) { this.dummy = new Actor(3, 0, ''); this.dummy.spawn(x, y, z, 0); this.dummy.y = this.dummy.ry = this.world.ground(x, z, 0.3, y + 0.4, 0.4); } const a = this.dummy, yw = 0.35 + (this.pvYaw || 0) + Math.sin(this.pvT * 0.35) * 0.28; a.yaw = a.ryaw = yw; a.team = this.me ? this.me.team : 0; a.look = withGun(s.look, s.gunCamo, s.wrap); a.weapon = s.primary; a.att = savedAtt(s, s.primary); a.pitchV = -0.1; a.phase = 0; a.sprintV = 0.62;
    const as = this.aspect, B = kind === 'char' && this.ui.scr === 'custom' ? this.ui.czBay : null; if (B) { const fov = 36, tan = Math.tan(fov * Math.PI / 360), d = 1.9 / (Math.max(B.h, 0.18) * 0.8 * 2 * tan), nx = B.x * 2 - 1, ny = 1 - B.y * 2; cam.position.set(x + nx * d * tan * as, a.y + 0.92 - ny * d * tan, z - d); cam.rotation.set(0, Math.PI, 0, 'YXZ'); cam.fov = fov; cam.updateProjectionMatrix(); return a; }
    const d = 3.05 * Math.max(1, 1.45 / as); cam.position.set(x + 0.26 * d * Math.min(as, 2.2) / 1.78, a.y + 1.12, z - d); cam.rotation.set(-0.02, Math.PI, 0, 'YXZ'); cam.fov = 40; cam.updateProjectionMatrix(); return kind === 'char' ? a : null;
  }
  drawLoot(e) { for (const k in this.lootMesh) this.lootMesh[k].count = 0; if (this.state === 'menu') return; for (const l of this.match.loot) { if (!l.item) continue; if ((l.x - e.x) ** 2 + (l.z - e.z) ** 2 > 5000) continue; const f = l.fell; let grow = 1, lx = l.x, lz = l.z; if (f && l.item.o === f.tag) { if (!f.R && !f.done) continue; if (l === f.gun && f.tied) { const G = f.R.gun; this.soldiers.gunIn(G.w, G.m, G.att, G.gl); continue; } if (!f.laid) continue; const e = clamp((this.time - f.laid) / 0.4, 0, 1); if (e < 1 && f.from && (f.from[0] - l.x) ** 2 + (f.from[2] - l.z) ** 2 < 4) { const o = 1 - (1 - e) ** 3; grow = 0.4 + 0.6 * o; lx = lerp(f.from[0], l.x, 0.3 + 0.7 * o); lz = lerp(f.from[2], l.z, 0.3 + 0.7 * o); } } if (l.item.k === 'w') { this.soldiers.gunAt(l.item.w, l.x, l.y + 0.05, l.z, l.id * 1.7, l.item.t || 0); continue; } const m = this.lootMesh[l.item.k]; if (!m) continue; _d.position.set(lx, l.y + 0.02, lz); _d.quaternion.identity(); _d.rotateY(l.id * 2.1); _d.scale.setScalar(grow); _d.updateMatrix(); m.setMatrixAt(m.count++, _d.matrix); } for (const k in this.lootMesh) { const m = this.lootMesh[k]; m.visible = m.count > 0; if (m.count) m.instanceMatrix.needsUpdate = true; } }
  /** Flags, the hardpoint ring, and domination rings. Guests follow packed positions, or the carrier between snapshots. */
  drawMarks() {
    const M = this.match, live = this.state === 'play' || this.state === 'over';
    if (!this.markG) {
      this.markG = new THREE.Group(); this.scene.add(this.markG);
      const poleMat = new THREE.MeshStandardMaterial({ color: 0xc8c2b4, roughness: 0.7 }), ringMat = () => new THREE.MeshBasicMaterial({ color: 0xe9c56b, side: THREE.DoubleSide, transparent: true, opacity: 0.5, depthWrite: false });
      this.flagBits = [0, 1].map((t) => { const g = new THREE.Group(), pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 2.5, 6), poleMat), cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.58), new THREE.MeshStandardMaterial({ color: t ? 0xc45a32 : 0x3d7ea6, side: THREE.DoubleSide, roughness: 0.65 })); pole.position.y = 1.25; cloth.position.set(0.5, 2.02, 0); g.add(pole, cloth); this.markG.add(g); return g; });
      this.hillRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), ringMat()); this.hillRing.rotation.x = -Math.PI / 2; this.markG.add(this.hillRing);
      this.domRings = [0, 1, 2].map(() => { const r = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 40), ringMat()); r.rotation.x = -Math.PI / 2; this.markG.add(r); return r; });
    }
    this.markG.visible = live && (M.modeId === 'ctf' || M.modeId === 'hp' || M.modeId === 'dom' || M.modeId === 'snd');
    this.drawBomb(live ? M : null);
    if (!this.markG.visible) return;
    const ground = (x, z) => this.world.ground(x, z, 0.3, this.terrain.height(x, z) + 0.2, 0.2);
    for (let t = 0; t < 2; t++) { const g = this.flagBits[t], f = M.flags?.[t]; g.visible = !!f; if (!f) continue; const c = f.carrier >= 0 ? this.actors[f.carrier] : null, x = c?.alive ? c.rx : f.x, z = c?.alive ? c.rz : f.z, y = c?.alive ? c.ry : ground(x, z); g.position.set(x, y, z); g.children[1].rotation.y = Math.sin(this.time * 2.2 + t) * 0.25; }
    const place = (mesh, x, z, r, col) => { mesh.visible = true; mesh.position.set(x, ground(x, z) + 0.06, z); mesh.scale.setScalar(r); mesh.material.color.set(col); };
    if (M.modeId === 'hp' && M.hill) place(this.hillRing, M.hill.x, M.hill.z, M.hill.r, M.hill.hold === -2 ? 0xe9c56b : M.hill.hold === (this.me?.team ?? 0) ? 0x8ecbe0 : M.hill.hold >= 0 ? 0xf0834f : 0xffffff); else this.hillRing.visible = false;
    const extra = M.modeId === 'snd' && M.bomb ? (M.bomb.at >= 0 ? [M.bomb.sites[M.bomb.at]] : M.bomb.sites) : [];
    for (let i = 0; i < 3; i++) { const s = M.dom?.[i], r = this.domRings[i]; if (M.modeId === 'dom' && s) place(r, s.x, s.z, s.r, s.owner < 0 ? 0xffffff : s.owner === (this.me?.team ?? 0) ? 0x8ecbe0 : 0xf0834f); else r.visible = false; }
    extra.forEach((q, i) => place(i ? this.domRings[0] : this.hillRing, q.x, q.z, 2.5, 0xff4030));
  }
  deathCam(cam, s, dt) { s.t += dt; const me = this.me; if (me?.rag && !me.hidden) { s.x = damp(s.x, me.rx, 3, dt); s.y = damp(s.y, me.ry + 1.2, 3, dt); s.z = damp(s.z, me.rz, 3, dt); } const k = Math.min(1, s.t / 1.2), a = s.yaw + s.t * 0.05, r = 1 + k * 3.4; let x = s.x + Math.sin(a) * r, y = s.y + 0.4 + k * 1.6, z = s.z + Math.cos(a) * r; const dx = x - s.x, dy = y - s.y, dz = z - s.z, l = Math.hypot(dx, dy, dz); if (this.world.ray(s.x, s.y, s.z, dx / l, dy / l, dz / l, l + 0.3)) { const q = Math.max(this.world.hit.t - 0.35, 0.3) / l; x = s.x + dx * q; y = s.y + dy * q; z = s.z + dz * q; } cam.position.set(x, Math.max(y, this.terrain.height(x, z) + 0.5), z); if (s.by && s.t > 1.4 && s.by !== this.me) cam.lookAt(s.by.rx, s.by.ry + 1.2, s.by.rz); else cam.lookAt(s.x, s.y - 0.8, s.z); cam.fov = 52; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); }
  /** Swing a menu camera round its subject until no tree stands in front of the lens. */
  clearShot(s) {
    const near = this.world.trees.filter((t) => !t.dead && (t.x - s.tx) ** 2 + (t.z - s.tz) ** 2 < 12000), rx = s.x - s.tx, rz = s.z - s.tz; let best = s, bad = 1e9;
    for (let i = 0; i < 61; i++) { const a = Math.ceil(i / 2) * (i % 2 ? 0.09 : -0.09), c = Math.cos(a), n = Math.sin(a), x = s.tx + rx * c - rz * n, z = s.tz + rx * n + rz * c, l = Math.hypot(rx, rz), dx = (s.tx - x) / l, dz = (s.tz - z) / l; let w = i * 0.02 + Math.max(0, Math.abs(this.terrain.height(x, z) - this.terrain.height(s.x, s.z)) * 0.1 - 0.5); for (const m of [-7, 0, 7]) for (const t of near) { const ex = t.x - x + dz * m, ez = t.z - z - dx * m, d = ex * dx + ez * dz, o = Math.abs(ex * dz - ez * dx); if (d > -3 && d < 30 && o < 2.6 + d * 0.3) w += (31 - d) / 31; } { const y = this.terrain.height(x, z) + s.h, ty = this.terrain.height(s.tx, s.tz) + s.th; for (let k = 0.08; k < 0.75; k += 0.08) for (const m of [-7, 0, 7]) if (this.terrain.height(x + (s.tx - x) * k - dz * m, z + (s.tz - z) * k + dx * m) > y + (ty - y) * k - 0.8) w += 2; for (const o of [-0.22, 0, 0.22]) { const ux = dx - dz * o, uz = dz + dx * o, L = Math.hypot(ux, uz, (ty - y) / l); if (this.world.ray(x, y, z, ux / L, (ty - y) / l / L, uz / L, 22) && this.world.hit.t < 22) w += 3; } } if (w < bad) { bad = w; best = { ...s, x, z }; } if (w < i * 0.02 + 0.01) break; } return best;
  }
  menuView(dt) { if (!this.shots) { const q = (x, z, h, tx, tz, th) => ({ x, z, h, tx, tz, th }); this.shots = MAP.cur.shots.map((v) => this.clearShot(q(...v))); this.sh = 0; this.shT = 0; } this.shT += dt; if (this.shT > 16) { this.shT = 0; this.sh = (this.sh + 1) % this.shots.length; this.ui.cut?.(); } const s = this.shots[this.sh], k = this.shT / 16 - 0.5, c = this.menuCam, dx = s.tx - s.x, dz = s.tz - s.z, l = Math.hypot(dx, dz), m = this.s.reduced ? 0 : k * 14, x = s.x - dz / l * m, z = s.z + dx / l * m; c.position.set(x, this.terrain.height(x, z) + s.h, z); c.lookAt(s.tx, this.terrain.height(s.tx, s.tz) + s.th, s.tz); this.menuYaw = Math.atan2(-dx, -dz); }
  /**
   * Lower the picture before the frame rate. Every step down is a trial: it stays only if it bought time, on the screen or on the card.
   * A wait the browser made (a covered window, a battery saver) is not our work and never counts.
   */
  govern(ms) {
    this.hist[this.hn++ % 600] = ms; if (this.s.tier !== 'auto' || document.hidden) return; const g = this.gov, now = performance.now(), age = this.gfx.age, card = age !== undefined;
    if (ms > 20.5 && ((ms > 900 && this.cpu < 60) || (card && Math.max(this.cpu, age) < ms * 0.45))) { if (g.try && ++g.idle > 150) this.untry(now, true); return; }
    if (ms > 250) { // A picture this slow cannot wait for the steps. If the lowest setting then runs at full speed, it was a hitch and not the card.
      if (++g.stall < 5 || ms > 4000 || (this.tierName === 'low' && this.scale <= 0.62)) return; g.hit = now < g.twice ? null : { tier: this.tierName, scale: this.scale }; g.pre ||= g.ran && { ...g.ran, scale: this.scale }; g.top ||= this.tierName; g.climb = now + 60000; g.try = null; g.stall = g.t = g.n = g.slow = g.work = g.since = 0;
      this.autoTier = 'low'; this.setTier(); this.scale = 0.62; this.resize(); this.log('frames over a quarter of a second'); return;
    }
    g.stall = 0; g.t += ms; g.n++; if (card) g.work += age; if (ms > 20.5) g.slow++; if (g.t < 1500) return;
    const avg = g.t / g.n, sl = g.slow / g.n, work = g.work / g.n, low = this.scale <= 0.62; g.t = g.n = g.slow = g.work = 0; g.since += 1.5; if (g.since < 5) return;
    // As fast as it ever was on this machine, whatever its screen and its odd slow frame. Only asked while a hitch still holds the picture down.
    if (g.pre && this.scale >= g.pre.scale && (!g.top || this.tierName === g.top)) g.pre = null; const same = !!g.pre && avg <= g.pre.avg * 1.05 && sl <= g.pre.sl + 0.05; if (!g.pre && !g.try) g.ran = { avg, sl };
    if (g.hit) { const h = g.hit; g.hit = null; if (same || (avg < 17.2 && sl < 0.05)) { g.pre = null; g.twice = now + 120000; this.autoTier = h.tier; if (g.top === h.tier) g.top = null; this.setTier(); this.scale = h.scale; this.resize(); g.since = g.bad = g.good = 0; this.log('a hitch, not the card'); return; } }
    if (g.try) {
      const t = g.try; if (avg <= 18.6 || avg <= t.ms * 0.93) { g.try = null; if (t.tier) this.ui.toast(`Graphics set to ${this.tierName} to keep the frame rate steady`); }
      else if (!t.tier && !low && (t.n < 2 || (card && work < t.work * 0.93))) { t.n++; t.work = work; this.shrink(); return; } // a locked screen shows nothing until enough steps add up
      else { this.untry(now, card && work < 20 && this.cpu < 12 && Math.abs(avg - 33.4) < 1.4); return; }
    }
    if (!same && (avg > 18.6 || sl > 0.3)) {
      g.good = 0; if (now < g.still && avg < g.same * 1.15) return; const flat = low || now < g.flat;
      if (++g.bad >= 2 && !flat) { g.bad = 0; if (g.raised && now - g.raised < 20000) g.bar = now + 90000; g.try = { ms: avg, work, from: this.scale, n: 1, tier: '' }; this.shrink(); }
      else if (g.bad >= 4 && flat && this.tierName !== 'low') {
        g.try = { ms: avg, work, from: this.scale, n: 2, tier: this.tierName }; g.idle = g.bad = 0; g.since = -10; g.top ||= this.tierName; if (g.rose && now - g.rose < 90000) g.wait = Math.min((g.wait || 60000) * 4, 3.6e6); g.climb = now + (g.wait || 60000);
        this.autoTier = this.tierName === 'high' ? 'medium' : 'low'; this.setTier(); this.scale = g.try.from; this.resize();
      }
    } else if (same || (avg < 17.2 && sl < 0.03)) {
      g.bad = 0; if (++g.good < 10) return;
      if (this.scale < 1) { if (now > g.bar) { g.good = g.since = 0; g.raised = now; this.scale = Math.min(1, this.scale + 0.13); this.resize(); this.log('scale up'); } }
      else if (g.top && this.tierName !== g.top && now > g.climb && !(this.state === 'play' && this.me?.alive && !this.paused)) { this.autoTier = this.tierName === 'low' && g.top === 'high' ? 'medium' : g.top; g.good = 0; g.since = -5; g.rose = now; g.climb = now + 60000; this.setTier(); this.log('tier up'); }
    } else g.bad = g.good = 0;
  }
  shrink() { const g = this.gov; g.since = g.idle = 0; this.scale = Math.max(0.62, this.scale - 0.13); this.resize(); this.log('scale down'); }
  /** The trial bought nothing: put things back, and leave them for longer each time. wait: the screen itself is being held at this rate. */
  untry(now, wait) {
    const g = this.gov, t = g.try; g.try = null; g.idle = g.bad = g.good = g.since = g.t = g.n = g.slow = g.work = 0; if (t.tier) { this.autoTier = t.tier; if (g.top === t.tier) g.top = null; this.setTier(); } this.scale = t.from; this.resize();
    if (wait || t.tier) { g.still = now + 600000; g.same = t.ms; } else { g.wide = Math.min((g.wide || 45000) * 2, 600000); g.flat = now + g.wide; } this.log(t.tier ? 'tier back, it bought nothing' : 'scale back, it bought nothing');
  }
  stats() { const n = Math.min(this.hn, 600), a = Array.from(this.hist.slice(0, n)).sort((x, y) => x - y); if (!n) return null; const q = (p) => a[Math.min(n - 1, Math.floor(n * p))], worst = a.slice(Math.floor(n * 0.99)); return { median: q(0.5), p95: q(0.95), p99: q(0.99), low1: 1000 / (worst.reduce((s, v) => s + v, 0) / worst.length), over2x: a.filter((v) => v > 2 * q(0.5)).length, frames: n, draws: this.draws, tris: this.tris, cpu: this.cpu, tier: this.tierName, scale: this.scale, buffer: [this.canvas.width, this.canvas.height], programs: this.gfx.programs, warmPrograms: this.programs, ...this.gfx.stats() }; }
}
export { BASES, SECTOR_R, BOUND, lerp };
