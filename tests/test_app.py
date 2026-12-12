"""End-to-end checks: sign-in, players, sessions, progress saved to (fake) Firebase, and the move library."""
import re

from conftest import shot


def add_player(page, name="Sam"):
    page.fill("#pnN", name)
    page.click("#pnGo")


def create_account(page, email="mom@example.com", pw="secret1"):
    page.click("#gMake")
    page.fill("#acE", email)
    page.fill("#acP", pw)
    page.click("#acGo")


def run_session(page):
    """Click through a whole session quickly: Start (skips rest), then wait for the fast clock."""
    page.wait_for_selector("#play")
    while page.locator("#play").count():
        b = page.locator("#pNext")
        if b.count() and "Start" in b.inner_text():
            b.click()
        page.wait_for_timeout(60)


def test_loading_screen_has_logo_only(open_app):
    page = open_app()
    # The splash is removed once the app is ready; check its parts from the page source.
    html = page.evaluate("document.documentElement.outerHTML")
    assert "ffsl-icon-512.png" in html and "sp-ring" in html and "ballsvg" not in html and "sp-ball" not in html


def test_gate_then_create_account_and_first_player(open_app, fb):
    page = open_app(fb)
    assert page.locator("#gMake").is_visible() and page.locator("#gGuest").is_visible()
    shot(page, "gate")
    create_account(page)
    page.wait_for_selector("#pnN")
    add_player(page, "Sam")
    page.wait_for_selector("#hStart")
    assert "SAM" in page.inner_text(".h")
    uid = fb.emails["mom@example.com"][1]
    page.wait_for_timeout(300)
    players = fb.players(uid)
    assert [p["name"] for p in players.values()] == ["Sam"]
    shot(page, "home")
    assert not page.errors


def test_guest_then_save_account_keeps_progress(open_app, fb):
    page = open_app(fb, speed=60)
    page.click("#gGuest")
    page.wait_for_selector("#pnN")
    add_player(page, "Ava")
    page.click("#hStart")
    run_session(page)
    page.wait_for_selector(".done")
    assert "NICE WORK, AVA" in page.inner_text(".done h1")
    assert "1 of 3" in page.inner_text(".done")
    page.click("#dHome")
    guest_uid = page.evaluate("window.__ffs.S.auth.uid")
    # save the guest as a real account: same uid, progress stays
    page.click("[data-tab=settings]")
    page.click("#sMake")
    page.fill("#acE", "dad@example.com")
    page.fill("#acP", "secret1")
    page.click("#acGo")
    page.wait_for_selector("text=Signed in as")
    assert fb.emails["dad@example.com"][1] == guest_uid
    page.wait_for_timeout(300)
    (ava,) = fb.players(guest_uid).values()
    assert ava["stats"]["sessions"] == 1 and ava["weeks"]["w1"] == 1 and len(ava["moves"]) == 10


def test_second_phone_signs_in_and_sees_players(open_app, fb):
    a = open_app(fb, speed=60)
    create_account(a)
    a.wait_for_selector("#pnN")
    add_player(a, "Sam")
    a.click("[data-tab=plan]")
    a.click("[data-go='2']")
    run_session(a)
    a.wait_for_selector(".done")
    a.wait_for_timeout(300)

    b = open_app(fb)
    b.click("#gIn")
    b.fill("#acE", "mom@example.com")
    b.fill("#acP", "wrong-pw")
    b.click("#acGo")
    b.wait_for_selector("text=That email and password don’t match.")
    b.fill("#acP", "secret1")
    b.click("#acGo")
    b.wait_for_selector("#hStart")
    assert "SAM" in b.inner_text(".h")
    b.click("[data-tab=progress]")
    txt = b.inner_text("#view")
    assert re.search(r"1\s+Sessions", txt, re.I)
    assert "Week 2: Sole control" in txt


