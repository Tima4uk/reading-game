// Менеджер облачной синхронизации прогресса семьи (Планшет <-> Телефон <-> ПК)

const FAMILY_CODE_KEY = 'reading_game_family_code';
const LAST_SYNC_KEY = 'reading_game_last_sync_at';
const LANGS = ['ru', 'pl', 'en'];

function safeParseJSON(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

export class FamilySyncManager {
  constructor(app) {
    this.app = app;
    this.status = this.getCode() ? 'idle' : 'disconnected';
    this.lastError = '';
    this.dirty = false;
    this.debounceTimer = null;
    this.inFlightPromise = null;
    this.onStatusChange = () => {};

    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        if (this.getCode()) {
          this.syncNow();
        }
      });
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!this.getCode()) return;
        if (document.visibilityState === 'hidden' && this.dirty) {
          this.syncNow({ keepalive: true });
        } else if (document.visibilityState === 'visible') {
          this.syncNow();
        }
      });
    }
  }

  getCode() {
    try {
      return localStorage.getItem(FAMILY_CODE_KEY) || '';
    } catch (_) {
      return '';
    }
  }

  setCode(code) {
    const clean = String(code || '').trim().toUpperCase().replace(/\s+/g, '-');
    try {
      if (clean) {
        localStorage.setItem(FAMILY_CODE_KEY, clean);
      } else {
        localStorage.removeItem(FAMILY_CODE_KEY);
      }
    } catch (_) {}
    this.notifyStatus();
    return clean;
  }

  clearCode() {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    this.dirty = false;
    try {
      localStorage.removeItem(FAMILY_CODE_KEY);
      localStorage.removeItem(LAST_SYNC_KEY);
    } catch (_) {}
    this.status = 'disconnected';
    this.lastError = '';
    this.notifyStatus();
  }

  getLastSyncAt() {
    try {
      const val = Number(localStorage.getItem(LAST_SYNC_KEY) || '0');
      return Number.isFinite(val) ? val : 0;
    } catch (_) {
      return 0;
    }
  }

  setStatus(status, lastError = '') {
    this.status = status;
    this.lastError = lastError;
    this.notifyStatus();
  }

  notifyStatus() {
    try {
      this.onStatusChange(this.status, this.lastError);
    } catch (_) {}
  }

  collectLocalState() {
    const bukvarMastered = {};
    const tracedLetters = {};
    const tracedVariants = {};

    for (const lang of LANGS) {
      const bm = safeParseJSON(localStorage.getItem(`reading_game_bukvar_mastered_${lang}`), []);
      bukvarMastered[lang] = Array.isArray(bm) ? bm : [];

      const tl = safeParseJSON(localStorage.getItem(`reading_game_traced_${lang}`), []);
      tracedLetters[lang] = Array.isArray(tl) ? tl : [];

      const tv = safeParseJSON(localStorage.getItem(`reading_game_traced_variants_${lang}`), []);
      tracedVariants[lang] = Array.isArray(tv) ? tv : [];
    }

    const completedStories = safeParseJSON(localStorage.getItem('ap_completed_stories_v1'), []);
    const blitzBest = parseInt(localStorage.getItem('wt_blitz_best') || '0', 10) || 0;
    const tracerPrefs = safeParseJSON(localStorage.getItem('reading_game_tracer_prefs'), {
      letterCase: 'upper',
      letterStyle: 'print'
    });

    return {
      profiles: this.app.profiles,
      activePlayerId: this.app.activePlayerId,
      bukvarMastered,
      tracedLetters,
      tracedVariants,
      completedStories: Array.isArray(completedStories) ? completedStories : [],
      blitzBest,
      tracerPrefs
    };
  }

  applyRemoteState(state) {
    if (!state || typeof state !== 'object') return;

    for (const lang of LANGS) {
      if (state.bukvarMastered && Array.isArray(state.bukvarMastered[lang])) {
        localStorage.setItem(
          `reading_game_bukvar_mastered_${lang}`,
          JSON.stringify(state.bukvarMastered[lang])
        );
      }
      if (state.tracedLetters && Array.isArray(state.tracedLetters[lang])) {
        localStorage.setItem(
          `reading_game_traced_${lang}`,
          JSON.stringify(state.tracedLetters[lang])
        );
      }
      if (state.tracedVariants && Array.isArray(state.tracedVariants[lang])) {
        localStorage.setItem(
          `reading_game_traced_variants_${lang}`,
          JSON.stringify(state.tracedVariants[lang])
        );
      }
    }

    if (Array.isArray(state.completedStories)) {
      localStorage.setItem('ap_completed_stories_v1', JSON.stringify(state.completedStories));
    }
    if (Number.isFinite(Number(state.blitzBest))) {
      localStorage.setItem('wt_blitz_best', String(Number(state.blitzBest)));
    }
    if (state.tracerPrefs && typeof state.tracerPrefs === 'object') {
      localStorage.setItem('reading_game_tracer_prefs', JSON.stringify(state.tracerPrefs));
    }

    if (this.app && typeof this.app.onRemoteStateApplied === 'function') {
      this.app.onRemoteStateApplied(state);
    }
  }

  async createFamily() {
    this.setStatus('syncing');
    try {
      const res = await fetch('/api/family/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: this.collectLocalState() })
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.code) {
        this.setStatus('error', data.error || 'SERVER_ERROR');
        return { ok: false, reason: 'SERVER_ERROR' };
      }

      this.setCode(data.code);
      try {
        localStorage.setItem(LAST_SYNC_KEY, String(data.updatedAt || Date.now()));
      } catch (_) {}
      this.dirty = false;
      this.applyRemoteState(data.state);
      this.setStatus('synced');
      return { ok: true, code: data.code };
    } catch (_) {
      this.setStatus('offline', 'NETWORK');
      return { ok: false, reason: 'NETWORK' };
    }
  }

  async connectFamily(inputCode) {
    const clean = String(inputCode || '').trim().toUpperCase().replace(/\s+/g, '-');
    if (!/^[A-Z0-9-]{4,16}$/.test(clean)) {
      this.setStatus('error', 'INVALID_CODE');
      return { ok: false, reason: 'INVALID_CODE' };
    }

    this.setStatus('syncing');
    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: clean,
          state: this.collectLocalState(),
          createIfMissing: false
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        const reason = res.status === 404 ? 'NOT_FOUND' : (data.error || 'ERROR');
        this.setStatus('error', reason);
        return { ok: false, reason };
      }

      this.setCode(data.code || clean);
      try {
        localStorage.setItem(LAST_SYNC_KEY, String(data.updatedAt || Date.now()));
      } catch (_) {}
      this.dirty = false;
      this.applyRemoteState(data.state);
      this.setStatus('synced');
      return { ok: true, code: data.code || clean };
    } catch (_) {
      this.setStatus('offline', 'NETWORK');
      return { ok: false, reason: 'NETWORK' };
    }
  }

  async syncNow({ keepalive = false } = {}) {
    const code = this.getCode();
    if (!code) {
      this.setStatus('disconnected');
      return { ok: false, reason: 'NO_CODE' };
    }

    if (this.inFlightPromise && !keepalive) {
      return this.inFlightPromise;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.setStatus('offline');
      return { ok: false, reason: 'OFFLINE' };
    }

    this.setStatus('syncing');
    const run = (async () => {
      try {
        const res = await fetch('/api/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          keepalive,
          body: JSON.stringify({
            code,
            state: this.collectLocalState(),
            createIfMissing: true
          })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          this.setStatus('error', data.error || 'ERROR');
          return { ok: false, reason: data.error || 'ERROR' };
        }
        try {
          localStorage.setItem(LAST_SYNC_KEY, String(data.updatedAt || Date.now()));
        } catch (_) {}
        this.dirty = false;
        this.applyRemoteState(data.state);
        this.setStatus('synced');
        return { ok: true };
      } catch (_) {
        this.setStatus('offline', 'NETWORK');
        return { ok: false, reason: 'NETWORK' };
      } finally {
        this.inFlightPromise = null;
      }
    })();

    if (!keepalive) {
      this.inFlightPromise = run;
    }
    return run;
  }

  scheduleSync(delayMs = 2000) {
    this.dirty = true;
    if (!this.getCode()) return;
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      this.syncNow();
    }, delayMs);
  }
}
