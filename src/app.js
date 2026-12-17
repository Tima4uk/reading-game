// Главный модуль приложения: Управление режимами, языками, звездами и конфетти
import { AlphabetGame } from './alphabet.js?v=49';
import { ReadingHubGame } from './reading-hub.js?v=49';
import { BooksHubGame } from './books-hub.js?v=49';
import { WordsHubGame } from './words-hub.js?v=49';
import { WordTranslateGame } from './word-translate.js?v=49';
import { sound } from './audio.js?v=49';
import { PRAISE_PHRASES } from './data.js?v=49';
import { StickersAlbum } from './stickers.js?v=49';
import { FamilySyncManager } from './sync.js?v=49';
import { VoicePraiseManager } from './voice-praise.js?v=49';
import { loadLearningStats, recordStarsActivity, syncCustomWordsWithServer } from './learning-store.js?v=49';
import {
  CompanionModal,
  DailyMissionModal,
  loadPetState,
  getPetStage,
  renderPetSVG,
  PET_SPECIES,
  addPetXp,
  computeDailyQuestState,
  loadDailyQuestClaims,
  getTodayContinueRecommendation
} from './companion.js?v=49';

const ALLOWED_SPEECH_RATES = [0.85, 1, 1.1];

class App {
  constructor() {
    this.praiseTimer = null;
    this.winCountForPraise = 0;
    this.selectedVpTarget = 'all';
    this._confettiParticles = [];
    this._confettiRafId = null;
    this._lastPetBadgeKey = '';
    this._lastDailyHubKey = '';
    this._localProgressUiRaf = null;

    this.initProfiles();
    const activeProfile = this.profiles[this.activePlayerId];
    this.currentLang = activeProfile.lang || 'ru'; // 'ru' | 'pl' | 'en'
    this.currentMode = activeProfile.lastMode || 'words'; // 'letters' | 'reading' | 'words' | 'translate'
    sound.setSpeechRateMultiplier(activeProfile.speechRate);
    this.syncDifficultyStorage(activeProfile.difficulty, { forceBuilder: true });

    this.initDOM();
    this.applyTheme(activeProfile.theme);
    this.syncManager = new FamilySyncManager(this);
    this.syncManager.onStatusChange = () => this.updateSyncUI();
    this.voicePraiseManager = new VoicePraiseManager();
    this.parentDashboard = null;
    this.initGames();
    this.wordTranslate.difficulty = activeProfile.difficulty;
    this.attachGlobalEvents();

    this.btnLangRu.classList.toggle('active', this.currentLang === 'ru');
    this.btnLangPl.classList.toggle('active', this.currentLang === 'pl');
    if (this.btnLangEn) {
      this.btnLangEn.classList.toggle('active', this.currentLang === 'en');
    }

    this.updateLanguageUI();
    this.renderDailyHubBar();
    this.updateProfilesUI();
    this.updateAlbumBadge();
    this.updatePetBadge();
    this.renderDailyHubBar();
    this.updatePetBadge();
    this.updateSyncUI();
    this.switchMode(this.currentMode, { silent: true });
    this.renderDailyHubBar();
    const isDirectParentRoute = typeof location !== 'undefined' &&
      (location.pathname === '/parent' || location.pathname === '/parent/' || location.hash === '#parent');
    if (isDirectParentRoute) {
      this.openParentDashboard();
    } else {
      this.maybeShowWhoPlaysModal();
    }
    this.registerServiceWorker();

    this.voicePraiseManager.init().then(() => {
      this.renderVoicePraisesUI();
      const code = this.syncManager.getCode();
      if (code) {
        this.voicePraiseManager.syncWithServer(code).then(() => this.renderVoicePraisesUI());
      }
    });

    if (this.syncManager.getCode()) {
      const code = this.syncManager.getCode();
      syncCustomWordsWithServer(code);
      setTimeout(() => this.syncManager.syncNow(), 400);
    }
  }

  syncDifficultyStorage(diff, { forceBuilder = false } = {}) {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem('ws_difficulty', diff);
    if (forceBuilder || localStorage.getItem('wb_difficulty') !== 'syllables') {
      localStorage.setItem('wb_difficulty', diff);
    }
  }

  getDeviceId() {
    if (this._deviceId) return this._deviceId;
    let id = '';
    try {
      if (typeof localStorage !== 'undefined') {
        id = String(localStorage.getItem('reading_game_device_id') || '').trim();
        if (!/^[a-zA-Z0-9_-]{4,32}$/.test(id)) {
          id = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
          localStorage.setItem('reading_game_device_id', id);
        }
      }
    } catch (_) {}
    if (!id) id = `dev_${Math.random().toString(36).slice(2, 10)}`;
    this._deviceId = id;
    return id;
  }

  sanitizeStarsLedger(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if ((!raw.earned || typeof raw.earned !== 'object') && (!raw.spent || typeof raw.spent !== 'object')) {
      return null;
    }
    const cleanMap = (obj) => {
      const out = {};
      if (!obj || typeof obj !== 'object') return out;
      for (const [k, v] of Object.entries(obj)) {
        if (!/^[a-zA-Z0-9_-]{1,32}$/.test(k)) continue;
        const num = Math.floor(Number(v) || 0);
        if (Number.isFinite(num) && num > 0) {
          out[k] = num;
        }
      }
      return out;
    };
    return {
      earned: cleanMap(raw.earned),
      spent: cleanMap(raw.spent)
    };
  }

  computeStarsFromLedger(ledger) {
    if (!ledger || typeof ledger !== 'object') return 0;
    let earned = 0;
    let spent = 0;
    for (const v of Object.values(ledger.earned || {})) earned += Math.max(0, Math.floor(Number(v) || 0));
    for (const v of Object.values(ledger.spent || {})) spent += Math.max(0, Math.floor(Number(v) || 0));
    return Math.max(0, earned - spent);
  }

  ensureStarsLedger(profile) {
    if (!profile || typeof profile !== 'object') return { earned: {}, spent: {} };
    const existing = this.sanitizeStarsLedger(profile.starsLedger);
    if (existing) {
      profile.starsLedger = existing;
      return existing;
    }
    const initialStars = Math.max(0, Math.floor(Number(profile.stars) || 0));
    profile.starsLedger = {
      earned: initialStars > 0 ? { legacy: initialStars } : {},
      spent: {}
    };
    return profile.starsLedger;
  }

  mergeStarsLedger(a, b) {
    const ledgerA = this.sanitizeStarsLedger(a && a.starsLedger);
    const ledgerB = this.sanitizeStarsLedger(b && b.starsLedger);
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
    const currentStars = this.computeStarsFromLedger(merged);
    if (noStars > currentStars && ((noLedger.updatedAt || 0) > (withLedger.updatedAt || 0) || currentStars === 0)) {
      merged.earned.legacy = (merged.earned.legacy || 0) + (noStars - currentStars);
    }
    return merged;
  }

  normalizeProfile(raw, fallback) {
    const base = raw && typeof raw === 'object' ? { ...fallback, ...raw } : { ...fallback };
    if (!Array.isArray(base.stickers)) base.stickers = [];
    if (!['ru', 'pl', 'en'].includes(base.lang)) base.lang = fallback.lang;
    if (base.difficulty !== 'hard' && base.difficulty !== 'easy') base.difficulty = fallback.difficulty;
    if (!['letters', 'reading', 'books', 'words', 'translate'].includes(base.lastMode)) base.lastMode = fallback.lastMode;
    if (!['day', 'forest', 'cozy', 'space'].includes(base.theme)) base.theme = fallback.theme || 'day';
    const srNum = Number(base.speechRate);
    base.speechRate = ALLOWED_SPEECH_RATES.includes(srNum) ? srNum : (fallback.speechRate || 1);
    base.bukvarFilter = Boolean(base.bukvarFilter);
    const sanitizedLedger = this.sanitizeStarsLedger(raw && raw.starsLedger);
    base.starsLedger = sanitizedLedger;
    base.stars = sanitizedLedger
      ? this.computeStarsFromLedger(sanitizedLedger)
      : Math.max(0, Math.floor(Number(base.stars) || 0));
    const isDefaultAvatar = fallback.id === 'player2'
      ? (base.avatar === '👧' || base.avatar === '🦁')
      : (base.avatar === '👦');
    const hasCustomProgress = base.stars > 0
      || base.stickers.length > 0
      || (base.name !== 'Игрок 1' && base.name !== 'Игрок 2')
      || !isDefaultAvatar
      || base.lang !== 'ru'
      || base.difficulty !== 'easy'
      || base.theme !== 'day'
      || base.speechRate !== 1
      || base.bukvarFilter;
    const rawUpdated = Number(raw && raw.updatedAt);
    if (Number.isFinite(rawUpdated) && rawUpdated > 0) {
      base.updatedAt = Math.floor(rawUpdated);
    } else if (hasCustomProgress) {
      base.updatedAt = 1;
    } else {
      base.updatedAt = 0;
    }
    return base;
  }

  migrateLegacyProgressToPlayer1() {
    if (typeof localStorage === 'undefined') return;
    if (localStorage.getItem('reading_game_per_player_migrated_v1')) return;

    const pairs = [
      ['reading_game_bukvar_mastered_ru', 'reading_game_player1_bukvar_mastered_ru'],
      ['reading_game_bukvar_mastered_pl', 'reading_game_player1_bukvar_mastered_pl'],
      ['reading_game_bukvar_mastered_en', 'reading_game_player1_bukvar_mastered_en'],
      ['reading_game_traced_ru', 'reading_game_player1_traced_ru'],
      ['reading_game_traced_pl', 'reading_game_player1_traced_pl'],
      ['reading_game_traced_en', 'reading_game_player1_traced_en'],
      ['reading_game_traced_variants_ru', 'reading_game_player1_traced_variants_ru'],
      ['reading_game_traced_variants_pl', 'reading_game_player1_traced_variants_pl'],
      ['reading_game_traced_variants_en', 'reading_game_player1_traced_variants_en'],
      ['ap_completed_stories_v1', 'ap_completed_stories_v1_player1'],
      ['wt_blitz_best', 'wt_blitz_best_player1'],
      ['reading_game_tracer_prefs', 'reading_game_player1_tracer_prefs']
    ];

    for (const [oldKey, newKey] of pairs) {
      const oldVal = localStorage.getItem(oldKey);
      if (oldVal !== null && localStorage.getItem(newKey) === null) {
        localStorage.setItem(newKey, oldVal);
      }
    }
    localStorage.setItem('reading_game_per_player_migrated_v1', '1');
  }

