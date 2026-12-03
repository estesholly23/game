from __future__ import annotations

import hashlib
import json
import random
import re
import time
import uuid
import httpx

from balance_engine import compute_enemy_adaptation, evaluate_and_balance
from schemas import (
    AtomicEffect,
    EnemyAdaptation,
    LlmConfig,
    SynthesizedCard,
    SynthesizeRequest,
    TestLlmResponse,
    TokenItem,
    VfxScript,
)

# 与前端 pixelfxRegistry.ts 100% 一致的白名单
ALLOWED_VFX_IDS: list[str] = [
    "fire/fireball",
    "fire/flame-pillar",
    "fire/fire-tornado",
    "explosions/big-explosion",
    "explosions/plasma-explosion",
    "ice/frost-nova",
    "ice/ice-lance",
    "ice/blizzard-vortex",
    "lightning/lightning-strike",
    "lightning/chain-lightning",
    "arcane/arcane-beam",
    "arcane/arcane-orb",
    "arcane/time-stop",
    "arcane/star-fall",
    "holy/divine-shield",
    "shadow/black-hole",
    "nature/poison-cloud",
]

BASE_TOKENS: list[TokenItem] = [
    TokenItem(id="vortex", name="旋核", glyph="🌀", category="形态", color="#f8fafc", tags=["burst", "control"]),
    TokenItem(id="fire", name="火", glyph="🔥", category="元素", color="#f97316", tags=["burst", "dot"]),
    TokenItem(id="ice", name="冰", glyph="❄", category="元素", color="#38bdf8", tags=["control", "defense"]),
    TokenItem(id="thunder", name="雷", glyph="⚡", category="元素", color="#facc15", tags=["burst", "control"]),
    TokenItem(id="wind", name="风", glyph="🍃", category="元素", color="#34d399", tags=["burst", "sustain"]),
    TokenItem(id="time", name="时间", glyph="⏳", category="法则", color="#fbbf24", tags=["burst", "control"]),
    TokenItem(id="dew", name="甘露", glyph="💧", category="生命", color="#10b981", tags=["sustain", "defense"]),
    TokenItem(id="gravity", name="重力", glyph="🪐", category="法则", color="#a855f7", tags=["control", "burst"]),
    TokenItem(id="refract", name="折射", glyph="💎", category="光学", color="#22d3ee", tags=["burst", "sustain"]),
    TokenItem(id="silence", name="静默", glyph="🔕", category="法则", color="#94a3b8", tags=["control", "defense"]),
    TokenItem(id="rust", name="生锈", glyph="⚙", category="异变", color="#b45309", tags=["dot", "control"]),
    TokenItem(id="mirror", name="镜像", glyph="🪞", category="光学", color="#e2e8f0", tags=["defense", "burst"]),
    TokenItem(id="void", name="虚空", glyph="🕳", category="法则", color="#7c3aed", tags=["sustain", "burst"]),
    TokenItem(id="vine", name="藤蔓", glyph="🌿", category="自然", color="#22c55e", tags=["dot", "sustain"]),
    TokenItem(id="radiance", name="圣光", glyph="🌟", category="生命", color="#fde047", tags=["sustain", "defense"]),
    TokenItem(id="magnet", name="磁极", glyph="🧲", category="物理", color="#ef4444", tags=["defense", "control"]),
    TokenItem(id="prism", name="棱镜", glyph="🔺", category="光学", color="#f472b6", tags=["burst", "defense"]),
    TokenItem(id="ember", name="余烬", glyph="✴", category="元素", color="#fb923c", tags=["dot", "burst"]),
    TokenItem(id="echo", name="回响", glyph="〰", category="光学", color="#60a5fa", tags=["burst", "sustain"]),
]

TOKEN_BY_NAME: dict[str, TokenItem] = {t.name: t for t in BASE_TOKENS}
TOKEN_BY_ID: dict[str, TokenItem] = {t.id: t for t in BASE_TOKENS}

