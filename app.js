// Foothills Skills & Drills: at-home futsal skills app. Plain JavaScript, no build step.
// Accounts and progress use Firebase over REST (Auth + Firestore), the same way Make 24 does.
import { firebaseConfig } from './firebase/config.js';
import { MOVES, MOVE, SECTIONS, PLAN, PLAN_TIMES, FAVS, BADGES, LOGO, videoUrl, posterUrl, voiceUrl } from './data.js';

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
const saveAll = () => { lsSet('ffsAuth', S.auth); lsSet('ffsLocal', S.local); lsSet('ffsPlayers', S.players); lsSet('ffsCur', S.cur); lsSet('ffsSet', S.set); };
const cur = () => S.players.find(p => p.id === S.cur) || null;
const signedIn = () => !!(S.auth && S.auth.uid);
const hasAccount = () => !!(S.auth && S.auth.email);

function newPlayer(name, color) {
  const now = Date.now();
  return { id: rid(10), name, color, created: now, updatedAt: now, dirty: true,
    stats: { sessions: 0, secs: 0, streak: 0, best: 0, lastDay: '' }, weeks: {}, moves: {}, badges: {}, recent: [] };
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

const FIELDS = ['name', 'color', 'stats', 'weeks', 'moves', 'badges', 'recent', 'created', 'updatedAt'];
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
  setTimeout(() => $('#acE').focus(), 50);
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
      saveAll(); sheetClose(); toast('Account created ✓');
      await pushDirty();
    } else {
      const prev = S.auth && S.auth.uid;
      FB.keep(await FB.idt('signInWithPassword', { email, password: pw, returnSecureToken: true }), email);
      const keepLocal = S.players.slice();
      if (prev !== S.auth.uid) { S.players = []; S.cur = null; }
      await pullPlayers();
      if (!S.players.length && keepLocal.length) { keepLocal.forEach(p => { p.dirty = true; }); S.players = keepLocal; S.cur = keepLocal[0].id; saveAll(); await pushDirty(); }
      sheetClose(); toast('Signed in ✓');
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
      ${p.id === S.cur ? '<span class="go">✓</span>' : ''}</button>`).join('')}
    <button class="item" id="whoAdd"><span class="dot" style="--c:#262626;color:#a3e635">+</span><span class="tx"><b>Add a player</b></span></button></div>`);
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
const V = html => { $('#view').innerHTML = html; window.scrollTo(0, 0); };

function route() {
  if (!signedIn() && !S.local) return gate();
  if (!S.players.length) return firstPlayer();
  if (!cur()) { S.cur = S.players[0].id; saveAll(); }
  chrome(true);
  ({ home, plan: planView, moves: movesView, progress: progressView, settings: settingsView }[TAB] || home)();
}

