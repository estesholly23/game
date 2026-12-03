import { useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, Cpu, HelpCircle, Music, RotateCcw, Settings, Volume2, VolumeX } from 'lucide-react'
import {
  deleteCodexCardApi,
  fetchAdaptations,
  fetchCodex,
  fetchRecommendations,
  fetchTokens,
  loadLlmConfig,
  saveCodexCard,
  synthesizeCard,
} from './api/client'
import { AiInsightDrawer } from './components/AiInsightDrawer'
import { AlchemyWorkbench, type SlotToken } from './components/AlchemyWorkbench'
import { BattleCanvas, type BattleCanvasHandle, type StageBannerInfo } from './components/BattleCanvas'
import { GuideBanner, type GuideStep } from './components/GuideBanner'
import { GuideModal } from './components/GuideModal'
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
const CODEX_STORAGE_KEY = 'token_alchemist_codex_v1'
const GUIDE_DONE_KEY = 'token_alchemist_guide_v1_done'
const F2_TIP_DONE_KEY = 'token_alchemist_f2_tip_v1_done'

function readStorageFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function writeStorageFlag(key: string, val: boolean): void {
  try {
    if (val) localStorage.setItem(key, '1')
    else localStorage.removeItem(key)
  } catch {
    // ignore storage quota errors
  }
}

function codexSlotKey(card: SynthesizedCard): string {
  // 与后端 codex_store.py 保持完全一致：(无序词元配方, 来源引擎, ap_cost)
  const recipe = [...(card.source_tokens || [])]
    .map((t) => String(t).trim())
    .sort()
    .join('|')
  const mode = card.engine_mode || 'offline'
  return `${recipe}::${mode}::${card.ap_cost}`
}

function normalizeCodexList(items: SynthesizedCard[]): SynthesizedCard[] {
  // 默认保留首次收录，同槽位与同 ID 均严格去重，不静默覆盖旧卡（与后端 codex_store.py 保持一致）
  const bySlot = new Map<string, SynthesizedCard>()
  const seenIds = new Set<string>()
  for (const item of items) {
    if (!item?.name) continue
    const key = codexSlotKey(item)
    if (bySlot.has(key)) continue
    if (item.id && seenIds.has(item.id)) continue
    bySlot.set(key, item)
    if (item.id) seenIds.add(item.id)
  }
  const all = Array.from(bySlot.values())
  const byScoreDesc = (x: SynthesizedCard, y: SynthesizedCard) =>
    y.power_score - x.power_score || x.name.localeCompare(y.name, 'zh-CN')
  return all.sort(byScoreDesc)
}

const STYLE_LABELS: Record<string, string> = {
  burst: '直伤爆发',
  dot: '持续异常',
  defense: '护盾防御',
  control: '控场削弱',
  sustain: '回复续航',
}

