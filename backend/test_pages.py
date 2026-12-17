"""Проверка ссылок без запуска сервера. Выполните python3 backend/test_pages.py."""

import re
import unittest
from urllib.parse import urlsplit

from pages import ADMIN, PUBLIC, files_for_site


class PageTest(unittest.TestCase):
    def test_links(self):
        for admin, routes in [(False, PUBLIC), (True, ADMIN)]:
            for hosted in (True, False):
                assets = files_for_site(admin, hosted)
                self.assertNotIn("/shared/demo.js", assets)
                if not hosted:
                    self.assertIn("/shared/demo.js", files_for_site(admin, demo=True))
                self.assertEqual("/pages/admin.js" in assets, admin)
                for url in routes:
                    html = assets[url]
                    outside = re.sub(r"<template\b[^>]*>.*?</template>", "", html, flags=re.S)
                    self.assertNotIn("{{", outside)
                    self.assertNotRegex(html, r"{{(?:hosted|admin|demo)}}")
                    files = re.findall(r'(?:src|href)="(/[^"]+)"', html)
                    self.assertEqual(files[-1], "/app.js")
                    for link in files:
                        path = urlsplit(link).path
                        self.assertIn(path, assets)
                        self.assertEqual(files_for_site(admin, hosted, path)[path], assets[path])

    def test_components(self):
        for admin in (True, False):
            for demo, hosted in [(True, False), (False, True), (False, False)]:
                files = files_for_site(admin, hosted, demo=demo)
                for url, html in files.items():
                    if not html.startswith("<!doctype"):
                        continue
                    scripts = "\n".join(files[x] for x in re.findall('<script src="([^"]+)', html))
                    actions = set(re.findall(r'data-action="(\w+)', html + scripts)) | set(
                        re.findall(r"btn\('[^']+',\s*'(\w+)", scripts)
                    )
                    handlers = set(re.findall(r"actions\.(\w+)\s*=", scripts)) | {"logout", "close"}
                    views = set(re.findall(r"view\(\s*'(\w+)'", scripts))
                    templates = set(re.findall(r'id="tpl-(\w+)"', html))
                    self.assertFalse(actions - handlers, (url, actions - handlers))
                    self.assertFalse(views - templates, (url, views - templates))
                    if hosted:
                        self.assertNotIn("StudioDemo42", scripts + html)
                    if not admin:
                        self.assertNotIn("tpl-dashboard", html)
                    self.assertNotIn("Удиви меня", html + scripts)


if __name__ == "__main__":
    unittest.main()
