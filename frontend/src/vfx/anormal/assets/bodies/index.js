/**
 * Detached & Impact White-Box Effect Bodies (Layer 3 — Indexed 0..6, ZERO hardcoded RGB!)
 * Every body writes strictly to `IndexSurface` (`lv 1..6`, `flowXY`, `light`) and returns
 * standard telemetry `{ impact, energy, headX, headY }`.
 * Wire ANY Palette, Element, or Trait onto them for instant real-time rendering & DSP audio!
 */
import { clamp, easeOutCubic, fbm2, lerp, smoothstep } from "../../core/math.js";

const outExpo = t => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp(t)));
const inCubic = t => Math.pow(clamp(t), 3);

function drawGlint(surf, cx, cy, ax, ay) {
  const ix = Math.round(ax), iy = Math.round(ay);
  for (let d = 1; d <= ix; d++) {
    const lv = d < ix * 0.35 ? 6 : (d < ix * 0.72 ? 5 : 3);
    surf.put(cx + d, cy, lv); surf.put(cx - d, cy, lv);
  }
  for (let d = 1; d <= iy; d++) {
    const lv = d < iy * 0.35 ? 6 : (d < iy * 0.72 ? 5 : 3);
    surf.put(cx, cy + d, lv); surf.put(cx, cy - d, lv);
  }
  if (ix >= 1 || iy >= 1) surf.put(cx, cy, 6);
}

// 1. DIMENSIONAL SLASH (离体次元斩击 — 3 rapid arcs + jagged reality rift!)
export const dimensionalSlash = {
  id: "dimensional_slash",
  type: "body",
  archetype: "detached",
  name: "次元斩击",
  description: "三连高速斩弧后引爆空间裂口与缓慢愈合，白模分级可自由接色板与特性",
  durationSec: 1.35,
  defaultPalette: "azure",
  audio: { material: "steel" },
  draw(surf, t) {
    const CX = surf.w * 0.5, CY = surf.h * 0.5;
    const slashes = [
      { s: 0.12, a: 0.055, h: 0.05, d: 0.20, cx: CX - 4, cy: CY + 2, rx: 44, ry: 25, rot: -0.62, a0: -2.15, a1: 0.75, w: 15 },
      { s: 0.24, a: 0.055, h: 0.05, d: 0.20, cx: CX + 4, cy: CY - 2, rx: 44, ry: 24, rot: 0.68, a0: -2.05, a1: 0.85, w: 16 },
      { s: 0.36, a: 0.065, h: 0.06, d: 0.22, cx: CX, cy: CY, rx: 48, ry: 28, rot: -0.26, a0: -2.35, a1: 0.95, w: 19 }
    ];

    if (t > 0.02 && t < 0.15) {
      const u = clamp((t - 0.02) / 0.13);
      drawGlint(surf, CX, CY, 14 * Math.sin(u * Math.PI), 8 * Math.sin(u * Math.PI));
    }

    for (const sl of slashes) {
      const lt = t - sl.s, tot = sl.a + sl.h + sl.d;
      if (lt <= 0 || lt >= tot) continue;
      const headU = outExpo(lt / sl.a);
      const tailU = lt <= sl.a + sl.h ? 0 : smoothstep((lt - sl.a - sl.h) / sl.d);
      if (headU - tailU < 0.02) continue;
      const cr = Math.cos(sl.rot), sr = Math.sin(sl.rot);
      const steps = 64;
      for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        const u = lerp(tailU, headU, f);
        const ang = lerp(sl.a0, sl.a1, u);
        const lx = Math.cos(ang) * sl.rx, ly = Math.sin(ang) * sl.ry;
        const px0 = sl.cx + lx * cr - ly * sr, py0 = sl.cy + lx * sr + ly * cr;
        const dx = px0 - sl.cx, dy = py0 - sl.cy, dl = Math.hypot(dx, dy) || 1;
        const nx = dx / dl, ny = dy / dl;
        const halfW = sl.w * 0.5 * (1 - 0.62 * tailU) * Math.pow(Math.sin(f * Math.PI), 0.65) * (0.65 + 0.5 * f);
        if (halfW < 0.6) continue;
        const samps = Math.max(3, Math.ceil(halfW * 2.2));
        for (let j = 0; j <= samps; j++) {
          const k = (j / samps) * 2 - 1;
          const distOut = (1 - k) * halfW;
          const lv = distOut <= 1.6 && f > 0.2 && tailU < 0.55 ? 6 : (distOut <= halfW * 0.48 ? 5 : (k > -0.15 ? 4 : (k > -0.65 ? 3 : 2)));
          surf.put(px0 + nx * (k * halfW), py0 + ny * (k * halfW), lv, nx, ny);
        }
        if (i % 10 === 0) surf.addLight(px0, py0, halfW + 4, 0.22 * (1 - tailU * 0.7));
      }
    }

    // Spatial Rift Tear (0.56..1.22s)
    if (t >= 0.56 && t < 1.22) {
      const age = t - 0.56;
      const openU = age < 0.07 ? outExpo(age / 0.07) : 1.0;
      const closeU = age < 0.28 ? 0 : smoothstep((age - 0.28) / 0.34);
      const halfLen = lerp(50, 8, closeU) * openU;
      const maxHalfW = lerp(12, 0.6, closeU) * openU;
      const ca = Math.cos(-0.26), sa = Math.sin(-0.26);
      if (maxHalfW >= 0.7) {
        const pad = Math.ceil(halfLen + 8);
        for (let y = Math.max(3, Math.floor(CY - pad)); y <= Math.min(surf.h - 4, Math.ceil(CY + pad)); y++) {
          for (let x = Math.max(3, Math.floor(CX - pad)); x <= Math.min(surf.w - 4, Math.ceil(CX + pad)); x++) {
            const dx = x - CX, dy = y - CY;
            const u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
            if (Math.abs(u) > halfLen) continue;
            const uf = Math.abs(u) / Math.max(1, halfLen);
            const jag = (fbm2(u * 0.16 + 4.2, (v >= 0 ? 1.7 : 9.3) + age * 2.5, 9) - 0.48) * 5.8;
            const lw = Math.max(0, maxHalfW * Math.pow(1 - uf * uf, 0.78) + jag);
            const av = Math.abs(v);
            if (av > lw + 2.2) continue;
            const sgn = v >= 0 ? 1 : -1;
            const lv = av < lw * 0.54 && closeU < 0.7 ? 1 : (av < lw * 0.78 ? 6 : (av < lw + 0.8 ? 4 : 2));
            surf.put(x, y, lv, -sa * sgn, ca * sgn);
          }
        }
        surf.addLight(CX, CY, 26 * (1 - closeU * 0.5), 0.7 * (1 - closeU));
      }
      if (age < 0.24) {
        const pop = Math.sin(clamp(age / 0.24) * Math.PI);
        drawGlint(surf, CX, CY, 30 * pop, 20 * pop);
      }
    }

    surf.addDarkRim(3);
    let impact = 0;
    if (t >= 0.56 && t < 0.68) impact = 1 - (t - 0.56) / 0.12;
    else if (t >= 0.36 && t < 0.43) impact = 0.65 * (1 - (t - 0.36) / 0.07);
    const energy = clamp((t >= 0.12 && t < 1.08 ? 0.65 : 0.15) + impact * 0.8);
    return { impact, energy, headX: CX, headY: CY, width: 18, maxWidth: 24, erode: clamp((t - 0.8) / 0.5), length: 90, head: clamp(t / 0.6) };
  }
};

