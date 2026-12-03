import { X, Cpu } from 'lucide-react'
import type { EnemyAdaptation, PlayerProfile, SynthesizedCard } from '../types/game'

interface AiInsightDrawerProps {
  open: boolean
  onClose: () => void
  profile: PlayerProfile
  adaptations: EnemyAdaptation[]
  recentCards: SynthesizedCard[]
}

const AXES = [
  { key: 'burst', label: '爆发' },
  { key: 'dot', label: '异常' },
  { key: 'defense', label: '防御' },
  { key: 'control', label: '控制' },
  { key: 'sustain', label: '续航' },
]

export function AiInsightDrawer(props: AiInsightDrawerProps) {
  if (!props.open) return null

  const counts = props.profile.style_counts
  const maxVal = Math.max(3, ...AXES.map((a) => counts[a.key] ?? 0))
  const cx = 90
  const cy = 86
  const r = 56

  const pts = AXES.map((ax, idx) => {
    const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / AXES.length
    const val = counts[ax.key] ?? 0
    const dist = (val / maxVal) * r
    return {
      x: cx + Math.cos(angle) * dist,
      y: cy + Math.sin(angle) * dist,
      lx: cx + Math.cos(angle) * (r + 16),
      ly: cy + Math.sin(angle) * (r + 16),
      label: ax.label,
      val,
    }
  })
  const polygon = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')

  return (
    <div className="fixed inset-y-0 right-0 w-80 z-40 bg-[#0e1526] border-l border-amber-500/40 p-4 flex flex-col gap-3 shadow-2xl overflow-y-auto">
      <div className="flex items-center justify-between pb-2 border-b border-slate-800">
        <span className="text-xs font-mono font-bold text-amber-300 flex items-center gap-1.5">
          <Cpu className="w-4 h-4" />
          AI 行为画像 & 动态平衡
        </span>
        <button
          type="button"
          onClick={props.onClose}
          className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* 五维流派雷达图 */}
      <div className="bg-slate-900/70 border border-slate-800 rounded p-2 flex flex-col items-center">
        <svg width="180" height="172" className="overflow-visible">
          {[0.33, 0.66, 1].map((scale) => (
            <polygon
              key={scale}
              points={AXES.map((_, idx) => {
                const a = -Math.PI / 2 + (idx * 2 * Math.PI) / AXES.length
                return `${(cx + Math.cos(a) * r * scale).toFixed(1)},${(
                  cy +
                  Math.sin(a) * r * scale
                ).toFixed(1)}`
              }).join(' ')}
              fill="none"
              stroke="rgba(148,163,184,0.2)"
              strokeWidth="1"
            />
          ))}
          <polygon
            points={polygon}
            fill="rgba(245, 158, 11, 0.28)"
            stroke="#fbbf24"
            strokeWidth="1.5"
          />
          {pts.map((p) => (
            <text
              key={p.label}
              x={p.lx}
              y={p.ly}
              textAnchor="middle"
              dominantBaseline="middle"
              className="fill-slate-300 text-[10px] font-mono"
            >
              {p.label}({p.val})
            </text>
          ))}
        </svg>
        <div className="flex items-center gap-3 text-[11px] font-mono text-slate-400">
          <span>出牌 {props.profile.cards_played}</span>
          <span>灵感造词 {props.profile.custom_synths}</span>
          <span>均耗 {props.profile.avg_ap_spent}AP</span>
        </div>
      </div>

      {/* 敌人自适应明细 */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-mono text-slate-400 uppercase">当前敌方适应性</div>
        {props.adaptations.length === 0 ? (
          <div className="text-xs font-mono text-slate-500 bg-slate-900/60 p-2 rounded border border-slate-800">
            第 1 层采样中，暂无适应抗性
          </div>
        ) : (
          props.adaptations.map((ad) => (
            <div
              key={ad.id}
              className="text-xs font-mono bg-purple-950/40 border border-purple-500/40 rounded p-2 text-purple-200"
            >
              <div className="font-bold">{ad.badge}</div>
              <div className="text-[11px] text-purple-300/80 mt-0.5">{ad.label}</div>
            </div>
          ))
        )}
      </div>

      {/* 最近平衡核算记录 */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-mono text-slate-400 uppercase">最近 AI 平衡估值</div>
        {props.recentCards.length === 0 ? (
          <div className="text-xs font-mono text-slate-500">暂无合成记录</div>
        ) : (
          props.recentCards.slice(0, 4).map((c) => (
            <div
              key={c.id}
              className="text-xs font-mono bg-slate-900/80 border border-slate-800 rounded p-2 flex items-center justify-between"
            >
              <div>
                <div className="text-amber-200 font-semibold">{c.name}</div>
                <div className="text-[10px] text-slate-400">{c.source_tokens.join(' + ')}</div>
              </div>
              <span className="text-[11px] text-amber-400">{c.balance_note}</span>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
