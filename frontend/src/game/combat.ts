import type {
  AtomicEffect,
  CombatEntityStatus,
  EnemyAdaptation,
  EnemyIntent,
  PlayerProfile,
  SynthesizedCard,
} from '../types/game'

export function emptyStatus(): CombatEntityStatus {
  return {
    burn: 0,
    burnTurns: 0,
    poison: 0,
    poisonTurns: 0,
    vulnerableTurns: 0,
    weakenTurns: 0,
    stunned: false,
    delayBlastDamage: 0,
    delayBlastTurns: 0,
    delayBlastJustApplied: false,
    reflectPct: 0,
  }
}

export function formatEffectShort(eff: AtomicEffect): string {
  switch (eff.type) {
    case 'damage':
      return `⚔${eff.value}`
    case 'multi_hit':
      return `⚔${eff.value}×${eff.hits}`
    case 'shield':
      return `🛡+${eff.value}`
    case 'heal':
      return `💚+${eff.value}`
    case 'burn':
      return `🔥${eff.value}/${eff.turns}T`
    case 'poison':
      return `☠${eff.value}/${eff.turns}T`
    case 'delay_blast':
      return `⏳${eff.value}(${eff.turns}T)`
    case 'stun':
      return `⚡眩晕`
    case 'vampiric':
      return `🩸${eff.value}`
    case 'vulnerable':
      return `💔易伤${eff.turns}T`
    case 'weaken':
      return `🥀虚弱${eff.turns}T`
    case 'cleanse':
      return `✨净化`
    case 'ap_gain':
      return `💎+${eff.value}AP`
    case 'reflect':
      return `🪞反制${eff.value}%`
    case 'copy_intent':
      return `👁洞察+${eff.value}`
    case 'execute':
      return `💀斩杀${eff.value}`
  }
}

export function describeEffectDetail(eff: AtomicEffect): { tag: string; detail: string } {
  const tag = formatEffectShort(eff)
  switch (eff.type) {
    case 'damage':
      return { tag, detail: `对敌方造成 ${eff.value} 点直接伤害` }
    case 'multi_hit':
      return {
        tag,
        detail: `连续攻击 ${eff.hits} 次，每次 ${eff.value} 点（总计 ${eff.value * eff.hits} 伤害）`,
      }
    case 'shield':
      return { tag, detail: `自身获得 ${eff.value} 点护盾，抵挡本回合敌方伤害` }
    case 'heal':
      return { tag, detail: `立即直接回复自身 ${eff.value} 点生命值` }
    case 'burn':
      return {
        tag,
        detail: `施加灼烧：每回合末造成 ${eff.value} 点伤害，持续 ${eff.turns || 2} 回合`,
      }
    case 'poison':
      return {
        tag,
        detail: `施加剧毒：每回合末扣除 ${eff.value} 点生命，持续 ${eff.turns || 3} 回合`,
      }
    case 'delay_blast':
      return {
        tag,
        detail: `延迟爆破：本回合蓄能，${eff.turns || 1} 回合后引爆造成 ${eff.value} 点伤害`,
      }
    case 'stun':
      return { tag, detail: '使敌方眩晕，直接跳过其下一次攻击行动' }
    case 'vampiric':
      return { tag, detail: `造成 ${eff.value} 点伤害，并将约 55% 转化为自身回血` }
    case 'vulnerable':
      return {
        tag,
        detail: `使敌方易伤 ${eff.turns || 2} 回合（期间受到伤害提高 35%）`,
      }
    case 'weaken':
      return {
        tag,
        detail: `使敌方虚弱 ${eff.turns || 2} 回合（期间攻击伤害降低 28%）`,
      }
    case 'cleanse':
      return { tag, detail: '立即清除自身全部灼烧、剧毒与虚弱状态' }
    case 'ap_gain':
      return { tag, detail: `立刻恢复 +${eff.value} 点行动点（AP）` }
    case 'reflect':
      return {
        tag,
        detail: `下回合将敌方来袭伤害的 ${eff.value}% 原路反噬给敌方`,
      }
    case 'copy_intent':
      return {
        tag,
        detail: `洞察敌方意图：造成 ${eff.value} 基础伤 + 敌方当前意图威力的 75%`,
      }
    case 'execute':
      return {
        tag,
        detail: `斩杀技：基础 ${eff.value} 伤，敌方已损血越多额外增伤最高 +85%`,
      }
  }
}

export interface MultiHitStep {
  damage: number
  enemyHpAfter: number
  enemyShieldAfter: number
  color: string
  label: string
}

