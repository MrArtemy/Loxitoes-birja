"""Новый клиент по приватной ссылке. Изолированная база и раздельные cookies."""

from pathlib import Path
from datetime import datetime, timedelta
from playwright.sync_api import sync_playwright
import json, tempfile, subprocess, sys, os, socket, time

root = Path(__file__).resolve().parents[1]
screens = root / "docs/screens"
url = "http://127.0.0.1:8043"
errors = []


def click(p, label):
    p.get_by_role("button", name=label, exact=True).first.click()


def perform(p, k, text=None):
    p.click('[data-action="perform:' + k + '"]')
    if text:
        p.fill("dialog textarea", text)
    if k == "accept":
        p.check("dialog input[type=checkbox]")
    click(p, "Подтвердить")
    p.wait_for_selector("dialog", state="hidden")


def fill(p, **values):
    for k, v in values.items():
        p.fill("dialog [name=" + k + "]", str(v))


def run(browser):
    def page(w):
        p = browser.new_page(viewport=dict(width=w, height=880))
        p.set_default_timeout(6200)
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.goto(url)
        return p

    def register(p, name):
        fill(p, name=name, email=name + "@example.org", password="Test-password")
        click(p, "Создать аккаунт")
        p.wait_for_selector(".identity")

    w, s, g = page(390), page(1440), page(320)
    for width in [320, 360, 390, 430, 768, 1024, 1440, 1920]:
        g.set_viewport_size(dict(width=width, height=880))
        g.wait_for_selector("#list")
        assert g.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if width in [390, 1440]:
            g.screenshot(path=screens / f"home-{width}.png")
    click(w, "Регистрация")
    register(w, "designer")
    click(w, "Пригласить клиента")
    due = (datetime.now() + timedelta(days=5)).strftime("%Y-%m-%dT13:00")
    fill(
        w,
        title="Обложка подкаста",
        price=3000,
        deadline=due,
        result="Обложка в PNG",
        criteria="Размер 3000 × 3000",
    )
    w.click("#client .primary")
    link = w.input_value("dialog [readonly]")
    s.goto(link)
    click(s, "Войти или зарегистрироваться")
    assert s.input_value("dialog [name=role]") == "seller"
    register(s, "customer")
    click(s, "Открыть обсуждение")
    s.wait_for_selector("#messages")
    room = s.url
    assert g.evaluate("fetch('/api/feed').then(r=>r.json()).then(x=>x.total)") == 0
    assert g.evaluate("fetch('/api/job?job=1').then(r=>r.status)") == 404
    g.goto(link)
    g.get_by_text("Приглашение использовано", exact=False).wait_for()
    perform(s, "accept")
    w.goto(room)
    perform(w, "start")
    click(w, "Добавить файл")
    w.set_input_files(
        "dialog input[type=file]",
        dict(
            name="обложка.png",
            mimeType="image/png",
            buffer=(screens / "home-390.png").read_bytes(),
        ),
    )
    click(w, "Добавить")
    w.wait_for_selector('#materials [data-action^="file:"]')
    file = w.get_attribute('#materials [data-action^="file:"]', "data-action").split(
        ":"
    )[1]
    assert (
        g.evaluate("f=>fetch('/api/showcase?file='+f).then(r=>r.status)", file) == 403
    )
    with s.expect_download() as save:
        s.click('#materials [data-action^="file:"]')
    assert save.value.path().read_bytes() == (screens / "home-390.png").read_bytes()
    w.fill("#send textarea", "Мой черновик")
    if os.getenv("BROWSER", "chromium") == "chromium":
        w.bring_to_front()
        w.context.set_offline(True)
        w.wait_for_selector("#connection", state="visible")
        w.context.set_offline(False)
        w.wait_for_selector("#connection", state="hidden")
        assert w.input_value("#send textarea") == "Мой черновик"
        print("PASS offline, reconnect and draft")
    w.reload()
    w.wait_for_selector("#send textarea")
    assert w.input_value("#send textarea") == "Мой черновик"
    perform(w, "submit", "Обложка в материалах")
    s.wait_for_selector('[data-action="perform:complete"]')
    s.screenshot(path=screens / "client-room.png")
    w.screenshot(path=screens / "client-mobile.png")
    perform(s, "revise", "Изменить цвет")
    perform(w, "submit", "Изменено")
    perform(s, "complete")
    perform(s, "review", "Заказ принят")
    perform(w, "review", "Задача выполнена")
    w.goto(url + "/profile.html")
    click(w, "Добавить работу")
    fill(
        w,
        caption="Пример оформления. Работа для проверки интерфейса.",
        technology="Figma",
    )
    w.set_input_files("dialog input[type=file]", screens / "home-390.png")
    click(w, "Добавить")
    w.wait_for_selector(".project")
    click(w, "Добавить услугу")
    fill(
        w,
        title="Создание обложки",
        price=2600,
        days=3,
        result="Два размера",
        criteria="Два файла PNG",
    )
    click(w, "Сохранить услугу")
    w.wait_for_selector(".services article")
    click(w, "На аватар")
    w.locator(".profileAvatar img").scroll_into_view_if_needed()
    w.wait_for_selector(".profileAvatar img[src]")
    click(w, "Видимость и уведомления")
    w.check("dialog [name=listed]")
    fill(w, specialty="Графический дизайнер", rate=2000)
    click(w, "Сохранить")
    w.wait_for_selector("dialog", state="hidden")
    g.goto(url)
    click(g, "Исполнители")
    g.click("#peopleList a.button")
    g.wait_for_selector(".projectImage")
    g.wait_for_selector(".projectImage[src]")
    assert g.locator(".projectImage").first.evaluate(
        "async img=>{await img.decode();return img.naturalWidth>0}"
    )
    g.wait_for_selector(".services article")
    g.screenshot(path=screens / "professional.png", full_page=True)
    s.goto(g.url)
    click(s, "Обсудить услугу")
    assert s.input_value("dialog [name=price]") == "2600"
    s.keyboard.press("Escape")
    click(w, "Стать заказчиком")
    w.wait_for_selector("[data-action=new]")
    w.wait_for_selector("#list .empty, #list h2, #list h3")
    w.click('a[href="/?tab=messages"]')
    w.locator("#content a").first.click()
    w.wait_for_selector("#messages")
    assert w.url == room
    assert w.locator('[data-action="perform:complete"]').count() == 0
    s.goto(url)
    begin = time.monotonic()
    click(s, "+ Создать заказ")
    click(s, "Быстрое создание")
    fill(s, title="Дизайн афиши", budget=3400, deadline=due)
    click(s, "Опубликовать заказ")
    s.wait_for_url("**/order.html?job=*")
    print("Quick publication, s", round(time.monotonic() - begin, 2))
    assert g.evaluate(
        "fetch('/sitemap.xml').then(r=>r.text()).then(t=>t.includes('/jobs/2')&&!t.includes('/jobs/1'))"
    )
    assert g.evaluate("fetch('/jobs/1').then(r=>r.status)") == 404
    assert g.evaluate(
        "fetch('/jobs/2').then(r=>r.text()).then(t=>t.includes('og:title'))"
    )
    w.goto(url + "/profile.html")
    click(w, "Подтвердить почту")
    click(w, "Получить код")
    w.wait_for_selector("dialog [name=token]")
    token = json.loads((Path(folder) / "mail.key").read_text().splitlines()[-1])[
        "token"
    ]
    fill(w, token=token)
    click(w, "Подтвердить")
    w.get_by_text("Почта подтверждена", exact=True).first.wait_for()
    g.goto(url)
    click(g, "Войти")
    fill(g, email="designer@example.org")
    click(g, "Забыли пароль?")
    g.get_by_role("button", name="Получить код").wait_for()
    assert g.input_value("dialog [name=email]") == "designer@example.org"
    click(g, "Получить код")
    g.wait_for_selector("dialog [name=token]")
    token = json.loads((Path(folder) / "mail.key").read_text().splitlines()[-1])[
        "token"
    ]
    fill(g, token=token, password="reset-12345")
    click(g, "Подтвердить")
    g.wait_for_selector("dialog [name=email]")
    assert w.evaluate("fetch('/me').then(r=>r.json())") is None
    fill(g, email="designer@example.org", password="reset-12345")
    g.click("dialog .primary")
    g.wait_for_selector(".identity")
    print("PASS sitemap, hidden project, email, password reset, session revocation")
    assert not errors, errors
    print(
        "PASS private workspace, files, reviews, public portfolio, role, quick order, 8 widths"
    )


