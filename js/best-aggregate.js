function pad(n) { return String(n).padStart(2, '0'); }
function key(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function fromKey(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }

export function dayBest3(records, date) {
  return records.filter(r => r.runDate === date)
    .sort((a, b) => a.totalTimeMs - b.totalTimeMs)
    .slice(0, 3);
}

export function allTimeBest3(records) {
  return records.slice().sort((a, b) => a.totalTimeMs - b.totalTimeMs).slice(0, 3);
}

function dailyBestMap(records) {
  const m = new Map();
  records.forEach(r => {
    const cur = m.get(r.runDate);
    if (cur == null || r.totalTimeMs < cur) m.set(r.runDate, r.totalTimeMs);
  });
  return m;
}

export function trendSeries(records, granularity, anchorDate) {
  const daily = dailyBestMap(records);
  const anchor = fromKey(anchorDate);
  const out = [];
  if (granularity === 'week') {
    const monday = new Date(anchor);
    const wd = (monday.getDay() + 6) % 7;
    monday.setDate(monday.getDate() - wd);
    const names = ['月', '火', '水', '木', '金', '土', '日'];
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday); d.setDate(monday.getDate() + i);
      const k = key(d);
      out.push({ label: names[i] + ' ' + d.getDate(), dateKey: k, bestMs: daily.has(k) ? daily.get(k) : null });
    }
  } else if (granularity === 'month') {
    const y = anchor.getFullYear(), mo = anchor.getMonth();
    const last = new Date(y, mo + 1, 0).getDate();
    for (let d = 1; d <= last; d++) {
      const k = y + '-' + pad(mo + 1) + '-' + pad(d);
      out.push({ label: String(d), dateKey: k, bestMs: daily.has(k) ? daily.get(k) : null });
    }
  } else if (granularity === 'year') {
    const y = anchor.getFullYear();
    for (let mo = 1; mo <= 12; mo++) {
      const prefix = y + '-' + pad(mo);
      let best = null;
      daily.forEach((v, k) => { if (k.startsWith(prefix) && (best == null || v < best)) best = v; });
      out.push({ label: mo + '月', dateKey: prefix, bestMs: best });
    }
  }
  return out;
}

export function periodSummary(records, period) {
  let before = null, during = null;
  const from = new Date(fromKey(period.startDate));
  from.setDate(from.getDate() - 30);
  const beforeFrom = key(from);
  records.forEach(r => {
    if (r.runDate >= period.startDate && r.runDate <= period.endDate) {
      if (during == null || r.totalTimeMs < during) during = r.totalTimeMs;
    } else if (r.runDate >= beforeFrom && r.runDate < period.startDate) {
      if (before == null || r.totalTimeMs < before) before = r.totalTimeMs;
    }
  });
  return { beforeBestMs: before, duringBestMs: during, improveMs: (before != null && during != null) ? before - during : null };
}
