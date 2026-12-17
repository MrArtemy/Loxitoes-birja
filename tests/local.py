"""Запускает те же проверки, что и Worker, только на пустой временной базе."""

import os, subprocess, sys, tempfile, time, socket
from pathlib import Path

root = Path(__file__).resolve().parents[1]
for demo in ["", "1"]:
    with tempfile.TemporaryDirectory() as folder:
        env = dict(
            os.environ,
            DATABASE=str(Path(folder) / "qa.db"),
            TEST_DEMO=demo,
            LOXITO_DEMO=demo,
            TEST_URL="http://loxito.localhost:8039",
        )
        p = subprocess.Popen(
            [
                sys.executable,
                "-m",
                "uvicorn",
                "app:app",
                "--app-dir",
                "backend",
                "--port",
                "8039",
                "--log-level",
                "warning",
            ],
            cwd=root,
            env=env,
        )
        try:
            for _ in range(60):
                if p.poll() is not None:
                    raise RuntimeError("Сервер остановлен")
                with socket.socket() as sock:
                    if not sock.connect_ex(("127.0.0.1", 8039)):
                        break
                time.sleep(0.1)
            subprocess.run(["node", "qa.mjs"], cwd=root / "cloud", env=env, check=True)
        finally:
            p.terminate()
            p.wait()
