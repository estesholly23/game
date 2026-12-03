import type { EnemyTemplate } from '../types/game'

export type PixelMatrix = string[]
export type PixelPalette = Record<string, string>

export type HeroPose = 'idle' | 'channel' | 'windup' | 'cast_attack' | 'cast_buff' | 'hurt'
export type EnemyPose = 'idle' | 'windup' | 'attack' | 'defend' | 'hurt' | 'defeat'

export interface SpriteRenderOpts {
  flash?: boolean
  accentColor?: string
  scaleX?: number
  scaleY?: number
  alpha?: number
  /** 0..1 敌人击倒时的像素逐块上飘崩解进度 */
  dissolve?: number
}

export function drawPixelSprite(
  ctx: CanvasRenderingContext2D,
  rows: PixelMatrix,
  palette: PixelPalette,
  centerX: number,
  groundY: number,
  flashOrOpts: boolean | SpriteRenderOpts = false,
): void {
  const opts: SpriteRenderOpts =
    typeof flashOrOpts === 'boolean' ? { flash: flashOrOpts } : flashOrOpts
  const flash = Boolean(opts.flash)
  const scaleX = opts.scaleX ?? 1
  const scaleY = opts.scaleY ?? 1
  const alpha = opts.alpha ?? 1
  const dissolve = opts.dissolve ?? 0

  const h = rows.length
  const w = rows[0]?.length ?? 0
  if (h === 0 || w === 0 || alpha <= 0.01) return

  ctx.save()
  ctx.globalAlpha *= alpha
  ctx.translate(Math.round(centerX), Math.round(groundY))
  if (scaleX !== 1 || scaleY !== 1) {
    ctx.scale(scaleX, scaleY)
  }

  const startX = -Math.floor(w / 2)
  const startY = -h

  for (let y = 0; y < h; y++) {
    const row = rows[y]
    for (let x = 0; x < row.length; x++) {
      const ch = row[x]
      if (ch === '.' || ch === ' ') continue

      let dx = 0
      let dy = 0
      if (dissolve > 0) {
        // 确定性伪随机哈希，控制每个像素的崩解阈值与飘散方向
        const hash = (((x * 37 + y * 91) ^ (x * 13)) & 255) / 255
        const rowBias = (h - 1 - y) / Math.max(1, h)
        const threshold = hash * 0.65 + rowBias * 0.35
        if (dissolve > threshold + 0.18) continue
        if (dissolve > threshold) {
          const lift = (dissolve - threshold) / 0.18
          dy = -Math.round(lift * 8)
          dx = Math.round((hash - 0.5) * lift * 6)
        }
      }

      const color = flash
        ? '#ffffff'
        : ch === 'A'
          ? (opts.accentColor ?? '#fde047')
          : palette[ch]
      if (!color) continue
      ctx.fillStyle = color
      ctx.fillRect(startX + x + dx, startY + y + dy, 1, 1)
    }
  }

  ctx.restore()
}

// =====================================================================
// 主角：炼金术师（22x22，朝右，'A' 为动态技能属性高亮色）
// =====================================================================
const HERO_IDLE: PixelMatrix[] = [
  [
    '......................',
    '........bbbb..........',
    '.......bBBBBb.........',
    '......bBBBBBBb........',
    '.....bBBBBBBBBb..g....',
    '....bbbbBBBBbb..gGg...',
    '......bDDDDDb...gg....',
    '......bDGGDDb...s.....',
    '......bDDDDDb...s.....',
    '.....bbRRRRRbb..s.....',
    '....bRRRRRRRRb..s.....',
    '....bRRGRRRGRb..s.....',
    '...bRRRRRRRRRRb.s.....',
    '...bRRRRRRRRRRb.s.....',
    '...bRRRbRRRbRRb.s.....',
    '....bb.bRRRb.bb.s.....',
    '.......bRRRb....s.....',
    '.......bDDDb....s.....',
    '.......bD.Db....s.....',
    '......bDD.DDb...s.....',
    '......bD...Db...s.....',
    '.....bbb...bbb..s.....',
  ],
  [
    '......................',
    '.......bbbb...........',
    '......bBBBBb..........',
    '.....bBBBBBBb....g....',
    '....bBBBBBBBBb..gAg...',
    '....bbbbBBBBbb..gg....',
    '......bDDDDDb...s.....',
    '......bDGGDDb...s.....',
    '......bDDDDDb...s.....',
    '.....bbRRRRRbb..s.....',
    '....bRRRRRRRRb..s.....',
    '....bRRGRRRGRb..s.....',
    '...bRRRRRRRRRRb.s.....',
    '...bRRRRRRRRRRb.s.....',
    '...bRRRbRRRbRRb.s.....',
    '....bb.bRRRb.bb.s.....',
    '.......bRRRb....s.....',
    '.......bDDDb....s.....',
    '.......bD.Db....s.....',
    '......bDD.DDb...s.....',
    '......bD...Db...s.....',
    '.....bbb...bbb..s.....',
  ],
]

