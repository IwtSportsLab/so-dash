import { storage } from './storage.js';
import { fmtTime, parseTimeStr, generateSplits, newRecord, lapsFromSplits, validateRecord, todayStr, uuid, escapeHtml as esc } from './models.js';
import { serialize, parse } from './sodash-format.js';
import { dayBest3, allTimeBest3, trendSeries, periodSummary } from './best-aggregate.js';
import { raceChart, trendChart } from './chart.js';

const $ = id => document.getElementById(id);
let events = [], profile = {}, periods = [], gears = [];
let currentEventId = null;
let lastSavedRecord = null;
let gran = 'week';
let anchorDate = todayStr();

/* ───────── 初期化 ───────── */
async function boot() {
  await storage.init();
  profile = await storage.getProfile();
  events = await storage.getEvents();
  periods = await storage.getPeriods();
  gears = await storage.getGears();
  currentEventId = storage.getUI('currentEventId', events[0] && events[0].id);
  if (!events.find(e => e.id === currentEventId)) currentEventId = events[0] && events[0].id;

  buildSizeSelect();
  bindTabs();
  bindStatus();
  bindRecord();
  bindBest();
  renderAll();

  if (!profile.name) onboarding();
}

function renderAll() {
  renderStatus();
  renderEventChips();
  renderTimeSetting();
  renderManualSplits();
}

/* ───────── オンボーディング ───────── */
function onboarding() {
  dialog(`
    <h3>ようこそ So Dash! へ 🏃</h3>
    <p class="notice" style="margin-bottom:10px">仲間と、記録を残しあう。まずは呼び名だけ教えてください。<strong>ニックネームでOK・本名は不要です</strong>（あとで変更できます）。</p>
    <div class="field"><input type="text" id="ob-name" placeholder="たろう / T.Y など"></div>
    <div class="actions">
      <button class="btn" data-act="skip">スキップ</button>
      <button class="btn primary" data-act="ok">はじめる</button>
    </div>
  `, async (act, root) => {
    if (act === 'ok') {
      const v = root.querySelector('#ob-name').value.trim();
      if (v) { profile.name = v; await storage.setProfile(profile); renderStatus(); }
    }
    return true;
  });
}

/* ───────── 共通ダイアログ ───────── */
function dialog(html, onAction) {
  const root = $('dialog-root');
  root.innerHTML = `<div class="dialog-bg"><div class="dialog">${html}</div></div>`;
  root.querySelectorAll('[data-act]').forEach(b => {
    b.addEventListener('click', async () => {
      const close = await onAction(b.dataset.act, root);
      if (close !== false) root.innerHTML = '';
    });
  });
}

/* ───────── タブ ───────── */
function bindTabs() {
  $('tab-status').onclick = () => showTab('status');
  $('tab-record').onclick = () => showTab('record');
}
function showTab(t) {
  $('screen-status').classList.toggle('hidden', t !== 'status');
  $('screen-record').classList.toggle('hidden', t !== 'record');
  $('tab-status').classList.toggle('on', t === 'status');
  $('tab-record').classList.toggle('on', t === 'record');
}

/* ───────── ① ステータス ───────── */
function buildSizeSelect() {
  const sel = $('g-size');
  sel.innerHTML = '<option value="">—</option>';
  for (let s = 10.0; s <= 19.5; s += 0.5) {
    sel.innerHTML += `<option value="${s.toFixed(1)}">${s.toFixed(1)} cm</option>`;
  }
}

