export type AtomicEffectType =
  | 'damage'
  | 'shield'
  | 'heal'
  | 'burn'
  | 'poison'
  | 'delay_blast'
  | 'multi_hit'
  | 'stun'
  | 'vampiric'
  | 'vulnerable'
  | 'weaken'
  | 'cleanse'
  | 'ap_gain'
  | 'reflect'
  | 'copy_intent'
  | 'execute'

export type ScreenTintType = 'none' | 'crimson' | 'invert' | 'grayscale' | 'gold' | 'violet'
export type SigilType = 'none' | 'eye' | 'clock' | 'spiral' | 'crosshair' | 'hex'

export interface VfxScript {
  screen_tint: ScreenTintType
  sigil: SigilType
  secondary_vfx?: string | null
}

export interface AtomicEffect {
  type: AtomicEffectType
  value: number
  turns: number
  hits: number
  target: 'enemy' | 'self'
}

export interface TokenItem {
  id: string
  name: string
  glyph: string
  category: string
  color: string
  tags: string[]
}

export interface PlayerProfile {
  style_counts: Record<string, number>
  element_counts: Record<string, number>
  cards_played: number
  custom_synths: number
  avg_ap_spent: number
}

export interface LlmConfig {
  base_url: string
  api_key: string
  model: string
}

export interface TestLlmResponse {
  ok: boolean
  latency_ms: number
  model: string
  message: string
}

export interface SynthesizedCard {
  id: string
  name: string
  flavor: string
  source_tokens: string[]
  effects: AtomicEffect[]
  ap_cost: number
  power_score: number
  balance_note: string
  vfx_id: string
  palette: string[]
  vfx_script?: VfxScript
  ai_rationale?: string | null
  style_tags: string[]
  engine_mode: 'offline' | 'llm'
  fallback_reason?: string | null
}

export interface EnemyAdaptation {
  id: string
  label: string
  stat_type: 'burst_resist' | 'dot_resist' | 'shield_break' | 'control_resist' | 'thorns'
  value: number
  badge: string
}

export interface AdaptResponse {
  floor: number
  dominant_style: string
  adaptations: EnemyAdaptation[]
}

export interface RecommendResponse {
  candidates: TokenItem[]
  recommended_id: string
  reason: string
  recipe_hints?: Record<string, string>
}

export interface EnemyIntent {
  kind: 'attack' | 'heavy' | 'defend' | 'debuff'
  value: number
  damage: number
  hits?: number
  shield?: number
  debuff?: 'burn' | 'weaken'
  debuffValue?: number
  debuffTurns?: number
  label: string
}

export interface EnemyTemplate {
  floor: number
  id: string
  name: string
  title: string
  maxHp: number
  spriteKind: 'sentinel' | 'golem' | 'furnace' | 'twins' | 'architect'
  pattern: EnemyIntent[]
}

export interface CombatEntityStatus {
  burn: number
  burnTurns: number
  poison: number
  poisonTurns: number
  vulnerableTurns: number
  weakenTurns: number
  stunned: boolean
  delayBlastDamage: number
  delayBlastTurns: number
  delayBlastJustApplied: boolean
  reflectPct: number
}

export interface FloatingText {
  id: string
  x: number
  y: number
  text: string
  color: string
  life: number
  maxLife: number
}