export interface CardPlayOutcome {
  enemyHp: number
  enemyShield: number
  enemyStatus: CombatEntityStatus
  playerHp: number
  playerShield: number
  playerAp: number
  playerStatus: CombatEntityStatus
  totalDamageDealt: number
  healDone: number
  shieldGained: number
  thornsTaken: number
  popups: { target: 'enemy' | 'player'; text: string; color: string }[]
  hitSteps: MultiHitStep[]
  updatedProfile: PlayerProfile
}

export function resolveCardPlay(params: {
  card: SynthesizedCard
  enemyHp: number
  enemyMaxHp?: number
  enemyShield: number
  enemyStatus: CombatEntityStatus
  enemyIntentValue?: number
  adaptations: EnemyAdaptation[]
  playerHp: number
  playerMaxHp: number
  playerShield: number
  playerAp: number
  playerStatus: CombatEntityStatus
  profile: PlayerProfile
  random?: () => number
}): CardPlayOutcome {
  let enemyHp = params.enemyHp
  let enemyShield = params.enemyShield
  const enemyStatus = { ...params.enemyStatus }
  let playerHp = params.playerHp
  let playerShield = params.playerShield
  let playerAp = Math.max(0, params.playerAp - params.card.ap_cost)
  const playerStatus = { ...params.playerStatus }
  const popups: { target: 'enemy' | 'player'; text: string; color: string }[] = []
  const hitSteps: MultiHitStep[] = []
  const rng = params.random ?? Math.random

  const burstResist =
    params.adaptations.find((a) => a.stat_type === 'burst_resist')?.value ?? 0
  const dotResist =
    params.adaptations.find((a) => a.stat_type === 'dot_resist')?.value ?? 0
  const ctrlResist =
    params.adaptations.find((a) => a.stat_type === 'control_resist')?.value ?? 0
  const thorns = params.adaptations.find((a) => a.stat_type === 'thorns')?.value ?? 0

  let totalDamageDealt = 0
  let healDone = 0
  let shieldGained = 0
  let enemyDefeated = enemyHp <= 0
  let defeatPopupPushed = false

  const markDefeatIfNeeded = () => {
    if (enemyHp <= 0 && !enemyDefeated) {
      enemyDefeated = true
      if (!defeatPopupPushed) {
        defeatPopupPushed = true
        popups.push({ target: 'enemy', text: `💥击倒!`, color: '#fde047' })
      }
    }
  }

  const applyDamageToEnemy = (rawDmg: number, isDirect: boolean): number => {
    let dmg = rawDmg
    if (enemyStatus.vulnerableTurns > 0) dmg = Math.round(dmg * 1.35)
    if (playerStatus.weakenTurns > 0) dmg = Math.round(dmg * 0.75)
    if (isDirect && burstResist > 0) dmg = Math.max(1, Math.round(dmg * (1 - burstResist)))

    const absorbed = Math.min(enemyShield, dmg)
    enemyShield -= absorbed
    const hpDmg = dmg - absorbed
    enemyHp = Math.max(0, enemyHp - hpDmg)
    totalDamageDealt += hpDmg + absorbed
    return hpDmg + absorbed
  }

  for (const eff of params.card.effects) {
    // 敌人已被本卡前面的效果击倒时，跳过所有剩余对敌方生效的伤害/异常/减益，保留自身增益
    if (enemyDefeated && eff.target !== 'self') {
      continue
    }
    switch (eff.type) {
      case 'damage': {
        const dealt = applyDamageToEnemy(eff.value, true)
        popups.push({ target: 'enemy', text: `-${dealt}`, color: '#fef08a' })
        markDefeatIfNeeded()
        break
      }
      case 'multi_hit': {
        for (let i = 0; i < eff.hits; i++) {
          if (enemyDefeated) break
          const dealt = applyDamageToEnemy(eff.value, true)
          const killedNow = enemyHp <= 0
          hitSteps.push({
            damage: dealt,
            enemyHpAfter: enemyHp,
            enemyShieldAfter: enemyShield,
            color: '#fde047',
            label: killedNow
              ? `-${dealt} 击倒!`
              : i === eff.hits - 1
                ? `-${dealt} (${eff.hits}连)`
                : `-${dealt}`,
          })
          if (killedNow) {
            enemyDefeated = true
            defeatPopupPushed = true
            break
          }
        }
        break
      }
      case 'vampiric': {
        const dealt = applyDamageToEnemy(eff.value, true)
        const heal = Math.max(2, Math.round(dealt * 0.55))
        playerHp = Math.min(params.playerMaxHp, playerHp + heal)
        healDone += heal
        popups.push({ target: 'enemy', text: `-${dealt}`, color: '#e879f9' })
        popups.push({ target: 'player', text: `+${heal} HP`, color: '#4ade80' })
        markDefeatIfNeeded()
        break
      }
      case 'shield': {
        playerShield += eff.value
        shieldGained += eff.value
        popups.push({ target: 'player', text: `+${eff.value} 🛡`, color: '#38bdf8' })
        break
      }
      case 'heal': {
        const before = playerHp
        playerHp = Math.min(params.playerMaxHp, playerHp + eff.value)
        const actual = Math.max(0, playerHp - before)
        healDone += eff.value
        popups.push({
          target: 'player',
          text: actual > 0 ? `💚+${actual} HP` : `💚满血`,
          color: '#4ade80',
        })
        break
      }
      case 'burn': {
        const val = Math.max(1, Math.round(eff.value * (1 - dotResist)))
        enemyStatus.burn += val
        enemyStatus.burnTurns = Math.max(enemyStatus.burnTurns, eff.turns || 2)
        popups.push({ target: 'enemy', text: `🔥灼烧+${val}`, color: '#fb923c' })
        break
      }
      case 'poison': {
        const val = Math.max(1, Math.round(eff.value * (1 - dotResist)))
        enemyStatus.poison += val
        enemyStatus.poisonTurns = Math.max(enemyStatus.poisonTurns, eff.turns || 3)
        popups.push({ target: 'enemy', text: `☠剧毒+${val}`, color: '#a3e635' })
        break
      }
      case 'delay_blast': {
        enemyStatus.delayBlastDamage += eff.value
        enemyStatus.delayBlastTurns = Math.max(1, eff.turns || 1)
        enemyStatus.delayBlastJustApplied = true
        popups.push({
          target: 'enemy',
          text: `⏳定时 ${eff.value}(${enemyStatus.delayBlastTurns}T后)`,
          color: '#facc15',
        })
        break
      }
      case 'stun': {
        // 严格按抗控概率免疫眩晕（无隐藏阈值），易伤/虚弱保持稳定触发
        if (ctrlResist > 0 && rng() < ctrlResist) {
          popups.push({ target: 'enemy', text: `免晕抵抗`, color: '#94a3b8' })
        } else {
          enemyStatus.stunned = true
          popups.push({ target: 'enemy', text: `⚡眩晕!`, color: '#fde047' })
        }
        break
      }
      case 'vulnerable': {
        enemyStatus.vulnerableTurns += eff.turns || 2
        popups.push({ target: 'enemy', text: `💔易伤`, color: '#f472b6' })
        break
      }
      case 'weaken': {
        enemyStatus.weakenTurns += eff.turns || 2
        popups.push({ target: 'enemy', text: `🥀虚弱`, color: '#a78bfa' })
        break
      }
      case 'cleanse': {
        playerStatus.burn = 0
        playerStatus.burnTurns = 0
        playerStatus.poison = 0
        playerStatus.poisonTurns = 0
        playerStatus.weakenTurns = 0
        popups.push({ target: 'player', text: `✨净化`, color: '#fef08a' })
        break
      }
      case 'ap_gain': {
        playerAp += eff.value
        popups.push({ target: 'player', text: `+${eff.value} AP`, color: '#67e8f9' })
        break
      }
      case 'reflect': {
        playerStatus.reflectPct = Math.max(playerStatus.reflectPct, Math.min(100, eff.value || 70))
        popups.push({ target: 'player', text: `🪞反制 ${playerStatus.reflectPct}%`, color: '#e879f9' })
        break
      }
      case 'copy_intent': {
        const intentBonus = Math.max(4, Math.round((params.enemyIntentValue ?? 10) * 0.75))
        const dealt = applyDamageToEnemy(eff.value + intentBonus, true)
        popups.push({ target: 'enemy', text: `👁洞察 -${dealt}`, color: '#f43f5e' })
        markDefeatIfNeeded()
        break
      }
      case 'execute': {
        const maxHp = Math.max(1, params.enemyMaxHp ?? 60)
        const missingRatio = Math.max(0, Math.min(1, 1 - enemyHp / maxHp))
        const scaled = Math.round(eff.value * (1 + missingRatio * 0.85))
        const dealt = applyDamageToEnemy(scaled, true)
        popups.push({ target: 'enemy', text: `💀斩杀 -${dealt}`, color: '#fde047' })
        markDefeatIfNeeded()
        break
      }
    }
  }

  let thornsTaken = 0
  if (thorns > 0 && totalDamageDealt > 0) {
    thornsTaken = Math.round(thorns)
    const absorbed = Math.min(playerShield, thornsTaken)
    playerShield -= absorbed
    playerHp = Math.max(0, playerHp - (thornsTaken - absorbed))
    popups.push({ target: 'player', text: `🌵反刺 -${thornsTaken}`, color: '#fda4af' })
  }

  // 更新玩家画像
  const nextStyleCounts = { ...params.profile.style_counts }
  for (const tag of params.card.style_tags) {
    nextStyleCounts[tag] = (nextStyleCounts[tag] ?? 0) + 1
  }
  const nextElemCounts = { ...params.profile.element_counts }
  for (const tok of params.card.source_tokens) {
    nextElemCounts[tok] = (nextElemCounts[tok] ?? 0) + 1
  }
  const totalPlayed = params.profile.cards_played + 1
  const nextAvgAp =
    (params.profile.avg_ap_spent * params.profile.cards_played + params.card.ap_cost) / totalPlayed

  return {
    enemyHp,
    enemyShield,
    enemyStatus,
    playerHp,
    playerShield,
    playerAp,
    playerStatus,
    totalDamageDealt,
    healDone,
    shieldGained,
    thornsTaken,
    popups,
    hitSteps,
    updatedProfile: {
      ...params.profile,
      style_counts: nextStyleCounts,
      element_counts: nextElemCounts,
      cards_played: totalPlayed,
      avg_ap_spent: Number(nextAvgAp.toFixed(2)),
    },
  }
}

