import { kindOf, skipDir, cleanSettings, inSchedule, isRecent, isToday, isSeason, Picker, mergeIndex, dateFromName, exifDate, exifInfo, takenLabel, comfort, sunTimes, moon, okFeedUrl, cleanReading, fmtTime, fmtDay, folders, pickFx, dayKind, cleanHistory, historySpan, graphData, usableFaces, breakFaces } from './logic.js';
import { Clock } from './clock.js';
import { placeName } from './places.js';

const VERSION = '1.7';
const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const READ_TIMEOUT = 60000, RESCAN_MS = 3 * 3600e3, RETRY_MS = 60000, PRELOAD_MAX = 150 * 1048576, HIST_MAX = 51;

/* ---- 保存（このChromebookの中だけ） ---- */
const db = new Promise((ok, ng) => {
  const r = indexedDB.open('photo-frame', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error);
});
const kv = async (mode, f) => { const d = await db; return new Promise((ok, ng) => { const t = d.transaction('kv', mode), q = f(t.objectStore('kv')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => ng(t.error); }); };
const load = k => kv('readonly', s => s.get(k));
const save = (k, v) => kv('readwrite', s => s.put(v, k));

let S; try { S = cleanSettings(JSON.parse(localStorage.getItem('settings') || 'null')); } catch { S = cleanSettings(null); }

/* ---- 状態 ---- */
let root = null, allowed = false, index = null, partial = null;
let scanning = false, scanGen = 0, lastScan = 0, unsupported = 0;
let failRun = 0, netDownUntil = 0, override = null, paused = false;
// 再生の履歴。cur=表示中の位置、goal=次に出したい位置（hist.length なら新しい1枚）
let hist = [], cur = -1, goal = 0, tapAt = 0, auto = false;
let current = null, dirCache = new Map();
const bad = new Set(), picker = new Picker();

const withTimeout = (p, ms = READ_TIMEOUT) => { let t; return Promise.race([p, new Promise((_, ng) => { t = setTimeout(() => ng(new Error('timeout')), ms); })]).finally(() => clearTimeout(t)); };

/* ---- 写真の一覧づくり ---- */
async function walk(dir, path, out, failed, gen) {
  const subs = [];
  try {
    const it = dir.entries();
    for (;;) {
      const r = await withTimeout(it.next());
      if (r.done) break;
      if (gen !== scanGen) return;
      const [name, h] = r.value, p = path ? path + '/' + name : name;
      if (h.kind === 'directory') { if (S.sub && !skipDir(name)) subs.push([h, p]); continue; }
      const k = kindOf(name);
      if (k === 'x') out.x++; else if (k) out.items.push({ p, k });
    }
  } catch { failed.push(path); }
  for (const [h, p] of subs) { if (gen !== scanGen) return; await walk(h, p, out, failed, gen); }
}
async function scan() {
  if (!root || !allowed || scanning) return;
  scanning = true; const gen = scanGen;
  const out = { items: [], x: 0 }, failed = [];
  if (!index) partial = out.items;
  try {
    await walk(root, '', out, failed, gen);
    if (gen !== scanGen) return;
    lastScan = Date.now();
    // 接続切れで空に見えたときは、前の一覧を消さない
    if (failed.includes('') || (!out.items.length && index && index.items.length)) { goDown(); return; }
    unsupported = out.x;
    index = mergeIndex(index, out.items, failed, Date.now());
    partial = null; picker.reset(); groupAt = 0;
    await save('index', index);
    readDates(gen);
  } finally { scanning = false; if (gen === scanGen) partial = null; else setTimeout(scan, 0); status(); }
}
// 更新日時と撮影日は1件ずつ読む必要があるので、再生しながら裏で少しずつ
let dating = 0, datingLeft = 0;
async function readInfo(it) {
  if (it.d === undefined) { const d = dateFromName(it.p.split('/').pop()); if (d || it.k === 'v' || !/\.jpe?g$/i.test(it.p)) it.d = d; }
  const f = await openFile(it.p);
  if (it.d === undefined) it.d = exifDate(await withTimeout(f.slice(0, 65536).arrayBuffer()));
  it.m = f.lastModified || 1;
}
async function readDates(gen) {
  if (dating === gen + 1) return; dating = gen + 1;
  const todo = Picker.shuffle(index.items.filter(i => !i.m || i.d === undefined), Math.random), mine = index; let n = 0;
  const worker = async () => {
    while (todo.length && gen === scanGen && !(Date.now() < netDownUntil)) {
      const it = todo.pop(); datingLeft = todo.length;
      try { await readInfo(it); } catch { /* 次の探し直しで再挑戦 */ }
      if (++n % 500 === 0 && index === mine) { groupAt = 0; await save('index', index); status(); }
    }
  };
  try { await Promise.all([worker(), worker()]); if (gen === scanGen) { groupAt = 0; await save('index', index); } } finally { if (dating === gen + 1) dating = 0; datingLeft = 0; status(); }
}
// 優先して出す写真のグループ（10分ごと、または日付が変わったら作り直す）
let groups = [], groupAt = 0, groupDay = 0;
function getGroups() {
  const now = new Date(), t = now.getTime();
  if (t - groupAt > 600e3 || groupDay !== now.getDate()) {
    const a = index ? index.items : [], g = (key, on, every, f) => ({ key, every, list: on ? a.filter(f) : [] });
    groups = [g('today', S.onThisDay, 3, i => isToday(i, now)), g('recent', S.recentEvery > 0, S.recentEvery, i => isRecent(i, t, S.recentDays)), g('season', S.season, 3, i => isSeason(i, now))];
    groupAt = t; groupDay = now.getDate(); for (const k of ['today', 'recent', 'season']) delete picker.decks[k];
  }
  return groups;
}

/* ---- ファイルを開く（読み取りだけ） ---- */
async function openFile(path) {
  const parts = path.split('/'), name = parts.pop(); let d = root, key = '';
  for (const s of parts) {
    key += '/' + s;
    let n = dirCache.get(key);
    if (!n) { n = await withTimeout(d.getDirectoryHandle(s)); dirCache.set(key, n); }
    d = n;
  }
  return withTimeout((await withTimeout(d.getFileHandle(name))).getFile());
}
const readable = async f => { try { await withTimeout(f.slice(0, 1024).arrayBuffer(), 15000); return true; } catch { return false; } };

async function prepare(it) {
  const f = await openFile(it.p);
  let blob = f, el, ok, gps = null, title = '', date = dateFromName(it.p.split('/').pop());
  if (it.k === 'v' && S.preload && f.size <= PRELOAD_MAX) blob = new Blob([await withTimeout(f.arrayBuffer())], { type: f.type });
  const url = URL.createObjectURL(blob);
  try {
    if (it.k === 'i') {
      el = new Image(); el.src = url;
      if (/\.jpe?g$/i.test(it.p)) { const x = exifInfo(await withTimeout(f.slice(0, 65536).arrayBuffer())); date = x.d || date; gps = x.gps; title = x.title; if (it.d !== undefined && date) it.d = date; }   // あとから直した撮影日も、一覧に反映する
      ok = withTimeout(el.decode());
    } else {
      el = document.createElement('video'); el.muted = !S.sound; el.playsInline = true; el.preload = 'auto';
      ok = withTimeout(new Promise((y, n) => { el.onloadeddata = y; el.onerror = () => n(new Error('decode')); }));
      el.src = url;
      ok = ok.then(() => { if (!el.videoWidth) throw new Error('no picture'); });
    }
    await ok;
  } catch (e) {
    drop({ el, url });
    if (e.message !== 'timeout' && await readable(f)) { e.format = true; }
    throw e;
  }
  const m = { it, el, url, date, title, place: '' };
  if (gps && S.place) placeName(...gps).then(x => { m.place = x; if (current === m) labels(); }).catch(() => {});
  return m;
}
function drop(m) {
  if (!m) return;
  if (m.el instanceof HTMLVideoElement) { m.el.onerror = null; m.el.pause(); m.el.removeAttribute('src'); m.el.load(); }
  if (m.zoom) m.zoom.cancel();
  if (m.box) m.box.remove();
  URL.revokeObjectURL(m.url);
}
// つながらない間は時計にして、1分後につなぎ直し＋探し直しをする
function goDown() { failRun = 0; netDownUntil = Date.now() + RETRY_MS; lastScan = 0; dirCache.clear(); }
async function rootAlive() { try { return !(await withTimeout(root.entries().next(), 20000)).done; } catch { return false; } }
// 開けなかったとき。続けてよければ true、つながらなければ false
async function handleFail(it, e) {
  if (e.format) { bad.add(it.p); status(); return true; }
  dirCache.clear();
  if (!await rootAlive()) { goDown(); return false; }
  if (e.name === 'NotFoundError') { if (index) index.items = index.items.filter(x => x !== it); picker.reset(); groupAt = 0; return true; }  // 消された写真
  if (++failRun >= 3) { goDown(); return false; }
  return true;
}
async function getNext(alive) {
  for (let tries = 0; tries < 30 && alive(); tries++) {
    const pool = index ? index.items : partial || [];
    const it = picker.next(pool, index ? getGroups() : []);
    if (!it) return null;
    if (bad.has(it.p)) continue;
    try { const m = await prepare(it); failRun = 0; return m; }
    catch (e) { if (!await handleFail(it, e)) return null; }
  }
  return null;
}

/* ---- 表示 ---- */
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const FX = {
  fade: (o, n) => [n.animate([{ opacity: 0 }, { opacity: 1 }], o)],
  black: (o, n, p) => [n.animate([{ opacity: 0 }, { opacity: 0, offset: .5 }, { opacity: 1 }], { ...o, duration: o.duration * 1.4 }), p && p.animate([{ opacity: 1 }, { opacity: 0, offset: .45 }, { opacity: 0 }], { ...o, duration: o.duration * 1.4 })],
  grow: (o, n, p) => [n.animate([{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], o), p && p.animate([{ transform: 'none' }, { transform: 'scale(1.08)' }], o)],
  slide: (o, n, p) => [n.animate([{ transform: 'translateX(100%)' }, { transform: 'none' }], o), p && p.animate([{ transform: 'none' }, { transform: 'translateX(-100%)' }], o)]
};
function show(m, quick) {
  const old = current, video = x => x && x.it.k === 'v'; current = m;
  m.box = document.createElement('div'); m.box.className = 'slide'; m.el.className = S.fit; m.box.append(m.el); $('stage').append(m.box);
  const name = quick ? 'fade' : pickFx(S.fx, video(m) || video(old), calm.matches), o = { duration: quick ? 300 : 1200, easing: 'ease-in-out', fill: 'both' };
  if (S.zoom && !video(m) && !calm.matches) m.zoom = m.el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }], { duration: S.photoSec * 1000 + 1500, easing: 'linear', fill: 'both' });
  const run = FX[name](o, m.box, old && old.box);
  m.box.dataset.fx = name;
  if (old) { if (old.el.pause) old.el.pause(); setTimeout(() => drop(old), run[0].effect.getTiming().duration + 100); }
  labels();
  tick();
}
function labels() {
  const m = current, put = (id, on, t) => { $(id).textContent = t; $(id).hidden = !on || !t; };
  const f = m ? folders(m.it.p) : [];
  put('folder', S.showFolder && m, f.join(' / '));
  // 長いときは前のほうを省いて、一番下のフォルダ名を残す
  for (let i = 1; i < f.length && !$('folder').hidden && $('folder').scrollWidth > $('folder').clientWidth; i++) $('folder').textContent = '… / ' + f.slice(i).join(' / ');
  put('title', S.title && m, m ? m.title : '');
  put('place', S.place && m, m ? m.place : '');
  put('taken', m, m ? takenLabel(m.date, new Date(), S) : '');
  const r = reading();
  put('room', m && S.tempPlay && feed, r ? `室温 ${r.t}℃　湿度 ${r.h}%` : '');
  $('path').textContent = m ? m.it.p.split('/').join(' / ') : '';
}
function clear() { drop(current); current = null; $('stage').replaceChildren(); labels(); }
const clock = new Clock($('cbox'));
let skyAt = '', sky = null;
function getSky(d) {
  const k = [d.getHours(), d.getDate(), S.lat, S.lon].join();
  if (k !== skyAt) { const s = sunTimes(d, S.lat, S.lon), f = x => x ? fmtTime(x) : '--'; sky = { ...moon(d), rise: f(s.rise), set: f(s.set) }; skyAt = k; }
  return sky;
}
// 時計の画面を○秒ごとに順番に出す
let face = '', faceAt = 0, swap = null, graphKey = '', graphs = null;
const nowFaces = () => usableFaces(S.faces, !!(feed && reading().raw), feed ? historySpan(hist6, new Date()) : 0);
function setFace(f) {
  faceAt = Date.now(); if (f === face) return;
  const first = !face || !wasClock || calm.matches;
  if (swap) { swap.cancel(); swap = null; }
  if (first) { face = f; return; }
  const a = swap = $('cbox').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, easing: 'ease-in', fill: 'forwards' });
  a.onfinish = () => { face = f; drawClock(false); a.cancel(); swap = null; $('cbox').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, easing: 'ease-out' }); };
}
function stepFace(n) { const a = nowFaces(); if (a.length < 2) return false; if (!swap) { setFace(a[(a.indexOf(face) + n + a.length) % a.length]); if (!swap) tick(); } return true; }
function drawClock(move) {
  const d = new Date(), r = reading(), old = 'ABC'.includes(face), on = !old || (feed && S.tempClock), mon = face[0] === 'K' ? +face[1] : 0;
  if (mon) { const k = mon + d.toDateString() + histAt + ':' + (hist6 || []).length; if (k !== graphKey) { graphKey = k; graphs = graphData(hist6, mon, d); } }
  clock.render({ style: face, dim: S.clockDim, now: d, temp: on ? r : null, t: r.t, h: r.h, raw: feed ? r.raw : null, comfort: on && S.comfort && feed && r.raw ? comfort(r.raw.t, r.raw.h) : null, sky: old && S.sky ? getSky(d) : null,
    colorH: S.colorH, colorI: S.colorI, smooth: S.smooth, graph: graphs, graphAt: graphKey }, move);
}
// 再生の合間に、時計・温湿度計・グラフを差し込む
let brk = null, brkAt = Date.now(), brkTurn = 0;
const breakList = () => breakFaces(S, !!(feed && reading().raw), feed ? historySpan(hist6, new Date()) : 0, brkTurn);
const breakDue = () => S.brk && Date.now() - brkAt >= S.brkMin * 60e3 && breakList().length > 0;
async function runBreak(ok) {
  const list = breakList(), me = brk = { end: false };
  brkTurn++;
  if (current && current.el.pause) current.el.pause();   // 終わった動画の続きの音を止める
  try {
    for (let i = 0; i < list.length; i++) {
      if (i) setFace(list[i]); else { if (swap) { swap.cancel(); swap = null; } face = list[0]; showClock(true); }
      let ms = S.brkSec * 1000, t = performance.now();
      while (ms > 0) { await sleep(50); if (me.end || !ok()) return; const n = performance.now(); if (!paused) ms -= n - t; t = n; }
    }
  } finally { brk = null; brkAt = Date.now(); faceAt = Date.now(); }
}
let wasClock = false;
function tick() {
  const d = new Date(), on = !$('clock').hidden;
  $('now').textContent = `${fmtDay(d)} ${fmtTime(d)}`; $('now').hidden = !S.showNow || !current;
  if (on) {
    const a = brk ? [face] : nowFaces(), i = a.indexOf(face);
    if (!swap && (i < 0 || (a.length > 1 && Date.now() - faceAt >= S.faceSec * 1000))) setFace(i < 0 ? a[0] : a[(i + 1) % a.length]);
    drawClock(wasClock);
    // 焼き付き防止：1分ごとに少しずつ位置をずらす
    const m = d.getHours() * 60 + d.getMinutes();
    $('cbox').style.transform = `translate(${(m * 7 % 25) - 12}px, ${(m * 11 % 17) - 8}px)`;
  }
  wasClock = on;
}

