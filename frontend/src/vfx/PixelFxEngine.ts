import { clearFrame, composite, createFrame, createFx } from 'pixelfx'
import { resolveFxMeta, type VfxPlacementMode } from './pixelfxRegistry'

export interface LiveStageCoords {
  heroX: number
  enemyX: number
  groundY: number
}

export interface SpawnFxOptions {
  target: 'enemy' | 'self'
  direction?: 'player_to_enemy' | 'enemy_to_player'
  anchorSide?: 'hero' | 'enemy' | 'center'
  offsetY?: number
}

interface ActiveInstance {
  fx: ReturnType<typeof createFx>
  optsRef: { x?: number; y?: number; flip?: boolean }
  elapsed: number
  maxAge: number
  mode: VfxPlacementMode
  anchorSide: 'hero' | 'enemy' | 'center'
  isEnemyCast: boolean
  offsetX: number
  offsetY: number
  flightTime?: number
  impactVfxId?: string
  palette?: string[]
  onImpact?: () => void
}

export class PixelFxEngine {
  private instances: ActiveInstance[] = []
  private width = 320
  private height = 162
  private frame: unknown = null
  private img: ImageData | null = null
  private offCanvas: HTMLCanvasElement | null = null
  private offCtx: CanvasRenderingContext2D | null = null

  clear(): void {
    this.instances = []
  }

  private ensureSurface(width: number, height: number): void {
    const rw = Math.max(160, Math.round(width))
    const rh = Math.max(100, Math.round(height))
    if (this.offCanvas && this.frame && this.img && this.width === rw && this.height === rh) {
      return
    }
    this.width = rw
    this.height = rh
    this.frame = createFrame(rw, rh)
    this.img = new ImageData(rw, rh)
    this.offCanvas = document.createElement('canvas')
    this.offCanvas.width = rw
    this.offCanvas.height = rh
    this.offCtx = this.offCanvas.getContext('2d')
  }

  private computeAnchorXY(inst: ActiveInstance, live: LiveStageCoords): { x: number; y: number } {
    if (inst.mode === 'projectile' && inst.flightTime) {
      const p = Math.min(1, inst.elapsed / inst.flightTime)
      const sx = inst.isEnemyCast ? live.enemyX - 18 : live.heroX + 18
      const ex = inst.isEnemyCast ? live.heroX + 4 : live.enemyX - 4
      const y = live.groundY - 18 + inst.offsetY
      return {
        x: Math.round(sx + (ex - sx) * p),
        y: Math.round(y),
      }
    }
    if (inst.mode === 'caster_beam') {
      const x = inst.isEnemyCast
        ? live.enemyX - inst.offsetX
        : live.heroX + inst.offsetX
      return { x: Math.round(x), y: Math.round(live.groundY + inst.offsetY) }
    }
    const baseX =
      inst.anchorSide === 'center'
        ? Math.round((live.heroX + live.enemyX) / 2)
        : inst.anchorSide === 'hero'
          ? live.heroX
          : live.enemyX
    return {
      x: Math.round(baseX + inst.offsetX),
      y: Math.round(live.groundY + inst.offsetY),
    }
  }

  spawn(
    vfxId: string,
    live: LiveStageCoords,
    options: SpawnFxOptions,
    palette?: string[],
    onImpact?: () => void,
  ): void {
    const meta = resolveFxMeta(vfxId)
    const isEnemyCast = (options.direction ?? 'player_to_enemy') === 'enemy_to_player'
    const anchorSide = options.anchorSide ?? (options.target === 'self' ? 'hero' : 'enemy')
    const pal = palette && palette.length >= 2 ? palette : undefined

    const instDraft: Omit<ActiveInstance, 'fx' | 'optsRef'> = {
      elapsed: 0,
      maxAge: meta.mode === 'projectile' ? 0.55 : 1.4,
      mode: meta.mode,
      anchorSide,
      isEnemyCast,
      offsetX: meta.offsetX ?? (meta.mode === 'caster_beam' ? 6 : 0),
      offsetY: options.offsetY ?? meta.offsetY ?? 0,
      flightTime: meta.mode === 'projectile' ? 0.32 : undefined,
      impactVfxId: meta.impactVfxId ?? 'explosions/small-explosion',
      palette: pal,
      onImpact,
    }

    const pos = this.computeAnchorXY(instDraft as ActiveInstance, live)
    const fx = createFx(meta.mod, {
      x: pos.x,
      y: pos.y,
      flip: isEnemyCast,
      palette: pal,
      light: 1.28,
      seed: Math.floor(Math.random() * 10000),
    })

    this.instances.push({
      ...instDraft,
      fx,
      optsRef: (fx as unknown as { options: { x?: number; y?: number; flip?: boolean } }).options,
    })

    if (meta.mode !== 'projectile') {
      onImpact?.()
    }
  }

  updateAndDraw(
    mainCtx: CanvasRenderingContext2D,
    dt: number,
    width: number,
    height: number,
    live: LiveStageCoords,
  ): void {
    if (this.instances.length === 0) return

    this.ensureSurface(width, height)
    if (!this.frame || !this.img || !this.offCanvas || !this.offCtx) return

    const safeDt = Math.min(0.05, Math.max(0.001, dt))
    clearFrame(this.frame)

    for (let i = this.instances.length - 1; i >= 0; i--) {
      const inst = this.instances[i]
      inst.elapsed += safeDt

      // 每帧根据最新舞台坐标实时校准锚点，彻底杜绝窗口缩放导致的错位
      const pos = this.computeAnchorXY(inst, live)
      inst.optsRef.x = pos.x
      inst.optsRef.y = pos.y

      if (inst.mode === 'projectile' && inst.flightTime && inst.elapsed >= inst.flightTime) {
        const impactId = inst.impactVfxId ?? 'explosions/small-explosion'
        const impactMeta = resolveFxMeta(impactId)
        const impactAnchor = inst.isEnemyCast ? 'hero' : 'enemy'
        const impactX = impactAnchor === 'hero' ? live.heroX : live.enemyX
        const impactY = live.groundY + (impactMeta.offsetY ?? 0)
        const fxImpact = createFx(impactMeta.mod, {
          x: Math.round(impactX),
          y: Math.round(impactY),
          palette: inst.palette,
          light: 1.35,
          seed: Math.floor(Math.random() * 10000),
        })
        this.instances.splice(i, 1, {
          fx: fxImpact,
          optsRef: (fxImpact as unknown as { options: { x?: number; y?: number; flip?: boolean } }).options,
          elapsed: 0,
          maxAge: 1.15,
          mode: impactMeta.mode,
          anchorSide: impactAnchor,
          isEnemyCast: false,
          offsetX: impactMeta.offsetX ?? 0,
          offsetY: impactMeta.offsetY ?? 0,
        })
        inst.onImpact?.()
        continue
      }

      inst.fx.update(safeDt)
      inst.fx.draw(this.frame)

      if (inst.mode !== 'projectile' && (inst.fx.done() || inst.elapsed >= inst.maxAge)) {
        this.instances.splice(i, 1)
      }
    }

    this.img.data.fill(0)
    composite(this.frame, this.img.data)
    this.offCtx.putImageData(this.img, 0, 0)
    mainCtx.drawImage(this.offCanvas, 0, 0)
  }
}