// 2. BLACK HOLE SINGULARITY (离体黑洞奇点 — tilted accretion disk + collapse ring!)
export const blackHole = {
  id: "black_hole",
  type: "body",
  archetype: "detached",
  name: "黑洞奇点",
  description: "倾斜吸积盘旋流 + 引力透镜光环 + 终末奇点坍缩冲击波",
  durationSec: 1.60,
  defaultPalette: "amethyst",
  audio: { material: "gravity" },
  draw(surf, t) {
    const CX = surf.w * 0.5, CY = surf.h * 0.5;
    const TILT = -0.36, COS_T = Math.cos(-TILT), SIN_T = Math.sin(-TILT), SQUASH = 0.29;
    let horizonR = 0, diskScale = 0, diskPower = 0;
    if (t < 0.28) { const u = smoothstep(t / 0.28); horizonR = lerp(2, 10, u); diskScale = lerp(0.35, 0.78, u); diskPower = lerp(0.2, 0.65, u); }
    else if (t < 0.50) { const u = outExpo((t - 0.28) / 0.22); horizonR = lerp(10, 15.5, u); diskScale = lerp(0.78, 1.0, u); diskPower = lerp(0.65, 1.0, u); }
    else if (t < 1.12) { horizonR = 15.5; diskScale = 1.0; diskPower = 1.0; }
    else if (t < 1.24) { const u = inCubic((t - 1.12) / 0.12); horizonR = lerp(16, 0, u); diskScale = lerp(1.05, 0.05, u); diskPower = lerp(1.0, 0.25, u); }

    if (t < 1.24 && horizonR > 0.5) {
      const outerR = 46 * diskScale, innerR = Math.max(horizonR * 1.04, 3.5), lensOuter = horizonR * 1.65 + 2 * diskScale;
      const y0 = Math.max(3, Math.floor(CY - outerR - 3)), y1 = Math.min(surf.h - 4, Math.ceil(CY + outerR + 3));
      const x0 = Math.max(3, Math.floor(CX - outerR - 3)), x1 = Math.min(surf.w - 4, Math.ceil(CX + outerR + 3));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const dx = x - CX, dy = y - CY, rS = Math.hypot(dx, dy) || 1;
          const u = dx * COS_T - dy * SIN_T, v = dx * SIN_T + dy * COS_T, vD = v / SQUASH, rD = Math.hypot(u, vD);
          const doppler = clamp(-u / Math.max(12, outerR * 0.72), -1, 1);
          const fx = (-dy / rS) * 0.7 - (dx / rS) * 0.7, fy = (dx / rS) * 0.7 - (dy / rS) * 0.7;

          let diskVal = 0;
          if (rD >= innerR * 0.88 && rD <= outerR) {
            const rn = clamp((rD - innerR) / Math.max(4, outerR - innerR));
            const env = Math.sin(clamp(rn * 1.15) * Math.PI) * Math.pow(1 - rn, 0.55);
            const th = Math.atan2(vD, u);
            const ph = th + 18 * Math.pow(Math.max(8, rD) / 14, -1.45) * t;
            const spiral = (Math.sin(ph * 3 + rD * 0.24) * 0.5 + 0.5) * 0.55 + 0.45;
            const n = fbm2(Math.cos(ph) * 1.7 + rD * 0.08, Math.sin(ph) * 1.7 + t * 0.9, 5);
            diskVal = env * spiral * (0.7 + 0.5 * n) * diskPower;
            if (rD < innerR + 5) diskVal += (1 - (rD - innerR) / 5) * 0.42 * diskPower;
          }
          let lensVal = 0;
          if (diskPower > 0.2 && rS >= horizonR * 0.96 && rS <= lensOuter) {
            const polar = Math.pow(Math.abs(v) / rS, 0.75);
            const bt = (rS - horizonR * 0.98) / Math.max(2, lensOuter - horizonR * 0.98);
            lensVal = Math.sin(clamp(bt) * Math.PI) * Math.pow(1 - bt, 0.65) * (0.35 + 0.65 * polar) * diskPower;
          }

          if (v >= 0 && diskVal > 0.16) {
            const h = clamp(diskVal * 0.95 + doppler * 0.28);
            surf.put(x, y, h > 0.85 ? 6 : (h > 0.65 ? 5 : (h > 0.46 ? 4 : (h > 0.30 ? 3 : 2))), fx, fy);
          } else if (rS < horizonR) {
            surf.put(x, y, 1, fx, fy);
          } else {
            const comb = Math.max(diskVal, lensVal);
            if (comb > 0.15) {
              const h = clamp(comb * 0.92 + doppler * 0.24);
              surf.put(x, y, h > 0.86 ? 6 : (h > 0.66 ? 5 : (h > 0.46 ? 4 : (h > 0.30 ? 3 : 2))), fx, fy);
            }
          }
        }
      }
      surf.addLight(CX - 16 * diskScale, CY + 5 * diskScale, 20 * diskScale, 0.65 * diskPower);
    } else if (t >= 1.24 && t < 1.56) {
      const age = t - 1.24, u = age / 0.32;
      const rad = lerp(4, 50, easeOutCubic(u)), halfT = Math.max(0.8, lerp(2.8, 0.7, u));
      for (let y = Math.max(3, Math.floor(CY - rad - 4)); y <= Math.min(surf.h - 4, Math.ceil(CY + rad + 4)); y++) {
        for (let x = Math.max(3, Math.floor(CX - rad - 4)); x <= Math.min(surf.w - 4, Math.ceil(CX + rad + 4)); x++) {
          const dx = x - CX, dy = y - CY, d = Math.hypot(dx, dy) || 1;
          if (Math.abs(d - rad) <= halfT) {
            if (u > 0.32 && fbm2(x * 0.15 + u * 2, y * 0.15, 7) < (u - 0.32) * 1.25) continue;
            surf.put(x, y, u < 0.28 ? 6 : (u < 0.6 ? 5 : 4), dx / d, dy / d);
          }
        }
      }
      if (age < 0.20) drawGlint(surf, CX, CY, 22 * (1 - age / 0.2), 22 * (1 - age / 0.2));
    }

    const impact = (t >= 1.24 && t < 1.38) ? (1 - (t - 1.24) / 0.14) : 0;
    return { impact, energy: clamp(diskPower * 0.75 + impact), headX: CX, headY: CY, width: 20, maxWidth: 26, erode: clamp((t - 1.2) / 0.35), length: 80, head: clamp(t / 1.24) };
  }
};

