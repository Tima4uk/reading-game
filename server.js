import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { fileURLToPath } from 'url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const HOST = process.env.HOST || '0.0.0.0';
const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'slovo.db');
const TTS_CACHE_DIR = path.join(DATA_DIR, 'tts-cache');
const MAX_BODY_BYTES = 256 * 1024;
const MAX_PRAISE_BODY_BYTES = 512 * 1024;
const MAX_PRAISE_BASE64_LEN = 380 * 1024;
const MAX_VOICE_PRAISES_PER_FAMILY = 12;
const MAX_CUSTOM_WORDS_PER_FAMILY = 60;
const RATE_LIMIT_TTS_PER_MIN = Math.max(1, Number(process.env.RATE_LIMIT_TTS_PER_MIN) || 120);
const RATE_LIMIT_CREATE_PER_MIN = Math.max(1, Number(process.env.RATE_LIMIT_CREATE_PER_MIN) || 10);
const RATE_LIMIT_MISS_PER_MIN = Math.max(1, Number(process.env.RATE_LIMIT_MISS_PER_MIN) || 20);
const MAX_CONCURRENT_TTS = Math.max(1, Number(process.env.MAX_CONCURRENT_TTS) || 2);
const MAX_TTS_QUEUE = 12;
const TTS_CACHE_MAX_BYTES = Math.max(1024 * 1024, Number(process.env.TTS_CACHE_MAX_BYTES) || (500 * 1024 * 1024));
const CODE_SUFFIX_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
fs.mkdirSync(TTS_CACHE_DIR, { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS families (
    code TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS voice_praises (
    id TEXT PRIMARY KEY,
    family_code TEXT NOT NULL,
    target TEXT NOT NULL,
    label TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    duration_ms INTEGER NOT NULL,
    audio_base64 TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_voice_praises_family ON voice_praises(family_code);
  CREATE TABLE IF NOT EXISTS custom_words (
    id TEXT PRIMARY KEY,
    family_code TEXT NOT NULL,
    emoji TEXT NOT NULL,
    ru TEXT NOT NULL,
    pl TEXT NOT NULL,
    en TEXT NOT NULL,
    level TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_custom_words_family ON custom_words(family_code);
`);

const stmtFindFamily = db.prepare('SELECT payload_json, updated_at FROM families WHERE code = ?');
const stmtExistsFamily = db.prepare('SELECT 1 AS ok FROM families WHERE code = ?');
const stmtInsertFamily = db.prepare(
  'INSERT INTO families (code, payload_json, updated_at, created_at) VALUES (?, ?, ?, ?)'
);
const stmtUpsertFamily = db.prepare(`
  INSERT INTO families (code, payload_json, updated_at, created_at)
  VALUES (?, ?, ?, ?)
  ON CONFLICT(code) DO UPDATE SET
    payload_json = excluded.payload_json,
    updated_at = excluded.updated_at
`);
const stmtListVoicePraises = db.prepare(
  'SELECT id, target, label, mime_type, duration_ms, created_at FROM voice_praises WHERE family_code = ? ORDER BY created_at DESC'
);
const stmtGetVoicePraise = db.prepare(
  'SELECT id, target, label, mime_type, duration_ms, audio_base64, created_at FROM voice_praises WHERE id = ? AND family_code = ?'
);
const stmtCountVoicePraises = db.prepare('SELECT COUNT(*) AS cnt FROM voice_praises WHERE family_code = ?');
const stmtUpsertVoicePraise = db.prepare(`
  INSERT INTO voice_praises (id, family_code, target, label, mime_type, duration_ms, audio_base64, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    target = excluded.target,
    label = excluded.label,
    mime_type = excluded.mime_type,
    duration_ms = excluded.duration_ms,
    audio_base64 = excluded.audio_base64
  WHERE voice_praises.family_code = excluded.family_code
`);
const stmtDeleteVoicePraise = db.prepare('DELETE FROM voice_praises WHERE id = ? AND family_code = ?');
const stmtListCustomWords = db.prepare(
  'SELECT id, emoji, ru, pl, en, level, created_at FROM custom_words WHERE family_code = ? ORDER BY created_at DESC'
);
const stmtGetCustomWord = db.prepare(
  'SELECT id, emoji, ru, pl, en, level, created_at FROM custom_words WHERE id = ? AND family_code = ?'
);
const stmtCountCustomWords = db.prepare('SELECT COUNT(*) AS cnt FROM custom_words WHERE family_code = ?');
const stmtUpsertCustomWord = db.prepare(`
  INSERT INTO custom_words (id, family_code, emoji, ru, pl, en, level, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    emoji = excluded.emoji,
    ru = excluded.ru,
    pl = excluded.pl,
    en = excluded.en,
    level = excluded.level
  WHERE custom_words.family_code = excluded.family_code
`);
const stmtDeleteCustomWord = db.prepare('DELETE FROM custom_words WHERE id = ? AND family_code = ?');

const CODE_PREFIXES = ['KOT', 'LIS', 'SOWA', 'MIS', 'TYGR', 'LEW', 'GWIAZDA', 'RAKETA', 'SLONCE', 'SMOK'];
const CODE_REGEX = /^[A-Z0-9-]{4,16}$/;
const CLIP_ID_REGEX = /^[a-zA-Z0-9_-]{6,64}$/;
const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const DAILY_CLAIM_REGEX = /^\d{4}-\d{2}-\d{2}(:t[123])?$/;
const STAT_ITEM_KEY_REGEX = /^(letter|word|translate):[a-z]{2}(-[a-z]{2})?:.{1,32}$/;

function sanitizeWordField(raw) {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[^\p{L}\s-]/gu, '')
    .toUpperCase()
    .slice(0, 24)
    .trim();
}
const ALLOWED_LANGS = new Set(['ru', 'pl', 'en']);
const ALLOWED_DIFFS = new Set(['easy', 'hard']);
const ALLOWED_MODES = new Set(['letters', 'reading', 'books', 'words', 'translate']);
const ALLOWED_THEMES = new Set(['day', 'forest', 'cozy', 'space']);
const ALLOWED_SPEECH_RATES = new Set([0.85, 1, 1.1]);
const ALLOWED_PRAISE_TARGETS = new Set(['all', 'player1', 'player2']);
const ALLOWED_AUDIO_MIME_BASES = new Set([
  'audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/wav', 'audio/x-m4a'
]);
const TTS_VOICES = {
  ru: process.env.TTS_VOICE_RU || 'ru-RU-SvetlanaNeural',
  pl: process.env.TTS_VOICE_PL || 'pl-PL-ZofiaNeural',
  en: process.env.TTS_VOICE_EN || 'en-US-AriaNeural'
};

function resolveEdgeTtsBin() {
  if (process.env.EDGE_TTS_BIN) return process.env.EDGE_TTS_BIN;
  const venvBin = '/opt/reading-game/.venv/bin/edge-tts';
  if (fs.existsSync(venvBin)) return venvBin;
  return 'edge-tts';
}

const EDGE_TTS_BIN = resolveEdgeTtsBin();
let edgeTtsAvailableCache = null;
let ttsBinaryMissing = false;
const ttsInFlight = new Map();
const rateLimitBuckets = new Map();
let activeTtsCount = 0;
const ttsWaitQueue = [];
let ttsSynthCounter = 0;
let ttsPruneRunning = false;

function getClientIp(req) {
  const xff = String((req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim();
  const realIp = String((req.headers && req.headers['x-real-ip']) || '').trim();
  return xff || realIp || (req.socket && req.socket.remoteAddress) || 'unknown';
}

function checkRateLimit(bucket, ip, limit, windowMs = 60000) {
  const now = Date.now();
  let map = rateLimitBuckets.get(bucket);
  if (!map) {
    map = new Map();
    rateLimitBuckets.set(bucket, map);
  }
  const list = map.get(ip) || [];
  const fresh = list.filter(ts => now - ts < windowMs);
  if (fresh.length >= limit) {
    map.set(ip, fresh);
    return false;
  }
  fresh.push(now);
  map.set(ip, fresh);
  if (map.size > 2000) {
    for (const [k, v] of map.entries()) {
      if (v.length === 0 || now - v[v.length - 1] >= windowMs) {
        map.delete(k);
      }
    }
  }
  return true;
}

function acquireTtsSlot() {
  if (activeTtsCount < MAX_CONCURRENT_TTS) {
    activeTtsCount++;
    return Promise.resolve(true);
  }
  if (ttsWaitQueue.length >= MAX_TTS_QUEUE) {
    return Promise.resolve(false);
  }
  return new Promise((resolve) => {
    ttsWaitQueue.push(() => resolve(true));
  });
}

function releaseTtsSlot() {
  if (ttsWaitQueue.length > 0) {
    const next = ttsWaitQueue.shift();
    next();
    return;
  }
  activeTtsCount = Math.max(0, activeTtsCount - 1);
}

async function pruneTtsCacheIfNeeded() {
  if (ttsPruneRunning) return;
  ttsPruneRunning = true;
  try {
    const entries = [];
    let totalBytes = 0;
    const subdirs = await fs.promises.readdir(TTS_CACHE_DIR, { withFileTypes: true });
    for (const dirent of subdirs) {
      if (!dirent.isDirectory()) continue;
      const dirPath = path.join(TTS_CACHE_DIR, dirent.name);
      const files = await fs.promises.readdir(dirPath, { withFileTypes: true });
      for (const f of files) {
        if (!f.isFile() || !f.name.endsWith('.mp3')) continue;
        const fullPath = path.join(dirPath, f.name);
        try {
          const st = await fs.promises.stat(fullPath);
          totalBytes += st.size;
          entries.push({ path: fullPath, size: st.size, mtimeMs: st.mtimeMs });
        } catch (_) {}
      }
    }
    if (totalBytes <= TTS_CACHE_MAX_BYTES) return;
    entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
    const targetBytes = Math.floor(TTS_CACHE_MAX_BYTES * 0.8);
    for (const entry of entries) {
      if (totalBytes <= targetBytes) break;
      try {
        await fs.promises.unlink(entry.path);
        totalBytes -= entry.size;
      } catch (_) {}
    }
  } catch (_) {
  } finally {
    ttsPruneRunning = false;
  }
}

function isEdgeTtsAvailable() {
  if (ttsBinaryMissing) return false;
  if (edgeTtsAvailableCache !== null) return edgeTtsAvailableCache;
  try {
    if (EDGE_TTS_BIN.includes('/') || EDGE_TTS_BIN.includes('\\')) {
      edgeTtsAvailableCache = fs.existsSync(EDGE_TTS_BIN);
      return edgeTtsAvailableCache;
    }
    const pathEnv = String(process.env.PATH || '');
    const dirs = pathEnv.split(path.delimiter).filter(Boolean);
    const exts = process.platform === 'win32'
      ? (process.env.PATHEXT || '.EXE;.CMD;.BAT;.COM').split(';').filter(Boolean)
      : [''];
    for (const dir of dirs) {
      for (const ext of exts) {
        const candidate = path.join(dir, EDGE_TTS_BIN + ext);
        if (fs.existsSync(candidate)) {
          edgeTtsAvailableCache = true;
          return true;
        }
      }
    }
  } catch (_) {}
  edgeTtsAvailableCache = false;
  return false;
}

function isValidClipId(id) {
  return typeof id === 'string' && CLIP_ID_REGEX.test(id);
}

function normalizeCode(raw) {
  return String(raw || '').trim().toUpperCase().replace(/\s+/g, '-');
}

function isValidCode(code) {
  return CODE_REGEX.test(code);
}

function generateUniqueCode() {
  for (let attempt = 0; attempt < 20; attempt++) {
    const prefix = CODE_PREFIXES[Math.floor(Math.random() * CODE_PREFIXES.length)];
    let suffix = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      suffix += CODE_SUFFIX_CHARS[bytes[i] % CODE_SUFFIX_CHARS.length];
    }
    const candidate = `${prefix}-${suffix}`;
    if (!isValidCode(candidate)) continue;
    const exists = stmtExistsFamily.get(candidate);
    if (!exists) return candidate;
  }
  const fallback = `FAM-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  return fallback.slice(0, 16);
}

function sanitizeStringArray(arr, maxLen = 128, upperCase = false) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  const seen = new Set();
  for (const item of arr) {
    if (typeof item !== 'string' && typeof item !== 'number') continue;
    let val = String(item).trim().slice(0, 48);
    if (!val) continue;
    if (upperCase) val = val.toUpperCase();
    if (!seen.has(val)) {
      seen.add(val);
      out.push(val);
      if (out.length >= maxLen) break;
    }
  }
  return out;
}

function sanitizeStarsLedger(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if ((!raw.earned || typeof raw.earned !== 'object') && (!raw.spent || typeof raw.spent !== 'object')) {
    return null;
  }
  const cleanMap = (obj) => {
    const out = {};
    if (!obj || typeof obj !== 'object') return out;
    let count = 0;
    for (const [k, v] of Object.entries(obj)) {
      if (!/^[a-zA-Z0-9_-]{1,32}$/.test(k)) continue;
      const num = Math.min(999999, Math.max(0, Math.floor(Number(v) || 0)));
      if (Number.isFinite(num) && num > 0) {
        out[k] = num;
        count++;
        if (count >= 64) break;
      }
    }
    return out;
  };
  return {
    earned: cleanMap(raw.earned),
    spent: cleanMap(raw.spent)
  };
}

function computeStarsFromLedger(ledger) {
  if (!ledger || typeof ledger !== 'object') return 0;
  let earned = 0;
  let spent = 0;
  for (const v of Object.values(ledger.earned || {})) earned += Math.max(0, Math.floor(Number(v) || 0));
  for (const v of Object.values(ledger.spent || {})) spent += Math.max(0, Math.floor(Number(v) || 0));
  return Math.max(0, Math.min(999999, earned - spent));
}

function mergeStarsLedger(a, b) {
  const ledgerA = sanitizeStarsLedger(a && a.starsLedger);
  const ledgerB = sanitizeStarsLedger(b && b.starsLedger);
  if (!ledgerA && !ledgerB) return null;
  if (ledgerA && ledgerB) {
    const earned = { ...ledgerA.earned };
    for (const [k, v] of Object.entries(ledgerB.earned)) {
      earned[k] = Math.max(earned[k] || 0, v);
    }
    const spent = { ...ledgerA.spent };
    for (const [k, v] of Object.entries(ledgerB.spent)) {
      spent[k] = Math.max(spent[k] || 0, v);
    }
    return { earned, spent };
  }
  const withLedger = ledgerA ? a : b;
  const noLedger = ledgerA ? b : a;
  const baseLedger = ledgerA || ledgerB;
  const merged = {
    earned: { ...baseLedger.earned },
    spent: { ...baseLedger.spent }
  };
  const noStars = Math.max(0, Math.floor(Number(noLedger && noLedger.stars) || 0));
  const currentStars = computeStarsFromLedger(merged);
  if (noStars > currentStars && ((noLedger.updatedAt || 0) > (withLedger.updatedAt || 0) || currentStars === 0)) {
    merged.earned.legacy = (merged.earned.legacy || 0) + (noStars - currentStars);
  }
  return merged;
}

function sanitizeProfile(raw, id) {
  const defaultName = id === 'player2' ? 'Игрок 2' : 'Игрок 1';
  const defaultAvatar = id === 'player2' ? '🦁' : '👦';
  const src = raw && typeof raw === 'object' ? raw : {};

  const name = typeof src.name === 'string' && src.name.trim()
    ? src.name.trim().slice(0, 16)
    : defaultName;
  const avatar = typeof src.avatar === 'string' && src.avatar.trim()
    ? src.avatar.trim().slice(0, 8)
    : defaultAvatar;
  const starsLedger = sanitizeStarsLedger(src.starsLedger);
  const starsRaw = Number(src.stars);
  const stars = starsLedger
    ? computeStarsFromLedger(starsLedger)
    : (Number.isFinite(starsRaw) ? Math.min(999999, Math.max(0, Math.floor(starsRaw))) : 0);
  const stickers = sanitizeStringArray(src.stickers, 64);
  const lang = ALLOWED_LANGS.has(src.lang) ? src.lang : 'ru';
  const difficulty = ALLOWED_DIFFS.has(src.difficulty) ? src.difficulty : 'easy';
  const lastMode = ALLOWED_MODES.has(src.lastMode) ? src.lastMode : 'words';
  const theme = ALLOWED_THEMES.has(src.theme) ? src.theme : 'day';
  const srRaw = Number(src.speechRate);
  const speechRate = ALLOWED_SPEECH_RATES.has(srRaw) ? srRaw : 1;
  const bukvarFilter = Boolean(src.bukvarFilter);
  const updatedRaw = Number(src.updatedAt);
  const updatedAt = Number.isFinite(updatedRaw) && updatedRaw > 0 ? Math.floor(updatedRaw) : 0;

  return {
    id,
    name,
    avatar,
    stars,
    ...(starsLedger ? { starsLedger } : {}),
    stickers,
    lang,
    difficulty,
    lastMode,
    theme,
    speechRate,
    bukvarFilter,
    updatedAt
  };
}

function isEffectivelyEmpty(p, id) {
  const defaultName = id === 'player2' ? 'Игрок 2' : 'Игрок 1';
  const isDefaultAvatar = id === 'player2'
    ? (p.avatar === '👧' || p.avatar === '🦁')
    : (p.avatar === '👦');
  return (p.stars || 0) === 0
    && (!p.stickers || p.stickers.length === 0)
    && p.name === defaultName
    && isDefaultAvatar
    && p.lang === 'ru'
    && p.difficulty === 'easy'
    && p.theme === 'day'
    && (p.speechRate === undefined || p.speechRate === 1)
    && !p.bukvarFilter;
}

function mergeProfileWithWinner(existingRaw, incomingRaw, id) {
  const a = sanitizeProfile(existingRaw, id);
  const b = sanitizeProfile(incomingRaw, id);
  const mergedStickers = sanitizeStringArray([...a.stickers, ...b.stickers], 64);

  const aEmpty = isEffectivelyEmpty(a, id)
    || ((a.updatedAt || 0) === 0 && (a.stars || 0) === 0 && (!a.stickers || a.stickers.length === 0));
  const bEmpty = isEffectivelyEmpty(b, id)
    || ((b.updatedAt || 0) === 0 && (b.stars || 0) === 0 && (!b.stickers || b.stickers.length === 0));

  let winner;
  let incomingWon;
  if (aEmpty && !bEmpty) {
    winner = b;
    incomingWon = true;
  } else if (bEmpty && !aEmpty) {
    winner = a;
    incomingWon = false;
  } else if ((b.updatedAt || 0) >= (a.updatedAt || 0)) {
    winner = b;
    incomingWon = true;
  } else {
    winner = a;
    incomingWon = false;
  }

  const mergedLedger = mergeStarsLedger(a, b);
  const stars = mergedLedger ? computeStarsFromLedger(mergedLedger) : winner.stars;

  return {
    profile: {
      ...winner,
      id,
      stars,
      ...(mergedLedger ? { starsLedger: mergedLedger } : {}),
      stickers: mergedStickers
    },
    incomingWon
  };
}

function unionLangMap(aMap, bMap, upperCase = false) {
  const result = {};
  for (const lang of ['ru', 'pl', 'en']) {
    const aArr = aMap && Array.isArray(aMap[lang]) ? aMap[lang] : [];
    const bArr = bMap && Array.isArray(bMap[lang]) ? bMap[lang] : [];
    result[lang] = sanitizeStringArray([...aArr, ...bArr], 128, upperCase);
  }
  return result;
}

function extractPlayerProgress(rawState, playerId) {
  const src = rawState && typeof rawState === 'object' ? rawState : {};
  const pp = src.playerProgress && typeof src.playerProgress === 'object' ? src.playerProgress : null;
  if (pp && pp[playerId] && typeof pp[playerId] === 'object') {
    return pp[playerId];
  }
  if (playerId === 'player1' && !pp) {
    return {
      bukvarMastered: src.bukvarMastered,
      tracedLetters: src.tracedLetters,
      tracedVariants: src.tracedVariants,
      completedStories: src.completedStories,
      blitzBest: src.blitzBest,
      tracerPrefs: src.tracerPrefs
    };
  }
  return {};
}

const WB_ARRAY_KEYS = [
  'vowelsTapped', 'vowelPairsTapped', 'onomatTapped',
  'walkedSyllables', 'syllablesOpenDone', 'syllablesClosedDone',
  'walkedDigraphs', 'digraphGroupsDone', 'sentencesSolved', 'senWordsSolved',
  'chaptersCompleted'
];
const WB_COUNT_KEYS = [
  'vowelQuizCount', 'vowelWordCount', 'onomatQuizCount', 'onomatReadCount',
  'syllableQuizCount', 'sylBuildCount', 'digraphQuizCount', 'digFillCount'
];
const STORY_STEP_FLAGS = ['huntDone', 'questDone', 'emotionDone', 'factsDone', 'seqDone'];

function mergeWorkbooksProgress(existingWb, incomingWb) {
  const a = existingWb && typeof existingWb === 'object' && !Array.isArray(existingWb) ? existingWb : {};
  const b = incomingWb && typeof incomingWb === 'object' && !Array.isArray(incomingWb) ? incomingWb : {};
  const out = {};

  for (const lang of ['ru', 'pl', 'en']) {
    const aLang = a[lang] && typeof a[lang] === 'object' ? a[lang] : {};
    const bLang = b[lang] && typeof b[lang] === 'object' ? b[lang] : {};
    const mergedLang = {};

    for (const key of WB_ARRAY_KEYS) {
      const aArr = Array.isArray(aLang[key]) ? aLang[key] : [];
      const bArr = Array.isArray(bLang[key]) ? bLang[key] : [];
      mergedLang[key] = sanitizeStringArray([...aArr, ...bArr], 256);
    }
    for (const key of WB_COUNT_KEYS) {
      const aVal = Number(aLang[key]) || 0;
      const bVal = Number(bLang[key]) || 0;
      mergedLang[key] = Math.min(9999, Math.max(0, Math.floor(Math.max(aVal, bVal))));
    }
    out[lang] = mergedLang;
  }
  return out;
}

function mergeStorySteps(existingSteps, incomingSteps) {
  const a = existingSteps && typeof existingSteps === 'object' && !Array.isArray(existingSteps) ? existingSteps : {};
  const b = incomingSteps && typeof incomingSteps === 'object' && !Array.isArray(incomingSteps) ? incomingSteps : {};
  const out = {};
  const allKeys = new Set([...Object.keys(a), ...Object.keys(b)]);

  for (const rawKey of allKeys) {
    const key = String(rawKey || '').trim().slice(0, 48);
    if (!key) continue;
    const aObj = a[rawKey] && typeof a[rawKey] === 'object' ? a[rawKey] : {};
    const bObj = b[rawKey] && typeof b[rawKey] === 'object' ? b[rawKey] : {};
    const mergedFlags = {};
    for (const flag of STORY_STEP_FLAGS) {
      mergedFlags[flag] = Boolean(aObj[flag] || bObj[flag]);
    }
    out[key] = mergedFlags;
    if (Object.keys(out).length >= 64) break;
  }
  return out;
}

function mergeLearningStats(existingStats, incomingStats) {
  const a = existingStats && typeof existingStats === 'object' ? existingStats : {};
  const b = incomingStats && typeof incomingStats === 'object' ? incomingStats : {};
  const aItems = a.items && typeof a.items === 'object' ? a.items : {};
  const bItems = b.items && typeof b.items === 'object' ? b.items : {};
  const aDaily = a.daily && typeof a.daily === 'object' ? a.daily : {};
  const bDaily = b.daily && typeof b.daily === 'object' ? b.daily : {};

  const rawItems = [];
  const allItemKeys = new Set([...Object.keys(aItems), ...Object.keys(bItems)]);
  for (const rawKey of allItemKeys) {
    const key = String(rawKey || '').trim().slice(0, 48);
    if (!STAT_ITEM_KEY_REGEX.test(key)) continue;
    const x = aItems[rawKey] && typeof aItems[rawKey] === 'object' ? aItems[rawKey] : {};
    const y = bItems[rawKey] && typeof bItems[rawKey] === 'object' ? bItems[rawKey] : {};
    const ok = Math.min(9999, Math.max(0, Math.floor(Math.max(Number(x.ok) || 0, Number(y.ok) || 0))));
    const err = Math.min(9999, Math.max(0, Math.floor(Math.max(Number(x.err) || 0, Number(y.err) || 0))));
    const lastAt = Math.max(0, Math.floor(Math.max(Number(x.lastAt) || 0, Number(y.lastAt) || 0)));
    if (ok === 0 && err === 0) continue;
    rawItems.push([key, { ok, err, lastAt }]);
  }
  rawItems.sort((p, q) => q[1].lastAt - p[1].lastAt);
  const items = Object.fromEntries(rawItems.slice(0, 200));

  const rawDaily = [];
  const allDates = new Set([...Object.keys(aDaily), ...Object.keys(bDaily)]);
  for (const rawDate of allDates) {
    const dateKey = String(rawDate || '').trim();
    if (!DATE_KEY_REGEX.test(dateKey)) continue;
    const x = aDaily[rawDate] && typeof aDaily[rawDate] === 'object' ? aDaily[rawDate] : {};
    const y = bDaily[rawDate] && typeof bDaily[rawDate] === 'object' ? bDaily[rawDate] : {};
    const xm = x.modes && typeof x.modes === 'object' ? x.modes : {};
    const ym = y.modes && typeof y.modes === 'object' ? y.modes : {};
    const acts = Math.min(9999, Math.max(0, Math.floor(Math.max(Number(x.acts) || 0, Number(y.acts) || 0))));
    const ok = Math.min(9999, Math.max(0, Math.floor(Math.max(Number(x.ok) || 0, Number(y.ok) || 0))));
    const err = Math.min(9999, Math.max(0, Math.floor(Math.max(Number(x.err) || 0, Number(y.err) || 0))));
    const stars = Math.min(9999, Math.max(0, Math.floor(Math.max(Number(x.stars) || 0, Number(y.stars) || 0))));
    const modes = {};
    for (const m of ALLOWED_MODES) {
      modes[m] = Math.min(9999, Math.max(0, Math.floor(Math.max(Number(xm[m]) || 0, Number(ym[m]) || 0))));
    }
    if (acts === 0 && stars === 0) continue;
    rawDaily.push([dateKey, { acts, ok, err, stars, modes }]);
  }
  rawDaily.sort((p, q) => q[0].localeCompare(p[0]));
  const daily = Object.fromEntries(rawDaily.slice(0, 60));

  return { items, daily };
}

const ALLOWED_PET_SPECIES = new Set(['cat', 'dog', 'fox', 'dino', 'owl', 'dragon']);

function normalizePetStateServer(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const species = ALLOWED_PET_SPECIES.has(src.species) ? src.species : 'cat';
  const xpRaw = Number(src.xp);
  const xp = Number.isFinite(xpRaw) ? Math.min(99999, Math.max(0, Math.floor(xpRaw))) : 0;
  const treatsRaw = Number(src.treatsGiven);
  const treatsGiven = Number.isFinite(treatsRaw) ? Math.min(9999, Math.max(0, Math.floor(treatsRaw))) : 0;
  const updatedRaw = Number(src.updatedAt);
  const updatedAt = Number.isFinite(updatedRaw) && updatedRaw > 0 ? Math.floor(updatedRaw) : 0;
  return { species, xp, treatsGiven, updatedAt };
}

function mergePetState(existingPet, incomingPet) {
  const a = normalizePetStateServer(existingPet);
  const b = normalizePetStateServer(incomingPet);
  const species = b.updatedAt > a.updatedAt
    ? b.species
    : (a.updatedAt > b.updatedAt ? a.species : (b.species !== 'cat' ? b.species : a.species));
  return {
    species,
    xp: Math.max(a.xp, b.xp),
    treatsGiven: Math.max(a.treatsGiven, b.treatsGiven),
    updatedAt: Math.max(a.updatedAt, b.updatedAt)
  };
}

function mergePlayerProgress(existingProg, incomingProg, incomingWinsPrefs = true) {
  const a = existingProg && typeof existingProg === 'object' ? existingProg : {};
  const b = incomingProg && typeof incomingProg === 'object' ? incomingProg : {};

  const bukvarMastered = unionLangMap(a.bukvarMastered, b.bukvarMastered, true);
  const tracedLetters = unionLangMap(a.tracedLetters, b.tracedLetters, true);
  const tracedVariants = unionLangMap(a.tracedVariants, b.tracedVariants, false);
  const completedStories = sanitizeStringArray(
    [
      ...(Array.isArray(a.completedStories) ? a.completedStories : []),
      ...(Array.isArray(b.completedStories) ? b.completedStories : [])
    ],
    128
  );
  const completedBlends = sanitizeStringArray(
    [
      ...(Array.isArray(a.completedBlends) ? a.completedBlends : []),
      ...(Array.isArray(b.completedBlends) ? b.completedBlends : [])
    ],
    512
  );
  const workbooksProgress = mergeWorkbooksProgress(a.workbooksProgress, b.workbooksProgress);
  const storySteps = mergeStorySteps(a.storySteps, b.storySteps);

  const blitzBest = Math.min(
    999999,
    Math.max(0, Math.floor(Math.max(Number(a.blitzBest) || 0, Number(b.blitzBest) || 0)))
  );

  const aPrefs = a.tracerPrefs && typeof a.tracerPrefs === 'object' ? a.tracerPrefs : null;
  const bPrefs = b.tracerPrefs && typeof b.tracerPrefs === 'object' ? b.tracerPrefs : null;
  const rawPrefs = (incomingWinsPrefs ? (bPrefs || aPrefs) : (aPrefs || bPrefs)) || {};
  const tracerPrefs = {
    letterCase: rawPrefs.letterCase === 'lower' ? 'lower' : 'upper',
    letterStyle: rawPrefs.letterStyle === 'cursive' ? 'cursive' : 'print'
  };
  const learningStats = mergeLearningStats(a.learningStats, b.learningStats);
  const petState = mergePetState(a.petState, b.petState);
  const lifePassport = sanitizeStringArray(
    [
      ...(Array.isArray(a.lifePassport) ? a.lifePassport : []),
      ...(Array.isArray(b.lifePassport) ? b.lifePassport : [])
    ],
    32
  );
  const dailyQuestClaims = sanitizeStringArray(
    [
      ...(Array.isArray(a.dailyQuestClaims) ? a.dailyQuestClaims : []),
      ...(Array.isArray(b.dailyQuestClaims) ? b.dailyQuestClaims : [])
    ].filter(d => DAILY_CLAIM_REGEX.test(String(d || '').trim())),
    90
  );

  return {
    bukvarMastered,
    tracedLetters,
    tracedVariants,
    completedStories,
    completedBlends,
    workbooksProgress,
    storySteps,
    blitzBest,
    tracerPrefs,
    learningStats,
    petState,
    lifePassport,
    dailyQuestClaims
  };
}

function mergeFamilyState(existingRaw, incomingRaw) {
  const a = existingRaw && typeof existingRaw === 'object' ? existingRaw : {};
  const b = incomingRaw && typeof incomingRaw === 'object' ? incomingRaw : {};

  const hasExisting = Boolean(existingRaw && typeof existingRaw === 'object');
  const m1 = hasExisting
    ? mergeProfileWithWinner(a.profiles && a.profiles.player1, b.profiles && b.profiles.player1, 'player1')
    : { profile: sanitizeProfile(b.profiles && b.profiles.player1, 'player1'), incomingWon: true };
  const m2 = hasExisting
    ? mergeProfileWithWinner(a.profiles && a.profiles.player2, b.profiles && b.profiles.player2, 'player2')
    : { profile: sanitizeProfile(b.profiles && b.profiles.player2, 'player2'), incomingWon: true };

  const prog1 = mergePlayerProgress(
    hasExisting ? extractPlayerProgress(a, 'player1') : {},
    extractPlayerProgress(b, 'player1'),
    m1.incomingWon
  );
  const prog2 = mergePlayerProgress(
    hasExisting ? extractPlayerProgress(a, 'player2') : {},
    extractPlayerProgress(b, 'player2'),
    m2.incomingWon
  );

  return {
    profiles: { player1: m1.profile, player2: m2.profile },
    playerProgress: { player1: prog1, player2: prog2 }
  };
}

const EXTRA_CORS_ORIGINS = String(process.env.CORS_ORIGINS || '')
  .split(',')
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

function isAllowedOrigin(origin) {
  if (!origin || typeof origin !== 'string') return false;
  const lower = origin.trim().toLowerCase();
  if (lower === 'https://tima4uk.github.io' || lower === 'https://slovo-dom.duckdns.org') {
    return true;
  }
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(lower)) {
    return true;
  }
  return EXTRA_CORS_ORIGINS.includes(lower);
}

function getCorsHeaders(req) {
  const origin = req && req.headers ? req.headers.origin : '';
  if (!isAllowedOrigin(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin'
  };
}

function sendJson(res, statusCode, payload, req = null) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...getCorsHeaders(req)
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        const err = new Error('PAYLOAD_TOO_LARGE');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch (_) {
        const err = new Error('INVALID_JSON');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.webm': 'audio/webm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf'
};

const BLOCKED_EXACT = new Set(['/server.js', '/package.json', '/package-lock.json']);

function isForbiddenStaticPath(pathname) {
  const norm = pathname.replace(/\\/g, '/');
  if (norm.startsWith('/data/') || norm === '/data') return true;
  if (norm.startsWith('/deploy/') || norm === '/deploy') return true;
  if (BLOCKED_EXACT.has(norm)) return true;
  const segments = norm.split('/').filter(Boolean);
  if (segments.some(seg => seg.startsWith('.'))) return true;
  return false;
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url || '/', 'http://localhost');
    const pathname = urlObj.pathname;

    // --- API ROUTES ---
    if (pathname.startsWith('/api/') && req.method === 'OPTIONS') {
      res.writeHead(204, { ...getCorsHeaders(req), 'Access-Control-Max-Age': '86400' });
      res.end();
      return;
    }

    if (pathname === '/api/health' && req.method === 'GET') {
      sendJson(res, 200, { ok: true, status: 'ok', ttsReady: isEdgeTtsAvailable(), time: Date.now() }, req);
      return;
    }

    if (pathname === '/api/tts' && req.method === 'GET') {
      const langParam = String(urlObj.searchParams.get('lang') || 'ru').trim().toLowerCase();
      const lang = ALLOWED_LANGS.has(langParam) ? langParam : 'ru';
      const rawText = String(urlObj.searchParams.get('text') || '');
      // Убираем комбинируемое ударение (U+0301): в ru-RU-SvetlanaNeural оно даёт искажения
      const cleanText = rawText.replace(/\u0301/g, '').replace(/\s+/g, ' ').trim();
      if (!cleanText || cleanText.length > 280) {
        sendJson(res, 400, { ok: false, error: 'INVALID_TEXT' }, req);
        return;
      }

      const voice = TTS_VOICES[lang] || TTS_VOICES.ru;
      const hash = crypto.createHash('sha256').update(`${voice}|${cleanText}`).digest('hex');
      const langCacheDir = path.join(TTS_CACHE_DIR, lang);
      const cachePath = path.join(langCacheDir, `${hash}.mp3`);

      const sendMp3 = (buf) => {
        res.writeHead(200, {
          'Content-Type': 'audio/mpeg',
          'Content-Length': buf.length,
          'Cache-Control': 'public, max-age=31536000, immutable',
          ...getCorsHeaders(req)
        });
        res.end(buf);
      };

      try {
        if (fs.existsSync(cachePath)) {
          const stat = fs.statSync(cachePath);
          if (stat.isFile() && stat.size > 0) {
            sendMp3(fs.readFileSync(cachePath));
            return;
          }
        }
      } catch (_) {}

      const cacheKey = `${lang}|${hash}`;
      let synthPromise = ttsInFlight.get(cacheKey);
      if (!synthPromise) {
        if (!checkRateLimit('tts', getClientIp(req), RATE_LIMIT_TTS_PER_MIN)) {
          sendJson(res, 429, { ok: false, error: 'RATE_LIMITED' }, req);
          return;
        }
        if (!isEdgeTtsAvailable()) {
          sendJson(res, 503, { ok: false, error: 'TTS_UNAVAILABLE' }, req);
          return;
        }
        synthPromise = (async () => {
          let acquired = false;
          const tmpPath = `${cachePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}.tmp`;
          try {
            acquired = await acquireTtsSlot();
            if (!acquired) {
              throw Object.assign(new Error('TTS_BUSY'), { code: 'TTS_BUSY' });
            }
            fs.mkdirSync(langCacheDir, { recursive: true });
            await new Promise((resolve, reject) => {
              execFile(
                EDGE_TTS_BIN,
                ['--voice', voice, `--text=${cleanText}`, '--write-media', tmpPath],
                { timeout: 15000, windowsHide: true },
                (err) => {
                  if (err) reject(err);
                  else resolve();
                }
              );
            });
            const stat = fs.statSync(tmpPath);
            if (!stat.isFile() || stat.size === 0) {
              throw new Error('EMPTY_TTS_OUTPUT');
            }
            fs.renameSync(tmpPath, cachePath);
            ttsSynthCounter++;
            if (ttsSynthCounter % 50 === 0) {
              pruneTtsCacheIfNeeded();
            }
            return fs.readFileSync(cachePath);
          } catch (err) {
            try {
              if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
            } catch (_) {}
            if (err && err.code === 'ENOENT') {
              ttsBinaryMissing = true;
            }
            throw err;
          } finally {
            if (acquired) releaseTtsSlot();
            ttsInFlight.delete(cacheKey);
          }
        })();
        ttsInFlight.set(cacheKey, synthPromise);
      }

      try {
        const audioBuf = await synthPromise;
        sendMp3(audioBuf);
      } catch (err) {
        const errCode = err && err.code === 'TTS_BUSY' ? 'TTS_BUSY' : 'TTS_UNAVAILABLE';
        sendJson(res, 503, { ok: false, error: errCode }, req);
      }
      return;
    }

    if (pathname === '/api/voice-praise' && req.method === 'GET') {
      const code = normalizeCode(urlObj.searchParams.get('code'));
      if (!isValidCode(code)) {
        sendJson(res, 400, { ok: false, error: 'INVALID_CODE' }, req);
        return;
      }
      if (!stmtExistsFamily.get(code)) {
        sendJson(res, 404, { ok: false, error: 'NOT_FOUND' }, req);
        return;
      }
      const rows = stmtListVoicePraises.all(code);
      sendJson(res, 200, {
        ok: true,
        clips: rows.map((r) => ({
          id: r.id,
          target: r.target,
          label: r.label,
          mimeType: r.mime_type,
          durationMs: r.duration_ms,
          createdAt: r.created_at
        }))
      }, req);
      return;
    }

    const vpItemMatch = pathname.match(/^\/api\/voice-praise\/([a-zA-Z0-9_-]{6,64})$/);
    if (vpItemMatch && req.method === 'GET') {
      const clipId = vpItemMatch[1];
      const code = normalizeCode(urlObj.searchParams.get('code'));
      if (!isValidCode(code)) {
        sendJson(res, 400, { ok: false, error: 'INVALID_CODE' }, req);
        return;
      }
      const row = stmtGetVoicePraise.get(clipId, code);
      if (!row) {
        sendJson(res, 404, { ok: false, error: 'NOT_FOUND' }, req);
        return;
      }
      sendJson(res, 200, {
        ok: true,
        clip: {
          id: row.id,
          target: row.target,
          label: row.label,
          mimeType: row.mime_type,
          durationMs: row.duration_ms,
          createdAt: row.created_at,
          audioBase64: row.audio_base64
        }
      }, req);
      return;
    }

    if (pathname === '/api/voice-praise' && req.method === 'POST') {
      const body = await readJsonBody(req, MAX_PRAISE_BODY_BYTES);
      const code = normalizeCode(body.code);
      if (!isValidCode(code)) {
        sendJson(res, 400, { ok: false, error: 'INVALID_CODE' }, req);
        return;
      }
      if (!stmtExistsFamily.get(code)) {
        sendJson(res, 404, { ok: false, error: 'NOT_FOUND' }, req);
        return;
      }

      const id = isValidClipId(body.id)
        ? body.id
        : `vp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const target = ALLOWED_PRAISE_TARGETS.has(body.target) ? body.target : 'all';
      const label = typeof body.label === 'string' && body.label.trim()
        ? body.label.trim().slice(0, 40)
        : 'Похвала';
      const mimeTypeRaw = typeof body.mimeType === 'string' ? body.mimeType.trim().slice(0, 64) : '';
      const mimeBase = mimeTypeRaw.split(';')[0].trim().toLowerCase();
      if (!ALLOWED_AUDIO_MIME_BASES.has(mimeBase)) {
        sendJson(res, 400, { ok: false, error: 'INVALID_MIME' }, req);
        return;
      }
      const durNum = Number(body.durationMs);
      const durationMs = Number.isFinite(durNum) ? Math.min(10000, Math.max(200, Math.floor(durNum))) : 2000;
      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.replace(/\s+/g, '') : '';
      if (!audioBase64 || audioBase64.length > MAX_PRAISE_BASE64_LEN || !/^[A-Za-z0-9+/=]+$/.test(audioBase64)) {
        sendJson(res, 400, { ok: false, error: 'INVALID_AUDIO' }, req);
        return;
      }

      const existing = stmtGetVoicePraise.get(id, code);
      if (!existing) {
        const countRow = stmtCountVoicePraises.get(code);
        if (countRow && countRow.cnt >= MAX_VOICE_PRAISES_PER_FAMILY) {
          sendJson(res, 400, { ok: false, error: 'LIMIT_REACHED' }, req);
          return;
        }
      }

      const createdAt = existing
        ? existing.created_at
        : (Number.isFinite(Number(body.createdAt)) && Number(body.createdAt) > 0 ? Math.floor(Number(body.createdAt)) : Date.now());
      stmtUpsertVoicePraise.run(id, code, target, label, mimeTypeRaw, durationMs, audioBase64, createdAt);
      sendJson(res, 200, {
        ok: true,
        clip: { id, target, label, mimeType: mimeTypeRaw, durationMs, createdAt }
      }, req);
      return;
    }

    if (vpItemMatch && req.method === 'DELETE') {
      const clipId = vpItemMatch[1];
      const code = normalizeCode(urlObj.searchParams.get('code'));
      if (!isValidCode(code)) {
        sendJson(res, 400, { ok: false, error: 'INVALID_CODE' }, req);
        return;
      }
      const info = stmtDeleteVoicePraise.run(clipId, code);
      sendJson(res, 200, { ok: true, deleted: info.changes > 0 }, req);
      return;
    }

    if (pathname === '/api/family/create' && req.method === 'POST') {
      if (!checkRateLimit('create', getClientIp(req), RATE_LIMIT_CREATE_PER_MIN)) {
        sendJson(res, 429, { ok: false, error: 'RATE_LIMITED' }, req);
        return;
      }
      const body = await readJsonBody(req);
      const code = generateUniqueCode();
      const cleanState = mergeFamilyState(null, body.state || {});
      const now = Date.now();
      stmtInsertFamily.run(code, JSON.stringify(cleanState), now, now);
      sendJson(res, 200, { ok: true, code, state: cleanState, updatedAt: now }, req);
      return;
    }

    if (pathname === '/api/sync' && req.method === 'GET') {
      const code = normalizeCode(urlObj.searchParams.get('code'));
      if (!isValidCode(code)) {
        sendJson(res, 400, { ok: false, error: 'INVALID_CODE' }, req);
        return;
      }
      const row = stmtFindFamily.get(code);
      if (!row) {
        if (!checkRateLimit('miss', getClientIp(req), RATE_LIMIT_MISS_PER_MIN)) {
          sendJson(res, 429, { ok: false, error: 'RATE_LIMITED' }, req);
          return;
        }
        sendJson(res, 404, { ok: false, error: 'NOT_FOUND' }, req);
        return;
      }
      sendJson(res, 200, {
        ok: true,
        code,
        state: JSON.parse(row.payload_json),
        updatedAt: row.updated_at
      }, req);
      return;
    }

    if (pathname === '/api/sync' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const code = normalizeCode(body.code);
      if (!isValidCode(code)) {
        sendJson(res, 400, { ok: false, error: 'INVALID_CODE' }, req);
        return;
      }

      const createIfMissing = Boolean(body.createIfMissing);
      const row = stmtFindFamily.get(code);
      if (!row && !createIfMissing) {
        if (!checkRateLimit('miss', getClientIp(req), RATE_LIMIT_MISS_PER_MIN)) {
          sendJson(res, 429, { ok: false, error: 'RATE_LIMITED' }, req);
          return;
        }
        sendJson(res, 404, { ok: false, error: 'NOT_FOUND' }, req);
        return;
      }

      let existingState = null;
      if (row) {
        try {
          existingState = JSON.parse(row.payload_json);
        } catch (_) {
          existingState = null;
        }
      }

      const merged = mergeFamilyState(existingState, body.state || {});
      const now = Date.now();
      stmtUpsertFamily.run(code, JSON.stringify(merged), now, now);
      sendJson(res, 200, { ok: true, code, state: merged, updatedAt: now }, req);
      return;
    }

    if (pathname === '/api/stats' && req.method === 'GET') {
      const code = normalizeCode(urlObj.searchParams.get('code'));
      if (!isValidCode(code)) {
        sendJson(res, 400, { ok: false, error: 'INVALID_CODE' }, req);
        return;
      }
      const row = stmtFindFamily.get(code);
      if (!row) {
        sendJson(res, 404, { ok: false, error: 'NOT_FOUND' }, req);
        return;
      }
      const st = JSON.parse(row.payload_json);
      sendJson(res, 200, {
        ok: true,
        code,
        updatedAt: row.updated_at,
        profiles: st.profiles || {},
        playerProgress: st.playerProgress || {}
      }, req);
      return;
    }

    if (pathname === '/api/custom-words' && req.method === 'GET') {
      const code = normalizeCode(urlObj.searchParams.get('code'));
      if (!isValidCode(code)) {
        sendJson(res, 400, { ok: false, error: 'INVALID_CODE' }, req);
        return;
      }
      if (!stmtExistsFamily.get(code)) {
        sendJson(res, 404, { ok: false, error: 'NOT_FOUND' }, req);
        return;
      }
      const rows = stmtListCustomWords.all(code);
      sendJson(res, 200, {
        ok: true,
        words: rows.map((r) => ({
          id: r.id,
          emoji: r.emoji,
          ru: r.ru,
          pl: r.pl,
          en: r.en,
          level: r.level,
          createdAt: r.created_at
        }))
      }, req);
      return;
    }

    if (pathname === '/api/custom-words' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const code = normalizeCode(body.code);
      if (!isValidCode(code)) {
        sendJson(res, 400, { ok: false, error: 'INVALID_CODE' }, req);
        return;
      }
      if (!stmtExistsFamily.get(code)) {
        sendJson(res, 404, { ok: false, error: 'NOT_FOUND' }, req);
        return;
      }

      const id = isValidClipId(body.id)
        ? body.id
        : `cw_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const ru = sanitizeWordField(body.ru);
      const pl = sanitizeWordField(body.pl);
      const en = sanitizeWordField(body.en);
      if ([ru, pl, en].every((w) => w.length < 2)) {
        sendJson(res, 400, { ok: false, error: 'EMPTY_WORD' }, req);
        return;
      }
      const emoji = typeof body.emoji === 'string' && body.emoji.trim()
        ? body.emoji.trim().slice(0, 8)
        : '⭐';
      const level = body.level === 'hard' ? 'hard' : 'easy';

      const existing = stmtGetCustomWord.get(id, code);
      if (!existing) {
        const countRow = stmtCountCustomWords.get(code);
        if (countRow && countRow.cnt >= MAX_CUSTOM_WORDS_PER_FAMILY) {
          sendJson(res, 400, { ok: false, error: 'LIMIT_REACHED' }, req);
          return;
        }
      }

      const createdAt = existing
        ? existing.created_at
        : (Number.isFinite(Number(body.createdAt)) && Number(body.createdAt) > 0 ? Math.floor(Number(body.createdAt)) : Date.now());
      stmtUpsertCustomWord.run(id, code, emoji, ru, pl, en, level, createdAt);
      sendJson(res, 200, {
        ok: true,
        word: { id, emoji, ru, pl, en, level, createdAt }
      }, req);
      return;
    }

    const cwItemMatch = pathname.match(/^\/api\/custom-words\/([a-zA-Z0-9_-]{6,64})$/);
    if (cwItemMatch && req.method === 'DELETE') {
      const wordId = cwItemMatch[1];
      const code = normalizeCode(urlObj.searchParams.get('code'));
      if (!isValidCode(code)) {
        sendJson(res, 400, { ok: false, error: 'INVALID_CODE' }, req);
        return;
      }
      const info = stmtDeleteCustomWord.run(wordId, code);
      sendJson(res, 200, { ok: true, deleted: info.changes > 0 }, req);
      return;
    }

    if (pathname.startsWith('/api/')) {
      sendJson(res, 404, { ok: false, error: 'UNKNOWN_ENDPOINT' }, req);
      return;
    }

    // --- STATIC FILE SERVING ---
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    let decodedPath;
    try {
      decodedPath = decodeURIComponent(pathname);
    } catch (_) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    const reqRel = (decodedPath === '/' || decodedPath === '' || decodedPath === '/parent' || decodedPath === '/parent/')
      ? '/index.html'
      : decodedPath;
    if (isForbiddenStaticPath(reqRel)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    const resolved = path.resolve(__dirname, '.' + reqRel);
    const rootWithSep = __dirname.endsWith(path.sep) ? __dirname : __dirname + path.sep;
    if (!resolved.startsWith(rootWithSep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    fs.stat(resolved, (statErr, stats) => {
      if (statErr || !stats.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Файл не найден');
        return;
      }

      fs.readFile(resolved, (readErr, data) => {
        if (readErr) {
          res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Internal Server Error');
          return;
        }

        const ext = path.extname(resolved).toLowerCase();
        const isShellFile = reqRel === '/index.html' || reqRel === '/sw.js' || reqRel === '/manifest.json';
        const hasVersionQuery = urlObj.searchParams.has('v');
        const isAssetDir = reqRel.startsWith('/assets/');
        const cacheHeader = isShellFile
          ? 'no-cache'
          : ((hasVersionQuery || isAssetDir) ? 'public, max-age=86400' : 'no-cache');

        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': cacheHeader
        });
        if (req.method === 'HEAD') {
          res.end();
        } else {
          res.end(data);
        }
      });
    });
  } catch (err) {
    const status = err && err.statusCode ? err.statusCode : 500;
    sendJson(res, status, { ok: false, error: err.message || 'SERVER_ERROR' }, req);
  }
});

const shutdown = () => {
  try {
    db.close();
  } catch (_) {}
  server.close(() => process.exit(0));
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(PORT, HOST, () => {
  console.log(`\n======================================================`);
  console.log(`🎮 Игра «Словознайка / Słowotwórca» успешно запущена!`);
  console.log(`💾 База синхронизации SQLite: ${DB_PATH}`);
  console.log(`💻 На этом компьютере: http://localhost:${PORT}`);

  const networkInterfaces = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(networkInterfaces)) {
    for (const net of networkInterfaces[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }

  if (ips.length > 0) {
    console.log(`📱 Чтобы открыть на планшете или телефоне по Wi-Fi:`);
    ips.forEach(ip => {
      console.log(`   👉 http://${ip}:${PORT}`);
    });
  }
  console.log(`======================================================\n`);
});
