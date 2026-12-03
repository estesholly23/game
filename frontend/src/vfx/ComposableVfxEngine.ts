import { sfx, type DspPcmClip } from '../game/sfx'
import type { EnemyTemplate, SynthesizedCard } from '../types/game'
import type { LiveStageCoords } from './PixelFxEngine'
import {
  buildBossHeavySpec,
  buildCardComposableSpec,
  buildForgeBurstSpec,
  type ComposableAnchor,
  type ComposableVfxSpec,
} from './composableRecipe'

export interface ComposablePlayResult {
  played: boolean
  audioPlayed: boolean
}

interface BakedClip {
  cacheKey: string
  width: number
  height: number
  fps: number
  frames: HTMLCanvasElement[]
  renderMs: number
  audio?: DspPcmClip
  audioMs: number
}

interface ActiveClipInstance {
  clip: BakedClip
  anchor: ComposableAnchor
  drawScale: number
  offsetY: number
  flipX: boolean
  elapsed: number
  hitFrame: number
  impactFired: boolean
  onImpact?: () => void
}

interface WorkerResponse {
  ok: boolean
  jobId: number
  cacheKey: string
  width?: number
  height?: number
  fps?: number
  frameCount?: number
  buffers?: ArrayBuffer[]
  renderMs?: number
  audio?: {
    wetL: ArrayBuffer
    wetR: ArrayBuffer
    sampleRate: number
    durationSec: number
    audioMs: number
  }
  error?: string
}

const MAX_CACHE_CLIPS = 32

/**
 * 基于 anormal-vfx-pix 的四层可组合像素特效引擎（方案 A 混合双引擎）：
 * - 后台 Web Worker 异步预烘焙 96×96 / 128×72 序列帧并零拷贝回传；
 * - 主线程维护 LRU 离屏 Canvas 帧切片缓存，60fps 播放仅需一次 drawImage；
 * - 未命中缓存时立即返回 false，由 BattleCanvas 无缝回退至 pixelfx 兜底，零阻塞零卡顿。
 */
export class ComposableVfxEngine {
  private worker: Worker | null = null
  private workerFailed = false
  private nextJobId = 1
  private cache = new Map<string, BakedClip>()
  private inflight = new Set<string>()
  private active: ActiveClipInstance[] = []

  private ensureWorker(): Worker | null {
    if (this.workerFailed || typeof Worker === 'undefined') return null
    if (this.worker) return this.worker
    try {
      const w = new Worker(new URL('./composableVfx.worker.ts', import.meta.url), {
        type: 'module',
      })
      w.onmessage = (ev: MessageEvent<WorkerResponse>) => {
        const msg = ev.data
        this.inflight.delete(msg.cacheKey)
        if (!msg.ok || !msg.buffers || !msg.width || !msg.height) return

        const frames: HTMLCanvasElement[] = []
        for (const buf of msg.buffers) {
          const canvas = document.createElement('canvas')
          canvas.width = msg.width
          canvas.height = msg.height
          const cctx = canvas.getContext('2d')
          if (cctx) {
            const img = new ImageData(new Uint8ClampedArray(buf), msg.width, msg.height)
            cctx.putImageData(img, 0, 0)
          }
          frames.push(canvas)
        }

        const audio: DspPcmClip | undefined = msg.audio
          ? {
              wetL: new Float32Array(msg.audio.wetL),
              wetR: new Float32Array(msg.audio.wetR),
              sampleRate: msg.audio.sampleRate || 44100,
              durationSec: msg.audio.durationSec || 1.2,
            }
          : undefined

        const baked: BakedClip = {
          cacheKey: msg.cacheKey,
          width: msg.width,
          height: msg.height,
          fps: msg.fps || 24,
          frames,
          renderMs: msg.renderMs || 0,
          audio,
          audioMs: msg.audio?.audioMs || 0,
        }
        this.putCache(msg.cacheKey, baked)
      }
      w.onerror = () => {
        this.workerFailed = true
        this.inflight.clear()
      }
      this.worker = w
      return w
    } catch {
      this.workerFailed = true
      return null
    }
  }

  private putCache(key: string, clip: BakedClip): void {
    if (this.cache.has(key)) this.cache.delete(key)
    this.cache.set(key, clip)
    if (this.cache.size > MAX_CACHE_CLIPS) {
      const oldest = this.cache.keys().next().value
      if (oldest) this.cache.delete(oldest)
    }
  }

  private getCache(key: string): BakedClip | null {
    const clip = this.cache.get(key)
    if (!clip) return null
    // Touch LRU
    this.cache.delete(key)
    this.cache.set(key, clip)
    return clip
  }

  prebakeSpec(spec: ComposableVfxSpec): void {
    if (this.cache.has(spec.cacheKey) || this.inflight.has(spec.cacheKey)) return
    const worker = this.ensureWorker()
    if (!worker) return
    this.inflight.add(spec.cacheKey)
    worker.postMessage({
      jobId: this.nextJobId++,
      cacheKey: spec.cacheKey,
      project: spec.project,
      customPalettes: spec.customPalettes,
      bakeAudio: true,
    })
  }

