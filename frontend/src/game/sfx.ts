const MUTE_KEY = 'token_alchemist_muted'
const BGM_KEY = 'token_alchemist_bgm'

// D 小调暗黑像素地牢 8-bit 循环旋律（32 步 = 4 小节 × 8 分音符，null 表示休止符留白）
const BGM_LEAD_HZ: Array<number | null> = [
  // Bar 1 (Dm): D4 - F4 A4 - G4 F4 E4
  293.66, null, 349.23, 440.0, null, 392.0, 349.23, 329.63,
  // Bar 2 (Bb -> C): D4 - A3 - C4 E4 G4 -
  293.66, null, 220.0, null, 261.63, 329.63, 392.0, null,
  // Bar 3 (Gm -> Dm): G4 - F4 E4 D4 - F4 A4
  392.0, null, 349.23, 329.63, 293.66, null, 349.23, 440.0,
  // Bar 4 (A7 -> Dm): E4 - C#4 - D4 - - -
  329.63, null, 277.18, null, 293.66, null, null, null,
]

const BGM_BASS_HZ: Array<number | null> = [
  146.83, null, 146.83, null, 220.0, null, 146.83, null,
  116.54, null, 116.54, null, 130.81, null, 130.81, null,
  196.0, null, 196.0, null, 146.83, null, 146.83, null,
  110.0, null, 164.81, null, 146.83, null, 110.0, null,
]

const BGM_ARP_HZ: Array<number | null> = [
  null, 440.0, null, 587.33, null, 440.0, null, 523.25,
  null, 349.23, null, 466.16, null, 392.0, null, 523.25,
  null, 392.0, null, 466.16, null, 440.0, null, 587.33,
  null, 440.0, null, 554.37, null, 440.0, null, null,
]

export interface DspPcmClip {
  wetL: Float32Array
  wetR: Float32Array
  sampleRate: number
  durationSec: number
  buffer?: AudioBuffer
}

const BGM_BASE_GAIN = 0.24
const BGM_DUCK_GAIN = 0.13