function bindStatus() {
  const bindField = (id, key, num) => {
    $(id).addEventListener('change', async e => {
      profile[key] = num ? (e.target.value === '' ? null : parseFloat(e.target.value)) : (e.target.value || null);
      await storage.setProfile(profile);
    });
  };
  bindField('p-name', 'name'); bindField('p-age', 'age', true); bindField('p-gender', 'gender');
  bindField('p-aff', 'affiliation'); bindField('p-height', 'heightCm', true); bindField('p-weight', 'weightKg', true);
  bindField('f-venue', 'defVenue'); bindField('f-wind', 'defWindMs', true);

  const chipGroup = (groupId, key) => {
    $(groupId).querySelectorAll('.chip').forEach(c => {
      c.addEventListener('click', async () => {
        profile[key] = profile[key] === c.dataset.v ? null : c.dataset.v;
        await storage.setProfile(profile);
        renderStatus();
      });
    });
  };
  chipGroup('f-weather', 'defWeather');
  chipGroup('f-surface', 'defSurface');

  $('g-add').onclick = async () => {
    const g = {
      id: uuid(),
      maker: $('g-maker').value.trim() || null,
      model: $('g-model').value.trim() || null,
      category: $('g-cat').value || null,
      size: $('g-size').value ? parseFloat($('g-size').value) : null
    };
    if (!g.maker && !g.model) return;
    gears.push(g); await storage.setGears(gears);
    $('g-maker').value = ''; $('g-model').value = ''; $('g-cat').value = ''; $('g-size').value = '';
    renderStatus();
  };

  $('pd-add').onclick = async () => {
    const name = $('pd-name').value.trim(), s = $('pd-start').value, e = $('pd-end').value;
    if (!name || !s || !e) return alert('期間名・開始日・終了日を入力してください');
    if (s > e) return alert('開始日は終了日より前にしてください');
    periods.push({ id: uuid(), name, startDate: s, endDate: e });
    await storage.setPeriods(periods);
    $('pd-name').value = ''; $('pd-start').value = ''; $('pd-end').value = '';
    renderStatus();
  };
}

function renderStatus() {
  $('p-name').value = profile.name || '';
  $('p-age').value = profile.age ?? '';
  $('p-gender').value = profile.gender || '';
  $('p-aff').value = profile.affiliation || '';
  $('p-height').value = profile.heightCm ?? '';
  $('p-weight').value = profile.weightKg ?? '';
  $('f-venue').value = profile.defVenue || '';
  $('f-wind').value = profile.defWindMs ?? '';
  $('f-weather').querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c.dataset.v === profile.defWeather));
  $('f-surface').querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c.dataset.v === profile.defSurface));

  $('gear-list').innerHTML = gears.map(g => `
    <div class="day-item"><span>${esc(g.maker || '')} ${esc(g.model || '')}</span>
    <span class="meta">${{ spike: 'スパイク', running: 'ランニング', school: '学校指定' }[g.category] || ''} ${g.size ? esc(g.size) + 'cm' : ''}</span>
    <button class="del" data-id="${esc(g.id)}">✕</button></div>`).join('') || '<p class="notice">未登録</p>';
  $('gear-list').querySelectorAll('.del').forEach(b => b.onclick = async () => {
    gears = gears.filter(g => g.id !== b.dataset.id); await storage.setGears(gears); renderStatus();
  });

  $('period-list').innerHTML = periods.map(p => `
    <div class="day-item"><span>${esc(p.name)}</span>
    <span class="meta">${esc(p.startDate).replace(/-/g, '/')} 〜 ${esc(p.endDate).replace(/-/g, '/')}</span>
    <button class="del" data-id="${esc(p.id)}">✕</button></div>`).join('') || '<p class="notice">未登録</p>';
  $('period-list').querySelectorAll('.del').forEach(b => b.onclick = async () => {
    periods = periods.filter(p => p.id !== b.dataset.id); await storage.setPeriods(periods); renderStatus();
  });
}

/* ───────── ② 記録: 種目 ───────── */
function curEvent() { return events.find(e => e.id === currentEventId); }

