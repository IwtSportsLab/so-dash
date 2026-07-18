export const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id' + Date.now() + Math.random().toString(36).slice(2));

/**
 * [SECURITY S5/H8] ユーザー由来文字列の HTML エスケープ（唯一の定義）。
 * テンプレート文字列で innerHTML に挿入する値は必ずこれを経由すること。
 * 新規コードでユーザー由来値の innerHTML 直挿入はレビューで差し戻し。
 */
export function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const todayStr = () => {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};

export function fmtTime(ms) {
  if (ms == null || isNaN(ms)) return '--:--.--';
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const cs = Math.floor((ms % 1000) / 10);
  return m + ':' + String(s).padStart(2, '0') + '.' + String(cs).padStart(2, '0');
}

export function fmtSec(ms) {
  return (ms / 1000).toFixed(2);
}

export function parseTimeStr(str) {
  if (!str) return null;
  str = String(str).trim().replace(/[：]/g, ':').replace(/[．]/g, '.');
  let m = 0, rest = str;
  if (str.includes(':')) {
    const p = str.split(':');
    if (p.length !== 2) return null;
    m = parseInt(p[0], 10);
    rest = p[1];
  }
  const s = parseFloat(rest);
  if (isNaN(m) || isNaN(s) || s < 0 || s >= 60 && str.includes(':')) return null;
  return Math.round((m * 60 + s) * 1000);
}

export function generateSplits(distanceM) {
  const d = Math.round(distanceM);
  if (!d || d < 200) return [d];
  const pts = [];
  if (d <= 1000) {
    for (let p = 100; p < d; p += 100) pts.push(p);
  } else {
    let p = 100;
    pts.push(p);
    while (p + 200 < d) { p += 200; pts.push(p); }
  }
  pts.push(d);
  return pts;
}

export function defaultEvents() {
  return [
    { id: 'e800',  distanceM: 800,  label: '800m',  isCustom: false, pointsM: generateSplits(800),  baseTimeMs: null, targetTimeMs: null, sortOrder: 0 },
    { id: 'e1500', distanceM: 1500, label: '1500m', isCustom: false, pointsM: generateSplits(1500), baseTimeMs: null, targetTimeMs: null, sortOrder: 1 },
    { id: 'e3000', distanceM: 3000, label: '3000m', isCustom: false, pointsM: generateSplits(3000), baseTimeMs: null, targetTimeMs: null, sortOrder: 2 }
  ];
}

export function newRecord(partial) {
  return Object.assign({
    id: uuid(),
    eventId: null,
    totalTimeMs: 0,
    runDate: todayStr(),
    laps: [],
    rawLapsMs: null,
    venue: null, weather: null, surface: null, windMs: null, gearId: null,
    inputMethod: 1,
    measuredBy: null,
    playerName: null,
    createdAt: new Date().toISOString()
  }, partial);
}

export function lapsFromSplits(splitsMs, pointsM) {
  let cum = 0;
  return splitsMs.map((sp, i) => {
    cum += sp;
    return { pointM: pointsM[i] != null ? pointsM[i] : (i + 1), splitMs: sp, cumulativeMs: cum };
  });
}

export function validateRecord(r) {
  const errors = [];
  if (!r.runDate) errors.push('日付がありません');
  if (!r.totalTimeMs || r.totalTimeMs <= 0) errors.push('総タイムが不正です');
  if (r.laps && r.laps.length) {
    const sum = r.laps.reduce((a, l) => a + l.splitMs, 0);
    if (Math.abs(sum - r.totalTimeMs) > 300) errors.push('ラップ合計と総タイムが一致しません (差 ' + ((sum - r.totalTimeMs) / 1000).toFixed(2) + 's)');
  }
  return { ok: errors.length === 0, errors };
}
