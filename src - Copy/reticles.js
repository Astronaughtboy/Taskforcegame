// Scope reticles, drawn as vectors on a 100 by 100 field centred on the point of aim. Also used for the previews.
export const RETICLES = [['', 'Optic default'], ['cross', 'Fine cross'], ['duplex', 'Duplex'], ['mildot', 'Mil-dot'], ['tree', 'Drop ladder'], ['chevron', 'Chevron'], ['chevrons', 'Range chevrons'], ['horseshoe', 'Horseshoe'], ['circle', 'Circle'], ['circledot', 'Circle dot'], ['post', 'Post']];
export const COLORS = [['Red', '#ff4136'], ['Green', '#35e060'], ['Amber', '#ffad1f'], ['Black', '#0b0c0b']];
// What each optic's own etching is closest to.
const ETCHED = { '': 'cross', sniper: 'mildot', 'mil-dot': 'mildot', duplex: 'duplex', acog: 'chevron', p3: 'chevron', horseshoe: 'horseshoe', prism: 'horseshoe', german4: 'post', pu: 'post', ladder: 'tree', bravo: 'tree', hamr: 'tree', ff: 'tree', mk4: 'tree', march: 'tree', atacr: 'tree', ta11: 'circledot', hhs: 'circledot', burris: 'circle', pso: 'chevrons', valday: 'mildot' };

/** small: for the glass of a scope still seen on the gun, where fine lines need more weight and the long ones run past the edge. */
export function reticleSvg(choice, etched, colour = 0, small = false) {
  const id = RETICLES[choice]?.[0] || ETCHED[etched] || 'cross', c = COLORS[colour]?.[1] || COLORS[0][1], K = '#0b0c0b';
  const out = (v) => (small && Math.abs(v) === 50 ? v * 1.5 : v), wt = (w) => (small ? +(w * 1.15 + 0.2).toFixed(2) : w);
  const L = (x1, y1, x2, y2, w = 0.25, s = K) => `<path d="M${out(x1)} ${out(y1)}L${out(x2)} ${out(y2)}" stroke="${s}" stroke-width="${wt(w)}" fill="none"/>`;
  const D = (x, y, r, f = K) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/>`;
  const cross = (gap = 0) => L(-50, 0, -gap, 0) + L(gap, 0, 50, 0) + L(0, -50, 0, -gap) + L(0, gap, 0, 50);
  const posts = (from, w) => L(-50, 0, -from, 0, w) + L(from, 0, 50, 0, w) + L(0, from, 0, 50, w);
  const marks = (col) => [1, 2, 3, 4, 5].map((n) => L(-1.5 - n * 0.9, n * 5, 1.5 + n * 0.9, n * 5, 0.35, col)).join('');
  const art = {
    cross: () => cross() + D(0, 0, 0.55, c),
    duplex: () => cross() + posts(14, 1.5) + L(0, -50, 0, -14, 1.5),
    mildot: () => cross() + [-4, -3, -2, -1, 1, 2, 3, 4].map((n) => D(n * 5, 0, 0.8) + D(0, n * 5, 0.8)).join(''),
    tree: () => cross(2.5) + L(0, 0, 0, 28, 0.35, c) + marks(c) + [-3, -2, -1, 1, 2, 3].map((n) => L(n * 6, -1.3, n * 6, 1.3)).join('') + D(0, 0, 0.7, c),
    chevron: () => `<path d="M-4.5 5.5L0 0L4.5 5.5" stroke="${c}" stroke-width="1.3" fill="none"/>` + L(0, 8, 0, 30) + marks(K).replace(/M-/g, 'M-') + posts(22, 0.9),
    chevrons: () => [0, 7, 13, 18].map((y, i) => `<path d="M${-3 + i * 0.4} ${y + 4 - i * 0.5}L0 ${y}L${3 - i * 0.4} ${y + 4 - i * 0.5}" stroke="${i ? K : c}" stroke-width=".8" fill="none"/>`).join('') + [-4, -3, -2, 2, 3, 4].map((n) => L(n * 5, -2, n * 5, 2)).join('') + L(-24, 0, -8, 0) + L(8, 0, 24, 0),
    horseshoe: () => `<path d="M-5 8.66A10 10 0 1 1 5 8.66" stroke="${c}" stroke-width="1.6" fill="none"/>` + D(0, 0, 1, c) + L(-18, 0, -11, 0, 0.5, c) + L(11, 0, 18, 0, 0.5, c) + L(0, 11, 0, 30) + marks(K),
    circle: () => `<circle r="6" stroke="${c}" stroke-width="1.3" fill="none"/>`,
    circledot: () => `<circle r="9" stroke="${c}" stroke-width=".8" fill="none"/>` + D(0, 0, 1.1, c) + [0, 90, 180, 270].map((a) => `<g transform="rotate(${a})">${L(9, 0, 14, 0, 0.8, c)}</g>`).join(''),
    post: () => posts(10, 1.8).replace(L(0, 10, 0, 50, 1.8), '') + `<path d="M-1.3 ${out(50)}L-1.3 3L0 0L1.3 3L1.3 ${out(50)}Z" fill="${K}"/>`,
  };
  return `<svg viewBox="-50 -50 100 100" aria-hidden="true">${art[id]()}</svg>`;
}
