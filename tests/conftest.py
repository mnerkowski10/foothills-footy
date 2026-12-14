"""Shared fixtures: a local web server for the app, a browser, and a fake Firebase.

Run:  pip install pytest playwright && playwright install chromium
      pytest tests -q
"""
import functools
import http.server
import json
import pathlib
import threading

import pytest
from fakefb import FakeFB
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
MEDIA = ROOT / "tests" / "media"
SHOTS = ROOT / "tests" / "screenshots"


class _Quiet(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".webmanifest": "application/manifest+json"}

    def log_message(self, *a):
        pass


@pytest.fixture(scope="session")
def server():
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_Quiet, directory=str(ROOT)))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{httpd.server_address[1]}"
    httpd.shutdown()


@pytest.fixture(scope="session")
def browser():
    with sync_playwright() as p:
        b = p.chromium.launch()
        yield b
        b.close()


@pytest.fixture
def fb():
    return FakeFB()


def _media(ctx):
    ctx.route("**/fonts.googleapis.com/**", lambda r: r.abort())
    ctx.route("**/fonts.gstatic.com/**", lambda r: r.abort())
    ctx.route("**/vid.cdn-website.com/**", lambda r: r.fulfill(status=200, content_type="video/mp4", body=(MEDIA / "clip.mp4").read_bytes()))
    ctx.route("**/irp.cdn-website.com/**", lambda r: r.fulfill(
        status=200, content_type="audio/mpeg" if r.request.url.endswith(".mp3") else "image/jpeg",
        body=(MEDIA / ("voice.mp3" if r.request.url.endswith(".mp3") else "poster.jpg")).read_bytes()))


@pytest.fixture
def open_app(browser, server):
    """open_app(fb=None, w=390, h=844, storage=None, speed=1, path="/index.html", ua=None) -> page. fb None means Firebase can't be reached."""
    ctxs = []

    def _open(fb=None, w=390, h=844, storage=None, speed=1, ctx=None, path="/index.html", ua=None):
        if ctx is None:
            ctx = browser.new_context(viewport={"width": w, "height": h}, has_touch=True, device_scale_factor=2, **({"user_agent": ua} if ua else {}))
            ctxs.append(ctx)
            _media(ctx)
            for host in ("identitytoolkit.googleapis.com", "securetoken.googleapis.com", "firestore.googleapis.com"):
                ctx.route(f"**/{host}/**", fb.handle if fb else (lambda r: r.abort()))
            ctx.add_init_script(f"window.__fast = 1; window.__speed = {speed};")
            for k, v in (storage or {}).items():
                ctx.add_init_script(f"if (!localStorage.getItem({json.dumps(k)})) localStorage.setItem({json.dumps(k)}, {json.dumps(json.dumps(v))});")
        page = ctx.new_page()
        page.errors = []
        page.on("pageerror", lambda e: page.errors.append(str(e)))
        page.goto(server + path)
        page.wait_for_selector("#app:not([hidden])")
        return page

    yield _open
    for c in ctxs:
        c.close()


def shot(page, name):
    SHOTS.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(SHOTS / f"{name}.png"))