// 3. NUCLEAR PLUME (离体核爆蘑菇云 — metaball billowing plume + Mach ring!)
export const nuclearPlume = {
  id: "nuclear_plume",
  type: "body",
  archetype: "detached",
  name: "核爆蘑菇云",
  description: "压缩种子 → 马赫冲击环 → 7 团对流蘑菇云升腾与冷却灰烬消散",
  durationSec: 1.65,
  defaultPalette: "crimson",
  audio: { material: "blast" },
  draw(surf, t) {
    const CX = surf.w * 0.5, GND = surf.h * 0.82;
    if (t >= 0.04 && t < 0.18) {
      const u = (t - 0.04) / 0.14;
      const r = lerp(10, 2.5, inCubic(u));
      surf.disk(CX, GND - 4, r * 1.4, 4); surf.disk(CX, GND - 4, r, 6);
      drawGlint(surf, CX, GND - 4, lerp(4, 18, u), lerp(2, 10, u));
    }
    let impact = 0;
    if (t >= 0.18 && t < 1.60) {
      const age = t - 0.18, u = age / 1.42;
      if (age < 0.18) impact = 1 - age / 0.18;
      if (age < 0.48) {
        const ru = age / 0.48, rx = lerp(10, 56, easeOutCubic(ru)), ry = rx * 0.24, th = lerp(4.2, 1.0, ru);
        for (let y = Math.max(3, Math.floor(GND - ry - th)); y <= Math.min(surf.h - 4, Math.ceil(GND + ry + th)); y++) {
          for (let x = Math.max(3, Math.floor(CX - rx - th)); x <= Math.min(surf.w - 4, Math.ceil(CX + rx + th)); x++) {
            const d = Math.hypot((x - CX) / rx, (y - GND) / ry);
            if (Math.abs(d - 1) * rx <= th) {
              if (ru > 0.35 && fbm2(x * 0.14 + ru * 3, y * 0.14, 11) < (ru - 0.35) * 1.3) continue;
              surf.put(x, y, ru < 0.25 ? 6 : (ru < 0.55 ? 5 : 3), (x - CX) / rx, -0.2);
            }
          }
        }
      }
      const riseU = easeOutCubic(clamp(age / 0.65));
      const fadeU = age > 0.96 ? smoothstep((age - 0.96) / 0.46) : 0;
      const cool = smoothstep(clamp((age - 0.42) / 0.95));
      const capY = lerp(GND - 10, 38, riseU);
      const capW = lerp(14, 36, outExpo(clamp(age / 0.42))) * (1 - fadeU * 0.2);
      const stemW = lerp(15, 8.5, riseU) * (1 - fadeU * 0.35);
      const lobes = [
        [CX, capY - 6, capW * 0.54, 1.15], [CX - capW * 0.52, capY + 2, capW * 0.44, 1.0],
        [CX + capW * 0.52, capY + 2, capW * 0.44, 1.0], [CX - capW * 0.26, capY - 12, capW * 0.45, 1.05],
        [CX + capW * 0.26, capY - 12, capW * 0.45, 1.05], [CX - lerp(11, 24, riseU), GND - 3, 11 * (1 - fadeU * 0.4), 0.85],
        [CX + lerp(11, 24, riseU), GND - 3, 11 * (1 - fadeU * 0.4), 0.85]
      ];
      const yMin = Math.max(3, Math.floor(capY - capW * 0.9 - 4)), yMax = Math.min(surf.h - 4, Math.ceil(GND + 6));
      const xMin = Math.max(3, Math.floor(CX - capW - 12)), xMax = Math.min(surf.w - 4, Math.ceil(CX + capW + 12));
      for (let y = yMin; y <= yMax; y++) {
        for (let x = xMin; x <= xMax; x++) {
          let fVal = 0;
          for (const [lx, ly, lr, lw] of lobes) {
            const d2 = (x - lx) * (x - lx) + (y - ly) * (y - ly);
            fVal += ((lr * lr) / (d2 + 18)) * lw;
          }
          if (y >= capY && y <= GND) {
            const sy = (y - capY) / Math.max(1, GND - capY);
            const dxS = Math.abs(x - CX) / Math.max(1, stemW * (0.85 + 0.45 * sy * sy));
            if (dxS < 1.35) fVal = Math.max(fVal, (1.35 - dxS) * 1.15);
          }
          const n = fbm2(x * 0.11, y * 0.11 + t * 2.8, 13);
          if (fVal * (0.7 + 0.56 * n) - fadeU * 0.95 < 0.72) continue;
          const nearCore = Math.hypot((x - CX) / Math.max(8, capW * 0.75), (y - (capY + 4)) / Math.max(8, capW * 0.45));
          const heat = clamp((1.15 - nearCore * 0.65 + (y > capY && Math.abs(x - CX) < stemW * 0.55 ? 0.55 : 0)) * (0.65 + 0.55 * n) - cool * 0.68);
          const lv = heat > 0.84 ? 6 : (heat > 0.64 ? 5 : (heat > 0.46 ? 4 : (heat > 0.30 ? 3 : (heat > 0.16 ? 2 : 1))));
          surf.put(x, y, lv, y < capY + 8 ? (x < CX ? -0.8 : 0.8) : 0, -0.85);
        }
      }
      surf.addLight(CX, capY + 4, 34 * (1 - cool * 0.5), (0.95 - cool * 0.6) * (1 - fadeU));
      if (age < 0.2) drawGlint(surf, CX, GND - 8, 36 * (1 - age / 0.2), 22 * (1 - age / 0.2));
    }
    return { impact, energy: clamp((t >= 0.18 && t < 1.4 ? 0.78 : 0.2) + impact), headX: CX, headY: GND - 10, width: 26, maxWidth: 36, erode: clamp((t - 1.0) / 0.6), length: 100, head: clamp(t / 0.35) };
  }
};

