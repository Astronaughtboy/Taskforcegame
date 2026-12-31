// Run once from the game folder: node aim.mjs
// Right mouse: click for the hip stance, hold to aim. Left mouse still fires.
// Also works if you already ran the earlier aim.mjs, and puts firing back on left mouse.
// Edits your own files in place; originals go to aim-backup/.
import fs from 'node:fs';
let p = fs.readFileSync('src/player.js', 'utf8');
if (p.includes('aimButton(')) {
  const swapped = 'const b = [2, 1, 0][e.button] ?? e.button; this.mb[b] = true; this.mbHit[b] = true;';
  if (!p.includes(swapped)) { console.log('Already installed.'); process.exit(0); }
  p = p.replace(swapped, 'this.mb[e.button] = true; this.mbHit[e.button] = true;').replace('this.mb[[2, 1, 0][e.button] ?? e.button] = false;', 'this.mb[e.button] = false;').replace('if (this.a.sprint) this.ready = false;', 'if (this.a.sprint || this.wep.melee) this.ready = false;');
  const u = fs.readFileSync('src/ui.js', 'utf8').replace("['Fire', '<kbd>Right mouse</kbd>']", "['Fire', '<kbd>Left mouse</kbd>']").replace("'<kbd>Left mouse</kbd>'], ['Move'", "'<kbd>Right mouse</kbd>'], ['Move'").replace('Hold left mouse to look closer', 'Hold right mouse to look closer').replace('Aim (hold left mouse)', 'Aim (right mouse)');
  fs.writeFileSync('src/player.js', p); fs.writeFileSync('src/ui.js', u);
  console.log('Firing is back on left mouse, aiming is on right mouse.'); process.exit(0);
}
const settings = p.includes('held(name, mode, down');
const EDITS = {
  'src/player.js': [
    [settings ? "free && this.held('aim', this.s.aimMode, i.mb[2] || i.mbHit[2]) && !w.noads" : 'free && i.mb[2] && !w.noads',
      settings ? "this.held('aim', this.s.aimMode, this.aimButton(dt, free)) && free && !w.noads" : 'this.aimButton(dt, free) && !w.noads'],
    ['this.then = null; this.thenT = 0;', 'this.then = null; this.ready = false; this.aimT = 0; this.hipK = 0; this.thenT = 0;'],
    ['(this.ads > 0.4 ? 0.62 : 1)', '(this.ads > 0.4 ? 0.62 : this.ready ? 0.8 : 1)'],
    ['lerp(w.hip * mvk, ', 'lerp(w.hip * mvk * (1 - 0.3 * (this.hipK || 0)), '],
    ['this.fovK = damp(', 'this.hipK = damp(this.hipK || 0, this.ready && !a.sprint ? 1 : 0, 14, dt); this.fovK = damp('],
    ['zoom = lerp(1, this.zm', 'zoom = lerp(1 + 0.15 * this.hipK, this.zm'],
    ['hip[k] += m.hip[k];', 'hip[k] += m.hip[k]; hip[0] *= 1 - 0.35 * this.hipK; hip[1] += 0.018 * this.hipK; hip[2] += 0.04 * this.hipK;'],
    ['  /** How far the ring on this scope is turned', "  /** A quick click turns the hip stance on or off. True while the button is held long enough to aim. */\n  aimButton(dt, free) {\n    const down = free && (this.i.mb[2] || this.i.mbHit[2]);\n    if (down) this.aimT = (this.aimT || 0) + dt;\n    else { if (free && this.aimT > 0 && this.aimT <= 0.2) this.ready = !this.ready; this.aimT = 0; }\n    if (this.a.sprint || this.wep.melee) this.ready = false;\n    return down && this.aimT > 0.2;\n  }\n  /** How far the ring on this scope is turned"],
  ],
  'src/ui.js': [
    ["['Look, fire, aim', '<kbd>Mouse</kbd>']", "['Look', '<kbd>Mouse</kbd>'], ['Fire', '<kbd>Left mouse</kbd>'], ['Hip stance (click), aim (hold)', '<kbd>Right mouse</kbd>']"],
    ['w.hip * mv * [1, 0.8, 0.62][m.stance]', 'w.hip * (1 - 0.3 * (P.hipK || 0)) * mv * [1, 0.8, 0.62][m.stance]'],
  ],
};
const out = {}, bad = [];
for (const [file, list] of Object.entries(EDITS)) {
  let t = fs.readFileSync(file, 'utf8');
  const crlf = t.includes('\r\n');
  for (const [from, to] of list) { if (t.split(from).length !== 2) bad.push(`${file}: could not find  ${from}`); else t = t.replace(from, () => (crlf ? to.replaceAll('\n', '\r\n') : to)); }
  out[file] = t;
}
if (bad.length) { console.error('Nothing was changed.\n' + bad.join('\n')); process.exit(1); }
fs.mkdirSync('aim-backup', { recursive: true });
for (const [file, t] of Object.entries(out)) { fs.copyFileSync(file, 'aim-backup/' + file.slice(4)); fs.writeFileSync(file, t); }
console.log('Aiming changed. Originals are in aim-backup/.');
