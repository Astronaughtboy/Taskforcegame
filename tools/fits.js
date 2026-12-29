// Real sights and other fittings, in the words of guns.js. Origin: the rail for sights (y 0 its top), the bore at the muzzle for a suppressor,
// the underside of the fore-end for a grip, the side of it for a light. Heights of the glass follow OPTIC_H and the lengths MUZZLE_L in src/parts.js.
// The files' own glass is left out: the game draws clear lenses and the lit mark itself.
const all = () => 'body', but = (...k) => (p) => (k.includes(p.k) || k.includes(p.mat) ? null : 'body');
export const FITS = {
  f_acog: { file: 'at_acog/at_acog.glb', turn: [0, -90, 0], scale: 1, at: [0, 0.010, 0], part: all, kind: (p) => (p.k === 2 || p.k === 3 ? 'lens' : p.k === 7 || p.k === 9 ? 'fibre' : '') },
  f_dot: { file: 'at_dot/at_dot.glb', turn: [0, 0, 0], scale: 0.00066, at: [0, -0.0066, 0], part: but(17, 18) },
  f_holo: { file: 'at_holo/at_holo.glb', turn: [0, 180, 0], scale: 0.001, at: [0, -0.0135, 0], part: but(18, 19) },
  f_lpvo: { file: 'at_lpvo/at_lpvo.glb', turn: [0, 0, 0], scale: 0.04, at: [0, 0.016, 0], part: but('Glass') },
  f_scope: { file: 'at_scope/at_scope.glb', turn: [0, 180, 0], scale: 0.00008, at: [0.3145, -0.1985, 0.085], part: all, add: [{ box: [0, 0.0075, 0.015, 0.028, 0.015, 0.1] }, { box: [0, -0.002, 0.015, 0.034, 0.006, 0.09] }] },
  f_pso: { file: 'at_pso/at_pso.glb', turn: [0, -90, 0], scale: 0.027, at: [-0.004, 0.060, 0.06], part: all },
  f_kobra: { file: 'at_kobra/at_kobra.glb', turn: [0, 80, 0], scale: 0.01, at: [0.021, 0.008, 0], part: but(0, 46, 47, 48, 49, 50, 51, 52, 53, 54), paint: (p) => { const c = p.m.color, l = c.r * 0.21 + c.g * 0.72 + c.b * 0.07; return l > 0.25 ? [0.2, 0.2, 0.205, 0.45, 0.6, 0.5, 0.4] : [0.034, 0.035, 0.037, 0.56, 0.3, 0.55, 0.5]; } },
  f_grip: { file: 'at_grip/at_grip.glb', turn: [0, 90, 0], scale: 0.00043, at: [0, 0.09, -0.037], part: all },
  f_can: { file: 'at_can/at_can.glb', turn: [0, 180, 0], scale: 0.00044, at: [0, 0, 0.062], part: all },
  f_light: { file: 'at_light/at_light.glb', turn: [0, 0, -90], scale: 0.0003, at: [-0.014, 0, -0.02], part: all },
};
/** Makers' names and marks, as in guns.js: [side, y low, y high, z low, z high]. */
const CLEAN = {
  f_dot: [[-1, -0.012, 0.0065, -0.026, 0.026]], f_acog: [[1, 0.022, 0.044, -0.018, 0.006], [-1, 0.022, 0.044, -0.018, 0.006]], f_holo: [[-1, 0.024, 0.042, -0.012, 0.03], [-1, 0.0015, 0.0095, -0.04, 0.032]],
  f_lpvo: [[1, 0.026, 0.050, -0.155, -0.125], [2, 0.046, 0.060, -0.115, -0.098], [2, 0.046, 0.060, -0.018, 0.001], [-1, 0.026, 0.047, -0.075, -0.045], [-1, -0.006, 0.007, -0.03, 0.03], [2, -0.006, 0.010, -0.045, -0.034]],
  f_scope: [[-1, 0.033, 0.057, 0.002, 0.028], [2, 0.051, 0.074, -0.152, -0.118]], f_light: [[-1, -0.016, 0.016, -0.03, 0.03]],
};
for (const k in CLEAN) FITS[k].clean = CLEAN[k];
// Glass painted on as bright colour becomes dark coated glass; the light's sand finish becomes black anodising.
const glass = (R, G, B, ro, mt) => { const top = Math.max(R, B); return top > 0.12 && top > G * 1.35 ? [0.02, 0.03, 0.05, 0.12, 0.1] : [R, G, B, ro, mt]; };
FITS.f_scope.do = glass; FITS.f_pso.do = (...a) => { const c = glass(...a), l = c[1]; return l > 0.12 ? [0.12 + (l - 0.12) * 0.18, 0.12 + (l - 0.12) * 0.18, 0.125 + (l - 0.12) * 0.18, Math.max(c[3], 0.42), c[4]] : c; };
FITS.f_acog.do = (R, G, B, ro, mt, kind) => (kind === 'lens' ? [0.02, 0.03, 0.05, 0.12, 0.1] : kind === 'fibre' ? [0.3, 0.022, 0.016, 0.3, 0] : [R, G, B, ro, mt]); FITS.f_light.do = (R, G, B, ro, mt) => { const l = R * 0.21 + G * 0.72 + B * 0.07; return [l * 0.085 + 0.006, l * 0.087 + 0.006, l * 0.09 + 0.006, Math.max(ro, 0.5), Math.min(mt, 0.35)]; };
/** Triangles each keeps. */
export const KEEP = { f_acog: 5200, f_dot: 3200, f_holo: 3800, f_lpvo: 6000, f_scope: 5200, f_pso: 5600, f_kobra: 4600, f_grip: 2200, f_can: 3200, f_light: 4000 };