  initProfiles() {
    this.migrateLegacyProgressToPlayer1();
    const legacyStars = parseInt(localStorage.getItem('reading_game_stars') || '0', 10) || 0;
    const defaultProfiles = {
      player1: { id: 'player1', name: 'Игрок 1', avatar: '👦', stars: legacyStars, stickers: [], lang: 'ru', difficulty: 'easy', lastMode: 'words', theme: 'day', speechRate: 1, bukvarFilter: false, updatedAt: 0 },
      player2: { id: 'player2', name: 'Игрок 2', avatar: '🦁', stars: 0, stickers: [], lang: 'ru', difficulty: 'easy', lastMode: 'words', theme: 'day', speechRate: 1, bukvarFilter: false, updatedAt: 0 }
    };

    let p1 = null;
    let p2 = null;
    try {
      p1 = JSON.parse(localStorage.getItem('reading_game_profile_player1'));
    } catch (_) {}
    try {
      p2 = JSON.parse(localStorage.getItem('reading_game_profile_player2'));
    } catch (_) {}

    this.profiles = {
      player1: this.normalizeProfile(p1, defaultProfiles.player1),
      player2: this.normalizeProfile(p2, defaultProfiles.player2)
    };
    this.ensureStarsLedger(this.profiles.player1);
    this.ensureStarsLedger(this.profiles.player2);

    this.activePlayerId = localStorage.getItem('reading_game_active_player') || 'player1';
    if (!this.profiles[this.activePlayerId]) {
      this.activePlayerId = 'player1';
    }

    this.stars = this.profiles[this.activePlayerId].stars || 0;
    this.saveProfile(this.activePlayerId, { touchTimestamp: false });
  }

  saveProfile(playerId, { touchTimestamp = true } = {}) {
    if (!this.profiles[playerId]) return;
    if (touchTimestamp) {
      this.profiles[playerId].updatedAt = Date.now();
    }
    localStorage.setItem(`reading_game_profile_${playerId}`, JSON.stringify(this.profiles[playerId]));
    localStorage.setItem('reading_game_active_player', this.activePlayerId);
    if (this.activePlayerId === playerId) {
      localStorage.setItem('reading_game_stars', this.profiles[playerId].stars.toString());
    }
    if (touchTimestamp && this.syncManager) {
      this.syncManager.scheduleSync();
    }
  }

  switchPlayer(playerId) {
    if (!this.profiles[playerId] || this.activePlayerId === playerId) return;
    this.stopAllGames();
    this.activePlayerId = playerId;
    const p = this.profiles[playerId];
    this.stars = p.stars || 0;
    const targetLang = ['ru', 'pl', 'en'].includes(p.lang) ? p.lang : 'ru';
    const targetDiff = p.difficulty === 'hard' ? 'hard' : 'easy';
    const targetMode = ['letters', 'reading', 'books', 'words', 'translate'].includes(p.lastMode) ? p.lastMode : 'words';

    this.currentLang = targetLang;
    this.currentMode = targetMode;
    this.saveProfile(this.activePlayerId, { touchTimestamp: false });

    sound.playLetterClick();
    this.syncDifficultyStorage(targetDiff, { forceBuilder: true });

    if (this.wordsHub) {
      this.wordsHub.lang = targetLang;
      this.wordsHub.setDifficulty(targetDiff, { forceBuilder: true, rerender: false });
    }
    if (this.alphabetGame) {
      this.alphabetGame.lang = targetLang;
      if (typeof this.alphabetGame.loadMasteredLetters === 'function') {
        this.alphabetGame.masteredLetters = this.alphabetGame.loadMasteredLetters(targetLang);
      }
      if (this.alphabetGame.practiceGame && typeof this.alphabetGame.practiceGame.loadCompletedBlends === 'function') {
        this.alphabetGame.practiceGame.completedBlends = this.alphabetGame.practiceGame.loadCompletedBlends();
      }
    }
    if (this.readingHub) {
      this.readingHub.lang = targetLang;
      if (this.readingHub.practiceGame && typeof this.readingHub.practiceGame.loadCompletedBlends === 'function') {
        this.readingHub.practiceGame.completedBlends = this.readingHub.practiceGame.loadCompletedBlends();
      }
    }
    if (this.booksHub) {
      this.booksHub.lang = targetLang;
      if (this.booksHub.workbooksGame && typeof this.booksHub.workbooksGame.loadProgress === 'function') {
        this.booksHub.workbooksGame.loadProgress();
      }
      if (this.booksHub.afterPrimerGame && typeof this.booksHub.afterPrimerGame.reloadFromStorage === 'function') {
        this.booksHub.afterPrimerGame.reloadFromStorage();
      } else if (this.booksHub.afterPrimerGame && typeof this.booksHub.afterPrimerGame.loadCompleted === 'function') {
        this.booksHub.afterPrimerGame.completedStories = this.booksHub.afterPrimerGame.loadCompleted();
      }
    }
    if (this.wordTranslate) {
      this.wordTranslate.lang = targetLang;
      this.wordTranslate.difficulty = targetDiff;
      this.wordTranslate.blitzStreak = 0;
      if (typeof this.wordTranslate.loadBlitzBest === 'function') {
        this.wordTranslate.blitzBest = this.wordTranslate.loadBlitzBest();
      }
    }

    this.btnLangRu.classList.toggle('active', targetLang === 'ru');
    this.btnLangPl.classList.toggle('active', targetLang === 'pl');
    if (this.btnLangEn) {
      this.btnLangEn.classList.toggle('active', targetLang === 'en');
    }

    this.updateLanguageUI();
    this.renderDailyHubBar();
    this.updateProfilesUI();
    this.updateStarsDisplay();
    this.updateAlbumBadge();
    this.updatePetBadge();
    this.applyTheme(p.theme);
    sound.setSpeechRateMultiplier(p.speechRate);
    this.switchMode(targetMode, { silent: true });
    this.renderDailyHubBar();
  }