/* ---- 温湿度（自分のGASから受け取るだけ） ---- */
let feed = null, room = null, feedErr = '', hist6 = null, histAt = 0;   // hist6：日ごとの最低・最高・平均（約6か月分）
function reading() {
  const ok = room && Math.abs(Date.now() - room.at) < 30 * 60e3;   // 古い値は出さない
  return ok ? { t: room.t.toFixed(1), h: String(Math.round(room.h)), raw: room } : { t: '--', h: '--', raw: null };
}
async function fetchRoom() {
  if (!feed) return false;
  const more = Date.now() - histAt > 3600e3;   // グラフの記録は1時間ごと
  try {
    const r = await withTimeout(fetch(feed.url, { method: 'POST', body: JSON.stringify(more ? { key: feed.key, days: true } : { key: feed.key }), credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' }), 30000);
    const o = JSON.parse((await withTimeout(r.text(), 30000)).slice(0, 20000));
    if (!o.ok) { feedErr = o.error === 'key' ? '合言葉が違います' : 'まだ温湿度を読めていません（GASの setup を実行してください）'; return false; }
    const v = cleanReading(o); if (!v) { feedErr = '温湿度の値が正しくありません'; return false; }
    const days = more ? cleanHistory(o.days) : null;
    if (days) { hist6 = days; histAt = Date.now(); save('hist', days).catch(() => {}); }
    room = v; feedErr = Date.now() - v.at > 30 * 60e3 ? '値が30分以上古いままです' : ''; labels(); tick(); return true;
  } catch { feedErr = 'GASにつながりません。URLと、デプロイの「アクセスできるユーザー：全員」を確かめてください'; return false; }
}

function wantPlay() {
  const sch = inSchedule(new Date(), S);
  if (override && override.sch !== sch) override = null;   // 次の切り替え時刻で通常に戻る
  return override ? override.play : sch;
}
const canPlay = () => root && allowed && Date.now() >= netDownUntil && (index || partial);
function clockMsg() {
  if (!root) return '画面の真ん中を2秒長押しして「設定」から、写真のフォルダを選んでください';
  if (!allowed) return '画面を押すと、写真のフォルダにつなぎ直します';
  if (!wantPlay() || brk) return '';
  if (Date.now() < netDownUntil) return 'LANDISKにつながりません。1分ごとに自動でつなぎ直します';
  if (scanning) return '写真を探しています…';
  return index && index.items.every(i => bad.has(i.p)) ? 'このフォルダには、映せる写真・動画がありません' : '写真を読み込んでいます…';
}
let fade = null;
function showClock(on, soft) {
  if (fade) { fade.cancel(); fade = null; if (!on) $('clock').hidden = true; }
  if (!on && soft && !calm.matches) {   // 差し込みの終わりは、次の写真の上でゆっくり消す
    document.body.dataset.mode = 'play';
    const a = fade = $('clock').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 800, fill: 'forwards' });
    a.onfinish = () => { $('clock').hidden = true; a.cancel(); fade = null; };
    return;
  }
  const was = !$('clock').hidden, msg = on ? clockMsg() : '';
  $('clock').hidden = !on; $('msg').textContent = msg; $('msg').hidden = !msg; $('clock').classList.toggle('hasmsg', !!msg);
  document.body.dataset.mode = on ? 'clock' : 'play';
  if (on && !was) { wasClock = false; tick(); }
}

async function loop() {
  let ahead = null, gen = -1;   // ahead: 裏で用意している「次の新しい1枚」
  const discard = () => { if (ahead) ahead.then(m => m && drop(m)); ahead = null; };
  const settled = () => performance.now() - tapAt > 400;   // 続けてタップしている間は待つ
  for (;;) {
    try {
      if (gen !== scanGen) { discard(); gen = scanGen; hist = []; cur = -1; goal = 0; }
      if (!wantPlay() || !canPlay()) { discard(); clear(); brkAt = Date.now(); paused = false; cur = -1; goal = hist.length; showClock(true); await sleep(500); continue; }
      const g = gen, alive = () => wantPlay() && canPlay() && g === scanGen;
      const startAhead = () => { if (!ahead) ahead = getNext(alive).catch(() => null); };
      if (!current) showClock(true);
      const want = goal, isNew = want >= hist.length, it = isNew ? null : hist[want];
      let m = null, err = null, done = false, p;
      if (isNew) { startAhead(); p = ahead; } else p = prepare(it);
      p.then(x => { m = x; }, e => { err = e; }).finally(() => { done = true; });
      while (!done && alive() && goal === want) await sleep(50);
      const br = !!(m && current && auto && alive() && goal === want && breakDue());
      if (br) await runBreak(() => alive() && goal === want);
      if (!alive() || goal !== want) {
        if (br && alive()) showClock(false);
        if (!isNew) p.then(x => drop(x), () => {});
        if (alive() && goal === cur && current) await hold(alive, settled);
        continue;
      }
      if (isNew) {
        ahead = null;
        if (!m) { if (current && !(index || partial).length) clear(); await sleep(1000); continue; }
        hist.push(m.it); if (hist.length > HIST_MAX) hist.shift();
        goal = hist.length - 1;
      } else if (err) {
        // 消された・開けないものは履歴から外して、同じ向きの隣へ
        hist.splice(want, 1); if (want < cur) { cur--; goal = Math.max(0, want - 1); } else goal = want;
        await handleFail(it, err); if (goal === cur && current) await hold(alive, settled); continue;
      }
      const quick = !!current && !auto;   // タップで動かしたときは短く
      cur = goal; auto = false; show(m, quick); showClock(false, br); left = null; startAhead();
      await hold(alive, settled);
    } catch (e) { console.error(e); await sleep(1000); }
  }
}
// 今の1枚を、決めた秒数だけ出しておく
let left = null;
async function hold(alive, settled) {
  const m = current, v = m.it.k === 'v' ? m.el : null;
  if (!left) {
    left = { ms: (v ? S.videoSec : S.photoSec) * 1000, wait: 20000, started: !v, ended: false };
    const q = left;
    if (v) {
      v.onended = v.onerror = () => { q.ended = true; };
      v.onplaying = () => { q.started = true; };
      v.play().catch(() => { v.muted = true; v.play().catch(e => { if (e.name !== 'AbortError') q.ended = true; }); });
    }
  }
  const q = left; let t = performance.now(), wasPaused = false;
  while (alive()) {
    if (goal !== cur) { if (settled()) return; }
    else if (q.ended || q.ms <= 0 || q.wait <= 0) { goal = cur + 1; auto = true; return; }
    await sleep(50);
    const n = performance.now(), dt = n - t; t = n;
    if (paused !== wasPaused) { wasPaused = paused; if (v) paused ? v.pause() : v.play().catch(() => {}); if (m.zoom) paused ? m.zoom.pause() : m.zoom.play(); }
    if (paused) continue;
    if (q.started) q.ms -= dt; else q.wait -= dt;
  }
}
let toastTimer;
function say(t, ms = 1400) { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, ms); }
function step(n) {
  if (!current) return;
  const from = auto ? cur : goal;   // 自動で次へ移る途中なら、今見えている写真から数える
  const g = Math.min(hist.length, Math.max(0, from + n)), same = g === from; goal = g; auto = false; tapAt = performance.now();
  const back = hist.length - 1 - goal;
  say(same && n < 0 ? 'これより前はありません' : back > 0 ? `${back}枚前` : back === 0 ? '最新' : '次へ');
}

