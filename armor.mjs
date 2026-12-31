// Run once from the game folder: node armor.mjs
// A chest plate stops every bullet except armour piercing. Hollow point hits flesh harder.
// Edits your own files in place; originals go to armor-backup/.
import fs from 'node:fs';
const files = ['src/game.js', 'src/ballistics.js', 'src/kit.js'];
const out = Object.fromEntries(files.map((f) => [f, fs.readFileSync(f, 'utf8')])), bad = [];
if (out['src/game.js'].includes('let stopped = false')) { console.log('Already installed.'); process.exit(0); }
function edit(file, from, to) {
  if (out[file].split(from).length !== 2) bad.push(`${file}: could not find  ${from}`);
  else out[file] = out[file].replace(from, () => to);
}
edit('src/game.js', 'if (t.armor > 0 && zone === 1) { const s = Math.min(t.armor, dmg * 0.55); t.armor -= s; dmg -= s; }',
  "let stopped = false; if (t.armor > 0 && zone === 1) { const base = gun ? wpn(w) : null, shot = base && by?.sh?.id === base.id ? by.sh : base;\n" +
  "      if (base && !base.melee && w < 100) { // a bullet from a hand-held gun: only armour piercing gets through the plate\n" +
  "        if (shot.pen > 1) t.armor = Math.max(0, t.armor - dmg * 0.25); else { t.armor = Math.max(0, t.armor - dmg * 0.5); dmg = 0; stopped = true; } }\n" +
  "      else { const s = Math.min(t.armor, dmg * 0.55); t.armor -= s; dmg -= s; } } // knives, blasts and vehicle guns as before\n   ");
edit('src/game.js', 'if (t.human) this.tellHp(t, by, dmg);', 'if (t.human) this.tellHp(t, by, stopped ? 1 : dmg);');
edit('src/ballistics.js', '(a.armor > 0 && zone === 1 && w.pen ? (w.pen > 1 ? 1.25 : w.pen < 0.6 ? 0.76 : 1) : 1)', '1');
edit('src/kit.js', "n: 'Goes through walls and metal, small wound', f: (w) => { w.dmg *= 0.93;", "n: 'Goes through plates and walls, small wound', f: (w) => { w.dmg *= 0.85;");
edit('src/kit.js', "n: 'Bigger wound, stopped by thin cover', f: (w) => { w.dmg *= 1.13;", "n: 'Big wound, stopped by plates and cover', f: (w) => { w.dmg *= 1.3;");
if (!/import\s*\{[^}]*\bwpn\b[^}]*\}\s*from/.test(out['src/game.js'])) bad.push('src/game.js: wpn is not imported');
if (bad.length) { console.error('Nothing was changed.\n' + bad.join('\n')); process.exit(1); }
const crlf = (t) => t.replace(/\r?\n/g, '\r\n');
fs.mkdirSync('armor-backup', { recursive: true });
for (const [file, t] of Object.entries(out)) { const was = fs.readFileSync(file, 'utf8'); fs.copyFileSync(file, 'armor-backup/' + file.slice(4)); fs.writeFileSync(file, was.includes('\r\n') ? crlf(t) : t); }
console.log('Armour changed. Originals are in armor-backup/.');
