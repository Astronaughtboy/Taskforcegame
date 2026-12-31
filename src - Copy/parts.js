// The parts that bolt onto a gun. The first few live with the guns in weapons.js; the rest are here, and this is the one place the game asks.
import * as THREE from 'three';
import { Parts, M, OPTIC_H as H0, MUZZLE_L as L0, MINI_H, RED, attModel as old } from './weapons.js';

const STEEL = [0.075, 0.078, 0.082], POLY = [0.045, 0.047, 0.05], LIGHT = [0.32, 0.33, 0.34], BL = [0.05, 0.052, 0.055], VOID = [0.012, 0.012, 0.013], RUB = [0.026, 0.027, 0.029], FRONT = [0.05, 0.09, 0.14], BACK = [0.02, 0.035, 0.05], AMBER = [0.2, 0.09, 0.04], GREEN = [0.02, 0.5, 0.05], X = Math.PI / 2;
/** Height of each optic's line of sight over the rail, and how much each muzzle part adds. */
export const OPTIC_H = [...H0, 0.036, 0.0363, 0.037, 0.0305, 0.035, 0.052, 0.043, 0.037], MUZZLE_L = [0, 0.144, ...L0.slice(2), 0.098, 0.044, 0.032, 0.056];
/** A second sight leans out at 45 degrees, this far from the middle of the rail. */
export const CANT = 0.7854, CANT_H = 0.047;
/** Slots that show as parts of their own. The others change the gun itself, or cannot be seen. */
export const SHOWN = [0, 1, 2, 3, 4, 9];
/** The holographic sight with its magnifier swung aside. Not an optic anyone picks, so its number is clear of them all. */
export const ASIDE = 40;
/** Optics without a model of their own borrow the closest one. */
const LIKE = { 12: 8, 13: 8, 14: 3, 15: 4, 16: 4, 17: 9, 18: 8, 19: 8, 20: 9, 21: 7, 22: 4, 23: 8, 24: 4, 25: 9, 26: 4, 27: 2 };
export const shapeOf = (n) => (n === ASIDE ? 12 : LIKE[n] ?? n);
export const hasPart = (slot, n) => n > 0 && (slot < 3 || (slot === 3 && (n === 2 || n >= 4)) || slot === 4 || slot === 9);

const rail = (p, w, l, z = 0) => { p.box(w, 0.008, l, 0, 0.004, z, BL, 0, { b: 0.002 }); p.cyl(0.0052, 0.011, w / 2 + 0.003, 0.0055, z, LIGHT, 0, { ry: X, n: 8 }); };
const holo = (p, z) => { p.box(0.033, 0.018, 0.084, 0, 0.009, z + 0.006, BL, 1, { b: 0.004 }); for (const s of [-1, 1]) { p.box(0.0036, 0.046, 0.034, s * 0.0205, 0.038, z - 0.014, BL, 0, { b: 0.0015 }); p.box(0.0014, 0.004, 0.03, s * 0.0171, 0.01, z + 0.02, VOID, 1, { b: 0.0004 }); } p.box(0.0446, 0.0036, 0.034, 0, 0.0612, z - 0.014, BL, 0, { b: 0.0015 }); p.box(0.03, 0.006, 0.01, 0, 0.02, z + 0.036, LIGHT, 0, { b: 0.002 }); const r = new THREE.TorusGeometry(0.0056, 0.00034, 5, 28); r.translate(0, 0.037, z - 0.024); p.put(r, RED, M.GLOW); p.ball(0.0007, 0, 0.037, z - 0.024, RED, M.GLOW, { n: 8, k: 6 }); };
/** The 3x glass behind the holographic sight: x, y its middle. */
const magnifier = (p, x, y, z) => { p.cyl(0.0165, 0.062, x, y, z, BL, 1, { n: 20 }); p.cyl(0.0182, 0.012, x, y, z - 0.03, BL, 0, { n: 20 }); p.cyl(0.0182, 0.016, x, y, z + 0.028, RUB, 1, { n: 20 }); for (let i = 0; i < 4; i++) p.cyl(0.0172, 0.0022, x, y, z - 0.012 + i * 0.006, VOID, 1, { n: 20 }); p.cyl(0.0148, 0.002, x, y, z - 0.0365, FRONT, M.LENS, { n: 18 }); p.cyl(0.0138, 0.002, x, y, z + 0.0365, BACK, M.LENS, { n: 18 }); };
const leg = (p, s, z, l) => { p.cyl(0.0046, l, s * 0.012, -0.012, z - l / 2, STEEL, 0, { n: 9 }); p.cyl(0.006, l * 0.4, s * 0.012, -0.012, z - l * 0.22, POLY, 0, { n: 9 }); p.box(0.011, 0.011, 0.02, s * 0.012, -0.012, z - l - 0.008, RUB, 1, { b: 0.004 }); };

