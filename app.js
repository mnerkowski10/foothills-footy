// Foothills Skills & Drills: at-home futsal skills app. Plain JavaScript, no build step.
// Accounts and progress use Firebase over REST (Auth + Firestore), the same way Make 24 does.
import { firebaseConfig } from './firebase/config.js';
import { MOVES, MOVE, SECTIONS, PLAN, PLAN_TIMES, FAVS, BADGES, LOGO, SKILL_WEEKS, SKILL_WEEKS_START, SKILL_WEEK_GOAL, videoUrl, posterUrl, voiceUrl } from './data.js';
import { startPlayer, playerState } from './player.js';

/* ---------- small helpers ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } };
const pad = n => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const dayAdd = (key, n) => { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d + n)); };
const rid = (n = 10) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
const mins = secs => Math.round(secs / 60);
const COLORS = ['#a3e635', '#38bdf8', '#f472b6', '#facc15', '#fb923c', '#c084fc', '#34d399', '#f87171'];
const vOf = (id, v) => MOVE[id].v[v] || MOVE[id].v[0];
const lvlTag = l => `<span class="tag ${esc(l)}">${esc(l)}</span>`;
const sessMins = items => Math.round(items.reduce((a, it) => a + it.secs, 0) / 60 + items.length * (S.set.rest || 10) / 60);

function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('on'), 2400); }
function sheet(html) { $('#sheetBody').onclick = null; $('#sheetBody').innerHTML = html; $('#sheet').hidden = false; }
function sheetClose() { $('#sheet').hidden = true; $('#sheet').classList.remove('top'); $('#sheetBody').innerHTML = ''; }
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet' || e.target.closest('[data-close]')) sheetClose(); });
function busy(b, on, label) { if (!b) return; if (on) { b.dataset.l = b.textContent; b.textContent = label || 'One moment…'; b.disabled = true; } else { b.textContent = b.dataset.l || b.textContent; b.disabled = false; } }

/* ---------- saved state ---------- */
const S = {
  auth: lsGet('ffsAuth', null),          // {uid, idToken, refresh, exp, email}
  local: lsGet('ffsLocal', false),       // guest with no online account (offline or Firebase not set up)
  players: lsGet('ffsPlayers', []),
  cur: lsGet('ffsCur', null),
  set: Object.assign({ voice: true, rest: 10 }, lsGet('ffsSet', {})),
};
S.theme = lsGet('ffsTheme', 'light') === 'dark' ? 'dark' : 'light';
const setTheme = t => { document.documentElement.dataset.theme = t; };

/* full screen takes the whole player (video, steps, timer, Up next), like the club site's player.
   Where a phone can only put a video full screen (iPhone), the player fills the screen inside the app instead. */
const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
const fsOn = box => !!box && box.classList.contains('fs-on');
function fsSync(box) {
  const on = fsOn(box);
  box.querySelectorAll('[data-fs]').forEach(b => { b.innerHTML = ICON[on ? 'fsx' : 'fs']; b.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen'); });
  setTheme(on || (!signedIn() && !S.local) ? 'dark' : S.theme);
}
function fsExit(box) {
  if (!box || !fsOn(box)) return;
  box.classList.remove('fs-on'); fsSync(box);
  if (fsEl()) { try { const pr = (document.exitFullscreen || document.webkitExitFullscreen).call(document); if (pr && pr.catch) pr.catch(() => {}); } catch (e) { /* already out */ } }
}
function fsToggle(box) {
  if (fsOn(box)) return fsExit(box);
  box.classList.add('fs-on'); box.scrollTop = 0; fsSync(box);
  const go = box.requestFullscreen || box.webkitRequestFullscreen;
  if (go) { try { const pr = go.call(box); if (pr && pr.catch) pr.catch(() => {}); } catch (e) { /* stays full inside the app */ } }
}
for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => {
  if (!fsEl()) document.querySelectorAll('.fs-on').forEach(b => { b.classList.remove('fs-on'); fsSync(b); });
});
const saveAll = () => { lsSet('ffsAuth', S.auth); lsSet('ffsLocal', S.local); lsSet('ffsPlayers', S.players); lsSet('ffsCur', S.cur); lsSet('ffsSet', S.set); };
const cur = () => S.players.find(p => p.id === S.cur) || null;
const signedIn = () => !!(S.auth && S.auth.uid);
const hasAccount = () => !!(S.auth && S.auth.email);

function newPlayer(name, color) {
  const now = Date.now();
  return { id: rid(10), name, color, created: now, updatedAt: now, dirty: true,
    stats: { sessions: 0, secs: 0, streak: 0, best: 0, lastDay: '' }, weeks: {}, moves: {}, badges: {}, recent: [], playlists: [] };
}
const streakNow = p => { const d = p.stats.lastDay, t = dayKey(); return d === t || d === dayAdd(t, -1) ? p.stats.streak : 0; };
const weekSessions = p => { const from = dayAdd(dayKey(), -6); return p.recent.filter(r => r.day >= from).length; };
const planWeek = p => { const w = PLAN.find(w => (p.weeks['w' + w.n] || 0) < PLAN_TIMES); return w || null; };

/* ---------- Firebase over REST ---------- */
const CFG = firebaseConfig || {};
const ONLINE = !!CFG.apiKey;
const FB = {
  db: `https://firestore.googleapis.com/v1/projects/${CFG.projectId}/databases/(default)/documents`,
  async idt(op, body) {
    const r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:' + op + '?key=' + CFG.apiKey,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const m = ((j.error && j.error.message) || '').split(' ')[0]; throw Object.assign(new Error(m || 'HTTP ' + r.status), { acc: m, status: r.status }); }
    return j;
  },
  keep(j, email) {
    const uid = j.localId || j.user_id;
    S.auth = { uid, idToken: j.idToken || j.id_token, refresh: j.refreshToken || j.refresh_token,
      exp: Date.now() + (+(j.expiresIn || j.expires_in) || 3600) * 1000,
      email: email !== undefined ? email : (S.auth && S.auth.uid === uid ? S.auth.email : null) };
    S.local = false; saveAll(); return S.auth.idToken;
  },
  async token(force) {
    const a = S.auth; if (!a) throw Object.assign(new Error('not signed in'), { status: 401 });
    if (!force && a.exp > Date.now() + 120000) return a.idToken;
    const r = await fetch('https://securetoken.googleapis.com/v1/token?key=' + CFG.apiKey, { method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(a.refresh) });
    if (!r.ok) throw Object.assign(new Error('session expired'), { status: r.status });
    return this.keep(await r.json());
  },
  async req(method, path, body) {
    for (let t = 0; t < 2; t++) {
      const tok = await this.token(t > 0);
      const r = await fetch(this.db + path, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: body ? JSON.stringify(body) : undefined });
      if (r.status === 401 && !t) continue;
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error((j.error && j.error.message) || 'HTTP ' + r.status), { status: r.status });
      return j;
    }
  },
};
const toV = v => v === null || v === undefined ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v }
  : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === 'string' ? { stringValue: v }
  : Array.isArray(v) ? { arrayValue: { values: v.map(toV) } } : { mapValue: { fields: toF(v) } };
const toF = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, toV(v)]));
const fromV = v => 'integerValue' in v ? +v.integerValue : 'doubleValue' in v ? +v.doubleValue : 'stringValue' in v ? v.stringValue
  : 'booleanValue' in v ? v.booleanValue : 'arrayValue' in v ? (v.arrayValue.values || []).map(fromV) : 'mapValue' in v ? fromF(v.mapValue.fields) : null;
const fromF = f => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, fromV(v)]));
const offline = e => !e || !e.status;

const FIELDS = ['name', 'color', 'stats', 'weeks', 'moves', 'badges', 'recent', 'playlists', 'created', 'updatedAt'];
const pPath = id => `/users/${S.auth.uid}/players/${id}`;
async function pushPlayer(p) {
  if (!signedIn() || !ONLINE) return;
  const data = Object.fromEntries(FIELDS.map(k => [k, p[k]]));
  try { await FB.req('PATCH', pPath(p.id), { fields: toF(data) }); p.dirty = false; lsSet('ffsPlayers', S.players); } catch (e) { /* stays dirty; tried again later */ }
}
async function pushDirty() { for (const p of S.players.filter(p => p.dirty)) await pushPlayer(p); }
async function pullPlayers() {
  if (!signedIn() || !ONLINE) return;
  const j = await FB.req('GET', `/users/${S.auth.uid}/players?pageSize=50`);
  const remote = (j.documents || []).map(d => Object.assign({ id: d.name.split('/').pop() }, fromF(d.fields)));
  const out = [];
  for (const r of remote) {
    const l = S.players.find(p => p.id === r.id);
    out.push(l && l.dirty && (l.updatedAt || 0) >= (r.updatedAt || 0) ? l : Object.assign(fill(r), { dirty: false }));
  }
  for (const l of S.players) if (!remote.some(r => r.id === l.id) && l.dirty) out.push(l);   // made here, not uploaded yet
  S.players = out.sort((a, b) => (a.created || 0) - (b.created || 0));   // the account sends players in no set order; keep the order they were added in
  if (!cur() && S.players.length === 1) S.cur = S.players[0].id;
  saveAll();
  await pushDirty();
}
function fill(p) {   // make sure older or partial documents have every part
  p.stats = Object.assign({ sessions: 0, secs: 0, streak: 0, best: 0, lastDay: '' }, p.stats || {});
  p.weeks = p.weeks || {}; p.moves = p.moves || {}; p.badges = p.badges || {}; p.recent = p.recent || [];
  p.playlists = (p.playlists || []).filter(pl => pl && pl.id).map(pl => ({ ...pl, name: pl.name || 'My playlist',
    items: (pl.items || []).filter(it => MOVE[it.id]).map(it => ({ id: it.id, v: MOVE[it.id].v[it.v] ? it.v : 0, secs: +it.secs || 60 })) }));
  return p;
}
S.players.forEach(fill);
window.addEventListener('online', () => { if (signedIn()) pushDirty(); });

/* ---------- accounts ---------- */
const ACC_ERR = {
  EMAIL_EXISTS: 'That email already has an account. Tap “Sign in” instead.',
  INVALID_LOGIN_CREDENTIALS: 'That email and password don’t match.', INVALID_PASSWORD: 'That email and password don’t match.',
  EMAIL_NOT_FOUND: 'That email and password don’t match.', INVALID_EMAIL: 'That doesn’t look like an email address.',
  WEAK_PASSWORD: 'Use at least 6 characters for the password.', TOO_MANY_ATTEMPTS_TRY_LATER: 'Too many tries. Wait a few minutes and try again.',
  OPERATION_NOT_ALLOWED: 'Signing in this way isn’t switched on yet.',
};
const accMsg = e => ACC_ERR[e && e.acc] || (offline(e) ? 'You’re offline. Try again when you’re connected.' : 'Something went wrong. Try again.');

async function startGuest(btn) {
  busy(btn, true);
  try {
    if (!ONLINE) throw new Error('no firebase');
    FB.keep(await FB.idt('signUp', { returnSecureToken: true }), null);
  } catch (e) { S.auth = null; S.local = true; saveAll(); }
  busy(btn, false);
  route();
}

