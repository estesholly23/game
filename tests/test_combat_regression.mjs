import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import fs from 'node:fs'
import os from 'node:os'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const require = createRequire(path.join(rootDir, 'frontend', 'package.json'))
const esbuild = require('esbuild')

// 使用项目前端已安装的 esbuild 临时转译真实 combat.ts 与 enemies.ts，零额外依赖
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-combat-test-'))
const outFile = path.join(tmpDir, 'bundle.mjs')

try {
  await esbuild.build({
    stdin: {
      contents: `
        export * from './frontend/src/game/combat.ts';
        export * from './frontend/src/game/enemies.ts';
      `,
      resolveDir: rootDir,
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: outFile,
  })

  const mod = await import(pathToFileURL(outFile).href)
  const { ENEMY_FLOORS, emptyStatus, resolveEnemyTurn, resolveCardPlay } = mod

  const baseProfile = {
    style_counts: { burst: 0, dot: 0, defense: 0, control: 0, sustain: 0 },
    element_counts: {},
    cards_played: 0,
    custom_synths: 0,
    avg_ap_spent: 2.0,
  }

  // === 回归 01：敌方行动预告与实际结算 100% 一致 ===
  {
    // 第 1 层：🛡 6 / ⚔ 5
    const f1Defend = ENEMY_FLOORS[0].pattern[1]
    assert.equal(f1Defend.label, '🛡 6 / ⚔ 5')
    const out1 = resolveEnemyTurn({
      intent: f1Defend,
      enemyHp: 46,
      enemyShield: 0,
      enemyStatus: emptyStatus(),
      adaptations: [],
      playerHp: 56,
      playerShield: 0,
      playerStatus: emptyStatus(),
    })
    assert.equal(out1.enemyShield, 6, 'F1 defend shield should be 6')
    assert.equal(56 - out1.playerHp, 5, 'F1 defend counter damage should be 5')

    // 敌方处于虚弱时，防御反击也应正确吃 28% 虚弱减伤
    const out1Weak = resolveEnemyTurn({
      intent: f1Defend,
      enemyHp: 46,
      enemyShield: 0,
      enemyStatus: { ...emptyStatus(), weakenTurns: 2 },
      adaptations: [],
      playerHp: 56,
      playerShield: 0,
      playerStatus: emptyStatus(),
    })
    assert.equal(out1Weak.enemyShield, 6)
    assert.equal(56 - out1Weak.playerHp, Math.round(5 * 0.72), 'Weakened F1 defend should deal reduced damage')

    // 第 3 层：🔥 灼烧 / ⚔ 7 -> 打 7 且挂 2点/2T 灼烧（当回合不多扣一次）
    const f3Debuff = ENEMY_FLOORS[2].pattern[0]
    assert.equal(f3Debuff.label, '🔥 灼烧 / ⚔ 7')
    const out3 = resolveEnemyTurn({
      intent: f3Debuff,
      enemyHp: 82,
      enemyShield: 0,
      enemyStatus: emptyStatus(),
      adaptations: [],
      playerHp: 56,
      playerShield: 0,
      playerStatus: emptyStatus(),
    })
    assert.equal(56 - out3.playerHp, 7, 'F3 debuff should deal 7 immediately')
    assert.equal(out3.playerStatus.burn, 2)
    assert.equal(out3.playerStatus.burnTurns, 2)

    // 第 4 层：⚔ 6×2 与 🥀 虚弱 / ⚔ 9
    const f4Multi = ENEMY_FLOORS[3].pattern[0]
    assert.equal(f4Multi.label, '⚔ 6×2')
    const out4Multi = resolveEnemyTurn({
      intent: f4Multi,
      enemyHp: 102,
      enemyShield: 0,
      enemyStatus: emptyStatus(),
      adaptations: [],
      playerHp: 56,
      playerShield: 0,
      playerStatus: emptyStatus(),
    })
    assert.equal(56 - out4Multi.playerHp, 12, 'F4 6x2 should deal 12')

    const f4Weaken = ENEMY_FLOORS[3].pattern[1]
    assert.equal(f4Weaken.label, '🥀 虚弱 / ⚔ 9')
    const out4 = resolveEnemyTurn({
      intent: f4Weaken,
      enemyHp: 102,
      enemyShield: 0,
      enemyStatus: emptyStatus(),
      adaptations: [],
      playerHp: 56,
      playerShield: 0,
      playerStatus: emptyStatus(),
    })
    assert.equal(56 - out4.playerHp, 9, 'F4 weaken intent should deal 9 HP only')
    assert.equal(out4.playerStatus.burn, 0, 'F4 weaken intent must NOT apply burn')
    assert.equal(out4.playerStatus.weakenTurns, 2, 'F4 weaken intent must apply 2T weaken')

    // 第 5 层：🛡 12 / ⚔ 10
    const f5Defend = ENEMY_FLOORS[4].pattern[1]
    assert.equal(f5Defend.label, '🛡 12 / ⚔ 10')
    const out5 = resolveEnemyTurn({
      intent: f5Defend,
      enemyHp: 132,
      enemyShield: 0,
      enemyStatus: emptyStatus(),
      adaptations: [],
      playerHp: 56,
      playerShield: 0,
      playerStatus: emptyStatus(),
    })
    assert.equal(out5.enemyShield, 12, 'F5 defend shield should be 12')
    assert.equal(56 - out5.playerHp, 10, 'F5 defend counter damage should be 10')
  }

  // === 回归 03：抗控严格按免晕概率生效（消除 35% 隐藏阈值），虚弱稳定生效 ===
  {
    const ctrlCard = {
      id: 'test_ctrl',
      name: '冰霜镇压',
      flavor: 'test',
      source_tokens: ['冰', '时间'],
      effects: [
        { type: 'stun', value: 1, turns: 1, hits: 1, target: 'enemy' },
        { type: 'weaken', value: 1, turns: 2, hits: 1, target: 'enemy' },
      ],
      ap_cost: 2,
      power_score: 80,
      balance_note: '',
      vfx_id: 'ice/frost-nova',
      palette: ['#000', '#111', '#222', '#fff'],
      style_tags: ['control'],
      engine_mode: 'offline',
    }

    for (const resist of [0.25, 0.33, 0.35, 0.45]) {
      // rng=0.10 < resist => 全部档位均应触发免晕抵抗，且虚弱均稳定施加 2T
      const resBlocked = resolveCardPlay({
        card: ctrlCard,
        enemyHp: 60,
        enemyMaxHp: 60,
        enemyShield: 0,
        enemyStatus: emptyStatus(),
        adaptations: [
          { id: 'adapt_ctrl', label: 'test', stat_type: 'control_resist', value: resist, badge: '⚡' },
        ],
        playerHp: 56,
        playerMaxHp: 56,
        playerShield: 0,
        playerAp: 3,
        playerStatus: emptyStatus(),
        profile: baseProfile,
        random: () => 0.1,
      })
      assert.equal(resBlocked.enemyStatus.stunned, false, `resist=${resist} with rng=0.10 should block stun`)
      assert.equal(resBlocked.enemyStatus.weakenTurns, 2, `resist=${resist} should keep weaken 2T`)
    }

    // rng=0.40 时，0.33 与 0.35 不应挡住眩晕，0.45 应挡住眩晕
    for (const [resist, expectedStunned] of [
      [0.33, true],
      [0.35, true],
      [0.45, false],
    ]) {
      const res = resolveCardPlay({
        card: ctrlCard,
        enemyHp: 60,
        enemyMaxHp: 60,
        enemyShield: 0,
        enemyStatus: emptyStatus(),
        adaptations: [
          { id: 'adapt_ctrl', label: 'test', stat_type: 'control_resist', value: resist, badge: '⚡' },
        ],
        playerHp: 56,
        playerMaxHp: 56,
        playerShield: 0,
        playerAp: 3,
        playerStatus: emptyStatus(),
        profile: baseProfile,
        random: () => 0.4,
      })
      assert.equal(res.enemyStatus.stunned, expectedStunned, `resist=${resist} with rng=0.40`)
    }
  }

  // === 回归 05：击倒敌人后弹「💥击倒!」，跳过后续敌方异常与鞭尸连击 ===
  {
    const flameStorm = {
      id: 'test_flame',
      name: '烈焰风暴',
      flavor: 'test',
      source_tokens: ['火', '风'],
      effects: [
        { type: 'damage', value: 9, turns: 0, hits: 1, target: 'enemy' },
        { type: 'burn', value: 4, turns: 2, hits: 1, target: 'enemy' },
        { type: 'shield', value: 5, turns: 0, hits: 1, target: 'self' },
      ],
      ap_cost: 1,
      power_score: 82,
      balance_note: '',
      vfx_id: 'fire/fire-tornado',
      palette: ['#000', '#111', '#222', '#fff'],
      style_tags: ['burst', 'dot'],
      engine_mode: 'offline',
    }

    const resKill = resolveCardPlay({
      card: flameStorm,
      enemyHp: 1,
      enemyMaxHp: 46,
      enemyShield: 0,
      enemyStatus: emptyStatus(),
      adaptations: [],
      playerHp: 50,
      playerMaxHp: 56,
      playerShield: 0,
      playerAp: 3,
      playerStatus: emptyStatus(),
      profile: baseProfile,
    })
    assert.equal(resKill.enemyHp, 0)
    assert.equal(resKill.enemyStatus.burn, 0, 'Killed enemy must not receive burn')
    assert.equal(resKill.playerShield, 5, 'Self shield effect should still resolve')
    assert.ok(resKill.popups.some((p) => p.text.includes('击倒')), 'Should emit defeat popup')
    assert.ok(!resKill.popups.some((p) => p.text.includes('灼烧')), 'Should skip burn popup after defeat')

    // 多段攻击击倒：打 4 HP 敌人，5×3 应在第 1 段即停手不鞭尸
    const multiCard = {
      ...flameStorm,
      id: 'test_multi',
      name: '苍白涡球',
      effects: [
        { type: 'multi_hit', value: 5, turns: 0, hits: 3, target: 'enemy' },
        { type: 'vulnerable', value: 1, turns: 2, hits: 1, target: 'enemy' },
      ],
    }
    const resMulti = resolveCardPlay({
      card: multiCard,
      enemyHp: 4,
      enemyMaxHp: 46,
      enemyShield: 0,
      enemyStatus: emptyStatus(),
      adaptations: [],
      playerHp: 50,
      playerMaxHp: 56,
      playerShield: 0,
      playerAp: 3,
      playerStatus: emptyStatus(),
      profile: baseProfile,
    })
    assert.equal(resMulti.enemyHp, 0)
    assert.equal(resMulti.hitSteps.length, 1, 'Multi-hit should stop once enemy is defeated')
    assert.ok(resMulti.hitSteps[0].label.includes('击倒'))
    assert.equal(resMulti.enemyStatus.vulnerableTurns, 0, 'Should not apply vulnerable after multi-hit defeat')
  }

  // === 回归 06：灼烧先致死时不执行敌人意图、不误报死因 ===
  {
    const f3Charge =
      ENEMY_FLOORS[2].pattern.find((p) => p.label.includes('18')) ?? ENEMY_FLOORS[2].pattern[2]
    assert.ok(f3Charge && f3Charge.label.includes('18'), 'F3 should have an 18-damage charge intent')

    const burnFatalOut = resolveEnemyTurn({
      intent: f3Charge,
      enemyHp: 50,
      enemyShield: 0,
      enemyStatus: emptyStatus(),
      adaptations: [],
      playerHp: 2,
      playerShield: 0,
      playerStatus: { ...emptyStatus(), burn: 2, burnTurns: 1 },
    })
    assert.equal(burnFatalOut.playerHp, 0)
    assert.equal(burnFatalOut.enemyActed, false, 'Enemy must not act when player dies to burn first')
    assert.equal(burnFatalOut.playerDefeatSource, 'burn', 'Defeat source must be burn')
    assert.ok(
      burnFatalOut.popups.some((p) => p.target === 'player' && p.text.includes('🔥-2')),
      'Should emit burn damage popup',
    )
    assert.ok(
      burnFatalOut.popups.every((p) => !p.text.includes('-18')),
      'Should not emit enemy charge damage popup',
    )

    const intentFatalOut = resolveEnemyTurn({
      intent: f3Charge,
      enemyHp: 50,
      enemyShield: 0,
      enemyStatus: emptyStatus(),
      adaptations: [],
      playerHp: 10,
      playerShield: 0,
      playerStatus: emptyStatus(),
    })
    assert.equal(intentFatalOut.playerHp, 0)
    assert.equal(intentFatalOut.enemyActed, true, 'Enemy should act when player survives burn step')
    assert.equal(intentFatalOut.playerDefeatSource, 'enemy_intent', 'Defeat source must be enemy_intent')
  }

  console.log('ALL FRONTEND COMBAT REGRESSION TESTS PASSED (Bug 01 / 03 / 05 / 06)')
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true })
}