with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
    env = dict(
        os.environ,
        LOXITO_MAILBOX=str(Path(folder) / "mail.key"),
        DATABASE=str(Path(folder) / "pilot.db"),
        LOXITO_DEMO="0",
    )
    server = subprocess.Popen(
        [
            sys.executable,
            "-m",
            "uvicorn",
            "app:app",
            "--app-dir",
            "backend",
            "--port",
            "8043",
            "--log-level",
            "warning",
        ],
        cwd=root,
        env=env,
    )
    try:
        browser = getattr(pw, os.getenv("BROWSER", "chromium")).launch(
            **(
                {"firefox_user_prefs": {"network.proxy.type": 0}}
                if os.getenv("BROWSER") == "firefox"
                else (
                    {"args": ["--no-proxy-server"]}
                    if os.getenv("BROWSER", "chromium") == "chromium"
                    else {}
                )
            )
        )
        for _ in range(60):
            if server.poll() is not None:
                raise RuntimeError("Сервер остановлен")
            with socket.socket() as sock:
                if not sock.connect_ex(("127.0.0.1", 8043)):
                    break
            time.sleep(0.1)
        run(browser)
    except Exception:
        for i, c in enumerate(browser.contexts):
            if c.pages:
                print(i, c.pages[0].url, c.pages[0].inner_text("body")[-400:])
        print(errors)
        raise
    finally:
        server.terminate()
        server.wait()
