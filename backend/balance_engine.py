from __future__ import annotations

import random
from schemas import (
    AtomicEffect,
    EnemyAdaptation,
    PlayerProfile,
    TokenItem,
)

# 原子效果归属的流派标签
EFFECT_STYLE_MAP: dict[str, str] = {
    "damage": "burst",
    "multi_hit": "burst",
    "delay_blast": "burst",
    "burn": "dot",
    "poison": "dot",
    "shield": "defense",
    "heal": "sustain",
    "cleanse": "defense",
    "stun": "control",
    "weaken": "control",
    "vulnerable": "control",
    "vampiric": "sustain",
    "ap_gain": "sustain",
    "reflect": "control",
    "copy_intent": "burst",
    "execute": "burst",
}


def _effect_raw_value(eff: AtomicEffect) -> float:
    t = eff.type
    v = max(1, eff.value) if t not in ("stun", "cleanse") else eff.value
    if t == "damage":
        return v * 1.0
    if t == "multi_hit":
        return v * max(1, eff.hits) * 1.1
    if t == "shield":
        return v * 0.9
    if t == "heal":
        return v * 1.15
    if t in ("burn", "poison"):
        return v * max(1, eff.turns or 2) * 0.85
    if t == "delay_blast":
        return v * 1.15
    if t == "stun":
        return 14.0
    if t == "vampiric":
        return v * 1.35
    if t in ("vulnerable", "weaken"):
        return max(1, eff.turns or 2) * 6.0
    if t == "cleanse":
        return 8.0
    if t == "ap_gain":
        return min(3, max(1, v)) * 10.0
    if t == "reflect":
        return max(8.0, min(100, v) * 0.22)
    if t == "copy_intent":
        return max(10.0, v * 1.15)
    if t == "execute":
        return max(10.0, v * 1.25)
    return float(v)


def _scale_effect(eff: AtomicEffect, scale: float) -> AtomicEffect:
    t = eff.type
    if t in ("stun", "cleanse"):
        return eff.model_copy()
    if t == "ap_gain":
        return eff.model_copy(update={"value": max(1, min(2, round(eff.value * scale)))})
    if t in ("vulnerable", "weaken"):
        new_turns = max(1, min(3, round((eff.turns or 2) * scale)))
        return eff.model_copy(update={"turns": new_turns, "value": max(1, eff.value)})
    if t == "multi_hit":
        new_hits = max(2, min(4, eff.hits))
        new_val = max(2, min(10, round(eff.value * scale)))
        return eff.model_copy(update={"hits": new_hits, "value": new_val})
    if t in ("burn", "poison"):
        new_turns = max(2, min(4, eff.turns or 2))
        new_val = max(2, min(12, round(eff.value * scale)))
        return eff.model_copy(update={"turns": new_turns, "value": new_val})
    if t == "reflect":
        return eff.model_copy(update={"value": max(50, min(100, round(eff.value * scale))), "turns": 1, "target": "self"})
    if t == "heal":
        return eff.model_copy(update={"value": max(5, min(22, round(eff.value * scale))), "target": "self"})
    if t in ("copy_intent", "execute"):
        return eff.model_copy(update={"value": max(6, min(22, round(eff.value * scale))), "target": "enemy"})
    new_val = max(3, min(32, round(eff.value * scale)))
    return eff.model_copy(update={"value": new_val})


