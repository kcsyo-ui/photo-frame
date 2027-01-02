// 時計の画面 D〜K（SVG）。中に入れるのは、ここにある固定の図形・文字と、数値だけ
const P = (x, y, r, d) => { const a = d * Math.PI / 180; return [(x + r * Math.sin(a)).toFixed(2), (y - r * Math.cos(a)).toFixed(2)]; };
const ln = (x, y, r1, r2, d, w, c, cap = 'butt') => `<path d="M${P(x, y, r1, d)}L${P(x, y, r2, d)}" stroke="${c}" stroke-width="${w}" stroke-linecap="${cap}"/>`;
const ci = (x, y, r, f, s = 'none', w = 0) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" stroke="${s}" stroke-width="${w}"/>`;
const pa = (d, f, s = 'none', w = 0) => `<path d="${d}" fill="${f}" stroke="${s}" stroke-width="${w}"/>`;
const tx = (x, y, z, c, t, a = 'middle', more = '') => `<text x="${x}" y="${y}" text-anchor="${a}" fill="${c}" font-size="${z}" font-weight="500" ${more}>${t}</text>`;
const arc = (x, y, r, a, b, w, c) => `<path d="M${P(x, y, r, a)}A${r} ${r} 0 0 1 ${P(x, y, r, b)}" fill="none" stroke="${c}" stroke-width="${w}"/>`;
const at = (x, y, a, s) => `<g transform="translate(${x} ${y}) rotate(${a.toFixed(2)})">${s}</g>`;
const li = (x1, y1, x2, y2, c, w = 1) => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${c}" stroke-width="${w}"/>`;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const WD = '日月火水木金土', ENG = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'], p2 = n => String(n).padStart(2, '0');
const hm = d => d.getHours() + ':' + p2(d.getMinutes()), md = d => `${d.getMonth() + 1}/${d.getDate()}（${WD[d.getDay()]}）`;
const angles = d => { const m = d.getMinutes() + d.getSeconds() / 60; return { m: m * 6, h: (d.getHours() % 12 + m / 60) * 30 }; };

/* ---- 液晶の数字 ---- */
const SG = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcfgd'], INK = '#14180f';
function seg(x, y, w, h, ch, c = INK) {
  const t = w * .2, g = t * .6, m = y + h / 2;
  const L = { a: [x + g, y, x + w - g, y], g: [x + g, m, x + w - g, m], d: [x + g, y + h, x + w - g, y + h], f: [x, y + g, x, m - g], b: [x + w, y + g, x + w, m - g], e: [x, m + g, x, y + h - g], c: [x + w, m + g, x + w, y + h - g] };
  return [...(ch === '-' ? 'g' : SG[+ch])].map(k => li(...L[k], c, t)).join('');
}
function lcd(cx, y, W, H, str, w, h, u, metal) {
  let o = `<rect x="${cx - W / 2 - 2}" y="${y - 2}" width="${W + 4}" height="${H + 4}" rx="5" fill="${metal}"/><rect x="${cx - W / 2}" y="${y}" width="${W}" height="${H}" rx="3.5" fill="#B5C2AA"/>`;
  const p = w * 1.45, q = w * .75, dot = c => c === '.' || c === ':';
  let x = cx - ([...str].reduce((a, c) => a + (dot(c) ? q : p), 0) - (p - w) + (u ? 15 : 0)) / 2; const t = y + (H - h) / 2;
  for (const c of str) {
    if (!dot(c)) { o += seg(x, t, w, h, c); x += p; continue; }
    const r = w * .13, X = x - (p - w) / 2 + q / 2; x += q;
    o += c === '.' ? ci(X, t + h - r, r * 1.2, INK) : ci(X, t + h * .3, r, INK) + ci(X, t + h * .7, r, INK);
  }
  return o + (u ? tx(x + 5, t + h, 11, INK, u) : '');
}