// 4. HIT BURST (通用白模受击爆发 — can be standalone OR chained via On-Hit!)
export const hitBurst = {
  id: "hit_burst",
  type: "body",
  archetype: "impact",
  name: "十字受击爆发",
  description: "高爆发短促受击反馈（0.45s），适合直接连在主体/斩击的命中触发口",
  durationSec: 0.50,
  defaultPalette: "aurum",
  audio: { material: "glass" },
  draw(surf, t) {
    const CX = surf.w * 0.5, CY = surf.h * 0.5;
    const u = clamp(t / 0.46);
    if (t >= 0.46) return { impact: 0, energy: 0, headX: CX, headY: CY, width: 4, maxWidth: 16, erode: 1, length: 24, head: 1 };
    const pop = outExpo(clamp(t / 0.08));
    const fade = smoothstep(clamp((u - 0.32) / 0.68));

    // Shattered directional impact star + expanding broken shock ring
    const rad = lerp(4, 34, easeOutCubic(u));
    const th = Math.max(0.7, lerp(3.4, 0.7, u));
    for (let y = Math.max(3, Math.floor(CY - rad - 4)); y <= Math.min(surf.h - 4, Math.ceil(CY + rad + 4)); y++) {
      for (let x = Math.max(3, Math.floor(CX - rad - 4)); x <= Math.min(surf.w - 4, Math.ceil(CX + rad + 4)); x++) {
        const dx = x - CX, dy = y - CY, d = Math.hypot(dx, dy) || 1;
        if (Math.abs(d - rad) <= th) {
          if (u > 0.2 && fbm2(x * 0.2 + u * 4, y * 0.2, 29) < (u - 0.18) * 1.45) continue;
          surf.put(x, y, u < 0.25 ? 6 : (u < 0.55 ? 5 : 3), dx / d, dy / d);
        }
      }
    }
    // 8 sharp radial impact spikes
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + 0.22;
      const r0 = lerp(2, 16, easeOutCubic(u));
      const r1 = r0 + lerp(18, 4, fade) * (k % 2 === 0 ? 1.15 : 0.75);
      surf.line(CX + Math.cos(a) * r0, CY + Math.sin(a) * r0, CX + Math.cos(a) * r1, CY + Math.sin(a) * r1, u < 0.35 ? 6 : 4);
    }
    if (u < 0.45) {
      surf.disk(CX, CY, lerp(9, 1, u / 0.45), 6);
      drawGlint(surf, CX, CY, 30 * pop * (1 - u / 0.45), 18 * pop * (1 - u / 0.45));
    }
    surf.addDarkRim(3);
    surf.addLight(CX, CY, 22 * (1 - fade), 0.85 * (1 - fade));
    const impact = t < 0.14 ? (1 - t / 0.14) : 0;
    return { impact, energy: 1 - fade, headX: CX, headY: CY, width: 16, maxWidth: 20, erode: fade, length: 48, head: pop };
  }
};

// @section helper:drawPixelSword | 绘制任意角度与长度的像素长剑白模（剑尖 lv=6、剑身 lv=4..5、剑格 lv=3）
function drawPixelSword(surf, cx, cy, angle, len, halfW, alphaScale = 1, fx = 0, fy = 0) {
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const nx = -sa, ny = ca;
  const tipLen = len * 0.62;
  const hiltLen = len * 0.38;
  const steps = Math.max(8, Math.ceil(len * 1.4));
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const d = lerp(-hiltLen, tipLen, u);
    const px = cx + ca * d, py = cy + sa * d;
    let w = halfW;
    let lv = 4;
    if (u > 0.78) {
      w = Math.max(0.5, halfW * (1 - (u - 0.78) / 0.22));
      lv = u > 0.88 ? 6 : 5;
    } else if (u < 0.20) {
      w = Math.max(0.6, halfW * 0.75);
      lv = 2;
    } else if (u >= 0.20 && u <= 0.28) {
      // 十字剑格
      const guardHalf = halfW * 2.4;
      const gs = Math.ceil(guardHalf * 2);
      for (let g = 0; g <= gs; g++) {
        const gu = (g / gs) * 2 - 1;
        surf.put(px + nx * gu * guardHalf, py + ny * gu * guardHalf, Math.round(3 * alphaScale) || 2, fx, fy);
      }
      continue;
    } else {
      lv = 5;
    }
    const ws = Math.max(1, Math.ceil(w * 2));
    for (let j = 0; j <= ws; j++) {
      const k = (j / ws) * 2 - 1;
      const edgeLv = Math.abs(k) < 0.45 ? Math.min(6, lv + 1) : lv;
      const finalLv = Math.max(1, Math.round(edgeLv * alphaScale));
      surf.put(px + nx * k * w, py + ny * k * w, finalLv, fx, fy);
    }
  }
}