export interface TurnEndOutcome {
  enemyHp: number
  enemyShield: number
  enemyStatus: CombatEntityStatus
  playerHp: number
  playerShield: number
  playerStatus: CombatEntityStatus
  enemyActed: boolean
  playerDefeatSource: 'burn' | 'enemy_intent' | null
  popups: { target: 'enemy' | 'player'; text: string; color: string }[]
}

export function resolveEnemyTurn(params: {
  intent: EnemyIntent
  enemyHp: number
  enemyShield: number
  enemyStatus: CombatEntityStatus
  adaptations: EnemyAdaptation[]
  playerHp: number
  playerShield: number
  playerStatus: CombatEntityStatus
}): TurnEndOutcome {
  let enemyHp = params.enemyHp
  let enemyShield = 0 // 敌人旧护盾回合初清空
  const enemyStatus = { ...params.enemyStatus }
  let playerHp = params.playerHp
  let playerShield = params.playerShield
  const playerStatus = { ...params.playerStatus }
  let enemyActed = false
  let playerDefeatSource: 'burn' | 'enemy_intent' | null = null
  const popups: { target: 'enemy' | 'player'; text: string; color: string }[] = []

  // 1. 结算敌方身上的延迟爆破 / 灼烧 / 剧毒
  if (enemyStatus.delayBlastTurns > 0) {
    if (enemyStatus.delayBlastJustApplied) {
      // 本回合刚挂上的延迟爆破先蓄能，下回合末才开始倒数引爆
      enemyStatus.delayBlastJustApplied = false
      popups.push({
        target: 'enemy',
        text: `⏳蓄能(${enemyStatus.delayBlastTurns}T)`,
        color: '#fde047',
      })
    } else {
      enemyStatus.delayBlastTurns -= 1
      if (enemyStatus.delayBlastTurns === 0 && enemyStatus.delayBlastDamage > 0) {
        const dmg = enemyStatus.delayBlastDamage
        enemyHp = Math.max(0, enemyHp - dmg)
        enemyStatus.delayBlastDamage = 0
        popups.push({ target: 'enemy', text: `⏳引爆 -${dmg}`, color: '#fde047' })
      }
    }
  }
  if (enemyStatus.burnTurns > 0 && enemyStatus.burn > 0 && enemyHp > 0) {
    const dmg = enemyStatus.burn
    enemyHp = Math.max(0, enemyHp - dmg)
    enemyStatus.burnTurns -= 1
    if (enemyStatus.burnTurns === 0) enemyStatus.burn = 0
    popups.push({ target: 'enemy', text: `🔥-${dmg}`, color: '#fb923c' })
  }
  if (enemyStatus.poisonTurns > 0 && enemyStatus.poison > 0 && enemyHp > 0) {
    const dmg = enemyStatus.poison
    enemyHp = Math.max(0, enemyHp - dmg)
    enemyStatus.poisonTurns -= 1
    if (enemyStatus.poisonTurns === 0) enemyStatus.poison = 0
    popups.push({ target: 'enemy', text: `☠-${dmg}`, color: '#a3e635' })
  }

  // 2. 先结算玩家本回合已有的异常与减益递减，避免敌方刚挂上的新减益当回合被立刻多扣 1 回合
  if (playerStatus.burnTurns > 0 && playerStatus.burn > 0 && playerHp > 0) {
    playerHp = Math.max(0, playerHp - playerStatus.burn)
    playerStatus.burnTurns -= 1
    popups.push({ target: 'player', text: `🔥-${playerStatus.burn}`, color: '#fb923c' })
    if (playerStatus.burnTurns === 0) playerStatus.burn = 0
    if (playerHp <= 0) playerDefeatSource = 'burn'
  }
  if (playerStatus.weakenTurns > 0) playerStatus.weakenTurns -= 1

  // 3. 若敌人未死亡且未被眩晕，严格按结构化意图执行本回合动作（预告与结算 100% 一致）
  if (enemyHp > 0 && playerHp > 0) {
    if (enemyStatus.stunned) {
      enemyStatus.stunned = false
      popups.push({ target: 'enemy', text: `⚡眩晕跳过`, color: '#fde047' })
    } else {
      enemyActed = true
      const shieldBreak =
        params.adaptations.find((a) => a.stat_type === 'shield_break')?.value ?? 0

      // 优先读取结构化字段，兼容未传 damage/shield 的旧格式意图
      const intentShield =
        params.intent.shield ?? (params.intent.kind === 'defend' ? params.intent.value : 0)
      const basePerHit =
        typeof params.intent.damage === 'number'
          ? params.intent.damage
          : params.intent.kind === 'defend'
            ? Math.max(4, Math.round(params.intent.value * 0.6))
            : params.intent.value
      const hits = Math.max(1, params.intent.hits ?? 1)

      if (intentShield > 0) {
        enemyShield += intentShield
        popups.push({ target: 'enemy', text: `+${intentShield} 🛡`, color: '#38bdf8' })
      }

      if (params.intent.kind === 'debuff') {
        const debuffType = params.intent.debuff ?? 'burn'
        if (debuffType === 'weaken') {
          const turns = params.intent.debuffTurns ?? 2
          playerStatus.weakenTurns += turns
          popups.push({ target: 'player', text: `🥀受虚弱(${turns}T)`, color: '#a78bfa' })
        } else {
          const burnVal = params.intent.debuffValue ?? 2
          const burnTurns = params.intent.debuffTurns ?? 2
          playerStatus.burn += burnVal
          playerStatus.burnTurns = Math.max(playerStatus.burnTurns, burnTurns)
          popups.push({ target: 'player', text: `🔥受灼烧(${burnVal}/${burnTurns}T)`, color: '#fb923c' })
        }
      }

      if (basePerHit > 0) {
        const perHit =
          enemyStatus.weakenTurns > 0 ? Math.round(basePerHit * 0.72) : basePerHit
        let totalIncoming = perHit * hits

        if (playerStatus.reflectPct > 0 && totalIncoming > 0) {
          const bounced = Math.max(2, Math.round((totalIncoming * playerStatus.reflectPct) / 100))
          enemyHp = Math.max(0, enemyHp - bounced)
          popups.push({ target: 'enemy', text: `🪞反制 -${bounced}`, color: '#e879f9' })
          totalIncoming = Math.max(0, totalIncoming - bounced)
          playerStatus.reflectPct = 0
        }

        if (totalIncoming > 0) {
          const directPierce = shieldBreak > 0 ? Math.round(totalIncoming * shieldBreak) : 0
          const normalPart = totalIncoming - directPierce
          const absorbed = Math.min(playerShield, normalPart)
          playerShield -= absorbed
          const totalHpLoss = normalPart - absorbed + directPierce
          playerHp = Math.max(0, playerHp - totalHpLoss)
          if (playerHp <= 0 && !playerDefeatSource) playerDefeatSource = 'enemy_intent'
          popups.push({
            target: 'player',
            text: hits > 1 && totalHpLoss === perHit * hits ? `-${perHit}×${hits}` : `-${totalHpLoss}`,
            color: '#f43f5e',
          })
        }
      }
    }
  }

  if (enemyStatus.vulnerableTurns > 0) enemyStatus.vulnerableTurns -= 1
  if (enemyStatus.weakenTurns > 0) enemyStatus.weakenTurns -= 1

  // 玩家护盾每回合清零
  playerShield = 0

  return {
    enemyHp,
    enemyShield,
    enemyStatus,
    playerHp,
    playerShield,
    playerStatus,
    enemyActed,
    playerDefeatSource,
    popups,
  }
}
