"""loxito — локальная учебная биржа."""

import json

import hashlib, secrets, sqlite3, os, re, time
from pathlib import Path
from contextlib import contextmanager
from fastapi import FastAPI, Request, Response, HTTPException
from pages import PUBLIC, files_for_site

root = Path(__file__).resolve().parent
demo = os.getenv("LOXITO_DEMO") == "1"
db = os.getenv("DATABASE", str(root / ("studio.db" if demo else "pilot.db")))
if demo and Path(db).resolve() in [
    (root / "database.db").resolve(),
    (root / "pilot.db").resolve(),
]:
    raise RuntimeError("Для демо нужна отдельная база")

cookie_name = "loxito_demo" if demo else "loxito_pilot"
public = "loxito.localhost"
admin = "admin.loxito.localhost"
app = FastAPI()

sessions = {}
attempts = {}


def throttle(key, maximum):
    now = time.monotonic()
    hits, end = attempts.get(key, (0, 0))
    if end <= now:
        hits, end = 0, now + 300
    check(hits < maximum, "Повторите через пять минут", 429)
    attempts[key] = (hits + 1, end)


@contextmanager
def connection():
    c = sqlite3.connect(db)
    c.row_factory = sqlite3.Row
    try:
        with c:
            yield c
    finally:
        c.close()


def password(value, salt):
    return hashlib.pbkdf2_hmac("sha256", value.encode(), salt.encode(), 600000).hex()


