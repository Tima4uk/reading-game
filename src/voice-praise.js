// Модуль «Голос родителей»: локальное хранение похвал в IndexedDB, запись с микрофона и синхронизация по коду семьи

import { resolveApiBase } from './sync.js?v=41';

const DB_NAME = 'slovo_voice_praise_v1';
const DB_VERSION = 1;
const STORE_NAME = 'clips';
const DELETED_IDS_KEY = 'reading_game_vp_deleted_ids';
const MAX_CLIPS = 12;
const MAX_DURATION_MS = 6000;

function readPendingDeletedIds() {
  try {
    if (typeof localStorage === 'undefined') return [];
    const parsed = JSON.parse(localStorage.getItem(DELETED_IDS_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function writePendingDeletedIds(ids) {
  try {
    if (typeof localStorage === 'undefined') return;
    if (!ids || ids.length === 0) {
      localStorage.removeItem(DELETED_IDS_KEY);
    } else {
      localStorage.setItem(DELETED_IDS_KEY, JSON.stringify([...new Set(ids)]));
    }
  } catch (_) {}
}

function addPendingDeletedId(id) {
  const list = readPendingDeletedIds();
  if (!list.includes(id)) {
    list.push(id);
    writePendingDeletedIds(list);
  }
}

function removePendingDeletedId(id) {
  const list = readPendingDeletedIds().filter((x) => x !== id);
  writePendingDeletedIds(list);
}

function pickSupportedMimeType() {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus'
  ];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    if (typeof FileReader === 'undefined') {
      reject(new Error('NO_FILE_READER'));
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = res.indexOf(',');
      resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = () => reject(reader.error || new Error('READ_FAILED'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64, mimeType = 'audio/webm') {
  const binStr = atob(base64);
  const len = binStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'audio/webm' });
}

export class VoicePraiseManager {
  constructor() {
    this.dbPromise = null;
    this.clipsCache = [];
    this.lastPlayedId = null;
    this.recorder = null;
    this.recordStream = null;
    this.recordTimer = null;
    this.recordChunks = [];
    this.recordStartedAt = 0;
    this.recordMimeType = '';
    this.syncInFlight = null;
  }

  isRecordingSupported() {
    return Boolean(
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === 'function' &&
      typeof MediaRecorder !== 'undefined'
    );
  }

  isRecording() {
    return Boolean(this.recorder && this.recorder.state === 'recording');
  }

  _openDb() {
    if (this.dbPromise) return this.dbPromise;
    if (typeof indexedDB === 'undefined') {
      this.dbPromise = Promise.resolve(null);
      return this.dbPromise;
    }
    this.dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (_) {
        resolve(null);
      }
    });
    return this.dbPromise;
  }

  async init() {
    await this.reloadFromDb();
    return this.clipsCache;
  }

  async reloadFromDb() {
    const db = await this._openDb();
    if (!db) return this.clipsCache;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => {
          const rows = Array.isArray(req.result) ? req.result : [];
          rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
          this.clipsCache = rows;
          resolve(this.clipsCache);
        };
        req.onerror = () => resolve(this.clipsCache);
      } catch (_) {
        resolve(this.clipsCache);
      }
    });
  }

  async _putClipRecord(record) {
    const db = await this._openDb();
    if (!db) return;
    await new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch (_) {
        resolve();
      }
    });
  }

  async _deleteClipRecord(id) {
    const db = await this._openDb();
    if (!db) return;
    await new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch (_) {
        resolve();
      }
    });
  }

  listClips(targetFilter = null) {
    if (!targetFilter) return [...this.clipsCache];
    return this.clipsCache.filter((c) => c.target === targetFilter);
  }

  getClipsForPlayer(playerId) {
    const pid = playerId === 'player2' ? 'player2' : 'player1';
    return this.clipsCache.filter((c) => c.target === 'all' || c.target === pid);
  }

  hasClipsForPlayer(playerId) {
    return this.getClipsForPlayer(playerId).length > 0;
  }

  getClipById(id) {
    return this.clipsCache.find((c) => c.id === id) || null;
  }

  pickRandomClip(playerId) {
    const pool = this.getClipsForPlayer(playerId);
    if (pool.length === 0) return null;
    if (pool.length === 1) {
      this.lastPlayedId = pool[0].id;
      return pool[0];
    }
    const candidates = pool.filter((c) => c.id !== this.lastPlayedId);
    const list = candidates.length > 0 ? candidates : pool;
    const picked = list[Math.floor(Math.random() * list.length)];
    this.lastPlayedId = picked.id;
    return picked;
  }

  async addClip({ id, target = 'all', label = 'Похвала', mimeType = 'audio/webm', durationMs = 2000, blob, createdAt = Date.now(), synced = false }) {
    if (!blob) return null;
    if (this.clipsCache.length >= MAX_CLIPS && !this.getClipById(id)) {
      return null;
    }
    const cleanId = id || `vp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const cleanTarget = ['all', 'player1', 'player2'].includes(target) ? target : 'all';
    const cleanLabel = String(label || '').trim().slice(0, 40) || 'Похвала';
    const record = {
      id: cleanId,
      target: cleanTarget,
      label: cleanLabel,
      mimeType: mimeType || blob.type || 'audio/webm',
      durationMs: Math.max(200, Math.min(10000, Math.floor(Number(durationMs) || 2000))),
      blob,
      createdAt: Number(createdAt) || Date.now(),
      synced: Boolean(synced)
    };
    await this._putClipRecord(record);
    await this.reloadFromDb();
    return record;
  }

  async deleteClip(id, familyCode = '') {
    await this._deleteClipRecord(id);
    this.clipsCache = this.clipsCache.filter((c) => c.id !== id);
    if (this.lastPlayedId === id) this.lastPlayedId = null;
    if (familyCode) {
      const ok = await this.deleteRemoteClip(familyCode, id);
      if (!ok) {
        addPendingDeletedId(id);
      }
    }
  }

  async startRecording({ maxDurationMs = MAX_DURATION_MS, onTick, onAutoStop } = {}) {
    if (!this.isRecordingSupported()) {
      throw new Error('RECORDING_UNSUPPORTED');
    }
    this.cancelRecording();

    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.recordStream = stream;
    const mimeType = pickSupportedMimeType();
    this.recordMimeType = mimeType;
    const options = { audioBitsPerSecond: 32000 };
    if (mimeType) options.mimeType = mimeType;

    let recorder;
    try {
      recorder = new MediaRecorder(stream, options);
    } catch (_) {
      recorder = new MediaRecorder(stream);
    }

    this.recorder = recorder;
    this.recordChunks = [];
    this.recordStartedAt = Date.now();

    recorder.ondataavailable = (e) => {
      if (e && e.data && e.data.size > 0) {
        this.recordChunks.push(e.data);
      }
    };

    recorder.start(150);

    this.recordTimer = setInterval(() => {
      const elapsed = Date.now() - this.recordStartedAt;
      if (onTick) onTick(elapsed);
      if (elapsed >= maxDurationMs) {
        if (onAutoStop) onAutoStop();
      }
    }, 100);
  }

  _stopTracks() {
    if (this.recordTimer) {
      clearInterval(this.recordTimer);
      this.recordTimer = null;
    }
    if (this.recordStream) {
      try {
        this.recordStream.getTracks().forEach((t) => t.stop());
      } catch (_) {}
      this.recordStream = null;
    }
  }

  cancelRecording() {
    this._stopTracks();
    if (this.recorder) {
      const rec = this.recorder;
      this.recorder = null;
      try {
        if (rec.state !== 'inactive') rec.stop();
      } catch (_) {}
    }
    this.recordChunks = [];
  }

  stopRecording() {
    const rec = this.recorder;
    if (!rec) return Promise.resolve(null);
    this.recorder = null;
    const startedAt = this.recordStartedAt;
    const fallbackMime = this.recordMimeType || rec.mimeType || 'audio/webm';

    return new Promise((resolve) => {
      const finish = () => {
        this._stopTracks();
        const chunks = this.recordChunks;
        this.recordChunks = [];
        const durationMs = Math.max(300, Date.now() - startedAt);
        const mime = (chunks[0] && chunks[0].type) || fallbackMime || 'audio/webm';
        const blob = new Blob(chunks, { type: mime });
        resolve(blob.size > 0 ? { blob, mimeType: mime, durationMs } : null);
      };

      if (rec.state === 'inactive') {
        finish();
        return;
      }
      rec.addEventListener('stop', finish, { once: true });
      try {
        rec.stop();
      } catch (_) {
        finish();
      }
    });
  }

  async uploadClip(familyCode, clip) {
    if (!familyCode || !clip || !clip.blob || typeof fetch !== 'function') return false;
    try {
      const audioBase64 = await blobToBase64(clip.blob);
      const res = await fetch(`${resolveApiBase()}/api/voice-praise`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: familyCode,
          id: clip.id,
          target: clip.target,
          label: clip.label,
          mimeType: clip.mimeType || clip.blob.type || 'audio/webm',
          durationMs: clip.durationMs,
          createdAt: clip.createdAt,
          audioBase64
        })
      });
      if (!res.ok) return false;
      const data = await res.json();
      if (!data || !data.ok) return false;
      clip.synced = true;
      await this._putClipRecord(clip);
      return true;
    } catch (_) {
      return false;
    }
  }

  async deleteRemoteClip(familyCode, id) {
    if (!familyCode || !id || typeof fetch !== 'function') return false;
    try {
      const res = await fetch(
        `${resolveApiBase()}/api/voice-praise/${encodeURIComponent(id)}?code=${encodeURIComponent(familyCode)}`,
        { method: 'DELETE' }
      );
      if (!res.ok) return false;
      removePendingDeletedId(id);
      return true;
    } catch (_) {
      return false;
    }
  }

  async syncWithServer(familyCode) {
    if (!familyCode || typeof fetch !== 'function') return { ok: false };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false };
    if (this.syncInFlight) return this.syncInFlight;

    this.syncInFlight = (async () => {
      try {
        const pendingDeletes = readPendingDeletedIds();
        for (const delId of pendingDeletes) {
          await this.deleteRemoteClip(familyCode, delId);
        }

        const listRes = await fetch(
          `${resolveApiBase()}/api/voice-praise?code=${encodeURIComponent(familyCode)}`
        );
        if (!listRes.ok) return { ok: false };
        const listData = await listRes.json();
        if (!listData || !listData.ok || !Array.isArray(listData.clips)) return { ok: false };

        const remoteIds = new Set(listData.clips.map((c) => c.id));
        const localMap = new Map(this.clipsCache.map((c) => [c.id, c]));
        const stillPendingDeletes = new Set(readPendingDeletedIds());

        // Скачиваем недостающие клипы с сервера
        for (const meta of listData.clips) {
          if (localMap.has(meta.id) || stillPendingDeletes.has(meta.id)) continue;
          try {
            const itemRes = await fetch(
              `${resolveApiBase()}/api/voice-praise/${encodeURIComponent(meta.id)}?code=${encodeURIComponent(familyCode)}`
            );
            if (!itemRes.ok) continue;
            const itemData = await itemRes.json();
            const clip = itemData && itemData.ok ? itemData.clip : null;
            if (!clip || !clip.audioBase64) continue;
            const blob = base64ToBlob(clip.audioBase64, clip.mimeType);
            await this.addClip({
              id: clip.id,
              target: clip.target,
              label: clip.label,
              mimeType: clip.mimeType,
              durationMs: clip.durationMs,
              blob,
              createdAt: clip.createdAt,
              synced: true
            });
          } catch (_) {}
        }

        // Сверяем локальные клипы с сервером
        for (const localClip of this.clipsCache) {
          if (!remoteIds.has(localClip.id)) {
            if (localClip.synced) {
              await this._deleteClipRecord(localClip.id);
            } else {
              await this.uploadClip(familyCode, localClip);
            }
          }
        }

        await this.reloadFromDb();
        return { ok: true, count: this.clipsCache.length };
      } catch (_) {
        return { ok: false };
      } finally {
        this.syncInFlight = null;
      }
    })();

    return this.syncInFlight;
  }
}
