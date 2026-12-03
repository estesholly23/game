import { createRegistry } from './anormal/assets/registry.js'
import { bakeClipAudio } from './anormal/audio/clip-audio.js'
import { renderClip } from './anormal/core/pipeline.js'
import type { CustomPaletteDef } from './composableRecipe'

interface BakeRequest {
  jobId: number
  cacheKey: string
  project: Record<string, unknown>
  customPalettes: CustomPaletteDef[]
  bakeAudio?: boolean
}

const layerCache = new Map<string, unknown>()
let registry = createRegistry([])
const registeredPalettes = new Set<string>()

/** 把 back 层（底层）与 front 层（顶层）合并为单张 RGBA 帧，减少主线程绘制开销 */
function mergeBackAndFront(back: Uint8ClampedArray, front: Uint8ClampedArray): Uint8ClampedArray {
  const out = new Uint8ClampedArray(back)
  for (let i = 0; i < out.length; i += 4) {
    const sa = front[i + 3]
    if (sa === 0) continue
    if (sa === 255 || out[i + 3] === 0) {
      out[i] = front[i]
      out[i + 1] = front[i + 1]
      out[i + 2] = front[i + 2]
      out[i + 3] = sa
      continue
    }
    const a = sa / 255
    const da = out[i + 3] / 255
    const oa = a + da * (1 - a)
    const inv = 1 / oa
    out[i] = (front[i] * a + out[i] * da * (1 - a)) * inv
    out[i + 1] = (front[i + 1] * a + out[i + 1] * da * (1 - a)) * inv
    out[i + 2] = (front[i + 2] * a + out[i + 2] * da * (1 - a)) * inv
    out[i + 3] = oa * 255
  }
  return out
}

const workerScope = globalThis as unknown as {
  onmessage: ((ev: MessageEvent<BakeRequest>) => void) | null
  postMessage: (message: unknown, transfer?: Transferable[]) => void
}

workerScope.onmessage = (ev: MessageEvent<BakeRequest>) => {
  const { jobId, cacheKey, project, customPalettes, bakeAudio = true } = ev.data
  try {
    for (const cp of customPalettes || []) {
      if (cp?.id && !registeredPalettes.has(cp.id)) {
        registry.register('palette', { ...cp, custom: true })
        registeredPalettes.add(cp.id)
      }
    }

    const t0 = performance.now()
    const render = renderClip(project, registry, layerCache as unknown as null)
    const renderMs = Math.round((performance.now() - t0) * 10) / 10

    const buffers: ArrayBuffer[] = []
    for (const fr of render.frames) {
      const merged = mergeBackAndFront(fr.back, fr.front)
      buffers.push(merged.buffer as ArrayBuffer)
    }

    const transfer: Transferable[] = [...buffers]
    let audio:
      | {
          wetL: ArrayBuffer
          wetR: ArrayBuffer
          sampleRate: number
          durationSec: number
          audioMs: number
        }
      | undefined

    if (bakeAudio) {
      try {
        const baked = bakeClipAudio(render, project, registry, { includePeaks: false })
        if (baked?.wetL?.length > 0 && baked?.wetR?.length > 0) {
          const wetLBuf = baked.wetL.buffer as ArrayBuffer
          const wetRBuf = baked.wetR.buffer as ArrayBuffer
          transfer.push(wetLBuf, wetRBuf)
          audio = {
            wetL: wetLBuf,
            wetR: wetRBuf,
            sampleRate: baked.sampleRate || 44100,
            durationSec: baked.durationSec,
            audioMs: Math.round((baked.bakeMs || 0) * 10) / 10,
          }
        }
      } catch {
        // 音频烘焙失败不阻断画面帧回传，由主线程自动回退原有 WebAudio 音效
      }
    }

    workerScope.postMessage(
      {
        ok: true,
        jobId,
        cacheKey,
        width: render.width,
        height: render.height,
        fps: render.fps,
        frameCount: render.frameCount,
        buffers,
        renderMs,
        audio,
      },
      transfer,
    )
  } catch (err) {
    workerScope.postMessage({
      ok: false,
      jobId,
      cacheKey,
      error: String(err instanceof Error ? err.message : err),
    })
  }
}
