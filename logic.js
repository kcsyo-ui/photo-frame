// 画面や通信に関係しない計算だけを置くファイル
export const IMG = new Set(['jpg','jpeg','png','webp','gif','bmp','avif','jfif']);
export const VID = new Set(['mp4','m4v','mov','webm']);
export const UNSUPPORTED = new Set(['heic','heif','avi','wmv','mts','m2ts','mpg','mpeg','mkv','3gp','raw','cr2','cr3','nef','arw','dng','tif','tiff']);
const SKIP_DIRS = new Set(['$recycle.bin','system volume information','trashbox','trash','lost+found']);

const WD5 = [['06:30', '08:00'], ['18:00', '22:00'], ['', '']], WE = [['08:00', '22:00'], ['', ''], ['', '']];
export const DEFAULTS = {
  sub: true, photoSec: 10, videoSec: 30, sound: false, preload: true, fit: 'contain',
  recentDays: 30, recentEvery: 3,
  // 0=日 1=月 … 6=土 7=祝
  week: [WE, WD5, WD5, WD5, WD5, WD5, WE, WE], fx: 'auto', zoom: true,
  showFolder: true, showNow: true, showDate: true, clockDim: 'mid', faces: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K1', 'K3', 'K6'], faceSec: 30, colorH: 'orange', colorI: 'black', smooth: true,
  brk: true, brkMin: 10, brkSec: 10, brkClock: true, brkTemp: true, brkGraph: true,
  title: true, place: true, ago: true, onThisDay: true, season: true, comfort: true, sky: true, tempPlay: true, tempClock: true, lat: 35.47, lon: 133.05
};