function accountSheet(mode) {
  const make = mode === 'create';
  const replace = !make && S.players.some(p => p.stats.sessions > 0) && !hasAccount();
  sheet(`<h2>${make ? 'Create an account' : 'Sign in'}</h2>
    <p class="sub">${make ? 'Keep every player’s progress safe, and pick up on any phone or tablet.' : 'Get your players and progress back on this device.'}</p>
    <div class="form">
      <label class="f" for="acE">Email</label><input class="in" id="acE" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="parent@example.com">
      <label class="f" for="acP">Password</label><input class="in" id="acP" type="password" autocomplete="${make ? 'new-password' : 'current-password'}" placeholder="${make ? 'At least 6 characters' : 'Your password'}">
      ${replace ? '<p class="note">The players on this device will be replaced by the ones on your account.</p>' : ''}
      <p class="note" id="acN"></p>
      <button class="btn main big" id="acGo">${make ? 'Create account' : 'Sign in'}</button>
      <div class="row" style="justify-content:space-between;margin-top:8px">
        ${make ? '<span></span>' : '<button class="lnk" id="acForgot">Forgot password?</button>'}
        <button class="lnk" id="acSwap">${make ? 'I already have an account' : 'New here? Create an account'}</button>
      </div>
      <button class="btn big" data-close style="margin-top:10px">Cancel</button>
    </div>`);
  $('#acGo').onclick = () => accountGo(mode);
  $('#acP').onkeydown = e => { if (e.key === 'Enter') accountGo(mode); };
  $('#acSwap').onclick = () => accountSheet(make ? 'in' : 'create');
  const f = $('#acForgot'); if (f) f.onclick = forgot;
  setTimeout(() => $('#acE')?.focus(), 50);
}
function accNote(t, c = 'no') { const n = $('#acN'); if (n) { n.textContent = t; n.className = 'note ' + c; } }
async function accountGo(mode) {
  const email = $('#acE').value.trim().toLowerCase(), pw = $('#acP').value, b = $('#acGo');
  if (!ONLINE) return accNote('Accounts aren’t set up for this copy of the app yet.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return accNote(ACC_ERR.INVALID_EMAIL);
  if (pw.length < 6) return accNote(ACC_ERR.WEAK_PASSWORD);
  busy(b, true);
  try {
    if (mode === 'create') {
      // A guest keeps the same account id, so everything they already did comes along.
      const body = { email, password: pw, returnSecureToken: true };
      if (signedIn() && !hasAccount()) body.idToken = await FB.token();
      FB.keep(await FB.idt('signUp', body), email);
      S.players.forEach(p => { p.dirty = true; });
      saveAll(); sheetClose(); toast('Account created');
      await pushDirty();
    } else {
      const prev = S.auth && S.auth.uid;
      FB.keep(await FB.idt('signInWithPassword', { email, password: pw, returnSecureToken: true }), email);
      const keepLocal = S.players.slice();
      if (prev !== S.auth.uid) { S.players = []; S.cur = null; }
      await pullPlayers();
      if (!S.players.length && keepLocal.length) { keepLocal.forEach(p => { p.dirty = true; }); S.players = keepLocal; S.cur = keepLocal[0].id; saveAll(); await pushDirty(); }
      sheetClose(); toast('Signed in'); ASKED = false;
    }
    route();
  } catch (e) { accNote(accMsg(e)); } finally { const g = $('#acGo'); if (g) busy(g, false); }
}
async function forgot() {
  const email = $('#acE').value.trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return accNote('Type your email first, then tap “Forgot password?”.');
  try { await FB.idt('sendOobCode', { requestType: 'PASSWORD_RESET', email }); accNote('If that email has an account, a reset link is on its way.', 'ok'); }
  catch (e) { accNote(accMsg(e)); }
}
function signOutAsk() {
  sheet(`<h2>Sign out?</h2><p class="sub">${hasAccount()
    ? `This device goes back to the start. Your players and progress stay saved with ${esc(S.auth.email)}.`
    : 'You’re a guest, so signing out deletes the players and progress on this device. Create an account first to keep them.'}</p>
    <div class="row"><button class="btn" data-close>Stay signed in</button><button class="btn red" id="outGo">Sign out</button></div>`);
  $('#outGo').onclick = () => { ['ffsAuth', 'ffsLocal', 'ffsPlayers', 'ffsCur'].forEach(k => localStorage.removeItem(k)); location.reload(); };
}

/* ---------- players ---------- */
function playerForm(p) {
  const edit = !!p, c0 = p ? p.color : COLORS[S.players.length % COLORS.length];
  return `<label class="f" for="pnN">Player’s first name or nickname</label>
    <input class="in" id="pnN" maxlength="20" autocomplete="off" placeholder="Name" value="${esc(p ? p.name : '')}">
    <label class="f">Color</label>
    <div class="colors" id="pnC">${COLORS.map(c => `<button style="--c:${c}" data-c="${c}" aria-label="Color" aria-pressed="${c === c0}"></button>`).join('')}</div>
    <p class="note" id="pnNote"></p>
    <button class="btn main big" id="pnGo">${edit ? 'Save' : 'Add player'}</button>`;
}
function wirePlayerForm(p, done) {
  $('#pnC').onclick = e => { const b = e.target.closest('button'); if (!b) return; $('#pnC').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); };
  const go = () => {
    const name = $('#pnN').value.trim().slice(0, 20);
    if (!name) { $('#pnNote').textContent = 'Add a name first.'; $('#pnNote').className = 'note no'; $('#pnN').focus(); return; }
    const color = ($('#pnC [aria-pressed="true"]') || {}).dataset?.c || COLORS[0];
    if (p) { p.name = name; p.color = color; p.updatedAt = Date.now(); p.dirty = true; }
    else { p = newPlayer(name, color); S.players.push(p); }
    S.cur = p.id; saveAll(); pushPlayer(p); done(p);
  };
  $('#pnGo').onclick = go; $('#pnN').onkeydown = e => { if (e.key === 'Enter') go(); };
}
function whoSheet() {
  sheet(`<h2>Who’s practicing?</h2><div class="list">${S.players.map(p => `
      <button class="item" data-pick="${p.id}"><span class="dot" style="--c:${p.color}">${esc(p.name[0].toUpperCase())}</span>
      <span class="tx"><b>${esc(p.name)}</b><small>${p.stats.sessions} session${p.stats.sessions === 1 ? '' : 's'} · ${streakNow(p)}-day streak</small></span>
      ${p.id === S.cur ? `<span class="go">${SVG(BICON.check)}</span>` : ''}</button>`).join('')}
    <button class="item" id="whoAdd"><span class="dot" style="--c:#0a0a0a;color:#a3e635">+</span><span class="tx"><b>Add a player</b></span></button></div>`);
  $('#sheetBody').onclick = e => {
    const b = e.target.closest('[data-pick]');
    if (b) { S.cur = b.dataset.pick; saveAll(); sheetClose(); route(); return; }
    if (e.target.closest('#whoAdd')) { sheet(`<h2>Add a player</h2>${playerForm()}`); wirePlayerForm(null, () => { sheetClose(); toast('Player added'); route(); }); }
  };
}
function editPlayerSheet(p) {
  sheet(`<h2>Edit ${esc(p.name)}</h2>${playerForm(p)}<button class="btn red big" id="pnDel" style="margin-top:10px">Delete this player</button>`);
  wirePlayerForm(p, () => { sheetClose(); route(); });
  $('#pnDel').onclick = () => {
    sheet(`<h2>Delete ${esc(p.name)}?</h2><p class="sub">This removes ${esc(p.name)}’s progress for good, on every device.</p>
      <div class="row"><button class="btn" data-close>Keep</button><button class="btn red" id="pdGo">Delete</button></div>`);
    $('#pdGo').onclick = async () => {
      S.players = S.players.filter(x => x.id !== p.id); if (S.cur === p.id) S.cur = S.players[0] ? S.players[0].id : null; saveAll();
      if (signedIn() && ONLINE) FB.req('DELETE', pPath(p.id)).catch(() => {});
      sheetClose(); route();
    };
  };
}

