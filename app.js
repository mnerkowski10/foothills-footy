// Foothills Skills & Drills: at-home futsal skills app. Plain JavaScript, no build step.
// Accounts and progress use Firebase over REST (Auth + Firestore), the same way Make 24 does.
import { firebaseConfig } from './firebase/config.js';
import { MOVES, MOVE, SECTIONS, PLAN, PLAN_TIMES, FAVS, BADGES, LOGO, SKILL_WEEKS, SKILL_WEEKS_START, SKILL_WEEK_GOAL, videoUrl, posterUrl, voiceUrl } from './data.js';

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
function sheetClose() { $('#sheet').hidden = true; $('#sheetBody').innerHTML = ''; }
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
  S.players = out;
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
      sheetClose(); toast('Signed in');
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

function route() {
  if (!signedIn() && !S.local) { setTheme('dark'); return gate(); }   // the opening screens stay black with the court lines
  setTheme(S.theme);
  if (!S.players.length) return firstPlayer();
  if (!cur()) { S.cur = S.players[0].id; saveAll(); }
  chrome(true);
  ({ home, plan: planView, moves: movesView, progress: progressView, settings: settingsView }[TAB] || home)();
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
    <p class="sub" style="font-size:12.5px;margin-top:18px">A parent or guardian should set up the account. You can add each player after that.</p>
  </div>`);
  $('#gMake').onclick = () => accountSheet('create');
  $('#gIn').onclick = () => accountSheet('in');
  $('#gGuest').onclick = e => startGuest(e.target);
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
  ball: '<circle cx="12" cy="12" r="9"/><path d="m12 7.6 4.2 3-1.6 4.9H9.4l-1.6-4.9z"/>',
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
const weekDays = p => { const mon = monday(), t = dayKey(); return Array.from({ length: 7 }, (_, i) => { const d = dayAdd(mon, i); return { d, on: p.recent.some(r => r.day === d), t: d === t }; }); };
const thisWeek = p => { const mon = monday(); return p.recent.filter(r => r.day >= mon).length; };
function trainNow(p) {   // the big button: the next 4-week plan session, or a coach playlist once the plan is done
  const w = planWeek(p);
  if (w) return { week: w.n, sess: { kind: 'plan', ref: 'w' + w.n, name: 'Week ' + w.n + ': ' + w.title, items: w.items } };
  const f = FAVS[0];
  return { week: 0, sess: { kind: 'fav', ref: f.id, name: f.name, items: f.items } };
}

function home() {
  const p = cur(), s = skillOfWeek(), m = MOVE[s.id], v = vOf(s.id, s.v), n = Math.min(sowDone(p, s), SKILL_WEEK_GOAL), wk = thisWeek(p), tr = trainNow(p);
  V(`<section class="hm">${COURT}
    <p class="hm-hi">Hi, ${esc(p.name)}</p>
    <h1 class="h hm-h">READY TO <span class="lime">TRAIN?</span></h1>
    <div class="sow"><button class="sow-open" id="hSow" aria-label="Skill of the week: ${esc(m.name)}. Open the move">
      <span class="sow-im" style="background-image:url('${posterUrl(v.c, 640)}')"><span class="sow-k">Skill of the week</span></span>
      <span class="sow-tx"><b>${esc(m.name.toUpperCase())}</b><small>${n} of ${SKILL_WEEK_GOAL} times this week</small></span></button>
      <button class="rb main sow-go" id="hGo" aria-label="Practice ${esc(m.name)} for 1 minute">${ICON.play}</button></div>
    <div class="wk"><div class="wk-d">${weekDays(p).map((d, i) => `<span class="${d.on ? 'on' : ''}${d.t ? ' t' : ''}"><i></i>${'MTWTFSS'[i]}</span>`).join('')}</div>
      <p><b>${wk}</b> session${wk === 1 ? '' : 's'} this week</p></div>
    <div class="hm-go"><button class="btn main big" id="hTrain">${ICON.play}<span><b>Train now</b>${tr.week ? `<small>Week ${tr.week}</small>` : ''}</span></button>
      <button class="btn big" id="hPick">${SVG('<path d="M12 12H3M16 6H3M12 18H3"/><path d="m16 12 5 3-5 3z"/>')}<span><b>Pick a playlist</b></span></button></div>
  </section>`);
  const sowQ = SKILL_WEEKS.map(([id, v]) => ({ id, v }));
  $('#hSow').onclick = () => moveView(s.id, s.v, () => route(), sowQ, 'Skill of the week');
  $('#hGo').onclick = () => startSession({ kind: 'move', ref: s.id + ':' + s.v, name: m.name, items: [{ id: s.id, v: s.v, secs: 60 }] });
  $('#hTrain').onclick = () => startSession(tr.sess);
  $('#hPick').onclick = () => { TAB = 'moves'; route(); };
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

function planView() {
  const p = cur(), next = planWeek(p);
  V(`<h1 class="h">4-WEEK <span class="lime">PLAN</span></h1><p class="sub">10 minutes. 3 times a week. 4 weeks. Do each week ${PLAN_TIMES} times, then move up.</p>
    ${PLAN.map(w => { const d = Math.min(p.weeks['w' + w.n] || 0, PLAN_TIMES); return `<div class="card">
      <div class="k" style="color:${next && next.n === w.n ? 'var(--acc)' : 'var(--mut)'};font-weight:800;font-size:12px;letter-spacing:.14em">WEEK ${w.n}${next && next.n === w.n ? ' · UP NEXT' : d >= PLAN_TIMES ? ' · DONE' : ''}</div>
      <h2 style="font-size:28px;margin:2px 0 4px">${esc(w.title)}</h2><p class="sub" style="margin-bottom:10px">${esc(w.blurb)}</p>
      <div class="pips">${Array.from({ length: PLAN_TIMES }, (_, i) => `<i class="${i < d ? 'on' : ''}"></i>`).join('')}</div>
      <div class="row"><button class="btn" data-see="${w.n}">See the moves</button><button class="btn ${next && next.n === w.n ? 'main' : ''}" data-go="${w.n}">Start</button></div></div>`; }).join('')}`);
  $('#view').querySelectorAll('[data-see]').forEach(b => b.onclick = () => listView(PLAN[b.dataset.see - 1]));
  $('#view').querySelectorAll('[data-go]').forEach(b => b.onclick = () => { const w = PLAN[b.dataset.go - 1]; startSession({ kind: 'plan', ref: 'w' + w.n, name: 'Week ' + w.n + ': ' + w.title, items: w.items }); });
}

function movesView() {
  const p = cur(), cover = it => posterUrl(vOf(it.id, it.v).c, 320);
  V(`<h1 class="h">MY <span class="lime">PLAYLISTS</span></h1>
    <div class="pl-row">${p.playlists.map(pl => `<button class="pl-card" data-my="${pl.id}"><span class="pl-cv"${pl.items[0] ? ` style="background-image:url('${cover(pl.items[0])}')"` : ''}>${pl.items[0] ? '' : SVG('<path d="M12 12H3M16 6H3M12 18H3"/><path d="m16 12 5 3-5 3z"/>')}</span>
      <b>${esc(pl.name)}</b><small>${pl.items.length} move${pl.items.length === 1 ? '' : 's'} · ${fmt(plSecs(pl))}</small></button>`).join('')}
      ${p.playlists.length < PL_MAX ? `<button class="pl-card pl-new" id="hNew"><span class="pl-cv">${SVG('<path d="M12 5v14M5 12h14"/>')}</span><b>New playlist</b><small>Pick your moves</small></button>` : ''}</div>
    <h2 class="sec-t">COACH PLAYLISTS</h2>
    <div class="list">${FAVS.map(f => `<button class="item" data-fav="${f.id}"><img class="thumb" loading="lazy" alt="" src="${cover(f.items[0])}">
      <span class="tx"><b>${esc(f.name)}</b><small>${lvlTag(f.level)}${f.items.length} moves · ${sessMins(f.items)} min</small></span><span class="go">›</span></button>`).join('')}</div>
    <h2 class="h lib-h">MOVE <span class="lime">LIBRARY</span></h2><p class="sub">Watch Coach, read the steps, then practice. Tap + to add a move to a playlist.</p>
    ${SECTIONS.map(s => `<h2 class="sec-t">${s.name.toUpperCase()}</h2><div class="list">${MOVES.filter(m => m.sec === s.id).map(m => {
      const n = m.v.reduce((a, _, i) => a + ((p.moves[m.id + ':' + i] || {}).n || 0), 0);
      return `<div class="item mv-row"><button class="mv-open" data-mv="${m.id}"><img class="thumb" loading="lazy" alt="" src="${posterUrl(m.v[0].c, 320)}">
        <span class="tx"><b>${esc(m.name)}</b><small>${m.v.map(v => lvlTag(v.l)).join('')}${n ? ' · done ' + n + '×' : ''}</small></span></button>
        <button class="mv-plus" data-add="${m.id}" aria-label="Add ${esc(m.name)} to a playlist">${PLUS}</button></div>`;
    }).join('')}</div>`).join('')}`);
  $('#view').querySelectorAll('[data-fav]').forEach(b => b.onclick = () => listView(FAVS.find(f => f.id === b.dataset.fav)));
  $('#view').querySelectorAll('[data-my]').forEach(b => b.onclick = () => myListView(b.dataset.my));
  const nw = $('#hNew'); if (nw) nw.onclick = newPlaylist;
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
      const on = !vid.paused; $('#mTap').classList.toggle('paused', !on);
      for (const b of [$('#mPlay'), $('#mMPlay')]) { b.innerHTML = on ? ICON.pause : ICON.play; b.setAttribute('aria-label', on ? 'Pause' : 'Play'); }
    };
    const toggle = () => { if (vid.paused) vid.play().catch(() => {}); else vid.pause(); };
    vid.addEventListener('play', sync); vid.addEventListener('pause', sync);
    vid.addEventListener('timeupdate', () => {
      const d = vid.duration || 0, t = vid.currentTime || 0;
      $('#mTime').textContent = fmt(Math.floor(t)) + ' / ' + fmt(Math.round(d));
      const f = $('#mFill'); if (f) f.style.width = (d ? t / d * 100 : 0) + '%';
    });
    vid.addEventListener('loadedmetadata', () => { $('#mTime').textContent = '0:00 / ' + fmt(Math.round(vid.duration || 0)); });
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
  if (!pl) { TAB = 'moves'; return route(); }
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
  $('#plBack').onclick = () => { TAB = 'moves'; route(); };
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
    $('#plDelGo').onclick = () => { const p = cur(); p.playlists = p.playlists.filter(x => x.id !== pl.id); plSave(true); sheetClose(); TAB = 'moves'; route(); toast('Playlist deleted'); };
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

function progressView() {
  const p = cur(), t = dayKey();
  const days = Array.from({ length: 7 }, (_, i) => dayAdd(t, i - 6));
  const per = days.map(d => p.recent.filter(r => r.day === d).reduce((a, r) => a + r.secs, 0));
  const mx = Math.max(60, ...per);
  const top = Object.entries(p.moves).sort((a, b) => b[1].n - a[1].n).slice(0, 8);
  const got = BADGES.filter(b => p.badges[b.id]).length;
  V(`<h1 class="h">${esc(p.name.toUpperCase())}’S <span class="lime">PROGRESS</span></h1>
    <div class="stats"><div class="stat"><b>${streakNow(p)}</b><span>Day streak</span></div><div class="stat"><b>${thisWeek(p)}</b><span>This week</span></div><div class="stat"><b>${mins(p.stats.secs)}</b><span>Minutes</span></div>
      <div class="stat"><b>${p.stats.sessions}</b><span>Sessions</span></div><div class="stat"><b>${p.stats.best}</b><span>Best streak</span></div><div class="stat"><b>${got}/${BADGES.length}</b><span>Badges</span></div></div>
    <div class="card"><b>Last 7 days</b><div class="bars">${days.map((d, i) => `<div><i class="${per[i] ? '' : 'z'}" style="height:${Math.max(4, per[i] / mx * 100)}%"></i><span>${'SMTWTFS'[new Date(d + 'T12:00').getDay()]}</span></div>`).join('')}</div>
      <small style="color:var(--mut)">${weekSessions(p)} session${weekSessions(p) === 1 ? '' : 's'} this week. Aim for 3.</small></div>
    <div class="card"><b>4-week plan</b>${PLAN.map(w => { const d = Math.min(p.weeks['w' + w.n] || 0, PLAN_TIMES); return `<div style="display:flex;align-items:center;gap:10px;margin-top:10px"><span style="width:62px;font-size:13px;color:var(--soft)">Week ${w.n}</span><div class="pips" style="margin:0">${Array.from({ length: PLAN_TIMES }, (_, i) => `<i class="${i < d ? 'on' : ''}"></i>`).join('')}</div></div>`; }).join('')}</div>
    <h2 class="sec-t">BADGES</h2>
    <div class="badges">${BADGES.map(b => badgeTile(b, p.badges[b.id])).join('')}</div>
    <h2 class="sec-t">MOST PRACTICED</h2>
    ${top.length ? `<div class="card" style="padding:6px 14px"><table class="mtable">${top.map(([k, s]) => { const [id, i] = k.split(':'); const m = MOVE[id]; if (!m) return ''; return `<tr><td>${esc(m.name)} ${lvlTag(vOf(id, +i).l)}</td><td>${s.n}× · ${mins(s.sec) || '<1'} min</td></tr>`; }).join('')}</table></div>` : '<p class="empty">Finish a session to see your moves here.</p>'}
    <h2 class="sec-t">RECENT SESSIONS</h2>
    ${p.recent.length ? `<div class="list">${p.recent.slice(0, 10).map(r => `<div class="item"><span class="tx"><b>${esc(r.name)}</b><small>${new Date(r.at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · ${r.n} move${r.n === 1 ? '' : 's'} · ${mins(r.secs) || '<1'} min${r.full ? '' : ' · stopped early'}</small></span></div>`).join('')}</div>` : '<p class="empty">No sessions yet.</p>'}`);
}

let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
function settingsView() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  V(`<h1 class="h">SETTINGS</h1>
    <h2 class="sec-t">LOOK</h2>
    <div class="card"><b>Screen colors</b><small class="hint">Change it any time. It only changes this phone.</small>
      <div class="seg" id="sTheme">${[['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => `<button data-th="${k}" aria-pressed="${S.theme === k}">${l}</button>`).join('')}</div></div>
    <h2 class="sec-t">PLAYERS</h2>
    <div class="list">${S.players.map(p => `<button class="item" data-ed="${p.id}"><span class="dot" style="--c:${p.color}">${esc(p.name[0].toUpperCase())}</span><span class="tx"><b>${esc(p.name)}</b><small>${p.stats.sessions} session${p.stats.sessions === 1 ? '' : 's'} · ${mins(p.stats.secs)} min</small></span><span class="go">${PEN}</span></button>`).join('')}
      <button class="item" id="sAdd"><span class="dot" style="--c:#0a0a0a;color:#a3e635">+</span><span class="tx"><b>Add a player</b></span></button></div>
    <h2 class="sec-t">SESSIONS</h2>
    <div class="card">
      <div class="toggle"><span><b>Coach’s voice</b><small>Coach reads the steps before each move.</small></span><button class="sw" id="sVoice" aria-pressed="${S.set.voice}" aria-label="Coach’s voice"></button></div>
      <div style="padding-top:6px"><b>Rest between moves</b><div class="chips" id="sRest">${[5, 10, 20].map(n => `<button data-r="${n}" aria-pressed="${S.set.rest === n}">${n} seconds</button>`).join('')}</div></div>
    </div>
    <h2 class="sec-t">ACCOUNT</h2>
    <div class="card">${hasAccount()
      ? `<p style="margin-top:0">Signed in as <b>${esc(S.auth.email)}</b></p><p class="sub">Sign in with the same email on another phone or tablet to get everything back.</p><button class="btn" id="sOut">Sign out</button>`
      : `<p style="margin-top:0"><b>You’re using Foothills Skills &amp; Drills as a guest.</b></p><p class="sub">Create an account to keep every player’s progress if you change phones.</p>
         <div class="row"><button class="btn main" id="sMake">Create account</button><button class="btn" id="sIn">Sign in</button></div>
         <button class="lnk" id="sOut" style="margin-top:10px">Start over</button>`}</div>
    ${standalone ? '' : `<h2 class="sec-t">GET THE APP</h2><div class="card">${installEvt ? '<button class="btn main big" id="sInstall">Install Skills &amp; Drills</button>'
      : '<p class="sub" style="margin:0"><b>iPhone or iPad:</b> tap the Share button, then “Add to Home Screen”.<br><b>Android:</b> open the browser menu, then “Install app” or “Add to Home screen”.</p>'}</div>`}
    <p class="sub" style="text-align:center;margin-top:24px">Videos and coaching by Foothills Futsal.</p>`);
  $('#view').querySelectorAll('[data-ed]').forEach(b => b.onclick = () => editPlayerSheet(S.players.find(p => p.id === b.dataset.ed)));
  $('#sAdd').onclick = () => { sheet(`<h2>Add a player</h2>${playerForm()}`); wirePlayerForm(null, () => { sheetClose(); toast('Player added'); route(); }); };
  $('#sTheme').onclick = e => { const b = e.target.closest('[data-th]'); if (!b) return; S.theme = b.dataset.th; lsSet('ffsTheme', S.theme); setTheme(S.theme); settingsView(); };
  $('#sVoice').onclick = e => { S.set.voice = !S.set.voice; saveAll(); e.currentTarget.setAttribute('aria-pressed', S.set.voice); };
  $('#sRest').onclick = e => { const b = e.target.closest('[data-r]'); if (!b) return; S.set.rest = +b.dataset.r; saveAll(); settingsView(); };
  const on = (id, f) => { const b = $(id); if (b) b.onclick = f; };
  on('#sOut', signOutAsk); on('#sMake', () => accountSheet('create')); on('#sIn', () => accountSheet('in'));
  on('#sInstall', async () => { installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; settingsView(); });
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

/* ---------- the session player ---------- */
let P = null;
function startSession(sess) {
  voice.unlock();
  const ctx = sess.kind === 'plan' ? sess.name.split(':')[0] : sess.name;
  P = { ...sess, ctx, i: 0, phase: 'rest', left: 0, end: 0, paused: false, worked: sess.items.map(() => 0), workStart: 0, timer: null, lock: null, drawn: -1, tab: 'steps', speed: 1 };
  const el = document.createElement('div'); el.className = 'play'; el.id = 'play'; document.body.appendChild(el);
  document.body.style.overflow = 'hidden';
  if (navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { if (P) P.lock = l; }).catch(() => {});
  phase('rest');
  P.timer = setInterval(tick, 200);
}
const restSecs = () => S.set.rest || 10;
const SPEED = window.__speed || 1;   // tests run the clock faster
function phase(ph) {
  P.phase = ph; P.paused = false;
  const it = P.items[P.i];
  P.left = (ph === 'rest' ? restSecs() : ph === 'count' ? 3 : it.secs) * 1000 / SPEED;
  P.end = Date.now() + P.left;
  if (ph === 'work') P.workStart = Date.now();
  if (ph === 'rest' && S.set.voice) voice.play(vOf(it.id, it.v).voice); else if (ph !== 'rest') voice.stop();
  if (navigator.vibrate && ph !== 'rest') navigator.vibrate(ph === 'work' ? 120 : 40);
  drawPlay();
}
function tick() {
  if (!P || P.paused) return;
  const left = Math.max(0, P.end - Date.now()), it = P.items[P.i];
  if (P.phase === 'work') P.worked[P.i] = Math.max(P.worked[P.i], Math.round((it.secs * 1000 / SPEED - left) * SPEED / 1000));
  const sec = Math.ceil(left * SPEED / 1000), c = $('#pClock');
  if (P.phase === 'count') { const n = String(Math.max(1, sec)); if (c && c.textContent !== n) { c.textContent = n; c.style.animation = 'none'; void c.offsetWidth; c.style.animation = ''; } const r = $('#pReadyC'); if (r) r.textContent = '0:0' + n; }
  else {
    if (c) c.textContent = fmt(sec);
    if (P.phase === 'rest') { const r = $('#pReadyC'); if (r) r.textContent = fmt(sec); }
    else { const done = Math.min(it.secs, it.secs - sec), t = $('#pTime'), f = $('#pFill');
      if (t) t.textContent = fmt(done) + ' / ' + fmt(it.secs);
      if (f) f.style.width = (P.segs > 1 ? done / it.secs * 100 : (P.i + done / it.secs) / P.items.length * 100) + '%'; }
  }
  if (left <= 0) next();
}
const fmt = s => Math.floor(s / 60) + ':' + pad(s % 60);
function next() {
  if (P.phase === 'rest') return phase('count');
  if (P.phase === 'count') return phase('work');
  if (P.i < P.items.length - 1) { P.i++; return phase('rest'); }
  finish(true);
}
function prev() {
  if (P.phase === 'work' && (Date.now() - P.workStart) * SPEED > 3000) return phase('rest');
  if (P.i > 0) P.i--;
  phase('rest');
}
function togglePause() {
  if (!P) return;
  if (P.paused) { P.paused = false; P.end = Date.now() + P.left; if (S.set.voice) voice.resume(); const v = $('#pVid'); if (v) v.play().catch(() => {}); }
  else { P.paused = true; P.left = Math.max(0, P.end - Date.now()); voice.pause(); const v = $('#pVid'); if (v) v.pause(); }
  const el = $('#play'); if (el) el.classList.toggle('paused', P.paused);
  const b = $('#pPlay'); if (b) { b.innerHTML = ICON[P.paused ? 'play' : 'pause']; b.setAttribute('aria-label', P.paused ? 'Play' : 'Pause'); }
}
function toggleSound() {
  S.set.voice = !S.set.voice; saveAll();
  if (!S.set.voice) voice.stop();
  else if (P && P.phase === 'rest' && !P.paused) { const it = P.items[P.i]; voice.play(vOf(it.id, it.v).voice); }
  const b = $('#pSnd'); if (b) { b.setAttribute('aria-pressed', S.set.voice); b.innerHTML = ICON[S.set.voice ? 'sound' : 'mute']; b.setAttribute('aria-label', S.set.voice ? 'Turn Coach’s voice off' : 'Turn Coach’s voice on'); }
  const vt = $('#pVoice'); if (vt) vt.textContent = S.set.voice ? 'Coach reads the steps out loud' : 'Coach’s voice is off';
}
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
function drawPlay() {
  const el = $('#play');
  if (P.drawn !== P.i) { buildPlay(el); P.drawn = P.i; el.scrollTop = 0; }
  updPlay(el);
}
function buildPlay(el) {
  const it = P.items[P.i], m = MOVE[it.id], v = vOf(it.id, it.v), n = P.items.length;
  const tips = [['Picture it', v.pic], ['Pro tip', v.tip], ['Level up', v.up]].filter(t => t[1]);
  if (!tips.length) P.tab = 'steps';
  P.segs = n > 1 && n <= 12 ? n : 1;
  const cs = P.segs > 1 ? P.i : 0;
  el.innerHTML = `<div class="play-top">
      <button class="ib" id="pBack" aria-label="Back">${ICON.back}</button>
      <span class="play-ctx">${esc(P.ctx)} · ${P.i + 1} of ${n}</span>
      <button class="ib" id="pSnd" aria-pressed="${S.set.voice}" aria-label="${S.set.voice ? 'Turn Coach’s voice off' : 'Turn Coach’s voice on'}">${ICON[S.set.voice ? 'sound' : 'mute']}</button>
      <button class="ib" id="pX" aria-label="Close the session">${ICON.close}</button></div>
    <div class="pg"><div class="pg-mid">
    <div class="mv-vid" id="pTap">
      <video class="vid" id="pVid" src="${videoUrl(v.c)}" poster="${posterUrl(v.c, 640)}" playsinline muted loop autoplay preload="auto"></video>
      <div class="mv-fade"><div class="chips">${lvlTag(v.l)}<span class="tag">${it.secs} sec</span></div></div>
      <div class="p-ready" id="pReady">Get ready · starts in <b id="pReadyC">${fmt(restSecs())}</b></div>
      <span class="mv-paused" aria-hidden="true">${ICON.play}</span></div>
    <div class="mv-ctrl">
      <div class="mv-prog" id="pProg" style="--n:${P.segs}">${Array.from({ length: P.segs }, (_, i) => `<i class="${i < cs ? 'full' : ''}">${i === cs ? `<b id="pFill" style="width:${P.segs > 1 ? 0 : P.i / n * 100}%"></b>` : ''}</i>`).join('')}</div>
      <div class="mv-btns">
        <button class="rb" id="pPrev" aria-label="Previous move">${ICON.prev}</button>
        <button class="rb main" id="pPlay" aria-label="Pause">${ICON.pause}</button>
        <button class="rb" id="pSkip" aria-label="Skip ahead">${ICON.next}</button>
        <span class="mv-time" id="pTime">Get ready</span>
        <button class="spd" id="pSpd" aria-label="Video speed" aria-pressed="${P.speed !== 1}">${P.speed === 1 ? '1×' : '0.5×'}</button>
        <button class="ib sm" id="pFs" data-fs aria-label="Full screen">${ICON.fs}</button></div></div></div>
    <div class="play-body pg-ctl">
      <div class="p-name"><h1 class="h">${esc(m.name.toUpperCase())}</h1>
        <div class="p-clock"><small id="pLbl">Starts in</small><div class="clock" id="pClock">${fmt(restSecs())}</div></div></div>
      <p class="mv-done">${lvlTag(v.l)}<span class="tag">${it.secs} sec</span><span id="pVoice">${S.set.voice ? 'Coach reads the steps out loud' : 'Coach’s voice is off'}</span></p>
      <div id="pSlot"></div></div>
    <div class="play-body pg-pts">
      <div class="mv-tabs" role="tablist"><button role="tab" data-t="steps" aria-selected="${P.tab === 'steps'}">Steps</button>${tips.length ? `<button role="tab" data-t="tips" aria-selected="${P.tab === 'tips'}">Coach tips</button>` : ''}</div>
      <div id="pSteps" ${P.tab === 'steps' ? '' : 'hidden'}><p class="mv-d">${esc(v.d || '')}</p><ol class="steps">${(v.s || []).map(x => `<li>${esc(x)}</li>`).join('')}</ol></div>
      <div id="pTips" ${P.tab === 'tips' ? '' : 'hidden'}>${tips.map(t => `<div class="tip"><b>${t[0]}</b>${esc(t[1])}</div>`).join('')}</div></div>
      ${n > 1 ? `<div class="play-body pg-lst"><h2 class="sec-t">UP NEXT</h2><div class="list">${P.items.map((q, i) => { const qm = MOVE[q.id], qv = vOf(q.id, q.v); return `
        <button class="item${i === P.i ? ' now' : ''}" data-pq="${i}"><img class="thumb" loading="lazy" alt="" src="${posterUrl(qv.c, 320)}">
        <span class="tx"><b>${i + 1}. ${esc(qm.name)}</b><small>${lvlTag(qv.l)}${q.secs} sec${i === P.i ? ' · <span class="lime">Now</span>' : i < P.i ? ' · done' : ''}</small></span><span class="go">›</span></button>`; }).join('')}</div></div>` : ''}
    </div>`;
  const vid = $('#pVid'); vid.playbackRate = P.speed;
  const exitTap = () => { if (fsOn(el)) fsExit(el); else quitAsk(); };   // in full screen, X goes back to the normal player and keeps playing
  $('#pX').onclick = exitTap; $('#pBack').onclick = exitTap; $('#pSnd').onclick = toggleSound;
  $('#pPrev').onclick = prev; $('#pSkip').onclick = next; $('#pPlay').onclick = togglePause;
  $('#pTap').onclick = e => { if (!e.target.closest('button')) togglePause(); };
  $('#pSpd').onclick = () => { P.speed = P.speed === 1 ? .5 : 1; vid.playbackRate = P.speed; const b = $('#pSpd'); b.textContent = P.speed === 1 ? '1×' : '0.5×'; b.setAttribute('aria-pressed', P.speed !== 1); };
  $('#pFs').onclick = () => fsToggle(el); fsSync(el);
  el.querySelector('.mv-tabs').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; P.tab = b.dataset.t;
    el.querySelectorAll('.mv-tabs [data-t]').forEach(x => x.setAttribute('aria-selected', x === b)); $('#pSteps').hidden = P.tab !== 'steps'; $('#pTips').hidden = P.tab !== 'tips'; };
  el.querySelectorAll('[data-pq]').forEach(b => b.onclick = () => { const i = +b.dataset.pq; if (i === P.i) return; P.i = i; phase('rest'); });
}
function updPlay(el) {
  const it = P.items[P.i], ph = P.phase, c = $('#pClock'), vid = $('#pVid');
  el.classList.remove('paused');
  const pb = $('#pPlay'); pb.innerHTML = ICON.pause; pb.setAttribute('aria-label', 'Pause');
  $('#pPrev').disabled = P.i === 0 && ph === 'rest';
  $('#pLbl').textContent = ph === 'work' ? 'Time left' : 'Starts in';
  c.classList.toggle('c321', ph === 'count');
  c.textContent = ph === 'count' ? '3' : fmt(ph === 'rest' ? restSecs() : it.secs);
  $('#pReady').hidden = ph === 'work';
  $('#pReadyC').textContent = ph === 'count' ? '0:03' : fmt(restSecs());
  $('#pTime').textContent = ph === 'work' ? '0:00 / ' + fmt(it.secs) : 'Get ready';
  $('#pSlot').innerHTML = ph === 'rest' ? '<button class="btn main big" id="pStart">Start now</button>' : '';
  const st = $('#pStart'); if (st) st.onclick = next;
  if (ph === 'work') { try { vid.currentTime = 0; } catch (e) { /* not loaded yet */ } }
  if (vid.paused) vid.play().catch(() => {});
}
function quitAsk() {
  const was = P.paused; if (!was) togglePause();
  sheet(`<h2>Stop this session?</h2><p class="sub">${P.worked.some(s => s >= 10) ? 'The moves you finished will still count.' : 'Nothing has been saved yet.'}</p>
    <div class="row"><button class="btn main" id="qKeep">Keep going</button><button class="btn red" id="qStop">Stop</button></div>`);
  $('#qKeep').onclick = () => { sheetClose(); if (!was) togglePause(); };
  $('#qStop').onclick = () => { sheetClose(); finish(false); };
}
function closePlay() {
  clearInterval(P.timer); voice.stop(); if (P.lock) P.lock.release().catch(() => {});
  const el = $('#play'); if (el) { fsExit(el); el.remove(); } document.body.style.overflow = '';
}
function finish(full) {
  const sess = P; closePlay(); P = null;
  const done = sess.items.map((it, i) => ({ ...it, worked: sess.worked[i] })).filter(x => x.worked >= 10);
  if (!done.length) { route(); return; }
  const res = record(sess, done, full);
  doneView(sess, done, full, res);
}

function record(sess, done, full) {
  const p = cur(), st = p.stats, day = dayKey(), secs = done.reduce((a, x) => a + x.worked, 0);
  if (st.lastDay !== day) { st.streak = st.lastDay === dayAdd(day, -1) ? st.streak + 1 : 1; st.lastDay = day; }
  st.best = Math.max(st.best, st.streak); st.sessions += 1; st.secs += secs;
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
  V(`<div class="done"><div class="done-ok">${SVG(BICON.check)}</div>
    <h1>${full ? 'NICE WORK' : 'GOOD EFFORT'}, ${esc(p.name.toUpperCase())}!</h1>
    <p class="sub">${esc(sess.name)}</p>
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
  const sp = $('#splash'); sp.classList.add('out'); setTimeout(() => sp.remove(), 500);
}
boot();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

// for tests
window.__ffs = { S, route, record: (...a) => record(...a), get P() { return P; } };
