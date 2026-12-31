// The whole roster draws in one call: a rigid-segment soldier posed on the CPU into a bone texture.
import * as THREE from 'three';
import { clamp, lerp, TEAM, TAU } from './core.js';
import { soldierMat, crowdMat, gearMat } from './shaders.js';
import { Parts, M, WEAPONS, gunModel } from './weapons.js';
import { attModel, attPlace, gripOf, hasPart, SHOWN, CANT } from './parts.js';
import { baseOf, holdFor } from './vary.js';
import { V as PV, SLOTS, attOf, lookOf, partMask, bodyMask, CAMOS, SKIN as TONES, gunLookOf } from './kit.js';
import { GUN_CAMOS, WRAPS, fine, paint, ghillie, coverOptic, seenGun } from './guncamo.js';
import { HOLDS } from './holds.js';
import { realBody, builtBody, ghillieSuit, withSuit } from './ghilliesuit.js';
import { setPoser } from './ragdoll.js';

const BONES = 15, MAX = 48;
const [PEL, CHE, HEA, UAL, FAL, HAL, UAR, FAR, HAR, THL, SHL, FOL, THR, SHR, FOR] = [...Array(15).keys()];
const LU = 0.285, LF = 0.265, LT = 0.445, LS = 0.445;

function soldierGeo() {
  const p = new Parts(), V = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z), CAM = [1, 1, 1], WEB = [0.8, 0.8, 0.78], WB2 = [0.58, 0.58, 0.56], DK = [0.07, 0.066, 0.06], BOOT = [0.12, 0.09, 0.062], BLK = [0.035, 0.035, 0.037], SKIN = [1, 1, 1], ONE = [1, 1, 1], on = (b, v) => b + v * 16, C = M.CAMO, X = M.WEB, G = M.GLOVE, Y = M.POLY;
  // Pelvis: hips, padded belt, pouches, holster, dump pouch.
  p.lathe([[-0.13, 0.05], [-0.09, 0.115], [-0.02, 0.143], [0.05, 0.136], [0.12, 0.125]], CAM, C, { bone: PEL, sx: 1.14, sz: 0.88 }); p.box(0.335, 0.05, 0.25, 0, 0.082, 0, WB2, X, { bone: PEL, b: 0.02 }); p.box(0.05, 0.034, 0.014, 0, 0.082, -0.128, BLK, Y, { bone: PEL });
  p.box(0.075, 0.11, 0.075, -0.168, 0.03, -0.03, WEB, X, { bone: PEL, b: 0.014 }); p.box(0.13, 0.13, 0.055, -0.05, 0.02, 0.14, WEB, X, { bone: PEL, b: 0.02 }); p.box(0.042, 0.15, 0.075, 0.186, -0.045, -0.005, BLK, Y, { bone: PEL, b: 0.012 }); p.box(0.03, 0.05, 0.034, 0.188, 0.045, 0.02, BLK, Y, { bone: PEL, rx: 0.3 });
  // Torso: shirt, plate carrier front and back, cummerbund, shoulder straps, magazines, radio.
  p.lathe([[-0.02, 0.12], [0.06, 0.13], [0.2, 0.142], [0.34, 0.152], [0.42, 0.13], [0.465, 0.075], [0.5, 0.058]], CAM, C, { bone: CHE, sx: 1.16, sz: 0.8, n: 12 });
  const cv = on(CHE, PV.VEST), rg = on(CHE, PV.RIG), pk = on(CHE, PV.PACK), rd = on(CHE, PV.RADIO);
  p.box(0.275, 0.3, 0.06, 0, 0.275, -0.118, WEB, X, { bone: cv, b: 0.022 }); p.box(0.19, 0.08, 0.055, 0, 0.425, -0.105, WEB, X, { bone: cv, b: 0.02, rx: 0.12 }); p.box(0.285, 0.36, 0.055, 0, 0.29, 0.115, WEB, X, { bone: cv, b: 0.022 });
  for (const s of [-1, 1]) { p.box(0.045, 0.13, 0.2, s * 0.158, 0.17, 0, WB2, X, { bone: cv, b: 0.014 }); p.box(0.055, 0.03, 0.235, s * 0.105, 0.468, 0, WEB, X, { bone: cv, b: 0.013 }); p.ball(0.074, s * 0.183, 0.402, 0, CAM, C, { bone: CHE, sy: 0.9, n: 10, k: 7 }); }
  for (let i = -1; i < 2; i++) { p.box(0.078, 0.125, 0.036, i * 0.086, 0.18, -0.162, WB2, X, { bone: cv, b: 0.009 }); p.box(0.058, 0.05, 0.022, i * 0.086, 0.25, -0.16, BLK, Y, { bone: cv, b: 0.005 }); }
  p.box(0.12, 0.05, 0.02, 0.02, 0.355, -0.154, WB2, C, { bone: cv, b: 0.005 }); p.box(0.05, 0.12, 0.038, -0.112, 0.335, -0.162, WB2, X, { bone: cv, b: 0.01 }); p.box(0.034, 0.05, 0.024, -0.112, 0.41, -0.16, BLK, Y, { bone: cv }); p.cyl(0.0035, 0.17, -0.124, 0.5, -0.158, BLK, Y, { bone: cv, rx: Math.PI / 2, n: 5 });
  // Chest rig: belly row of magazines on a harness, shirt showing above it.
  p.box(0.3, 0.115, 0.03, 0, 0.17, -0.112, WB2, X, { bone: rg, b: 0.012 }); for (const s of [-1, 1]) { p.box(0.04, 0.245, 0.018, s * 0.098, 0.35, -0.122, WEB, X, { bone: rg, b: 0.006, rx: 0.14 }); p.box(0.044, 0.02, 0.2, s * 0.1, 0.47, 0, WEB, X, { bone: rg, b: 0.008 }); p.box(0.036, 0.34, 0.05, s * 0.05, 0.31, 0.142, WEB, X, { bone: rg, b: 0.005, rz: s * 0.3 }); p.box(0.03, 0.06, 0.21, s * 0.157, 0.17, 0, WB2, X, { bone: rg, b: 0.01 }); }
  for (let i = 0; i < 4; i++) { const x = (i - 1.5) * 0.073; p.box(0.065, 0.125, 0.042, x, 0.17, -0.146, WEB, X, { bone: rg, b: 0.01 }); p.box(0.06, 0.035, 0.048, x, 0.226, -0.146, WB2, X, { bone: rg, b: 0.008 }); }
  // Assault pack: main bag, lid, pocket, side straps. Radio pack: slimmer, set on top, whip aerial, roll underneath.
  p.box(0.255, 0.33, 0.12, 0, 0.28, 0.198, WEB, C, { bone: pk, b: 0.045 }); p.box(0.235, 0.07, 0.125, 0, 0.44, 0.196, WB2, X, { bone: pk, b: 0.026 }); p.box(0.2, 0.16, 0.045, 0, 0.225, 0.268, WB2, X, { bone: pk, b: 0.018 }); for (const s of [-1, 1]) p.box(0.022, 0.3, 0.13, s * 0.085, 0.285, 0.2, DK, X, { bone: pk, b: 0.005 });
  p.box(0.215, 0.27, 0.095, 0, 0.3, 0.182, WEB, X, { bone: rd, b: 0.02 }); p.box(0.18, 0.09, 0.075, 0, 0.455, 0.178, BLK, Y, { bone: rd, b: 0.01 }); for (let i = 0; i < 2; i++) p.cyl(0.012, 0.02, -0.04 + i * 0.05, 0.506, 0.178, DK, Y, { bone: rd, rx: Math.PI / 2, n: 8 }); p.cyl(0.0045, 0.62, 0.074, 0.79, 0.178, BLK, Y, { bone: rd, rx: Math.PI / 2, n: 5 }); p.cyl(0.05, 0.3, 0, 0.125, 0.182, WB2, C, { bone: rd, ry: Math.PI / 2, n: 10 }); for (const s of [-1, 1]) { p.box(0.02, 0.2, 0.012, s * 0.07, 0.29, 0.232, DK, X, { bone: rd, b: 0.004 }); p.box(0.016, 0.106, 0.106, s * 0.09, 0.125, 0.182, DK, X, { bone: rd, b: 0.006 }); }
  p.lathe([[0.45, 0.066], [0.485, 0.062], [0.52, 0.056], [0.56, 0.055]], WB2, C, { bone: CHE, sz: 1.08, n: 9 });
  // Head: face with brow, nose and jaw, neck gaiter, eye pro, helmet with cover seam, rails, shroud, headset.
  const hm = on(HEA, PV.HELM), gg = on(HEA, PV.GOG), mk = on(HEA, PV.MASK), hs = on(HEA, PV.HSET), bh = on(HEA, PV.BOONIE), cp = on(HEA, PV.CAP), bn = on(HEA, PV.BEANIE), sh = on(HEA, PV.SHEM), HR = [0.05, 0.036, 0.026];
  p.ball(0.096, 0, 0.112, -0.002, SKIN, M.SKIN, { bone: HEA, sx: 0.8, sy: 1.14, sz: 0.98, n: 14, k: 11 }); p.box(0.02, 0.036, 0.026, 0, 0.112, -0.095, SKIN, M.SKIN, { bone: HEA, b: 0.009, rx: -0.25 }); p.box(0.03, 0.014, 0.018, 0, 0.099, -0.098, [0.94, 0.9, 0.9], M.SKIN, { bone: HEA, b: 0.006 }); p.box(0.084, 0.016, 0.022, 0, 0.149, -0.083, [0.96, 0.95, 0.95], M.SKIN, { bone: HEA, b: 0.007 });
  for (const s of [-1, 1]) { p.ball(0.0115, s * 0.029, 0.131, -0.0815, [0.42, 0.4, 0.38], Y, { bone: HEA, sy: 0.62, sx: 1.2, n: 8, k: 6 }); p.ball(0.0062, s * 0.029, 0.131, -0.0895, [0.02, 0.016, 0.012], M.LENS, { bone: HEA, n: 6, k: 5 }); p.box(0.03, 0.006, 0.012, s * 0.03, 0.1465, -0.092, HR, G, { bone: HEA, b: 0.002, rz: -s * 0.12 }); p.ball(0.026, s * 0.04, 0.094, -0.058, [0.97, 0.93, 0.92], M.SKIN, { bone: HEA, sy: 0.8, sz: 0.9, n: 8, k: 6 }); p.ball(0.02, s * 0.079, 0.116, 0.008, [0.95, 0.88, 0.86], M.SKIN, { bone: HEA, sx: 0.42, sy: 1.35, n: 8, k: 6 }); }
  p.ball(0.03, 0, 0.038, -0.066, [0.98, 0.95, 0.94], M.SKIN, { bone: HEA, sx: 1.25, sy: 0.75, sz: 0.8, n: 9, k: 6 }); p.box(0.04, 0.0055, 0.012, 0, 0.0655, -0.0875, [0.55, 0.38, 0.36], M.SKIN, { bone: HEA, b: 0.002 }); p.box(0.034, 0.009, 0.014, 0, 0.0595, -0.085, [0.86, 0.7, 0.68], M.SKIN, { bone: HEA, b: 0.004 });
  p.lathe([[-0.06, 0.062], [-0.03, 0.058], [0.0, 0.056], [0.05, 0.06]], SKIN, M.SKIN, { bone: HEA, sz: 1.08, n: 10, z: 0.012 }); p.lathe([[-0.05, 0.068], [-0.03, 0.067], [0.0, 0.074], [0.04, 0.084], [0.085, 0.0905], [0.1, 0.082]], WB2, C, { bone: mk, sx: 0.9, sz: 1.1, n: 12, z: -0.005 }); p.box(0.03, 0.03, 0.024, 0, 0.088, -0.096, WB2, C, { bone: mk, b: 0.011 });
  p.ball(0.098, 0, 0.12, 0.014, HR, G, { bone: on(HEA, PV.HAIR), sx: 0.83, sy: 1.0, n: 10, k: 7 }); p.lathe([[0.02, 0.05], [0.03, 0.076], [0.06, 0.084], [0.09, 0.0835], [0.105, 0.074]], HR, G, { bone: on(HEA, PV.BEARD), sx: 0.88, sz: 1.1, n: 12, z: -0.003 }); p.box(0.058, 0.012, 0.014, 0, 0.077, -0.091, HR, G, { bone: on(HEA, PV.BEARD), b: 0.005 });
  // Goggles – detailed ballistic eye protection: separate lenses, bridge, frame, foam seal and wraparound strap.
  p.box(0.152, 0.048, 0.042, 0, 0.140, -0.078, BLK, Y, { bone: gg, b: 0.012 });
  for (const s of [-1, 1]) {
    p.box(0.058, 0.036, 0.012, s * 0.036, 0.140, -0.098, [0.04, 0.035, 0.025], M.LENS, { bone: gg, b: 0.004 });
    p.box(0.062, 0.040, 0.004, s * 0.036, 0.140, -0.092, [0.08, 0.08, 0.08], Y, { bone: gg, b: 0.002 });
  }
  p.box(0.028, 0.022, 0.018, 0, 0.128, -0.092, BLK, Y, { bone: gg, b: 0.006 });
  p.box(0.148, 0.018, 0.022, 0, 0.132, -0.062, [0.18, 0.16, 0.14], G, { bone: gg, b: 0.008 });
  for (const s of [-1, 1]) {
    p.box(0.012, 0.018, 0.055, s * 0.078, 0.140, -0.040, BLK, Y, { bone: gg, b: 0.004, ry: s * 0.15 });
  }
  p.box(0.175, 0.014, 0.155, 0, 0.142, 0.010, BLK, G, { bone: gg, b: 0.005 });
  p.box(0.022, 0.018, 0.012, 0.055, 0.142, 0.070, [0.12, 0.12, 0.12], Y, { bone: gg, b: 0.003 });
  p.lathe([[-0.06, 0.098], [-0.035, 0.115], [0.0, 0.108], [0.015, 0.112], [0.045, 0.095], [0.062, 0.084]], [0.34, 0.29, 0.2], G, { bone: sh, sz: 1.06, n: 12, z: -0.004 }); p.box(0.09, 0.07, 0.034, 0.02, -0.045, -0.105, [0.3, 0.255, 0.175], G, { bone: sh, b: 0.014, rz: 0.4 });
  p.ball(0.13, 0, 0.158, 0.012, CAM, C, { bone: hm, sx: 0.9, sy: 0.94, sz: 1.09, th: 1.66, n: 14, k: 8 }); p.lathe([[0.143, 0.118], [0.146, 0.1235], [0.158, 0.1235], [0.161, 0.116]], BLK, G, { bone: hm, sx: 0.96, sz: 1.16, z: 0.012, n: 14 });
  p.box(0.044, 0.044, 0.016, 0, 0.222, -0.115, BLK, Y, { bone: hm, rx: -0.42, b: 0.004 }); p.box(0.06, 0.03, 0.03, 0, 0.21, 0.142, BLK, Y, { bone: hm, rx: 0.4, b: 0.006 }); for (const s of [-1, 1]) p.box(0.012, 0.022, 0.1, s * 0.117, 0.172, 0.006, BLK, Y, { bone: hm, b: 0.003 });
  for (const s of [-1, 1]) p.ball(0.036, s * 0.087, 0.1, 0.014, DK, Y, { bone: hs, sx: 0.62, sy: 1.2, n: 9, k: 6 }); p.cyl(0.0035, 0.075, -0.075, 0.062, -0.045, BLK, Y, { bone: hs, ry: -0.5, n: 5 }); { const t = new THREE.TorusGeometry(0.088, 0.0065, 5, 12, Math.PI); t.scale(1, 1.72, 1.5); t.translate(0, 0.1, 0.014); p.put(t, DK, Y, hs); }
  p.lathe([[0.15, 0.1], [0.156, 0.108], [0.2, 0.104], [0.238, 0.092], [0.252, 0.06], [0.255, 0.004]], CAM, C, { bone: bh, sx: 0.92, sz: 1.1, z: 0.006, n: 14 }); p.lathe([[0.132, 0.178], [0.136, 0.182], [0.15, 0.145], [0.158, 0.106], [0.152, 0.106], [0.144, 0.145], [0.13, 0.176]], CAM, C, { bone: bh, sx: 0.95, sz: 1.06, z: 0.004, n: 16 }); p.lathe([[0.158, 0.1085], [0.16, 0.1105], [0.176, 0.1095], [0.178, 0.107]], WB2, C, { bone: bh, sx: 0.92, sz: 1.1, z: 0.006, n: 14 });
  p.ball(0.111, 0, 0.146, 0.008, CAM, C, { bone: cp, sx: 0.88, sy: 0.92, sz: 1.04, th: 1.6, n: 14, k: 7 }); p.box(0.142, 0.009, 0.1, 0, 0.152, -0.142, CAM, C, { bone: cp, b: 0.0042, rx: 0.16 }); p.box(0.1, 0.034, 0.01, 0, 0.19, -0.098, WB2, X, { bone: cp, b: 0.004, rx: -0.32 });
  p.ball(0.114, 0, 0.142, 0.008, [0.13, 0.125, 0.112], G, { bone: bn, sx: 0.87, sy: 1.02, sz: 1.03, th: 1.62, n: 14, k: 8 }); p.lathe([[0.136, 0.106], [0.14, 0.115], [0.168, 0.1165], [0.176, 0.107]], [0.11, 0.106, 0.095], G, { bone: bn, sx: 0.89, sz: 1.06, z: 0.008, n: 14 });
  // Arms: sleeve folds bunch at the elbow and end in a cuff; pad, glove, watch.
  for (const [U, F, H, s] of [[UAL, FAL, HAL, -1], [UAR, FAR, HAR, 1]]) {
    p.lathe([[-LU - 0.012, 0.04], [-LU + 0.02, 0.05], [-0.2, 0.052], [-0.13, 0.06], [-0.05, 0.066], [0.02, 0.062], [0.058, 0.03]], CAM, C, { bone: U, n: 9 }); p.box(0.012, 0.05, 0.065, s * 0.062, -0.062, 0, WB2, C, { bone: U, b: 0.004 }); p.lathe([[-0.142, 0.0585], [-0.139, 0.0645], [-0.1, 0.0665], [-0.097, 0.061]], ONE, G, { bone: on(U, PV.BAND), n: 10 });
    p.lathe([[-LF + 0.02, 0.028], [-LF + 0.032, 0.039], [-0.17, 0.042], [-0.1, 0.05], [-0.045, 0.049], [0.01, 0.052], [0.045, 0.028]], CAM, C, { bone: F, n: 9 }); p.box(0.07, 0.09, 0.034, 0, -0.012, 0.038, DK, Y, { bone: F, b: 0.015 });
    p.lathe([[-0.02, 0.03], [0.0, 0.036], [0.03, 0.035], [0.034, 0.03]], DK, G, { bone: H, n: 8 }); p.box(0.038, 0.082, 0.08, 0, -0.045, 0, ONE, G, { bone: H, b: 0.016 }); p.box(0.046, 0.05, 0.062, -s * 0.016, -0.09, -0.016, ONE, G, { bone: H, b: 0.018 }); p.box(0.02, 0.055, 0.024, -s * 0.024, -0.045, -0.04, ONE, G, { bone: H, b: 0.009 }); p.box(0.01, 0.034, 0.066, s * 0.02, -0.06, 0, BLK, Y, { bone: H, b: 0.004 });
  }
  // Legs: trousers taper, blouse over the boot; cargo pocket, knee pad with shell, laced boot with sole and heel.
  for (const [T, K, F, s] of [[THL, SHL, FOL, -1], [THR, SHR, FOR, 1]]) {
    p.lathe([[-LT - 0.015, 0.05], [-LT + 0.03, 0.064], [-0.32, 0.066], [-0.2, 0.079], [-0.08, 0.09], [0.0, 0.092], [0.06, 0.055]], CAM, C, { bone: T, sz: 1.08, n: 10 }); p.box(0.03, 0.15, 0.115, s * 0.076, -0.215, 0.005, WEB, C, { bone: T, b: 0.012 }); p.box(0.034, 0.03, 0.12, s * 0.077, -0.15, 0.005, WB2, C, { bone: T, b: 0.006 });
    p.lathe([[-0.33, 0.042], [-0.315, 0.062], [-0.28, 0.066], [-0.23, 0.057], [-0.13, 0.066], [-0.05, 0.06], [0.01, 0.065], [0.055, 0.038]], CAM, C, { bone: K, sz: 1.1, z: 0.006, n: 10 }); p.box(0.105, 0.135, 0.034, 0, -0.012, -0.057, WB2, X, { bone: K, b: 0.014 }); p.box(0.08, 0.09, 0.026, 0, -0.008, -0.073, BLK, Y, { bone: K, b: 0.012 });
    p.lathe([[-LS - 0.01, 0.048], [-LS + 0.05, 0.046], [-0.33, 0.054], [-0.305, 0.05]], BOOT, G, { bone: K, sz: 1.14, z: 0.004, n: 9 }); for (let i = 0; i < 3; i++) p.box(0.034, 0.006, 0.008, 0, -0.415 + i * 0.03, -0.052, BLK, G, { bone: K, b: 0.002 });
    p.box(0.084, 0.078, 0.215, 0, -0.043, -0.03, BOOT, G, { bone: F, b: 0.017 }); p.box(0.09, 0.056, 0.115, 0, -0.054, -0.128, BOOT, G, { bone: F, b: 0.019 }); p.box(0.093, 0.022, 0.268, 0, -0.081, -0.052, [0.03, 0.028, 0.026], Y, { bone: F, b: 0.006 });
  }
  const g = p.build(0.016); return withSuit(g, ghillieSuit(builtBody(g), Parts.low, PV.GHILLIE * 16), true);
}

