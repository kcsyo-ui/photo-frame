// 時計の画面（A・B：パタパタ、C：デジタル腕時計風。D〜K の絵は faces.js）
import { FACE, faceKey } from './faces.js';
const still = matchMedia('(prefers-reduced-motion: reduce)');
const el = (c, ...kids) => { const x = document.createElement('div'); x.className = c; x.append(...kids); return x; };
const NS = 'http://www.w3.org/2000/svg';
const svg = (w, h, body) => { const x = document.createElementNS(NS, 'svg'); x.setAttribute('viewBox', `0 0 ${w} ${h}`); x.innerHTML = body; return x; }; // body は下の固定の図形と数値だけ

/* ---- パタパタのカード ---- */
class Card {
  constructor(size, extra = '') {
    this.p = ['kup', 'klo', 'kup kfl', 'klo kfl'].map(c => el(c, document.createElement('span')));
    this.el = el(`kcard k-${size} ${extra}`, ...this.p); this.v = null; this.n = 0;
  }
  async set(v, move) {
    const [T, B, FT, FB] = this.p, old = this.v, put = (x, s) => { x.firstChild.textContent = s; };
    if (v === old) return;
    this.v = v; const id = ++this.n;
    for (const x of [FT, FB]) { x.style.visibility = 'hidden'; x.getAnimations().forEach(a => a.cancel()); }
    if (old === null || !move || still.matches) { put(T, v); put(B, v); return; }
    put(FT, old); put(FB, v); put(B, old); FT.style.visibility = 'visible'; put(T, v);
    try {
      await FT.animate([{ transform: 'rotateX(0deg)' }, { transform: 'rotateX(-90deg)' }], { duration: 260, easing: 'ease-in', fill: 'forwards' }).finished;
      if (id !== this.n) return;
      FT.style.visibility = 'hidden';
      const b = FB.animate([{ transform: 'rotateX(90deg)' }, { transform: 'rotateX(0deg)', offset: .6 }, { transform: 'rotateX(14deg)', offset: .8 }, { transform: 'rotateX(0deg)' }], { duration: 380, easing: 'ease-out', fill: 'both' });
      FB.style.visibility = 'visible'; await b.finished;
      if (id !== this.n) return;
      put(B, v); FB.style.visibility = 'hidden';
    } catch { /* 次の動きに置き換わった */ }
  }
}

const MOUTH = ['M7 14Q12 19 17 14', 'M8 16H16', 'M7 17Q12 12 17 17'];
const face = (f, c = 'currentColor') => `<circle cx="12" cy="12" r="10" fill="none" stroke="${c}" stroke-width="2"/><circle cx="8.5" cy="9.5" r="1.5" fill="${c}"/><circle cx="15.5" cy="9.5" r="1.5" fill="${c}"/><path d="${MOUTH[f]}" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round"/>`;
export function moonPath(p, r = 10, c = 12) {
  const k = Math.cos(2 * Math.PI * p), wax = p < .5, rx = Math.abs(k * r).toFixed(2), sweep = wax === (k > 0) ? 0 : 1;
  return `M${c} ${c - r}A${r} ${r} 0 0 ${wax ? 1 : 0} ${c} ${c + r}A${rx} ${r} 0 0 ${sweep} ${c} ${c - r}Z`;
}
// paper: 明るい地の色。指定すると、影の部分を濃い色で塗って、光っている部分を明るく残す
const moonPic = (p, c = 'currentColor', paper = '') => `<circle cx="12" cy="12" r="10.5" fill="${paper ? c : 'none'}" stroke="${c}" stroke-width="1"/><path d="${moonPath(p)}" fill="${paper || c}"/>`;

