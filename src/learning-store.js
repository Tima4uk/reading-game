// Хранилище статистики обучения, умного повторения трудных букв/слов и своего словаря семьи

import { resolveApiBase } from './sync.js?v=44';
import { shuffleArray } from './data.js?v=44';

const CUSTOM_WORDS_KEY = 'reading_game_custom_words_v1';
const CUSTOM_WORDS_DELETED_KEY = 'reading_game_cw_deleted_ids';
const MAX_STATS_ITEMS = 200;
const MAX_DAILY_DAYS = 60;
const MAX_CUSTOM_WORDS = 60;
const MODES = ['letters', 'reading', 'words', 'translate'];
const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const STAT_ITEM_KEY_REGEX = /^(letter|word|translate):[a-z]{2}(-[a-z]{2})?:.{1,32}$/;

export function getActivePlayerId() {
  try {
    const id = typeof localStorage !== 'undefined' ? localStorage.getItem('reading_game_active_player') : null;
    return id === 'player2' ? 'player2' : 'player1';
  } catch (_) {
    return 'player1';
  }
}

export function getStatsKey(playerId = getActivePlayerId()) {
  const pid = playerId === 'player2' ? 'player2' : 'player1';
  return `reading_game_${pid}_learning_stats_v1`;
}

export function getTodayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createEmptyStats() {
  return { items: {}, daily: {} };
}

export function normalizeStats(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawItems = src.items && typeof src.items === 'object' ? src.items : {};
  const rawDaily = src.daily && typeof src.daily === 'object' ? src.daily : {};

  const itemsArr = [];
  for (const [rawKey, val] of Object.entries(rawItems)) {
    const key = String(rawKey || '').trim().slice(0, 48);
    if (!STAT_ITEM_KEY_REGEX.test(key) || !val || typeof val !== 'object') continue;
    const ok = Math.min(9999, Math.max(0, Math.floor(Number(val.ok) || 0)));
    const err = Math.min(9999, Math.max(0, Math.floor(Number(val.err) || 0)));
    const lastAt = Math.max(0, Math.floor(Number(val.lastAt) || 0));
    if (ok === 0 && err === 0) continue;
    itemsArr.push([key, { ok, err, lastAt }]);
  }
  itemsArr.sort((a, b) => b[1].lastAt - a[1].lastAt);

  const dailyArr = [];
  for (const [rawDate, val] of Object.entries(rawDaily)) {
    const dateKey = String(rawDate || '').trim();
    if (!DATE_KEY_REGEX.test(dateKey) || !val || typeof val !== 'object') continue;
    const acts = Math.min(9999, Math.max(0, Math.floor(Number(val.acts) || 0)));
    const ok = Math.min(9999, Math.max(0, Math.floor(Number(val.ok) || 0)));
    const err = Math.min(9999, Math.max(0, Math.floor(Number(val.err) || 0)));
    const stars = Math.min(9999, Math.max(0, Math.floor(Number(val.stars) || 0)));
    const rawModes = val.modes && typeof val.modes === 'object' ? val.modes : {};
    const modes = {};
    for (const m of MODES) {
      modes[m] = Math.min(9999, Math.max(0, Math.floor(Number(rawModes[m]) || 0)));
    }
    if (acts === 0 && stars === 0) continue;
    dailyArr.push([dateKey, { acts, ok, err, stars, modes }]);
  }
  dailyArr.sort((a, b) => b[0].localeCompare(a[0]));

  return {
    items: Object.fromEntries(itemsArr.slice(0, MAX_STATS_ITEMS)),
    daily: Object.fromEntries(dailyArr.slice(0, MAX_DAILY_DAYS))
  };
}

export function loadLearningStats(playerId = getActivePlayerId()) {
  try {
    if (typeof localStorage === 'undefined') return createEmptyStats();
    const raw = localStorage.getItem(getStatsKey(playerId));
    return raw ? normalizeStats(JSON.parse(raw)) : createEmptyStats();
  } catch (_) {
    return createEmptyStats();
  }
}

function notifyProgressChanged() {
  try {
    if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('slovo-local-progress'));
    }
  } catch (_) {}
}