/* ---- 金属の色（id は画面ごとに変える） ---- */
const grad = (id, v, st) => `<linearGradient id="${id}" ${v}>${st.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const metal = (q, f1, f2) => `<defs>${grad(q + 1, 'x1="0" y1="0" x2="1" y2="1"', [[0, '#eef1f3'], [.3, '#a3a9ae'], [.5, '#dfe3e6'], [.72, '#7f868c'], [1, '#c3c8cc']])}${grad(q + 2, 'x1="1" y1="1" x2="0" y2="0"', [[0, '#f4f6f7'], [.5, '#70777d'], [1, '#d5d9dc']])}${grad(q + 3, 'x1="0" y1="0" x2="0" y2="1"', [[0, '#6d7479'], [.25, '#d9dde0'], [.6, '#a0a6ab'], [1, '#565c61']])}<radialGradient id="${q}4" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="${f1}"/><stop offset="1" stop-color="${f2}"/></radialGradient></defs>`;
const M = q => n => `url(#${q}${n})`;
// 細かい刻みの外周
function knurl(x, y, r, r2, g) { let d = ''; for (let i = 0; i < 72; i++) { const a = i * 5; d += (i ? 'L' : 'M') + P(x, y, r, a - 1.3) + 'L' + P(x, y, r, a + 1.3) + 'L' + P(x, y, r2, a + 1.9) + 'L' + P(x, y, r2, a + 3.1); } return pa(d + 'Z', g, '#33383c', .8); }

/* ---- D 夜光アナログ ---- */
const LUME = '#CFE9D8';
const stick = (d, len, tail, w, c, tip) => `<path transform="rotate(${d.toFixed(2)})" d="M${-w / 2} ${tail}L${-w / 2} ${-len * tip}L0 ${-len}L${w / 2} ${-len * tip}L${w / 2} ${tail}Z" fill="${c}"/>`;
function dialD(x, y, R, d) {
  const k = R / 96;
  let o = ci(x, y, R, '#444') + ci(x, y, R - 4 * k, '#14181c') + ci(x, y, R * .6, 'none', '#2C2C2C', k);
  for (let i = 0; i < 60; i++) if (i % 5) o += ln(x, y, R - 8 * k, R - 13 * k, i * 6, 1.1 * k, '#878787');
  for (let i = 0; i < 12; i++) if (i % 3) o += ln(x, y, R - 9 * k, R - 27 * k, i * 30, 6 * k, LUME, 'round');
  o += pa(`M${x - 7 * k} ${y - R + 9 * k}H${x + 7 * k}L${x} ${y - R + 24 * k}Z`, LUME);
  for (const [n, a] of [[12, 0], [3, 90], [6, 180], [9, 270]]) { const q = P(x, y, n === 12 ? R - 37 * k : R - 25 * k, a); o += tx(q[0], +q[1] + 8 * k, 23 * k, LUME, n); }
  return o + `<rect x="${x + 17 * k}" y="${y + 22 * k}" width="${34 * k}" height="${15 * k}" rx="2" fill="#0b0b0b" stroke="#5E5E5E"/>` + tx(x + 34 * k, y + 33.5 * k, 11 * k, '#EFEFEF', ENG[d.getDay()] + ' ' + d.getDate());
}
function handsD(x, y, R, d) {
  const k = R / 96, a = angles(d);
  return `<g transform="translate(${x} ${y})">${stick(a.h, R * .52, 8 * k, 9 * k, '#EFEFEF', .72)}${stick(a.h, R * .48, -R * .16, 5 * k, LUME, .72)}${stick(a.m, R * .8, 10 * k, 7 * k, '#EFEFEF', .86)}${stick(a.m, R * .76, -R * .2, 3.6 * k, LUME, .86)}</g>`;
}
const secD = (x, y, R) => { const k = R / 96; return { x, y, smooth: true, o: ln(x, y, -20 * k, R * .86, 0, 1.8 * k, '#F0997B') + ci(x, y, 5.5 * k, '#D85A30') + ci(x, y, 1.8 * k, '#14181c') }; };

/* ---- F 扇型 ---- */
const TB = [[0, 18, '#378ADD'], [18, 28, '#639922'], [28, 40, '#E24B4A']], HB = [[0, 40, '#EF9F27'], [40, 70, '#639922'], [70, 100, '#378ADD']];
function fan(x, y, R, v, lo, hi, step, bands, name, unit, txt) {
  const A = q => -58 + 116 * (clamp(q, lo, hi) - lo) / (hi - lo), k = R / 120, n = Math.round((hi - lo) / step);
  let o = pa(`M${P(x, y, R, -64)}A${R} ${R} 0 0 1 ${P(x, y, R, 64)}L${P(x, y, R * .2, 64)}A${R * .2} ${R * .2} 0 0 0 ${P(x, y, R * .2, -64)}Z`, '#F4EFE4', '#BA7517', 2.5 * k);
  for (const [p, q, c] of bands) o += arc(x, y, R * .9, A(p), A(q), 9 * k, c);
  for (let i = 0; i <= n * 5; i++) o += ln(x, y, R * .85, R * (i % 5 ? .8 : .76), A(lo + i * step / 5), (i % 5 ? .8 : 1.8) * k, '#2C2C2C');
  for (let i = 0; i <= n; i++) { const q = P(x, y, R * .66, A(lo + i * step)); o += tx(q[0], +q[1] + 4 * k, 12.5 * k, '#2C2C2C', lo + i * step); }
  if (v !== null) o += `<g transform="translate(${x} ${y})">${stick(A(v), R * .86, R * .05, 4 * k, '#993C1D', .3)}</g>`;
  o += ci(x, y, 8 * k, '#BA7517') + ci(x, y, 3 * k, '#F4EFE4');
  return o + `<text x="${x}" y="${y + 35 * k}" text-anchor="middle" fill="#EFEFEF" font-size="${27 * k}" font-weight="500"><tspan font-size="${Math.max(11, 14 * k)}" fill="#B3B3B3">${name} </tspan>${txt}${unit}</text>`;
}
const fans = (s, a, b) => fan(...a, s.raw ? s.raw.t : null, 0, 40, 10, TB, '温度', '℃', s.t) + fan(...b, s.raw ? s.raw.h : null, 0, 100, 20, HB, '湿度', '%', s.h);
const cozy = (s, x, y, z) => s.comfort ? tx(x, y, s.comfort.text.length > 4 ? z * .8 : z, s.comfort.face ? '#F2B23A' : '#97C459', s.comfort.text) : '';

/* ---- H 頑丈な腕時計風 ---- */
const HC = {
  orange: { cs: '#1d2023', hi: '#3a3f44', bz: '#26292d', fa: '#101214', ac: '#F26A2E', ix: '#E9ECEE', lu: '#CFE9D8', lb: '#B8C6A8', li: '#14180f' },
  black: { cs: '#121314', hi: '#2b2d30', bz: '#1a1c1e', fa: '#0a0b0c', ac: '#9aa0a6', ix: '#7c8288', lu: '#b9c0c6', lb: '#0f1211', li: '#c9d6d0' },
  khaki: { cs: '#4a4d36', hi: '#6a6e50', bz: '#55583f', fa: '#1a1c15', ac: '#E8B23A', ix: '#E6DFC8', lu: '#F1EBD5', lb: '#B9BE9C', li: '#1b1e12' }
};
function dateSeg(d, x, y, w, h, c, pad) {   // 月/日。x は左端
  let o = ''; const p = w * 1.5, put = s => { for (const k of s) { o += seg(x, y, w, h, k, c); x += p; } };
  put(String(d.getMonth() + 1)); o += li(x - .3, y + h + 1, x + 3.7, y - 1, c, 1.4); x += 7.6; put(pad ? p2(d.getDate()) : String(d.getDate()));
  return { o, x };
}
function baseH(c, d) {
  const X = 170, Y = 106; let o = '', e = '';
  for (const s of [-1, 1]) {
    const f = v => X + s * v;
    o += pa(`M${f(70)} 22L${f(128)} 40L${f(170)} 40V172L${f(128)} 172L${f(70)} 190Z`, c.cs);
    for (let i = 0; i < 3; i++) o += pa(`M${f(132 + i * 13)} 52V160`, 'none', i % 2 ? c.hi : '#0008', 3);
    for (const [a, b] of [[44, 66], [146, 168]]) o += pa(`M${f(100)} ${a}L${f(120)} ${a + 3}V${b - 3}L${f(100)} ${b}Z`, '#8b9196', '#2C2C2C', 1);
  }
  for (let i = 0; i < 16; i++) { const a = i * 22.5; e += (i ? 'L' : 'M') + P(X, Y, 104, a - 8) + 'A104 104 0 0 1 ' + P(X, Y, 104, a + 8) + 'L' + P(X, Y, 99, a + 10) + 'A99 99 0 0 1 ' + P(X, Y, 99, a + 12.5); }
  o += pa(e + 'Z', c.bz, c.hi, 1.2) + ci(X, Y, 92, 'none', '#0007', 2) + ci(X, Y, 84, c.cs, c.hi, 1.5);
  for (const a of [45, 135, 225, 315]) { const q = P(X, Y, 94.5, a); o += ci(q[0], q[1], 5.2, '#8b9196', '#111', 1) + at(q[0], q[1], a + 30, li(-3.4, 0, 3.4, 0, '#222', 1.6)); }
  o += ci(X, Y, 80, c.fa);
  for (let i = 0; i < 60; i++) o += ln(X, Y, 79, i % 5 ? 75 : 73, i * 6, i % 5 ? .9 : 2, i % 5 ? '#7d848a' : c.ac);
  for (let i = 0; i < 12; i++) {
    if (i === 3) continue;
    const w = i ? 9 : 17, a = -71, b = a + (i === 9 || i === 6 ? 13 : 20);
    o += at(X, Y, i * 30, pa(`M${-w / 2} ${a}H${w / 2}L${w / 2 - 1.6} ${b}H${-w / 2 + 1.6}Z`, c.ix) + pa(`M0 ${a}H${w / 2}L${w / 2 - 1.6} ${b}H0Z`, '#0003') + (i ? pa(`M-1.6 ${a + 3}H1.6V${b - 3}H-1.6Z`, c.lu) : pa(`M-.8 ${a}H.8V${b}H-.8Z`, c.fa)));
  }
  o += ci(133, 106, 19, '#0006', c.hi, 1.5);
  [...WD].forEach((t, i) => { const q = P(133, 106, 13.2, -120 + i * 40); o += tx(q[0], +q[1] + 2.7, 7.6, i ? c.ix : c.ac, t); });
  o += at(133, 106, -120 + d.getDay() * 40, pa('M-1.5 3L0 -8L1.5 3Z', c.ac)) + ci(133, 106, 1.8, c.ac);
  return o + `<rect x="184" y="92" width="58" height="29" rx="3" fill="${c.hi}"/><rect x="186" y="94" width="54" height="25" rx="2" fill="${c.lb}"/>` + dateSeg(d, d.getMonth() < 9 ? 195 : 190, 97.5, 7, 18, c.li, true).o;
}
function handsH(c, d) {
  const a = angles(d), f = (a, l, w) => at(170, 106, a, pa(`M${-w * .3} 12H${w * .3}L${w * .5} -14V${-l + 7}L0 ${-l}L${-w * .5} ${-l + 7}V-14Z`, c.ix, '#000', .8) + pa(`M${-w * .24} -18H${w * .24}V${-l + 9}L0 ${-l + 5}L${-w * .24} ${-l + 9}Z`, c.lu) + pa(`M${-w * .12} -2H${w * .12}V-13H${-w * .12}Z`, c.fa));
  return f(a.h, 46, 11) + f(a.m, 69, 8.5);
}

/* ---- I 銀色の腕時計風 ---- */
const IC = { black: ['#3a4046', '#0c0e10', '#E24B4A'], navy: ['#2f5d8c', '#06182b', '#F2B23A'], green: ['#3d6b55', '#08190f', '#F2B23A'] };
function gauge(s, lo, hi, step, g0, g1, v, u, ac, m) {   // s=-1 左、1 右。下から上へ増える
  const x = 170 + s * 31, y = 103, A = q => s * (145 - 110 * (clamp(q, lo, hi) - lo) / (hi - lo)), a = A(g0), b = A(g1);
  let o = ci(x, y, 23, '#0005', m(2), 1.4) + arc(x, y, 20.2, Math.min(a, b), Math.max(a, b), 2.4, '#7FB23A');
  for (let q = lo; q <= hi; q += step / 2) { const big = (q - lo) % step === 0; o += ln(x, y, 21.5, big ? 16.5 : 18.5, A(q), big ? 1.1 : .6, '#dfe3e6'); }
  for (let q = lo; q <= hi; q += step) { const p = P(x, y, 11.6, A(q)); o += tx(p[0], +p[1] + 2.2, 6, '#dfe3e6', q); }
  return o + tx(x - s * 13, y + 15.5, 6.5, '#dfe3e6', u) + (v === null ? '' : at(x, y, A(v), pa('M-1.5 4L0 -18L1.5 4Z', ac))) + ci(x, y, 2.2, m(1));
}
function baseI(q, c, s) {
  const X = 170, Y = 106, m = M(q), d = s.now; let o = metal(q, c[0], c[1]);
  for (const k of [-1, 1]) for (let i = 0; i < 4; i++) { const a = 92 + i * 20; for (const [y1, y2] of [[50, 74], [76, 136], [138, 162]]) o += pa(`M${X + k * a} ${y1}H${X + k * Math.min(a + 18.5, 170)}V${y2}H${X + k * a}Z`, m(3), '#3b4045', .6); }
  o += knurl(X, Y, 103, 100.6, m(2)) + ci(X, Y, 98, m(1), '#4b5156', .8);
  for (let i = 0; i < 60; i++) if (i % 10) o += ln(X, Y, 95, i % 5 ? 91 : 87, i * 6, i % 5 ? .8 : 2.2, '#24282b');
  for (let i = 0; i < 60; i += 10) { const p = P(X, Y, 90, i * 6), a = i * 6; o += i ? at(p[0], p[1], a > 90 && a < 270 ? a + 180 : a, tx(0, 3.6, 10.5, '#24282b', i)) : pa(`M${X - 5.5} ${Y - 95}H${X + 5.5}L${X} ${Y - 85.5}Z`, c[2]); }
  o += ci(X, Y, 83, m(2), '#33383c', .8) + ci(X, Y, 79, m(4));
  for (let i = 0; i < 60; i++) if (i % 5) o += ln(X, Y, 77.5, 74, i * 6, .8, '#c3c8cc');
  for (let i = 0; i < 12; i++) for (const k of i % 3 ? [0] : [-3.2, 3.2]) { const h = i ? i % 3 ? 16 : 13 : 20; o += at(X, Y, i * 30, `<rect x="${k - 2.1}" y="-77" width="4.2" height="${h}" rx="1" fill="${m(1)}"/><rect x="${k - .8}" y="-75" width="1.6" height="${h - 4}" fill="#E5F4EA"/>`); }
  o += gauge(-1, 0, 40, 20, 18, 28, s.raw ? s.raw.t : null, '℃', c[2], m) + gauge(1, 0, 100, 50, 40, 70, s.raw ? s.raw.h : null, '%', c[2], m);
  o += `<rect x="135" y="131" width="70" height="28" rx="5" fill="${m(2)}"/><rect x="137" y="133" width="66" height="24" rx="3.5" fill="#B5C2AA"/>`;
  const n = String(d.getMonth() + 1).length + String(d.getDate()).length, r = dateSeg(d, X - (n * 10.5 + 23) / 2, 136.5, 7, 17, INK, false);
  return o + r.o + tx(r.x + 8, 150.5, 14, INK, WD[d.getDay()]);
}
function handsI(d) {
  const a = angles(d), f = (a, l, w) => at(170, 106, a, pa(`M${-w / 2} 12H${w / 2}V${-l + w * .7}L0 ${-l}L${-w / 2} ${-l + w * .7}Z`, '#eef1f3', '#1b1e20', .9) + pa(`M0 12H${w / 2}V${-l + w * .7}L0 ${-l}Z`, '#9aa1a7') + `<rect x="${-w * .2}" y="${-l + w * 1.1}" width="${w * .4}" height="${l * .55}" fill="#E5F4EA"/>`);
  return f(a.h, 47, 8) + f(a.m, 71, 6);
}

/* ---- J メタルの温湿度計 ---- */
function meter(x, y, lo, hi, step, sub, bands, name, u, v, txt, m) {
  const A = q => -125 + 250 * (clamp(q, lo, hi) - lo) / (hi - lo);
  let o = knurl(x, y, 82, 80, m(2)) + ci(x, y, 78, m(1), '#4b5156', .8) + ci(x, y, 70, m(2), '#33383c', .8) + ci(x, y, 67, m(4));
  for (const [a, b, c] of bands) o += arc(x, y, 62.5, A(a) + .6, A(b) - .6, 4, c);
  for (let q = lo; q <= hi; q += sub) { const big = (q - lo) % step === 0; o += ln(x, y, 59, big ? 50 : 55, A(q), big ? 2.4 : .9, '#dfe3e6'); }
  for (let q = lo; q <= hi; q += step) { const p = P(x, y, 41, A(q)); o += tx(p[0], +p[1] + 4, 11.5, '#EFF2F4', q); }
  o += tx(x, y + 26, 10.5, '#c3c8cc', name) + lcd(x, y + 34, 54, 21, txt, 7.2, 14.5, u, m(2));
  return o + (v === null ? '' : at(x, y, A(v), pa('M-3 12H3L1.2 -56L0 -61L-1.2 -56Z', '#E24B4A', '#1b1e20', .5))) + ci(x, y, 6.5, m(1), '#1b1e20', .8) + ci(x, y, 2.2, '#33383c');
}

/* ---- K グラフ ---- */
const TC = '#F0997B', HU = '#85B7EB';
// 目盛り：きりのよい数で3〜5本
export function scale(lo, hi, steps, min, max) {
  for (const st of steps) { let a = Math.floor(lo / st) * st, b = Math.ceil(hi / st) * st; if (b - a < 2 * st) { if (b < hi + st / 2 || a <= min) b += st; else a -= st; } while (b - a < 2 * st) b += st; if (b > max) { a -= b - max; b = max; } if ((b - a) / st <= 4) return { a, b, st }; }
  const st = steps.at(-1); return { a: Math.floor(lo / st) * st, b: Math.ceil(hi / st) * st, st };
}
function graph(s, mon) {
  const g = s.graph, L = 34, R = 302, N = g.length, sx = i => L + 6 + i * (R - L - 12) / (N - 1), have = g.filter(x => x.n), week = mon === 6;
  let o = tx(12, 25, 20, '#EFEFEF', hm(s.now), 'start') + tx(72, 24, 12, '#D1D1D1', `${mon}か月`, 'start') + `<rect x="113" y="14" width="9" height="9" rx="2" fill="${TC}"/>` + tx(125, 23, 10.5, '#D1D1D1', '温度 ℃（最低〜最高）', 'start') + ci(247, 18.5, 4, HU) + tx(254, 23, 10.5, '#D1D1D1', '湿度 %（平均）', 'start');
  if (!have.length) return o + tx(170, 116, 15, '#B3B3B3', 'まだ記録がありません');
  const T = scale(Math.min(...have.map(x => x.lo)), Math.max(...have.map(x => x.hi)), [5, 10, 20], -60, 100), H = scale(Math.min(...have.map(x => x.h)), Math.max(...have.map(x => x.h)), [10, 20, 25, 50], 0, 100);
  const y1 = v => 119 - (v - T.a) / (T.b - T.a) * 80, y2 = v => 190 - (v - H.a) / (H.b - H.a) * 52, f = n => n.toFixed(1);
  for (let v = T.a; v <= T.b; v += T.st) o += li(L, f(y1(v)), R, f(y1(v)), '#3d4145', .8) + tx(L - 6, f(y1(v) + 4), 11, '#B3B3B3', v, 'end');
  for (let v = H.a; v <= H.b; v += H.st) o += li(L, f(y2(v)), R, f(y2(v)), '#3d4145', .8) + ((v - H.a) / H.st % ((H.b - H.a) / H.st > 3 ? 2 : 1) ? '' : tx(L - 6, f(y2(v) + 4), 11, '#B3B3B3', v, 'end'));
  const w = Math.min(7, (R - L - 12) / (N - 1) * .68);
  g.forEach((x, i) => { if (x.n) { const h = Math.max(1.5, y1(x.lo) - y1(x.hi)); o += `<rect x="${f(sx(i) - w / 2)}" y="${f(y1(x.hi))}" width="${f(w)}" height="${f(h)}" rx="${f(Math.min(2, w / 2))}" fill="${i === N - 1 ? '#F26A2E' : TC}"/>`; } });
  // 記録のない日は線を切る
  let d = '', pen = false, last = -1; g.forEach((x, i) => { if (x.n) { d += (pen ? 'L' : 'M') + f(sx(i)) + ' ' + f(y2(x.h)); pen = true; last = i; if (!(g[i - 1] || {}).n && !(g[i + 1] || {}).n) o += ci(f(sx(i)), f(y2(x.h)), 1.8, HU); } else pen = false; });
  o += `<path d="${d}" fill="none" stroke="${HU}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>` + ci(f(sx(last)), f(y2(g[last].h)), 3.6, HU, '#0b0b0b', 1.5);
  if (s.raw) o += tx(R + 3, f(clamp(y1(s.raw.t), 39, 119) + 4), 12, TC, s.t, 'start') + tx(R + 3, f(clamp(y2(s.raw.h), 138, 190) + 4), 12, HU, s.h, 'start');
  g.forEach((x, i) => {
    if (mon === 1) { if ((N - 1 - i) % 7 === 0) o += tx(f(sx(i)), 207, 11, '#B3B3B3', `${x.d.getMonth() + 1}/${x.d.getDate()}`); return; }
    const e = new Date(x.d); e.setDate(e.getDate() + (week ? 6 : 0));   // 1日をふくむところに「○月」
    if (x.d.getDate() === 1 || e.getMonth() !== x.d.getMonth()) o += li(f(sx(i)), 190, f(sx(i)), 194, '#B3B3B3', .8) + tx(f(sx(i)), 207, 11, '#B3B3B3', `${e.getMonth() + 1}月`);
  });
  return o;
}

/* ---- 画面の一覧。base=変わらない絵、hands=時針と分針、sec=秒針（x,y が中心） ---- */
const secE = { x: 170, y: 140, smooth: false, under: true, o: ln(170, 140, -4, 12, 0, 1, '#993C1D') };
function baseE() {
  const x = 170, y = 106, R = 98, N = '#042C53', G = '#854F0B';
  let o = ci(x, y, R, '#BA7517') + ci(x, y, R - 3, '#FAEEDA') + ci(x, y, R - 7, 'none', G, .8) + ci(x, y, R - 13, 'none', G, .8);
  for (let i = 0; i < 60; i++) o += ln(x, y, R - 7, R - 13, i * 6, i % 5 ? .7 : 2.4, N);
  ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((n, i) => { const q = P(x, y, R - 26, i * 30); o += at(q[0], q[1], i * 30, tx(0, 5.5, 16, N, n, 'middle', 'font-family="Georgia,serif"')); });
  o += ci(x, y + 34, 15, 'none', G, .8); for (let i = 0; i < 12; i++) o += ln(x, y + 34, 12, 15, i * 30, i % 3 ? .6 : 1.4, N);
  return o;
}
function handsE(d) {
  const a = angles(d), N = '#042C53', f = (a, l, w) => at(170, 106, a, `<path d="M0 12V${-l}" stroke="${N}" stroke-width="${w}" stroke-linecap="round"/>` + ci(0, -l * .72, w * 1.7, '#FAEEDA', N, w * .7));
  return f(a.h, 51, 3.4) + f(a.m, 76.4, 2.6) + ci(170, 106, 4, N);
}
const secLine = (o, c, cap) => ({ x: 170, y: 106, smooth: true, o: at(170, 106, 0, pa(o, c)) + cap });
const gD = s => s.raw ? [104, 106, 92] : [170, 106, 98];   // 温湿度がないときは時計だけ大きく
export const FACE = {
  D: { base: s => dialD(170, 106, 98, s.now), hands: s => handsD(170, 106, 98, s.now), sec: () => secD(170, 106, 98) },
  E: { base: baseE, hands: s => handsE(s.now), sec: () => secE },
  F: { base: s => fans(s, [88, 138, 84], [252, 138, 84]) + tx(170, 30, 24, '#EFEFEF', hm(s.now)) + cozy(s, 170, 197, 15) },
  G: { base: s => dialD(...gD(s), s.now) + (s.raw ? fans(s, [270, 82, 62], [270, 182, 62]) : ''), hands: s => handsD(...gD(s), s.now), sec: s => secD(...gD(s)) },
  H: { base: s => baseH(HC[s.colorH], s.now), hands: s => handsH(HC[s.colorH], s.now), sec: s => { const c = HC[s.colorH]; return secLine('M-2.4 20H2.4L.8 0V-74H-.8V0Z', c.ac, ci(170, 106, 6, c.hi, '#000', .8) + ci(170, 106, 2.6, c.ac)); } },
  I: { base: (s, q) => baseI(q, IC[s.colorI], s), hands: s => handsI(s.now), sec: s => { const c = IC[s.colorI][2]; return secLine('M-1.8 20H1.8L.7 0V-75H-.7V0Z', c, ci(170, 106, 5, '#b9bfc4', '#1b1e20', .8) + ci(170, 106, 1.8, c)); } },
  J: { base: (s, q) => { const m = M(q), v = s.raw; return metal(q, '#3a4046', '#0c0e10') + meter(86, 86, 0, 40, 10, 2, [[0, 18, '#4A95DD'], [18, 28, '#7FB23A'], [28, 40, '#E24B4A']], '温度', '℃', v ? v.t : null, s.t, m) + meter(254, 86, 0, 100, 20, 5, [[0, 40, '#EFA62B'], [40, 70, '#7FB23A'], [70, 100, '#4A95DD']], '湿度', '%', v ? v.h : null, s.h, m) + lcd(170, 180, 60, 24, hm(s.now), 8.4, 16.5, '', m(2)) + cozy(s, 62, 197, 15) + tx(278, 197, 13, '#c3c8cc', md(s.now)); } },
  K1: { base: s => graph(s, 1) }, K3: { base: s => graph(s, 3) }, K6: { base: s => graph(s, 6) }
};
// 絵を描き直すきっかけになるもの
export const faceKey = s => [s.style, s.colorH, s.colorI, s.now.toDateString(), s.t, s.h, !!s.raw, s.comfort ? s.comfort.text : '', s.graphAt || '', /[FJK]/.test(s.style) ? hm(s.now) : ''].join();