  prebakeCard(card: SynthesizedCard): void {
    this.prebakeSpec(buildCardComposableSpec(card))
    if (card.ap_cost >= 3 || card.power_score >= 88) {
      this.prebakeSpec(buildForgeBurstSpec(card))
    }
  }

  prebakeBossHeavies(): void {
    this.prebakeSpec(buildBossHeavySpec('twins'))
    this.prebakeSpec(buildBossHeavySpec('architect'))
  }

  playSpec(
    spec: ComposableVfxSpec,
    onImpact?: () => void,
    options?: { audioGain?: number; playAudio?: boolean },
  ): ComposablePlayResult {
    const clip = this.getCache(spec.cacheKey)
    if (!clip || clip.frames.length === 0) {
      // 未命中时顺便发起后台预烘焙，本次由上层无缝回退至 pixelfx
      this.prebakeSpec(spec)
      return { played: false, audioPlayed: false }
    }
    this.active.push({
      clip,
      anchor: spec.anchor,
      drawScale: spec.drawScale,
      offsetY: spec.offsetY,
      flipX: Boolean(spec.flipX),
      elapsed: 0,
      hitFrame: Math.max(0, Math.min(clip.frames.length - 1, spec.hitFrame)),
      impactFired: false,
      onImpact,
    })
    const audioPlayed =
      options?.playAudio !== false && Boolean(clip.audio)
        ? sfx.playDspClip(clip.audio, options?.audioGain ?? 0.9)
        : false
    return { played: true, audioPlayed }
  }

  playCard(card: SynthesizedCard, onImpact?: () => void): ComposablePlayResult {
    const gain = card.ap_cost >= 3 ? 1.0 : 0.88
    return this.playSpec(buildCardComposableSpec(card), onImpact, { audioGain: gain })
  }

  playForgeBurst(card: SynthesizedCard): ComposablePlayResult {
    // 高分/3AP 成卡爆发以柔和低增益叠加在原 8-bit 合成和弦之上
    return this.playSpec(buildForgeBurstSpec(card), undefined, { audioGain: 0.42 })
  }

  playBossHeavy(
    spriteKind: EnemyTemplate['spriteKind'],
    onImpact?: () => void,
  ): ComposablePlayResult {
    return this.playSpec(buildBossHeavySpec(spriteKind), onImpact, { audioGain: 0.95 })
  }

  getCachedCount(): number {
    return this.cache.size
  }

  getCachedAudioCount(): number {
    let count = 0
    for (const clip of this.cache.values()) {
      if (clip.audio) count++
    }
    return count
  }

  clear(): void {
    this.active = []
  }

  dispose(): void {
    this.active = []
    this.cache.clear()
    this.inflight.clear()
    if (this.worker) {
      this.worker.terminate()
      this.worker = null
    }
  }

  updateAndDraw(ctx: CanvasRenderingContext2D, dt: number, live: LiveStageCoords): void {
    if (this.active.length === 0) return

    const safeDt = Math.min(0.05, Math.max(0, dt))
    const centerX = Math.round((live.heroX + live.enemyX) / 2)
    const spanDist = Math.max(64, live.enemyX - live.heroX)

    for (let i = this.active.length - 1; i >= 0; i--) {
      const inst = this.active[i]
      inst.elapsed += safeDt
      const frameIdx = Math.floor(inst.elapsed * inst.clip.fps)

      if (!inst.impactFired && frameIdx >= inst.hitFrame) {
        inst.impactFired = true
        inst.onImpact?.()
      }

      if (frameIdx >= inst.clip.frames.length) {
        if (!inst.impactFired) {
          inst.impactFired = true
          inst.onImpact?.()
        }
        this.active.splice(i, 1)
        continue
      }

      const frameCanvas = inst.clip.frames[frameIdx]
      let cx = live.enemyX
      let dw = Math.round(inst.clip.width * inst.drawScale)
      let dh = Math.round(inst.clip.height * inst.drawScale)

      if (inst.anchor === 'self') {
        cx = live.heroX
      } else if (inst.anchor === 'center') {
        cx = centerX
      } else if (inst.anchor === 'span') {
        cx = centerX
        // 按主角与敌人的实时间距自适应拉伸光束/弹道宽度，窗口缩放不偏位
        dw = Math.round(spanDist + 24)
        dh = Math.round(inst.clip.height * Math.min(1.05, dw / inst.clip.width))
      }

      const cy = Math.round(live.groundY + inst.offsetY)

      ctx.save()
      ctx.imageSmoothingEnabled = false
      if (inst.flipX) {
        ctx.translate(cx, cy)
        ctx.scale(-1, 1)
        ctx.drawImage(frameCanvas, Math.round(-dw / 2), Math.round(-dh / 2), dw, dh)
      } else {
        ctx.drawImage(frameCanvas, Math.round(cx - dw / 2), Math.round(cy - dh / 2), dw, dh)
      }
      ctx.restore()
    }
  }
}