function gate() {
  chrome(false);
  V(`<div class="gate">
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

function home() {
  const p = cur(), w = planWeek(p);
  const hero = w ? `<div class="hero"><div class="k">4-week plan · Week ${w.n}</div><h2>${esc(w.title)}</h2><p>${esc(w.blurb)}</p>
      <div class="pips" aria-label="${p.weeks['w' + w.n] || 0} of ${PLAN_TIMES} sessions done">${Array.from({ length: PLAN_TIMES }, (_, i) => `<i class="${i < (p.weeks['w' + w.n] || 0) ? 'on' : ''}"></i>`).join('')}</div>
      <button class="btn main big" id="hStart">Start session ${(p.weeks['w' + w.n] || 0) + 1} of ${PLAN_TIMES} · ${sessMins(w.items)} min</button></div>`
    : `<div class="hero"><div class="k">4-week plan</div><h2>You finished the plan! 🏆</h2><p>Keep it going with a coach playlist, or do Week 4 again.</p>
      <button class="btn main big" id="hAgain">Do Week 4 again</button></div>`;
  V(`<h1 class="h">HI, <span class="lime">${esc(p.name.toUpperCase())}</span>!</h1>
    <p class="sub">${p.stats.sessions ? 'Ready for today’s session?' : '10 minutes. 3 times a week. 4 weeks. Let’s go!'}</p>
    <div class="stats"><div class="stat"><b>${streakNow(p)}</b><span>Day streak</span></div>
      <div class="stat"><b>${weekSessions(p)}</b><span>This week</span></div><div class="stat"><b>${mins(p.stats.secs)}</b><span>Minutes</span></div></div>
    ${hero}
    <h2 class="sec-t">COACH PLAYLISTS</h2>
    <div class="list">${FAVS.map(f => `<button class="item" data-fav="${f.id}"><img class="thumb" loading="lazy" alt="" src="${posterUrl(vOf(f.items[0].id, f.items[0].v).c, 320)}">
      <span class="tx"><b>${esc(f.name)}</b><small>${lvlTag(f.level)}${f.items.length} moves · ${sessMins(f.items)} min</small></span><span class="go">›</span></button>`).join('')}</div>
    <h2 class="sec-t">ONE MOVE AT A TIME</h2>
    <button class="item" id="hMoves"><span class="dot" style="--c:#262626;width:64px;height:64px;font-size:28px">🎬</span>
      <span class="tx"><b>Move library</b><small>${MOVES.length} moves with Coach’s videos and steps</small></span><span class="go">›</span></button>`);
  const s = $('#hStart'); if (s) s.onclick = () => startSession({ kind: 'plan', ref: 'w' + w.n, name: 'Week ' + w.n + ': ' + w.title, items: w.items });
  const a = $('#hAgain'); if (a) a.onclick = () => { const w4 = PLAN[3]; startSession({ kind: 'plan', ref: 'w4', name: 'Week 4: ' + w4.title, items: w4.items }); };
  $('#hMoves').onclick = () => { TAB = 'moves'; route(); };
  $('#view').querySelectorAll('[data-fav]').forEach(b => b.onclick = () => listView(FAVS.find(f => f.id === b.dataset.fav)));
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
  $('#view').querySelectorAll('[data-mv]').forEach(b => b.onclick = () => moveView(b.dataset.mv, +b.dataset.v, () => listView(f)));
}

function planView() {
  const p = cur(), next = planWeek(p);
  V(`<h1 class="h">4-WEEK <span class="lime">PLAN</span></h1><p class="sub">10 minutes. 3 times a week. 4 weeks. Do each week ${PLAN_TIMES} times, then move up.</p>
    ${PLAN.map(w => { const d = Math.min(p.weeks['w' + w.n] || 0, PLAN_TIMES); return `<div class="card">
      <div class="k" style="color:${next && next.n === w.n ? '#a3e635' : '#a3a3a3'};font-weight:800;font-size:12px;letter-spacing:.14em">WEEK ${w.n}${next && next.n === w.n ? ' · UP NEXT' : d >= PLAN_TIMES ? ' · DONE ✓' : ''}</div>
      <h2 style="font-size:28px;margin:2px 0 4px">${esc(w.title)}</h2><p class="sub" style="margin-bottom:10px">${esc(w.blurb)}</p>
      <div class="pips">${Array.from({ length: PLAN_TIMES }, (_, i) => `<i class="${i < d ? 'on' : ''}"></i>`).join('')}</div>
      <div class="row"><button class="btn" data-see="${w.n}">See the moves</button><button class="btn ${next && next.n === w.n ? 'main' : ''}" data-go="${w.n}">Start</button></div></div>`; }).join('')}`);
  $('#view').querySelectorAll('[data-see]').forEach(b => b.onclick = () => listView(PLAN[b.dataset.see - 1]));
  $('#view').querySelectorAll('[data-go]').forEach(b => b.onclick = () => { const w = PLAN[b.dataset.go - 1]; startSession({ kind: 'plan', ref: 'w' + w.n, name: 'Week ' + w.n + ': ' + w.title, items: w.items }); });
}

function movesView() {
  const p = cur();
  V(`<h1 class="h">MOVE <span class="lime">LIBRARY</span></h1><p class="sub">Watch Coach, read the steps, then practice. Tap a move to start.</p>
    ${SECTIONS.map(s => `<h2 class="sec-t">${s.name.toUpperCase()}</h2><div class="list">${MOVES.filter(m => m.sec === s.id).map(m => {
      const n = m.v.reduce((a, _, i) => a + ((p.moves[m.id + ':' + i] || {}).n || 0), 0);
      return `<button class="item" data-mv="${m.id}"><img class="thumb" loading="lazy" alt="" src="${posterUrl(m.v[0].c, 320)}">
        <span class="tx"><b>${esc(m.name)}</b><small>${m.v.map(v => lvlTag(v.l)).join('')}${n ? ' · done ' + n + '×' : ''}</small></span><span class="go">›</span></button>`;
    }).join('')}</div>`).join('')}`);
  $('#view').querySelectorAll('[data-mv]').forEach(b => b.onclick = () => moveView(b.dataset.mv, 0, () => route()));
}

function moveView(id, vi, back) {
  const m = MOVE[id], p = cur();
  let view = 'coach';
  const draw = () => {
    const v = m.v[vi];
    const angles = [['coach', 'Coach']];
    if (m.fp && v.l === 'Easy') angles.push(['me', 'My view']);
    if (v.me) angles.push(['me', 'My view']);
    if (v.side) angles.push(['side', 'Side']);
    if (!angles.some(a => a[0] === view)) view = 'coach';
    const clip = view === 'me' ? (v.me || m.fp) : view === 'side' ? v.side : v.c;
    const st = p.moves[id + ':' + vi];
    V(`<button class="back" id="mBack">‹ Back</button>
      <h1 class="h">${esc(m.name.toUpperCase())}</h1>
      ${m.v.length > 1 ? `<div class="chips" id="mLv">${m.v.map((x, i) => `<button data-i="${i}" aria-pressed="${i === vi}">${esc(x.l)}</button>`).join('')}</div>` : `<div class="chips">${lvlTag(v.l)}</div>`}
      <video class="vid" id="mVid" src="${videoUrl(clip)}" poster="${posterUrl(clip === v.c ? v.c : m.v[vi].c, 640)}" playsinline muted loop autoplay controls preload="metadata"></video>
      ${angles.length > 1 ? `<div class="chips" id="mAng">${angles.map(([k, l]) => `<button data-a="${k}" aria-pressed="${k === view}">${l}</button>`).join('')}</div>` : ''}
      <p style="font-size:16px;line-height:1.45;margin:12px 0 4px"><b>${esc(v.d)}</b></p>
      <ol class="steps">${(v.s || []).map(s => `<li>${esc(s)}</li>`).join('')}</ol>
      ${v.pic ? `<div class="tip"><b>Picture it</b>${esc(v.pic)}</div>` : ''}
      ${v.tip ? `<div class="tip"><b>Pro tip</b>${esc(v.tip)}</div>` : ''}
      ${v.up ? `<div class="tip"><b>Level up</b>${esc(v.up)}</div>` : ''}
      <div class="row" style="margin-top:14px"><button class="btn" id="mHear">🔊 Hear Coach</button><button class="btn main" id="mGo">Practice · 1 min</button></div>
      <p class="sub" style="text-align:center;margin-top:12px">${st ? `${esc(p.name)} has done this ${st.n}× (${mins(st.sec) || '<1'} min)` : `${esc(p.name)} hasn’t practiced this one yet`}</p>`);
    $('#mBack').onclick = () => { voice.stop(); back(); };
    const lv = $('#mLv'); if (lv) lv.onclick = e => { const b = e.target.closest('[data-i]'); if (b) { vi = +b.dataset.i; voice.stop(); draw(); } };
    const an = $('#mAng'); if (an) an.onclick = e => { const b = e.target.closest('[data-a]'); if (b) { view = b.dataset.a; draw(); } };
    $('#mHear').onclick = () => voice.play(v.voice);
    $('#mGo').onclick = () => { voice.stop(); startSession({ kind: 'move', ref: id + ':' + vi, name: m.name, items: [{ id, v: vi, secs: 60 }], back: () => moveView(id, vi, back) }); };
  };
  draw();
}

function progressView() {
  const p = cur(), t = dayKey();
  const days = Array.from({ length: 7 }, (_, i) => dayAdd(t, i - 6));
  const per = days.map(d => p.recent.filter(r => r.day === d).reduce((a, r) => a + r.secs, 0));
  const mx = Math.max(60, ...per);
  const top = Object.entries(p.moves).sort((a, b) => b[1].n - a[1].n).slice(0, 8);
  V(`<h1 class="h">${esc(p.name.toUpperCase())}’S <span class="lime">PROGRESS</span></h1>
    <div class="stats"><div class="stat"><b>${p.stats.sessions}</b><span>Sessions</span></div><div class="stat"><b>${mins(p.stats.secs)}</b><span>Minutes</span></div><div class="stat"><b>${p.stats.best}</b><span>Best streak</span></div></div>
    <div class="card"><b>Last 7 days</b><div class="bars">${days.map((d, i) => `<div><i class="${per[i] ? '' : 'z'}" style="height:${Math.max(4, per[i] / mx * 100)}%"></i><span>${'SMTWTFS'[new Date(d + 'T12:00').getDay()]}</span></div>`).join('')}</div>
      <small style="color:#a3a3a3">${weekSessions(p)} session${weekSessions(p) === 1 ? '' : 's'} this week. Aim for 3.</small></div>
    <div class="card"><b>4-week plan</b>${PLAN.map(w => { const d = Math.min(p.weeks['w' + w.n] || 0, PLAN_TIMES); return `<div style="display:flex;align-items:center;gap:10px;margin-top:10px"><span style="width:62px;font-size:13px;color:#d4d4d4">Week ${w.n}</span><div class="pips" style="margin:0">${Array.from({ length: PLAN_TIMES }, (_, i) => `<i class="${i < d ? 'on' : ''}"></i>`).join('')}</div></div>`; }).join('')}</div>
    <h2 class="sec-t">BADGES</h2>
    <div class="badges">${BADGES.map(b => `<div class="badge ${p.badges[b.id] ? 'got' : ''}"><span class="e">${b.icon}</span>${esc(b.name)}</div>`).join('')}</div>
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
    <h2 class="sec-t">PLAYERS</h2>
    <div class="list">${S.players.map(p => `<button class="item" data-ed="${p.id}"><span class="dot" style="--c:${p.color}">${esc(p.name[0].toUpperCase())}</span><span class="tx"><b>${esc(p.name)}</b><small>${p.stats.sessions} sessions · ${mins(p.stats.secs)} min</small></span><span class="go">✎</span></button>`).join('')}
      <button class="item" id="sAdd"><span class="dot" style="--c:#262626;color:#a3e635">+</span><span class="tx"><b>Add a player</b></span></button></div>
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
  P = { ...sess, i: 0, phase: 'rest', left: 0, end: 0, paused: false, worked: sess.items.map(() => 0), workStart: 0, timer: null, lock: null };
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
  const left = Math.max(0, P.end - Date.now());
  if (P.phase === 'work') P.worked[P.i] = Math.max(P.worked[P.i], Math.round((P.items[P.i].secs * 1000 / SPEED - left) * SPEED / 1000));
  const sec = Math.ceil(left * SPEED / 1000), c = $('#pClock');
  if (P.phase === 'count') { if (c && c.textContent !== String(Math.max(1, sec))) { c.textContent = Math.max(1, sec); c.style.animation = 'none'; void c.offsetWidth; c.style.animation = ''; } }
  else if (c) c.textContent = fmt(sec);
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
}
function toggleSound() {
  S.set.voice = !S.set.voice; saveAll();
  if (!S.set.voice) voice.stop();
  else if (P && P.phase === 'rest' && !P.paused) { const it = P.items[P.i]; voice.play(vOf(it.id, it.v).voice); }
  const b = $('#pSnd'); if (b) { b.setAttribute('aria-pressed', S.set.voice); b.innerHTML = ICON[S.set.voice ? 'sound' : 'mute']; b.setAttribute('aria-label', S.set.voice ? 'Turn Coach’s voice off' : 'Turn Coach’s voice on'); }
}
const ICON = {
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 19-7-7 7-7M19 12H5"/></svg>',
  sound: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>',
  mute: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="m22 9-6 6M16 9l6 6"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 4 13 8-13 8z"/></svg>',
};
function drawPlay() {
  const it = P.items[P.i], m = MOVE[it.id], v = vOf(it.id, it.v), el = $('#play');
  el.classList.remove('paused');
  const top = `<div class="play-top">
    <button class="ib" id="pBack" aria-label="Back">${ICON.back}</button>
    <div class="prog"><i style="width:${(P.i + (P.phase === 'work' ? .5 : 0)) / P.items.length * 100}%"></i></div><span class="play-n">${P.i + 1}/${P.items.length}</span>
    <button class="ib" id="pSnd" aria-pressed="${S.set.voice}" aria-label="${S.set.voice ? 'Turn Coach’s voice off' : 'Turn Coach’s voice on'}">${ICON[S.set.voice ? 'sound' : 'mute']}</button>
    <button class="ib" id="pX" aria-label="Close the session">${ICON.close}</button></div>`;
  if (P.phase === 'count') {
    el.innerHTML = top + `<div class="play-mid" id="pTap"><div class="play-name">${esc(m.name)}</div><div class="big321" id="pClock">3</div><p class="upnext">Get ready!</p></div>`;
  } else if (P.phase === 'rest') {
    el.innerHTML = top + `<div class="play-mid">
      <p class="upnext">${P.i === 0 ? 'First up' : 'Up next'}</p><div class="play-name">${esc(m.name)}</div><div class="play-lvl">${lvlTag(v.l)}<span class="tag">${it.secs} sec</span></div>
      <div class="clock rest" id="pClock">${fmt(restSecs())}</div>
      <div class="rest-steps"><ol class="steps">${(v.s || []).map(s => `<li>${esc(s)}</li>`).join('')}</ol></div>
      <button class="btn main big" id="pStart">Start now</button>
    </div>`;
  } else {
    el.innerHTML = top + `<div class="play-work">
      <div class="play-vid" id="pTap"><video class="vid" id="pVid" src="${videoUrl(v.c)}" poster="${posterUrl(v.c, 640)}" playsinline muted loop autoplay preload="auto"></video>
        <span class="play-paused" aria-hidden="true">${ICON.play}</span></div>
      <div class="play-info"><div class="play-name">${esc(m.name)}</div><div class="clock" id="pClock">${fmt(it.secs)}</div></div></div>`;
  }
  $('#pX').onclick = quitAsk; $('#pBack').onclick = prev; $('#pSnd').onclick = toggleSound;
  const st = $('#pStart'); if (st) st.onclick = next;
  const tap = $('#pTap'); if (tap) tap.onclick = togglePause;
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
  const el = $('#play'); if (el) el.remove(); document.body.style.overflow = '';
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
  V(`<div class="done"><div class="trophy">${full ? '🏆' : '👏'}</div>
    <h1>${full ? 'NICE WORK' : 'GOOD EFFORT'}, ${esc(p.name.toUpperCase())}!</h1>
    <p class="sub">${esc(sess.name)}</p>
    <div class="stats"><div class="stat"><b>${done.length}</b><span>Moves</span></div><div class="stat"><b>${Math.max(1, mins(res.secs))}</b><span>Minutes</span></div><div class="stat"><b>${streakNow(p)}</b><span>Day streak</span></div></div>
    ${wk && full ? `<div class="card"><b>Week ${wk.n}: ${wd} of ${PLAN_TIMES} done</b><div class="pips" style="justify-content:center;margin:10px 0 0">${Array.from({ length: PLAN_TIMES }, (_, i) => `<i class="${i < wd ? 'on' : ''}"></i>`).join('')}</div>
      <small style="color:#a3a3a3">${wd >= PLAN_TIMES ? (wk.n < 4 ? 'Week ' + (wk.n + 1) + ' is unlocked. Move up next time!' : 'You finished the 4-week plan!') : 'Do it ' + (PLAN_TIMES - wd) + ' more time' + (PLAN_TIMES - wd === 1 ? '' : 's') + ', then move up.'}</small></div>` : ''}
    ${res.fresh.length ? `<h2 class="sec-t">NEW BADGE${res.fresh.length > 1 ? 'S' : ''}!</h2><div class="badges">${res.fresh.map(b => `<div class="badge got"><span class="e">${b.icon}</span>${esc(b.name)}</div>`).join('')}</div>` : ''}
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