/* ---- 画面を消さない ---- */
let lock = null;
async function keepOn() {
  if (document.visibilityState !== 'visible' || (lock && !lock.released) || !navigator.wakeLock) return;
  try { lock = await navigator.wakeLock.request('screen'); } catch { lock = null; }
}
document.addEventListener('visibilitychange', keepOn);

/* ---- フォルダの許可 ---- */
async function checkAllowed(ask) {
  if (!root) return false;
  const o = { mode: 'read' };
  let st = await root.queryPermission(o);
  if (st !== 'granted' && ask) st = await root.requestPermission(o);
  const was = allowed; allowed = st === 'granted';
  if (allowed && !was) { netDownUntil = 0; scan(); }
  return allowed;
}
async function chooseFolder() {
  if (!window.showDirectoryPicker) { $('st').textContent = 'このブラウザではフォルダを選べません。ChromebookのChromeで開いてください。'; return; }
  let h; try { h = await showDirectoryPicker({ mode: 'read', id: 'photos' }); } catch (e) { if (e.name !== 'AbortError') $('st').textContent = 'フォルダを開けませんでした（' + e.name + '）'; return; }
  root = h; allowed = true;
  restart(); await save('dir', h); status();
}
function restart() {
  scanGen++; index = null; partial = null; bad.clear(); dirCache.clear(); picker.reset(); groupAt = 0; netDownUntil = 0;
  save('index', null).catch(() => {}); if (!scanning) scan();
}