class SfxManager {
  private ctx: AudioContext | null = null
  private muted = false
  private bgmEnabled = true
  private bgmTimer: number | null = null
  private bgmStep = 0
  private bgmMaster: GainNode | null = null
  private bgmFilter: BiquadFilterNode | null = null
  private bgmDuckTimer: number | null = null
  private bgmDuckUntil = 0
  private dspMaster: GainNode | null = null
  private dspCompressor: DynamicsCompressorNode | null = null
  private activeDspSources = new Set<AudioBufferSourceNode>()
  private visibilityBound = false

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === '1'
      const savedBgm = localStorage.getItem(BGM_KEY)
      this.bgmEnabled = savedBgm === null ? true : savedBgm === '1'
    } catch {
      this.muted = false
      this.bgmEnabled = true
    }
  }

  isMuted(): boolean {
    return this.muted
  }

  isBgmEnabled(): boolean {
    return this.bgmEnabled
  }

  toggleMute(): boolean {
    this.muted = !this.muted
    try {
      localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0')
    } catch {
      // ignore
    }
    if (this.muted) {
      this.stopBgmLoop()
      this.stopActiveDsp()
    } else if (this.bgmEnabled) {
      this.startBgmLoop()
    }
    return this.muted
  }

  toggleBgm(): boolean {
    this.bgmEnabled = !this.bgmEnabled
    try {
      localStorage.setItem(BGM_KEY, this.bgmEnabled ? '1' : '0')
    } catch {
      // ignore
    }
    if (!this.bgmEnabled) {
      this.stopBgmLoop()
    } else if (!this.muted) {
      this.startBgmLoop()
    }
    return this.bgmEnabled
  }

  ensureBgmStarted(): void {
    if (this.muted || !this.bgmEnabled) return
    if (typeof document !== 'undefined' && document.hidden) return
    this.startBgmLoop()
  }

  private bindVisibility(): void {
    if (this.visibilityBound || typeof document === 'undefined') return
    this.visibilityBound = true
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.stopBgmLoop()
      } else if (!this.muted && this.bgmEnabled) {
        this.startBgmLoop()
      }
    })
  }

  private ensureBgmBus(ctx: AudioContext): GainNode {
    if (this.bgmMaster && this.bgmFilter) return this.bgmMaster
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 1450
    filter.Q.value = 0.8

    const master = ctx.createGain()
    master.gain.value = BGM_BASE_GAIN
    filter.connect(master)
    master.connect(ctx.destination)

    this.bgmFilter = filter
    this.bgmMaster = master
    return master
  }

  private ensureDspBus(ctx: AudioContext): GainNode {
    if (this.dspMaster && this.dspCompressor) return this.dspMaster
    const master = ctx.createGain()
    master.gain.value = 0.54

    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -6
    comp.knee.value = 12
    comp.ratio.value = 4
    comp.attack.value = 0.003
    comp.release.value = 0.12

    master.connect(comp)
    comp.connect(ctx.destination)
    this.dspMaster = master
    this.dspCompressor = comp
    return master
  }

  private stopActiveDsp(): void {
    for (const src of this.activeDspSources) {
      try {
        src.stop()
      } catch {
        // ignore already stopped source
      }
      try {
        src.disconnect()
      } catch {
        // ignore
      }
    }
    this.activeDspSources.clear()
  }

  private duckBgmFor(ctx: AudioContext, durationSec: number): void {
    if (!this.bgmMaster || this.muted || !this.bgmEnabled) return
    const now = ctx.currentTime
    const holdSec = Math.min(1.8, Math.max(0.25, durationSec * 0.85))
    const targetUntil = now + holdSec
    this.bgmDuckUntil = Math.max(this.bgmDuckUntil, targetUntil)

    const g = this.bgmMaster.gain
    g.cancelScheduledValues(now)
    g.setValueAtTime(g.value, now)
    g.linearRampToValueAtTime(BGM_DUCK_GAIN, now + 0.03)

    if (this.bgmDuckTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.bgmDuckTimer)
    }
    if (typeof window !== 'undefined') {
      const waitMs = Math.max(60, Math.round((this.bgmDuckUntil - now) * 1000))
      this.bgmDuckTimer = window.setTimeout(() => {
        this.bgmDuckTimer = null
        if (!this.bgmMaster || !this.ctx) return
        const t = this.ctx.currentTime
        this.bgmMaster.gain.cancelScheduledValues(t)
        this.bgmMaster.gain.setValueAtTime(this.bgmMaster.gain.value, t)
        this.bgmMaster.gain.linearRampToValueAtTime(BGM_BASE_GAIN, t + 0.22)
      }, waitMs)
    }
  }

  /**
   * 播放 Worker 预烘焙的程序化 DSP 立体声音轨（支持 AudioContext 懒解码、防削波压限与轻柔 BGM 避让）。
   * 返回 true 表示 DSP 音轨已接管播放；静音或未解锁无法创建缓冲时返回 false。
   */
  playDspClip(pcm: DspPcmClip | undefined, gainScale = 1): boolean {
    if (!pcm || this.muted) return false
    const ctx = this.getContext()
    if (!ctx) return false
    const len = Math.min(pcm.wetL.length, pcm.wetR.length)
    if (len <= 0) return false

    try {
      if (!pcm.buffer || pcm.buffer.length !== len || pcm.buffer.sampleRate !== pcm.sampleRate) {
        const audioBuf = ctx.createBuffer(2, len, pcm.sampleRate || 44100)
        audioBuf.getChannelData(0).set(pcm.wetL.subarray(0, len))
        audioBuf.getChannelData(1).set(pcm.wetR.subarray(0, len))
        pcm.buffer = audioBuf
      }

      const bus = this.ensureDspBus(ctx)
      const src = ctx.createBufferSource()
      src.buffer = pcm.buffer

      const gain = ctx.createGain()
      gain.gain.value = Math.max(0.05, Math.min(1.25, gainScale))

      src.connect(gain)
      gain.connect(bus)

      this.activeDspSources.add(src)
      src.onended = () => {
        this.activeDspSources.delete(src)
        try {
          src.disconnect()
          gain.disconnect()
        } catch {
          // ignore
        }
      }

      if (gainScale >= 0.55) {
        this.duckBgmFor(ctx, pcm.durationSec || pcm.buffer.duration)
      }
      src.start(ctx.currentTime)
      return true
    } catch {
      return false
    }
  }

  private playBgmNote(
    ctx: AudioContext,
    freq: number,
    dur: number,
    type: OscillatorType,
    peakGain: number,
  ): void {
    this.ensureBgmBus(ctx)
    if (!this.bgmFilter) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, now)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur)
    osc.connect(gain)
    gain.connect(this.bgmFilter)
    osc.start(now)
    osc.stop(now + dur + 0.02)
  }

  private startBgmLoop(): void {
    if (this.muted || !this.bgmEnabled) return
    if (typeof window === 'undefined') return
    if (this.bgmTimer !== null) return
    const ctx = this.getContext()
    if (!ctx) return
    this.bindVisibility()

    // 104 BPM 八分音符步进 (~288ms)，柔和舒缓、适合策略思考
    const STEP_MS = 288
    const tick = () => {
      if (this.muted || !this.bgmEnabled || (typeof document !== 'undefined' && document.hidden)) {
        this.stopBgmLoop()
        return
      }
      const activeCtx = this.getContext()
      if (!activeCtx || activeCtx.state !== 'running') return
      const idx = this.bgmStep % BGM_LEAD_HZ.length
      this.bgmStep = (this.bgmStep + 1) % BGM_LEAD_HZ.length

      const lead = BGM_LEAD_HZ[idx]
      const bass = BGM_BASS_HZ[idx]
      const arp = BGM_ARP_HZ[idx]
      if (lead) this.playBgmNote(activeCtx, lead, 0.24, 'square', 0.075)
      if (bass) this.playBgmNote(activeCtx, bass, 0.26, 'triangle', 0.14)
      if (arp) this.playBgmNote(activeCtx, arp, 0.15, 'triangle', 0.048)
    }

    tick()
    this.bgmTimer = window.setInterval(tick, STEP_MS)
  }

  private stopBgmLoop(): void {
    if (this.bgmTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.bgmTimer)
      this.bgmTimer = null
    }
  }

  private getContext(): AudioContext | null {
    if (this.muted) return null
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (AudioCtx) this.ctx = new AudioCtx()
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {})
    }
    return this.ctx
  }

  private tone(
    freq: number,
    endFreq: number,
    dur: number,
    type: OscillatorType = 'square',
    gainVal = 0.08,
    delay = 0,
  ): void {
    const ctx = this.getContext()
    if (!ctx) return
    const now = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, now)
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur)
    }
    gain.gain.setValueAtTime(gainVal, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + dur + 0.02)
  }

  playSynth(): void {
    this.tone(440, 587, 0.09, 'triangle', 0.09, 0)
    this.tone(587, 880, 0.14, 'triangle', 0.09, 0.07)
    this.tone(880, 1174, 0.18, 'sine', 0.07, 0.14)
  }

  playCast(): void {
    this.tone(320, 680, 0.14, 'square', 0.06, 0)
  }

  playHit(): void {
    this.tone(180, 52, 0.16, 'sawtooth', 0.11, 0)
    this.tone(120, 42, 0.18, 'square', 0.08, 0.03)
  }

  playShield(): void {
    this.tone(520, 780, 0.12, 'triangle', 0.08, 0)
  }

  playHurt(): void {
    this.tone(150, 65, 0.2, 'sawtooth', 0.1, 0)
  }

  playVictory(): void {
    const notes = [523, 659, 784, 1046]
    notes.forEach((n, idx) => this.tone(n, n, 0.16, 'triangle', 0.09, idx * 0.09))
  }

  playBanner(): void {
    this.tone(392, 523, 0.12, 'triangle', 0.07, 0)
    this.tone(587, 784, 0.18, 'triangle', 0.08, 0.09)
  }

  playEnemyCast(): void {
    this.tone(240, 140, 0.16, 'sawtooth', 0.07, 0)
  }
}

export const sfx = new SfxManager()
