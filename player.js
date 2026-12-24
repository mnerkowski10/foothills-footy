// The session player Mark picked from the prototype (preview/player.html): the whole 3:4 video, a big seconds timer,
// the coach's steps in time with the voice, 3-2-1 and go, rest with the next move, and settings before and during a session.
import { MOVE, videoUrl, posterUrl, voiceUrl } from './data.js';

const SPEED = window.__speed || 1;   // tests run the clock faster
const LEVELS = { Easy: 1, Medium: 2, Hard: 3 };
const lsGet = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const verOf = (m, ver) => m.v[Math.min(ver || 0, m.v.length - 1)];
const meClip = (m, v) => v.me || (m.fp && v.l === 'Easy' ? m.fp : '');   // the site's rule for My view

const I_SET = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4"/></svg>';
const I_X = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const I_TV = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6"/><path d="M3 13a7 7 0 0 1 7 7M3 17a3 3 0 0 1 3 3"/><circle cx="3.6" cy="20" r=".7" fill="#fff"/></svg>';
const I_BACK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>';
const I_PREV = '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M18 6 9 12l9 6z" fill="#fff"/><path d="M6 6v12" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>';
const I_NEXT = '<svg width="22" height="22" viewBox="0 0 24 24"><path d="m6 6 9 6-9 6z" fill="#fff"/><path d="M18 6v12" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>';
const I_PAUSE = '<svg width="28" height="28" viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1" fill="#0a0a0a"/><rect x="14" y="5" width="4" height="14" rx="1" fill="#0a0a0a"/></svg>';
const I_PLAY = '<svg width="30" height="30" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="#0a0a0a"/></svg>';
const I_CHECK = '<svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="#0a0a0a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';

/* settings: coach, sound and speed are kept on this phone; rest time is the app's own setting */
const OPT = Object.assign({ coach: true, sound: true, slow: false }, lsGet('ffsl-opt') || {}, { rest: 10 });
const ROWS = [
  ['coach', 'Coach instructions', [[true, 'On'], [false, 'Off']]],
  ['rest', 'Rest time', [[5, '5 sec'], [10, '10 sec'], [20, '20 sec']]],
  ['sound', 'Sound', [[true, 'On'], [false, 'Off']]],
  ['slow', 'Video speed', [[false, 'Normal'], [true, 'Slow']]],
];

let root = null, items = [], N = 0, onEnd = null, onRestPick = null, onTv = null, tvHud = false, title = '';
const S = { on: false, i: 0, phase: 'start', left: 0, total: 0, run: false, k: -1, view: 'coach', paused: false, worked: [] };
let vA = null, vB = null, aud = null, ac = null, raf = 0, last = 0, cdT = [], hideT = 0, doneT = 0;
let sheetPaused = false, pendingSwitch = false, wl = null;
const $ = id => root.querySelector('#' + id);
const show = (id, on) => $(id).classList.toggle('on', !!on);
const isSound = () => OPT.sound;

/* the app starts a session here: list = [{ id, ver, sec }]; end(full, workedSecs[]) runs when it finishes or is ended */
export function startPlayer(list, name, end, opts) {
  if (!list || !list.length) return;
  opts = opts || {};
  Object.assign(OPT, lsGet('ffsl-opt') || {});   // Settings may have changed them since the page loaded
  onRestPick = opts.onRest || null; onTv = opts.onTv || null; tvHud = !!(onTv && opts.tvHud);
  if ([5, 10, 20].indexOf(opts.rest) !== -1) OPT.rest = opts.rest;
  onEnd = end; title = name || 'Session';
  items = list.map(x => {
    const m = MOVE[x.id], v = verOf(m, x.ver);
    return { id: x.id, sec: x.sec || 45, name: m.name, lvl: v.l, clip: v.c, me: meClip(m, v), steps: v.s || [], voice: v.voice ? voiceUrl(v.voice) : '' };
  });
  N = items.length;
  Object.assign(S, { on: true, i: 0, phase: 'start', left: 0, total: 0, run: false, k: -1, view: 'coach', paused: false, worked: items.map(() => 0) });
  pendingSwitch = false; sheetPaused = false;
  build();
  document.documentElement.classList.add('ffsl-on');
  document.addEventListener('keydown', onKey);
  last = 0; raf = requestAnimationFrame(loop);
}
export const playerState = () => S.on
  ? { i: S.i, phase: S.phase, run: S.run && !S.paused, voice: OPT.coach, worked: S.worked.slice(), startGo, view: S.view }
  : null;

