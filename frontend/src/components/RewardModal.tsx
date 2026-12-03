import { ShieldAlert, Sparkles } from 'lucide-react'
import type { EnemyAdaptation, TokenItem } from '../types/game'

interface RewardModalProps {
  open: boolean
  floor: number
  nextFloor: number
  nextEnemyName: string
  nextAdaptations: EnemyAdaptation[]
  candidates: TokenItem[]
  recommendedId: string
  reason: string
  recipeHints: Record<string, string>
  onPick: (tok: TokenItem) => void
}

export function RewardModal(props: RewardModalProps) {
  if (!props.open) return null

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-xl pixel-panel rounded-lg p-4 space-y-3 border border-amber-500/50">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-mono font-bold text-amber-300">
            第 {props.floor} 层突破 · 战利词元 3 选 1
          </span>
          <span className="text-[11px] font-mono text-emerald-300">HP +25 回复</span>
        </div>

        {/* 下一层敌方动态适应预警（与进层结算共用同一份数据） */}
        <div
          data-next-adaptations={props.nextAdaptations.length}
          className="px-2.5 py-2 rounded-md border border-purple-500/45 bg-purple-950/35 flex flex-wrap items-center gap-1.5 text-[11px] font-mono"
        >
          <ShieldAlert className="w-3.5 h-3.5 text-purple-300 shrink-0" />
          <span className="text-slate-300 font-semibold">
            第 {props.nextFloor} 层 · {props.nextEnemyName}：
          </span>
          {props.nextAdaptations.length > 0 ? (
            <>
              {props.nextAdaptations.map((ad) => (
                <span
                  key={ad.id}
                  title={ad.label}
                  className="px-1.5 py-0.5 rounded bg-purple-900/80 border border-purple-400/50 text-purple-200 font-bold"
                >
                  {ad.badge}
                </span>
              ))}
              <span className="text-purple-200/80 truncate">
                {props.nextAdaptations[0]?.label}
              </span>
            </>
          ) : (
            <span className="text-slate-400">尚未触发针对抗性，可按偏好拓展词库</span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {props.candidates.map((tok) => {
            const isRec = tok.id === props.recommendedId
            const hint = props.recipeHints[tok.id]
            return (
              <button
                key={tok.id}
                type="button"
                data-reward-token={tok.id}
                onClick={() => props.onPick(tok)}
                className={`p-3 rounded-lg border text-left flex flex-col justify-between gap-2 transition cursor-pointer ${
                  isRec
                    ? 'bg-amber-500/15 border-amber-400 shadow-lg shadow-amber-500/10'
                    : 'bg-slate-900/90 border-slate-700 hover:border-slate-500'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xl">{tok.glyph}</span>
                  {isRec && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-mono font-bold flex items-center gap-0.5">
                      <Sparkles className="w-2.5 h-2.5" />
                      AI推荐
                    </span>
                  )}
                </div>

                <div>
                  <div className="text-sm font-bold text-slate-100 font-mono">{tok.name}</div>
                  <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                    {tok.category} · {tok.tags.join('/')}
                  </div>
                </div>

                <div className="space-y-1 border-t border-slate-700/70 pt-1.5">
                  {hint && (
                    <div
                      data-recipe-hint={tok.id}
                      className="text-[10px] font-mono text-sky-300 leading-tight"
                    >
                      可合：{hint}
                    </div>
                  )}
                  {isRec && (
                    <div className="text-[10px] font-mono text-amber-300 leading-tight">
                      {props.reason}
                    </div>
                  )}
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
