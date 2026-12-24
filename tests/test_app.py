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


def start_week(page, n=1):
    """Start a 4-week plan session from the Train tab (the home page leads with the skill of the week)."""
    page.click("[data-tab=train]")
    page.click(f"[data-wk='{n}']")
    page.click("#lGo")


def skip_rest(page):
    """Start the move now if Coach is still reading the steps or counting down. Done in the page so a redraw can't race it."""
    page.evaluate("(() => { const p = window.__ffs.P; if (p && p.phase !== 'go') p.startGo(); })()")


def run_session(page):
    """Click through a whole session quickly: Start now (skips rest), then wait for the fast clock."""
    page.wait_for_selector("#play")
    while page.locator("#play").count():
        skip_rest(page)
        page.wait_for_timeout(60)


def test_loading_screen_has_badge_only(open_app):
    page = open_app()
    # The splash is removed once the app is ready; check its parts from the page source.
    html = page.evaluate("document.documentElement.outerHTML")
    assert "ffc-badge.svg" in html and "sp-ring" in html and "SKILLS <span>&amp; DRILLS" in html and "ballsvg" not in html and "sp-ball" not in html


def test_gate_then_create_account_and_first_player(open_app, fb):
    page = open_app(fb)
    assert page.locator("#gMake").is_visible() and page.locator("#gGuest").is_visible()
    shot(page, "gate")
    create_account(page)
    page.wait_for_selector("#pnN")
    add_player(page, "Sam")
    page.wait_for_selector("#hSow")
    assert "HI, SAM." in page.inner_text(".hb-hi")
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
    start_week(page)
    run_session(page)
    page.wait_for_selector(".done")
    assert "NICE WORK, AVA" in page.inner_text(".done h1")
    assert "1 of 3" in page.inner_text(".done")
    page.click("#dHome")
    guest_uid = page.evaluate("window.__ffs.S.auth.uid")
    # save the guest as a real account: same uid, progress stays
    page.click("[data-tab=settings]")
    page.click("#sParent")                                  # a plain click opens it in tests; parents hold it
    page.click("#sMake")
    page.fill("#acE", "dad@example.com")
    page.fill("#acP", "secret1")
    page.click("#acGo")
    page.wait_for_selector("text=Account created")
    page.click("#sParent")                                  # the account now shows in the parent area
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
    a.click("[data-tab=train]")
    a.click("[data-wk='2']")
    a.click("#lGo")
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
    b.wait_for_selector("#hSow")
    assert "HI, SAM." in b.inner_text(".hb-hi")
    b.click("[data-tab=progress]")
    txt = b.inner_text("#view")
    assert re.search(r"1\s+Sessions", txt, re.I)
    assert "Week 2: Sole control" in txt


def test_players_switch_and_each_has_own_progress(open_app, fb):
    page = open_app(fb, speed=60)
    create_account(page)
    page.wait_for_selector("#pnN")
    add_player(page, "Sam")
    page.click("[data-tab=train]")                                       # coach playlists sit on Train
    page.click("[data-fav=first-touches]")
    page.click("#lGo")
    run_session(page)
    page.click("#dHome")
    page.click("#whoBtn")
    page.click("#whoAdd")
    add_player(page, "Leo")
    page.wait_for_selector("#hSow")
    assert "HI, LEO." in page.inner_text(".hb-hi")
    assert "No sessions yet" in page.inner_text(".act")
    page.click("[data-tab=progress]")
    assert page.inner_text(".stat b >> nth=0") == "0"
    page.click("#whoBtn")
    page.click("text=Sam")
    page.click("#tabs .tab-home")
    assert "HI, SAM." in page.inner_text(".hb-hi")
    assert page.locator(".act-r").count() == 1 and "First Touches" in page.inner_text(".act")
    page.click("[data-tab=progress]")
    assert page.inner_text(".stat b >> nth=0") == "1"     # sessions


def test_quit_early_keeps_finished_moves_but_not_plan_credit(open_app, fb):
    page = open_app(fb, speed=60)
    page.click("#gGuest")
    page.wait_for_selector("#pnN")
    add_player(page)
    start_week(page)
    page.wait_for_selector("#play")
    # finish the first two moves, then stop
    while page.evaluate("window.__ffs.P && window.__ffs.P.i") < 2:
        skip_rest(page)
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
    page.click("[data-tab=skills]")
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
    assert page.locator(".steps li").count() == 3 and page.locator("#mTips").is_hidden()
    page.click(".mv-tabs [data-t=tips]")
    assert "picture it" in page.inner_text("#mTips").lower() and page.locator("#mSteps").is_hidden()
    shot(page, "move")


def test_works_offline_without_firebase(open_app):
    page = open_app(None, speed=60)        # Firebase can't be reached
    page.click("#gGuest")
    page.wait_for_selector("#pnN")
    add_player(page)
    start_week(page)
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
    page.click("#sParent")
    page.click("#sOut")
    page.click("#outGo")
    page.wait_for_selector("#gMake")
    page.click("#gIn")
    page.fill("#acE", "mom@example.com")
    page.fill("#acP", "secret1")
    page.click("#acGo")
    page.wait_for_selector("#hSow")
    assert "HI, SAM." in page.inner_text(".hb-hi")