function renderEventChips() {
  const box = $('event-chips');
  box.innerHTML = '';
  events.sort((a, b) => a.sortOrder - b.sortOrder).forEach(ev => {
    const c = document.createElement('button');
    c.className = 'chip' + (ev.id === currentEventId ? ' on' : '');
    c.textContent = ev.label;
    c.onclick = () => { currentEventId = ev.id; storage.setUI('currentEventId', ev.id); renderEventChips(); renderTimeSetting(); renderManualSplits(); if (!$('record-best').classList.contains('hidden')) renderBest(); };
    let timer;
    c.addEventListener('touchstart', () => { timer = setTimeout(() => editEvent(ev), 600); }, { passive: true });
    c.addEventListener('touchend', () => clearTimeout(timer));
    c.addEventListener('contextmenu', e => { e.preventDefault(); editEvent(ev); });
    box.appendChild(c);
  });
  if (events.filter(e => e.isCustom).length < 3) {
    const add = document.createElement('button');
    add.className = 'chip add';
    add.textContent = '＋';
    add.onclick = addCustomEvent;
    box.appendChild(add);
  }
}

function addCustomEvent() {
  dialog(`
    <h3>カスタム種目を追加</h3>
    <div class="field"><label>距離 (m)</label><input type="number" id="ce-dist" placeholder="600"></div>
    <div class="field"><label>区間ポイント (カンマ区切り・自動生成を編集可)</label><input type="text" id="ce-pts"></div>
    <div class="actions"><button class="btn" data-act="cancel">キャンセル</button><button class="btn primary" data-act="ok">作成</button></div>
  `, async (act, root) => {
    if (act !== 'ok') return true;
    const d = parseInt(root.querySelector('#ce-dist').value, 10);
    if (!d || d < 100) { alert('距離を入力してください (100m以上)'); return false; }
    let pts = root.querySelector('#ce-pts').value.split(',').map(s => parseInt(s, 10)).filter(n => !isNaN(n) && n > 0);
    if (!pts.length) pts = generateSplits(d);
    pts = [...new Set(pts)].sort((a, b) => a - b);
    if (pts[pts.length - 1] !== d) pts.push(d);
    const ev = { id: 'c' + uuid().slice(0, 6), distanceM: d, label: d + 'm', isCustom: true, pointsM: pts, baseTimeMs: null, targetTimeMs: null, sortOrder: 10 + events.length };
    events.push(ev); await storage.setEvents(events);
    currentEventId = ev.id; storage.setUI('currentEventId', ev.id);
    renderAll();
    return true;
  });
  const distInput = document.querySelector('#ce-dist');
  distInput.addEventListener('input', () => {
    const d = parseInt(distInput.value, 10);
    document.querySelector('#ce-pts').value = d >= 100 ? generateSplits(d).join(',') : '';
  });
}

function editEvent(ev) {
  dialog(`
    <h3>${ev.label} の区間設定</h3>
    <div class="field"><label>区間ポイント (カンマ区切り)</label><input type="text" id="ee-pts" value="${ev.pointsM.join(',')}"></div>
    <div class="actions">
      ${ev.isCustom ? '<button class="btn danger" data-act="del">削除</button>' : ''}
      <button class="btn" data-act="cancel">キャンセル</button>
      <button class="btn primary" data-act="ok">保存</button>
    </div>
  `, async (act, root) => {
    if (act === 'del') {
      if (!confirm(ev.label + ' を削除しますか？この種目の記録は残りますが表示されなくなります。')) return false;
      events = events.filter(e => e.id !== ev.id);
      await storage.setEvents(events);
      if (currentEventId === ev.id) currentEventId = events[0] && events[0].id;
      renderAll();
      return true;
    }
    if (act !== 'ok') return true;
    let pts = root.querySelector('#ee-pts').value.split(',').map(s => parseInt(s, 10)).filter(n => !isNaN(n) && n > 0);
    pts = [...new Set(pts)].sort((a, b) => a - b);
    if (!pts.length || pts[pts.length - 1] !== ev.distanceM) { alert('最終ポイントは ' + ev.distanceM + ' にしてください'); return false; }
    if (pts.length < 2) { alert('区間は2つ以上必要です'); return false; }
    ev.pointsM = pts;
    await storage.setEvents(events);
    renderManualSplits();
    return true;
  });
}