function stopPlayer(full) {
  if (!S.on) return;
  S.on = false; S.run = false; cancelAnimationFrame(raf); cdT.forEach(clearTimeout); cdT = []; clearTimeout(hideT); clearTimeout(doneT);
  if (aud) { aud.onended = null; aud.pause(); }
  [vA, vB].forEach(v => { if (v) { v.pause(); v.removeAttribute('src'); v.load(); } });
  wake(false);
  document.removeEventListener('keydown', onKey);
  document.documentElement.classList.remove('ffsl-on');
  if (root) { root.remove(); root = null; }
  const cb = onEnd; onEnd = null; if (cb) cb(!!full, S.worked.map(x => Math.round(x)));
}

/* ---------- the screen ---------- */
function build() {
  if (root) root.remove();
  root = document.createElement('div'); root.id = 'ffslx';
  root.innerHTML = `<div id="play" class="starting">
  <div class="blur" id="pBlur"></div>
  <div class="col"><video id="pV1" muted playsinline loop preload="auto"></video><video id="pV2" class="next" muted playsinline loop preload="auto"></video>
    <div class="shadeT"></div><div class="shadeB"></div></div>
  <div class="hud"><div class="hrow"><span class="mv" id="pMv"></span><span class="sp"></span>
    ${tvHud ? `<button class="cb" id="pTvH" aria-label="Watch on TV" title="Watch on TV">${I_TV}</button>` : ''}<button class="cb" id="pSet" aria-label="Settings">${I_SET}</button><button class="cb" id="pX" aria-label="Pause">${I_X}</button></div>
    <div class="xseg" id="pSeg">${items.map(() => '<i></i>').join('')}</div></div>
  <div class="xw"><button class="cb" id="pSet2" aria-label="Settings">${I_SET}</button><button class="cb" id="pX2" aria-label="Pause">${I_X}</button></div>
  <div class="cap" id="pCap"><span class="lab" id="pCapN"></span><p id="pCapT"></p><div class="dots" id="pDots"></div>
    <div class="watch"><span class="lab">Watch the coach</span><button class="pill g sm2" id="pSkip">Start now</button></div></div>
  <div class="timer" id="pTimer"><span class="bb tnum" id="pTnum"></span></div>
  <div class="strip" id="pStrip"><span class="lvl" id="pLvl"></span><div class="bb nm" id="pNm"></div><div class="nxt" id="pNxt"></div></div>
  <div class="xrest" id="pRest"><div class="lab" id="pRLab"></div><span class="bb rn" id="pRn"></span>
    <div class="rmv"><span class="lvl" id="pRLvl"></span><div class="bb rnm" id="pRNm"></div></div>
    <div class="rbtn"><button class="pill l" id="pRestGo">Start now</button><button class="pill g" id="pRestAdd">Add 10 sec</button></div></div>
  <div class="flash" id="pFlash"></div><div class="count" id="pCount"></div><div class="xdone" id="pDone"></div>
  <div class="pause pq" id="pPause"><span class="bb">Paused</span><button class="pill l" id="qKeep">Resume</button><button class="pill g" id="qStop">End session</button></div>
  <div class="ctl" id="pCtl"><div class="crow"><button class="sm" id="pPrev" aria-label="Previous move">${I_PREV}</button>
    <button class="big" id="pPP" aria-label="Pause">${I_PAUSE}</button><button class="sm" id="pNext" aria-label="Next move">${I_NEXT}</button></div>
    <div class="vw"><button class="on" data-v="coach">Coach view</button><button data-v="me">My view</button><button id="pSnd"></button></div></div>
  <div class="xstart" id="pStart"><div class="sbar"><button class="cb" id="pBack" aria-label="Back">${I_BACK}</button>${onTv ? `<button class="tvb" id="pTv">${I_TV}<span>Watch on TV</span></button>` : ''}</div>
    <div class="sbody"><span class="lab">Session</span><h1 class="bb" id="pTitle"></h1><p class="sdesc" id="pDesc"></p><ol id="pList"></ol>
    <div class="sets" id="pSets1"></div><button class="pill l" id="pGo">Start session</button></div></div>
  <div class="xsheet" id="pSheet"><div><span class="lab">Settings</span><div class="sets" id="pSets2"></div><button class="pill l" id="pSetDone">Done</button></div></div>
</div>`;
  document.body.appendChild(root);
  vA = $('pV1'); vB = $('pV2');
  aud = aud || new Audio(); aud.preload = 'auto'; aud.onended = null;
  const mins = Math.round(items.reduce((t, x) => t + x.sec, 0) / 60);
  $('pTitle').textContent = title;
  $('pDesc').textContent = `${N} ${N === 1 ? 'move' : 'moves'} · about ${Math.max(1, mins)} min`;
  $('pList').innerHTML = items.map((it, i) => `<li><em>${i + 1}</em><span>${esc(it.name)}</span><small data-l="${esc(it.lvl)}">${esc(it.lvl)} · ${it.sec} sec</small></li>`).join('');
  drawSets(); labels(0); setVid(vA, items[0].clip, 1); setBlur(items[0].clip);
  wire();
}
function wire() {
  root.addEventListener('click', e => {
    const b = e.target.closest('.sg button');
    if (b) { const row = ROWS.find(r => r[0] === b.dataset.k); setOpt(b.dataset.k, row[2][+b.dataset.j][0]); return; }
    const vb = e.target.closest('.vw [data-v]');
    if (vb) { pickView(vb.dataset.v); return; }
    // read the tap's path, not e.target: a button's icon can be swapped (pause/play) before this runs
    const path = e.composedPath();
    if (path.some(n => n.tagName === 'BUTTON' || (n.classList && (n.classList.contains('xsheet') || n.classList.contains('xstart')))) || S.phase === 'start') return;
    $('pCtl').classList.contains('on') ? hideCtl() : showCtl();
  });
  $('pGo').onclick = begin;
  $('pBack').onclick = () => stopPlayer(false);
  if (onTv) ['pTv', 'pTvH'].forEach(id => { const b = $(id); if (b) b.onclick = () => onTv(); });
  $('pX').onclick = $('pX2').onclick = () => setPause(true);
  $('qKeep').onclick = () => setPause(false);
  $('qStop').onclick = () => stopPlayer(false);
  $('pPP').onclick = () => { setPause(!S.paused); if (!S.paused) showCtl(); };
  $('pPrev').onclick = () => jump(Math.max(0, S.i - 1));
  $('pNext').onclick = () => jump(Math.min(N - 1, S.i + 1));
  $('pSkip').onclick = () => countdown();
  $('pRestGo').onclick = () => goNow();
  $('pRestAdd').onclick = () => { S.left += 10; S.total += 10; };
  $('pSnd').onclick = () => { setOpt('sound', !OPT.sound); showCtl(); };
  $('pSet').onclick = $('pSet2').onclick = openSheet;
  $('pSetDone').onclick = closeSheet;
  $('pSheet').addEventListener('click', e => { if (e.target.id === 'pSheet') closeSheet(); });
}