def evaluate_and_balance(
    effects: list[AtomicEffect],
    floor: int = 1,
    preferred_ap: int | None = None,
) -> tuple[list[AtomicEffect], int, int, str, list[str]]:
    """
    AI 数据智能平衡裁判：
    - 核算原子效果总价值分；
    - 支持为 AI 合成指定目标费用档位 (1 / 2 / 3 AP)，杜绝清一色 3AP 单卡平推；
    - 鼓励 1AP(铺垫/功能) + 2AP(主力) 的双卡 Combo 收益高于单打 1 张 3AP 大招；
    - 极端超标/过弱自动缩放至目标区间，杜绝 LLM 输出 999 伤崩坏；
    - 返回 (balanced_effects, ap_cost, power_score, balance_note, style_tags)。
    """
    if not effects:
        effects = [AtomicEffect(type="damage", value=10, target="enemy")]

    # 限制效果数量：1AP 轻巧技最多保留 2 个精炼效果，其余最多 3 个
    max_effects = 2 if preferred_ap == 1 else 3
    clipped = effects[:max_effects]

    # 确保字段边界合理
    sanitized: list[AtomicEffect] = []
    for eff in clipped:
        if eff.type == "multi_hit" and eff.hits < 2:
            eff = eff.model_copy(update={"hits": 2})
        if eff.type in ("burn", "poison", "vulnerable", "weaken") and eff.turns < 1:
            eff = eff.model_copy(update={"turns": 2})
        if eff.type == "delay_blast" and eff.turns < 1:
            eff = eff.model_copy(update={"turns": 1})
        if eff.type in ("shield", "heal", "cleanse", "ap_gain", "reflect"):
            eff = eff.model_copy(update={"target": "self"})
        if eff.type == "reflect":
            eff = eff.model_copy(update={"value": max(50, min(100, eff.value or 70)), "turns": 1})
        sanitized.append(eff)

    raw_total = sum(_effect_raw_value(e) for e in sanitized)

    # 决定 AP 消耗档位：若传入目标档位，优先尊重档位（但禁止 1AP 白嫖硬控 stun）
    has_stun = any(e.type == "stun" for e in sanitized)
    if preferred_ap in (1, 2, 3):
        ap_cost = 2 if (preferred_ap == 1 and has_stun) else preferred_ap
    elif raw_total <= 15.5:
        ap_cost = 1
    elif raw_total <= 28.5:
        ap_cost = 2
    else:
        ap_cost = 3

    # Combo 激励预算区间：1AP(10.5~15.0) + 2AP(19.0~27.0) 协同收益 > 单张 3AP(27.5~33.5)
    if ap_cost == 1:
        target_min, target_max = 10.5, 15.0
    elif ap_cost == 2:
        target_min, target_max = 19.0, 27.0
    else:
        target_min, target_max = 27.5, 33.5

    # 随楼层微幅允许上限提升（+4%/层）
    floor_factor = 1.0 + max(0, floor - 1) * 0.04
    target_min *= floor_factor
    target_max *= floor_factor

    balanced = sanitized
    if raw_total > target_max and raw_total > 0:
        scale = target_max / raw_total
        balanced = [_scale_effect(e, scale) for e in sanitized]
    elif raw_total < target_min and raw_total > 0:
        scale = target_min / raw_total
        balanced = [_scale_effect(e, scale) for e in sanitized]

    final_total = sum(_effect_raw_value(e) for e in balanced)
    # 按同费用档位基准相对强度归一化至 52 - 98，确保 1/2/3AP 评分公平可比
    tier_mid = (target_min + target_max) / 2.0
    rel_ratio = final_total / max(1.0, tier_mid)
    # 高费卡因槽位浓缩给少量基础加权，1AP 连招卡按真实相对强度评分
    tier_base = {1: 76.0, 2: 80.0, 3: 83.0}[ap_cost]
    power_score = int(max(45, min(99, round(tier_base + (rel_ratio - 1.0) * 48.0))))

    style_tags: list[str] = []
    for e in balanced:
        st = EFFECT_STYLE_MAP.get(e.type, "burst")
        if st not in style_tags:
            style_tags.append(st)

    balance_note = f"估值 {power_score} · 平衡为 {ap_cost}AP"
    return balanced, ap_cost, power_score, balance_note, style_tags