// 合成中凝神聚光（2帧）
const HERO_CHANNEL: PixelMatrix[] = [
  [
    '...............A......',
    '........bbbb..AAA.....',
    '.......bBBBBb..A......',
    '......bBBBBBBb.g......',
    '.....bBBBBBBBBgGg.....',
    '....bbbbBBBBbb.s......',
    '......bDDDDDb..s......',
    '......bDGGDDb..s......',
    '......bDDDDDb..s......',
    '.....bbRRRRRbb.s......',
    '....bRRRRRRRRRbs......',
    '....bRRGRRRGRb.s......',
    '...bRRRRRRRRRRbs......',
    '...bRRRRRRRRRRb.......',
    '...bRRRbRRRbRRb.......',
    '....bb.bRRRb.bb.......',
    '.......bRRRb..........',
    '.......bDDDb..........',
    '.......bD.Db..........',
    '......bDD.DDb.........',
    '......bD...Db.........',
    '.....bbb...bbb........',
  ],
  [
    '..............A.A.....',
    '........bbbb...A......',
    '.......bBBBBb.AWA.....',
    '......bBBBBBBb.A......',
    '.....bBBBBBBBBgAg.....',
    '....bbbbBBBBbb.s......',
    '......bDDDDDb..s......',
    '......bDGGDDb..s......',
    '......bDDDDDb..s......',
    '.....bbRRRRRbb.s......',
    '....bRRRRRRRRRbs......',
    '....bRRGRRRGRb.s......',
    '...bRRRRRRRRRRbs......',
    '...bRRRRRRRRRRb.......',
    '...bRRRbRRRbRRb.......',
    '....bb.bRRRb.bb.......',
    '.......bRRRb..........',
    '.......bDDDb..........',
    '.......bD.Db..........',
    '......bDD.DDb.........',
    '......bD...Db.........',
    '.....bbb...bbb........',
  ],
]

// 蓄力前摇：微蹲后仰，法杖向左后上方拉满聚能
const HERO_WINDUP: PixelMatrix = [
  '......................',
  '..A................... ',
  '.AWA..................',
  '..gAg....bbbb.........',
  '...s....bBBBBb........',
  '....s..bBBBBBBb.......',
  '....s.bBBBBBBBBb......',
  '.....sbbbbBBBBbb......',
  '.....s..bDDDDDb.......',
  '......s.bDGGDDb.......',
  '......s.bDDDDDb.......',
  '.....bbRRRRRbb........',
  '....bRRRRRRRRb........',
  '...bRRGRRRGRRRb.......',
  '..bRRRRRRRRRRRb.......',
  '..bRRRbRRRbRRRb.......',
  '...bb.bRRRb.bb........',
  '......bDDDb...........',
  '.....bDD.DDb..........',
  '....bDD...DDb.........',
  '...bD.......Db........',
  '..bbb.......bbb.......',
].map((r) => r.slice(0, 22))

// 进攻施法：大跨步前倾、斗篷后扬、法杖水平前指点射爆出星芒
const HERO_CAST_ATTACK: PixelMatrix = [
  '......................',
  '......................',
  '......................',
  '.........bbbb.........',
  '........bBBBBb........',
  '.......bBBBBBBb.......',
  '......bBBBBBBBBb....A.',
  '.....bbbbBBBBbb....AWA',
  '.......bDDDDDb....gAgA',
  '.......bDGGDDb...ssgA.',
  '......bbDDDDDb.ss..A..',
  '...bbbRRRRRRRRss......',
  '..bRRRRRRRRRRRb.......',
  '.bRRRRRGRRRGRb........',
  '.bRRRRRRRRRRb.........',
  '..bbbRRbRRRb..........',
  '.....bbRRRRb..........',
  '......bDD.DDb.........',
  '.....bDD...DDb........',
  '....bDD.....DDb.......',
  '...bD.........Db......',
  '..bbb.........bbb.....',
]

// 增益/治疗施法：笔直高举法杖吟唱，杖尖爆发十字辉光
const HERO_CAST_BUFF: PixelMatrix = [
  '...............A......',
  '..............AWA.....',
  '.............AAWAA....',
  '..............AWA.....',
  '........bbbb..gAg.....',
  '.......bBBBBb..s......',
  '......bBBBBBBb.s......',
  '.....bBBBBBBBBbs......',
  '....bbbbBBBBbb.s......',
  '......bDDDDDb..s......',
  '......bDGGDDb..s......',
  '......bDDDDDb.bs......',
  '.....bbRRRRRbbRs......',
  '....bRRRRRRRRRRb......',
  '....bRRGRRRGRb........',
  '...bRRRRRRRRRRb.......',
  '...bRRRbRRRbRRb.......',
  '....bb.bRRRb.bb.......',
  '.......bDDDb..........',
  '......bDD.DDb.........',
  '......bD...Db.........',
  '.....bbb...bbb........',
]