/* ---- 操作バー ---- */
let barTimer;
const bar = on => { $('bar').hidden = !on; document.body.classList.toggle('active', on); clearTimeout(barTimer); if (on) { barLabels(); barTimer = setTimeout(() => bar(false), 6000); } };
function barLabels() {
  $('bPause').textContent = paused ? '再生を続ける' : '一時停止';
  $('bPause').disabled = $('bPrev').disabled = $('bNext').disabled = !current;
  $('bMode').textContent = wantPlay() ? '時計にする' : '今だけ再生';
}
// チャイルドロック：操作バー（設定の入口）は、真ん中を2秒押し続けたときだけ開く
const HOLD_MS = 2000;
let press = null, swallow = false;
const third = x => x < innerWidth / 3 ? -1 : x > innerWidth * 2 / 3 ? 1 : 0;
function endPress() { if (!press) return; clearTimeout(press.t1); clearTimeout(press.t2); press = null; }
$('screen').addEventListener('pointerdown', e => {
  swallow = false;
  if (press || !e.isPrimary) { endPress(); return; }   // 2本指は長押しにしない
  if (e.button !== 0 || third(e.clientX) || !$('bar').hidden) return;
  press = { x: e.clientX, y: e.clientY,
    t1: setTimeout(() => say('そのまま押し続けてください', HOLD_MS), 500),
    t2: setTimeout(() => { endPress(); swallow = true; $('toast').hidden = true; bar(true); }, HOLD_MS) };
});
addEventListener('pointermove', e => { if (press && e.isPrimary && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 40) endPress(); });
for (const k of ['pointerup', 'pointercancel', 'blur']) addEventListener(k, endPress);
$('screen').addEventListener('contextmenu', e => e.preventDefault());
$('screen').addEventListener('click', async e => {
  if (swallow) { swallow = false; return; }   // 長押しで開いた直後に指を離した分
  if (!$('bar').hidden) { bar(false); return; }
  if (root && !allowed) { try { if (await checkAllowed(true)) return; } catch { /* 下の案内を出す */ } }
  // 左3分の1で戻る・右3分の1で進む（時計のときは前・次の画面）
  const n = third(e.clientX);
  if (n && brk) { brk.end = true; return; }   // 差し込みの途中なら、写真に戻る
  if (n && current && ($('clock').hidden || fade)) { step(n); return; }
  if (n && !$('clock').hidden && $('msg').hidden && stepFace(n)) return;
  say('真ん中を2秒長押しすると、メニューが開きます', 2000);
});
$('bPause').onclick = () => { paused = !paused; bar(true); };
$('bPrev').onclick = () => { step(-1); bar(true); };
$('bNext').onclick = () => { paused = false; step(1); bar(true); };
$('bMode').onclick = () => { const p = !wantPlay(); paused = false; override = { play: p, sch: inSchedule(new Date(), S) }; bar(true); };
$('bFull').onclick = () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}); bar(true); };
$('bSet').onclick = () => { bar(false); fill(); status(); $('test').textContent = ''; $('roomSt').textContent = feed ? '登録済み' : '未登録'; $('dlg').showModal(); };
document.addEventListener('keydown', e => {
  if ($('dlg').open) return;
  if (brk && e.key.startsWith('Arrow')) { brk.end = true; return; }
  if (e.key === 'ArrowRight') step(1);
  else if (e.key === 'ArrowLeft') step(-1);
  else if (e.key === ' ' && e.target === document.body) { e.preventDefault(); if (!current) return; paused = !paused; say(paused ? '一時停止' : '再生を続けます'); if (!$('bar').hidden) bar(true); }
});