export function saveLearningStats(stats, playerId = getActivePlayerId(), { notify = true } = {}) {
  const clean = normalizeStats(stats);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(getStatsKey(playerId), JSON.stringify(clean));
    }
  } catch (_) {}
  if (notify) {
    notifyProgressChanged();
  }
  return clean;
}

export function mergeLearningStats(existingStats, incomingStats) {
  const a = normalizeStats(existingStats);
  const b = normalizeStats(incomingStats);

  const items = { ...a.items };
  for (const [k, y] of Object.entries(b.items)) {
    const x = items[k] || { ok: 0, err: 0, lastAt: 0 };
    items[k] = {
      ok: Math.max(x.ok, y.ok),
      err: Math.max(x.err, y.err),
      lastAt: Math.max(x.lastAt, y.lastAt)
    };
  }

  const daily = { ...a.daily };
  for (const [d, y] of Object.entries(b.daily)) {
    const x = daily[d] || { acts: 0, ok: 0, err: 0, stars: 0, modes: {} };
    const modes = {};
    for (const m of MODES) {
      modes[m] = Math.max((x.modes && x.modes[m]) || 0, (y.modes && y.modes[m]) || 0);
    }
    daily[d] = {
      acts: Math.max(x.acts || 0, y.acts || 0),
      ok: Math.max(x.ok || 0, y.ok || 0),
      err: Math.max(x.err || 0, y.err || 0),
      stars: Math.max(x.stars || 0, y.stars || 0),
      modes
    };
  }

  return normalizeStats({ items, daily });
}

export function clearLearningStats(playerId = getActivePlayerId()) {
  return saveLearningStats(createEmptyStats(), playerId, { notify: true });
}

function ensureDailyDay(stats, dateKey = getTodayKey()) {
  if (!stats.daily[dateKey]) {
    stats.daily[dateKey] = {
      acts: 0,
      ok: 0,
      err: 0,
      stars: 0,
      modes: { letters: 0, reading: 0, words: 0, translate: 0 }
    };
  }
  return stats.daily[dateKey];
}

export function recordAttempt({ playerId = getActivePlayerId(), kind, lang, item, ok, mode = '' } = {}) {
  const cleanKind = ['letter', 'word', 'translate'].includes(kind) ? kind : '';
  const cleanLang = String(lang || '').trim().toLowerCase();
  const cleanItem = String(item || '').trim().toUpperCase().slice(0, 32);
  if (!cleanKind || !cleanLang || !cleanItem) return;

  const key = `${cleanKind}:${cleanLang}:${cleanItem}`;
  if (!STAT_ITEM_KEY_REGEX.test(key)) return;

  const stats = loadLearningStats(playerId);
  const entry = stats.items[key] || { ok: 0, err: 0, lastAt: 0 };
  if (ok) {
    entry.ok++;
  } else {
    entry.err++;
  }
  entry.lastAt = Date.now();
  stats.items[key] = entry;

  const day = ensureDailyDay(stats);
  day.acts++;
  if (ok) day.ok++;
  else day.err++;
  if (MODES.includes(mode)) {
    day.modes[mode] = (day.modes[mode] || 0) + 1;
  }

  saveLearningStats(stats, playerId, { notify: true });
}

export function recordStarsActivity(stars, mode, playerId = getActivePlayerId()) {
  const amount = Math.floor(Number(stars) || 0);
  if (amount <= 0) return;
  const stats = loadLearningStats(playerId);
  const day = ensureDailyDay(stats);
  day.stars = (day.stars || 0) + amount;
  if (MODES.includes(mode)) {
    day.modes[mode] = (day.modes[mode] || 0) + 1;
  }
  saveLearningStats(stats, playerId, { notify: false });
}