// 受击后仰
const HERO_HURT: PixelMatrix = [
  '......................',
  '......................',
  '....bbbb..............',
  '...bBBBBb.............',
  '..bBBBBBBb............',
  '.bBBBBBBBBb...........',
  '.bbbbBBBBbb...........',
  '...bDDDDDb............',
  '...bDGGDDb....g.......',
  '...bDDDDDb...gGg......',
  '..bbRRRRRbb...s.......',
  '..bRRRRRRRRb..s.......',
  '..bRRGRRRGRb..s.......',
  '...bRRRRRRRRb.s.......',
  '....bRRRRRRRRbs.......',
  '.....bRRRbRRRb.s......',
  '......bRRRb.....s.....',
  '......bDDDb......s....',
  '.....bDD.DDb......s...',
  '....bDD...DDb.........',
  '...bD.......Db........',
  '..bbb.......bbb.......',
]

const HERO_PAL: PixelPalette = {
  b: '#0f172a',
  B: '#38bdf8',
  D: '#1e293b',
  R: '#1e3a8a',
  G: '#fbbf24',
  g: '#f59e0b',
  s: '#94a3b8',
  W: '#ffffff',
}

// =====================================================================
// 1. 锈蚀哨兵（20x20）：暗铜重甲 + 锈盾 + 红眼
// =====================================================================
const SENTINEL_IDLE: PixelMatrix[] = [
  [
    '.......mmmmmm.......',
    '.....mmMMMMMMmm.....',
    '....mMMDDDDDDMMm....',
    '....mMDrrrrrrDMm....',
    '....mMDDDDDDDDMm....',
    '..ggmMMMMMMMMMMm....',
    '.gGGmMMmMMMMmMMmm...',
    '.gggmMMmMMMMmMMmMm..',
    '.gGGmMMmMMMMmMMmMm..',
    '..ggmMMMMMMMMMMmMm..',
    '....mMMmMMMMmMMmMm..',
    '....mMMmMMMMmMMmMm..',
    '....mMMMMMMMMMMmm...',
    '.....mmMMMMMMmm.....',
    '......mMM..MMm......',
    '......mMM..MMm......',
    '......mDD..DDm......',
    '.....mmDD..DDmm.....',
    '....mDDD....DDDm....',
    '....mmmm....mmmm....',
  ],
  [
    '....................',
    '.......mmmmmm.......',
    '.....mmMMMMMMmm.....',
    '....mMMDDDDDDMMm....',
    '....mMDrrrrrrDMm....',
    '....mMDDDDDDDDMm....',
    '..ggmMMMMMMMMMMm....',
    '.gGGmMMmMMMMmMMmm...',
    '.gggmMMmMMMMmMMmMm..',
    '.gGGmMMmMMMMmMMmMm..',
    '..ggmMMMMMMMMMMmMm..',
    '....mMMmMMMMmMMmMm..',
    '....mMMMMMMMMMMmm...',
    '.....mmMMMMMMmm.....',
    '......mMM..MMm......',
    '......mMM..MMm......',
    '......mDD..DDm......',
    '.....mmDD..DDmm.....',
    '....mDDD....DDDm....',
    '....mmmm....mmmm....',
  ],
]

const SENTINEL_WINDUP: PixelMatrix = [
  '....................',
  '....................',
  '........mmmmmm......',
  '......mmMMMMMMmm....',
  '.....mMMDDDDDDMMm...',
  '.....mMDrrWWrrDMm...',
  '.....mMDDDDDDDDMm...',
  '...ggmMMMMMMMMMMmm..',
  '..gGGmMMmMMMMmMMmMm.',
  '..gggmMMmMMMMmMMmMMm',
  '..gGGmMMMMMMMMMMmGGm',
  '...ggmMMmMMMMmMMmMm.',
  '.....mMMMMMMMMMMmm..',
  '......mmMMMMMMmm....',
  '......mMM....MMm....',
  '.....mMM......MMm...',
  '.....mDD......DDm...',
  '....mmDD......DDmm..',
  '...mDDD........DDDm.',
  '...mmmm........mmmm.',
]

const SENTINEL_ATTACK: PixelMatrix = [
  '....................',
  '.....mmmmmm.........',
  '...mmMMMMMMmm.......',
  '..mMMDDDDDDMMm......',
  '..mMDrrWWrrDMm......',
  '..mMDDDDDDDDMm......',
  'GGmMMMMMMMMMMm......',
  'rGmmMMmMMMMmMMm.....',
  'GGmmMMmMMMMmMMm.....',
  'rGmmMMMMMMMMMMm.....',
  '..mmMMmMMMMmMMm.....',
  '....mMMMMMMMMMm.....',
  '.....mmMMMMMMmm.....',
  '.....mMM...MMm......',
  '....mMM.....MMm.....',
  '...mMM.......MMm....',
  '...mDD.......DDm....',
  '..mmDD.......DDmm...',
  '.mDDD.........DDDm..',
  '.mmmm.........mmmm..',
]

