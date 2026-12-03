import { useEffect, useMemo, useRef, useState } from 'react'
import { Flame, Sparkles, Wand2, RotateCcw, AlertTriangle, X, RefreshCw, Percent } from 'lucide-react'
import type { SynthesizedCard, TokenItem } from '../types/game'
import { describeEffectDetail, formatEffectShort } from '../game/combat'

export interface SlotToken {
  label: string
  glyph: string
  color: string
  isCustom: boolean
}

interface AlchemyWorkbenchProps {
  handTokens: TokenItem[]
  deckTokens: TokenItem[]
  allTokens: TokenItem[]
  freeRefreshLeft: number
  onRefreshHand: () => void
  slotA: SlotToken | null
  slotB: SlotToken | null
  onSelectToken: (tok: TokenItem) => void
  onSetCustomSlot: (text: string) => void
  onClearSlot: (which: 'A' | 'B') => void
  onSynthesize: () => void
  synthesizing: boolean
  synthsLeft: number
  maxSynthsPerTurn: number
  inspirationLeft: number
  cards: SynthesizedCard[]
  playerAp: number
  onPlayCard: (card: SynthesizedCard) => void
  onEndTurn: () => void
  busy: boolean
  llmWarning?: string | null
  onDismissWarning?: () => void
  justForgedCardId?: string | null
  forgeFlashKey?: number
  getOverwriteTarget?: (card: SynthesizedCard) => SynthesizedCard | null
  onOverwriteCodex?: (card: SynthesizedCard) => void
  guideHighlight?: 'tokens' | 'forge' | 'cards' | 'endTurn' | null
}

const FORGE_STAGES = ['词元聚能中...', '推演法则与特效...', 'AI 数值平衡定型...']

interface HoveredCardInfo {
  card: SynthesizedCard
  centerX: number
  topY: number
}