export function computeStreak(dailyMap, todayDate = new Date()) {
  const daily = dailyMap && typeof dailyMap === 'object' ? dailyMap : {};
  const hasActivity = (d) => {
    const rec = daily[d];
    return Boolean(rec && ((rec.acts || 0) > 0 || (rec.stars || 0) > 0));
  };

  let cursor = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate());
  if (!hasActivity(getTodayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }

  let streak = 0;
  for (let i = 0; i < MAX_DAILY_DAYS; i++) {
    if (!hasActivity(getTodayKey(cursor))) break;
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function computeGentleWeeklyStreak(dailyMap, todayDate = new Date(), targetDays = 5) {
  const daily = dailyMap && typeof dailyMap === 'object' ? dailyMap : {};
  const hasActivity = (dKey) => {
    const rec = daily[dKey];
    return Boolean(rec && ((rec.acts || 0) > 0 || (rec.stars || 0) > 0));
  };

  const today = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate());
  const dow = (today.getDay() + 6) % 7; // 0 = Mon .. 6 = Sun
  const curWeekStart = new Date(today.getFullYear(), today.getMonth(), today.getDate() - dow);

  const countWeekDays = (weekStart) => {
    let cnt = 0;
    for (let i = 0; i < 7; i++) {
      const dt = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + i);
      if (hasActivity(getTodayKey(dt))) cnt++;
    }
    return cnt;
  };

  const currentWeekDays = countWeekDays(curWeekStart);
  const currentWeekComplete = currentWeekDays >= targetDays;

  let prevConsecutiveWeeks = 0;
  for (let w = 1; w <= 8; w++) {
    const wStart = new Date(curWeekStart.getFullYear(), curWeekStart.getMonth(), curWeekStart.getDate() - w * 7);
    if (countWeekDays(wStart) >= targetDays) {
      prevConsecutiveWeeks++;
    } else {
      break;
    }
  }

  return {
    weeks: prevConsecutiveWeeks + (currentWeekComplete ? 1 : 0),
    currentWeekDays,
    targetDays,
    currentWeekComplete,
    dailyStreak: computeStreak(daily, todayDate)
  };
}

export function getLast7DaysActivity(dailyMap, todayDate = new Date()) {
  const daily = dailyMap && typeof dailyMap === 'object' ? dailyMap : {};
  const out = [];
  for (let offset = 6; offset >= 0; offset--) {
    const dt = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate() - offset);
    const key = getTodayKey(dt);
    const rec = daily[key] || { acts: 0, stars: 0 };
    out.push({
      date: key,
      dayNum: String(dt.getDate()),
      acts: rec.acts || 0,
      stars: rec.stars || 0
    });
  }
  return out;
}

export function parseStatItemKey(key) {
  const idx1 = key.indexOf(':');
  const idx2 = key.indexOf(':', idx1 + 1);
  if (idx1 < 0 || idx2 < 0) return { kind: 'word', lang: 'ru', item: key };
  return {
    kind: key.slice(0, idx1),
    lang: key.slice(idx1 + 1, idx2),
    item: key.slice(idx2 + 1)
  };
}

export function getWeakItems(playerId = getActivePlayerId(), { kind = null, lang = null, limit = 10 } = {}) {
  const stats = loadLearningStats(playerId);
  const res = [];
  for (const [key, val] of Object.entries(stats.items)) {
    const ok = val.ok || 0;
    const err = val.err || 0;
    if (err <= 0) continue;
    const total = ok + err;
    const acc = total > 0 ? ok / total : 0;
    if (err < 2 && acc >= 0.85) continue;

    const parsed = parseStatItemKey(key);
    if (kind && parsed.kind !== kind) continue;
    if (lang && parsed.lang !== lang) continue;

    res.push({
      key,
      kind: parsed.kind,
      lang: parsed.lang,
      item: parsed.item,
      ok,
      err,
      accuracy: Math.round(acc * 100),
      lastAt: val.lastAt || 0,
      score: err * 2 - ok * 0.4
    });
  }
  res.sort((a, b) => (b.score - a.score) || (b.lastAt - a.lastAt));
  return res.slice(0, limit);
}

export function getStrongItems(playerId = getActivePlayerId(), { limit = 6 } = {}) {
  const stats = loadLearningStats(playerId);
  const res = [];
  for (const [key, val] of Object.entries(stats.items)) {
    const ok = val.ok || 0;
    const err = val.err || 0;
    if (err > 0 || ok < 2) continue;
    const parsed = parseStatItemKey(key);
    res.push({
      key,
      kind: parsed.kind,
      lang: parsed.lang,
      item: parsed.item,
      ok,
      err
    });
  }
  res.sort((a, b) => b.ok - a.ok);
  return res.slice(0, limit);
}

