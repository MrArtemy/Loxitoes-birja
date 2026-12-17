"""Два независимых контекста Chromium и новая временная БД. Никаких внешних запросов."""

from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import tempfile, subprocess, sys, os, time, socket
from datetime import datetime, timedelta

root = Path(__file__).resolve().parents[1]
url = "http://loxito.localhost:8041"
screens = root / "docs/screens"
errors = []


def check(p):
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth"), p.url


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


def scenario(browser):
    def page(width=1440):
        p = browser.new_page(viewport=dict(width=width, height=960))
        p.set_default_timeout(6500)
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
        p.goto(url)
        p.wait_for_selector(".job")
        return p

    def demo(p, role):
        p.click("[data-action=demoMenu]")
        p.click('[data-action="demo:' + role + '"]')
        p.wait_for_selector(".identity")

    s = page()
    w = page(390)
    for width in [360, 390, 768, 1440]:
        w.set_viewport_size(dict(width=width, height=850))
        check(w)
        w.screenshot(path=screens / ("feed-" + str(width) + ".png"))
    w.set_viewport_size(dict(width=390, height=850))
    w.click("[data-action=filters]")
    w.select_option("#category", "Видео")
    w.keyboard.press("Escape")
    expect(w.locator(".job")).to_have_count(1)
    w.fill("#q", "")
    w.click("[data-action=filters]")
    click(w, "Сбросить")
    click(w, "Показать заказы")
    demo(s, "seller")
    demo(w, "user")
    click(s, "+ Создать заказ")
    deadline = (datetime.now() + timedelta(days=5)).strftime("%Y-%m-%dT18:00")
    fill(
        s,
        title="Афиша концерта",
        description="Нужны два макета для публикации в соцсетях.",
        skills="Figma",
        budget="5000",
        result="PNG и исходник",
        criteria="Квадрат и вертикальная версия",
        deadline=deadline,
    )
    s.select_option("dialog [name=category]", "Дизайн")
    click(s, "Опубликовать заказ")
    s.wait_for_selector("#responses")
    w.get_by_text("Афиша концерта", exact=True).first.click()
    click(w, "Откликнуться")
    fill(w, price=4500, approach="Сделаю макет в Figma")
    click(w, "Отправить отклик")
    w.wait_for_selector("#send")
    s.locator("#responses .button").first.click()
    s.wait_for_selector(".chat")
    w.fill("#send textarea", "Пример отправлю завтра.")
    click(w, "Отправить")
    s.get_by_text("Пример отправлю завтра.").wait_for()
    click(w, "Предложить условия")
    fill(w, price=5000)
    w.click("dialog .primary")
    click(s, "Встречные условия")
    fill(s, price=4500)
    s.click("dialog .primary")
    w.wait_for_selector('[data-action="perform:accept"]')
    perform(w, "accept")
    perform(w, "start")
    s.fill("#send textarea", "Черновик не должен исчезнуть")
    perform(w, "submit", "Первая версия без квадрата")
    s.wait_for_selector('[data-action="perform:revise"]')
    assert s.input_value("#send textarea") == "Черновик не должен исчезнуть"
    assert "4 500" in s.inner_text("#agreement")
    s.screenshot(path=screens / "review.png")
    perform(s, "revise", "Добавьте квадратную версию")
    w.get_by_text("Добавьте квадратную версию", exact=True).first.wait_for()
    check(w)
    w.screenshot(path=screens / "revision-mobile.png")
    perform(w, "submit", "Исправлено, готово два формата")
    perform(s, "complete")
    perform(w, "review", "Приятная совместная работа")
    perform(s, "review", "Оба макета сданы по заданию")
    s.wait_for_selector('[data-action="perform:review"]', state="hidden")
    s.locator("a", has_text="Повторить заказ").first.click()
    s.wait_for_selector("#editor")
    assert s.input_value("#editor [name=deadline]") == ""
    assert s.is_checked("#editor [name=invite]")
    s.keyboard.press("Escape")
    s.goto(url + "/profile.html")
    click(s, "Попробовать бесплатно")
    click(s, "Сохранить требования")
    fill(s, label="Концерт", text="Два размера")
    click(s, "Сохранить")
    s.get_by_text("Два размера", exact=True).first.wait_for()
    with s.expect_download():
        click(s, "Скачать закрытые заказы CSV")
    a = page(360)
    a.goto(url.replace("loxito.", "admin.loxito."))
    a.click("dialog [data-action=close]")
    a.click("[data-action=demoMenu]")
    a.click('[data-action="demo:admin"]')
    a.wait_for_selector("#accounts")
    check(a)
    a.click("#allDeals a")
    a.wait_for_selector("#messages .bubble")
    check(a)
    g = page(360)
    g.goto(url + "/order.html?job=4")
    click(g, "Откликнуться")
    fill(g, name="Новичок", email="pilot@example.com", password="Test-password")
    click(g, "Создать аккаунт")
    g.wait_for_selector("dialog [name=approach]")
    assert "job=4" in g.url
    g.keyboard.press("Escape")
    g.wait_for_selector("dialog", state="hidden")
    check(g)
    assert not errors, errors
    print("PASS Chromium · два профиля, сделка, адаптивность, глубокая ссылка, Pro, админ")


with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
    env = dict(os.environ, DATABASE=str(Path(folder) / "browser.db"), LOXITO_DEMO="1")
    server = subprocess.Popen(
        [
            sys.executable,
            "-m",
            "uvicorn",
            "app:app",
            "--app-dir",
            "backend",
            "--port",
            "8041",
            "--log-level",
            "warning",
        ],
        cwd=root,
        env=env,
    )
    try:
        browser = pw.chromium.launch(args=["--no-proxy-server"])
        for _ in range(60):
            if server.poll() is not None:
                raise RuntimeError("Сервер остановлен")
            with socket.socket() as sock:
                if not sock.connect_ex(("127.0.0.1", 8041)):
                    break
            time.sleep(0.1)
        scenario(browser)
    except Exception:
        for i, ctx in enumerate(browser.contexts):
            if ctx.pages:
                p = ctx.pages[0]
                print(i, p.url, p.inner_text("body")[-400:])
        print(errors)
        raise
    finally:
        server.terminate()
        server.wait()
