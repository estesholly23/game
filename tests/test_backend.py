from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = BASE_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402
from app import app  # noqa: E402
from balance_engine import evaluate_and_balance  # noqa: E402
import codex_store  # noqa: E402
from schemas import AtomicEffect  # noqa: E402
from synth_engine import ALLOWED_VFX_IDS  # noqa: E402


class TokenAlchemistBackendTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls._orig_data_dir = codex_store.DATA_DIR
        cls._orig_codex_file = codex_store.CODEX_FILE
        cls._tmp_dir = tempfile.TemporaryDirectory()
        tmp_path = Path(cls._tmp_dir.name)
        codex_store.DATA_DIR = tmp_path
        codex_store.CODEX_FILE = tmp_path / "codex.json"
        cls.client = TestClient(app)

    @classmethod
    def tearDownClass(cls) -> None:
        codex_store.DATA_DIR = cls._orig_data_dir
        codex_store.CODEX_FILE = cls._orig_codex_file
        cls._tmp_dir.cleanup()

    def test_health_and_tokens(self) -> None:
        resp = self.client.get("/api/health")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["status"], "ok")
        self.assertEqual(data["vfx_count"], len(ALLOWED_VFX_IDS))
        self.assertEqual(data["token_count"], 19)

        tok_resp = self.client.get("/api/tokens")
        self.assertEqual(tok_resp.status_code, 200)
        self.assertEqual(len(tok_resp.json()), 19)

    def test_offline_synthesize_presets_and_custom_words(self) -> None:
        pairs = [
            ("火", "时间"),
            ("冰", "折射"),
            ("雷", "静默"),
            ("重力", "虚空"),
            ("生锈", "静默"),
            ("火", "风"),
            ("时间", "回响"),
            ("棱镜", "折射"),
            ("藤蔓", "虚空"),
            ("磁极", "镜像"),
            ("重庆火锅", "闪电"),
            ("熬夜赶工", "咖啡"),
        ]
        for a, b in pairs:
            resp = self.client.post(
                "/api/synthesize",
                json={"token_a": a, "token_b": b, "floor": 2},
            )
            self.assertEqual(resp.status_code, 200, f"Failed for {a}+{b}")
            card = resp.json()
            self.assertIn(card["vfx_id"], ALLOWED_VFX_IDS)
            self.assertGreaterEqual(card["ap_cost"], 1)
            self.assertLessEqual(card["ap_cost"], 3)
            self.assertGreaterEqual(card["power_score"], 45)
            self.assertLessEqual(card["power_score"], 99)
            self.assertEqual(card["engine_mode"], "offline")
            self.assertTrue(len(card["effects"]) >= 1)

    def test_balance_engine_clamps_extreme_damage(self) -> None:
        extreme = [AtomicEffect(type="damage", value=999, target="enemy")]
        balanced, ap_cost, score, note, tags = evaluate_and_balance(extreme, floor=1)
        self.assertEqual(ap_cost, 3)
        self.assertLessEqual(balanced[0].value, 34)
        self.assertGreaterEqual(score, 45)
        self.assertLessEqual(score, 99)
        self.assertIn("burst", tags)
        self.assertIn("AP", note)

    def test_adapt_and_recommend(self) -> None:
        profile = {
            "style_counts": {"burst": 6, "dot": 0, "defense": 1, "control": 0, "sustain": 0},
            "element_counts": {"火": 4},
            "cards_played": 7,
            "custom_synths": 1,
            "avg_ap_spent": 2.0,
        }
        adapt_resp = self.client.post(
            "/api/adapt", json={"player_profile": profile, "floor": 3}
        )
        self.assertEqual(adapt_resp.status_code, 200)
        adapt_data = adapt_resp.json()
        self.assertEqual(adapt_data["dominant_style"], "burst")
        self.assertTrue(len(adapt_data["adaptations"]) >= 1)
        self.assertEqual(adapt_data["adaptations"][0]["stat_type"], "burst_resist")

        rec_resp = self.client.post(
            "/api/recommend",
            json={
                "player_profile": profile,
                "owned_ids": ["fire", "ice", "thunder", "wind"],
                "adaptations": adapt_data["adaptations"],
            },
        )
        self.assertEqual(rec_resp.status_code, 200)
        rec_data = rec_resp.json()
        self.assertEqual(len(rec_data["candidates"]), 3)
        self.assertTrue(rec_data["recommended_id"])
        self.assertTrue(rec_data["reason"])

    def test_all_token_pairs_no_boring_resonance(self) -> None:
        from itertools import combinations
        from synth_engine import BASE_TOKENS

        names: set[str] = set()
        for t1, t2 in combinations(BASE_TOKENS, 2):
            resp = self.client.post(
                "/api/synthesize",
                json={"token_a": t1.name, "token_b": t2.name, "floor": 2},
            )
            self.assertEqual(resp.status_code, 200)
            card = resp.json()
            self.assertNotIn("共鸣", card["name"], f"Found 共鸣 in {t1.name}+{t2.name}: {card['name']}")
            self.assertIn(card["vfx_id"], ALLOWED_VFX_IDS)
            names.add(card["name"])

        self.assertGreaterEqual(len(names), 105)

    def test_vortex_orb_dynamic_recolor(self) -> None:
        palettes = set()
        for elem in ("风", "火", "冰", "雷", "虚空"):
            resp = self.client.post(
                "/api/synthesize",
                json={"token_a": "旋核", "token_b": elem, "floor": 1},
            )
            self.assertEqual(resp.status_code, 200)
            card = resp.json()
            self.assertEqual(card["vfx_id"], "arcane/arcane-orb")
            palettes.add(tuple(card["palette"]))
        self.assertEqual(len(palettes), 5)

    def test_high_concept_vfx_script_and_json_extractor(self) -> None:
        from synth_engine import _extract_json_block

        sample = '<think>let me design a skill</think>\n```json\n{"name": "赤瞳破招", "effects": [],}\n```'
        parsed = _extract_json_block(sample)
        self.assertEqual(parsed["name"], "赤瞳破招")

        noisy = '先想一下 {draft:1}，最终结果如下：{"name":"裂空冰刃","effects":[{"type":"damage","value":12,"target":"enemy"}],} 祝游戏愉快！'
        parsed_noisy = _extract_json_block(noisy)
        self.assertEqual(parsed_noisy["name"], "裂空冰刃")

        resp = self.client.post(
            "/api/synthesize",
            json={"token_a": "幻瞳", "token_b": "火", "floor": 2},
        )
        self.assertEqual(resp.status_code, 200)
        card = resp.json()
        self.assertEqual(card["vfx_script"]["screen_tint"], "crimson")
        self.assertEqual(card["vfx_script"]["sigil"], "eye")
        types = {e["type"] for e in card["effects"]}
        self.assertTrue("copy_intent" in types or "reflect" in types)

        codex_resp = self.client.get("/api/codex")
        self.assertEqual(codex_resp.status_code, 200)
        self.assertTrue(any(c["name"] == card["name"] for c in codex_resp.json()))

    def test_heal_tokens_and_direct_recovery(self) -> None:
        for a, b in (("甘露", "风"), ("甘露", "圣光"), ("风", "藤蔓"), ("治疗药水", "冰")):
            resp = self.client.post(
                "/api/synthesize",
                json={"token_a": a, "token_b": b, "floor": 2},
            )
            self.assertEqual(resp.status_code, 200, f"Failed heal synth for {a}+{b}")
            card = resp.json()
            heals = [e for e in card["effects"] if e["type"] == "heal"]
            self.assertTrue(len(heals) >= 1, f"Expected direct heal in {a}+{b}, got {card['effects']}")
            self.assertEqual(heals[0]["target"], "self")
            self.assertGreaterEqual(heals[0]["value"], 5)
            self.assertIn("sustain", card["style_tags"])

    def test_preferred_ap_tiering_and_combo_budget(self) -> None:
        # 即使 LLM 输出高数值，指定 preferred_ap=1/2/3 也应精准缩放到目标档位
        heavy_input = [
            AtomicEffect(type="damage", value=22, target="enemy"),
            AtomicEffect(type="vulnerable", value=1, turns=2, target="enemy"),
            AtomicEffect(type="shield", value=12, target="self"),
        ]
        b1, ap1, _, _, _ = evaluate_and_balance(heavy_input, floor=1, preferred_ap=1)
        self.assertEqual(ap1, 1)
        self.assertLessEqual(len(b1), 2)
        self.assertLessEqual(b1[0].value, 14)

        b2, ap2, _, _, _ = evaluate_and_balance(heavy_input, floor=1, preferred_ap=2)
        self.assertEqual(ap2, 2)
        self.assertLessEqual(b2[0].value, 20)

        # 禁止 1AP 白嫖硬控 stun，应自动升至 2AP
        stun_input = [
            AtomicEffect(type="damage", value=10, target="enemy"),
            AtomicEffect(type="stun", value=1, turns=1, target="enemy"),
        ]
        _, ap_stun, _, _, _ = evaluate_and_balance(stun_input, floor=1, preferred_ap=1)
        self.assertEqual(ap_stun, 2)

    def test_llm_target_ap_distribution_not_all_3ap(self) -> None:
        from synth_engine import _choose_llm_target_ap

        counts = {1: 0, 2: 0, 3: 0}
        pairs = [("风", "冰"), ("火", "雷"), ("甘露", "折射"), ("重力", "虚空"), ("时间", "火")]
        for i in range(300):
            a, b = pairs[i % len(pairs)]
            ap = _choose_llm_target_ap(a, b, floor=(i % 5) + 1)
            counts[ap] += 1
        # 确保 1AP 和 2AP 占比健康，不再清一色 3AP
        self.assertGreaterEqual(counts[1], 45)
        self.assertGreaterEqual(counts[2], 100)
        self.assertLessEqual(counts[3], 110)

    def test_codex_per_ap_slot_replace_and_delete(self) -> None:
        base_card = {
            "id": "card_slot_old",
            "name": "苍雷疾斩",
            "flavor": "旧版测试卡",
            "source_tokens": ["风", "雷"],
            "effects": [{"type": "damage", "value": 12, "turns": 1, "hits": 1, "target": "enemy"}],
            "ap_cost": 2,
            "power_score": 82,
            "balance_note": "估值 82 · 平衡为 2AP",
            "vfx_id": "lightning/lightning-bolt",
            "palette": ["#1e1b4b", "#4338ca", "#facc15", "#fef9c3"],
            "style_tags": ["burst"],
            "engine_mode": "llm",
        }
        # 首次写入 2AP 槽位
        r1 = self.client.post("/api/codex", json=base_card)
        self.assertEqual(r1.status_code, 200)
        self.assertTrue(any(c["id"] == "card_slot_old" for c in r1.json()))

        # 同配方不同 AP（1AP）应共存，不覆盖 2AP
        card_1ap = {**base_card, "id": "card_slot_1ap", "name": "疾风引雷", "ap_cost": 1}
        r2 = self.client.post("/api/codex", json=card_1ap)
        self.assertEqual(r2.status_code, 200)
        ids = {c["id"] for c in r2.json()}
        self.assertIn("card_slot_old", ids)
        self.assertIn("card_slot_1ap", ids)

        # 同配方同 AP（2AP）通过 POST /api/codex（玩家确认替换）应覆盖旧卡
        card_2ap_new = {**base_card, "id": "card_slot_new", "name": "天雷破风", "power_score": 86}
        r3 = self.client.post("/api/codex", json=card_2ap_new)
        self.assertEqual(r3.status_code, 200)
        ids3 = {c["id"] for c in r3.json()}
        self.assertNotIn("card_slot_old", ids3)
        self.assertIn("card_slot_new", ids3)
        self.assertIn("card_slot_1ap", ids3)

        # 删除单卡
        r4 = self.client.delete("/api/codex/card_slot_new")
        self.assertEqual(r4.status_code, 200)
        self.assertNotIn("card_slot_new", {c["id"] for c in r4.json()})

    def test_offline_preset_ap_tier_distribution(self) -> None:
        from synth_engine import PRESET_PREFERRED_AP, PRESET_RECIPES

        counts = {1: 0, 2: 0, 3: 0}
        for pair_key, recipe in PRESET_RECIPES.items():
            effs = [AtomicEffect(**e) for e in recipe["effects"]]
            pref = PRESET_PREFERRED_AP.get(pair_key, 2)
            balanced, ap_cost, score, _, _ = evaluate_and_balance(
                effs, floor=1, preferred_ap=pref
            )
            counts[ap_cost] += 1
            self.assertGreaterEqual(score, 45)
            self.assertLessEqual(score, 99)
            if ap_cost == 1:
                self.assertLessEqual(len(balanced), 2)
                self.assertFalse(any(e.type == "stun" for e in balanced))

        # 88 组离线配方需具备健康的 1AP 轻卡 / 2AP 主力 / 3AP 大招梯度
        self.assertEqual(sum(counts.values()), len(PRESET_RECIPES))
        self.assertGreaterEqual(counts[1], 18)
        self.assertGreaterEqual(counts[2], 40)
        self.assertGreaterEqual(counts[3], 16)

    def test_control_resist_copy_matches_stun_immunity_rule(self) -> None:
        profile = {
            "style_counts": {"burst": 1, "dot": 0, "defense": 0, "control": 6, "sustain": 0},
            "element_counts": {"冰": 4},
            "cards_played": 7,
            "custom_synths": 0,
            "avg_ap_spent": 2.0,
        }
        resp = self.client.post("/api/adapt", json={"player_profile": profile, "floor": 3})
        self.assertEqual(resp.status_code, 200)
        adapt = resp.json()["adaptations"][0]
        self.assertEqual(adapt["stat_type"], "control_resist")
        self.assertIn("免疫眩晕", adapt["label"])
        self.assertNotIn("减益抗性", adapt["label"])

    def test_codex_keeps_first_card_when_replace_existing_false(self) -> None:
        from schemas import SynthesizedCard

        first = SynthesizedCard(
            id="card_keep_first",
            name="初版雷风",
            flavor="首次收录",
            source_tokens=["风", "雷"],
            effects=[AtomicEffect(type="damage", value=12, target="enemy")],
            ap_cost=1,
            power_score=84,
            balance_note="估值 84 · 平衡为 1AP",
            vfx_id="lightning/lightning-strike",
            palette=["#1e1b4b", "#4338ca", "#facc15", "#fef9c3"],
            style_tags=["burst"],
            engine_mode="llm",
        )
        same_score_variant = first.model_copy(
            update={"id": "card_same_score", "name": "同分变体雷风", "power_score": 84}
        )
        higher_score_variant = first.model_copy(
            update={"id": "card_higher_score", "name": "高分变体雷风", "power_score": 92}
        )
        # 清空可能残留的同槽记录后首次写入
        codex_store.upsert_codex_card(first, replace_existing=True)
        # replace_existing=False 时，同分和高分均保留首次收录，不静默覆盖
        res_same = codex_store.upsert_codex_card(same_score_variant, replace_existing=False)
        self.assertTrue(any(c.id == "card_keep_first" for c in res_same))
        self.assertFalse(any(c.id == "card_same_score" for c in res_same))

        res_high = codex_store.upsert_codex_card(higher_score_variant, replace_existing=False)
        self.assertTrue(any(c.id == "card_keep_first" for c in res_high))
        self.assertFalse(any(c.id == "card_higher_score" for c in res_high))

        # 显式确认替换 replace_existing=True 才允许覆盖
        res_confirmed = codex_store.upsert_codex_card(same_score_variant, replace_existing=True)
        self.assertTrue(any(c.id == "card_same_score" for c in res_confirmed))
        self.assertFalse(any(c.id == "card_keep_first" for c in res_confirmed))

    def test_recommend_returns_real_craftable_recipe_hints(self) -> None:
        profile = {
            "style_counts": {"burst": 6, "dot": 0, "defense": 0, "control": 0, "sustain": 0},
            "element_counts": {"火": 4},
            "cards_played": 6,
            "custom_synths": 0,
            "avg_ap_spent": 2.0,
        }
        next_adapt = self.client.post(
            "/api/adapt", json={"player_profile": profile, "floor": 2}
        ).json()["adaptations"]
        self.assertTrue(any(a["stat_type"] == "burst_resist" for a in next_adapt))

        rec = self.client.post(
            "/api/recommend",
            json={
                "player_profile": profile,
                "owned_ids": ["vortex", "fire", "ice", "thunder", "wind", "time", "dew"],
                "adaptations": next_adapt,
            },
        ).json()
        self.assertIn("recipe_hints", rec)
        for cand in rec["candidates"]:
            hint = rec["recipe_hints"].get(cand["id"], "")
            self.assertTrue(hint.startswith("+") and "→" in hint and "AP)" in hint, f"Bad hint: {hint}")
            # 抽取出 partner 名并真正调一次离线合成确认完全一致
            partner = hint.split("→", 1)[0].strip().lstrip("+").strip()
            synth = self.client.post(
                "/api/synthesize",
                json={"token_a": cand["name"], "token_b": partner, "floor": 2},
            ).json()
            self.assertIn(synth["name"], hint)
            self.assertIn(f"({synth['ap_cost']}AP)", hint)

    def test_load_persisted_codex_auto_deduplicates_dirty_file(self) -> None:
        import json

        dirty_card = {
            "id": "card_dup_1",
            "name": "甘露折射",
            "flavor": "重复测试",
            "source_tokens": ["甘露", "折射"],
            "effects": [{"type": "heal", "value": 9, "turns": 0, "hits": 1, "target": "self"}],
            "ap_cost": 2,
            "power_score": 70,
            "balance_note": "估值 70 · 平衡为 2AP",
            "vfx_id": "holy/divine-shield",
            "palette": ["#000", "#111", "#222", "#fff"],
            "style_tags": ["sustain"],
            "engine_mode": "llm",
        }
        # 写入 3 条同槽重复记录（含颠倒顺序和空格）+ 1 条同名的 3AP 合法共存卡
        dirty_list = [
            dirty_card,
            {**dirty_card, "id": "card_dup_2", "source_tokens": ["折射", "甘露"]},
            {**dirty_card, "id": "card_dup_3", "source_tokens": [" 甘露 ", "折射"]},
            {**dirty_card, "id": "card_dup_4", "ap_cost": 3, "name": "甘露折射"},
        ]
        codex_store.CODEX_FILE.write_text(
            json.dumps(dirty_list, ensure_ascii=False), encoding="utf-8"
        )
        loaded = codex_store.load_persisted_codex()
        self.assertEqual(len(loaded), 2)
        self.assertEqual([c.id for c in loaded], ["card_dup_1", "card_dup_4"])

    def test_codex_no_60_card_limit(self) -> None:
        from schemas import SynthesizedCard

        for idx in range(65):
            card = SynthesizedCard(
                id=f"card_ai_{idx}",
                name=f"测试AI技{idx}",
                flavor="无上限测试",
                source_tokens=[f"词A{idx}", f"词B{idx}"],
                effects=[AtomicEffect(type="damage", value=10, target="enemy")],
                ap_cost=2,
                power_score=75 + (idx % 15),
                balance_note="估值 80 · 平衡为 2AP",
                vfx_id="fire/fireball",
                palette=["#000", "#111", "#222", "#fff"],
                style_tags=["burst"],
                engine_mode="llm",
            )
            codex_store.upsert_codex_card(card, replace_existing=False)

        loaded = codex_store.load_persisted_codex()
        ai_loaded = [c for c in loaded if c.id.startswith("card_ai_")]
        self.assertEqual(len(ai_loaded), 65)
        self.assertGreaterEqual(len(loaded), 65)

    def test_enforce_token_archetype_floor_and_expanded_presets(self) -> None:
        from schemas import EnemyAdaptation
        from synth_engine import ALLOWED_VFX_IDS, PRESET_RECIPES, enforce_token_archetype_floor

        # 1. 生锈 + 风 若 AI 返回纯直伤，底线修正应自动补入 poison（且降低过高直伤）
        pure_dmg = [AtomicEffect(type="damage", value=18, target="enemy")]
        patched = enforce_token_archetype_floor("生锈", "风", pure_dmg, adaptations=[], target_ap=2)
        self.assertTrue(any(e.type == "poison" for e in patched))

        # 2. 敌方具持续异常抗性时，生锈兜底应转为 weaken 削弱
        dot_adapt = [EnemyAdaptation(id="dot_resist", stat_type="dot_resist", value=0.35, label="毒火免疫", badge="🛡抗异常 -35%", description="异常伤害减免")]
        patched_weaken = enforce_token_archetype_floor("生锈", "火", pure_dmg, adaptations=dot_adapt, target_ap=2)
        self.assertTrue(any(e.type == "weaken" for e in patched_weaken))

        # 3. 甘露若 AI 已包含 heal，应 100% 尊重原效果不强改
        already_heal = [AtomicEffect(type="heal", value=12, target="self")]
        untouched = enforce_token_archetype_floor("甘露", "火", already_heal, adaptations=[], target_ap=2)
        self.assertEqual(len(untouched), 1)
        self.assertEqual(untouched[0].type, "heal")
        self.assertEqual(untouched[0].value, 12)

        # 4. 离线精调配方总数 >= 112 且 vfx_id 全部在白名单内
        self.assertGreaterEqual(len(PRESET_RECIPES), 112)
        for pair_key, recipe in PRESET_RECIPES.items():
            self.assertEqual(len(pair_key), 2)
            self.assertIn(recipe["vfx_id"], ALLOWED_VFX_IDS)


if __name__ == "__main__":
    unittest.main()