// 5. SWORD ARRAY (炼金万剑阵 — 扇弧悬停列阵 -> 交错俯冲齐射贯穿)
export const swordArray = {
  id: "sword_array",
  type: "body",
  archetype: "detached",
  name: "炼金万剑阵",
  description: "7柄光剑按扇弧列阵悬停后交错俯冲齐射贯穿目标，附带碎芒与高频剑鸣",
  durationSec: 1.05,
  defaultPalette: "aurum",
  audio: { material: "steel" },
  audioFx(L, R, ctx) {
    // @section audio:chime | 悬停列阵与齐射期间的阶梯钢刃共鸣泛音簇
    const TWO_PI = Math.PI * 2;
    const ratios = [1, 2.32, 3.74, 5.18];
    const cueTimes = [0.08, 0.16, 0.24, 0.40, 0.52, 0.64];
    for (let c = 0; c < cueTimes.length; c++) {
      const t0 = cueTimes[c];
      const isVolley = c >= 3;
      const baseHz = isVolley ? 1320 + c * 95 : 1780 + c * 140;
      const pan = ((c % 3) - 1) * 0.45;
      const gL = (isVolley ? 0.14 : 0.08) * Math.cos(((pan + 1) * Math.PI) / 4) * 1.41;
      const gR = (isVolley ? 0.14 : 0.08) * Math.sin(((pan + 1) * Math.PI) / 4) * 1.41;
      const s0 = Math.floor(t0 * ctx.sr);
      const len = Math.floor((isVolley ? 0.28 : 0.16) * ctx.sr);
      for (let i = 0; i < len; i++) {
        const idx = s0 + i;
        if (idx < 0 || idx >= L.length) continue;
        const t = i / ctx.sr;
        const atk = Math.min(1, i / 24);
        let v = 0;
        for (let k = 0; k < ratios.length; k++) {
          v += Math.sin(TWO_PI * baseHz * ratios[k] * t) * Math.exp(-t * (10 + k * 5)) / (1 + k * 1.1);
        }
        L[idx] += v * atk * gL;
        R[idx] += v * atk * gR;
      }
    }
  },
  draw(surf, t) {
    const CX = surf.w * 0.5, CY = surf.h * 0.5;
    if (t >= 1.02) {
      return { impact: 0, energy: 0, headX: CX, headY: CY, width: 8, maxWidth: 20, erode: 1, length: 40, head: 1 };
    }
    const swords = [
      { ox: -28, oy: -26, delay: 0.02, fireAt: 0.34, ang: 0.72 },
      { ox: -18, oy: -32, delay: 0.06, fireAt: 0.40, ang: 0.94 },
      { ox: -7,  oy: -36, delay: 0.10, fireAt: 0.46, ang: 1.24 },
      { ox: 4,   oy: -36, delay: 0.13, fireAt: 0.52, ang: 1.56 },
      { ox: 15,  oy: -33, delay: 0.16, fireAt: 0.58, ang: 1.88 },
      { ox: 25,  oy: -28, delay: 0.19, fireAt: 0.62, ang: 2.16 },
      { ox: 33,  oy: -21, delay: 0.22, fireAt: 0.66, ang: 2.38 },
    ];
    let activeCount = 0;
    let maxImpact = 0;
    let leadX = CX, leadY = CY;

    // @section draw:hover_and_volley | 扇弧显形悬停与交错齐射贯穿
    for (let s = 0; s < swords.length; s++) {
      const sw = swords[s];
      if (t < sw.delay) continue;
      const sx = CX + sw.ox, sy = CY + sw.oy;
      const tx = CX + sw.ox * 0.22, ty = CY + 14 + (s % 2 === 0 ? -4 : 4);
      const aimAng = Math.atan2(ty - sy, tx - sx);

      if (t < sw.fireAt) {
        const appear = outExpo(clamp((t - sw.delay) / 0.12));
        const bob = Math.sin((t - sw.delay) * 14 + s) * 1.4;
        drawPixelSword(surf, sx, sy + bob, aimAng, 18 * appear, 1.5, appear * 0.9, Math.cos(aimAng) * 0.2, Math.sin(aimAng) * 0.2);
        if (t - sw.delay < 0.14) {
          drawGlint(surf, sx, sy, 5 * (1 - (t - sw.delay) / 0.14), 5 * (1 - (t - sw.delay) / 0.14));
        }
        activeCount++;
      } else {
        const ft = t - sw.fireAt;
        if (ft < 0.18) {
          const u = outExpo(ft / 0.14);
          const px = lerp(sx, tx + Math.cos(aimAng) * 14, u);
          const py = lerp(sy, ty + Math.sin(aimAng) * 14, u);
          const fx = Math.cos(aimAng), fy = Math.sin(aimAng);
          // 速度拉丝拖尾
          for (let tr = 1; tr <= 6; tr++) {
            const tu = clamp(u - tr * 0.08);
            const rx = lerp(sx, tx, tu), ry = lerp(sy, ty, tu);
            surf.put(rx, ry, tr < 3 ? 5 : 3, fx, fy);
          }
          drawPixelSword(surf, px, py, aimAng, 20, 1.6, 1 - ft * 2.2, fx, fy);
          surf.addLight(px, py, 7, 0.35 * (1 - ft / 0.18));
          leadX = px; leadY = py;
          activeCount++;
          if (ft >= 0.05 && ft < 0.13) {
            maxImpact = Math.max(maxImpact, 1 - Math.abs(ft - 0.08) / 0.05);
          }
        } else if (ft < 0.34) {
          // @section draw:slash_mark | 落点十字碎芒消散
          const du = (ft - 0.18) / 0.16;
          drawGlint(surf, tx, ty, 12 * (1 - du), 8 * (1 - du));
          activeCount++;
        }
      }
    }

    surf.addDarkRim(3);
    const erode = clamp((t - 0.74) / 0.28);
    const energy = clamp((activeCount > 0 ? 0.55 : 0.1) + maxImpact * 0.45) * (1 - erode * 0.7);
    return { impact: maxImpact, energy, headX: leadX, headY: leadY, width: 16, maxWidth: 22, erode, length: 76, head: clamp(t / 0.65) };
  }
};

