# 词元炼金术：无限规则地牢（Token Alchemist）

一款融合 **AIGC 动态技能编排 + 数据智能数值平衡与敌人自适应 + 像素粒子视觉演出** 的回合制炼金 Roguelike 策略小游戏（v1.1）。

## 核心特性（v1.1）

- **双引擎词元炼金**：
  - **离线规则引擎**：内置 19 个原创基础词元（7 初始 + 12 过关解锁）与 88 组精调配方（`1AP: 22` / `2AP: 46` / `3AP: 20` 梯度），开箱即玩。
  - **真 AI 自由编排（可选）**：支持接入任意 OpenAI 兼容大模型接口（DeepSeek / 通义千问 / 智谱等），自由造词并实时编排技能效果、费用档位与像素特效剧本。
- **数据智能白盒机制**：
  - 16 种原子效果与费用预算平衡裁判（鼓励 `1AP + 2AP` 协同连招，杜绝数值崩坏）。
  - 2~5 层敌人按玩家流派画像动态进化抗性；战后 3 选 1 破局词元智能推荐。
- **像素战场与炼金仪式**：
  - 原创像素主角 6 态动作与 5 层 Boss 动画、击倒崩解、连击逐段扣血与卡肉反馈。
  - 战场中央大尺度像素炼金法阵聚能、双环像素冲击波与非阻塞式成卡亮相动画。
  - 每回合 3 AP、3 次炼金、1 次免费换牌，内置纯 WebAudio 暗黑地牢 8-bit 循环 BGM 与独立开关。

## 本地运行

### 环境要求
- Python 3.10+
- Node.js 18+（仅修改前端代码重新构建时需要）

### 快速启动
```bash
# 1. 安装后端依赖
pip install -r requirements.txt

# 2. 构建前端（首次或修改 frontend/ 后执行）
cd frontend
npm install
npm run build
cd ..

# 3. 一键启动（默认自动打开 http://127.0.0.1:8765）
python main.py
```

### 运行测试与打包 Windows 绿色运行包
```bash
# 后端单元测试
python -m unittest discover -s tests -v

# 打包 Windows 免安装绿色目录与 zip（输出至 submission/）
python scripts/build_release.py
```

## 开源致谢
- 部分像素粒子特效基于 MIT 开源项目 [patch-gg/pixelfx](https://github.com/patch-gg/pixelfx) 进行动态调色与舞台编排。
- 四层正交动态像素特效与 3 层程序化 DSP 物理打击音效引擎基于 MIT 开源项目 [AlanUncommon/anormal-vfx-pix](https://github.com/AlanUncommon/anormal-vfx-pix) 进行 Web Worker 异步预烘焙、词元动态拼装与 WebAudio 混音整合。
