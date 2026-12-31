import './newmaps.js';
import { isReal, fetchGun, fetchLight, fetchHands, menuUp } from './models.js';
import { og } from '@opengamehq/sdk';
import manifest from '../opengame.json';
import { Game } from './game.js';
import { createGfx } from './engine/index.js';
import { Audio } from './audio.js';
import { UI } from './ui.js';
import { Input, KEYS } from './player.js';
import { validCode } from './protocol.js';
import { PRIMARIES, SIDEARMS, MELEE, KNIFE, W_IDX, forge } from './weapons.js';
import { fixLook, oldAtt, oldAtt2, oldAtt3, oldAtt4 } from './kit.js';
import { SKIES } from './weather.js';
import { MAP_IDS } from './maps.js';

const KEY = 'taskforce.save', $ = (s) => document.querySelector(s);
const def = { sens: 1, adsSens: 1, fov: 90, volume: 0.8, music: 0.6, invertY: false, camUnlocked: false, camMode: false, zoomMode: 'hold', aimStyle: 'ready', sprintMode: 'hold', leanMode: 'hold', reduced: matchMedia('(prefers-reduced-motion:reduce)').matches, fps: false, tier: 'auto', primary: 0, recoil: 1, name: '', mode: 'short', diff: 'regular', team: 'split', keys: {}, ff: 'on', sky: 'dynamic', map: 'kolvik', side: SIDEARMS[0], melee: KNIFE, ret: 0, retC: 0, gunCamo: 0, wrap: 0, att: {}, attV: 0, look: fixLook(-1) };
let S = { ...def }; try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); for (const k in def) if (typeof o[k] === typeof def[k] && o[k] !== null) S[k] = o[k]; } catch { /* storage unavailable */ }
const defKeys = { ...KEYS }; for (const k in S.keys) if (k in KEYS && typeof S.keys[k] === 'string') KEYS[k] = S.keys[k];
if (!('kit' in S.keys) && Object.keys(KEYS).some((k) => k !== 'kit' && KEYS[k] === KEYS.kit)) KEYS.kit = ['Digit7', 'Digit8', 'Digit9', 'Digit0'].find((c) => !Object.values(KEYS).includes(c)) || KEYS.kit;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private mode */ } };
if (!['auto', 'low', 'medium', 'high'].includes(S.tier)) S.tier = 'auto'; if (!PRIMARIES.includes(S.primary)) S.primary = PRIMARIES[0]; if (!SIDEARMS.includes(S.side)) S.side = SIDEARMS[0]; if (!MELEE.includes(S.melee)) S.melee = KNIFE; S.look = fixLook(S.look); S.att = { ...S.att }; if (S.attV < 5) { for (const k in S.att) S.att[k] = S.attV === 4 ? oldAtt4(W_IDX[k], S.att[k]) : S.attV === 3 ? oldAtt3(W_IDX[k], S.att[k]) : oldAtt2(W_IDX[k], S.attV === 2 ? S.att[k] : oldAtt(S.att[k])); S.attV = 5; save(); } if (!['ready', 'hold', 'toggle'].includes(S.aimStyle)) S.aimStyle = 'ready'; if (!['on', 'off'].includes(S.ff)) S.ff = 'on'; if (!SKIES.some((k) => k[0] === S.sky)) S.sky = 'dynamic'; if (!MAP_IDS.includes(S.map)) S.map = 'kolvik'; if (!['short', 'normal', 'long', 'tdm', 'hp', 'ffa', 'ctf', 'dom', 'snd'].includes(S.mode)) S.mode = 'short'; if (!['recruit', 'regular', 'veteran'].includes(S.diff)) S.diff = 'regular'; if (!['split', 'coop'].includes(S.team)) S.team = 'split';

const start = og.init({ manifest }).catch(() => null); // never blocks loading
let lost = false, far = 0; const progress = (k, t) => { if (lost) return new Promise((r) => setTimeout(r, 0)); k = far = Math.max(far, k); $('#bar i').style.width = Math.round(k * 100) + '%'; $('#bootT').textContent = `${t}, ${Math.round(k * 100)}%`; return new Promise((r) => setTimeout(r, 0)); };

