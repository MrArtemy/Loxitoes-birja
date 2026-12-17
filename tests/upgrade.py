"""Миграция копии старой SQLite. Путь до оригинала используется только для чтения."""

from pathlib import Path
import tempfile, sqlite3, sys, os, subprocess

root = Path(__file__).resolve().parents[1]
src = root / "backend/database.db"
with tempfile.TemporaryDirectory() as folder:
    path = Path(folder) / "copy.db"
    if os.getenv("LOXITO_FIXTURE") and Path(os.environ["LOXITO_FIXTURE"]).exists():
        original = sqlite3.connect(
            Path(os.environ["LOXITO_FIXTURE"]).resolve().as_uri() + "?mode=ro", uri=True
        )
        copy = sqlite3.connect(path)
        original.backup(copy)
        original.close()
    else:
        copy = sqlite3.connect(path)
        for migration in sorted((root / "cloud/web/drizzle").glob("000[012]*.sql")):
            copy.executescript(migration.read_text())
        copy.execute(
            "INSERT INTO users(subject,name,role) VALUES('fixture','Пример','seller')"
        )
        copy.execute(
            "INSERT INTO orders(seller,title,skills,budget,phone) VALUES(1,'Плакат','Figma',1000,'test')"
        )
        copy.commit()

    def snapshot():
        return {
            name: copy.execute("SELECT * FROM " + name + " ORDER BY rowid").fetchall()
            for name in [
                "users",
                "orders",
                "deals",
                "applications",
                "messages",
                "notifications",
                "alerts",
                "saved",
            ]
        }

    before = snapshot()
    for _ in range(2):
        env = dict(os.environ, DATABASE=str(path), LOXITO_DEMO="0")
        subprocess.run(
            [sys.executable, "-c", "import app;app.init_db()"],
            env=env,
            cwd=root / "backend",
            check=True,
        )
        after = snapshot()
        for name, rows in before.items():
            for old, new in zip(rows, after[name], strict=True):
                assert old == new[: len(old)], name
    print("PASS upgrade ×2 · старые строки не изменены")
