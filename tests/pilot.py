"""Чистый пилот. Два новых пользователя без демо-кнопок и без вмешательства в базу."""

from playwright.sync_api import sync_playwright, expect
from datetime import datetime, timedelta
from pathlib import Path
import tempfile, subprocess, sys, os, time, socket

root = Path(__file__).resolve().parents[1]
url = "http://loxito.localhost:8042"
errors = []
screens = root / "docs/screens"


def click(p, name):
    p.get_by_role("button", name=name, exact=True).first.click()


def fill(p, **values):
    for k, v in values.items():
        p.fill("dialog [name=" + k + "]", str(v))


def run(browser):
    def register(role):
        p = browser.new_page(viewport=dict(width=360, height=800))
        p.set_default_timeout(7000)
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.on(
            "console",
            lambda msg: errors.append(msg.text) if msg.type == "error" else None,
        )
        p.goto(url)
        p.get_by_text("Заказов пока нет", exact=True).wait_for()
        assert p.locator(".demo,.job,.idea").count() == 0
        if role == "seller":
            p.screenshot(path=screens / "pilot-empty.png")
        click(p, "Регистрация")
        p.select_option("[name=role]", role)
        fill(p, name="Имя" + role, email=role + "@example.com", password="Pilot-test")
        click(p, "Создать аккаунт")
        p.wait_for_selector(".identity")
        return p

    s = register("seller")
    w = register("user")
    w.click(".identity")
    click(w, "Изменить профиль")
    fill(w, skills="Figma, Photoshop", portfolio="https://example.com/portfolio")
    click(w, "Сохранить")
    w.wait_for_selector("dialog", state="hidden")
    w.click(".brand")
    click(s, "+ Создать заказ")
    s.select_option("dialog [name=category]", "Дизайн")
    fill(
        s,
        title="Я" * 110,
        description="Создать два формата для соцсетей",
        skills="Figma",
        budget="999999999",
        result="PNG",
        criteria="Два размера",
        deadline=(datetime.now() + timedelta(days=4)).strftime("%Y-%m-%dT15:00"),
    )
    s.keyboard.press("Escape")
    click(s, "+ Создать заказ")
    assert s.input_value("[name=title]") == "Я" * 110
    click(s, "Опубликовать заказ")
    s.wait_for_selector("#responses")
    w.wait_for_selector(".job")
    for p in (s, w):
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
    w.click(".bookmark")
    w.wait_for_selector(".bookmark[aria-pressed=true]")
    s.get_by_text("Подобрать исполнителя", exact=True).click()
    click(s, "Пригласить")
    w.locator("#tasks a").first.click()
    w.get_by_text("Проверить заказ", exact=True).click()
    click(w, "Принять приглашение")
    fill(w, price=4500, approach="Сделаю макет за два дня")
    click(w, "Отправить отклик")
    click(w, "Предложить условия")
    assert w.locator("dialog [name=mode] option").count() == 1
    w.click("dialog .primary")
    w.wait_for_selector("dialog", state="hidden")
    s.get_by_text("Сообщения", exact=True).click()
    s.locator(".entry").first.click()
    click(s, "Принять условия")
    s.check("dialog input[type=checkbox]")
    click(s, "Подтвердить")
    click(w, "Начать работу")
    click(w, "Подтвердить")
    click(w, "Сдать работу")
    fill(w, text="Готовы оба формата", url="https://example.com/work")
    click(w, "Подтвердить")
    click(s, "Принять работу")
    click(s, "Подтвердить")
    w.wait_for_selector('[data-action="perform:review"]')
    s.goto(url + "/profile.html#pro")
    s.locator("#pro .unavailable").wait_for()
    # Открываем форму в изолированном браузере. Внешних запросов и списаний нет.
    orders = []

    def billing_response(route):
        if route.request.method == "POST":
            if route.request.post_data_json["action"] == "checkout":
                orders.append(route.request.post_data_json)
                return route.fulfill(
                    json=dict(
                        url="https://pay.example.org/go",
                        invoice="12345678-example",
                        amount=49000,
                    )
                )
            return route.fulfill(json=dict(active=True, pending=False))
        route.fulfill(
            json=dict(
                ready=True,
                pending=bool(orders),
                canRenew=True,
                history=[],
                active=False,
            )
        )

    s.route("**/api/billing", billing_response)
    s.reload()
    click(s, "Подключить Pro")
    assert not s.is_checked("dialog [name=auto]")
    assert not s.evaluate("document.querySelector('dialog form').checkValidity()")
    s.check("dialog [name=agree]")
    s.check("dialog [name=auto]")
    assert "30 дней" in s.inner_text("#paymentHint")
    assert s.evaluate("document.documentElement.scrollWidth <= innerWidth")
    click(s, "Перейти к оплате · 490 ₽")
    assert s.get_attribute("#bankLink", "href") == "https://pay.example.org/go"
    assert "12345678" in s.inner_text("dialog")
    assert s.evaluate("document.documentElement.scrollWidth <= innerWidth")
    s.locator("dialog").get_by_role("button", name="Проверить статус").click()
    s.wait_for_selector("dialog", state="hidden")
    s.unroute_all(behavior="wait")
    s.close()
    w.close()
    assert len(orders) == 1 and orders[0]["auto"] and orders[0]["price"] == 490
    assert not errors, errors
    print(
        "PASS чистый пилот · регистрация 2 ролей, профиль, черновик, приглашение, 360 px, приёмка"
    )


with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
    env = dict(os.environ, DATABASE=str(Path(folder) / "pilot.db"), LOXITO_DEMO="0")
    server = subprocess.Popen(
        [
            sys.executable,
            "-m",
            "uvicorn",
            "app:app",
            "--app-dir",
            "backend",
            "--port",
            "8042",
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
                if not sock.connect_ex(("127.0.0.1", 8042)):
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
