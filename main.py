from __future__ import annotations

import argparse
import socket
import sys
import threading
import time
import webbrowser
from pathlib import Path

if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
    BASE_DIR = Path(getattr(sys, "_MEIPASS"))
else:
    BASE_DIR = Path(__file__).resolve().parent

BACKEND_DIR = BASE_DIR / "backend"
if BACKEND_DIR.is_dir() and str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import uvicorn  # noqa: E402
from app import app  # noqa: E402


def _find_available_port(host: str, preferred_port: int, max_tries: int = 20) -> int:
    bind_host = "127.0.0.1" if host in ("0.0.0.0", "::") else host
    for port in range(preferred_port, preferred_port + max_tries):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                sock.bind((bind_host, port))
                return port
            except OSError:
                continue
    return preferred_port


def _open_browser_later(url: str) -> None:
    time.sleep(0.9)
    webbrowser.open(url)


def main() -> None:
    parser = argparse.ArgumentParser(description="Token Alchemist Server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()

    port = _find_available_port(args.host, args.port)
    open_host = "127.0.0.1" if args.host == "0.0.0.0" else args.host
    url = f"http://{open_host}:{port}"

    print("=" * 56)
    print("  词元炼金术：无限规则地牢 (Token Alchemist)")
    print(f"  游戏地址: {url}")
    print("  提示: 浏览器将自动打开；游戏期间请保持本窗口开启，关闭窗口即退出。")
    print("=" * 56)

    if not args.no_browser:
        threading.Thread(target=_open_browser_later, args=(url,), daemon=True).start()

    uvicorn.run(app, host=args.host, port=port, log_level="warning")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
    except Exception as exc:
        print(f"\n[启动失败] {exc}")
        if getattr(sys, "frozen", False):
            input("按回车键退出...")
        raise