def compute_enemy_adaptation(profile: PlayerProfile, floor: int) -> tuple[str, list[EnemyAdaptation]]:
    """
    根据玩家高频流派动态生成敌人自适应抗性/反制机制。
    """
    counts = profile.style_counts or {}
    sorted_styles = sorted(counts.items(), key=lambda x: x[1], reverse=True)
    dominant = sorted_styles[0][0] if sorted_styles and sorted_styles[0][1] > 0 else "burst"

    if floor <= 1:
        return dominant, []

    adaptations: list[EnemyAdaptation] = []
    total_plays = max(1, sum(counts.values()))
    top_ratio = (sorted_styles[0][1] / total_plays) if sorted_styles else 0.0

    if sorted_styles and sorted_styles[0][1] >= 2:
        style = sorted_styles[0][0]
        bonus = min(0.45, round(0.18 + floor * 0.04 + top_ratio * 0.15, 2))
        pct = int(round(bonus * 100))
        if style == "burst":
            adaptations.append(
                EnemyAdaptation(
                    id="adapt_burst",
                    label=f"针对高频直伤，直伤减免 {pct}%",
                    stat_type="burst_resist",
                    value=bonus,
                    badge=f"🛡爆发抗性 +{pct}%",
                )
            )
        elif style == "dot":
            adaptations.append(
                EnemyAdaptation(
                    id="adapt_dot",
                    label=f"针对持续异常，灼烧/中毒减免 {pct}%",
                    stat_type="dot_resist",
                    value=bonus,
                    badge=f"🧪异常抗性 +{pct}%",
                )
            )
        elif style == "defense":
            adaptations.append(
                EnemyAdaptation(
                    id="adapt_def",
                    label=f"针对高频叠甲，攻击附带 {pct}% 破甲穿透",
                    stat_type="shield_break",
                    value=bonus,
                    badge=f"🪓破甲 +{pct}%",
                )
            )
        elif style == "control":
            adaptations.append(
                EnemyAdaptation(
                    id="adapt_ctrl",
                    label=f"针对频繁控场，眩晕与减益抗性提升 {pct}%",
                    stat_type="control_resist",
                    value=bonus,
                    badge=f"⚡抗控 +{pct}%",
                )
            )
        elif style == "sustain":
            adaptations.append(
                EnemyAdaptation(
                    id="adapt_thorns",
                    label=f"针对续航消耗，受击反伤 {max(2, floor)} 点",
                    stat_type="thorns",
                    value=float(max(2, floor)),
                    badge=f"🌵反刺 +{max(2, floor)}",
                )
            )

    # 第 4/5 关额外适应次高频流派
    if floor >= 4 and len(sorted_styles) >= 2 and sorted_styles[1][1] >= 2:
        sec = sorted_styles[1][0]
        if sec == "burst" and not any(a.stat_type == "burst_resist" for a in adaptations):
            adaptations.append(
                EnemyAdaptation(
                    id="adapt_sec_burst",
                    label="终局适应：直伤减免 20%",
                    stat_type="burst_resist",
                    value=0.20,
                    badge="🛡爆发抗性 +20%",
                )
            )
        elif sec == "dot" and not any(a.stat_type == "dot_resist" for a in adaptations):
            adaptations.append(
                EnemyAdaptation(
                    id="adapt_sec_dot",
                    label="终局适应：异常减免 20%",
                    stat_type="dot_resist",
                    value=0.20,
                    badge="🧪异常抗性 +20%",
                )
            )

    return dominant, adaptations


def recommend_reward_tokens(
    profile: PlayerProfile,
    owned_ids: list[str],
    adaptations: list[EnemyAdaptation],
    all_tokens: list[TokenItem],
) -> tuple[list[TokenItem], str, str]:
    """
    个性化推荐战后破局词元：优先推荐能绕开当前敌人适应性抗性的词元。
    """
    resist_types = {a.stat_type for a in adaptations}
    owned_set = set(owned_ids)

    # 优先从未持有或少持有的词元中抽样，不足则从全池补齐
    unowned = [t for t in all_tokens if t.id not in owned_set]
    pool = unowned if len(unowned) >= 3 else list(all_tokens)

    scored: list[tuple[float, TokenItem, str]] = []
    counts = profile.style_counts or {}
    for tok in pool:
        score = 1.0
        reason = "补强牌库组合维度"
        tags = set(tok.tags)

        if "burst_resist" in resist_types and ("dot" in tags or "control" in tags):
            score += 4.0
            reason = "绕开敌方爆发抗性"
        elif "dot_resist" in resist_types and ("burst" in tags or "control" in tags):
            score += 4.0
            reason = "绕开敌方异常抗性"
        elif "shield_break" in resist_types and ("sustain" in tags or "burst" in tags):
            score += 3.5
            reason = "应对破甲重击压制"
        elif "control_resist" in resist_types and ("burst" in tags or "dot" in tags):
            score += 3.5
            reason = "直伤/异常稳定输出"
        elif counts.get("defense", 0) == 0 and "defense" in tags:
            score += 2.5
            reason = "补足护盾生存短板"
        elif counts.get("control", 0) == 0 and "control" in tags:
            score += 2.2
            reason = "补充打断与易伤节奏"

        if tok.id not in owned_set:
            score += 1.2

        scored.append((score, tok, reason))

    scored.sort(key=lambda x: x[0], reverse=True)
    best_item = scored[0]
    others = [x[1] for x in scored[1:]]
    random.shuffle(others)
    candidates = [best_item[1], *others[:2]]
    random.shuffle(candidates)

    return candidates, best_item[1].id, best_item[2]