/* ---- 設定画面 ---- */
const F = $('form');
const CHECKS = ['sub', 'sound', 'preload', 'showFolder', 'showNow', 'showDate', 'title', 'place', 'ago', 'onThisDay', 'season', 'comfort', 'sky', 'tempPlay', 'tempClock', 'zoom', 'smooth', 'brk', 'brkClock', 'brkTemp', 'brkGraph'], VALS = ['photoSec', 'videoSec', 'fit', 'recentDays', 'recentEvery', 'clockDim', 'faceSec', 'brkMin', 'brkSec', 'colorH', 'colorI', 'lat', 'lon', 'fx'];
const DAYS = [[1, '月'], [2, '火'], [3, '水'], [4, '木'], [5, '金'], [6, '土'], [0, '日'], [7, '祝']];
const inp = (d, i, j) => F.elements[`w${d}${i}${j}`], getDay = d => [0, 1, 2].map(i => [inp(d, i, 0).value, inp(d, i, 1).value]);
const setDay = (d, a) => { a.forEach((r, i) => r.forEach((v, j) => { inp(d, i, j).value = v; })); summary(d); };
const clockText = v => v.replace(/^0/, '');
function summary(d) { const t = getDay(d).filter(r => r[0] && r[1]).map(r => r[0] === r[1] ? '一日中' : clockText(r[0]) + '〜' + clockText(r[1])); $('sum' + d).textContent = t.join('　') || '再生しない（時計だけ）'; }
for (const [d, name] of DAYS) {
  const box = document.createElement('details'), head = document.createElement('summary'), b = document.createElement('b'), t = document.createElement('span');
  b.textContent = name; b.className = 'd' + d; t.id = 'sum' + d; head.append(b, t); box.append(head); box.id = 'day' + d;
  for (let i = 0; i < 3; i++) {
    const row = document.createElement('div'); row.className = 'range';
    const mk = j => { const x = document.createElement('input'); x.type = 'time'; x.name = `w${d}${i}${j}`; x.setAttribute('aria-label', `${name} ${i + 1}つ目の${j ? '終わり' : '始まり'}`); x.oninput = () => summary(d); return x; };
    const c = document.createElement('button'); c.type = 'button'; c.textContent = '消す';
    const a = mk(0), z = mk(1); c.onclick = () => { a.value = z.value = ''; summary(d); };
    row.append(a, '〜', z, c); box.append(row);
  }
  $('week').append(box);
}
const copyDay = (from, to) => { const a = getDay(from); for (const d of to) setDay(d, a); };
$('cpWeek').onclick = () => copyDay(1, [2, 3, 4, 5]);
$('cpEnd').onclick = () => copyDay(6, [0, 7]);
function fill() {
  for (const k of CHECKS) F.elements[k].checked = S[k];
  for (const k of VALS) F.elements[k].value = S[k];
  for (const x of F.querySelectorAll('[name=face]')) x.checked = S.faces.includes(x.value);
  S.week.forEach((a, d) => setDay(d, a));
  const k = dayKind(new Date()); $('today').textContent = `今日は「${DAYS.find(x => x[0] === k)[1]}」の時刻で動きます。`;
  $('err').textContent = '';
}
F.addEventListener('submit', e => {
  e.preventDefault();
  const o = {};
  for (const k of CHECKS) o[k] = F.elements[k].checked;
  for (const k of VALS) o[k] = F.elements[k].value;
  o.faces = [...F.querySelectorAll('[name=face]:checked')].map(x => x.value);
  if (!o.faces.length) { $('faces').scrollIntoView({ block: 'center' }); $('err').textContent = '時計の画面を1つ以上選んでください'; return; }
  if (o.brk && !o.brkClock && !o.brkTemp && !o.brkGraph) { F.elements.brk.scrollIntoView({ block: 'center' }); $('err').textContent = '合間に差し込むものを1つ以上選んでください'; return; }
  o.week = [0, 1, 2, 3, 4, 5, 6, 7].map(getDay);
  for (const [d, name] of DAYS) if (o.week[d].some(r => !r[0] !== !r[1])) { $('day' + d).open = true; $('day' + d).scrollIntoView({ block: 'center' }); $('err').textContent = `「${name}」の再生時刻は、始まりと終わりの両方を入れてください`; return; }
  const sub = S.sub, was = JSON.stringify(S.week); S = cleanSettings(o);
  localStorage.setItem('settings', JSON.stringify(S));
  groupAt = 0; if (was !== JSON.stringify(S.week)) override = null; look();
  if (S.sub !== sub && root) restart();
  $('dlg').close();
});
$('bCancel').onclick = () => $('dlg').close();
$('bDir').onclick = chooseFolder;
$('bScan').onclick = async () => { if (await checkAllowed(true).catch(() => false)) { netDownUntil = 0; bad.clear(); dirCache.clear(); scan(); status(); } };
function look() { document.body.dataset.dim = S.clockDim; wasClock = false; if (current) { current.el.className = S.fit; if (!S.zoom && current.zoom) { current.zoom.cancel(); current.zoom = null; } } labels(); tick(); }
function status() {
  $('dir').textContent = root ? root.name : '未選択';
  const it = index ? index.items : partial;
  const p = [];
  if (it) { const v = it.filter(i => i.k === 'v').length; p.push(`写真 ${it.length - v}枚・動画 ${v}本`); }
  if (index) p.push(...getGroups().filter(g => g.list.length).map(g => ({ today: '今日の思い出', recent: '最近のもの', season: '季節のもの' })[g.key] + ` ${g.list.length}件`));
  if (scanning) p.push('探しています…'); else if (dating) p.push(`撮影日を確認中（あと${datingLeft}件）`);
  if (unsupported) p.push(`映せない形式（HEICなど） ${unsupported}件`);
  if (bad.size) p.push(`開けなかったもの ${bad.size}件`);
  if (root && !allowed) p.push('フォルダの許可が必要です（「探し直す」を押す）');
  $('st').textContent = p.join('／');
}
$('bTest').onclick = async () => {
  const T = $('test'), L = [], say = s => { L.push(s); T.textContent = L.join('\n'); };
  if (!await checkAllowed(true).catch(() => false)) { T.textContent = '先にフォルダを選んでください'; return; }
  T.textContent = '確認中…（1分ほどかかることがあります）'; $('bTest').disabled = true;
  try {
    let t = performance.now(), n = 0;
    for await (const _ of root.entries()) { if (++n >= 200) break; }
    say(`フォルダを開く：${((performance.now() - t) / 1000).toFixed(1)}秒（${n}件まで確認）`);
    const items = index ? index.items : [...(partial || [])];
    const ph = Picker.shuffle(items.filter(i => i.k === 'i'), Math.random).slice(0, 3);
    let sum = 0, c = 0;
    for (const i of ph) { t = performance.now(); try { drop(await prepare(i)); sum += performance.now() - t; c++; } catch { say('写真を1枚、開けませんでした'); } }
    if (c) { const s = sum / c / 1000; say(`写真を開く：平均 ${s.toFixed(1)}秒 → ${s < S.photoSec * 0.7 ? '問題ありません' : '遅めです。写真の秒数を長くしてください'}`); }
    const vs = Picker.shuffle(items.filter(i => i.k === 'v'), Math.random)[0];
    if (vs) {
      const f = await openFile(vs.p), size = Math.min(f.size, 30 * 1048576); t = performance.now();
      await withTimeout(f.slice(0, size).arrayBuffer());
      const mb = size * 8 / 1e6 / ((performance.now() - t) / 1000);
      say(`動画の読み込み：${mb.toFixed(0)} Mbps → ${mb > 40 ? '問題ありません' : mb > 15 ? 'フルHDなら大丈夫、4Kは止まるかもしれません' : '遅めです。「先に読み込む」をオンにしてください'}`);
    }
    if (!items.length) say('写真がまだ見つかっていません。少し待ってからもう一度押してください');
  } catch (e) { say('読めませんでした（' + e.name + '）。「ファイル」アプリでLANDISKが開けるか確かめてください'); }
  $('bTest').disabled = false;
};

