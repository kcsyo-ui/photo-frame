// 緯度・経度 → 市町村名（端末の中だけで調べる。座標は外に送らない）
let table = null, loading = null;
function build(o) {
  return o.m.map(([pref, name, rings]) => {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const rs = rings.map(f => {
      const a = new Int32Array(f.length); let x = 0, y = 0;
      for (let i = 0; i < f.length; i += 2) { a[i] = x += f[i]; a[i + 1] = y += f[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      return a;
    });
    return { label: pref + ' ' + name, rs, x0, y0, x1, y1 };
  });
}
export function findPlace(t, q, lat, lon) {
  const x = lon * q, y = lat * q, near = 20;   // near: 海岸線などの外れは約2kmまで近い方に寄せる
  let best = '', bd = near * near;
  for (const m of t) {
    if (x < m.x0 - near || x > m.x1 + near || y < m.y0 - near || y > m.y1 + near) continue;
    let inside = false;
    for (const r of m.rs) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
      const dx = xj - xi, dy = yj - yi, k = Math.max(0, Math.min(1, ((x - xi) * dx + (y - yi) * dy) / (dx * dx + dy * dy || 1)));
      const d = ((x - xi - k * dx) * .82) ** 2 + (y - yi - k * dy) ** 2;
      if (d < bd) { bd = d; best = m.label; }
    }
    if (inside) return m.label;
  }
  return best;
}
export async function placeName(lat, lon) {
  if (!table) {
    loading = loading || fetch('places.json').then(r => r.json()).then(o => { table = { q: o.q, t: build(o) }; }).finally(() => { loading = null; });
    await loading;
  }
  return findPlace(table.t, table.q, lat, lon);
}
export const buildTable = build;
