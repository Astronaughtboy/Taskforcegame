// Run once from the game folder: node aim2.mjs
// Right mouse: click to raise the gun to the hip (click again to lower), hold to aim.
// Edits your own files in place; originals go to aim-backup/.
import fs from 'node:fs';
const player = fs.readFileSync('src/player.js', 'utf8'), ui = fs.readFileSync('src/ui.js', 'utf8');
if (player.includes('R.keep')) { console.log('Already installed.'); process.exit(0); }
const out = { 'src/player.js': player, 'src/ui.js': ui }, bad = [];
function edit(file, from, to) {
  if (out[file].split(from).length !== 2) bad.push(`${file}: could not find  ${from}`);
  else out[file] = out[file].replace(from, () => to);
}
const P = 'src/player.js', U = 'src/ui.js';
edit(P, 'R.aim = R.tap = R.up = false;', 'R.keep = R.tap = R.up = false;');
edit(P, 'R.tap = !R.aim; R.aim = false;', 'R.tap = true;');
edit(P, 'if (R.tap && R.t < CLICK) R.aim = true;', 'if (R.tap && R.t < CLICK) R.keep = !R.keep;');
edit(P, 'if (!can || run) R.aim = false;', 'if (!can || run) R.keep = false;');
edit(P, 'R.up = can && (R.aim || R.press); return R.aim;', 'R.up = can && (R.keep || R.press); return can && R.press && R.t >= CLICK;');
edit(P, 'The right mouse button with a carried gun. Held, it raises the gun; clicked, it brings the sights up until the next click.', 'The right mouse button with a carried gun. Clicked, it raises the gun until the next click; held, it brings the sights up.');
edit(P, 'Hold right mouse to raise your gun. Click it to aim', 'Click right mouse to raise your gun. Hold it to aim');
edit(U, "v === 'ready' ? 'Raise first'", "v === 'ready' ? 'Click hip, hold aim'");
edit(U, 'Raise first: hold to raise your gun, click to aim.', 'Click hip, hold aim: click to raise your gun, hold to aim.');
edit(U, 'Hold the right mouse button to raise it and fire from the hip. Click it to look through the sights, and click again or sprint to come back down.', 'Click the right mouse button to raise it and fire from the hip, and click again or sprint to lower it. Hold the button to look through the sights.');
edit(U, "['Raise gun, hold', '<kbd>Right mouse</kbd>'], ['Aim, click', '<kbd>Right mouse</kbd>']", "['Raise gun, click', '<kbd>Right mouse</kbd>'], ['Aim, hold', '<kbd>Right mouse</kbd>']");
edit(U, 'Hold right mouse to raise your gun. Click it to aim', 'Click right mouse to raise your gun. Hold it to aim');
if (bad.length) { console.error('Nothing was changed.\n' + bad.join('\n')); process.exit(1); }
fs.mkdirSync('aim-backup', { recursive: true });
for (const [file, t] of Object.entries(out)) { fs.copyFileSync(file, 'aim-backup/' + file.slice(4)); fs.writeFileSync(file, t); }
console.log('Aiming changed. Originals are in aim-backup/.');
