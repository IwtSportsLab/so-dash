import { defaultEvents } from './models.js';

const K = {
  meta:    'sodash.meta',
  profile: 'sodash.profile',
  events:  'sodash.events',
  records: 'sodash.records',
  periods: 'sodash.periods',
  gears:   'sodash.gears',
  players: 'sodash.timer.playerNames',
  ui:      'sodash.ui'
};

const get = (k, fb) => {
  try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fb; } catch (e) { return fb; }
};
const set = (k, v) => localStorage.setItem(k, JSON.stringify(v));

/* [SECURITY H7] __proto__ / constructor / prototype キーを再帰検出（プロトタイプ汚染の遮断） */
const POLLUTION_KEYS = ['__proto__', 'constructor', 'prototype'];
export function assertNoPollution(obj, depth = 0) {
  if (depth > 20 || obj == null || typeof obj !== 'object') return;
  for (const key of Object.getOwnPropertyNames(obj)) {
    if (POLLUTION_KEYS.includes(key)) throw new Error('不正なキーを含むデータです');
    assertNoPollution(obj[key], depth + 1);
  }
}

/* [SECURITY H7] インポートデータのスキーマ検証（配列であるべきキー・records の型） */
export function validateDumpData(data) {
  const ARRAY_KEYS = [K.events, K.records, K.periods, K.gears, K.players];
  for (const [k, v] of Object.entries(data)) {
    if (!Object.values(K).includes(k)) continue; // 未知キーは importAll 側で無視
    if (ARRAY_KEYS.includes(k) && !Array.isArray(v)) throw new Error('バックアップ形式が不正です: ' + k);
    if (k === K.records) {
      for (const r of v) {
        if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !r.id) throw new Error('記録データの形式が不正です');
        if (r.totalTimeMs != null && (typeof r.totalTimeMs !== 'number' || !isFinite(r.totalTimeMs))) throw new Error('記録データの形式が不正です');
      }
    }
    if ((k === K.profile || k === K.ui || k === K.meta) && (v == null || typeof v !== 'object' || Array.isArray(v))) throw new Error('バックアップ形式が不正です: ' + k);
  }
}

export const storage = {
  async init() {
    if (!get(K.meta)) {
      set(K.meta, { schemaVersion: 1, createdAt: new Date().toISOString() });
      if (!get(K.events)) set(K.events, defaultEvents());
    }
    return get(K.meta);
  },
  async getMeta() { return get(K.meta, null); },

  async getProfile() { return get(K.profile, {}); },
  async setProfile(p) { set(K.profile, p); },

  async getEvents() { return get(K.events, []); },
  async setEvents(list) { set(K.events, list); },

  async getRecords(filter) {
    let rs = get(K.records, []);
    if (filter) {
      if (filter.eventId)  rs = rs.filter(r => r.eventId  === filter.eventId);
      if (filter.dateFrom) rs = rs.filter(r => r.runDate  >= filter.dateFrom);
      if (filter.dateTo)   rs = rs.filter(r => r.runDate  <= filter.dateTo);
    }
    return rs;
  },
  async addRecord(r) {
    const rs = get(K.records, []);
    rs.push(r);
    set(K.records, rs);
    return r;
  },
  async deleteRecord(id) {
    set(K.records, get(K.records, []).filter(r => r.id !== id));
  },
  async replaceRecords(list) { set(K.records, list); },

  async getPeriods() { return get(K.periods, []); },
  async setPeriods(list) { set(K.periods, list); },

  async getGears() { return get(K.gears, []); },
  async setGears(list) { set(K.gears, list); },

  async getPlayerNames() { return get(K.players, []); },
  async addPlayerName(name) {
    if (!name) return;
    const list = get(K.players, []).filter(n => n !== name);
    list.unshift(name);
    set(K.players, list.slice(0, 20));
  },

  getUI(key, fb) { const ui = get(K.ui, {}); return ui[key] != null ? ui[key] : fb; },
  setUI(key, val) { const ui = get(K.ui, {}); ui[key] = val; set(K.ui, ui); },

  exportAll() {
    const dump = {};
    Object.values(K).forEach(k => { const v = localStorage.getItem(k); if (v) dump[k] = JSON.parse(v); });
    return { app: 'So Dash!', schemaVersion: 1, exportedAt: new Date().toISOString(), data: dump };
  },
  importAll(dump, mode) {
    if (!dump || typeof dump !== 'object' || !dump.data || typeof dump.data !== 'object') throw new Error('バックアップ形式が不正です');
    // [SECURITY H7] プロトタイプ汚染キーを再帰検出したらリジェクト
    assertNoPollution(dump);
    // [SECURITY H7] 値のスキーマ検証（許可キーのホワイトリストは下の Object.values(K) 照合）
    validateDumpData(dump.data);
    if (mode === 'replace') Object.values(K).forEach(k => localStorage.removeItem(k));
    Object.entries(dump.data).forEach(([k, v]) => {
      if (!Object.values(K).includes(k)) return;
      if (mode === 'merge' && k === K.records) {
        const cur = get(k, []);
        const ids = new Set(cur.map(r => r.id));
        v.forEach(r => { if (!ids.has(r.id)) cur.push(r); });
        set(k, cur);
      } else if (mode === 'merge' && localStorage.getItem(k)) {
        return;
      } else {
        set(k, v);
      }
    });
  },
  clearAll()  { Object.values(K).forEach(k => localStorage.removeItem(k)); },
  usageBytes() {
    let n = 0;
    Object.values(K).forEach(k => { const v = localStorage.getItem(k); if (v) n += v.length * 2; });
    return n;
  }
};
