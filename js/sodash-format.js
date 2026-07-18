import { fmtTime, parseTimeStr } from './models.js';

const APP_URL = 'so-dash.app';

/* [SECURITY S14/H5] パーサ入力の上限（外部入力の玄関） */
const MAX_INPUT_BYTES = 50 * 1024; // 50KB 超はパース前にリジェクト
const MAX_LINES = 500;             // ブロック内の行数上限
const MAX_LIST_ITEMS = 200;        // P/L 行の要素数上限
const MAX_TIME_MS = 24 * 60 * 60 * 1000; // 受理する時間は 24h 未満

/*
 * [SECURITY S4] serialize に含めてよい項目のホワイトリスト（これ以外を追加してはならない）:
 *   名前(ニックネーム前提 U) / 種目(E) / タイム(T/L/P) / 日付(D) / 競技場(V) /
 *   天候(W) / 路面(F) / 風(WD) / 計測者名(BY)
 * 年齢・性別・身長・体重・所属は【絶対に含めない】（LINE 上を流通し転送で
 * 意図しない相手に届き得るため）。tests/security.test.mjs で機械的に固定。
 */
export function serialize(record, opts = {}) {
  const name = opts.playerName || record.playerName || '';
  const label = opts.eventLabel || (record.distanceM ? record.distanceM + 'm' : '');
  const dateJp = (record.runDate || '').replace(/-/g, '/');
  const lines = ['🏃So Dash!'];
  lines.push([name, label, fmtTime(record.totalTimeMs), '(' + dateJp + ')'].filter(Boolean).join(' '));
  lines.push('[SODASH:1]');
  lines.push('E:' + (opts.distanceM || record.distanceM || ''));
  lines.push('D:' + record.runDate);
  lines.push('T:' + fmtTime(record.totalTimeMs));
  if (record.laps && record.laps.length) {
    lines.push('P:' + record.laps.map(l => l.pointM).join(','));
    lines.push('L:' + record.laps.map(l => (l.splitMs / 1000).toFixed(2)).join(','));
  } else if (record.rawLapsMs && record.rawLapsMs.length) {
    lines.push('L:' + record.rawLapsMs.map(s => (s / 1000).toFixed(2)).join(','));
  }
  if (name) lines.push('U:' + name);
  if (record.venue) lines.push('V:' + record.venue);
  if (record.weather) lines.push('W:' + record.weather);
  if (record.surface) lines.push('F:' + record.surface);
  if (record.windMs != null && record.windMs !== '') lines.push('WD:' + record.windMs);
  if (record.measuredBy) lines.push('BY:' + record.measuredBy);
  lines.push('[/SODASH]');
  lines.push('📊 ' + APP_URL);
  return lines.join('\n');
}

/* 有限・正・24h未満の時間(ms)のみ受理 */
function isSaneMs(n) {
  return typeof n === 'number' && isFinite(n) && n > 0 && n < MAX_TIME_MS;
}

export function parse(text) {
  if (!text) return { ok: false, error: 'テキストが空です' };
  if (typeof text !== 'string') return { ok: false, error: 'テキストが不正です' };
  // [SECURITY S14/H5] 巨大入力はマッチング前にリジェクト（フリーズ防止）
  if (text.length > MAX_INPUT_BYTES) return { ok: false, error: 'テキストが長すぎます' };
  // 正規表現は非貪欲固定（ReDoS 回避規約: バックトラック爆発しない形のみ）
  const m = text.match(/\[SODASH:1\]([\s\S]*?)\[\/SODASH\]/);
  if (!m) return { ok: false, error: 'SODASH形式のデータが見つかりません。「🏃So Dash!」で始まるテキストをそのまま貼り付けてください。' };
  const body = m[1];
  const kv = {};
  const bodyLines = body.split(/\r?\n/);
  if (bodyLines.length > MAX_LINES) return { ok: false, error: 'テキストの行数が多すぎます' };
  bodyLines.forEach(line => {
    const i = line.indexOf(':');
    if (i > 0) kv[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  });
  const distanceM = parseInt(kv.E, 10);
  const date = kv.D;
  const totalTimeMs = parseTimeStr(kv.T);
  if (!distanceM || !date || totalTimeMs == null) {
    return { ok: false, error: '必須項目 (E/D/T) が読み取れません' };
  }
  // [SECURITY S14/H5] 数値の健全性: 距離は正の整数(〜100km)・時間は 0<t<24h
  if (!isFinite(distanceM) || distanceM <= 0 || distanceM > 100000) return { ok: false, error: '距離が不正です' };
  if (!isSaneMs(totalTimeMs)) return { ok: false, error: 'タイムが不正です' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: '日付形式が不正です (YYYY-MM-DD)' };

  let pointsM = null, lapsMs = null, warn = null;
  if (kv.P) {
    const parts = kv.P.split(',');
    if (parts.length > MAX_LIST_ITEMS) return { ok: false, error: '区間ポイント数が多すぎます' };
    pointsM = parts.map(s => parseInt(s, 10)).filter(n => !isNaN(n) && isFinite(n) && n > 0 && n <= 100000);
  }
  if (kv.L) {
    const parts = kv.L.split(',');
    if (parts.length > MAX_LIST_ITEMS) return { ok: false, error: 'ラップ数が多すぎます' };
    lapsMs = parts.map(s => Math.round(parseFloat(s) * 1000)).filter(n => !isNaN(n) && isSaneMs(n));
    if (!lapsMs.length) lapsMs = null;
  }
  if (lapsMs) {
    const sum = lapsMs.reduce((a, b) => a + b, 0);
    if (Math.abs(sum - totalTimeMs) > 300) {
      warn = 'ラップ合計 (' + fmtTime(sum) + ') と総タイム (' + fmtTime(totalTimeMs) + ') が一致しません';
    }
    if (pointsM && pointsM.length !== lapsMs.length) {
      return { ok: false, error: '区間ポイント数とラップ数が一致しません' };
    }
  }
  return {
    ok: true,
    warn,
    data: {
      distanceM, date, totalTimeMs, pointsM, lapsMs,
      playerName: kv.U || null,
      venue: kv.V || null,
      weather: kv.W || null,
      surface: kv.F || null,
      windMs: kv.WD != null && kv.WD !== '' && isFinite(parseFloat(kv.WD)) ? parseFloat(kv.WD) : null,
      measuredBy: kv.BY || null
    }
  };
}
