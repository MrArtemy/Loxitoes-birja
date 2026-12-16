"""Проверка ссылок без запуска сервера. Выполните python3 backend/test_pages.py."""
import re
import unittest

from pages import ADMIN, PUBLIC, files_for_site


class PageTest(unittest.TestCase):
    def test_links(self):
        for admin, routes in [(False, PUBLIC), (True, ADMIN)]:
            for hosted in (True, False):
                assets = files_for_site(admin, hosted)
                self.assertEqual('/shared/demo.js' in assets, not hosted)
                self.assertEqual('/pages/admin.js' in assets, admin)
                for url in routes:
                    html = assets[url]
                    self.assertNotIn('{{', html)
                    files = re.findall(r'(?:src|href)="(/[^"]+)"', html)
                    self.assertEqual(files[-1], '/app.js')
                    for path in files:
                        self.assertIn(path, assets)
                        self.assertEqual(files_for_site(admin, hosted, path)[path], assets[path])


if __name__ == '__main__':
    unittest.main()