// 6. IAI CROSS SLASH (居合十字绝斩 — 极速微光拔刀 -> 双轨交叉绝斩 -> 延迟裂爆)
export const iaiCrossSlash = {
  id: "iai_cross_slash",
  type: "body",
  archetype: "detached",
  name: "居合十字绝斩",
  description: "极速蓄光微闪后切出两道交叉锐利刀光，中心延迟爆裂",
  durationSec: 0.95,
  defaultPalette: "azure",
  audio: { material: "steel" },
  audioFx(L, R, ctx) {
    // @section audio:unsheathe | 拔刀微鸣与双轨十字斩音
    const TWO_PI = Math.PI * 2;
    const s0 = Math.floor(0.06 * ctx.sr);
    const len = Math.floor(0.11 * ctx.sr);
    for (let i = 0; i < len; i++) {
      const idx = s0 + i;
      if (idx < 0 || idx >= L.length) continue;
      const t = i / ctx.sr;
      const sig = Math.sin(TWO_PI * 2860 * t) * Math.exp(-t * 28) * 0.11;
      L[idx] += sig;
      R[idx] += sig;
    }
  },
  draw(surf, t) {
    const CX = surf.w * 0.5, CY = surf.h * 0.5;
    if (t >= 0.92) {
      return { impact: 0, energy: 0, headX: CX, headY: CY, width: 6, maxWidth: 18, erode: 1, length: 30, head: 1 };
    }

    // @section draw:charge_glint | 0.02-0.18s 极速蓄力闪光
    if (t >= 0.02 && t < 0.18) {
      const u = clamp((t - 0.02) / 0.16);
      const pulse = Math.sin(u * Math.PI);
      drawGlint(surf, CX, CY, 20 * pulse, 6 * pulse);
      surf.addLight(CX, CY, 10, 0.45 * pulse);
    }

    // @section draw:cross_cuts | 0.18-0.52s 双轨高曲率十字交叉斩
    const cuts = [
      { start: 0.18, dur: 0.30, ang: 0.60, dir: 1 },
      { start: 0.27, dur: 0.32, ang: -0.66, dir: -1 },
    ];
    let impact = 0;
    for (const c of cuts) {
      const lt = t - c.start;
      if (lt < 0 || lt >= c.dur) continue;
      const u = clamp(lt / c.dur);
      const headU = outExpo(clamp(lt / 0.09));
      const tailU = lt < 0.10 ? 0 : smoothstep((lt - 0.10) / (c.dur - 0.10));
      const ca = Math.cos(c.ang), sa = Math.sin(c.ang);
      const nx = -sa, ny = ca;
      const halfSpan = 42;
      const steps = 48;
      for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        const posU = lerp(tailU, headU, f);
        const s = (posU * 2 - 1) * halfSpan * c.dir;
        const curve = Math.sin(posU * Math.PI) * 5.5 * c.dir;
        const px = CX + ca * s + nx * curve;
        const py = CY + sa * s + ny * curve;
        const w = Math.max(0.5, 4.2 * Math.sin(f * Math.PI) * (1 - tailU * 0.72));
        const ws = Math.max(1, Math.ceil(w * 2));
        for (let j = 0; j <= ws; j++) {
          const k = (j / ws) * 2 - 1;
          const lv = Math.abs(k) < 0.32 ? 6 : (Math.abs(k) < 0.7 ? 5 : 3);
          surf.put(px + nx * k * w, py + ny * k * w, lv, ca * c.dir, sa * c.dir);
        }
      }
      surf.addLight(CX, CY, 16 * (1 - u * 0.5), 0.55 * (1 - u));
      if (lt >= 0.02 && lt < 0.10) impact = Math.max(impact, 1 - Math.abs(lt - 0.05) / 0.05);
    }

    // @section draw:cross_burst | 0.44-0.90s 交叉中心延迟裂爆星芒
    if (t >= 0.44 && t < 0.90) {
      const bu = (t - 0.44) / 0.46;
      const pop = Math.sin(Math.min(1, bu * 1.4) * Math.PI);
      drawGlint(surf, CX, CY, 26 * pop * (1 - bu * 0.4), 24 * pop * (1 - bu * 0.4));
      const rad = lerp(4, 24, easeOutCubic(bu));
      for (let a = 0; a < 8; a++) {
        const th = (a / 8) * Math.PI * 2 + 0.35;
        const px = CX + Math.cos(th) * rad, py = CY + Math.sin(th) * rad;
        if (bu < 0.75) surf.put(px, py, bu < 0.35 ? 6 : 4, Math.cos(th), Math.sin(th));
      }
      if (bu < 0.22) impact = Math.max(impact, 0.85 * (1 - bu / 0.22));
    }

    surf.addDarkRim(3);
    const erode = clamp((t - 0.62) / 0.30);
    return { impact, energy: clamp(0.65 * (1 - erode) + impact * 0.6), headX: CX, headY: CY, width: 12, maxWidth: 20, erode, length: 84, head: clamp(t / 0.45) };
  }
};

