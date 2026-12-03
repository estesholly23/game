from __future__ import annotations

import sys
from pathlib import Path
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from balance_engine import compute_enemy_adaptation, recommend_reward_tokens
from codex_store import delete_codex_card, load_persisted_codex, upsert_codex_card
from schemas import (
    AdaptRequest,
    AdaptResponse,
    LlmConfig,
    RecommendRequest,
    RecommendResponse,
    SynthesizedCard,
    SynthesizeRequest,
    TestLlmResponse,
    TokenItem,
)
from synth_engine import (
    ALLOWED_VFX_IDS,
    BASE_TOKENS,
    TOKEN_BY_ID,
    find_sample_recipe_hint,
    synthesize_card,
    test_llm_connection,
)

app = FastAPI(title="Token Alchemist API", version="0.2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict:
    return {
        "status": "ok",
        "vfx_count": len(ALLOWED_VFX_IDS),
        "vfx_ids": ALLOWED_VFX_IDS,
        "token_count": len(BASE_TOKENS),
    }


@app.get("/api/tokens", response_model=list[TokenItem])
def get_tokens() -> list[TokenItem]:
    return BASE_TOKENS


@app.get("/api/codex", response_model=list[SynthesizedCard])
def get_codex() -> list[SynthesizedCard]:
    return load_persisted_codex()


@app.post("/api/codex", response_model=list[SynthesizedCard])
def post_codex(card: SynthesizedCard) -> list[SynthesizedCard]:
    return upsert_codex_card(card, replace_existing=True)


@app.delete("/api/codex/{card_id}", response_model=list[SynthesizedCard])
def remove_codex_card(card_id: str) -> list[SynthesizedCard]:
    return delete_codex_card(card_id)


@app.post("/api/llm/test", response_model=TestLlmResponse)
async def post_llm_test(cfg: LlmConfig) -> TestLlmResponse:
    return await test_llm_connection(cfg)


@app.post("/api/synthesize", response_model=SynthesizedCard)
async def post_synthesize(req: SynthesizeRequest) -> SynthesizedCard:
    card = await synthesize_card(req)
    # 槽位为空时自动收录；若该 (配方, 来源, AP) 槽位已有旧卡则由前端让玩家决定留旧或换新
    upsert_codex_card(card, replace_existing=False)
    return card


@app.post("/api/adapt", response_model=AdaptResponse)
def post_adapt(req: AdaptRequest) -> AdaptResponse:
    dominant, adaptations = compute_enemy_adaptation(req.player_profile, req.floor)
    return AdaptResponse(
        floor=req.floor,
        dominant_style=dominant,
        adaptations=adaptations,
    )


@app.post("/api/recommend", response_model=RecommendResponse)
def post_recommend(req: RecommendRequest) -> RecommendResponse:
    candidates, recommended_id, reason = recommend_reward_tokens(
        profile=req.player_profile,
        owned_ids=req.owned_ids,
        adaptations=req.adaptations,
        all_tokens=BASE_TOKENS,
    )
    owned_names = [TOKEN_BY_ID[tid].name for tid in req.owned_ids if tid in TOKEN_BY_ID]
    resist_types = {a.stat_type for a in req.adaptations}
    recipe_hints = {
        tok.id: find_sample_recipe_hint(tok.name, owned_names, resist_types)
        for tok in candidates
    }
    return RecommendResponse(
        candidates=candidates,
        recommended_id=recommended_id,
        reason=reason,
        recipe_hints=recipe_hints,
    )


def _resolve_dist_dir() -> Path:
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        meipass_dist = Path(getattr(sys, "_MEIPASS")) / "frontend" / "dist"
        if meipass_dist.is_dir():
            return meipass_dist
        exe_dist = Path(sys.executable).resolve().parent / "frontend" / "dist"
        if exe_dist.is_dir():
            return exe_dist
    return Path(__file__).resolve().parent.parent / "frontend" / "dist"


DIST_DIR = _resolve_dist_dir()
ASSETS_DIR = DIST_DIR / "assets"
INDEX_HTML = DIST_DIR / "index.html"

if ASSETS_DIR.is_dir():
    app.mount("/assets", StaticFiles(directory=str(ASSETS_DIR)), name="assets")


@app.get("/")
def serve_index():
    if INDEX_HTML.is_file():
        return FileResponse(str(INDEX_HTML))
    return {"message": "Token Alchemist API running. Build frontend/dist to serve UI."}
