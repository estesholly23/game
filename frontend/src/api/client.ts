import type {
  AdaptResponse,
  LlmConfig,
  PlayerProfile,
  RecommendResponse,
  SynthesizedCard,
  TestLlmResponse,
  TokenItem,
  EnemyAdaptation,
} from '../types/game'

const LLM_STORAGE_KEY = 'token_alchemist_llm_cfg'

export function loadLlmConfig(): LlmConfig {
  try {
    const raw = localStorage.getItem(LLM_STORAGE_KEY)
    if (!raw) return { base_url: '', api_key: '', model: '' }
    const parsed = JSON.parse(raw)
    return {
      base_url: String(parsed.base_url ?? ''),
      api_key: String(parsed.api_key ?? ''),
      model: String(parsed.model ?? ''),
    }
  } catch {
    return { base_url: '', api_key: '', model: '' }
  }
}

export function saveLlmConfig(cfg: LlmConfig): void {
  localStorage.setItem(LLM_STORAGE_KEY, JSON.stringify(cfg))
}

export async function fetchTokens(): Promise<TokenItem[]> {
  const res = await fetch('/api/tokens')
  if (!res.ok) throw new Error('加载词元失败')
  return res.json()
}

export async function synthesizeCard(params: {
  token_a: string
  token_b: string
  is_custom_a?: boolean
  is_custom_b?: boolean
  floor: number
  player_profile: PlayerProfile
  llm_config?: LlmConfig
}): Promise<SynthesizedCard> {
  const cfg = params.llm_config ?? loadLlmConfig()
  const hasKey = Boolean(cfg.base_url.trim() && cfg.api_key.trim())
  const res = await fetch('/api/synthesize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...params,
      llm_config: hasKey ? cfg : null,
    }),
  })
  if (!res.ok) throw new Error('炼金合成请求失败')
  return res.json()
}

export async function fetchAdaptations(
  player_profile: PlayerProfile,
  floor: number,
): Promise<AdaptResponse> {
  const res = await fetch('/api/adapt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ player_profile, floor }),
  })
  if (!res.ok) throw new Error('获取动态适应失败')
  return res.json()
}

export async function fetchRecommendations(params: {
  player_profile: PlayerProfile
  owned_ids: string[]
  adaptations: EnemyAdaptation[]
}): Promise<RecommendResponse> {
  const res = await fetch('/api/recommend', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  })
  if (!res.ok) throw new Error('获取破局推荐失败')
  return res.json()
}

export async function fetchCodex(): Promise<SynthesizedCard[]> {
  const res = await fetch('/api/codex')
  if (!res.ok) return []
  return res.json()
}

export async function saveCodexCard(card: SynthesizedCard): Promise<SynthesizedCard[]> {
  const res = await fetch('/api/codex', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(card),
  })
  if (!res.ok) throw new Error('覆盖技能库失败')
  return res.json()
}

export async function deleteCodexCardApi(cardId: string): Promise<SynthesizedCard[]> {
  const res = await fetch(`/api/codex/${encodeURIComponent(cardId)}`, {
    method: 'DELETE',
  })
  if (!res.ok) throw new Error('移出技能库失败')
  return res.json()
}

export async function testLlmApi(cfg: LlmConfig): Promise<TestLlmResponse> {
  const res = await fetch('/api/llm/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cfg),
  })
  if (!res.ok) {
    return { ok: false, latency_ms: 0, model: cfg.model, message: `HTTP ${res.status}` }
  }
  return res.json()
}
