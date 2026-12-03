declare module 'pixelfx' {
  export function createFrame(w: number, h: number, ox?: number, oy?: number): unknown
  export function clearFrame(frame: unknown): void
  export function createFx(
    mod: unknown,
    opts?: {
      x?: number
      y?: number
      flip?: boolean
      angle?: number
      seed?: number
      palette?: string[]
      light?: number
    },
  ): {
    update(dt: number): void
    draw(frame: unknown, layer?: 'back' | 'front'): void
    stop(): void
    done(): boolean
    t: number
  }
  export function composite(frame: unknown, target: Uint8ClampedArray, bg?: string): void
}

declare module 'pixelfx/fx/*' {
  const mod: unknown
  export default mod
}
