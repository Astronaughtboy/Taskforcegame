// Tactical wrist watch. Adds to the HUD and changes none of it.
// . (full stop) raises or lowers it, ← → change app, ↑ ↓ choose, Enter sends.
import { KEYS } from './player.js';
import { MAP } from './maps.js';
import { MODES, arenaMode } from './match.js';

const APPS = ['Time', 'Mission', 'Map', 'Squad', 'Gear', 'Comms'];
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const row = (a, b = '') => `<p><span>${esc(a)}</span><b>${esc(b)}</b></p>`;
const CSS = `
#tw{position:fixed;left:4vw;bottom:20vh;width:17rem;height:20rem;pointer-events:none;transform:translate(-6rem,140%) rotate(28deg);visibility:hidden;transition:transform .45s cubic-bezier(.2,.9,.3,1.1),visibility .45s;z-index:5}
#tw.up{transform:rotate(-4deg);visibility:visible}
#tw .strap{position:absolute;left:3.5rem;width:10rem;top:-6rem;bottom:-8rem;border-radius:2rem;background:repeating-linear-gradient(#1b1d1c 0 .5rem,#262a28 .5rem .6rem);box-shadow:inset .6rem 0 1rem #000a,inset -.6rem 0 1rem #000a}
#tw .case{position:absolute;inset:0;border-radius:4rem;padding:.9rem;background:repeating-linear-gradient(95deg,#fff1 0 1px,#0001 1px 3px),linear-gradient(145deg,#a9a69e,#45464a 35%,#222326 70%,#77756f);box-shadow:0 1rem 2rem #000b,inset 0 2px 1px #fff8,inset 0 -3px 3px #000a}
#tw .crown,#tw .btn{position:absolute;right:-.8rem;width:1.3rem;border-radius:.4rem;background:repeating-linear-gradient(#8d8b85 0 2px,#333 2px 5px)}
#tw .crown{top:4.5rem;height:3.2rem}#tw .btn{top:10rem;height:4.5rem;background:linear-gradient(90deg,#444,#999)}
#tw .spk{position:absolute;left:.3rem;top:8rem;width:.25rem;height:4rem;background:repeating-linear-gradient(#000 0 .25rem,transparent .25rem .6rem)}
#tw .scr2{position:relative;height:100%;overflow:hidden;border-radius:3.1rem;border:.45rem solid #020303;background:radial-gradient(circle at 50% 30%,#10211d,#030706);color:#d8f3e6;padding:1rem 1.1rem;font-size:.82rem;box-shadow:0 0 1.2rem #5fe0b044}
#tw .scr2:after{content:"";position:absolute;inset:0;background:linear-gradient(125deg,#ffffff2b,#ffffff08 28%,transparent 42%);box-shadow:inset 0 0 1.4rem #000}
#tw h4{display:flex;justify-content:space-between;color:#e9c56b;text-transform:uppercase;margin-bottom:.5rem;font-size:.75rem}
#tw p{display:flex;justify-content:space-between;gap:.5rem;padding:.22rem .4rem;border-radius:.4rem}
#tw p.on{background:#5fe0b033}
#tw .big{font:400 3.6rem var(--s);text-align:center}
#tw canvas{width:100%;border-radius:1rem;display:block}
#tw .in{animation:twin .25s}@keyframes twin{from{opacity:0;transform:scale(.92)}}`;

