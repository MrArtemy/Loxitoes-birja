"""Собирает два автономных Worker из тех же файлов, что читает FastAPI."""

import json
import sys
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / "backend"))
from pages import files_for_site


def build(site, source):
    files = files_for_site(admin=site == "admin", hosted=True)
    assets = json.dumps(files, ensure_ascii=False)
    server = (ROOT / source).read_text(encoding="utf-8")
    if site == "web":
        for path in sorted((ROOT.parent / "engine").glob("*.mjs")):
            module = path.read_text(encoding="utf-8")
            module = re.sub(r"^import [^;]*? from [^\n]+$", "", module, flags=re.M)
            server += "\n" + re.sub(r"^export ", "", module, flags=re.M)
    response = (ROOT / "response.js").read_text(encoding="utf-8")
    if site == "web":
        response = response.replace(
            "export default {",
            "export default {\n  async scheduled(event, env) { await billing(env.DB,env).tick() },",
        )
    output = ROOT / site / "worker" / "index.js"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(f"const assets={assets};\n{server}\n{response}", encoding="utf-8")
    print("Собрано", output.relative_to(ROOT))


if __name__ == "__main__":
    build("web", "market.js")
    build("admin", "admin.js")