/* ───────── 基準・目標 ───────── */
function renderTimeSetting() {
  const ev = curEvent();
  $('ts-base-v').textContent = ev && ev.baseTimeMs ? fmtTime(ev.baseTimeMs) : '—';
  $('ts-target-v').textContent = ev && ev.targetTimeMs ? fmtTime(ev.targetTimeMs) : '—';
}

function bindTimeSetting(id, key, label) {
  $(id).onclick = () => {
    const ev = curEvent(); if (!ev) return;
    dialog(`
      <h3>${ev.label} の${label}</h3>
      <div class="field"><input type="text" id="tv" class="mono" placeholder="2:00.00" value="${ev[key] ? fmtTime(ev[key]) : ''}"></div>
      <div class="actions"><button class="btn" data-act="clear">クリア</button><button class="btn" data-act="cancel">キャンセル</button><button class="btn primary" data-act="ok">保存</button></div>
    `, async (act, root) => {
      if (act === 'clear') { ev[key] = null; }
      else if (act === 'ok') {
        const ms = parseTimeStr(root.querySelector('#tv').value);
        if (ms == null) { alert('形式: 2:00.00 または 秒数'); return false; }
        ev[key] = ms;
      } else return true;
      await storage.setEvents(events);
      renderTimeSetting();
      return true;
    });
  };
}

/* ───────── 手入力 ───────── */
function renderManualSplits() {
  const ev = curEvent(); if (!ev) return;
  $('m-date').value = todayStr();
  $('m-venue').value = profile.defVenue || '';
  const box = $('m-splits');
  box.innerHTML = '';
  let prev = 0;
  ev.pointsM.forEach((p, i) => {
    const row = document.createElement('div');
    row.className = 'split-row';
    row.innerHTML = `<span class="pt">${prev}→${p}m</span><input type="text" class="mono sp" inputmode="decimal" placeholder="15.0" data-i="${i}"><span class="cum mono" id="cum-${i}"></span>`;
    box.appendChild(row);
    prev = p;
  });
  box.querySelectorAll('.sp').forEach(inp => inp.addEventListener('input', updateManualTotal));
  updateManualTotal();
}

function readManualSplits() {
  return [...$('m-splits').querySelectorAll('.sp')].map(inp => parseTimeStr(inp.value));
}

function updateManualTotal() {
  const splits = readManualSplits();
  let cum = 0;
  splits.forEach((s, i) => {
    if (s != null) cum += s;
    $('cum-' + i).textContent = s != null ? fmtTime(cum) : '';
  });
  $('m-total').textContent = fmtTime(splits.every(s => s != null) && splits.length ? cum : (splits.some(s => s != null) ? cum : 0));
}

async function saveManual() {
  const ev = curEvent(); if (!ev) return;
  const splits = readManualSplits();
  if (splits.some(s => s == null)) return alert('すべての区間タイムを入力してください (例: 15.0)');
  const laps = lapsFromSplits(splits, ev.pointsM);
  const r = newRecord({
    eventId: ev.id,
    totalTimeMs: laps[laps.length - 1].cumulativeMs,
    runDate: $('m-date').value || todayStr(),
    laps,
    venue: $('m-venue').value.trim() || null,
    weather: profile.defWeather || null,
    surface: profile.defSurface || null,
    windMs: profile.defWindMs ?? null,
    inputMethod: 1,
    playerName: profile.name || null
  });
  const v = validateRecord(r);
  if (!v.ok) return alert(v.errors.join('\n'));
  await saveAndShowChart(r, ev);
  renderManualSplits();
}

