from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = ROOT_DIR / "frontend"
FRONTEND_DIST = FRONTEND_DIR / "dist"
BUILD_WORK_DIR = ROOT_DIR / "build_pyinstaller"
SUBMISSION_DIR = ROOT_DIR / "submission"
RELEASE_NAME = "TokenAlchemist_Win"
RELEASE_VERSION = "v1.2.1"
RELEASE_DIR = SUBMISSION_DIR / RELEASE_NAME
ZIP_PATH = SUBMISSION_DIR / f"{RELEASE_NAME}_{RELEASE_VERSION}.zip"

README_TEXT = f"""============================================================
  《词元炼金术：无限规则地牢》 (Token Alchemist)
  Windows 免安装绿色运行包 · {RELEASE_VERSION}
============================================================

【一、快速启动（开箱即玩，无需安装 Python / Node）】
1. 解压整个压缩包到任意不含特殊符号的文件夹（请勿直接在压缩包内双击运行）。
2. 双击运行「TokenAlchemist.exe」。
   * 若 Windows 首次弹出「Windows 已保护你的电脑」安全提示（因未购买商业代码签名证书），点击「更多信息」→「仍要运行」即可放心启动。
3. 稍等 1~2 秒，系统会自动弹出默认浏览器进入游戏；若未自动打开，请手动访问黑框窗口中显示的本地地址（默认 http://127.0.0.1:8765）。
4. 游戏过程中请保持黑色控制台窗口处于开启状态，游玩结束后直接关闭黑框窗口即可退出程序。

【二、局域网发给同 Wi-Fi 朋友一起玩】
- 双击「局域网联机启动.bat」，记下你的电脑局域网 IP（如 192.168.1.8），让同 Wi-Fi 下的朋友在电脑或手机浏览器打开 http://你的IP:8765 即可体验。

【三、双引擎与核心玩法说明】
1. 离线规则引擎（默认开箱即玩）：
   - 内置 19 个原创基础词元与 114 组精调炼金配方（涵盖 1AP 轻卡 / 2AP 主力 / 3AP 大招梯度与多套刀剑绝技/破局异常流），零联网依赖，完整畅玩全部 5 层地牢、敌人动态流派自适应、过关破局推荐、四层可组合动态像素特效、程序化 DSP 物理打击音效与 8-bit 复古 BGM。
   - 每回合拥有 3 点 AP、3 次炼金机会与 1 次免费换牌，鼓励构筑 1AP + 2AP 协同连招。
   - 内置首局 4 步轻量交互新手引导与顶栏「指南」3 页速查卡，随时可重放或查阅起手配方。
2. 真 AI 自由编排模式（可选）：
   - 点击游戏右上角「API」，填入你自己的 OpenAI 兼容接口地址、API Key 与模型名（支持 DeepSeek / 通义千问 / 智谱等），点击「测试连接」并保存。
   - 本发行包不含任何硬编码密钥；你填写的 API Key 仅保存在你自己浏览器的 localStorage 中，不会上传第三方。
   - AI 引擎会自动感知词元战术定位与敌方当前抗性，避免破局词元退化为纯直伤。

【四、存档、音效与清理】
- 游戏顶栏支持独立开关「全部静音」与「8-bit BGM 背景音乐」。
- 技能库支持无限量按（配方、来源、AP 档位）自由收集，并支持手牌同槽一键「覆盖(旧分)」与单卡移出。
- 你在本机合成解锁的技能图谱会自动保存在同级目录的 data/codex.json 中；如需重置图谱，删除 data/codex.json 后重启游戏即可。

【五、原创与开源致谢】
- 游戏核心玩法、114 组炼金配方、像素角色/Boss 精灵与 WebAudio 复古音效/BGM 均为原创开发。
- 部分像素粒子特效基于 MIT 开源项目 patch-gg/pixelfx 进行二次调色与编排。
- 四层正交动态像素特效（含 5 套刀剑绝技）与 3 层程序化 DSP 物理打击音效引擎基于 MIT 开源项目 AlanUncommon/anormal-vfx-pix 整合开发。
- 上述开源项目的完整 MIT 许可证文本见同级目录 THIRD_PARTY_LICENSES/。
"""

LAN_BAT_TEXT = """@echo off
chcp 65001 >nul
echo 正在以局域网模式启动《词元炼金术》...
echo 同 Wi-Fi 设备请访问 http://本机局域网IP:8765
"%~dp0TokenAlchemist.exe" --host 0.0.0.0 --port 8765
pause
"""


def run_cmd(cmd: list[str], cwd: Path) -> None:
    print(f"[RUN] ({cwd}) {' '.join(cmd)}")
    subprocess.run(cmd, cwd=str(cwd), check=True)


def build_frontend() -> None:
    npm_exe = "npm.cmd" if sys.platform.startswith("win") else "npm"
    run_cmd([npm_exe, "run", "build"], cwd=FRONTEND_DIR)