const SENTINEL_DEFEND: PixelMatrix = [
  '....................',
  '.......mmmmmm.......',
  '.....mmMMMMMMmm.....',
  '.gg.mMMDDDDDDMMm....',
  'gWWgmMDrrrrrrDMm....',
  'gGGgmMDDDDDDDDMm....',
  'gWWgmMMMMMMMMMMm....',
  'gGGgmMMmMMMMmMMm....',
  'gWWgmMMmMMMMmMMm....',
  'gGGgmMMmMMMMmMMm....',
  'gWWgmMMMMMMMMMMm....',
  'gGGgmMMmMMMMmMMm....',
  '.gg.mMMMMMMMMMMm....',
  '.....mmMMMMMMmm.....',
  '......mMM..MMm......',
  '......mMM..MMm......',
  '......mDD..DDm......',
  '.....mmDD..DDmm.....',
  '....mDDD....DDDm....',
  '....mmmm....mmmm....',
]

const SENTINEL_HURT: PixelMatrix = [
  '....................',
  '.........mmmmmm.....',
  '.......mmMMMMMMmm...',
  '......mMMDDDDDDMMm..',
  '......mMDrrrrrrDMm..',
  '......mMDDDDDDDDMm..',
  '....ggmMMMMMMMMMMm..',
  '...gGGmMMmMMMMmMMm..',
  '...gggmMMmMMMMmMMm..',
  '....ggmMMMMMMMMMMm..',
  '......mMMmMMMMmMMm..',
  '......mMMMMMMMMMMm..',
  '.......mmMMMMMMmm...',
  '.......mMM...MMm....',
  '......mMM.....MMm...',
  '......mDD.....DDm...',
  '.....mmDD.....DDmm..',
  '....mDDD.......DDDm.',
  '....mmmm.......mmmm.',
  '....................',
]

const SENTINEL_PAL: PixelPalette = {
  m: '#451a03',
  M: '#b45309',
  D: '#1c1917',
  r: '#ef4444',
  g: '#78350f',
  G: '#f59e0b',
  W: '#fef08a',
}

// =====================================================================
// 2. 棱镜魔像（20x16）：浮空菱形晶核 + 两侧护卫晶簇
// =====================================================================
const GOLEM_IDLE: PixelMatrix[] = [
  [
    '........cccc........',
    '.......cCCCCc.......',
    '......cCCCCCCc......',
    '.....cCCppppCCc.....',
    '..c..cCCpPPpCCc..c..',
    '.cCc.cCCppppCCc.cCc.',
    'cCCCccCCCCCCCCccCCCc',
    '.cCc.cCCCCCCCCc.cCc.',
    '..c...cCCCCCCc...c..',
    '......cCCCCCCc......',
    '.......cCCCCc.......',
    '........cCCc........',
    '....cc...cc...cc....',
    '...cCCc......cCCc...',
    '....cc........cc....',
    '....................',
  ],
  [
    '....................',
    '........cccc........',
    '.......cCCCCc.......',
    '..c...cCCCCCCc...c..',
    '.cCc.cCCppppCCc.cCc.',
    'cCCCccCCpPPpCCccCCCc',
    '.cCc.cCCppppCCc.cCc.',
    '..c..cCCCCCCCCc..c..',
    '.....cCCCCCCCCc.....',
    '......cCCCCCCc......',
    '.......cCCCCc.......',
    '........cCCc........',
    '...cc....cc....cc...',
    '..cCCc........cCCc..',
    '...cc..........cc...',
    '....................',
  ],
]

const GOLEM_WINDUP: PixelMatrix = [
  '........cccc........',
  '.......cCCCCc.......',
  '......cCCCCCCc......',
  '....ccCCppppCCcc....',
  '...cCCcCpWWpCcCCc...',
  '..cCCCcCpWWpCcCCCc..',
  '...cCCcCppppCcCCc...',
  '....ccCCCCCCCCcc....',
  '......cCCCCCCc......',
  '.......cCCCCc.......',
  '........cCCc........',
  '.....cc..cc..cc.....',
  '....cCCc....cCCc....',
  '.....cc......cc.....',
  '....................',
  '....................',
]

const GOLEM_ATTACK: PixelMatrix = [
  'c.......cccc.......c',
  'Cc.....cCCCCc.....cC',
  'CCc...cCCCCCCc...cCC',
  '.Cc..cCCpWWpCCc..cC.',
  '....cCCpWWWWpCCc....',
  'WW..cCCpWWWWpCCc....',
  '....cCCpWWpCCc......',
  '.Cc..cCCCCCCCCc..cC.',
  'CCc...cCCCCCCc...cCC',
  'Cc.....cCCCCc.....cC',
  'c.......cCCc.......c',
  '..cc.....cc.....cc..',
  '.cCCc..........cCCc.',
  '..cc............cc..',
  '....................',
  '....................',
]

const GOLEM_DEFEND: PixelMatrix = [
  '.cc.....cccc........',
  'cWWc...cCCCCc.......',
  'cCCc..cCCCCCCc......',
  'cWWc.cCCppppCCc.....',
  'cCCc.cCCpPPpCCc..c..',
  'cWWc.cCCppppCCc.cCc.',
  'cCCc.cCCCCCCCCc.cCc.',
  'cWWc.cCCCCCCCCc..c..',
  'cCCc..cCCCCCCc......',
  'cWWc...cCCCCc.......',
  '.cc.....cCCc........',
  '.........cc.........',
  '....cc........cc....',
  '...cCCc......cCCc...',
  '....cc........cc....',
  '....................',
]

