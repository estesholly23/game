import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Sparkles, X } from 'lucide-react'
import { formatEffectShort } from '../game/combat'
import {
  drawEnemySprite,
  drawHeroSprite,
  type EnemyPose,
  type HeroPose,
} from '../game/pixelSprites'
import type {
  CombatEntityStatus,
  EnemyAdaptation,
  EnemyIntent,
  EnemyTemplate,
  FloatingText,
  ScreenTintType,
  SigilType,
  SynthesizedCard,
  VfxScript,
} from '../types/game'
import { ComposableVfxEngine } from '../vfx/ComposableVfxEngine'
import { PixelFxEngine } from '../vfx/PixelFxEngine'

export interface ForgeTokenBrief {
  label: string
  glyph: string
  color: string
}

export interface ForgeTokensInfo {
  tokenA: ForgeTokenBrief
  tokenB: ForgeTokenBrief
}

export interface StageBannerInfo {
  key: number
  floor: number
  name: string
  title: string
  adaptBadge?: string
}

export interface FxImpactMeta {
  usedDspAudio?: boolean
}

export interface BattleCanvasHandle {
  playSkillFx: (
    vfxId: string,
    target: 'enemy' | 'self',
    palette?: string[],
    onImpact?: (meta?: FxImpactMeta) => void,
    vfxScript?: VfxScript,
    opts?: { castStyle?: 'attack' | 'buff'; silentPose?: boolean; card?: SynthesizedCard },
  ) => void
  prebakeCardFx: (card: SynthesizedCard) => void
  playEnemyAttackFx: (
    intentKind: EnemyIntent['kind'],
    spriteKind: EnemyTemplate['spriteKind'],
    onImpact?: (meta?: FxImpactMeta) => void,
  ) => void
  playForgeComplete: (card: SynthesizedCard) => void
  pushPopup: (target: 'enemy' | 'player', text: string, color: string) => void
  shakeScreen: (amount?: number) => void
  clearEffects: () => void
}

interface BattleCanvasProps {
  floor: number
  enemy: EnemyTemplate
  enemyHp: number
  enemyShield: number
  enemyStatus: CombatEntityStatus
  enemyIntent: EnemyIntent
  adaptations: EnemyAdaptation[]
  playerHp: number
  playerMaxHp: number
  playerShield: number
  playerAp: number
  playerMaxAp: number
  playerStatus: CombatEntityStatus
  bannerInfo?: StageBannerInfo | null
  synthesizing?: boolean
  forgeTokens?: ForgeTokensInfo | null
}

interface DustMote {
  x: number
  y: number
  vy: number
  size: number
  alpha: number
}

interface ActiveTint {
  kind: ScreenTintType
  life: number
  maxLife: number
}

interface ActiveSigil {
  kind: SigilType
  side: 'hero' | 'enemy'
  color: string
  life: number
  maxLife: number
}

interface ActionSpark {
  x: number
  y: number
  vx: number
  vy: number
  color: string
  size: number
  life: number
  maxLife: number
}

interface HeroAnimState {
  pose: HeroPose
  timer: number
  maxTimer: number
  accent: string
}

interface EnemyAnimState {
  pose: EnemyPose
  timer: number
  maxTimer: number
  dissolve: number
}

interface ForgeBurstState {
  life: number
  maxLife: number
  primary: string
  secondary: string
  glow: string
}

interface BadgeDetail {
  id: string
  side: 'left' | 'right'
  icon: string
  title: string
  category: string
  categoryCls: string
  detail: string
  timing?: string
}

const LOGICAL_H = 162

const FLOOR_THEMES = [
  { wall: '#0c1120', arch: '#162038', floor: '#182238', trim: '#2f426b', step: '#111829', dust: '#38bdf8' },
  { wall: '#0b1324', arch: '#142442', floor: '#152544', trim: '#2d5282', step: '#0f1b33', dust: '#67e8f9' },
  { wall: '#170d14', arch: '#291520', floor: '#24141d', trim: '#63283b', step: '#1a0e16', dust: '#fb923c' },
  { wall: '#110e24', arch: '#1f183d', floor: '#1c1738', trim: '#4b3685', step: '#14102b', dust: '#e879f9' },
  { wall: '#130b20', arch: '#24123b', floor: '#1b102c', trim: '#7e22ce', step: '#120a1f', dust: '#fde047' },
]

function describeEnemyIntent(intent: EnemyIntent, stunned: boolean, weakenTurns: number): BadgeDetail {
  if (stunned) {
    return {
      id: 'enemy-intent',
      side: 'right',
      icon: '⚡',
      title: '敌方已眩晕',
      category: '控制生效',
      categoryCls: 'bg-amber-500/20 text-amber-300 border-amber-500/50',
      detail: '敌人本回合行动已被强行打断，轮到它时将直接跳过出招。',
      timing: '触发时机：敌方回合开始时消耗眩晕并跳过本回合动作。',
    }
  }
  const hits = Math.max(1, intent.hits ?? 1)
  const basePerHit = intent.damage
  const actualPerHit = weakenTurns > 0 ? Math.round(basePerHit * 0.72) : basePerHit
  const actualTotal = actualPerHit * hits
  const dmgDesc = hits > 1 ? `${actualPerHit}×${hits}（共 ${actualTotal} 点）` : `${actualTotal} 点`
  const weakNote = weakenTurns > 0 ? `（受虚弱 28% 减伤后）` : ''

  if (intent.kind === 'defend') {
    const sh = intent.shield ?? 0
    return {
      id: 'enemy-intent',
      side: 'right',
      icon: '🛡',
      title: `敌方意图 · 铁壁反击`,
      category: '敌方意图',
      categoryCls: 'bg-sky-500/20 text-sky-300 border-sky-500/50',
      detail: `敌人将先获得 ${sh} 点护盾，随后发起 ${dmgDesc}反击伤害${weakNote}。`,
      timing: '建议：本回合可叠盾防御、施加易伤或直接眩晕打断。',
    }
  }
  if (intent.kind === 'debuff') {
    const isWeaken = intent.debuff === 'weaken'
    const debuffDesc = isWeaken
      ? `🥀虚弱（你的直伤降低 25%，持续 ${intent.debuffTurns ?? 2} 回合）`
      : `🔥灼烧（每回合 ${intent.debuffValue ?? 2} 点，持续 ${intent.debuffTurns ?? 2} 回合）`
    return {
      id: 'enemy-intent',
      side: 'right',
      icon: isWeaken ? '🥀' : '🔥',
      title: `敌方意图 · 异常侵袭`,
      category: '敌方意图',
      categoryCls: isWeaken
        ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/50'
        : 'bg-orange-500/20 text-orange-300 border-orange-500/50',
      detail: `敌人将造成 ${dmgDesc}伤害${weakNote}，并附加 ${debuffDesc}。`,
      timing: '建议：可用「净化」类技能清除异常，或叠加护盾硬吃。',
    }
  }
  if (intent.kind === 'heavy') {
    return {
      id: 'enemy-intent',
      side: 'right',
      icon: '💥',
      title: `敌方意图 · 蓄力重击`,
      category: '高危攻击',
      categoryCls: 'bg-rose-500/25 text-rose-200 border-rose-500/60',
      detail: `敌人正在蓄力，回合结束后将砸下 ${dmgDesc}高额重击${weakNote}！`,
      timing: '建议：优先使用眩晕、虚弱、反制或高额护盾化解。',
    }
  }
  return {
    id: 'enemy-intent',
    side: 'right',
    icon: '⚔',
    title: hits > 1 ? `敌方意图 · 连击攻势` : `敌方意图 · 直接攻击`,
    category: '敌方意图',
    categoryCls: 'bg-rose-500/20 text-rose-300 border-rose-500/50',
    detail: `敌方回合将对你发起 ${dmgDesc}直接攻击${weakNote}。`,
    timing: '护盾可优先抵挡此伤害。',
  }
}

