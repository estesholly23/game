import { useEffect, useRef, useState } from 'react'
import { BookOpen, Cpu, Music, RotateCcw, Settings, Volume2, VolumeX } from 'lucide-react'
import {
  fetchAdaptations,
  fetchCodex,
  fetchRecommendations,
  fetchTokens,
  loadLlmConfig,
  synthesizeCard,
} from './api/client'
import { AiInsightDrawer } from './components/AiInsightDrawer'
import { AlchemyWorkbench, type SlotToken } from './components/AlchemyWorkbench'
import { BattleCanvas, type BattleCanvasHandle, type StageBannerInfo } from './components/BattleCanvas'
import { RewardModal } from './components/RewardModal'
import { SettingsModal } from './components/SettingsModal'
import { SkillCodexPanel } from './components/SkillCodexPanel'
import { emptyStatus, resolveCardPlay, resolveEnemyTurn } from './game/combat'
import { getEnemyForFloor } from './game/enemies'
import { sfx } from './game/sfx'
import type {
  CombatEntityStatus,
  EnemyAdaptation,
  LlmConfig,
  PlayerProfile,
  SynthesizedCard,
  TokenItem,
} from './types/game'

const MAX_AP = 3
const MAX_HP = 56
const MAX_SYNTHS_PER_TURN = 3
const MAX_AI_CODEX_CARDS = 60
const CODEX_STORAGE_KEY = 'token_alchemist_codex_v1'

function codexSlotKey(card: SynthesizedCard): string {
  // 与后端 codex_store.py 保持完全一致：(无序词元配方, 来源引擎, ap_cost)
  const recipe = [...(card.source_tokens || [])].sort().join('|')
  const mode = card.engine_mode || 'offline'
  return `${recipe}::${mode}::${card.ap_cost}`
}

function normalizeCodexList(items: SynthesizedCard[]): SynthesizedCard[] {
  const bySlot = new Map<string, SynthesizedCard>()
  for (const item of items) {
    if (!item?.name) continue
    const key = codexSlotKey(item)
    const prev = bySlot.get(key)
    if (!prev || item.power_score >= prev.power_score || (!prev.vfx_script && item.vfx_script)) {
      bySlot.set(key, item)
    }
  }
  const all = Array.from(bySlot.values())
  const byScoreDesc = (x: SynthesizedCard, y: SynthesizedCard) =>
    y.power_score - x.power_score || x.name.localeCompare(y.name, 'zh-CN')
  const aiCards = all.filter((c) => c.engine_mode === 'llm').sort(byScoreDesc).slice(0, MAX_AI_CODEX_CARDS)
  const offlineCards = all.filter((c) => c.engine_mode !== 'llm').sort(byScoreDesc)
  return [...aiCards, ...offlineCards].sort(byScoreDesc)
}

function loadCodex(): SynthesizedCard[] {
  try {
    const raw = localStorage.getItem(CODEX_STORAGE_KEY)
    if (!raw) return []
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? normalizeCodexList(arr) : []
  } catch {
    return []
  }
}

function saveCodex(list: SynthesizedCard[]): void {
  try {
    localStorage.setItem(CODEX_STORAGE_KEY, JSON.stringify(list))
  } catch {
    // ignore storage quota errors
  }
}

function mergeCodexLists(a: SynthesizedCard[], b: SynthesizedCard[]): SynthesizedCard[] {
  return normalizeCodexList([...a, ...b])
}

function createInitialProfile(): PlayerProfile {
  return {
    style_counts: { burst: 0, dot: 0, defense: 0, control: 0, sustain: 0 },
    element_counts: {},
    cards_played: 0,
    custom_synths: 0,
    avg_ap_spent: 2.0,
  }
}