# 40+ 组高频精调配方（无序对）
PRESET_RECIPES: dict[frozenset[str], dict] = {
    frozenset({"火", "时间"}): {
        "name": "时停余烬",
        "flavor": "燃烧被冻结在秒针间隙，随滴答声同时引爆。",
        "vfx_id": "fire/flame-pillar",
        "palette": ["#450a0a", "#b91c1c", "#f97316", "#fef08a"],
        "effects": [
            {"type": "delay_blast", "value": 16, "turns": 1, "target": "enemy"},
            {"type": "burn", "value": 4, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"火", "风"}): {
        "name": "烈焰风暴",
        "flavor": "螺旋气流卷起炽热火柱吞噬战场。",
        "vfx_id": "fire/fire-tornado",
        "palette": ["#431407", "#c2410c", "#fb923c", "#fef08a"],
        "effects": [
            {"type": "damage", "value": 10, "target": "enemy"},
            {"type": "burn", "value": 4, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"火", "冰"}): {
        "name": "冰火热爆",
        "flavor": "极寒与极热骤然对撞，炸裂出蒸汽冲击波。",
        "vfx_id": "explosions/big-explosion",
        "palette": ["#1e3a8a", "#06b6d4", "#f97316", "#ffffff"],
        "effects": [
            {"type": "damage", "value": 14, "target": "enemy"},
            {"type": "vulnerable", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"火", "雷"}): {
        "name": "聚变爆轰",
        "flavor": "炽雷贯通火海，瞬间撕碎一切护甲。",
        "vfx_id": "explosions/plasma-explosion",
        "palette": ["#7c2d12", "#ef4444", "#facc15", "#ffffff"],
        "effects": [
            {"type": "damage", "value": 16, "target": "enemy"},
            {"type": "burn", "value": 3, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"火", "余烬"}): {
        "name": "永燃灰烬",
        "flavor": "未熄的火星再次被点燃成滔天大火。",
        "vfx_id": "fire/fireball",
        "palette": ["#450a0a", "#dc2626", "#fb923c", "#fde047"],
        "effects": [
            {"type": "damage", "value": 8, "target": "enemy"},
            {"type": "burn", "value": 6, "turns": 3, "target": "enemy"},
        ],
    },
    frozenset({"冰", "时间"}): {
        "name": "绝对零刻",
        "flavor": "冰晶锁死敌方下一次行动意图。",
        "vfx_id": "arcane/time-stop",
        "palette": ["#0f172a", "#0284c7", "#7dd3fc", "#ffffff"],
        "effects": [
            {"type": "damage", "value": 7, "target": "enemy"},
            {"type": "stun", "value": 1, "turns": 1, "target": "enemy"},
        ],
    },
    frozenset({"冰", "折射"}): {
        "name": "棱镜冰枪",
        "flavor": "寒冰在光路中一分为三，齐射贯穿。",
        "vfx_id": "ice/ice-lance",
        "palette": ["#0c4a6e", "#0ea5e9", "#67e8f9", "#f0f9ff"],
        "effects": [
            {"type": "multi_hit", "value": 5, "hits": 3, "target": "enemy"},
        ],
    },
    frozenset({"冰", "风"}): {
        "name": "暴雪漩涡",
        "flavor": "凛冬风雪裹挟护盾护体并削弱敌手。",
        "vfx_id": "ice/blizzard-vortex",
        "palette": ["#1e293b", "#38bdf8", "#bae6fd", "#ffffff"],
        "effects": [
            {"type": "shield", "value": 9, "target": "self"},
            {"type": "weaken", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"冰", "镜像"}): {
        "name": "镜面霜盾",
        "flavor": "冰镜折射敌方攻势，顺势凝聚坚盾。",
        "vfx_id": "ice/frost-nova",
        "palette": ["#0f172a", "#0369a1", "#7dd3fc", "#f8fafc"],
        "effects": [
            {"type": "shield", "value": 14, "target": "self"},
            {"type": "damage", "value": 6, "target": "enemy"},
        ],
    },
    frozenset({"雷", "折射"}): {
        "name": "折射雷网",
        "flavor": "高压电弧在棱面间多次跳跃连锁。",
        "vfx_id": "lightning/chain-lightning",
        "palette": ["#1e1b4b", "#4f46e5", "#38bdf8", "#fef08a"],
        "effects": [
            {"type": "multi_hit", "value": 5, "hits": 3, "target": "enemy"},
            {"type": "vulnerable", "value": 1, "turns": 1, "target": "enemy"},
        ],
    },
    frozenset({"雷", "静默"}): {
        "name": "静音落雷",
        "flavor": "无声降临的天罚，瞬间震晕目标。",
        "vfx_id": "lightning/lightning-strike",
        "palette": ["#0f172a", "#6366f1", "#fde047", "#ffffff"],
        "effects": [
            {"type": "damage", "value": 10, "target": "enemy"},
            {"type": "stun", "value": 1, "turns": 1, "target": "enemy"},
        ],
    },
    frozenset({"雷", "回响"}): {
        "name": "双生雷鸣",
        "flavor": "首道落雷未散，余音又劈下第二击。",
        "vfx_id": "lightning/chain-lightning",
        "palette": ["#312e81", "#7c3aed", "#facc15", "#ffffff"],
        "effects": [
            {"type": "multi_hit", "value": 6, "hits": 3, "target": "enemy"},
            {"type": "ap_gain", "value": 1, "target": "self"},
        ],
    },
    frozenset({"雷", "磁极"}): {
        "name": "电磁脉冲",
        "flavor": "强磁场紊乱敌方行动并抽空能量。",
        "vfx_id": "lightning/lightning-strike",
        "palette": ["#1e293b", "#2563eb", "#22d3ee", "#fef08a"],
        "effects": [
            {"type": "damage", "value": 9, "target": "enemy"},
            {"type": "weaken", "value": 1, "turns": 2, "target": "enemy"},
            {"type": "shield", "value": 6, "target": "self"},
        ],
    },
    frozenset({"重力", "虚空"}): {
        "name": "奇点坍缩",
        "flavor": "微型黑洞吞噬生命并转化为自身活力。",
        "vfx_id": "shadow/black-hole",
        "palette": ["#09090b", "#4c1d95", "#9333ea", "#f5d0fe"],
        "effects": [
            {"type": "vampiric", "value": 11, "target": "enemy"},
            {"type": "vulnerable", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"重力", "棱镜"}): {
        "name": "重力棱镜",
        "flavor": "扭曲光线砸落成星陨弹雨。",
        "vfx_id": "arcane/star-fall",
        "palette": ["#2e1065", "#7e22ce", "#f472b6", "#fde68a"],
        "effects": [
            {"type": "multi_hit", "value": 6, "hits": 3, "target": "enemy"},
        ],
    },
    frozenset({"重力", "火"}): {
        "name": "陨星坠落",
        "flavor": "沉重火球加速砸下，击碎敌方防线。",
        "vfx_id": "fire/fireball",
        "palette": ["#450a0a", "#991b1b", "#f97316", "#fde047"],
        "effects": [
            {"type": "damage", "value": 18, "target": "enemy"},
        ],
    },
    frozenset({"生锈", "静默"}): {
        "name": "静默锈蚀",
        "flavor": "万物在无声中氧化腐朽，攻势骤减。",
        "vfx_id": "nature/poison-cloud",
        "palette": ["#1c1917", "#78350f", "#d97706", "#a3e635"],
        "effects": [
            {"type": "poison", "value": 5, "turns": 3, "target": "enemy"},
            {"type": "weaken", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"生锈", "藤蔓"}): {
        "name": "剧毒荆棘",
        "flavor": "带锈铁刺缠绕敌人，持续渗出毒素。",
        "vfx_id": "nature/poison-cloud",
        "palette": ["#14532d", "#15803d", "#84cc16", "#fde047"],
        "effects": [
            {"type": "poison", "value": 6, "turns": 3, "target": "enemy"},
            {"type": "shield", "value": 6, "target": "self"},
        ],
    },
    frozenset({"藤蔓", "虚空"}): {
        "name": "深渊寄生",
        "flavor": "暗影根须汲取生机反哺施法者。",
        "vfx_id": "shadow/black-hole",
        "palette": ["#052e16", "#4c1d95", "#22c55e", "#d8b4fe"],
        "effects": [
            {"type": "vampiric", "value": 9, "target": "enemy"},
            {"type": "poison", "value": 4, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"镜像", "圣光"}): {
        "name": "圣镜护壁",
        "flavor": "净化一切负面状态并升起绝对壁垒。",
        "vfx_id": "holy/divine-shield",
        "palette": ["#451a03", "#d97706", "#fde047", "#ffffff"],
        "effects": [
            {"type": "shield", "value": 14, "target": "self"},
            {"type": "cleanse", "value": 1, "target": "self"},
        ],
    },
    frozenset({"镜像", "静默"}): {
        "name": "无相壁垒",
        "flavor": "抹除自身破绽并筑起厚实镜像护盾。",
        "vfx_id": "holy/divine-shield",
        "palette": ["#0f172a", "#475569", "#cbd5e1", "#ffffff"],
        "effects": [
            {"type": "shield", "value": 15, "target": "self"},
            {"type": "cleanse", "value": 1, "target": "self"},
        ],
    },
    frozenset({"时间", "回响"}): {
        "name": "因果回溯",
        "flavor": "把上一瞬的行动能量重新召回手中。",
        "vfx_id": "arcane/time-stop",
        "palette": ["#1e1b4b", "#3b82f6", "#fbbf24", "#ffffff"],
        "effects": [
            {"type": "ap_gain", "value": 2, "target": "self"},
            {"type": "damage", "value": 6, "target": "enemy"},
        ],
    },
    frozenset({"棱镜", "折射"}): {
        "name": "虹光射线",
        "flavor": "七色奥术光束聚焦一点轰击。",
        "vfx_id": "arcane/arcane-beam",
        "palette": ["#311042", "#ec4899", "#38bdf8", "#fef08a"],
        "effects": [
            {"type": "damage", "value": 15, "target": "enemy"},
            {"type": "vulnerable", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"风", "回响"}): {
        "name": "风语连斩",
        "flavor": "轻盈疾风化作连续不断的无形刃光。",
        "vfx_id": "arcane/star-fall",
        "palette": ["#064e3b", "#10b981", "#6ee7b7", "#ffffff"],
        "effects": [
            {"type": "multi_hit", "value": 4, "hits": 3, "target": "enemy"},
            {"type": "ap_gain", "value": 1, "target": "self"},
        ],
    },
    frozenset({"余烬", "虚空"}): {
        "name": "虚空余温",
        "flavor": "熄灭前的暗火悄然吸干对手护盾与血量。",
        "vfx_id": "explosions/plasma-explosion",
        "palette": ["#1e1b4b", "#9333ea", "#fb923c", "#fde68a"],
        "effects": [
            {"type": "vampiric", "value": 8, "target": "enemy"},
            {"type": "burn", "value": 4, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"磁极", "镜像"}): {
        "name": "极性偏转",
        "flavor": "互斥磁场弹开来袭冲击。",
        "vfx_id": "holy/divine-shield",
        "palette": ["#1e293b", "#ef4444", "#38bdf8", "#ffffff"],
        "effects": [
            {"type": "shield", "value": 12, "target": "self"},
            {"type": "weaken", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"火", "棱镜"}): {
        "name": "聚光焚烧",
        "flavor": "棱镜将火焰聚焦为穿甲灼热光束。",
        "vfx_id": "arcane/arcane-beam",
        "palette": ["#450a0a", "#ef4444", "#f59e0b", "#fef08a"],
        "effects": [
            {"type": "damage", "value": 13, "target": "enemy"},
            {"type": "burn", "value": 3, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"冰", "虚空"}): {
        "name": "星渊冻土",
        "flavor": "虚空寒意冻结目标并汲取其生机。",
        "vfx_id": "ice/frost-nova",
        "palette": ["#09090b", "#312e81", "#38bdf8", "#e0f2fe"],
        "effects": [
            {"type": "vampiric", "value": 7, "target": "enemy"},
            {"type": "weaken", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"重力", "时间"}): {
        "name": "时空奇点",
        "flavor": "延迟塌缩的重力井令敌人动弹不得。",
        "vfx_id": "shadow/black-hole",
        "palette": ["#0f172a", "#6d28d9", "#fbbf24", "#ffffff"],
        "effects": [
            {"type": "delay_blast", "value": 14, "turns": 1, "target": "enemy"},
            {"type": "stun", "value": 1, "turns": 1, "target": "enemy"},
        ],
    },
    frozenset({"余烬", "生锈"}): {
        "name": "炽热氧化",
        "flavor": "灼热铁屑不断灼伤并腐蚀装甲。",
        "vfx_id": "fire/flame-pillar",
        "palette": ["#451a03", "#b45309", "#f97316", "#fde047"],
        "effects": [
            {"type": "burn", "value": 4, "turns": 2, "target": "enemy"},
            {"type": "poison", "value": 4, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"火", "折射"}): {
        "name": "炎光裂变",
        "flavor": "一道烈焰经过棱面折射，化作三股火舌齐袭。",
        "vfx_id": "fire/fireball",
        "palette": ["#450a0a", "#ef4444", "#fb923c", "#fef08a"],
        "effects": [
            {"type": "multi_hit", "value": 5, "hits": 3, "target": "enemy"},
            {"type": "burn", "value": 3, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"火", "静默"}): {
        "name": "闷燃窒息",
        "flavor": "无声蔓延的暗火抽干周遭氧气。",
        "vfx_id": "fire/flame-pillar",
        "palette": ["#1c1917", "#7c2d12", "#ea580c", "#fde047"],
        "effects": [
            {"type": "burn", "value": 5, "turns": 3, "target": "enemy"},
            {"type": "weaken", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"火", "生锈"}): {
        "name": "熔铁焦蚀",
        "flavor": "高温铁水泼洒甲胄，持续灼烧破防。",
        "vfx_id": "explosions/big-explosion",
        "palette": ["#451a03", "#9a3412", "#f97316", "#fde68a"],
        "effects": [
            {"type": "damage", "value": 11, "target": "enemy"},
            {"type": "vulnerable", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"火", "镜像"}): {
        "name": "炎镜反制",
        "flavor": "炽热火环护身的同时灼伤来犯者。",
        "vfx_id": "fire/fire-tornado",
        "palette": ["#450a0a", "#dc2626", "#fbbf24", "#ffffff"],
        "effects": [
            {"type": "shield", "value": 10, "target": "self"},
            {"type": "burn", "value": 4, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"火", "虚空"}): {
        "name": "黑炎吞噬",
        "flavor": "暗紫幽火焚尽生机，反哺炼金术师。",
        "vfx_id": "shadow/black-hole",
        "palette": ["#09090b", "#6b21a8", "#f97316", "#fef08a"],
        "effects": [
            {"type": "vampiric", "value": 10, "target": "enemy"},
            {"type": "burn", "value": 3, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"火", "藤蔓"}): {
        "name": "枯木野火",
        "flavor": "干枯藤蔓遇火瞬间爆燃成烈焰囚笼。",
        "vfx_id": "fire/fire-tornado",
        "palette": ["#14532d", "#b91c1c", "#f97316", "#fde047"],
        "effects": [
            {"type": "burn", "value": 5, "turns": 2, "target": "enemy"},
            {"type": "poison", "value": 4, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"火", "磁极"}): {
        "name": "熔磁爆破",
        "flavor": "高热磁核积蓄一回合后炸碎阵线。",
        "vfx_id": "explosions/plasma-explosion",
        "palette": ["#450a0a", "#dc2626", "#38bdf8", "#ffffff"],
        "effects": [
            {"type": "delay_blast", "value": 15, "turns": 1, "target": "enemy"},
            {"type": "shield", "value": 6, "target": "self"},
        ],
    },
    frozenset({"火", "回响"}): {
        "name": "余震爆裂",
        "flavor": "两段连续火浪在耳膜间炸开。",
        "vfx_id": "explosions/big-explosion",
        "palette": ["#431407", "#dc2626", "#fb923c", "#fef08a"],
        "effects": [
            {"type": "multi_hit", "value": 7, "hits": 2, "target": "enemy"},
            {"type": "ap_gain", "value": 1, "target": "self"},
        ],
    },
    frozenset({"冰", "雷"}): {
        "name": "超导急冻",
        "flavor": "低温超导让雷电以零损耗贯穿目标。",
        "vfx_id": "lightning/lightning-strike",
        "palette": ["#0c4a6e", "#2563eb", "#38bdf8", "#fef08a"],
        "effects": [
            {"type": "damage", "value": 13, "target": "enemy"},
            {"type": "vulnerable", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"冰", "重力"}): {
        "name": "冰川倾轧",
        "flavor": "万钧冰山自半空坠落，砸碎一切意图。",
        "vfx_id": "ice/frost-nova",
        "palette": ["#0f172a", "#1d4ed8", "#7dd3fc", "#ffffff"],
        "effects": [
            {"type": "damage", "value": 11, "target": "enemy"},
            {"type": "stun", "value": 1, "turns": 1, "target": "enemy"},
        ],
    },
    frozenset({"冰", "静默"}): {
        "name": "极寒禁域",
        "flavor": "风雪骤停，敌人的攻势被冻在原地。",
        "vfx_id": "ice/frost-nova",
        "palette": ["#0f172a", "#0284c7", "#bae6fd", "#ffffff"],
        "effects": [
            {"type": "shield", "value": 10, "target": "self"},
            {"type": "weaken", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"冰", "生锈"}): {
        "name": "脆化冻裂",
        "flavor": "低温让锈蚀金属彻底失去韧性。",
        "vfx_id": "ice/ice-lance",
        "palette": ["#1c1917", "#0369a1", "#7dd3fc", "#fde68a"],
        "effects": [
            {"type": "damage", "value": 10, "target": "enemy"},
            {"type": "vulnerable", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"冰", "藤蔓"}): {
        "name": "霜棘缠绕",
        "flavor": "凝结冰刺的毒蔓勒紧目标要害。",
        "vfx_id": "ice/blizzard-vortex",
        "palette": ["#052e16", "#0284c7", "#86efac", "#ffffff"],
        "effects": [
            {"type": "poison", "value": 4, "turns": 3, "target": "enemy"},
            {"type": "weaken", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"冰", "磁极"}): {
        "name": "磁浮冰障",
        "flavor": "极寒磁力场将碎冰悬停为护身壁垒。",
        "vfx_id": "holy/divine-shield",
        "palette": ["#0f172a", "#0ea5e9", "#f43f5e", "#ffffff"],
        "effects": [
            {"type": "shield", "value": 14, "target": "self"},
            {"type": "cleanse", "value": 1, "target": "self"},
        ],
    },
    frozenset({"冰", "棱镜"}): {
        "name": "极光折射",
        "flavor": "冰晶棱镜散射出夺目极光斩。",
        "vfx_id": "arcane/arcane-beam",
        "palette": ["#0c4a6e", "#06b6d4", "#f472b6", "#ffffff"],
        "effects": [
            {"type": "damage", "value": 14, "target": "enemy"},
            {"type": "shield", "value": 6, "target": "self"},
        ],
    },
    frozenset({"冰", "余烬"}): {
        "name": "霜火余温",
        "flavor": "冰壳之下仍埋藏着定时爆裂的火星。",
        "vfx_id": "explosions/plasma-explosion",
        "palette": ["#0c4a6e", "#38bdf8", "#f97316", "#fef08a"],
        "effects": [
            {"type": "delay_blast", "value": 14, "turns": 1, "target": "enemy"},
            {"type": "weaken", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"冰", "回响"}): {
        "name": "冰棱重奏",
        "flavor": "碎冰落地的回声化作连绵冰锥。",
        "vfx_id": "ice/ice-lance",
        "palette": ["#0c4a6e", "#0284c7", "#7dd3fc", "#ffffff"],
        "effects": [
            {"type": "multi_hit", "value": 5, "hits": 3, "target": "enemy"},
            {"type": "shield", "value": 5, "target": "self"},
        ],
    },
    frozenset({"雷", "风"}): {
        "name": "疾风迅雷",
        "flavor": "风助雷势，电光火石间连劈数记。",
        "vfx_id": "lightning/chain-lightning",
        "palette": ["#064e3b", "#10b981", "#facc15", "#ffffff"],
        "effects": [
            {"type": "multi_hit", "value": 5, "hits": 3, "target": "enemy"},
            {"type": "ap_gain", "value": 1, "target": "self"},
        ],
    },
    frozenset({"雷", "重力"}): {
        "name": "天威雷牢",
        "flavor": "重力将狂暴电弧死死压向地面轰击。",
        "vfx_id": "lightning/lightning-strike",
        "palette": ["#2e1065", "#6d28d9", "#facc15", "#ffffff"],
        "effects": [
            {"type": "damage", "value": 17, "target": "enemy"},
        ],
    },
    frozenset({"雷", "时间"}): {
        "name": "瞬雷闪击",
        "flavor": "比时间更快的一道闪电，抢占先手节奏。",
        "vfx_id": "lightning/lightning-strike",
        "palette": ["#1e1b4b", "#4f46e5", "#fde047", "#ffffff"],
        "effects": [
            {"type": "damage", "value": 10, "target": "enemy"},
            {"type": "ap_gain", "value": 1, "target": "self"},
        ],
    },
    frozenset({"雷", "生锈"}): {
        "name": "电化学蚀",
        "flavor": "电流加速铁甲腐朽，毒素渗透裂隙。",
        "vfx_id": "nature/poison-cloud",
        "palette": ["#1c1917", "#b45309", "#facc15", "#a3e635"],
        "effects": [
            {"type": "poison", "value": 5, "turns": 3, "target": "enemy"},
            {"type": "vulnerable", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"雷", "镜像"}): {
        "name": "幻电千闪",
        "flavor": "电弧在镜阵中反射出无数道真假雷影。",
        "vfx_id": "lightning/chain-lightning",
        "palette": ["#1e293b", "#64748b", "#38bdf8", "#fef08a"],
        "effects": [
            {"type": "multi_hit", "value": 4, "hits": 4, "target": "enemy"},
        ],
    },
    frozenset({"雷", "虚空"}): {
        "name": "冥雷汲魂",
        "flavor": "暗紫落雷撕裂目标并回流精纯能量。",
        "vfx_id": "shadow/black-hole",
        "palette": ["#09090b", "#4c1d95", "#facc15", "#ffffff"],
        "effects": [
            {"type": "vampiric", "value": 11, "target": "enemy"},
        ],
    },
    frozenset({"雷", "棱镜"}): {
        "name": "雷光散射",
        "flavor": "高压光束与电弧合流直击核心。",
        "vfx_id": "arcane/arcane-beam",
        "palette": ["#311042", "#ec4899", "#facc15", "#ffffff"],
        "effects": [
            {"type": "damage", "value": 15, "target": "enemy"},
            {"type": "vulnerable", "value": 1, "turns": 1, "target": "enemy"},
        ],
    },
    frozenset({"风", "重力"}): {
        "name": "气压骤降",
        "flavor": "剧烈压差碾压敌人躯体，打乱其重心。",
        "vfx_id": "explosions/plasma-explosion",
        "palette": ["#064e3b", "#6d28d9", "#34d399", "#ffffff"],
        "effects": [
            {"type": "damage", "value": 12, "target": "enemy"},
            {"type": "weaken", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"风", "时间"}): {
        "name": "溯风疾步",
        "flavor": "顺风加速自身时间流速，额外盈余行动点。",
        "vfx_id": "arcane/time-stop",
        "palette": ["#064e3b", "#10b981", "#fbbf24", "#ffffff"],
        "effects": [
            {"type": "ap_gain", "value": 2, "target": "self"},
            {"type": "shield", "value": 7, "target": "self"},
        ],
    },
    frozenset({"风", "折射"}): {
        "name": "乱流风刃",
        "flavor": "看不见的折射气流切割敌人周身。",
        "vfx_id": "arcane/star-fall",
        "palette": ["#064e3b", "#0ea5e9", "#6ee7b7", "#ffffff"],
        "effects": [
            {"type": "multi_hit", "value": 5, "hits": 3, "target": "enemy"},
        ],
    },
    frozenset({"风", "静默"}): {
        "name": "真空死域",
        "flavor": "抽空声音与空气的绝对静场。",
        "vfx_id": "holy/divine-shield",
        "palette": ["#0f172a", "#334155", "#34d399", "#ffffff"],
        "effects": [
            {"type": "cleanse", "value": 1, "target": "self"},
            {"type": "shield", "value": 12, "target": "self"},
        ],
    },
    frozenset({"风", "藤蔓"}): {
        "name": "翠岚生息",
        "flavor": "生机清风拂过藤蔓，毒侵敌躯同时滋养己身。",
        "vfx_id": "nature/poison-cloud",
        "palette": ["#052e16", "#16a34a", "#4ade80", "#fef08a"],
        "effects": [
            {"type": "heal", "value": 9, "target": "self"},
            {"type": "poison", "value": 4, "turns": 3, "target": "enemy"},
        ],
    },
    frozenset({"风", "虚空"}): {
        "name": "噬风回魂",
        "flavor": "虚空裂隙抽离风压，反哺炼金师受损血脉。",
        "vfx_id": "shadow/black-hole",
        "palette": ["#0f0a1f", "#5b21b6", "#34d399", "#f0fdf4"],
        "effects": [
            {"type": "heal", "value": 8, "target": "self"},
            {"type": "damage", "value": 10, "target": "enemy"},
        ],
    },
    frozenset({"甘露", "火"}): {
        "name": "赤泉愈伤",
        "flavor": "炽热灵泉蒸腾而起，炙伤敌手同时修补伤口。",
        "vfx_id": "fire/flame-pillar",
        "palette": ["#14532d", "#ea580c", "#34d399", "#fef08a"],
        "effects": [
            {"type": "heal", "value": 10, "target": "self"},
            {"type": "burn", "value": 4, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"甘露", "冰"}): {
        "name": "霜露凝愈",
        "flavor": "冰晶封护体表，清冽甘露由内迅速回复生命。",
        "vfx_id": "holy/divine-shield",
        "palette": ["#0c4a6e", "#0ea5e9", "#34d399", "#f0fdf4"],
        "effects": [
            {"type": "heal", "value": 10, "target": "self"},
            {"type": "shield", "value": 8, "target": "self"},
        ],
    },
    frozenset({"甘露", "雷"}): {
        "name": "电脉复苏",
        "flavor": "微电流激活细胞活力，回复生命并返还行动点。",
        "vfx_id": "holy/divine-shield",
        "palette": ["#064e3b", "#10b981", "#facc15", "#ffffff"],
        "effects": [
            {"type": "heal", "value": 9, "target": "self"},
            {"type": "ap_gain", "value": 1, "target": "self"},
        ],
    },
    frozenset({"甘露", "风"}): {
        "name": "春风化雨",
        "flavor": "甘霖随和风洒遍全身，大幅疗伤并涤除异常。",
        "vfx_id": "holy/divine-shield",
        "palette": ["#064e3b", "#10b981", "#6ee7b7", "#ffffff"],
        "effects": [
            {"type": "heal", "value": 14, "target": "self"},
            {"type": "cleanse", "value": 1, "target": "self"},
        ],
    },
    frozenset({"甘露", "时间"}): {
        "name": "岁月回春",
        "flavor": "回拨肌体伤痕至完好瞬间，顺势埋下时序暗雷。",
        "vfx_id": "arcane/time-stop",
        "palette": ["#064e3b", "#10b981", "#fbbf24", "#ffffff"],
        "effects": [
            {"type": "heal", "value": 11, "target": "self"},
            {"type": "delay_blast", "value": 10, "turns": 1, "target": "enemy"},
        ],
    },
    frozenset({"甘露", "旋核"}): {
        "name": "生息灵核",
        "flavor": "碧绿高速旋核在掌心绽放，震击敌方并回涌生机。",
        "vfx_id": "arcane/arcane-orb",
        "palette": ["#064e3b", "#10b981", "#6ee7b7", "#ffffff"],
        "effects": [
            {"type": "heal", "value": 9, "target": "self"},
            {"type": "damage", "value": 10, "target": "enemy"},
        ],
    },
    frozenset({"甘露", "藤蔓"}): {
        "name": "森罗甘霖",
        "flavor": "古树生机倾泻而出，丰沛回血兼以荆毒缠敌。",
        "vfx_id": "holy/divine-shield",
        "palette": ["#052e16", "#16a34a", "#4ade80", "#f0fdf4"],
        "effects": [
            {"type": "heal", "value": 13, "target": "self"},
            {"type": "poison", "value": 4, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"甘露", "虚空"}): {
        "name": "渊泉逆命",
        "flavor": "从虚空彼岸汲取生命泉水，回血与吸血双管齐下。",
        "vfx_id": "shadow/black-hole",
        "palette": ["#1e1b4b", "#7c3aed", "#34d399", "#f0fdf4"],
        "effects": [
            {"type": "heal", "value": 10, "target": "self"},
            {"type": "vampiric", "value": 8, "target": "enemy"},
        ],
    },
    frozenset({"甘露", "圣光"}): {
        "name": "圣泉奇迹",
        "flavor": "纯净圣光与生命甘露交融，瞬间重塑满溢状态。",
        "vfx_id": "holy/divine-shield",
        "palette": ["#064e3b", "#10b981", "#fde047", "#ffffff"],
        "effects": [
            {"type": "heal", "value": 18, "target": "self"},
            {"type": "shield", "value": 8, "target": "self"},
            {"type": "cleanse", "value": 1, "target": "self"},
        ],
    },
    frozenset({"圣光", "火"}): {
        "name": "炽阳圣愈",
        "flavor": "烈阳神光灼烧暗影，温暖辉芒同步治愈伤势。",
        "vfx_id": "fire/flame-pillar",
        "palette": ["#713f12", "#f59e0b", "#fde047", "#ffffff"],
        "effects": [
            {"type": "heal", "value": 10, "target": "self"},
            {"type": "damage", "value": 12, "target": "enemy"},
        ],
    },
    frozenset({"圣光", "冰"}): {
        "name": "圣霜护心",
        "flavor": "圣洁寒辉化作坚盾，护体同时抚平体内创伤。",
        "vfx_id": "holy/divine-shield",
        "palette": ["#0c4a6e", "#38bdf8", "#fde047", "#ffffff"],
        "effects": [
            {"type": "shield", "value": 12, "target": "self"},
            {"type": "heal", "value": 10, "target": "self"},
        ],
    },
    frozenset({"圣光", "雷"}): {
        "name": "天罚圣裁",
        "flavor": "耀眼圣雷震慑强敌，辉光倾洒恢复自身气血。",
        "vfx_id": "lightning/lightning-strike",
        "palette": ["#422006", "#eab308", "#fef08a", "#ffffff"],
        "effects": [
            {"type": "heal", "value": 10, "target": "self"},
            {"type": "stun", "value": 1, "target": "enemy"},
        ],
    },
    frozenset({"圣光", "旋核"}): {
        "name": "曜核圣域",
        "flavor": "金色光轮高速旋绽，净化伤痛并构筑光壁。",
        "vfx_id": "arcane/arcane-orb",
        "palette": ["#713f12", "#eab308", "#fef08a", "#ffffff"],
        "effects": [
            {"type": "heal", "value": 11, "target": "self"},
            {"type": "shield", "value": 9, "target": "self"},
        ],
    },
    frozenset({"风", "余烬"}): {
        "name": "星火燎原",
        "flavor": "微风吹拂下，零星火星化作连绵火势。",
        "vfx_id": "fire/fire-tornado",
        "palette": ["#431407", "#ea580c", "#fbbf24", "#ffffff"],
        "effects": [
            {"type": "burn", "value": 6, "turns": 3, "target": "enemy"},
        ],
    },
    frozenset({"重力", "折射"}): {
        "name": "引力透镜",
        "flavor": "扭曲空间聚焦星光轰击一点。",
        "vfx_id": "arcane/arcane-beam",
        "palette": ["#2e1065", "#7c3aed", "#22d3ee", "#ffffff"],
        "effects": [
            {"type": "damage", "value": 15, "target": "enemy"},
            {"type": "vulnerable", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"重力", "静默"}): {
        "name": "深空镇压",
        "flavor": "沉重静谧的立场直接按住敌方意图。",
        "vfx_id": "arcane/time-stop",
        "palette": ["#09090b", "#4c1d95", "#94a3b8", "#ffffff"],
        "effects": [
            {"type": "stun", "value": 1, "turns": 1, "target": "enemy"},
            {"type": "shield", "value": 8, "target": "self"},
        ],
    },
    frozenset({"时间", "折射"}): {
        "name": "光阴折影",
        "flavor": "将一秒拆解为三段独立出手的幻影。",
        "vfx_id": "arcane/star-fall",
        "palette": ["#1e1b4b", "#0ea5e9", "#fbbf24", "#ffffff"],
        "effects": [
            {"type": "multi_hit", "value": 5, "hits": 3, "target": "enemy"},
            {"type": "ap_gain", "value": 1, "target": "self"},
        ],
    },
    frozenset({"时间", "静默"}): {
        "name": "永恒停滞",
        "flavor": "彻底凝固敌人的动作与噪音。",
        "vfx_id": "arcane/time-stop",
        "palette": ["#0f172a", "#475569", "#fbbf24", "#ffffff"],
        "effects": [
            {"type": "stun", "value": 1, "turns": 1, "target": "enemy"},
            {"type": "weaken", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    # 「旋核」高速旋转能量球 + 属性动态染色系列（原创合规）
    frozenset({"旋核", "风"}): {
        "name": "苍白涡球",
        "flavor": "高速自旋的纯白气流球体，命中后连环切割。",
        "vfx_id": "arcane/arcane-orb",
        "palette": ["#475569", "#94a3b8", "#e2e8f0", "#ffffff"],
        "effects": [
            {"type": "multi_hit", "value": 5, "hits": 3, "target": "enemy"},
        ],
    },
    frozenset({"旋核", "火"}): {
        "name": "赤炎爆核",
        "flavor": "注入炽焰染成赤红的高速旋球，撞击瞬间爆燃。",
        "vfx_id": "arcane/arcane-orb",
        "palette": ["#450a0a", "#dc2626", "#f97316", "#fef08a"],
        "effects": [
            {"type": "damage", "value": 14, "target": "enemy"},
            {"type": "burn", "value": 4, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"旋核", "冰"}): {
        "name": "极霜冻核",
        "flavor": "极寒注入旋球凝出霜蓝光环，冰爆削弱攻势。",
        "vfx_id": "arcane/arcane-orb",
        "palette": ["#0c4a6e", "#0284c7", "#7dd3fc", "#ffffff"],
        "effects": [
            {"type": "damage", "value": 11, "target": "enemy"},
            {"type": "weaken", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"旋核", "雷"}): {
        "name": "紫霄雷球",
        "flavor": "高压电弧缠绕自旋球核，轰击并暴露破绽。",
        "vfx_id": "arcane/arcane-orb",
        "palette": ["#1e1b4b", "#6366f1", "#facc15", "#ffffff"],
        "effects": [
            {"type": "multi_hit", "value": 5, "hits": 3, "target": "enemy"},
            {"type": "vulnerable", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"旋核", "虚空"}): {
        "name": "坍缩冥核",
        "flavor": "暗紫幽光吞噬球心，命中后反哺自身生机。",
        "vfx_id": "arcane/arcane-orb",
        "palette": ["#09090b", "#581c87", "#a855f7", "#f5d0fe"],
        "effects": [
            {"type": "vampiric", "value": 11, "target": "enemy"},
            {"type": "vulnerable", "value": 1, "turns": 1, "target": "enemy"},
        ],
    },
    frozenset({"旋核", "生锈"}): {
        "name": "蚀毒瘴核",
        "flavor": "锈蚀毒雾渗入高速球体，炸开剧毒腐蚀云。",
        "vfx_id": "arcane/arcane-orb",
        "palette": ["#052e16", "#15803d", "#a3e635", "#fef08a"],
        "effects": [
            {"type": "poison", "value": 6, "turns": 3, "target": "enemy"},
            {"type": "damage", "value": 7, "target": "enemy"},
        ],
    },
    frozenset({"旋核", "藤蔓"}): {
        "name": "荆棘绿核",
        "flavor": "翠绿毒刺随旋球高速抛射，攻防一体。",
        "vfx_id": "arcane/arcane-orb",
        "palette": ["#052e16", "#16a34a", "#4ade80", "#ffffff"],
        "effects": [
            {"type": "poison", "value": 5, "turns": 2, "target": "enemy"},
            {"type": "shield", "value": 8, "target": "self"},
        ],
    },
    frozenset({"旋核", "时间"}): {
        "name": "滞时白核",
        "flavor": "凝聚时间裂隙的白金旋球，锁停并定时引爆。",
        "vfx_id": "arcane/arcane-orb",
        "palette": ["#1e293b", "#64748b", "#fbbf24", "#ffffff"],
        "effects": [
            {"type": "delay_blast", "value": 15, "turns": 1, "target": "enemy"},
            {"type": "stun", "value": 1, "turns": 1, "target": "enemy"},
        ],
    },
    frozenset({"旋核", "重力"}): {
        "name": "超压陨核",
        "flavor": "极高密度压缩重力旋球，一击轰碎重甲。",
        "vfx_id": "arcane/arcane-orb",
        "palette": ["#2e1065", "#7e22ce", "#c084fc", "#ffffff"],
        "effects": [
            {"type": "damage", "value": 19, "target": "enemy"},
        ],
    },
    frozenset({"旋核", "镜像"}): {
        "name": "双生光核",
        "flavor": "折射银光的旋球护体并同步轰击对手。",
        "vfx_id": "arcane/arcane-orb",
        "palette": ["#1e293b", "#94a3b8", "#38bdf8", "#ffffff"],
        "effects": [
            {"type": "shield", "value": 10, "target": "self"},
            {"type": "damage", "value": 9, "target": "enemy"},
        ],
    },
    # --- 刀剑绝技主题精调配方（12 组） ---
    frozenset({"风", "折射"}): {
        "name": "裂空飞剑阵",
        "flavor": "御风折射化出数道光剑，瞬息齐射贯穿敌阵。",
        "vfx_id": "arcane/arcane-beam",
        "palette": ["#042f2e", "#0d9488", "#2dd4bf", "#ffffff"],
        "effects": [
            {"type": "multi_hit", "value": 4, "hits": 3, "target": "enemy"},
        ],
    },
    frozenset({"风", "棱镜"}): {
        "name": "万刃流光斩",
        "flavor": "疾风携七彩棱刃切裂护甲，留下破防裂痕。",
        "vfx_id": "arcane/star-fall",
        "palette": ["#1e1b4b", "#ec4899", "#34d399", "#ffffff"],
        "effects": [
            {"type": "multi_hit", "value": 5, "hits": 3, "target": "enemy"},
            {"type": "vulnerable", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"雷", "棱镜"}): {
        "name": "紫霄雷剑雨",
        "flavor": "高压电弧经棱镜分束成漫天雷剑轰落。",
        "vfx_id": "lightning/chain-lightning",
        "palette": ["#1e1b4b", "#7c3aed", "#facc15", "#ffffff"],
        "effects": [
            {"type": "multi_hit", "value": 5, "hits": 3, "target": "enemy"},
            {"type": "weaken", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"冰", "棱镜"}): {
        "name": "霜晶剑阵",
        "flavor": "棱面凝结极寒冰剑齐发，碎裂护甲并迟滞攻势。",
        "vfx_id": "ice/ice-lance",
        "palette": ["#082f49", "#0284c7", "#67e8f9", "#ffffff"],
        "effects": [
            {"type": "multi_hit", "value": 4, "hits": 3, "target": "enemy"},
            {"type": "shield", "value": 7, "target": "self"},
        ],
    },
    frozenset({"圣光", "风"}): {
        "name": "圣辉居合斩",
        "flavor": "乘风拔刀一瞬闪斩，圣芒随收刀迸发。",
        "vfx_id": "arcane/arcane-beam",
        "palette": ["#422006", "#d97706", "#fde047", "#ffffff"],
        "effects": [
            {"type": "damage", "value": 10, "target": "enemy"},
            {"type": "cleanse", "value": 1, "target": "self"},
        ],
    },
    frozenset({"圣光", "折射"}): {
        "name": "裁决光剑",
        "flavor": "圣光折射凝聚天罚光剑，重创残血敌手。",
        "vfx_id": "arcane/arcane-beam",
        "palette": ["#422006", "#f59e0b", "#fef08a", "#ffffff"],
        "effects": [
            {"type": "execute", "value": 14, "target": "enemy"},
            {"type": "vulnerable", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"回响", "折射"}): {
        "name": "幻影万剑",
        "flavor": "每道剑影都在回响中分裂成双，连绵不绝。",
        "vfx_id": "arcane/star-fall",
        "palette": ["#0f172a", "#0ea5e9", "#60a5fa", "#ffffff"],
        "effects": [
            {"type": "multi_hit", "value": 4, "hits": 4, "target": "enemy"},
        ],
    },
    frozenset({"回响", "棱镜"}): {
        "name": "折光千刃",
        "flavor": "多重回响驱动棱镜万刃齐鸣，连击后回充行动力。",
        "vfx_id": "arcane/star-fall",
        "palette": ["#1e1b4b", "#db2777", "#60a5fa", "#ffffff"],
        "effects": [
            {"type": "multi_hit", "value": 4, "hits": 3, "target": "enemy"},
            {"type": "ap_gain", "value": 1, "target": "self"},
        ],
    },
    frozenset({"磁极", "风"}): {
        "name": "旋风磁剑轮",
        "flavor": "磁场牵引高速飞剑环绕周身，形成斩切护盾。",
        "vfx_id": "holy/divine-shield",
        "palette": ["#0f172a", "#0284c7", "#34d399", "#ffffff"],
        "effects": [
            {"type": "shield", "value": 10, "target": "self"},
            {"type": "reflect", "value": 65, "turns": 1, "target": "self"},
        ],
    },
    frozenset({"磁极", "镜像"}): {
        "name": "磁镜剑屏障",
        "flavor": "磁极剑轮与镜面协同，将敌方重击全数弹回。",
        "vfx_id": "holy/divine-shield",
        "palette": ["#1e293b", "#ef4444", "#e2e8f0", "#ffffff"],
        "effects": [
            {"type": "shield", "value": 11, "target": "self"},
            {"type": "reflect", "value": 85, "turns": 1, "target": "self"},
        ],
    },
    frozenset({"圣光", "重力"}): {
        "name": "天降圣裁剑",
        "flavor": "百倍重力牵引圣光巨剑自天穹贯落，碾碎一切。",
        "vfx_id": "explosions/big-explosion",
        "palette": ["#422006", "#a855f7", "#fde047", "#ffffff"],
        "effects": [
            {"type": "damage", "value": 17, "target": "enemy"},
            {"type": "shield", "value": 10, "target": "self"},
        ],
    },
    frozenset({"火", "回响"}): {
        "name": "炽焰双绝斩",
        "flavor": "刀风回响引燃二次爆炎，双段连斩灼伤对手。",
        "vfx_id": "fire/fire-tornado",
        "palette": ["#450a0a", "#dc2626", "#fb923c", "#fef08a"],
        "effects": [
            {"type": "multi_hit", "value": 6, "hits": 2, "target": "enemy"},
            {"type": "burn", "value": 4, "turns": 2, "target": "enemy"},
        ],
    },
    # --- 异变 / 破局异常与续航精调配方（14 组） ---
    frozenset({"生锈", "风"}): {
        "name": "蚀风锈刃",
        "flavor": "锈粉随疾风化作毒刃，轻巧叠毒并削弱攻势。",
        "vfx_id": "nature/poison-cloud",
        "palette": ["#1c1917", "#78350f", "#84cc16", "#fef08a"],
        "effects": [
            {"type": "poison", "value": 4, "turns": 3, "target": "enemy"},
            {"type": "weaken", "value": 1, "turns": 1, "target": "enemy"},
        ],
    },
    frozenset({"生锈", "时间"}): {
        "name": "岁蚀腐朽斩",
        "flavor": "将数年氧化浓缩于一刀，瞬间引爆深层剧毒。",
        "vfx_id": "nature/poison-cloud",
        "palette": ["#1c1917", "#92400e", "#a3e635", "#fde047"],
        "effects": [
            {"type": "poison", "value": 6, "turns": 3, "target": "enemy"},
            {"type": "vulnerable", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"生锈", "重力"}): {
        "name": "重铁崩蚀",
        "flavor": "千钧锈铁重劈压垮敌手防线并持续渗毒。",
        "vfx_id": "nature/poison-cloud",
        "palette": ["#1c1917", "#6b21a8", "#d97706", "#a3e635"],
        "effects": [
            {"type": "poison", "value": 7, "turns": 3, "target": "enemy"},
            {"type": "weaken", "value": 1, "turns": 3, "target": "enemy"},
        ],
    },
    frozenset({"生锈", "折射"}): {
        "name": "毒针折射雨",
        "flavor": "细碎锈蚀毒针经光路折射扩散，连段附毒。",
        "vfx_id": "nature/poison-cloud",
        "palette": ["#052e16", "#0e7490", "#a3e635", "#ffffff"],
        "effects": [
            {"type": "multi_hit", "value": 3, "hits": 3, "target": "enemy"},
            {"type": "poison", "value": 5, "turns": 3, "target": "enemy"},
        ],
    },
    frozenset({"生锈", "虚空"}): {
        "name": "噬魂锈渊斩",
        "flavor": "暗渊侵蚀生机化为己用，伤口不断腐烂。",
        "vfx_id": "shadow/black-hole",
        "palette": ["#09090b", "#581c87", "#84cc16", "#f5d0fe"],
        "effects": [
            {"type": "vampiric", "value": 9, "target": "enemy"},
            {"type": "poison", "value": 6, "turns": 3, "target": "enemy"},
        ],
    },
    frozenset({"生锈", "镜像"}): {
        "name": "锈镜反蚀",
        "flavor": "生锈镜面反射敌方重击并反灌剧毒。",
        "vfx_id": "nature/poison-cloud",
        "palette": ["#1c1917", "#64748b", "#84cc16", "#f8fafc"],
        "effects": [
            {"type": "reflect", "value": 70, "turns": 1, "target": "self"},
            {"type": "poison", "value": 5, "turns": 3, "target": "enemy"},
        ],
    },
    frozenset({"生锈", "甘露"}): {
        "name": "腐生剧毒露",
        "flavor": "以毒攻毒，在腐蚀对手的同时汲取生命回复。",
        "vfx_id": "nature/poison-cloud",
        "palette": ["#052e16", "#047857", "#a3e635", "#ecfdf5"],
        "effects": [
            {"type": "poison", "value": 6, "turns": 3, "target": "enemy"},
            {"type": "heal", "value": 8, "target": "self"},
        ],
    },
    frozenset({"生锈", "磁极"}): {
        "name": "磁暴铁锈阵",
        "flavor": "磁力撕裂生锈铁屑漫天飞舞，护身兼削弱。",
        "vfx_id": "nature/poison-cloud",
        "palette": ["#1c1917", "#b91c1c", "#d97706", "#a3e635"],
        "effects": [
            {"type": "poison", "value": 5, "turns": 3, "target": "enemy"},
            {"type": "shield", "value": 9, "target": "self"},
            {"type": "weaken", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"生锈", "棱镜"}): {
        "name": "蚀光碎刃",
        "flavor": "棱镜聚焦的蚀毒刀光瞬间瓦解目标防御。",
        "vfx_id": "nature/poison-cloud",
        "palette": ["#1c1917", "#be185d", "#a3e635", "#ffffff"],
        "effects": [
            {"type": "poison", "value": 6, "turns": 3, "target": "enemy"},
            {"type": "vulnerable", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"生锈", "回响"}): {
        "name": "蚀骨连斩",
        "flavor": "残响让蚀毒持续翻倍渗透，绝不留喘息之机。",
        "vfx_id": "nature/poison-cloud",
        "palette": ["#1c1917", "#1d4ed8", "#84cc16", "#fef08a"],
        "effects": [
            {"type": "poison", "value": 7, "turns": 3, "target": "enemy"},
            {"type": "ap_gain", "value": 1, "target": "self"},
        ],
    },
    frozenset({"生锈", "圣光"}): {
        "name": "净蚀破甲刃",
        "flavor": "净化自身异常后，以蚀毒重刃破开敌甲。",
        "vfx_id": "nature/poison-cloud",
        "palette": ["#422006", "#a16207", "#a3e635", "#ffffff"],
        "effects": [
            {"type": "poison", "value": 5, "turns": 3, "target": "enemy"},
            {"type": "cleanse", "value": 1, "target": "self"},
            {"type": "shield", "value": 7, "target": "self"},
        ],
    },
    frozenset({"藤蔓", "风"}): {
        "name": "飞叶回春",
        "flavor": "青锋木叶随风旋切，叠毒同时回复生机。",
        "vfx_id": "nature/poison-cloud",
        "palette": ["#052e16", "#16a34a", "#6ee7b7", "#ffffff"],
        "effects": [
            {"type": "poison", "value": 4, "turns": 3, "target": "enemy"},
            {"type": "heal", "value": 6, "target": "self"},
        ],
    },
    frozenset({"藤蔓", "时间"}): {
        "name": "枯荣毒藤",
        "flavor": "加速藤蔓生长枯萎循环，吸取对手生机。",
        "vfx_id": "nature/poison-cloud",
        "palette": ["#052e16", "#ca8a04", "#4ade80", "#fef08a"],
        "effects": [
            {"type": "poison", "value": 5, "turns": 3, "target": "enemy"},
            {"type": "vampiric", "value": 8, "target": "enemy"},
        ],
    },
    frozenset({"甘露", "余烬"}): {
        "name": "浴火回春",
        "flavor": "余烬温养甘露生机，回复生命并留下余火。",
        "vfx_id": "holy/divine-shield",
        "palette": ["#064e3b", "#ea580c", "#34d399", "#fef08a"],
        "effects": [
            {"type": "heal", "value": 10, "target": "self"},
            {"type": "burn", "value": 4, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"旋核", "折射"}): {
        "name": "光核折射剑",
        "flavor": "旋核折射化作连环光弹，破甲同时回复战意。",
        "vfx_id": "arcane/arcane-orb",
        "palette": ["#082f49", "#0ea5e9", "#67e8f9", "#ffffff"],
        "effects": [
            {"type": "multi_hit", "value": 5, "hits": 3, "target": "enemy"},
            {"type": "vulnerable", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"旋核", "磁极"}): {
        "name": "磁核剑盾阵",
        "flavor": "磁极牵引旋核环绕周身，凝聚坚盾并震慑来敌。",
        "vfx_id": "holy/divine-shield",
        "palette": ["#1e293b", "#dc2626", "#38bdf8", "#ffffff"],
        "effects": [
            {"type": "shield", "value": 11, "target": "self"},
            {"type": "weaken", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"雷", "余烬"}): {
        "name": "雷烬居合斩",
        "flavor": "雷弧引燃残烬瞬间拔刀，烈焰与电光交织。",
        "vfx_id": "lightning/chain-lightning",
        "palette": ["#450a0a", "#ea580c", "#facc15", "#ffffff"],
        "effects": [
            {"type": "damage", "value": 12, "target": "enemy"},
            {"type": "burn", "value": 5, "turns": 2, "target": "enemy"},
        ],
    },
    frozenset({"风", "镜像"}): {
        "name": "镜风剑轮",
        "flavor": "疾风携镜刃环绕护身，反弹强敌攻势。",
        "vfx_id": "holy/divine-shield",
        "palette": ["#0f172a", "#10b981", "#e2e8f0", "#ffffff"],
        "effects": [
            {"type": "shield", "value": 9, "target": "self"},
            {"type": "reflect", "value": 65, "turns": 1, "target": "self"},
        ],
    },
    frozenset({"时间", "镜像"}): {
        "name": "时镜逆反",
        "flavor": "倒映并延迟敌方动作，顺势凝聚护盾。",
        "vfx_id": "arcane/time-stop",
        "palette": ["#1e1b4b", "#64748b", "#fbbf24", "#ffffff"],
        "effects": [
            {"type": "copy_intent", "value": 10, "target": "enemy"},
            {"type": "shield", "value": 8, "target": "self"},
        ],
    },
    frozenset({"雷", "藤蔓"}): {
        "name": "雷藤毒鞭",
        "flavor": "导电藤蔓缠绕敌身，感电同时渗入剧毒。",
        "vfx_id": "nature/poison-cloud",
        "palette": ["#052e16", "#ca8a04", "#4ade80", "#fef08a"],
        "effects": [
            {"type": "poison", "value": 5, "turns": 3, "target": "enemy"},
            {"type": "vulnerable", "value": 1, "turns": 2, "target": "enemy"},
        ],
    },
}

TOKEN_PREFIXES: dict[str, tuple[str, ...]] = {
    "旋核": ("旋", "涡", "核", "球", "岚"),
    "火": ("炽", "焚", "焰", "熔", "焦"),
    "冰": ("霜", "凛", "零", "晶", "寒"),
    "雷": ("霆", "霄", "弧", "闪", "掣"),
    "风": ("岚", "飓", "朔", "骤", "苍"),
    "重力": ("陨", "坠", "塌", "渊", "重"),
    "时间": ("瞬", "溯", "滞", "刻", "逆"),
    "折射": ("折", "裂", "漫", "辉", "棱"),
    "静默": ("寂", "冥", "禁", "断", "哑"),
    "生锈": ("蚀", "朽", "黯", "铁", "斑"),
    "镜像": ("镜", "幻", "倒", "虚", "双"),
    "虚空": ("渊", "无", "吞", "冥", "裂"),
    "藤蔓": ("荆", "蔓", "森", "缠", "毒"),
    "磁极": ("磁", "极", "引", "斥", "脉"),
    "棱镜": ("虹", "璀", "光", "析", "棱"),
    "余烬": ("烬", "残", "灰", "灼", "星"),
    "回响": ("回", "叠", "谐", "震", "律"),
    "甘露": ("露", "泉", "泽", "润", "清"),
    "圣光": ("圣", "耀", "辉", "曦", "明"),
}

EFFECT_SUFFIXES: dict[str, tuple[str, ...]] = {
    "damage": ("裂斩", "重击", "破灭", "穿刺", "轰雷"),
    "multi_hit": ("连弹", "齐射", "风暴", "弹幕", "乱舞"),
    "shield": ("壁垒", "结界", "圣障", "护幕", "偏折"),
    "heal": ("甘霖", "回春", "生息", "愈光", "灵泉"),
    "burn": ("炼狱", "火海", "焦土", "焚炎", "赤潮"),
    "poison": ("瘴雾", "腐潮", "蚀骨", "毒雨", "瘟云"),
    "delay_blast": ("引信", "倒计", "余震", "定爆", "暗雷"),
    "stun": ("定身", "锁刻", "断律", "震停", "禁锢"),
    "vampiric": ("虹吸", "吞噬", "汲魂", "寄生", "噬血"),
    "vulnerable": ("碎甲", "破绽", "裂隙", "标靶", "贯防"),
    "weaken": ("压制", "凋零", "失能", "滞缓", "衰颓"),
    "cleanse": ("涤荡", "澄明", "净域", "归零", "洗礼"),
    "ap_gain": ("超频", "涌流", "回溯", "充能", "盈能"),
    "reflect": ("反制", "镜反", "逆障", "破招", "折返"),
    "copy_intent": ("洞悉", "破势", "拟斩", "窥破", "逆袭"),
    "execute": ("绝斩", "裁决", "终结", "断魂", "陨杀"),
}

EFFECT_FLAVORS: dict[str, str] = {
    "damage": "凝炼规则之力直击要害，毫不留情。",
    "multi_hit": "多段连击层层叠加，撕裂敌方防线。",
    "shield": "构筑坚实炼金壁垒，抵御来袭冲击。",
    "heal": "汲取纯净生命本源，立刻恢复自身气血。",
    "burn": "灼热余焰附着躯壳，每回合持续焚烧。",
    "poison": "腐蚀性规则毒素渗透甲胄，步步蚕食。",
    "delay_blast": "埋下隐蔽定时法则，下回合起倒数引爆。",
    "stun": "强行中断目标时间线，令其本回合哑火。",
    "vampiric": "掠夺敌方生命精粹，直接转化为自身血量。",
    "vulnerable": "在敌方护甲撕开裂隙，放大后续伤害。",
    "weaken": "削弱敌方攻击输出，稳住战局节奏。",
    "cleanse": "净除一切负面异常，重置自身状态。",
    "ap_gain": "突破行动点上限，瞬间打出一波连招。",
    "reflect": "洞穿敌方攻势，将下次来袭伤害原路反噬。",
    "copy_intent": "看破敌方意图，借其攻势威力叠加反击。",
    "execute": "目标生命越低斩击越致命，一击定胜负。",
}


def _generate_dynamic_name_and_flavor(
    a: str,
    b: str,
    effects: list[AtomicEffect],
) -> tuple[str, str]:
    pair = sorted([a, b])
    seed_int = int(hashlib.md5(f"{pair[0]}|{pair[1]}".encode("utf-8")).hexdigest(), 16)
    main_type = effects[0].type if effects else "damage"
    suffix_pool = EFFECT_SUFFIXES.get(main_type, EFFECT_SUFFIXES["damage"])
    suffix = suffix_pool[seed_int % len(suffix_pool)]

    if a in TOKEN_PREFIXES and b in TOKEN_PREFIXES:
        p1_pool = TOKEN_PREFIXES[a]
        p2_pool = TOKEN_PREFIXES[b]
        p1 = p1_pool[(seed_int >> 3) % len(p1_pool)]
        p2 = p2_pool[(seed_int >> 6) % len(p2_pool)]
        name = f"{p1}{p2}{suffix}"
    else:
        # 至少包含一个自由输入中文词时，提炼核心意象字 + 招式后缀
        custom_word = b if a in TOKEN_PREFIXES else a
        base_word = a if a in TOKEN_PREFIXES else b
        if len(custom_word) >= 2:
            head = custom_word[-2:] if len(custom_word) >= 3 else custom_word[:2]
            name = f"{head}{suffix}"[:6]
        else:
            p1 = TOKEN_PREFIXES.get(base_word, (base_word[0],))[0]
            name = f"{p1}{custom_word}{suffix}"[:6]

    flavor = EFFECT_FLAVORS.get(main_type, "炼金炉重构出的未知组合技。")
    return name, flavor

# 语义关键词映射：用于任意自由中文词或未命中预设表的词条
SEMANTIC_BUCKETS: list[tuple[tuple[str, ...], AtomicEffect, str, list[str]]] = [
    (
        ("露", "圣", "愈", "疗", "奶", "药", "春", "生", "泉", "复", "活", "心"),
        AtomicEffect(type="heal", value=11, target="self"),
        "holy/divine-shield",
        ["#064e3b", "#10b981", "#6ee7b7", "#ffffff"],
    ),
    (
        ("火", "炎", "燃", "焰", "烤", "辣", "锅", "阳", "日", "熔", "爆"),
        AtomicEffect(type="burn", value=5, turns=2, target="enemy"),
        "fire/fireball",
        ["#450a0a", "#dc2626", "#f97316", "#fef08a"],
    ),
    (
        ("冰", "雪", "霜", "冻", "寒", "冷", "冬"),
        AtomicEffect(type="weaken", value=1, turns=2, target="enemy"),
        "ice/frost-nova",
        ["#0c4a6e", "#0284c7", "#38bdf8", "#f0f9ff"],
    ),
    (
        ("雷", "电", "闪", "磁", "激", "网"),
        AtomicEffect(type="multi_hit", value=4, hits=3, target="enemy"),
        "lightning/chain-lightning",
        ["#1e1b4b", "#4f46e5", "#facc15", "#ffffff"],
    ),
    (
        ("时", "钟", "秒", "夜", "熬", "延", "慢"),
        AtomicEffect(type="delay_blast", value=12, turns=1, target="enemy"),
        "arcane/time-stop",
        ["#1e1b4b", "#3b82f6", "#fbbf24", "#ffffff"],
    ),
    (
        ("盾", "墙", "铁", "甲", "守", "镜", "城", "防"),
        AtomicEffect(type="shield", value=10, target="self"),
        "holy/divine-shield",
        ["#1e293b", "#0284c7", "#fbbf24", "#ffffff"],
    ),
    (
        ("毒", "锈", "酸", "腐", "疫", "藤", "草", "菌"),
        AtomicEffect(type="poison", value=5, turns=3, target="enemy"),
        "nature/poison-cloud",
        ["#052e16", "#15803d", "#84cc16", "#fef08a"],
    ),
    (
        ("虚", "黑", "暗", "影", "吸", "血", "魂", "梦"),
        AtomicEffect(type="vampiric", value=8, target="enemy"),
        "shadow/black-hole",
        ["#09090b", "#4c1d95", "#a855f7", "#f5d0fe"],
    ),
    (
        ("光", "棱", "折", "星", "射", "量", "数", "智"),
        AtomicEffect(type="damage", value=11, target="enemy"),
        "arcane/arcane-beam",
        ["#311042", "#ec4899", "#38bdf8", "#fef08a"],
    ),
]


def _pick_semantic_feature(token_text: str) -> tuple[AtomicEffect, str, list[str]]:
    for keywords, eff, vfx_id, pal in SEMANTIC_BUCKETS:
        if any(k in token_text for k in keywords):
            return eff.model_copy(), vfx_id, list(pal)

    # 确定性哈希兜底，保证同一自由词离线结果一致
    digest = int(hashlib.md5(token_text.encode("utf-8")).hexdigest(), 16)
    fallback_pool = [
        (
            AtomicEffect(type="damage", value=9 + (digest % 5), target="enemy"),
            "explosions/plasma-explosion",
            ["#1e1b4b", "#7c3aed", "#38bdf8", "#fef08a"],
        ),
        (
            AtomicEffect(type="multi_hit", value=4, hits=3, target="enemy"),
            "arcane/star-fall",
            ["#1e293b", "#6366f1", "#f472b6", "#ffffff"],
        ),
        (
            AtomicEffect(type="shield", value=9, target="self"),
            "holy/divine-shield",
            ["#0f172a", "#0ea5e9", "#fbbf24", "#ffffff"],
        ),
        (
            AtomicEffect(type="vulnerable", value=1, turns=2, target="enemy"),
            "arcane/arcane-beam",
            ["#311042", "#a855f7", "#22d3ee", "#ffffff"],
        ),
    ]
    eff, vfx_id, pal = fallback_pool[digest % len(fallback_pool)]
    return eff.model_copy(), vfx_id, list(pal)


def _infer_offline_vfx_script(a: str, b: str, effects: list[AtomicEffect]) -> VfxScript:
    joined = f"{a}{b}"
    if any(k in joined for k in ("瞳", "眼", "幻", "写轮", "镜")):
        return VfxScript(
            screen_tint="crimson",
            sigil="eye",
            secondary_vfx="shadow/black-hole",
        )
    if any(k in joined for k in ("时", "停", "宙", "刻", "钟")):
        return VfxScript(
            screen_tint="grayscale",
            sigil="clock",
            secondary_vfx="arcane/time-stop",
        )
    if any(k in joined for k in ("斩", "杀", "剑", "刃", "决")):
        return VfxScript(
            screen_tint="gold",
            sigil="crosshair",
            secondary_vfx="explosions/plasma-explosion",
        )
    if any(k in joined for k in ("黑", "渊", "虚", "吞", "洞")):
        return VfxScript(
            screen_tint="violet",
            sigil="spiral",
            secondary_vfx="shadow/black-hole",
        )
    if any(e.type in ("reflect", "copy_intent") for e in effects):
        return VfxScript(screen_tint="invert", sigil="hex", secondary_vfx=None)
    return VfxScript()


# 离线 88 组底层配方的目标费用档位（其余未列项默认为 2AP 中坚卡）
# 设计目标：约 25% 1AP 轻快起手/功能卡、52% 2AP 核心主力、23% 3AP 高爆发/复合大招，
# 特别覆盖开局 7 词元组合，让离线模式首关就能打出 1AP+2AP 连招与 3AP 终结技。
PRESET_PREFERRED_AP: dict[frozenset[str], int] = {
    # --- 1AP 轻卡（22 组，不含硬控 stun，最多 2 效果）---
    frozenset({"火", "风"}): 1,
    frozenset({"冰", "风"}): 1,
    frozenset({"雷", "风"}): 1,
    frozenset({"时间", "风"}): 1,
    frozenset({"甘露", "风"}): 1,
    frozenset({"旋核", "风"}): 1,
    frozenset({"时间", "雷"}): 1,
    frozenset({"火", "甘露"}): 1,
    frozenset({"旋核", "甘露"}): 1,
    frozenset({"余烬", "风"}): 1,
    frozenset({"余烬", "生锈"}): 1,
    frozenset({"火", "藤蔓"}): 1,
    frozenset({"虚空", "雷"}): 1,
    frozenset({"折射", "风"}): 1,
    frozenset({"静默", "风"}): 1,
    frozenset({"回响", "风"}): 1,
    frozenset({"镜像", "雷"}): 1,
    frozenset({"冰", "折射"}): 1,
    frozenset({"火", "镜像"}): 1,
    frozenset({"冰", "镜像"}): 1,
    frozenset({"余烬", "虚空"}): 1,
    frozenset({"冰", "回响"}): 1,
    # --- 3AP 大招（20 组，高爆发 / 强控重击 / 多维终结）---
    frozenset({"火", "雷"}): 3,
    frozenset({"冰", "时间"}): 3,
    frozenset({"旋核", "时间"}): 3,
    frozenset({"回响", "雷"}): 3,
    frozenset({"时间", "重力"}): 3,
    frozenset({"圣光", "甘露"}): 3,
    frozenset({"虚空", "重力"}): 3,
    frozenset({"火", "重力"}): 3,
    frozenset({"重力", "雷"}): 3,
    frozenset({"冰", "重力"}): 3,
    frozenset({"旋核", "重力"}): 3,
    frozenset({"时间", "静默"}): 3,
    frozenset({"重力", "静默"}): 3,
    frozenset({"圣光", "雷"}): 3,
    frozenset({"磁极", "雷"}): 3,
    frozenset({"折射", "棱镜"}): 3,
    frozenset({"火", "虚空"}): 3,
    frozenset({"雷", "静默"}): 3,
    frozenset({"圣光", "火"}): 3,
    frozenset({"甘露", "虚空"}): 3,
    # --- 新增 26 组刀剑/破局配方目标费用 ---
    frozenset({"生锈", "风"}): 1,
    frozenset({"藤蔓", "风"}): 1,
    frozenset({"圣光", "风"}): 1,
    frozenset({"生锈", "折射"}): 2,
    frozenset({"风", "折射"}): 1,
    frozenset({"磁极", "风"}): 2,
    frozenset({"生锈", "重力"}): 3,
    frozenset({"圣光", "重力"}): 3,
    frozenset({"回响", "棱镜"}): 3,
    frozenset({"生锈", "虚空"}): 3,
}


def _offline_synthesize(req: SynthesizeRequest, fallback_reason: str | None = None) -> SynthesizedCard:
    a = req.token_a.strip()[:12] or "火"
    b = req.token_b.strip()[:12] or "时间"
    pair_key = frozenset({a, b})
    preferred_ap: int | None = None

    if pair_key in PRESET_RECIPES:
        recipe = PRESET_RECIPES[pair_key]
        raw_effects = [AtomicEffect(**e) for e in recipe["effects"]]
        vfx_id = recipe["vfx_id"]
        palette = list(recipe["palette"])
        name = recipe["name"]
        flavor = recipe["flavor"]
        preferred_ap = PRESET_PREFERRED_AP.get(pair_key, 2)
    else:
        eff_a, vfx_a, pal_a = _pick_semantic_feature(a)
        eff_b, vfx_b, pal_b = _pick_semantic_feature(b)

        # 高概念自由词离线增强（幻瞳/反制/斩杀）
        joined = f"{a}{b}"
        if any(k in joined for k in ("瞳", "眼", "幻", "写轮")):
            raw_effects = [
                AtomicEffect(type="copy_intent", value=10, target="enemy"),
                AtomicEffect(type="reflect", value=75, turns=1, target="self"),
            ]
            vfx_id = "fire/flame-pillar"
            palette = ["#1c050a", "#991b1b", "#ef4444", "#fef08a"]
        elif any(k in joined for k in ("斩", "杀", "剑", "决")):
            raw_effects = [
                AtomicEffect(type="execute", value=13, target="enemy"),
                AtomicEffect(type="vulnerable", value=1, turns=2, target="enemy"),
            ]
            vfx_id = "arcane/arcane-beam"
            palette = ["#1e1b4b", "#b45309", "#fbbf24", "#ffffff"]
        else:
            raw_effects = [eff_a]
            if eff_b.type == eff_a.type:
                raw_effects = [
                    AtomicEffect(type="damage", value=13, target="enemy"),
                    eff_b,
                ]
            else:
                raw_effects.append(eff_b)

            if "旋核" in (a, b):
                vfx_id = "arcane/arcane-orb"
                palette = list(pal_b if a == "旋核" else pal_a)
            else:
                vfx_id = vfx_a if len(a) >= len(b) else vfx_b
                palette = [pal_a[0], pal_a[1], pal_b[2], pal_b[3]]

        name, flavor = _generate_dynamic_name_and_flavor(a, b, raw_effects)

    if vfx_id not in ALLOWED_VFX_IDS:
        vfx_id = ALLOWED_VFX_IDS[0]

    balanced_effects, ap_cost, power_score, balance_note, style_tags = evaluate_and_balance(
        raw_effects, floor=req.floor, preferred_ap=preferred_ap
    )
    vfx_script = _infer_offline_vfx_script(a, b, balanced_effects)

    return SynthesizedCard(
        id=f"card_{uuid.uuid4().hex[:8]}",
        name=name,
        flavor=flavor,
        source_tokens=[a, b],
        effects=balanced_effects,
        ap_cost=ap_cost,
        power_score=power_score,
        balance_note=balance_note,
        vfx_id=vfx_id,
        palette=palette,
        vfx_script=vfx_script,
        ai_rationale=None,
        style_tags=style_tags,
        engine_mode="offline",
        fallback_reason=fallback_reason,
    )


def _normalize_chat_url(base_url: str) -> str:
    url = base_url.strip().rstrip("/")
    if url.endswith("/chat/completions"):
        return url
    return f"{url}/chat/completions"


def _candidate_chat_urls(base_url: str) -> list[str]:
    primary = _normalize_chat_url(base_url)
    urls = [primary]
    raw = base_url.strip().rstrip("/")
    if not raw.endswith("/chat/completions") and not any(
        seg in raw.lower() for seg in ("/v1", "/v2", "/v3", "/v4", "/compatible-mode", "/openai")
    ):
        urls.append(f"{raw}/v1/chat/completions")
    return urls


def _extract_error_detail(resp: httpx.Response) -> str:
    try:
        data = resp.json()
        if isinstance(data, dict):
            err = data.get("error")
            if isinstance(err, dict) and err.get("message"):
                return str(err["message"])[:90]
            if isinstance(err, str) and err:
                return err[:90]
            if data.get("message"):
                return str(data["message"])[:90]
    except Exception:
        pass
    text = (resp.text or "").strip().replace("\n", " ")
    return text[:90] if text else f"HTTP {resp.status_code}"


def _extract_json_block(text: str) -> dict:
    # 1. 过滤推理模型（R1/QwQ/Qwen3 等）输出的 <think>...</think>（含未闭合情形）
    cleaned = re.sub(r"<think>.*?</think>", "", text, flags=re.DOTALL | re.IGNORECASE)
    cleaned = re.sub(r"<think>.*", "", cleaned, flags=re.DOTALL | re.IGNORECASE).strip()

    # 2. 优先尝试提取 ```json ... ``` 代码块
    fence = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, re.DOTALL | re.IGNORECASE)
    if fence:
        candidate = re.sub(r",\s*([}\]])", r"\1", fence.group(1))
        try:
            obj = json.loads(candidate)
            if isinstance(obj, dict):
                return obj
        except Exception:
            pass

    # 3. 容错逐个 '{' 用 raw_decode 扫描所有合法 JSON 对象，优先返回包含 name/effects 的那个
    sanitized = re.sub(r",\s*([}\]])", r"\1", cleaned)
    decoder = json.JSONDecoder()
    found_dicts: list[dict] = []
    idx = 0
    while idx < len(sanitized):
        brace = sanitized.find("{", idx)
        if brace == -1:
            break
        try:
            obj, end = decoder.raw_decode(sanitized, brace)
            if isinstance(obj, dict):
                found_dicts.append(obj)
                idx = end
                continue
        except Exception:
            pass
        idx = brace + 1

    for d in reversed(found_dicts):
        if "name" in d or "effects" in d or "vfx_id" in d:
            return d
    if found_dicts:
        return found_dicts[-1]

    # 4. 兜底：尝试直接解析最外层花括号
    start = sanitized.find("{")
    end = sanitized.rfind("}")
    if start != -1 and end > start:
        return json.loads(sanitized[start : end + 1])
    return json.loads(sanitized)


ALLOWED_TINTS = {"none", "crimson", "invert", "grayscale", "gold", "violet"}
ALLOWED_SIGILS = {"none", "eye", "clock", "spiral", "crosshair", "hex"}


async def _post_chat_with_fallback(
    client: httpx.AsyncClient,
    base_url: str,
    headers: dict[str, str],
    body: dict,
    try_json_mode: bool = True,
) -> httpx.Response:
    urls = _candidate_chat_urls(base_url)
    last_resp: httpx.Response | None = None
    for idx, endpoint in enumerate(urls):
        if try_json_mode:
            resp = await client.post(
                endpoint,
                headers=headers,
                json={**body, "response_format": {"type": "json_object"}},
            )
            if resp.status_code in (400, 422):
                resp = await client.post(endpoint, headers=headers, json=body)
        else:
            resp = await client.post(endpoint, headers=headers, json=body)
        last_resp = resp
        if resp.status_code == 404 and idx + 1 < len(urls):
            continue
        return resp
    assert last_resp is not None
    return last_resp


async def test_llm_connection(cfg: LlmConfig) -> TestLlmResponse:
    if not cfg.base_url.strip() or not cfg.api_key.strip():
        return TestLlmResponse(ok=False, message="请填写 Base URL 和 API Key")
    model = cfg.model.strip() or "deepseek-chat"
    t0 = time.perf_counter()
    try:
        headers = {
            "Authorization": f"Bearer {cfg.api_key.strip()}",
            "Content-Type": "application/json",
        }
        body = {
            "model": model,
            "messages": [{"role": "user", "content": '仅返回JSON: {"ok": true}'}],
            "max_tokens": 64,
            "temperature": 0.1,
        }
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await _post_chat_with_fallback(
                client, cfg.base_url, headers, body, try_json_mode=False
            )
        ms = int((time.perf_counter() - t0) * 1000)
        if resp.status_code >= 400:
            detail = _extract_error_detail(resp)
            return TestLlmResponse(
                ok=False,
                latency_ms=ms,
                model=model,
                message=f"HTTP {resp.status_code}: {detail}",
            )
        return TestLlmResponse(ok=True, latency_ms=ms, model=model, message=f"连接正常 · {ms}ms")
    except Exception as exc:
        ms = int((time.perf_counter() - t0) * 1000)
        return TestLlmResponse(ok=False, latency_ms=ms, model=model, message=f"请求异常: {type(exc).__name__}")


_LIGHT_AP_TOKENS = {"风", "折射", "甘露", "静默", "回响", "余烬", "镜像", "生锈", "藤蔓"}
_HEAVY_AP_TOKENS = {"重力", "虚空", "时间", "圣光", "雷", "棱镜"}

_AP_TIER_GUIDANCE: dict[int, str] = {
    1: "1AP轻巧连招卡（1~2个精炼小效果，如挂易伤/虚弱/小盾/补刀/回血/回AP，总价值约12分，禁止带stun，用来与2AP卡打组合连招）",
    2: "2AP核心主力卡（2个协同效果，如主输出+状态或攻防一体，总价值约22分，出完还能留1AP操作）",
    3: "3AP压轴终结大招（2~3个强力复合效果，如高爆发/斩杀/定时爆破/控场反制，总价值约30分，消耗整回合行动点）",
}


def _choose_llm_target_ap(token_a: str, token_b: str, floor: int = 1) -> int:
    """
    为真 AI 合成动态分配 1 / 2 / 3 AP 目标费用档位：
    - 全局基准约 30% 1AP / 50% 2AP / 20% 3AP，彻底打破全 3AP 单卡平推；
    - 轻灵/功能词元偏向 1~2AP 连招，重型法则词元偏向 2~3AP 爆发；
    - 随楼层微增 3AP 压轴大招占比，保持中后期爽感与博弈并存。
    """
    w1, w2, w3 = 0.30, 0.50, 0.20
    for tok in (token_a, token_b):
        if tok in _LIGHT_AP_TOKENS:
            w1 += 0.11
            w3 -= 0.05
        if tok in _HEAVY_AP_TOKENS:
            w3 += 0.08
            w1 -= 0.06
    if floor >= 4:
        w3 += 0.05
        w1 -= 0.03
    w1 = max(0.12, w1)
    w2 = max(0.35, w2)
    w3 = max(0.10, w3)
    return random.choices([1, 2, 3], weights=[w1, w2, w3], k=1)[0]


# 词元战术画像与流派定位（用于 AI Prompt 战术感知 + 后端流派底线校验）
TOKEN_ARCHETYPE_GUIDE: dict[str, str] = {
    "旋核": "形态核心（连击 multi_hit / 滞时 / 护盾）",
    "火": "爆发+灼烧（damage / burn / delay_blast）",
    "冰": "控场+护盾（shield / stun / weaken / multi_hit）",
    "雷": "爆发+感电破防（multi_hit / vulnerable / stun）",
    "风": "疾速低费连招（multi_hit / ap_gain / 轻巧副效）",
    "时间": "延时引爆+控场（delay_blast / stun / ap_gain）",
    "甘露": "续航治疗+净化（heal / cleanse / vampiric）",
    "重力": "重击+破防压制（damage / stun / weaken）",
    "折射": "多段分束+破防（multi_hit / vulnerable / copy_intent）",
    "静默": "强控场+虚弱（weaken / stun / vulnerable）",
    "生锈": "异变毒蚀+削弱（poison / weaken，专破爆发抗性）",
    "镜像": "反弹+护盾反制（reflect / shield / copy_intent）",
    "虚空": "吸血续航+易伤（vampiric / vulnerable）",
    "藤蔓": "持续剧毒+缠绕续航（poison / heal / shield）",
    "圣光": "护盾+治疗+净化（shield / heal / cleanse）",
    "磁极": "护盾+磁力控制（shield / weaken / vulnerable）",
    "棱镜": "多段连击+斩杀折射（multi_hit / execute / vulnerable）",
    "余烬": "持续高灼烧（burn / delay_blast）",
    "回响": "多段复读+回充AP（multi_hit / ap_gain）",
}

# 明确非直伤主导词元的底线效果映射：若 AI 返回的 effects 完全缺少对应核心机制，则轻量纠偏
_ARCHETYPE_FLOOR_RULES: dict[str, tuple[set[str], AtomicEffect]] = {
    "生锈": ({"poison", "weaken", "vulnerable"}, AtomicEffect(type="poison", value=5, turns=3, target="enemy")),
    "藤蔓": ({"poison", "heal", "shield", "vampiric"}, AtomicEffect(type="poison", value=5, turns=3, target="enemy")),
    "余烬": ({"burn", "delay_blast"}, AtomicEffect(type="burn", value=5, turns=3, target="enemy")),
    "甘露": ({"heal", "cleanse", "vampiric"}, AtomicEffect(type="heal", value=8, target="self")),
    "圣光": ({"shield", "heal", "cleanse"}, AtomicEffect(type="shield", value=9, target="self")),
    "静默": ({"weaken", "stun", "vulnerable", "cleanse"}, AtomicEffect(type="weaken", value=1, turns=2, target="enemy")),
    "镜像": ({"reflect", "shield", "copy_intent"}, AtomicEffect(type="reflect", value=70, turns=1, target="self")),
}


def enforce_token_archetype_floor(
    token_a: str,
    token_b: str,
    effects: list[AtomicEffect],
    adaptations: list[EnemyAdaptation] | None = None,
    target_ap: int = 2,
) -> list[AtomicEffect]:
    """
    轻量流派底线校验：
    当输入词元包含明确非直伤定位（如生锈/藤蔓/甘露/静默/圣光/镜像/余烬）且 AI 输出完全缺少对应机制时，
    自动把部分冗余直伤权重转成对应流派效果；若 AI 已遵循流派设计，则 100% 保留原创意。
    """
    result = [e.model_copy() for e in effects] if effects else [AtomicEffect(type="damage", value=10, target="enemy")]
    dot_resisted = any(a.stat_type == "dot_resist" for a in (adaptations or []))
    max_slots = 2 if target_ap == 1 else 3

    for tok in (token_a.strip(), token_b.strip()):
        rule = _ARCHETYPE_FLOOR_RULES.get(tok)
        if not rule:
            continue
        expected_types, fallback_eff = rule
        if any(e.type in expected_types for e in result):
            continue

        patch = fallback_eff.model_copy()
        if tok == "生锈" and dot_resisted:
            patch = AtomicEffect(type="weaken", value=1, turns=2, target="enemy")

        # 压缩过高的直伤占比，腾出预算给补入的流派效果
        for i, eff in enumerate(result):
            if eff.type == "damage":
                result[i] = eff.model_copy(update={"value": max(5, round(eff.value * 0.65))})

        if len(result) < max_slots:
            result.append(patch)
        else:
            # 满槽时替换最后一个纯直伤槽（或末槽）
            replace_idx = next((i for i in range(len(result) - 1, -1, -1) if result[i].type == "damage"), len(result) - 1)
            result[replace_idx] = patch

    return result


async def synthesize_card(req: SynthesizeRequest) -> SynthesizedCard:
    cfg = req.llm_config
    has_llm = bool(cfg and cfg.base_url.strip() and cfg.api_key.strip())
    if not has_llm:
        return _offline_synthesize(req)

    model = cfg.model.strip() or "deepseek-chat"
    target_ap = _choose_llm_target_ap(req.token_a, req.token_b, req.floor)
    tier_hint = _AP_TIER_GUIDANCE[target_ap]
    _, adaptations = compute_enemy_adaptation(req.player_profile, req.floor)

    guide_a = TOKEN_ARCHETYPE_GUIDE.get(req.token_a.strip(), "自由词元（结合字面语义发挥特色机制）")
    guide_b = TOKEN_ARCHETYPE_GUIDE.get(req.token_b.strip(), "自由词元（结合字面语义发挥特色机制）")
    if adaptations:
        adapt_lines = [f"{a.label}（{a.description}）" for a in adaptations]
        adapt_hint = "；".join(adapt_lines) + " —— 请避开被敌方抗性克制的打法，优先发挥词元变招/破局机制。"
    else:
        adapt_hint = "无特殊抗性，可按双方词元特色自由构建攻防/异常/控制联动。"

    system_prompt = (
        "你是Roguelike卡牌游戏《词元炼金术》的AIGC技能与视觉导演。"
        "玩家每回合总共只有3AP，请严格按照目标费用档位与词元战术定位设计技能（区分1AP轻巧连招、2AP常规主力、3AP终结大招），"
        "严禁把辅助/异常/控制词元全部强行做成纯直伤。仅输出单个合法JSON对象，不要解释、不要Markdown代码块。\n"
        "示例1（2AP异变破局·生锈+静默）:\n"
        '{"name":"静默锈蚀","flavor":"无声氧化腐朽敌甲并大幅削弱攻势","ai_rationale":"剧毒+虚弱破爆发抗性","vfx_id":"nature/poison-cloud",'
        '"palette":["#1c1917","#78350f","#d97706","#a3e635"],'
        '"vfx_script":{"screen_tint":"none","sigil":"hex","secondary_vfx":null},'
        '"effects":[{"type":"poison","value":5,"turns":3,"hits":1,"target":"enemy"},'
        '{"type":"weaken","value":1,"turns":2,"hits":1,"target":"enemy"}]}\n'
        "示例2（2AP刀剑连击·风+折射）:\n"
        '{"name":"裂空飞剑阵","flavor":"御风折射化出数道光剑齐射贯穿","ai_rationale":"多段连击+易伤铺垫","vfx_id":"arcane/arcane-beam",'
        '"palette":["#042f2e","#0d9488","#2dd4bf","#ffffff"],'
        '"vfx_script":{"screen_tint":"gold","sigil":"crosshair","secondary_vfx":null},'
        '"effects":[{"type":"multi_hit","value":4,"turns":0,"hits":3,"target":"enemy"},'
        '{"type":"vulnerable","value":1,"turns":2,"hits":1,"target":"enemy"}]}\n'
        "规则:\n"
        "- name: 2-6字有画面感（炼金/刀剑/法术皆可），禁止含'共鸣'二字\n"
        "- 若词元包含异常/治疗/防御/控制定位（如生锈/藤蔓/甘露/圣光/静默/镜像/余烬），effects 必须包含对应核心效果（poison/burn/heal/shield/weaken/reflect/cleanse），不得退化为纯damage\n"
        f"- vfx_id与secondary_vfx(可为null)必须选自: {json.dumps(ALLOWED_VFX_IDS, ensure_ascii=False)}\n"
        '- screen_tint选自: ["none","crimson","invert","grayscale","gold","violet"]；'
        'sigil选自: ["none","eye","clock","spiral","crosshair","hex"]\n'
        '- effects[].type选自: ["damage","shield","heal","burn","poison","delay_blast","multi_hit","stun","vampiric","vulnerable","weaken","cleanse","ap_gain","reflect","copy_intent","execute"]\n'
        "- heal(直接回复自身生命,target:self,value:6-18), reflect(反弹敌攻百分比,target:self,value:50-100), copy_intent(洞察复制敌方攻击力加伤), execute(斩杀,目标损血越多伤害越高)。"
    )
    user_prompt = (
        f"词元A: {req.token_a}（定位: {guide_a}）\n"
        f"词元B: {req.token_b}（定位: {guide_b}）\n"
        f"当前关卡: 第{req.floor}层\n"
        f"敌方当前抗性/战术建议: {adapt_hint}\n"
        f"目标费用档位: {tier_hint}"
    )

    body = {
        "model": model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "temperature": 0.7,
        "max_tokens": 1600,
    }
    headers = {
        "Authorization": f"Bearer {cfg.api_key.strip()}",
        "Content-Type": "application/json",
    }

    try:
        async with httpx.AsyncClient(timeout=28.0) as client:
            resp = await _post_chat_with_fallback(
                client, cfg.base_url, headers, body, try_json_mode=True
            )

        if resp.status_code >= 400:
            detail = _extract_error_detail(resp)
            print(f"[TokenAlchemist][LLM HTTP {resp.status_code}] {detail}")
            return _offline_synthesize(req, fallback_reason=f"HTTP {resp.status_code}: {detail}")

        payload = resp.json()
        choices = payload.get("choices") or []
        if not choices:
            return _offline_synthesize(req, fallback_reason="LLM 返回空 choices，已切回离线引擎")
        msg = choices[0].get("message") or {}
        content = msg.get("content") or ""
        if not content.strip():
            content = msg.get("reasoning_content") or ""
        try:
            parsed = _extract_json_block(content)
        except Exception as parse_exc:
            preview = content.strip().replace("\n", " ")[:80]
            print(f"[TokenAlchemist][LLM Parse Error] {type(parse_exc).__name__}: raw={preview!r}")
            return _offline_synthesize(
                req,
                fallback_reason=f"模型输出非合法JSON({type(parse_exc).__name__}): {preview[:36] or '空响应'}",
            )

        raw_effects: list[AtomicEffect] = []
        for item in parsed.get("effects", []):
            try:
                raw_effects.append(AtomicEffect(**item))
            except Exception:
                continue
        if not raw_effects:
            raw_effects = [AtomicEffect(type="damage", value=12, target="enemy")]

        raw_effects = enforce_token_archetype_floor(
            req.token_a, req.token_b, raw_effects, adaptations=adaptations, target_ap=target_ap
        )

        vfx_id = str(parsed.get("vfx_id", ""))
        if vfx_id not in ALLOWED_VFX_IDS:
            vfx_id = "arcane/arcane-orb" if "旋核" in (req.token_a, req.token_b) else ALLOWED_VFX_IDS[0]

        palette = [
            str(c) for c in parsed.get("palette", []) if isinstance(c, str) and c.startswith("#")
        ][:4]
        if len(palette) < 4:
            palette = ["#1e1b4b", "#6366f1", "#f59e0b", "#fef08a"]

        raw_script = parsed.get("vfx_script") or {}
        tint = str(raw_script.get("screen_tint", "none"))
        if tint not in ALLOWED_TINTS:
            tint = "none"
        sigil = str(raw_script.get("sigil", "none"))
        if sigil not in ALLOWED_SIGILS:
            sigil = "none"
        sec_vfx = raw_script.get("secondary_vfx")
        if not isinstance(sec_vfx, str) or sec_vfx not in ALLOWED_VFX_IDS:
            sec_vfx = None
        vfx_script = VfxScript(screen_tint=tint, sigil=sigil, secondary_vfx=sec_vfx)

        balanced_effects, ap_cost, power_score, balance_note, style_tags = evaluate_and_balance(
            raw_effects, floor=req.floor, preferred_ap=target_ap
        )

        name = str(parsed.get("name", "")).strip()[:8] or f"{req.token_a[:2]}{req.token_b[:2]}"
        flavor = str(parsed.get("flavor", "")).strip()[:24] or "AI 实时编排的法则技。"
        rationale = str(parsed.get("ai_rationale", "")).strip()[:18] or None

        return SynthesizedCard(
            id=f"card_{uuid.uuid4().hex[:8]}",
            name=name,
            flavor=flavor,
            source_tokens=[req.token_a, req.token_b],
            effects=balanced_effects,
            ap_cost=ap_cost,
            power_score=power_score,
            balance_note=balance_note,
            vfx_id=vfx_id,
            palette=palette,
            vfx_script=vfx_script,
            ai_rationale=rationale,
            style_tags=style_tags,
            engine_mode="llm",
            fallback_reason=None,
        )
    except Exception as exc:
        err_name = type(exc).__name__
        return _offline_synthesize(req, fallback_reason=f"LLM 降级({err_name})")


def find_sample_recipe_hint(
    candidate_name: str,
    owned_names: list[str],
    resist_types: set[str] | None = None,
) -> str:
    """从玩家当前已持有词元中，为候选词元挑出 1 组真实可合且最契合破局的离线配方提示。"""
    resists = resist_types or set()
    preferred_styles: set[str] = set()
    if "burst_resist" in resists:
        preferred_styles.update({"dot", "control"})
    if "dot_resist" in resists:
        preferred_styles.update({"burst", "control"})
    if "shield_break" in resists:
        preferred_styles.update({"sustain", "burst"})
    if "control_resist" in resists:
        preferred_styles.update({"burst", "dot"})

    best_score = -1.0
    best_hint = ""
    seen: set[str] = set()
    partners = [n for n in owned_names if n and n != candidate_name and not (n in seen or seen.add(n))]
    if not partners:
        partners = [t.name for t in BASE_TOKENS[:7] if t.name != candidate_name]

    for partner in partners:
        pair_key = frozenset({candidate_name, partner})
        if pair_key not in PRESET_RECIPES:
            continue
        recipe = PRESET_RECIPES[pair_key]
        effs = [AtomicEffect(**e) for e in recipe["effects"]]
        pref_ap = PRESET_PREFERRED_AP.get(pair_key, 2)
        _, ap_cost, p_score, _, style_tags = evaluate_and_balance(effs, floor=2, preferred_ap=pref_ap)

        rank = p_score / 100.0
        if preferred_styles and any(st in preferred_styles for st in style_tags):
            rank += 3.0
        if ap_cost in (1, 2):
            rank += 0.35
        if rank > best_score:
            best_score = rank
            best_hint = f"+{partner} → {recipe['name']} ({ap_cost}AP)"

    if best_hint:
        return best_hint

    # 兜底：若该候选词元与当前卡组无预设配方，走离线语义合成确保给出 100% 真实可合的配方
    fallback_partner = partners[0]
    card = _offline_synthesize(SynthesizeRequest(token_a=candidate_name, token_b=fallback_partner, floor=2))
    return f"+{fallback_partner} → {card.name} ({card.ap_cost}AP)"
