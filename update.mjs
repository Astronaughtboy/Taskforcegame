// Run from the game folder: node update.mjs
// Adds Hold / Toggle settings. Edits your own files in place; originals go to settings-backup/.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
if (!fs.readFileSync('src/main.js', 'utf8').includes("'./newmaps.js'")) execFileSync(process.execPath, ['add-maps.mjs'], { stdio: 'inherit' });
if (fs.readFileSync('src/player.js', 'utf8').includes('held(name, mode, down')) { console.log('The settings are already installed.'); process.exit(0); }
const EDITS = {
  'src/main.js': [['invertY: false, ', "invertY: false, zoomMode: 'hold', aimMode: 'hold', sprintMode: 'hold', leanMode: 'hold', "]],
  'src/ui.js': [["${card('Sound', ", "${card('Buttons', [['zoomMode', 'Zoom (middle mouse)', ['hold', 'toggle', 'off']], ['aimMode', 'Aim (right mouse)', ['hold', 'toggle']], ['sprintMode', 'Sprint', ['hold', 'toggle']], ['leanMode', 'Lean', ['hold', 'toggle']]].map(([k, t, o]) => `<label for=\"s_${k}\">${t}</label><select id=\"s_${k}\" data-k=\"${k}\">${o.map((v) => `<option value=\"${v}\" ${S[k] === v ? 'selected' : ''}>${v[0].toUpperCase() + v.slice(1)}</option>`).join('')}</select><span></span>`).join(''))}${card('Sound', "]],
  'src/player.js': [
    ["(i.key('zoom') || i.mb[1])", "this.held('zoom', this.s.zoomMode, i.key('zoom') || i.mb[1] || i.mbHit[1])"],
    ["free && i.mb[2] && !w.noads", "free && this.held('aim', this.s.aimMode, i.mb[2] || i.mbHit[2]) && !w.noads"],
    ["i.key('sprint') && mz > 0.4", "this.held('sprint', this.s.sprintMode, i.key('sprint')) && mz > 0.4"],
    ["let sprint = free && !riding", "if (mz <= 0.4 && this.tg?.sprint) this.tg.sprint.on = false; let sprint = free && !riding"],
    ["(i.key('leanR') ? 1 : 0) - (i.key('leanL') ? 1 : 0)", "(this.held('leanR', this.s.leanMode, i.key('leanR'), 'leanL') ? 1 : 0) - (this.held('leanL', this.s.leanMode, i.key('leanL'), 'leanR') ? 1 : 0)"],
    ["this.ads = 0; this.stam = 1;", "this.ads = 0; this.tg = {}; this.stam = 1;"],
    ["  /** How far the ring on this scope is turned", "  /** A button that is held, or pressed once for on and again for off. other: what switching this on switches off. */\n  held(name, mode, down, other) { if (mode === 'off') return false; const T = (this.tg ||= {}), q = (T[name] ||= { was: false, on: false }), hit = down && !q.was; q.was = !!down; if (mode !== 'toggle') return !!down; if (hit) { q.on = !q.on; if (q.on && other && T[other]) T[other].on = false; } return q.on; }\n  /** How far the ring on this scope is turned"],
  ],
};
const out = {}, bad = [];
for (const [file, list] of Object.entries(EDITS)) {
  let t = fs.readFileSync(file, 'utf8');
  for (const [from, to] of list) { if (t.split(from).length !== 2) bad.push(`${file}: could not find  ${from}`); else t = t.replace(from, () => (t.includes('\r\n') ? to.replaceAll('\n', '\r\n') : to)); }
  out[file] = t;
}
if (bad.length) { console.error('Settings were not added, no code was changed for them.\n' + bad.join('\n')); process.exit(1); }
fs.mkdirSync('settings-backup', { recursive: true });
for (const [file, t] of Object.entries(out)) { fs.copyFileSync(file, 'settings-backup/' + file.slice(4)); fs.writeFileSync(file, t); }
console.log('Added the Buttons settings.');