async function saveAndShowChart(r, ev) {
  const all = await storage.getRecords({ eventId: ev.id });
  const isPB = !all.length || r.totalTimeMs < Math.min(...all.map(x => x.totalTimeMs));
  await storage.addRecord(r);
  lastSavedRecord = r;
  $('chart-title').innerHTML = `${ev.label} ${fmtTime(r.totalTimeMs)} <span class="notice">${r.runDate.replace(/-/g, '/')}</span>` + (isPB ? '<span class="pb-badge">PB!</span>' : '');
  raceChart($('race-chart'), r, ev);
  $('panel-chart').classList.remove('hidden');
  $('share-hint').textContent = '';
  $('panel-chart').scrollIntoView({ behavior: 'smooth' });
}

/* ───────── 貼り付け ───────── */
async function loadPaste() {
  const res = parse($('paste-text').value);
  const box = $('paste-result');
  // [SECURITY S5/H4] 外部由来テキストのプレビューは必ず esc() 経由。URL はリンク化しない（不活性の文字列として表示）
  if (!res.ok) { box.innerHTML = `<div class="warn">${esc(res.error)}</div>`; return; }
  const d = res.data;
  let ev = events.find(e => e.distanceM === d.distanceM);
  let evNote = ev ? ev.label + ' として保存' : null;
  if (!ev && events.filter(e => e.isCustom).length < 3) evNote = d.distanceM + 'm (カスタム種目を自動作成)';
  if (!ev && events.filter(e => e.isCustom).length >= 3) {
    box.innerHTML = `<div class="warn">${d.distanceM}m に対応する種目がなく、カスタム枠も満杯です。不要なカスタム種目を削除してください。</div>`;
    return;
  }
  box.innerHTML = `
    <div class="ok-msg">読み込みOK — 内容を確認してください</div>
    <div class="day-item"><span>${esc(d.playerName || '(選手名なし)')}</span><span class="meta">${esc(evNote)}</span></div>
    <div class="day-item"><span class="t mono">${fmtTime(d.totalTimeMs)}</span><span class="meta">${esc(d.date).replace(/-/g, '/')}${d.measuredBy ? ' / 計測: ' + esc(d.measuredBy) : ''}</span></div>
    ${res.warn ? `<div class="warn">⚠ ${esc(res.warn)}<br>ラップ合計を総タイムとして採用します</div>` : ''}
    <button class="btn primary wide" id="paste-save" style="margin-top:10px">自分の記録として保存</button>`;
  $('paste-save').onclick = async () => {
    if (!ev) {
      ev = { id: 'c' + uuid().slice(0, 6), distanceM: d.distanceM, label: d.distanceM + 'm', isCustom: true, pointsM: d.pointsM || generateSplits(d.distanceM), baseTimeMs: null, targetTimeMs: null, sortOrder: 10 + events.length };
      events.push(ev); await storage.setEvents(events);
    }
    let laps = [], total = d.totalTimeMs;
    if (d.lapsMs) {
      const pts = d.pointsM || (d.lapsMs.length === ev.pointsM.length ? ev.pointsM : d.lapsMs.map((_, i) => Math.round(d.distanceM * (i + 1) / d.lapsMs.length)));
      laps = lapsFromSplits(d.lapsMs, pts);
      if (res.warn) total = laps[laps.length - 1].cumulativeMs;
    }
    const dup = (await storage.getRecords({ eventId: ev.id })).find(r => r.runDate === d.date && r.totalTimeMs === total);
    if (dup && !confirm('同じ日付・タイムの記録があります。重複して保存しますか？')) return;
    const r = newRecord({
      eventId: ev.id, totalTimeMs: total, runDate: d.date, laps,
      rawLapsMs: laps.length ? null : d.lapsMs,
      venue: d.venue, weather: d.weather, surface: d.surface, windMs: d.windMs,
      inputMethod: 3, measuredBy: d.measuredBy, playerName: profile.name || d.playerName
    });
    currentEventId = ev.id; storage.setUI('currentEventId', ev.id);
    renderEventChips(); renderTimeSetting();
    await saveAndShowChart(r, ev);
    $('paste-text').value = ''; box.innerHTML = '';
  };
}

