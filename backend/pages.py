"""Карта адресов. Локальный сервер и облачная сборка используют один шаблон."""

from pathlib import Path

FRONTEND = Path(__file__).resolve().parents[1] / "frontend"
MARKET = ["pages/market.js", "catalog/editor.js", "catalog/client.js"]
ROOM = ["pages/deal.js"]
PUBLIC = {
    "/": MARKET,
    "/user.html": MARKET,
    "/seller.html": MARKET,
    "/order.html": MARKET,
    "/profile.html": ["pages/profile.js"],
    "/contract.html": ROOM,
    "/deal.html": ROOM,
}
ADMIN = {
    "/": ["pages/admin.js"],
    "/admin.html": ["pages/admin.js"],
    "/deal.html": ROOM,
    "/contract.html": ROOM,
}


def files_for_site(admin=False, hosted=False, only=None, demo=False):
    """Отдаём только явно перечисленные файлы. Код демо остаётся на компьютере."""
    routes = ADMIN if admin else PUBLIC
    common = ["shared/ui.js", "shared/account.js"]
    if demo and not hosted:
        common.append("shared/demo.js")
    if not admin:
        common.extend(["shared/notifications.js", "shared/workspace.js"])

    html = (FRONTEND / "index.html").read_text(encoding="utf-8")
    html = html.replace("{{hosted}}", "yes" if hosted else "no")
    html = html.replace("{{admin}}", "yes" if admin else "no")
    html = html.replace("{{demo}}", "yes" if demo and not hosted else "no")
    files = {"logo.svg", "style.css"}
    result = {}
    for url, page in routes.items():
        if only in routes and only != url:
            continue
        scripts = common + page + ["app.js"]
        files.update(scripts)
        tags = "\n".join(f'<script src="/{name}"></script>' for name in scripts)
        if only and only not in routes:
            continue
        # У каждого экрана свой HTML с таким же именем, как у JS.
        templates = []
        for script in scripts:
            path = FRONTEND / "templates" / (Path(script).stem + ".html")
            if path.exists():
                templates.append(path.read_text(encoding="utf-8"))
        page_html = html.replace("<!-- templates -->", "\n".join(templates))
        result[url] = page_html.replace("<!-- scripts -->", tags)

    for name in sorted(files):
        if only is not None and only != "/" + name:
            continue
        result["/" + name] = (FRONTEND / name).read_text(encoding="utf-8")
    return result
