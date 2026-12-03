import { Sparkles } from 'lucide-react'
import type { TokenItem } from '../types/game'

interface RewardModalProps {
  open: boolean
  floor: number
  candidates: TokenItem[]
  recommendedId: string
  reason: string
  onPick: (tok: TokenItem) => void
}

export function RewardModal(props: RewardModalProps) {
  if (!props.open) return null

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-lg pixel-panel rounded-lg p-4 space-y-3 border border-amber-500/50">
        <div className="flex items-center justify-between">
          <span className="text-sm font-mono font-bold text-amber-300">
            第 {props.floor} 层突破 · 战利词元 3 选 1
          </span>
          <span className="text-[11px] font-mono text-emerald-300">HP +25 回复</span>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {props.candidates.map((tok) => {
            const isRec = tok.id === props.recommendedId
            return (
              <button
                key={tok.id}
                type="button"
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

                {isRec && (
                  <div className="text-[10px] font-mono text-amber-300 border-t border-amber-500/30 pt-1">
                    {props.reason}
                  </div>
                )}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