/* ---------- screens ---------- */
let TAB = 'home';
function chrome(showTabs) {
  $('#tabs').hidden = !showTabs; const p = cur();
  $('#whoBtn').hidden = !p;
  if (p) { $('#whoBtn i').style.setProperty('--c', p.color); $('#whoBtn i').textContent = p.name[0].toUpperCase(); $('#whoBtn span').textContent = p.name; }
  document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-current', b.dataset.tab === TAB ? 'page' : 'false'));
}
$('#whoBtn').onclick = whoSheet;
$('#tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { TAB = b.dataset.tab; route(); } };
const V = (html, keep) => { const y = scrollY; $('#view').innerHTML = html; window.scrollTo(0, keep ? y : 0); };

let ASKED = false;   // picked a player since the app opened or since signing in
function route() {
  if (!signedIn() && !S.local) { setTheme('dark'); return gate(); }   // the opening screens stay black with the court lines
  setTheme(S.theme);
  if (!S.players.length) return firstPlayer();
  if (!ASKED) { if (S.players.length > 1) return whoView(); ASKED = true; }   // brothers and sisters share the phone: ask who's playing each time the app opens
  if (!cur()) { S.cur = S.players[0].id; saveAll(); }
  chrome(true);
  ({ home, train: trainView, skills: skillsView, progress: progressView, settings: settingsView }[TAB] || home)();
}

const FIELD = `<svg class="field" viewBox="0 0 390 430" preserveAspectRatio="xMidYMin slice" aria-hidden="true"><g transform="rotate(-24 290 64)"><rect x="107" y="-300" width="366" height="660" rx="6"/><path d="M107 64H473"/><circle cx="290" cy="64" r="62"/><circle class="spot" cx="290" cy="64" r="4"/><path d="M190 360v-40a100 100 0 0 1 200 0v40"/></g></svg>`;   // a full court, tilted, behind the opening screens
function gate() {
  chrome(false);
  V(`<div class="gate">${FIELD}
    <img src="${LOGO}" alt="Foothills Futsal">
    <h1>FOOTHILLS <span class="lime">SKILLS &amp; DRILLS</span></h1>
    <p class="sub">Short at-home sessions with Coach’s videos. A 4-week plan, coach playlists, and progress for every player in your family.</p>
    <button class="btn main big" id="gMake">Create an account</button>
    <button class="btn big" id="gIn">Sign in</button>
    <button class="lnk" id="gGuest" style="margin-top:14px">Try it as a guest</button>
    ${showGateInst() ? `<button class="gapp" id="gApp">${IG.phone}<span><b>Get the app</b><small>Add it to your home screen</small></span><i>›</i></button>` : ''}
    <p class="sub" style="font-size:12.5px;margin-top:18px">A parent or guardian should set up the account. You can add each player after that.</p>
  </div>`);
  $('#gMake').onclick = () => accountSheet('create');
  $('#gIn').onclick = () => accountSheet('in');
  $('#gGuest').onclick = e => startGuest(e.target);
  if ($('#gApp')) $('#gApp').onclick = installGuide;
}
const showGateInst = () => !isStandalone() && (platform() !== 'computer' || installEvt);
function whoView() {   // Who's playing? Every player on the account, like picking a profile on a TV app
  chrome(false); setTheme('dark');   // an opening screen, so black with the court lines like sign-in
  const tile = p => `<button class="wp" data-wp="${p.id}"><span class="dot" style="--c:${p.color}">${esc(p.name[0].toUpperCase())}</span><b>${esc(p.name)}</b>
    <small>${streakNow(p) >= 2 ? streakNow(p) + '-day streak' : p.stats.sessions ? p.stats.sessions + ' session' + (p.stats.sessions === 1 ? '' : 's') : 'New player'}</small></button>`;
  V(`<div class="gate who">${FIELD}
    <img src="${LOGO}" alt="Foothills Futsal">
    <h1 class="h">WHO’S <span class="lime">PLAYING?</span></h1>
    <p class="sub">Tap your name. Each player has their own plan, streak and badges.</p>
    <div class="wps">${S.players.map(tile).join('')}<button class="wp" id="wpAdd"><span class="dot add">+</span><b>Add player</b><small>New name</small></button></div>
    <p class="sub who-tip">You can switch players any time with the name at the top of the screen.</p></div>`);
  $('#view').querySelectorAll('[data-wp]').forEach(b => b.onclick = () => { S.cur = b.dataset.wp; saveAll(); ASKED = true; TAB = 'home'; route(); });
  $('#wpAdd').onclick = () => { sheet(`<h2>Add a player</h2>${playerForm()}`); wirePlayerForm(null, () => { sheetClose(); toast('Player added'); ASKED = true; TAB = 'home'; route(); }); };
}
function firstPlayer() {
  chrome(false);
  V(`<h1 class="h">WHO’S <span class="lime">PRACTICING?</span></h1>
    <p class="sub">Add your first player. You can add brothers, sisters and teammates later, and each one gets their own progress.</p>
    <div class="card">${playerForm()}</div>`);
  wirePlayerForm(null, () => route());
}

const ymd = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const monday = (k = dayKey()) => dayAdd(k, -((ymd(k).getDay() + 6) % 7));
const shortDay = k => ymd(k).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
function skillOfWeek() {   // Coach's pick for this week, from the list in data.js
  const mon = monday(), n = SKILL_WEEKS.length;
  const wk = Math.round((ymd(mon) - ymd(monday(SKILL_WEEKS_START))) / 6048e5);
  const [id, v] = SKILL_WEEKS[((wk % n) + n) % n];
  return { id, v, mon, sun: dayAdd(mon, 6) };
}
const sowDone = (p, s) => p.recent.filter(r => r.day >= s.mon && r.kind === 'move' && String(r.ref).split(':')[0] === s.id).length;
const SVG = (d, c = '') => `<svg class="${c}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const COURT = `<svg class="court" viewBox="0 0 390 430" preserveAspectRatio="xMidYMin slice" aria-hidden="true"><g transform="rotate(-24 290 64)"><rect x="107" y="-300" width="366" height="660" rx="6"/><path d="M107 64H473"/><circle cx="290" cy="64" r="62"/><circle class="spot" cx="290" cy="64" r="4"/><path d="M190 360v-40a100 100 0 0 1 200 0v40"/></g></svg>`;   // tilted so no line sits under the greeting

const BICON = {   // simple lime outline icons, in place of emoji
  ball: '<path class="fl" d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 3.3l1.35-.95c1.82.56 3.37 1.76 4.38 3.34l-.39 1.34-1.35.46L13 6.7V5.3zm-3.35-.95L11 5.3v1.4L7.01 9.49l-1.35-.46-.39-1.34c1.01-1.57 2.56-2.77 4.38-3.34zM7.08 17.11l-1.14.1C4.73 15.81 4 13.99 4 12c0-.12.01-.23.02-.35l1-.73 1.38.48 1.46 4.34-.78 1.37zm7.42 2.48c-.79.26-1.63.41-2.5.41s-1.71-.15-2.5-.41l-.69-1.49.64-1.1h5.11l.64 1.11-.7 1.48zM14.27 15H9.73l-1.35-4.02L12 8.44l3.63 2.54L14.27 15zm3.79 2.21l-1.14-.1-.79-1.37 1.46-4.34 1.39-.47 1 .73c.01.11.02.22.02.34 0 1.99-.73 3.81-1.94 5.21z"/>',   // the site's own soccer ball (Futsal 101 icon)
  flame: '<path d="M12 22c3.9 0 7-2.8 7-6.6 0-3.7-2.4-5.6-4-8.5-.6 2-1.6 3.2-3 3.9.1-3.3-1.4-6.3-4-8.3.4 3.9-3 6.8-3 12.9C5 19.2 8.1 22 12 22z"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4.5M16 6h3a3 3 0 0 1-3 4.5M12 13v4M9 21h6M10 17h4l.5 4h-5z"/>',
  calendar: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  star: '<path d="m12 3 2.8 5.8 6.2.9-4.5 4.4 1.1 6.2L12 17.4l-5.6 2.9 1.1-6.2L3 9.7l6.2-.9z"/>',
  watch: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 10v3.5l2.5 2M10 2.5h4M12 2.5V6"/>',
  flag: '<path d="M5 21V4M5 4h12l-2.5 4.5L17 13H5"/>',
  award: '<circle cx="12" cy="9" r="6"/><path d="m8.6 13.9-1.6 7.1 5-2.9 5 2.9-1.6-7.1"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.1 0l3-3a5 5 0 0 0-7.1-7.1l-1.2 1.2"/><path d="M14 11a5 5 0 0 0-7.1 0l-3 3a5 5 0 0 0 7.1 7.1l1.2-1.2"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
};
const badgeTile = (b, got) => `<div class="badge ${got ? 'got' : ''}"><span class="bi">${SVG(BICON[b.icon] || BICON.award)}</span>${esc(b.name)}</div>`;
const thisWeek = p => { const mon = monday(); return p.recent.filter(r => r.day >= mon).length; };
function trainNow(p) {   // the big button: the next 4-week plan session, or a coach playlist once the plan is done
  const w = planWeek(p);
  if (w) return { week: w.n, sess: { kind: 'plan', ref: 'w' + w.n, name: 'Week ' + w.n + ': ' + w.title, items: w.items } };
  const f = FAVS[0];
  return { week: 0, sess: { kind: 'fav', ref: f.id, name: f.name, items: f.items } };
}

function leftOff(p) {   // the last playlist or plan session they ran, ready to pick back up
  const r = p.recent.find(x => x.kind === 'plan' || x.kind === 'fav' || x.kind === 'mine');
  const cover = it => posterUrl(vOf(it.id, it.v).c, 320), k = r ? 'Where you left off' : 'Start here';
  if (r && r.kind === 'fav') { const f = FAVS.find(x => x.id === r.ref);
    if (f) return { k, name: f.name, sub: 'Coach playlist · ' + f.items.length + ' moves · ' + sessMins(f.items) + ' min', cover: cover(f.items[0]), aria: f.name, sess: { kind: 'fav', ref: f.id, name: f.name, items: f.items } }; }
  if (r && r.kind === 'mine') { const pl = p.playlists.find(x => x.id === r.ref);
    if (pl && pl.items.length) return { k, name: pl.name, sub: 'My playlist · ' + pl.items.length + ' move' + (pl.items.length === 1 ? '' : 's') + ' · ' + fmt(plSecs(pl)), cover: cover(pl.items[0]), aria: pl.name,
      sess: { kind: 'mine', ref: pl.id, name: pl.name, items: pl.items.map(it => ({ ...it })) } }; }
  const tr = trainNow(p), w = tr.week ? PLAN[tr.week - 1] : null, it = tr.sess.items;
  return { k, name: tr.sess.name, sub: (w ? 'Session ' + (Math.min(p.weeks['w' + w.n] || 0, PLAN_TIMES - 1) + 1) + ' of ' + PLAN_TIMES + ' · ' : '') + it.length + ' moves · ' + sessMins(it) + ' min',
    cover: cover(it[0]), aria: w ? 'week ' + w.n + ' of the plan, ' + w.title : tr.sess.name, sess: tr.sess };
}

function actRow(r) {   // one line of My activity: what they did, when, how long
  const p = cur(), first = r.kind === 'plan' ? (PLAN[+String(r.ref).slice(1) - 1] || {}).items : r.kind === 'fav' ? (FAVS.find(f => f.id === r.ref) || {}).items
    : r.kind === 'mine' ? (p.playlists.find(pl => pl.id === r.ref) || {}).items : [{ id: String(r.ref).split(':')[0], v: +String(r.ref).split(':')[1] || 0 }];
  const it = first && first[0] && MOVE[first[0].id] ? first[0] : null;
  const when = r.day === dayKey() ? 'Today' : r.day === dayAdd(dayKey(), -1) ? 'Yesterday' : ymd(r.day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  return `<div class="act-r"><span class="act-im"${it ? ` style="background-image:url('${posterUrl(vOf(it.id, it.v).c, 320)}')"` : ''}></span>
    <span class="act-tx"><b>${esc(r.name)}</b><small>${when} · ${r.n} move${r.n === 1 ? '' : 's'} · ${mins(r.secs) || '<1'} min</small></span>${r.full ? `<span class="act-ok">${SVG(BICON.check)}</span>` : ''}</div>`;
}

function home() {
  const p = cur(), s = skillOfWeek(), m = MOVE[s.id], v = vOf(s.id, s.v), n = Math.min(sowDone(p, s), SKILL_WEEK_GOAL), sk = streakNow(p), lo = leftOff(p);
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
  V(`<section class="hb">
    <div class="hb-band">${COURT}<p class="hb-d">${today}</p><h1 class="h hb-hi">HI, ${esc(p.name.toUpperCase())}.</h1><p class="hb-s">Ready to train?</p></div>
    <div class="tk sow"><button class="tk-top" id="hSow" aria-label="Skill of the week: ${esc(m.name)}. Open the move">
      <span class="tk-im" style="background-image:url('${posterUrl(v.c, 640)}')"></span>
      <span class="tk-tx"><span class="tk-k">Skill of the week</span><b>${esc(m.name.toUpperCase())}</b>
        <small>Coach’s challenge: ${n} of ${SKILL_WEEK_GOAL} times this week</small>
        <span class="pips">${Array.from({ length: SKILL_WEEK_GOAL }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span></span></button>
      <div class="tk-cut" aria-hidden="true"></div>
      <button class="btn main big tk-go" id="hGo" aria-label="Practice ${esc(m.name)} for 1 minute">${ICON.play}<span>Practice it</span></button></div>
    ${instCard()}
    <div class="act"><div class="act-h"><h2>My activity</h2>${sk >= 2 ? `<span class="act-sk">${SVG(BICON.flame)}${sk}-day streak</span>` : ''}</div>
      ${p.recent.length ? `<div class="act-l">${p.recent.slice(0, 3).map(actRow).join('')}</div>` : '<p class="act-e">No sessions yet. Start one and it shows up here.</p>'}</div>
    <button class="lo" id="hTrain" aria-label="${esc(lo.k)}: ${esc(lo.aria)}. Start">
      <span class="lo-im" style="background-image:url('${lo.cover}')"></span>
      <span class="lo-tx"><small>${esc(lo.k)}</small><b>${esc(lo.name)}</b><span>${esc(lo.sub)}</span></span>
      <span class="lo-go">${ICON.play}</span></button>
  </section>`);
  const sowQ = SKILL_WEEKS.map(([id, v]) => ({ id, v }));
  $('#hSow').onclick = () => moveView(s.id, s.v, () => route(), sowQ, 'Skill of the week');
  $('#hGo').onclick = () => startSession({ kind: 'move', ref: s.id + ':' + s.v, name: m.name, items: [{ id: s.id, v: s.v, secs: 60 }] });
  $('#hTrain').onclick = () => startSession(lo.sess);
  wireInstCard();
}

function listView(f) {   // a coach playlist or a plan week, before you start
  const isWeek = !!f.n;
  V(`<button class="back" id="lBack">‹ Back</button>
    <div class="k lime" style="font-weight:800;font-size:12px;letter-spacing:.14em">${isWeek ? 'WEEK ' + f.n : 'COACH PLAYLIST · ' + esc(f.level.toUpperCase())}</div>
    <h1 class="h">${esc(isWeek ? f.title : f.name).toUpperCase()}</h1><p class="sub">${esc(f.blurb)}</p>
    <button class="btn main big" id="lGo">Start · ${f.items.length} moves · ${sessMins(f.items)} min</button>
    <div class="list" style="margin-top:14px">${f.items.map((it, i) => { const m = MOVE[it.id], v = vOf(it.id, it.v); return `
      <button class="item" data-mv="${it.id}" data-v="${it.v}"><img class="thumb" loading="lazy" alt="" src="${posterUrl(v.c, 320)}">
      <span class="tx"><b>${i + 1}. ${esc(m.name)}</b><small>${lvlTag(v.l)}${it.secs} seconds</small></span><span class="go">›</span></button>`; }).join('')}</div>`);
  $('#lBack').onclick = () => route();
  $('#lGo').onclick = () => startSession({ kind: isWeek ? 'plan' : 'fav', ref: isWeek ? 'w' + f.n : f.id, name: isWeek ? 'Week ' + f.n + ': ' + f.title : f.name, items: f.items });
  $('#view').querySelectorAll('[data-mv]').forEach(b => b.onclick = () => moveView(b.dataset.mv, +b.dataset.v, () => listView(f), f.items, isWeek ? 'Week ' + f.n : f.name));
}

function trainView() {   // everything you can press play on, in swipe rows: the weekly plan, your playlists, Coach's playlists
  const p = cur(), next = planWeek(p), cover = it => posterUrl(vOf(it.id, it.v).c, 320);
  const head = t => `<h2 class="sh-t">${t}</h2>`;
  V(`<h1 class="h">LET’S <span class="lime">TRAIN</span></h1>
    ${head('WEEKLY PLAN')}
    <div class="pl-row sh" id="tWeeks">${PLAN.map(w => { const d = Math.min(p.weeks['w' + w.n] || 0, PLAN_TIMES), up = next && next.n === w.n;
      return `<button class="sh-c wk-card${up ? ' up' : ''}" data-wk="${w.n}"><span class="sh-cv" style="background-image:url('${cover(w.items[0])}')"><span class="sh-tag${up ? ' lime' : ''}">Week ${w.n}${up ? ' · Up next' : d >= PLAN_TIMES ? ' · Done' : ''}</span></span>
        <b>${esc(w.title)}</b><span class="pips">${Array.from({ length: PLAN_TIMES }, (_, i) => `<i class="${i < d ? 'on' : ''}"></i>`).join('')}</span></button>`; }).join('')}</div>
    ${head('MY PLAYLISTS')}
    <div class="pl-row sh">${p.playlists.length < PL_MAX ? `<button class="sh-c sh-new" id="hNew"><span class="sh-cv">${SVG('<path d="M12 5v14M5 12h14"/>')}</span><b>New playlist</b><small>Pick your moves</small></button>` : ''}
      ${p.playlists.map(pl => `<button class="sh-c" data-my="${pl.id}"><span class="sh-cv"${pl.items[0] ? ` style="background-image:url('${cover(pl.items[0])}')"` : ''}>${pl.items[0] ? '' : SVG('<path d="M12 12H3M16 6H3M12 18H3"/><path d="m16 12 5 3-5 3z"/>')}</span>
      <b>${esc(pl.name)}</b><small>${pl.items.length} move${pl.items.length === 1 ? '' : 's'} · ${fmt(plSecs(pl))}</small></button>`).join('')}</div>
    ${head('COACH PLAYLISTS')}
    <div class="pl-row sh">${FAVS.map(f => `<button class="sh-c" data-fav="${f.id}"><span class="sh-cv" style="background-image:url('${cover(f.items[0])}')"><span class="sh-tag lv ${esc(f.level)}">${esc(f.level)}</span></span>
      <b>${esc(f.name)}</b><small>${f.items.length} moves · ${sessMins(f.items)} min</small></button>`).join('')}</div>`);
  const up = $('#tWeeks .up'), row = $('#tWeeks'); if (up) row.scrollLeft = Math.max(0, up.getBoundingClientRect().left - row.getBoundingClientRect().left - 16);
  $('#view').querySelectorAll('[data-wk]').forEach(b => b.onclick = () => listView(PLAN[b.dataset.wk - 1]));
  $('#view').querySelectorAll('[data-fav]').forEach(b => b.onclick = () => listView(FAVS.find(f => f.id === b.dataset.fav)));
  $('#view').querySelectorAll('[data-my]').forEach(b => b.onclick = () => myListView(b.dataset.my));
  const nw = $('#hNew'); if (nw) nw.onclick = newPlaylist;
}

function skillsView() {   // the move library, like the site's Skill Library
  const p = cur();
  V(`<h1 class="h">SKILL <span class="lime">LIBRARY</span></h1><p class="sub">Watch Coach, read the steps, then practice. Tap + to add a move to a playlist.</p>
    ${SECTIONS.map(s => `<h2 class="sec-t">${s.name.toUpperCase()}</h2><div class="list">${MOVES.filter(m => m.sec === s.id).map(m => {
      const n = m.v.reduce((a, _, i) => a + ((p.moves[m.id + ':' + i] || {}).n || 0), 0);
      return `<div class="item mv-row"><button class="mv-open" data-mv="${m.id}"><img class="thumb" loading="lazy" alt="" src="${posterUrl(m.v[0].c, 320)}">
        <span class="tx"><b>${esc(m.name)}</b><small>${m.v.map(v => lvlTag(v.l)).join('')}${n ? ' · done ' + n + '×' : ''}</small></span></button>
        <button class="mv-plus" data-add="${m.id}" aria-label="Add ${esc(m.name)} to a playlist">${PLUS}</button></div>`;
    }).join('')}</div>`).join('')}`);
  $('#view').querySelectorAll('[data-mv]').forEach(b => { const m = MOVE[b.dataset.mv], sec = SECTIONS.find(x => x.id === m.sec);
    b.onclick = () => moveView(m.id, 0, () => route(), MOVES.filter(x => x.sec === m.sec).map(x => ({ id: x.id, v: 0 })), sec.name); });
  $('#view').querySelectorAll('[data-add]').forEach(b => b.onclick = () => addToPlaylist(b.dataset.add, 0));
}

let mvObs = null;
function moveView(id, vi, back, queue, ctx) {   // one move, laid out like the club site's H1 player
  const p = cur();
  queue = queue && queue.length ? queue : [{ id, v: vi }];
  let view = 'coach', tab = 'steps', speed = 1;
  const leave = () => { fsExit($('#view')); voice.stop(); if (mvObs) mvObs.disconnect(); $('#tabs').hidden = false; };
  const draw = () => {
    const m = MOVE[id], v = m.v[vi];
    let qi = queue.findIndex(q => q.id === id && q.v === vi); if (qi < 0) qi = queue.findIndex(q => q.id === id);
    const angles = [['coach', 'Coach']];
    if (m.fp && v.l === 'Easy') angles.push(['me', 'My view']);
    if (v.me) angles.push(['me', 'My view']);
    if (v.side) angles.push(['side', 'Side']);
    if (!angles.some(a => a[0] === view)) view = 'coach';
    const clip = view === 'me' ? (v.me || m.fp) : view === 'side' ? v.side : v.c;
    const st = p.moves[id + ':' + vi];
    const tips = [['Picture it', v.pic], ['Pro tip', v.tip], ['Level up', v.up]].filter(t => t[1]);
    if (!tips.length) tab = 'steps';
    const segs = queue.length > 1 && queue.length <= 12 ? queue.length : 1, cs = segs > 1 ? qi : 0;
    if (mvObs) mvObs.disconnect();
    $('#tabs').hidden = true;
    V(`<div class="mv">
      <div class="mv-bar"><button class="ib" id="mBack" aria-label="Back">${ICON.back}</button>
        <span class="mv-ctx">${esc(ctx || 'Move library')}${queue.length > 1 && qi >= 0 ? ` · ${qi + 1} of ${queue.length}` : ''}</span></div>
      <div class="pg"><div class="pg-mid">
      <div class="mv-vid" id="mTap">
        <video class="vid" id="mVid" src="${videoUrl(clip)}" poster="${posterUrl(clip === v.c ? v.c : m.v[vi].c, 640)}" playsinline muted loop autoplay preload="metadata"></video>
        <div class="mv-fade">${m.v.length > 1 ? `<div class="chips" id="mLv">${m.v.map((x, i) => `<button data-i="${i}" aria-pressed="${i === vi}">${esc(x.l)}</button>`).join('')}</div>` : `<div class="chips">${lvlTag(v.l)}</div>`}
          ${angles.length > 1 ? `<div class="chips mv-ang" id="mAng">${angles.map(([k, l]) => `<button data-a="${k}" aria-pressed="${k === view}">${l}</button>`).join('')}</div>` : ''}</div>
        <span class="mv-paused" aria-hidden="true">${ICON.play}</span></div>
      <div class="mv-ctrl">
        <div class="mv-prog" id="mProg" style="--n:${segs}">${Array.from({ length: segs }, (_, i) => `<i class="${i < cs ? 'full' : ''}">${i === cs ? '<b id="mFill"></b>' : ''}</i>`).join('')}</div>
        <div class="mv-btns">
          <button class="rb" id="mPrev" aria-label="Previous move" ${qi <= 0 ? 'disabled' : ''}>${ICON.prev}</button>
          <button class="rb main" id="mPlay" aria-label="Pause">${ICON.pause}</button>
          <button class="rb" id="mNext" aria-label="Next move" ${qi < 0 || qi >= queue.length - 1 ? 'disabled' : ''}>${ICON.next}</button>
          <span class="mv-time" id="mTime">0:00 / 0:00</span>
          <button class="spd" id="mSpd" aria-label="Playback speed" aria-pressed="${speed !== 1}">${speed === 1 ? '1×' : '0.5×'}</button>
          <button class="ib sm" id="mFs" data-fs aria-label="Full screen">${ICON.fs}</button></div></div></div>
      <div class="pg-ctl"><div class="mv-name"><h1 class="h">${esc(m.name.toUpperCase())}</h1>
        <button class="ib" id="mAdd" aria-label="Add ${esc(m.name)} to a playlist">${PLUS}</button>
        <button class="ib" id="mHear" aria-pressed="false" aria-label="Hear Coach read the steps">${ICON.sound}</button></div>
      <p class="mv-done">${lvlTag(v.l)}${st ? `${esc(p.name)} has done this ${st.n}× (${mins(st.sec) || '<1'} min)` : `${esc(p.name)} hasn’t practiced this one yet`}</p>
      <button class="btn main big" id="mGo">${ICON.play}Practice · 1 min</button></div>
      <div class="pg-pts"><div class="mv-tabs" role="tablist"><button role="tab" data-t="steps" aria-selected="${tab === 'steps'}">Steps</button>${tips.length ? `<button role="tab" data-t="tips" aria-selected="${tab === 'tips'}">Coach tips</button>` : ''}</div>
      <div id="mSteps" ${tab === 'steps' ? '' : 'hidden'}><p class="mv-d">${esc(v.d)}</p><ol class="steps">${(v.s || []).map(x => `<li>${esc(x)}</li>`).join('')}</ol></div>
      <div id="mTips" ${tab === 'tips' ? '' : 'hidden'}>${tips.map(t => `<div class="tip"><b>${t[0]}</b>${esc(t[1])}</div>`).join('')}</div></div>
      ${queue.length > 1 ? `<div class="pg-lst"><h2 class="sec-t">UP NEXT</h2><div class="list">${queue.map((q, i) => { const qm = MOVE[q.id], qv = vOf(q.id, q.v); return `
        <button class="item${i === qi ? ' now' : ''}" data-q="${i}"><img class="thumb" loading="lazy" alt="" src="${posterUrl(qv.c, 320)}">
        <span class="tx"><b>${i + 1}. ${esc(qm.name)}</b><small>${lvlTag(qv.l)}${i === qi ? '<span class="lime">Now</span>' : ''}</small></span><span class="go">›</span></button>`; }).join('')}</div></div>` : ''}</div>
      <div class="mini" id="mMini" hidden><img alt="" src="${posterUrl(v.c, 320)}"><b>${esc(m.name)}</b>
        <button class="rb main" id="mMPlay" aria-label="Pause">${ICON.pause}</button>
        <button class="rb" id="mMNext" aria-label="Next move" ${qi < 0 || qi >= queue.length - 1 ? 'disabled' : ''}>${ICON.next}</button></div>
    </div>`);
    $('#mAdd').onclick = () => { fsExit($('#view')); addToPlaylist(id, vi); };
    const vid = $('#mVid'), go = i => { voice.stop(); id = queue[i].id; vi = queue[i].v; draw(); };
    vid.playbackRate = speed;
    const sync = () => {
      if (!vid.isConnected) return;   // the page has moved on; a removed video still fires pause
      const on = !vid.paused; $('#mTap').classList.toggle('paused', !on);
      for (const b of [$('#mPlay'), $('#mMPlay')]) { b.innerHTML = on ? ICON.pause : ICON.play; b.setAttribute('aria-label', on ? 'Pause' : 'Play'); }
    };
    const toggle = () => { if (vid.paused) vid.play().catch(() => {}); else vid.pause(); };
    vid.addEventListener('play', sync); vid.addEventListener('pause', sync);
    vid.addEventListener('timeupdate', () => {
      if (!vid.isConnected) return;
      const d = vid.duration || 0, t = vid.currentTime || 0;
      $('#mTime').textContent = fmt(Math.floor(t)) + ' / ' + fmt(Math.round(d));
      const f = $('#mFill'); if (f) f.style.width = (d ? t / d * 100 : 0) + '%';
    });
    vid.addEventListener('loadedmetadata', () => { if (vid.isConnected) $('#mTime').textContent = '0:00 / ' + fmt(Math.round(vid.duration || 0)); });
    $('#mTap').onclick = e => { if (!e.target.closest('button')) toggle(); };
    $('#mPlay').onclick = toggle; $('#mMPlay').onclick = toggle;
    $('#mPrev').onclick = () => go(qi - 1);
    $('#mNext').onclick = () => go(qi + 1); $('#mMNext').onclick = () => go(qi + 1);
    $('#mSpd').onclick = () => { speed = speed === 1 ? .5 : 1; vid.playbackRate = speed; const b = $('#mSpd'); b.textContent = speed === 1 ? '1×' : '0.5×'; b.setAttribute('aria-pressed', speed !== 1); };
    $('#mFs').onclick = () => fsToggle($('#view'));
    fsSync($('#view')); if (fsOn($('#view'))) $('#view').scrollTop = 0;
    $('#mProg').onclick = e => { const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
      if (segs > 1) { const i = Math.min(segs - 1, Math.floor(x * segs)); if (i !== qi) return go(i); }
      if (vid.duration) vid.currentTime = (segs > 1 ? x * segs - qi : x) * vid.duration; };
    const hear = $('#mHear');
    hear.onclick = () => {
      if (hear.getAttribute('aria-pressed') === 'true') { voice.stop(); hear.setAttribute('aria-pressed', 'false'); return; }
      voice.play(v.voice); hear.setAttribute('aria-pressed', 'true');
      if (voice.a) voice.a.onended = () => hear.setAttribute('aria-pressed', 'false');
    };
    $('#mBack').onclick = () => { if (fsOn($('#view'))) return fsExit($('#view')); leave(); back(); };
    const lv = $('#mLv'); if (lv) lv.onclick = e => { const b = e.target.closest('[data-i]'); if (b) { vi = +b.dataset.i; voice.stop(); draw(); } };
    const an = $('#mAng'); if (an) an.onclick = e => { const b = e.target.closest('[data-a]'); if (b) { view = b.dataset.a; draw(); } };
    $('#view').querySelector('.mv-tabs').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; tab = b.dataset.t;
      $('#view').querySelectorAll('.mv-tabs [data-t]').forEach(x => x.setAttribute('aria-selected', x === b)); $('#mSteps').hidden = tab !== 'steps'; $('#mTips').hidden = tab !== 'tips'; };
    $('#view').querySelectorAll('[data-q]').forEach(b => b.onclick = () => { if (+b.dataset.q !== qi) go(+b.dataset.q); });
    $('#mGo').onclick = () => { leave(); vid.pause(); startSession({ kind: 'move', ref: id + ':' + vi, name: m.name, items: [{ id, v: vi, secs: 60 }], back: () => moveView(id, vi, back, queue, ctx) }); };
    if ('IntersectionObserver' in window) {
      mvObs = new IntersectionObserver(([en]) => { const mini = $('#mMini'); if (mini) mini.hidden = en.isIntersecting; }, { threshold: 0.15 });
      mvObs.observe($('#mTap'));
    }
    sync();
  };
  draw();
}

/* ---------- a player's own playlists (laid out like the club site's playlist panel) ---------- */
const PL_MAX = 20, PL_MOVES = 30, SECS_STEP = 15, SECS_MIN = 15, SECS_MAX = 300;
const plSecs = pl => pl.items.reduce((a, it) => a + it.secs, 0);
const plOf = id => (cur().playlists || []).find(x => x.id === id);
let plT = null;
function plSave(now) {   // a few quick taps on the time buttons become one save
  const p = cur(); p.updatedAt = Date.now(); p.dirty = true; saveAll();
  clearTimeout(plT); if (now) pushPlayer(p); else plT = setTimeout(() => pushPlayer(p), 800);
}
const GRIP = SVG('<circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/>', 'grip');
const PEN = SVG('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m14 6 4 4"/>');

const PLUS = SVG('<path d="M12 5v14M5 12h14"/>');
function addToPlaylist(id, v) {   // the + on a move: pick one of the player's playlists, or start a new one
  const p = cur(), m = MOVE[id], lv = vOf(id, v).l;
  const draw = () => {
    sheet(`<h2>Add ${esc(m.name)}</h2><p class="sub">${m.v.length > 1 ? esc(lv) + ' level · ' : ''}1 min. You can change both on the playlist.</p>
      <div class="list" style="margin-top:12px">${p.playlists.map(pl => { const has = pl.items.some(it => it.id === id), full = pl.items.length >= PL_MOVES;
        return `<button class="item" data-to="${pl.id}" ${full ? 'disabled' : ''}><span class="tx"><b>${esc(pl.name)}</b><small>${pl.items.length} move${pl.items.length === 1 ? '' : 's'} · ${fmt(plSecs(pl))}${has ? ' · already has it' : ''}${full ? ' · full' : ''}</small></span><span class="go">${PLUS}</span></button>`; }).join('')}
        ${p.playlists.length < PL_MAX ? `<button class="item" id="atNew"><span class="tx"><b class="lime">New playlist</b><small>Start one with ${esc(m.name)}</small></span><span class="go">${PLUS}</span></button>` : ''}</div>
      <button class="btn big" data-close style="margin-top:12px">Cancel</button>`);
    $('#sheetBody').onclick = e => {
      const b = e.target.closest('[data-to]'); if (b) { const pl = plOf(b.dataset.to); pl.items.push({ id, v, secs: 60 }); plSave(true); sheetClose(); toast('Added to ' + pl.name); return; }
      if (e.target.closest('#atNew')) newName();
    };
  };
  const newName = () => {
    sheet(`<h2>New playlist</h2><label class="f" for="plN">Playlist name</label><input class="in" id="plN" maxlength="30" autocomplete="off" value="${esc(p.name)}’s playlist">
      <p class="note" id="plNote"></p><button class="btn main big" id="plNext">Save with ${esc(m.name)}</button><button class="btn big" id="plBk" style="margin-top:10px">Back</button>`);
    const go = () => {
      const name = $('#plN').value.trim().slice(0, 30);
      if (!name) { $('#plNote').textContent = 'Give the playlist a name first.'; $('#plNote').className = 'note no'; return; }
      p.playlists.push({ id: rid(8), name, items: [{ id, v, secs: 60 }], at: Date.now() }); plSave(true); sheetClose(); toast('Added to ' + name);
    };
    $('#plNext').onclick = go; $('#plN').onkeydown = e => { if (e.key === 'Enter') go(); }; $('#plBk').onclick = draw;
  };
  draw();
}

function newPlaylist() {
  const p = cur();
  sheet(`<h2>New playlist</h2><p class="sub">Name it, then pick the moves ${esc(p.name)} wants to practice.</p>
    <label class="f" for="plN">Playlist name</label><input class="in" id="plN" maxlength="30" autocomplete="off" value="${esc(p.name)}’s playlist">
    <p class="note" id="plNote"></p><button class="btn main big" id="plNext">Pick moves</button><button class="btn big" data-close style="margin-top:10px">Cancel</button>`);
  const go = () => {
    const name = $('#plN').value.trim().slice(0, 30);
    if (!name) { $('#plNote').textContent = 'Give the playlist a name first.'; $('#plNote').className = 'note no'; return; }
    sheetClose();
    addMovesView(0, picks => {
      const pl = { id: rid(8), name, items: picks, at: Date.now() };
      p.playlists.push(pl); plSave(true); toast('Playlist saved'); myListView(pl.id);
    }, () => route());
  };
  $('#plNext').onclick = go; $('#plN').onkeydown = e => { if (e.key === 'Enter') go(); };
  setTimeout(() => { const i = $('#plN'); if (i) { i.focus(); i.select(); } }, 50);
}

function myListView(plId, keep) {
  const p = cur(), pl = plOf(plId);
  if (!pl) { TAB = 'train'; return route(); }
  const items = pl.items, first = items[0], y = keep ? scrollY : 0;
  chrome(true);
  const row = (it, i) => { const m = MOVE[it.id], v = vOf(it.id, it.v); return `<div class="pl-it" data-i="${i}">
    <button class="pl-grip" data-g="${i}" aria-label="Reorder ${esc(m.name)}. Drag, or use the up and down arrow keys.">${GRIP}</button>
    <button class="pl-open" data-open="${i}" aria-label="Watch ${esc(m.name)}"><img class="thumb" loading="lazy" alt="" src="${posterUrl(v.c, 320)}"></button>
    <span class="tx"><b>${esc(m.name)}</b>${m.v.length > 1
      ? `<span class="pl-lvw"><select class="pl-lv tag ${esc(v.l)}" data-lv="${i}" aria-label="Level for ${esc(m.name)}">${m.v.map((x, j) => `<option value="${j}" ${j === it.v ? 'selected' : ''}>${esc(x.l)}</option>`).join('')}</select></span>`
      : lvlTag(v.l)}</span>
    <span class="pl-step"><button data-dn="${i}" aria-label="Less time for ${esc(m.name)}" ${it.secs <= SECS_MIN ? 'disabled' : ''}>−</button><b>${fmt(it.secs)}</b><button data-up="${i}" aria-label="More time for ${esc(m.name)}" ${it.secs >= SECS_MAX ? 'disabled' : ''}>+</button></span>
    <button class="pl-x" data-rm="${i}" aria-label="Remove ${esc(m.name)}">${ICON.close}</button></div>`; };
  V(`<div class="pl-head"><button class="ib" id="plBack" aria-label="Back">${ICON.back}</button>
      <button class="pl-tt" id="plRen" aria-label="Rename or delete this playlist"><span class="k">My playlist</span><span class="pl-nm"><b>${esc(pl.name.toUpperCase())}</b>${PEN}</span></button>
      <span class="pl-time" id="plTime">${fmt(plSecs(pl))}</span></div>
    ${first ? `<button class="pl-hero" id="plHero" style="background-image:url('${posterUrl(vOf(first.id, first.v).c, 640)}')" aria-label="Play all, starting with ${esc(MOVE[first.id].name)}">
        <span class="pl-up">Up first</span><span class="rb main">${ICON.play}</span><b>${esc(MOVE[first.id].name.toUpperCase())}</b></button>
      <h2 class="pl-k">${items.length > 1 ? 'Your moves · drag to reorder' : 'Your moves'}</h2><div class="pl-list" id="plList">${items.map(row).join('')}</div>`
    : `<p class="empty">No moves yet. Add a few from the library.</p>`}
    ${items.length < PL_MOVES ? `<button class="pl-add" id="plAdd">${SVG('<path d="M12 5v14M5 12h14"/>')}Add moves</button>` : ''}
    ${first ? `<button class="btn main big" id="plGo">${ICON.play}Play all · ${fmt(plSecs(pl))}</button>` : ''}`);
  if (y) scrollTo(0, y);
  const redraw = (now, focus) => { plSave(now); myListView(pl.id, true); if (focus) { const b = $(focus); if (b) b.focus(); } };
  const play = () => startSession({ kind: 'mine', ref: pl.id, name: pl.name, items: items.map(it => ({ ...it })), back: () => myListView(pl.id) });
  $('#plBack').onclick = () => { TAB = 'train'; route(); };
  $('#plRen').onclick = () => renamePlaylist(pl);
  const on = (id, f) => { const b = $(id); if (b) b.onclick = f; };
  on('#plHero', play); on('#plGo', play);
  on('#plAdd', () => addMovesView(items.length, picks => { items.push(...picks); plSave(true); toast(picks.length + ' move' + (picks.length === 1 ? '' : 's') + ' added'); myListView(pl.id); }, () => myListView(pl.id)));
  const list = $('#plList'); if (!list) return;
  list.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.open) { const i = +b.dataset.open; return moveView(items[i].id, items[i].v, () => myListView(pl.id), items, pl.name); }
    if (b.dataset.up || b.dataset.dn) {
      const i = +(b.dataset.up || b.dataset.dn), it = items[i];
      it.secs = Math.min(SECS_MAX, Math.max(SECS_MIN, it.secs + (b.dataset.up ? SECS_STEP : -SECS_STEP)));
      return redraw(false, `[data-${b.dataset.up ? 'up' : 'dn'}="${i}"]`);
    }
    if (b.dataset.rm) { items.splice(+b.dataset.rm, 1); return redraw(true); }
  };
  list.onchange = e => { const s = e.target.closest('[data-lv]'); if (s) { items[+s.dataset.lv].v = +s.value; redraw(true, `[data-lv="${s.dataset.lv}"]`); } };
  list.onkeydown = e => {   // keyboard reorder on the grip
    const g = e.target.closest('[data-g]'); if (!g || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const i = +g.dataset.g, j = i + (e.key === 'ArrowUp' ? -1 : 1); if (j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j], items[i]]; redraw(true, `[data-g="${j}"]`);
  };
  list.onpointerdown = e => {   // drag a row by its grip
    const g = e.target.closest('[data-g]'); if (!g || items.length < 2) return;
    e.preventDefault();
    const rowEl = g.closest('.pl-it'), rows = [...list.children], from = +g.dataset.g, step = rowEl.offsetHeight + 8, y0 = e.clientY;
    let to = from;
    try { g.setPointerCapture(e.pointerId); } catch (x) { /* not supported */ }
    rowEl.classList.add('drag');
    const move = ev => {
      const dy = ev.clientY - y0; rowEl.style.transform = `translateY(${dy}px)`;
      to = Math.max(0, Math.min(items.length - 1, from + Math.round(dy / step)));
      rows.forEach((r, j) => { if (r !== rowEl) r.style.transform = from < to && j > from && j <= to ? `translateY(${-step}px)` : from > to && j < from && j >= to ? `translateY(${step}px)` : ''; });
    };
    const up = () => {
      g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up);
      if (to !== from) { const [x] = items.splice(from, 1); items.splice(to, 0, x); redraw(true); } else myListView(pl.id, true);
    };
    g.addEventListener('pointermove', move); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
  };
}

function renamePlaylist(pl) {
  sheet(`<h2>Rename playlist</h2><label class="f" for="plN">Playlist name</label><input class="in" id="plN" maxlength="30" autocomplete="off" value="${esc(pl.name)}">
    <p class="note" id="plNote"></p><button class="btn main big" id="plSv">Save</button>
    <button class="btn red big" id="plDel" style="margin-top:10px">Delete this playlist</button>`);
  const go = () => {
    const name = $('#plN').value.trim().slice(0, 30);
    if (!name) { $('#plNote').textContent = 'Give the playlist a name first.'; $('#plNote').className = 'note no'; return; }
    pl.name = name; plSave(true); sheetClose(); myListView(pl.id, true);
  };
  $('#plSv').onclick = go; $('#plN').onkeydown = e => { if (e.key === 'Enter') go(); };
  $('#plDel').onclick = () => {
    sheet(`<h2>Delete ${esc(pl.name)}?</h2><p class="sub">The playlist goes away. Your progress on its moves stays.</p>
      <div class="row"><button class="btn" data-close>Keep</button><button class="btn red" id="plDelGo">Delete</button></div>`);
    $('#plDelGo').onclick = () => { const p = cur(); p.playlists = p.playlists.filter(x => x.id !== pl.id); plSave(true); sheetClose(); TAB = 'train'; route(); toast('Playlist deleted'); };
  };
}

function previewMove(id, isPicked, pick) {   // watch a move's clip in a sheet, then tick it from there
  const m = MOVE[id]; let vi = 0;
  const draw = () => {
    const v = m.v[vi];
    sheet(`<div class="pv-vid"><video class="vid" id="pvVid" src="${videoUrl(v.c)}" poster="${posterUrl(v.c, 640)}" playsinline muted loop autoplay preload="auto"></video></div>
      <h2>${esc(m.name.toUpperCase())}</h2>
      ${m.v.length > 1 ? `<div class="chips" id="pvLv">${m.v.map((x, i) => `<button data-i="${i}" aria-pressed="${i === vi}">${esc(x.l)}</button>`).join('')}</div>` : `<p>${lvlTag(v.l)}</p>`}
      <p class="sub">${esc(v.d || '')}</p>
      <div class="row"><button class="btn" id="pvX">Close</button><button class="btn main" id="pvAdd" ${isPicked() ? 'disabled' : ''}>${isPicked() ? 'Ticked' : 'Tick this move'}</button></div>`);
    const lv = $('#pvLv'); if (lv) lv.onclick = e => { const b = e.target.closest('[data-i]'); if (b) { vi = +b.dataset.i; draw(); } };
    $('#pvX').onclick = sheetClose;
    $('#pvAdd').onclick = () => { pick(); sheetClose(); };
  };
  draw();
}
function addMovesView(have, onAdd, onClose) {   // tick moves from the library, then add them
  const room = PL_MOVES - have, picked = [];
  let sec = 'all';
  const draw = () => {
    $('#tabs').hidden = true;
    const ms = MOVES.filter(m => sec === 'all' || m.sec === sec);
    V(`<div class="pl-head"><button class="ib" id="amX" aria-label="Close">${ICON.close}</button><h1 class="h" style="margin:0;flex:1">ADD MOVES</h1></div>
      <div class="chips" id="amF">${[['all', 'All'], ...SECTIONS.map(s => [s.id, s.name])].map(([k, l]) => `<button data-f="${k}" aria-pressed="${k === sec}">${esc(l)}</button>`).join('')}</div>
      <p class="sub am-tip">Tap a picture to watch the move.</p>
      <div class="list am-list">${ms.map(m => `<div class="item am-it"><button class="am-pv" data-pv="${m.id}" aria-label="Watch ${esc(m.name)}"><img class="thumb" loading="lazy" alt="" src="${posterUrl(m.v[0].c, 320)}"><i>${ICON.play}</i></button>
        <label class="am-lb"><span class="tx"><b>${esc(m.name)}</b><small>${m.v.map(v => lvlTag(v.l)).join('')}</small></span>
        <input type="checkbox" class="am-ck" data-id="${m.id}" ${picked.includes(m.id) ? 'checked' : ''}></label></div>`).join('')}</div>
      <div class="am-bar"><p class="note" id="amNote"></p><button class="btn main big" id="amGo"></button></div>`);
    const sync = () => { const n = picked.length, b = $('#amGo'); b.disabled = !n; b.textContent = n ? `Add ${n} move${n === 1 ? '' : 's'}` : 'Tick the moves you want';
      $('#amNote').textContent = n >= room ? `That’s the most a playlist can hold (${PL_MOVES}).` : ''; };
    $('#amF').onclick = e => { const b = e.target.closest('[data-f]'); if (b) { sec = b.dataset.f; draw(); } };
    $('#view').querySelector('.am-list').onchange = e => {
      const c = e.target.closest('.am-ck'); if (!c) return;
      if (c.checked) { if (picked.length >= room) { c.checked = false; return; } picked.push(c.dataset.id); }
      else picked.splice(picked.indexOf(c.dataset.id), 1);
      sync();
    };
    $('#view').querySelectorAll('[data-pv]').forEach(b => b.onclick = () => previewMove(b.dataset.pv, () => picked.includes(b.dataset.pv), () => {
      const c = $(`.am-ck[data-id="${b.dataset.pv}"]`); if (c && !c.checked) { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); } }));
    $('#amX').onclick = () => { $('#tabs').hidden = false; onClose(); };
    $('#amGo').onclick = () => { $('#tabs').hidden = false; onAdd(picked.map(id => ({ id, v: 0, secs: 60 }))); };
    sync();
  };
  draw();
}

const GOALS = {   // how far along each badge is: [have, need, unit]
  first: p => [p.stats.sessions, 1, 'session'], s5: p => [p.stats.sessions, 5, 'sessions'], s25: p => [p.stats.sessions, 25, 'sessions'],
  streak3: p => [p.stats.best, 3, 'days in a row'], streak7: p => [p.stats.best, 7, 'days in a row'],
  min60: p => [mins(p.stats.secs), 60, 'minutes'], week1: p => [p.weeks.w1 || 0, PLAN_TIMES, 'week 1 sessions'],
  plan: p => [p.weeks.w4 || 0, PLAN_TIMES, 'week 4 sessions'], combo: p => [Object.keys(p.moves).some(k => k.startsWith('combo-')) ? 1 : 0, 1, 'combo'],
};
const goalOf = (b, p) => { const [h, n, u] = (GOALS[b.id] || (() => [0, 1, '']))(p); return { have: Math.min(h, n), need: n, unit: u }; };
const mostMoves = p => Math.max(p.stats.most || 0, 0, ...p.recent.map(r => r.n || 0));
function progressView() {
  const p = cur(), t = dayKey();
  const days = Array.from({ length: 7 }, (_, i) => dayAdd(t, i - 6));
  const per = days.map(d => p.recent.filter(r => r.day === d).reduce((a, r) => a + r.secs, 0));
  const mx = Math.max(60, ...per);
  const got = BADGES.filter(b => p.badges[b.id]).length;
  const open = BADGES.filter(b => !p.badges[b.id]).map(b => ({ b, ...goalOf(b, p) })).filter(x => x.have < x.need).sort((x, y) => y.have / y.need - x.have / x.need)[0];
  const moves = new Set(Object.keys(p.moves).map(k => k.split(':')[0])).size;
  const shelf = [...BADGES.filter(b => p.badges[b.id]), ...BADGES.filter(b => !p.badges[b.id])];
  V(`<h1 class="h">${esc(p.name.toUpperCase())}’S <span class="lime">PROGRESS</span></h1>
    ${open ? `<div class="card wt"><span class="wt-i">${SVG(BICON[open.b.icon] || BICON.award)}</span><div class="wt-t"><small class="wt-l">WORKING TOWARD</small><b>${esc(open.b.name.toUpperCase())}</b>
      <div class="wt-bar"><i style="width:${Math.round(open.have / open.need * 100)}%"></i></div><small>${open.have} of ${open.need} ${open.unit} · ${open.need - open.have} to go</small></div></div>`
      : got < BADGES.length ? '' : `<div class="card wt"><span class="wt-i on">${SVG(BICON.award)}</span><div class="wt-t"><small class="wt-l">EVERY BADGE</small><b>ALL ${BADGES.length} EARNED</b><small>Keep training to beat your bests.</small></div></div>`}
    <div class="stats"><div class="stat"><b>${p.stats.sessions}</b><span>Sessions</span></div><div class="stat"><b>${mins(p.stats.secs)}</b><span>Minutes</span></div><div class="stat"><b>${moves}</b><span>Moves</span></div></div>
    <div class="sec-row"><h2 class="sec-t">BADGES</h2><button class="lnk" id="pAll">All ${BADGES.length}</button></div>
    <div class="bshelf">${shelf.map(b => badgeTile(b, p.badges[b.id])).join('')}</div>
    <div class="card"><b>Last 7 days</b><div class="bars">${days.map((d, i) => `<div><i class="${per[i] ? '' : 'z'}" style="height:${Math.max(4, per[i] / mx * 100)}%"></i><span>${'SMTWTFS'[new Date(d + 'T12:00').getDay()]}</span></div>`).join('')}</div>
      <small style="color:var(--mut)">${weekSessions(p)} session${weekSessions(p) === 1 ? '' : 's'} this week. Aim for 3.</small></div>
    <h2 class="sec-t">RECENT SESSIONS</h2>
    ${p.recent.length ? `<div class="list">${p.recent.slice(0, 10).map(r => `<div class="item"><span class="tx"><b>${esc(r.name)}</b><small>${new Date(r.at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · ${r.n} move${r.n === 1 ? '' : 's'} · ${mins(r.secs) || '<1'} min${r.full ? '' : ' · stopped early'}</small></span></div>`).join('')}</div>` : '<p class="empty">No sessions yet.</p>'}`);
  $('#pAll').onclick = () => {
    const best = mostMoves(p), row = (ic, a, b) => `<div class="item"><span class="ico">${SVG(BICON[ic] || BICON.award)}</span><span class="tx"><b>${a}</b><small>${b}</small></span></div>`;
    sheet(`<h2>All badges</h2><p class="sub">${got} of ${BADGES.length} earned</p>
      <div class="list" id="pBests">${row('flame', 'Day streak', streakNow(p) + ' day' + (streakNow(p) === 1 ? '' : 's') + ' right now')}${row('calendar', 'Longest streak', p.stats.best + ' day' + (p.stats.best === 1 ? '' : 's') + ' in a row')}${row('star', 'Most moves in one session', best + ' move' + (best === 1 ? '' : 's'))}</div>
      <div class="badges" style="margin-top:14px">${BADGES.map(b => badgeTile(b, p.badges[b.id])).join('')}</div>
      <button class="btn big" data-close style="margin-top:14px">Done</button>`);
  };
}

/* ---------- add to home screen ---------- */
// Android and computers with Chrome or Edge get the browser's own Install button. iPhone has none, so the guide shows the taps.
// The club site links here with ?install=1, which opens the guide straight away.
let installEvt = null, guideOpen = false;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function platform() {
  const ua = navigator.userAgent, inApp = /FBAN|FBAV|FB_IAB|Instagram|Snapchat|TikTok|musical_ly|Line\//.test(ua);
  if (/iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    if (inApp) return 'ios-app';
    if (/CriOS/.test(ua)) return 'ios-chrome';
    return /FxiOS|EdgiOS|OPiOS|GSA\//.test(ua) ? 'ios-other' : 'ios-safari';
  }
  if (/Android/.test(ua)) return inApp ? 'and-app' : 'android';
  return 'computer';
}
const IG = {   // small drawings of the buttons people look for
  dots: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
  kebab: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true" class="o"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5"/><path d="M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2"/></svg>',
  add: '<svg viewBox="0 0 24 24" aria-hidden="true" class="o"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/></svg>',
  phone: '<svg viewBox="0 0 24 24" aria-hidden="true" class="o"><rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M12 7.5v6.5M9.2 11.4 12 14.2l2.8-2.8M10.5 18.5h3"/></svg>',
};
const ig = k => `<span class="ig">${IG[k]}</span>`;
const steps = list => `<ol class="ist">${list.map((s, i) => `<li><span class="ist-n">${i + 1}</span><span>${s}</span></li>`).join('')}</ol>`;
const IOS_ANIM = () => `<div class="ia" aria-hidden="true"><svg viewBox="0 0 160 300">
  <rect class="ia-body" x="2" y="2" width="156" height="296" rx="26"/><rect class="ia-scr" x="8" y="8" width="144" height="284" rx="20"/>
  <g class="ia-a"><rect x="20" y="40" width="120" height="70" rx="10" class="ia-card"/><circle cx="80" cy="75" r="20" class="ia-lime"/>
    <rect x="30" y="124" width="100" height="9" rx="4" class="ia-ln"/><rect x="42" y="140" width="76" height="6" rx="3" class="ia-ln2"/>
    <rect x="24" y="162" width="112" height="18" rx="9" class="ia-lime"/><rect x="24" y="186" width="112" height="18" rx="9" class="ia-card"/>
    <rect x="14" y="250" width="108" height="26" rx="13" class="ia-bar"/><text x="68" y="266.5" class="ia-url">skills.foothillsfooty.com</text>
    <circle cx="137" cy="263" r="13" class="ia-bar"/><circle cx="131" cy="263" r="1.6" class="ia-w"/><circle cx="137" cy="263" r="1.6" class="ia-w"/><circle cx="143" cy="263" r="1.6" class="ia-w"/></g>
  <g class="ia-b"><rect x="8" y="168" width="144" height="124" rx="18" class="ia-sheet"/>
    <g class="ia-row ia-hit1"><rect x="18" y="180" width="124" height="24" rx="8"/><text x="30" y="196" class="ia-t">Share</text><path d="M128 186v9M124.5 189.5 128 186l3.5 3.5M125 192h-2v7h10v-7h-2" class="ia-ic"/></g>
    <text x="30" y="224" class="ia-t2">Add to Bookmarks</text><text x="30" y="248" class="ia-t2">Find on Page</text><text x="30" y="272" class="ia-t2">Website Settings</text></g>
  <g class="ia-c"><rect x="8" y="96" width="144" height="196" rx="18" class="ia-sheet"/>
    <rect x="18" y="108" width="22" height="22" rx="6" class="ia-k"/><image href="${LOGO}" x="20" y="110" width="18" height="18"/><text x="46" y="118" class="ia-t">Skills &amp; Drills</text><text x="46" y="128" class="ia-t3">skills.foothillsfooty.com</text>
    <text x="30" y="158" class="ia-t2">Copy</text><text x="30" y="182" class="ia-t2">Add to Reading List</text><text x="30" y="206" class="ia-t2">Add Bookmark</text>
    <g class="ia-row ia-hit2"><rect x="18" y="218" width="124" height="24" rx="8"/><text x="26" y="234" class="ia-t ia-t8">Add to Home Screen</text><rect x="124" y="224" width="12" height="12" rx="3" class="ia-ic"/><path d="M130 227v6M127 230h6" class="ia-ic"/></g>
    <text x="30" y="262" class="ia-t2">Markup</text></g>
  <g class="ia-d"><rect x="8" y="8" width="144" height="284" rx="20" class="ia-sheet"/>
    <text x="20" y="37" class="ia-t3b">Cancel</text>
    <g class="ia-hit3"><rect x="114" y="25" width="26" height="18" rx="9"/><text x="127" y="37.5" class="ia-add">Add</text></g>
    <rect x="16" y="58" width="128" height="52" rx="10" class="ia-card"/><rect x="22" y="66" width="36" height="36" rx="9" class="ia-k"/><image href="${LOGO}" x="25" y="69" width="30" height="30"/>
    <text x="64" y="81" class="ia-t">Skills &amp; Drills</text><text x="64" y="93" class="ia-t3 ia-t5">skills.foothillsfooty.com</text></g>
  <g class="ia-e"><g class="ia-grid">${[0,1,2,3].map(r=>[0,1,2,3].map(c=>r===2&&c===1?'':`<rect x="${22+c*31}" y="${40+r*42}" width="24" height="24" rx="6"/>`).join('')).join('')}</g>
    <g class="ia-new"><rect x="53" y="124" width="24" height="24" rx="6" class="ia-k"/><image href="${LOGO}" x="55" y="126" width="20" height="20"/></g>
    <text x="65" y="158" class="ia-t3 ia-mid ia-lbl">Skills &amp; Drills</text></g>
  <g class="ia-f"><circle r="11" class="ia-tap"/><circle r="8" class="ia-fin"/></g>
</svg></div>`;
function guideBody() {
  const pf = platform(), sep = '<p class="sub ist-note">Your iPhone keeps home screen apps apart from the browser, so open Skills &amp; Drills from your home screen and sign in there.</p>';
  const copy = '<button class="btn big" id="iCopy">Copy the link</button>';
  if (installEvt) return `<p class="sub">One tap and Skills &amp; Drills sits on your ${pf === 'computer' ? 'computer' : 'home screen'}, opening full screen like any other app.</p>
    <button class="btn main big" id="iGo">${pf === 'computer' ? 'Install on this computer' : 'Install the app'}</button>`;
  return {
    'ios-safari': `<p class="sub">Three taps in Safari and it opens full screen, like any other app.</p>${IOS_ANIM()}
      ${steps([`Tap ${ig('dots')} next to the address bar, then tap <b>Share</b> ${ig('share')}. On older iPhones, tap ${ig('share')} at the bottom of the screen.`,
        `Scroll down and tap <b>Add to Home Screen</b> ${ig('add')}.`, 'Leave <b>Open as Web App</b> on, then tap <b>Add</b>.'])}${sep}`,
    'ios-chrome': `<p class="sub">Three taps in Chrome and it opens full screen, like any other app.</p>
      ${steps([`Tap <b>Share</b> ${ig('share')} at the top right, next to the address.`, `Scroll down and tap <b>Add to Home Screen</b> ${ig('add')}.`, 'Tap <b>Add</b>.'])}${sep}`,
    'ios-other': `<p class="sub">Safari is the surest way to add it on an iPhone.</p>
      ${steps(['Copy the link below.', 'Open <b>Safari</b>, paste it in the address bar and go.', `Tap ${ig('dots')}, then <b>Share</b> ${ig('share')}, then <b>Add to Home Screen</b> ${ig('add')}.`])}${copy}`,
    'ios-app': `<p class="sub">This page opened inside another app, which can’t add it to your home screen. Open it in Safari first.</p>
      ${steps(['Copy the link below.', 'Open <b>Safari</b>, paste it in the address bar and go.', `Tap ${ig('dots')}, then <b>Share</b> ${ig('share')}, then <b>Add to Home Screen</b> ${ig('add')}.`])}${copy}`,
    android: `<p class="sub">Three taps and it opens full screen, like any other app.</p>
      ${steps([`Tap the menu ${ig('kebab')} at the top right of the browser.`, 'Tap <b>Install app</b> or <b>Add to Home screen</b>.', 'Tap <b>Install</b>.'])}`,
    'and-app': `<p class="sub">This page opened inside another app, which can’t add it to your home screen.</p>
      ${steps([`Tap the menu ${ig('kebab')} at the top right.`, 'Tap <b>Open in Chrome</b> or <b>Open in browser</b>.', `In Chrome, tap ${ig('kebab')} again, then <b>Install app</b>.`])}`,
    computer: `<p class="sub">It works best on a phone or tablet. To put it on this computer:</p>
      ${steps(['<b>Chrome or Edge:</b> click the install icon at the right end of the address bar.', '<b>Safari on a Mac:</b> choose <b>File</b>, then <b>Add to Dock</b>.'])}`,
  }[pf];
}
function installGuide() {
  guideOpen = true;
  sheet(`<div class="ig-hd">${ig('phone')}<h2>ADD IT TO YOUR <span class="lime">HOME SCREEN</span></h2></div>
    <div id="iBody">${guideBody()}</div>
    <button class="btn big" id="iNo" style="margin-top:12px">${installEvt ? 'Not now' : 'Done'}</button>`);
  wireGuide();
}
function wireGuide() {
  const on = (id, f) => { const b = $(id); if (b) b.onclick = f; };
  on('#iNo', () => { lsSet('ffsInstX', 1); guideClose(); });
  on('#iGo', async () => { const ev = installEvt; ev.prompt(); const r = await ev.userChoice.catch(() => ({})); installEvt = null; if (r.outcome === 'accepted') instDone(); else guideClose(); });
  on('#iCopy', async e => { const url = location.origin + location.pathname, b = e.currentTarget;
    try { await navigator.clipboard.writeText(url); b.textContent = 'Link copied'; } catch (err) { b.textContent = url.replace(/^https?:\/\//, ''); b.style.fontSize = '13px'; } });
}
function guideClose() { guideOpen = false; sheetClose(); if (TAB === 'home' && $('#hInst')) $('#hInst').remove(); }
function instDone() { lsSet('ffsInstX', 1); guideClose(); toast('Added. Look for it on your home screen'); }
const showInstCard = () => !isStandalone() && !lsGet('ffsInstX', 0) && (platform() !== 'computer' || installEvt);
const instCard = () => showInstCard() ? `<div class="inst" id="hInst"><span class="inst-tx"><b>Get the app</b><small>Add it to your home screen.</small></span>
  <button class="btn main" id="hInstGo">Show me</button><button class="ib inst-x" id="hInstX" aria-label="Hide this">${SVG('<path d="M6 6l12 12M18 6 6 18"/>')}</button></div>` : '';
function wireInstCard() {
  if (!$('#hInst')) return;
  $('#hInstGo').onclick = installGuide;
  $('#hInstX').onclick = () => { lsSet('ffsInstX', 1); $('#hInst').remove(); };
}
/* ---------- watch on TV: mirror the phone to the TV ---------- */
// The phone stays signed in, so the session saves to the player as usual. A TV sign-in code can come later with accounts.
const TVI = { tv: '<svg viewBox="0 0 24 24" aria-hidden="true" class="o"><rect x="2.5" y="4.5" width="19" height="12.5" rx="2"/><path d="M8 20.5h8M12 17v3.5"/></svg>',
  mirror: '<svg viewBox="0 0 24 24" aria-hidden="true" class="o"><rect x="3" y="4" width="13" height="10" rx="1.5"/><rect x="8" y="10" width="13" height="10" rx="1.5"/></svg>',
  cast: '<svg viewBox="0 0 24 24" aria-hidden="true" class="o"><path d="M3 9V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6"/><path d="M3 13a7 7 0 0 1 7 7M3 17a3 3 0 0 1 3 3"/><circle cx="3.6" cy="20" r=".6"/></svg>' };
const tvi = k => `<span class="ig">${TVI[k]}</span>`;
function tvSheet(over) {
  const p = cur(), pf = platform(), apple = pf.startsWith('ios') || /Macintosh/.test(navigator.userAgent);
  const ios = `<div class="tv-sec"><b class="tv-h">iPhone or iPad to Apple TV or an AirPlay TV</b>${steps([
    'Join the phone and the TV to the same Wi-Fi.',
    `Swipe down from the top right corner and tap <b>Screen Mirroring</b> ${tvi('mirror')}.`,
    'Pick your TV. If the TV shows a code, type it on the phone.'])}</div>`;
  const and = `<div class="tv-sec"><b class="tv-h">Android to Chromecast or Google TV</b>${steps([
    'Join the phone and the TV to the same Wi-Fi.',
    `Swipe down twice from the top and tap <b>Cast</b> ${tvi('cast')}. On Samsung it is called <b>Smart View</b>.`,
    'Pick your TV.'])}</div>`;
  sheet(`<div class="ig-hd">${tvi('tv')}<h2>WATCH ON <span class="lime">YOUR TV</span></h2></div>
    <p class="sub">Show this phone on the TV, so Coach’s videos play big while you train.${p ? ` The session still saves to ${esc(p.name)} on this phone.` : ''}</p>
    ${pf === 'android' || pf === 'and-app' ? and + ios : ios + and}
    <p class="sub ist-note">No casting at home? Plug a laptop into the TV with an HDMI cable and open the app there. To stop mirroring, open the same menu on the phone and tap <b>Stop</b>.</p>
    <button class="btn big" data-close style="margin-top:14px">Done</button>`);
  $('#sheet').classList.toggle('top', !!over);
}
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); installEvt = e;
  if (guideOpen && $('#iBody')) { $('#iBody').innerHTML = guideBody(); $('#iNo').textContent = 'Not now'; wireGuide(); }   // the browser was ready a moment later
  else if (TAB === 'home' && !$('#hInst') && $('.hb .act') && showInstCard()) { $('.hb .act').insertAdjacentHTML('beforebegin', instCard()); wireInstCard(); }
});
window.addEventListener('appinstalled', () => { installEvt = null; if (guideOpen) instDone(); else { lsSet('ffsInstX', 1); if ($('#hInst')) $('#hInst').remove(); } });
const LOCK = SVG('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>');
function settingsView(keep) {
  const P1 = cur(), opt = Object.assign({ coach: true, sound: true, slow: false }, lsGet('ffsl-opt') || {});
  const tg = (id, on, lab) => `<button class="tg" id="${id}" role="switch" aria-checked="${!!on}" aria-label="${lab}"><i></i></button>`;
  V(`<h1 class="h">SETTINGS</h1>
    <div class="card"><div class="st-hd"><small class="wt-l">PLAYERS</small><button class="ib" id="sEdit" aria-label="Edit players">${PEN}</button></div>
      <div class="avs">${S.players.map(p => `<button class="av" data-pk="${p.id}" aria-pressed="${!!P1 && p.id === P1.id}"><span class="dot" style="--c:${p.color}">${esc(p.name[0].toUpperCase())}</span><span class="av-n">${esc(p.name)}</span></button>`).join('')}
        <button class="av" id="sAdd"><span class="dot add">+</span><span class="av-n">Add</span></button></div></div>
    <div class="card"><small class="wt-l">SESSION PLAYER</small>
      <div class="st-r"><span class="tx"><b>Coach instructions</b><small>Plays before each move</small></span>${tg('sCoach', opt.coach, 'Coach instructions')}</div>
      <div class="st-r wrap"><span class="tx"><b>Rest time</b><small>Between moves, when Coach is off</small></span><div class="chips one" id="sRest">${[5, 10, 20].map(n => `<button data-r="${n}" aria-pressed="${S.set.rest === n}" aria-label="${n} seconds">${n} sec</button>`).join('')}</div></div>
      <div class="st-r"><span class="tx"><b>Sound</b><small>Coach’s voice and beeps</small></span>${tg('sSnd', opt.sound, 'Sound')}</div></div>
    <div class="card"><div class="st-r first"><span class="tx"><b>Look</b><small>Only changes this phone</small></span>
      <div class="seg sm" id="sTheme">${[['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => `<button data-th="${k}" aria-pressed="${S.theme === k}">${l}</button>`).join('')}</div></div></div>
    <button class="card st-tv" id="sTv"><span class="st-lock">${TVI.tv}</span><span class="tx"><b>Watch on TV</b><small>Show the videos on a big screen</small></span><span class="go">${SVG('<path d="M9 5l7 7-7 7"/>')}</span></button>
    <button class="card st-par" id="sParent"><span class="st-lock">${LOCK}</span><span class="tx"><b>Parent area</b><small>Account, sign out, get the app</small></span><span class="st-hold">Hold to open</span><i class="st-fill"></i></button>
    <p class="sub" style="text-align:center;margin-top:24px">Videos and coaching by Foothills Futsal.</p>`, keep);
  $('#view').querySelectorAll('[data-pk]').forEach(b => b.onclick = () => { S.cur = b.dataset.pk; saveAll(); chrome(true); settingsView(true); });
  $('#sTv').onclick = () => tvSheet();
  $('#sAdd').onclick = () => { sheet(`<h2>Add a player</h2>${playerForm()}`); wirePlayerForm(null, () => { sheetClose(); toast('Player added'); route(); }); };
  $('#sEdit').onclick = () => {
    if (S.players.length === 1) return editPlayerSheet(S.players[0]);
    sheet(`<h2>Edit players</h2><p class="sub">Change a player’s name or color.</p><div class="list">${S.players.map(p => `<button class="item" data-ed="${p.id}"><span class="dot" style="--c:${p.color}">${esc(p.name[0].toUpperCase())}</span><span class="tx"><b>${esc(p.name)}</b><small>${p.stats.sessions} session${p.stats.sessions === 1 ? '' : 's'}</small></span><span class="go">${PEN}</span></button>`).join('')}</div>`);
    $('#sheetBody').onclick = e => { const b = e.target.closest('[data-ed]'); if (b) editPlayerSheet(S.players.find(p => p.id === b.dataset.ed)); };
  };
  const saveOpt = () => lsSet('ffsl-opt', { coach: opt.coach, sound: opt.sound, slow: opt.slow });
  $('#sCoach').onclick = () => { opt.coach = !opt.coach; saveOpt(); $('#sCoach').setAttribute('aria-checked', opt.coach); };
  $('#sSnd').onclick = () => { opt.sound = !opt.sound; saveOpt(); $('#sSnd').setAttribute('aria-checked', opt.sound); };
  $('#sTheme').onclick = e => { const b = e.target.closest('[data-th]'); if (!b) return; S.theme = b.dataset.th; lsSet('ffsTheme', S.theme); setTheme(S.theme); settingsView(true); };
  $('#sRest').onclick = e => { const b = e.target.closest('[data-r]'); if (!b) return; S.set.rest = +b.dataset.r; saveAll(); settingsView(true); };
  // parents press and hold, so a young player doesn't sign out by accident
  const par = $('#sParent'); let ht = 0;
  const stop = () => { clearTimeout(ht); par.classList.remove('holding'); };
  const go = () => { stop(); parentSheet(); };
  const hold = () => { par.classList.add('holding'); clearTimeout(ht); ht = setTimeout(go, 1200); };
  par.onpointerdown = () => { if (!window.__fast) hold(); };
  par.onpointerup = par.onpointerleave = par.onpointercancel = stop;
  par.onclick = () => { if (window.__fast) go(); };
  par.oncontextmenu = e => e.preventDefault();
  par.onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); hold(); } };
  par.onkeyup = stop;
}
function parentSheet() {
  const standalone = isStandalone();
  sheet(`<h2>Parent area</h2>
    <div class="card">${hasAccount()
      ? `<p style="margin-top:0">Signed in as <b>${esc(S.auth.email)}</b></p><p class="sub">Sign in with the same email on another phone or tablet to get everything back.</p><button class="btn" id="sOut">Sign out</button>`
      : `<p style="margin-top:0"><b>You’re using Foothills Skills &amp; Drills as a guest.</b></p><p class="sub">Create an account to keep every player’s progress if you change phones.</p>
         <div class="row"><button class="btn main" id="sMake">Create account</button><button class="btn" id="sIn">Sign in</button></div>
         <button class="lnk" id="sOut" style="margin-top:10px">Start over</button>`}</div>
    ${standalone ? '' : `<div class="card"><b>Get the app</b><p class="sub" style="margin:6px 0 10px">Put Skills &amp; Drills on your home screen so it opens like any other app.</p><button class="btn main big" id="sInstall">Add to home screen</button></div>`}
    <button class="btn big" data-close>Done</button>`);
  const on = (id, f) => { const b = $(id); if (b) b.onclick = f; };
  on('#sOut', signOutAsk); on('#sMake', () => accountSheet('create')); on('#sIn', () => accountSheet('in'));
  on('#sInstall', installGuide);
}

/* ---------- Coach's voice ---------- */
const voice = {
  a: null,
  unlock() { if (!this.a) { this.a = new Audio(); this.a.preload = 'auto'; } },
  play(slug) { this.unlock(); try { this.a.src = voiceUrl(slug); this.a.currentTime = 0; const pr = this.a.play(); if (pr) pr.catch(() => {}); } catch (e) { /* no audio */ } },
  pause() { if (this.a) this.a.pause(); },
  resume() { if (this.a && this.a.src && !this.a.ended && this.a.currentTime > 0) this.a.play().catch(() => {}); },
  stop() { if (this.a) { this.a.pause(); this.a.removeAttribute('src'); } },
};

const fmt = s => Math.floor(s / 60) + ':' + pad(s % 60);
const ICON = {
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 19-7-7 7-7M19 12H5"/></svg>',
  sound: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>',
  mute: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="m22 9-6 6M16 9l6 6"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 4 13 8-13 8z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>',
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5v14M19 5 9 12l10 7z"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 5v14M5 5l10 7-10 7z"/></svg>',
  fs: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  fsx: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>',
};

/* ---------- the session player: the club site's own player (player.js) ---------- */
let P = null;
function startSession(sess) {
  voice.stop();
  P = sess;
  startPlayer(sess.items.map(it => ({ id: it.id, ver: it.v, sec: it.secs })), sess.name, (full, worked) => finish(sess, full, worked),
    { rest: S.set.rest || 10, onRest: n => { S.set.rest = n; saveAll(); }, onTv: () => tvSheet(true), tvHud: platform() !== 'computer' });
}
function finish(sess, full, worked) {
  P = null;
  const done = sess.items.map((it, i) => ({ ...it, worked: worked[i] || 0 })).filter(x => x.worked >= 10);
  if (!done.length) { route(); return; }
  const res = record(sess, done, full);
  doneView(sess, done, full, res);
}

function record(sess, done, full) {
  const p = cur(), st = p.stats, day = dayKey(), secs = done.reduce((a, x) => a + x.worked, 0);
  if (st.lastDay !== day) { st.streak = st.lastDay === dayAdd(day, -1) ? st.streak + 1 : 1; st.lastDay = day; }
  st.best = Math.max(st.best, st.streak); st.sessions += 1; st.secs += secs; st.most = Math.max(st.most || 0, done.length);
  if (full && sess.kind === 'plan') p.weeks[sess.ref] = (p.weeks[sess.ref] || 0) + 1;
  for (const x of done) { const k = x.id + ':' + x.v, m = p.moves[k] || { n: 0, sec: 0, last: '' }; m.n += 1; m.sec += x.worked; m.last = day; p.moves[k] = m; }
  p.recent.unshift({ at: Date.now(), day, kind: sess.kind, ref: sess.ref, name: sess.name, n: done.length, secs, full });
  p.recent = p.recent.slice(0, 60);
  const fresh = BADGES.filter(b => !p.badges[b.id] && b.test(st, p));
  fresh.forEach(b => { p.badges[b.id] = day; });
  p.updatedAt = Date.now(); p.dirty = true; saveAll(); pushPlayer(p);
  return { secs, fresh };
}

function doneView(sess, done, full, res) {
  const p = cur(), wk = sess.kind === 'plan' ? PLAN.find(w => 'w' + w.n === sess.ref) : null;
  const wd = wk ? Math.min(p.weeks[sess.ref] || 0, PLAN_TIMES) : 0;
  chrome(true);
  V(`<div class="done"><div class="dhero"><div class="done-ok">${SVG(BICON.check)}</div>
    <h1>${full ? 'NICE WORK' : 'GOOD EFFORT'}, <span class="nm">${esc(p.name.toUpperCase())}</span>!</h1>
    <p class="sub">${esc(sess.name)}</p></div>
    <div class="stats"><div class="stat"><b>${done.length}</b><span>Moves</span></div><div class="stat"><b>${Math.max(1, mins(res.secs))}</b><span>Minutes</span></div><div class="stat"><b>${streakNow(p)}</b><span>Day streak</span></div></div>
    ${wk && full ? `<div class="card"><b>Week ${wk.n}: ${wd} of ${PLAN_TIMES} done</b><div class="pips" style="justify-content:center;margin:10px 0 0">${Array.from({ length: PLAN_TIMES }, (_, i) => `<i class="${i < wd ? 'on' : ''}"></i>`).join('')}</div>
      <small style="color:var(--mut)">${wd >= PLAN_TIMES ? (wk.n < 4 ? 'Week ' + (wk.n + 1) + ' is unlocked. Move up next time!' : 'You finished the 4-week plan!') : 'Do it ' + (PLAN_TIMES - wd) + ' more time' + (PLAN_TIMES - wd === 1 ? '' : 's') + ', then move up.'}</small></div>` : ''}
    ${res.fresh.length ? `<h2 class="sec-t">NEW BADGE${res.fresh.length > 1 ? 'S' : ''}!</h2><div class="badges">${res.fresh.map(b => badgeTile(b, true)).join('')}</div>` : ''}
    <p class="sub" style="margin-top:14px">${signedIn() ? 'Saved to your account.' : 'Saved on this device.'}</p>
    <div class="row" style="margin-top:10px"><button class="btn" id="dAgain">Do it again</button><button class="btn main" id="dHome">Done</button></div></div>`);
  $('#dHome').onclick = () => { if (sess.back) sess.back(); else { TAB = 'home'; route(); } };
  $('#dAgain').onclick = () => startSession(sess);
}

/* ---------- start up ---------- */
async function boot() {
  const minShow = new Promise(r => setTimeout(r, window.__fast ? 0 : 1600));
  const sync = (async () => {
    if (!signedIn() || !ONLINE || !navigator.onLine) return;
    try { await Promise.race([pullPlayers(), new Promise(r => setTimeout(r, 4000))]); } catch (e) { /* offline: use what's on this device */ }
  })();
  await Promise.all([minShow, sync]);
  $('#app').hidden = false;
  route();
  const q = new URLSearchParams(location.search);
  if (q.has('install')) { q.delete('install'); history.replaceState(null, '', location.pathname + (q.size ? '?' + q : '') + location.hash); if (!isStandalone()) installGuide(); }
  const sp = $('#splash'); sp.classList.add('out'); setTimeout(() => sp.remove(), 500);
}
boot();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

// for tests
window.__ffs = { S, route, installGuide, platform, tvSheet, whoView, record: (...a) => record(...a), get P() { return playerState(); } };
