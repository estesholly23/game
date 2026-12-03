import type { EnemyTemplate, SynthesizedCard } from '../types/game'
import { generateMonotonicPalette } from './anormal/assets/palettes/index.js'

export interface CustomPaletteDef {
  id: string
  name?: string
  colors: string[]
}

export type AnormalElementId = 'fire' | 'ice' | 'thunder' | 'venom' | 'void' | 'holy'
export type AnormalTraitId =
  | 'afterimage'
  | 'edge_crackle'
  | 'fbm_erosion'
  | 'glitch_tear'
  | 'impact_frame'
  | 'cross_flare'
  | 'shock_rings'

export type ComposableAnchor = 'enemy' | 'self' | 'span' | 'center'

export interface ComposableVfxSpec {
  cacheKey: string
  anchor: ComposableAnchor
  hitFrame: number
  /** 在逻辑舞台坐标 (LOGICAL_H=162) 下的渲染缩放比例 */
  drawScale: number
  offsetY: number
  flipX?: boolean
  customPalettes: CustomPaletteDef[]
  project: {
    stage: { width: number; height: number }
    clip: { frameCount: number; fps: number }
    layers: Array<Record<string, unknown>>
  }
}

const ELEMENT_PALETTE_MAP: Record<AnormalElementId, string> = {
  fire: 'elem_fire',
  ice: 'elem_ice',
  thunder: 'elem_thunder',
  venom: 'elem_venom',
  void: 'elem_void',
  holy: 'elem_holy',
}

const ELEMENT_RIBBON_TEX: Record<AnormalElementId, string> = {
  fire: 'flame_ribbon',
  ice: 'shard_edge',
  thunder: 'arc_lightning',
  venom: 'ink_brush',
  void: 'ink_brush',
  holy: 'crescent_blade',
}

/** 词元语义 -> 6 大物理元素粒子层 */
export function mapTokenToElement(token: string, fallbackVfxId = ''): AnormalElementId {
  const s = `${token} ${fallbackVfxId}`
  if (/[火炎炽燃熔阳烬]|fire|flame|explosion/.test(s)) return 'fire'
  if (/[冰霜雪冻寒零]|ice|frost|blizzard/.test(s)) return 'ice'
  if (/[雷电磁霄电]|lightning|thunder/.test(s)) return 'thunder'
  if (/[毒锈藤蚀棘瘴腐]|poison|nature/.test(s)) return 'venom'
  if (/[虚空渊暗影重黑洞静默]|shadow|black-hole/.test(s)) return 'void'
  return 'holy'
}

/** 根据词元 B + 卡片机制 + AP 档位动态挑选 1~2 个高辨识度 Trait */
function mapCardTraits(card: SynthesizedCard, element: AnormalElementId): Array<{ traitId: AnormalTraitId }> {
  const traits: AnormalTraitId[] = []
  const add = (id: AnormalTraitId) => {
    if (!traits.includes(id) && traits.length < 2) traits.push(id)
  }

  const joined = card.source_tokens.join('')
  const effectTypes = new Set(card.effects.map((e) => e.type))

  if (effectTypes.has('multi_hit') || /[风回响疾影]/.test(joined)) {
    add('afterimage')
  }
  if (/[时间折射静默镜像瞳眼]/.test(joined) || effectTypes.has('stun') || effectTypes.has('copy_intent')) {
    add('glitch_tear')
  }
  if (element === 'thunder' || /[雷电磁]/.test(joined)) {
    add('edge_crackle')
  }
  if (effectTypes.has('burn') || effectTypes.has('poison') || /[锈藤蚀余烬]/.test(joined)) {
    add('fbm_erosion')
  }
  if (effectTypes.has('execute') || /[圣光甘露棱镜斩剑]/.test(joined)) {
    add('cross_flare')
  }
  if (card.ap_cost >= 3 || card.power_score >= 88) {
    add('shock_rings')
    if (traits.length < 2) add('impact_frame')
  }

  if (traits.length === 0) {
    add(element === 'ice' || element === 'holy' ? 'cross_flare' : 'shock_rings')
  }
  return traits.map((traitId) => ({ traitId }))
}

