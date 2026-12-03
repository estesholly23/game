from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field

AtomicEffectType = Literal[
    "damage",
    "shield",
    "heal",
    "burn",
    "poison",
    "delay_blast",
    "multi_hit",
    "stun",
    "vampiric",
    "vulnerable",
    "weaken",
    "cleanse",
    "ap_gain",
    "reflect",
    "copy_intent",
    "execute",
]

ScreenTintType = Literal["none", "crimson", "invert", "grayscale", "gold", "violet"]
SigilType = Literal["none", "eye", "clock", "spiral", "crosshair", "hex"]


class VfxScript(BaseModel):
    screen_tint: ScreenTintType = "none"
    sigil: SigilType = "none"
    secondary_vfx: str | None = None


class AtomicEffect(BaseModel):
    type: AtomicEffectType
    value: int = Field(default=6, ge=0, le=999)
    turns: int = Field(default=0, ge=0, le=10)
    hits: int = Field(default=1, ge=1, le=10)
    target: Literal["enemy", "self"] = "enemy"


class TokenItem(BaseModel):
    id: str
    name: str
    glyph: str
    category: str
    color: str
    tags: list[str]


class PlayerProfile(BaseModel):
    style_counts: dict[str, int] = Field(
        default_factory=lambda: {
            "burst": 0,
            "dot": 0,
            "defense": 0,
            "control": 0,
            "sustain": 0,
        }
    )
    element_counts: dict[str, int] = Field(default_factory=dict)
    cards_played: int = 0
    custom_synths: int = 0
    avg_ap_spent: float = 2.0


class LlmConfig(BaseModel):
    base_url: str = ""
    api_key: str = ""
    model: str = ""


class TestLlmResponse(BaseModel):
    ok: bool
    latency_ms: int = 0
    model: str = ""
    message: str = ""


class SynthesizeRequest(BaseModel):
    token_a: str
    token_b: str
    is_custom_a: bool = False
    is_custom_b: bool = False
    floor: int = Field(default=1, ge=1, le=10)
    player_profile: PlayerProfile = Field(default_factory=PlayerProfile)
    llm_config: LlmConfig | None = None


class SynthesizedCard(BaseModel):
    id: str
    name: str
    flavor: str
    source_tokens: list[str]
    effects: list[AtomicEffect]
    ap_cost: int = Field(ge=1, le=3)
    power_score: int = Field(ge=45, le=99)
    balance_note: str
    vfx_id: str
    palette: list[str]
    vfx_script: VfxScript = Field(default_factory=VfxScript)
    ai_rationale: str | None = None
    style_tags: list[str]
    engine_mode: Literal["offline", "llm"]
    fallback_reason: str | None = None


class EnemyAdaptation(BaseModel):
    id: str
    label: str
    stat_type: Literal[
        "burst_resist",
        "dot_resist",
        "shield_break",
        "control_resist",
        "thorns",
    ]
    value: float
    badge: str


class AdaptRequest(BaseModel):
    player_profile: PlayerProfile
    floor: int = Field(default=1, ge=1, le=10)


class AdaptResponse(BaseModel):
    floor: int
    dominant_style: str
    adaptations: list[EnemyAdaptation]


class RecommendRequest(BaseModel):
    player_profile: PlayerProfile
    owned_ids: list[str] = Field(default_factory=list)
    adaptations: list[EnemyAdaptation] = Field(default_factory=list)


class RecommendResponse(BaseModel):
    candidates: list[TokenItem]
    recommended_id: str
    reason: str
    recipe_hints: dict[str, str] = Field(default_factory=dict)