/* ───────── 共有 ───────── */
async function copyShare() {
  if (!lastSavedRecord) return;
  const ev = events.find(e => e.id === lastSavedRecord.eventId);
  const text = serialize(lastSavedRecord, {
    playerName: lastSavedRecord.playerName || profile.name,
    eventLabel: ev ? ev.label : '',
    distanceM: ev ? ev.distanceM : null
  });
  try {
    await navigator.clipboard.writeText(text);
    $('share-hint').textContent = '✓ コピーしました。LINE に貼り付けて送信できます。';
  } catch (e) {
    prompt('コピーしてください:', text);
  }
}

/* ───────── best ───────── */
function bindBest() {
  $('btn-best').onclick = () => { $('record-input').classList.add('hidden'); $('record-best').classList.remove('hidden'); renderBest(); };
  $('btn-back-record').onclick = () => { $('record-best').classList.add('hidden'); $('record-input').classList.remove('hidden'); };
  $('gran-seg').querySelectorAll('button').forEach(b => b.onclick = () => {
    gran = b.dataset.g;
    $('gran-seg').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    renderBest();
  });
  $('nav-prev').onclick = () => shiftAnchor(-1);
  $('nav-next').onclick = () => shiftAnchor(1);
}

function shiftAnchor(dir) {
  const d = new Date(anchorDate);
  if (gran === 'day') d.setDate(d.getDate() + dir);
  else if (gran === 'week') d.setDate(d.getDate() + 7 * dir);
  else if (gran === 'month') d.setMonth(d.getMonth() + dir);
  else d.setFullYear(d.getFullYear() + dir);
  anchorDate = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  renderBest();
}

async function renderBest() {
  const ev = curEvent(); if (!ev) return;
  const records = await storage.getRecords({ eventId: ev.id });

  const best3 = allTimeBest3(records);
  const medals = ['🥇', '🥈', '🥉'];
  $('alltime-best').innerHTML = best3.length
    ? best3.map((r, i) => `<div class="best-row" data-date="${esc(r.runDate)}"><span class="medal">${medals[i]}</span><span class="t mono">${fmtTime(r.totalTimeMs)}</span><span class="meta">${esc(r.runDate).replace(/-/g, '/')}<br>${esc(r.venue || '')}</span></div>`).join('')
    : `<div class="empty">まだ ${ev.label} の記録がありません。<br>最初の1本を記録しよう！</div>`;
  $('alltime-best').querySelectorAll('.best-row').forEach(row => row.onclick = () => { gran = 'day'; anchorDate = row.dataset.date; syncGranSeg(); renderBest(); });

  const cur = $('nav-cur');
  if (gran === 'day') cur.textContent = anchorDate.replace(/-/g, '/');
  else if (gran === 'week') cur.textContent = anchorDate.replace(/-/g, '/') + ' の週';
  else if (gran === 'month') cur.textContent = anchorDate.slice(0, 7).replace('-', '/');
  else cur.textContent = anchorDate.slice(0, 4) + '年';

  if (gran === 'day') {
    $('trend-chart').innerHTML = '';
    renderDayList(records, ev);
    $('period-chip').innerHTML = '';
  } else {
    $('day-panel').classList.add('hidden');
    const series = trendSeries(records, gran, anchorDate);
    trendChart($('trend-chart'), series, {
      baseMs: ev.baseTimeMs, targetMs: ev.targetTimeMs, periods,
      onPoint: s => {
        if (s.dateKey.length === 10) { gran = 'day'; anchorDate = s.dateKey; syncGranSeg(); renderBest(); }
      }
    });
    const visible = periods.filter(p => series.some(s => s.dateKey.length === 7 ? (s.dateKey >= p.startDate.slice(0, 7) && s.dateKey <= p.endDate.slice(0, 7)) : (s.dateKey >= p.startDate && s.dateKey <= p.endDate)));
    $('period-chip').innerHTML = visible.map(p => {
      const s = periodSummary(records, p);
      const imp = s.improveMs != null ? (s.improveMs >= 0 ? '−' + (s.improveMs / 1000).toFixed(2) + 's 改善' : '+' + (-s.improveMs / 1000).toFixed(2) + 's') : '期間前の記録なし';
      return `<p class="notice" style="margin-top:6px">▨ ${esc(p.name)}: ${s.duringBestMs ? fmtTime(s.duringBestMs) : '—'} (${imp})</p>`;
    }).join('');
  }
}

