// The whole roster draws in one call: a rigid-segment soldier posed on the CPU into a bone texture.
import * as THREE from 'three';
import { clamp, lerp, TEAM, TAU } from './core.js';
import { soldierMat, crowdMat, gearMat } from './shaders.js';
import { Parts, M, WEAPONS, gunModel } from './weapons.js';
import { attModel, attPlace, gripOf, hasPart, SHOWN, CANT } from './parts.js';
import { baseOf, holdFor } from './vary.js';
import { V as PV, SLOTS, attOf, lookOf, partMask, bodyMask, CAMOS, SKIN as TONES } from './kit.js';
import { HOLDS } from './holds.js';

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
  // Goggles – more realistic ballistic eye pro: curved dual lenses, frame, nose bridge, foam, strap
  // Main frame (slightly curved wrap)
  p.box(0.152, 0.048, 0.042, 0, 0.140, -0.078, BLK, Y, { bone: gg, b: 0.012 });
  // Left and right lens (dark polycarbonate, slightly recessed)
  for (const s of [-1, 1]) {
    p.box(0.058, 0.036, 0.012, s * 0.036, 0.140, -0.098, [0.04, 0.035, 0.025], M.LENS, { bone: gg, b: 0.004 });
    // subtle outer rim highlight
    p.box(0.062, 0.040, 0.004, s * 0.036, 0.140, -0.092, [0.08, 0.08, 0.08], Y, { bone: gg, b: 0.002 });
  }
  // Nose bridge
  p.box(0.028, 0.022, 0.018, 0, 0.128, -0.092, BLK, Y, { bone: gg, b: 0.006 });
  // Soft foam padding against the face
  p.box(0.148, 0.018, 0.022, 0, 0.132, -0.062, [0.18, 0.16, 0.14], G, { bone: gg, b: 0.008 });
  // Temple arms / strap anchors
  for (const s of [-1, 1]) {
    p.box(0.012, 0.018, 0.055, s * 0.078, 0.140, -0.040, BLK, Y, { bone: gg, b: 0.004, ry: s * 0.15 });
  }
  // Elastic strap around the back of the head
  p.box(0.175, 0.014, 0.155, 0, 0.142, 0.010, BLK, G, { bone: gg, b: 0.005 });
  // small adjustment buckle on the strap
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
  return p.build(0.016);
}

/** Only the pieces worn over a real body: hats, scarf, rig, packs, arm band. */
const OVER = new Set([PV.BOONIE, PV.CAP, PV.BEANIE, PV.HSET, PV.GOG, PV.SHEM, PV.RIG, PV.PACK, PV.RADIO]);
/** Hats and scarves were cut for the built head, which is a little smaller: [size, middle height, up]. */
const WIDER = { [PV.BOONIE]: [1.09, 0.15, 0.006], [PV.CAP]: [1.09, 0.15, 0.006], [PV.BEANIE]: [1.1, 0.15, 0.008], [PV.SHEM]: [1.1, 0, 0], [PV.GOG]: [1.04, 0.138, 0.002], [PV.HSET]: [1.06, 0.1, 0.01] };
function onlyOver(g) { const n = g.attributes.position.count, I = g.index?.array, B = g.attributes.aBone.array, o = new THREE.BufferGeometry(), map = new Map(), idx = []; for (let t = 0; t < (I ? I.length : n); t++) { const i = I ? I[t] : t; if (!OVER.has((B[i] | 0) >> 4)) continue; let j = map.get(i); if (j === undefined) map.set(i, j = map.size); idx.push(j); } for (const k of ['position', 'normal', 'color', 'aMat', 'aBone']) { const a = g.attributes[k], s = a.itemSize, d = new a.array.constructor(map.size * s); for (const [i, j] of map) for (let c = 0; c < s; c++) d[j * s + c] = a.array[i * s + c]; if (k === 'position') for (const [i, j] of map) { const w = WIDER[(B[i] | 0) >> 4]; if (w) { d[j * 3] *= w[0]; d[j * 3 + 1] = (d[j * 3 + 1] - w[1]) * w[0] + w[1] + w[2]; d[j * 3 + 2] *= w[0]; } } o.setAttribute(k, new THREE.BufferAttribute(d, s, a.normalized)); } o.setIndex(new THREE.BufferAttribute(new Uint16Array(idx), 1)); return o; }
/** A hold from holds.js as the hand's bone in the gun's space: three columns, then the wrist. */
const holdC = new Map();
function wristOf(h, left) { let o = holdC.get(h); if (o) return o; const [x, y, z, w] = h.q, c = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)], W = [0, 0.0734, -0.00205]; o = new Float32Array(12); o.set(c); for (let k = 0; k < 3; k++) o[9 + k] = h.t[k] + c[k] * W[0] * (left ? -1 : 1) + c[3 + k] * W[1] + c[6 + k] * W[2]; holdC.set(h, o); return o; }

