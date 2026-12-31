// Development helpers for driving the game from a console or a test. Not loaded in a normal build.
export function devTools(t) {
  const { game: g, input, ui } = t;
  t.go = (mode = 'short', o = {}) => { input.lock = () => { input.locked = input.soft = true; input.lockAt = 0; input.onLock?.(); }; input.lock(); g.startSolo(mode, { ...ui.opts(), ...o }); };
  t.step = (n, dt = 1 / 60, fn) => { for (let i = 0; i < n; i++) { fn?.(i); g.frame(dt); } };
  /** Stand the player somewhere and look. */
  t.at = (x, z, yaw, pitch = 0, n = 4) => { const m = g.me; m.x = x; m.z = z; m.y = g.world.ground(x, z, 0.3, g.terrain.height(x, z) + 0.4, 0.4); m.vx = m.vy = m.vz = 0; m.yaw = m.ryaw = yaw; m.pitch = pitch; m.hp = 100; g.player.eyeY = m.y + 1.64; t.step(n); };
  t.look = (x, z, y = null) => { const m = g.me; m.yaw = Math.atan2(-(x - m.x), -(z - m.z)); if (y !== null) m.pitch = Math.atan2(y - g.player.eyeY, Math.hypot(x - m.x, z - m.z)); t.step(2); };
  /** Pin the weather. wet: how soaked the ground already is. */
  t.sky = (kind, wet) => { g.weather.start(7, kind, 5); g.wet = wet ?? g.weather.v.rain; g.environment(g.me.x, g.me.z, 1e-3); };
  t.give = (w) => { g.player.receive({ k: 'w', w }); t.step(50); };
  /** Contact sheet: each shot is a function that sets the scene up; label under each picture. crop is in 0..1. */
  t.sheet = (shots, cols = 3, w = 620, crop = [0, 0, 1, 1]) => {
    document.getElementById('sheet')?.remove(); const c = document.createElement('canvas'), S = g.canvas, h = Math.round(w * (S.height * crop[3]) / (S.width * crop[2])); c.id = 'sheet'; c.width = cols * w; c.height = Math.ceil(shots.length / cols) * h; c.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;object-fit:contain;z-index:99;background:#111'; const x = c.getContext('2d'); x.font = '22px sans-serif';
    shots.forEach(([name, fn], i) => { fn(); g.frame(1e-4); const X = (i % cols) * w, Y = ((i / cols) | 0) * h; x.drawImage(S, S.width * crop[0], S.height * crop[1], S.width * crop[2], S.height * crop[3], X, Y, w - 4, h - 4); x.fillStyle = '#000a'; x.fillRect(X, Y, 14 + x.measureText(name).width, 30); x.fillStyle = '#fff'; x.fillText(name, X + 7, Y + 22); }); document.body.append(c); return [c.width, c.height];
  };
  /** Post one picture to the capture helper on this machine. */
  t.shot = async (name, w = 1600, crop = [0, 0, 1, 1]) => { const S = g.canvas, c = document.createElement('canvas'); c.width = w; c.height = Math.round(w * (S.height * crop[3]) / (S.width * crop[2])); g.frame(1e-4); c.getContext('2d').drawImage(S, S.width * crop[0], S.height * crop[1], S.width * crop[2], S.height * crop[3], 0, 0, c.width, c.height); const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9)); await fetch('http://localhost:5299/' + name + '.jpg', { method: 'POST', body: b }); return b.size; };
  /** Frame times as the display delivers them, and the card's own time a pass. */
  t.pace = async (sec = 5) => { const a = []; let l = 0; const s = g.gfx.g?.ts; if (s) s.hist.length = 0; const e = performance.now() + sec * 1000, cpu = []; await new Promise((r) => { const f = (n) => { if (l) a.push(n - l); l = n; cpu.push(g.cpu); if (performance.now() < e) requestAnimationFrame(f); else r(); }; requestAnimationFrame(f); }); a.sort((x, y) => x - y); cpu.sort((x, y) => x - y); const q = (v, k) => +v[Math.min(v.length - 1, Math.floor(v.length * k))]?.toFixed(2), st = g.gfx.stats(), h = s ? [...s.hist].sort((x, y) => x - y) : []; return { renderer: st.renderer, tier: g.tierName, scale: g.scale, size: [g.canvas.width, g.canvas.height], n: a.length, p50: q(a, 0.5), p99: q(a, 0.99), max: q(a, 1), over2x: a.filter((x) => x > 2 * a[a.length >> 1]).length, cpu50: q(cpu, 0.5), cpu99: q(cpu, 0.99), gpuLeast: q(h, 0.05), gpu50: q(h, 0.5), gpu95: q(h, 0.95), passes: st.passes && Object.fromEntries(Object.entries(st.passes).map(([k, v]) => [k, +v.toFixed(2)])), draws: st.draws, shadowDraws: st.shadowDraws, programs: st.programs, warm: g.programs, errors: st.errors, age: st.age }; };
  t.unsheet = () => document.getElementById('sheet')?.remove();
  /** CPU milliseconds a frame while the match runs, without the display's cadence. */
  t.bench = (n = 300) => { const a = []; for (let i = 0; i < n; i++) { const s = performance.now(); g.frame(1 / 60); a.push(performance.now() - s); } a.sort((p, q) => p - q); return { median: a[n >> 1], p95: a[Math.floor(n * 0.95)], p99: a[Math.floor(n * 0.99)], max: a[n - 1], draws: g.draws, tris: g.tris }; };
  /** Leave to the menu, open one zone and start a match on it. still: bots do nothing. */
  t.start = async (map, still = true, mode = 'short') => { t.saved ??= localStorage.getItem('taskforce.save'); if (g.state !== 'menu') g.leave(); g.s.map = map; t.go(mode, { map }); for (let i = 0; i < 300; i++) { await new Promise((r) => setTimeout(r, 100)); if (g.state === 'play' && !g.loading) break; } t.step(20); if (still) for (const a of g.actors) if (a.brain) a.brain.update = () => {}; t.sky('clear', 0); return [g.state, g.programs, g.gfx.programs]; };
  /** Hold keys for some seconds of game time, then let go. */
  t.hold = (keys, sec, fn) => { const l = keys.split(' ').filter(Boolean); for (const k of l) { input.down.add(k); input.hit.add(k); } t.step(Math.round(sec * 60), 1 / 60, fn); for (const k of l) input.down.delete(k); };
  /** A camera that looks at a vehicle from outside, for sheets. free() gives the view back. */
  t.still = (v, ang, dist, h, ty = 1.2) => () => { const c = g.player.cam, x = v.x + Math.sin(v.yaw + ang) * dist, z = v.z + Math.cos(v.yaw + ang) * dist; g.player.view = function (dt, as) { c.position.set(x, Math.max(v.y + h, g.terrain.height(x, z) + 0.4), z); c.lookAt(v.x, v.y + ty, v.z); c.fov = 45; c.aspect = as; c.updateProjectionMatrix(); c.updateMatrixWorld(); this.vm.scene.visible = false; g.fleet.third = true; }; };
  t.free = () => { delete g.player.view; };
  /** Put the player in a seat. */
  t.board = (id, s = 0) => { const v = g.fleet.list[id]; if (g.me.veh >= 0) g.fleet.out(g.me); t.at(v.x + 3, v.z, 0); g.fleet.sit(g.me, v, s); t.step(3); return v; };
  t.net = (...a) => import('./devnet.js').then((m) => m.net(t, ...a));
  t.match = (...a) => import('./devmatch.js').then((m) => m.runMatch(t, ...a));
  return t;
}