// 7. SKY GREATSWORD (天降巨剑裁决 — 高空符文环展开 -> 巨剑垂直贯地 -> 冲击波震荡)
export const skyGreatsword = {
  id: "sky_greatsword",
  type: "body",
  archetype: "detached",
  name: "天降巨剑裁决",
  description: "高空召唤炼金法阵后巨型光剑垂直贯地，引发地面环形冲击波",
  durationSec: 1.15,
  defaultPalette: "crimson",
  audio: { material: "blast" },
  audioFx(L, R, ctx) {
    // @section audio:heavy_bell | 巨剑贯地瞬间的厚重金属低鸣共振
    const TWO_PI = Math.PI * 2;
    const tp = 0.46;
    const s0 = Math.floor(tp * ctx.sr);
    const len = Math.floor(0.55 * ctx.sr);
    const ratios = [1, 1.49, 2.26, 3.12];
    for (let i = 0; i < len; i++) {
      const idx = s0 + i;
      if (idx < 0 || idx >= L.length) continue;
      const t = i / ctx.sr;
      const atk = Math.min(1, i / 40);
      let v = 0;
      for (let k = 0; k < ratios.length; k++) {
        v += Math.sin(TWO_PI * 196 * ratios[k] * t) * Math.exp(-t * (4.5 + k * 2.2)) / (1 + k * 0.9);
      }
      L[idx] += v * atk * 0.24;
      R[idx] += v * atk * 0.24;
    }
  },
  draw(surf, t) {
    const CX = surf.w * 0.5, CY = surf.h * 0.5;
    const GND = Math.round(surf.h * 0.72);
    if (t >= 1.12) {
      return { impact: 0, energy: 0, headX: CX, headY: GND, width: 12, maxWidth: 32, erode: 1, length: 40, head: 1 };
    }

    // @section draw:sky_sigil | 0.02-0.58s 顶部横向炼金召唤环
    if (t >= 0.02 && t < 0.62) {
      const su = clamp((t - 0.02) / 0.24);
      const fade = t > 0.44 ? clamp((t - 0.44) / 0.18) : 0;
      const rx = lerp(4, 28, outExpo(su)), ry = lerp(2, 8, outExpo(su));
      const ringY = Math.round(surf.h * 0.18);
      for (let a = 0; a < 40; a++) {
        const th = (a / 40) * Math.PI * 2 + t * 2.5;
        const px = CX + Math.cos(th) * rx, py = ringY + Math.sin(th) * ry;
        const lv = a % 5 === 0 ? 6 : 4;
        if (fade < 0.8) surf.put(px, py, Math.max(1, Math.round(lv * (1 - fade))));
      }
      surf.addLight(CX, ringY, 14 * (1 - fade), 0.45 * (1 - fade));
    }

    // @section draw:drop_sword | 0.26-0.96s 巨剑垂直贯落与驻留光解
    let impact = 0;
    if (t >= 0.26 && t < 0.98) {
      const dropU = clamp((t - 0.26) / 0.20);
      const fade = t > 0.66 ? smoothstep((t - 0.66) / 0.32) : 0;
      const tipY = lerp(surf.h * 0.18, GND, inCubic(dropU));
      const bladeH = 44;
      const hiltY = tipY - bladeH;
      const halfW = 5.5 * (1 - fade * 0.55);
      for (let y = Math.floor(hiltY); y <= Math.ceil(tipY); y++) {
        if (y < 2 || y >= surf.h - 2) continue;
        const u = (y - hiltY) / bladeH;
        let hw = halfW;
        if (u > 0.78) hw = Math.max(0.6, halfW * (1 - (u - 0.78) / 0.22));
        else if (u < 0.18) hw = halfW * 0.5;
        else if (u >= 0.18 && u <= 0.25) hw = halfW * 2.3;
        for (let dx = -Math.ceil(hw); dx <= Math.ceil(hw); dx++) {
          if (fade > 0.2 && fbm2((CX + dx) * 0.22, y * 0.22 + t * 5, 19) < fade * 1.15) continue;
          const core = Math.abs(dx) <= 1.2 && u > 0.24 ? 6 : (Math.abs(dx) < hw * 0.6 ? 5 : 3);
          surf.put(CX + dx, y, Math.max(1, Math.round(core * (1 - fade * 0.5))), 0, 1);
        }
      }
      surf.addLight(CX, Math.min(GND, tipY - 8), 18 * (1 - fade), 0.65 * (1 - fade));
    }

    // @section draw:ground_shockwave | 0.45-1.08s 地面椭圆冲击波环
    if (t >= 0.45 && t < 1.08) {
      const wu = (t - 0.45) / 0.63;
      const radX = lerp(6, 42, easeOutCubic(wu));
      const radY = radX * 0.34;
      const th = Math.max(0.7, lerp(3.2, 0.8, wu));
      for (let a = 0; a < 56; a++) {
        const thA = (a / 56) * Math.PI * 2;
        for (let r = -1; r <= 1; r++) {
          const px = CX + Math.cos(thA) * (radX + r * th * 0.6);
          const py = GND + Math.sin(thA) * (radY + r * th * 0.4);
          const lv = wu < 0.25 ? 6 : (wu < 0.55 ? 4 : 2);
          surf.put(px, py, lv, Math.cos(thA), Math.sin(thA) * 0.5);
        }
      }
      if (wu < 0.20) impact = 1 - wu / 0.20;
      if (wu < 0.30) drawGlint(surf, CX, GND, 26 * (1 - wu / 0.30), 14 * (1 - wu / 0.30));
    }

    surf.addDarkRim(3);
    const erode = clamp((t - 0.78) / 0.34);
    return { impact, energy: clamp(0.72 * (1 - erode) + impact * 0.5), headX: CX, headY: GND, width: 18, maxWidth: 32, erode, length: 88, head: clamp(t / 0.46) };
  }
};

// 8. BLADE ORBIT GUARD (旋风剑轮护阵 — 倾斜3D透视轨道高速护身剑轮)
export const bladeOrbitGuard = {
  id: "blade_orbit_guard",
  type: "body",
  archetype: "detached",
  name: "旋风剑轮护阵",
  description: "5柄护身飞剑沿倾斜透视轨道高速公转，形成攻防一体的光刃屏障",
  durationSec: 0.90,
  defaultPalette: "jade",
  audio: { material: "steel" },
  audioFx(L, R, ctx) {
    // @section audio:orbit_hum | 旋转声像的柔润金属嗡鸣与切风
    const TWO_PI = Math.PI * 2;
    const n = L.length;
    for (let i = 0; i < n; i++) {
      const t = i / ctx.sr;
      const env = Math.sin(clamp(t / Math.max(0.2, ctx.durationSec - 0.1)) * Math.PI) * 0.14;
      const pan = Math.sin(TWO_PI * 3.2 * t) * 0.72;
      const sig = (Math.sin(TWO_PI * 520 * t) * 0.6 + Math.sin(TWO_PI * 782 * t) * 0.4) * env;
      L[i] += sig * Math.cos(((pan + 1) * Math.PI) / 4);
      R[i] += sig * Math.sin(((pan + 1) * Math.PI) / 4);
    }
  },
  draw(surf, t) {
    const CX = surf.w * 0.5, CY = surf.h * 0.5;
    if (t >= 0.88) {
      return { impact: 0, energy: 0, headX: CX, headY: CY, width: 8, maxWidth: 20, erode: 1, length: 40, head: 1 };
    }
    const pop = outExpo(clamp(t / 0.14));
    const fade = t > 0.64 ? smoothstep((t - 0.64) / 0.24) : 0;
    const rx = 30 * pop, ry = 13 * pop;
    const count = 5;

    // @section draw:orbit_ring | 淡淡的环形剑气轨迹与呼吸内核
    for (let a = 0; a < 48; a++) {
      const th = (a / 48) * Math.PI * 2;
      const px = CX + Math.cos(th) * rx, py = CY + Math.sin(th) * ry;
      const lv = Math.sin(th) > 0 ? 3 : 2;
      if (fade < 0.85) surf.put(px, py, Math.max(1, Math.round(lv * (1 - fade))), -Math.sin(th), Math.cos(th) * 0.45);
    }

    // @section draw:orbit_blades | 5柄环绕飞剑按前后景深交错绘制
    for (let k = 0; k < count; k++) {
      const th = (k / count) * Math.PI * 2 + t * 9.2;
      const px = CX + Math.cos(th) * rx;
      const py = CY + Math.sin(th) * ry;
      const isFront = Math.sin(th) >= 0;
      const tangent = Math.atan2(Math.cos(th) * ry, -Math.sin(th) * rx);
      surf.activeZone = isFront ? 0 : 1;
      drawPixelSword(surf, px, py, tangent, isFront ? 14 : 11, 1.3, (isFront ? 1.0 : 0.72) * (1 - fade), -Math.sin(th), Math.cos(th));
    }
    surf.activeZone = 0;
    surf.addLight(CX, CY, 16 * (1 - fade), 0.42 * (1 - fade));
    surf.addDarkRim(3);

    const impact = t >= 0.14 && t < 0.24 ? 0.76 * (1 - (t - 0.14) / 0.10) : 0;
    return { impact, energy: clamp(0.58 * (1 - fade) + impact * 0.4), headX: CX, headY: CY, width: 14, maxWidth: 22, erode: fade, length: 60, head: pop };
  }
};