// --- tiny allocation-free pose maths, in the soldier's own space (feet at origin, -Z forward)
const B = new Float32Array(BONES * 12), root = new Float32Array(12);
/** What the hands do for each action (DID in actors.js), from the root of the neck: x across, y up, z back. t: seconds into it, k: how high the body stands. */
const RT = new Float32Array(3), LT3 = new Float32Array(3), at3 = (o, x, y, z) => { o[0] = x; o[1] = y; o[2] = z; }, ease = (a, b, t) => { const q = clamp((t - a) / (b - a), 0, 1); return q * q * (3 - 2 * q); };
const POSE = [null,
  (t, k) => { const w = ease(0, 0.24, t), f = ease(0.24, 0.4, t), d = ease(0.42, 0.72, t); at3(RT, lerp(lerp(0.2, 0.4, w), lerp(0.16, 0.06, d), f), lerp(lerp(-0.3, 0.12, w), lerp(0.1, -0.4, d), f), lerp(lerp(-0.25, 0.2, w), lerp(-0.52, -0.3, d), f)); return 1; }, // over the shoulder; the other hand keeps the rifle
  (t) => { const a = t * 7.5; at3(LT3, -0.03, -0.3, -0.36); at3(RT, 0.03 + Math.cos(a) * 0.075, -0.27 + Math.sin(a) * 0.08, -0.33 - Math.cos(a) * 0.05); return 2; }, // round and round the forearm
  (t) => { const b = Math.max(0, Math.sin(t * 5)); at3(RT, 0.03 + 0.05 * (1 - b), lerp(-0.2, 0.045, b), lerp(-0.3, -0.17, b)); at3(LT3, -0.1, -0.3, -0.3); return 2; },
  (t) => { const q = ease(0.15, 0.7, t % 1.9), p = ease(0.95, 1.1, t % 1.9) - ease(1.15, 1.4, t % 1.9); at3(RT, 0.07, lerp(-0.42, -0.24, q), -0.27 + p * 0.06 - (1 - q) * 0.08); at3(LT3, -0.1, -0.22 - p * 0.03, -0.24 - (1 - q) * 0.05); return 2; }, // a plate up into the vest, then a pat
  (t, k) => { const q = Math.sin(t * 6.4), y = -0.62 * k; at3(RT, 0.17, y + q * 0.09, -0.44); at3(LT3, -0.17, y - q * 0.09, -0.44); return 2; }, // stacking and patting down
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
     
    const sm = soldierMat(this.tex); this.lods = [g, make(true)].map((geo) => { const m = new THREE.Mesh(geo, sm); m.frustumCulled = false; scene.add(m); return { geo, m, iA: null, n: 0, A: geo.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3)).attributes.iA, B: geo.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3)).attributes.iB, R: geo.attributes.iRow, V: geo.setAttribute('iV', new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4)).attributes.iV }; });
    // (rest of constructor and methods remain unchanged – truncated for this edit focus)
  }
}
