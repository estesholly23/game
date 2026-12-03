from __future__ import annotations

import json
import sys
from pathlib import Path
from schemas import SynthesizedCard


def _resolve_data_dir() -> Path:
    # PyInstaller 打包后，将用户技能库持久化在 exe 同级的 data/ 目录下
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent / "data"
    return Path(__file__).resolve().parent.parent / "data"


DATA_DIR = _resolve_data_dir()
CODEX_FILE = DATA_DIR / "codex.json"

MAX_AI_CODEX_CARDS: int | None = None


def codex_slot_key(card: SynthesizedCard) -> tuple[tuple[str, ...], str, int]:
    """同一组词元配方 + 同来源引擎下，每种 AP（1/2/3）各保留 1 张卡。"""
    recipe = tuple(sorted(str(t).strip() for t in card.source_tokens))
    return (recipe, card.engine_mode, card.ap_cost)


def _dedupe_codex(cards: list[SynthesizedCard]) -> list[SynthesizedCard]:
    """按槽位与卡片 ID 双重去重（保留首次收录），自动清洗历史脏重复数据。"""
    result: list[SynthesizedCard] = []
    seen_slots: set[tuple[tuple[str, ...], str, int]] = set()
    seen_ids: set[str] = set()
    for item in cards:
        slot = codex_slot_key(item)
        if slot in seen_slots:
            continue
        if item.id and item.id in seen_ids:
            continue
        seen_slots.add(slot)
        if item.id:
            seen_ids.add(item.id)
        result.append(item)
    return result


def _save_codex_list(cards: list[SynthesizedCard]) -> list[SynthesizedCard]:
    # 双重去重后全量保留所有不重复槽位（不再按 60 张硬上限静默截断）
    unique_cards = _dedupe_codex(cards)
    merged = sorted(unique_cards, key=lambda c: (-c.power_score, c.name))
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    CODEX_FILE.write_text(
        json.dumps([c.model_dump() for c in merged], ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return merged


def load_persisted_codex() -> list[SynthesizedCard]:
    if not CODEX_FILE.is_file():
        return []
    try:
        raw = json.loads(CODEX_FILE.read_text(encoding="utf-8"))
        if not isinstance(raw, list):
            return []
        result: list[SynthesizedCard] = []
        for item in raw:
            try:
                result.append(SynthesizedCard(**item))
            except Exception:
                continue
        return _dedupe_codex(result)
    except Exception:
        return []


def upsert_codex_card(
    card: SynthesizedCard,
    replace_existing: bool = True,
) -> list[SynthesizedCard]:
    """
    按 (无序配方, 来源引擎, ap_cost) 槽位写入技能库：
    - 槽位为空：直接收录；
    - 槽位已有旧卡：
      * replace_existing=True（显式确认“换入新卡”）：覆盖该槽位；
      * replace_existing=False（合成自动调用）：默认保留首次收录的旧卡，不因同分静默覆盖。
    """
    current = load_persisted_codex()
    by_slot: dict[tuple[tuple[str, ...], str, int], SynthesizedCard] = {}
    for item in current:
        k = codex_slot_key(item)
        if k not in by_slot:
            by_slot[k] = item

    key = codex_slot_key(card)
    if key not in by_slot or replace_existing:
        by_slot[key] = card
    else:
        return current

    return _save_codex_list(list(by_slot.values()))


def delete_codex_card(card_id: str) -> list[SynthesizedCard]:
    current = load_persisted_codex()
    remaining = [c for c in current if c.id != card_id and c.name != card_id]
    if len(remaining) == len(current):
        return current
    return _save_codex_list(remaining)