function lvlHTML(l) { const n = LEVELS[l]; if (!n) return esc(l); return '<i>' + [0, 1, 2].map(i => `<u class="${i < n ? '' : 'o'}"></u>`).join('') + '</i>' + l; }
function labels(i) {
  const it = items[i];
  $('pMv').innerHTML = `Move <b>${i + 1}</b> of ${N}`;
  $('pLvl').innerHTML = lvlHTML(it.lvl); $('pLvl').dataset.l = it.lvl; $('pNm').textContent = it.name;
  const nx = items[i + 1]; $('pNxt').innerHTML = nx ? `Next: <b>${esc(nx.name)}</b>` : 'Last move';
  [...$('pSeg').children].forEach((s, k) => { s.className = k < i ? 'd' : ''; s.style.setProperty('--p', 0); });
  drawViews();
}
function drawSets() {
  for (const id of ['pSets1', 'pSets2']) {
    $(id).innerHTML = ROWS.map(([k, label, opts]) => `<div class="srow${k === 'rest' && OPT.coach ? ' dim' : ''}"><span>${label}</span><div class="sg">` +
      opts.map(([v, t], j) => `<button type="button" data-k="${k}" data-j="${j}" class="${OPT[k] === v ? 'on' : ''}" aria-pressed="${OPT[k] === v}">${t}</button>`).join('') + '</div></div>' +
      (k === 'rest' && OPT.coach ? '<div class="shint">Rest time is used when coach instructions are off.</div>' : '')).join('');
  }
  $('pSnd').textContent = OPT.sound ? 'Sound on' : 'Sound off';
}
function setOpt(k, v) {
  OPT[k] = v;
  lsSet('ffsl-opt', { coach: OPT.coach, sound: OPT.sound, slow: OPT.slow });
  if (k === 'rest' && onRestPick) onRestPick(v);
  drawSets();
  if (k === 'sound' && !v && aud) aud.pause();
  if (k === 'slow' && S.phase === 'go') rate(vA, v ? .5 : 1);
  if (k === 'coach' && !v && S.phase === 'coach') { aud.pause(); S.run = false; pendingSwitch = true; }
  if (k === 'rest' && S.phase === 'rest') { S.left = Math.min(S.left, v); S.total = v; }
}