function make(p, slot, n) {
  if (slot === 0) {
    const h = OPTIC_H[n];
    if (n === 5) { // Micro dot on a riser.
      rail(p, 0.028, 0.036); p.box(0.013, 0.02, 0.028, 0, 0.0165, 0, BL, 0, { b: 0.003 }); p.tube(0.0148, 0.0118, 0.036, 0, h, 0, BL, 0, 22); p.tube(0.0158, 0.012, 0.005, 0, h, -0.0165, BL, 0, 22); p.tube(0.0158, 0.012, 0.005, 0, h, 0.0165, BL, 0, 22); p.tube(0.012, 0.0112, 0.0014, 0, h, -0.017, AMBER, M.LENS, 22); p.cyl(0.0088, 0.0085, 0.0172, h - 0.001, 0.001, BL, 0, { ry: X, n: 18 }); p.cyl(0.0066, 0.0022, 0.0222, h - 0.001, 0.001, LIGHT, 0, { ry: X, n: 14 }); p.cyl(0.0056, 0.0055, 0, h + 0.0165, 0.001, BL, 0, { rx: X, n: 14 }); p.ball(0.001, 0, h, -0.016, RED, M.GLOW, { n: 8, k: 6 });
    } else if (n === 6) { // Open reflex: a base and one framed lens.
      rail(p, 0.028, 0.05); p.box(0.026, 0.0085, 0.046, 0, 0.0118, 0, BL, 0, { b: 0.0028 }); for (const s of [-1, 1]) { p.box(0.0028, 0.0275, 0.0085, s * 0.0132, 0.0285, -0.017, BL, 0, { b: 0.0011 }); p.box(0.0024, 0.008, 0.02, s * 0.0128, 0.0175, -0.006, BL, 0, { b: 0.001, rx: 0.35 }); } p.box(0.0292, 0.0028, 0.0085, 0, 0.0425, -0.017, BL, 0, { b: 0.0011 }); p.box(0.0236, 0.0012, 0.0014, 0, 0.0408, -0.0195, AMBER, M.LENS, { b: 0.0003 }); p.cyl(0.0028, 0.002, 0.005, 0.0165, 0.012, LIGHT, 0, { rx: X, n: 8 }); p.cyl(0.0032, 0.0022, -0.0135, 0.0125, 0.012, LIGHT, 0, { ry: X, n: 8 }); p.ball(0.0011, 0, h, -0.017, RED, M.GLOW, { n: 8, k: 6 });
    } else if (n === 11) { // Side-mounted dot: a clamp on the left of the receiver, a housing over it and a small ring to look through.
      p.box(0.0075, 0.05, 0.085, -0.0225, -0.036, 0.0, STEEL, 0, { b: 0.002 }); p.box(0.006, 0.04, 0.07, -0.0205, 0.004, 0.0, STEEL, 0, { b: 0.002 }); p.box(0.028, 0.018, 0.09, -0.004, h - 0.0185, 0.004, BL, 0, { b: 0.003 }); p.tube(0.0115, 0.0092, 0.01, 0, h, -0.045, BL, 0, 20); p.ball(0.0009, 0, h, -0.045, RED, M.GLOW, { n: 8, k: 6 });
    } else if (n === 7 || n === 12) { // Holographic sight with a magnifier behind it. 12 is the same with the glass swung out of the way.
      holo(p, -0.028); p.box(0.028, 0.008, 0.032, 0, 0.004, 0.056, BL, 0, { b: 0.002 }); p.cyl(0.0038, 0.036, 0.0168, 0.0105, 0.056, STEEL, 0, { n: 10 });
      if (n === 7) { p.box(0.016, 0.018, 0.022, 0.003, 0.0165, 0.056, BL, 0, { b: 0.003 }); magnifier(p, 0, h, 0.058); } else { p.box(0.024, 0.011, 0.022, 0.03, 0.0105, 0.056, BL, 0, { b: 0.003 }); magnifier(p, 0.056, 0.011, 0.058); }
    } else if (n === 8) { // Combat 4x: a cast body with a light bar along the top.
      rail(p, 0.03, 0.062); p.prof([[-0.066, h - 0.021], [-0.068, h + 0.018], [-0.03, h + 0.023], [0.026, h + 0.019], [0.052, h + 0.0165], [0.052, h - 0.0165], [0.03, h - 0.019], [0.026, 0.0065], [-0.026, 0.0065], [-0.034, h - 0.021]], 0.034, BL, 0, { b: 0.0085, k: 4 }); p.cyl(0.0215, 0.02, 0, h, -0.064, BL, 0, { n: 24 }); p.cyl(0.0182, 0.03, 0, h, 0.056, BL, 0, { n: 24 }); p.cyl(0.0192, 0.009, 0, h, 0.069, RUB, 1, { n: 24 }); p.cyl(0.0185, 0.002, 0, h, -0.0742, FRONT, M.LENS, { n: 22 }); p.cyl(0.0152, 0.002, 0, h, 0.0738, BACK, M.LENS, { n: 22 }); p.box(0.0036, 0.0034, 0.062, 0, h + 0.0225, -0.008, [0.42, 0.03, 0.02], M.LENS, { b: 0.0012 }); for (const s of [-1, 1]) p.box(0.004, 0.0065, 0.064, s * 0.0042, h + 0.0208, -0.008, BL, 0, { b: 0.0015 }); p.cyl(0.0075, 0.007, 0.0185, h, -0.006, STEEL, 0, { ry: X, n: 14 }); p.cyl(0.0075, 0.006, 0, h + 0.0235, 0.034, STEEL, 0, { rx: X, n: 14 });
    } else if (n === 9) { // Variable 1-6x in a one-piece mount.
      p.box(0.03, 0.009, 0.094, 0, 0.0045, 0.002, BL, 0, { b: 0.002 }); for (const z of [-0.036, 0.04]) { p.box(0.022, 0.03, 0.018, 0, 0.022, z, BL, 0, { b: 0.003 }); p.cyl(0.021, 0.018, 0, h, z, BL, 0, { n: 24 }); for (const s of [-1, 1]) p.box(0.006, 0.006, 0.016, s * 0.0205, h, z, STEEL, 0, { b: 0.0015 }); } for (const z of [-0.026, 0.03]) p.cyl(0.0052, 0.011, 0.018, 0.0055, z, LIGHT, 0, { ry: X, n: 8 });
      p.cyl(0.0168, 0.178, 0, h, 0.004, BL, 0, { n: 24 }); p.cyl(0.0176, 0.03, 0, h, -0.098, BL, 0, { n: 24 }); p.cyl(0.0182, 0.004, 0, h, -0.111, STEEL, 0, { n: 24 }); p.cyl(0.0168, 0.022, 0, h, 0.086, BL, 0, { r2: 0.0168, n: 24 }); p.cyl(0.0218, 0.05, 0, h, 0.117, BL, 0, { n: 24 }); p.cyl(0.0232, 0.014, 0, h, 0.088, BL, 1, { n: 24 }); for (let i = 0; i < 12; i++) { const a = i * 0.5236; p.box(0.0026, 0.0016, 0.013, Math.cos(a) * 0.0232, h + Math.sin(a) * 0.0232, 0.088, VOID, 1, { rz: a + X, b: 0.0004 }); } p.box(0.0055, 0.02, 0.0085, 0.017, h + 0.022, 0.088, BL, 1, { rz: -0.65, b: 0.002 });
      p.cyl(0.0125, 0.017, 0, h + 0.0235, 0.004, BL, 0, { rx: X, n: 20 }); p.cyl(0.0125, 0.017, 0.0235, h, 0.004, BL, 0, { ry: X, n: 20 }); p.cyl(0.0115, 0.013, -0.0225, h, 0.004, BL, 0, { ry: X, n: 20 }); p.cyl(0.0128, 0.0025, 0, h + 0.021, 0.004, STEEL, 0, { rx: X, n: 20 }); p.cyl(0.0155, 0.002, 0, h, -0.1125, FRONT, M.LENS, { n: 22 }); p.cyl(0.0182, 0.002, 0, h, 0.1418, BACK, M.LENS, { n: 22 });
    } else { // Side-mounted 4x: an arm from the left of the receiver, glass high enough to leave the irons free.
      p.box(0.0075, 0.05, 0.085, -0.0225, -0.036, 0.03, STEEL, 0, { b: 0.002 }); p.box(0.006, 0.034, 0.05, -0.0205, 0.002, 0.02, STEEL, 0, { b: 0.002, rz: -0.12 }); p.box(0.022, 0.0065, 0.056, -0.011, h - 0.0275, 0.016, STEEL, 0, { b: 0.002, rz: 0.5 }); p.box(0.0055, 0.009, 0.034, -0.0275, -0.034, 0.055, LIGHT, 0, { b: 0.002, rx: 0.2 });
      p.box(0.022, 0.016, 0.052, 0, h - 0.0185, 0.012, BL, 0, { b: 0.003 }); p.cyl(0.0145, 0.12, 0, h, 0.012, BL, 0, { n: 22 }); p.cyl(0.0145, 0.03, 0, h, -0.056, BL, 0, { r2: 0.0195, n: 22 }); p.cyl(0.0195, 0.055, 0, h, -0.097, BL, 0, { n: 22 }); p.cyl(0.0185, 0.034, 0, h, 0.087, BL, 0, { n: 22 }); p.tube(0.0205, 0.0165, 0.034, 0, h, 0.118, RUB, 1, 22); for (let i = 0; i < 4; i++) p.cyl(0.0208, 0.0022, 0, h, 0.108 + i * 0.0065, VOID, 1, { n: 22 }); p.cyl(0.0115, 0.02, 0, h + 0.021, 0.014, BL, 0, { rx: X, n: 18 }); p.cyl(0.0115, 0.018, 0.021, h, 0.014, BL, 0, { ry: X, n: 18 }); p.cyl(0.0118, 0.003, 0, h + 0.0255, 0.014, LIGHT, 0, { rx: X, n: 18 }); p.cyl(0.0172, 0.002, 0, h, -0.1242, FRONT, M.LENS, { n: 20 }); p.cyl(0.0158, 0.002, 0, h, 0.112, BACK, M.LENS, { n: 20 }); p.cyl(0.0062, 0.016, -0.017, h - 0.004, 0.046, STEEL, 0, { ry: X, n: 12 });
    }
  } else if (slot === 1) {
    if (n === 4) { p.cyl(0.0202, 0.122, 0, 0, -0.034, BL, 1, { n: 22 }); p.cyl(0.0182, 0.006, 0, 0, -0.0955, STEEL, 0, { n: 22 }); p.cyl(0.0165, 0.012, 0, 0, 0.03, STEEL, 0, { n: 18 }); for (let i = 0; i < 8; i++) { const a = i * 0.7854; p.box(0.0034, 0.0014, 0.078, Math.cos(a) * 0.0201, Math.sin(a) * 0.0201, -0.044, VOID, 1, { rz: a + X, b: 0.0004 }); } p.cyl(0.0057, 0.0012, 0, 0, -0.0988, VOID, 1, { n: 12 }); }
    else if (n === 5) { p.cyl(0.0115, 0.03, 0, 0, 0.002, STEEL, 0, { n: 16 }); p.cyl(0.0125, 0.005, 0, 0, 0.012, STEEL, 0, { n: 6 }); for (let i = 0; i < 3; i++) { const a = i * 2.0944 + X; p.box(0.0088, 0.0048, 0.036, Math.cos(a) * 0.0084, Math.sin(a) * 0.0084, -0.027, STEEL, 0, { rz: a + X, b: 0.0014 }); } p.cyl(0.0052, 0.0012, 0, 0, -0.0135, VOID, 1, { n: 12 }); }
    else if (n === 6) { p.cyl(0.0136, 0.05, 0, 0, -0.007, STEEL, 0, { n: 22 }); for (let i = 0; i < 12; i++) { const a = i * 0.5236; p.box(0.002, 0.0012, 0.014, Math.cos(a) * 0.0136, Math.sin(a) * 0.0136, -0.022, VOID, 0, { rz: a + X, b: 0.0003 }); } p.cyl(0.0142, 0.004, 0, 0, -0.0302, STEEL, 0, { n: 22 }); p.cyl(0.0094, 0.0012, 0, 0, -0.0322, VOID, 1, { n: 16 }); }
    else { p.cyl(0.0138, 0.036, 0, 0, 0.004, STEEL, 0, { n: 20 }); p.box(0.034, 0.0215, 0.03, 0, 0, -0.026, STEEL, 0, { b: 0.0065 }); p.box(0.044, 0.0175, 0.02, 0, 0, -0.0455, STEEL, 0, { b: 0.005 }); p.box(0.034, 0.0078, 0.0016, 0, 0, -0.0556, VOID, 1, { b: 0.0006 }); for (const s of [-1, 1]) p.box(0.0014, 0.005, 0.012, s * 0.0222, 0, -0.045, VOID, 1, { b: 0.0004 }); }
  } else if (slot === 2) {
    if (n === 4) { p.box(0.027, 0.01, 0.042, 0, -0.005, 0, POLY, 1, { b: 0.003 }); p.box(0.028, 0.05, 0.031, 0, -0.033, 0.001, POLY, 1, { b: 0.0125 }); for (let i = 0; i < 3; i++) p.box(0.0291, 0.0032, 0.025, 0, -0.024 - i * 0.011, 0.001, VOID, 1, { b: 0.001 }); }
    else if (n === 5) { p.box(0.024, 0.008, 0.052, 0, -0.004, 0, STEEL, 0, { b: 0.002 }); p.prof([[-0.022, -0.006], [-0.024, -0.021], [-0.018, -0.0265], [-0.011, -0.0245], [0.002, -0.0125], [0.024, -0.0075], [0.024, -0.004], [-0.02, -0.004]], 0.02, STEEL, 0, { b: 0.0035, k: 3 }); for (const z of [-0.004, 0.017]) p.cyl(0.0026, 0.0012, 0, -0.0088 - (z < 0 ? 0.006 : 0), z, VOID, 1, { rx: X, n: 8 }); }
    else { p.box(0.029, 0.011, 0.046, 0, -0.0055, 0, POLY, 1, { b: 0.003 }); p.cyl(0.0148, 0.066, 0, -0.043, 0.001, POLY, 1, { rx: X, n: 20 }); for (let i = 0; i < 4; i++) p.cyl(0.0155, 0.0036, 0, -0.026 - i * 0.012, 0.001, VOID, 1, { rx: X, n: 20 }); p.cyl(0.0165, 0.011, 0, -0.078, 0.001, STEEL, 0, { rx: X, n: 20 }); for (const s of [-1, 1]) { p.box(0.0085, 0.017, 0.009, s * 0.0062, -0.0905, 0.001, STEEL, 0, { b: 0.002, rz: s * 0.35 }); p.box(0.0125, 0.006, 0.0135, s * 0.0098, -0.0995, 0.001, RUB, 1, { b: 0.0025, rz: s * 0.35 }); } }
  } else if (slot === 3) {
    if (n === 4) { // A drum: neck into the well, one fat disc along the bore. Its top edge sits at y 0.
      const R = 0.0465, y = -0.052, l = 0.064; p.box(0.0245, 0.072, 0.052, 0, 0.012, 0, POLY, 1, { b: 0.003 }); p.box(0.042, 0.026, 0.056, 0, -0.008, 0, POLY, 1, { b: 0.006 }); p.cyl(R, l, 0, y, 0, POLY, 1, { n: 36 }); for (const s of [-1, 1]) { p.cyl(R * 0.955, 0.005, 0, y, s * (l / 2 + 0.002), POLY, 1, { n: 36 }); p.cyl(R * 0.42, 0.0045, 0, y, s * (l / 2 + 0.0055), STEEL, 0, { n: 24 }); for (let i = 0; i < 8; i++) { const a = i * 0.7854 + 0.39; p.box(0.0055, R * 0.4, 0.003, Math.cos(a) * R * 0.7, y + Math.sin(a) * R * 0.7, s * (l / 2 + 0.0046), DARKER, 1, { rz: a - X, b: 0.001 }); } } for (let i = 0; i < 3; i++) p.cyl(R + 0.0009, 0.0036, 0, y, (i - 1) * 0.018, DARKER, 1, { n: 36 });
    } else { p.box(0.056, 0.012, 0.05, 0.013, -0.02, 0, STEEL, 0, { b: 0.003 }); p.box(0.056, 0.012, 0.05, 0.013, -0.052, 0.002, STEEL, 0, { b: 0.003 }); p.cyl(0.0035, 0.004, 0.013, -0.02, 0.0262, LIGHT, 0, { n: 8 }); p.cyl(0.0035, 0.004, 0.013, -0.052, 0.0282, LIGHT, 0, { n: 8 }); }
  } else if (slot === 4) {
    if (n === 4) { p.box(0.014, 0.018, 0.05, 0.006, 0, 0, BL, 0, { b: 0.002 }); p.cyl(0.0122, 0.1, 0.027, 0, 0.012, BL, 0, { n: 20 }); p.cyl(0.0158, 0.036, 0.027, 0, -0.054, BL, 0, { n: 22 }); p.cyl(0.0125, 0.0014, 0.027, 0, -0.0726, LAMP, M.GLOW, { n: 18 }); }
    else if (n === 2) { p.box(0.027, 0.031, 0.079, 0.0155, 0, 0, TANNED, 1, { b: 0.004 }); p.box(0.02, 0.006, 0.05, 0.0155, 0.0175, 0.006, TANNED, 1, { b: 0.002 }); p.cyl(0.0068, 0.006, 0.0105, 0.004, -0.0405, STEEL, 0, { n: 14 }); p.cyl(0.0048, 0.0012, 0.0105, 0.004, -0.0442, GREEN, M.LENS, { n: 12 }); p.cyl(0.0058, 0.006, 0.0215, -0.005, -0.0405, STEEL, 0, { n: 14 }); p.cyl(0.0044, 0.0012, 0.0215, -0.005, -0.0442, BACK, M.LENS, { n: 12 }); p.cyl(0.0052, 0.006, 0.0295, 0.004, 0.02, LIGHT, 0, { ry: X, n: 12 }); p.cyl(0.0062, 0.008, 0.0155, 0, 0.0425, STEEL, 0, { n: 12 }); }
    else { p.box(0.031, 0.036, 0.068, 0.0175, 0, 0, BL, 1, { b: 0.0045 }); for (const [y, r] of [[0.0085, 0.0082], [-0.0095, 0.0066]]) { p.cyl(r, 0.006, 0.0175, y, -0.0355, STEEL, 0, { n: 18 }); p.cyl(r * 0.78, 0.0012, 0.0175, y, -0.0392, y > 0 ? FRONT : [0.09, 0.02, 0.06], M.LENS, { n: 16 }); } p.box(0.0012, 0.013, 0.022, 0.0335, 0.004, 0.008, [0.02, 0.045, 0.035], M.LENS, { b: 0.0004 }); for (const z of [-0.018, -0.026]) p.box(0.0014, 0.006, 0.005, 0.0334, -0.008, z, LIGHT, 0, { b: 0.0005 }); }
  } else { // A second sight, drawn upright: the gun rolls to bring it level.
    const h = CANT_H; p.box(0.014, 0.012, 0.026, 0, 0.0185, 0, BL, 0, { b: 0.002 });
    if (n === 1) { p.box(0.012, 0.009, 0.02, 0, 0.026, 0.004, BL, 0, { b: 0.002 }); p.box(0.0085, 0.007, 0.112, 0, 0.0265, -0.048, BL, 0, { b: 0.0015 }); p.box(0.0125, 0.008, 0.006, 0, 0.0345, 0.005, BL, 0, { b: 0.001 }); for (const s of [-1, 1]) { p.box(0.0045, 0.0088, 0.005, s * 0.0042, h - 0.0044, 0.005, BL, 0, { b: 0.0007 }); p.box(0.0022, 0.0165, 0.006, s * 0.0068, h - 0.004, -0.099, BL, 0, { b: 0.0008, rz: s * 0.14 }); } p.box(0.0125, 0.009, 0.0075, 0, 0.0345, -0.099, BL, 0, { b: 0.0015 }); p.box(0.0019, h - 0.036, 0.0022, 0, (h + 0.036) / 2, -0.099, STEEL, 0, { b: 0.0003 }); p.ball(0.00062, 0, h - 0.0016, -0.0977, GREEN, M.GLOW, { n: 8, k: 6 }); }
    else { p.box(0.022, 0.007, 0.038, 0, 0.0278, 0, BL, 0, { b: 0.002 }); for (const s of [-1, 1]) p.box(0.0026, 0.0225, 0.0095, s * 0.0106, 0.0418, -0.012, BL, 0, { b: 0.001 }); p.box(0.0238, 0.0026, 0.0095, 0, 0.0538, -0.012, BL, 0, { b: 0.001 }); p.box(0.0186, 0.0011, 0.0013, 0, 0.0522, -0.0145, AMBER, M.LENS, { b: 0.0003 }); p.cyl(0.0026, 0.002, 0.004, 0.0318, 0.011, LIGHT, 0, { rx: X, n: 8 }); p.ball(0.00095, 0, h - 0.006, -0.012, RED, M.GLOW, { n: 8, k: 6 }); }
  }
}
const LAMP = [1.5, 1.45, 1.3];
/** Options that ship as real models, and which one. */
export const REAL_FIT = { '0.2': 'holo', '0.4': 'scope', '0.6': 'dot', '0.7': 'holo', '0.8': 'acog', '0.9': 'lpvo', '0.10': 'pso', '0.11': 'kobra', '0.12': 'holo', '1.1': 'can', '2.1': 'grip', '4.4': 'light' };
/** How far forward the real model sits on its rail. */
export const fitZ = (slot, n) => (slot === 0 && (n === 7 || n === 12) ? -0.036 : 0);
/** What a real model does not bring along: the mark the eye sees in the glass, a clear lens, a lit lamp. Null when there is nothing. */
export function fitTrim(slot, n) {
  const p = new Parts(), h = OPTIC_H[n], z = fitZ(slot, n); let any = true;
  if (slot === 0 && (n === 2 || n === 7 || n === 12)) {
    const r = new THREE.TorusGeometry(0.0056, 0.00034, 5, 28); r.translate(0, h, z - 0.01); p.put(r, RED, M.GLOW); p.ball(0.0007, 0, h, z - 0.01, RED, M.GLOW, { n: 8, k: 6 });
    if (n > 2) { p.box(0.028, 0.008, 0.032, 0, 0.004, 0.056, BL, 0, { b: 0.002 }); p.cyl(0.0038, 0.036, 0.0168, 0.0105, 0.056, STEEL, 0, { n: 10 }); if (n === 7) { p.box(0.016, 0.018, 0.022, 0.003, 0.0165, 0.056, BL, 0, { b: 0.003 }); magnifier(p, 0, h, 0.058); } else { p.box(0.024, 0.011, 0.022, 0.03, 0.0105, 0.056, BL, 0, { b: 0.003 }); magnifier(p, 0.056, 0.011, 0.058); } }
  } else if (slot === 0 && n === 6) p.ball(0.0011, 0, h, -0.033, RED, M.GLOW, { n: 8, k: 6 });
  else if (slot === 0 && n === 11) p.ball(0.0008, 0, h, -0.046, RED, M.GLOW, { n: 8, k: 6 });
  else if (slot === 0 && n === 9) { p.cyl(0.0132, 0.0012, 0, h, -0.158, FRONT, M.LENS, { n: 20 }); p.cyl(0.0165, 0.0012, 0, h, 0.092, BACK, M.LENS, { n: 20 }); }
  else if (slot === 4) p.cyl(0.0098, 0.0012, 0.027, 0, -0.07, LAMP, M.GLOW, { n: 18 }); else any = false;
  return any ? p.build(0.0055) : null;
}
const DARKER = [0.028, 0.029, 0.031], TANNED = [0.2, 0.165, 0.115];
const cache = new Map();
/** A part's shape. mini: the small sight a pistol takes. */
export function attModel(slot, n, mini = false) {
  if (slot === 0) n = shapeOf(n);
  if (mini || (slot < 5 && n <= (slot === 0 ? 4 : slot === 1 || slot === 2 ? 3 : slot === 3 ? 2 : 1))) return old(slot, n, mini);
  const k = slot + '.' + n + (Parts.low ? 'l' : '') + Parts.round; if (!cache.has(k)) { const p = new Parts(); make(p, slot, n); cache.set(k, p.build(0.0055)); } return cache.get(k);
}
/** Where the second sight clamps: the rail ahead of the main glass, or the tube of a scope that is part of the gun. */
/** Cartridges for the loadout pictures, lying with the point forward. [case radius, case length, neck radius, bullet radius, bullet length], millimetres. */
const ROUND = { r762: [5.6, 38, 4.3, 3.95, 17], i545: [5, 39, 3.2, 2.8, 17], i556: [4.8, 44, 3.2, 2.85, 13], n308: [6, 51, 4.4, 3.9, 20], r54: [6.6, 53, 4.3, 3.95, 22], m338: [7.4, 70, 4.8, 4.3, 24], b50: [10.2, 99, 7.1, 6.5, 40], p9: [4.9, 19, 4.9, 4.5, 10.5], p45: [6, 23, 6, 5.7, 10], s9: [5.6, 38, 4.9, 4.6, 22], p57: [3.9, 29, 3.2, 2.85, 11], m44: [5.8, 33, 5.8, 5.4, 11], ae50: [6.9, 33, 6.9, 6.4, 11] };
const BRASS = [0.42, 0.27, 0.08], COPPER = [0.4, 0.15, 0.06], LEAD = [0.13, 0.13, 0.14], DARK = [0.01, 0.01, 0.01];
export function roundModel(cal, n) {
  const p = new Parts(), k = 0.001, cy = (r, l, z, c, o = {}) => p.cyl(r * k, l * k, 0, 0, z * k, c, M.STEEL, { n: 20, ...o });
  if (cal === 'buck' || cal === 'slug' || cal === 'dart') {
    const hull = n === 5 ? [0.05, 0.1, 0.3] : n === 6 ? [0.05, 0.22, 0.07] : [0.4, 0.03, 0.02]; cy(10.2, 16, 27, BRASS); cy(11, 2, 35.5, BRASS); cy(10, 46, -4, hull);
    if (n === 5) { cy(9.2, 8, -31, LEAD); p.ball(0.0092, 0, 0, -0.035, LEAD, M.STEEL, { sz: 0.8, n: 18 }); } else { cy(9.2, 2, -27.6, hull); if (n === 6) for (let i = 0; i < 4; i++) { cy(0.9, 24, -44, LEAD); p.cyl(0.0009, 0.026, 0, (i - 1.5) * 0.0062, -0.05, LEAD, M.STEEL, { n: 8 }); p.cyl(0, 0.006, 0, (i - 1.5) * 0.0062, -0.066, LEAD, M.STEEL, { n: 8, r2: 0.0009 }); } else for (let i = 0; i < 6; i++) p.ball(0.0042, 0, (i % 3 - 1) * 0.0088, -0.038 - (i > 2 ? 0.0088 : 0), LEAD, M.STEEL, { n: 12 }); }
    return p.build();
  }
  const [R, L, N, B, l] = ROUND[cal] || ROUND.i556, h = L / 2, long = N < R, body = long ? L * 0.76 : L; cy(R, body, h - body / 2, BRASS); cy(R * 0.82, 1, h + 0.4, DARK); cy(R * 1.02, 1.3, h + 1.4, BRASS);
  if (long) { const s = L * 0.1; for (let i = 0; i < 4; i++) cy(R + (N - R) * (i + 0.5) / 4, s / 4 + 0.05, h - body - s * (i + 0.5) / 4, BRASS); cy(N, L - body - s, h - L + (L - body - s) / 2, BRASS); }
  const jacket = n === 3 ? [0.16, 0.05, 0.03] : COPPER, e = n === 2 ? 0.62 : n === 3 ? 1.25 : 1, m = 9; for (let i = 0; i < m; i++) { const u = (i + 0.5) / m, r = n === 2 ? B * (1 - 0.32 * u * u) : B * Math.sqrt(Math.max(0.02, 1 - u ** (long ? 1.7 : 2.4))), tip = u > 0.72; cy(r, l * e / m + 0.05, h - L - l * e * u, tip && n === 1 ? [0.012, 0.012, 0.013] : tip && n === 3 ? [0.03, 0.2, 0.05] : tip && n === 4 ? [0.5, 0.05, 0.03] : tip && n === 7 ? [0.85, 0.16, 0.02] : jacket); }
  if (n === 2) cy(B * 0.42, 0.6, h - L - l * e - 0.2, [0.004, 0.004, 0.004]); return p.build();
}
export const cantAt = (m) => (m.mount.o ? [0, m.mount.o[0] - 0.013, m.mount.o[1] - 0.045] : [0, m.sight[0], m.sight[1] - 0.13]);
/** Where a fitted part sits in gun space, or null if this gun has no place for it. */
export function attPlace(m, slot, pistol) { const q = m.mount; void pistol; if (slot === 0) return q.o ? [0, q.o[0], q.o[1]] : null; if (slot === 1) return m.muzzle; if (slot === 2) return q.u ? [0, q.u[0], q.u[1]] : null; if (slot === 3) return [m.magAt[0], m.magLow, m.magLowZ]; if (slot === 9) return cantAt(m); return q.t || null; }
/** The point the eye goes to, [y, z, x], and how far the gun rolls for it. v: what is fitted, s: the sight picture in use. */
export function sightOf(m, v, s, pistol) {
  if (s.cant) { const c = cantAt(m), h = CANT_H - (v[9] === 2 ? 0.006 : 0), q = Math.SQRT1_2 * h; return [c[1] + q, c[2] + (v[9] === 2 ? -0.012 : 0.005), q, CANT]; }
  return v[0] && m.mount.o && !(v[0] === 10 && s.mode === 1) ? [m.mount.o[0] + (pistol ? MINI_H : OPTIC_H[shapeOf(v[0])]), m.mount.o[1], 0, 0] : [m.sight[0], m.sight[1], 0, 0];
}
/** The eyepiece of each scope that can be looked through: [across, up, along, radius], measured on the model. Fitted ones from the mount and the line of sight, built-in ones from the gun's sight point. */
const EYE_BUILT = { 3: [0, 0, 0.0575, 0.0165], 4: [0, 0, 0.1265, 0.017], 7: [0, 0, 0.0955, 0.0142], 8: [0, 0, 0.0748, 0.0155], 9: [0, 0, 0.1428, 0.0182], 10: [0, 0, 0.128, 0.0162] };
const EYE_REAL = { 4: [0.001, -0.0005, 0.152, 0.0138], 7: EYE_BUILT[7], 8: [0, 0, 0.071, 0.0132], 9: [0, 0, 0.095, 0.0175], 10: [0, -0.001, 0.183, 0.0225] };
const GUN_BUILT = { sv10: [0, 0, -0.009, 0.0175], lr338: [0, 0, 0.001, 0.019], kv98: [0, 0, 0.0015, 0.018], hs50: [0, 0, 0.0015, 0.02], sa50: [0, 0, 0.0015, 0.02] };
const GUN_REAL = { sv10: [0, -0.006, -0.006, 0.0126], lr338: [0, -0.0074, -0.007, 0.0138], kv98: [-0.0005, -0.0004, 0, 0.015], hs50: [0, 0.0006, -0.002, 0.0168], sa50: [-0.0003, -0.0003, -0.004, 0.0172] };
/** How far behind an eyepiece the eye sits: the glass's radius over that distance. */
export const GLASS_K = 0.2;
/** Where the eyepiece is on the gun, [x, y, z, radius], or null. s: sightOf's answer. real: whether the optic, or the gun it is part of, is the artist's model. */
export function eyepieceOf(id, m, v, s, real) {
  const e = v[0] && m.mount.o ? (real ? EYE_REAL : EYE_BUILT)[shapeOf(v[0])] : (real ? GUN_REAL : GUN_BUILT)[id];
  return e ? [s[2] + e[0], s[0] + e[1], s[1] + e[2], e[3]] : null;
}
/** How the free hand holds what is under the barrel: 'vg' round an upright grip, 'ag' along an angled one. */
export const gripOf = (n) => (n === 1 || n === 4 || n === 6 ? 'vg' : n === 2 ? 'ag' : '');