export function kindOf(name) {
  if (/^(\.|QR_)/i.test(name)) return null;   // QR_：位置のQRコードを写した写真は出さない
  const i = name.lastIndexOf('.');
  if (i < 0) return null;
  const e = name.slice(i + 1).toLowerCase();
  return IMG.has(e) ? 'i' : VID.has(e) ? 'v' : UNSUPPORTED.has(e) ? 'x' : null;
}
export function skipDir(name) {
  return /^[.@#]/.test(name) || SKIP_DIRS.has(name.toLowerCase());
}

const isTime = s => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const num = (v, lo, hi, d) => { const n = Math.round(Number(v)); return v !== '' && v != null && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

// 保存された設定が壊れていても必ず使える形にする
export function cleanSettings(o) {
  const d = DEFAULTS, s = (o && typeof o === 'object') ? o : {};
  const b = k => typeof s[k] === 'boolean' ? s[k] : d[k];
  const one = (k, a) => a.includes(s[k]) ? s[k] : d[k];
  const dec = (k, lo, hi) => { const n = s[k] === '' || s[k] == null ? NaN : Number(s[k]); return n >= lo && n <= hi ? n : d[k]; };
  const ranges = (a, def) => [0, 1, 2].map(i => { const r = (Array.isArray(a) ? a : def)[i]; return Array.isArray(r) && isTime(r[0]) && isTime(r[1]) ? [r[0], r[1]] : ['', '']; });
  // Ver 1.1 までの「平日・土日」は、月〜金と土・日・祝に引き継ぐ
  const from = i => Array.isArray(s.week) ? s.week[i] : i >= 1 && i <= 5 ? s.weekday : s.weekend;
  const faces = d.faces.filter(f => Array.isArray(s.faces) && s.faces.includes(f));
  return {
    sub: b('sub'), photoSec: num(s.photoSec, 3, 3600, d.photoSec), videoSec: num(s.videoSec, 3, 3600, d.videoSec),
    sound: b('sound'), preload: b('preload'), fit: one('fit', ['contain', 'cover']),
    recentDays: num(s.recentDays, 1, 3650, d.recentDays), recentEvery: num(s.recentEvery, 0, 10, d.recentEvery),
    week: d.week.map((def, i) => ranges(from(i), def)), fx: one('fx', ['auto', 'fade', 'black', 'grow', 'slide']), zoom: b('zoom'),
    showFolder: b('showFolder'), showNow: b('showNow'), showDate: b('showDate'),
    clockDim: one('clockDim', ['high', 'mid', 'low']), faces: faces.length ? faces : [...d.faces], faceSec: num(s.faceSec, 5, 3600, d.faceSec),
    colorH: one('colorH', ['orange', 'black', 'khaki']), colorI: one('colorI', ['black', 'navy', 'green']), smooth: b('smooth'),
    brk: b('brk'), brkMin: num(s.brkMin, 1, 240, d.brkMin), brkSec: num(s.brkSec, 5, 600, d.brkSec), brkClock: b('brkClock'), brkTemp: b('brkTemp'), brkGraph: b('brkGraph'),
    title: b('title'), place: b('place'), ago: b('ago'), onThisDay: b('onThisDay'), season: b('season'), comfort: b('comfort'), sky: b('sky'), tempPlay: b('tempPlay'), tempClock: b('tempClock'),
    lat: dec('lat', -65, 65), lon: dec('lon', -180, 180)
  };
}

const mins = s => +s.slice(0, 2) * 60 + +s.slice(3);
// 日をまたぐ時間帯（22:00〜1:00）は、始まった日の設定として扱う。始まりと終わりが同じなら24時間
export function inSchedule(now, s) {
  const m = now.getHours() * 60 + now.getMinutes();
  const of = d => s.week[dayKind(d)].filter(r => r[0] && r[1]).map(r => [mins(r[0]), mins(r[1])]);
  return of(now).some(([a, b]) => b > a ? m >= a && m < b : m >= a)
    || of(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)).some(([a, b]) => b <= a && m < b);
}

// 日本の祝日（今の法律の決まりで計算。2099年まで。法律が変わったら直す）
const FIXED = new Set([101, 211, 223, 429, 503, 504, 505, 811, 1103, 1123]), MONDAY = { 1: 2, 7: 3, 9: 3, 10: 2 };
function baseHoliday(d) {
  const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate(), n = y - 1980;
  if (FIXED.has(m * 100 + day)) return true;
  if (MONDAY[m] && d.getDay() === 1 && Math.ceil(day / 7) === MONDAY[m]) return true;
  if (m === 3) return day === Math.floor(20.8431 + 0.242194 * n - Math.floor(n / 4));
  return m === 9 && day === Math.floor(23.2488 + 0.242194 * n - Math.floor(n / 4));
}
export function isHoliday(d) {
  const at = k => new Date(d.getFullYear(), d.getMonth(), d.getDate() + k);
  if (baseHoliday(d)) return true;
  // 振替休日：日曜の祝日から祝日が続いた、次の日
  for (let k = -1; baseHoliday(at(k)); k--) if (at(k).getDay() === 0) return true;
  // 国民の休日：前後が祝日の日
  return baseHoliday(at(-1)) && baseHoliday(at(1));
}
export const dayKind = d => isHoliday(d) ? 7 : d.getDay();

// 切り替え方を選ぶ。動画が関わるとき（video）と、動きを減らす設定（calm）ではフェード系だけ
export function pickFx(fx, video, calm, rnd = Math.random) {
  if (calm) return 'fade';
  if (video) return fx === 'black' ? 'black' : 'fade';
  if (fx !== 'auto') return fx;
  const r = rnd();
  return r < .4 ? 'fade' : r < .6 ? 'black' : r < .85 ? 'grow' : 'slide';
}

// 最近のもの：更新日時が新しい、またはアプリが新しく見つけた日（seen）が新しい
export function isRecent(it, now, days) {
  const t = Math.max(it.m || 0, it.seen || 0);
  return t > now - days * 864e5 && t <= now + 864e5;
}

// 撮影日 d は 20261018 のような数。0 は分からない
export const isToday = (it, now) => !!it.d && it.d % 10000 === (now.getMonth() + 1) * 100 + now.getDate() && Math.floor(it.d / 10000) < now.getFullYear();
// 季節：今の月と前後1か月に撮ったもの
export function isSeason(it, now) {
  if (!it.d) return false;
  const gap = Math.abs(Math.floor(it.d / 100) % 100 - (now.getMonth() + 1));
  return gap <= 1 || gap >= 11;
}

export class Picker {
  constructor(rnd = Math.random) { this.rnd = rnd; this.decks = {}; this.n = {}; this.streak = 0; this.last = null; }
  static shuffle(a, rnd) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  reset() { this.decks = {}; }
  draw(key, src) {
    const fill = a => { this.decks[key] = Picker.shuffle([...a], this.rnd); };
    if (!this.decks[key] || !this.decks[key].length) fill(src);
    let it = this.decks[key].pop();
    if (it && it.p === this.last && src.length > 1) {
      if (!this.decks[key].length) fill(src.filter(x => x.p !== this.last));
      const other = this.decks[key].pop(); this.decks[key].unshift(it); it = other;
    }
    return it;
  }
  // groups: 優先する順に { key, list, every }。every は「何枚に1枚」、0は優先なし
  next(items, groups = []) {
    if (!items.length) return null;
    let it = null;
    for (const g of groups) this.n[g.key] = (this.n[g.key] || 0) + 1;
    // 優先の写真は続けて2枚まで。ふつうのランダムを必ず混ぜる
    if (this.streak < 2) for (const g of groups) {
      if (!g.every || !g.list.length) continue;
      // 候補が少ないときは、同じものばかりにならないよう間隔をあける
      if (this.n[g.key] >= Math.max(g.every, Math.ceil(12 / g.list.length))) { this.n[g.key] = 0; it = this.draw(g.key, g.list); break; }
    }
    this.streak = it ? this.streak + 1 : 0;
    it = it || this.draw('all', items);
    this.last = it.p;
    return it;
  }
}

// 新しい一覧と前回の一覧を合わせる。failed: 読めなかったフォルダ（前回の分を残す）
export function mergeIndex(old, found, failed, now) {
  const prev = new Map((old ? old.items : []).map(i => [i.p, i]));
  const wasFailed = old ? old.failed || [] : [];
  const under = (p, dirs) => dirs.some(d => d === '' || p.startsWith(d + '/'));
  const items = found.map(f => {
    const o = prev.get(f.p);
    if (o) return o;
    return { p: f.p, k: f.k, m: f.m || 0, seen: old && !under(f.p, wasFailed) ? now : 0 };
  });
  if (failed.length) {
    const have = new Set(found.map(f => f.p));
    for (const o of prev.values()) if (!have.has(o.p) && under(o.p, failed)) items.push(o);
  }
  return { items, failed };
}

const ymd = (y, m, d) => { const t = new Date(y, m - 1, d); return t.getMonth() === m - 1 && t.getDate() === d ? y * 10000 + m * 100 + d : 0; };
export function dateFromName(name) {
  const m = /(?<!\d)((?:19|20)\d\d)([-_.]?)(0[1-9]|1[0-2])\2(0[1-9]|[12]\d|3[01])(?!\d)/.exec(name)
    || /(?<!\d)((?:19|20)\d\d)()(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\d{6}(?!\d)/.exec(name);
  return m ? ymd(+m[1], +m[3], +m[4]) : 0;
}
// JPEG の撮影日（Exif DateTimeOriginal）・位置（GPS）・ひとこと（XPTitle）。分からないものは d=0、gps=null、title=''
export function exifInfo(buf) {
  const out = { d: 0, gps: null, title: '' };
  try {
    const v = new DataView(buf);
    if (v.getUint16(0) !== 0xFFD8) return out;
    let p = 2;
    while (p + 4 < v.byteLength) {
      const mk = v.getUint16(p), len = v.getUint16(p + 2);
      if ((mk & 0xFF00) !== 0xFF00 || mk === 0xFFDA) return out;
      if (mk === 0xFFE1 && v.getUint32(p + 4) === 0x45786966) {
        const t = p + 10, le = v.getUint16(t) === 0x4949;
        const find = (ifd, tag) => {   // 項目の場所（なければ 0）
          const n = Math.min(v.getUint16(t + ifd, le), 500);
          for (let i = 0; i < n; i++) { const e = t + ifd + 2 + i * 12; if (v.getUint16(e, le) === tag) return e; }
          return 0;
        };
        const val = e => e ? v.getUint32(e + 8, le) : 0, i0 = v.getUint32(t + 4, le);
        try {
          const ex = val(find(i0, 0x8769)), at = ex && val(find(ex, 0x9003));
          if (at) {
            let s = '';
            for (let i = 0; i < 10; i++) s += String.fromCharCode(v.getUint8(t + at + i));
            const m = /^(\d{4}):(\d\d):(\d\d)$/.exec(s);
            if (m) out.d = ymd(+m[1], +m[2], +m[3]);
          }
        } catch { /* 日付なし */ }
        try {
          const g = val(find(i0, 0x8825));
          if (g) {
            const deg = (ref, tag, neg, max) => {
              const r = find(g, ref), e = find(g, tag);
              if (!r || !e || v.getUint16(e + 2, le) !== 5 || v.getUint32(e + 4, le) !== 3) return NaN;
              const o = t + val(e), q = k => { const d = v.getUint32(o + k * 8 + 4, le), n = v.getUint32(o + k * 8, le); return d ? n / d : n ? NaN : 0; };
              const x = (q(0) + q(1) / 60 + q(2) / 3600) * (String.fromCharCode(v.getUint8(r + 8)) === neg ? -1 : 1);
              return Math.abs(x) <= max ? x : NaN;
            };
            const lat = deg(1, 2, 'S', 90), lon = deg(3, 4, 'W', 180);
            if (Number.isFinite(lat) && Number.isFinite(lon) && (lat || lon)) out.gps = [lat, lon];
          }
        } catch { /* 位置なし */ }
        try {
          const e = find(i0, 0x9C9B), n = e ? Math.min(v.getUint32(e + 4, le), 200) : 0, at = n > 4 ? t + val(e) : e + 8;
          let s = '';
          for (let i = 0; i + 1 < n; i += 2) { const c = v.getUint16(at + i, true); if (!c) break; s += String.fromCharCode(c); }
          out.title = s.replace(/[\x00-\x1f\x7f\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim().slice(0, 40);
        } catch { /* ひとことなし */ }
        return out;
      }
      p += 2 + len;
    }
  } catch { /* 壊れた情報は使わない */ }
  return out;
}
export const exifDate = buf => exifInfo(buf).d;
const W = '日月火水木金土';
export const fmtTime = d => `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
export const fmtDay = d => `${d.getMonth() + 1}月${d.getDate()}日（${W[d.getDay()]}）`;
// 選んだ親フォルダを除いた、その下のフォルダ名
export const folders = p => p.split('/').slice(0, -1);
export const dateLabel = d => d ? `${Math.floor(d / 10000)}年${Math.floor(d / 100) % 100}月${d % 100}日` : '';
export function agoLabel(d, now) {
  if (!d) return '';
  const y = Math.floor(d / 10000), m = Math.floor(d / 100) % 100, day = d % 100;
  const days = Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(y, m - 1, day)) / 864e5);
  if (days < 0) return '';
  if (days === 0) return '今日';
  const n = (now.getFullYear() - y) * 12 + now.getMonth() + 1 - m - (now.getDate() < day ? 1 : 0);
  if (n < 1) return `${days}日前`;
  return (n >= 12 ? `${Math.floor(n / 12)}年` : '') + (n % 12 ? `${n % 12}か月` : '') + '前';
}
// 写真の上の1行（撮影日と、何年前か）
export function takenLabel(d, now, s) {
  if (!d) return '';
  const ago = s.onThisDay && isToday({ d }, now) ? `${now.getFullYear() - Math.floor(d / 10000)}年前の今日` : s.ago ? agoLabel(d, now) : '';
  if (s.showDate) return '撮影 ' + dateLabel(d) + (ago ? `（${ago}）` : '');
  return ago;
}

// 部屋の快適さ（温度18〜28℃・湿度40〜70%を目安にした簡単な判定）
export function comfort(t, h) {
  if (t >= 31 || (t >= 28 && h >= 70)) return { face: 2, text: '熱中症に注意' };
  if (t > 28) return { face: 1, text: '暑い' };
  if (t < 18) return { face: 1, text: '寒い' };
  if (h < 40) return { face: 1, text: '乾燥ぎみ' };
  if (h > 70) return { face: 1, text: 'じめじめ' };
  return { face: 0, text: '快適' };
}

// 太陽と月（端末の中の計算だけ。日の出入りの誤差は数分以内が目安）
const rad = Math.PI / 180, sin = x => Math.sin(x * rad), cos = x => Math.cos(x * rad), J2000 = Date.UTC(2000, 0, 1, 12);
const mod = (a, n) => ((a % n) + n) % n;
const sunLon = d => { const g = 357.529 + 0.98560028 * d; return 280.459 + 0.98564736 * d + 1.915 * sin(g) + 0.020 * sin(2 * g); };
export function sunTimes(now, lat, lon) {
  const noonLocal = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).getTime();
  const at = sign => {
    let t = noonLocal;
    for (let i = 0; i < 5; i++) {
      const d = (t - J2000) / 864e5, L = sunLon(d), e = 23.439 - 0.00000036 * d;
      const ra = Math.atan2(cos(e) * sin(L), cos(L)) / rad, dec = Math.asin(sin(e) * sin(L)) / rad;
      const cH = (sin(-0.833) - sin(lat) * sin(dec)) / (cos(lat) * cos(dec));
      if (Math.abs(cH) > 1) return null;
      const H = Math.acos(cH) / rad * sign, lst = mod(280.46061837 + 360.98564736629 * d + lon, 360);
      t += (mod(ra + H - lst + 180, 360) - 180) / 360.98564736629 * 864e5;
    }
    return new Date(t);
  };
  return { rise: at(-1), set: at(1) };
}
function elong(ms) {
  const d = (ms - J2000) / 864e5, M = 134.963 + 13.064993 * d, D = 297.850 + 12.190749 * d, Ms = 357.529 + 0.98560028 * d, F = 93.272 + 13.229350 * d;
  const moon = 218.316 + 13.176396 * d + 6.289 * sin(M) + 1.274 * sin(2 * D - M) + 0.658 * sin(2 * D) + 0.214 * sin(2 * M) - 0.186 * sin(Ms) - 0.114 * sin(2 * F);
  return mod(moon - sunLon(d), 360);
}
export function moon(now) {
  const e = elong(now.getTime()); let t = now.getTime() - e / 12.19 * 864e5;
  for (let i = 0; i < 5; i++) t -= (mod(elong(t) + 180, 360) - 180) / 12.19 * 864e5;
  const near = a => Math.abs(mod(e - a + 180, 360) - 180) < 6.1;
  const age = (now.getTime() - t) / 864e5;
  return { phase: e / 360, age, name: near(0) ? '新月' : near(90) ? '上弦の月' : near(180) ? '満月' : near(270) ? '下弦の月' : `月齢 ${age.toFixed(1)}` };
}

// 温湿度の受け取り口として許すのは GAS のウェブアプリだけ
export const okFeedUrl = u => /^https:\/\/script\.google\.com\/(a\/macros\/[\w.-]+|macros)\/s\/[\w-]+\/exec$/.test(u);
export function cleanReading(o) {
  const t = o && o.t, h = o && o.h, at = o && o.at;
  return [t, h, at].every(Number.isFinite) && t > -50 && t < 80 && h >= 0 && h <= 100 ? { t, h, at } : null;
}

/* ---- 温湿度の記録とグラフ ---- */
const dayNum = d => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(), toDate = n => new Date(Math.floor(n / 10000), Math.floor(n / 100) % 100 - 1, n % 100);
// 1日分は [年月日, 最低, 最高, 湿度の平均]。おかしな行は捨てる
export function cleanHistory(a) {
  if (!Array.isArray(a)) return null;
  const m = new Map();
  for (const r of a.slice(-400)) {
    if (!Array.isArray(r) || r.length !== 4 || !r.every(Number.isFinite)) continue;
    const [d, lo, hi, h] = r;
    if (Number.isInteger(d) && d > 20200000 && d < 21000000 && dayNum(toDate(d)) === d && lo > -50 && hi < 80 && lo <= hi && h >= 0 && h <= 100) m.set(d, [d, lo, hi, h]);
  }
  return [...m.values()].sort((x, y) => x[0] - y[0]);
}
// 記録を始めた日から今日まで、何日たったか（今日を含む）
export const historySpan = (days, now) => days && days.length ? Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - toDate(days[0][0])) / 864e5) + 1 : 0;
// 1か月=30日、3か月=91日は1日ごと。6か月は7日ずつまとめて26本
export function graphData(days, mon, now) {
  const by = new Map((days || []).map(r => [r[0], r])), w = mon === 6 ? 7 : 1, n = mon === 1 ? 30 : mon === 3 ? 91 : 26, out = [];
  for (let i = n - 1; i >= 0; i--) {
    const at = k => new Date(now.getFullYear(), now.getMonth(), now.getDate() - i * w - (w - 1) + k), rows = [];
    for (let k = 0; k < w; k++) { const r = by.get(dayNum(at(k))); if (r) rows.push(r); }
    out.push(rows.length ? { d: at(0), n: rows.length, lo: Math.min(...rows.map(r => r[1])), hi: Math.max(...rows.map(r => r[2])), h: rows.reduce((a, r) => a + r[3], 0) / rows.length } : { d: at(0), n: 0 });
  }
  return out;
}
// 今出せる時計の画面。温湿度がないとき F・J、記録がないとき K は飛ばす。記録が短いうちは、短いグラフだけ出す
const canShow = (sel, hasRoom, span) => sel.filter(f => f === 'F' || f === 'J' ? hasRoom : f === 'K1' ? span > 0 : f === 'K3' ? span > (sel.includes('K1') ? 30 : 0) : f === 'K6' ? span > (sel.includes('K3') ? 91 : sel.includes('K1') ? 30 : 0) : true);
export function usableFaces(sel, hasRoom, span) { const a = canShow(sel, hasRoom, span); return a.length ? a : sel.slice(0, 1); }
// 再生の合間に出す画面。時計・温湿度計・グラフから1つずつ。turn（何回目か）で種類を順番に変える
export function breakFaces(s, hasRoom, span, turn) {
  const a = canShow(s.faces, hasRoom, span), kind = f => f === 'F' || f === 'J' ? 'brkTemp' : f[0] === 'K' ? 'brkGraph' : 'brkClock';
  return ['brkClock', 'brkTemp', 'brkGraph'].filter(k => s[k]).map(k => a.filter(f => kind(f) === k)).filter(x => x.length).map(x => x[turn % x.length]);
}