const GOLEM_HURT: PixelMatrix = [
  '....................',
  '..........cccc......',
  '.........cCCCCc.....',
  '....c...cCCCCCCc...c',
  '...cCc.cCCppppCCc.cC',
  '....c..cCCpPPpCCc..c',
  '.......cCCppppCCc...',
  '.......cCCCCCCCCc...',
  '........cCCCCCCc....',
  '.........cCCCCc.....',
  '..........cCCc......',
  '......cc...cc...cc..',
  '.....cCCc......cCCc.',
  '......cc........cc..',
  '....................',
  '....................',
]

const GOLEM_PAL: PixelPalette = {
  c: '#1e3a8a',
  C: '#38bdf8',
  p: '#db2777',
  P: '#f9a8d4',
  W: '#ffffff',
}

// =====================================================================
// 3. 过载焚炉（20x18）：双烟囱铸铁炉 + 格栅熔岩核心
// =====================================================================
const FURNACE_IDLE: PixelMatrix[] = [
  [
    '...ss..........ss...',
    '...ii..........ii...',
    '...ii..iiiiii..ii...',
    '..iiiiiiiiiiiiiiii..',
    '.iiDDDDDDDDDDDDDDii.',
    '.iDDDDDDDDDDDDDDDDi.',
    '.iDDiiOOOOOOOOiiDDi.',
    '.iDDiOYYYYYYYYOiDDi.',
    '.iDDiOYWWWWWWYOiDDi.',
    '.iDDiOYYYYYYYYOiDDi.',
    '.iDDiiOOOOOOOOiiDDi.',
    '.iDDDDDDDDDDDDDDDDi.',
    '.iiDDDDiDDDDiDDDDii.',
    '..iiiiiiiiiiiiiiii..',
    '..iDDi........iDDi..',
    '..iDDi........iDDi..',
    '.iiDDii......iiDDii.',
    '.iiiiii......iiiiii.',
  ],
  [
    '..s..............s..',
    '...ii..........ii...',
    '...ii..iiiiii..ii...',
    '..iiiiiiiiiiiiiiii..',
    '.iiDDDDDDDDDDDDDDii.',
    '.iDDDDDDDDDDDDDDDDi.',
    '.iDDiiOOOOOOOOiiDDi.',
    '.iDDiOYWWWWWWYOiDDi.',
    '.iDDiOYWYYYYWYOiDDi.',
    '.iDDiOYWWWWWWYOiDDi.',
    '.iDDiiOOOOOOOOiiDDi.',
    '.iDDDDDDDDDDDDDDDDi.',
    '.iiDDDDiDDDDiDDDDii.',
    '..iiiiiiiiiiiiiiii..',
    '..iDDi........iDDi..',
    '..iDDi........iDDi..',
    '.iiDDii......iiDDii.',
    '.iiiiii......iiiiii.',
  ],
]

const FURNACE_WINDUP: PixelMatrix = [
  '..OO............OO..',
  '...ii..........ii...',
  '...ii..iiiiii..ii...',
  '..iiiiiiiiiiiiiiii..',
  '.iiDDDDDDDDDDDDDDii.',
  '.iDDiiOOOOOOOOiiDDi.',
  '.iDDiOYYYYYYYYOiDDi.',
  '.iDDiOYWWWWWWYOiDDi.',
  '.iDDiOWWWWWWWWOiDDi.',
  '.iDDiOYWWWWWWYOiDDi.',
  '.iDDiOYYYYYYYYOiDDi.',
  '.iDDiiOOOOOOOOiiDDi.',
  '.iiDDDDiDDDDiDDDDii.',
  '..iiiiiiiiiiiiiiii..',
  '.iiDDii......iiDDii.',
  '.iiiiii......iiiiii.',
  '....................',
  '....................',
]

const FURNACE_ATTACK: PixelMatrix = [
  '.OYYO..........OYYO.',
  '..OO............OO..',
  '..ii...iiiiii...ii..',
  '.iiiiiiiiiiiiiiiiii.',
  'iiDDDDDDDDDDDDDDDDii',
  'iDDiOOOOOOOOOOOOiDDi',
  'iDDiOYYYYYYYYYYOiDDi',
  'iDDiOYWWWWWWWWYOiDDi',
  'iDDiOWWWWWWWWWWOiDDi',
  'iDDiOYWWWWWWWWYOiDDi',
  'iDDiOYYYYYYYYYYOiDDi',
  'iDDiOOOOOOOOOOOOiDDi',
  'iiDDDDDiDDDDiDDDDDii',
  '.iiiiiiiiiiiiiiiiii.',
  '.iDDi..........iDDi.',
  '.iDDi..........iDDi.',
  'iiDDii........iiDDii',
  'iiiiii........iiiiii',
]