def build_exe() -> None:
    if not (FRONTEND_DIST / "index.html").is_file():
        raise FileNotFoundError(f"前端构建产物不存在: {FRONTEND_DIST / 'index.html'}")

    if BUILD_WORK_DIR.exists():
        shutil.rmtree(BUILD_WORK_DIR)
    if RELEASE_DIR.exists():
        shutil.rmtree(RELEASE_DIR)
    SUBMISSION_DIR.mkdir(parents=True, exist_ok=True)

    add_data_sep = ";" if sys.platform.startswith("win") else ":"
    hidden_imports = [
        "app",
        "balance_engine",
        "codex_store",
        "schemas",
        "synth_engine",
        "uvicorn.logging",
        "uvicorn.loops",
        "uvicorn.loops.auto",
        "uvicorn.protocols",
        "uvicorn.protocols.http",
        "uvicorn.protocols.http.auto",
        "uvicorn.protocols.http.h11_impl",
        "uvicorn.protocols.websockets",
        "uvicorn.protocols.websockets.auto",
        "uvicorn.lifespan",
        "uvicorn.lifespan.on",
        "httpx",
        "anyio._backends._asyncio",
    ]

    cmd = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--onedir",
        "--noconfirm",
        "--clean",
        "--name",
        "TokenAlchemist",
        "--paths",
        str(ROOT_DIR / "backend"),
        "--distpath",
        str(SUBMISSION_DIR),
        "--workpath",
        str(BUILD_WORK_DIR / "work"),
        "--specpath",
        str(BUILD_WORK_DIR / "spec"),
        "--add-data",
        f"{FRONTEND_DIST}{add_data_sep}frontend/dist",
    ]
    for mod in hidden_imports:
        cmd.extend(["--hidden-import", mod])
    cmd.append(str(ROOT_DIR / "main.py"))

    run_cmd(cmd, cwd=ROOT_DIR)

    raw_dist = SUBMISSION_DIR / "TokenAlchemist"
    if not raw_dist.is_dir():
        raise RuntimeError(f"PyInstaller 未生成预期目录: {raw_dist}")
    raw_dist.rename(RELEASE_DIR)

    # 严格安全校验：确保发行包中无任何本地 codex.json 或 .env 残留
    for forbidden in (RELEASE_DIR / "data", RELEASE_DIR / ".env"):
        if forbidden.exists():
            if forbidden.is_dir():
                shutil.rmtree(forbidden)
            else:
                forbidden.unlink()

    (RELEASE_DIR / "运行说明.txt").write_text(README_TEXT, encoding="utf-8")
    (RELEASE_DIR / "局域网联机启动.bat").write_text(LAN_BAT_TEXT, encoding="utf-8")
    guide_file = ROOT_DIR / "新手指导说明书.md"
    if guide_file.is_file():
        shutil.copy2(guide_file, RELEASE_DIR / "新手指导说明书.md")

    licenses_dir = RELEASE_DIR / "THIRD_PARTY_LICENSES"
    licenses_dir.mkdir(parents=True, exist_ok=True)
    anormal_license = ROOT_DIR / "frontend" / "src" / "vfx" / "anormal" / "LICENSE"
    if not anormal_license.is_file():
        raise FileNotFoundError(f"缺少 anormal-vfx-pix 许可证文件: {anormal_license}")
    shutil.copy2(anormal_license, licenses_dir / "anormal-vfx-pix-LICENSE.txt")

    pixelfx_license = ROOT_DIR / "frontend" / "node_modules" / "pixelfx" / "LICENSE"
    if not pixelfx_license.is_file():
        raise FileNotFoundError(f"缺少 pixelfx 许可证文件: {pixelfx_license}")
    shutil.copy2(pixelfx_license, licenses_dir / "pixelfx-LICENSE.txt")


def create_zip() -> None:
    # 自动清理历史版本的分发压缩包，仅保留当前最新发行版
    for old_zip in SUBMISSION_DIR.glob(f"{RELEASE_NAME}_v*.zip"):
        old_zip.unlink()
    if ZIP_PATH.exists():
        ZIP_PATH.unlink()
    with zipfile.ZipFile(ZIP_PATH, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for file_path in sorted(RELEASE_DIR.rglob("*")):
            if file_path.is_file():
                arcname = Path(RELEASE_NAME) / file_path.relative_to(RELEASE_DIR)
                zf.write(file_path, arcname.as_posix())


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Token Alchemist Windows Release")
    parser.add_argument("--skip-frontend", action="store_true", help="跳过前端构建（使用已有 dist）")
    args = parser.parse_args()

    if not args.skip_frontend:
        build_frontend()
    build_exe()
    create_zip()

    # 清理临时 PyInstaller 构建中间目录，保持项目清爽
    if BUILD_WORK_DIR.exists():
        shutil.rmtree(BUILD_WORK_DIR)

    size_mb = ZIP_PATH.stat().st_size / (1024 * 1024)
    print("\n" + "=" * 60)
    print(f"[OK] Windows 绿色运行目录: {RELEASE_DIR}")
    print(f"[OK] 可分发压缩包: {ZIP_PATH} ({size_mb:.2f} MB)")
    print("=" * 60)


if __name__ == "__main__":
    main()