/** Only the pieces worn over a real body: hats, scarf, rig, packs, arm band. */
const OVER = new Set([PV.BOONIE, PV.CAP, PV.BEANIE, PV.HSET, PV.GOG, PV.SHEM, PV.RIG, PV.PACK, PV.RADIO]);
/** Hats and scarves were cut for the built head, which is a little smaller: [size, middle height, up]. */
const WIDER = { [PV.BOONIE]: [1.09, 0.15, 0.006], [PV.CAP]: [1.09, 0.15, 0.006], [PV.BEANIE]: [1.1, 0.15, 0.008], [PV.SHEM]: [1.1, 0, 0], [PV.GOG]: [1.06, 0.14, 0], [PV.HSET]: [1.06, 0.1, 0.01] };
function onlyOver(g) { const n = g.attributes.position.count, I = g.index?.array, B = g.attributes.aBone.array, o = new THREE.BufferGeometry(), map = new Map(), idx = []; for (let t = 0; t < (I ? I.length : n); t++) { const i = I ? I[t] : t; if (!OVER.has((B[i] | 0) >> 4)) continue; let j = map.get(i); if (j === undefined) map.set(i, j = map.size); idx.push(j); } for (const k of ['position', 'normal', 'color', 'aMat', 'aBone']) { const a = g.attributes[k], s = a.itemSize, d = new a.array.constructor(map.size * s); for (const [i, j] of map) for (let c = 0; c < s; c++) d[j * s + c] = a.array[i * s + c]; if (k === 'position') for (const [i, j] of map) { const pv = (B[i] | 0) >> 4, w = WIDER[pv]; if (w) { d[j * 3] *= w[0]; d[j * 3 + 1] = (d[j * 3 + 1] - w[1]) * w[0] + w[1] + w[2]; d[j * 3 + 2] *= w[0]; } } o.setAttribute(k, new THREE.BufferAttribute(d, s, a.normalized)); } o.setIndex(new THREE.BufferAttribute(map.size > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1)); return o; }
/** A hold from holds.js as the hand's bone in the gun's space: three columns, then the wrist. */
const holdC = new Map();
function wristOf(h, left) { let o = holdC.get(h); if (o) return o; const [x, y, z, w] = h.q, c = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)], W = [0, 0.0734, -0.00205]; o = new Float32Array(12); o.set(c); for (let k = 0; k < 3; k++) o[9 + k] = h.t[k] + c[k] * W[0] * (left ? -1 : 1) + c[3 + k] * W[1] + c[6 + k] * W[2]; holdC.set(h, o); return o; }

