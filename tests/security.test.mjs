// security.test.mjs — セキュリティ仕様 v1.0 (S4/S5/S14) + v2.0 (H5/H7/H8) 検証
// 実行: node tests/security.test.mjs
// 依存: なし（Node 18+ の標準機能のみ・localStorage はモック）

/* ── localStorage モック（storage.js 用） ── */
const store = new Map();
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k)
};

const { escapeHtml, newRecord } = await import('../js/models.js');
const { serialize, parse } = await import('../js/sodash-format.js');
const { storage, assertNoPollution, validateDumpData } = await import('../js/storage.js');

let pass = 0, fail = 0;
function eq(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + '\n        expected: ' + e + '\n        actual:   ' + a); }
}
function ok(cond, label) {
  if (cond) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label); }
}
function throws(fn, label) {
  try { fn(); fail++; console.log('  FAIL  ' + label + '（例外が投げられなかった）'); }
  catch (e) { pass++; console.log('  PASS  ' + label); }
}

// ─────────────────────────────────────────────────────────────────────
console.log('\n[S5/H8] escapeHtml — XSS ペイロードの無害化');
const payload = '<img src=x onerror=alert(1)>';
const escaped = escapeHtml(payload);
ok(!escaped.includes('<') && !escaped.includes('>'), 'タグ文字が残らない: ' + escaped);
eq(escapeHtml('a&b"c\'d'), 'a&amp;b&quot;c&#39;d', '& " \' もエスケープ');
eq(escapeHtml(null), '', 'null → 空文字（クラッシュしない）');
eq(escapeHtml(undefined), '', 'undefined → 空文字');
ok(!escapeHtml('"onmouseover="alert(1)').includes('"'), '属性脱出（ダブルクォート）を遮断');

// ─────────────────────────────────────────────────────────────────────
console.log('\n[S4] serialize ホワイトリスト — 個人属性が共有テキストに混入しない');
const rec = newRecord({
  eventId: 'e1', totalTimeMs: 125000, runDate: '2026-07-05',
  laps: [{ pointM: 400, splitMs: 62000, cumulativeMs: 62000 }, { pointM: 800, splitMs: 63000, cumulativeMs: 125000 }],
  venue: 'テスト競技場', weather: 'sunny', surface: 'tartan', windMs: 1.2,
  playerName: 'たろう', measuredBy: 'コーチ'
});
// 攻撃的に個人属性を record に注入しても serialize 出力に出ないこと
rec.age = 16; rec.gender = 'male'; rec.heightCm = 170.5; rec.weightKg = 55.5; rec.affiliation = '〇〇高校';
const text = serialize(rec, { eventLabel: '800m', distanceM: 800 });
ok(!/age|gender|height|weight|affiliation/i.test(text), 'キー名 age/gender/height/weight/affiliation が出力に無い');
ok(!text.includes('170.5') && !text.includes('55.5') && !text.includes('〇〇高校'), '身長・体重・所属の値が出力に無い');
ok(text.startsWith('🏃So Dash!'), '1行目 🏃So Dash!（ファミリー規約）');
ok(text.trim().endsWith('📊 so-dash.app'), '最終行 📊 so-dash.app');
const allowedKeys = new Set(['E', 'D', 'T', 'P', 'L', 'U', 'V', 'W', 'F', 'WD', 'BY']);
const bodyKeys = text.split('\n').filter(l => /^[A-Z]+:/.test(l)).map(l => l.slice(0, l.indexOf(':')));
ok(bodyKeys.every(k => allowedKeys.has(k)), 'ブロック内キーがホワイトリストのみ: ' + bodyKeys.join(','));