/* ---------- video ---------- */
const clipOf = it => S.view === 'me' && it.me ? it.me : it.clip;
function rate(v, r) { v.playbackRate = r; v.defaultPlaybackRate = r; }
function setVid(v, clip, r = 1) {
  v.poster = posterUrl(clip, 640);
  if (v.dataset.clip !== clip) { v.src = videoUrl(clip); v.dataset.clip = clip; }
  rate(v, r); const p = v.play(); if (p && p.catch) p.catch(() => {});
}
function setBlur(clip) { $('pBlur').style.backgroundImage = `url(${posterUrl(clip, 640)})`; }
function swapTo(clip, r) {
  if (vA.dataset.clip === clip) { rate(vA, r); const p = vA.play(); if (p && p.catch) p.catch(() => {}); return; }
  setVid(vB, clip, r); vB.classList.remove('next'); vA.classList.add('next'); vA.pause(); [vA, vB] = [vB, vA]; setBlur(clip);
}
function drawViews() {
  const it = items[S.i], eff = S.view === 'me' && it.me ? 'me' : 'coach';
  root.querySelectorAll('.vw [data-v]').forEach(x => { x.classList.toggle('on', x.dataset.v === eff); if (x.dataset.v === 'me') x.hidden = !it.me; });
}
function pickView(view) {
  S.view = view; drawViews();
  const clip = clipOf(items[S.i]), t = vA.currentTime, v = vA;
  if (v.dataset.clip !== clip) {
    v.addEventListener('loadedmetadata', () => { try { v.currentTime = Math.min(t, Math.max(0, (v.duration || t) - .1)); } catch (e) { /* not seekable yet */ } }, { once: true });
    setVid(v, clip, v.playbackRate);
  }
  showCtl();
}

/* ---------- sound ---------- */
function beep(f = 880, d = .12, vol = .25) {
  if (!isSound()) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(vol, ac.currentTime); g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + d);
    o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + d);
  } catch (e) { /* no audio */ }
}
const vib = ms => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* no vibration */ } };
function flash() { const f = $('pFlash'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); }
function wake(on) {
  try {
    if (on && navigator.wakeLock && !wl) navigator.wakeLock.request('screen').then(l => { wl = l; }).catch(() => {});
    if (!on && wl) { wl.release(); wl = null; }
  } catch (e) { /* no wake lock */ }
}

