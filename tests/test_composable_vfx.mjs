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

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-vfx-test-'))
const outFile = path.join(tmpDir, 'bundle.mjs')

try {
  await esbuild.build({
    stdin: {
      contents: `
        export * from './frontend/src/vfx/composableRecipe.ts';
        export { createRegistry } from './frontend/src/vfx/anormal/assets/registry.js';
        export { renderClip } from './frontend/src/vfx/anormal/core/pipeline.js';
        export { bakeClipAudio } from './frontend/src/vfx/anormal/audio/clip-audio.js';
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
  const {
    buildCardComposableSpec,
    buildForgeBurstSpec,
    buildBossHeavySpec,
    createRegistry,
    renderClip,
    bakeClipAudio,
  } = mod

  const sampleCards = [
    {
      label: '1AP Ribbon (火+风)',
      card: {
        id: 'c1', name: '烈焰风暴', flavor: '', source_tokens: ['火', '风'],
        effects: [{ type: 'damage', value: 9, turns: 0, hits: 1, target: 'enemy' }, { type: 'burn', value: 3, turns: 2, hits: 1, target: 'enemy' }],
        ap_cost: 1, power_score: 86, balance_note: '', vfx_id: 'fire/fire-tornado',
        palette: ['#1c0710', '#a8241d', '#ff9524', '#fffbe0'], style_tags: ['burst', 'dot'], engine_mode: 'offline',
      },
      expectedAnchor: 'enemy',
    },
    {
      label: '2AP Beam (折射+棱镜)',
      card: {
        id: 'c2', name: '虹光射线', flavor: '', source_tokens: ['折射', '棱镜'],
        effects: [{ type: 'damage', value: 15, turns: 0, hits: 1, target: 'enemy' }],
        ap_cost: 2, power_score: 88, balance_note: '', vfx_id: 'arcane/arcane-beam',
        palette: ['#070418', '#2c6fe0', '#45dcff', '#ffffff'], style_tags: ['burst'], engine_mode: 'llm',
      },
      expectedAnchor: 'span',
    },
    {
      label: '2AP Projectile (旋核+冰)',
      card: {
        id: 'c3', name: '极霜冻核', flavor: '', source_tokens: ['旋核', '冰'],
        effects: [{ type: 'multi_hit', value: 5, turns: 0, hits: 3, target: 'enemy' }],
        ap_cost: 2, power_score: 82, balance_note: '', vfx_id: 'arcane/arcane-orb',
        palette: ['#061126', '#1a5596', '#68e1ff', '#ffffff'], style_tags: ['burst'], engine_mode: 'offline',
      },
      expectedAnchor: 'span',
    },
    {
      label: '3AP BlackHole (虚空+重力)',
      card: {
        id: 'c4', name: '奇点坍缩', flavor: '', source_tokens: ['虚空', '重力'],
        effects: [{ type: 'vampiric', value: 14, turns: 0, hits: 1, target: 'enemy' }],
        ap_cost: 3, power_score: 91, balance_note: '', vfx_id: 'shadow/black-hole',
        palette: ['#05010d', '#4f127a', '#e64292', '#fff0fa'], style_tags: ['sustain'], engine_mode: 'offline',
      },
      expectedAnchor: 'enemy',
    },
    {
      label: '3AP DimensionalSlash (冰+时间)',
      card: {
        id: 'c5', name: '绝对零刻', flavor: '', source_tokens: ['冰', '时间'],
        effects: [{ type: 'damage', value: 14, turns: 0, hits: 1, target: 'enemy' }, { type: 'stun', value: 1, turns: 1, hits: 1, target: 'enemy' }],
        ap_cost: 3, power_score: 85, balance_note: '', vfx_id: 'arcane/time-stop',
        palette: ['#061126', '#1a5596', '#68e1ff', '#ffffff'], style_tags: ['control'], engine_mode: 'offline',
      },
      expectedAnchor: 'enemy',
    },
    {
      label: 'Self Emitter (甘露+风)',
      card: {
        id: 'c6', name: '春风化雨', flavor: '', source_tokens: ['甘露', '风'],
        effects: [{ type: 'heal', value: 9, turns: 0, hits: 1, target: 'self' }, { type: 'cleanse', value: 1, turns: 0, hits: 1, target: 'self' }],
        ap_cost: 1, power_score: 80, balance_note: '', vfx_id: 'holy/divine-shield',
        palette: ['#04120f', '#145a4a', '#4fd1ae', '#f4fffb'], style_tags: ['sustain'], engine_mode: 'offline',
      },
      expectedAnchor: 'self',
    },
  ]

  const registry = createRegistry([])
  const layerCache = new Map()

  const runSpec = (label, spec) => {
    for (const cp of spec.customPalettes || []) {
      registry.register('palette', { ...cp, custom: true })
    }
    const t0 = performance.now()
    const rendered = renderClip(spec.project, registry, layerCache)
    const ms = Math.round((performance.now() - t0) * 10) / 10
    let nonZeroPixels = 0
    for (const fr of rendered.frames) {
      for (let i = 3; i < fr.front.length; i += 4) {
        if (fr.front[i] > 0 || fr.back[i] > 0) nonZeroPixels++
      }
    }
    assert.ok(rendered.frames.length >= 12, `${label} frameCount too low`)
    assert.ok(nonZeroPixels > 500, `${label} rendered blank pixels (${nonZeroPixels})`)

    const audio = bakeClipAudio(rendered, spec.project, registry, { includePeaks: false })
    assert.equal(audio.sampleRate, 44100, `${label} unexpected sampleRate`)
    assert.equal(audio.wetL.length, audio.wetR.length, `${label} stereo length mismatch`)
    assert.ok(audio.wetL.length > 44100 * 0.8, `${label} audio clip too short`)

    let peak = 0
    let sumSq = 0
    for (let i = 0; i < audio.wetL.length; i++) {
      const vl = audio.wetL[i]
      const vr = audio.wetR[i]
      assert.ok(Number.isFinite(vl) && Number.isFinite(vr), `${label} non-finite PCM sample at ${i}`)
      const a = Math.max(Math.abs(vl), Math.abs(vr))
      if (a > peak) peak = a
      sumSq += (vl * vl + vr * vr) * 0.5
    }
    const rms = Math.sqrt(sumSq / audio.wetL.length)
    assert.ok(peak >= 0.06, `${label} audio is nearly silent (peak=${peak.toFixed(4)})`)
    assert.ok(peak <= 0.96, `${label} audio exceeds limiter ceiling (peak=${peak.toFixed(4)})`)
    assert.ok(rms >= 0.004, `${label} audio RMS too low (rms=${rms.toFixed(4)})`)

    const audioMs = Math.round(audio.bakeMs * 10) / 10
    console.log(
      `[PASS] ${label} | ${rendered.width}x${rendered.height}x${rendered.frameCount}f | vfx=${ms}ms | dsp=${audioMs}ms | dur=${audio.durationSec.toFixed(2)}s | peak=${peak.toFixed(2)} | rms=${rms.toFixed(3)}`,
    )
  }

  for (const item of sampleCards) {
    const spec = buildCardComposableSpec(item.card)
    assert.equal(spec.anchor, item.expectedAnchor, `${item.label} anchor mismatch`)
    runSpec(item.label, spec)
  }

  runSpec('ForgeBurst (高分/3AP)', buildForgeBurstSpec(sampleCards[3].card))
  runSpec('BossHeavy (Mirror Twins)', buildBossHeavySpec('twins'))
  runSpec('BossHeavy (Rule Architect)', buildBossHeavySpec('architect'))

  // 新增 5 套刀剑绝技白模独立映射与音画烘焙验收
  const swordCases = [
    {
      label: 'SwordArray (风+折射 裂空飞剑阵)',
      expectedBody: 'sword_array',
      card: {
        id: 'sw1', name: '裂空飞剑阵', flavor: '数道光剑齐射', source_tokens: ['风', '折射'],
        effects: [{ type: 'multi_hit', value: 4, turns: 0, hits: 3, target: 'enemy' }],
        ap_cost: 1, power_score: 84, balance_note: '', vfx_id: 'arcane/arcane-beam',
        palette: ['#042f2e', '#0d9488', '#2dd4bf', '#ffffff'], style_tags: ['burst'], engine_mode: 'offline',
      },
    },
    {
      label: 'IaiCrossSlash (圣光+风 圣辉居合斩)',
      expectedBody: 'iai_cross_slash',
      card: {
        id: 'sw2', name: '圣辉居合斩', flavor: '拔刀一瞬闪斩', source_tokens: ['圣光', '风'],
        effects: [{ type: 'damage', value: 11, turns: 0, hits: 1, target: 'enemy' }, { type: 'cleanse', value: 1, turns: 0, hits: 1, target: 'self' }],
        ap_cost: 1, power_score: 85, balance_note: '', vfx_id: 'arcane/arcane-beam',
        palette: ['#422006', '#d97706', '#fde047', '#ffffff'], style_tags: ['burst'], engine_mode: 'offline',
      },
    },
    {
      label: 'SkyGreatsword (圣光+重力 天降圣裁剑)',
      expectedBody: 'sky_greatsword',
      card: {
        id: 'sw3', name: '天降圣裁剑', flavor: '圣光巨剑天降', source_tokens: ['圣光', '重力'],
        effects: [{ type: 'damage', value: 17, turns: 0, hits: 1, target: 'enemy' }, { type: 'shield', value: 10, turns: 0, hits: 1, target: 'self' }],
        ap_cost: 3, power_score: 90, balance_note: '', vfx_id: 'explosions/big-explosion',
        palette: ['#422006', '#a855f7', '#fde047', '#ffffff'], style_tags: ['burst'], engine_mode: 'offline',
      },
    },
    {
      label: 'BladeOrbitGuard (磁极+风 旋风磁剑轮)',
      expectedBody: 'blade_orbit_guard',
      card: {
        id: 'sw4', name: '旋风磁剑轮', flavor: '飞剑环绕护盾', source_tokens: ['磁极', '风'],
        effects: [{ type: 'shield', value: 10, turns: 0, hits: 1, target: 'self' }, { type: 'reflect', value: 65, turns: 1, hits: 1, target: 'self' }],
        ap_cost: 2, power_score: 86, balance_note: '', vfx_id: 'holy/divine-shield',
        palette: ['#0f172a', '#0284c7', '#34d399', '#ffffff'], style_tags: ['defense'], engine_mode: 'offline',
      },
    },
    {
      label: 'CorrodeCleave (生锈+风 蚀风锈刃)',
      expectedBody: 'corrode_cleave',
      card: {
        id: 'sw5', name: '蚀风锈刃', flavor: '锈粉化作毒刃', source_tokens: ['生锈', '风'],
        effects: [{ type: 'poison', value: 4, turns: 3, hits: 1, target: 'enemy' }, { type: 'weaken', value: 1, turns: 1, hits: 1, target: 'enemy' }],
        ap_cost: 1, power_score: 83, balance_note: '', vfx_id: 'nature/poison-cloud',
        palette: ['#1c1917', '#78350f', '#84cc16', '#fef08a'], style_tags: ['dot'], engine_mode: 'offline',
      },
    },
  ]

  for (const sc of swordCases) {
    const spec = buildCardComposableSpec(sc.card)
    assert.equal(spec.project.layers[0]?.bodyId, sc.expectedBody, `${sc.label} bodyId mismatch`)
    runSpec(sc.label, spec)
  }

  console.log('ALL ANORMAL-VFX-PIX COMPOSABLE VFX + DSP AUDIO BAKE TESTS PASSED (14/14)')
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true })
}