export default function App() {
  const canvasRef = useRef<BattleCanvasHandle | null>(null)

  const [allTokens, setAllTokens] = useState<TokenItem[]>([])
  const [deckTokens, setDeckTokens] = useState<TokenItem[]>([])
  const [handTokens, setHandTokens] = useState<TokenItem[]>([])
  const [slotA, setSlotA] = useState<SlotToken | null>(null)
  const [slotB, setSlotB] = useState<SlotToken | null>(null)
  const [cards, setCards] = useState<SynthesizedCard[]>([])
  const [recentCards, setRecentCards] = useState<SynthesizedCard[]>([])

  const [floor, setFloor] = useState(1)
  const [turnIndex, setTurnIndex] = useState(0)
  const [playerHp, setPlayerHp] = useState(MAX_HP)
  const [playerShield, setPlayerShield] = useState(0)
  const [playerAp, setPlayerAp] = useState(MAX_AP)
  const [playerStatus, setPlayerStatus] = useState<CombatEntityStatus>(emptyStatus)

  const enemy = getEnemyForFloor(floor)
  const [enemyHp, setEnemyHp] = useState(enemy.maxHp)
  const [enemyShield, setEnemyShield] = useState(0)
  const [enemyStatus, setEnemyStatus] = useState<CombatEntityStatus>(emptyStatus)
  const [adaptations, setAdaptations] = useState<EnemyAdaptation[]>([])
  const [profile, setProfile] = useState<PlayerProfile>(createInitialProfile)

  const [inspirationLeft, setInspirationLeft] = useState(2)
  const [freeRefreshLeft, setFreeRefreshLeft] = useState(1)
  const [synthsLeft, setSynthsLeft] = useState(MAX_SYNTHS_PER_TURN)
  const [synthesizing, setSynthesizing] = useState(false)
  const [justForgedCardId, setJustForgedCardId] = useState<string | null>(null)
  const [forgeFlashKey, setForgeFlashKey] = useState(0)
  const [busy, setBusy] = useState(false)
  const [statusMsg, setStatusMsg] = useState('选择 2 个词元炼成技能')

  const [insightOpen, setInsightOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [codexOpen, setCodexOpen] = useState(false)
  const [codex, setCodex] = useState<SynthesizedCard[]>(() => loadCodex())
  const [hasNewCodex, setHasNewCodex] = useState(false)
  const [llmCfg, setLlmCfg] = useState<LlmConfig>(() => loadLlmConfig())
  const [llmWarning, setLlmWarning] = useState<string | null>(null)
  const [muted, setMuted] = useState(() => sfx.isMuted())
  const [bgmEnabled, setBgmEnabled] = useState(() => sfx.isBgmEnabled())

  const [rewardState, setRewardState] = useState<{
    open: boolean
    candidates: TokenItem[]
    recommendedId: string
    reason: string
  }>({ open: false, candidates: [], recommendedId: '', reason: '' })

  const [gameResult, setGameResult] = useState<'playing' | 'victory' | 'defeat'>('playing')
  const [bannerInfo, setBannerInfo] = useState<StageBannerInfo | null>(null)
  const bannerTimerRef = useRef<number | null>(null)

  const showStageBanner = (
    targetFloor: number,
    targetEnemy: ReturnType<typeof getEnemyForFloor>,
    adaptBadge?: string,
  ) => {
    if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current)
    setBannerInfo({
      key: Date.now() + Math.random(),
      floor: targetFloor,
      name: targetEnemy.name,
      title: targetEnemy.title,
      adaptBadge,
    })
    sfx.playBanner()
    bannerTimerRef.current = window.setTimeout(() => {
      setBannerInfo(null)
    }, 2300)
  }

  const drawHand = (pool: TokenItem[], count = 5) => {
    if (pool.length === 0) return []
    const res: TokenItem[] = []
    for (let i = 0; i < count; i++) {
      res.push(pool[Math.floor(Math.random() * pool.length)])
    }
    return res
  }

  useEffect(() => {
    fetchTokens()
      .then((list) => {
        setAllTokens(list)
        const starter = list.slice(0, 7)
        setDeckTokens(starter)
        setHandTokens(drawHand(starter, 5))
        showStageBanner(1, getEnemyForFloor(1))
      })
      .catch(() => setStatusMsg('后端连接失败，请确认 main.py 已启动'))

    fetchCodex()
      .then((serverCodex) => {
        if (serverCodex.length > 0) {
          setCodex((local) => {
            const merged = mergeCodexLists(local, serverCodex)
            saveCodex(merged)
            return merged
          })
        }
      })
      .catch(() => {
        // 离线或无持久化文件时沿用本地技能库
      })

    // 浏览器自动播放策略：玩家首次点击或按键时温和启动 8-bit 循环 BGM
    const unlockAudio = () => {
      sfx.ensureBgmStarted()
    }
    window.addEventListener('pointerdown', unlockAudio, { once: true })
    window.addEventListener('keydown', unlockAudio, { once: true })
    return () => {
      window.removeEventListener('pointerdown', unlockAudio)
      window.removeEventListener('keydown', unlockAudio)
    }
  }, [])

  const resetRun = () => {
    const starter = allTokens.slice(0, 7)
    const firstEnemy = getEnemyForFloor(1)
    setFloor(1)
    setTurnIndex(0)
    setPlayerHp(MAX_HP)
    setPlayerShield(0)
    setPlayerAp(MAX_AP)
    setPlayerStatus(emptyStatus)
    setEnemyHp(firstEnemy.maxHp)
    setEnemyShield(0)
    setEnemyStatus(emptyStatus)
    setAdaptations([])
    setProfile(createInitialProfile())
    setDeckTokens(starter)
    setHandTokens(drawHand(starter, 5))
    setSlotA(null)
    setSlotB(null)
    setCards([])
    setRecentCards([])
    setInspirationLeft(2)
    setFreeRefreshLeft(1)
    setSynthsLeft(MAX_SYNTHS_PER_TURN)
    setGameResult('playing')
    setStatusMsg('新冒险已开启')
    canvasRef.current?.clearEffects()
    showStageBanner(1, firstEnemy)
  }

  const handleRefreshHand = () => {
    if (busy || synthesizing || gameResult !== 'playing' || deckTokens.length === 0) return
    const isFree = freeRefreshLeft > 0
    if (!isFree && playerAp < 1) return

    const prevSig = handTokens.map((t) => t.id).join(',')
    let nextHand = drawHand(deckTokens, 5)
    for (let attempt = 0; attempt < 2; attempt++) {
      if (nextHand.map((t) => t.id).join(',') !== prevSig) break
      nextHand = drawHand(deckTokens, 5)
    }

    setHandTokens(nextHand)
    if (isFree) {
      setFreeRefreshLeft((n) => Math.max(0, n - 1))
      setStatusMsg('已免费刷新词元手牌')
    } else {
      setPlayerAp((ap) => Math.max(0, ap - 1))
      setStatusMsg('消耗 1 AP 刷新词元手牌')
    }
    sfx.playSynth()
  }

  const handleSelectToken = (tok: TokenItem) => {
    const item: SlotToken = { label: tok.name, glyph: tok.glyph, color: tok.color, isCustom: false }
    if (!slotA) setSlotA(item)
    else if (!slotB) setSlotB(item)
    else setSlotB(item)
  }

  const handleSetCustomSlot = (text: string) => {
    if (inspirationLeft <= 0) return
    const item: SlotToken = { label: text, glyph: '✨', color: '#fbbf24', isCustom: true }
    if (!slotA) setSlotA(item)
    else setSlotB(item)
  }

  const handleSynthesize = async () => {
    if (!slotA || !slotB || synthesizing || synthsLeft <= 0) return
    setSynthesizing(true)
    const t0 = performance.now()
    try {
      const card = await synthesizeCard({
        token_a: slotA.label,
        token_b: slotB.label,
        is_custom_a: slotA.isCustom,
        is_custom_b: slotB.isCustom,
        floor,
        player_profile: profile,
        llm_config: llmCfg,
      })
      // 离线极速返回时保留 520ms 战场法阵双球聚能，真 AI 模式 (>520ms) 零额外延迟
      const elapsed = performance.now() - t0
      if (elapsed < 520) {
        await new Promise((r) => window.setTimeout(r, 520 - elapsed))
      }
      if (slotA.isCustom || slotB.isCustom) {
        setInspirationLeft((n) => Math.max(0, n - 1))
        setProfile((p) => ({ ...p, custom_synths: p.custom_synths + 1 }))
      }
      setCards((prev) => [card, ...prev])
      setSynthsLeft((n) => Math.max(0, n - 1))
      setJustForgedCardId(card.id)
      setForgeFlashKey((k) => k + 1)
      canvasRef.current?.playForgeComplete(card)
      setRecentCards((prev) => [card, ...prev].slice(0, 8))
      setCodex((prev) => {
        const key = codexSlotKey(card)
        const existed = prev.some((c) => codexSlotKey(c) === key)
        const next = normalizeCodexList([...prev, card])
        if (!existed) setHasNewCodex(true)
        saveCodex(next)
        return next
      })
      setSlotA(null)
      setSlotB(null)
      sfx.playSynth()
      if (card.fallback_reason) {
        setLlmWarning(card.fallback_reason)
      } else {
        setLlmWarning(null)
      }
      setStatusMsg(
        card.fallback_reason
          ? `${card.name} 炼成 (${card.fallback_reason})`
          : `${card.name} 炼成 · ${card.balance_note}`,
      )
    } catch {
      setStatusMsg('炼金请求失败，请检查后端服务')
    } finally {
      setSynthesizing(false)
    }
  }

  const triggerFloorCleared = async (nextProfile: PlayerProfile, currentAdapt: EnemyAdaptation[]) => {
    if (floor >= 5) {
      sfx.playVictory()
      setGameResult('victory')
      setStatusMsg('全部 5 层通关！规则已被重构')
      return
    }
    setBusy(true)
    try {
      const rec = await fetchRecommendations({
        player_profile: nextProfile,
        owned_ids: deckTokens.map((t) => t.id),
        adaptations: currentAdapt,
      })
      setRewardState({
        open: true,
        candidates: rec.candidates,
        recommendedId: rec.recommended_id,
        reason: rec.reason,
      })
    } catch {
      setRewardState({
        open: true,
        candidates: allTokens.slice(6, 9),
        recommendedId: allTokens[6]?.id ?? '',
        reason: '补强词库维度',
      })
    } finally {
      setBusy(false)
    }
  }

  const executeEnemyTurn = (snap: {
    enemyHp: number
    enemyShield: number
    enemyStatus: CombatEntityStatus
    playerHp: number
    playerShield: number
    playerStatus: CombatEntityStatus
    profile: PlayerProfile
    adaptations: EnemyAdaptation[]
  }) => {
    setBusy(true)
    const intent = enemy.pattern[turnIndex % enemy.pattern.length]
    const wasStunned = snap.enemyStatus.stunned
    const out = resolveEnemyTurn({
      intent,
      enemyHp: snap.enemyHp,
      enemyShield: snap.enemyShield,
      enemyStatus: snap.enemyStatus,
      adaptations: snap.adaptations,
      playerHp: snap.playerHp,
      playerShield: snap.playerShield,
      playerStatus: snap.playerStatus,
    })

    const enemyPopups = out.popups.filter((p) => p.target === 'enemy')
    const playerPopups = out.popups.filter((p) => p.target === 'player')

    for (const pop of enemyPopups) {
      canvasRef.current?.pushPopup('enemy', pop.text, pop.color)
    }

    setEnemyHp(out.enemyHp)
    setEnemyShield(out.enemyShield)
    setEnemyStatus(out.enemyStatus)

    const finishTurn = () => {
      setTimeout(() => {
        setBusy(false)
        if (out.playerHp <= 0) {
          setGameResult('defeat')
          return
        }
        if (out.enemyHp <= 0) {
          triggerFloorCleared(snap.profile, snap.adaptations)
          return
        }
        setTurnIndex((t) => t + 1)
        setPlayerAp(MAX_AP)
        setFreeRefreshLeft(1)
        setSynthsLeft(MAX_SYNTHS_PER_TURN)
        setHandTokens(drawHand(deckTokens, 5))
        setStatusMsg('你的回合 · 请合成并出牌')
      }, 360)
    }

    if (out.enemyHp > 0 && !wasStunned) {
      sfx.playEnemyCast()
      let impactSettled = false
      const settleImpact = () => {
        if (impactSettled) return
        impactSettled = true
        for (const pop of playerPopups) {
          canvasRef.current?.pushPopup('player', pop.text, pop.color)
        }
        if (playerPopups.some((p) => p.text.startsWith('-'))) {
          sfx.playHurt()
        }
        setPlayerHp(out.playerHp)
        setPlayerShield(out.playerShield)
        setPlayerStatus(out.playerStatus)
        finishTurn()
      }
      if (canvasRef.current) {
        canvasRef.current.playEnemyAttackFx(intent.kind, enemy.spriteKind, settleImpact)
        // 极端异常兜底：防止任何特效回调丢失导致回合锁死
        window.setTimeout(settleImpact, 1200)
      } else {
        settleImpact()
      }
    } else {
      for (const pop of playerPopups) {
        canvasRef.current?.pushPopup('player', pop.text, pop.color)
      }
      setPlayerHp(out.playerHp)
      setPlayerShield(out.playerShield)
      setPlayerStatus(out.playerStatus)
      finishTurn()
    }
  }

  const handlePlayCard = (card: SynthesizedCard) => {
    if (playerAp < card.ap_cost || busy || gameResult !== 'playing') return

    const hasSelf = card.effects.some((e) => e.target === 'self')
    const hasEnemy = card.effects.some((e) => e.target === 'enemy')

    const currentIntent = enemy.pattern[turnIndex % enemy.pattern.length]
    const out = resolveCardPlay({
      card,
      enemyHp,
      enemyMaxHp: enemy.maxHp,
      enemyShield,
      enemyStatus,
      enemyIntentValue: currentIntent.value,
      adaptations,
      playerHp,
      playerMaxHp: MAX_HP,
      playerShield,
      playerAp,
      playerStatus,
      profile,
    })

    sfx.playCast()
    // 立即扣除行动点、移出手牌并短暂锁定防重复点击，血条与数字在命中帧同步落定
    setBusy(true)
    setPlayerAp(out.playerAp)
    setProfile(out.updatedProfile)
    setCards((prev) => prev.filter((c) => c.id !== card.id))

    const finalizeCardPlay = () => {
      setEnemyHp(out.enemyHp)
      setEnemyShield(out.enemyShield)
      setEnemyStatus(out.enemyStatus)
      setPlayerHp(out.playerHp)
      setPlayerShield(out.playerShield)
      setPlayerStatus(out.playerStatus)

      if (out.playerHp <= 0) {
        setBusy(false)
        setGameResult('defeat')
        return
      }
      if (out.enemyHp <= 0) {
        setBusy(false)
        triggerFloorCleared(out.updatedProfile, adaptations)
        return
      }

      // 玩家行动点耗尽时，无需再手动点结束回合，短暂演出后自动轮到敌方自行出招
      if (out.playerAp <= 0) {
        setStatusMsg('行动结束 · 敌方即将出招')
        window.setTimeout(() => {
          executeEnemyTurn({
            enemyHp: out.enemyHp,
            enemyShield: out.enemyShield,
            enemyStatus: out.enemyStatus,
            playerHp: out.playerHp,
            playerShield: out.playerShield,
            playerStatus: out.playerStatus,
            profile: out.updatedProfile,
            adaptations,
          })
        }, 420)
      } else {
        setBusy(false)
      }
    }

    let impactHandled = false
    const onCardImpact = () => {
      if (impactHandled) return
      impactHandled = true

      if (out.hitSteps.length > 0) {
        // 多段连击：间隔 95ms 逐段跳字、逐段扣血与轻震屏
        const STEP_MS = 95
        out.hitSteps.forEach((step, idx) => {
          window.setTimeout(() => {
            sfx.playHit()
            canvasRef.current?.shakeScreen(3.5)
            canvasRef.current?.pushPopup('enemy', step.label, step.color)
            setEnemyHp(step.enemyHpAfter)
            setEnemyShield(step.enemyShieldAfter)
          }, idx * STEP_MS)
        })
        const tailDelay = (out.hitSteps.length - 1) * STEP_MS + 90
        window.setTimeout(() => {
          if (out.shieldGained > 0 || out.healDone > 0) sfx.playShield()
          for (const pop of out.popups) {
            canvasRef.current?.pushPopup(pop.target, pop.text, pop.color)
          }
          finalizeCardPlay()
        }, tailDelay)
      } else {
        if (out.totalDamageDealt > 0) sfx.playHit()
        else if (out.shieldGained > 0 || out.healDone > 0) sfx.playShield()
        for (const pop of out.popups) {
          canvasRef.current?.pushPopup(pop.target, pop.text, pop.color)
        }
        finalizeCardPlay()
      }
    }

    canvasRef.current?.playSkillFx(
      card.vfx_id,
      hasEnemy ? 'enemy' : 'self',
      card.palette,
      onCardImpact,
      card.vfx_script,
      { castStyle: hasEnemy ? 'attack' : 'buff' },
    )
    // 安全兜底：极端情况下特效回调未触发也绝不卡死回合
    window.setTimeout(onCardImpact, 950)

    if (hasSelf && hasEnemy) {
      const selfPal =
        out.healDone > 0
          ? ['#064e3b', '#10b981', '#6ee7b7', '#ffffff']
          : card.palette
      canvasRef.current?.playSkillFx('holy/divine-shield', 'self', selfPal, undefined, undefined, {
        castStyle: 'buff',
        silentPose: true,
      })
      if (out.shieldGained > 0 || out.healDone > 0) sfx.playShield()
    }
  }

  const handleEndTurn = () => {
    if (busy || gameResult !== 'playing') return
    setStatusMsg('敌方回合 · 正在出招')
    executeEnemyTurn({
      enemyHp,
      enemyShield,
      enemyStatus,
      playerHp,
      playerShield,
      playerStatus,
      profile,
      adaptations,
    })
  }

  const handleQuickFillRecipe = (tokenA: string, tokenB: string) => {
    const foundA = handTokens.find((t) => t.name === tokenA)
    const foundB = handTokens.find((t) => t.name === tokenB)
    if (foundA) {
      setSlotA({ label: foundA.name, glyph: foundA.glyph, color: foundA.color, isCustom: false })
    }
    if (foundB) {
      setSlotB({ label: foundB.name, glyph: foundB.glyph, color: foundB.color, isCustom: false })
    }
    setStatusMsg(`已填入配方：${tokenA} + ${tokenB}`)
  }

  const handlePickReward = async (tok: TokenItem) => {
    const nextFloor = floor + 1
    const nextDeck = [...deckTokens, tok]
    const nextEnemy = getEnemyForFloor(nextFloor)

    setDeckTokens(nextDeck)
    setRewardState({ open: false, candidates: [], recommendedId: '', reason: '' })
    setFloor(nextFloor)
    setTurnIndex(0)
    setPlayerHp((hp) => Math.min(MAX_HP, hp + 25))
    setPlayerShield(0)
    setPlayerAp(MAX_AP)
    setPlayerStatus(emptyStatus)
    setEnemyHp(nextEnemy.maxHp)
    setEnemyShield(0)
    setEnemyStatus(emptyStatus)
    setCards([])
    setHandTokens(drawHand(nextDeck, 5))
    setFreeRefreshLeft(1)
    setSynthsLeft(MAX_SYNTHS_PER_TURN)
    setInspirationLeft((n) => Math.min(2, n + 1))
    canvasRef.current?.clearEffects()

    try {
      const ad = await fetchAdaptations(profile, nextFloor)
      setAdaptations(ad.adaptations)
      setStatusMsg(
        ad.adaptations.length > 0
          ? `第 ${nextFloor} 层 · 敌人已适应你的流派`
          : `进入第 ${nextFloor} 层`,
      )
      showStageBanner(nextFloor, nextEnemy, ad.adaptations[0]?.badge)
    } catch {
      setAdaptations([])
      showStageBanner(nextFloor, nextEnemy)
    }
  }

  const isLlmActive = Boolean(llmCfg.base_url.trim() && llmCfg.api_key.trim())
  const currentIntent = enemy.pattern[turnIndex % enemy.pattern.length]

  return (
    <div className="min-h-screen md:h-screen w-screen md:overflow-hidden bg-[#0b101d] text-slate-100 flex flex-col p-2 gap-2">
      {/* 紧凑顶栏 */}
      <header className="flex items-center justify-between gap-2 px-2.5 py-1 pixel-panel rounded-lg shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-sm font-mono font-bold text-amber-300 tracking-wide whitespace-nowrap shrink-0">
            ⚗ 词元炼金术
          </span>
          <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-slate-800 border border-slate-700 text-slate-300 whitespace-nowrap shrink-0">
            {enemy.title}
          </span>
          <span
            className={`px-2 py-0.5 rounded text-[11px] font-mono border whitespace-nowrap shrink-0 ${
              isLlmActive
                ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-300'
                : 'bg-slate-800 border-slate-700 text-slate-400'
            }`}
          >
            {isLlmActive ? '真 AI 引擎' : '离线规则引擎'}
          </span>
          <span className="hidden lg:inline text-xs font-mono text-slate-400 truncate max-w-[260px]">
            {statusMsg}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setMuted(sfx.toggleMute())}
            title={muted ? '开启全部声音' : '全部静音'}
            className="px-2 py-1 rounded text-xs font-mono border border-slate-700 bg-slate-800/80 text-slate-300 hover:border-amber-400 flex items-center cursor-pointer shrink-0"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            data-bgm-toggle="true"
            onClick={() => setBgmEnabled(sfx.toggleBgm())}
            title={bgmEnabled && !muted ? '关闭 8-bit 背景音乐' : '开启 8-bit 背景音乐'}
            className={`px-2 py-1 rounded text-xs font-mono border flex items-center gap-1 cursor-pointer shrink-0 transition ${
              bgmEnabled && !muted
                ? 'border-amber-500/50 bg-amber-950/35 text-amber-200 hover:border-amber-400'
                : 'border-slate-700 bg-slate-800/70 text-slate-500 hover:border-slate-500'
            }`}
          >
            <Music className="w-3.5 h-3.5" />
            <span className="hidden sm:inline text-[11px]">BGM</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setCodexOpen((v) => {
                const next = !v
                if (next) {
                  setHasNewCodex(false)
                  setInsightOpen(false)
                }
                return next
              })
            }}
            className={`relative px-2.5 py-1 rounded text-xs font-mono border flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 transition ${
              codexOpen
                ? 'border-amber-400 bg-amber-500 text-slate-950 font-bold'
                : 'border-amber-500/50 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            技能库 ({codex.length})
            {hasNewCodex && !codexOpen && (
              <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-amber-400" />
            )}
          </button>
          <button
            type="button"
            onClick={() =>
              setInsightOpen((v) => {
                const next = !v
                if (next) setCodexOpen(false)
                return next
              })
            }
            className="px-2.5 py-1 rounded text-xs font-mono border border-purple-500/50 bg-purple-950/50 text-purple-200 hover:bg-purple-900/50 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Cpu className="w-3.5 h-3.5" />
            AI 画像
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="px-2.5 py-1 rounded text-xs font-mono border border-slate-700 bg-slate-800/80 text-slate-200 hover:border-amber-400 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Settings className="w-3.5 h-3.5" />
            API
          </button>
          <button
            type="button"
            onClick={resetRun}
            className="px-2.5 py-1 rounded text-xs font-mono border border-slate-700 bg-slate-800/80 text-slate-200 hover:border-rose-400 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            重开
          </button>
        </div>
      </header>

      {/* 中央像素战场 + 右侧悬浮技能库（绝不遮挡底部手牌） */}
      <main className="relative flex-1 min-h-0">
        <BattleCanvas
          ref={canvasRef}
          floor={floor}
          enemy={enemy}
          enemyHp={enemyHp}
          enemyShield={enemyShield}
          enemyStatus={enemyStatus}
          enemyIntent={currentIntent}
          adaptations={adaptations}
          playerHp={playerHp}
          playerMaxHp={MAX_HP}
          playerShield={playerShield}
          playerAp={playerAp}
          playerMaxAp={MAX_AP}
          playerStatus={playerStatus}
          bannerInfo={bannerInfo}
          synthesizing={synthesizing}
          forgeTokens={
            slotA && slotB
              ? {
                  tokenA: { label: slotA.label, glyph: slotA.glyph, color: slotA.color },
                  tokenB: { label: slotB.label, glyph: slotB.glyph, color: slotB.color },
                }
              : null
          }
        />
        <SkillCodexPanel
          open={codexOpen}
          onClose={() => setCodexOpen(false)}
          codex={codex}
          handTokens={handTokens}
          onQuickFill={handleQuickFillRecipe}
        />
      </main>

      {/* 底部炼金工作台（向上抬高覆盖城台石阶下半部） */}
      <footer className="shrink-0 relative z-20 md:-mt-11 md:px-1.5">
        <AlchemyWorkbench
          handTokens={handTokens}
          deckTokens={deckTokens}
          allTokens={allTokens}
          freeRefreshLeft={freeRefreshLeft}
          onRefreshHand={handleRefreshHand}
          slotA={slotA}
          slotB={slotB}
          onSelectToken={handleSelectToken}
          onSetCustomSlot={handleSetCustomSlot}
          onClearSlot={(w) => (w === 'A' ? setSlotA(null) : setSlotB(null))}
          onSynthesize={handleSynthesize}
          synthesizing={synthesizing}
          synthsLeft={synthsLeft}
          maxSynthsPerTurn={MAX_SYNTHS_PER_TURN}
          inspirationLeft={inspirationLeft}
          cards={cards}
          playerAp={playerAp}
          onPlayCard={handlePlayCard}
          onEndTurn={handleEndTurn}
          busy={busy || gameResult !== 'playing'}
          llmWarning={llmWarning}
          onDismissWarning={() => setLlmWarning(null)}
          justForgedCardId={justForgedCardId}
          forgeFlashKey={forgeFlashKey}
        />
      </footer>

      <AiInsightDrawer
        open={insightOpen}
        onClose={() => setInsightOpen(false)}
        profile={profile}
        adaptations={adaptations}
        recentCards={recentCards}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onSaved={(c) => {
          setLlmCfg(c)
          setLlmWarning(null)
        }}
      />

      <RewardModal
        open={rewardState.open}
        floor={floor}
        candidates={rewardState.candidates}
        recommendedId={rewardState.recommendedId}
        reason={rewardState.reason}
        onPick={handlePickReward}
      />

      {gameResult !== 'playing' && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="pixel-panel rounded-lg p-6 max-w-sm w-full text-center space-y-3 border border-amber-500/50">
            <div className="text-2xl font-mono font-bold text-amber-300">
              {gameResult === 'victory' ? '🏆 地牢通关' : '💀 炼金失败'}
            </div>
            <div className="text-xs font-mono text-slate-300">
              抵达第 {floor}/5 层 · 累计出牌 {profile.cards_played} 张 · 灵感造词{' '}
              {profile.custom_synths} 次
            </div>
            <button
              type="button"
              onClick={resetRun}
              className="w-full py-2 rounded font-mono text-xs font-bold bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer"
            >
              再来一局
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
