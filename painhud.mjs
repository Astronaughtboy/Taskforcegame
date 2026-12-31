// Run once from the game folder, after pain.mjs: node painhud.mjs
// Moves the pain meter into the health panel, beside water, food and warmth.
// Edits your own files in place; originals go to painhud-backup/.
import fs from 'node:fs';
const read = (f) => fs.readFileSync(f, 'utf8');
let game = read('src/game.js'), ui = read('src/ui.js');
if (ui.includes('id="pain"')) { console.log('Already installed.'); process.exit(0); }
const stop = (m) => { console.error('Nothing was changed.\n' + m); process.exit(1); };
if (!game.includes('this.painBar')) stop('Run node pain.mjs first.');

// the health panel: a fourth item at the end of the water / food / warmth row
const row = "${icon(k)}<b></b></span>`).join('')}";
if (ui.split(row).length !== 2) stop('src/ui.js: could not find the water, food and warmth row');
ui = ui.replace(row, () => row + '<div id="pain" style="flex:1;display:flex;align-items:center;gap:.4rem;font-size:.8rem">PAIN<div style="flex:1;height:.35rem;background:rgba(255,255,255,.14)"><em style="display:block;height:100%;width:0"></em></div></div>');

// swap the floating bar for the one in the panel; the blur stays as it was
const block = /if \(!this\.painBar\) \{[\s\S]*?i\.style\.background = p >= 75 \? '#ff7a63' : '#e9c56b'; \}/;
if (!block.test(game)) stop('src/game.js: could not find the pain bar code');
game = game.replace(block, () => "const i = (this.painBar ||= document.querySelector('#pain em')); if (i) { i.style.width = p + '%'; i.style.background = p >= 75 ? '#ff7a63' : '#e9c56b'; } }");
game = game.replace('const show = on && !this.paused && !this.ui.scr, p =', 'const p =');

fs.mkdirSync('painhud-backup', { recursive: true });
for (const [name, t] of [['game.js', game], ['ui.js', ui]]) { fs.copyFileSync('src/' + name, 'painhud-backup/' + name); fs.writeFileSync('src/' + name, t); }
console.log('Pain meter moved into the health panel.');
