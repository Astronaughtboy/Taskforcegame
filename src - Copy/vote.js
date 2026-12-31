// After an online match: everyone votes for the next mode and map, then the host starts it.
// The host counts. Guests send { e: 'vote' } and draw what comes back in { e: 'tally' }.
import { MAPS, MAP } from './maps.js';
import { MODES, arenaMode, makeBrain } from './match.js';

const ZONES = ['boxyard', 'arena', 'terminal', 'dustline', 'maple', 'derrick', 'shellfall', 'depot', 'blown'], modes = () => Object.keys(MODES).filter(arenaMode);
const RESULTS = 0, VOTING = 25; // seconds of scoreboard, then seconds to vote
const humans = (g) => g.actors.slice(0, 10).filter((a) => a && a.human);

export function stopVote(g) { const V = g.vote; if (V) { clearInterval(V.timer); clearTimeout(V.timer); } g.vote = null; }

/** Host only. */
export function openVote(g) {
  stopVote(g); const V = g.vote = { t: VOTING, votes: new Map(), open: false, win: null, timer: 0 };
  V.timer = setTimeout(() => { if (g.vote !== V) return; V.open = true; send(g); V.timer = setInterval(() => step(g, V), 1000); }, RESULTS * 1000);
}

function count(g, V) {
  const c = { map: {}, mode: {} };
  for (const a of humans(g)) { const v = V.votes.get(a.seat); if (v) for (const k in c) if (v[k]) c[k][v[k]] = (c[k][v[k]] || 0) + 1; }
  return c;
}
function send(g) {
  const V = g.vote; if (!V?.open || !g.net?.isHost) return;
  const m = { e: 'tally', t: V.t, c: count(g, V), w: V.win }; g.net.all(m); g.ui.voteScreen(m);
}
/** Most votes wins; a tie, or no votes at all, is drawn by lot. */
function pick(list, c) { const best = Math.max(0, ...list.map((k) => c[k] || 0)), top = list.filter((k) => (c[k] || 0) === best); return top[(Math.random() * top.length) | 0]; }

function step(g, V) {
  if (g.vote !== V || !g.net?.isHost || V.win) return;
  V.t--; const all = humans(g).every((a) => { const v = V.votes.get(a.seat); return v?.map && v?.mode; });
  if (all && V.t > 5) V.t = 5; // everybody has chosen: no need to wait
  if (V.t > 0) { send(g); return; }
  const c = count(g, V); V.t = 0; V.win = { map: pick(ZONES.filter((k) => MAPS[k]), c.map), mode: pick(modes(), c.mode) }; send(g);
  clearInterval(V.timer); V.timer = setTimeout(() => { if (g.vote === V) void rematch(g, V.win); }, 2500);
}

export function castVote(g, seat, kind, value) {
  const V = g.vote; if (!V?.open || V.win || !humans(g).some((a) => a.seat === seat)) return;
  if (!(kind === 'map' ? ZONES : kind === 'mode' ? modes() : []).includes(value)) return;
  const v = V.votes.get(seat) || {}; v[kind] = value; V.votes.set(seat, v); send(g);
}

/** Host only: load the winner and bring everybody across with their names, sides and loadouts. */
async function rematch(g, { map, mode }) {
  if (!g.net?.isHost || g.state !== 'over' || g.loading) return;
  const N = g.net, seated = humans(g).map((a) => ({ local: a.local, seat: a.seat, name: a.name, team: a.team, look: a.look, want: a.want }));
  const opts = { difficulty: g.difficulty, ff: g.ff, sky: g.ui.s.sky };
  stopVote(g); g.swapping = []; // anything that arrives while the zone loads waits its turn
  try {
    if (map !== MAP.id) await g.ui.cover(map);
    if (g.net !== N || g.lost) return;
    const coop = mode !== 'ffa' && !!g.coopPref; g.coop = coop; g.setup(mode, opts); g.state = 'lobby'; g.ui.s.mode = mode; g.ui.s.map = map;
    for (const h of seated.sort((a, b) => b.local - a.local)) {
      const t = coop ? 0 : h.team, free = g.actors.slice(0, 10).filter((a) => !a.human);
      const a = free.find((q) => q.team === t) || free[0]; g.take(a.id, h.name, h.seat, h.local); if (!h.local) { a.look = h.look; a.want = h.want; }
    }
    N.brk = 0; // the list of broken pieces starts again
    for (const a of g.actors.slice(0, 10)) if (a.human && !a.local) g.sendInit(a.seat, a);
    g.begin();
  } catch (e) {
    console.error(e); g.ui.toast('The next zone would not load'); g.leave(); g.ui.showMenu('The next match would not start.');
  } finally {
    const held = g.swapping || []; g.swapping = null; for (const f of held) f();
  }
}

/** The host left while the scoreboard or the vote was up: whoever takes over starts the vote again. */
export function takeOverVote(g) {
  g.auth = true; for (const a of g.actors.slice(0, 10)) if (!a.local && !a.human && !a.brain) a.brain = makeBrain(g, a, Math.random);
  openVote(g);
}

// ------------------------------------------------------------------ the screen
export function voteScreen(ui, m) {
  const g = ui.g; if (g.state !== 'over') return;
  if (ui.scr !== 'vote') {
    ui.myVote = {};
    const zones = ZONES.filter((k) => MAPS[k]).map((k) => `<button type="button" data-vk="map" data-v="${k}" aria-pressed="false"><img src="./zones/${({ arena: 'vale', terminal: 'vale', derrick: 'basin', shellfall: 'vale', blown: 'vale' })[k] || k}.webp" alt="" width="640" height="360"><b>${MAPS[k].name}</b><span>${MAPS[k].note}</span><span data-n></span></button>`).join('');
    const list = modes().map((k) => `<button type="button" data-vk="mode" data-v="${k}" aria-pressed="false">${MODES[k].name} <b data-n></b></button>`).join('');
    ui.hud.hidden = true;
    ui.show(`<p class="lead" data-clock role="status"></p><div class="zones" style="grid-template-columns:repeat(4,1fr)">${zones}</div><div class="opt2">${ui.fs('Match', `<div class="pick">${list}</div>`)}</div>`, { id: 'vote', solid: true, title: 'Vote for the next match', foot: '<button class="sec2" data-a="menu">Leave match</button>', on: { menu: () => { g.leave(); ui.showMenu(); } } });
    for (const b of ui.screens.querySelectorAll('[data-vk]')) b.onclick = () => {
      const k = b.dataset.vk, v = b.dataset.v; if (ui.voteDone) return; ui.myVote[k] = v; g.audio.ui2('ui', 0.5);
      for (const q of ui.screens.querySelectorAll(`[data-vk="${k}"]`)) q.setAttribute('aria-pressed', q === b);
      if (g.net?.isHost) castVote(g, g.net.seat, k, v); else g.net?.toHost({ e: 'vote', k, v });
    };
  }
  ui.voteDone = !!m.w;
  for (const b of ui.screens.querySelectorAll('[data-vk]')) { const n = +m.c?.[b.dataset.vk]?.[b.dataset.v] || 0; b.querySelector('[data-n]').textContent = n ? `${n} vote${n > 1 ? 's' : ''}` : ''; if (m.w) b.setAttribute('aria-pressed', m.w[b.dataset.vk] === b.dataset.v); }
  const clock = ui.screens.querySelector('[data-clock]'); if (clock) clock.textContent = m.w ? `Next: ${MODES[m.w.mode]?.name} on ${MAPS[m.w.map]?.name}` : `Pick one map and one mode. ${m.t | 0} seconds left.`;
}