/** The gait at a ground speed. run: 0 walking to 1 flat out. A: how far a foot reaches ahead of and behind the hip. d: share of a cycle it is on
 *  the ground. D: ground covered by one cycle. A planted foot goes back exactly as fast as the body goes forward, so D = 2A / d. */
export const gait = (sp) => { const run = clamp((sp - 1) / 4.5, 0, 1), A = lerp(0.36, 0.45, run), d = lerp(0.58, 0.32, run); return { run, A, d, D: 2 * A / d }; };
/** Side steps are shorter and quicker: the share of a full stride taken when this much of the movement is sideways. */
export const sideStep = (s) => 1 - 0.3 * Math.min(Math.abs(s), 1);
// --- tiny allocation-free pose maths, in the soldier's own space (feet at origin, -Z forward)
const B = new Float32Array(BONES * 12), root = new Float32Array(12);
/** What the hands do for each action (DID in actors.js), from the root of the neck: x across, y up, z back. t: seconds into it, k: how high the body stands. */
const RT = new Float32Array(3), LT3 = new Float32Array(3), at3 = (o, x, y, z) => { o[0] = x; o[1] = y; o[2] = z; }, ease = (a, b, t) => { const q = clamp((t - a) / (b - a), 0, 1); return q * q * (3 - 2 * q); };
const POSE = [null,
  (t, k) => { const w = ease(0, 0.24, t), f = ease(0.24, 0.4, t), d = ease(0.42, 0.72, t); at3(RT, lerp(lerp(0.2, 0.4, w), lerp(0.16, 0.06, d), f), lerp(lerp(-0.3, 0.12, w), lerp(0.1, -0.4, d), f), lerp(lerp(-0.25, 0.2, w), lerp(-0.52, -0.3, d), f)); return 1; }, // over the shoulder; the other hand keeps the rifle
  (t) => { const a = t * 7.5; at3(LT3, -0.03, -0.3, -0.36); at3(RT, 0.03 + Math.cos(a) * 0.075, -0.27 + Math.sin(a) * 0.08, -0.33 - Math.cos(a) * 0.05); return 2; }, // round and round the forearm
  (t) => { const b = Math.max(0, Math.sin(t * 5)); at3(RT, 0.03 + 0.05 * (1 - b), lerp(-0.2, 0.045, b), lerp(-0.3, -0.17, b)); at3(LT3, -0.1, -0.3, -0.3); return 2; },
  (t) => { const q = ease(0.15, 0.7, t % 1.9), p = ease(0.95, 1.1, t % 1.9) - ease(1.15, 1.4, t % 1.9); at3(RT, 0.07, lerp(-0.42, -0.24, q), -0.27 + p * 0.06 - (1 - q) * 0.08); at3(LT3, -0.1, -0.22 - p * 0.03, -0.24 - (1 - q) * 0.05); return 2; }, // a plate up into the vest, then a pat
  (t, k) => { const c = (t * 1.3) % 1, swing = c < 0.68 ? 1 - ease(0.08, 0.68, c) : ((c - 0.68) / 0.32) ** 2, y = -0.58 * k; at3(RT, 0.16, y + 0.28 - swing * 0.42, -0.38 - swing * 0.16); at3(LT3, -0.15, y - 0.02, -0.42); return 2; }, // a hammer swung onto the cover
  (t, k) => { const q = Math.sin(t * 9) * 0.045, y = -0.6 * k; at3(RT, 0.06, y + q, -0.43); at3(LT3, -0.05, y + q + 0.02, -0.45); return 2; },
  (t, k) => { at3(RT, 0.15, -0.1, -0.52); return 1; }, // reach out, or point
];
function setBone(b, ox, oy, oz, ux, uy, uz, fx, fy, fz) { // u = bone's +Y, f = rough forward (-Z)
  let d = fx * ux + fy * uy + fz * uz; let zx = -(fx - ux * d), zy = -(fy - uy * d), zz = -(fz - uz * d), l = Math.hypot(zx, zy, zz); if (l < 1e-4) { zx = 1; zy = 0; zz = 0; l = 1; } zx /= l; zy /= l; zz /= l;
  const xx = uy * zz - uz * zy, xy = uz * zx - ux * zz, xz = ux * zy - uy * zx, o = b * 12;
  B[o] = xx; B[o + 1] = ux; B[o + 2] = zx; B[o + 3] = ox; B[o + 4] = xy; B[o + 5] = uy; B[o + 6] = zy; B[o + 7] = oy; B[o + 8] = xz; B[o + 9] = uz; B[o + 10] = zz; B[o + 11] = oz;
}
const J = new Float32Array(3), E = new Float32Array(3), Q = new Float32Array(3), K = new Float32Array(12);
function ik(ax, ay, az, tx, ty, tz, l1, l2, px, py, pz) { // joint into J, reached end into E
  let dx = tx - ax, dy = ty - ay, dz = tz - az, d = Math.hypot(dx, dy, dz) || 1e-4; dx /= d; dy /= d; dz /= d; const m = (l1 + l2) * 0.998; if (d > m) d = m; if (d < Math.abs(l1 - l2) + 0.02) d = Math.abs(l1 - l2) + 0.02;
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(l1 * l1 - a * a, 0)), k = px * dx + py * dy + pz * dz; let qx = px - dx * k, qy = py - dy * k, qz = pz - dz * k; const l = Math.hypot(qx, qy, qz) || 1; qx /= l; qy /= l; qz /= l; Q[0] = qx; Q[1] = qy; Q[2] = qz;
  J[0] = ax + dx * a + qx * h; J[1] = ay + dy * a + qy * h; J[2] = az + dz * a + qz * h; E[0] = ax + dx * d; E[1] = ay + dy * d; E[2] = az + dz * d;
}
const limb = (b1, b2, ax, ay, az, l1, l2, fx, fy, fz) => { setBone(b1, ax, ay, az, (ax - J[0]) / l1, (ay - J[1]) / l1, (az - J[2]) / l1, fx, fy, fz); setBone(b2, J[0], J[1], J[2], (J[0] - E[0]) / l2, (J[1] - E[1]) / l2, (J[2] - E[2]) / l2, fx, fy, fz); };

