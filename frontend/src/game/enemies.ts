import type { EnemyTemplate } from '../types/game'

export const ENEMY_FLOORS: EnemyTemplate[] = [
  {
    floor: 1,
    id: 'rust_sentinel',
    name: '锈蚀哨兵',
    title: '第 1 层 · 规则前哨',
    maxHp: 46,
    spriteKind: 'sentinel',
    pattern: [
      { kind: 'attack', value: 8, label: '⚔ 8' },
      { kind: 'defend', value: 6, label: '🛡 6 / ⚔ 5' },
      { kind: 'attack', value: 11, label: '⚔ 11' },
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
      { kind: 'defend', value: 10, label: '🛡 10 / ⚔ 6' },
      { kind: 'attack', value: 11, label: '⚔ 11' },
      { kind: 'heavy', value: 15, label: '💥 15' },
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
      { kind: 'debuff', value: 7, label: '🔥 灼烧 / ⚔ 7' },
      { kind: 'heavy', value: 18, label: '⚡蓄力 18' },
      { kind: 'attack', value: 10, label: '⚔ 10' },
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
      { kind: 'attack', value: 12, label: '⚔ 6×2' },
      { kind: 'debuff', value: 9, label: '🧪 虚弱 / ⚔ 9' },
      { kind: 'heavy', value: 19, label: '💥 19' },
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
      { kind: 'attack', value: 13, label: '⚔ 13' },
      { kind: 'defend', value: 12, label: '🛡 12 / ⚔ 10' },
      { kind: 'heavy', value: 22, label: '🌀 重构 22' },
    ],
  },
]

export function getEnemyForFloor(floor: number): EnemyTemplate {
  return ENEMY_FLOORS[Math.min(ENEMY_FLOORS.length - 1, Math.max(0, floor - 1))]
}