export function pickSmartCandidate(candidates, keyFn, { playerId = getActivePlayerId(), kind, lang, weakChance = 0.45 } = {}) {
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  const weakList = getWeakItems(playerId, { kind, lang, limit: 12 });
  if (weakList.length > 0 && Math.random() < weakChance) {
    const scoreMap = new Map(weakList.map((w) => [w.item, w.score]));
    const matching = candidates
      .map((c) => ({ candidate: c, score: scoreMap.get(String(keyFn(c) || '').trim().toUpperCase()) }))
      .filter((x) => x.score !== undefined)
      .sort((a, b) => b.score - a.score);
    if (matching.length > 0) {
      const topPool = matching.slice(0, Math.min(3, matching.length));
      return topPool[Math.floor(Math.random() * topPool.length)].candidate;
    }
  }
  return shuffleArray(candidates)[0];
}

// ========================================================
// Свой словарь семьи (добавляется родителями и звучит в играх)
// ========================================================
export function sanitizeWordInput(raw) {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[^\p{L}\s-]/gu, '')
    .toUpperCase()
    .slice(0, 24)
    .trim();
}

function readPendingCwDeletes() {
  try {
    if (typeof localStorage === 'undefined') return [];
    const parsed = JSON.parse(localStorage.getItem(CUSTOM_WORDS_DELETED_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function writePendingCwDeletes(ids) {
  try {
    if (typeof localStorage === 'undefined') return;
    if (!ids || ids.length === 0) {
      localStorage.removeItem(CUSTOM_WORDS_DELETED_KEY);
    } else {
      localStorage.setItem(CUSTOM_WORDS_DELETED_KEY, JSON.stringify([...new Set(ids)]));
    }
  } catch (_) {}
}

export function loadCustomWords() {
  try {
    if (typeof localStorage === 'undefined') return [];
    const parsed = JSON.parse(localStorage.getItem(CUSTOM_WORDS_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((w) => w && typeof w === 'object' && w.id)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .slice(0, MAX_CUSTOM_WORDS);
  } catch (_) {
    return [];
  }
}

export function saveCustomWords(words) {
  const clean = Array.isArray(words) ? words.slice(0, MAX_CUSTOM_WORDS) : [];
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CUSTOM_WORDS_KEY, JSON.stringify(clean));
    }
  } catch (_) {}
  return clean;
}

export function addCustomWord({ id, emoji = '⭐', ru = '', pl = '', en = '', level = 'easy', createdAt = Date.now(), synced = false } = {}) {
  const cleanRu = sanitizeWordInput(ru);
  const cleanPl = sanitizeWordInput(pl);
  const cleanEn = sanitizeWordInput(en);
  if ([cleanRu, cleanPl, cleanEn].every((w) => w.length < 2)) {
    return null;
  }

  const list = loadCustomWords();
  const cleanId = id || `cw_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const existingIdx = list.findIndex((w) => w.id === cleanId);
  if (existingIdx === -1 && list.length >= MAX_CUSTOM_WORDS) {
    return null;
  }

  const item = {
    id: cleanId,
    emoji: String(emoji || '').trim().slice(0, 8) || '⭐',
    ru: cleanRu,
    pl: cleanPl,
    en: cleanEn,
    level: level === 'hard' ? 'hard' : 'easy',
    createdAt: Number(createdAt) || Date.now(),
    synced: Boolean(synced)
  };

  if (existingIdx >= 0) {
    list[existingIdx] = item;
  } else {
    list.unshift(item);
  }
  saveCustomWords(list);
  return item;
}

export async function deleteRemoteCustomWord(familyCode, id) {
  if (!familyCode || !id || typeof fetch !== 'function') return false;
  try {
    const res = await fetch(
      `${resolveApiBase()}/api/custom-words/${encodeURIComponent(id)}?code=${encodeURIComponent(familyCode)}`,
      { method: 'DELETE' }
    );
    if (!res.ok) return false;
    writePendingCwDeletes(readPendingCwDeletes().filter((x) => x !== id));
    return true;
  } catch (_) {
    return false;
  }
}

export async function deleteCustomWord(id, familyCode = '') {
  const filtered = loadCustomWords().filter((w) => w.id !== id);
  saveCustomWords(filtered);
  if (familyCode) {
    const ok = await deleteRemoteCustomWord(familyCode, id);
    if (!ok) {
      const pending = readPendingCwDeletes();
      if (!pending.includes(id)) {
        pending.push(id);
        writePendingCwDeletes(pending);
      }
    }
  }
}

export function getCustomWordsForLang(lang, difficulty = 'easy', { maxLen = 12, allowSpaces = false } = {}) {
  const words = loadCustomWords();
  const seen = new Set();
  const out = [];
  for (const w of words) {
    const text = sanitizeWordInput(w[lang]);
    if (!text || text.length < 2 || text.length > maxLen) continue;
    if (!allowSpaces && text.includes(' ')) continue;
    if (difficulty === 'easy' && w.level === 'hard') continue;
    if (seen.has(text)) continue;
    seen.add(text);
    out.push({
      word: text,
      emoji: w.emoji || '⭐',
      hint: '',
      isCustom: true
    });
  }
  return out;
}

export function getCustomTranslations(fromLang, toLang, difficulty = 'easy') {
  const words = loadCustomWords();
  const out = [];
  for (const w of words) {
    if (difficulty === 'easy' && w.level === 'hard') continue;
    if (difficulty === 'hard' && w.level !== 'hard') continue;
    if (!w[fromLang] || !w[toLang]) continue;
    out.push({
      emoji: w.emoji || '⭐',
      ru: w.ru || '',
      pl: w.pl || '',
      en: w.en || '',
      level: w.level,
      isCustom: true
    });
  }
  return out;
}

export async function uploadCustomWord(familyCode, word) {
  if (!familyCode || !word || typeof fetch !== 'function') return false;
  try {
    const res = await fetch(`${resolveApiBase()}/api/custom-words`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: familyCode,
        id: word.id,
        emoji: word.emoji,
        ru: word.ru,
        pl: word.pl,
        en: word.en,
        level: word.level,
        createdAt: word.createdAt
      })
    });
    if (!res.ok) return false;
    const data = await res.json();
    if (!data || !data.ok) return false;
    addCustomWord({ ...word, synced: true });
    return true;
  } catch (_) {
    return false;
  }
}

export async function syncCustomWordsWithServer(familyCode) {
  if (!familyCode || typeof fetch !== 'function') return { ok: false };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false };

  try {
    const pendingDeletes = readPendingCwDeletes();
    for (const delId of pendingDeletes) {
      await deleteRemoteCustomWord(familyCode, delId);
    }

    const res = await fetch(`${resolveApiBase()}/api/custom-words?code=${encodeURIComponent(familyCode)}`);
    if (!res.ok) return { ok: false };
    const data = await res.json();
    if (!data || !data.ok || !Array.isArray(data.words)) return { ok: false };

    const stillDeleted = new Set(readPendingCwDeletes());
    const remoteMap = new Map(data.words.map((w) => [w.id, w]));
    const localList = loadCustomWords();
    const localMap = new Map(localList.map((w) => [w.id, w]));

    const reconciled = [];
    for (const rw of data.words) {
      if (stillDeleted.has(rw.id)) continue;
      reconciled.push({ ...rw, synced: true });
    }

    for (const lw of localList) {
      if (!remoteMap.has(lw.id)) {
        if (lw.synced) {
          // Удалено на другом устройстве
          continue;
        }
        reconciled.push(lw);
        await uploadCustomWord(familyCode, lw);
      } else if (!localMap.has(lw.id)) {
        reconciled.push(lw);
      }
    }

    reconciled.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    saveCustomWords(reconciled);
    return { ok: true, count: reconciled.length };
  } catch (_) {
    return { ok: false };
  }
}