function syncGranSeg() {
  $('gran-seg').querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.g === gran));
}

function renderDayList(records, ev) {
  const panel = $('day-panel');
  panel.classList.remove('hidden');
  $('day-title').textContent = anchorDate.replace(/-/g, '/') + ' の計測';
  const dayRecs = records.filter(r => r.runDate === anchorDate).sort((a, b) => a.totalTimeMs - b.totalTimeMs);
  const best3ids = dayBest3(records, anchorDate).map(r => r.id);
  const medals = ['🥇', '🥈', '🥉'];
  $('day-list').innerHTML = dayRecs.length ? dayRecs.map(r => {
    const bi = best3ids.indexOf(r.id);
    return `<div class="day-item" data-id="${esc(r.id)}">
      <span class="b3">${bi >= 0 ? medals[bi] : '・'}</span>
      <span class="t mono">${fmtTime(r.totalTimeMs)}</span>
      <span class="meta">${esc(r.venue || '')} ${r.measuredBy ? '計測:' + esc(r.measuredBy) : ''}</span>
      <button class="del" data-del="${esc(r.id)}">🗑</button>
    </div>`;
  }).join('') : '<div class="empty">この日の記録はありません</div>';

  $('day-list').querySelectorAll('.day-item').forEach(item => {
    item.onclick = e => {
      if (e.target.dataset.del) return;
      const r = dayRecs.find(x => x.id === item.dataset.id);
      if (r && r.laps && r.laps.length) {
        lastSavedRecord = r;
        $('record-best').classList.add('hidden');
        $('record-input').classList.remove('hidden');
        $('chart-title').innerHTML = `${ev.label} ${fmtTime(r.totalTimeMs)} <span class="notice">${r.runDate.replace(/-/g, '/')}</span>`;
        raceChart($('race-chart'), r, ev);
        $('panel-chart').classList.remove('hidden');
        $('share-hint').textContent = '';
        $('panel-chart').scrollIntoView();
      }
    };
  });
  $('day-list').querySelectorAll('[data-del]').forEach(b => b.onclick = async e => {
    e.stopPropagation();
    const r = dayRecs.find(x => x.id === b.dataset.del);
    const isBest = best3ids.includes(r.id);
    if (!confirm((isBest ? '⚠ ベスト記録です。' : '') + fmtTime(r.totalTimeMs) + ' の記録を削除しますか？')) return;
    await storage.deleteRecord(r.id);
    renderBest();
  });
}

/* ───────── 記録画面バインド ───────── */
function bindRecord() {
  bindTimeSetting('ts-base', 'baseTimeMs', '基準タイム');
  bindTimeSetting('ts-target', 'targetTimeMs', '目標タイム');
  $('method-seg').querySelectorAll('button').forEach(b => b.onclick = () => {
    $('method-seg').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    ['manual', 'self', 'paste'].forEach(m => $('panel-' + m).classList.toggle('hidden', m !== b.dataset.m));
  });
  $('m-save').onclick = saveManual;
  $('paste-load').onclick = loadPaste;
  $('btn-copy-share').onclick = copyShare;
  $('btn-close-chart').onclick = () => $('panel-chart').classList.add('hidden');
}

boot();
