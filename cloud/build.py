"""Собирает два автономных Worker из тех же файлов, что читает FastAPI."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / "backend"))
from pages import files_for_site


def build(site, source):
    files = files_for_site(admin=site == "admin", hosted=True)
    assets = json.dumps(files, ensure_ascii=False)
    server = (ROOT / source).read_text(encoding="utf-8")
    response = (ROOT / "response.js").read_text(encoding="utf-8")
    output = ROOT / site / "worker" / "index.js"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(f"const assets={assets};\n{server}\n{response}", encoding="utf-8")
    print("Собрано", output.relative_to(ROOT))


if __name__ == "__main__":
    build("web", "market.js")
    build("admin", "admin.js")