/* ---------- the session ---------- */
function phase(p) {
  S.phase = p;
  show('pCap', p === 'coach'); show('pTimer', p === 'go'); show('pRest', p === 'rest');
  $('pStrip').style.opacity = p === 'rest' ? 0 : 1;
  root.querySelector('.shadeT').style.opacity = p === 'rest' ? 0 : 1;
  vA.style.filter = p === 'rest' ? 'brightness(.35) grayscale(.5)' : '';
}
function leaveStart() { $('pStart').classList.add('off'); $('play').classList.remove('starting'); wake(true); }
function begin() {
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch (e) { /* no audio */ }
  if (OPT.sound && OPT.coach && items[0].voice) { aud.src = items[0].voice; const p = aud.play(); if (p && p.then) p.then(() => { if (S.phase !== 'coach') aud.pause(); }).catch(() => {}); }   // lets the coach's voice play on phones
  leaveStart(); coach(0);
}
function coach(i) {   // the coach reads the steps over the move in slow motion
  if (!OPT.coach || !items[i].steps.length) return rest(i);
  S.i = i; labels(i); const it = items[i];
  swapTo(clipOf(it), .5); phase('coach');
  const n = it.steps.length; $('pDots').innerHTML = it.steps.map(() => '<i><b></b></i>').join('');
  S.k = -1; S.left = Math.max(8, n * 3.2); S.total = S.left; S.run = true;
  aud.onended = null;
  if (isSound() && it.voice) {
    if (aud.src !== it.voice) aud.src = it.voice;
    try { aud.currentTime = 0; } catch (e) { /* new source */ }
    const p = aud.play(); if (p && p.catch) p.catch(() => {});
    aud.onended = () => { if (S.on && S.phase === 'coach') countdown(); };
  }
  stepAt();
}
function stepAt() {
  const it = items[S.i], n = it.steps.length; if (!n) return;
  const prog = (aud.duration && !aud.paused && isSound()) ? aud.currentTime / aud.duration : 1 - S.left / S.total;
  const k = Math.max(0, Math.min(n - 1, Math.floor(prog * n)));
  [...$('pDots').children].forEach((d, j) => { d.className = j < k ? 'd' : ''; d.firstChild.style.width = j === k ? Math.round(Math.min(1, prog * n - k) * 100) + '%' : ''; });
  if (k !== S.k) { S.k = k; $('pCapN').textContent = `Step ${k + 1} of ${n}`; $('pCapT').innerHTML = `<span>${esc(it.steps[k])}</span>`; }
}
function countdown() {
  if (S.phase === 'count' || S.phase === 'go' || S.phase === 'done') return;
  aud.pause(); S.run = false; phase('count'); setVid(vA, clipOf(items[S.i]), OPT.slow ? .5 : 1);
  const c = $('pCount');
  [3, 2, 1, 'Go'].forEach((x, j) => cdT.push(setTimeout(() => {
    if (!S.on) return;
    c.innerHTML = `<span class="bb ${x === 'Go' ? 'go' : ''}">${x}</span>`;
    if (x === 'Go') { beep(1320, .25, .3); vib(120); flash(); cdT.push(setTimeout(() => { if (S.on) { c.innerHTML = ''; work(); } }, 650 / SPEED)); } else { beep(660, .1); vib(30); }
  }, j * 900 / SPEED)));
}
function goNow() {
  cdT.forEach(clearTimeout); cdT = []; $('pCount').innerHTML = ''; aud.pause();
  beep(1320, .25, .3); vib(120); flash(); setVid(vA, clipOf(items[S.i]), OPT.slow ? .5 : 1); work();
}
const secs = t => String(Math.max(0, Math.ceil(t)));
function work() { phase('go'); S.left = items[S.i].sec; S.total = S.left; S.run = true; $('pTimer').classList.remove('last'); $('pTnum').textContent = secs(S.left); }
function moveDone() {
  S.run = false; phase('done'); beep(1046, .18, .3); setTimeout(() => beep(1568, .3, .3), 140); vib([60, 40, 120]); flash();
  $('pDone').innerHTML = `<div><span class="ck">${I_CHECK}</span><span class="bb">${S.i + 1 < N ? 'Nice!' : 'Session done!'}</span></div>`;
  $('pSeg').children[S.i].className = 'd';
  doneT = setTimeout(() => { if (!S.on) return; $('pDone').innerHTML = ''; S.i + 1 < N ? coach(S.i + 1) : stopPlayer(true); }, 1300 / SPEED);
}
function rest(i) {   // with coach instructions off, the next move shows while you catch your breath
  S.i = i; labels(i); const it = items[i]; swapTo(clipOf(it), 1); phase('rest');
  $('pRLab').textContent = (i === 0 ? 'Get ready' : 'Up next') + ` · Move ${i + 1} of ${N}`;
  $('pRLvl').innerHTML = lvlHTML(it.lvl); $('pRLvl').dataset.l = it.lvl; $('pRNm').textContent = it.name;
  S.left = OPT.rest; S.total = OPT.rest; S.run = true; $('pRn').textContent = OPT.rest;
}
function jump(i) {
  cdT.forEach(clearTimeout); cdT = []; clearTimeout(doneT); $('pCount').innerHTML = ''; $('pDone').innerHTML = ''; aud.pause();
  if (S.paused) setPause(false);
  coach(i); showCtl();
}
/* the tests use this to skip straight to the move */
function startGo() {
  if (!S.on || S.phase === 'go' || S.phase === 'done') return;
  if (S.phase === 'start') { leaveStart(); S.i = 0; labels(0); }
  goNow();
}

