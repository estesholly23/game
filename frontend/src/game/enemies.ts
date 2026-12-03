import type { EnemyIntent, EnemyTemplate } from '../types/game'

interface IntentSpec {
  kind: EnemyIntent['kind']
  damage: number
  hits?: number
  shield?: number
  debuff?: 'burn' | 'weaken'
  debuffValue?: number
  debuffTurns?: number
  prefix?: string
}

/**
 * 由结构化技能数据统一生成预告标签，确保 UI 预告、点击详情与实际战斗结算 100% 同源。
 */
function makeIntent(spec: IntentSpec): EnemyIntent {
  const hits = spec.hits ?? 1
  const totalDamage = spec.damage * hits
  const dmgText = hits > 1 ? `${spec.damage}×${hits}` : `${spec.damage}`
  let label = ''

  if (spec.kind === 'defend') {
    const sh = spec.shield ?? 0
    label = spec.damage > 0 ? `🛡 ${sh} / ⚔ ${dmgText}` : `🛡 ${sh}`
  } else if (spec.kind === 'debuff') {
    const debuffLabel = spec.debuff === 'weaken' ? '🥀 虚弱' : '🔥 灼烧'
    label = `${debuffLabel} / ⚔ ${dmgText}`
  } else if (spec.kind === 'heavy') {
    label = `${spec.prefix ?? '💥'} ${dmgText}`
  } else {
    label = `⚔ ${dmgText}`
  }

  return {
    kind: spec.kind,
    value: totalDamage > 0 ? totalDamage : (spec.shield ?? 0),
    damage: spec.damage,
    hits,
    shield: spec.shield,
    debuff: spec.debuff,
    debuffValue: spec.debuffValue,
    debuffTurns: spec.debuffTurns,
    label,
  }
}

export const ENEMY_FLOORS: EnemyTemplate[] = [
  {
    floor: 1,
    id: 'rust_sentinel',
    name: '锈蚀哨兵',
    title: '第 1 层 · 规则前哨',
    maxHp: 46,
    spriteKind: 'sentinel',
    pattern: [
      makeIntent({ kind: 'attack', damage: 8 }),
      makeIntent({ kind: 'defend', shield: 6, damage: 5 }),
      makeIntent({ kind: 'attack', damage: 11 }),
    ],
  },
  {
    floor: 2,
    id: 'prism_golem',
    name: '棱镜魔像',
    title: '第 2 层 · 折射壁垒',
    maxHp: 64,
    spriteKind: 'golem',
    pattern: [
      makeIntent({ kind: 'defend', shield: 10, damage: 6 }),
      makeIntent({ kind: 'attack', damage: 11 }),
      makeIntent({ kind: 'heavy', damage: 15, prefix: '💥' }),
    ],
  },
  {
    floor: 3,
    id: 'overload_furnace',
    name: '过载焚炉',
    title: '第 3 层 · 熔核压制',
    maxHp: 82,
    spriteKind: 'furnace',
    pattern: [
      makeIntent({ kind: 'debuff', damage: 7, debuff: 'burn', debuffValue: 2, debuffTurns: 2 }),
      makeIntent({ kind: 'heavy', damage: 18, prefix: '⚡蓄力' }),
      makeIntent({ kind: 'attack', damage: 10 }),
    ],
  },
  {
    floor: 4,
    id: 'mirror_twins',
    name: '镜像双子',
    title: '第 4 层 · 精英双生',
    maxHp: 102,
    spriteKind: 'twins',
    pattern: [
      makeIntent({ kind: 'attack', damage: 6, hits: 2 }),
      makeIntent({ kind: 'debuff', damage: 9, debuff: 'weaken', debuffTurns: 2 }),
      makeIntent({ kind: 'heavy', damage: 19, prefix: '💥' }),
    ],
  },
  {
    floor: 5,
    id: 'rule_architect',
    name: '规则架构师',
    title: '第 5 层 · 终极自适应 Boss',
    maxHp: 132,
    spriteKind: 'architect',
    pattern: [
      makeIntent({ kind: 'attack', damage: 13 }),
      makeIntent({ kind: 'defend', shield: 12, damage: 10 }),
      makeIntent({ kind: 'heavy', damage: 22, prefix: '🌀 重构' }),
    ],
  },
]

export function getEnemyForFloor(floor: number): EnemyTemplate {
  return ENEMY_FLOORS[Math.min(ENEMY_FLOORS.length - 1, Math.max(0, floor - 1))]
}