/* ---- 液晶の数字 ---- */
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abcf', 8: 'abcdefg', 9: 'abcdfg', '-': 'g', ' ': '' };
function seg(x, y, w, h, s, ch, on, off) {
  const g = s < 6 ? .5 : 1.2, l = x + s / 2, r = x + w - s / 2, t = y + s / 2, b = y + h - s / 2, c = y + h / 2;
  const H = (a, q) => `M${a + g} ${q}l${s / 2} ${-s / 2}H${a + w - s - g - s / 2}l${s / 2} ${s / 2}l${-s / 2} ${s / 2}H${a + g + s / 2}Z`;
  const V = (a, q, n) => `M${a} ${q + g}l${s / 2} ${s / 2}V${q + n - g - s / 2}l${-s / 2} ${s / 2}l${-s / 2} ${-s / 2}V${q + g + s / 2}Z`;
  const P = { a: H(l, t), g: H(l, c), d: H(l, b), f: V(l, t, c - t), b: V(r, t, c - t), e: V(l, c, b - c), c: V(r, c, b - c) };
  return Object.keys(P).filter(k => off || SEG[ch].includes(k)).map(k => `<path d="${P[k]}" fill="${SEG[ch].includes(k) ? on : off}"/>`).join('');
}
function digits(str, x, y, w, h, s, gap, on, off) {
  let o = '';
  for (const c of str) { if (c === '.') { o += `<rect x="${x - gap / 2}" y="${y + h - s}" width="${s}" height="${s}" fill="${on}"/>`; x += s + gap / 2; } else { o += seg(x, y, w, h, s, c, on, off); x += w + gap; } }
  return { o, x };
}
const LCD = { high: ['#B7C1AB', '#2C2C2C', '#AEB8A2'], mid: ['#98A28C', '#222222', '#909A84'], low: ['#0c0f12', '#5f7f9c', '#13181c'] };
const DAY = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'], WD = '日月火水木金土', p2 = (n, c = '0') => String(n).padStart(2, c);

function lcd(s, H) {
  const [bg, on, off] = LCD[s.dim], d = s.now, T = (x, y, z, t, a = 'start') => `<text x="${x}" y="${y}" text-anchor="${a}" fill="${on}" font-size="${z}" font-weight="600">${t}</text>`;
  const D = (...a) => digits(...a).o, line = y => `<path d="M46 ${y}H294" stroke="${on}" stroke-width="2"/>`;
  const trim = s.dim === 'low' ? '#5c2717' : '#D85A30', b = H - 6;
  const mo = String(d.getMonth() + 1), dd = String(d.getDate()), dx = 297 - dd.length * 27;
  let o = `<path d="M34 6H306L330 30V${b - 24}L306 ${b}H34L10 ${b - 24}V30Z" fill="#2C2C2C" stroke="#444" stroke-width="2"/><path d="M44 18H296L318 40V${b - 34}L296 ${b - 12}H44L22 ${b - 34}V40Z" fill="#0b0b0b"/><path d="M120 6H220L212 18H128Z" fill="${trim}"/><rect x="36" y="30" width="268" height="${b - 54}" rx="6" fill="${bg}"/>`;
  o += T(48, 69, 32, DAY[d.getDay()]) + D(mo, dx - 21 - mo.length * 27, 38, 22, 35, 5, 5, on) + `<path d="M${dx - 18} 72L${dx - 8} 41" stroke="${on}" stroke-width="4"/>` + D(dd, dx, 38, 22, 35, 5, 5, on) + line(81);
  o += D(p2(d.getHours(), ' '), 46, 89, 42, 68, 10, 6, on, off) + D(p2(d.getMinutes()), 152, 89, 42, 68, 10, 6, on, off) + D(p2(d.getSeconds()), 252, 123, 18, 34, 5, 5, on, off) + `<path d="M140 105h8v8h-8zM140 133h8v8h-8z" fill="${on}"/>`;
  let y = 165;
  if (s.temp) {
    o += line(y); let r = digits(s.temp.t, 48, y + 8, 16, 27, 4, 4, on); o += r.o + T(r.x, y + 34, 17, '℃');
    r = digits(s.temp.h, 140, y + 8, 16, 27, 4, 4, on); o += r.o + T(r.x, y + 34, 17, '%');
    if (s.comfort) {
      const c = s.comfort.text, z = c.length > 4 ? 11 : Math.min(17, 44 / c.length);
      o += `<g transform="translate(222 ${y + 10})">${face(s.comfort.face, on)}</g>` + (c.length > 4 ? T(250, y + 19, z, c.slice(0, 4)) + T(250, y + 33, z, c.slice(4)) : T(250, y + 22 + z * .36, z, c));
    }
    y += 43;
  }
  if (s.sky) o += line(y) + `<g transform="translate(46 ${y + 7}) scale(.92)">${moonPic(s.sky.phase, on, s.dim === 'low' ? '' : bg)}</g>` + T(74, y + 23, 13, s.sky.name) + T(294, y + 23, 13, `日の出 ${s.sky.rise}　日の入 ${s.sky.set}`, 'end');
  return o;
}