def test_layout_fits_small_and_large(open_app, fb):
    for w, h in ((360, 640), (390, 844), (820, 1180)):
        page = open_app(fb, w=w, h=h, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
        add_player(page, "Maximiliana")
        over = page.evaluate("""() => document.documentElement.scrollWidth > innerWidth ?
            [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1)
              .slice(0, 5).map(e => e.tagName + '.' + e.className + ' ' + Math.round(e.getBoundingClientRect().right)).join(' | ') : ''""")
        assert not over, f"sideways scroll at {w}x{h}: {over}"
        shot(page, f"home-{w}")


def test_footer_has_outline_icons_white_labels_and_logo_in_the_middle(open_app, fb):
    page = open_app(fb, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    add_player(page)
    tabs = page.locator("#tabs button")
    assert tabs.count() == 5
    assert tabs.nth(2).get_attribute("data-tab") == "home" and "ffc-logo-341c823e.svg" in tabs.nth(2).inner_html()
    assert page.locator("#tabs svg.ti").count() == 4                      # line icons, no emoji
    assert page.eval_on_selector("#tabs button[data-tab=train]", "b => getComputedStyle(b).color") == "rgb(255, 255, 255)"   # white labels
    # nothing covers the top of the logo (the fade above the footer sits behind it)
    assert page.evaluate("(() => { const r = document.querySelector('#tabs .tab-home img').getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + 4); return e && e.closest('.tab-home') !== null; })()")
    page.click("[data-tab=skills]")
    assert page.locator("[data-mv]").count() == 22
    page.click("#tabs .tab-home")
    page.wait_for_selector("#hSow")
    assert page.title() == "Foothills Skills & Drills"
    shot(page, "footer")


def test_player_shows_the_whole_video_with_a_big_timer(open_app, fb):
    page = open_app(fb, speed=4, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    add_player(page)
    start_week(page)
    page.wait_for_selector("#play")
    # the start card: the session's name, its moves and the player settings
    st = page.evaluate("window.__ffs.P")
    assert st["phase"] == "start" and st["voice"] is True and st["i"] == 0
    assert "Week 1" in page.inner_text("#pTitle")
    assert page.locator("#pList li").count() == 10
    for label in ("Coach instructions", "Rest time", "Sound", "Video speed"):
        assert label in page.inner_text("#pSets1"), label
    page.click("#pSets1 button:has-text('5 sec')")
    assert page.evaluate("window.__ffs.S.set.rest") == 5
    assert page.evaluate("getComputedStyle(document.querySelector('#play')).backgroundColor") == "rgb(10, 10, 10)"
    shot(page, "player-start")
    # Coach goes first: the steps are read over the move before it starts
    page.click("#pGo")
    page.wait_for_function("window.__ffs.P.phase === 'coach'")
    assert page.locator("#pCap").is_visible() and "Step " in page.text_content("#pCapN")
    assert "Move 1 of 10" in page.text_content("#pMv")
    # the whole 3:4 video shows on a phone, never cropped, with plain black above and below it
    vw, vh = page.viewport_size["width"], page.viewport_size["height"]
    col = page.locator("#ffslx .col").bounding_box()
    assert abs(col["width"] - vw) < 2 and abs(col["height"] - vw * 4 / 3) < 2, col
    assert page.evaluate("getComputedStyle(document.querySelector('#pV1')).objectFit") == "contain"
    assert page.evaluate("getComputedStyle(document.querySelector('#pBlur')).opacity") == "0"
    shot(page, "player-coach")
    # settings during play pause it until Done
    page.click("#pSet")
    assert page.locator("#pSheet").is_visible() and page.evaluate("window.__ffs.P.run") is False
    page.click("#pSetDone")
    page.wait_for_function("window.__ffs.P.run === true")
    # the move: a big seconds timer, white until the last 3 seconds
    skip_rest(page)
    page.wait_for_function("window.__ffs.P.phase === 'go'", timeout=10000)
    assert 45 < int(page.inner_text("#pTnum")) <= 60
    assert page.locator("#pTnum").bounding_box()["height"] > 100
    assert page.evaluate("getComputedStyle(document.querySelector('#pTnum')).color") == "rgb(255, 255, 255)"
    assert page.inner_text("#pNm") and "Next:" in page.inner_text("#pNxt")
    shot(page, "player-go")
    # tap the video for the buttons
    page.mouse.click(vw / 2, vh / 2)
    page.wait_for_selector("#pCtl.on")
    page.click("#pPP")
    assert page.evaluate("window.__ffs.P.run") is False
    page.click("#qKeep")
    assert page.evaluate("window.__ffs.P.run") is True
    page.mouse.click(vw / 2, vh / 2)
    page.wait_for_selector("#pCtl.on")
    page.click("#pNext")
    assert page.evaluate("window.__ffs.P.i") == 1 and page.evaluate("window.__ffs.P.phase") == "coach"
    page.click("#pPrev")
    assert page.evaluate("window.__ffs.P.i") == 0
    page.click("#pX")                                                    # X pauses, with End session there
    page.wait_for_selector("#qStop")
    assert "Paused" in page.inner_text(".pq")
    page.click("#qKeep")
    assert page.evaluate("window.__ffs.P") is not None
    page.click("#pX")
    page.click("#qStop")
    page.wait_for_selector("#play", state="detached")


def test_player_with_coach_off_rests_then_goes(open_app, fb):
    page = open_app(fb, speed=8, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    add_player(page)
    start_week(page)
    page.wait_for_selector("#play")
    page.click("#pSets1 [data-k=coach]:has-text('Off')")
    assert page.evaluate("window.__ffs.P.voice") is False
    page.click("#pGo")
    page.wait_for_function("window.__ffs.P.phase === 'rest'")
    assert "Move 1 of 10" in page.text_content("#pRLab") and page.inner_text("#pRNm")
    page.wait_for_function("window.__ffs.P.phase === 'go'", timeout=10000)
    page.click("#pX")
    page.click("#qStop")
    page.wait_for_selector("#play", state="detached")


def test_player_on_a_computer_keeps_the_whole_video_in_the_middle(open_app, fb):
    page = open_app(fb, w=1280, h=800, speed=4, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    add_player(page)
    start_week(page)
    page.wait_for_selector("#play")
    page.click("#pGo")
    skip_rest(page)
    page.wait_for_function("window.__ffs.P.phase === 'go'", timeout=10000)
    col = page.locator("#ffslx .col").bounding_box()
    assert abs(col["height"] - 800) < 2 and abs(col["width"] - 600) < 2 and abs(col["x"] - 340) < 2, col
    tm, nm = page.locator("#pTimer").bounding_box(), page.locator("#pStrip").bounding_box()
    assert nm["x"] < col["x"] and tm["x"] + tm["width"] > col["x"] + col["width"]   # name on the left, timer on the right
    assert page.locator("#pX2").is_visible()
    shot(page, "player-computer")


def test_home_is_a_band_a_skill_of_the_week_ticket_this_week_and_where_you_left_off(open_app, fb):
    page = open_app(fb, speed=60, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    add_player(page)
    page.wait_for_selector("#hSow")
    assert "HI, SAM." in page.inner_text(".hb-hi") and page.locator(".hb-band svg.court").count() == 1
    assert page.locator(".hero, #hStart, .stats, #hNew, .pl-row, #hPick").count() == 0   # stats and playlists live on other tabs
    assert "MY ACTIVITY" in page.inner_text(".act h2").upper() and "No sessions yet" in page.inner_text(".act")
    assert page.locator(".wk, .wk-d, .act-sk").count() == 0              # no week circles or session count; no streak yet
    sow = page.inner_text(".sow")
    assert "SKILL OF THE WEEK" in sow.upper() and "0 of 3 times this week" in sow
    name = page.inner_text("#hSow b")
    assert page.inner_text("#hGo") == "Practice it"
    lo = page.inner_text("#hTrain")
    assert "START HERE" in lo.upper() and "Week 1: First touches" in lo and "Session 1 of 3" in lo
    assert "week 1" in page.get_attribute("#hTrain", "aria-label")
    band, tk = page.locator(".hb-band").bounding_box(), page.locator(".tk").bounding_box()
    assert tk["y"] < band["y"] + band["height"] - 40                        # the ticket sits over the bottom of the band
    go = page.locator("#hGo").bounding_box()
    assert go["x"] > tk["x"] + 8 and go["x"] + go["width"] < tk["x"] + tk["width"] - 8   # the button stays inside the ticket
    page.click("#hGo")
    run_session(page)
    page.wait_for_selector(".done")
    page.click("#dHome")
    page.wait_for_selector("#hSow")
    assert "1 of 3 times this week" in page.inner_text(".sow") and page.locator(".tk .pips .on").count() == 1
    assert page.inner_text("#hSow b") == name
    assert page.locator(".act-r").count() == 1 and name.lower() in page.inner_text(".act-r").lower() and "Today" in page.inner_text(".act-r")
    page.click("#hTrain")
    page.wait_for_selector("#play")
    assert "Week 1" in page.inner_text("#pTitle")
    page.click("#pBack")
    page.wait_for_selector("#hSow")
    page.click("[data-tab=train]")                                         # a coach playlist becomes where you left off
    page.click("[data-fav=starter]")
    page.click("#lGo")
    run_session(page)
    page.wait_for_selector(".done")
    page.click("#dHome")
    page.wait_for_selector("#hSow")
    lo = page.inner_text("#hTrain")
    assert "WHERE YOU LEFT OFF" in lo.upper() and "10-Minute Starter" in lo
    shot(page, "home-b")
    assert not page.errors


def test_my_activity_shows_the_latest_sessions_and_a_streak(open_app, fb):
    page = open_app(fb, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    add_player(page)
    page.wait_for_selector("#hSow")
    page.evaluate("""() => { const ps = JSON.parse(localStorage.ffsPlayers), p = ps[0], d = new Date(), k = x => x.toISOString().slice(0, 10);
      const t = k(new Date(d.getTime() - d.getTimezoneOffset() * 6e4)), r = (name, kind, ref) => ({ at: Date.now(), day: t, kind, ref, name, n: 8, secs: 480, full: true });
      p.recent = [r('Week 2: Sole control', 'plan', 'w2'), r('10-Minute Starter', 'fav', 'starter'), r('V-Pull Back', 'move', 'v-pull:0'), r('First Touches', 'fav', 'first-touches')];
      p.stats.streak = 3; p.stats.lastDay = t; localStorage.ffsPlayers = JSON.stringify(ps); }""")
    page.reload()
    page.wait_for_selector("#hSow")
    rows = page.locator(".act-r")
    assert rows.count() == 3 and "Week 2: Sole control" in rows.nth(0).inner_text()   # newest first, three at most
    assert "Today · 8 moves · 8 min" in rows.nth(0).inner_text() and "First Touches" not in page.inner_text(".act")
    assert "3-day streak" in page.inner_text(".act-sk")
    assert not page.errors


def test_light_is_the_default_and_dark_is_a_switch_in_settings(open_app, fb):
    page = open_app(fb, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    add_player(page)
    page.wait_for_selector("#hSow")
    theme = lambda: page.evaluate("document.documentElement.dataset.theme")
    assert theme() == "light"
    bg = lambda sel: page.eval_on_selector(sel, "e => getComputedStyle(e).backgroundColor")
    assert bg("body") == "rgb(239, 239, 236)" and "10, 10, 10" in bg(".top")     # gray middle, black header
    assert page.eval_on_selector("#hSow b", "e => getComputedStyle(e).color") == "rgb(10, 10, 10)"   # black text on the white card
    page.click("[data-tab=settings]")
    assert "Look" in page.inner_text("#view") and "Only changes this phone" in page.inner_text("#view")
    assert page.get_attribute("#sTheme [data-th=light]", "aria-pressed") == "true"
    page.click("#sTheme [data-th=dark]")
    assert theme() == "dark" and page.get_attribute("#sTheme [data-th=dark]", "aria-pressed") == "true"
    assert bg("body") == "rgb(10, 10, 10)"
    assert page.evaluate("localStorage.getItem('ffsTheme')") == '"dark"'
    page.reload()
    page.wait_for_selector("#hSow")
    assert theme() == "dark"
    shot(page, "home-dark")
    assert not page.errors


def test_no_emoji_anywhere(open_app, fb):
    page = open_app(fb, speed=60, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    add_player(page)
    emoji = re.compile("[\U0001F300-\U0001FAFF\u2600-\u27BF\u2B50\uFE0F]")
    for tab in ("home", "train", "skills", "progress", "settings"):
        page.click(f"[data-tab={tab}]") if tab != "home" else page.click("#tabs .tab-home")
        assert not emoji.search(page.inner_text("#view")), tab
    page.click("[data-tab=progress]")
    assert page.locator(".badge .bi svg").count() == 9 and page.locator(".badge .e").count() == 0
    page.click("#tabs .tab-home")
    page.click("#hGo")
    run_session(page)
    page.wait_for_selector(".done")
    assert page.locator(".done-ok svg").count() == 1 and not emoji.search(page.inner_text(".done"))
    assert page.locator(".done .badge.got .bi svg").count() >= 1              # First session badge, as a lime icon
    shot(page, "done")


def test_move_page_h1_layout(open_app, fb):
    page = open_app(fb, w=390, h=844, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    add_player(page)
    page.click("[data-tab=skills]")
    page.click("[data-mv=v-pull]")
    page.wait_for_selector("#mVid")
    assert page.locator("#tabs").is_hidden()                              # no footer on the move page
    for b in ("#mBack", "#mPrev", "#mPlay", "#mNext", "#mTime", "#mSpd", "#mFs", "#mHear", "#mGo"):
        assert page.locator(b).is_visible(), b
    vid = page.locator("#mVid").bounding_box()
    assert vid["width"] >= 389 and vid["height"] > 0.5 * 844               # full width and tall
    assert page.locator("#mVid").get_attribute("controls") is None        # our own controls under the video
    assert page.locator("#mProg i").count() == 12                         # one segment per move in Skills
    assert "Skills · 11 of 12" in page.inner_text(".mv-ctx")
    # the controls and the move name fit on the first screen
    assert page.locator("#mHear").bounding_box()["y"] + 40 < 844
    page.click("#mSpd")
    assert page.inner_text("#mSpd") == "0.5×" and page.evaluate("document.querySelector('#mVid').playbackRate") == 0.5
    page.click("#mSpd")
    assert page.inner_text("#mSpd") == "1×"
    assert page.locator(".item.now").count() == 1 and "V-Pull Back" in page.inner_text(".item.now")
    page.click("#mNext")
    assert "CROQUETA" in page.inner_text(".mv-name .h")
    page.click("#mPrev")
    assert "V-PULL BACK" in page.inner_text(".mv-name .h")
    assert page.locator("#mMini").is_hidden()
    page.evaluate("document.querySelector('.mv-tabs').scrollIntoView()")
    page.wait_for_timeout(300)
    assert page.locator("#mMini").is_visible()                            # mini player once the video scrolls away
    shot(page, "move-h1")
    page.click("#mBack")
    page.wait_for_selector("[data-mv]")
    assert page.locator("#tabs").is_visible()
    assert not page.errors


def test_player_makes_and_edits_their_own_playlist(open_app, fb):
    page = open_app(fb, w=390, h=844, speed=60)
    create_account(page)
    page.wait_for_selector("#pnN")
    add_player(page, "Sam")
    page.click("[data-tab=train]")                                       # my playlists sit on Train
    page.wait_for_selector("#hNew")
    assert "MY PLAYLISTS" in page.inner_text("#view")
    assert page.locator("[data-my], #hNew").first.bounding_box()["y"] < page.locator("[data-fav]").first.bounding_box()["y"]
    # new playlist: name it, then tick moves from the library
    page.click("#hNew")
    assert page.input_value("#plN") == "Sam’s playlist"
    page.fill("#plN", "Left foot")
    page.click("#plNext")
    page.wait_for_selector("#amGo")
    assert page.locator("#tabs").is_hidden() and page.locator("#amGo").is_disabled()
    page.click("#amF [data-f=warm]")
    assert page.locator(".am-ck").count() == 5
    page.check(".am-ck[data-id=toe-taps]")
    page.check(".am-ck[data-id=warm-pull-back]")
    # watch a move before ticking it: the picture opens its clip
    page.click("[data-pv=warm-pull-back]")
    assert page.locator("#pvVid").count() == 1
    assert page.is_disabled("#pvAdd") and page.inner_text("#pvAdd") == "Ticked"   # already ticked
    page.click("#pvX")
    page.wait_for_selector("#sheet", state="hidden")
    page.click("#amF [data-f=skill]")
    page.click("[data-pv=pull-push]")
    page.wait_for_selector("#pvVid")
    page.click("#pvAdd")                                                 # ticks it from the preview
    page.wait_for_selector("#sheet", state="hidden")
    assert page.is_checked(".am-ck[data-id=pull-push]")
    page.uncheck(".am-ck[data-id=pull-push]")
    page.click("#amF [data-f=skill]")
    page.check(".am-ck[data-id=pull-push]")
    assert page.inner_text("#amGo") == "Add 3 moves"
    shot(page, "playlist-add")
    page.click("#amGo")
    # the playlist page
    page.wait_for_selector("#plList")
    assert "LEFT FOOT" in page.inner_text(".pl-nm") and page.inner_text("#plTime") == "3:00"
    assert "TOE TAPS" in page.inner_text("#plHero")
    assert page.locator(".pl-it").count() == 3
    page.click("[data-up='0']")
    page.click("[data-up='0']")
    assert page.inner_text("#plTime") == "3:30" and "1:30" in page.inner_text(".pl-it >> nth=0")
    page.click("[data-dn='1']")
    assert page.inner_text("#plTime") == "3:15"
    page.select_option("[data-lv='1']", "2")                                 # warm pull back, third level
    # reorder with the keyboard, then by dragging
    page.focus("[data-g='0']")
    page.keyboard.press("ArrowDown")
    names = lambda: page.locator(".pl-it .tx b").all_inner_texts()
    assert names() == ["Sole Pull-Back", "Toe Taps", "Sole Pull & Push"], names()
    g = page.locator("[data-g='2']").bounding_box()
    page.mouse.move(g["x"] + g["width"] / 2, g["y"] + g["height"] / 2)
    page.mouse.down()
    for dy in range(0, 200, 20):
        page.mouse.move(g["x"] + g["width"] / 2, g["y"] + g["height"] / 2 - dy)
    page.mouse.up()
    page.wait_for_timeout(100)
    assert names() == ["Sole Pull & Push", "Sole Pull-Back", "Toe Taps"], names()   # the last move is now first
    page.click("[data-rm='0']")
    assert page.locator(".pl-it").count() == 2
    shot(page, "playlist")
    # rename, then check it saved to the account
    page.click("#plRen")
    page.fill("#plN", "Weak foot")
    page.click("#plSv")
    assert "WEAK FOOT" in page.inner_text(".pl-nm") and page.inner_text("#plTime") == "2:15"
    assert "SOLE PULL-BACK" in page.inner_text("#plHero")
    page.wait_for_timeout(1200)
    uid = fb.emails["mom@example.com"][1]
    (sam,) = fb.players(uid).values()
    (pl,) = sam["playlists"]
    assert pl["name"] == "Weak foot" and len(pl["items"]) == 2
    lvl = {it["id"]: it for it in pl["items"]}
    assert lvl["toe-taps"]["secs"] == 90 and lvl["warm-pull-back"]["v"] == 2 and lvl["warm-pull-back"]["secs"] == 45
    # play it all
    page.click("#plGo")
    run_session(page)
    page.wait_for_selector(".done")
    page.click("#dHome")
    page.wait_for_selector("#plList")                                          # Done goes back to the playlist
    page.click("#plBack")
    page.wait_for_selector("[data-my]")
    assert "Weak foot" in page.inner_text("[data-my]") and "2 moves" in page.inner_text("[data-my]")
    page.wait_for_timeout(300)
    (sam,) = fb.players(uid).values()
    assert sam["recent"][0]["kind"] == "mine" and sam["recent"][0]["name"] == "Weak foot"
    # delete it
    page.click("[data-my]")
    page.click("#plRen")
    page.click("#plDel")
    page.click("#plDelGo")
    page.wait_for_selector("#hNew")
    assert page.locator("[data-my]").count() == 0
    assert not page.errors


def test_plus_on_every_move_adds_it_to_a_playlist(open_app, fb):
    page = open_app(fb, w=390, h=844, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    html = page.evaluate("document.documentElement.outerHTML")
    assert 'class="field"' in html                                        # court lines on the loading screen
    assert "ffc-logo-341c823e.svg" in page.get_attribute(".top-logo", "src")   # the site's logo up top
    add_player(page, "Sam")
    page.click("[data-tab=skills]")
    assert page.locator("[data-add]").count() == page.locator("[data-mv]").count() == 22
    # no playlists yet: the + starts one with this move
    page.click("[data-add=croqueta]")
    page.click("#atNew")
    assert page.input_value("#plN") == "Sam’s playlist"
    page.click("#plNext")
    page.wait_for_selector("#sheet", state="hidden")
    # then the + offers that playlist
    page.click("[data-add=toe-taps]")
    assert "1 move" in page.inner_text("[data-to]")
    page.click("[data-to]")
    shot(page, "moves-plus")
    # and the move page has a + too
    page.click("[data-mv=pull-back]")
    page.click("#mLv [data-i='1']")
    page.click("#mAdd")
    assert "Medium level" in page.inner_text("#sheetBody")
    page.click("[data-to]")
    pls = page.evaluate("window.__ffs.S.players[0].playlists")
    assert len(pls) == 1 and [(i["id"], i["v"]) for i in pls[0]["items"]] == [("croqueta", 0), ("toe-taps", 0), ("pull-back", 1)]
    assert not page.errors


def test_gate_has_court_lines(open_app, fb):
    page = open_app(fb)
    page.wait_for_selector("#gMake")
    assert page.locator(".gate .field").count() == 1
    shot(page, "gate-field")


def test_full_screen_on_a_computer_has_three_columns(open_app, fb):
    page = open_app(fb, w=1280, h=800, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    add_player(page)
    page.click("[data-tab=skills]")
    page.click("[data-mv=v-pull]")
    page.wait_for_selector("#mVid")
    page.click("#mFs")
    page.wait_for_function("document.querySelector('#view').classList.contains('fs-on')")
    for el in ("#mVid", "#mSteps", "#mGo", ".pg-lst", "#mBack"):
        assert page.locator(el).is_visible(), el
    pts, mid, ctl = (page.locator(c).bounding_box() for c in (".pg-pts", ".pg-mid", ".pg-ctl"))
    assert pts["x"] < mid["x"] < ctl["x"] and max(pts["y"], mid["y"], ctl["y"]) < 200   # steps | video | name, controls, Up next
    assert page.locator("#mVid").bounding_box()["height"] > 0.6 * 800
    shot(page, "move-full-screen-desktop")
    page.click("#mBack")                                                 # first Back only leaves full screen
    page.wait_for_function("!document.querySelector('#view').classList.contains('fs-on')")
    assert page.locator("#mVid").count() == 1
    page.click("#mGo")
    page.wait_for_selector("#play")
    assert page.locator("#pGo").is_visible()


ONE_LINE = """(() => {   // buttons whose label wraps onto a second line, or doesn't fit
  const bad = [];
  document.querySelectorAll('.btn, .chips button, .seg button, .tabs button, .lnk, .back, .pl-add, #ffslx button').forEach(b => {
    const r = b.getBoundingClientRect(); if (!r.width || !r.height) return;
    const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) { if (!n.textContent.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(n);
      if (new Set([...rg.getClientRects()].filter(c => c.width > 1).map(c => Math.round(c.top))).size > 1) bad.push(n.textContent.trim()); }
    if (b.scrollWidth > b.clientWidth + 1) bad.push('too wide: ' + b.textContent.trim());
  });
  return bad;
})()"""


def test_tabs_are_train_skills_progress_settings(open_app, fb):
    page = open_app(fb, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    add_player(page)
    assert page.locator("#tabs button").evaluate_all("bs => bs.map(b => b.dataset.tab)") == ["train", "skills", "home", "progress", "settings"]
    assert page.locator("#tabs button").all_inner_texts()[:2] == ["Train", "Skills"]
    page.click("[data-tab=train]")                                        # the plan, my playlists and Coach's playlists
    view = page.inner_text("#view")
    assert "WEEKLY PLAN" in view and "MY PLAYLISTS" in view and "COACH PLAYLISTS" in view and page.locator("[data-mv]").count() == 0
    assert page.locator("[data-wk]").count() == 4 and "UP NEXT" in page.inner_text("[data-wk='1']").upper()
    page.click("[data-wk='1']")
    assert "FIRST TOUCHES" in page.inner_text(".h") and page.locator("#lGo").is_visible()
    page.click("#lBack")
    page.wait_for_selector("[data-wk]")
    rows = page.locator(".pl-row.sh")                                     # three swipe rows: weekly plan, my playlists, coach playlists
    assert rows.count() == 3 and page.locator(".pl-row.sh [data-fav]").count() == 6
    w = [page.locator(f"[data-wk='{n}']").bounding_box() for n in (1, 2)]
    assert abs(w[0]["y"] - w[1]["y"]) < 2 and w[1]["x"] > w[0]["x"]
    page.click("[data-tab=skills]")                                       # the move library
    assert "SKILL LIBRARY" in page.inner_text("#view") and page.locator("[data-mv]").count() == 22
    assert page.locator("[data-wk], [data-fav], #hNew").count() == 0
    assert not page.errors


def test_button_text_stays_on_one_line_on_a_small_phone(open_app, fb):
    page = open_app(fb, w=360, h=740, speed=60)
    page.wait_for_selector("#gMake")
    assert page.evaluate(ONE_LINE) == [], "gate"
    page.click("#gMake")
    assert page.evaluate(ONE_LINE) == [], "create account"
    page = open_app(fb, w=360, h=740, speed=60, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    add_player(page)
    page.wait_for_selector("#hSow")
    assert page.evaluate(ONE_LINE) == [], "home"
    for tab in ("train", "skills", "progress", "settings"):
        page.click(f"[data-tab={tab}]")
        assert page.evaluate(ONE_LINE) == [], tab
    page.click("[data-tab=train]")
    page.click("[data-fav=first-touches]")
    assert page.evaluate(ONE_LINE) == [], "coach playlist"
    page.click("[data-mv]")
    page.wait_for_selector("#mVid")
    assert page.evaluate(ONE_LINE) == [], "move page"
    page.click("#mBack")
    page.click("#lGo")
    page.wait_for_selector("#play")
    assert page.evaluate(ONE_LINE) == [], "player"
    run_session(page)
    page.wait_for_selector(".done")
    assert page.evaluate(ONE_LINE) == [], "done"
    shot(page, "one-line-done")
    assert not page.errors


def test_rest_times_fit_on_one_row_and_the_skills_icon_is_a_ball(open_app, fb):
    page = open_app(fb, w=360, h=740, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    add_player(page)
    page.click("[data-tab=settings]")
    page.wait_for_selector("#sRest")
    chips = page.locator("#sRest button")
    assert chips.all_inner_texts() == ["5 sec", "10 sec", "20 sec"]
    tops = {round(b["y"]) for b in (chips.nth(i).bounding_box() for i in range(3))}
    assert len(tops) == 1, "the three rest times sit on one row"
    assert chips.nth(1).get_attribute("aria-label") == "10 seconds"
    page.click("#sRest [data-r='10']")
    assert page.locator("#sRest [data-r='10']").get_attribute("aria-pressed") == "true"
    # the ball is the site's own soccer ball icon, and Train is a filled tall cone in the same style
    assert page.locator("[data-tab=skills] svg .fl").count() == 1
    assert page.get_attribute("[data-tab=skills] svg .fl", "d").startswith("M12 2C6.48 2 2 6.48")
    assert page.locator("[data-tab=train] svg .fl").count() == 1
    shot(page, "rest-times-one-row")
    assert not page.errors


def test_progress_is_working_toward_stats_badges_week_and_recent(open_app, fb):
    page = open_app(fb, speed=60, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    add_player(page, "Ava")
    page.click("[data-tab=progress]")
    page.wait_for_selector(".wt")
    assert "AVA'S PROGRESS" in page.inner_text("#view").upper().replace("\u2019", "'")
    assert page.locator(".stats .stat").count() == 3
    page.click("#tabs .tab-home")
    page.click("#hGo")
    run_session(page)
    page.wait_for_selector(".done")
    page.click("#dHome")
    page.click("[data-tab=progress]")
    txt = page.inner_text("#view")
    assert "WORKING TOWARD" in txt.upper() and "to go" in txt
    assert re.search(r"1\s+Sessions", txt, re.I)
    assert page.locator(".bshelf .badge").count() == 9 and page.locator(".bshelf .badge.got").count() >= 1
    assert page.locator(".bshelf .badge >> nth=0").get_attribute("class").count("got") == 1   # earned first
    assert page.locator(".bars").count() == 1                        # last 7 days graph
    assert "RECENT SESSIONS" in txt.upper()
    assert "Longest streak" not in txt and "Most moves" not in txt   # those moved into All badges
    shot(page, "progress-light")
    page.click("#pAll")
    page.wait_for_selector("#pBests")
    sh = page.inner_text("#sheetBody")
    assert "Longest streak" in sh and "Most moves in one session" in sh and "Day streak" in sh
    assert page.locator("#sheetBody .badges .badge").count() == 9
    shot(page, "progress-all-badges")
    page.click("#sheetBody [data-close]")
    page.evaluate("document.documentElement.dataset.theme = 'dark'")
    shot(page, "progress-dark")
    assert not page.errors


def test_settings_players_edit_session_player_and_parent_area(open_app, fb):
    page = open_app(fb, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    add_player(page, "Sam")
    page.click("[data-tab=settings]")
    page.wait_for_selector("#sEdit")
    shot(page, "settings-light")
    page.evaluate("document.documentElement.dataset.theme = 'dark'")
    shot(page, "settings-dark")
    page.evaluate("document.documentElement.dataset.theme = 'light'")
    # one player: the edit icon opens their name and color
    page.click("#sEdit")
    page.wait_for_selector("#pnN")
    page.fill("#pnN", "Sammy")
    page.click("#pnGo")
    page.wait_for_timeout(200)
    page.click("[data-tab=settings]")
    assert "Sammy" in page.inner_text(".avs")
    # add a second player, then the edit icon lists both
    page.click("#sAdd")
    add_player(page, "Leo")
    page.click("[data-tab=settings]")
    assert page.locator(".avs [data-pk]").count() == 2
    page.click("#sEdit")
    assert page.locator("#sheetBody [data-ed]").count() == 2
    page.click("#sheetBody [data-ed] >> nth=0")
    page.wait_for_selector("#pnN")
    page.click("#sheet", position={"x": 10, "y": 10})                # tap outside to close
    page.wait_for_timeout(200)
    # tap an avatar to switch player
    page.click("[data-tab=settings]")
    page.click(".avs [data-pk] >> nth=0")
    assert page.locator(".avs [data-pk] >> nth=0").get_attribute("aria-pressed") == "true"
    # coach switch is saved for the player
    assert page.get_attribute("#sCoach", "aria-checked") == "true"
    page.click("#sCoach")
    assert page.get_attribute("#sCoach", "aria-checked") == "false"
    assert page.evaluate("JSON.parse(localStorage.getItem('ffsl-opt')).coach") is False
    # the parent area holds the account
    page.click("#sParent")
    page.wait_for_selector("#sheetBody #sMake")
    assert "Parent area" in page.inner_text("#sheetBody")
    assert not page.errors


IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1"
IPHONE_CHROME = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138.0.7204.156 Mobile/15E148 Safari/604.1"
IPHONE_INSTAGRAM = IPHONE.replace("Safari/604.1", "Instagram 380.0.0.0 (iPhone15,2; iOS 18_5; en_US)")
ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36"
FAKE_PROMPT = """(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); window.__asked = 0;
  e.prompt = () => { window.__asked++; }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); window.dispatchEvent(e); })()"""


def test_install_link_opens_the_guide_on_an_iphone(open_app, fb):
    page = open_app(fb, w=360, h=740, path="/index.html?install=1", ua=IPHONE)
    page.wait_for_selector(".ist")
    body = page.inner_text("#sheetBody")
    assert "HOME SCREEN" in body.upper() and "Add to Home Screen" in body and "Open as Web App" in body and "sign in there" in body
    assert page.locator("#iGo").count() == 0 and "install" not in page.url             # the flag comes off the address
    assert page.evaluate(ONE_LINE) == []
    shot(page, "install-iphone-safari")
    page.click("#iNo")
    assert page.locator("#sheet").is_hidden()
    assert not page.errors


def test_install_guide_in_iphone_chrome_and_inside_instagram(open_app, fb):
    page = open_app(fb, w=360, h=740, path="/index.html?install=1", ua=IPHONE_CHROME)
    page.wait_for_selector(".ist")
    assert "at the top right" in page.inner_text("#sheetBody") and page.locator("#iCopy").count() == 0
    page = open_app(fb, w=360, h=740, path="/index.html?install=1", ua=IPHONE_INSTAGRAM)
    page.wait_for_selector(".ist")
    assert "Safari" in page.inner_text("#sheetBody") and page.locator("#iCopy").is_visible()
    assert page.evaluate(ONE_LINE) == []
    shot(page, "install-instagram")
    assert not page.errors


def test_android_gets_the_install_button_and_the_home_card_hides(open_app, fb):
    page = open_app(fb, w=360, h=740, ua=ANDROID, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    add_player(page)
    page.wait_for_selector("#hInst")                                     # Android with no install prompt yet: the card shows the menu steps
    assert page.evaluate(ONE_LINE) == []
    page.click("#hInstGo")
    assert "Install app" in page.inner_text("#sheetBody") and page.locator("#iGo").count() == 0
    page.evaluate(FAKE_PROMPT)                                           # the browser is ready: the steps turn into one button
    page.wait_for_selector("#iGo")
    assert page.inner_text("#iNo") == "Not now" and page.evaluate(ONE_LINE) == []
    shot(page, "install-android")
    page.click("#iGo")
    page.wait_for_selector("#sheet", state="hidden")
    assert page.evaluate("window.__asked") == 1 and page.locator("#hInst").count() == 0
    page.reload()
    page.wait_for_selector("#hSow")
    assert page.locator("#hInst").count() == 0                           # stays hidden once installed or dismissed
    assert not page.errors


def test_install_card_x_and_no_card_on_a_plain_computer(open_app, fb):
    page = open_app(fb, w=360, h=740, ua=ANDROID, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    add_player(page)
    page.click("#hInstX")
    assert page.locator("#hInst").count() == 0
    page.click("[data-tab=settings]"); page.click("[data-tab=home]")
    assert page.locator("#hInst").count() == 0
    page = open_app(fb, w=1280, h=800, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    add_player(page)
    page.wait_for_selector("#hSow")
    assert page.locator("#hInst").count() == 0                           # a computer with no install option: nothing to show
    assert not page.errors


def test_watch_on_tv_from_settings_and_the_player(open_app, fb):
    page = open_app(fb, w=360, h=740, ua=IPHONE, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    add_player(page, "Sam")
    page.click("[data-tab=settings]")
    page.click("#sTv")
    body = page.inner_text("#sheetBody")
    assert "Screen Mirroring" in body and "Chromecast" in body and "saves to Sam" in body
    assert body.index("Screen Mirroring") < body.index("Chromecast")        # iPhone steps first on an iPhone
    assert page.evaluate(ONE_LINE) == []
    shot(page, "watch-on-tv")
    page.click("#sheetBody [data-close]")
    start_week(page)
    page.wait_for_selector("#pTv")                                        # the player's start screen has it too, above the player
    assert page.evaluate(ONE_LINE) == []
    page.click("#pTv")
    assert page.locator("#sheet").is_visible() and page.evaluate("getComputedStyle(document.querySelector('#sheet')).zIndex") == "120"
    page.click("#sheetBody [data-close]")
    assert page.locator("#pGo").is_visible()
    assert not page.errors


def test_who_is_playing_after_sign_in_and_each_time_the_app_opens(open_app, fb):
    page = open_app(fb, w=360, h=740)
    create_account(page)
    page.wait_for_selector("#pnN")
    add_player(page, "Sam")
    page.wait_for_selector("#hSow")
    for name in ("Ava", "Leo"):                                          # adding players in the app doesn't ask again
        page.click("#whoBtn"); page.click("#whoAdd"); add_player(page, name)
        page.wait_for_selector("#hSow")
    assert "HI, LEO." in page.inner_text(".hb-hi")
    page.wait_for_timeout(300)
    page.reload()                                                        # opening the app again asks who's playing
    page.wait_for_selector(".wps")
    assert [t.split("\n")[0] for t in page.locator(".wp b").all_inner_texts()] == ["Sam", "Ava", "Leo", "Add player"]
    assert page.locator("#tabs").is_hidden() and page.evaluate(ONE_LINE) == []
    shot(page, "who-is-playing")
    page.click("[data-wp] >> text=Ava")
    page.wait_for_selector("#hSow")
    assert "HI, AVA." in page.inner_text(".hb-hi")
    page.click("[data-tab=settings]"); page.click("[data-tab=home]")
    assert page.locator(".wps").count() == 0                             # asked once per opening

    b = open_app(fb, w=360, h=740)                                       # a parent signs in on another phone
    b.click("#gIn")
    b.fill("#acE", "mom@example.com")
    b.fill("#acP", "secret1")
    b.click("#acGo")
    b.wait_for_selector(".wps")
    assert b.locator("[data-wp]").count() == 3
    b.click("#wpAdd")
    add_player(b, "Mia")
    b.wait_for_selector("#hSow")
    assert "HI, MIA." in b.inner_text(".hb-hi")
    assert not page.errors and not b.errors


def test_one_player_skips_who_is_playing(open_app, fb):
    page = open_app(fb, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    add_player(page, "Sam")
    page.wait_for_selector("#hSow")
    page.reload()
    page.wait_for_selector("#hSow")
    assert page.locator(".wps").count() == 0


def test_tv_button_during_a_session_on_phones_only(open_app, fb):
    page = open_app(fb, w=390, h=844, ua=IPHONE, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    add_player(page, "Sam")
    start_week(page)
    page.click("#pGo")
    page.wait_for_function("window.__ffs.P.phase === 'coach'")
    assert page.locator("#pTvH").is_visible()
    page.click("#pTvH")
    assert "Screen Mirroring" in page.inner_text("#sheetBody")
    assert page.evaluate("getComputedStyle(document.querySelector('#sheet')).zIndex") == "120"
    page.click("#sheetBody [data-close]")
    assert page.evaluate("window.__ffs.P.phase") != "done"
    assert not page.errors
    desk = open_app(fb, w=1440, h=900, storage={"ffsLocal": True, "ffsPlayers": [], "ffsCur": None})
    add_player(desk, "Ava")
    start_week(desk)
    assert desk.locator("#pTv").count() == 1                              # start screen keeps Watch on TV
    desk.click("#pGo")
    desk.wait_for_function("window.__ffs.P.phase === 'coach'")
    assert desk.locator("#pTvH").count() == 0                             # no TV button in the session on a computer
    assert not desk.errors


def test_get_the_app_on_the_welcome_screen_and_the_iphone_animation_fits(open_app, fb):
    page = open_app(fb, w=390, h=844, ua=IPHONE)
    page.wait_for_selector("#gApp")
    page.click("#gApp")
    page.wait_for_selector("#sheetBody .ia svg")
    page.wait_for_timeout(300)
    bad = page.evaluate("""(() => { const out = [];
      document.querySelectorAll('.ia svg text').forEach(t => { const b = t.getBBox(), g = t.parentNode; let box = null;
        [...g.querySelectorAll(':scope > rect, :scope > g > rect')].forEach(r => { const x = +r.getAttribute('x'), y = +r.getAttribute('y'), w = +r.getAttribute('width'), h = +r.getAttribute('height');
          if (b.x >= x && b.x <= x + w && b.y + b.height / 2 >= y && b.y + b.height / 2 <= y + h && (!box || w * h < box[2] * box[3])) box = [x, y, w, h]; });
        if (!box) box = [8, 8, 144, 284];
        const hitIcon = [...g.querySelectorAll('.ia-ic')].map(i => i.getBBox()).some(i => i.y < b.y + b.height && i.y + i.height > b.y && b.x + b.width > i.x - 2 && b.x < i.x + i.width);
        if (b.x + b.width > box[0] + box[2] - 2 || hitIcon) out.push(t.textContent); });
      return out; })()""")
    assert bad == []                                                       # every label stays inside its box and clear of icons
    assert not page.errors
    desk = open_app(fb, w=1280, h=800)
    desk.wait_for_selector("#gGuest")
    assert desk.locator("#gApp").count() == 0                              # computers without an install prompt don't get it
