import * as fireball from 'pixelfx/fx/fire/fireball'
import * as flamePillar from 'pixelfx/fx/fire/flame-pillar'
import * as fireTornado from 'pixelfx/fx/fire/fire-tornado'
import * as bigExplosion from 'pixelfx/fx/explosions/big-explosion'
import * as smallExplosion from 'pixelfx/fx/explosions/small-explosion'
import * as plasmaExplosion from 'pixelfx/fx/explosions/plasma-explosion'
import * as frostNova from 'pixelfx/fx/ice/frost-nova'
import * as iceLance from 'pixelfx/fx/ice/ice-lance'
import * as iceShatter from 'pixelfx/fx/ice/ice-shatter'
import * as blizzardVortex from 'pixelfx/fx/ice/blizzard-vortex'
import * as lightningStrike from 'pixelfx/fx/lightning/lightning-strike'
import * as chainLightning from 'pixelfx/fx/lightning/chain-lightning'
import * as arcaneBeam from 'pixelfx/fx/arcane/arcane-beam'
import * as arcaneOrb from 'pixelfx/fx/arcane/arcane-orb'
import * as timeStop from 'pixelfx/fx/arcane/time-stop'
import * as starFall from 'pixelfx/fx/arcane/star-fall'
import * as divineShield from 'pixelfx/fx/holy/divine-shield'
import * as blackHole from 'pixelfx/fx/shadow/black-hole'
import * as poisonCloud from 'pixelfx/fx/nature/poison-cloud'

export type VfxPlacementMode =
  | 'caster_beam'
  | 'projectile'
  | 'target_ground'
  | 'target_center'

export interface VfxPlacementMeta {
  mod: unknown
  mode: VfxPlacementMode
  offsetX?: number
  offsetY?: number
  impactVfxId?: string
}

export const PIXELFX_REGISTRY: Record<string, VfxPlacementMeta> = {
  'fire/fireball': {
    mod: fireball,
    mode: 'projectile',
    impactVfxId: 'explosions/small-explosion',
  },
  'fire/flame-pillar': { mod: flamePillar, mode: 'target_ground' },
  'fire/fire-tornado': { mod: fireTornado, mode: 'target_ground' },
  'explosions/big-explosion': { mod: bigExplosion, mode: 'target_ground' },
  'explosions/small-explosion': { mod: smallExplosion, mode: 'target_ground' },
  'explosions/plasma-explosion': { mod: plasmaExplosion, mode: 'target_center', offsetY: -16 },
  'ice/frost-nova': { mod: frostNova, mode: 'target_ground' },
  'ice/ice-lance': {
    mod: iceLance,
    mode: 'projectile',
    impactVfxId: 'ice/ice-shatter',
  },
  'ice/ice-shatter': { mod: iceShatter, mode: 'target_ground' },
  'ice/blizzard-vortex': { mod: blizzardVortex, mode: 'target_ground' },
  'lightning/lightning-strike': { mod: lightningStrike, mode: 'target_ground' },
  'lightning/chain-lightning': { mod: chainLightning, mode: 'caster_beam', offsetX: 12 },
  'arcane/arcane-beam': { mod: arcaneBeam, mode: 'caster_beam', offsetX: 2 },
  'arcane/arcane-orb': {
    mod: arcaneOrb,
    mode: 'projectile',
    offsetY: 52,
    impactVfxId: 'explosions/plasma-explosion',
  },
  'arcane/time-stop': { mod: timeStop, mode: 'target_ground', offsetY: -10 },
  'arcane/star-fall': { mod: starFall, mode: 'target_ground' },
  'holy/divine-shield': { mod: divineShield, mode: 'target_ground' },
  'shadow/black-hole': { mod: blackHole, mode: 'target_ground', offsetY: -12 },
  'nature/poison-cloud': { mod: poisonCloud, mode: 'target_ground' },
}

export function resolveFxMeta(vfxId: string): VfxPlacementMeta {
  return PIXELFX_REGISTRY[vfxId] ?? PIXELFX_REGISTRY['explosions/plasma-explosion']
}