export function AlchemyWorkbench(props: AlchemyWorkbenchProps) {
  const [customMode, setCustomMode] = useState(false)
  const [customText, setCustomText] = useState('')
  const [hovered, setHovered] = useState<HoveredCardInfo | null>(null)
  const [forgeStageIdx, setForgeStageIdx] = useState(0)
  const [oddsOpen, setOddsOpen] = useState(false)
  const oddsBtnRef = useRef<HTMLButtonElement | null>(null)
  const oddsPopRef = useRef<HTMLDivElement | null>(null)
  const cardsScrollRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!props.synthesizing) {
      setForgeStageIdx(0)
      return
    }
    setForgeStageIdx(0)
    const t1 = window.setTimeout(() => setForgeStageIdx(1), 750)
    const t2 = window.setTimeout(() => setForgeStageIdx(2), 1750)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [props.synthesizing])

  // 可用技能横向滚动：支持鼠标滚轮上下直接左右切换
  useEffect(() => {
    const el = cardsScrollRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX
      if (delta === 0) return
      e.preventDefault()
      el.scrollLeft += delta
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  // 词库概率浮卡：点外部或按 Esc 关闭
  useEffect(() => {
    if (!oddsOpen) return
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null
      if (oddsPopRef.current?.contains(target) || oddsBtnRef.current?.contains(target)) return
      setOddsOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOddsOpen(false)
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [oddsOpen])

  const tokenOdds = useMemo(() => {
    const total = props.deckTokens.length
    const byId = new Map<string, { tok: TokenItem; count: number }>()
    for (const t of props.deckTokens) {
      const existing = byId.get(t.id)
      if (existing) existing.count += 1
      else byId.set(t.id, { tok: t, count: 1 })
    }
    const unlocked = Array.from(byId.values()).map(({ tok, count }) => ({
      tok,
      count,
      pct: total > 0 ? (count / total) * 100 : 0,
    }))
    const unlockedIds = new Set(byId.keys())
    const locked = props.allTokens.filter((t) => !unlockedIds.has(t.id))
    return { total, unlocked, locked }
  }, [props.deckTokens, props.allTokens])

  const canRefresh =
    !props.busy &&
    !props.synthesizing &&
    props.deckTokens.length > 0 &&
    (props.freeRefreshLeft > 0 || props.playerAp >= 1)

  const handleCustomSubmit = () => {
    const trimmed = customText.trim()
    if (!trimmed) return
    props.onSetCustomSlot(trimmed)
    setCustomText('')
    setCustomMode(false)
  }

  const showCardTooltip = (card: SynthesizedCard, el: HTMLElement) => {
    const rect = el.getBoundingClientRect()
    const halfW = 148
    const clampedX = Math.max(halfW + 10, Math.min(window.innerWidth - halfW - 10, rect.left + rect.width / 2))
    setHovered({ card, centerX: clampedX, topY: rect.top })
  }

  return (
    <div className="relative grid grid-cols-1 md:grid-cols-12 gap-2.5 md:h-[176px]">
      {props.llmWarning && (
        <div className="absolute -top-9 left-1/2 -translate-x-1/2 z-30 max-w-[92%] px-3 py-1 rounded border border-orange-500/60 bg-orange-950/95 text-orange-200 text-[11px] font-mono flex items-center gap-2 shadow-lg">
          <AlertTriangle className="w-3.5 h-3.5 text-orange-400 shrink-0" />
          <span className="truncate">AI 降级提示：{props.llmWarning}</span>
          {props.onDismissWarning && (
            <button
              type="button"
              onClick={props.onDismissWarning}
              className="text-orange-300 hover:text-white shrink-0 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      )}

      {/* 左：词元手牌池（5张大号竖版符石卡铺满） + 手动刷新 / 词库概率 / 灵感造词 */}
      <div
        className={`md:col-span-5 pixel-panel backdrop-blur-md bg-[#0d1424]/92 shadow-[0_-8px_24px_rgba(0,0,0,0.55)] rounded-lg p-2.5 flex flex-col gap-2 min-h-0 overflow-hidden transition-all ${
          props.guideHighlight === 'tokens' ? 'ring-1 ring-amber-400/80 border-amber-400/70' : ''
        }`}
      >
        <div className="flex items-center justify-between gap-1.5 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-mono font-semibold text-slate-200 tracking-wide whitespace-nowrap">
              词元手牌 ({props.handTokens.length})
            </span>
            <button
              type="button"
              data-refresh-hand-btn="true"
              disabled={!canRefresh}
              onClick={props.onRefreshHand}
              title={
                props.freeRefreshLeft > 0
                  ? '本回合免费重抽 5 张词元'
                  : '消耗 1 AP 重抽 5 张词元'
              }
              className="flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono border border-sky-500/45 bg-sky-950/50 text-sky-200 hover:bg-sky-900/60 hover:border-sky-400 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-2.5 h-2.5" />
              换牌·{props.freeRefreshLeft > 0 ? '免费' : '1AP'}
            </button>
            <button
              ref={oddsBtnRef}
              type="button"
              data-token-odds-btn="true"
              onClick={() => setOddsOpen((v) => !v)}
              className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-mono border transition cursor-pointer whitespace-nowrap shrink-0 ${
                oddsOpen
                  ? 'border-amber-400 bg-amber-500 text-slate-950 font-bold'
                  : 'border-slate-700 bg-slate-900/80 text-slate-300 hover:border-amber-400/60'
              }`}
            >
              <Percent className="w-2.5 h-2.5" />
              概率
            </button>
          </div>
          {!customMode ? (
            <button
              type="button"
              disabled={props.inspirationLeft <= 0 || props.synthesizing}
              onClick={() => setCustomMode(true)}
              className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono border border-amber-500/50 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3 h-3" />
              造词 ({props.inspirationLeft})
            </button>
          ) : (
            <div className="flex items-center gap-1">
              <input
                type="text"
                maxLength={8}
                value={customText}
                onChange={(e) => setCustomText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleCustomSubmit()}
                placeholder="输入任意词..."
                autoFocus
                className="w-24 px-1.5 py-0.5 text-xs bg-slate-900 border border-amber-500/60 rounded text-amber-200 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCustomSubmit}
                className="px-1.5 py-0.5 rounded text-[11px] bg-amber-500 text-slate-950 font-bold"
              >
                填入
              </button>
              <button
                type="button"
                onClick={() => setCustomMode(false)}
                className="px-1.5 py-0.5 rounded text-[11px] text-slate-400 hover:text-slate-200"
              >
                ×
              </button>
            </div>
          )}
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-5 gap-2">
          {props.handTokens.map((tok, idx) => {
            const catLabel = tok.category || '词元'
            return (
              <button
                key={`${tok.id}_${idx}`}
                type="button"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/json', JSON.stringify(tok))
                }}
                onClick={() => props.onSelectToken(tok)}
                className="group relative h-full min-h-[96px] rounded-md border border-slate-700/90 bg-gradient-to-b from-slate-800/95 to-slate-950/95 hover:border-amber-400 hover:-translate-y-1 active:scale-95 transition-all flex flex-col items-center justify-between py-2 px-1 cursor-pointer overflow-hidden shadow-md"
              >
                <span
                  className="absolute inset-x-0 top-0 h-1 opacity-85 group-hover:opacity-100"
                  style={{ backgroundColor: tok.color }}
                />
                <span className="text-[10px] font-mono text-slate-400 tracking-wider mt-0.5">
                  {catLabel}
                </span>
                <span className="text-2xl leading-none drop-shadow group-hover:scale-110 transition-transform">
                  {tok.glyph}
                </span>
                <span className="text-xs sm:text-sm font-mono font-bold text-slate-100 tracking-wide truncate max-w-full">
                  {tok.name}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* 中：双槽炼金炉（含融合聚能过渡动画与成卡爆闪） */}
      <div
        className={`relative md:col-span-3 pixel-panel backdrop-blur-md bg-[#0d1424]/92 shadow-[0_-8px_24px_rgba(0,0,0,0.55)] rounded-lg p-2.5 flex flex-col justify-between gap-2 min-h-0 overflow-hidden transition-colors ${
          props.synthesizing
            ? 'border-amber-400/80 shadow-[0_0_24px_rgba(245,158,11,0.28)]'
            : props.guideHighlight === 'forge'
              ? 'ring-1 ring-amber-400/80 border-amber-400/70'
              : ''
        }`}
      >
        {/* 成卡瞬间金色爆闪层 */}
        {Boolean(props.forgeFlashKey) && (
          <div
            key={props.forgeFlashKey}
            className="alchemy-flash-burst pointer-events-none absolute inset-0 z-20 rounded-lg bg-gradient-to-tr from-amber-400/40 via-yellow-200/55 to-sky-400/35"
          />
        )}

        <div className="flex items-center justify-between text-xs font-mono text-amber-300 font-semibold shrink-0">
          <span className="flex items-center gap-1 min-w-0">
            <Flame
              className={`w-3.5 h-3.5 shrink-0 ${
                props.synthesizing ? 'text-yellow-300 animate-pulse' : 'text-amber-400'
              }`}
            />
            <span className="truncate">
              {props.synthesizing ? '法则炼成炉 · 运转中' : '炼金合成炉'}
            </span>
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              data-synths-left={props.synthsLeft}
              title={`本回合剩余可炼金次数：${props.synthsLeft}/${props.maxSynthsPerTurn}`}
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono border leading-none ${
                props.synthsLeft > 0
                  ? 'border-amber-500/45 bg-amber-950/50 text-amber-200'
                  : 'border-slate-700 bg-slate-900 text-slate-500'
              }`}
            >
              {props.synthsLeft}/{props.maxSynthsPerTurn}
            </span>
            {(props.slotA || props.slotB) && !props.synthesizing && (
              <button
                type="button"
                onClick={() => {
                  props.onClearSlot('A')
                  props.onClearSlot('B')
                }}
                className="text-[11px] text-slate-400 hover:text-slate-200 flex items-center gap-0.5 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                清空
              </button>
            )}
          </div>
        </div>

        <div className="relative flex-1 min-h-0 flex items-center justify-center gap-2">
          {/* 融合期间连接双槽的能量束 */}
          {props.synthesizing && (
            <div className="pointer-events-none absolute inset-x-6 top-1/2 -translate-y-1/2 h-1 rounded-full alchemy-shimmer opacity-80" />
          )}

          <button
            type="button"
            disabled={props.synthesizing}
            onClick={() => props.slotA && props.onClearSlot('A')}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              const raw = e.dataTransfer.getData('application/json')
              if (raw) props.onSelectToken(JSON.parse(raw) as TokenItem)
            }}
            style={
              props.synthesizing && props.slotA
                ? { boxShadow: `inset 0 0 18px ${props.slotA.color}66, 0 0 12px ${props.slotA.color}55` }
                : undefined
            }
            className={`relative z-10 flex-1 h-full min-h-[68px] rounded-md border border-dashed flex flex-col items-center justify-center gap-1 text-xs font-mono transition cursor-pointer ${
              props.synthesizing
                ? 'alchemy-slot-left border-amber-300 bg-amber-950/45'
                : props.slotA
                  ? 'border-amber-400/80 bg-amber-950/25 shadow-[inset_0_0_12px_rgba(245,158,11,0.16)]'
                  : 'border-amber-500/45 bg-slate-900/80 hover:border-amber-400'
            }`}
          >
            {props.slotA ? (
              <>
                <span className="text-xl leading-none">{props.slotA.glyph}</span>
                <span className="text-amber-200 font-bold text-xs">{props.slotA.label}</span>
              </>
            ) : (
              <span className="text-slate-500">词元 A</span>
            )}
          </button>

          {/* 中央连接符：待机为 '+'，合成中化作旋转双环像素炼金法阵 */}
          {props.synthesizing ? (
            <div
              aria-label="正在炼成技能"
              data-forge-spinner="true"
              className="relative z-10 w-10 h-10 shrink-0 flex items-center justify-center"
            >
              <span className="alchemy-spin absolute inset-0 rounded-full border-2 border-dashed border-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.55)]" />
              <span className="alchemy-spin-rev absolute inset-1.5 rounded-sm border border-sky-400/95 shadow-[0_0_10px_rgba(56,189,248,0.45)]" />
              <span className="w-2.5 h-2.5 rounded-full bg-yellow-200 shadow-[0_0_14px_#fde047] animate-ping" />
            </div>
          ) : (
            <span className="text-amber-500/80 font-mono font-bold text-base">+</span>
          )}

          <button
            type="button"
            disabled={props.synthesizing}
            onClick={() => props.slotB && props.onClearSlot('B')}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              const raw = e.dataTransfer.getData('application/json')
              if (raw) props.onSelectToken(JSON.parse(raw) as TokenItem)
            }}
            style={
              props.synthesizing && props.slotB
                ? { boxShadow: `inset 0 0 18px ${props.slotB.color}66, 0 0 12px ${props.slotB.color}55` }
                : undefined
            }
            className={`relative z-10 flex-1 h-full min-h-[68px] rounded-md border border-dashed flex flex-col items-center justify-center gap-1 text-xs font-mono transition cursor-pointer ${
              props.synthesizing
                ? 'alchemy-slot-right border-sky-300 bg-sky-950/45'
                : props.slotB
                  ? 'border-amber-400/80 bg-amber-950/25 shadow-[inset_0_0_12px_rgba(245,158,11,0.16)]'
                  : 'border-amber-500/45 bg-slate-900/80 hover:border-amber-400'
            }`}
          >
            {props.slotB ? (
              <>
                <span className="text-xl leading-none">{props.slotB.glyph}</span>
                <span className="text-amber-200 font-bold text-xs">{props.slotB.label}</span>
              </>
            ) : (
              <span className="text-slate-500">词元 B</span>
            )}
          </button>
        </div>

        <button
          type="button"
          disabled={
            !props.slotA ||
            !props.slotB ||
            props.synthesizing ||
            props.busy ||
            props.synthsLeft <= 0
          }
          onClick={props.onSynthesize}
          className={`w-full py-2 rounded font-mono text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0 ${
            props.synthesizing
              ? 'alchemy-shimmer text-slate-950 cursor-wait opacity-100'
              : 'bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed'
          }`}
        >
          <Wand2 className={`w-3.5 h-3.5 ${props.synthesizing ? 'animate-spin' : ''}`} />
          {props.synthesizing
            ? FORGE_STAGES[forgeStageIdx]
            : props.synthsLeft <= 0
              ? `本回合炼金已满 (0/${props.maxSynthsPerTurn})`
              : '炼成技能卡'}
        </button>
      </div>

      {/* 右：已炼成技能卡 & 结束回合 */}
      <div
        className={`md:col-span-4 pixel-panel backdrop-blur-md bg-[#0d1424]/92 shadow-[0_-8px_24px_rgba(0,0,0,0.55)] rounded-lg p-2.5 flex flex-col gap-2 min-h-0 overflow-hidden transition-all ${
          props.guideHighlight === 'cards' ? 'ring-1 ring-amber-400/80 border-amber-400/70' : ''
        }`}
      >
        <div className="flex items-center justify-between shrink-0">
          <span className="text-xs font-mono font-semibold text-slate-200">
            可用技能 ({props.cards.length})
          </span>
          <button
            type="button"
            disabled={props.busy}
            onClick={props.onEndTurn}
            aria-label="结束回合"
            className={`relative z-10 px-3 py-1 rounded text-xs font-mono font-bold bg-rose-600/90 hover:bg-rose-500 text-white disabled:opacity-40 transition cursor-pointer shrink-0 ${
              props.guideHighlight === 'endTurn'
                ? 'ring-2 ring-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.45)]'
                : ''
            }`}
          >
            结束回合 ⏭
          </button>
        </div>

        <div
          ref={cardsScrollRef}
          data-cards-scroll="true"
          className="flex-1 min-h-0 flex gap-2 overflow-x-auto overflow-y-hidden items-stretch dark-scroll"
        >
          {props.cards.length === 0 ? (
            <div className="w-full flex items-center justify-center text-xs font-mono text-slate-500 border border-dashed border-slate-800 rounded-md">
              放入 2 个词元炼成技能
            </div>
          ) : (
            props.cards.map((card) => {
              const canPlay = props.playerAp >= card.ap_cost && !props.busy
              const isAi = card.engine_mode === 'llm'
              const isNew = props.justForgedCardId === card.id
              const overwriteOld = props.getOverwriteTarget?.(card) ?? null
              const triggerPlay = () => {
                if (!canPlay) return
                setHovered(null)
                props.onPlayCard(card)
              }
              return (
                <div
                  key={card.id}
                  role="button"
                  tabIndex={canPlay ? 0 : -1}
                  aria-disabled={!canPlay}
                  onClick={triggerPlay}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      triggerPlay()
                    }
                  }}
                  onMouseEnter={(e) => showCardTooltip(card, e.currentTarget)}
                  onMouseLeave={() => setHovered(null)}
                  onFocus={(e) => showCardTooltip(card, e.currentTarget)}
                  onBlur={() => setHovered(null)}
                  className={`${isAi ? 'pixel-card-ai' : 'pixel-card'} ${isNew ? 'card-pop-in' : ''} shrink-0 w-44 rounded-md px-2.5 py-2 text-left flex flex-col justify-between gap-1.5 transition ${
                    canPlay ? 'cursor-pointer' : 'opacity-45 cursor-not-allowed'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className={`text-sm font-bold truncate ${isAi ? 'text-sky-200' : 'text-amber-200'}`}>
                      {card.name}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-mono font-bold shrink-0">
                      {card.ap_cost}AP
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1 text-[11px] font-mono text-slate-100">
                    {card.effects.map((eff, i) => (
                      <span
                        key={i}
                        className="px-1.5 py-0.5 rounded bg-slate-900/95 border border-slate-700/80"
                      >
                        {formatEffectShort(eff)}
                      </span>
                    ))}
                  </div>

                  <div className="text-[10px] font-mono text-slate-400 line-clamp-1">
                    {card.ai_rationale ? card.ai_rationale : card.flavor}
                  </div>

                  <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-slate-400 pt-1 border-t border-slate-800/80">
                    <span className="truncate">{card.source_tokens.join(' + ')}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {overwriteOld && props.onOverwriteCodex && (
                        <button
                          type="button"
                          title={`覆盖技能库同槽旧卡「${overwriteOld.name}」(${overwriteOld.power_score}分)`}
                          onClick={(e) => {
                            e.stopPropagation()
                            props.onOverwriteCodex?.(card)
                          }}
                          className="px-1 py-0.2 rounded bg-cyan-500/20 border border-cyan-400/60 text-cyan-200 hover:bg-cyan-400 hover:text-slate-950 text-[9px] font-bold transition cursor-pointer"
                        >
                          覆盖(旧{overwriteOld.power_score})
                        </button>
                      )}
                      <span className={`${isAi ? 'text-sky-300 font-bold' : 'text-amber-400/90'}`}>
                        {card.power_score}·{isAi ? 'AI' : 'LOC'}
                      </span>
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>

      {/* 词库抽取概率浮卡（向上展开，不撑高底栏） */}
      {oddsOpen && (
        <div
          ref={oddsPopRef}
          data-token-odds-popover="true"
          className="absolute left-0 bottom-[calc(100%+8px)] z-40 w-[390px] max-w-[calc(100vw-20px)] rounded-lg border border-amber-400/65 bg-[#0c1324]/97 p-3 shadow-[0_14px_38px_rgba(0,0,0,0.88)] backdrop-blur-md"
        >
          <div className="flex items-center justify-between pb-1.5 border-b border-slate-800">
            <span className="text-xs font-mono font-bold text-amber-300">
              当前卡组词元概率（共 {tokenOdds.total} 张）
            </span>
            <button
              type="button"
              onClick={() => setOddsOpen(false)}
              className="text-slate-400 hover:text-slate-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-2 grid grid-cols-3 gap-1.5">
            {tokenOdds.unlocked.map(({ tok, count, pct }) => (
              <div
                key={tok.id}
                className="flex items-center justify-between gap-1 px-2 py-1 rounded bg-slate-900/90 border border-slate-700/80 text-[11px] font-mono"
              >
                <span className="flex items-center gap-1 truncate text-slate-100">
                  <span>{tok.glyph}</span>
                  <span className="truncate">{tok.name}</span>
                  {count > 1 && <span className="text-[9px] text-amber-300">×{count}</span>}
                </span>
                <span className="text-sky-300 font-bold shrink-0">{pct.toFixed(1)}%</span>
              </div>
            ))}
          </div>

          {tokenOdds.locked.length > 0 && (
            <div className="mt-2.5 pt-2 border-t border-slate-800/90">
              <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-1.5">
                <span>未入库进阶词元 ({tokenOdds.locked.length})</span>
                <span className="text-amber-300/90">0% · 过关3选1解锁</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {tokenOdds.locked.map((tok) => (
                  <span
                    key={tok.id}
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-950/90 border border-slate-800 text-[10px] font-mono text-slate-500"
                  >
                    <span>{tok.glyph}</span>
                    <span>{tok.name}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 暗黑像素风悬浮技能详情卡（彻底替代浏览器原生白框 title） */}
      {hovered && (
        <div
          role="tooltip"
          style={{
            left: `${hovered.centerX}px`,
            bottom: `${Math.max(12, window.innerHeight - hovered.topY + 10)}px`,
            transform: 'translateX(-50%)',
          }}
          className={`fixed z-50 pointer-events-none w-[296px] rounded-lg p-3 shadow-[0_12px_36px_rgba(0,0,0,0.85)] backdrop-blur-md border ${
            hovered.card.engine_mode === 'llm'
              ? 'bg-[#0b1329]/97 border-sky-400/75 shadow-sky-900/40'
              : 'bg-[#0e1526]/97 border-amber-400/70 shadow-amber-950/40'
          }`}
        >
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-800">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={`text-sm font-mono font-bold truncate ${
                  hovered.card.engine_mode === 'llm' ? 'text-sky-200' : 'text-amber-200'
                }`}
              >
                {hovered.card.name}
              </span>
              <span
                className={`px-1.5 py-0.2 rounded text-[10px] font-mono shrink-0 ${
                  hovered.card.engine_mode === 'llm'
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                }`}
              >
                {hovered.card.engine_mode === 'llm' ? '✦ AI编排' : '离线规则'}
              </span>
            </div>
            <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-mono font-bold shrink-0">
              {hovered.card.ap_cost} AP
            </span>
          </div>

          <div className="mt-2 space-y-1.5">
            {hovered.card.effects.map((eff, i) => {
              const info = describeEffectDetail(eff)
              return (
                <div key={i} className="flex items-start gap-1.5 text-[11px] font-mono leading-snug">
                  <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-200 shrink-0 text-[10px]">
                    {info.tag}
                  </span>
                  <span className="text-slate-200 pt-0.5">{info.detail}</span>
                </div>
              )
            })}
          </div>

          {(hovered.card.ai_rationale || hovered.card.flavor) && (
            <div className="mt-2 pt-1.5 border-t border-slate-800/90 space-y-0.5 text-[11px] font-mono">
              {hovered.card.ai_rationale && (
                <div className="text-sky-300">✦ {hovered.card.ai_rationale}</div>
              )}
              {hovered.card.flavor && (
                <div className="text-slate-400">{hovered.card.flavor}</div>
              )}
            </div>
          )}

          <div className="mt-2 pt-1.5 border-t border-slate-800/80 flex items-center justify-between text-[10px] font-mono text-slate-400">
            <span>配方：{hovered.card.source_tokens.join(' + ')}</span>
            <span className="text-amber-400">{hovered.card.balance_note}</span>
          </div>
        </div>
      )}
    </div>
  )
}
