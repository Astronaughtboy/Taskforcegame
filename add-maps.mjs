// Run once from the game folder: node add-maps.mjs
// Makes small edits to your own files, so anything newer in them stays. Originals are copied to maps-backup/.
import fs from 'node:fs';
const ids = "'boxyard', 'dustline', 'maple'";
const EDITS = {
  'src/ui.js': [
    ["new Set(['arena', 'terminal'", `new Set([${ids}, 'arena', 'terminal'`],
    ["k === 'arena' || k === 'terminal' ? 'vale' : k", "m.foot || k === 'arena' || k === 'terminal' ? 'vale' : k"],
  ],
  'src/game.js': [
    ["!['arena', 'terminal'", `![${ids}, 'arena', 'terminal'`],
    ["p.k === 'base' ? 14 : p.k === 'drop' ? 24 : 20", "MAP.cur.spread ?? (p.k === 'base' ? 14 : p.k === 'drop' ? 24 : 20)"],
  ],
  'src/match.js': [
    ["(a.team === 0 ? 34 : -34)", "(a.team === 0 ? 1 : -1) * (MAP.cur.push ?? 34)"],
    ["(team === 0 ? -64 : 64)", "(team === 0 ? -1 : 1) * (MAP.cur.spawn ?? 64)"],
    ["z: z - 24 }", "z: z - (MAP.cur.flank ?? 24) }"],
    ["z: z + 24 }", "z: z + (MAP.cur.flank ?? 24) }"],
  ],
  'src/bots.js': [
    ["this.main.fill(0); if (at >= 0)", "if (ZONE.cur.inside) { const [x, z] = ZONE.cur.inside, c = this.idx(z) * G + this.idx(x); if (!this.block[c]) at = c; } this.main.fill(0); if (at >= 0)"],
  ],
  'src/world.js': [["|| T.path(x, z) > 0.12) return; T.normal(x, z, n);", "|| T.path(x, z) > 0.12 || this.nearSite(x, z, 1)?.clean) return; T.normal(x, z, n);"]],
  'src/vehicles.js': [["of PARK)", "of (MAP.cur.foot ? [] : PARK))"]],
};
const ADD = { 'src/main.js': "import './newmaps.js';", 'src/bots.js': "import { MAP as ZONE } from './maps.js';" };
if (!fs.existsSync('src/newmaps.js')) { console.error('src/newmaps.js is missing. Unzip the whole pack into the game folder first.'); process.exit(1); }
if (fs.readFileSync('src/main.js', 'utf8').includes(ADD['src/main.js'])) { console.log('The maps are already installed.'); process.exit(0); }
const out = {}, bad = [];
for (const file of new Set([...Object.keys(EDITS), ...Object.keys(ADD)])) {
  let t = fs.readFileSync(file, 'utf8');
  for (const [from, to] of EDITS[file] || []) { if (t.split(from).length !== 2) bad.push(`${file}: could not find  ${from}`); else t = t.replace(from, () => to); }
  if (ADD[file]) t = ADD[file] + (t.includes('\r\n') ? '\r\n' : '\n') + t;
  out[file] = t;
}
if (bad.length) { console.error('Nothing was changed.\n' + bad.join('\n')); process.exit(1); }
fs.mkdirSync('maps-backup', { recursive: true });
for (const [file, t] of Object.entries(out)) { fs.copyFileSync(file, 'maps-backup/' + file.slice(4)); fs.writeFileSync(file, t); }
console.log('Added Boxyard, Dustline and Maple Court. Originals are in maps-backup/.');
