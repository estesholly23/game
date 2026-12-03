import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, HelpCircle, RotateCcw, X } from 'lucide-react'

interface GuideModalProps {
  open: boolean
  onClose: () => void
  onReplayGuide: () => void
}

const TABS = ['核心玩法', '破局技巧', '起手配方'] as const

const STARTER_RECIPES = [
  { recipe: '火 + 风', ap: '1 AP', desc: '轻快直伤 + 灼烧铺垫', tone: 'text-amber-300 border-amber-500/40' },
  { recipe: '冰 + 风', ap: '1 AP', desc: '护盾保命 + 虚弱减伤', tone: 'text-sky-300 border-sky-500/40' },
  { recipe: '甘露 + 风', ap: '1 AP', desc: '即时回血 + 净化负面', tone: 'text-emerald-300 border-emerald-500/40' },
  { recipe: '冰 + 火', ap: '2 AP', desc: '高额爆发 + 施加易伤', tone: 'text-rose-300 border-rose-500/40' },
  { recipe: '时间 + 火', ap: '2 AP', desc: '延迟爆破 + 持续灼烧', tone: 'text-yellow-300 border-yellow-500/40' },
  { recipe: '火 + 雷', ap: '3 AP', desc: '天雷核爆高伤终结技', tone: 'text-purple-300 border-purple-500/40' },
]

export function GuideModal({ open, onClose, onReplayGuide }: GuideModalProps) {
  const [page, setPage] = useState(0)

  useEffect(() => {
    if (!open) return
    setPage(0)
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
    >
      <div
        data-guide-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="pixel-panel rounded-lg border border-amber-500/45 max-w-lg w-full p-4 space-y-3 bg-[#0d1424]"
      >
        <div className="flex items-center justify-between pb-2 border-b border-slate-800">
          <span className="text-sm font-mono font-bold text-amber-300 flex items-center gap-1.5">
            <HelpCircle className="w-4 h-4" />
            炼金师新手指南
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭指南"
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3 页轻切换 Tab */}
        <div className="grid grid-cols-3 gap-1.5">
          {TABS.map((label, idx) => (
            <button
              key={label}
              type="button"
              data-guide-tab={idx}
              onClick={() => setPage(idx)}
              className={`py-1.5 rounded text-xs font-mono border transition cursor-pointer ${
                page === idx
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-bold'
                  : 'border-slate-700/80 bg-slate-900/70 text-slate-400 hover:text-slate-200'
              }`}
            >
              {idx + 1}. {label}
            </button>
          ))}
        </div>

        {/* 内容区 */}
        <div className="min-h-[196px] flex flex-col justify-between gap-2.5 text-xs font-mono">
          {page === 0 && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="p-2.5 rounded border border-slate-700/80 bg-slate-900/80 space-y-1">
                  <div className="text-amber-300 font-bold">① 选2词元</div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    点选或拖入左下词元进双槽
                  </p>
                </div>
                <div className="p-2.5 rounded border border-slate-700/80 bg-slate-900/80 space-y-1">
                  <div className="text-amber-300 font-bold">② 炼技能卡</div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    熔炼专属机制与像素特效
                  </p>
                </div>
                <div className="p-2.5 rounded border border-slate-700/80 bg-slate-900/80 space-y-1">
                  <div className="text-amber-300 font-bold">③ 3AP出招</div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    点右侧技能卡消耗 AP 释放
                  </p>
                </div>
                <div className="p-2.5 rounded border border-slate-700/80 bg-slate-900/80 space-y-1">
                  <div className="text-rose-300 font-bold">④ 敌方行动</div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    按敌方头顶意图严格结算
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1">
                <span className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-sky-300 text-[11px]">
                  每回合 3 AP
                </span>
                <span className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-amber-300 text-[11px]">
                  每回合 3 次炼金
                </span>
                <span className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-emerald-300 text-[11px]">
                  免费换牌 1 次
                </span>
                <span className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-purple-300 text-[11px]">
                  血条徽章与意图皆可点
                </span>
              </div>
            </>
          )}

          {page === 1 && (
            <div className="space-y-2">
              <div className="p-2.5 rounded border border-slate-700/80 bg-slate-900/80">
                <div className="text-amber-300 font-bold mb-0.5">
                  1. 优先打 1AP + 2AP 双卡连招
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  轻卡先手挂易伤、虚弱或叠护盾，再接 2AP 主力输出，总收益通常高于单打 3AP 大招。
                </p>
              </div>
              <div className="p-2.5 rounded border border-slate-700/80 bg-slate-900/80">
                <div className="text-purple-300 font-bold mb-0.5">
                  2. 先看敌人意图 · 第 2 层起针对抗性转流派
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  遇高额蓄力先补护盾或眩晕/虚弱；过关 3 选 1 优先拿带「AI 推荐」的破局词元。
                </p>
              </div>
              <div className="p-2.5 rounded border border-slate-700/80 bg-slate-900/80">
                <div className="text-emerald-300 font-bold mb-0.5">
                  3. 技能库一键填配方 · 真 AI 自由造词
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  好卡永久收录顶栏「技能库」，手牌齐时一点回填；每关 2 次「造词」，点「API」可接入大模型。
                </p>
              </div>
            </div>
          )}

          {page === 2 && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                {STARTER_RECIPES.map((item) => (
                  <div
                    key={item.recipe}
                    className={`p-2 rounded border bg-slate-900/80 ${item.tone}`}
                  >
                    <div className="flex items-center justify-between font-bold">
                      <span>{item.recipe}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-200">
                        {item.ap}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300 mt-1">{item.desc}</div>
                  </div>
                ))}
              </div>
              <div className="text-[11px] text-slate-400 text-center pt-0.5">
                离线内置 114 组精调配方（含刀剑绝技），零联网畅玩全 5 层。
              </div>
            </div>
          )}
        </div>

        {/* 底栏：分页 + 重放 */}
        <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs font-mono">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="px-2 py-1 rounded border border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-400 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-0.5 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              上一页
            </button>
            <span className="text-[11px] text-slate-400 px-1">
              {page + 1} / {TABS.length}
            </span>
            <button
              type="button"
              disabled={page === TABS.length - 1}
              onClick={() => setPage((p) => Math.min(TABS.length - 1, p + 1))}
              className="px-2 py-1 rounded border border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-400 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-0.5 cursor-pointer"
            >
              下一页
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            data-replay-guide-btn="true"
            onClick={onReplayGuide}
            className="px-2.5 py-1 rounded border border-amber-500/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 flex items-center gap-1 cursor-pointer transition"
          >
            <RotateCcw className="w-3 h-3" />
            重放新手引导
          </button>
        </div>
      </div>
    </div>
  )
}