  applyTheme(themeId) {
    const allowed = ['day', 'forest', 'cozy', 'space'];
    const safeTheme = allowed.includes(themeId) ? themeId : 'day';
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = safeTheme;
      const themeColors = {
        day: '#3B82F6',
        forest: '#10B981',
        cozy: '#D97706',
        space: '#1E2235'
      };
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) {
        metaTheme.setAttribute('content', themeColors[safeTheme] || '#3B82F6');
      }
      document.querySelectorAll('.theme-pick-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.themeId === safeTheme);
      });
    }
  }

  setProfileTheme(themeId) {
    if (!['day', 'forest', 'cozy', 'space'].includes(themeId)) return;
    if (this.profiles && this.profiles[this.activePlayerId]) {
      this.profiles[this.activePlayerId].theme = themeId;
      this.saveProfile(this.activePlayerId);
    }
    this.applyTheme(themeId);
    sound.playLetterClick();
  }

  setProfileDifficulty(diff) {
    if (diff !== 'easy' && diff !== 'hard') return;
    const profile = this.profiles[this.activePlayerId];
    if (!profile) return;
    profile.difficulty = diff;
    this.saveProfile(this.activePlayerId);
    sound.playLetterClick();

    if (this.wordsHub) {
      this.wordsHub.setDifficulty(diff, { forceBuilder: true, rerender: this.currentMode === 'words' });
    } else {
      this.syncDifficultyStorage(diff, { forceBuilder: true });
    }
    if (this.wordTranslate) {
      this.wordTranslate.difficulty = diff;
      if (this.currentMode === 'translate') {
        this.wordTranslate.start();
      }
    }
    this.updateProfilesUI();
    this.renderDailyHubBar();
  }

  setProfileSpeechRate(rate) {
    const num = Number(rate);
    if (!ALLOWED_SPEECH_RATES.includes(num)) return;
    const profile = this.profiles && this.profiles[this.activePlayerId];
    if (profile) {
      profile.speechRate = num;
      this.saveProfile(this.activePlayerId);
    }
    sound.setSpeechRateMultiplier(num);
    sound.playLetterClick();
    this.updateProfilesUI();
  }

  setProfileBukvarFilter(enabled) {
    const val = Boolean(enabled);
    const profile = this.profiles && this.profiles[this.activePlayerId];
    if (profile) {
      profile.bukvarFilter = val;
      this.saveProfile(this.activePlayerId);
    }
    sound.playLetterClick();
    this.updateProfilesUI();
    if (this.currentMode === 'words' && this.wordsHub) {
      this.wordsHub.restartCurrentGame();
    } else if (this.currentMode === 'letters' && this.alphabetGame) {
      this.alphabetGame.start();
    } else if (this.currentMode === 'reading' && this.readingHub) {
      this.readingHub.start();
    }
  }

  updateAlbumBadge() {
    const countEl = document.getElementById('header-album-text');
    const albumBtn = document.getElementById('btn-album');
    if (countEl && this.stickersAlbum) {
      countEl.textContent = `${this.stickersAlbum.getUnlockedCount()}/${this.stickersAlbum.getTotalCount()}`;
    }
    if (albumBtn && this.stickersAlbum) {
      albumBtn.classList.toggle('can-buy', this.stars >= this.stickersAlbum.getNextStickerPrice());
    }
  }

  updateProfilesUI() {
    const current = this.profiles[this.activePlayerId];
    const headerAvatar = document.getElementById('header-profile-avatar');
    const headerName = document.getElementById('header-profile-name');
    if (headerAvatar) headerAvatar.textContent = current.avatar;
    if (headerName) headerName.textContent = current.name;

    // Карточки внутри модалки
    ['player1', 'player2'].forEach(id => {
      const p = this.profiles[id];
      const card = document.getElementById(`card-${id}`);
      const av = document.getElementById(`avatar-${id}`);
      const nm = document.getElementById(`name-${id}`);
      const st = document.getElementById(`stars-${id}`);
      const stk = document.getElementById(`stickers-${id}`);
      const meta = document.getElementById(`meta-${id}`);
      const btn = document.getElementById(`select-${id}`);

      if (av) av.textContent = p.avatar;
      if (nm) nm.textContent = p.name;
      if (st) st.textContent = p.stars;
      if (stk) {
        const count = Array.isArray(p.stickers) ? p.stickers.length : 0;
        const total = this.stickersAlbum ? this.stickersAlbum.getTotalCount() : 24;
        stk.textContent = `${count}/${total}`;
      }
      if (meta) {
        const flag = p.lang === 'pl' ? '🇵🇱' : (p.lang === 'en' ? '🇬🇧' : '🇷🇺');
        const diffIcon = p.difficulty === 'hard' ? '🚀' : '🐣';
        meta.textContent = `${flag} ${diffIcon}${p.bukvarFilter ? ' 📕' : ''}`;
      }

      const isActive = (this.activePlayerId === id);
      if (card) card.classList.toggle('active', isActive);
      if (btn) {
        btn.textContent = isActive 
          ? (this.currentLang === 'ru' ? 'Активен ✓' : (this.currentLang === 'pl' ? 'Aktywny ✓' : 'Active ✓'))
          : (this.currentLang === 'ru' ? 'Выбрать' : (this.currentLang === 'pl' ? 'Wybierz' : 'Select'));
      }

      // Карточки экрана входа «Кто сейчас играет?»
      const whoCard = document.getElementById(`who-pick-${id}`);
      const whoAv = document.getElementById(`who-avatar-${id}`);
      const whoNm = document.getElementById(`who-name-${id}`);
      const whoSt = document.getElementById(`who-stars-${id}`);
      const whoStk = document.getElementById(`who-stickers-${id}`);
      const whoMeta = document.getElementById(`who-meta-${id}`);
      const stickerCount = Array.isArray(p.stickers) ? p.stickers.length : 0;
      const stickerTotal = this.stickersAlbum ? this.stickersAlbum.getTotalCount() : 24;
      const flag = p.lang === 'pl' ? '🇵🇱' : (p.lang === 'en' ? '🇬🇧' : '🇷🇺');
      const diffIcon = p.difficulty === 'hard' ? '🚀' : '🐣';

      if (whoCard) whoCard.classList.toggle('is-current', isActive);
      if (whoAv) whoAv.textContent = p.avatar;
      if (whoNm) whoNm.textContent = p.name;
      if (whoSt) whoSt.textContent = p.stars;
      if (whoStk) whoStk.textContent = `${stickerCount}/${stickerTotal}`;
      if (whoMeta) whoMeta.textContent = `${flag} ${diffIcon}${p.bukvarFilter ? ' 📕' : ''}`;
    });

    // Поле ввода имени активного игрока
    const nameInput = document.getElementById('profile-name-input');
    if (nameInput && document.activeElement !== nameInput) {
      nameInput.value = current.name;
    }

    // Подсветка уровня сложности, скорости озвучки и фильтра Букваря активного игрока
    const btnDiffEasy = document.getElementById('btn-profile-diff-easy');
    const btnDiffHard = document.getElementById('btn-profile-diff-hard');
    if (btnDiffEasy) btnDiffEasy.classList.toggle('active', current.difficulty !== 'hard');
    if (btnDiffHard) btnDiffHard.classList.toggle('active', current.difficulty === 'hard');

    const currentRate = ALLOWED_SPEECH_RATES.includes(Number(current.speechRate)) ? Number(current.speechRate) : 1;
    document.querySelectorAll('.profile-speed-btn').forEach(btn => {
      btn.classList.toggle('active', Number(btn.dataset.speechRate) === currentRate);
    });

    const btnBukvarAll = document.getElementById('btn-profile-bukvar-all');
    const btnBukvarStage = document.getElementById('btn-profile-bukvar-stage');
    if (btnBukvarAll) btnBukvarAll.classList.toggle('active', !current.bukvarFilter);
    if (btnBukvarStage) btnBukvarStage.classList.toggle('active', Boolean(current.bukvarFilter));

    const vpP1 = document.getElementById('vp-target-p1');
    const vpP2 = document.getElementById('vp-target-p2');
    if (vpP1 && this.profiles.player1) {
      vpP1.textContent = `${this.profiles.player1.avatar} ${this.profiles.player1.name}`;
    }
    if (vpP2 && this.profiles.player2) {
      vpP2.textContent = `${this.profiles.player2.avatar} ${this.profiles.player2.name}`;
    }

    // Подсветка активной аватарки в сетке выбора
    const avatarBtns = document.querySelectorAll('.avatar-pick-btn');
    avatarBtns.forEach(btn => {
      btn.classList.toggle('active', btn.dataset.avatar === current.avatar);
    });

    this.renderVoicePraisesUI();
    this.updateAlbumBadge();
  }

  initDOM() {
    this.gameContainer = document.getElementById('game-area');
    this.starCountEl = document.getElementById('star-count');
    this.btnProfile = document.getElementById('btn-profile');
    this.profileModal = document.getElementById('profile-modal');
    this.btnCloseProfile = document.getElementById('btn-close-profile');
    this.btnSettings = document.getElementById('btn-settings');
    this.settingsModal = document.getElementById('settings-modal');
    this.btnCloseSettings = document.getElementById('btn-close-settings');
    this.headerLangFlag = document.getElementById('header-lang-flag');
    this.btnLangRu = document.getElementById('btn-lang-ru');
    this.btnLangPl = document.getElementById('btn-lang-pl');
    this.btnLangEn = document.getElementById('btn-lang-en');
    this.btnModeLetters = document.getElementById('tab-letters');
    this.btnModeReading = document.getElementById('tab-reading');
    this.btnModeBooks = document.getElementById('tab-books');
    this.btnModeWords = document.getElementById('tab-words');
    this.btnModeTranslate = document.getElementById('tab-translate');
    this.btnSound = document.getElementById('btn-sound');
    this.btnNeuralTts = document.getElementById('btn-neural-tts');
    this.btnFullscreen = document.getElementById('btn-fullscreen');
    this.celebrationModal = document.getElementById('celebration-modal');

    this.albumModal = document.getElementById('album-modal');
    if (this.albumModal) {
      this.stickersAlbum = new StickersAlbum({
        app: this,
        modalEl: this.albumModal
      });
    }

    this.petModal = document.getElementById('pet-modal');
    this.dailyMissionModalEl = document.getElementById('daily-mission-modal');
    this.btnPet = document.getElementById('btn-pet');
    this.dailyHubEl = document.getElementById('daily-hub-bar');
    if (this.petModal) {
      this.companionModal = new CompanionModal({
        app: this,
        modalEl: this.petModal
      });
    }
    if (this.dailyMissionModalEl) {
      this.dailyMissionModal = new DailyMissionModal({
        app: this,
        modalEl: this.dailyMissionModalEl
      });
    }

    this.updateStarsDisplay();
    this.updatePetBadge();
  }

  updatePetBadge() {
    const emojiEl = document.getElementById('header-pet-emoji');
    const stageEl = document.getElementById('header-pet-stage');
    const pet = loadPetState(this.activePlayerId);
    const st = getPetStage(pet.xp);
    const key = `${pet.species}:${st.stage}`;
    if (this._lastPetBadgeKey === key && emojiEl && emojiEl.childElementCount > 0) return;
    if (emojiEl) emojiEl.innerHTML = renderPetSVG(pet.species, st.stage, { size: 24 });
    if (stageEl) stageEl.textContent = `${st.badge}`;
    this._lastPetBadgeKey = key;
  }

  openBukvarLetter(letter) {
    this.switchMode('letters');
    if (!this.alphabetGame) return;
    this.alphabetGame.subMode = 'explore';
    this.alphabetGame.render();
    const list = this.alphabetGame.getActiveAlphabetList();
    const upper = String(letter || '').toUpperCase();
    const idx = list.findIndex(item => item.letter.toUpperCase() === upper);
    if (idx >= 0) {
      this.alphabetGame.openLetterModal(idx);
    }
  }

  openReviewTarget(weakItem) {
    if (weakItem && weakItem.kind === 'letter') {
      this.switchMode('letters');
      if (this.alphabetGame) this.alphabetGame.switchSubMode('quiz');
      return;
    }
    if (weakItem && weakItem.kind === 'translate') {
      this.switchMode('translate');
      return;
    }
    this.switchMode('words');
    if (this.wordsHub) this.wordsHub.switchSubMode('read');
  }

  renderDailyHubBar() {
    const el = this.dailyHubEl;
    if (!el) return;
    const pid = this.activePlayerId || 'player1';
    const profile = (this.profiles && this.profiles[pid]) || {};
    const difficulty = profile.difficulty === 'hard' ? 'hard' : 'easy';
    const lang = this.currentLang || 'ru';
    const isRu = lang === 'ru';
    const isPl = lang === 'pl';

    const stats = loadLearningStats(pid);
    const claims = loadDailyQuestClaims(pid);
    const quest = computeDailyQuestState(stats.daily, claims, { difficulty });
    const rec = getTodayContinueRecommendation(lang, pid);

    const contLabel = rec.continueTarget.kind === 'bukvar'
      ? (isRu ? `▶ Буква «${rec.continueTarget.letter}»` : (isPl ? `▶ Litera «${rec.continueTarget.letter}»` : `▶ Letter "${rec.continueTarget.letter}"`))
      : (isRu ? '▶ Читать сказку' : (isPl ? '▶ Czytaj bajkę' : '▶ Read a story'));

    const missionTitle = isRu ? '🎯 Миссия дня' : (isPl ? '🎯 Misja dnia' : '🎯 Daily Mission');
    const openLabel = quest.anyClaimable
      ? (isRu ? `🎁 Забрать +${quest.nextClaimableTier.stars} ⭐` : (isPl ? `🎁 Odbierz +${quest.nextClaimableTier.stars} ⭐` : `🎁 Claim +${quest.nextClaimableTier.stars} ⭐`))
      : (quest.claimed
        ? (isRu ? '✅ Выполнено!' : (isPl ? '✅ Zrobione!' : '✅ Done!'))
        : (isRu ? 'Открыть ▾' : (isPl ? 'Otwórz ▾' : 'Open ▾')));

    const pct = Math.round((quest.doneCount / quest.total) * 100);
    const markup = `
      <div class="daily-hub-head">
        <button type="button" class="daily-hub-trigger ${quest.anyClaimable ? 'has-reward' : ''}" id="btn-open-daily-mission">
          <span class="daily-hub-title">${missionTitle}: <strong>${quest.doneCount}/${quest.total}</strong></span>
          <span class="daily-hub-mini-bar"><span class="daily-hub-mini-fill" style="width:${pct}%"></span></span>
          <span class="daily-open-pill ${quest.anyClaimable ? 'is-claim' : (quest.claimed ? 'is-done' : '')}">${openLabel}</span>
        </button>
        <div class="daily-hub-actions">
          <button type="button" class="daily-action-chip primary" id="btn-hub-continue">${contLabel}</button>
        </div>
      </div>
    `;
    const hubKey = `${pid}|${lang}|${rec.continueTarget.kind}|${rec.continueTarget.letter || ''}|${markup}`;
    if (this._lastDailyHubKey === hubKey && el.childElementCount > 0) return;

    el.classList.remove('is-collapsed');
    el.innerHTML = markup;
    this._lastDailyHubKey = hubKey;

    const openBtn = el.querySelector('#btn-open-daily-mission');
    if (openBtn && this.dailyMissionModal) {
      openBtn.addEventListener('click', () => this.dailyMissionModal.open());
    }

    const contBtn = el.querySelector('#btn-hub-continue');
    if (contBtn) {
      contBtn.addEventListener('click', () => {
        sound.playLetterClick();
        if (rec.continueTarget.kind === 'bukvar') {
          this.openBukvarLetter(rec.continueTarget.letter);
        } else {
          this.switchMode('books');
          if (this.booksHub) this.booksHub.switchSubMode('after_primer');
        }
      });
    }
  }

  onMiniWin() {
    this.launchMiniConfetti();
    if (this.syncManager) this.syncManager.scheduleSync();
    this.winCountForPraise++;
    if (
      this.winCountForPraise % 5 === 0 &&
      this.voicePraiseManager &&
      this.voicePraiseManager.hasClipsForPlayer(this.activePlayerId)
    ) {
      this.speakPraise({ preferParentVoiceOnly: true });
    }
  }

  initGames() {
    const triggerSync = () => {
      if (this.syncManager) this.syncManager.scheduleSync();
    };

    // Режим «Буквы» (Букварь, Прописи, Собери букву, Где буква?, Шалунишки)
    this.alphabetGame = new AlphabetGame({
      container: this.gameContainer,
      lang: this.currentLang,
      onStarEarned: (count) => {
        this.addStars(count);
      },
      onWinEffect: () => {
        this.onMiniWin();
      }
    });

    // Режим «Чтение» (Паровозик, Ниточки, Ритм слогов)
    this.readingHub = new ReadingHubGame({
      container: this.gameContainer,
      lang: this.currentLang,
      onStarEarned: (count) => {
        this.addStars(count);
      },
      onWinEffect: () => {
        this.onMiniWin();
      }
    });

    // Отдельный раздел «Книжки» (Тетради и Сказки)
    this.booksHub = new BooksHubGame({
      container: this.gameContainer,
      lang: this.currentLang,
      onStarEarned: (count) => {
        this.addStars(count);
      },
      onWinEffect: () => {
        this.onMiniWin();
      }
    });

    // Режим «Слова» (Сетка, Собери слово, Барабан слов, Прочитай сам, Рифмы, Лишнее)
    this.wordsHub = new WordsHubGame({
      container: this.gameContainer,
      lang: this.currentLang,
      onStarEarned: (count) => {
        this.addStars(count);
      },
      onWinEffect: () => {
        this.onMiniWin();
      },
      onWordFound: () => {
        this.addStars(1);
        this.onMiniWin();
      },
      onWordSearchComplete: () => {
        this.addStars(3);
        this.celebrateRoundWin();
        triggerSync();
      },
      onWordBuilt: () => {
        this.addStars(2);
        this.onMiniWin();
      }
    });

    // Режим Перевод слов (Пары карточек и Викторина 1 из 3)
    this.wordTranslate = new WordTranslateGame({
      container: this.gameContainer,
      lang: this.currentLang,
      onStarEarned: (count) => {
        this.addStars(count);
      },
      onWinEffect: () => {
        this.onMiniWin();
      }
    });
  }

  registerServiceWorker() {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    if (typeof location === 'undefined') return;
    const isSecure = location.protocol === 'https:'
      || location.hostname === 'localhost'
      || location.hostname === '127.0.0.1';
    if (!isSecure) return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js?v=49').catch(() => {});
    });
  }

  maybeShowWhoPlaysModal() {
    if (typeof sessionStorage === 'undefined' || typeof document === 'undefined') return;
    if (sessionStorage.getItem('reading_game_session_picked')) return;
    const modal = document.getElementById('who-plays-modal');
    if (modal) {
      this.updateProfilesUI();
      modal.classList.remove('hidden');
    }
  }

  mergeProfile(localProfile, remoteRaw) {
    const local = this.normalizeProfile(localProfile, localProfile);
    const incoming = this.normalizeProfile(remoteRaw, local);
    const mergedStickers = [...new Set([...(local.stickers || []), ...(incoming.stickers || [])])];
    const winner = incoming.updatedAt > local.updatedAt ? incoming : local;
    const mergedLedger = this.mergeStarsLedger(local, incoming);
    const stars = mergedLedger ? this.computeStarsFromLedger(mergedLedger) : winner.stars;
    return {
      ...winner,
      stars,
      starsLedger: mergedLedger,
      stickers: mergedStickers
    };
  }

  onRemoteStateApplied(remoteState, { interactive = false } = {}) {
    if (!remoteState || typeof remoteState !== 'object') return;
    const prevLang = this.currentLang;
    const prevDiff = this.profiles[this.activePlayerId] ? this.profiles[this.activePlayerId].difficulty : 'easy';
    const prevMode = this.currentMode;

    if (remoteState.profiles && typeof remoteState.profiles === 'object') {
      const p1 = this.mergeProfile(this.profiles.player1, remoteState.profiles.player1);
      const p2 = this.mergeProfile(this.profiles.player2, remoteState.profiles.player2);
      this.profiles = { player1: p1, player2: p2 };
    }
    // activePlayerId остаётся локальным для каждого устройства (два брата могут играть одновременно)

    const activeProfile = this.profiles[this.activePlayerId];
    this.stars = activeProfile.stars || 0;
    this.currentLang = activeProfile.lang || 'ru';
    if (interactive) {
      this.currentMode = activeProfile.lastMode || this.currentMode || 'words';
    }

    this.saveProfile('player1', { touchTimestamp: false });
    this.saveProfile('player2', { touchTimestamp: false });
    this.syncDifficultyStorage(activeProfile.difficulty, { forceBuilder: true });

    if (this.btnLangRu) this.btnLangRu.classList.toggle('active', this.currentLang === 'ru');
    if (this.btnLangPl) this.btnLangPl.classList.toggle('active', this.currentLang === 'pl');
    if (this.btnLangEn) this.btnLangEn.classList.toggle('active', this.currentLang === 'en');

    this.applyTheme(activeProfile.theme);
    sound.setSpeechRateMultiplier(activeProfile.speechRate);
    this.updateStarsDisplay();
    this.updateLanguageUI();
    this.updateProfilesUI();
    this.updateAlbumBadge();
    this.updatePetBadge();

    if (this.alphabetGame && typeof this.alphabetGame.loadMasteredLetters === 'function') {
      this.alphabetGame.masteredLetters = this.alphabetGame.loadMasteredLetters(this.currentLang);
    }
    if (this.alphabetGame && this.alphabetGame.practiceGame && typeof this.alphabetGame.practiceGame.loadCompletedBlends === 'function') {
      this.alphabetGame.practiceGame.completedBlends = this.alphabetGame.practiceGame.loadCompletedBlends();
    }
    if (this.readingHub && this.readingHub.practiceGame && typeof this.readingHub.practiceGame.loadCompletedBlends === 'function') {
      this.readingHub.practiceGame.completedBlends = this.readingHub.practiceGame.loadCompletedBlends();
    }
    if (this.booksHub) {
      this.booksHub.lang = this.currentLang;
      if (this.booksHub.workbooksGame && typeof this.booksHub.workbooksGame.loadProgress === 'function') {
        this.booksHub.workbooksGame.loadProgress();
      }
      if (this.booksHub.afterPrimerGame && typeof this.booksHub.afterPrimerGame.reloadFromStorage === 'function') {
        this.booksHub.afterPrimerGame.reloadFromStorage();
      } else if (this.booksHub.afterPrimerGame && typeof this.booksHub.afterPrimerGame.loadCompleted === 'function') {
        this.booksHub.afterPrimerGame.completedStories = this.booksHub.afterPrimerGame.loadCompleted();
      }
    }
    if (this.wordsHub) {
      this.wordsHub.lang = this.currentLang;
      this.wordsHub.setDifficulty(activeProfile.difficulty, { forceBuilder: true, rerender: false });
    }
    if (this.alphabetGame) this.alphabetGame.lang = this.currentLang;
    if (this.readingHub) this.readingHub.lang = this.currentLang;
    if (this.wordTranslate) {
      this.wordTranslate.lang = this.currentLang;
      this.wordTranslate.difficulty = activeProfile.difficulty;
      if (typeof this.wordTranslate.loadBlitzBest === 'function') {
        this.wordTranslate.blitzBest = this.wordTranslate.loadBlitzBest();
      }
    }

    const letterModalOpen = Boolean(
      this.alphabetGame && (this.alphabetGame.selectedLetterItem || this.alphabetGame.selectedDigraph)
    );
    if (prevLang !== this.currentLang || prevDiff !== activeProfile.difficulty || (interactive && prevMode !== this.currentMode)) {
      this.switchMode(this.currentMode, { silent: true });
    } else if (interactive && !letterModalOpen) {
      if (this.currentMode === 'letters' && this.alphabetGame) {
        this.alphabetGame.start();
      } else if (this.currentMode === 'reading' && this.readingHub) {
        this.readingHub.start();
      } else if (this.currentMode === 'books' && this.booksHub) {
        this.booksHub.start();
      } else if (this.currentMode === 'translate' && this.wordTranslate) {
        this.wordTranslate.start();
      }
    }
  }

  attachGlobalEvents() {
    // Переключение языков
    this.btnLangRu.addEventListener('click', () => this.setLanguage('ru'));
    this.btnLangPl.addEventListener('click', () => this.setLanguage('pl'));
    if (this.btnLangEn) {
      this.btnLangEn.addEventListener('click', () => this.setLanguage('en'));
    }

    // Переключение режимов игры
    if (this.btnModeLetters) {
      this.btnModeLetters.addEventListener('click', () => this.switchMode('letters'));
    }
    if (this.btnModeReading) {
      this.btnModeReading.addEventListener('click', () => this.switchMode('reading'));
    }
    if (this.btnModeBooks) {
      this.btnModeBooks.addEventListener('click', () => this.switchMode('books'));
    }
    if (this.btnModeWords) {
      this.btnModeWords.addEventListener('click', () => this.switchMode('words'));
    }
    if (this.btnModeTranslate) {
      this.btnModeTranslate.addEventListener('click', () => this.switchMode('translate'));
    }

    // Звук вкл/выкл и живой голос
    if (this.btnSound) {
      this.btnSound.addEventListener('click', () => {
        const enabled = sound.toggleSound();
        this.updateSoundButtonUI(enabled);
      });
    }
    if (this.btnNeuralTts) {
      this.btnNeuralTts.addEventListener('click', () => {
        sound.playLetterClick();
        sound.setNeuralTtsEnabled(!sound.neuralTtsEnabled);
        this.updateNeuralTtsButtonUI();
      });
    }

    // Полноэкранный режим (для планшетов)
    if (this.btnFullscreen) {
      this.btnFullscreen.addEventListener('click', () => {
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(() => {});
        } else {
          document.exitFullscreen().catch(() => {});
        }
      });
    }

    const closeSettingsModal = () => {
      if (this.voicePraiseManager && this.voicePraiseManager.isRecording()) {
        this.voicePraiseManager.cancelRecording();
        this.updateVpRecordButtonUI(false, 0);
      }
      if (this.settingsModal) {
        this.settingsModal.classList.add('hidden');
      }
    };

    // Модальное окно настроек (Язык, звук, экран)
    if (this.btnSettings && this.settingsModal) {
      this.btnSettings.addEventListener('click', () => {
        sound.playLetterClick();
        this.renderVoicePraisesUI();
        this.settingsModal.classList.remove('hidden');
      });
      this.settingsModal.addEventListener('click', (e) => {
        if (e.target === this.settingsModal) {
          closeSettingsModal();
        }
      });
    }
    if (this.btnCloseSettings && this.settingsModal) {
      this.btnCloseSettings.addEventListener('click', closeSettingsModal);
    }

    const btnOpenParent = document.getElementById('btn-open-parent');
    if (btnOpenParent) {
      btnOpenParent.addEventListener('click', () => {
        sound.playLetterClick();
        closeSettingsModal();
        this.openParentDashboard();
      });
    }

    document.querySelectorAll('.theme-pick-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.setProfileTheme(btn.dataset.themeId);
      });
    });

    // Голос родителей (запись и управление похвалами)
    document.querySelectorAll('.vp-target-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        sound.playLetterClick();
        this.selectedVpTarget = btn.dataset.vpTarget || 'all';
        document.querySelectorAll('.vp-target-btn').forEach(b => {
          b.classList.toggle('active', b === btn);
        });
      });
    });

    const btnVpRecord = document.getElementById('btn-vp-record');
    const vpLabelInput = document.getElementById('vp-label-input');
    const vpStatusLine = document.getElementById('vp-status-line');

    const finishRecording = async () => {
      if (!this.voicePraiseManager || !this.voicePraiseManager.isRecording()) return;
      const recRes = await this.voicePraiseManager.stopRecording();
      this.updateVpRecordButtonUI(false, 0);
      if (!recRes || !recRes.blob) return;

      const isRu = this.currentLang === 'ru';
      const isPl = this.currentLang === 'pl';
      const defaultLbl = isRu ? 'Молодец!' : (isPl ? 'Brawo!' : 'Great job!');
      const label = (vpLabelInput && vpLabelInput.value.trim()) || defaultLbl;
      const saved = await this.voicePraiseManager.addClip({
        target: this.selectedVpTarget,
        label,
        mimeType: recRes.mimeType,
        durationMs: recRes.durationMs,
        blob: recRes.blob
      });

      if (!saved) {
        if (vpStatusLine) {
          vpStatusLine.className = 'vp-status-line is-err';
          vpStatusLine.textContent = isRu
            ? 'Достигнут лимит (12 записей)'
            : (isPl ? 'Osiągnięto limit (12 nagrań)' : 'Limit reached (12 clips)');
        }
        return;
      }

      if (vpLabelInput) vpLabelInput.value = '';
      sound.playSuccess();
      this.renderVoicePraisesUI();

      const code = this.syncManager ? this.syncManager.getCode() : '';
      if (code) {
        if (vpStatusLine) {
          vpStatusLine.className = 'vp-status-line';
          vpStatusLine.textContent = isRu ? '☁️ Сохраняем в семью...' : (isPl ? '☁️ Zapisywanie...' : '☁️ Syncing...');
        }
        const uploaded = await this.voicePraiseManager.uploadClip(code, saved);
        if (vpStatusLine) {
          vpStatusLine.className = uploaded ? 'vp-status-line is-ok' : 'vp-status-line';
          vpStatusLine.textContent = uploaded
            ? (isRu ? '✅ Сохранено и синхронизировано' : (isPl ? '✅ Zapisano i zsynchronizowano' : '✅ Saved & synced'))
            : (isRu ? '💾 Сохранено на устройстве' : (isPl ? '💾 Zapisano na urządzeniu' : '💾 Saved on this device'));
        }
      } else if (vpStatusLine) {
        vpStatusLine.className = 'vp-status-line is-ok';
        vpStatusLine.textContent = isRu ? '💾 Запись сохранена!' : (isPl ? '💾 Nagranie zapisane!' : '💾 Clip saved!');
      }
    };

    if (btnVpRecord) {
      btnVpRecord.addEventListener('click', async () => {
        if (!this.voicePraiseManager) return;
        const isRu = this.currentLang === 'ru';
        const isPl = this.currentLang === 'pl';

        if (this.voicePraiseManager.isRecording()) {
          await finishRecording();
          return;
        }

        if (!this.voicePraiseManager.isRecordingSupported()) {
          if (vpStatusLine) {
            vpStatusLine.className = 'vp-status-line is-err';
            vpStatusLine.textContent = isRu
              ? 'Запись с микрофона недоступна в этом браузере'
              : (isPl ? 'Nagrywanie z mikrofonu nieobsługiwane' : 'Microphone recording unavailable here');
          }
          return;
        }

        try {
          sound.stopSpeech();
          await this.voicePraiseManager.startRecording({
            maxDurationMs: 6000,
            onTick: (ms) => this.updateVpRecordButtonUI(true, ms),
            onAutoStop: () => finishRecording()
          });
          this.updateVpRecordButtonUI(true, 0);
          if (vpStatusLine) {
            vpStatusLine.className = 'vp-status-line';
            vpStatusLine.textContent = isRu ? '🔴 Говорите (до 6 сек)...' : (isPl ? '🔴 Mów teraz (maks. 6 s)...' : '🔴 Speak now (up to 6s)...');
          }
        } catch (_) {
          this.updateVpRecordButtonUI(false, 0);
          if (vpStatusLine) {
            vpStatusLine.className = 'vp-status-line is-err';
            vpStatusLine.textContent = isRu ? 'Нет доступа к микрофону' : (isPl ? 'Brak dostępu do mikrofonu' : 'Microphone permission denied');
          }
        }
      });
    }

    const vpListEl = document.getElementById('vp-clips-list');
    if (vpListEl) {
      vpListEl.addEventListener('click', async (e) => {
        const actionBtn = e.target.closest('button[data-vp-action]');
        if (!actionBtn || !this.voicePraiseManager) return;
        const action = actionBtn.dataset.vpAction;
        const clipId = actionBtn.dataset.vpId;
        if (!clipId) return;
        if (action === 'play') {
          const clip = this.voicePraiseManager.getClipById(clipId);
          if (clip && clip.blob) {
            await sound.playAudioBlob(clip.blob);
          }
        } else if (action === 'delete') {
          sound.playLetterClick();
          const code = this.syncManager ? this.syncManager.getCode() : '';
          await this.voicePraiseManager.deleteClip(clipId, code);
          this.renderVoicePraisesUI();
        }
      });
    }

    // Облачная синхронизация семьи
    const btnSyncCreate = document.getElementById('btn-sync-create');
    const btnSyncConnect = document.getElementById('btn-sync-connect');
    const syncCodeInput = document.getElementById('sync-code-input');
    const btnSyncNow = document.getElementById('btn-sync-now');
    const btnSyncCopy = document.getElementById('btn-sync-copy');
    const btnSyncDisconnect = document.getElementById('btn-sync-disconnect');

    if (btnSyncCreate) {
      btnSyncCreate.addEventListener('click', async () => {
        sound.playLetterClick();
        const res = await this.syncManager.createFamily();
        if (res.ok) {
          sound.playSuccess();
          this.voicePraiseManager.syncWithServer(res.code).then(() => this.renderVoicePraisesUI());
          syncCustomWordsWithServer(res.code);
        }
      });
    }

    const doConnect = async () => {
      if (!syncCodeInput) return;
      sound.playLetterClick();
      const res = await this.syncManager.connectFamily(syncCodeInput.value);
      if (res.ok) {
        syncCodeInput.value = '';
        sound.playSuccess();
        this.voicePraiseManager.syncWithServer(res.code).then(() => this.renderVoicePraisesUI());
        syncCustomWordsWithServer(res.code);
      }
    };

    if (btnSyncConnect) {
      btnSyncConnect.addEventListener('click', doConnect);
    }
    if (syncCodeInput) {
      syncCodeInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') doConnect();
      });
    }

    if (btnSyncNow) {
      btnSyncNow.addEventListener('click', async () => {
        sound.playLetterClick();
        const res = await this.syncManager.syncNow({ interactive: true });
        if (res.ok) {
          sound.playSuccess();
          const code = this.syncManager.getCode();
          if (code) {
            this.voicePraiseManager.syncWithServer(code).then(() => this.renderVoicePraisesUI());
            syncCustomWordsWithServer(code);
          }
        }
      });
    }

    if (btnSyncCopy) {
      btnSyncCopy.addEventListener('click', async () => {
        const code = this.syncManager.getCode();
        if (!code) return;
        sound.playLetterClick();
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(code);
          }
          btnSyncCopy.textContent = '✓';
          setTimeout(() => {
            btnSyncCopy.textContent = '📋';
          }, 1200);
        } catch (_) {}
      });
    }

    if (btnSyncDisconnect) {
      btnSyncDisconnect.addEventListener('click', () => {
        sound.playLetterClick();
        this.syncManager.clearCode();
      });
    }

    // Стартовый выбор игрока «Кто сейчас играет?»
    const whoModal = document.getElementById('who-plays-modal');
    const markSessionPicked = () => {
      try {
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem('reading_game_session_picked', '1');
        }
      } catch (_) {}
      if (whoModal) whoModal.classList.add('hidden');
    };

    ['player1', 'player2'].forEach(pid => {
      const pickBtn = document.getElementById(`who-pick-${pid}`);
      if (pickBtn) {
        pickBtn.addEventListener('click', () => {
          markSessionPicked();
          if (this.activePlayerId !== pid) {
            this.switchPlayer(pid);
          } else {
            sound.playLetterClick();
          }
        });
      }
    });

    const btnWhoEdit = document.getElementById('btn-who-edit-profiles');
    if (btnWhoEdit) {
      btnWhoEdit.addEventListener('click', () => {
        markSessionPicked();
        sound.playLetterClick();
        if (this.profileModal) {
          this.updateProfilesUI();
          this.profileModal.classList.remove('hidden');
        }
      });
    }

    if (this.btnPet && this.companionModal) {
      this.btnPet.addEventListener('click', () => this.companionModal.open());
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('slovo-local-progress', () => {
        if (this.syncManager) {
          this.syncManager.scheduleSync();
        }
        if (typeof requestAnimationFrame === 'function') {
          if (!this._localProgressUiRaf) {
            this._localProgressUiRaf = requestAnimationFrame(() => {
              this._localProgressUiRaf = null;
              this.updatePetBadge();
              this.renderDailyHubBar();
            });
          }
        } else {
          this.updatePetBadge();
          this.renderDailyHubBar();
        }
      });
      window.addEventListener('slovo-pet-levelup', () => {
        this.updatePetBadge();
        this.launchMiniConfetti();
        if (this.btnPet) {
          this.btnPet.classList.remove('pet-levelup-pulse');
          void this.btnPet.offsetWidth;
          this.btnPet.classList.add('pet-levelup-pulse');
        }
      });
    }

    // Модальное окно победы
    const nextRoundBtn = document.getElementById('btn-next-round');
    if (nextRoundBtn) {
      nextRoundBtn.addEventListener('click', () => {
        this.stopAllGames();
        this.celebrationModal.classList.add('hidden');
        if (this.currentMode === 'words') {
          this.wordsHub.restartCurrentGame();
        } else if (this.currentMode === 'letters') {
          this.alphabetGame.start();
        } else if (this.currentMode === 'reading') {
          this.readingHub.start();
        } else if (this.currentMode === 'books') {
          this.booksHub.start();
        } else if (this.currentMode === 'translate') {
          this.wordTranslate.start();
        }
      });
    }

    // Профиль игрока
    if (this.btnProfile && this.profileModal) {
      this.btnProfile.addEventListener('click', () => {
        sound.playLetterClick();
        this.updateProfilesUI();
        this.profileModal.classList.remove('hidden');
      });
      this.profileModal.addEventListener('click', (e) => {
        if (e.target === this.profileModal) {
          this.profileModal.classList.add('hidden');
        }
      });
    }

    if (this.btnCloseProfile && this.profileModal) {
      this.btnCloseProfile.addEventListener('click', () => {
        this.profileModal.classList.add('hidden');
      });
    }

    // Уровень сложности и скорость озвучки активного профиля
    const btnProfileDiffEasy = document.getElementById('btn-profile-diff-easy');
    const btnProfileDiffHard = document.getElementById('btn-profile-diff-hard');
    if (btnProfileDiffEasy) {
      btnProfileDiffEasy.addEventListener('click', () => this.setProfileDifficulty('easy'));
    }
    if (btnProfileDiffHard) {
      btnProfileDiffHard.addEventListener('click', () => this.setProfileDifficulty('hard'));
    }
    document.querySelectorAll('.profile-speed-btn').forEach(btn => {
      btn.addEventListener('click', () => this.setProfileSpeechRate(btn.dataset.speechRate));
    });
    document.querySelectorAll('.profile-bukvar-btn').forEach(btn => {
      btn.addEventListener('click', () => this.setProfileBukvarFilter(btn.dataset.bukvarFilter === '1'));
    });

    // Кнопки выбора профиля
    const btnSelectP1 = document.getElementById('select-player1');
    const btnSelectP2 = document.getElementById('select-player2');
    if (btnSelectP1) btnSelectP1.addEventListener('click', () => {
      this.switchPlayer('player1');
      setTimeout(() => this.profileModal.classList.add('hidden'), 200);
    });
    if (btnSelectP2) btnSelectP2.addEventListener('click', () => {
      this.switchPlayer('player2');
      setTimeout(() => this.profileModal.classList.add('hidden'), 200);
    });

    // Сохранение имени игрока
    const btnSaveName = document.getElementById('btn-save-name');
    const nameInput = document.getElementById('profile-name-input');
    const saveNameAction = () => {
      if (!nameInput) return;
      const val = nameInput.value.trim();
      if (val) {
        this.profiles[this.activePlayerId].name = val;
        this.saveProfile(this.activePlayerId);
        this.updateProfilesUI();
        sound.playSuccess();
      }
    };
    if (btnSaveName) btnSaveName.addEventListener('click', saveNameAction);
    if (nameInput) {
      nameInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') saveNameAction();
      });
    }

    // Выбор аватарки игрока
    const avatarPickBtns = document.querySelectorAll('.avatar-pick-btn');
    avatarPickBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const av = btn.dataset.avatar;
        if (av) {
          this.profiles[this.activePlayerId].avatar = av;
          this.saveProfile(this.activePlayerId);
          this.updateProfilesUI();
          sound.playLetterClick();
        }
      });
    });

    // Кнопка альбома наклеек в шапке
    const btnAlbum = document.getElementById('btn-album');
    if (btnAlbum) {
      btnAlbum.addEventListener('click', () => {
        if (this.stickersAlbum) {
          this.stickersAlbum.open();
        }
      });
    }
  }

  stopAllGames() {
    if (this.praiseTimer) {
      clearTimeout(this.praiseTimer);
      this.praiseTimer = null;
    }
    sound.stopSpeech();
    if (this.alphabetGame && this.alphabetGame.stop) this.alphabetGame.stop();
    if (this.readingHub && this.readingHub.stop) this.readingHub.stop();
    if (this.booksHub && this.booksHub.stop) this.booksHub.stop();
    if (this.wordsHub && this.wordsHub.stop) this.wordsHub.stop();
    if (this.wordTranslate && this.wordTranslate.stop) this.wordTranslate.stop();
  }

  setLanguage(lang) {
    if (this.currentLang === lang) return;
    this.stopAllGames();
    this.currentLang = lang;
    if (this.profiles && this.profiles[this.activePlayerId]) {
      this.profiles[this.activePlayerId].lang = lang;
      this.saveProfile(this.activePlayerId);
    }
    sound.playLetterClick();

    this.btnLangRu.classList.toggle('active', lang === 'ru');
    this.btnLangPl.classList.toggle('active', lang === 'pl');
    if (this.btnLangEn) {
      this.btnLangEn.classList.toggle('active', lang === 'en');
    }

    this.updateLanguageUI();
    this.renderDailyHubBar();

    if (this.stickersAlbum && this.albumModal && !this.albumModal.classList.contains('hidden')) {
      this.stickersAlbum.render();
    }

    this.alphabetGame.lang = lang;
    this.readingHub.lang = lang;
    if (this.booksHub) this.booksHub.lang = lang;
    this.wordsHub.lang = lang;
    if (this.wordTranslate) {
      this.wordTranslate.lang = lang;
    }

    if (this.currentMode === 'letters') {
      this.alphabetGame.setLanguage(lang);
    } else if (this.currentMode === 'reading') {
      this.readingHub.setLanguage(lang);
    } else if (this.currentMode === 'books' && this.booksHub) {
      this.booksHub.setLanguage(lang);
    } else if (this.currentMode === 'words') {
      this.wordsHub.setLanguage(lang);
    } else if (this.currentMode === 'translate') {
      this.wordTranslate.setLanguage(lang);
    }
  }

  switchMode(mode, { silent = false } = {}) {
    this.stopAllGames();
    this.currentMode = mode;
    if (this.profiles && this.profiles[this.activePlayerId]) {
      this.profiles[this.activePlayerId].lastMode = mode;
      this.saveProfile(this.activePlayerId, { touchTimestamp: !silent });
    }
    if (!silent) {
      sound.playLetterClick();
    }

    if (this.btnModeLetters) {
      this.btnModeLetters.classList.toggle('active', mode === 'letters');
    }
    if (this.btnModeReading) {
      this.btnModeReading.classList.toggle('active', mode === 'reading');
    }
    if (this.btnModeBooks) {
      this.btnModeBooks.classList.toggle('active', mode === 'books');
    }
    if (this.btnModeWords) {
      this.btnModeWords.classList.toggle('active', mode === 'words');
    }
    if (this.btnModeTranslate) {
      this.btnModeTranslate.classList.toggle('active', mode === 'translate');
    }

    this.updateFooterHint();

    if (mode === 'letters') {
      this.alphabetGame.setLanguage(this.currentLang);
    } else if (mode === 'reading') {
      this.readingHub.setLanguage(this.currentLang);
    } else if (mode === 'books' && this.booksHub) {
      this.booksHub.setLanguage(this.currentLang);
    } else if (mode === 'words') {
      this.wordsHub.setLanguage(this.currentLang);
    } else if (mode === 'translate') {
      this.wordTranslate.setLanguage(this.currentLang);
    }
  }

  updateSoundButtonUI(enabled = sound.soundEnabled) {
    if (!this.btnSound) return;
    const isRu = this.currentLang === 'ru';
    const isPl = this.currentLang === 'pl';
    this.btnSound.classList.toggle('muted', !enabled);
    this.btnSound.textContent = enabled
      ? (isRu ? '🔊 Звук вкл.' : (isPl ? '🔊 Dźwięk wł.' : '🔊 Sound ON'))
      : (isRu ? '🔇 Звук выкл.' : (isPl ? '🔇 Dźwięk wył.' : '🔇 Sound OFF'));
    this.updateNeuralTtsButtonUI();
  }

  updateNeuralTtsButtonUI(enabled = sound.neuralTtsEnabled) {
    if (!this.btnNeuralTts) return;
    const isRu = this.currentLang === 'ru';
    const isPl = this.currentLang === 'pl';
    this.btnNeuralTts.classList.toggle('is-active', Boolean(enabled));
    this.btnNeuralTts.textContent = enabled
      ? (isRu ? '✨ Живой голос: вкл.' : (isPl ? '✨ Żywy głos: wł.' : '✨ Natural voice: ON'))
      : (isRu ? '✨ Живой голос: выкл.' : (isPl ? '✨ Żywy głos: wył.' : '✨ Natural voice: OFF'));
  }

  updateVpRecordButtonUI(recording, elapsedMs = 0) {
    const btn = document.getElementById('btn-vp-record');
    if (!btn) return;
    const isRu = this.currentLang === 'ru';
    const isPl = this.currentLang === 'pl';
    btn.classList.toggle('recording', Boolean(recording));
    if (recording) {
      const sec = (elapsedMs / 1000).toFixed(1);
      btn.textContent = isRu ? `⏹ Стоп (${sec}с)` : (isPl ? `⏹ Stop (${sec}s)` : `⏹ Stop (${sec}s)`);
    } else {
      btn.textContent = isRu ? '🎙️ Записать' : (isPl ? '🎙️ Nagraj' : '🎙️ Record');
    }
  }

  renderVoicePraisesUI() {
    const listEl = document.getElementById('vp-clips-list');
    if (!listEl || !this.voicePraiseManager) return;
    const isRu = this.currentLang === 'ru';
    const isPl = this.currentLang === 'pl';
    const clips = this.voicePraiseManager.listClips();
    listEl.innerHTML = '';

    if (clips.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'vp-clip-empty';
      empty.textContent = isRu
        ? 'Пока нет записей — нажмите «Записать»!'
        : (isPl ? 'Brak nagrań — kliknij „Nagraj”!' : 'No recordings yet — tap Record!');
      listEl.appendChild(empty);
      return;
    }

    for (const clip of clips) {
      const row = document.createElement('div');
      row.className = 'vp-clip-item';

      const info = document.createElement('div');
      info.className = 'vp-clip-info';

      const lbl = document.createElement('span');
      lbl.className = 'vp-clip-label';
      lbl.textContent = clip.label;

      const meta = document.createElement('span');
      meta.className = 'vp-clip-meta';
      const targetName = clip.target === 'all'
        ? (isRu ? '👨‍👩‍👦 Обоим' : (isPl ? '👨‍👩‍👦 Dla obu' : '👨‍👩‍👦 Both'))
        : (this.profiles && this.profiles[clip.target]
          ? `${this.profiles[clip.target].avatar} ${this.profiles[clip.target].name}`
          : clip.target);
      const sec = ((clip.durationMs || 1500) / 1000).toFixed(1);
      meta.textContent = `${targetName} · ${sec}${isRu ? 'с' : 's'}`;

      info.appendChild(lbl);
      info.appendChild(meta);

      const actions = document.createElement('div');
      actions.className = 'vp-clip-actions';

      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'vp-clip-btn';
      playBtn.dataset.vpAction = 'play';
      playBtn.dataset.vpId = clip.id;
      playBtn.title = isRu ? 'Послушать' : (isPl ? 'Odtwórz' : 'Play');
      playBtn.textContent = '▶️';

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'vp-clip-btn';
      delBtn.dataset.vpAction = 'delete';
      delBtn.dataset.vpId = clip.id;
      delBtn.title = isRu ? 'Удалить' : (isPl ? 'Usuń' : 'Delete');
      delBtn.textContent = '🗑️';

      actions.appendChild(playBtn);
      actions.appendChild(delBtn);

      row.appendChild(info);
      row.appendChild(actions);
      listEl.appendChild(row);
    }
  }

  updateFooterHint() {
    const footerEl = document.getElementById('footer-hint');
    if (!footerEl) return;
    const hints = {
      letters: {
        ru: 'Нажимай на буквы, слушай чистые звуки и обводи прописи! ✏️',
        pl: 'Dotykaj liter, słuchaj głosek i ćwicz pisanie! ✏️',
        en: 'Tap letters, listen to pure phonics and trace! ✏️'
      },
      reading: {
        ru: 'Тяни паровозик, соединяй ниточки и отстукивай слоги! 🚂',
        pl: 'Łącz głoski w pociągu, nitki i wyklaskuj sylaby! 🚂',
        en: 'Slide the train, match strings and tap syllable beats! 🚂'
      },
      books: {
        ru: 'Занимайся по тетрадям и читай первые сказки с заданиями! 📚',
        pl: 'Rozwiązuj zeszyty i czytaj pierwsze bajki z zadaniami! 📚',
        en: 'Practice workbooks and read fun stories with activities! 📚'
      },
      words: {
        ru: 'Нажимай на слова, чтобы услышать, как они звучат! 🔊',
        pl: 'Dotknij słowa, aby usłyszeć jak brzmi! 🔊',
        en: 'Tap on words to hear how they sound! 🔊'
      },
      translate: {
        ru: 'Собирай звёздочки — открывай новые наклейки 🎁 в альбоме!',
        pl: 'Zbieraj gwiazdki — otwieraj nowe naklejki 🎁 w albumie!',
        en: 'Collect stars to unlock new stickers 🎁 in your album!'
      }
    };
    const modeHints = hints[this.currentMode] || hints.words;
    footerEl.textContent = modeHints[this.currentLang] || modeHints.ru;
  }

  updateSyncUI() {
    if (!this.syncManager) return;
    const isRu = this.currentLang === 'ru';
    const isPl = this.currentLang === 'pl';
    const code = this.syncManager.getCode();

    const disconnectedView = document.getElementById('sync-disconnected-view');
    const connectedView = document.getElementById('sync-connected-view');
    const activeCodeEl = document.getElementById('sync-active-code');
    const statusEl = document.getElementById('sync-status-line');

    if (disconnectedView) disconnectedView.classList.toggle('hidden', Boolean(code));
    if (connectedView) connectedView.classList.toggle('hidden', !code);
    if (activeCodeEl && code) activeCodeEl.textContent = `🔑 ${code}`;

    if (statusEl) {
      statusEl.className = 'sync-status-line';
      const st = this.syncManager.status;
      const err = this.syncManager.lastError;
      if (st === 'syncing') {
        statusEl.textContent = isRu ? '⏳ Синхронизация...' : (isPl ? '⏳ Synchronizacja...' : '⏳ Syncing...');
        statusEl.classList.add('is-muted');
      } else if (st === 'synced') {
        statusEl.textContent = isRu ? '✅ Прогресс синхронизирован' : (isPl ? '✅ Postępy zsynchronizowane' : '✅ Progress synced');
        statusEl.classList.add('is-ok');
      } else if (st === 'offline') {
        statusEl.textContent = isRu ? '📡 Нет связи с сервером (офлайн-режим)' : (isPl ? '📡 Tryb offline (brak sieci)' : '📡 Offline mode');
        statusEl.classList.add('is-muted');
      } else if (st === 'error') {
        let msg;
        if (err === 'NOT_FOUND') {
          msg = isRu ? '⚠️ Код семьи не найден' : (isPl ? '⚠️ Nie znaleziono kodu' : '⚠️ Family code not found');
        } else if (err === 'INVALID_CODE') {
          msg = isRu ? '⚠️ Код: 4–16 букв/цифр и «-»' : (isPl ? '⚠️ Kod: 4–16 znaków (A–Z, 0–9, -)' : '⚠️ Code: 4–16 chars (A–Z, 0–9, -)');
        } else {
          msg = isRu ? '⚠️ Ошибка синхронизации' : (isPl ? '⚠️ Błąd synchronizacji' : '⚠️ Sync error');
        }
        statusEl.textContent = msg;
        statusEl.classList.add('is-err');
      } else {
        statusEl.textContent = '';
      }
    }
  }

  updateLanguageUI() {
    const lang = this.currentLang;
    const isRu = lang === 'ru';
    const isPl = lang === 'pl';

    document.getElementById('app-title').textContent = isRu 
      ? 'Словознайка' 
      : (isPl ? 'Słowotwórca' : 'WordQuest');

    if (this.headerLangFlag) {
      this.headerLangFlag.textContent = isRu ? '🇷🇺' : (isPl ? '🇵🇱' : '🇬🇧');
    }
    if (this.btnSettings) {
      this.btnSettings.title = isRu ? 'Настройки' : (isPl ? 'Ustawienia' : 'Settings');
    }

    if (this.btnModeLetters) {
      this.btnModeLetters.querySelector('.tab-text').textContent = isRu
        ? 'Буквы'
        : (isPl ? 'Litery' : 'Letters');
    }
    if (this.btnModeReading) {
      this.btnModeReading.querySelector('.tab-text').textContent = isRu
        ? 'Чтение'
        : (isPl ? 'Czytanie' : 'Reading');
    }
    if (this.btnModeBooks) {
      this.btnModeBooks.querySelector('.tab-text').textContent = isRu
        ? 'Книжки'
        : (isPl ? 'Książki' : 'Books');
    }
    if (this.btnModeWords) {
      this.btnModeWords.querySelector('.tab-text').textContent = isRu
        ? 'Слова'
        : (isPl ? 'Słowa' : 'Words');
    }
    if (this.btnModeTranslate) {
      this.btnModeTranslate.querySelector('.tab-text').textContent = isRu 
        ? 'Перевод' 
        : (isPl ? 'Tłumacz' : 'Translate');
    }

    const modalTitle = document.getElementById('modal-title');
    const modalSubtitle = document.querySelector('.modal-subtitle');
    const modalBtn = document.getElementById('btn-next-round');
    if (modalTitle) {
      modalTitle.textContent = isRu 
        ? 'Ура! Все слова найдены!' 
        : (isPl ? 'Brawo! Wszystkie słowa odnalezione!' : 'Awesome! All words found!');
    }
    if (modalSubtitle) {
      modalSubtitle.textContent = isRu 
        ? '+3 ⭐ в копилку!' 
        : (isPl ? '+3 ⭐ do skarbonki!' : '+3 ⭐ added to bank!');
    }
    if (modalBtn) {
      modalBtn.textContent = isRu 
        ? 'Играть ещё! 🚀' 
        : (isPl ? 'Graj dalej! 🚀' : 'Play again! 🚀');
    }

    this.updateFooterHint();
    this.updateSoundButtonUI();

    const settingsTitle = document.getElementById('settings-modal-title');
    if (settingsTitle) {
      settingsTitle.textContent = isRu ? '⚙️ Настройки' : (isPl ? '⚙️ Ustawienia' : '⚙️ Settings');
    }
    const settingsLangLbl = document.getElementById('settings-lang-label');
    if (settingsLangLbl) {
      settingsLangLbl.textContent = isRu ? 'Язык игры:' : (isPl ? 'Język gry:' : 'Game language:');
    }
    const settingsCtrlsLbl = document.getElementById('settings-controls-label');
    if (settingsCtrlsLbl) {
      settingsCtrlsLbl.textContent = isRu ? 'Звук и экран:' : (isPl ? 'Dźwięk i ekran:' : 'Sound & display:');
    }
    const settingsThemeLbl = document.getElementById('settings-theme-label');
    if (settingsThemeLbl) {
      settingsThemeLbl.textContent = isRu ? 'Тема оформления:' : (isPl ? 'Motyw kolorystyczny:' : 'Color theme:');
    }
    const themeLabels = {
      day: isRu ? '☀️ День' : (isPl ? '☀️ Dzień' : '☀️ Day'),
      forest: isRu ? '🌿 Лес' : (isPl ? '🌿 Las' : '🌿 Forest'),
      cozy: isRu ? '🌙 Вечер' : (isPl ? '🌙 Wieczór' : '🌙 Cozy'),
      space: isRu ? '🚀 Космос' : (isPl ? '🚀 Kosmos' : '🚀 Space')
    };
    Object.entries(themeLabels).forEach(([id, label]) => {
      const btn = document.getElementById(`btn-theme-${id}`);
      if (btn) btn.textContent = label;
    });
    if (this.btnFullscreen) {
      this.btnFullscreen.textContent = isRu ? '⛶ Полный экран' : (isPl ? '⛶ Pełny ekran' : '⛶ Fullscreen');
    }

    const syncLabel = document.getElementById('settings-sync-label');
    if (syncLabel) {
      syncLabel.textContent = isRu ? '☁️ Семейная синхронизация:' : (isPl ? '☁️ Synchronizacja rodziny:' : '☁️ Family sync:');
    }
    const syncHint = document.getElementById('sync-hint-text');
    if (syncHint) {
      syncHint.textContent = isRu
        ? 'Сохраняй звёзды и наклейки между планшетом и телефоном по коду семьи.'
        : (isPl ? 'Zapisuj gwiazdki i naklejki między tabletem a telefonem za pomocą kodu rodziny.' : 'Sync stars and stickers between tablet and phone using a family code.');
    }
    const syncInput = document.getElementById('sync-code-input');
    if (syncInput) {
      syncInput.placeholder = isRu ? 'КОД (напр. KOT-4821)' : (isPl ? 'KOD (np. KOT-4821)' : 'CODE (e.g. KOT-4821)');
    }
    const btnSyncConnect = document.getElementById('btn-sync-connect');
    if (btnSyncConnect) {
      btnSyncConnect.textContent = isRu ? 'Войти' : (isPl ? 'Połącz' : 'Join');
    }
    const btnSyncCreate = document.getElementById('btn-sync-create');
    if (btnSyncCreate) {
      btnSyncCreate.textContent = isRu ? '✨ Создать код семьи' : (isPl ? '✨ Utwórz kod rodziny' : '✨ Create family code');
    }
    const btnSyncNow = document.getElementById('btn-sync-now');
    if (btnSyncNow) {
      btnSyncNow.textContent = isRu ? '🔄 Синхронизировать' : (isPl ? '🔄 Synchronizuj' : '🔄 Sync now');
    }
    const btnSyncDisconnect = document.getElementById('btn-sync-disconnect');
    if (btnSyncDisconnect) {
      btnSyncDisconnect.textContent = isRu ? 'Отключить' : (isPl ? 'Odłącz' : 'Disconnect');
    }
    this.updateSyncUI();

    const modalProfileTitle = document.getElementById('profile-modal-title');
    if (modalProfileTitle) {
      modalProfileTitle.textContent = isRu 
        ? 'Кто сейчас играет?' 
        : (isPl ? 'Kto teraz gra?' : 'Who is playing?');
    }
    const whoPlaysTitle = document.getElementById('who-plays-title');
    if (whoPlaysTitle) {
      whoPlaysTitle.textContent = isRu
        ? 'Кто сейчас играет?'
        : (isPl ? 'Kto teraz gra?' : 'Who is playing?');
    }
    const whoPlaysSub = document.getElementById('who-plays-subtitle');
    if (whoPlaysSub) {
      whoPlaysSub.textContent = isRu
        ? 'Выбери себя, чтобы звёздочки копились в твой профиль ⭐'
        : (isPl ? 'Wybierz siebie, aby gwiazdki trafiały na Twoje konto ⭐' : 'Pick your profile so stars go to your bank ⭐');
    }
    const btnWhoEdit = document.getElementById('btn-who-edit-profiles');
    if (btnWhoEdit) {
      btnWhoEdit.textContent = isRu
        ? '✏️ Настроить имена и значки'
        : (isPl ? '✏️ Zmień imiona i ikonki' : '✏️ Edit names & icons');
    }
    const editTitle = document.getElementById('profile-edit-title');
    if (editTitle) {
      editTitle.textContent = isRu 
        ? 'Настроить профиль:' 
        : (isPl ? 'Ustawienia profilu:' : 'Customize profile:');
    }
    const diffLabel = document.getElementById('profile-diff-label');
    if (diffLabel) {
      diffLabel.textContent = isRu ? 'Уровень сложности:' : (isPl ? 'Poziom trudności:' : 'Difficulty level:');
    }
    const diffEasyBtn = document.getElementById('btn-profile-diff-easy');
    if (diffEasyBtn) {
      diffEasyBtn.textContent = isRu ? '🐣 Лёгкий (3–4)' : (isPl ? '🐣 Łatwy (3–4)' : '🐣 Easy (3–4)');
    }
    const diffHardBtn = document.getElementById('btn-profile-diff-hard');
    if (diffHardBtn) {
      diffHardBtn.textContent = isRu ? '🚀 Мастер (5+)' : (isPl ? '🚀 Mistrz (5+)' : '🚀 Master (5+)');
    }
    const speedLabel = document.getElementById('profile-speed-label');
    if (speedLabel) {
      speedLabel.textContent = isRu ? 'Скорость озвучки:' : (isPl ? 'Prędkość mowy:' : 'Speech speed:');
    }
    const speedSlow = document.getElementById('btn-profile-speed-slow');
    const speedNormal = document.getElementById('btn-profile-speed-normal');
    const speedFast = document.getElementById('btn-profile-speed-fast');
    if (speedSlow) speedSlow.textContent = isRu ? '🐢 Медленно' : (isPl ? '🐢 Wolno' : '🐢 Slow');
    if (speedNormal) speedNormal.textContent = isRu ? '🙂 Обычно' : (isPl ? '🙂 Normalnie' : '🙂 Normal');
    if (speedFast) speedFast.textContent = isRu ? '⚡ Бодро' : (isPl ? '⚡ Szybko' : '⚡ Lively');
    const bukvarLabel = document.getElementById('profile-bukvar-label');
    if (bukvarLabel) {
      bukvarLabel.textContent = isRu ? 'Фильтр букв в играх:' : (isPl ? 'Zakres liter w grach:' : 'Letter pool filter:');
    }
    const btnBukvarAll = document.getElementById('btn-profile-bukvar-all');
    const btnBukvarStage = document.getElementById('btn-profile-bukvar-stage');
    if (btnBukvarAll) btnBukvarAll.textContent = isRu ? '🌈 Все буквы' : (isPl ? '🌈 Wszystkie litery' : '🌈 All letters');
    if (btnBukvarStage) btnBukvarStage.textContent = isRu ? '📕 По Букварю' : (isPl ? '📕 Wg Elementarza' : '📕 By Primer');

    const vpSectionLbl = document.getElementById('settings-vp-label');
    if (vpSectionLbl) {
      vpSectionLbl.textContent = isRu ? '🎤 Голос родителей (похвалы):' : (isPl ? '🎤 Głos rodziców (pochwały):' : '🎤 Parent voice praises:');
    }
    const vpHint = document.getElementById('vp-hint-text');
    if (vpHint) {
      vpHint.textContent = isRu
        ? 'Запишите похвалу своим голосом — ребёнок услышит её за победы!'
        : (isPl ? 'Nagraj pochwałę swoim głosem — dziecko usłyszy ją za sukcesy!' : 'Record praise in your voice — kids hear it when they win!');
    }
    const vpAll = document.getElementById('vp-target-all');
    if (vpAll) {
      vpAll.textContent = isRu ? '👨‍👩‍👦 Обоим' : (isPl ? '👨‍👩‍👦 Dla obu' : '👨‍👩‍👦 Both');
    }
    const vpInput = document.getElementById('vp-label-input');
    if (vpInput) {
      vpInput.placeholder = isRu ? 'Название (напр. Умница!)' : (isPl ? 'Nazwa (np. Brawo!)' : 'Title (e.g. Well done!)');
    }
    if (!this.voicePraiseManager || !this.voicePraiseManager.isRecording()) {
      this.updateVpRecordButtonUI(false, 0);
    }
    this.renderVoicePraisesUI();
    const btnOpenParent = document.getElementById('btn-open-parent');
    if (btnOpenParent) {
      btnOpenParent.textContent = isRu
        ? '👨‍👩‍👦 Кабинет родителя (статистика и свой словарь)'
        : (isPl ? '👨‍👩‍👦 Panel rodzica (statystyki i własne słowa)' : '👨‍👩‍👦 Parent dashboard (stats & custom words)');
    }
    const avLabel = document.getElementById('profile-avatars-label');
    if (avLabel) {
      avLabel.textContent = isRu 
        ? 'Выбери значок:' 
        : (isPl ? 'Wybierz ikonkę:' : 'Choose icon:');
    }
    const saveNameBtn = document.getElementById('btn-save-name');
    if (saveNameBtn) {
      saveNameBtn.textContent = isRu ? 'Сохранить' : (isPl ? 'Zapisz' : 'Save');
    }
    const nameInput = document.getElementById('profile-name-input');
    if (nameInput) {
      nameInput.placeholder = isRu ? 'Имя игрока' : (isPl ? 'Imię gracza' : 'Player name');
    }
    if (this.profiles) {
      this.updateProfilesUI();
    }
  }

  async openParentDashboard(opts = {}) {
    if (!this.parentDashboard) {
      const { ParentDashboard } = await import('./parent-dashboard.js?v=49');
      this.parentDashboard = new ParentDashboard(this);
    }
    this.parentDashboard.open(opts);
  }

  addStars(count) {
    const delta = Math.max(0, Math.floor(Number(count) || 0));
    if (this.profiles && this.profiles[this.activePlayerId]) {
      const profile = this.profiles[this.activePlayerId];
      const ledger = this.ensureStarsLedger(profile);
      const devId = this.getDeviceId();
      ledger.earned[devId] = (ledger.earned[devId] || 0) + delta;
      profile.stars = this.computeStarsFromLedger(ledger);
      this.stars = profile.stars;
      recordStarsActivity(delta, this.currentMode, this.activePlayerId);
      if (delta > 0) {
        addPetXp(delta * 2, this.activePlayerId, { notify: false });
      }
      this.saveProfile(this.activePlayerId);
      this.updateProfilesUI();
      this.updatePetBadge();
      this.renderDailyHubBar();
    } else {
      this.stars += delta;
      recordStarsActivity(delta, this.currentMode, this.activePlayerId);
      localStorage.setItem('reading_game_stars', this.stars.toString());
    }
    this.updateStarsDisplay();

    // Анимация подпрыгивания счетчика звезд и всплывающий бейдж +⭐
    const starBadge = this.starCountEl && this.starCountEl.parentElement;
    if (starBadge) {
      starBadge.classList.add('star-bump');
      setTimeout(() => {
        starBadge.classList.remove('star-bump');
      }, 400);

      if (delta > 0 && typeof document !== 'undefined') {
        const toast = document.createElement('span');
        toast.className = 'star-float-toast';
        toast.textContent = `+${delta} ⭐`;
        starBadge.appendChild(toast);
        setTimeout(() => {
          toast.remove();
        }, 950);
      }
    }
  }

  spendStars(price) {
    const cost = Math.max(0, Math.floor(Number(price) || 0));
    if (this.stars < cost) return false;
    if (this.profiles && this.profiles[this.activePlayerId]) {
      const profile = this.profiles[this.activePlayerId];
      const ledger = this.ensureStarsLedger(profile);
      const devId = this.getDeviceId();
      ledger.spent[devId] = (ledger.spent[devId] || 0) + cost;
      profile.stars = this.computeStarsFromLedger(ledger);
      this.stars = profile.stars;
      this.saveProfile(this.activePlayerId);
      this.updateProfilesUI();
    } else {
      this.stars = Math.max(0, this.stars - cost);
      localStorage.setItem('reading_game_stars', this.stars.toString());
    }
    this.updateStarsDisplay();
    return true;
  }

  updateStarsDisplay() {
    this.starCountEl.textContent = this.stars;
  }

  speakPraise({ preferParentVoiceOnly = false } = {}) {
    if (this.praiseTimer) clearTimeout(this.praiseTimer);
    const phrases = PRAISE_PHRASES[this.currentLang];
    const phrase = phrases[Math.floor(Math.random() * phrases.length)];
    this.praiseTimer = setTimeout(async () => {
      this.praiseTimer = null;
      if (this.voicePraiseManager) {
        const clip = this.voicePraiseManager.pickRandomClip(this.activePlayerId);
        if (clip && clip.blob) {
          const played = await sound.playAudioBlob(clip.blob);
          if (played) return;
        }
      }
      if (!preferParentVoiceOnly) {
        sound.speakPhrase(phrase, this.currentLang);
      }
    }, 1100);
  }

  celebrateRoundWin() {
    this.celebrationModal.classList.remove('hidden');
    this.launchFullConfetti();
    this.speakPraise();
  }

  // Конфетти анимация на Canvas
  launchMiniConfetti() {
    this.spawnConfettiParticles(25);
  }

  launchFullConfetti() {
    this.spawnConfettiParticles(80);
  }

  spawnConfettiParticles(count) {
    const canvas = document.getElementById('confetti-canvas');
    if (!canvas) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const colors = ['#FFD166', '#EF476F', '#06D6A0', '#118AB2', '#7209B7', '#FFA07A'];
    if (!Array.isArray(this._confettiParticles)) {
      this._confettiParticles = [];
    }

    const room = Math.max(0, 120 - this._confettiParticles.length);
    const addCount = Math.min(count, room);
    for (let i = 0; i < addCount; i++) {
      this._confettiParticles.push({
        x: canvas.width * 0.5 + (Math.random() - 0.5) * 200,
        y: canvas.height * 0.4,
        vx: (Math.random() - 0.5) * 12,
        vy: -Math.random() * 12 - 4,
        size: Math.random() * 8 + 6,
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * 360,
        vr: (Math.random() - 0.5) * 10,
        alpha: 1,
        life: 0
      });
    }

    if (this._confettiRafId) return;

    const animate = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const nextParticles = [];
      for (const p of this._confettiParticles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.35; // гравитация
        p.rotation += p.vr;
        p.life++;
        if (p.life > 20) p.alpha -= 0.02;

        if (p.alpha > 0) {
          nextParticles.push(p);
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate((p.rotation * Math.PI) / 180);
          ctx.fillStyle = p.color;
          ctx.globalAlpha = Math.max(0, p.alpha);
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
          ctx.restore();
        }
      }
      this._confettiParticles = nextParticles;

      if (this._confettiParticles.length > 0) {
        this._confettiRafId = requestAnimationFrame(animate);
      } else {
        this._confettiRafId = null;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };

    this._confettiRafId = requestAnimationFrame(animate);
  }
}

// Запуск приложения после загрузки DOM
window.addEventListener('DOMContentLoaded', () => {
  new App();
});
