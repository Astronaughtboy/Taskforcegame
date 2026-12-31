// Run once from the game folder: node pain.mjs
// Adds a pain meter: getting hurt fills it, high pain shakes your aim, you grunt, and your sight blurs. Morphine brings it down.
// Edits your own files in place; originals go to pain-backup/.
import fs from 'node:fs';
const files = ['src/player.js', 'src/game.js', 'src/medic.js', 'src/synth.js'];
const out = Object.fromEntries(files.map((f) => [f, fs.readFileSync(f, 'utf8')])), bad = [];
if (out['src/player.js'].includes('addPain(')) { console.log('Already installed.'); process.exit(0); }
function edit(file, from, to) {
  if (out[file].split(from).length !== 2) bad.push(`${file}: could not find  ${from}`);
  else out[file] = out[file].replace(from, () => to);
}
const P = 'src/player.js', G = 'src/game.js', M = 'src/medic.js', S = 'src/synth.js';

edit(P, 'equip(primary, side) { ', 'equip(primary, side) { this.pain = 0; this.gruntT = 0; ');
edit(P, 'this.looking = false; if (free) this.look();', 'this.ache(dt); this.looking = false; if (free) this.look();');
edit(P, 'this.aimQ.copy(c.quaternion);',
  '{ const p = a.alive ? clamp(((this.pain || 0) - 75) / 25, 0, 1) * 0.008 : 0; if (p) { c.rotation.x += (Math.sin(t * 9.1) + Math.sin(t * 14.3) * 0.5) * p; c.rotation.y += (Math.sin(t * 7.7 + 2) + Math.sin(t * 12.9) * 0.5) * p; } } this.aimQ.copy(c.quaternion);');
edit(P, '  /** How far the ring on this scope is turned',
`  /** Pain from one hit, out of 100. A hit from somebody hurts more than the same damage from cold or thirst. */
  addPain(dmg, by) { this.pain = Math.min(100, (this.pain || 0) + (dmg * 1.2 + (by ? 6 : 0)) * (this.a?.morphT > 0 ? 0.3 : 1)); }
  /** Pain over time: wounds and broken bones keep it up, rest and morphine bring it down. */
  ache(dt) {
    const a = this.a; let p = this.pain || 0;
    if (a.morphT > 0) p = Math.max(0, p - 25 * dt);
    else {
      p = a.bleed > 0 ? p + Math.min(a.bleed, 4) * 1.5 * dt : Math.max(0, p - 2 * dt);
      p = Math.min(100, Math.max(p, a.armBrk || a.legBrk ? 60 : a.armHurt > 0 || a.legHurt > 0 ? 30 : 0));
    }
    this.pain = a.pain = p;
    if (p >= 75 && (this.gruntT = (this.gruntT || 0) - dt) <= 0) { this.g.audio.ui2('grunt', 0.5 + (p - 75) / 50); this.gruntT = 4.5 - (p - 75) / 12 + Math.random() * 1.5; }
  }
  /** How far the ring on this scope is turned`);

edit(G, 'onHurt(by, dmg) { ', 'onHurt(by, dmg) { this.player.addPain(dmg, by); ');
edit(G, 't.lastHurt = n;', 't.lastHurt = n; t.sore = true;');
edit(G, 'L.cold = on ? P.needs.cold : 0;',
`L.cold = on ? P.needs.cold : 0;
      { const show = on && !this.paused && !this.ui.scr, p = on ? P.pain || 0 : 0, blur = !this.paused && p > 90 ? ((p - 90) / 10) * 3 : 0;
        const view = (this.view3d ||= document.getElementById('c')), f = blur > 0.05 ? \`blur(\${blur.toFixed(1)}px)\` : ''; if (view.style.filter !== f) view.style.filter = f;
        if (!this.painBar) { const d = (this.painBar = document.createElement('div')); d.style.cssText = 'position:fixed;left:50%;bottom:9%;width:12rem;margin-left:-6rem;pointer-events:none;text-align:center;font-size:.8rem;color:#f3f1ea;text-shadow:0 0 3px #000';
          d.innerHTML = 'PAIN<div style="height:.35rem;background:rgba(0,0,0,.5)"><i style="display:block;height:100%"></i></div>'; document.body.append(d); }
        this.painBar.hidden = !show || p < 1; const i = this.painBar.querySelector('i'); i.style.width = p + '%'; i.style.background = p >= 75 ? '#ff7a63' : '#e9c56b'; }`);

edit(M, "a.armHurt > 0 || a.legHurt > 0 ? null : 'No pain to dull';", "a.armHurt > 0 || a.legHurt > 0 || a.pain > 10 || a.sore ? null : 'No pain to dull';");
edit(M, "else if (k === 'morph') { ", "else if (k === 'morph') { a.sore = false; ");
edit(M, 'a.armBrk = a.legBrk = false; };', 'a.armBrk = a.legBrk = a.sore = false; a.pain = 0; };');

edit(S, "set('hurt', ", "set('grunt', norm(add(add(tone(0.32, 150, 95, (t) => Math.min(1, t * 40) * Math.exp(-t * 9)), tone(0.32, 300, 190, (t) => Math.min(1, t * 40) * Math.exp(-t * 12)), 0.6), lp(noise(0.32, r, (t) => Math.min(1, t * 40) * Math.exp(-t * 10)), 900, 400), 0.8), 0.7)); set('hurt', ");

if (bad.length) { console.error('Nothing was changed.\n' + bad.join('\n')); process.exit(1); }
fs.mkdirSync('pain-backup', { recursive: true });
for (const [file, t] of Object.entries(out)) {
  const crlf = fs.readFileSync(file, 'utf8').includes('\r\n');
  fs.copyFileSync(file, 'pain-backup/' + file.slice(4)); fs.writeFileSync(file, crlf ? t.replace(/\r?\n/g, '\r\n') : t);
}
console.log('Pain meter added. Originals are in pain-backup/.');
