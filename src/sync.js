// Менеджер облачной синхронизации прогресса семьи (Планшет <-> Телефон <-> ПК)

import { loadLearningStats, saveLearningStats, mergeLearningStats } from './learning-store.js?v=45';
import {
  loadPetState,
  savePetState,
  mergePetState,
  loadLifePassport,
  saveLifePassport,
  mergeLifePassport,
  loadDailyQuestClaims,
  saveDailyQuestClaims,
  mergeDailyQuestClaims
} from './companion.js?v=45';

const FAMILY_CODE_KEY = 'reading_game_family_code';
const LAST_SYNC_KEY = 'reading_game_last_sync_at';
const LANGS = ['ru', 'pl', 'en'];
const PLAYERS = ['player1', 'player2'];
const REMOTE_API_ORIGIN = 'https://slovo-dom.duckdns.org';

export function resolveApiBase() {
  if (typeof location === 'undefined') return '';
  if (location.hostname.endsWith('.github.io')) {
    return REMOTE_API_ORIGIN;
  }
  return '';
}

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
    this.mutationVersion = 0;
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

  readPlayerProgress(playerId) {
    const pid = playerId === 'player2' ? 'player2' : 'player1';
    const bukvarMastered = {};
    const tracedLetters = {};
    const tracedVariants = {};

    for (const lang of LANGS) {
      const bm = safeParseJSON(localStorage.getItem(`reading_game_${pid}_bukvar_mastered_${lang}`), []);
      bukvarMastered[lang] = Array.isArray(bm) ? bm : [];

      const tl = safeParseJSON(localStorage.getItem(`reading_game_${pid}_traced_${lang}`), []);
      tracedLetters[lang] = Array.isArray(tl) ? tl : [];

      const tv = safeParseJSON(localStorage.getItem(`reading_game_${pid}_traced_variants_${lang}`), []);
      tracedVariants[lang] = Array.isArray(tv) ? tv : [];
    }

    const completedStories = safeParseJSON(localStorage.getItem(`ap_completed_stories_v1_${pid}`), []);
    const completedBlends = safeParseJSON(localStorage.getItem(`reading_game_${pid}_blends_v1`), []);
    const workbooksProgress = safeParseJSON(localStorage.getItem(`reading_game_${pid}_workbooks_v1`), {});
    const storySteps = safeParseJSON(localStorage.getItem(`ap_story_steps_v1_${pid}`), {});
    const blitzBest = parseInt(localStorage.getItem(`wt_blitz_best_${pid}`) || '0', 10) || 0;
    const tracerPrefs = safeParseJSON(localStorage.getItem(`reading_game_${pid}_tracer_prefs`), {
      letterCase: 'upper',
      letterStyle: 'print'
    });
    const learningStats = loadLearningStats(pid);
    const petState = loadPetState(pid);
    const lifePassport = loadLifePassport(pid);
    const dailyQuestClaims = loadDailyQuestClaims(pid);

    return {
      bukvarMastered,
      tracedLetters,
      tracedVariants,
      completedStories: Array.isArray(completedStories) ? completedStories : [],
      completedBlends: Array.isArray(completedBlends) ? completedBlends : [],
      workbooksProgress: (workbooksProgress && typeof workbooksProgress === 'object' && !Array.isArray(workbooksProgress)) ? workbooksProgress : {},
      storySteps: (storySteps && typeof storySteps === 'object' && !Array.isArray(storySteps)) ? storySteps : {},
      blitzBest,
      tracerPrefs,
      learningStats,
      petState,
      lifePassport,
      dailyQuestClaims
    };
  }

  writePlayerProgress(playerId, prog) {
    if (!prog || typeof prog !== 'object') return;
    const pid = playerId === 'player2' ? 'player2' : 'player1';

    for (const lang of LANGS) {
      if (prog.bukvarMastered && Array.isArray(prog.bukvarMastered[lang])) {
        localStorage.setItem(
          `reading_game_${pid}_bukvar_mastered_${lang}`,
          JSON.stringify(prog.bukvarMastered[lang])
        );
      }
      if (prog.tracedLetters && Array.isArray(prog.tracedLetters[lang])) {
        localStorage.setItem(
          `reading_game_${pid}_traced_${lang}`,
          JSON.stringify(prog.tracedLetters[lang])
        );
      }
      if (prog.tracedVariants && Array.isArray(prog.tracedVariants[lang])) {
        localStorage.setItem(
          `reading_game_${pid}_traced_variants_${lang}`,
          JSON.stringify(prog.tracedVariants[lang])
        );
      }
    }

    if (Array.isArray(prog.completedStories)) {
      localStorage.setItem(`ap_completed_stories_v1_${pid}`, JSON.stringify(prog.completedStories));
    }
    if (Array.isArray(prog.completedBlends)) {
      localStorage.setItem(`reading_game_${pid}_blends_v1`, JSON.stringify(prog.completedBlends));
    }
    if (prog.workbooksProgress && typeof prog.workbooksProgress === 'object' && !Array.isArray(prog.workbooksProgress)) {
      localStorage.setItem(`reading_game_${pid}_workbooks_v1`, JSON.stringify(prog.workbooksProgress));
    }
    if (prog.storySteps && typeof prog.storySteps === 'object' && !Array.isArray(prog.storySteps)) {
      localStorage.setItem(`ap_story_steps_v1_${pid}`, JSON.stringify(prog.storySteps));
    }
    if (Number.isFinite(Number(prog.blitzBest))) {
      localStorage.setItem(`wt_blitz_best_${pid}`, String(Number(prog.blitzBest)));
    }
    if (prog.tracerPrefs && typeof prog.tracerPrefs === 'object') {
      localStorage.setItem(`reading_game_${pid}_tracer_prefs`, JSON.stringify(prog.tracerPrefs));
    }
    if (prog.learningStats && typeof prog.learningStats === 'object') {
      const mergedStats = mergeLearningStats(loadLearningStats(pid), prog.learningStats);
      saveLearningStats(mergedStats, pid, { notify: false });
    }
    if (prog.petState && typeof prog.petState === 'object') {
      const mergedPet = mergePetState(loadPetState(pid), prog.petState);
      savePetState(mergedPet, pid, { notify: false });
    }
    if (Array.isArray(prog.lifePassport)) {
      const mergedPassport = mergeLifePassport(loadLifePassport(pid), prog.lifePassport);
      saveLifePassport(mergedPassport, pid, { notify: false });
    }
    if (Array.isArray(prog.dailyQuestClaims)) {
      const mergedClaims = mergeDailyQuestClaims(loadDailyQuestClaims(pid), prog.dailyQuestClaims);
      saveDailyQuestClaims(mergedClaims, pid, { notify: false });
    }
  }

  collectLocalState() {
    return {
      profiles: this.app.profiles,
      playerProgress: {
        player1: this.readPlayerProgress('player1'),
        player2: this.readPlayerProgress('player2')
      }
    };
  }

  applyRemoteState(state, { interactive = false } = {}) {
    if (!state || typeof state !== 'object') return;

    if (state.playerProgress && typeof state.playerProgress === 'object') {
      for (const pid of PLAYERS) {
        if (state.playerProgress[pid]) {
          this.writePlayerProgress(pid, state.playerProgress[pid]);
        }
      }
    } else {
      // Совместимость со старым форматом без разделения прогресса по игрокам
      this.writePlayerProgress('player1', state);
    }

    if (this.app && typeof this.app.onRemoteStateApplied === 'function') {
      this.app.onRemoteStateApplied(state, { interactive });
    }
  }

  apiUrl(endpoint) {
    return `${resolveApiBase()}${endpoint}`;
  }

  async createFamily() {
    this.setStatus('syncing');
    try {
      const res = await fetch(this.apiUrl('/api/family/create'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: this.collectLocalState() })
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        this.setStatus('error', 'NO_BACKEND');
        return { ok: false, reason: 'NO_BACKEND' };
      }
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
      this.applyRemoteState(data.state, { interactive: true });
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
      const res = await fetch(this.apiUrl('/api/sync'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: clean,
          state: this.collectLocalState(),
          createIfMissing: false
        })
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        this.setStatus('error', 'NO_BACKEND');
        return { ok: false, reason: 'NO_BACKEND' };
      }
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
      this.applyRemoteState(data.state, { interactive: true });
      this.setStatus('synced');
      return { ok: true, code: data.code || clean };
    } catch (_) {
      this.setStatus('offline', 'NETWORK');
      return { ok: false, reason: 'NETWORK' };
    }
  }

  async syncNow({ keepalive = false, interactive = false } = {}) {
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
    const startedVersion = this.mutationVersion;
    const run = (async () => {
      try {
        const res = await fetch(this.apiUrl('/api/sync'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          keepalive,
          body: JSON.stringify({
            code,
            state: this.collectLocalState(),
            createIfMissing: true
          })
        });
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          this.setStatus('error', 'NO_BACKEND');
          return { ok: false, reason: 'NO_BACKEND' };
        }
        const data = await res.json();
        if (!res.ok || !data.ok) {
          this.setStatus('error', data.error || 'ERROR');
          return { ok: false, reason: data.error || 'ERROR' };
        }
        try {
          localStorage.setItem(LAST_SYNC_KEY, String(data.updatedAt || Date.now()));
        } catch (_) {}
        if (this.mutationVersion === startedVersion) {
          this.dirty = false;
        }
        this.applyRemoteState(data.state, { interactive });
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
    this.mutationVersion++;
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