// 9. CORRODE CLEAVE (噬魂蚀刃斩 — 重劈腐蚀曲刃 + 锯齿锈蚀暗核 + 飞溅毒滴)
export const corrodeCleave = {
  id: "corrode_cleave",
  type: "body",
  archetype: "detached",
  name: "噬魂蚀刃斩",
  description: "粗重暗影腐蚀曲刃自右上重劈而下，伴随锯齿侵蚀边缘与飞溅腐蚀毒滴",
  durationSec: 0.95,
  defaultPalette: "elem_venom",
  audio: { material: "air" },
  audioFx(L, R, ctx) {
    // @section audio:acid_sizzle | 重劈过后的高频腐蚀液微沸嘶响（粉噪带通门控）
    const rng = ctx.rng;
    const s0 = Math.floor(0.24 * ctx.sr);
    const len = Math.floor(0.52 * ctx.sr);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const idx = s0 + i;
      if (idx < 0 || idx >= L.length) continue;
      const u = i / len;
      const env = Math.sin(u * Math.PI) * (1 - u * 0.45);
      const wn = rng() * 2 - 1;
      lp = lp * 0.72 + wn * 0.28;
      const pop = rng() < 0.015 ? (rng() * 2 - 1) * 0.35 : 0;
      const v = (wn - lp + pop) * env * 0.14;
      L[idx] += v * 0.9;
      R[idx] += v * 1.1;
    }
  },
  draw(surf, t) {
    const CX = surf.w * 0.5, CY = surf.h * 0.5;
    if (t >= 0.92) {
      return { impact: 0, energy: 0, headX: CX, headY: CY, width: 10, maxWidth: 24, erode: 1, length: 40, head: 1 };
    }

    // @section draw:heavy_cleave | 0.04-0.48s 锯齿腐蚀曲刃重劈
    let impact = 0;
    if (t >= 0.04 && t < 0.54) {
      const lt = t - 0.04;
      const headU = outExpo(clamp(lt / 0.16));
      const tailU = lt < 0.18 ? 0 : smoothstep((lt - 0.18) / 0.32);
      const steps = 54;
      for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        const u = lerp(tailU, headU, f);
        const ang = lerp(-1.25, 1.85, u);
        const rx = 38, ry = 28;
        const px = CX + Math.cos(ang) * rx - 6, py = CY + Math.sin(ang) * ry;
        const nx = Math.cos(ang), ny = Math.sin(ang);
        const jag = (fbm2(u * 8 + 2.1, t * 4, 31) - 0.5) * 4.0;
        const halfW = Math.max(0.8, 9.5 * Math.sin(f * Math.PI) * (1 - tailU * 0.65) + jag);
        const ws = Math.ceil(halfW * 2);
        for (let j = 0; j <= ws; j++) {
          const k = (j / ws) * 2 - 1;
          // 外刃亮锋 lv=5..6，内层暗核 lv=1..2
          const lv = k > 0.68 ? 6 : (k > 0.25 ? 4 : (k > -0.35 ? 2 : 1));
          surf.put(px + nx * k * halfW, py + ny * k * halfW, lv, nx, ny);
        }
      }
      if (lt >= 0.14 && lt < 0.28) impact = 0.95 * (1 - Math.abs(lt - 0.20) / 0.08);
      surf.addLight(CX, CY, 16 * (1 - tailU * 0.6), 0.45 * (1 - tailU));
    }

    // @section draw:acid_droplets | 0.22-0.90s 腐蚀飞沫溅射与上浮消散
    if (t >= 0.22 && t < 0.90) {
      const du = (t - 0.22) / 0.68;
      for (let d = 0; d < 12; d++) {
        const ang = (d / 12) * Math.PI * 2 + 0.4;
        const dist = lerp(8, 34, easeOutCubic(du)) * (0.7 + (d % 3) * 0.2);
        const px = CX + Math.cos(ang) * dist;
        const py = CY + Math.sin(ang) * dist - du * 8;
        const lv = du < 0.35 ? 5 : (du < 0.7 ? 3 : 1);
        surf.disk(px, py, du < 0.5 ? 1.5 : 1.0, lv);
      }
    }

    surf.addDarkRim(3);
    const erode = clamp((t - 0.56) / 0.36);
    return { impact, energy: clamp(0.68 * (1 - erode) + impact * 0.45), headX: CX, headY: CY, width: 16, maxWidth: 24, erode, length: 74, head: clamp(t / 0.35) };
  }
};

export default [
  dimensionalSlash,
  blackHole,
  nuclearPlume,
  hitBurst,
  swordArray,
  iaiCrossSlash,
  skyGreatsword,
  bladeOrbitGuard,
  corrodeCleave,
];
