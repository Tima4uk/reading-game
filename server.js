import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const HOST = process.env.HOST || '0.0.0.0';
const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'slovo.db');
const MAX_BODY_BYTES = 256 * 1024;

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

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

const CODE_PREFIXES = ['KOT', 'LIS', 'SOWA', 'MIS', 'TYGR', 'LEW', 'GWIAZDA', 'RAKETA', 'SLONCE', 'SMOK'];
const CODE_REGEX = /^[A-Z0-9-]{4,16}$/;
const ALLOWED_LANGS = new Set(['ru', 'pl', 'en']);
const ALLOWED_DIFFS = new Set(['easy', 'hard']);
const ALLOWED_MODES = new Set(['letters', 'reading', 'words', 'translate']);
const ALLOWED_THEMES = new Set(['day', 'forest', 'cozy', 'space']);

function normalizeCode(raw) {
  return String(raw || '').trim().toUpperCase().replace(/\s+/g, '-');
}

function isValidCode(code) {
  return CODE_REGEX.test(code);
}

function generateUniqueCode() {
  for (let attempt = 0; attempt < 20; attempt++) {
    const prefix = CODE_PREFIXES[Math.floor(Math.random() * CODE_PREFIXES.length)];
    const digits = String(1000 + Math.floor(Math.random() * 9000));
    const candidate = `${prefix}-${digits}`;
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

function sanitizeProfile(raw, id) {
  const defaultName = id === 'player2' ? 'Игрок 2' : 'Игрок 1';
  const defaultAvatar = id === 'player2' ? '👧' : '👦';
  const src = raw && typeof raw === 'object' ? raw : {};

  const name = typeof src.name === 'string' && src.name.trim()
    ? src.name.trim().slice(0, 16)
    : defaultName;
  const avatar = typeof src.avatar === 'string' && src.avatar.trim()
    ? src.avatar.trim().slice(0, 8)
    : defaultAvatar;
  const starsRaw = Number(src.stars);
  const stars = Number.isFinite(starsRaw)
    ? Math.min(999999, Math.max(0, Math.floor(starsRaw)))
    : 0;
  const stickers = sanitizeStringArray(src.stickers, 64);
  const lang = ALLOWED_LANGS.has(src.lang) ? src.lang : 'ru';
  const difficulty = ALLOWED_DIFFS.has(src.difficulty) ? src.difficulty : 'easy';
  const lastMode = ALLOWED_MODES.has(src.lastMode) ? src.lastMode : 'words';
  const theme = ALLOWED_THEMES.has(src.theme) ? src.theme : 'day';
  const updatedRaw = Number(src.updatedAt);
  const updatedAt = Number.isFinite(updatedRaw) && updatedRaw > 0 ? Math.floor(updatedRaw) : 0;

  return {
    id,
    name,
    avatar,
    stars,
    stickers,
    lang,
    difficulty,
    lastMode,
    theme,
    updatedAt
  };
}

function isUntouchedDefault(p) {
  return (p.updatedAt || 0) === 0
    && (p.stars || 0) === 0
    && (!p.stickers || p.stickers.length === 0);
}

function mergeProfile(existingRaw, incomingRaw, id) {
  const a = sanitizeProfile(existingRaw, id);
  const b = sanitizeProfile(incomingRaw, id);
  const mergedStickers = sanitizeStringArray([...a.stickers, ...b.stickers], 64);

  const aUntouched = isUntouchedDefault(a);
  const bUntouched = isUntouchedDefault(b);

  let winner;
  if (aUntouched && !bUntouched) {
    winner = b;
  } else if (bUntouched && !aUntouched) {
    winner = a;
  } else if ((b.updatedAt || 0) >= (a.updatedAt || 0)) {
    winner = b;
  } else {
    winner = a;
  }

  return {
    ...winner,
    id,
    stickers: mergedStickers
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

function mergeFamilyState(existingRaw, incomingRaw) {
  const a = existingRaw && typeof existingRaw === 'object' ? existingRaw : {};
  const b = incomingRaw && typeof incomingRaw === 'object' ? incomingRaw : {};

  const hasExisting = Boolean(existingRaw && typeof existingRaw === 'object');
  const p1 = hasExisting
    ? mergeProfile(a.profiles && a.profiles.player1, b.profiles && b.profiles.player1, 'player1')
    : sanitizeProfile(b.profiles && b.profiles.player1, 'player1');
  const p2 = hasExisting
    ? mergeProfile(a.profiles && a.profiles.player2, b.profiles && b.profiles.player2, 'player2')
    : sanitizeProfile(b.profiles && b.profiles.player2, 'player2');

  const aActiveValid = a.activePlayerId === 'player1' || a.activePlayerId === 'player2';
  const bActiveValid = b.activePlayerId === 'player1' || b.activePlayerId === 'player2';

  const aMaxTs = Math.max(
    Number(a.profiles && a.profiles.player1 && a.profiles.player1.updatedAt) || 0,
    Number(a.profiles && a.profiles.player2 && a.profiles.player2.updatedAt) || 0
  );
  const bMaxTs = Math.max(
    Number(b.profiles && b.profiles.player1 && b.profiles.player1.updatedAt) || 0,
    Number(b.profiles && b.profiles.player2 && b.profiles.player2.updatedAt) || 0
  );

  const aUntouchedAll = isUntouchedDefault(sanitizeProfile(a.profiles && a.profiles.player1, 'player1'))
    && isUntouchedDefault(sanitizeProfile(a.profiles && a.profiles.player2, 'player2'));
  const bUntouchedAll = isUntouchedDefault(sanitizeProfile(b.profiles && b.profiles.player1, 'player1'))
    && isUntouchedDefault(sanitizeProfile(b.profiles && b.profiles.player2, 'player2'));

  let activePlayerId = 'player1';
  if (!hasExisting) {
    activePlayerId = bActiveValid ? b.activePlayerId : 'player1';
  } else if (aUntouchedAll && !bUntouchedAll && bActiveValid) {
    activePlayerId = b.activePlayerId;
  } else if (bUntouchedAll && !aUntouchedAll && aActiveValid) {
    activePlayerId = a.activePlayerId;
  } else if (bMaxTs >= aMaxTs && bActiveValid) {
    activePlayerId = b.activePlayerId;
  } else if (aActiveValid) {
    activePlayerId = a.activePlayerId;
  }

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

  const blitzBest = Math.min(
    999999,
    Math.max(0, Math.floor(Math.max(Number(a.blitzBest) || 0, Number(b.blitzBest) || 0)))
  );

  const rawPrefs = (b.tracerPrefs && typeof b.tracerPrefs === 'object')
    ? b.tracerPrefs
    : (a.tracerPrefs && typeof a.tracerPrefs === 'object' ? a.tracerPrefs : {});
  const tracerPrefs = {
    letterCase: rawPrefs.letterCase === 'lower' ? 'lower' : 'upper',
    letterStyle: rawPrefs.letterStyle === 'cursive' ? 'cursive' : 'print'
  };

  return {
    profiles: { player1: p1, player2: p2 },
    activePlayerId,
    bukvarMastered,
    tracedLetters,
    tracedVariants,
    completedStories,
    blitzBest,
    tracerPrefs
  };
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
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
    if (pathname === '/api/health' && req.method === 'GET') {
      sendJson(res, 200, { ok: true, status: 'ok', time: Date.now() });
      return;
    }

    if (pathname === '/api/family/create' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const code = generateUniqueCode();
      const cleanState = mergeFamilyState(null, body.state || {});
      const now = Date.now();
      stmtInsertFamily.run(code, JSON.stringify(cleanState), now, now);
      sendJson(res, 200, { ok: true, code, state: cleanState, updatedAt: now });
      return;
    }

    if (pathname === '/api/sync' && req.method === 'GET') {
      const code = normalizeCode(urlObj.searchParams.get('code'));
      if (!isValidCode(code)) {
        sendJson(res, 400, { ok: false, error: 'INVALID_CODE' });
        return;
      }
      const row = stmtFindFamily.get(code);
      if (!row) {
        sendJson(res, 404, { ok: false, error: 'NOT_FOUND' });
        return;
      }
      sendJson(res, 200, {
        ok: true,
        code,
        state: JSON.parse(row.payload_json),
        updatedAt: row.updated_at
      });
      return;
    }

    if (pathname === '/api/sync' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const code = normalizeCode(body.code);
      if (!isValidCode(code)) {
        sendJson(res, 400, { ok: false, error: 'INVALID_CODE' });
        return;
      }

      const createIfMissing = Boolean(body.createIfMissing);
      const row = stmtFindFamily.get(code);
      if (!row && !createIfMissing) {
        sendJson(res, 404, { ok: false, error: 'NOT_FOUND' });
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
      sendJson(res, 200, { ok: true, code, state: merged, updatedAt: now });
      return;
    }

    if (pathname.startsWith('/api/')) {
      sendJson(res, 404, { ok: false, error: 'UNKNOWN_ENDPOINT' });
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

    const reqRel = decodedPath === '/' || decodedPath === '' ? '/index.html' : decodedPath;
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
    sendJson(res, status, { ok: false, error: err.message || 'SERVER_ERROR' });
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