const _m = new THREE.Matrix4(), _t = new THREE.Matrix4(), _sph = new THREE.Sphere(new THREE.Vector3(), 1.6), _n = { x: 0, y: 1, z: 0 };
const ROLL = new THREE.Matrix4().makeRotationZ(-CANT), holds = [], holdOf = (w) => (holds[w] ||= holdFor(HOLDS[baseOf(WEAPONS[w].id)] || HOLDS.tc4, WEAPONS[w].id));
export class Soldiers {
  constructor(scene, terrain) {
    this.t = terrain; this.data = new Float32Array(BONES * 3 * MAX * 4); this.tex = new THREE.DataTexture(this.data, BONES * 3, MAX, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true;
    const make = (low) => { Parts.low = low; const src = soldierGeo(), g = new THREE.InstancedBufferGeometry(); Parts.low = false; for (const k of ['position', 'normal', 'color', 'aMat', 'aBone']) g.setAttribute(k, src.attributes[k]); g.setAttribute('iRow', new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0; return g; }, g = make(false);
     
    const sm = soldierMat(this.tex); this.lods = [g, make(true)].map((geo) => { const m = new THREE.Mesh(geo, sm); m.frustumCulled = false; scene.add(m); return { geo, m, iA: null, n: 0, A: geo.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3)).attributes.iA, B: geo.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3)).attributes.iB, R: geo.attributes.iRow, V: geo.setAttribute('iV', new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4)).attributes.iV }; }); this.side = 0;
    // Real bodies, when their file is here: taskforce near and far, militia near and far. Until then the built soldiers stand in, whole.
    this.on = false; this.crowd = crowdMat(this.tex); const at = (geo, k, s) => geo.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(MAX * s), s).setUsage(THREE.DynamicDrawUsage)).attributes[k];
    this.real = [0, 1, 2, 3].map(() => { const geo = new THREE.InstancedBufferGeometry(); for (const [k, s] of [['position', 3], ['n1', 4], ['p2', 3], ['n2', 4], ['bn', 1], ['uv', 2], ['at', 4]]) geo.setAttribute(k, new THREE.BufferAttribute(new Float32Array(3 * s), s)); geo.instanceCount = 0; const m = new THREE.Mesh(geo, this.crowd); m.frustumCulled = false; m.visible = false; scene.add(m); return { geo, m, n: 0, A: at(geo, 'iA', 3), B: at(geo, 'iB', 3), R: at(geo, 'iRow', 1), V: at(geo, 'iV', 4) }; });
    this.guns = []; this.skins = new Map(); this.scene = scene; const gm = gearMat(); this.gm = gm; this.models = WEAPONS.map((w) => gunModel(w.id));
    Parts.low = true; const lowM = WEAPONS.map((w) => gunModel(w.id)); Parts.low = false; this.farGuns = []; this.near = [];
    const inst = (m, to) => { const pr = new Parts(); pr.g = [m.body, m.irons, m.mag, m.bolt].filter(Boolean).map((q) => q.clone()); const im = new THREE.InstancedMesh(pr.build(0), gm, MAX + 40); im.frustumCulled = false; im.count = 0; scene.add(im); to.push(im); }; this.models.forEach((m) => inst(m, this.near)); lowM.forEach((m) => inst(m, this.farGuns)); this.guns = this.near;
    const part = (geo) => { const im = new THREE.InstancedMesh(geo, gm, MAX + 40); im.frustumCulled = false; im.count = 0; scene.add(im); return im; }; this.trims = []; this.att = SLOTS.map((s, i) => s.opts.map((_, n) => { if (i === 3 || !hasPart(i, n)) return null; const im = part(attModel(i, n)); this.trims.push(im); return im; })); this.mini = part(attModel(0, 1, true)); this.trims.push(this.mini);
    this.n = 0; this.grab = null; setPoser((a) => this.capture(a));
  }
  /** Real guns in place of the built ones, all at once when their one file is here. */
  adopt(list) { this.unskin(); for (const [w, near, far, at] of list) { if (near) this.near[w].geometry = near; if (far) this.farGuns[w].geometry = far; this.models[w] = { ...this.models[w], ...at }; } }
  /** Real bodies in place of the built ones, everybody at once. */
  async dress(P, gfx) { if (!P) return; await gfx.people(P, this); const body = realBody(P); for (const l of this.lods) { const g = withSuit(onlyOver(l.geo), ghillieSuit(body, l === this.lods[1], PV.GHILLIE * 16)); for (const k of ['position', 'normal', 'color', 'aMat', 'aBone']) l.geo.setAttribute(k, g.attributes[k]); l.geo.setIndex(g.index); } gfx.drop?.(this.lods[0].geo); gfx.drop?.(this.lods[1].geo); for (const l of this.lods) gfx.hold?.(l.geo); this.all = [...this.lods, ...this.real]; this.on = true; }
  begin(frustum, eye) { this.n = 0; for (const l of this.real) l.n = 0; this.fr = frustum; this.eye = eye; for (const l of this.lods) l.n = 0; for (const g of this.near) g.count = 0; for (const g of this.farGuns) g.count = 0; for (const g of this.trims) g.count = 0; for (const g of this.skins.values()) { g.count = 0; if (g.userData.wrap) g.userData.wrap.count = 0; } }
  /** Attachments, on guns close enough to tell. m: the gun's matrix. */
  trim(w, t, m) { const v = attOf(t), pistol = WEAPONS[w].pistol, e = _t.elements, q = m.elements; for (const i of SHOWN) { if (!v[i] || i === 3) continue; const p = attPlace(this.models[w], i, pistol), im = i === 0 && pistol ? this.mini : this.att[i][v[i]]; if (!p || im.count >= MAX + 40) continue; _t.copy(m); if (i === 9) _t.multiply(ROLL); for (let k = 0; k < 3; k++) e[12 + k] = q[k] * p[0] + q[4 + k] * p[1] + q[8 + k] * p[2] + q[12 + k]; im.setMatrixAt(im.count++, _t); } }
  isFar(x, y, z, d) { const e = this.eye; return !!e && (x - e.x) ** 2 + (y - e.y) ** 2 + (z - e.z) ** 2 > d * d; }
  /** Another player's gun in their colours. One set of shapes for each gun and look that is in use. gl: see gunLookOf. t: what is fitted, so a wrap goes round that scope. */
  skinned(w, far, gl, t = 0) {
    const base = (far ? this.farGuns : this.near)[w]; if (!gl) return base;
    const o = gl >= 8 ? coverOptic(this, w, t) : 0, key = `${w}:${far ? 1 : 0}:${gl}:${o}`; let im = this.skins.get(key); if (im) return im;
    const camo = gl % 8, wrap = Math.floor(gl / 8), add = (geo) => { const m = new THREE.InstancedMesh(geo, this.gm, MAX + 40); m.frustumCulled = false; m.count = 0; m.visible = false; this.scene.add(m); return m; };
    let geo = base.geometry; if (GUN_CAMOS[camo]?.[1]) { geo = fine(base.geometry); paint(geo, camo); }
    im = add(geo); im.userData.own = geo !== base.geometry;
    // Others are seen from farther off and lit more dully, so their wrap is thicker and lighter. Far away: fewer, broader blades.
    if (WRAPS[wrap]?.[1] && !WEAPONS[w].melee) im.userData.wrap = add(ghillie({ geometry: base.geometry }, WRAPS[wrap][1], this.gm, 0.085, far ? 80 : 260, far ? 5 : 2.4, 2.2, seenGun(this, w, o, base.geometry)).geometry);
    this.skins.set(key, im); return im;
  }
  unskin() { for (const im of this.skins.values()) { const w = im.userData.wrap; if (w) { this.scene.remove(w); w.geometry.dispose(); } this.scene.remove(im); if (im.userData.own) im.geometry.dispose(); } this.skins.clear(); }
  place(im, m) { im.setMatrixAt(im.count++, m); const w = im.userData.wrap; if (w) w.setMatrixAt(w.count++, m); }
  gunAt(w, x, y, z, yaw, t = 0, tilt = Math.PI / 2, gl = 0) { const far = this.isFar(x, y, z, 12), im = this.skinned(w, far, gl, t); if (im.count >= MAX + 40) return; const c = Math.cos(yaw), s = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt); _m.set(c * ct, -c * st, s, x, st, ct, 0, y, -s * ct, s * st, c, z, 0, 0, 0, 1); this.place(im, _m); if (t && !far) this.trim(w, t, _m); }
  /** A gun lying however it fell. m: its 3x4 in the world. */
  gunIn(w, m, t = 0, gl = 0) { const far = this.isFar(m[3], m[7], m[11], 12), im = this.skinned(w, far, gl, t); if (im.count >= MAX + 40) return; _m.set(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[10], m[11], 0, 0, 0, 1); this.place(im, _m); if (t && !far) this.trim(w, t, _m); }
  /** The pose a body is in right now, in the world, for the fall to start from. Draws nothing. */
  capture(a) { if (!WEAPONS[a.weapon]) return null; const n = this.n, fr = this.fr, o = this.grab = { b: new Float32Array(BONES * 12), g: null, w: a.weapon, box: null, gl: gunLookOf(a.look), real: this.on }; this.n = 0; this.fr = null; try { this.push(a); } finally { this.n = n; this.fr = fr; this.grab = null; } return o; }
  /** a: actor-like record. See actors.js for the fields. */
  push(a) {
    if (this.n >= MAX) return; if (a.rag && a.deadT >= 0 && !this.grab) { const g = a.rag; _sph.center.set(a.rx, a.ry + 0.5, a.rz); if (this.fr && !this.fr.intersectsSphere(_sph)) return; const n = this.n++, D = this.data, q = n * BONES * 12, sk = a.sink || 0; D.set(g.b, q); if (sk) for (let b = 0; b < BONES; b++) D[q + b * 12 + 7] -= sk; this.wear(a, n, this.isFar(a.rx, a.ry, a.rz, 26 * (this.zoom || 1)), false); if (g.gun?.show && !a.noGun) { if (sk) { K.set(g.gun.m); K[7] -= sk; this.gunIn(g.gun.w, K, g.gun.att, g.gun.gl); } else this.gunIn(g.gun.w, g.gun.m, g.gun.att, g.gun.gl); } return; } _sph.center.set(a.rx, a.ry + 0.9, a.rz); if (this.fr && !this.fr.intersectsSphere(_sph)) return;
    const n = this.n++, st = a.stanceV, cr = clamp(st, 0, 1), pr = clamp(st - 1, 0, 1), sp = a.animSpd, ph = a.phase, run = clamp(sp / 5.5, 0, 1);
    const mf = a.animF, ms = a.animS, G0 = gait(sp), move = clamp(sp / 0.6, 0, 1), u0 = ph / TAU - Math.floor(ph / TAU);
    // Walking rides highest over the planted leg; running sinks onto it and floats between steps.
    const bob = -lerp(0.018, -0.035, G0.run) * Math.cos(2 * TAU * (u0 - G0.d / 2)) * move * (1 - pr), breath = Math.sin(performance.now() * 0.0017 + a.id * 2.4) * 0.005 * (1 - move) * (1 - pr);
    let hy = lerp(lerp(0.922, 0.55, cr), 0.19, pr) - bob + breath, hz = lerp(0, 0.12, cr) * (1 - pr) + pr * 0.25; const door = a.seatK === 4; if (door) { hy = 0.55; hz = 0; }
    const flq = Math.min(1, (a.flT ?? 9) / 0.05) * Math.exp(-(a.flT ?? 9) * 9), bend = (a.seatK || !a.dw ? 0 : a.dk === 5 || a.dk === 6 ? 0.34 : a.dk === 7 ? 0.08 : a.dk === 1 ? 0.2 * (ease(0.24, 0.4, a.dkT) - 1.4 * ease(0, 0.24, a.dkT) * (1 - ease(0.24, 0.4, a.dkT))) : 0.1) * (a.dw || 0) * (1 - pr) + flq * 0.2 * (1 - pr); const lean = bend + (door ? -0.1 : lerp(lerp(0.09 + run * 0.2, 0.3, cr), 1.42, pr)), cl = Math.cos(lean), sl = Math.sin(lean), tw = door ? 0.2 : -0.44 * (1 - pr) * (1 - run * 0.4) * (1 - (a.dw || 0) * 0.7) + flq * ((a.id & 1) ? 0.22 : -0.22);
    const ux = 0, uy = cl, uz = -sl, fx = Math.sin(tw), fz = -Math.cos(tw), sway = Math.sin(ph) * 0.05 * run;
    const pelLean = lean * (0.35 + pr * 0.65);
    setBone(PEL, 0, hy, hz, 0, Math.cos(pelLean), -Math.sin(pelLean), sway, 0, -1);
    const cx = 0, cy = hy + 0.09, cz = hz - 0.01; setBone(CHE, cx, cy, cz, ux, uy, uz, fx, lean > 1 ? -0.4 : 0, fz);
    const dw = (a.dw || 0) * (1 - pr * 0.6), pose = dw > 0 && a.dk && !(a.seatK === 1 || a.seatK === 2) ? POSE[a.dk](a.dkT, 1 - cr * 0.35 - pr * 0.6) : 0, sv = a.swapV || 0; const o = CHE * 12, at = (x, y, z, i) => B[o + i * 4] * x + B[o + i * 4 + 1] * y + B[o + i * 4 + 2] * z + B[o + i * 4 + 3];
    const nx = at(0, 0.5, 0, 0), ny = at(0, 0.5, 0, 1), nz = at(0, 0.5, 0, 2), pit = a.pitchV, cp = Math.cos(pit), sp2 = Math.sin(pit);
    if (door) { const h = a.headV || 0, q = Math.cos(h) * cp, v = Math.sin(h) * cp; setBone(HEA, nx, ny, nz, 0.05, 1, sp2 * 0.6, v, sp2, -q); } else { const wl = WEAPONS[a.weapon].pistol || WEAPONS[a.weapon].melee ? 0 : (1 - clamp(a.sprintV, 0, 1)) * (1 - pr * 0.6); setBone(HEA, nx, ny - 0.012 * wl, nz - 0.035 * wl, 0.17 * wl, cp, sp2 - 0.14 * wl, 0, sp2 - 0.1 * wl, -cp); }
    // Legs
    for (let s = -1; s <= 1; s += 2) {
      const u = (u0 + (s < 0 ? 0 : 0.5)) % 1, down = u < G0.d, q = down ? u / G0.d : (u - G0.d) / (1 - G0.d), sw = down ? 1 - 2 * q : -Math.cos(Math.PI * q), air = down ? 0 : Math.sin(Math.PI * q), hx = s * 0.095;
      // sw: +1 the foot is out in front, -1 trailing. The heel comes up at either end of a long stride.
      const lift = (air * (0.06 + G0.run * 0.24) + Math.max(0, Math.abs(sw) - 0.6) * 0.16) * move * (1 - pr), amp = G0.A * move * sideStep(ms), apart = s * 0.11 * Math.abs(ms) * move; // crossing feet pass one ahead of the other
      let tx = s * (0.115 + cr * 0.05) + ms * sw * amp, tz = -mf * sw * amp + apart + (s < 0 ? -0.1 : 0.13) * (1 - clamp(sp, 0, 1)) * (1 + cr * 1.6), ty = 0.09 + lift;
      if (pr > 0) { tx = lerp(tx, s * 0.2, pr); ty = lerp(ty, 0.1, pr); tz = lerp(tz, hz + 0.84 - Math.max(0, sw) * 0.3 * clamp(sp, 0, 1), pr); } const sit = (a.seatK === 1 || a.seatK === 3); if (sit) { tx = s * 0.15; ty = 0.62; tz = -0.52; } if (door) { if (s > 0) { tx = 0.2; ty = 0.5; tz = -0.33; } else { tx = -0.16; ty = 0.1 + (a.footV || 0) * 0.02; tz = -0.4 + (a.footV || 0) * 0.05; } }
      ik(hx, hy - 0.02, hz, tx, ty, tz, LT, LS, s * 0.12 + s * pr, door ? (s > 0 ? 1.4 : 0.5) : sit ? 1 : 0.15 - pr * 0.1, sit ? -0.7 : -1); limb(s < 0 ? THL : THR, s < 0 ? SHL : SHR, hx, hy - 0.02, hz, LT, LS, s * 0.1, 0, -1); const toe = (down ? Math.max(0, -sw - 0.4) * 0.9 : air * (0.25 + G0.run * 0.55) - q * q * 0.3) * move; if (pr > 0.5) setBone(s < 0 ? FOL : FOR, E[0], E[1], E[2], 0, 0.2, -1, s * 0.5, -1, -0.1); else setBone(s < 0 ? FOL : FOR, E[0], E[1], E[2], 0, Math.cos(toe), -Math.sin(toe), s * 0.18, -Math.sin(toe), -Math.cos(toe));
    }
    const hold = (a.seatK === 1 || a.seatK === 2);
    // Gun and arms. The rifle tracks the aim; sprinting carries it across the chest.
    const w = a.wd >= 0 ? a.wd : a.weapon, gm = this.models[w], pistol = !!WEAPONS[w].pistol, vg = a.att && gripOf(attOf(a.att)[2]) === 'vg' && gm.mount.u ? 1 : 0, carry = clamp(a.sprintV, 0, 1), rec = a.recoil * 0.05, rl = a.reloadV || 0, knife = !!WEAPONS[w].melee, jab = knife ? a.recoil : 0;
    let gx = 0.105, gy = ny - (pistol ? -0.045 : 0.045) + sp2 * 0.36, gz = nz - (pistol ? 0.46 : 0.335) * cp + rec; if (pistol) gx = 0.02; gx = lerp(gx, 0.13, carry); gy = lerp(gy, ny - 0.27, carry); gz = lerp(gz, nz - 0.25, carry); gy -= rl * 0.1;
    let ax = -0.0, ay = sp2, az = -cp; if (carry > 0) { ax = lerp(ax, -0.8, carry); ay = lerp(ay, 0.42, carry); az = lerp(az, -0.45, carry); } ay += rl * 0.35; if (pose || sv) { const q = Math.max(dw * (pose === 1 ? 0.75 : 1), sv * 0.8), h = pose === 2 ? 1 : 0.45; gx = lerp(gx, pose === 2 ? 0.17 : 0.12, q); gy = lerp(gy, ny - 0.1 - 0.36 * h, q); gz = lerp(gz, nz - 0.2 - 0.06 * h, q); ax = lerp(ax, -0.5, q); ay = lerp(ay, -0.72, q); az = lerp(az, -0.42, q); } if (door) { gx = 0.17; gy = 0.83; gz = -0.27; ax = -0.86; ay = 0.4; az = -0.3; } if (knife) { ax = -0.12; ay = -0.5 - jab * 0.95; az = -0.9 + jab * 0.5; } { const l = Math.hypot(ax, ay, az); ax /= l; ay /= l; az /= l; }
    const rx = -az, rz = ax, rl2 = Math.hypot(rx, rz) || 1, Rx = rx / rl2, Rz = rz / rl2, Ux = -Rz * ay, Uy = Rz * ax - Rx * az, Uz = Rx * ay; // right, up of the gun
    const pt = (x, y, z, i) => (i === 0 ? gx + Rx * x + Ux * y - ax * z : i === 1 ? gy + Uy * y - ay * z : gz + Rz * x + Uz * y - az * z);
    if (knife) { const u = Math.sin(ph) * run * 0.2; gx = 0.2 - jab * 0.12; gy = ny - 0.3 + sp2 * 0.25 * jab + jab * 0.2 + Math.abs(u) * 0.3; gz = nz - 0.34 - jab * 0.3 + u; }
    for (let s = -1; s <= 1; s += 2) {
      const sx = at(s * 0.2, 0.41, 0, 0), sy = at(s * 0.2, 0.41, 0, 1), sz = at(s * 0.2, 0.41, 0, 2); let hx, hyy, hzz;
      if (s > 0) { hx = pt(0.0, -0.07, 0.045, 0); hyy = pt(0, -0.07, 0.045, 1); hzz = pt(0, -0.07, 0.045, 2); } else { const f = gm.fore, q = rl, f1 = vg ? gm.mount.u[0] - 0.02 : f[1] - 0.05, f2 = lerp(vg ? gm.mount.u[1] + 0.02 : f[2], gm.magAt[2], q); hx = pt(f[0] - 0.02 - q * 0.05, f1 - q * 0.12, f2, 0); hyy = pt(f[0], f1 - q * 0.12, f2, 1); hzz = pt(f[0], f1, f2, 2); if (knife) { hx = -0.17; hyy = ny - 0.27; hzz = nz - 0.33 - Math.sin(ph) * run * 0.2 + jab * 0.12; } }
      let G = null; if (this.on && !hold) { const H = holdOf(w); if (s > 0) G = wristOf(H.r, false); else if (!knife && H.l) { const v = a.att ? gripOf(attOf(a.att)[2]) : '', u = gm.mount.u, on = v && u; G = wristOf(on ? HOLDS[v].l : H.l, true); let oy = on ? u[0] : 0, oz = on ? u[1] : 0; if (rl > 0) { oy -= rl * 0.17; oz += rl * (gm.magAt[2] - G[11] - oz); } hx = pt(G[9], G[10] + oy, G[11] + oz, 0); hyy = pt(G[9], G[10] + oy, G[11] + oz, 1); hzz = pt(G[9], G[10] + oy, G[11] + oz, 2); } if (s > 0) { hx = pt(G[9], G[10], G[11], 0); hyy = pt(G[9], G[10], G[11], 1); hzz = pt(G[9], G[10], G[11], 2); } }
      if (s < 0 && rl > 0 && !knife && !hold) { const c = ((a.reloadT || 0) % 1.5) / 1.5, dip = rl * (ease(0.12, 0.38, c) - ease(0.52, 0.8, c)); hx -= dip * 0.05; hyy -= dip * 0.24; hzz += dip * 0.17; } // the free hand goes to the pouch and back
      const T = hold ? s > 0 ? a.hr : a.hl : null, aw = pose === 2 || (pose === 1 && s > 0) ? dw : 0; if (aw > 0) { const q = s > 0 ? RT : LT3; hx = lerp(hx, nx + q[0], aw); hyy = lerp(hyy, Math.max(0.1, ny + q[1]), aw); hzz = lerp(hzz, nz + q[2], aw); } const lg = aw; if (T) { hx = T[9]; hyy = T[10]; hzz = T[11]; } else if (hold) { hx = s * (a.seatK === 1 ? 0.16 : 0.08); hyy = a.seatK === 1 ? 1.12 : 1.3; hzz = a.seatK === 1 ? -0.4 : -0.42; }
      ik(sx, sy, sz, hx, hyy, hzz, LU, LF, s * 0.75, -1, 0.15); const u = 1 / LF, hb = s < 0 ? HAL : HAR; if (!this.on) { limb(s < 0 ? UAL : UAR, s < 0 ? FAL : FAR, sx, sy, sz, LU, LF, 0, 0.2, -1); setBone(hb, E[0], E[1], E[2], (J[0] - E[0]) * u, (J[1] - E[1]) * u, (J[2] - E[2]) * u, ax, ay, az); } else { // an elbow only bends one way, so its crease says how the sleeve lies
        limb(s < 0 ? UAL : UAR, s < 0 ? FAL : FAR, sx, sy, sz, LU, LF, -Q[0], -Q[1], -Q[2]); if (G) { const o = hb * 12; for (let c = 0; c < 3; c++) { const X = G[c * 3], Y = G[c * 3 + 1], Z = G[c * 3 + 2]; B[o + c] = Rx * X + Ux * Y - ax * Z; B[o + 4 + c] = Uy * Y - ay * Z; B[o + 8 + c] = Rz * X + Uz * Y - az * Z; } B[o + 3] = E[0]; B[o + 7] = E[1]; B[o + 11] = E[2]; if (lg > 0) { for (let c = 0; c < 12; c++) K[c] = B[o + c]; setBone(hb, E[0], E[1], E[2], (J[0] - E[0]) * u, (J[1] - E[1]) * u, (J[2] - E[2]) * u, -s * 0.8, 0.2, -0.6); // letting go of the gun
            for (let c = 0; c < 3; c++) { let l = 0; for (let r = 0; r < 3; r++) { const v = lerp(K[r * 4 + c], B[o + r * 4 + c], lg); B[o + r * 4 + c] = v; l += v * v; } l = 1 / Math.sqrt(l + 1e-9); for (let r = 0; r < 3; r++) B[o + r * 4 + c] *= l; } } } else if (T) { const o = hb * 12; for (let c = 0; c < 3; c++) { B[o + c] = T[c * 3]; B[o + 4 + c] = T[c * 3 + 1]; B[o + 8 + c] = T[c * 3 + 2]; } B[o + 3] = E[0]; B[o + 7] = E[1]; B[o + 11] = E[2]; } else setBone(hb, E[0], E[1], E[2], (J[0] - E[0]) * u, (J[1] - E[1]) * u, (J[2] - E[2]) * u, 0, hold ? -1 : -0.3, hold ? 0 : 1); }
    }
    // Root: world yaw, plus lying along the slope when prone.
    const flat = pr, c = Math.cos(a.ryaw), s2 = Math.sin(a.ryaw); let R0 = c, R1 = 0, R2 = s2, R4 = 0, R5 = 1, R6 = 0, R8 = -s2, R9 = 0, R10 = c;
    if (flat > 0.01) { this.t.normal(a.rx, a.rz, _n); const nX = lerp(0, _n.x, flat), nY = lerp(1, _n.y, flat), nZ = lerp(0, _n.z, flat), l = Math.hypot(nX, nY, nZ); R1 = nX / l; R5 = nY / l; R9 = nZ / l; const d = R2 * R1 + R6 * R5 + R10 * R9; R2 -= R1 * d; R6 -= R5 * d; R10 -= R9 * d; const m = Math.hypot(R2, R6, R10); R2 /= m; R6 /= m; R10 /= m; R0 = R5 * R10 - R9 * R6; R4 = R9 * R2 - R1 * R10; R8 = R1 * R6 - R5 * R2; }
    if (a.vm) { const e = a.vm.elements, c1 = Math.cos(a.vrel), s1 = Math.sin(a.vrel); R0 = e[0] * c1 - e[8] * s1; R1 = e[4]; R2 = e[0] * s1 + e[8] * c1; R4 = e[1] * c1 - e[9] * s1; R5 = e[5]; R6 = e[1] * s1 + e[9] * c1; R8 = e[2] * c1 - e[10] * s1; R9 = e[6]; R10 = e[2] * s1 + e[10] * c1; }
    const by = a.ry - (a.sink || 0); root[0] = R0; root[1] = R1; root[2] = R2; root[3] = a.rx; root[4] = R4; root[5] = R5; root[6] = R6; root[7] = by; root[8] = R8; root[9] = R9; root[10] = R10; root[11] = a.rz;
    const grab = this.grab, D = grab ? grab.b : this.data; let q = n * BONES * 12;
    for (let b = 0; b < BONES; b++) { const i = b * 12; for (let r = 0; r < 3; r++) { const r0 = root[r * 4], r1 = root[r * 4 + 1], r2 = root[r * 4 + 2]; D[q++] = r0 * B[i] + r1 * B[i + 4] + r2 * B[i + 8]; D[q++] = r0 * B[i + 1] + r1 * B[i + 5] + r2 * B[i + 9]; D[q++] = r0 * B[i + 2] + r1 * B[i + 6] + r2 * B[i + 10]; D[q++] = r0 * B[i + 3] + r1 * B[i + 7] + r2 * B[i + 11] + root[r * 4 + 3]; } }
    if (grab) { if (!a.noGun && !hold) { const X = (x, y, z, i) => root[i * 4] * x + root[i * 4 + 1] * y + root[i * 4 + 2] * z; grab.g = new Float32Array(12); for (let i = 0; i < 3; i++) grab.g.set([X(Rx, 0, Rz, i), X(Ux, Uy, Uz, i), X(-ax, -ay, -az, i), X(gx, gy, gz, i) + root[i * 4 + 3]], i * 4); const geo = this.near[w].geometry; if (!geo.boundingBox) geo.computeBoundingBox(); const bb = geo.boundingBox; grab.box = [bb.min.toArray(), bb.max.toArray()]; grab.w = w; } return; }
    const far = this.isFar(a.rx, a.ry, a.rz, 26 * (this.zoom || 1)); this.wear(a, n, far, door);
    // Weapon instance
    if (!a.noGun && !hold) { const gl = gunLookOf(a.look), im = this.skinned(w, far, gl, a.att); { const X = (x, y, z, i) => root[i * 4] * x + root[i * 4 + 1] * y + root[i * 4 + 2] * z; _m.set(X(Rx, 0, Rz, 0), X(Ux, Uy, Uz, 0), X(-ax, -ay, -az, 0), X(gx, gy, gz, 0) + a.rx, X(Rx, 0, Rz, 1), X(Ux, Uy, Uz, 1), X(-ax, -ay, -az, 1), X(gx, gy, gz, 1) + by, X(Rx, 0, Rz, 2), X(Ux, Uy, Uz, 2), X(-ax, -ay, -az, 2), X(gx, gy, gz, 2) + a.rz, 0, 0, 0, 1); this.place(im, _m); if (a.att && !far) this.trim(w, a.att, _m); const mz = gm.muzzle, e = _m.elements; a.mx = e[0] * mz[0] + e[4] * mz[1] + e[8] * mz[2] + e[12]; a.my = e[1] * mz[0] + e[5] * mz[1] + e[9] * mz[2] + e[13]; a.mz = e[2] * mz[0] + e[6] * mz[1] + e[10] * mz[2] + e[14]; a.muzAt = performance.now(); } }
  }
  /** Colours and kit of one soldier. */
  wear(a, n, far, door) {
    const T = TEAM[a.team], rel = a.team === 2 ? 2 : a.team === this.side ? 0 : 1, door4 = door ? ~(1 << (PV.BAND - 1)) : ~0, door9 = door ? ~256 : ~0;
    // Your own side is drawn as dressed. The other side always wears its issue colours, so nobody is mistaken.
    const mine = a.team === this.side, lk = lookOf(a.look), cm = CAMOS[mine ? lk[0] : 0], ca = cm.a || T.a, cb = cm.b || T.b, v = cm.a ? 1 : 0.88 + (a.id % 7) * 0.04, tn = TONES[lk[5]]; if (!this.on) this._row(this.lods[far ? 1 : 0], n, ca, cb, v, cm.p, tn, partMask(a.look, rel) & door4); else { const p = bodyMask(a.look, rel); this._row(this.real[(rel === 2 ? 2 : 0) + (far ? 1 : 0)], n, ca, cb, v, cm.p, tn, p[0] & door9); if (p[1] & 65535) this._row(this.lods[far ? 1 : 0], n, ca, cb, v, cm.p, tn, p[1]); }
  }
  /** One person into one of the draws: bones' row, both cloth colours with the pattern's number, skin, pieces worn. */
  _row(l, n, ca, cb, v, pat, tn, mask) { const ii = l.n++, i3 = ii * 3, A = l.A.array, C = l.B.array, D = l.V.array; l.R.array[ii] = n; for (let i = 0; i < 3; i++) { A[i3 + i] = ca[i] * v; C[i3 + i] = cb[i] * v; D[ii * 4 + i] = tn[i]; } A[i3] += pat * 2; D[ii * 4 + 3] = mask; }
  /** Where the head of the soldier just pushed is, as a matrix. */
  head(M4) { const D = this.data, q = ((this.n - 1) * BONES + HEA) * 12, e = M4.elements; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) e[c * 4 + r] = D[q + r * 4 + c]; e[3] = e[7] = e[11] = 0; e[15] = 1; return M4; }
  end() { if (this.n) this.tex.needsUpdate = true; for (const l of this.on ? this.all : this.lods) { l.geo.instanceCount = l.n; l.m.visible = l.n > 0; if (l.n) l.A.needsUpdate = l.B.needsUpdate = l.R.needsUpdate = l.V.needsUpdate = true; } for (const s of [this.near, this.farGuns, this.trims, [...this.skins.values()].flatMap((m) => (m.userData.wrap ? [m, m.userData.wrap] : [m]))]) for (const g of s) { g.visible = g.count > 0; if (g.count) g.instanceMatrix.needsUpdate = true; } }
}
export { MAX as MAX_SOLDIERS, TAU };
