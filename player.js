// The session player, moved over from the club site's Skill Library player (foothillsfooty.com/skill-library)
// so it works the same way: the big video, Coach reading the steps over the next move in slow motion before it starts,
// 3-2-1 and go, the media bar, Steps / Coach tips, the playlist, the "Between moves" settings, quit check and full screen.
// What's different from the site: it reads the app's moves (data.js), it tells the app how long each move was done
// so progress can be saved, and the finished screen is the app's own.
import { MOVE, videoUrl, posterUrl, voiceUrl } from './data.js';

const gt = (a, b) => a > b, lt = (a, b) => a < b;
function el(t, c, tx) { const e = document.createElement(t); if (c) e.className = c; if (tx != null) e.textContent = tx; return e; }
function add(p, ...kids) { kids.forEach(k => { if (k) p.appendChild(k); }); return p; }
function btn(c, tx, fn, label) { const b = el('button', c, tx); b.type = 'button'; if (fn) b.onclick = fn; if (label) b.setAttribute('aria-label', label); return b; }
function mmss(t) { t = Math.max(0, Math.ceil(t)); return Math.floor(t / 60) + ':' + ('0' + (t % 60)).slice(-2); }
function svgI(d, size, fill) {
  const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
  s.setAttribute('width', size || 16); s.setAttribute('height', size || 16); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  if (fill) s.setAttribute('fill', 'currentColor'); else { s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '2.4'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); }
  p.setAttribute('d', d); s.appendChild(p); return s;
}
const D_SPK = 'M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14', D_FS = 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5';
const D_EYE = 'M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z', D_STAR = 'M12 2l3 7h7l-5.5 4.5L18 21l-6-4-6 4 1.5-7.5L2 9h7z', D_UP = 'M12 19V5M5 12l7-7 7 7';
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } };
const SPEED = window.__speed || 1;   // tests run the clock faster

/* ---- the app's moves, read the way the site reads its own ---- */
const mv = id => MOVE[id];
const verOfM = (m, ver) => m.v[Math.min(ver, m.v.length - 1)];
const cOf = (m, ver) => { const v = verOfM(m, ver); return v.s && v.s.length ? v : null; };
const meClip = (m, ver) => { const v = verOfM(m, ver); return v.me || (m.fp && v.l === 'Easy' ? m.fp : ''); };
const viewsFor = (m, ver) => { const v = verOfM(m, ver), r = ['coach']; if (meClip(m, ver)) r.push('me'); if (v.side) r.push('side'); return r; };
const hasHelper = (m, ver) => gt(viewsFor(m, ver).length, 1);
const clipFor = (m, ver, view) => { const v = verOfM(m, ver); if (view === 'me' && meClip(m, ver)) return meClip(m, ver); if (view === 'side' && v.side) return v.side; return v.c; };
const VIEWLBL = { coach: 'Coach view', me: 'My view', side: 'Side view' };
const total = list => list.reduce((t, x) => t + x.sec, 0);
const pUrl = i => { const x = S.pList[i]; return x ? voiceUrl(verOfM(mv(x.id), x.ver).voice) : ''; };