export class Clock {
  constructor(box) { this.box = box; this.sig = ''; }
  // s: {style, dim, now, temp:{t,h}|null, comfort|null, sky|null}、move: めくる動きを出すか
  render(s, move) {
    if (FACE[s.style]) { this.face(s); return; }
    this.stopSec();
    const d = s.now, H = (s.style === 'C' ? 202 : s.style === 'B' ? 160 : 168) + (s.temp ? (s.style === 'C' ? 43 : 42) : 0) + (s.sky ? (s.style === 'C' ? 38 : 34) : 0);
    const sig = [s.style, !!s.temp, !!s.comfort, !!s.sky].join();
    if (sig !== this.sig) { this.sig = sig; this.c = {}; this.box.replaceChildren(s.style === 'C' ? (this.lcd = svg(340, H, '')) : this.build(s)); this.box.className = 'k' + s.style; move = false; }
    this.box.style.setProperty('--dh', H);
    if (s.style === 'C') { this.lcd.innerHTML = lcd(s, H); return; }
    const v = { h: String(d.getHours()), m: p2(d.getMinutes()), d: `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`, w: WD[d.getDay()], dd: String(d.getDate()) };
    if (s.temp) { v.t = s.temp.t + '℃'; v.hu = s.temp.h + '%'; }
    if (s.sky) { v.rise = '日の出 ' + s.sky.rise; v.set = '日の入 ' + s.sky.set; }
    for (const k in this.c) this.c[k].set(v[k], move);
    if (s.comfort) this.pic(this.cf, face(s.comfort.face), s.comfort.text);
    if (s.sky) this.pic(this.mn, moonPic(s.sky.phase, 'currentColor', s.style === 'B' && s.dim !== 'low' ? 'var(--card)' : ''), s.sky.name);
  }
  stopSec() { if (this.spin) { this.spin.cancel(); this.spin = null; } }
  // 変わらない絵・針・秒針を別の層にして、動くところだけを描き直す
  face(s) {
    const F = FACE[s.style], sig = [s.style, s.colorH, s.colorI, !!s.raw, s.smooth && !still.matches].join(), key = faceKey(s);
    if (sig !== this.sig) {
      this.stopSec(); this.sig = sig; this.key = this.hk = ''; this.q = 'g' + (Clock.n = (Clock.n || 0) + 1) + '_';
      this.b = svg(340, 212, ''); this.h = svg(340, 212, ''); this.s = null;
      const c = F.sec && F.sec(s), L = [this.b, this.h];
      if (c) {
        this.s = svg(340, 212, c.o); this.s.setAttribute('class', 'sec'); this.s.style.transformOrigin = `${c.x / 3.4}% ${c.y / 2.12}%`; L.splice(c.under ? 1 : 2, 0, this.s);
        if (c.smooth && s.smooth && !still.matches) this.spin = this.s.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: 60000, iterations: Infinity });
      }
      this.box.className = 'dial k' + s.style; this.box.replaceChildren(el('dialbox', ...L)); this.box.style.setProperty('--dh', 212);
    }
    if (key !== this.key) { this.key = key; this.b.innerHTML = F.base(s, this.q); }
    const d = s.now, hk = d.getHours() * 360 + d.getMinutes() * 6 + Math.floor(d.getSeconds() / 10);
    if (F.hands && hk !== this.hk) { this.hk = hk; this.h.innerHTML = F.hands(s); }
    if (!this.s) return;
    const ms = d.getSeconds() * 1000 + d.getMilliseconds();
    if (!this.spin) this.s.style.transform = `rotate(${d.getSeconds() * 6}deg)`;
    else { const gap = Math.abs((this.spin.currentTime || 0) % 60000 - ms); if (Math.min(gap, 60000 - gap) > 250) this.spin.currentTime = ms; }   // 時計とのずれを直す
  }
  pic(box, body, text) { const k = body + text; if (box.dataset.k === k) return; box.dataset.k = k; box.classList.toggle('long', text.length > 5 && box.classList.contains('k-info')); box.replaceChildren(svg(24, 24, body), text); }
  build(s) {
    const c = (k, size, x) => (this.c[k] = new Card(size, x)).el, rows = [];
    if (s.style === 'A') rows.push(el('krow', c('h', 'big'), c('m', 'big')), el('krow', c('d', 'date')));
    else rows.push(el('krow', el('kcol', c('w', 'small', 'kred'), c('dd', 'small')), c('h', 'mid'), c('m', 'mid')));
    if (s.temp) { const r = el('krow', c('t', 'info'), c('hu', 'info')); if (s.comfort) r.append(this.cf = el('kplain k-info')); rows.push(r); }
    if (s.sky) rows.push(el('krow', this.mn = el('kplain k-sky'), c('rise', 'sky'), c('set', 'sky')));
    return s.style === 'A' ? el('kface', ...rows) : el('kbody', el('kface', ...rows));
  }
}
