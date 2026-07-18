import { fmtTime } from './models.js';

const C = {
  actual: '#2563A8',
  base: '#9A9A93',
  target: '#1D9E75',
  slow: '#D0453E',
  grid: '#E7E6E1',
  text: '#6B6B66',
  band: 'rgba(37,99,168,0.08)'
};

function el(tag, attrs) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  return e;
}

export function raceChart(container, record, event) {
  container.innerHTML = '';
  const laps = record.laps || [];
  if (!laps.length) { container.textContent = '区間データがありません'; return; }

  const W = 340, H = 230, PL = 46, PR = 12, PT = 14, PB = 30;
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img' });

  const dist = laps[laps.length - 1].pointM;
  const pts = [{ pointM: 0, cumulativeMs: 0 }].concat(laps);
  const base = event && event.baseTimeMs ? event.baseTimeMs : null;
  const target = event && event.targetTimeMs ? event.targetTimeMs : null;

  let maxY = record.totalTimeMs;
  if (base) maxY = Math.max(maxY, base);
  if (target) maxY = Math.max(maxY, target);
  maxY *= 1.05;

  const x = m => PL + (m / dist) * (W - PL - PR);
  const y = ms => PT + (ms / maxY) * (H - PT - PB);

  for (let i = 0; i <= 4; i++) {
    const v = (maxY / 4) * i;
    svg.appendChild(el('line', { x1: PL, y1: y(v), x2: W - PR, y2: y(v), stroke: C.grid, 'stroke-width': 1 }));
    const t = el('text', { x: PL - 4, y: y(v) + 4, 'text-anchor': 'end', 'font-size': 9, fill: C.text });
    t.textContent = fmtTime(v).replace('.00', '');
    svg.appendChild(t);
  }
  laps.forEach(l => {
    const t = el('text', { x: x(l.pointM), y: H - PB + 14, 'text-anchor': 'middle', 'font-size': 9, fill: C.text });
    t.textContent = l.pointM;
    svg.appendChild(t);
  });

  const refLine = (totalMs, color) => {
    svg.appendChild(el('line', { x1: x(0), y1: y(0), x2: x(dist), y2: y(totalMs), stroke: color, 'stroke-width': 1.5, 'stroke-dasharray': '5 4' }));
  };
  if (base) refLine(base, C.base);
  if (target) refLine(target, C.target);

  const path = pts.map((p, i) => (i ? 'L' : 'M') + x(p.pointM) + ' ' + y(p.cumulativeMs)).join(' ');
  svg.appendChild(el('path', { d: path, fill: 'none', stroke: C.actual, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));

  laps.forEach((l, i) => {
    const segDist = l.pointM - (i ? laps[i - 1].pointM : 0);
    let dot = C.actual;
    if (base && l.splitMs / segDist > base / dist) dot = C.slow;
    else if (target && l.splitMs / segDist < target / dist) dot = C.target;
    svg.appendChild(el('circle', { cx: x(l.pointM), cy: y(l.cumulativeMs), r: 3.5, fill: dot }));
  });

  container.appendChild(svg);

  const legend = document.createElement('div');
  legend.className = 'chart-legend';
  legend.innerHTML =
    '<span><i style="background:' + C.actual + '"></i>実走</span>' +
    (base ? '<span><i style="background:' + C.base + '"></i>基準 ' + fmtTime(base) + '</span>' : '') +
    (target ? '<span><i style="background:' + C.target + '"></i>目標 ' + fmtTime(target) + '</span>' : '');
  container.appendChild(legend);
}

export function trendChart(container, series, opts = {}) {
  container.innerHTML = '';
  const vals = series.filter(s => s.bestMs != null);
  const W = 340, H = 210, PL = 46, PR = 12, PT = 12, PB = 26;
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img' });

  if (!vals.length) {
    const t = el('text', { x: W / 2, y: H / 2, 'text-anchor': 'middle', 'font-size': 12, fill: C.text });
    t.textContent = 'この期間の記録はありません';
    svg.appendChild(t);
    container.appendChild(svg);
    return;
  }

  let lo = Math.min(...vals.map(v => v.bestMs));
  let hi = Math.max(...vals.map(v => v.bestMs));
  if (opts.baseMs) { lo = Math.min(lo, opts.baseMs); hi = Math.max(hi, opts.baseMs); }
  if (opts.targetMs) { lo = Math.min(lo, opts.targetMs); hi = Math.max(hi, opts.targetMs); }
  const pad = Math.max((hi - lo) * 0.15, 500);
  lo -= pad; hi += pad;

  const n = series.length;
  const x = i => PL + (n > 1 ? (i / (n - 1)) * (W - PL - PR) : (W - PL - PR) / 2);
  const y = ms => PT + ((ms - lo) / (hi - lo)) * (H - PT - PB);

  if (opts.periods && opts.periods.length) {
    opts.periods.forEach(p => {
      let i0 = -1, i1 = -1;
      series.forEach((s, i) => {
        const inP = s.dateKey.length === 7
          ? (s.dateKey >= p.startDate.slice(0, 7) && s.dateKey <= p.endDate.slice(0, 7))
          : (s.dateKey >= p.startDate && s.dateKey <= p.endDate);
        if (inP) { if (i0 < 0) i0 = i; i1 = i; }
      });
      if (i0 >= 0) {
        const bx = i0 > 0 ? (x(i0 - 1) + x(i0)) / 2 : PL;
        const ex = i1 < n - 1 ? (x(i1) + x(i1 + 1)) / 2 : W - PR;
        svg.appendChild(el('rect', { x: bx, y: PT, width: ex - bx, height: H - PT - PB, fill: C.band }));
      }
    });
  }

  for (let i = 0; i <= 3; i++) {
    const v = lo + ((hi - lo) / 3) * i;
    svg.appendChild(el('line', { x1: PL, y1: y(v), x2: W - PR, y2: y(v), stroke: C.grid, 'stroke-width': 1 }));
    const t = el('text', { x: PL - 4, y: y(v) + 3, 'text-anchor': 'end', 'font-size': 9, fill: C.text });
    t.textContent = fmtTime(v).slice(0, -3);
    svg.appendChild(t);
  }

  const step = Math.max(1, Math.ceil(n / 8));
  series.forEach((s, i) => {
    if (i % step === 0 || i === n - 1) {
      const t = el('text', { x: x(i), y: H - PB + 13, 'text-anchor': 'middle', 'font-size': 8.5, fill: C.text });
      t.textContent = s.label;
      svg.appendChild(t);
    }
  });

  const ref = (ms, color) => svg.appendChild(el('line', { x1: PL, y1: y(ms), x2: W - PR, y2: y(ms), stroke: color, 'stroke-width': 1.5, 'stroke-dasharray': '5 4' }));
  if (opts.baseMs) ref(opts.baseMs, C.base);
  if (opts.targetMs) ref(opts.targetMs, C.target);

  let d = '', started = false;
  series.forEach((s, i) => {
    if (s.bestMs == null) return;
    d += (started ? ' L' : 'M') + x(i) + ' ' + y(s.bestMs);
    started = true;
  });
  svg.appendChild(el('path', { d, fill: 'none', stroke: C.actual, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));

  series.forEach((s, i) => {
    if (s.bestMs == null) return;
    const c = el('circle', { cx: x(i), cy: y(s.bestMs), r: 4, fill: C.actual, 'data-datekey': s.dateKey, style: 'cursor:pointer' });
    if (opts.onPoint) c.addEventListener('click', () => opts.onPoint(s));
    svg.appendChild(c);
  });

  container.appendChild(svg);
}