const FURNACE_DEFEND: PixelMatrix = [
  '...ss..........ss...',
  '...ii..........ii...',
  '...ii..iiiiii..ii...',
  '..iiiiiiiiiiiiiiii..',
  '.iiDDDDDDDDDDDDDDii.',
  '.iDiiiiiiiiiiiiiiDi.',
  '.iDiDiOiiOOiiOiDiDi.',
  '.iDiDiOiiYYiiOiDiDi.',
  '.iDiDiOiiYYiiOiDiDi.',
  '.iDiDiOiiOOiiOiDiDi.',
  '.iDiiiiiiiiiiiiiiDi.',
  '.iDDDDDDDDDDDDDDDDi.',
  '.iiDDDDiDDDDiDDDDii.',
  '..iiiiiiiiiiiiiiii..',
  '..iDDi........iDDi..',
  '..iDDi........iDDi..',
  '.iiDDii......iiDDii.',
  '.iiiiii......iiiiii.',
]

const FURNACE_HURT: PixelMatrix = [
  '....s............s..',
  '....ii..........ii..',
  '....ii..iiiiii..ii..',
  '...iiiiiiiiiiiiiiii.',
  '..iiDDDDDDDDDDDDDDii',
  '..iDDDDDDDDDDDDDDDDi',
  '..iDDiiOOOOOOOOiiDDi',
  '..iDDiOYYYYYYYYOiDDi',
  '..iDDiOYWWWWWWYOiDDi',
  '..iDDiOYYYYYYYYOiDDi',
  '..iDDiiOOOOOOOOiiDDi',
  '..iDDDDDDDDDDDDDDDDi',
  '...iiDDDDiDDDDiDDDDi',
  '...iiiiiiiiiiiiiiii.',
  '...iDDi........iDDi.',
  '..iiDDii......iiDDii',
  '..iiiiii......iiiiii',
  '....................',
]

const FURNACE_PAL: PixelPalette = {
  s: '#64748b',
  i: '#450a0a',
  D: '#7f1d1d',
  O: '#f97316',
  Y: '#fde047',
  W: '#ffffff',
}

// =====================================================================
// 4. 镜像双子（24x13）：青蓝与霓虹粉双生魔导灵
// =====================================================================
const TWINS_IDLE: PixelMatrix[] = [
  [
    '...cccc.................',
    '..cCCCCc................',
    '.cCCWWCCc.......pppp....',
    '.cCCCCCCc......pPPPPp...',
    '..cCCCCc..g...pPPWWPPp..',
    '...cCCc..gGg..pPPPPPPp..',
    '..cCCCCc..g....pPPPPp...',
    '.cCCCCCCc.......pPPp....',
    '..cCC.Cc.......pPPPPp...',
    '...c..c.......pPPPPPPp..',
    '...............pPP.Pp...',
    '................p..p....',
    '........................',
  ],
  [
    '................pppp....',
    '...............pPPPPp...',
    '...cccc.......pPPWWPPp..',
    '..cCCCCc..g...pPPPPPPp..',
    '.cCCWWCCc.gG...pPPPPp...',
    '.cCCCCCCc..g....pPPp....',
    '..cCCCCc.......pPPPPp...',
    '...cCCc.......pPPPPPPp..',
    '..cCCCCc.......pPP.Pp...',
    '.cCCCCCCc.......p..p....',
    '..cCC.Cc................',
    '...c..c.................',
    '........................',
  ],
]

const TWINS_WINDUP: PixelMatrix = [
  '.....cccc.....pppp......',
  '....cCCCCc...pPPPPp.....',
  '...cCCWWCCc.pPPWWPPp....',
  '...cCCCCCCcGpPPPPPPp....',
  '....cCCCCcgGg.pPPPPp....',
  '.....cCCcgWGg..pPPp.....',
  '....cCCCCcgGg.pPPPPp....',
  '...cCCCCCCcGpPPPPPPp....',
  '....cCC.Cc...pPP.Pp.....',
  '.....c..c.....p..p......',
  '........................',
  '........................',
  '........................',
]

const TWINS_ATTACK: PixelMatrix = [
  '.cccc................... ',
  'cCCCCc............pppp..',
  'cWWCCCc..........pPPPPp.',
  'cCCCCCCc.gGGg...pWWPPPPp',
  '.cCCCCcgGGGGGGgpPPPPPPp.',
  '..cCCc...gGGg....pPPPPp.',
  '.cCCCCc...........pPPp..',
  'cCCCCCCc.........pPPPPp.',
  '.cCC.Cc.........pPPPPPPp',
  '..c..c...........pPP.Pp.',
  '..................p..p..',
  '........................',
  '........................',
].map((r) => r.slice(0, 24))

const TWINS_DEFEND: PixelMatrix = [
  '.......cccc.............',
  '......cCCCCc............',
  '.....cCCWWCCc...........',
  '......cCCCCc............',
  '.....ggggGGGG...........',
  '....gGGGGGGGGg..........',
  '.....ggggGGGG...........',
  '.......pppp.............',
  '......pPPPPp............',
  '.....pPPWWPPp...........',
  '......pPPPPp............',
  '.......pPPp.............',
  '........................',
]