function hashSeed(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0) % 9973 + 17
}

function pickPaletteForCard(
  card: SynthesizedCard,
  element: AnormalElementId,
): { paletteId: string; customPalettes: CustomPaletteDef[] } {
  const baseHex = card.palette?.[2] || card.palette?.[1]
  // 真 AI 自由造词或「旋核」动态调色卡：利用 generateMonotonicPalette 动态生成专属 7 阶像素色板
  const wantsDynamic =
    Boolean(baseHex && /^#[0-9a-fA-F]{6}$/.test(baseHex)) &&
    (card.engine_mode === 'llm' || card.source_tokens.includes('旋核'))

  if (wantsDynamic && baseHex) {
    const palId = `dyn_${baseHex.slice(1).toLowerCase()}`
    return {
      paletteId: palId,
      customPalettes: [{ id: palId, name: card.name, colors: generateMonotonicPalette(baseHex) }],
    }
  }
  return { paletteId: ELEMENT_PALETTE_MAP[element], customPalettes: [] }
}

/**
 * 核心四层词元动态拼装器（方案 A）：
 * 形态层（Body / Beam / Projectile / Ribbon / Emitter）
 * × 元素粒子层（6 种物理元素）
 * × 动态修饰层（7 种 Trait）
 * × 7 阶像素色板层（内置或单色自动推导）
 */
export function buildCardComposableSpec(card: SynthesizedCard): ComposableVfxSpec {
  const tokA = card.source_tokens[0] || '火'
  const tokB = card.source_tokens[1] || '时间'
  const joined = `${tokA}${tokB}`
  const cardText = `${card.name}${card.flavor || ''}${joined}`
  const element = mapTokenToElement(tokA, card.vfx_id)
  const secondaryElement = mapTokenToElement(tokB, card.vfx_id)
  const { paletteId, customPalettes } = pickPaletteForCard(card, element)
  const traits = mapCardTraits(card, element)
  const seed = hashSeed(`${card.source_tokens.join('+')}_${card.ap_cost}_${card.vfx_id}`)

  const effectTypes = new Set(card.effects.map((e) => e.type))
  const hasEnemy = card.effects.some((e) => e.target === 'enemy')
  const isSelfOnly = !hasEnemy
  const directDamage = card.effects
    .filter((e) => e.type === 'damage')
    .reduce((sum, e) => sum + e.value, 0)

  const wantsSwordName = /[剑刀刃斩劈锋]/.test(cardText)
  const isBlackHoleTheme =
    card.vfx_id === 'shadow/black-hole' || /[黑洞坍缩奇点]/.test(cardText)
  const isBeamTheme =
    (card.vfx_id === 'arcane/arcane-beam' || /[棱镜折射射线光束]/.test(cardText)) &&
    !wantsSwordName
  const isVortexProjTheme = joined.includes('旋核') && !wantsSwordName

  // 1. 纯自身防御/反弹/护盾：剑盾流优先触发「旋风剑轮护阵」，纯回血/净化保留无缝光环 Emitter
  if (isSelfOnly) {
    if (
      effectTypes.has('reflect') ||
      (effectTypes.has('shield') &&
        (card.ap_cost >= 2 || /[剑刀刃轮镜磁风雷护阵壁斩]/.test(cardText)))
    ) {
      return {
        cacheKey: `self_guard|blade_orbit_guard|${element}|${paletteId}|${traits.map((t) => t.traitId).join(',')}`,
        anchor: 'self',
        hitFrame: 4,
        drawScale: 0.86,
        offsetY: -18,
        customPalettes,
        project: {
          stage: { width: 96, height: 96 },
          clip: { frameCount: 18, fps: 24 },
          layers: [
            {
              id: 'orbit_guard_body',
              kind: 'body',
              bodyId: 'blade_orbit_guard',
              paletteId,
              elementId: element,
              traits,
              frameStart: 0,
              offsetX: 0,
              offsetY: 0,
              scale: 0.9,
              seed,
            },
          ],
        },
      }
    }

    const pattern = effectTypes.has('shield') || effectTypes.has('reflect')
      ? 'shield'
      : effectTypes.has('heal')
        ? 'heal'
        : 'orbit'
    const layers: Array<Record<string, unknown>> = [
      {
        id: 'self_emitter',
        kind: 'emitter',
        paletteId,
        elementId: element,
        traits,
        seed,
        emitter: {
          pattern,
          count: 14,
          radius: 26,
          squash: pattern === 'shield' ? 0.92 : 0.48,
          cycles: 1,
          size: 2.4,
          center: [48, 48],
          seed,
        },
      },
    ]
    return {
      cacheKey: `self|${pattern}|${element}|${paletteId}|${traits.map((t) => t.traitId).join(',')}`,
      anchor: 'self',
      hitFrame: 4,
      drawScale: 0.74,
      offsetY: -16,
      customPalettes,
      project: {
        stage: { width: 96, height: 96 },
        clip: { frameCount: 16, fps: 24 },
        layers,
      },
    }
  }

  // 2. 3AP 终结技 / 斩杀大招：融合天降巨剑、居合十字斩、万剑阵、噬魂蚀刃与次元斩/黑洞/核爆
  if (card.ap_cost >= 3 || effectTypes.has('execute') || isBlackHoleTheme) {
    type UltBodyId =
      | 'dimensional_slash'
      | 'black_hole'
      | 'nuclear_plume'
      | 'sky_greatsword'
      | 'iai_cross_slash'
      | 'sword_array'
      | 'corrode_cleave'

    let bodyId: UltBodyId = 'dimensional_slash'
    if (isBlackHoleTheme || (element === 'void' && /[虚空重力渊]/.test(joined) && !wantsSwordName)) {
      bodyId = 'black_hole'
    } else if (
      effectTypes.has('execute') ||
      /(?:居合|绝斩|十字|拔刀|闪斩|瞬杀)/.test(cardText)
    ) {
      bodyId = 'iai_cross_slash'
    } else if (effectTypes.has('multi_hit') || /(?:万剑|剑阵|飞剑|剑雨|齐射)/.test(cardText)) {
      bodyId = 'sword_array'
    } else if (
      /(?:巨剑|裁决|天降|重劈|陨落|圣裁)/.test(cardText) ||
      (card.ap_cost >= 3 &&
        (element === 'holy' || wantsSwordName) &&
        !card.vfx_id.includes('explosion'))
    ) {
      bodyId = 'sky_greatsword'
    } else if (
      (/(?:生锈|蚀腐|毒刃|噬魂)/.test(cardText) || effectTypes.has('poison')) &&
      !card.vfx_id.includes('explosion')
    ) {
      bodyId = 'corrode_cleave'
    } else if (
      element === 'fire' ||
      effectTypes.has('delay_blast') ||
      /[爆陨核熔焚聚变]/.test(joined) ||
      card.vfx_id.includes('explosion')
    ) {
      bodyId = 'nuclear_plume'
    }

    const frameCount =
      bodyId === 'dimensional_slash' || bodyId === 'sky_greatsword' || bodyId === 'sword_array'
        ? 20
        : 18
    const hitFrame =
      bodyId === 'sky_greatsword'
        ? 9
        : bodyId === 'dimensional_slash' || bodyId === 'sword_array'
          ? 8
          : bodyId === 'iai_cross_slash' || bodyId === 'corrode_cleave'
            ? 6
            : 7

    const layers: Array<Record<string, unknown>> = [
      {
        id: 'ult_body',
        kind: 'body',
        bodyId,
        paletteId,
        elementId: element,
        traits,
        frameStart: 0,
        offsetX: 0,
        offsetY: 0,
        scale: 0.92,
        seed,
      },
      {
        id: 'ult_hit',
        kind: 'body',
        bodyId: 'hit_burst',
        paletteId: ELEMENT_PALETTE_MAP[secondaryElement],
        traits: [{ traitId: 'cross_flare' }],
        frameStart: Math.max(2, hitFrame - 2),
        offsetX: 0,
        offsetY: 0,
        scale: 0.72,
        seed: seed + 13,
      },
    ]
    return {
      cacheKey: `ult|${bodyId}|${element}|${secondaryElement}|${paletteId}|${traits.map((t) => t.traitId).join(',')}`,
      anchor: 'enemy',
      hitFrame,
      drawScale: 0.92,
      offsetY: -22,
      customPalettes,
      project: {
        stage: { width: 96, height: 96 },
        clip: { frameCount, fps: 24 },
        layers,
      },
    }
  }

  // 3. 穿透光束 / 落雷 / 洞察折射：横跨主战场的 3 段式能量光束 Beam
  if (
    effectTypes.has('copy_intent') ||
    isBeamTheme ||
    card.vfx_id === 'lightning/lightning-strike'
  ) {
    const texId = ELEMENT_RIBBON_TEX[element]
    const layers: Array<Record<string, unknown>> = [
      {
        id: 'main_beam',
        kind: 'beam',
        textureId: texId,
        paletteId,
        elementId: element,
        traits,
        seed,
        frameStart: 0,
        chargeFrames: 3,
        holdFrames: 8,
        fadeFrames: 5,
        beam: {
          start: [10, 36],
          end: [118, 36],
          width: 13,
          frameStart: 0,
          chargeFrames: 3,
          holdFrames: 8,
          fadeFrames: 5,
          jagged: element === 'thunder' ? 0.42 : 0.16,
          pulseFreq: 2.4,
          endFlare: true,
          seed,
        },
      },
    ]
    return {
      cacheKey: `beam|${texId}|${element}|${paletteId}|${traits.map((t) => t.traitId).join(',')}`,
      anchor: 'span',
      hitFrame: 4,
      drawScale: 1.0,
      offsetY: -18,
      customPalettes,
      project: {
        stage: { width: 128, height: 72 },
        clip: { frameCount: 16, fps: 24 },
        layers,
      },
    }
  }

  // 3.5. 1AP / 2AP 刀剑绝技混合触发（万剑阵 / 居合十字绝斩 / 噬魂蚀刃斩）
  if (
    !isVortexProjTheme &&
    (effectTypes.has('multi_hit') || /(?:万剑|剑阵|飞剑|剑雨|齐射)/.test(cardText))
  ) {
    return {
      cacheKey: `mid|sword_array|${element}|${paletteId}|${traits.map((t) => t.traitId).join(',')}`,
      anchor: 'enemy',
      hitFrame: 7,
      drawScale: 0.9,
      offsetY: -20,
      customPalettes,
      project: {
        stage: { width: 96, height: 96 },
        clip: { frameCount: 18, fps: 24 },
        layers: [
          {
            id: 'mid_sword_array',
            kind: 'body',
            bodyId: 'sword_array',
            paletteId,
            elementId: element,
            traits,
            frameStart: 0,
            offsetX: 0,
            offsetY: 0,
            scale: 0.92,
            seed,
          },
        ],
      },
    }
  }

  if (
    !isVortexProjTheme &&
    (/(?:居合|十字|绝斩|拔刀|瞬斩)/.test(cardText) ||
      (card.ap_cost === 2 && directDamage >= 13 && (element === 'ice' || element === 'thunder' || element === 'holy')))
  ) {
    return {
      cacheKey: `mid|iai_cross_slash|${element}|${paletteId}|${traits.map((t) => t.traitId).join(',')}`,
      anchor: 'enemy',
      hitFrame: 5,
      drawScale: 0.88,
      offsetY: -20,
      customPalettes,
      project: {
        stage: { width: 96, height: 96 },
        clip: { frameCount: 16, fps: 24 },
        layers: [
          {
            id: 'mid_iai_slash',
            kind: 'body',
            bodyId: 'iai_cross_slash',
            paletteId,
            elementId: element,
            traits,
            frameStart: 0,
            offsetX: 0,
            offsetY: 0,
            scale: 0.92,
            seed,
          },
        ],
      },
    }
  }

  if (
    !isVortexProjTheme &&
    (/(?:生锈|蚀风|腐毒|噬魂|毒刃)/.test(cardText) || effectTypes.has('poison') || effectTypes.has('vampiric'))
  ) {
    return {
      cacheKey: `mid|corrode_cleave|${element}|${paletteId}|${traits.map((t) => t.traitId).join(',')}`,
      anchor: 'enemy',
      hitFrame: 5,
      drawScale: 0.88,
      offsetY: -20,
      customPalettes,
      project: {
        stage: { width: 96, height: 96 },
        clip: { frameCount: 16, fps: 24 },
        layers: [
          {
            id: 'mid_corrode_cleave',
            kind: 'body',
            bodyId: 'corrode_cleave',
            paletteId,
            elementId: element,
            traits,
            frameStart: 0,
            offsetX: 0,
            offsetY: 0,
            scale: 0.92,
            seed,
          },
        ],
      },
    }
  }

  // 4. 多段连击 / 弹道类：高速飞行弹道 Projectile + 命中爆点 Hit Burst
  if (
    effectTypes.has('multi_hit') ||
    card.vfx_id === 'arcane/arcane-orb' ||
    card.vfx_id === 'fire/fireball' ||
    card.vfx_id === 'ice/ice-lance'
  ) {
    const shape =
      element === 'ice'
        ? 'shard'
        : element === 'thunder'
          ? 'bolt'
          : card.vfx_id === 'ice/ice-lance'
            ? 'arrow'
            : 'orb'
    const texId = ELEMENT_RIBBON_TEX[element]
    const layers: Array<Record<string, unknown>> = [
      {
        id: 'main_proj',
        kind: 'projectile',
        textureId: texId,
        paletteId,
        elementId: element,
        traits,
        seed,
        frameStart: 0,
        frameEnd: 10,
        projectile: {
          shape,
          path: shape === 'bolt' ? 'wave' : 'arc',
          easing: 'accel',
          start: [10, 38],
          end: [114, 34],
          arcHeight: shape === 'orb' ? 12 : 6,
          waveAmp: 7,
          waveCycles: 2,
          frameStart: 0,
          frameEnd: 10,
          headRadius: 6,
          trailLen: 0.46,
          seed,
        },
      },
      {
        id: 'proj_impact',
        kind: 'body',
        bodyId: 'hit_burst',
        paletteId,
        traits: [{ traitId: 'cross_flare' }],
        frameStart: 9,
        offsetX: 46,
        offsetY: -2,
        scale: 0.58,
        seed: seed + 7,
      },
    ]
    return {
      cacheKey: `proj|${shape}|${element}|${paletteId}|${traits.map((t) => t.traitId).join(',')}`,
      anchor: 'span',
      hitFrame: 9,
      drawScale: 1.0,
      offsetY: -18,
      customPalettes,
      project: {
        stage: { width: 128, height: 72 },
        clip: { frameCount: 16, fps: 24 },
        layers,
      },
    }
  }

  // 5. 常规主力进攻（1AP / 2AP 挥砍、灼烧、剧毒、控制）：四层笔触弧光 Ribbon + 命中爆点 Hit Burst
  const texId = ELEMENT_RIBBON_TEX[element]
  const layers: Array<Record<string, unknown>> = [
    {
      id: 'slash_ribbon',
      kind: 'ribbon',
      textureId: texId,
      paletteId,
      elementId: element,
      traits,
      seed,
      frameStart: 1,
      frameEnd: 12,
      peakFrame: 6,
      geometry: {
        mode: 'center',
        center: [
          [78, 76],
          [76, 20],
          [20, 16],
          [16, 66],
        ],
        width: { start: 0.1, peak: 14, end: 0.14, peakAt: 0.55 },
        bias: 0.25,
        flip: true,
      },
    },
    {
      id: 'slash_hit',
      kind: 'body',
      bodyId: 'hit_burst',
      paletteId: ELEMENT_PALETTE_MAP[secondaryElement],
      traits: [{ traitId: 'shock_rings' }],
      frameStart: 5,
      offsetX: 0,
      offsetY: 0,
      scale: 0.65,
      seed: seed + 19,
    },
  ]
  return {
    cacheKey: `ribbon|${texId}|${element}|${secondaryElement}|${paletteId}|${traits.map((t) => t.traitId).join(',')}`,
    anchor: 'enemy',
    hitFrame: 6,
    drawScale: 0.84,
    offsetY: -20,
    customPalettes,
    project: {
      stage: { width: 96, height: 96 },
      clip: { frameCount: 16, fps: 24 },
      layers,
    },
  }
}

/** 高分（>=88）或 3AP 卡中央炼金成卡爆发规格（shock_rings + cross_flare） */
export function buildForgeBurstSpec(card: SynthesizedCard): ComposableVfxSpec {
  const element = mapTokenToElement(card.source_tokens[0] || '圣光', card.vfx_id)
  const { paletteId, customPalettes } = pickPaletteForCard(card, element)
  const seed = hashSeed(`forge_${card.name}_${card.ap_cost}`)
  return {
    cacheKey: `forge_burst|${element}|${paletteId}`,
    anchor: 'center',
    hitFrame: 3,
    drawScale: 1.0,
    offsetY: -40,
    customPalettes,
    project: {
      stage: { width: 96, height: 96 },
      clip: { frameCount: 14, fps: 24 },
      layers: [
        {
          id: 'forge_burst_body',
          kind: 'body',
          bodyId: 'hit_burst',
          paletteId,
          elementId: element,
          traits: [{ traitId: 'shock_rings' }, { traitId: 'cross_flare' }],
          frameStart: 0,
          offsetX: 0,
          offsetY: 0,
          scale: 0.96,
          seed,
        },
      ],
    },
  }
}

/** 第 4/5 层精英 & Boss 重击终结演出规格（black_hole / dimensional_slash） */
export function buildBossHeavySpec(spriteKind: EnemyTemplate['spriteKind']): ComposableVfxSpec {
  const isArchitect = spriteKind === 'architect'
  const bodyId = isArchitect ? 'black_hole' : 'dimensional_slash'
  const paletteId = isArchitect ? 'elem_void' : 'crimson'
  const elementId: AnormalElementId = isArchitect ? 'void' : 'thunder'
  return {
    cacheKey: `boss_heavy|${spriteKind}|${bodyId}`,
    anchor: 'self',
    hitFrame: 7,
    drawScale: 0.88,
    offsetY: -20,
    flipX: true,
    customPalettes: [],
    project: {
      stage: { width: 96, height: 96 },
      clip: { frameCount: 18, fps: 24 },
      layers: [
        {
          id: 'boss_ult',
          kind: 'body',
          bodyId,
          paletteId,
          elementId,
          traits: [{ traitId: 'shock_rings' }, { traitId: 'glitch_tear' }],
          frameStart: 0,
          offsetX: 0,
          offsetY: 0,
          scale: 0.86,
          seed: isArchitect ? 901 : 709,
        },
      ],
    },
  }
}
