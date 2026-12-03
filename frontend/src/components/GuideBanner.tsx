import { CheckCircle2, Sparkles, X } from 'lucide-react'

export type GuideStep = 1 | 2 | 3 | 4 | 'done_toast' | null

interface GuideBannerProps {
  step: GuideStep
  playerAp: number
  onSkipGuide: () => void
  showFloor2Tip: boolean
  onDismissFloor2Tip: () => void
  onOpenGuideModal: () => void
}

const STEP_COPY: Record<1 | 2 | 3 | 4, string> = {
  1: '点选或拖入左下角 2 个词元放入炼金炉',
  2: '点击中间「炼成技能卡」，融合专属招式与特效',
  3: '点击右侧技能卡消耗 AP 释放出招',
  4: '可继续炼卡连招，或点「结束回合」看敌方按意图行动',
}

export function GuideBanner({
  step,
  playerAp,
  onSkipGuide,
  showFloor2Tip,
  onDismissFloor2Tip,
  onOpenGuideModal,
}: GuideBannerProps) {
  if (!step && !showFloor2Tip) return null

  if (!step && showFloor2Tip) {
    return (
      <div
        data-f2-tip="true"
        className="pointer-events-none absolute inset-x-2 bottom-12 z-30 flex justify-center"
      >
        <div className="pointer-events-auto pixel-panel rounded-full px-3 py-1.5 border border-purple-400/70 bg-[#151029]/95 shadow-[0_6px_20px_rgba(0,0,0,0.55)] flex items-center gap-2 text-[11px] sm:text-xs font-mono max-w-full">
          <span className="text-purple-300 font-bold shrink-0">⚡ 第 2 层抗性</span>
          <span className="text-slate-200 truncate">
            敌人会进化抗性 · 点敌方紫色徽章或顶栏「AI 画像」查看破局方向
          </span>
          <button
            type="button"
            onClick={onDismissFloor2Tip}
            className="px-2 py-0.5 rounded-full bg-purple-500/25 border border-purple-400/50 text-purple-200 hover:bg-purple-500/40 cursor-pointer shrink-0 transition"
          >
            知道了
          </button>
        </div>
      </div>
    )
  }

  const isDone = step === 'done_toast'

  return (
    <div
      data-guide-banner="true"
      data-guide-step={String(step ?? '')}
      className="pointer-events-none absolute inset-x-2 bottom-12 z-30 flex justify-center"
    >
      <div
        className={`pointer-events-auto pixel-panel rounded-full px-3 py-1.5 shadow-[0_6px_20px_rgba(0,0,0,0.55)] flex items-center gap-2 text-[11px] sm:text-xs font-mono max-w-full ${
          isDone
            ? 'border border-emerald-400/75 bg-emerald-950/95 text-emerald-200'
            : 'border border-amber-400/70 bg-[#0d1528]/95 text-slate-100'
        }`}
      >
        {isDone ? (
          <>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="truncate">新手引导完成 · 随时可点顶栏「指南」复看</span>
          </>
        ) : (
          step && (
            <>
              <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 font-bold text-[10px] leading-none shrink-0 flex items-center gap-1">
                <Sparkles className="w-2.5 h-2.5" />
                {step}/4
              </span>
              <span className="text-slate-100 truncate">
                {step === 4
                  ? `剩余 ${playerAp} AP ${STEP_COPY[4]}`
                  : STEP_COPY[step]}
              </span>
              <button
                type="button"
                onClick={onOpenGuideModal}
                className="px-2 py-0.5 rounded-full border border-slate-600 bg-slate-800/90 text-slate-300 hover:border-amber-400 hover:text-amber-200 cursor-pointer shrink-0 transition"
              >
                速查
              </button>
              <button
                type="button"
                onClick={onSkipGuide}
                title="跳过新手引导"
                className="px-1.5 py-0.5 rounded-full text-slate-400 hover:text-slate-200 flex items-center gap-0.5 cursor-pointer shrink-0 transition"
              >
                <X className="w-3 h-3" />
                跳过
              </button>
            </>
          )
        )}
      </div>
    </div>
  )
}