def test_players_switch_and_each_has_own_progress(open_app, fb):
    page = open_app(fb, speed=60)
    create_account(page)
    page.wait_for_selector("#pnN")
    add_player(page, "Sam")
    page.click("[data-fav=first-touches]")
    page.click("#lGo")
    run_session(page)
    page.click("#dHome")
    page.click("#whoBtn")
    page.click("#whoAdd")
    add_player(page, "Leo")
    page.wait_for_selector("#hStart")
    assert "LEO" in page.inner_text(".h")
    assert page.inner_text(".stat b >> nth=0") == "0"
    page.click("#whoBtn")
    page.click("text=Sam")
    assert "SAM" in page.inner_text(".h")
    assert page.inner_text(".stat b >> nth=0") == "1"     # day streak


def test_quit_early_keeps_finished_moves_but_not_plan_credit(open_app, fb):
    page = open_app(fb, speed=60)
    page.click("#gGuest")
    page.wait_for_selector("#pnN")
    add_player(page)
    page.click("#hStart")
    page.wait_for_selector("#play")
    # finish the first two moves, then stop
    while page.evaluate("window.__ffs.P && window.__ffs.P.i") < 2:
        b = page.locator("#pNext")
        if b.count() and "Start" in b.inner_text():
            b.click()
        page.wait_for_timeout(50)
    page.click("#pX")
    page.click("#qStop")
    page.wait_for_selector(".done")
    assert "GOOD EFFORT" in page.inner_text(".done h1")
    s = page.evaluate("window.__ffs.S.players[0]")
    assert s["stats"]["sessions"] == 1 and not s["weeks"].get("w1") and len(s["moves"]) == 2


def test_move_library_detail_and_levels(open_app, fb):
    page = open_app(fb, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    add_player(page)
    page.click("[data-tab=moves]")
    assert page.locator("[data-mv]").count() == 22
    page.click("[data-mv=pull-back]")
    assert "PULL-BACK" in page.inner_text(".h")
    assert page.locator("#mLv button").count() == 3
    assert page.locator("#mAng button").count() == 2           # Coach + My view on Easy
    src = page.get_attribute("#mVid", "src")
    assert src.startswith("https://vid.cdn-website.com/") and "pull-back-easy" in src
    page.click("#mAng [data-a=me]")
    assert "1st-person-pull-back" in page.get_attribute("#mVid", "src")
    page.click("#mLv [data-i='2']")
    assert "pull-back-hard" in page.get_attribute("#mVid", "src")
    assert page.locator("#mAng").count() == 0                   # no first-person view on Hard
    assert "picture it" in page.inner_text("#view").lower() and page.locator(".steps li").count() == 3
    shot(page, "move")


def test_works_offline_without_firebase(open_app):
    page = open_app(None, speed=60)        # Firebase can't be reached
    page.click("#gGuest")
    page.wait_for_selector("#pnN")
    add_player(page)
    page.click("#hStart")
    run_session(page)
    page.wait_for_selector(".done")
    assert "Saved on this device" in page.inner_text(".done")
    assert not page.errors


def test_sign_out_and_back(open_app, fb):
    page = open_app(fb)
    create_account(page)
    page.wait_for_selector("#pnN")
    add_player(page, "Sam")
    page.click("[data-tab=settings]")
    page.click("#sOut")
    page.click("#outGo")
    page.wait_for_selector("#gMake")
    page.click("#gIn")
    page.fill("#acE", "mom@example.com")
    page.fill("#acP", "secret1")
    page.click("#acGo")
    page.wait_for_selector("#hStart")
    assert "SAM" in page.inner_text(".h")


def test_layout_fits_small_and_large(open_app, fb):
    for w, h in ((360, 640), (390, 844), (820, 1180)):
        page = open_app(fb, w=w, h=h, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
        add_player(page, "Maximiliana")
        over = page.evaluate("""() => document.documentElement.scrollWidth > innerWidth ?
            [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1)
              .slice(0, 5).map(e => e.tagName + '.' + e.className + ' ' + Math.round(e.getBoundingClientRect().right)).join(' | ') : ''""")
        assert not over, f"sideways scroll at {w}x{h}: {over}"
        shot(page, f"home-{w}")