$('bRoom').onclick = async () => {
  const url = $('feedUrl').value.trim(), key = $('feedKey').value.trim(), T = $('roomSt');
  if (url || key) {
    if (!okFeedUrl(url)) { T.textContent = 'URLは https://script.google.com/ で始まり /exec で終わるものを入れてください'; return; }
    if (!/^[\w-]{20,100}$/.test(key)) { T.textContent = '合言葉は、GASのログに出た pfs_ で始まる文字を入れてください'; return; }
  } else if (!feed) { T.textContent = 'URLと合言葉を入れてください'; return; }
  const old = feed; if (url) feed = { url, key };
  histAt = 0;
  T.textContent = '確認中…'; $('bRoom').disabled = true;
  const ok = await fetchRoom(); $('bRoom').disabled = false;
  if (!ok) { T.textContent = feedErr; feed = old; return; }
  if (url) { await save('feed', feed); $('feedUrl').value = $('feedKey').value = ''; }
  T.textContent = `登録済み：室温 ${room.t.toFixed(1)}℃　湿度 ${Math.round(room.h)}%` + (feedErr ? `（${feedErr}）` : '') + (histAt ? `\nグラフの記録：${hist6.length}日分` : '\nグラフには、中継（GAS）の Ver 1.1 が必要です');
};
$('bRoomDel').onclick = async () => { feed = room = hist6 = null; histAt = 0; await save('feed', null); await save('hist', null); $('roomSt').textContent = '登録を消しました'; look(); };

/* ---- 開始 ---- */
$('ver').textContent = 'Ver ' + VERSION;
look(); (function beat() { setTimeout(beat, 1000 - Date.now() % 1000 + 5); tick(); if (current && new Date().getSeconds() === 0) labels(); })(); setInterval(keepOn, 30000); keepOn();
setInterval(() => { if ($('dlg').open) status(); if (allowed && !scanning && Date.now() >= netDownUntil && Date.now() - lastScan > RESCAN_MS) scan(); }, 2000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
setInterval(fetchRoom, 5 * 60e3);
try { feed = await load('feed') || null; if (feed) hist6 = cleanHistory(await load('hist')); fetchRoom(); } catch (e) { console.error(e); }
loop();
try { root = await load('dir') || null; index = await load('index') || null; if (root) await checkAllowed(false); } catch (e) { console.error(e); }
status();