/* ---- coach voice ---- */
let sAud = null, sBtn = null;
function sLab(b, on) { b.textContent = ''; b.appendChild(svgI(D_SPK, 16)); b.appendChild(document.createTextNode(on ? 'Stop' : 'Hear it')); b.className = 'hearb' + (on ? ' on' : ''); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
function sStop() { if (sAud) sAud.pause(); if (sBtn) { sLab(sBtn, false); sBtn = null; } }
function sPlay(url, b) {
  sStop(); if (!url) return;
  if (!sAud) { sAud = document.createElement('audio'); sAud.setAttribute('playsinline', ''); sAud.preload = 'auto'; sAud.addEventListener('ended', sStop); }
  if (sAud.src !== url) sAud.src = url; else { try { sAud.currentTime = 0; } catch (e) { /* not loaded */ } }
  sBtn = b || null; if (sBtn) sLab(sBtn, true);
  const r = sAud.play(); if (r && r.catch) r.catch(() => sStop());
}
function sHear(url) { if (!url) return null; const b = el('button'); b.type = 'button'; b.title = 'Hear the steps read out loud'; sLab(b, false); b.onclick = () => { if (sBtn === b) sStop(); else sPlay(url, b); }; return b; }
function sHead(cls, text, url) { const h = el('div', 'stepsrow'); add(h, el('p', cls, text), sHear(url)); return h; }

/* ---- small parts ---- */
function video(clip, alt) {
  const v = el('video'); v.muted = true; v.loop = true; v.autoplay = true; v.playsInline = true;
  v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-label', alt); v.id = 'pVid';
  v.poster = posterUrl(clip, 640); v.src = videoUrl(clip);
  setTimeout(() => { try { const p = v.play(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* no video */ } }, 0);
  return v;
}
function pauseCtl(v) {   // tapping the video pauses or plays it, as on the site
  const tog = e => { if (e) e.stopPropagation(); if (v.paused) { const r = v.play(); if (r && r.catch) r.catch(() => {}); } else v.pause(); };
  v.addEventListener('click', tog);
}
function stepsList(arr) { const ol = el('ol', 'steps'); arr.forEach((t, i) => { const li = el('li'); add(li, el('i', '', String(i + 1)), el('span', '', t)); ol.appendChild(li); }); return ol; }
function coachTips(visual, pro, prog) {
  const d = el('div', 'ctips'); d.appendChild(el('p', 'cth', 'Coaches Tips'));
  [[D_EYE, 'Picture it', visual], [D_STAR, 'Pro tip', pro], [D_UP, 'Level up', prog]].forEach(t => {
    if (!t[2]) return;
    const r = el('div', 'cti'), ic = el('span', 'ic'), tx = el('div'); ic.appendChild(svgI(t[0], 16));
    add(tx, el('b', '', t[1]), el('p', '', t[2])); add(r, ic, tx); d.appendChild(r);
  });
  return d.querySelector('.cti') ? d : null;
}
function viewTabs(cur, views, onPick) {
  const w = el('div', 'views'); w.setAttribute('role', 'tablist'); w.setAttribute('aria-label', 'Camera view');
  w.style.gridTemplateColumns = 'repeat(' + views.length + ',1fr)';
  views.forEach(k => {
    const b = btn(cur === k ? 'on' : '', null, () => onPick(k)); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', cur === k ? 'true' : 'false'); b.dataset.view = k;
    if (k === 'me') b.appendChild(svgI(D_EYE, 14));
    b.appendChild(document.createTextNode(VIEWLBL[k])); w.appendChild(b);
  });
  return w;
}

/* ---- state ---- */
const S = { pOn: false, pIdx: 0, pLeft: 0, pRun: false, pDone: false, pView: 'coach', pList: [], pTitle: '', pPhase: 'ready', pPre: 3, pRestLen: 10, pHold: false, pPost: false, pSlow: false, pTab: 0, worked: [] };
let root = null, playerBox = null, onEnd = null;
let curVid = null, timer = null, clockEl = null, barEl = null, totEl = null, togEl = null;

/* the app starts a session here: list = [{ id, ver, sec }], end(full, workedSecs[]) when it finishes or the player quits */
export function startPlayer(list, title, end, opts) {
  if (!list.length) return;
  opts = opts || {}; onRestPick = opts.onRest || null;
  if ([5, 10, 20].indexOf(opts.rest) !== -1) rLen = opts.rest;
  if (!root) { root = el('div'); root.id = 'ffslx'; playerBox = el('div', 'pbox'); root.appendChild(playerBox); document.body.appendChild(root); }
  onEnd = end;
  S.pOn = true; S.pList = list.slice(); S.pIdx = 0; S.pLeft = list[0].sec; S.pRun = true; S.pDone = false; S.pView = 'coach'; S.pTitle = title; S.worked = list.map(() => 0);
  vOn = true; firstPhase();
  if (timer) clearInterval(timer);
  timer = setInterval(tick, 1000 / SPEED);
  document.addEventListener('keydown', onKey); document.addEventListener('visibilitychange', onVis);
  renderPlayer();
}
export const playerState = () => S.pOn ? { i: S.pIdx, phase: S.pPhase, run: S.pRun, hold: S.pHold, voice: vOn, worked: S.worked.slice(), startGo } : null;

function stopPlayer(full) {
  sStop(); S.pOn = false; S.pRun = false; if (timer) clearInterval(timer); timer = null; wake(false); tourEnd();
  document.removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onVis);
  renderPlayer();
  const cb = onEnd; onEnd = null; if (cb) cb(!!full, S.worked.slice());
}
function playerFs(vb) {
  const d = document;
  if (d.fullscreenElement || d.webkitFullscreenElement) { (d.exitFullscreen || d.webkitExitFullscreen).call(d); return; }
  if (playerBox.requestFullscreen) { const pr = playerBox.requestFullscreen(); if (pr && pr.catch) pr.catch(() => {}); }
  else if (playerBox.webkitRequestFullscreen) playerBox.webkitRequestFullscreen();
  else if (vb) { const v = vb.querySelector('video'); if (v && v.webkitEnterFullscreen) v.webkitEnterFullscreen(); }
}
function lock(on) { document.documentElement.style.overflow = on ? 'hidden' : ''; }

/* X: in full screen it goes back to the normal player (keeps playing); otherwise pause and ask before quitting */
let pq = null, pqRun = false;
function exitTap() {
  const d = document;
  if (d.fullscreenElement || d.webkitFullscreenElement) { (d.exitFullscreen || d.webkitExitFullscreen).call(d); return; }
  if (!S.pOn || S.pDone) { stopPlayer(false); return; }
  quitAsk();
}
function quitAsk() {
  if (pq) return;
  pqRun = S.pRun;
  if (S.pRun) { S.pRun = false; if (curVid) curVid.pause(); updClock(); }
  const last = document.activeElement, kept = S.worked.some(s => s >= 10);
  pq = el('div', 'pq'); pq.setAttribute('role', 'alertdialog'); pq.setAttribute('aria-modal', 'true'); pq.setAttribute('aria-labelledby', 'ffsl-pqh');
  const bx = el('div', 'pqbox'), h = el('p', 'pqh', 'Are you sure you want to quit?'); h.id = 'ffsl-pqh';
  const keep = btn('btn btn-lime', 'Keep going', () => quitClose(true)); keep.id = 'qKeep';
  const quit = btn('btn btn-ghost', 'Quit', () => quitClose(false)); quit.id = 'qStop';
  add(bx, h, el('p', 'pqp', kept ? 'The moves you finished will still count.' : 'You will lose your progress.'), add(el('div', 'pqb'), keep, quit));
  pq.appendChild(bx); pq.onclick = e => { if (e.target === pq) quitClose(true); };
  pq.ffLast = last; playerBox.appendChild(pq); keep.focus();
}
function quitClose(resume) {
  if (!pq) return; const last = pq.ffLast; pq.remove(); pq = null;
  if (!resume) { stopPlayer(false); return; }
  if (pqRun) { S.pRun = true; if (curVid && (S.pPhase === 'go' || S.pPhase === 'rest')) { const pr = curVid.play(); if (pr && pr.catch) pr.catch(() => {}); } updClock(); }
  if (last && last.focus) last.focus();
}

/* keep the phone screen on while a session runs */
let wl = null, wlP = false;
function wake(on) {
  try {
    if (on && !wl && !wlP && navigator.wakeLock) { wlP = true; navigator.wakeLock.request('screen').then(l => { wlP = false; wl = l; l.addEventListener('release', () => { wl = null; }); }).catch(() => { wlP = false; }); }
    else if (!on && wl) { wl.release(); wl = null; }
  } catch (e) { /* no wake lock */ }
}
function onVis() { if (document.visibilityState === 'visible' && S.pOn && S.pRun) wake(true); }
function onKey(e) {
  if (e.key !== 'Escape' || document.fullscreenElement || tourEl) return;
  const sh = playerBox && playerBox.querySelector('.psheet');
  if (sh) sh.remove(); else if (pq) quitClose(true); else if (S.pOn) exitTap();
}

function startGo() {
  const wasRest = S.pPhase === 'rest'; S.pHold = false; S.pPhase = 'go'; S.pPre = 0; if (wasRest) sStop();
  if (curVid && wasRest) { try { curVid.currentTime = 0; } catch (e) { /* not loaded */ } curVid.playbackRate = S.pSlow ? 0.5 : 1; curVid.defaultPlaybackRate = curVid.playbackRate; }
  if (curVid && S.pRun) { const pr = curVid.play(); if (pr && pr.catch) pr.catch(() => {}); }
  updClock();
}
function elapsed() { let t = 0; S.pList.forEach((x, i) => { if (lt(i, S.pIdx)) t += x.sec; }); return S.pDone ? total(S.pList) : t + S.pList[S.pIdx].sec - S.pLeft; }
function prevMove() {
  sStop();
  if (gt(S.pIdx, 0)) { S.pIdx -= 1; S.pView = 'coach'; }
  S.pLeft = S.pList[S.pIdx].sec; S.pDone = false; S.pPhase = 'ready'; S.pPre = 3;
  renderPlayer();
}
function nextMove() {
  sStop();
  if (lt(S.pIdx, S.pList.length - 1)) { S.pIdx += 1; S.pLeft = S.pList[S.pIdx].sec; S.pView = 'coach'; S.pPhase = 'rest'; S.pPre = rLen; S.pRestLen = rLen; S.pHold = vOn; S.pPost = false; rVoiceIdx = -1; }
  else { S.pRun = false; S.pDone = true; S.pLeft = 0; wake(false); stopPlayer(true); return; }
  renderPlayer();
}
function tick() {
  if (!S.pOn || !S.pRun) return;
  if (S.pPhase === 'rest' && S.pHold) { updClock(); return; }
  if (S.pPhase === 'ready' || S.pPhase === 'rest') { S.pPre -= 1; if (gt(S.pPre, 0)) updClock(); else startGo(); return; }
  S.pLeft -= 1;
  S.worked[S.pIdx] = Math.max(S.worked[S.pIdx], S.pList[S.pIdx].sec - Math.max(0, S.pLeft));
  if (gt(S.pLeft, 0)) updClock(); else nextMove();
}
function updClock() {
  if (!S.pOn || !playerBox) return;
  const tot = total(S.pList), e = elapsed();
  if (clockEl) clockEl.textContent = mmss(S.pLeft);
  if (barEl) barEl.style.width = Math.round(e / tot * 100) + '%';
  if (totEl) totEl.textContent = mmss(e) + ' of ' + mmss(tot) + ' done';
  if (segEl && segEl.isConnected) [].forEach.call(segEl.children, (sg, i) => { const it = S.pList[i], f = lt(i, S.pIdx) ? 1 : (i === S.pIdx && S.pPhase === 'go' && it ? (it.sec - S.pLeft) / it.sec : 0); sg.firstChild.style.width = Math.round(Math.max(0, Math.min(1, f)) * 100) + '%'; });
  if (timeEl && timeEl.isConnected) { const cit = S.pList[S.pIdx], wt = S.pOn && !S.pDone && (S.pPhase === 'rest' || S.pPhase === 'ready'); timeEl.textContent = wt ? (S.pHold ? '' : 'Starts in ' + S.pPre) : (cit ? mmss(cit.sec - S.pLeft) + ' / ' + mmss(cit.sec) : ''); }
  if (togEl) { const tgl = (S.pOn && !S.pDone && S.pPhase === 'rest') ? 'Start' : (S.pRun ? 'Pause' : 'Resume'); togEl.textContent = (tgl === 'Pause' ? '❚❚ ' : '▶ ') + tgl; togEl.className = 'big' + (tgl === 'Pause' ? ' run' : ''); togEl.setAttribute('aria-label', tgl); togEl.title = tgl; }
  if (miniClock) miniClock.textContent = mmss(S.pLeft) + ' left';
  if (miniTog) { miniTog.textContent = S.pRun ? '❚❚' : '▶'; miniTog.setAttribute('aria-label', S.pRun ? 'Pause' : 'Resume'); }
  if (miniBar) miniBar.style.width = Math.round(e / tot * 100) + '%';
  const pre = S.pOn && !S.pDone && (S.pPhase === 'ready' || S.pPhase === 'rest');
  if (prepEl) {
    prepEl.className = 'prep' + (pre ? ' on' : '') + (S.pPhase === 'rest' ? ' rest' : '');
    if (pre) { prepNum.textContent = String(S.pPre); prepLbl.textContent = S.pPhase === 'rest' ? 'Up next' : 'Get ready'; if (prepNext) prepNext.textContent = S.pPhase === 'rest' ? prepUp : 'Up next: ' + prepUp; }
  }
  if (miniClock && pre) miniClock.textContent = (S.pPhase === 'rest' ? 'Up next in ' : 'Starting in ') + S.pPre;
  const rs = S.pOn && !S.pDone && S.pPhase === 'rest';
  if (mkEl) mkEl.textContent = rs ? 'Up next · ' + mkTxt : mkTxt;
  if (clkLbl) clkLbl.textContent = rs ? 'until it starts' : 'left on this move';
  if (clockEl && rs) clockEl.textContent = mmss(S.pPre);
  if (restBtn) restBtn.style.display = 'none';
  restUpd(rs);
  if (ringArc && S.pList[S.pIdx]) { const fr = rs ? S.pPre / 10 : (S.pDone ? 0 : S.pLeft / S.pList[S.pIdx].sec); ringArc.setAttribute('stroke-dashoffset', String(Math.round(282.7 * (1 - Math.max(0, Math.min(1, fr))) * 10) / 10)); ringArc.setAttribute('stroke', rs ? '#ffffff' : '#a3e635'); }
  if (prepEl) prepEl.classList.toggle('pin', rs);
  wake(S.pOn && S.pRun && !S.pDone);
}
let prepEl = null, prepNum = null, prepLbl = null, prepNext = null, prepUp = '', mkEl = null, mkTxt = '', clkLbl = null, restBtn = null, ringArc = null;

/* between moves: the next move plays in slow motion while Coach reads its steps, then 3-2-1 and go.
   Coach instructions always start on; Off only lasts for this session, as on the site. */
let vOn = true;
let rSteps = [], rCapN = null, rCapT = null, rList = null, rBar = null, rVoiceIdx = -1, rVoiceUrl = '';
let rLen = 10, onRestPick = null;   // the app keeps the rest time in its own settings
let vBtnG = null;
function updVoiceUi() {
  if (!vBtnG) return;
  vBtnG.textContent = ''; vBtnG.appendChild(svgI(D_SPK, 15)); vBtnG.appendChild(el('span', 'vsr', vOn ? 'Voice On' : 'Voice Off')); vBtnG.title = vOn ? 'Coach voice on' : 'Coach voice off';
  vBtnG.className = 'pvoice' + (vOn ? ' on' : ''); vBtnG.setAttribute('aria-pressed', vOn ? 'true' : 'false');
}
/* coach voice on: no countdown, the next move starts when the coach finishes reading the steps */
function restRelease() { if (S.pHold && S.pPhase === 'rest') { S.pHold = false; S.pPost = true; S.pPre = 3; S.pRestLen = 3; updClock(); } }
function firstPhase() { if (vOn) { S.pPhase = 'rest'; S.pPre = rLen; S.pRestLen = rLen; S.pHold = true; S.pPost = false; rVoiceIdx = -1; } else { S.pPhase = 'ready'; S.pPre = 3; S.pHold = false; } }
function restFail() { if (S.pHold && S.pPhase === 'rest') { S.pHold = false; S.pPre = rLen; S.pRestLen = rLen; updClock(); } }
function setVoice(on) {
  vOn = on;
  if (S.pOn && S.pPhase === 'rest') { if (on) { S.pHold = true; rVoiceIdx = -1; } else { sStop(); restFail(); } }
  updVoiceUi(); updClock();
}
function restUpd(rs) {
  if (playerBox) playerBox.classList.toggle('phold', !!(rs && S.pHold));
  if (!rs) return;
  playerBox.classList.toggle('pvoff', !vOn);
  const rRate = vOn ? 0.5 : (S.pSlow ? 0.5 : 1);   // instructions off: the preview plays at the player's normal speed
  if (curVid && curVid.playbackRate !== rRate) { curVid.playbackRate = rRate; curVid.defaultPlaybackRate = rRate; }
  if (vOn && S.pHold && S.pRun && rVoiceIdx !== S.pIdx) {
    rVoiceIdx = S.pIdx;
    if (rVoiceUrl) {
      sPlay(rVoiceUrl); if (sAud) { sAud.onended = restRelease; sAud.onerror = restFail; }
      setTimeout(() => { if (S.pHold && S.pPhase === 'rest' && (!sAud || sAud.paused)) restFail(); }, 3000 / SPEED);
    } else restFail();
  }
  const tot = S.pRestLen || 10, done = tot - S.pPre, n = rSteps.length, au = !!(S.pHold && sAud && sAud.duration && !sAud.paused);
  if (rBar) rBar.style.width = Math.round(Math.min(1, au ? sAud.currentTime / sAud.duration : (done + 1) / tot) * 100) + '%';
  if (!n || (!au && S.pPost)) return;
  let k = au ? Math.floor(sAud.currentTime / sAud.duration * n) : Math.floor(done / (tot / n));
  k = Math.max(0, Math.min(n - 1, k));
  if (rCapN) rCapN.textContent = 'Step ' + (k + 1) + ' of ' + n;
  if (rCapT) rCapT.textContent = rSteps[k];
  if (rList) [].forEach.call(rList.children, (li, i) => { li.className = lt(i, k) ? 'done' : (i === k ? 'now' : ''); });
  const cso = playerBox.querySelector('.ppts ol.steps');   // the steps list follows the coach
  if (cso) [].forEach.call(cso.children, (li, i) => { li.className = lt(i, k) ? 'done' : (i === k ? 'now' : ''); });
}
/* settings: what happens between moves */
function openSet() {
  const old = playerBox.querySelector('.psheet'); if (old) { old.remove(); return; }
  const sh = el('div', 'psheet'); sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-modal', 'true'); sh.setAttribute('aria-labelledby', 'ffsl-seth');
  const bx = el('div', 'psbox'), h = el('p', 'psh', 'Between moves'); h.id = 'ffsl-seth';
  const seg = (label, help, opts, cur, pick) => {
    const w = el('div', 'psrow'), g = el('div', 'psseg'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', label);
    opts.forEach(o => {
      const b = btn(o[0] === cur ? 'on' : '', o[1], () => { pick(o[0]); [].forEach.call(g.children, c => { c.className = ''; c.setAttribute('aria-pressed', 'false'); }); b.className = 'on'; b.setAttribute('aria-pressed', 'true'); });
      b.setAttribute('aria-pressed', o[0] === cur ? 'true' : 'false'); g.appendChild(b);
    });
    add(w, el('p', 'psl', label), g, el('p', 'psp', help)); return w;
  };
  const done = btn('btn btn-lime psdone', 'Done', () => sh.remove());
  add(bx, h,
    seg('Coach instructions', 'Before each move the coach reads its steps while it plays in slow motion, then 3-2-1 and go. Turn off for a timed rest instead.', [[true, 'On'], [false, 'Off']], vOn, v => setVoice(v)),
    seg('Rest time', 'A countdown before each move while the next move plays. Used when coach instructions are off.', [[5, '5 sec'], [10, '10 sec'], [20, '20 sec']], rLen, v => { rLen = v; if (onRestPick) onRestPick(v); }),
    done);
  sh.appendChild(bx); sh.onclick = e => { if (e.target === sh) sh.remove(); };
  playerBox.appendChild(sh); done.focus();
}
function prepBox(upName, onSkip) {
  prepEl = el('div', 'prep'); prepLbl = el('p', 'plbl'); prepNum = el('p', 'pnum'); prepUp = upName; prepNext = el('p', 'pnext', 'Up next: ' + upName);
  add(prepEl, prepLbl, prepNum, prepNext, btn('pskip', 'Start now ▶', onSkip));
  return prepEl;
}
function setSpeed(v, b) { v.playbackRate = S.pSlow ? 0.5 : 1; v.defaultPlaybackRate = v.playbackRate; if (b) { b.textContent = S.pSlow ? '0.5×' : '1×'; b.setAttribute('aria-pressed', S.pSlow ? 'true' : 'false'); } }
let miniClock = null, miniTog = null, miniBar = null, miniObs = null;
let segEl = null, timeEl = null;   // media bar: per-move progress segments + time
function miniPlayer(poster, name, lvl, vb, onTog, onSkip) {
  const mp = el('div', 'pmini'), pb = el('div', 'mbar'); miniBar = el('i'); pb.appendChild(miniBar);
  const row = el('div', 'mrow');
  const th = btn('mthumb', null, () => vb.scrollIntoView({ behavior: 'smooth', block: 'start' }), 'Back to the video');
  if (poster) { const im = el('img'); im.src = poster; im.alt = ''; th.appendChild(im); }
  const tx2 = el('div', 'mtx'), msub = el('span', 'msub', lvl + ' · '); miniClock = el('span', 'mtime'); msub.appendChild(miniClock); add(tx2, el('b', '', name), msub);
  miniTog = btn('mtog', '', onTog, 'Pause');
  add(row, th, tx2, miniTog, btn('mskip', '▶|', onSkip, 'Next'));
  add(mp, pb, row);
  if (window.IntersectionObserver) {
    miniObs = new IntersectionObserver(es => { es.forEach(en => mp.classList.toggle('on', !en.isIntersecting)); }, { threshold: 0.15 });
    miniObs.observe(vb);
  }
  return mp;
}
function renderPlayer() {
  curVid = null; playerBox.textContent = ''; clockEl = barEl = totEl = togEl = miniClock = miniTog = miniBar = prepEl = prepNum = prepLbl = null; if (miniObs) { miniObs.disconnect(); miniObs = null; }
  if (!S.pOn) { lock(false); const dd = document; if ((dd.fullscreenElement || dd.webkitFullscreenElement) === playerBox) (dd.exitFullscreen || dd.webkitExitFullscreen).call(dd); return; }
  lock(true);
  const pw = el('div', 'player'); pw.id = 'play'; pw.setAttribute('role', 'dialog'); pw.setAttribute('aria-modal', 'true'); pw.setAttribute('aria-label', 'Playlist player');
  const bar = el('div', 'pbar'), lg = el('span', 'lg');
  add(lg, el('b', '', 'Foothills Futsal'), document.createTextNode(' · ' + S.pTitle));
  const pst = btn('pset', null, openSet, 'Between-moves settings'); pst.id = 'pSet'; pst.title = 'Settings'; pst.appendChild(svgI('M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', 18));
  const phelp = btn('phelp', '?', playerTour, 'How the player works'); phelp.id = 'pHelp'; phelp.title = 'How it works';
  const px = btn('btn btn-ghost', '✕ Exit', exitTap, 'Exit'); px.id = 'pX';
  add(bar, lg, add(el('div', 'pbr'), phelp, pst, px)); pw.appendChild(bar);
  const b = S.pList[S.pIdx], m = mv(b.id), helper = hasHelper(m, b.ver), clip = clipFor(m, b.ver, S.pView);
  const g = el('div', 'pgrid');
  const pts = el('div', 'ppts');
  const pc = cOf(m, b.ver);
  if (pc) {
    const ctp = coachTips(pc.pic, pc.tip, pc.up), hasTips = !!(ctp && ctp.querySelector('.cti')), ptb = el('div', 'ptabs');
    const tSt = btn('ptab', 'Steps', () => { S.pTab = 0; pts.classList.remove('tips'); tSt.classList.add('on'); tTi.classList.remove('on'); });
    const tTi = btn('ptab', 'Coach tips', () => { S.pTab = 1; pts.classList.add('tips'); tTi.classList.add('on'); tSt.classList.remove('on'); });
    tSt.id = 'pTabSteps'; tTi.id = 'pTabTips';
    add(ptb, tSt, hasTips ? tTi : null);
    add(pts, ptb, sHead('stepsh', 'Steps', ''), stepsList(pc.s), hasTips ? ctp : null);
    if (S.pTab === 1 && hasTips) { pts.classList.add('tips'); tTi.classList.add('on'); } else tSt.classList.add('on');
  } else pts.appendChild(el('p', 'soon', 'Watch the coach and copy the move. Keep the ball close and stay on your toes.'));
  const mid = el('div', 'pmid'), vb = el('div', 'vid pvid');
  const pv2 = video(clip, 'Coach demonstrating ' + m.name); vb.appendChild(pv2); pauseCtl(pv2); curVid = pv2;
  if (S.pPhase === 'rest' && S.pRun) { pv2.loop = true; pv2.playbackRate = vOn ? 0.5 : (S.pSlow ? 0.5 : 1); pv2.defaultPlaybackRate = pv2.playbackRate; setTimeout(() => { const pr = pv2.play(); if (pr && pr.catch) pr.catch(() => {}); }, 30); }
  else if (!S.pRun || S.pPhase !== 'go') { pv2.autoplay = false; pv2.removeAttribute('autoplay'); setTimeout(() => pv2.pause(), 30); }
  pv2.addEventListener('loadedmetadata', () => { if (!(S.pPhase === 'rest')) setSpeed(pv2, null); });
  vb.appendChild(prepBox(m.name + ' · ' + verOfM(m, b.ver).l, startGo));
  pv2.addEventListener('pause', () => { if (pv2 !== curVid || !pv2.isConnected || !S.pOn || S.pPhase !== 'go') return; if (S.pRun) { S.pRun = false; updClock(); } });
  pv2.addEventListener('play', () => { if (pv2 !== curVid || !S.pOn || S.pDone) return; if (S.pPhase !== 'go') { if (S.pPhase !== 'rest') pv2.pause(); return; } if (!S.pRun) { S.pRun = true; updClock(); } });
  mid.appendChild(vb);
  if (helper) vb.appendChild(viewTabs(S.pView, viewsFor(m, b.ver), k => { S.pView = k; renderPlayer(); }));
  const side = el('div', 'pside pctl');
  mkTxt = 'Move ' + (S.pIdx + 1) + ' of ' + S.pList.length; mkEl = el('p', 'mk', mkTxt);
  const hrow = el('div', 'phead'), hl = el('div', 'phl'); add(hl, mkEl, el('p', 'pname', m.name));
  const ring = el('div', 'pring'), NS = 'http://www.w3.org/2000/svg', sv = document.createElementNS(NS, 'svg'); sv.setAttribute('viewBox', '0 0 100 100'); sv.setAttribute('aria-hidden', 'true');
  const sc = (t, at) => { const e = document.createElementNS(NS, t); Object.keys(at).forEach(k => e.setAttribute(k, at[k])); sv.appendChild(e); return e; };
  sc('circle', { cx: '50', cy: '50', r: '45', fill: 'none', stroke: '#262626', 'stroke-width': '7' });
  ringArc = sc('circle', { cx: '50', cy: '50', r: '45', fill: 'none', stroke: '#a3e635', 'stroke-width': '7', 'stroke-linecap': 'round', transform: 'rotate(-90 50 50)', 'stroke-dasharray': '282.7', 'stroke-dashoffset': '0' });
  clockEl = el('p', 'clock'); add(ring, sv, clockEl); add(hrow, hl, ring); side.appendChild(hrow);
  const vv = verOfM(m, b.ver); rSteps = vv.s || []; rVoiceUrl = pUrl(S.pIdx);
  const vBtn = btn('pvoice', null, null); vBtn.id = 'pVoice';
  vBtnG = vBtn; vBtn.onclick = () => setVoice(!vOn);
  updVoiceUi(); hrow.appendChild(vBtn);
  const cap = el('div', 'pcap'); rCapN = el('p', 'pcn'); rCapT = el('p', 'pct'); add(cap, rCapN, rCapT);
  const rb = el('div', 'prbar'); rBar = el('i'); rb.appendChild(rBar); add(vb, cap, rb, el('span', 'pslow', 'Slow mo 0.5×'));
  rList = el('ol', 'prsteps'); rSteps.forEach((t, i) => { const li = el('li'); add(li, el('em', '', String(i + 1)), el('span', '', t)); rList.appendChild(li); }); side.appendChild(rList);
  clkLbl = el('p', 'small', 'left on this move'); restBtn = btn('btn btn-lime prest', 'Start now ▶', startGo); side.appendChild(restBtn);
  const tb = el('div', 'tbar'); barEl = el('i'); tb.appendChild(barEl); side.appendChild(tb);
  totEl = el('p', 'small'); side.appendChild(totEl);
  const ctl = el('div', 'ctl');
  const tog = () => { if (S.pPhase === 'rest') { S.pRun = true; startGo(); return; } S.pRun = !S.pRun; if (curVid && (S.pPhase === 'go' || S.pPhase === 'rest')) { if (S.pRun) { const pr = curVid.play(); if (pr && pr.catch) pr.catch(() => {}); } else curVid.pause(); } updClock(); };
  togEl = btn('big', '', tog); togEl.id = 'pTog';
  const pbk = btn('pbk', '◀ Back', prevMove), pnx = btn('pnx', 'Next ▶', nextMove); pbk.id = 'pBk'; pnx.id = 'pNx';
  pbk.setAttribute('aria-label', 'Back'); pbk.title = 'Back'; pnx.setAttribute('aria-label', 'Next move'); pnx.title = 'Next move';
  add(ctl, pbk, togEl, pnx);
  // media bar under the video: per-move progress, back / play / next, time, speed, full screen
  const mb = el('div', 'pmb'); segEl = el('div', 'pseg');
  S.pList.forEach(() => { const sg = el('span'); sg.appendChild(el('i')); segEl.appendChild(sg); });
  const mrow = el('div', 'pmrow'); timeEl = el('span', 'ptime'); timeEl.id = 'pTime';
  const sp2 = btn('pspd', '', () => { S.pSlow = !S.pSlow; setSpeed(pv2, sp2); }, 'Playback speed'); sp2.id = 'pSpd'; sp2.title = 'Playback speed'; setSpeed(pv2, sp2);
  const fs2 = btn('pfs2', null, () => playerFs(vb), 'Full screen'); fs2.id = 'pFs'; fs2.title = 'Full screen'; fs2.appendChild(svgI(D_FS, 18));
  add(mrow, ctl, timeEl, add(el('span', 'pmr'), sp2, fs2)); add(mb, segEl, mrow);
  mid.insertBefore(mb, vb.nextSibling);
  const lst = el('div', 'pside plst'); lst.appendChild(el('p', 'mk', 'Playlist'));
  const ol = el('ol', 'plist');
  S.pList.forEach((x, i) => {
    const xm = mv(x.id), xv = verOfM(xm, x.ver), done = lt(i, S.pIdx), li = el('li', i === S.pIdx ? 'now' : (done ? 'done' : (i === S.pIdx + 1 ? 'next' : '')));
    const pth = el('img', 'pth'); pth.src = posterUrl(xv.c, 320); pth.alt = ''; pth.loading = 'lazy';
    add(li, pth, el('em', '', done ? '✓' : String(i + 1)), el('b', '', xm.name + ' · ' + xv.l), el('span', '', i === S.pIdx ? 'Now' : mmss(x.sec))); ol.appendChild(li);
  });
  lst.appendChild(ol);
  add(g, pts, mid, side, lst); pw.appendChild(g);
  pw.appendChild(miniPlayer(pv2.poster, m.name, verOfM(m, b.ver).l, vb, tog, nextMove));
  playerBox.appendChild(pw);
  fitName(pw, vb);
  updClock();
  if (!window.__fast && lsGet('ffsl-tour-player') !== '1' && !tourEl) setTimeout(() => { if (S.pOn && !S.pDone && !tourEl) playerTour(); }, 700);
}

/* On a phone the video grows or shrinks so the move's name is the last thing on the screen */
let fitCur = null;
function fitName(pw, vb) {
  fitCur = () => {
    if (!pw.isConnected) return;
    const d = document;
    if (window.innerWidth > 900 || d.fullscreenElement || d.webkitFullscreenElement) { vb.style.removeProperty('height'); return; }
    const pn = pw.querySelector('.pname'); if (!pn) return;
    const bottom = pn.getBoundingClientRect().bottom - pw.getBoundingClientRect().top + pw.scrollTop;
    const h = Math.max(300, Math.round(vb.offsetHeight + pw.clientHeight - 16 - bottom));
    vb.style.setProperty('height', h + 'px', 'important');
  };
  fitCur();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => fitCur && fitCur());
}
window.addEventListener('resize', () => { if (fitCur) fitCur(); });
document.addEventListener('fullscreenchange', () => { if (fitCur) setTimeout(fitCur, 50); });

/* first-time tour of the player, as on the site */
const TOUR_PLAYER = [
  ['.pvid', 'Watch the coach', 'Before each move the coach reads the steps while it plays in slow motion. Then 3-2-1 and go.'],
  ['.ppts', 'Steps and tips', 'Follow the steps here. Hear it reads them again. The coaches tips help you level up.'],
  ['.pset', 'Your settings', 'Turn coach instructions off, or change the rest time between moves.'],
  ['.plst', 'What is next', 'Now is the move you are on. Then is the one coming up.'],
  ['.pmb .ctl', 'Controls', 'Start or pause, go back, or skip to the next move. The X leaves the session.'],
];
let tourEl = null, tourCur = null;
function tourEnd() { if (tourEl) { tourEl.remove(); tourEl = null; } window.removeEventListener('resize', tourPos); }
function tourPos() {
  if (!tourEl || !tourCur) return;
  const r = tourCur.getBoundingClientRect(), pad = 8, vw = window.innerWidth, vh = window.innerHeight;
  const hole = tourEl.querySelector('.tth'), card = tourEl.querySelector('.ttc');
  const top = Math.max(4, r.top - pad), left = Math.max(4, r.left - pad), w = Math.min(vw - 8, r.width + pad * 2), h = Math.min(vh - 8, r.height + pad * 2);
  hole.style.top = top + 'px'; hole.style.left = left + 'px'; hole.style.width = w + 'px'; hole.style.height = h + 'px';
  const cw = Math.min(340, vw - 24); card.style.width = cw + 'px';
  const ch = card.offsetHeight, below = vh - (top + h), above = top;
  const ct = gt(below, ch + 16) ? top + h + 12 : (gt(above, ch + 16) ? top - ch - 12 : Math.max(12, vh - ch - 12));
  const cl = Math.min(Math.max(12, left + w / 2 - cw / 2), vw - cw - 12);
  card.style.top = ct + 'px'; card.style.left = cl + 'px';
}
function runTour(k, steps, rootEl, onDone) {
  tourEnd();
  const list = steps.filter(s => { const t = rootEl.querySelector(s[0]); return t && t.getClientRects().length; });
  if (!list.length) { if (onDone) onDone(); return; }
  let i = 0;
  tourEl = el('div'); tourEl.id = 'fftour'; tourEl.setAttribute('role', 'dialog'); tourEl.setAttribute('aria-label', 'How it works');
  const hole = el('div', 'tth'), card = el('div', 'ttc'), num = el('p', 'ttn'), ti = el('p', 'ttt'), tx = el('p', 'ttx'), row = el('div', 'ttr');
  const finish = () => { lsSet('ffsl-tour-' + k, '1'); tourEnd(); if (onDone) onDone(); };
  const show = () => {
    const s = list[i]; tourCur = rootEl.querySelector(s[0]);
    num.textContent = (i + 1) + ' of ' + list.length; ti.textContent = s[1]; tx.textContent = s[2];
    nx.textContent = i === list.length - 1 ? 'Got it' : 'Next';
    skip.style.visibility = i === list.length - 1 ? 'hidden' : '';
    tourCur.scrollIntoView({ block: 'center', behavior: 'auto' });
    setTimeout(tourPos, 60); nx.focus();
  };
  const skip = btn('tts', 'Skip', finish), nx = btn('ttb', 'Next', () => { i++; if (lt(i, list.length)) show(); else finish(); });
  add(row, skip, nx); add(card, num, ti, tx, row); add(tourEl, hole, card); document.body.appendChild(tourEl);
  tourEl.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); finish(); } });
  window.addEventListener('resize', tourPos);
  show();
}
function playerTour() {
  const was = S.pRun; S.pRun = false; sStop(); if (curVid) curVid.pause(); updClock();
  runTour('player', TOUR_PLAYER, playerBox, () => { if (was && S.pOn) { S.pRun = true; rVoiceIdx = -1; renderPlayer(); } });
}