def init_db():
    with connection() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS visits(day TEXT PRIMARY KEY, views INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT,email TEXT UNIQUE,salt TEXT,pw TEXT,role TEXT,skills TEXT,rating REAL DEFAULT 0,verified INTEGER DEFAULT 0,blocked INTEGER DEFAULT 0,bio TEXT DEFAULT '');
        CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY AUTOINCREMENT,seller INTEGER,title TEXT,description TEXT,budget INTEGER,skills TEXT);
        CREATE TABLE IF NOT EXISTS applications(job INTEGER,worker INTEGER,PRIMARY KEY(job,worker));
        CREATE TABLE IF NOT EXISTS deals(id INTEGER PRIMARY KEY,job INTEGER UNIQUE,worker INTEGER,status TEXT,submitted INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS saved(uid INTEGER,job INTEGER,PRIMARY KEY(uid,job));
        CREATE TABLE IF NOT EXISTS alerts(uid INTEGER,term TEXT,min_budget INTEGER,PRIMARY KEY(uid,term));
        CREATE TABLE IF NOT EXISTS notifications(
            id INTEGER PRIMARY KEY AUTOINCREMENT, recipient INTEGER NOT NULL,
            title TEXT, body TEXT, href TEXT, seen INTEGER DEFAULT 0,
            sent TEXT DEFAULT CURRENT_TIMESTAMP);
        CREATE INDEX IF NOT EXISTS inbox ON notifications(recipient,id);
        CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY,deal INTEGER,author INTEGER,body TEXT,sent TEXT DEFAULT CURRENT_TIMESTAMP);
        """)
        # Обновляем существующие базы без сброса заказов.
        extra = {
            "orders": ["phone TEXT DEFAULT ''"],
            "applications": [
                "applied INTEGER DEFAULT 1",
                "author INTEGER",
                "terms TEXT",
                "guarded INTEGER",
                "version TEXT",
                "fee_rate INTEGER",
            ],
            "deals": [
                "guarded INTEGER DEFAULT 1",
                "terms TEXT DEFAULT ''",
                "accepted TEXT",
                "fee_rate INTEGER",
            ],
        }
        for table, columns in extra.items():
            existing = {row["name"] for row in c.execute(f"PRAGMA table_info({table})")}
            for column in columns:
                if column.split()[0] not in existing:
                    c.execute(f"ALTER TABLE {table} ADD COLUMN {column}")
        c.execute(
            "CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,uid INTEGER,expires INTEGER)"
        )
        if not any(
            row["name"] == "profile" for row in c.execute("PRAGMA table_info(users)")
        ):
            migration = root.parent / "cloud/web/drizzle/0003_marketplace.sql"
            c.executescript(
                "BEGIN;\n" + migration.read_text(encoding="utf-8") + "\nCOMMIT;"
            )
        if not c.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='subscriptions'"
        ).fetchone():
            migration = root.parent / "cloud/web/drizzle/0004_pro.sql"
            c.executescript(
                "BEGIN;\n" + migration.read_text(encoding="utf-8") + "\nCOMMIT;"
            )
        if not c.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='invitations'"
        ).fetchone():
            migration = root.parent / "cloud/web/drizzle/0005_workspace.sql"
            c.executescript("BEGIN;\n" + migration.read_text() + "\nCOMMIT;")
        if c.execute("SELECT count(*) FROM users").fetchone()[0]:
            if demo:
                c.execute(
                    "INSERT OR IGNORE INTO ledger SELECT 0,id,'start',10000000,? FROM users WHERE role='seller'",
                    (int(time.time() * 1000),),
                )
            return
        key = secrets.token_urlsafe(18)
        if not demo:
            key_path = Path(db).with_suffix(".key")
            with key_path.open("x") as out:
                os.chmod(key_path, 0o600)
                out.write(key)
        profiles = [("Модератор", "admin", "admin", "")]
        if demo:
            profiles.extend(
                [
                    ("Бюро Смена", "seller", "seller", ""),
                    ("Аня Мирова", "user", "user", "Figma, Photoshop, Дизайн"),
                    ("Лев Серов", "user", "second", "Figma, JavaScript, HTML, Монтаж"),
                ]
            )
        for name, role, login, skills in profiles:
            salt = secrets.token_hex(16)
            c.execute(
                "INSERT INTO users(name,email,salt,pw,role,skills) VALUES(?,?,?,?,?,?)",
                (
                    name,
                    login + "@loxito.test",
                    salt,
                    password("StudioDemo42" if demo else key, salt),
                    role,
                    skills,
                ),
            )
        if demo:
            seed(c)


def seed(c):
    # Вымышленные объявления только для отдельной локальной демонстрации.
    c.execute(
        "INSERT INTO ledger VALUES(0,2,'start',10000000,?)", (int(time.time() * 1000),)
    )
    jobs = [
        (
            "Афиша для летнего кинопоказа",
            "Дизайн",
            "Figma, Photoshop",
            5000,
            "Подготовить афишу для показа короткометражек во дворе музея. Нужны два размера для соцсетей.",
            "PNG и исходник в Figma",
            "Квадрат и вертикальная версия, читаемые дата и место",
        ),
        (
            "Смонтировать ролик о мастерской",
            "Видео",
            "Монтаж, Звук",
            8000,
            "Собрать из шести фрагментов короткое видео для анонса нового сезона.",
            "Ролик MP4 на 30 секунд",
            "Вертикальный формат, субтитры и чистый звук",
        ),
        (
            "Сайт для регистрации на фестиваль",
            "Разработка",
            "JavaScript, HTML",
            15000,
            "Сверстать страницу с программой и формой записи для гостей фестиваля.",
            "Страница и исходный код",
            "Работает на телефоне и компьютере",
        ),
        (
            "Обложки для трёх выпусков подкаста",
            "Дизайн",
            "Figma",
            3600,
            "Сохранить общий стиль серии и выделить тему каждого выпуска.",
            "Три файла PNG",
            "3000 × 3000, без мелких надписей",
        ),
    ]
    now = int(time.time() * 1000)
    for i, (
        title,
        category,
        skills,
        budget,
        description,
        result,
        criteria,
    ) in enumerate(reversed(jobs)):
        info = dict(
            category=category,
            format="remote",
            result=result,
            criteria=criteria,
            flexible=True,
            created=now,
            deadline=now + (10 - i * 2) * 86400000,
            version=1,
            state="open",
        )
        c.execute(
            "INSERT INTO orders(seller,title,description,budget,skills,details) VALUES(2,?,?,?,?,?)",
            (title, description, budget, skills, json.dumps(info)),
        )


def preview_accounts():
    """Два профиля только для независимого локального показа."""
    folder = root / "runtime"
    if (
        demo
        or os.getenv("LOXITO_PREVIEW") != "1"
        or Path(db).resolve() != folder / "preview.db"
    ):
        return
    path = folder / "accounts.key"
    if path.exists():
        return
    with connection() as c:
        if c.execute("SELECT 1 FROM users WHERE role!='admin'").fetchone():
            return
        with path.open("x") as out:
            os.chmod(path, 0o600)
            for role, name in [("seller", "Заказчик"), ("user", "Исполнитель")]:
                email = role + "@preview.test"
                pw, salt = secrets.token_urlsafe(15), secrets.token_hex(16)
                c.execute(
                    "INSERT INTO users(name,email,salt,pw,role,skills) VALUES(?,?,?,?,?,?)",
                    (name, email, salt, password(pw, salt), role, ""),
                )
                out.write(f"{name}   {email}   {pw}\n")


init_db()
preview_accounts()


# Разделяем сайты до обработки запросов. Роль всегда читаем из базы.
@app.middleware("http")
async def sites(r: Request, call_next):
    if r.method in ("POST", "PATCH", "DELETE") and not r.headers.get(
        "content-type", ""
    ).startswith("application/json"):
        return Response(status_code=415)
    if int(r.headers.get("content-length", "0")) > (
        1450000 if r.url.path == "/api/material" else 48000
    ):
        return Response(status_code=413)
    host = r.url.hostname
    if host not in (public, admin, "127.0.0.1", "localhost"):
        return Response(status_code=400)
    if r.method not in ("GET", "OPTIONS") and r.headers.get("origin") != str(
        r.base_url
    ).rstrip("/"):
        return Response(status_code=403)
    r.state.admin = host == admin
    result = await call_next(r)
    if r.state.admin or r.url.path.endswith(".html") or r.url.path.startswith("/api/"):
        result.headers["X-Robots-Tag"] = "noindex"
    result.headers["Cache-Control"] = "no-store"
    result.headers["X-Frame-Options"] = "DENY"
    result.headers["Referrer-Policy"] = "same-origin"
    result.headers["X-Content-Type-Options"] = "nosniff"
    if r.url.path != "/docs":
        result.headers["Content-Security-Policy"] = (
            "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'"
        )
    return result


def check(ok, msg="Нет доступа", code=403):
    if not ok:
        raise HTTPException(code, msg)


def field(data, k, n=200):
    s = data.get(k)
    check(
        isinstance(s, str) and 0 < len(s.strip()) <= n,
        "Проверьте заполнение полей",
        422,
    )
    return s.strip()


def account(r: Request):
    uid, host, end = sessions.get(r.cookies.get(cookie_name), (0, None, 0))
    check(host == r.url.hostname and end > time.time(), "Войдите в аккаунт", 401)
    with connection() as c:
        u = c.execute(
            "SELECT id,name,email,role,skills,rating,verified,bio FROM users WHERE id=? AND blocked=0",
            (uid,),
        ).fetchone()
        check(u and (u["role"] == "admin") == r.state.admin, "Доступ закрыт", 401)
        return dict(u)


@app.get("/me")
def profile(r: Request):
    try:
        return account(r)
    except HTTPException:
        return None


# Для локальных проверок письмо записывается только в закрытый файл.
# Если ящик не задан, исходящих писем и имитации успешной отправки нет.
@app.get("/access")
def mail_status():
    return {"mail": os.getenv("LOXITO_MAILBOX", "").endswith(".key")}


@app.post("/access")
def access(r: Request, data: dict):
    check(not r.state.admin)
    action = field(data, "action")
    check(action in ("request", "confirm"))
    purpose = field(data, "purpose")
    check(purpose in ("email", "reset", "backup"))
    mailbox = os.getenv("LOXITO_MAILBOX")
    check(
        purpose == "backup" or (mailbox and mailbox.endswith(".key")),
        "Доставка писем пока не подключена",
        503,
    )
    throttle(r.client.host, 80)
    now = int(time.time() * 1000)
    with connection() as c:
        c.execute("DELETE FROM auth_codes WHERE expires<=?", (now,))
        if action == "request" and purpose == "backup":
            uid = account(r)["id"]
            throttle("backup:" + str(uid), 6)
            user = c.execute("SELECT salt,pw FROM users WHERE id=?", (uid,)).fetchone()
            check(
                secrets.compare_digest(
                    user["pw"], password(field(data, "password", 128), user["salt"])
                ),
                "Неверный пароль",
                401,
            )
            token = secrets.token_hex(32)
            c.execute("DELETE FROM auth_codes WHERE uid=? AND purpose='backup'", (uid,))
            c.execute(
                "INSERT INTO auth_codes VALUES(?,?,?,?)",
                (
                    hashlib.sha256(token.encode()).hexdigest(),
                    uid,
                    purpose,
                    now + 31536000000,
                ),
            )
            return {"code": token}
        if action == "request":
            email = (
                account(r)["email"]
                if purpose == "email"
                else field(data, "email").lower()
            )
            throttle("mail:" + email, 4)
            u = c.execute(
                "SELECT id FROM users WHERE lower(email)=? AND role!='admin' AND blocked=0",
                (email,),
            ).fetchone()
            if u:
                token = secrets.token_hex(24)
                c.execute(
                    "DELETE FROM auth_codes WHERE uid=? AND purpose=?",
                    (u["id"], purpose),
                )
                c.execute(
                    "INSERT INTO auth_codes VALUES(?,?,?,?)",
                    (
                        hashlib.sha256(token.encode()).hexdigest(),
                        u["id"],
                        purpose,
                        now + 900000,
                    ),
                )
                with os.fdopen(
                    os.open(
                        mailbox,
                        os.O_WRONLY | os.O_CREAT | os.O_APPEND | os.O_NOFOLLOW,
                        0o600,
                    ),
                    "a",
                ) as out:
                    out.write(
                        json.dumps(dict(email=email, token=token, purpose=purpose))
                        + "\n"
                    )
            return True
        token = field(data, "token")
        u = c.execute(
            "DELETE FROM auth_codes WHERE hash=? AND purpose=? AND expires>? RETURNING uid",
            (hashlib.sha256(token.encode()).hexdigest(), purpose, now),
        ).fetchone()
        check(u, "Код истёк или неверен. Запросите новый.", 422)
        uid = u["uid"]
        if purpose == "email":
            check(account(r)["id"] == uid)
            c.execute(
                "UPDATE users SET profile=json_set(profile,'$.emailConfirmed',1) WHERE id=?",
                (uid,),
            )
        else:
            c.execute("DELETE FROM auth_codes WHERE uid=?", (uid,))
            pw = field(data, "password", 128)
            check(len(pw) >= 8, "Минимум 8 символов", 422)
            salt = secrets.token_hex(16)
            c.execute(
                "UPDATE users SET salt=?,pw=? WHERE id=?",
                (salt, password(pw, salt), uid),
            )
            for token, session in sessions.copy().items():
                if session[0] == uid:
                    sessions.pop(token, None)
        c.execute("UPDATE revision SET value=value+1")
    return True


@app.post("/register")
@app.post("/login")
def login(r: Request, res: Response, data: dict):
    email = field(data, "email").lower()
    pw = field(data, "password", 128)
    throttle(email, 12)
    throttle(r.client.host, 80)
    with connection() as c:
        if r.url.path == "/register":
            role = field(data, "role")
            check(not r.state.admin and role in ("user", "seller"))
            check(
                re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email) and len(pw) >= 8,
                "Проверьте почту и пароль (от 8 символов)",
                422,
            )
            salt = secrets.token_hex(16)
            try:
                c.execute(
                    "INSERT INTO users(name,email,salt,pw,role,skills) VALUES(?,?,?,?,?,?)",
                    (
                        field(data, "name", 70),
                        email,
                        salt,
                        password(pw, salt),
                        role,
                        "",
                    ),
                )
                if demo and role == "seller":
                    c.execute(
                        "INSERT INTO ledger VALUES(0,last_insert_rowid(),'start',10000000,?)",
                        (int(time.time() * 1000),),
                    )
            except sqlite3.IntegrityError:
                raise HTTPException(409, "Почта уже занята")
        a = c.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
        check(
            a
            and not a["blocked"]
            and (a["role"] == "admin") == r.state.admin
            and secrets.compare_digest(password(pw, a["salt"]), a["pw"]),
            "Проверьте почту, пароль и доступ к сайту",
            401,
        )
        token = secrets.token_urlsafe(32)
        sessions.pop(r.cookies.get(cookie_name), None)
        sessions[token] = (a["id"], r.url.hostname, time.time() + 43200)
        res.set_cookie(
            cookie_name, token, httponly=True, samesite="strict", max_age=43200
        )
        return a["role"]


@app.post("/logout")
def logout(r: Request, res: Response):
    sessions.pop(r.cookies.get(cookie_name), None)
    res.delete_cookie(cookie_name)


# Сервер не компилирует JS на каждый запрос. Дочерний процесс живёт до остановки FastAPI.
import subprocess, threading, shutil

lock = threading.Lock()
bridge = None


def execute(actor, op, params, body):
    global bridge
    with lock:
        if bridge is None or bridge.poll() is not None:
            node = (
                shutil.which("node")
                or "/Applications/ChatGPT.app/Contents/Resources/node"
            )
            bridge = subprocess.Popen(
                [node, root / "bridge.mjs", db],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                text=True,
                encoding="utf8",
            )
        bridge.stdin.write(json.dumps([actor, op, params, body, demo]) + "\n")
        bridge.stdin.flush()
        code, result = json.loads(bridge.stdout.readline())
        if code != 200:
            raise HTTPException(code, result["detail"])
        return result


@app.get("/api/{op}")
@app.post("/api/{op}")
def api(op: str, r: Request, data: dict | None = None):
    token = r.cookies.get(cookie_name)
    if token in sessions and sessions[token][2] <= time.time():
        sessions.pop(token, None)
    actor = account(r) if token in sessions else None
    if r.method == "POST":
        check(
            data is not None
            and r.headers.get("content-type", "").startswith("application/json"),
            "Ожидается JSON",
            422,
        )
    else:
        data = None
    result = execute(actor, op, dict(r.query_params), data)
    if op in ("signout", "erase") and data and actor:
        for token, session in sessions.copy().items():
            if session[0] == actor["id"]:
                sessions.pop(token, None)
    if op == "moderate" and data and data.get("action") == "block":
        for token, session in sessions.copy().items():
            if session[0] == data["target"]:
                sessions.pop(token, None)
    return result


@app.get("/orders")
def public_orders():
    return execute(None, "feed", {}, None)["rows"]


@app.get("/{file:path}")
def page(r: Request, file: str):
    url = "/" + file
    if not r.state.admin and (
        url in ("/robots.txt", "/sitemap.xml")
        or url.startswith(("/jobs/", "/specialist/"))
    ):
        item = execute(
            None,
            "discovery",
            {"path": url, "origin": str(r.base_url).rstrip("/")},
            None,
        )
        if "text" in item:
            return Response(item["text"], media_type=item["type"])
        page = item["page"]
        markup = files_for_site(False, only=page, demo=demo)[page]
        markup = (
            markup[: markup.index("<title>")]
            + item["head"]
            + markup[markup.index("</head>") :]
        )
        return Response(
            markup.replace("Загрузка…", item["body"], 1), media_type="text/html"
        )
    if not r.state.admin and url in PUBLIC:
        try:
            with connection() as c:
                c.execute("""INSERT INTO visits(day,views) VALUES(date('now'),1)
            ON CONFLICT(day) DO UPDATE SET views=views+1""")
        except sqlite3.Error:
            pass  # Сбой счётчика не должен мешать загрузке страницы.
    body = files_for_site(r.state.admin, only=url, demo=demo).get(url)
    check(body is not None, "Нет страницы", 404)
    types = {".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml"}
    return Response(body, media_type=types.get(Path(file).suffix, "text/html"))