export function initWatch(ui, g) {
  document.head.insertAdjacentHTML('beforeend', `<style>${CSS}</style>`);
  document.querySelector('#ui').insertAdjacentHTML('beforeend', '<div id="tw"><i class="strap"></i><div class="case"><i class="crown"></i><i class="btn"></i><i class="spk"></i><div class="scr2"><h4><span></span><span></span></h4><div></div></div></div></div>');
  const el = document.querySelector('#tw'), [title, stat] = el.querySelector('h4').children, body = el.querySelector('h4').nextElementSibling;
  let open = false, app = 0, sel = 0, last = '', unread = 0;
  const log = [];
  const orders = () => [[1, 'Follow me'], [2, 'Hold where I look'], ...(arenaMode(g.match.modeId) ? [] : g.match.sectors.map((s, i) => [i + 3, `Take ${s.name}`])), [6, 'Act on your own']];
  const note = (t) => { log.unshift(t); log.length = Math.min(log.length, 7); if (!open || app !== 5) unread++; };
  // Listen in on the game's own messages, then let them run as before.
  for (const [name, text] of [['toast', (a) => a], ['banner', (a, b) => `${a}. ${b}`]]) {
    const was = ui[name].bind(ui);
    ui[name] = (...args) => { note(text(...args)); was(...args); };
  }
  const enter = ui.enterPlay.bind(ui);
  ui.enterPlay = () => { log.length = unread = 0; open = false; enter(); };

  addEventListener('keydown', (e) => {
    if (g.state !== 'play' || ui.scr || !g.me?.alive) return;
    if (e.code === 'Period' && !e.repeat && !Object.values(KEYS).includes('Period')) { open = !open; g.audio.ui2('cloth', 0.6); return; }
    if (!open) return;
    const x = { ArrowLeft: -1, ArrowRight: 1 }[e.code], y = { ArrowUp: -1, ArrowDown: 1 }[e.code];
    if (x) { app = (app + x + APPS.length) % APPS.length; sel = 0; last = ''; g.audio.ui2('ui', 0.4); }
    if (y && app === 3) { const n = orders().length; sel = (sel + y + n) % n; }
    if (e.code === 'Enter' && app === 3) { ui.giveOrder(orders()[sel][0]); g.audio.ui2('radio', 0.8); }
  });

  function page(m, M) {
    const my = m.team, t = Math.max(0, Math.ceil(M.t)), left = `${(t / 60) | 0}:${String(t % 60).padStart(2, '0')}`;
    if (APPS[app] === 'Time') { const d = new Date(); return `<div class="big">${d.toTimeString().slice(0, 5)}</div>` + row(d.toDateString()) + row('Link', g.net ? 'Squad net' : 'Solo') + row('Health', Math.ceil(m.hp)) + row('New messages', unread); }
    if (APPS[app] === 'Mission') return row(MAP.cur.name, left) + row(MODES[M.modeId]?.name || 'Match') + row('Score', `${Math.floor(M.score[my])} – ${Math.floor(M.score[1 - my])}`) + (arenaMode(M.modeId) ? '' : M.sectors.map((s) => row(s.name + (s.id === M.hot ? ' ×2' : ''), s.owner < 0 ? 'Open' : s.owner === my ? 'Ours' : 'Enemy')).join(''));
    if (APPS[app] === 'Squad') return g.actors.slice(my * 5, my * 5 + 5).filter((a) => a && a !== m && M.modeId !== 'ffa').map((a) => row(a.name, a.alive ? ui.bearing(a.x, a.z).replace(/north/i, 'N').replace(/south/i, 'S').replace(/east/, 'E').replace(/west/, 'W') : 'Down')).join('') + orders().map(([, n], i) => row(n).replace('<p', i === sel ? '<p class="on"' : '<p')).join('');
    if (APPS[app] === 'Gear') { const v = g.player.inv, s = g.player.slot; return row(g.player.wep.name, `${s.mag} / ${s.res}`) + [['Dressings', v.med], ['Plates', v.plate], ['Frags', v.frag], ['Smoke', v.smoke], ['Charges', v.charge], ['Rations', v.food]].map(([a, b]) => row(a, b)).join(''); }
    unread = 0;
    return log.map((s) => row(s)).join('') || row('No traffic');
  }

  const update = ui.update.bind(ui);
  ui.update = (dt, cam) => {
    update(dt, cam);
    const m = g.me, show = open && g.state === 'play' && !ui.scr && !!m?.alive && !!g.player.inv && !ui.shopOpen && !ui.ordOpen;
    el.classList.toggle('up', show);
    if (!show) return;
    title.textContent = APPS[app];
    stat.textContent = `${unread ? '● ' : ''}${Math.max(5, 100 - Math.floor(g.match.elapsed / 30))}%`;
    if (APPS[app] === 'Map') {
      if (last !== 'map') { last = 'map'; body.innerHTML = '<canvas class="in" width="512" height="512"></canvas>'; }
      ui.drawMap(m, g.match, m.team);
      // A close view, 1/3 of the full map, centred on you.
      const N = 1024, S = 340, c = (v) => Math.max(0, Math.min(N - S, (v / 920 + 0.5) * N - S / 2));
      body.firstChild.getContext('2d').drawImage(ui.mapC, c(m.x), c(m.z), S, S, 0, 0, 512, 512);
      return;
    }
    const html = page(m, g.match), key = app + html;
    if (key !== last) { const fresh = !last.startsWith(String(app)); last = key; body.innerHTML = html; body.className = ''; if (fresh) { void body.offsetWidth; body.className = 'in'; } }
  };
}