async function boot() {
  const ui = new UI(S, save); ui.defKeys = defKeys; const tag = $('meta[name="tf-relay"]'), own = !!tag; ui.relay = own ? location.origin.replace(/^http/, 'ws') : (import.meta.env.VITE_RELAY || '').replace(/\/$/, ''); // own: this page came from server/host.mjs
  if (matchMedia('(pointer:coarse)').matches && !matchMedia('(any-pointer:fine)').matches) { const d = document.createElement('div'); d.id = 'touch'; d.innerHTML = '<p>TASKFORCE needs a mouse and keyboard.<br>Open it on a laptop or desktop to play.</p>'; document.body.append(d); }
  for (const w of [S.primary, S.side, S.melee]) if (isReal(w)) fetchGun(w); fetchLight(); fetchHands(); await progress(0.02, 'Starting up'); const audio = new Audio(S), canvas = $('#c'), input = new Input(canvas), card = createGfx(canvas, S); card.catch(() => {}); await forge([S.primary, S.side, S.melee].filter((w) => !isReal(w)), (k) => progress(0.02 + k * 0.1, 'Unpacking the armoury')); let game; try { game = new Game(canvas, S, input, audio, ui, await card); } catch (e) { console.error(e); throw new Error('This browser could not start 3D graphics. Turn on hardware acceleration, or try Chrome, Edge or Firefox.'); }
  ui.g = game; game.onLost = game.gfx.onLost = (m, say) => { if (lost) return; console.warn('[taskforce] graphics lost:', m); lost = game.lost = true; $('#bootT').textContent = say || 'The graphics driver restarted. Your settings are saved.'; $('#boot').hidden = false; $('#boot').classList.remove('gone'); input.on = false; input.unlock(); audio.paused = true; audio.apply(); for (const e of document.body.children) if (e.id !== 'boot') e.inert = true; const b = document.createElement('button'); b.id = 'again'; b.textContent = 'Reload the game'; b.onclick = () => location.reload(); $('#boot .ld').append(b); b.focus(); }; await game.load(progress); ui.attach(game);
  input.onUnlock = () => {
    // Soft-lock play: do not open pause just because the browser refused pointer lock.
    if (input.soft) return;
    if (game.state === 'play' && !game.paused && !ui.scr) ui.pause();
  }; input.onLock = () => ui.resumed();
  const press = () => { audio.start(); audio.music(game.state === 'menu'); }; addEventListener('pointerdown', press, { capture: true }); addEventListener('keydown', press, { capture: true });
  addEventListener('resize', () => game.resize());
  canvas.addEventListener('mousedown', () => { if (game.state === 'play' && !input.locked && !ui.scr) input.lock(); });
  let last = 0, hold = false, hid = 0, first = true; const loop = (t) => { requestAnimationFrame(loop); if (lost) return; const ms = t - last; last = t; if (hold && !(game.net && game.state === 'play')) return; if (game.gfx.busy()) { last -= ms; return; } input.poll?.(ui, game); game.frame(Math.max(0, ms) / 1000); if (!first) game.govern(ms); first = false; };
  // A hidden tab is throttled, so hand hosting to somebody who is watching.
  document.addEventListener('visibilitychange', () => { if (document.hidden) { hid = performance.now(); if (game.state === 'play') { game.net?.away(); ui.pause(); input.unlock(); } } else { last = performance.now(); first = true; void hid; } });
  ui.showMenu(game.soft ? 'This browser is drawing without your graphics card, so the game will be slow. Turn on hardware acceleration in its settings.' : ''); game.frame(0.016); game.frame(0.016); game.log('ready'); requestAnimationFrame((t) => { last = t; requestAnimationFrame(loop); }); if (!lost) { $('#boot').classList.add('gone'); setTimeout(() => $('#boot').hidden = !lost, 700); } og.ready(); menuUp();
  // The guns nobody is carrying yet, one between frames while a menu is up.
  const later = async () => { if (lost) return; if (game.state !== 'play' && !game.loading) { const m = game.player.vm.more(); if (!m) return; if (m.then) await m; } setTimeout(() => (window.requestIdleCallback || ((f) => f()))(later, { timeout: 500 }), 40); }; later();
  og.onPause((p) => { hold = p; if (p) { ui.pause(); input.unlock(); audio.paused = true; } else { audio.paused = lost; first = true; } audio.apply(); }); og.audio.onHostMute((m) => { audio.host = m; audio.apply(); }); og.player.onChange(() => { ui.handle = og.player.handle; }); ui.fullscreen = () => { if (top !== self) return og.fullscreen.request(); return document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}); }; ui.invite = (c) => (c ? (own ? `${tag.content || location.origin}/?room=${c}` : og.invite.link(c)) : null);
  // Boards and achievements
  const un = (id) => { og.achievements.unlock(id); }; ui.onHead = () => un('headshot'); ui.onCap = () => un('first_sector');
  ui.onResults = async (o, w, me) => { if (!me) return; const mode = game.match.modeId; if (w > 0) { un('first_win'); if (S.diff === 'veteran' && !game.net) un('veteran_win'); if (mode === 'long') un('campaign_win'); } if (me.kills >= 10) un('ten_kills'); og.track('match_end', { score: me.points }); if (!{ short: 1, normal: 1, long: 1 }[mode]) return; const r = await og.leaderboard('match_points').submitRun({ value: me.points, stats: { kills: me.kills, deaths: me.deaths, sectors: me.caps }, tags: { mode: { short: 'skirmish', normal: 'operation', long: 'campaign' }[mode] } }); const el = $('#brd'); if (el && r.ok) el.textContent = r.value.best ? 'New personal best on the leaderboard.' : 'Score saved.'; };
  start.then(() => { const c = own ? new URLSearchParams(location.search).get('room') : og.invite.code; if (c && ui.relay && validCode(c) && game.state === 'menu') { if (own && !S.name) ui.online(c); else { ui.online(); ui.join(c); } } });
  if (import.meta.env.DEV) import('./dev.js').then((m) => { window.__tf = m.devTools({ game, ui, input, audio, S }); });
}
boot().catch((e) => { console.error(e); $('#bootT').textContent = e.message || 'Something went wrong while loading. Reload to try again.'; });