const TWINS_HURT: PixelMatrix = [
  '........................',
  '......cccc..............',
  '.....cCCCCc.......pppp..',
  '....cCCWWCCc.....pPPPPp.',
  '.....cCCCCc.....pPPWWPPp',
  '......cCCc.......pPPPPp.',
  '.....cCCCCc.......pPPp..',
  '......cCCc.......pPPPPp.',
  '..................pPPp..',
  '........................',
  '........................',
  '........................',
  '........................',
]

const TWINS_PAL: PixelPalette = {
  c: '#0e7490',
  C: '#22d3ee',
  p: '#9d174d',
  P: '#f472b6',
  W: '#ffffff',
  g: '#a855f7',
  G: '#fde047',
}

// =====================================================================
// 5. 规则架构师 Boss（26x17）：星渊紫核心 + 金色王冠 + 展开光翼
// =====================================================================
const ARCHITECT_IDLE: PixelMatrix[] = [
  [
    '.........g..gg..g.........',
    '........gGGGGGGGGg........',
    '.........gggggggg.........',
    '.p......vvvvvvvvvv......p.',
    'pPp....vvVVVVVVVVvv....pPp',
    'pPPp..vvVVddddddVVvv..pPPp',
    '.pPPpvvVVdRRRRRRdVVvvpPPp.',
    '..pPPvvVVdRRWWWRdVVvvPPp..',
    '...ppvvVVdRRRRRRdVVvvpp...',
    '..p..vvVVVddddddVVVvv..p..',
    '.pPp..vvVVVVVVVVVVvv..pPp.',
    '.pPp...vvVVVVVVVVvv...pPp.',
    '..p.....vvvvvvvvvv.....p..',
    '.........vvVVVVvv.........',
    '........vvVV..VVvv........',
    '.......vvVV....VVvv.......',
    '........vv......vv........',
  ],
  [
    '........g...gg...g........',
    '........gGGGGGGGGg........',
    '.........gggggggg.........',
    '..p.....vvvvvvvvvv.....p..',
    '.pPp...vvVVVVVVVVvv...pPp.',
    '.pPPp.vvVVddddddVVvv.pPPp.',
    '..pPPvvVVdRRRRRRdVVvvPPp..',
    '...pPvvVVdRWWWWWRdVVvPp...',
    '....pvvVVdRRRRRRdVVvvp....',
    '.p...vvVVVddddddVVVvv...p.',
    'pPp...vvVVVVVVVVVVvv...pPp',
    'pPp....vvVVVVVVVVvv....pPp',
    '.p......vvvvvvvvvv......p.',
    '.........vvVVVVvv.........',
    '........vvVV..VVvv........',
    '.......vvVV....VVvv.......',
    '........vv......vv........',
  ],
]

const ARCHITECT_WINDUP: PixelMatrix = [
  '........gG..GG..Gg........',
  '........gGGGGGGGGg........',
  '.........gggggggg.........',
  '....p...vvvvvvvvvv...p....',
  '...pPp.vvVVVVVVVVvv.pPp...',
  '...pPPvvVVddddddVVvvPPp...',
  '....ppvvVVdRWWWRdVVvvpp...',
  '....ppvvVVdWWWWWdVVvvpp...',
  '....ppvvVVdRWWWRdVVvvpp...',
  '...pPpvvVVddddddVVvvpPp...',
  '....p..vvVVVVVVVVvv..p....',
  '........vvvvvvvvvv........',
  '.........vvVVVVvv.........',
  '........vvVV..VVvv........',
  '.......vvVV....VVvv.......',
  '........vv......vv........',
  '..........................',
]

const ARCHITECT_ATTACK: PixelMatrix = [
  '.......gG...GG...Gg.......',
  '.......gGGGGGGGGGGg.......',
  'p.......gggggggggg.......p',
  'Pp.....vvvvvvvvvvvv.....pP',
  'PPp...vvVVVVVVVVVVvv...pPP',
  'PPPp.vvVVdddWWdddVVvv.pPPP',
  '.PPPpvvVVdRRWWWRRdVVvvPPP.',
  'WWWWWWvVVdWWWWWWWdVVvPPp..',
  '.PPPpvvVVdRRWWWRRdVVvvPPP.',
  'PPPp.vvVVdddWWdddVVvv.pPPP',
  'PPp...vvVVVVVVVVVVvv...pPP',
  'Pp.....vvvvvvvvvvvv.....pP',
  'p.......vvVVVVVVvv.......p',
  '.........vvVVVVvv.........',
  '........vvVV..VVvv........',
  '.......vvVV....VVvv.......',
  '........vv......vv........',
]

const ARCHITECT_DEFEND: PixelMatrix = [
  '.........g..gg..g.........',
  '........gGGGGGGGGg........',
  '....pp...gggggggg...pp....',
  '...pPPp.vvvvvvvvvv.pPPp...',
  '..pPPPpvvVVVVVVVVvvpPPPp..',
  '..pPPPpvvVVddddddVVpPPPp..',
  '..pPPPpvvVVdRRRRdVVpPPPp..',
  '..pPPPpvvVVdRWWWRVVpPPPp..',
  '..pPPPpvvVVdRRRRdVVpPPPp..',
  '..pPPPpvvVVddddddVVpPPPp..',
  '...pPPpvvVVVVVVVVvvpPPp...',
  '....pp..vvvvvvvvvv..pp....',
  '.........vvVVVVvv.........',
  '........vvVV..VVvv........',
  '.......vvVV....VVvv.......',
  '........vv......vv........',
  '..........................',
]

