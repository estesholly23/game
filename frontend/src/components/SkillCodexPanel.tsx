import { useMemo, useState } from 'react'
import { BookOpen, Sparkles, Trash2, X } from 'lucide-react'
import { formatEffectShort } from '../game/combat'
import type { SynthesizedCard, TokenItem } from '../types/game'

interface SkillCodexPanelProps {
  open: boolean
  onClose: () => void
  codex: SynthesizedCard[]
  handTokens: TokenItem[]
  onQuickFill: (tokenA: string, tokenB: string) => void
  onDeleteCard?: (cardId: string) => void
}

const CATEGORIES = [
  { key: 'all', label: '全部' },
  { key: 'burst', label: '⚔爆发' },
  { key: 'dot', label: '🔥异常' },
  { key: 'defense', label: '🛡防御' },
  { key: 'control', label: '⚡控制' },
  { key: 'sustain', label: '🩸续航' },
]

const SOURCE_FILTERS = [
  { key: 'all', label: '全部' },
  { key: 'llm', label: '✦ AI编排' },
  { key: 'offline', label: '离线规则' },
] as const

type SourceFilterKey = (typeof SOURCE_FILTERS)[number]['key']

export function SkillCodexPanel(props: SkillCodexPanelProps) {
  const [activeTab, setActiveTab] = useState('all')
  const [sourceFilter, setSourceFilter] = useState<SourceFilterKey>('all')

  const handNames = useMemo(() => new Set(props.handTokens.map((t) => t.name)), [props.handTokens])

  const sourceCounts = useMemo(() => {
    let llm = 0
    let offline = 0
    for (const c of props.codex) {
      if (c.engine_mode === 'llm') llm += 1
      else offline += 1
    }
    return { all: props.codex.length, llm, offline }
  }, [props.codex])

  const sourceFiltered = useMemo(() => {
    if (sourceFilter === 'all') return props.codex
    if (sourceFilter === 'llm') return props.codex.filter((c) => c.engine_mode === 'llm')
    return props.codex.filter((c) => c.engine_mode !== 'llm')
  }, [props.codex, sourceFilter])

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: sourceFiltered.length }
    for (const c of sourceFiltered) {
      for (const tag of c.style_tags) {
        map[tag] = (map[tag] ?? 0) + 1
      }
    }
    return map
  }, [sourceFiltered])

  const filtered = useMemo(() => {
    const list =
      activeTab === 'all'
        ? sourceFiltered
        : sourceFiltered.filter((c) => c.style_tags.includes(activeTab))
    return [...list].sort((a, b) => b.power_score - a.power_score || a.name.localeCompare(b.name))
  }, [sourceFiltered, activeTab])

  if (!props.open) return null

  return (
    <div
      className="absolute right-2 top-[74px] bottom-2 md:bottom-[52px] z-30 w-[440px] max-w-[calc(100%-16px)] bg-[#0e1526]/96 border border-amber-500/45 rounded-lg shadow-2xl flex flex-col overflow-hidden"
      style={{ animation: 'codexSlideIn 0.2s cubic-bezier(0.16, 1, 0.3, 1)' }}
    >
      {/* 紧凑顶栏 */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800 shrink-0 bg-slate-950/60">
        <div className="flex items-center gap-1.5">
          <BookOpen className="w-3.5 h-3.5 text-amber-400" />
          <span className="text-xs font-mono font-bold text-amber-300">
            技能库 ({props.codex.length})
          </span>
          <span className="px-1.5 py-0.2 rounded bg-slate-900 border border-slate-700 text-[10px] font-mono text-amber-300/90">
            离线 {sourceCounts.offline}/190
          </span>
          <span className="px-1.5 py-0.2 rounded bg-sky-950/60 border border-sky-500/40 text-[10px] font-mono text-sky-300">
            AI {sourceCounts.llm}
          </span>
        </div>
        <button
          type="button"
          onClick={props.onClose}
          className="p-0.5 text-slate-400 hover:text-slate-100 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* 来源筛选条：全部 / AI编排 / 离线规则 */}
      <div className="flex items-center gap-1.5 px-3 py-1.5 border-b border-slate-800/90 bg-slate-950/35 shrink-0">
        {SOURCE_FILTERS.map((sf) => {
          const active = sourceFilter === sf.key
          const cnt = sourceCounts[sf.key]
          const activeClass =
            sf.key === 'llm'
              ? 'bg-sky-500/90 text-slate-950 border-sky-400 font-bold'
              : 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
          return (
            <button
              key={sf.key}
              type="button"
              data-codex-source={sf.key}
              onClick={() => setSourceFilter(sf.key)}
              className={`px-2 py-0.5 rounded text-[11px] font-mono border transition cursor-pointer flex items-center gap-1 ${
                active
                  ? activeClass
                  : 'bg-slate-900/80 border-slate-700/90 text-slate-300 hover:border-amber-400/50'
              }`}
            >
              <span>{sf.label}</span>
              <span className={`text-[10px] ${active ? 'text-slate-900' : 'text-slate-500'}`}>
                {cnt}
              </span>
            </button>
          )
        })}
      </div>

      {/* 主体：左竖排分类 + 右双列紧凑卡片 */}
      <div className="flex flex-1 min-h-0">
        {/* 竖排分类栏 */}
        <div className="w-20 shrink-0 border-r border-slate-800 bg-slate-950/50 p-1.5 flex flex-col gap-1 overflow-y-auto dark-scroll">
          {CATEGORIES.map((cat) => {
            const active = activeTab === cat.key
            const cnt = counts[cat.key] ?? 0
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => setActiveTab(cat.key)}
                className={`w-full px-1.5 py-1.5 rounded text-[11px] font-mono text-left flex items-center justify-between border transition cursor-pointer ${
                  active
                    ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                    : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-amber-500/40'
                }`}
              >
                <span className="truncate">{cat.label}</span>
                <span className={`text-[10px] ${active ? 'text-slate-900' : 'text-slate-500'}`}>
                  {cnt}
                </span>
              </button>
            )
          })}
        </div>

        {/* 右侧双列技能卡片区 */}
        <div className="flex-1 overflow-y-auto p-2 dark-scroll">
          {filtered.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs font-mono text-slate-500 text-center px-4">
              该分类暂无已解锁技能
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {filtered.map((card, idx) => {
                const [tokA, tokB] = card.source_tokens
                const canFill = Boolean(tokA && tokB && handNames.has(tokA) && handNames.has(tokB))
                const isAi = card.engine_mode === 'llm'
                const stableKey = `${card.id || idx}_${[...card.source_tokens].sort().join('|')}_${card.engine_mode}_${card.ap_cost}`
                return (
                  <div
                    key={stableKey}
                    data-codex-card={stableKey}
                    className={`rounded border p-2 flex flex-col justify-between gap-1.5 transition ${
                      isAi
                        ? 'bg-indigo-950/40 border-cyan-500/45 hover:border-cyan-400'
                        : 'bg-slate-900/85 border-slate-700/90 hover:border-amber-500/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="text-xs font-mono font-bold text-amber-200 truncate">
                            {card.name}
                          </span>
                          <span className="px-1 rounded bg-amber-500/20 text-amber-300 text-[10px] font-mono font-bold shrink-0">
                            {card.ap_cost}AP
                          </span>
                          <span
                            className={`px-1 rounded text-[9px] font-mono font-bold shrink-0 ${
                              isAi
                                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                                : 'bg-slate-800 text-slate-400 border border-slate-700'
                            }`}
                          >
                            {isAi ? 'AI' : '离线'}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 truncate mt-0.5">
                          {card.source_tokens.join(' + ')}
                        </div>
                      </div>
                      <span className="text-[11px] font-mono font-bold text-amber-400 shrink-0">
                        {card.power_score}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1 text-[10px] font-mono text-slate-200">
                      {card.effects.map((eff, i) => (
                        <span
                          key={i}
                          className="px-1 py-0.2 rounded bg-slate-950 border border-slate-700/80"
                        >
                          {formatEffectShort(eff)}
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-800/80">
                      <span
                        className={`text-[10px] font-mono leading-tight line-clamp-2 ${
                          isAi ? 'text-sky-300/95' : 'text-slate-400'
                        }`}
                      >
                        {card.ai_rationale ? `✦ ${card.ai_rationale}` : card.flavor}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {canFill && (
                          <button
                            type="button"
                            onClick={() => props.onQuickFill(tokA, tokB)}
                            className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500 text-slate-950 hover:bg-amber-400 flex items-center gap-0.5 cursor-pointer"
                          >
                            <Sparkles className="w-2.5 h-2.5" />
                            填入
                          </button>
                        )}
                        {props.onDeleteCard && (
                          <button
                            type="button"
                            title="移出技能库"
                            onClick={() => props.onDeleteCard?.(card.id)}
                            className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