function buildBattleRecap(
  outcome: 'victory' | 'defeat',
  curProfile: PlayerProfile,
  curAdaptations: EnemyAdaptation[],
  detail: string,
): string {
  const entries = Object.entries(curProfile.style_counts || {}).sort((a, b) => b[1] - a[1])
  const topStyle = entries[0]?.[1] > 0 ? (STYLE_LABELS[entries[0][0]] ?? entries[0][0]) : '均衡试探'
  const adaptText =
    curAdaptations.length > 0
      ? ` · 本层抗性 ${curAdaptations.map((a) => a.badge).join(' / ')}`
      : ''
  const endPrefix = outcome === 'victory' ? '决胜' : '终结于'
  return `主力流派：${topStyle}${adaptText} · ${endPrefix}：${detail}`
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
  const [guideOpen, setGuideOpen] = useState(false)
  const [guideActive, setGuideActive] = useState(() => !readStorageFlag(GUIDE_DONE_KEY))
  const [guideHasForged, setGuideHasForged] = useState(false)
  const [guideHasPlayed, setGuideHasPlayed] = useState(false)
  const [guideDoneToast, setGuideDoneToast] = useState(false)
  const [f2TipDismissed, setF2TipDismissed] = useState(() => readStorageFlag(F2_TIP_DONE_KEY))
  const guideToastTimerRef = useRef<number | null>(null)
  const [llmWarning, setLlmWarning] = useState<string | null>(null)
  const [muted, setMuted] = useState(() => sfx.isMuted())
  const [bgmEnabled, setBgmEnabled] = useState(() => sfx.isBgmEnabled())

  const [rewardState, setRewardState] = useState<{
    open: boolean
    candidates: TokenItem[]
    recommendedId: string
    reason: string
    recipeHints: Record<string, string>
    nextAdaptations: EnemyAdaptation[]
  }>({
    open: false,
    candidates: [],
    recommendedId: '',
    reason: '',
    recipeHints: {},
    nextAdaptations: [],
  })

  const [gameResult, setGameResult] = useState<'playing' | 'victory' | 'defeat'>('playing')
  const [recapText, setRecapText] = useState('')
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

  // 第 1 层首回合保底含「火、风、时间」，确保开局必能打出 1AP + 2AP 组合；第 2 回合起恢复全随机
  const drawOpeningHand = (pool: TokenItem[]) => {
    if (pool.length === 0) return []
    const guaranteedNames = ['火', '风', '时间']
    const guaranteed = guaranteedNames
      .map((n) => pool.find((t) => t.name === n))
      .filter((t): t is TokenItem => Boolean(t))
    const restPool = pool.filter((t) => !guaranteedNames.includes(t.name))
    const fillerPool = restPool.length > 0 ? restPool : pool
    const extra: TokenItem[] = []
    while (guaranteed.length + extra.length < 5) {
      extra.push(fillerPool[Math.floor(Math.random() * fillerPool.length)])
    }
    return [...guaranteed, ...extra]
  }

  useEffect(() => {
    fetchTokens()
      .then((list) => {
        setAllTokens(list)
        const starter = list.slice(0, 7)
        setDeckTokens(starter)
        setHandTokens(drawOpeningHand(starter))
        showStageBanner(1, getEnemyForFloor(1))
      })
      .catch(() => setStatusMsg('后端连接失败，请确认 main.py 已启动'))

    fetchCodex()
      .then((serverCodex) => {
        if (serverCodex.length > 0) {
          setCodex((local) => {
            // 服务端持久化图谱作为优先基准，避免本地旧缓存覆盖首次收录
            const merged = mergeCodexLists(serverCodex, local)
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
      if (guideToastTimerRef.current !== null) {
        window.clearTimeout(guideToastTimerRef.current)
      }
    }
  }, [])

  const completeGuide = () => {
    setGuideActive(false)
    writeStorageFlag(GUIDE_DONE_KEY, true)
    setGuideDoneToast(true)
    if (guideToastTimerRef.current !== null) {
      window.clearTimeout(guideToastTimerRef.current)
    }
    guideToastTimerRef.current = window.setTimeout(() => {
      setGuideDoneToast(false)
      guideToastTimerRef.current = null
    }, 2600)
  }

  const handleSkipGuide = () => {
    setGuideActive(false)
    setGuideDoneToast(false)
    writeStorageFlag(GUIDE_DONE_KEY, true)
  }

  const handleDismissFloor2Tip = () => {
    setF2TipDismissed(true)
    writeStorageFlag(F2_TIP_DONE_KEY, true)
  }

  const handleReplayGuide = () => {
    writeStorageFlag(GUIDE_DONE_KEY, false)
    writeStorageFlag(F2_TIP_DONE_KEY, false)
    if (guideToastTimerRef.current !== null) {
      window.clearTimeout(guideToastTimerRef.current)
      guideToastTimerRef.current = null
    }
    setGuideActive(true)
    setGuideHasForged(false)
    setGuideHasPlayed(false)
    setGuideDoneToast(false)
    setF2TipDismissed(false)
    setGuideOpen(false)
  }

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
    if (guideActive) {
      setGuideHasForged(false)
      setGuideHasPlayed(false)
    }
    setProfile(createInitialProfile())
    setDeckTokens(starter)
    setHandTokens(drawOpeningHand(starter))
    setSlotA(null)
    setSlotB(null)
    setCards([])
    setRecentCards([])
    setInspirationLeft(2)
    setFreeRefreshLeft(1)
    setSynthsLeft(MAX_SYNTHS_PER_TURN)
    setRecapText('')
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
      // 拿到卡瞬间立刻派发后台 Web Worker 预烘焙四层像素特效（充分利用聚能与亮相窗口，出牌 0 卡顿）
      canvasRef.current?.prebakeCardFx(card)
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
      if (guideActive) setGuideHasForged(true)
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

  const triggerFloorCleared = async (
    nextProfile: PlayerProfile,
    finishSource = '技能终结',
  ) => {
    if (floor >= 5) {
      sfx.playVictory()
      setRecapText(buildBattleRecap('victory', nextProfile, adaptations, finishSource))
      setGameResult('victory')
      setStatusMsg('全部 5 层通关！规则已被重构')
      return
    }
    const nextFloor = floor + 1
    setBusy(true)
    try {
      // 先计算即将进入的下一层抗性，使奖励推荐、下层预警与实际进层抗性 100% 同源
      const nextAdaptRes = await fetchAdaptations(nextProfile, nextFloor)
      const nextAdaptations = nextAdaptRes.adaptations
      const rec = await fetchRecommendations({
        player_profile: nextProfile,
        owned_ids: deckTokens.map((t) => t.id),
        adaptations: nextAdaptations,
      })
      setRewardState({
        open: true,
        candidates: rec.candidates,
        recommendedId: rec.recommended_id,
        reason: rec.reason,
        recipeHints: rec.recipe_hints ?? {},
        nextAdaptations,
      })
    } catch {
      setRewardState({
        open: true,
        candidates: allTokens.slice(7, 10),
        recommendedId: allTokens[7]?.id ?? '',
        reason: '补强词库维度',
        recipeHints: {},
        nextAdaptations: [],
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
          const defeatDetail =
            out.playerDefeatSource === 'burn'
              ? '持续灼烧结算'
              : `${enemy.name}「${intent.label}」`
          setRecapText(
            buildBattleRecap(
              'defeat',
              snap.profile,
              snap.adaptations,
              defeatDetail,
            ),
          )
          setGameResult('defeat')
          return
        }
        if (out.enemyHp <= 0) {
          triggerFloorCleared(snap.profile, '异常/反制结算击倒')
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

    if (out.enemyActed) {
      sfx.playEnemyCast()
      let impactSettled = false
      const settleImpact = (meta?: { usedDspAudio?: boolean }) => {
        if (impactSettled) return
        impactSettled = true
        for (const pop of playerPopups) {
          canvasRef.current?.pushPopup('player', pop.text, pop.color)
        }
        if (!meta?.usedDspAudio && playerPopups.some((p) => p.text.startsWith('-'))) {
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
      if (playerPopups.some((p) => p.text.includes('-'))) {
        sfx.playHurt()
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
    if (guideActive) setGuideHasPlayed(true)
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
        if (guideActive) completeGuide()
        setRecapText(
          buildBattleRecap(
            'defeat',
            out.updatedProfile,
            adaptations,
            `敌方反刺反伤（施放「${card.name}」）`,
          ),
        )
        setGameResult('defeat')
        return
      }
      if (out.enemyHp <= 0) {
        setBusy(false)
        if (guideActive) completeGuide()
        triggerFloorCleared(out.updatedProfile, `「${card.name}」`)
        return
      }

      // 玩家行动点耗尽时，无需再手动点结束回合，短暂演出后自动轮到敌方自行出招
      if (out.playerAp <= 0) {
        if (guideActive) completeGuide()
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
    const onCardImpact = (meta?: { usedDspAudio?: boolean }) => {
      if (impactHandled) return
      impactHandled = true
      const usedDsp = Boolean(meta?.usedDspAudio)

      if (out.hitSteps.length > 0) {
        // 多段连击：间隔 95ms 逐段跳字、逐段扣血与轻震屏；首段命中若已有 DSP 打击音轨则跳过重复 8-bit 撞击音
        const STEP_MS = 95
        out.hitSteps.forEach((step, idx) => {
          window.setTimeout(() => {
            if (!usedDsp || idx > 0) sfx.playHit()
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
        if (!usedDsp) {
          if (out.totalDamageDealt > 0) sfx.playHit()
          else if (out.shieldGained > 0 || out.healDone > 0) sfx.playShield()
        }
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
      { castStyle: hasEnemy ? 'attack' : 'buff', card },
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
    if (guideActive && guideHasPlayed) completeGuide()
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

  const codexBySlot = useMemo(() => {
    const map = new Map<string, SynthesizedCard>()
    for (const c of codex) {
      const k = codexSlotKey(c)
      if (!map.has(k)) map.set(k, c)
    }
    return map
  }, [codex])

  const getOverwriteTarget = (card: SynthesizedCard): SynthesizedCard | null => {
    const existing = codexBySlot.get(codexSlotKey(card))
    if (!existing || existing.id === card.id) return null
    return existing
  }

  const handleOverwriteCodex = async (card: SynthesizedCard) => {
    const slotKey = codexSlotKey(card)
    setCodex((prev) => {
      const next = normalizeCodexList([card, ...prev.filter((c) => codexSlotKey(c) !== slotKey)])
      saveCodex(next)
      return next
    })
    setStatusMsg(`已用「${card.name}」覆盖技能库旧卡`)
    try {
      const updated = await saveCodexCard(card)
      const normalized = normalizeCodexList(updated)
      setCodex(normalized)
      saveCodex(normalized)
    } catch {
      // 本地已即时更新，后端异步失败不阻塞战斗
    }
  }

  const handleDeleteCodexCard = async (cardId: string) => {
    setCodex((prev) => {
      const next = prev.filter((c) => c.id !== cardId)
      saveCodex(next)
      return next
    })
    try {
      const updated = await deleteCodexCardApi(cardId)
      const normalized = normalizeCodexList(updated)
      setCodex(normalized)
      saveCodex(normalized)
    } catch {
      // ignore
    }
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
    const precomputedAdaptations = rewardState.nextAdaptations

    setDeckTokens(nextDeck)
    setRewardState({
      open: false,
      candidates: [],
      recommendedId: '',
      reason: '',
      recipeHints: {},
      nextAdaptations: [],
    })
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

    // 直接复用奖励页已预告的下一层抗性，确保预警与实战 100% 一致
    let finalAdaptations = precomputedAdaptations
    if (finalAdaptations.length === 0) {
      try {
        const ad = await fetchAdaptations(profile, nextFloor)
        finalAdaptations = ad.adaptations
      } catch {
        finalAdaptations = []
      }
    }
    setAdaptations(finalAdaptations)
    setStatusMsg(
      finalAdaptations.length > 0
        ? `第 ${nextFloor} 层 · 敌人已适应你的流派`
        : `进入第 ${nextFloor} 层`,
    )
    showStageBanner(nextFloor, nextEnemy, finalAdaptations[0]?.badge)
  }

  const isLlmActive = Boolean(llmCfg.base_url.trim() && llmCfg.api_key.trim())
  const currentIntent = enemy.pattern[turnIndex % enemy.pattern.length]

  const guideStep: GuideStep = guideDoneToast
    ? 'done_toast'
    : !guideActive || gameResult !== 'playing' || rewardState.open
      ? null
      : !guideHasForged
        ? slotA && slotB
          ? 2
          : 1
        : !guideHasPlayed
          ? cards.length > 0
            ? 3
            : slotA && slotB
              ? 2
              : 1
          : 4

  const guideHighlight =
    guideStep === 1
      ? 'tokens'
      : guideStep === 2
        ? 'forge'
        : guideStep === 3
          ? 'cards'
          : guideStep === 4
            ? 'endTurn'
            : null

  const showFloor2Tip =
    guideStep === null &&
    floor >= 2 &&
    adaptations.length > 0 &&
    !f2TipDismissed &&
    gameResult === 'playing' &&
    !rewardState.open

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
            data-guide-btn="true"
            onClick={() => {
              setGuideOpen(true)
              setCodexOpen(false)
              setInsightOpen(false)
            }}
            className="px-2.5 py-1 rounded text-xs font-mono border border-amber-500/45 bg-slate-800/80 text-amber-200 hover:border-amber-400 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            指南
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
          onDeleteCard={handleDeleteCodexCard}
        />
        <GuideBanner
          step={guideStep}
          playerAp={playerAp}
          onSkipGuide={handleSkipGuide}
          showFloor2Tip={showFloor2Tip}
          onDismissFloor2Tip={handleDismissFloor2Tip}
          onOpenGuideModal={() => setGuideOpen(true)}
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
          getOverwriteTarget={getOverwriteTarget}
          onOverwriteCodex={handleOverwriteCodex}
          guideHighlight={guideHighlight}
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

      <GuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        onReplayGuide={handleReplayGuide}
      />

      <RewardModal
        open={rewardState.open}
        floor={floor}
        nextFloor={Math.min(5, floor + 1)}
        nextEnemyName={getEnemyForFloor(Math.min(5, floor + 1)).name}
        nextAdaptations={rewardState.nextAdaptations}
        candidates={rewardState.candidates}
        recommendedId={rewardState.recommendedId}
        reason={rewardState.reason}
        recipeHints={rewardState.recipeHints}
        onPick={handlePickReward}
      />

      {gameResult !== 'playing' && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="pixel-panel rounded-lg p-6 max-w-md w-full text-center space-y-3 border border-amber-500/50">
            <div className="text-2xl font-mono font-bold text-amber-300">
              {gameResult === 'victory' ? '🏆 地牢通关' : '💀 炼金失败'}
            </div>
            <div className="text-xs font-mono text-slate-300">
              抵达第 {floor}/5 层 · 累计出牌 {profile.cards_played} 张 · 灵感造词{' '}
              {profile.custom_synths} 次
            </div>
            {recapText && (
              <div
                data-battle-recap="true"
                className="px-3 py-2 rounded bg-slate-900/90 border border-slate-700/80 text-[11px] font-mono text-slate-300 leading-relaxed"
              >
                {recapText}
              </div>
            )}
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