export const BattleCanvas = forwardRef<BattleCanvasHandle, BattleCanvasProps>(
  function BattleCanvas(props, ref) {
    const wrapRef = useRef<HTMLDivElement | null>(null)
    const canvasRef = useRef<HTMLCanvasElement | null>(null)
    const fxEngineRef = useRef<PixelFxEngine>(new PixelFxEngine())
    const composableFxRef = useRef<ComposableVfxEngine>(new ComposableVfxEngine())
    const popupsRef = useRef<FloatingText[]>([])
    const tintRef = useRef<ActiveTint | null>(null)
    const sigilsRef = useRef<ActiveSigil[]>([])
    const sparksRef = useRef<ActionSpark[]>([])
    const forgeBurstRef = useRef<ForgeBurstState | null>(null)
    const forgeTickRef = useRef(0)
    const pendingTimersRef = useRef<number[]>([])
    const showcaseTimerRef = useRef<number | null>(null)
    const [forgedShowcase, setForgedShowcase] = useState<{ key: number; card: SynthesizedCard } | null>(null)

    const shakeRef = useRef(0)
    const hitStopRef = useRef(0)
    const enemyFlashRef = useRef(0)
    const heroFlashRef = useRef(0)
    const heroLungeRef = useRef(0)
    const enemyRecoilRef = useRef(0)

    const heroAnimRef = useRef<HeroAnimState>({
      pose: 'idle',
      timer: 0,
      maxTimer: 1,
      accent: '#fde047',
    })
    const enemyAnimRef = useRef<EnemyAnimState>({
      pose: 'idle',
      timer: 0,
      maxTimer: 1,
      dissolve: 0,
    })

    const logicalRef = useRef({ w: 360, h: LOGICAL_H })
    const stateRef = useRef(props)
    stateRef.current = props

    const [activeBadge, setActiveBadge] = useState<BadgeDetail | null>(null)

    // 预热 Boss 重击四层特效，并在卸载时释放 Web Worker
    useEffect(() => {
      composableFxRef.current.prebakeBossHeavies()
      return () => {
        composableFxRef.current.dispose()
      }
    }, [])

    // 切关时自动关闭状态弹窗，且重置敌人崩解状态
    useEffect(() => {
      setActiveBadge(null)
      enemyAnimRef.current = { pose: 'idle', timer: 0, maxTimer: 1, dissolve: 0 }
    }, [props.floor])

    // 敌人血量归零时自动进入击倒像素崩解状态
    useEffect(() => {
      if (props.enemyHp <= 0) {
        if (enemyAnimRef.current.pose !== 'defeat') {
          enemyAnimRef.current = { pose: 'defeat', timer: 42, maxTimer: 42, dissolve: 0.04 }
        }
      } else if (enemyAnimRef.current.pose === 'defeat') {
        enemyAnimRef.current = { pose: 'idle', timer: 0, maxTimer: 1, dissolve: 0 }
      }
    }, [props.enemyHp])

    // 点击外部或按 Esc 关闭状态详情浮卡
    useEffect(() => {
      if (!activeBadge) return
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setActiveBadge(null)
      }
      const onPointerDown = (e: PointerEvent) => {
        const target = e.target as HTMLElement | null
        if (target?.closest('[data-status-badge]') || target?.closest('[data-status-popover]')) {
          return
        }
        setActiveBadge(null)
      }
      window.addEventListener('keydown', onKey)
      window.addEventListener('pointerdown', onPointerDown)
      return () => {
        window.removeEventListener('keydown', onKey)
        window.removeEventListener('pointerdown', onPointerDown)
      }
    }, [activeBadge])

    const scheduleTimer = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        pendingTimersRef.current = pendingTimersRef.current.filter((t) => t !== id)
        fn()
      }, ms)
      pendingTimersRef.current.push(id)
    }

    const clearPendingTimers = () => {
      for (const id of pendingTimersRef.current) {
        window.clearTimeout(id)
      }
      pendingTimersRef.current = []
    }

    const getCoords = () => {
      const { w, h } = logicalRef.current
      // 抬高地平线至画布 ~66% 处，下方立体城台衔接抬高后的悬浮工作台
      const groundY = Math.round(h * 0.66)
      const centerX = Math.round(w / 2)
      const span = Math.min(92, Math.max(66, Math.round(w * 0.22)))
      const heroX = Math.max(42, centerX - span)
      const enemyX = Math.min(w - 42, centerX + span)
      return { w, h, groundY, centerX, heroX, enemyX }
    }

    const emitSparks = (
      cx: number,
      cy: number,
      count: number,
      color: string,
      mode: 'gather' | 'burst' | 'rise' | 'hit',
    ) => {
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2
        if (mode === 'gather') {
          const dist = 7 + Math.random() * 8
          sparksRef.current.push({
            x: cx + Math.cos(angle) * dist,
            y: cy + Math.sin(angle) * dist,
            vx: (-Math.cos(angle) * dist) / 10,
            vy: (-Math.sin(angle) * dist) / 10,
            color: i % 3 === 0 ? '#ffffff' : color,
            size: 1,
            life: 11,
            maxLife: 11,
          })
        } else if (mode === 'rise') {
          sparksRef.current.push({
            x: cx + (Math.random() - 0.5) * 16,
            y: cy + (Math.random() - 0.5) * 8,
            vx: (Math.random() - 0.5) * 0.25,
            vy: -(0.45 + Math.random() * 0.6),
            color: i % 3 === 0 ? '#ffffff' : color,
            size: i % 4 === 0 ? 2 : 1,
            life: 20 + Math.floor(Math.random() * 10),
            maxLife: 30,
          })
        } else if (mode === 'hit') {
          const speed = 0.8 + Math.random() * 1.6
          sparksRef.current.push({
            x: cx + (Math.random() - 0.5) * 6,
            y: cy + (Math.random() - 0.5) * 8,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 0.4,
            color: i % 2 === 0 ? '#ffffff' : color,
            size: i % 3 === 0 ? 2 : 1,
            life: 14 + Math.floor(Math.random() * 8),
            maxLife: 22,
          })
        } else {
          const speed = 0.6 + Math.random() * 1.4
          sparksRef.current.push({
            x: cx,
            y: cy,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            color: i % 3 === 0 ? '#ffffff' : color,
            size: 1,
            life: 14,
            maxLife: 14,
          })
        }
      }
    }

    useImperativeHandle(ref, () => ({
      prebakeCardFx(card) {
        composableFxRef.current.prebakeCard(card)
      },
      playSkillFx(vfxId, target, palette, onImpact, vfxScript, opts) {
        const accent = palette?.[2] ?? palette?.[1] ?? '#fde047'
        const castStyle = opts?.castStyle ?? (target === 'self' ? 'buff' : 'attack')
        const silentPose = Boolean(opts?.silentPose)
        const sourceCard = opts?.card

        const launchFx = () => {
          const { heroX, enemyX, groundY } = getCoords()
          if (!silentPose) {
            if (castStyle === 'buff') {
              heroAnimRef.current = { pose: 'cast_buff', timer: 24, maxTimer: 24, accent }
              heroLungeRef.current = 2
              emitSparks(heroX + 2, groundY - 12, 14, accent, 'rise')
            } else {
              heroAnimRef.current = { pose: 'cast_attack', timer: 22, maxTimer: 22, accent }
              heroLungeRef.current = 11
              emitSparks(heroX + 11, groundY - 13, 10, accent, 'burst')
            }
          }

          // 1. 全屏瞬间滤镜与像素旋转图腾（AIGC 演出剧本）
          if (vfxScript?.screen_tint && vfxScript.screen_tint !== 'none') {
            tintRef.current = { kind: vfxScript.screen_tint, life: 28, maxLife: 28 }
          }
          if (vfxScript?.sigil && vfxScript.sigil !== 'none') {
            const sigColor =
              vfxScript.screen_tint === 'crimson'
                ? '#ef4444'
                : vfxScript.screen_tint === 'gold'
                  ? '#fde047'
                  : accent
            sigilsRef.current.push({
              kind: vfxScript.sigil,
              side: target === 'self' ? 'hero' : 'enemy',
              color: sigColor,
              life: 44,
              maxLife: 44,
            })
          }

          let usedDspAudio = false
          const handleImpact = () => {
            if (target === 'enemy') {
              const live = getCoords()
              enemyFlashRef.current = 10
              enemyRecoilRef.current = 8
              shakeRef.current = Math.max(shakeRef.current, sourceCard && sourceCard.ap_cost >= 3 ? 8 : 6)
              hitStopRef.current = sourceCard && sourceCard.ap_cost >= 3 ? 4 : 3
              if (enemyAnimRef.current.pose !== 'defeat') {
                enemyAnimRef.current = { pose: 'hurt', timer: 16, maxTimer: 16, dissolve: 0 }
              }
              emitSparks(live.enemyX, live.groundY - 12, 12, accent, 'hit')
            }
            onImpact?.({ usedDspAudio })
          }

          // 2. 混合双引擎主特效：优先播放预烘焙的四层动态像素特效与程序化 DSP 音轨，未命中缓存则无缝回退 pixelfx
          const composableRes =
            sourceCard && !silentPose
              ? composableFxRef.current.playCard(sourceCard, handleImpact)
              : { played: false, audioPlayed: false }
          usedDspAudio = composableRes.audioPlayed

          if (!composableRes.played) {
            fxEngineRef.current.spawn(
              vfxId,
              { heroX, enemyX, groundY },
              { target, direction: 'player_to_enemy' },
              palette,
              handleImpact,
            )
          }

          // 3. 可选副特效连招叠加
          if (vfxScript?.secondary_vfx && vfxScript.secondary_vfx !== vfxId) {
            const secId = vfxScript.secondary_vfx
            scheduleTimer(() => {
              const live = getCoords()
              fxEngineRef.current.spawn(
                secId,
                { heroX: live.heroX, enemyX: live.enemyX, groundY: live.groundY },
                { target, direction: 'player_to_enemy' },
                palette,
              )
            }, 170)
          }
        }

        if (silentPose) {
          scheduleTimer(launchFx, 130)
          return
        }

        // 前摇蓄力（125ms）：下蹲拉杖 + 杖尖聚能火花
        const initCoords = getCoords()
        heroAnimRef.current = { pose: 'windup', timer: 10, maxTimer: 10, accent }
        heroLungeRef.current = -4
        emitSparks(initCoords.heroX - 6, initCoords.groundY - 18, 8, accent, 'gather')
        scheduleTimer(launchFx, 125)
      },

      playEnemyAttackFx(intentKind, spriteKind, onImpact) {
        const initCoords = getCoords()
        const coreColor =
          spriteKind === 'golem'
            ? '#38bdf8'
            : spriteKind === 'furnace'
              ? '#f97316'
              : spriteKind === 'twins'
                ? '#f472b6'
                : spriteKind === 'architect'
                  ? '#e879f9'
                  : '#ef4444'

        // 敌方前摇蓄力（140ms）
        enemyAnimRef.current = { pose: 'windup', timer: 11, maxTimer: 11, dissolve: 0 }
        enemyRecoilRef.current = 4
        emitSparks(initCoords.enemyX, initCoords.groundY - 13, 10, coreColor, 'gather')

        const triggerHeroImpact = (heavy = false, usedDspAudio = false) => {
          const live = getCoords()
          heroFlashRef.current = 10
          heroLungeRef.current = heavy ? -9 : -6
          heroAnimRef.current = {
            pose: 'hurt',
            timer: 16,
            maxTimer: 16,
            accent: '#f43f5e',
          }
          hitStopRef.current = heavy ? 4 : 3
          shakeRef.current = Math.max(shakeRef.current, heavy ? 9 : 6)
          emitSparks(live.heroX, live.groundY - 12, heavy ? 16 : 11, coreColor, 'hit')
          onImpact?.({ usedDspAudio })
        }

        scheduleTimer(() => {
          const { heroX, enemyX, groundY } = getCoords()

          if (intentKind === 'defend') {
            enemyAnimRef.current = { pose: 'defend', timer: 20, maxTimer: 20, dissolve: 0 }
            fxEngineRef.current.spawn(
              'holy/divine-shield',
              { heroX, enemyX, groundY },
              { target: 'self', anchorSide: 'enemy' },
              ['#1e293b', '#0ea5e9', '#38bdf8', '#ffffff'],
            )
            scheduleTimer(() => {
              const live = getCoords()
              enemyAnimRef.current = { pose: 'attack', timer: 20, maxTimer: 20, dissolve: 0 }
              enemyRecoilRef.current = -10
              emitSparks(live.enemyX - 10, live.groundY - 12, 8, coreColor, 'burst')
              const projId = spriteKind === 'golem' ? 'ice/ice-lance' : 'fire/fireball'
              const pal =
                spriteKind === 'golem'
                  ? ['#0c4a6e', '#0284c7', '#7dd3fc', '#ffffff']
                  : ['#450a0a', '#dc2626', '#f97316', '#fef08a']
              fxEngineRef.current.spawn(
                projId,
                { heroX: live.heroX, enemyX: live.enemyX, groundY: live.groundY },
                { target: 'enemy', direction: 'enemy_to_player', anchorSide: 'hero' },
                pal,
                () => triggerHeroImpact(false),
              )
            }, 160)
            return
          }

          enemyAnimRef.current = { pose: 'attack', timer: 22, maxTimer: 22, dissolve: 0 }
          enemyRecoilRef.current = intentKind === 'heavy' ? -14 : -11
          emitSparks(enemyX - 10, groundY - 13, 10, coreColor, 'burst')

          if (intentKind === 'debuff') {
            const debuffId = spriteKind === 'furnace' ? 'fire/flame-pillar' : 'nature/poison-cloud'
            const pal =
              spriteKind === 'furnace'
                ? ['#450a0a', '#dc2626', '#f97316', '#fde047']
                : ['#052e16', '#6b21a8', '#a3e635', '#fef08a']
            fxEngineRef.current.spawn(
              debuffId,
              { heroX, enemyX, groundY },
              { target: 'enemy', direction: 'enemy_to_player', anchorSide: 'hero' },
              pal,
              () => triggerHeroImpact(false),
            )
            return
          }

          if (intentKind === 'heavy') {
            // 第 4/5 层精英与终极 Boss 重击优先使用四层次元斩/黑洞演出与 DSP 打击音轨，未命中自动回退 pixelfx
            let bossDspAudio = false
            const bossRes =
              spriteKind === 'twins' || spriteKind === 'architect'
                ? composableFxRef.current.playBossHeavy(spriteKind, () =>
                    triggerHeroImpact(true, bossDspAudio),
                  )
                : { played: false, audioPlayed: false }
            bossDspAudio = bossRes.audioPlayed
            if (bossRes.played) return

            const heavyId =
              spriteKind === 'architect'
                ? 'lightning/lightning-strike'
                : spriteKind === 'furnace'
                  ? 'explosions/big-explosion'
                  : 'explosions/plasma-explosion'
            fxEngineRef.current.spawn(
              heavyId,
              { heroX, enemyX, groundY },
              { target: 'enemy', direction: 'enemy_to_player', anchorSide: 'hero' },
              ['#311042', '#e11d48', '#f97316', '#fef08a'],
              () => triggerHeroImpact(true),
            )
            return
          }

          let atkId = 'explosions/small-explosion'
          let pal = ['#451a03', '#b45309', '#f97316', '#fde047']
          if (spriteKind === 'golem') {
            atkId = 'ice/ice-lance'
            pal = ['#0c4a6e', '#0284c7', '#7dd3fc', '#ffffff']
          } else if (spriteKind === 'furnace') {
            atkId = 'fire/fireball'
            pal = ['#450a0a', '#dc2626', '#fb923c', '#fef08a']
          } else if (spriteKind === 'twins') {
            atkId = 'arcane/star-fall'
            pal = ['#311042', '#ec4899', '#38bdf8', '#ffffff']
          } else if (spriteKind === 'architect') {
            atkId = 'lightning/chain-lightning'
            pal = ['#1e1b4b', '#7c3aed', '#f43f5e', '#fef08a']
          }

          fxEngineRef.current.spawn(
            atkId,
            { heroX, enemyX, groundY },
            { target: 'enemy', direction: 'enemy_to_player', anchorSide: 'hero' },
            pal,
            () => triggerHeroImpact(false),
          )
        }, 140)
      },

      playForgeComplete(card) {
        const { heroX, enemyX, groundY, centerX } = getCoords()
        const forgeY = groundY - 40
        const pal = card.palette?.length >= 3 ? card.palette : ['#1e1b4b', '#f59e0b', '#fde047', '#ffffff']
        const primary = pal[2] || '#fde047'
        const secondary = pal[1] || '#38bdf8'
        const glow = pal[3] || '#ffffff'
        const isAi = card.engine_mode === 'llm'

        // 1. 中央法阵双环大冲击波 + 十字星芒
        forgeBurstRef.current = {
          life: 44,
          maxLife: 44,
          primary,
          secondary,
          glow,
        }

        // 2. 42 颗主题色高速放射状像素星火
        for (let i = 0; i < 42; i++) {
          const angle = (Math.PI * 2 * i) / 42 + (Math.random() - 0.5) * 0.22
          const speed = 1.15 + Math.random() * 2.55
          sparksRef.current.push({
            x: centerX + (Math.random() - 0.5) * 6,
            y: forgeY + (Math.random() - 0.5) * 6,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            color: i % 4 === 0 ? glow : i % 2 === 0 ? primary : secondary,
            size: i % 3 === 0 ? 2 : 1,
            life: 20 + Math.floor(Math.random() * 16),
            maxLife: 36,
          })
        }

        // 3. 中央精准锚定 pixelfx 双层大爆发粒子；高分/3AP 卡叠加四层 shock_rings + cross_flare
        if (card.ap_cost >= 3 || card.power_score >= 88) {
          composableFxRef.current.playForgeBurst(card)
        }
        fxEngineRef.current.spawn(
          'explosions/plasma-explosion',
          { heroX, enemyX, groundY },
          { target: 'enemy', anchorSide: 'center', offsetY: -40 },
          pal,
        )
        scheduleTimer(() => {
          const live = getCoords()
          fxEngineRef.current.spawn(
            'arcane/time-stop',
            { heroX: live.heroX, enemyX: live.enemyX, groundY: live.groundY },
            { target: 'enemy', anchorSide: 'center', offsetY: -36 },
            pal,
          )
        }, 70)

        // 4. 轻震屏 + 氛围短闪 + 主角举杖成卡姿态
        shakeRef.current = Math.max(shakeRef.current, 4.5)
        tintRef.current = { kind: isAi ? 'violet' : 'gold', life: 16, maxLife: 16 }
        heroAnimRef.current = { pose: 'cast_buff', timer: 20, maxTimer: 20, accent: primary }

        // 5. 舞台中央成卡亮相卡面（1.38s 非阻塞展示）
        if (showcaseTimerRef.current) window.clearTimeout(showcaseTimerRef.current)
        setForgedShowcase({ key: Date.now() + Math.random(), card })
        showcaseTimerRef.current = window.setTimeout(() => {
          setForgedShowcase(null)
        }, 1400)
      },
      pushPopup(target, text, color) {
        const { heroX, enemyX, groundY } = getCoords()
        const bx = target === 'enemy' ? enemyX : heroX
        const by = groundY - 28
        popupsRef.current.push({
          id: `${Date.now()}_${Math.random()}`,
          x: bx - 12 + (Math.random() - 0.5) * 14,
          y: by + (Math.random() - 0.5) * 6,
          text,
          color,
          life: 48,
          maxLife: 48,
        })
      },

      shakeScreen(amount = 6) {
        shakeRef.current = Math.max(shakeRef.current, amount)
        heroFlashRef.current = 8
      },

      clearEffects() {
        clearPendingTimers()
        if (showcaseTimerRef.current) {
          window.clearTimeout(showcaseTimerRef.current)
          showcaseTimerRef.current = null
        }
        setForgedShowcase(null)
        fxEngineRef.current.clear()
        composableFxRef.current.clear()
        sigilsRef.current = []
        sparksRef.current = []
        forgeBurstRef.current = null
        tintRef.current = null
        popupsRef.current = []
        shakeRef.current = 0
        hitStopRef.current = 0
        enemyFlashRef.current = 0
        heroFlashRef.current = 0
        heroLungeRef.current = 0
        enemyRecoilRef.current = 0
        heroAnimRef.current = { pose: 'idle', timer: 0, maxTimer: 1, accent: '#fde047' }
        enemyAnimRef.current = { pose: 'idle', timer: 0, maxTimer: 1, dissolve: 0 }
      },
    }))

    useEffect(() => {
      const wrap = wrapRef.current
      const canvas = canvasRef.current
      if (!wrap || !canvas) return

      const updateSize = () => {
        const rect = wrap.getBoundingClientRect()
        if (rect.width <= 0 || rect.height <= 0) return
        // 恒定逻辑高度连续比例，彻底消除 Math.floor 台阶导致的突然缩小和特效错位
        const lw = Math.max(280, Math.min(520, Math.round(LOGICAL_H * (rect.width / rect.height))))
        const lh = LOGICAL_H
        if (logicalRef.current.w !== lw || logicalRef.current.h !== lh) {
          logicalRef.current = { w: lw, h: lh }
          canvas.width = lw
          canvas.height = lh
        }
      }

      updateSize()
      const ro = new ResizeObserver(updateSize)
      ro.observe(wrap)

      const ctx = canvas.getContext('2d')
      if (!ctx) return () => ro.disconnect()
      ctx.imageSmoothingEnabled = false

      const dustMotes: DustMote[] = Array.from({ length: 18 }, (_, i) => ({
        x: (i * 53) % 360,
        y: (i * 23) % 100,
        vy: 0.07 + (i % 4) * 0.035,
        size: i % 3 === 0 ? 2 : 1,
        alpha: 0.25 + (i % 4) * 0.12,
      }))

      let rafId = 0
      let last = performance.now()
      let tick = 0

      const drawBrazier = (bx: number, groundY: number, tickNow: number) => {
        ctx.fillStyle = '#334155'
        ctx.fillRect(bx - 4, groundY - 6, 8, 6)
        ctx.fillStyle = '#1e293b'
        ctx.fillRect(bx - 5, groundY - 8, 10, 2)
        const f = Math.floor(tickNow / 8) % 3
        ctx.fillStyle = '#f97316'
        ctx.fillRect(bx - 3, groundY - 11 - (f === 1 ? 1 : 0), 6, 3)
        ctx.fillStyle = '#fde047'
        ctx.fillRect(bx - 1, groundY - 12 - (f === 2 ? 2 : 0), 2, 3)
      }

      const drawMiniBar = (
        cx: number,
        y: number,
        hp: number,
        maxHp: number,
        shield: number,
        color: string,
      ) => {
        const barW = 28
        const x0 = Math.round(cx - barW / 2)
        ctx.fillStyle = '#090d16'
        ctx.fillRect(x0 - 1, y - 1, barW + 2, 5)
        const fillW = Math.max(0, Math.round((hp / Math.max(1, maxHp)) * barW))
        ctx.fillStyle = color
        ctx.fillRect(x0, y, fillW, 3)
        if (shield > 0) {
          const shW = Math.min(barW, Math.round((shield / Math.max(1, maxHp)) * barW) + 2)
          ctx.fillStyle = '#38bdf8'
          ctx.fillRect(x0, y + 3, shW, 1)
        }
      }

      const drawPixelRing = (cx: number, cy: number, radius: number, color: string, steps = 28) => {
        ctx.fillStyle = color
        for (let i = 0; i < steps; i++) {
          const a = (i / steps) * Math.PI * 2
          const px = Math.round(cx + Math.cos(a) * radius)
          const py = Math.round(cy + Math.sin(a) * radius)
          ctx.fillRect(px, py, 1, 1)
        }
      }

      const drawSigil = (sig: ActiveSigil, cx: number, cy: number, tickNow: number) => {
        const progress = 1 - sig.life / sig.maxLife
        const alpha = progress < 0.2 ? progress / 0.2 : Math.max(0, 1 - (progress - 0.2) / 0.8)
        const r = Math.round(12 + progress * 10)
        const rot = tickNow * 0.12

        ctx.save()
        ctx.globalAlpha = alpha * 0.9
        if (sig.kind === 'eye') {
          drawPixelRing(cx, cy, r, sig.color, 36)
          drawPixelRing(cx, cy, Math.round(r * 0.55), '#ffffff', 24)
          ctx.fillStyle = '#09090b'
          ctx.fillRect(cx - 2, cy - 2, 4, 4)
          ctx.fillStyle = sig.color
          for (let k = 0; k < 3; k++) {
            const a = rot + (k * Math.PI * 2) / 3
            const tx = Math.round(cx + Math.cos(a) * r * 0.55)
            const ty = Math.round(cy + Math.sin(a) * r * 0.55)
            ctx.fillRect(tx - 1, ty - 1, 3, 3)
          }
        } else if (sig.kind === 'clock') {
          drawPixelRing(cx, cy, r, '#fde047', 32)
          for (let k = 0; k < 12; k++) {
            const a = (k / 12) * Math.PI * 2
            ctx.fillStyle = '#ffffff'
            ctx.fillRect(Math.round(cx + Math.cos(a) * (r - 2)), Math.round(cy + Math.sin(a) * (r - 2)), 1, 1)
          }
          ctx.fillStyle = '#fde047'
          for (let d = 0; d < r - 3; d++) {
            ctx.fillRect(Math.round(cx + Math.cos(rot * 1.5) * d), Math.round(cy + Math.sin(rot * 1.5) * d), 1, 1)
            ctx.fillRect(Math.round(cx + Math.cos(-rot * 0.4) * d * 0.6), Math.round(cy + Math.sin(-rot * 0.4) * d * 0.6), 1, 1)
          }
        } else if (sig.kind === 'crosshair') {
          drawPixelRing(cx, cy, r, sig.color, 28)
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(cx - r - 4, cy, r * 2 + 9, 1)
          ctx.fillRect(cx, cy - r - 4, 1, r * 2 + 9)
        } else if (sig.kind === 'spiral') {
          ctx.fillStyle = sig.color
          for (let i = 0; i < 36; i++) {
            const a = rot + i * 0.35
            const rad = (i / 36) * r
            ctx.fillRect(Math.round(cx + Math.cos(a) * rad), Math.round(cy + Math.sin(a) * rad), 2, 2)
          }
        } else {
          drawPixelRing(cx, cy, r, sig.color, 6)
          drawPixelRing(cx, cy, Math.round(r * 0.7), '#ffffff', 24)
        }
        ctx.restore()
      }

      const loop = (now: number) => {
        const dt = (now - last) / 1000
        last = now
        const frozen = hitStopRef.current > 0
        if (frozen) {
          hitStopRef.current--
        } else {
          tick++
        }

        const st = stateRef.current
        const { w, h, groundY, centerX, heroX, enemyX } = getCoords()
        const theme = FLOOR_THEMES[Math.min(FLOOR_THEMES.length - 1, Math.max(0, st.floor - 1))]

        ctx.imageSmoothingEnabled = false
        ctx.save()

        if (shakeRef.current > 0) {
          ctx.translate(
            Math.round((Math.random() - 0.5) * shakeRef.current),
            Math.round((Math.random() - 0.5) * shakeRef.current),
          )
          shakeRef.current *= 0.82
          if (shakeRef.current < 0.35) shakeRef.current = 0
        }

        if (!frozen) {
          if (enemyFlashRef.current > 0) enemyFlashRef.current--
          if (heroFlashRef.current > 0) heroFlashRef.current--
          if (Math.abs(heroLungeRef.current) > 0.25) heroLungeRef.current *= 0.84
          else heroLungeRef.current = 0
          if (Math.abs(enemyRecoilRef.current) > 0.25) enemyRecoilRef.current *= 0.84
          else enemyRecoilRef.current = 0

          if (heroAnimRef.current.timer > 0) {
            heroAnimRef.current.timer--
            if (heroAnimRef.current.timer === 0) {
              heroAnimRef.current.pose = 'idle'
            }
          }
          if (enemyAnimRef.current.pose === 'defeat') {
            enemyAnimRef.current.dissolve = Math.min(1, enemyAnimRef.current.dissolve + 0.028)
          } else if (enemyAnimRef.current.timer > 0) {
            enemyAnimRef.current.timer--
            if (enemyAnimRef.current.timer === 0) {
              enemyAnimRef.current.pose = 'idle'
            }
          }

          // 合成期间：主角杖尖持续向战场中央法阵灌注能量流，双词元轨道甩出星火
          if (st.synthesizing) {
            forgeTickRef.current++
            const forgeY = groundY - 40
            const colorA = st.forgeTokens?.tokenA.color || '#f59e0b'
            const colorB = st.forgeTokens?.tokenB.color || '#38bdf8'

            if (tick % 3 === 0) {
              const sx = heroX + 6
              const sy = groundY - 19
              const dx = centerX - sx
              const dy = forgeY - sy
              const steps = 16
              sparksRef.current.push({
                x: sx + (Math.random() - 0.5) * 4,
                y: sy + (Math.random() - 0.5) * 4,
                vx: dx / steps + (Math.random() - 0.5) * 0.3,
                vy: dy / steps + (Math.random() - 0.5) * 0.3,
                color: tick % 6 === 0 ? colorA : colorB,
                size: tick % 9 === 0 ? 2 : 1,
                life: steps,
                maxLife: steps,
              })
            }

            if (tick % 2 === 0) {
              const ft = forgeTickRef.current
              const orbitR = 14 + Math.sin(ft * 0.14) * 5 + Math.max(0, 12 - ft * 0.35)
              const ang = ft * 0.19
              const ax = centerX + Math.cos(ang) * orbitR
              const ay = forgeY + Math.sin(ang) * orbitR * 0.72
              const bx = centerX - Math.cos(ang) * orbitR
              const by = forgeY - Math.sin(ang) * orbitR * 0.72
              sparksRef.current.push({
                x: ax,
                y: ay,
                vx: (centerX - ax) * 0.06 + (Math.random() - 0.5) * 0.35,
                vy: (forgeY - ay) * 0.06 + (Math.random() - 0.5) * 0.35,
                color: colorA,
                size: 2,
                life: 14,
                maxLife: 14,
              })
              sparksRef.current.push({
                x: bx,
                y: by,
                vx: (centerX - bx) * 0.06 + (Math.random() - 0.5) * 0.35,
                vy: (forgeY - by) * 0.06 + (Math.random() - 0.5) * 0.35,
                color: colorB,
                size: 2,
                life: 14,
                maxLife: 14,
              })
            }
          } else {
            forgeTickRef.current = 0
          }
        }

        // 1. 远景地下城墙体
        ctx.fillStyle = theme.wall
        ctx.fillRect(0, 0, w, groundY)

        // 背景石砖纹理
        ctx.fillStyle = 'rgba(255,255,255,0.035)'
        for (let by = 12; by < groundY; by += 12) {
          ctx.fillRect(0, by, w, 1)
          const offset = (by / 12) % 2 === 0 ? 0 : 12
          for (let bx = offset; bx < w; bx += 24) {
            ctx.fillRect(bx, by - 11, 1, 11)
          }
        }

        // 中央远景高大石拱门 + 柔和天光柱
        ctx.fillStyle = theme.arch
        ctx.fillRect(centerX - 38, 12, 76, groundY - 12)
        ctx.fillStyle = theme.wall
        ctx.fillRect(centerX - 30, 20, 60, groundY - 20)
        ctx.fillStyle = 'rgba(255, 255, 255, 0.04)'
        ctx.fillRect(centerX - 18, 0, 36, groundY)

        // 对称像素火盆
        drawBrazier(centerX - 46, groundY, tick)
        drawBrazier(centerX + 46, groundY, tick)

        // 漂浮魔法微尘
        for (const m of dustMotes) {
          if (!frozen) m.y -= m.vy
          if (m.y < 6) {
            m.y = groundY - 4
            m.x = Math.random() * w
          }
          ctx.globalAlpha = m.alpha
          ctx.fillStyle = theme.dust
          ctx.fillRect(Math.round(m.x % w), Math.round(m.y), m.size, m.size)
        }
        ctx.globalAlpha = 1

        // 2. 抬高后的双层立体城台地基
        ctx.fillStyle = theme.floor
        ctx.fillRect(0, groundY, w, 16)
        ctx.fillStyle = theme.trim
        ctx.fillRect(0, groundY, w, 2)
        ctx.fillStyle = 'rgba(255,255,255,0.06)'
        for (let tx = 0; tx < w; tx += 20) {
          ctx.fillRect(tx, groundY + 2, 1, 14)
        }

        ctx.fillStyle = theme.step
        ctx.fillRect(0, groundY + 16, w, h - (groundY + 16))
        ctx.fillStyle = 'rgba(0,0,0,0.45)'
        ctx.fillRect(0, groundY + 16, w, 3)
        ctx.fillStyle = theme.trim
        ctx.globalAlpha = 0.45
        ctx.fillRect(0, groundY + 19, w, 1)
        ctx.globalAlpha = 1

        for (let px = centerX % 36; px < w; px += 36) {
          ctx.fillStyle = 'rgba(255,255,255,0.04)'
          ctx.fillRect(px, groundY + 20, 6, h - (groundY + 20))
          ctx.fillStyle = 'rgba(0,0,0,0.35)'
          ctx.fillRect(px + 6, groundY + 20, 2, h - (groundY + 20))
        }

        // 3. 角色与敌人（完整动作状态机 + 挤压拉伸 + 残影 + 崩解）
        const frameIdx = Math.floor(tick / 20) % 2
        const hX = Math.round(heroX + heroLungeRef.current)
        const eX = Math.round(enemyX + enemyRecoilRef.current)

        const heroState = heroAnimRef.current
        const enemyState = enemyAnimRef.current
        const activeHeroPose: HeroPose =
          heroState.pose !== 'idle' ? heroState.pose : st.synthesizing ? 'channel' : 'idle'

        // 挤压拉伸系数（像素清晰微弹）
        let heroSX = 1
        let heroSY = 1
        if (activeHeroPose === 'windup') {
          heroSX = 1.08
          heroSY = 0.92
        } else if (activeHeroPose === 'cast_attack') {
          heroSX = 1.12
          heroSY = 0.94
        } else if (activeHeroPose === 'cast_buff') {
          heroSX = 0.94
          heroSY = 1.1
        } else if (activeHeroPose === 'hurt') {
          heroSX = 0.88
          heroSY = 1.08
        }

        let enemySX = 1
        let enemySY = 1
        if (enemyState.pose === 'windup') {
          enemySX = 1.08
          enemySY = 0.92
        } else if (enemyState.pose === 'attack') {
          enemySX = 1.12
          enemySY = 0.94
        } else if (enemyState.pose === 'defend') {
          enemySX = 0.94
          enemySY = 1.06
        } else if (enemyState.pose === 'hurt') {
          enemySX = 0.88
          enemySY = 1.1
        }

        // 脚底投影（崩解时渐隐）
        ctx.fillStyle = 'rgba(0,0,0,0.48)'
        ctx.fillRect(hX - 8, groundY + 1, 16, 2)
        if (enemyState.dissolve < 0.85) {
          ctx.globalAlpha = Math.max(0, 1 - enemyState.dissolve)
          ctx.fillRect(eX - 11, groundY + 1, 22, 2)
          ctx.globalAlpha = 1
        }

        // 主角冲刺残影
        if (activeHeroPose === 'cast_attack' && heroLungeRef.current > 3) {
          drawHeroSprite(ctx, hX - 6, groundY, frameIdx, 'cast_attack', {
            accentColor: heroState.accent,
            alpha: 0.28,
            scaleX: heroSX,
            scaleY: heroSY,
          })
        }
        drawHeroSprite(ctx, hX, groundY, frameIdx, activeHeroPose, {
          flash: heroFlashRef.current > 0 && heroFlashRef.current % 2 === 0,
          accentColor: st.synthesizing && heroState.pose === 'idle' ? '#fbbf24' : heroState.accent,
          scaleX: heroSX,
          scaleY: heroSY,
        })

        // 敌方前扑残影
        if (enemyState.pose === 'attack' && enemyRecoilRef.current < -3) {
          drawEnemySprite(ctx, st.enemy.spriteKind, eX + 6, groundY, frameIdx, 'attack', {
            alpha: 0.28,
            scaleX: enemySX,
            scaleY: enemySY,
          })
        }
        if (enemyState.dissolve < 0.98) {
          drawEnemySprite(ctx, st.enemy.spriteKind, eX, groundY, frameIdx, enemyState.pose, {
            flash: enemyFlashRef.current > 0 && enemyFlashRef.current % 2 === 0,
            scaleX: enemySX,
            scaleY: enemySY,
            dissolve: enemyState.dissolve,
          })
        }

        // 动作聚能 / 武器爆闪 / 受击飞溅火花
        for (let i = sparksRef.current.length - 1; i >= 0; i--) {
          const sp = sparksRef.current[i]
          if (!frozen) {
            sp.x += sp.vx
            sp.y += sp.vy
            sp.life--
          }
          if (sp.life <= 0) {
            sparksRef.current.splice(i, 1)
            continue
          }
          ctx.globalAlpha = Math.min(1, sp.life / Math.max(1, sp.maxLife * 0.45))
          ctx.fillStyle = sp.color
          ctx.fillRect(Math.round(sp.x), Math.round(sp.y), sp.size, sp.size)
        }
        ctx.globalAlpha = 1

        // 血条稳稳嵌在城台台面
        drawMiniBar(hX, groundY + 6, st.playerHp, st.playerMaxHp, st.playerShield, '#34d399')
        drawMiniBar(eX, groundY + 6, st.enemyHp, st.enemy.maxHp, st.enemyShield, '#f43f5e')

        // 4. 像素动态旋转图腾（AIGC 演出层）
        for (let i = sigilsRef.current.length - 1; i >= 0; i--) {
          const sig = sigilsRef.current[i]
          const sx = sig.side === 'hero' ? heroX : enemyX
          drawSigil(sig, sx, groundY - 14, tick)
          if (!frozen) sig.life--
          if (sig.life <= 0) sigilsRef.current.splice(i, 1)
        }

        // 4.5 战场中央大型像素炼金法阵（聚能阶段）
        if (st.synthesizing) {
          const forgeY = groundY - 40
          const ft = forgeTickRef.current
          const colorA = st.forgeTokens?.tokenA.color || '#f59e0b'
          const colorB = st.forgeTokens?.tokenB.color || '#38bdf8'
          const pulse = 0.72 + Math.sin(ft * 0.22) * 0.28

          // 石拱门垂直能量光柱 + 地面投影阵
          ctx.fillStyle = `rgba(251, 191, 36, ${(0.08 + pulse * 0.07).toFixed(2)})`
          ctx.fillRect(centerX - 20, 4, 40, groundY - 4)
          ctx.fillStyle = `rgba(56, 189, 248, ${(0.06 + pulse * 0.06).toFixed(2)})`
          ctx.fillRect(centerX - 10, 4, 20, groundY - 4)

          ctx.globalAlpha = 0.55
          ctx.fillStyle = '#fbbf24'
          for (let i = 0; i < 20; i++) {
            const a = (Math.PI * 2 * i) / 20 + ft * 0.05
            const gx = Math.round(centerX + Math.cos(a) * 28)
            const gy = Math.round(groundY + 2 + Math.sin(a) * 4)
            ctx.fillRect(gx, gy, 2, 1)
          }

          // 外环大型旋转像素符文圈（半径 31）
          const outerR = 31
          for (let i = 0; i < 32; i++) {
            const a = (Math.PI * 2 * i) / 32 + ft * 0.045
            const rx = Math.round(centerX + Math.cos(a) * outerR)
            const ry = Math.round(forgeY + Math.sin(a) * outerR)
            ctx.globalAlpha = i % 4 === 0 ? 0.95 : 0.62
            ctx.fillStyle = i % 8 === 0 ? '#ffffff' : i % 2 === 0 ? '#fbbf24' : '#38bdf8'
            const sz = i % 4 === 0 ? 2 : 1
            ctx.fillRect(rx, ry, sz, sz)
          }

          // 中环逆时针像素六芒星（双交错三角顶点像素连线，半径 22）
          const hexR = 22
          const drawPixelTri = (rot: number, color: string) => {
            const pts = [0, 1, 2].map((k) => {
              const a = rot + (k * Math.PI * 2) / 3
              return { x: centerX + Math.cos(a) * hexR, y: forgeY + Math.sin(a) * hexR }
            })
            ctx.fillStyle = color
            ctx.globalAlpha = 0.78
            for (let e = 0; e < 3; e++) {
              const p1 = pts[e]
              const p2 = pts[(e + 1) % 3]
              for (let s = 0; s <= 14; s++) {
                const t = s / 14
                ctx.fillRect(Math.round(p1.x + (p2.x - p1.x) * t), Math.round(p1.y + (p2.y - p1.y) * t), 1, 1)
              }
            }
          }
          drawPixelTri(-ft * 0.06, colorA)
          drawPixelTri(-ft * 0.06 + Math.PI / 3, colorB)

          // 双词元能量球沿轨道螺旋聚能
          const orbitR = 14 + Math.sin(ft * 0.14) * 5 + Math.max(0, 12 - ft * 0.35)
          const ang = ft * 0.19
          const orbs = [
            { x: centerX + Math.cos(ang) * orbitR, y: forgeY + Math.sin(ang) * orbitR * 0.72, c: colorA },
            { x: centerX - Math.cos(ang) * orbitR, y: forgeY - Math.sin(ang) * orbitR * 0.72, c: colorB },
          ]
          for (const orb of orbs) {
            const ox = Math.round(orb.x)
            const oy = Math.round(orb.y)
            ctx.globalAlpha = 0.38
            ctx.fillStyle = orb.c
            ctx.fillRect(ox - 4, oy - 4, 9, 9)
            ctx.globalAlpha = 0.92
            ctx.fillRect(ox - 2, oy - 2, 5, 5)
            ctx.globalAlpha = 1
            ctx.fillStyle = '#ffffff'
            ctx.fillRect(ox - 1, oy - 1, 3, 3)
          }

          // 中心炽热聚能核
          const coreR = Math.round(3 + pulse * 2.5)
          ctx.globalAlpha = 0.45
          ctx.fillStyle = '#fde047'
          ctx.fillRect(centerX - coreR - 2, forgeY - coreR - 2, (coreR + 2) * 2 + 1, (coreR + 2) * 2 + 1)
          ctx.globalAlpha = 1
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(centerX - 2, forgeY - 2, 5, 5)
        }

        // 4.6 成卡瞬间大尺度像素冲击波 + 十字星芒爆裂
        if (forgeBurstRef.current) {
          const b = forgeBurstRef.current
          const forgeY = groundY - 40
          const progress = 1 - b.life / b.maxLife
          const fade = Math.max(0, 1 - progress)

          // 主冲击波圆环（半径 5 -> 58）
          const ringR = 5 + progress * 56
          const ringDots = 44
          ctx.globalAlpha = fade * 0.95
          for (let i = 0; i < ringDots; i++) {
            const a = (Math.PI * 2 * i) / ringDots
            const rx = Math.round(centerX + Math.cos(a) * ringR)
            const ry = Math.round(forgeY + Math.sin(a) * ringR)
            ctx.fillStyle = i % 3 === 0 ? b.glow : i % 2 === 0 ? b.primary : b.secondary
            ctx.fillRect(rx, ry, progress < 0.4 ? 2 : 1, progress < 0.4 ? 2 : 1)
          }

          // 内环延迟冲击波（半径 4 -> 42）
          if (progress > 0.08) {
            const p2 = (progress - 0.08) / 0.92
            const ringR2 = 4 + p2 * 40
            ctx.globalAlpha = Math.max(0, 1 - p2) * 0.85
            ctx.fillStyle = b.glow
            for (let i = 0; i < 28; i++) {
              const a = (Math.PI * 2 * i) / 28
              ctx.fillRect(Math.round(centerX + Math.cos(a) * ringR2), Math.round(forgeY + Math.sin(a) * ringR2), 1, 1)
            }
          }

          // 前期十字星芒爆闪（最长横跨 120 逻辑像素）
          if (progress < 0.36) {
            const sp = 1 - progress / 0.36
            const armLen = Math.round(14 + (1 - sp) * 52)
            const thick = sp > 0.5 ? 3 : 1
            ctx.globalAlpha = sp * 0.95
            ctx.fillStyle = b.glow
            ctx.fillRect(centerX - armLen, forgeY - Math.floor(thick / 2), armLen * 2, thick)
            ctx.fillRect(centerX - Math.floor(thick / 2), forgeY - Math.round(armLen * 0.72), thick, Math.round(armLen * 1.44))
            ctx.fillStyle = b.primary
            ctx.globalAlpha = sp * 0.6
            const coreSz = Math.round(6 + sp * 10)
            ctx.fillRect(centerX - coreSz, forgeY - coreSz, coreSz * 2, coreSz * 2)
          }

          ctx.globalAlpha = 1
          if (!frozen) b.life--
          if (b.life <= 0) forgeBurstRef.current = null
        }

        // 5. 混合双引擎实时锚定渲染（pixelfx 兜底层 + anormal-vfx-pix 四层动态像素特效层）
        fxEngineRef.current.updateAndDraw(ctx, frozen ? 0 : dt, w, h, { heroX, enemyX, groundY })
        composableFxRef.current.updateAndDraw(ctx, frozen ? 0 : dt, { heroX, enemyX, groundY })

        // 6. 全屏瞬间氛围滤镜（AIGC 演出层）
        if (tintRef.current) {
          const t = tintRef.current
          const ratio = t.life / t.maxLife
          if (t.kind === 'crimson') {
            ctx.fillStyle = `rgba(185, 28, 28, ${(ratio * 0.36).toFixed(2)})`
            ctx.fillRect(0, 0, w, h)
          } else if (t.kind === 'invert') {
            ctx.fillStyle = `rgba(255, 255, 255, ${(ratio * 0.42).toFixed(2)})`
            ctx.fillRect(0, 0, w, h)
          } else if (t.kind === 'grayscale') {
            ctx.fillStyle = `rgba(148, 163, 184, ${(ratio * 0.28).toFixed(2)})`
            ctx.fillRect(0, 0, w, h)
          } else if (t.kind === 'gold') {
            ctx.fillStyle = `rgba(250, 204, 21, ${(ratio * 0.28).toFixed(2)})`
            ctx.fillRect(0, 0, w, h)
          } else if (t.kind === 'violet') {
            ctx.fillStyle = `rgba(126, 34, 206, ${(ratio * 0.32).toFixed(2)})`
            ctx.fillRect(0, 0, w, h)
          }
          if (!frozen) t.life--
          if (t.life <= 0) tintRef.current = null
        }

        // 7. 飘字
        for (let i = popupsRef.current.length - 1; i >= 0; i--) {
          const p = popupsRef.current[i]
          if (!frozen) {
            p.y -= 0.42
            p.life--
          }
          if (p.life <= 0) {
            popupsRef.current.splice(i, 1)
            continue
          }
          ctx.globalAlpha = Math.min(1, p.life / 16)
          ctx.font = 'bold 10px monospace'
          ctx.fillStyle = '#000000'
          ctx.fillText(p.text, Math.round(p.x) + 1, Math.round(p.y) + 1)
          ctx.fillStyle = p.color
          ctx.fillText(p.text, Math.round(p.x), Math.round(p.y))
        }
        ctx.globalAlpha = 1
        ctx.restore()

        rafId = requestAnimationFrame(loop)
      }

      rafId = requestAnimationFrame(loop)
      return () => {
        clearPendingTimers()
        ro.disconnect()
        cancelAnimationFrame(rafId)
      }
    }, [])

    const toggleBadge = (info: BadgeDetail) => {
      setActiveBadge((prev) => (prev?.id === info.id ? null : info))
    }

    const enemyHpPct = Math.max(0, Math.min(100, (props.enemyHp / props.enemy.maxHp) * 100))
    const playerHpPct = Math.max(0, Math.min(100, (props.playerHp / props.playerMaxHp) * 100))

    return (
      <div
        ref={wrapRef}
        className="relative w-full h-full min-h-[340px] rounded-lg overflow-hidden border border-[#26334d] bg-[#0b101d]"
      >
        <canvas ref={canvasRef} className="pixelated w-full h-full block" />

        {/* 新关卡变速滑过横幅 */}
        {props.bannerInfo && (
          <div
            key={props.bannerInfo.key}
            className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden z-40"
          >
            <div className="stage-banner-anim w-full max-w-md py-3.5 px-6 bg-slate-950/94 border-y-2 border-amber-400/90 shadow-[0_0_32px_rgba(245,158,11,0.45)] flex flex-col items-center text-center gap-0.5">
              <div className="text-[11px] font-mono tracking-[0.25em] text-amber-400 font-bold">
                FLOOR {props.bannerInfo.floor} / 5
              </div>
              <div className="text-lg font-mono font-bold text-slate-100 tracking-wide">
                {props.bannerInfo.name}
              </div>
              <div className="text-xs font-mono text-slate-400">{props.bannerInfo.title}</div>
              {props.bannerInfo.adaptBadge && (
                <div className="mt-1 px-2 py-0.5 rounded bg-purple-950/90 border border-purple-500/60 text-[11px] font-mono text-purple-200">
                  AI 适应进化 · {props.bannerInfo.adaptBadge}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 中央大型炼金仪式聚能铭牌（纯视觉展示，不拦截点击） */}
        {props.synthesizing && props.forgeTokens && (
          <div
            data-forge-ritual="true"
            className="pointer-events-none absolute inset-x-0 bottom-[26%] flex justify-center z-30"
          >
            <div className="px-4 py-1.5 rounded-md border border-amber-400/75 bg-slate-950/88 shadow-[0_0_28px_rgba(245,158,11,0.42)] flex flex-col items-center gap-1">
              <div className="flex items-center gap-2 text-xs font-mono font-bold">
                <span style={{ color: props.forgeTokens.tokenA.color }}>
                  {props.forgeTokens.tokenA.glyph} {props.forgeTokens.tokenA.label}
                </span>
                <span className="text-amber-300 animate-pulse">✦ 融合坍缩 ✦</span>
                <span style={{ color: props.forgeTokens.tokenB.color }}>
                  {props.forgeTokens.tokenB.glyph} {props.forgeTokens.tokenB.label}
                </span>
              </div>
              <div className="w-44 h-1 rounded-full overflow-hidden bg-slate-800">
                <div className="w-full h-full alchemy-shimmer" />
              </div>
            </div>
          </div>
        )}

        {/* 成卡瞬间舞台中央大卡面亮相（1.38s 非阻塞展示，收束至右下角） */}
        {forgedShowcase && (
          <div
            key={forgedShowcase.key}
            data-forge-showcase="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center pb-8 z-30"
          >
            <div
              className={`forge-card-showcase relative w-56 rounded-lg p-3 overflow-hidden border-2 ${
                forgedShowcase.card.engine_mode === 'llm'
                  ? 'border-sky-300/90 bg-slate-950/95 shadow-[0_0_38px_rgba(56,189,248,0.58)]'
                  : 'border-amber-300/90 bg-slate-950/95 shadow-[0_0_38px_rgba(245,158,11,0.58)]'
              }`}
            >
              {/* 卡面金属流光扫过 */}
              <div className="forge-light-sweep pointer-events-none absolute inset-y-0 w-16 bg-gradient-to-r from-transparent via-white/35 to-transparent" />
              <div className="flex items-center justify-between text-[10px] font-mono mb-1">
                <span
                  className={`flex items-center gap-1 font-bold ${
                    forgedShowcase.card.engine_mode === 'llm' ? 'text-sky-300' : 'text-amber-300'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  {forgedShowcase.card.engine_mode === 'llm' ? 'AI 法则炼成' : '炼金成卡'}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-400/60 text-amber-200 font-bold">
                  {forgedShowcase.card.ap_cost} AP
                </span>
              </div>
              <div className="text-base font-mono font-bold text-slate-50 tracking-wide truncate">
                {forgedShowcase.card.name}
              </div>
              <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                {forgedShowcase.card.source_tokens.join(' + ')} · 评分 {forgedShowcase.card.power_score}
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {forgedShowcase.card.effects.slice(0, 3).map((eff, idx) => (
                  <span
                    key={idx}
                    className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-slate-800/90 border border-slate-600/80 text-amber-200"
                  >
                    {formatEffectShort(eff)}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 左上：玩家状态（所有 Buff / Debuff / 护盾均可点击查看详情） */}
        <div className="absolute top-3 left-3 flex flex-col gap-1.5 pointer-events-none z-20">
          <div className="flex items-center gap-1.5 text-xs font-mono">
            <span className="px-2 py-0.5 rounded bg-slate-900/90 border border-amber-500/40 text-amber-300 font-bold">
              FLOOR {props.floor}/5
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-900/90 border border-slate-700 text-emerald-300">
              HP {props.playerHp}/{props.playerMaxHp}
            </span>
            {props.playerShield > 0 && (
              <button
                type="button"
                data-status-badge="player-shield"
                onClick={() =>
                  toggleBadge({
                    id: 'player-shield',
                    side: 'left',
                    icon: '🛡',
                    title: `护盾 · ${props.playerShield}`,
                    category: '增益 Buff',
                    categoryCls: 'bg-sky-500/20 text-sky-300 border-sky-500/50',
                    detail: `当前可抵挡 ${props.playerShield} 点敌方来袭伤害，优先于生命值扣除。`,
                    timing: '持续时间：仅限本回合抵御敌方进攻，下回合初自动清零。',
                  })
                }
                className="pointer-events-auto px-2 py-0.5 rounded bg-sky-950/90 border border-sky-500/60 text-sky-200 hover:border-sky-300 hover:brightness-125 active:scale-95 transition cursor-pointer"
              >
                🛡 {props.playerShield}
              </button>
            )}
            <span className="px-2 py-0.5 rounded bg-amber-950/90 border border-amber-500/60 text-amber-200 font-bold">
              AP {props.playerAp}/{props.playerMaxAp}
            </span>
          </div>
          <div className="w-44 h-1.5 bg-slate-900/90 rounded overflow-hidden border border-slate-700/80">
            <div
              className="h-full bg-emerald-400 transition-all duration-200"
              style={{ width: `${playerHpPct}%` }}
            />
          </div>
          <div className="flex flex-wrap gap-1 text-[11px] font-mono">
            {props.playerStatus.reflectPct > 0 && (
              <button
                type="button"
                data-status-badge="player-reflect"
                onClick={() =>
                  toggleBadge({
                    id: 'player-reflect',
                    side: 'left',
                    icon: '🪞',
                    title: `反制壁垒 · ${props.playerStatus.reflectPct}%`,
                    category: '增益 Buff',
                    categoryCls: 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-500/50',
                    detail: `下一次受到敌方攻击时，将 ${props.playerStatus.reflectPct}% 的来袭伤害原路反噬给敌方，并减免同等伤害。`,
                    timing: '触发时机：敌方下一次攻击命中时自动触发并消耗。',
                  })
                }
                className="pointer-events-auto px-1.5 py-0.5 rounded bg-fuchsia-950/90 border border-fuchsia-500/60 text-fuchsia-200 hover:border-fuchsia-300 hover:brightness-125 active:scale-95 transition cursor-pointer"
              >
                🪞反制 {props.playerStatus.reflectPct}%
              </button>
            )}
            {props.playerStatus.burnTurns > 0 && (
              <button
                type="button"
                data-status-badge="player-burn"
                onClick={() =>
                  toggleBadge({
                    id: 'player-burn',
                    side: 'left',
                    icon: '🔥',
                    title: `灼烧 · ${props.playerStatus.burn} 伤/回合`,
                    category: '减益 Debuff',
                    categoryCls: 'bg-orange-500/20 text-orange-300 border-orange-500/50',
                    detail: `每回合结束后扣除 ${props.playerStatus.burn} 点生命（无视护盾），剩余 ${props.playerStatus.burnTurns} 回合。`,
                    timing: '可用「净化」类技能（如 春风化雨、圣镜护壁）立刻清除。',
                  })
                }
                className="pointer-events-auto px-1.5 py-0.5 rounded bg-orange-950/90 border border-orange-500/50 text-orange-300 hover:border-orange-300 hover:brightness-125 active:scale-95 transition cursor-pointer"
              >
                🔥 {props.playerStatus.burn} ({props.playerStatus.burnTurns}T)
              </button>
            )}
            {props.playerStatus.weakenTurns > 0 && (
              <button
                type="button"
                data-status-badge="player-weaken"
                onClick={() =>
                  toggleBadge({
                    id: 'player-weaken',
                    side: 'left',
                    icon: '🥀',
                    title: `虚弱 · 剩余 ${props.playerStatus.weakenTurns} 回合`,
                    category: '减益 Debuff',
                    categoryCls: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/50',
                    detail: `你的直接伤害降低 25%，剩余 ${props.playerStatus.weakenTurns} 回合。`,
                    timing: '可用「净化」类技能立刻清除。',
                  })
                }
                className="pointer-events-auto px-1.5 py-0.5 rounded bg-indigo-950/90 border border-indigo-500/50 text-indigo-300 hover:border-indigo-300 hover:brightness-125 active:scale-95 transition cursor-pointer"
              >
                🥀虚弱({props.playerStatus.weakenTurns}T)
              </button>
            )}
          </div>
        </div>

        {/* 右上：敌人名称、血量、意图与所有 Buff / Debuff / 抗性（均可点击查看） */}
        <div className="absolute top-3 right-3 flex flex-col items-end gap-1.5 pointer-events-none z-20">
          <div className="flex items-center gap-1.5 text-xs font-mono">
            <button
              type="button"
              data-status-badge="enemy-intent"
              onClick={() =>
                toggleBadge(
                  describeEnemyIntent(
                    props.enemyIntent,
                    props.enemyStatus.stunned,
                    props.enemyStatus.weakenTurns,
                  ),
                )
              }
              className={`pointer-events-auto px-2 py-0.5 rounded border font-semibold hover:brightness-125 active:scale-95 transition cursor-pointer ${
                props.enemyStatus.stunned
                  ? 'bg-amber-950/90 border-amber-400/70 text-amber-200'
                  : 'bg-rose-950/90 border-rose-500/60 text-rose-200'
              }`}
            >
              {props.enemyStatus.stunned ? '⚡ 已眩晕' : props.enemyIntent.label}
            </button>
            <span className="px-2 py-0.5 rounded bg-slate-900/90 border border-slate-700 text-slate-200 font-bold">
              {props.enemy.name} {props.enemyHp}/{props.enemy.maxHp}
            </span>
            {props.enemyShield > 0 && (
              <button
                type="button"
                data-status-badge="enemy-shield"
                onClick={() =>
                  toggleBadge({
                    id: 'enemy-shield',
                    side: 'right',
                    icon: '🛡',
                    title: `敌方护盾 · ${props.enemyShield}`,
                    category: '敌方增益',
                    categoryCls: 'bg-sky-500/20 text-sky-300 border-sky-500/50',
                    detail: `敌人当前拥有 ${props.enemyShield} 点护盾，会优先抵挡你的直接伤害。`,
                    timing: '灼烧、剧毒、延迟爆破无视护盾；护盾会在敌方下回合初清零。',
                  })
                }
                className="pointer-events-auto px-2 py-0.5 rounded bg-sky-950/90 border border-sky-500/60 text-sky-200 hover:border-sky-300 hover:brightness-125 active:scale-95 transition cursor-pointer"
              >
                🛡 {props.enemyShield}
              </button>
            )}
          </div>
          <div className="w-48 h-1.5 bg-slate-900/90 rounded overflow-hidden border border-slate-700/80">
            <div
              className="h-full bg-rose-500 transition-all duration-200"
              style={{ width: `${enemyHpPct}%` }}
            />
          </div>

          <div className="flex flex-wrap justify-end gap-1 text-[11px] font-mono">
            {props.adaptations.map((ad) => (
              <button
                key={ad.id}
                type="button"
                data-status-badge={`adapt-${ad.id}`}
                onClick={() =>
                  toggleBadge({
                    id: `adapt-${ad.id}`,
                    side: 'right',
                    icon: '🧬',
                    title: `AI 适应进化 · ${ad.badge}`,
                    category: 'AI 动态抗性',
                    categoryCls: 'bg-purple-500/20 text-purple-200 border-purple-500/60',
                    detail: ad.label,
                    timing: '触发原因：根据你前面层数的常用流派自动演化，切换打法即可轻松破局。',
                  })
                }
                className="pointer-events-auto px-1.5 py-0.5 rounded bg-purple-950/90 border border-purple-500/60 text-purple-200 hover:border-purple-300 hover:brightness-125 active:scale-95 transition cursor-pointer"
              >
                {ad.badge}
              </button>
            ))}
            {props.enemyStatus.burnTurns > 0 && (
              <button
                type="button"
                data-status-badge="enemy-burn"
                onClick={() =>
                  toggleBadge({
                    id: 'enemy-burn',
                    side: 'right',
                    icon: '🔥',
                    title: `灼烧 · ${props.enemyStatus.burn} 伤/回合`,
                    category: '减益 Debuff',
                    categoryCls: 'bg-orange-500/20 text-orange-300 border-orange-500/50',
                    detail: `每回合末对敌方造成 ${props.enemyStatus.burn} 点灼烧伤害（无视护盾），剩余 ${props.enemyStatus.burnTurns} 回合。`,
                    timing: '再次施加灼烧可叠加每回合伤害并刷新持续回合。',
                  })
                }
                className="pointer-events-auto px-1.5 py-0.5 rounded bg-orange-950/90 border border-orange-500/50 text-orange-300 hover:border-orange-300 hover:brightness-125 active:scale-95 transition cursor-pointer"
              >
                🔥{props.enemyStatus.burn}({props.enemyStatus.burnTurns}T)
              </button>
            )}
            {props.enemyStatus.poisonTurns > 0 && (
              <button
                type="button"
                data-status-badge="enemy-poison"
                onClick={() =>
                  toggleBadge({
                    id: 'enemy-poison',
                    side: 'right',
                    icon: '☠',
                    title: `剧毒 · ${props.enemyStatus.poison} 伤/回合`,
                    category: '减益 Debuff',
                    categoryCls: 'bg-lime-500/20 text-lime-300 border-lime-500/50',
                    detail: `每回合末对敌方扣除 ${props.enemyStatus.poison} 点生命（无视护盾），剩余 ${props.enemyStatus.poisonTurns} 回合。`,
                    timing: '再次施毒可叠加层数，持续蚕食高血量目标。',
                  })
                }
                className="pointer-events-auto px-1.5 py-0.5 rounded bg-lime-950/90 border border-lime-500/50 text-lime-300 hover:border-lime-300 hover:brightness-125 active:scale-95 transition cursor-pointer"
              >
                ☠{props.enemyStatus.poison}({props.enemyStatus.poisonTurns}T)
              </button>
            )}
            {props.enemyStatus.delayBlastTurns > 0 && (
              <button
                type="button"
                data-status-badge="enemy-delay"
                onClick={() =>
                  toggleBadge({
                    id: 'enemy-delay',
                    side: 'right',
                    icon: '⏳',
                    title: `延迟爆破 · ${props.enemyStatus.delayBlastDamage} 伤害`,
                    category: '定时蓄能',
                    categoryCls: 'bg-amber-500/20 text-amber-300 border-amber-500/50',
                    detail: `已埋下 ${props.enemyStatus.delayBlastDamage} 点定时爆破（无视护盾），倒数归零时于回合末引爆。`,
                    timing: props.enemyStatus.delayBlastJustApplied
                      ? `状态：本回合刚埋下，本回合末仅蓄能不引爆，将于下回合起倒数 ${props.enemyStatus.delayBlastTurns} 回合后炸裂。`
                      : `状态：已进入引爆倒计时，还剩 ${props.enemyStatus.delayBlastTurns} 回合末炸裂。`,
                  })
                }
                className="pointer-events-auto px-1.5 py-0.5 rounded bg-amber-950/90 border border-amber-500/60 text-amber-300 hover:border-amber-300 hover:brightness-125 active:scale-95 transition cursor-pointer"
              >
                ⏳{props.enemyStatus.delayBlastDamage}({props.enemyStatus.delayBlastTurns}T)
              </button>
            )}
            {props.enemyStatus.vulnerableTurns > 0 && (
              <button
                type="button"
                data-status-badge="enemy-vulnerable"
                onClick={() =>
                  toggleBadge({
                    id: 'enemy-vulnerable',
                    side: 'right',
                    icon: '💔',
                    title: `易伤 · 剩余 ${props.enemyStatus.vulnerableTurns} 回合`,
                    category: '减益 Debuff',
                    categoryCls: 'bg-pink-500/20 text-pink-300 border-pink-500/50',
                    detail: `敌人受到的所有直接伤害提高 35%（含多段连击、吸血、斩杀），剩余 ${props.enemyStatus.vulnerableTurns} 回合。`,
                    timing: '配合多段连击或高爆发技可打出成倍收益。',
                  })
                }
                className="pointer-events-auto px-1.5 py-0.5 rounded bg-pink-950/90 border border-pink-500/50 text-pink-300 hover:border-pink-300 hover:brightness-125 active:scale-95 transition cursor-pointer"
              >
                💔易伤({props.enemyStatus.vulnerableTurns}T)
              </button>
            )}
            {props.enemyStatus.weakenTurns > 0 && (
              <button
                type="button"
                data-status-badge="enemy-weaken"
                onClick={() =>
                  toggleBadge({
                    id: 'enemy-weaken',
                    side: 'right',
                    icon: '🥀',
                    title: `虚弱 · 剩余 ${props.enemyStatus.weakenTurns} 回合`,
                    category: '减益 Debuff',
                    categoryCls: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/50',
                    detail: `敌人发动攻击造成的伤害降低 28%，剩余 ${props.enemyStatus.weakenTurns} 回合。`,
                    timing: '克制敌方高伤害蓄力重击的强力减伤手段。',
                  })
                }
                className="pointer-events-auto px-1.5 py-0.5 rounded bg-indigo-950/90 border border-indigo-500/50 text-indigo-300 hover:border-indigo-300 hover:brightness-125 active:scale-95 transition cursor-pointer"
              >
                🥀虚弱({props.enemyStatus.weakenTurns}T)
              </button>
            )}
          </div>
        </div>

        {/* 暗黑像素风 Buff / Debuff / 意图 点击详情浮卡 */}
        {activeBadge && (
          <div
            role="dialog"
            aria-label={activeBadge.title}
            data-status-popover="true"
            className={`absolute top-[78px] z-30 w-[268px] max-w-[calc(100%-24px)] rounded-lg p-2.5 bg-[#0c1324]/97 border border-amber-400/70 shadow-[0_12px_32px_rgba(0,0,0,0.85)] backdrop-blur-md font-mono text-left ${
              activeBadge.side === 'left' ? 'left-3' : 'right-3'
            }`}
          >
            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-800">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-sm leading-none shrink-0">{activeBadge.icon}</span>
                <span className="text-xs font-bold text-amber-200 truncate">
                  {activeBadge.title}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] border ${activeBadge.categoryCls}`}
                >
                  {activeBadge.category}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveBadge(null)}
                  aria-label="关闭状态说明"
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-200">
              {activeBadge.detail}
            </p>
            {activeBadge.timing && (
              <p className="mt-1.5 pt-1.5 border-t border-slate-800/80 text-[10px] leading-snug text-amber-300/90">
                {activeBadge.timing}
              </p>
            )}
          </div>
        )}
      </div>
    )
  },
)
