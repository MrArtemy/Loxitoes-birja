"""Небольшой воспроизводимый замер HTTP на синтетической базе."""

import os, sys, time, tempfile, subprocess, http.client, sqlite3, json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]


def request(path):
    start = time.perf_counter()
    conn = http.client.HTTPConnection("127.0.0.1", 8044, timeout=10)
    conn.request("GET", path)
    res = conn.getresponse()
    body = res.read()
    conn.close()
    assert res.status == 200
    if path.startswith("/api/feed"):
        assert json.loads(body)["total"] == 1000
    return round((time.perf_counter() - start) * 1000, 1)


with tempfile.TemporaryDirectory() as folder:
    db = str(Path(folder) / "load.db")
    env = dict(os.environ, DATABASE=db, LOXITO_DEMO="0")
    server = subprocess.Popen(
        [
            sys.executable,
            "-m",
            "uvicorn",
            "app:app",
            "--app-dir",
            "backend",
            "--port",
            "8044",
            "--log-level",
            "warning",
        ],
        cwd=root,
        env=env,
    )
    try:
        for _ in range(100):
            try:
                request("/")
                break
            except OSError:
                time.sleep(0.05)
        with sqlite3.connect(db) as con:
            con.execute("INSERT INTO users(name,role) VALUES('Участник','seller')")
            con.executemany(
                "INSERT INTO orders(seller,title,skills,budget,description,details) VALUES(2,?,'Figma',3200,'Афиша','{}')",
                [(f"Макет {i}",) for i in range(1000)],
            )
        for path in ["/api/feed", "/api/feed?q=figma", "/api/pulse"]:
            request(path)
            begin = time.perf_counter()
            with ThreadPoolExecutor(max_workers=8) as pool:
                times = sorted(pool.map(request, [path] * 100))
            print(
                path,
                "100/100, p50",
                times[49],
                "ms, p95",
                times[94],
                "ms, req/s",
                round(100 / (time.perf_counter() - begin), 1),
            )
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            p = browser.new_page(viewport=dict(width=390, height=844))
            p.add_init_script(
                """window.cls=0;window.lcp=0;
   new PerformanceObserver(e=>{for(let v of e.getEntries())if(!v.hadRecentInput)window.cls+=v.value}).observe({type:'layout-shift',buffered:true});
   new PerformanceObserver(e=>window.lcp=e.getEntries().at(-1).startTime).observe({type:'largest-contentful-paint',buffered:true});"""
            )
            p.goto("http://127.0.0.1:8044/")
            p.wait_for_selector(".job")
            p.wait_for_timeout(1000)
            print(
                p.evaluate(
                    '({lcp:window.lcp,cls:window.cls,bytes:performance.getEntriesByType("resource").reduce((n,x)=>n+x.transferSize,0)})'
                )
            )
            browser.close()
    finally:
        server.terminate()
        server.wait()