// ─────────────────────────────────────────────────────────────────────
console.log('\n[S14/H5] parse 堅牢化 — 巨大・異常入力');
eq(parse('x'.repeat(1024 * 1024)).ok, false, '1MB 入力 → リジェクト（フリーズしない）');
eq(parse('[SODASH:1]\n' + 'A:1\n'.repeat(1000) + '[/SODASH]').ok, false, '行数 500 超 → リジェクト');
const hugeL = '[SODASH:1]\nE:800\nD:2026-07-05\nT:2:05.00\nL:' + Array(100000).fill('1').join(',').slice(0, 40000) + '\n[/SODASH]';
ok(parse(hugeL).ok === false, 'L 行の要素数超過 → リジェクト');
eq(parse('[SODASH:1]\nE:800\nD:2026-07-05\nT:-5\n[/SODASH]').ok, false, '負のタイム → リジェクト');
const nanRes = parse('[SODASH:1]\nE:800\nD:2026-07-05\nT:2:05.00\nL:NaN,abc,1e308\n[/SODASH]');
ok(nanRes.ok === false || (nanRes.data.lapsMs || []).every(n => isFinite(n) && n > 0), 'NaN/1e308 ラップ → 安全に除外またはリジェクト');
eq(parse('[SODASH:1]\nE:800\nD:2026-07-05\nT:25:00:00.00\n[/SODASH]').ok, false, '24h 超のタイム → リジェクト');
eq(parse('[SODASH:1]\nE:-100\nD:2026-07-05\nT:2:05.00\n[/SODASH]').ok, false, '負の距離 → リジェクト');
ok(!parse('[SODASH:1][SODASH:1]\nE:800\n[/SODASH]').ok, 'ネストタグ → クラッシュせずエラー');
ok(!parse('[SODASH:1]\nE:800\nD:2026-07-05\nT:2:05.00').ok, '閉じタグ無し → クラッシュせずエラー');

console.log('\n[H5] fuzz — ランダム入力 1000 ケースで例外ゼロ');
let fuzzOk = true;
let rngState = 12345;
const rng = () => (rngState = (rngState * 1103515245 + 12345) % 2147483648) / 2147483648;
const CHARS = 'abc:,.[]/SODASH19\n\r\t 🏃−';
for (let i = 0; i < 1000; i++) {
  const len = Math.floor(rng() * 300);
  let s = '';
  for (let j = 0; j < len; j++) s += CHARS[Math.floor(rng() * CHARS.length)];
  if (i % 3 === 0) s = '[SODASH:1]\n' + s + '\n[/SODASH]';
  try {
    const r = parse(s);
    if (typeof r.ok !== 'boolean') { fuzzOk = false; break; }
  } catch (e) { fuzzOk = false; console.log('  例外発生 case ' + i + ': ' + e.message); break; }
}
ok(fuzzOk, '1000 ケース全て例外なく {ok:boolean} を返す');

console.log('\n[S14] 正常系は引き続き通る（回帰確認）');
const good = parse('🏃So Dash!\nたろう 800m 2:05.00 (2026/07/05)\n[SODASH:1]\nE:800\nD:2026-07-05\nT:2:05.00\nP:400,800\nL:62.00,63.00\nU:たろう\n[/SODASH]\n📊 so-dash.app');
eq(good.ok, true, '正規テキスト → ok:true');
eq(good.data.totalTimeMs, 125000, 'タイム読み取り正常');

// ─────────────────────────────────────────────────────────────────────
console.log('\n[H7] JSON インポート硬化 — プロトタイプ汚染・型違い');
throws(() => assertNoPollution(JSON.parse('{"data":{"__proto__":{"polluted":1}}}')), '__proto__ キー → リジェクト');
throws(() => assertNoPollution(JSON.parse('{"data":{"sodash.records":[{"constructor":{"prototype":{}}}]}}')), 'ネストした constructor キー → リジェクト');
throws(() => validateDumpData({ 'sodash.records': 'not-an-array' }), 'records が配列でない → リジェクト');
throws(() => validateDumpData({ 'sodash.records': [{ noId: true }] }), 'id の無い record → リジェクト');
throws(() => validateDumpData({ 'sodash.records': [{ id: 'r1', totalTimeMs: 'abc' }] }), 'totalTimeMs が数値でない → リジェクト');
throws(() => validateDumpData({ 'sodash.profile': [] }), 'profile が配列 → リジェクト');

throws(() => storage.importAll(JSON.parse('{"data":{"__proto__":{"x":1}}}'), 'merge'), 'importAll 経由でも汚染 JSON をリジェクト');
ok(({}).polluted === undefined && ({}).x === undefined, 'Object.prototype は汚染されていない');

// 正常インポートは通る
storage.importAll({ data: { 'sodash.records': [{ id: 'r1', totalTimeMs: 60000, runDate: '2026-07-05', createdAt: 'x' }] } }, 'merge');
const imported = await storage.getRecords();
eq(imported.length, 1, '正常なバックアップはインポートできる（回帰確認）');

// ─────────────────────────────────────────────────────────────────────
console.log('\n────────────────────────────');
console.log(`結果: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