const ARCHITECT_HURT: PixelMatrix = [
  '..........................',
  '..........g..gg..g........',
  '.........gGGGGGGGGg.......',
  '..........gggggggg........',
  '...p.....vvvvvvvvvv....p..',
  '..pPp...vvVVVVVVVVvv..pPp.',
  '...pPp.vvVVddddddVVvvpPp..',
  '....ppvvVVdRRRRRRdVVvvpp..',
  '.....pvvVVdRRWWWRdVVvvp...',
  '....p..vvVVddddddVVvv..p..',
  '...pPp..vvVVVVVVVVvv..pPp.',
  '....p....vvvvvvvvvv....p..',
  '..........vvVVVVvv........',
  '.........vvVV..VVvv.......',
  '........vvVV....VVvv......',
  '.........vv......vv.......',
  '..........................',
]

const ARCHITECT_PAL: PixelPalette = {
  g: '#b45309',
  G: '#fde047',
  p: '#6b21a8',
  P: '#e879f9',
  v: '#311042',
  V: '#7e22ce',
  d: '#09090b',
  R: '#f43f5e',
  W: '#ffffff',
}

export function drawHeroSprite(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  groundY: number,
  frameIdx: number,
  pose: HeroPose = 'idle',
  opts: SpriteRenderOpts = {},
): void {
  let mat: PixelMatrix
  if (pose === 'channel') {
    mat = HERO_CHANNEL[frameIdx % HERO_CHANNEL.length]
  } else if (pose === 'windup') {
    mat = HERO_WINDUP
  } else if (pose === 'cast_attack') {
    mat = HERO_CAST_ATTACK
  } else if (pose === 'cast_buff') {
    mat = HERO_CAST_BUFF
  } else if (pose === 'hurt') {
    mat = HERO_HURT
  } else {
    mat = HERO_IDLE[frameIdx % HERO_IDLE.length]
  }
  drawPixelSprite(ctx, mat, HERO_PAL, centerX, groundY, opts)
}

interface EnemyPoseSet {
  idle: PixelMatrix[]
  windup: PixelMatrix
  attack: PixelMatrix
  defend: PixelMatrix
  hurt: PixelMatrix
  pal: PixelPalette
  floatY: number
}

const ENEMY_SETS: Record<EnemyTemplate['spriteKind'], EnemyPoseSet> = {
  sentinel: {
    idle: SENTINEL_IDLE,
    windup: SENTINEL_WINDUP,
    attack: SENTINEL_ATTACK,
    defend: SENTINEL_DEFEND,
    hurt: SENTINEL_HURT,
    pal: SENTINEL_PAL,
    floatY: 0,
  },
  golem: {
    idle: GOLEM_IDLE,
    windup: GOLEM_WINDUP,
    attack: GOLEM_ATTACK,
    defend: GOLEM_DEFEND,
    hurt: GOLEM_HURT,
    pal: GOLEM_PAL,
    floatY: -4,
  },
  furnace: {
    idle: FURNACE_IDLE,
    windup: FURNACE_WINDUP,
    attack: FURNACE_ATTACK,
    defend: FURNACE_DEFEND,
    hurt: FURNACE_HURT,
    pal: FURNACE_PAL,
    floatY: 0,
  },
  twins: {
    idle: TWINS_IDLE,
    windup: TWINS_WINDUP,
    attack: TWINS_ATTACK,
    defend: TWINS_DEFEND,
    hurt: TWINS_HURT,
    pal: TWINS_PAL,
    floatY: -4,
  },
  architect: {
    idle: ARCHITECT_IDLE,
    windup: ARCHITECT_WINDUP,
    attack: ARCHITECT_ATTACK,
    defend: ARCHITECT_DEFEND,
    hurt: ARCHITECT_HURT,
    pal: ARCHITECT_PAL,
    floatY: -5,
  },
}

export function drawEnemySprite(
  ctx: CanvasRenderingContext2D,
  kind: EnemyTemplate['spriteKind'],
  centerX: number,
  groundY: number,
  frameIdx: number,
  pose: EnemyPose = 'idle',
  opts: SpriteRenderOpts = {},
): void {
  const set = ENEMY_SETS[kind] ?? ENEMY_SETS.sentinel
  let mat: PixelMatrix
  if (pose === 'windup') {
    mat = set.windup
  } else if (pose === 'attack') {
    mat = set.attack
  } else if (pose === 'defend') {
    mat = set.defend
  } else if (pose === 'hurt' || pose === 'defeat') {
    mat = set.hurt
  } else {
    mat = set.idle[frameIdx % set.idle.length]
  }
  drawPixelSprite(ctx, mat, set.pal, centerX, groundY + set.floatY, opts)
}