function loop(t) {
  if (!S.on) return;
  const dt = last ? Math.min(.25, (t - last) / 1000) * SPEED : 0; last = t;
  if (S.run && !S.paused) {
    S.left -= dt;
    if (S.phase === 'coach') { stepAt(); if (S.left <= 0 && (!isSound() || !items[S.i].voice || aud.paused || aud.ended || !aud.duration)) countdown(); }
    else if (S.phase === 'go') {
      S.worked[S.i] += dt;
      const now = secs(S.left);
      if (now !== $('pTnum').textContent) {
        $('pTnum').textContent = now;
        const left = Math.ceil(S.left);
        if (left <= 3 && left > 0) { $('pTimer').classList.add('last'); beep(880, .09); vib(25); }
      }
      $('pSeg').children[S.i].style.setProperty('--p', Math.min(1, 1 - S.left / S.total));
      if (S.left <= 0) moveDone();
    } else if (S.phase === 'rest') {
      const now = secs(S.left);
      if ($('pRn').textContent !== now) { $('pRn').textContent = now; if (S.left <= 3 && S.left > 0) beep(660, .08); }
      if (S.left <= 0) goNow();
    }
  }
  raf = requestAnimationFrame(loop);
}

/* ---------- buttons ---------- */
function showCtl() { if (!root) return; $('play').classList.add('ctl-on'); show('pCtl', true); clearTimeout(hideT); hideT = setTimeout(hideCtl, 3500); }
function hideCtl() { if (!root) return; show('pCtl', false); $('play').classList.remove('ctl-on'); }
function setPause(on) {
  S.paused = on; show('pPause', on); $('pPP').innerHTML = on ? I_PLAY : I_PAUSE; $('pPP').setAttribute('aria-label', on ? 'Resume' : 'Pause');
  if (on) { vA.pause(); aud.pause(); hideCtl(); }
  else { const p = vA.play(); if (p && p.catch) p.catch(() => {}); if (S.phase === 'coach' && isSound() && aud.src && !aud.ended) aud.play().catch(() => {}); }
}
function openSheet() {
  if (S.phase === 'start') return;
  sheetPaused = !S.paused; if (sheetPaused) { S.paused = true; vA.pause(); aud.pause(); }
  show('pSheet', true); hideCtl();
}
function closeSheet() {
  show('pSheet', false);
  if (pendingSwitch) { pendingSwitch = false; S.paused = false; rest(S.i); return; }
  if (sheetPaused) { sheetPaused = false; setPause(false); }
}
function onKey(e) {
  if (!S.on) return;
  if (e.key === 'Escape') { if ($('pSheet').classList.contains('on')) closeSheet(); else if (S.phase !== 'start') setPause(!S.paused); }
  else if (e.key === ' ' && S.phase !== 'start' && !/INPUT|BUTTON/.test(document.activeElement.tagName)) { e.preventDefault(); setPause(!S.paused); }
}
