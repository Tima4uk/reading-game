// Кабинет родителя (/parent): статистика двух сыновей, умное повторение и свой словарь семьи

import { sound } from './audio.js?v=47';
import {
  loadLearningStats,
  clearLearningStats,
  computeStreak,
  computeGentleWeeklyStreak,
  getLast7DaysActivity,
  getWeakItems,
  getStrongItems,
  loadCustomWords,
  addCustomWord,
  deleteCustomWord,
  uploadCustomWord,
  syncCustomWordsWithServer
} from './learning-store.js?v=47';
import {
  LIFE_PASSPORT_QUESTS,
  loadLifePassport,
  togglePassportStamp,
  loadPetState,
  getPetStage,
  PET_SPECIES,
  computeDailyQuestState,
  loadDailyQuestClaims
} from './companion.js?v=47';

const PARENT_GATE_KEY = 'reading_game_parent_unlocked';
const CUSTOM_WORD_EMOJIS = ['⭐', '🐱', '🐶', '🦕', '🚀', '🚗', '⚽', '🍕', '🎂', '👨‍👩‍👦', '🧸', '🏠', '🌈', '🎸'];

function escHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const COPY = {
  ru: {
    title: '👨‍👩‍👦 Кабинет родителя',
    gateTitle: 'Вход для родителей',
    gateSub: 'Решите простой пример, чтобы открыть статистику и словарь:',
    gateBtn: 'Открыть',
    gateErr: 'Попробуйте ещё раз',
    tabProgress: '📊 Прогресс',
    tabReview: '🎯 Повторение',
    tabWords: '📝 Свой словарь',
    tabPassport: '🛂 Паспорт',
    dailyDoneBadge: (d, t, claimed) => `🎯 День: ${d}/${t}${claimed ? ' ✓' : ''}`,
    petSummary: (emoji, label, xp) => `${emoji} ${label} · ${xp} XP`,
    passportSummary: (d, t) => `🛂 Паспорт: ${d}/${t}`,
    passportHint: 'Отмечайте выполненные задания в реальной жизни — ребёнок получит штамп в паспорт и +15 XP для питомца:',
    stampedLabel: 'Штамп ✓',
    streakDays: (n) => `🔥 ${n} дн.`,
    weeklyStreak: (w, cur, target) => w > 0 ? `🔥 ${w} нед. · ${cur}/${target} дн.` : `🔥 ${cur}/${target} дн. на нед.`,
    stars: 'Звёзды',
    stickers: 'Наклейки',
    primer: 'Букварь',
    tracing: 'Прописи',
    blends: 'Слоги',
    stories: 'Сказки',
    workbooks: 'Тетради',
    blitz: 'Блиц-рекорд',
    weekTitle: 'Активность за 7 дней',
    modesTitle: 'Любимые разделы',
    modeNames: { letters: 'Буквы', reading: 'Чтение', books: 'Книжки', words: 'Слова', translate: 'Перевод' },
    reviewHint: 'Эти буквы и слова игры автоматически подбирают чаще, чтобы мягко их закрепить:',
    reviewEmpty: 'Ошибок пока нет — отличная работа! ✨',
    strongTitle: 'Получается уверенно:',
    clearStatsBtn: '🗑️ Сбросить статистику ошибок',
    clearStatsDone: '✅ Статистика ошибок очищена',
    errorsCount: (e, acc) => `ошибок: ${e} · точность ${acc}%`,
    kindNames: { letter: 'Буква', word: 'Слово', translate: 'Перевод' },
    cwHint: 'Добавьте свои слова (имена близких, игрушки, слова из школы). Они автоматически озвучатся и появятся в «Слове», «Сетке» и «Переводе».',
    cwEmojiLabel: 'Картинка:',
    cwLevelEasy: '🐣 Лёгкий',
    cwLevelHard: '🚀 Мастер',
    cwAddBtn: '➕ Добавить слово',
    cwEmptyErr: 'Введите хотя бы одно слово (от 2 букв)',
    cwLimitErr: 'Достигнут лимит (60 слов)',
    cwSavedLocal: '💾 Слово добавлено на устройство',
    cwSavedSync: '✅ Слово добавлено и синхронизировано',
    cwListEmpty: 'Пока нет своих слов — добавьте первое выше!',
    syncNote: 'Обновляем облако...'
  },
  pl: {
    title: '👨‍👩‍👦 Panel rodzica',
    gateTitle: 'Strefa rodzica',
    gateSub: 'Rozwiąż proste działanie, aby otworzyć statystyki i słownik:',
    gateBtn: 'Otwórz',
    gateErr: 'Spróbuj jeszcze raz',
    tabProgress: '📊 Postępy',
    tabReview: '🎯 Powtórki',
    tabWords: '📝 Własne słowa',
    tabPassport: '🛂 Paszport',
    dailyDoneBadge: (d, t, claimed) => `🎯 Dzień: ${d}/${t}${claimed ? ' ✓' : ''}`,
    petSummary: (emoji, label, xp) => `${emoji} ${label} · ${xp} XP`,
    passportSummary: (d, t) => `🛂 Paszport: ${d}/${t}`,
    passportHint: 'Zatwierdzaj wykonane zadania w prawdziwym życiu — dziecko otrzyma pieczątkę i +15 XP dla zwierzaka:',
    stampedLabel: 'Pieczątka ✓',
    streakDays: (n) => `🔥 ${n} dni`,
    weeklyStreak: (w, cur, target) => w > 0 ? `🔥 ${w} tyg. · ${cur}/${target} dni` : `🔥 ${cur}/${target} dni w tyg.`,
    stars: 'Gwiazdki',
    stickers: 'Naklejki',
    primer: 'Elementarz',
    tracing: 'Pisanie',
    blends: 'Sylaby',
    stories: 'Bajki',
    workbooks: 'Zeszyty',
    blitz: 'Rekord blitz',
    weekTitle: 'Aktywność (7 dni)',
    modesTitle: 'Ulubione tryby',
    modeNames: { letters: 'Litery', reading: 'Czytanie', books: 'Książki', words: 'Słowa', translate: 'Tłumacz' },
    reviewHint: 'Te litery i słowa pojawiają się w grach częściej, aby je utrwalić:',
    reviewEmpty: 'Brak trudnych słów — świetna robota! ✨',
    strongTitle: 'Idzie świetnie:',
    clearStatsBtn: '🗑️ Wyczyść statystyki błędów',
    clearStatsDone: '✅ Statystyki wyczyszczone',
    errorsCount: (e, acc) => `błędów: ${e} · trafność ${acc}%`,
    kindNames: { letter: 'Litera', word: 'Słowo', translate: 'Tłumaczenie' },
    cwHint: 'Dodaj własne słowa (imiona bliskich, zabawki, słówka ze szkoły). Pojawią się w grach z lektorem.',
    cwEmojiLabel: 'Obrazek:',
    cwLevelEasy: '🐣 Łatwy',
    cwLevelHard: '🚀 Mistrz',
    cwAddBtn: '➕ Dodaj słowo',
    cwEmptyErr: 'Wpisz co najmniej jedno słowo (min. 2 litery)',
    cwLimitErr: 'Osiągnięto limit (60 słów)',
    cwSavedLocal: '💾 Zapisano na urządzeniu',
    cwSavedSync: '✅ Zapisano i zsynchronizowano',
    cwListEmpty: 'Brak własnych słów — dodaj pierwsze powyżej!',
    syncNote: 'Synchronizacja...'
  },
  en: {
    title: '👨‍👩‍👦 Parent Dashboard',
    gateTitle: 'Parent Access',
    gateSub: 'Solve a quick sum to open stats and custom words:',
    gateBtn: 'Unlock',
    gateErr: 'Try again',
    tabProgress: '📊 Progress',
    tabReview: '🎯 Practice',
    tabWords: '📝 Custom Words',
    tabPassport: '🛂 Passport',
    dailyDoneBadge: (d, t, claimed) => `🎯 Today: ${d}/${t}${claimed ? ' ✓' : ''}`,
    petSummary: (emoji, label, xp) => `${emoji} ${label} · ${xp} XP`,
    passportSummary: (d, t) => `🛂 Passport: ${d}/${t}`,
    passportHint: 'Mark completed real-world reading quests — awards a passport stamp and +15 pet XP:',
    stampedLabel: 'Stamped ✓',
    streakDays: (n) => `🔥 ${n}d streak`,
    weeklyStreak: (w, cur, target) => w > 0 ? `🔥 ${w}w · ${cur}/${target}d` : `🔥 ${cur}/${target}d this week`,
    stars: 'Stars',
    stickers: 'Stickers',
    primer: 'Primer',
    tracing: 'Tracing',
    blends: 'Blends',
    stories: 'Stories',
    workbooks: 'Workbooks',
    blitz: 'Blitz best',
    weekTitle: 'Last 7 days activity',
    modesTitle: 'Favorite modes',
    modeNames: { letters: 'Letters', reading: 'Reading', books: 'Books', words: 'Words', translate: 'Translate' },
    reviewHint: 'Games automatically surface these letters & words more often to reinforce them:',
    reviewEmpty: 'No tricky items yet — great job! ✨',
    strongTitle: 'Going strong:',
    clearStatsBtn: '🗑️ Reset mistake stats',
    clearStatsDone: '✅ Mistake stats cleared',
    errorsCount: (e, acc) => `misses: ${e} · accuracy ${acc}%`,
    kindNames: { letter: 'Letter', word: 'Word', translate: 'Translate' },
    cwHint: 'Add your own family words, names, or school vocabulary. They automatically get voiced and appear in Words & Translate.',
    cwEmojiLabel: 'Icon:',
    cwLevelEasy: '🐣 Easy',
    cwLevelHard: '🚀 Master',
    cwAddBtn: '➕ Add word',
    cwEmptyErr: 'Enter at least one word (2+ letters)',
    cwLimitErr: 'Limit reached (60 words)',
    cwSavedLocal: '💾 Saved on this device',
    cwSavedSync: '✅ Saved & synced',
    cwListEmpty: 'No custom words yet — add your first one above!',
    syncNote: 'Syncing...'
  }
};

export class ParentDashboard {
  constructor(app) {
    this.app = app;
    this.activeTab = 'progress';
    this.selectedReviewPlayer = app && app.activePlayerId ? app.activePlayerId : 'player1';
    this.selectedEmoji = '⭐';
    this.selectedLevel = 'easy';
    this.gateA = 6;
    this.gateB = 7;
    this.gateError = false;
    this.cwStatus = { text: '', kind: '' };
    this.reviewStatus = '';
  }

  getCopy() {
    const lang = (this.app && this.app.currentLang) || 'ru';
    return COPY[lang] || COPY.ru;
  }

  isUnlocked() {
    try {
      return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(PARENT_GATE_KEY) === '1';
    } catch (_) {
      return false;
    }
  }

  unlockSession() {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(PARENT_GATE_KEY, '1');
      }
    } catch (_) {}
  }

  open({ skipGate = false } = {}) {
    const modal = document.getElementById('parent-modal');
    if (!modal) return;
    if (skipGate) {
      this.unlockSession();
    }
    this.cwStatus = { text: '', kind: '' };
    this.reviewStatus = '';
    this.gateError = false;

    if (!this.isUnlocked()) {
      this.gateA = 4 + Math.floor(Math.random() * 6);
      this.gateB = 3 + Math.floor(Math.random() * 6);
      this.renderGate(modal);
      modal.classList.remove('hidden');
      const inp = modal.querySelector('#parent-gate-input');
      if (inp) setTimeout(() => inp.focus(), 60);
      return;
    }

    this.renderDashboard(modal);
    modal.classList.remove('hidden');
    this.refreshCloudInBackground();
  }

  close() {
    const modal = document.getElementById('parent-modal');
    if (modal) modal.classList.add('hidden');
  }

  async refreshCloudInBackground() {
    const code = this.app && this.app.syncManager ? this.app.syncManager.getCode() : '';
    if (!code) return;
    await syncCustomWordsWithServer(code);
    const modal = document.getElementById('parent-modal');
    if (modal && !modal.classList.contains('hidden') && this.isUnlocked()) {
      this.renderDashboard(modal);
    }
  }

  renderGate(modal) {
    const copy = this.getCopy();
    modal.innerHTML = `
      <div class="modal-card parent-modal-card parent-gate-card">
        <button class="modal-close-icon" id="parent-close-btn" aria-label="Close">✕</button>
        <h2 class="modal-title">${copy.title}</h2>
        <div class="parent-gate-box">
          <div class="parent-gate-title">${copy.gateTitle}</div>
          <p class="parent-gate-sub">${copy.gateSub}</p>
          <div class="parent-gate-eq">${this.gateA} + ${this.gateB} = ?</div>
          <div class="parent-gate-row">
            <input type="number" inputmode="numeric" id="parent-gate-input" class="parent-gate-input" placeholder="?" />
            <button type="button" class="parent-gate-btn" id="parent-gate-submit">${copy.gateBtn}</button>
          </div>
          <div class="parent-gate-err">${this.gateError ? copy.gateErr : ''}</div>
        </div>
      </div>
    `;

    const closeBtn = modal.querySelector('#parent-close-btn');
    if (closeBtn) closeBtn.addEventListener('click', () => this.close());
    modal.onclick = (e) => {
      if (e.target === modal) this.close();
    };

    const submitGate = () => {
      const inp = modal.querySelector('#parent-gate-input');
      const val = Number(inp ? inp.value : NaN);
      if (val === this.gateA + this.gateB) {
        sound.playSuccess();
        this.unlockSession();
        this.renderDashboard(modal);
        this.refreshCloudInBackground();
      } else {
        sound.playError();
        this.gateError = true;
        this.renderGate(modal);
      }
    };

    const submitBtn = modal.querySelector('#parent-gate-submit');
    const inp = modal.querySelector('#parent-gate-input');
    if (submitBtn) submitBtn.addEventListener('click', submitGate);
    if (inp) {
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') submitGate();
      });
    }
  }

  countWorkbookDone(wbLang) {
    if (!wbLang || typeof wbLang !== 'object') return 0;
    const arrCount = (wbLang.vowelsTapped?.length || 0)
      + (wbLang.onomatTapped?.length || 0)
      + (wbLang.walkedSyllables?.length || 0)
      + (wbLang.sentencesSolved?.length || 0);
    return arrCount;
  }

  buildSonCardHTML(playerId, copy) {
    const profile = (this.app && this.app.profiles && this.app.profiles[playerId]) || {
      id: playerId,
      name: playerId === 'player2' ? 'Игрок 2' : 'Игрок 1',
      avatar: playerId === 'player2' ? '🦁' : '👦',
      stars: 0,
      stickers: [],
      lang: 'ru',
      difficulty: 'easy'
    };
    const prog = this.app && this.app.syncManager
      ? this.app.syncManager.readPlayerProgress(playerId)
      : {};
    const stats = loadLearningStats(playerId);
    const lang = profile.lang || 'ru';
    const flag = lang === 'pl' ? '🇵🇱' : (lang === 'en' ? '🇬🇧' : '🇷🇺');

    const bukvarCount = (prog.bukvarMastered && Array.isArray(prog.bukvarMastered[lang]))
      ? prog.bukvarMastered[lang].length
      : 0;
    const tracedCount = (prog.tracedLetters && Array.isArray(prog.tracedLetters[lang]))
      ? prog.tracedLetters[lang].length
      : 0;
    const blendsCount = Array.isArray(prog.completedBlends) ? prog.completedBlends.length : 0;
    const storiesCount = Array.isArray(prog.completedStories) ? prog.completedStories.length : 0;
    const wbDone = prog.workbooksProgress ? this.countWorkbookDone(prog.workbooksProgress[lang]) : 0;
    const blitzBest = prog.blitzBest || 0;
    const stickerCount = Array.isArray(profile.stickers) ? profile.stickers.length : 0;
    const stickerTotal = this.app && this.app.stickersAlbum ? this.app.stickersAlbum.getTotalCount() : 48;
    const weekly = computeGentleWeeklyStreak(stats.daily);
    const streakLabel = copy.weeklyStreak(weekly.weeks, weekly.currentWeekDays, weekly.targetDays);
    const week = getLast7DaysActivity(stats.daily);
    const pet = loadPetState(playerId);
    const petSpec = PET_SPECIES.find(s => s.id === pet.species) || PET_SPECIES[0];
    const petStage = getPetStage(pet.xp);
    const petLabel = (petStage.label && petStage.label[lang]) || petStage.label.ru;
    const dailyQuest = computeDailyQuestState(stats.daily, loadDailyQuestClaims(playerId), {
      difficulty: profile.difficulty === 'hard' ? 'hard' : 'easy'
    });
    const passportCount = loadLifePassport(playerId).length;
    const maxActs = Math.max(1, ...week.map((d) => Math.max(d.acts, d.stars)));

    const modeTotals = { letters: 0, reading: 0, books: 0, words: 0, translate: 0 };
    for (const dayRec of Object.values(stats.daily || {})) {
      if (!dayRec || !dayRec.modes) continue;
      for (const m of Object.keys(modeTotals)) {
        modeTotals[m] += dayRec.modes[m] || 0;
      }
    }

    return `
      <div class="parent-son-card">
        <div class="parent-son-head">
          <div class="parent-son-id">
            <span class="parent-son-avatar">${escHtml(profile.avatar)}</span>
            <div>
              <div class="parent-son-name">${escHtml(profile.name)}</div>
              <div class="parent-son-meta">${flag} · ${profile.difficulty === 'hard' ? copy.cwLevelHard : copy.cwLevelEasy}</div>
            </div>
          </div>
          <span class="parent-streak-pill ${weekly.currentWeekComplete ? 'is-week-done' : ''}" title="${copy.streakDays(weekly.dailyStreak)}">${streakLabel}</span>
        </div>

        <div class="parent-stat-grid">
          <div class="parent-stat-cell"><span>⭐ ${copy.stars}</span><strong>${profile.stars || 0}</strong></div>
          <div class="parent-stat-cell"><span>🎁 ${copy.stickers}</span><strong>${stickerCount}/${stickerTotal}</strong></div>
          <div class="parent-stat-cell"><span>📕 ${copy.primer}</span><strong>${bukvarCount}</strong></div>
          <div class="parent-stat-cell"><span>✏️ ${copy.tracing}</span><strong>${tracedCount}</strong></div>
          <div class="parent-stat-cell"><span>🚂 ${copy.blends}</span><strong>${blendsCount}</strong></div>
          <div class="parent-stat-cell"><span>📖 ${copy.stories}</span><strong>${storiesCount}</strong></div>
          <div class="parent-stat-cell"><span>📘 ${copy.workbooks}</span><strong>${wbDone}</strong></div>
          <div class="parent-stat-cell"><span>⚡ ${copy.blitz}</span><strong>${blitzBest}</strong></div>
        </div>

        <div class="parent-sub-label">${copy.weekTitle}</div>
        <div class="parent-week-chart">
          ${week.map((d) => {
            const val = Math.max(d.acts, d.stars);
            const hPct = val > 0 ? Math.max(16, Math.round((val / maxActs) * 100)) : 6;
            return `
              <div class="parent-week-col" title="${d.date}: ${val}">
                <div class="parent-week-bar-wrap">
                  <div class="parent-week-bar ${val > 0 ? 'has-val' : ''}" style="height:${hPct}%"></div>
                </div>
                <span class="parent-week-day">${d.dayNum}</span>
              </div>
            `;
          }).join('')}
        </div>

        <div class="parent-mode-pills">
          <span class="parent-mode-pill">${copy.dailyDoneBadge(dailyQuest.doneCount, dailyQuest.total, dailyQuest.claimed)}</span>
          <span class="parent-mode-pill">${copy.petSummary(petSpec.emoji, petLabel, pet.xp)}</span>
          <span class="parent-mode-pill">${copy.passportSummary(passportCount, LIFE_PASSPORT_QUESTS.length)}</span>
        </div>

        <div class="parent-sub-label">${copy.modesTitle}</div>
        <div class="parent-mode-pills">
          ${Object.entries(modeTotals).map(([m, count]) => `
            <span class="parent-mode-pill">${copy.modeNames[m]}: <strong>${count}</strong></span>
          `).join('')}
        </div>
      </div>
    `;
  }

  buildProgressTabHTML(copy) {
    return `
      <div class="parent-son-grid">
        ${this.buildSonCardHTML('player1', copy)}
        ${this.buildSonCardHTML('player2', copy)}
      </div>
    `;
  }

  buildReviewTabHTML(copy) {
    const pid = this.selectedReviewPlayer === 'player2' ? 'player2' : 'player1';
    const p1 = (this.app && this.app.profiles && this.app.profiles.player1) || { avatar: '👦', name: 'Игрок 1' };
    const p2 = (this.app && this.app.profiles && this.app.profiles.player2) || { avatar: '🦁', name: 'Игрок 2' };
    const weak = getWeakItems(pid, { limit: 12 });
    const strong = getStrongItems(pid, { limit: 8 });

    return `
      <div class="parent-player-switch">
        <button type="button" class="parent-player-pill ${pid === 'player1' ? 'active' : ''}" data-rp="player1">${escHtml(p1.avatar)} ${escHtml(p1.name)}</button>
        <button type="button" class="parent-player-pill ${pid === 'player2' ? 'active' : ''}" data-rp="player2">${escHtml(p2.avatar)} ${escHtml(p2.name)}</button>
      </div>

      <p class="parent-tab-hint">${copy.reviewHint}</p>

      <div class="parent-review-list">
        ${weak.length === 0
          ? `<div class="parent-empty-box">${copy.reviewEmpty}</div>`
          : weak.map((w) => `
            <div class="parent-review-row">
              <div class="parent-review-main">
                <span class="parent-review-badge">${escHtml(w.item)}</span>
                <span class="parent-review-meta">${copy.kindNames[w.kind] || w.kind} · ${escHtml(w.lang.toUpperCase())}</span>
              </div>
              <span class="parent-review-stat">${copy.errorsCount(w.err, w.accuracy)}</span>
            </div>
          `).join('')}
      </div>

      ${strong.length > 0 ? `
        <div class="parent-sub-label" style="margin-top:12px">${copy.strongTitle}</div>
        <div class="parent-strong-chips">
          ${strong.map((s) => `<span class="parent-strong-chip">✓ ${escHtml(s.item)} (${s.lang.toUpperCase()})</span>`).join('')}
        </div>
      ` : ''}

      <div class="parent-review-footer">
        <button type="button" class="parent-danger-btn" id="parent-clear-stats">${copy.clearStatsBtn}</button>
        <span class="parent-inline-status">${escHtml(this.reviewStatus)}</span>
      </div>
    `;
  }

  buildCustomWordsTabHTML(copy) {
    const words = loadCustomWords();
    return `
      <p class="parent-tab-hint">${copy.cwHint}</p>

      <div class="parent-cw-form">
        <div class="parent-cw-emojis">
          <span class="parent-cw-lbl">${copy.cwEmojiLabel}</span>
          <div class="parent-emoji-row">
            ${CUSTOM_WORD_EMOJIS.map((em) => `
              <button type="button" class="parent-emoji-btn ${this.selectedEmoji === em ? 'active' : ''}" data-cw-emoji="${em}">${em}</button>
            `).join('')}
          </div>
        </div>

        <div class="parent-cw-inputs">
          <input type="text" id="cw-input-ru" class="parent-cw-input" maxlength="24" placeholder="🇷🇺 RU (напр. ДИНОЗАВР)" />
          <input type="text" id="cw-input-pl" class="parent-cw-input" maxlength="24" placeholder="🇵🇱 PL (np. DINOZAUR)" />
          <input type="text" id="cw-input-en" class="parent-cw-input" maxlength="24" placeholder="🇬🇧 EN (e.g. DINOSAUR)" />
        </div>

        <div class="parent-cw-actions">
          <div class="parent-cw-levels">
            <button type="button" class="parent-lvl-btn ${this.selectedLevel === 'easy' ? 'active' : ''}" data-cw-lvl="easy">${copy.cwLevelEasy}</button>
            <button type="button" class="parent-lvl-btn ${this.selectedLevel === 'hard' ? 'active' : ''}" data-cw-lvl="hard">${copy.cwLevelHard}</button>
          </div>
          <button type="button" class="parent-add-btn" id="cw-add-btn">${copy.cwAddBtn}</button>
        </div>

        <div class="parent-cw-status ${this.cwStatus.kind}">${escHtml(this.cwStatus.text)}</div>
      </div>

      <div class="parent-cw-list" id="parent-cw-list">
        ${words.length === 0
          ? `<div class="parent-empty-box">${copy.cwListEmpty}</div>`
          : words.map((w) => {
            const parts = [
              w.ru ? `🇷🇺 ${escHtml(w.ru)}` : '',
              w.pl ? `🇵🇱 ${escHtml(w.pl)}` : '',
              w.en ? `🇬🇧 ${escHtml(w.en)}` : ''
            ].filter(Boolean).join(' · ');
            return `
              <div class="parent-cw-item">
                <span class="parent-cw-emoji">${escHtml(w.emoji || '⭐')}</span>
                <div class="parent-cw-info">
                  <div class="parent-cw-words">${parts}</div>
                  <div class="parent-cw-lvl">${w.level === 'hard' ? copy.cwLevelHard : copy.cwLevelEasy}</div>
                </div>
                <div class="parent-cw-item-btns">
                  <button type="button" class="vp-clip-btn" data-cw-act="speak" data-cw-id="${escHtml(w.id)}" title="🔊">🔊</button>
                  <button type="button" class="vp-clip-btn" data-cw-act="delete" data-cw-id="${escHtml(w.id)}" title="🗑️">🗑️</button>
                </div>
              </div>
            `;
          }).join('')}
      </div>
    `;
  }

  buildPassportTabHTML(copy) {
    const lang = (this.app && this.app.currentLang) || 'ru';
    const pid = this.selectedReviewPlayer === 'player2' ? 'player2' : 'player1';
    const p1 = (this.app && this.app.profiles && this.app.profiles.player1) || { avatar: '👦', name: 'Игрок 1' };
    const p2 = (this.app && this.app.profiles && this.app.profiles.player2) || { avatar: '🦁', name: 'Игрок 2' };
    const stampedSet = new Set(loadLifePassport(pid));

    return `
      <div class="parent-review-players">
        <button type="button" class="parent-player-pill ${pid === 'player1' ? 'active' : ''}" data-rp="player1">${escHtml(p1.avatar)} ${escHtml(p1.name)}</button>
        <button type="button" class="parent-player-pill ${pid === 'player2' ? 'active' : ''}" data-rp="player2">${escHtml(p2.avatar)} ${escHtml(p2.name)}</button>
      </div>
      <p class="parent-tab-hint">${copy.passportHint}</p>
      <div class="parent-passport-list">
        ${LIFE_PASSPORT_QUESTS.map((q) => {
          const isStamped = stampedSet.has(q.id);
          return `
            <button type="button" class="parent-passport-item ${isStamped ? 'is-stamped' : ''}" data-pp-id="${q.id}">
              <span class="parent-passport-emoji">${q.emoji}</span>
              <div class="parent-passport-info">
                <div class="parent-passport-title">${escHtml(q.title[lang] || q.title.ru)}</div>
                <div class="parent-passport-hint">${escHtml(q.hint[lang] || q.hint.ru)}</div>
              </div>
              <span class="parent-passport-check">${isStamped ? copy.stampedLabel : '○'}</span>
            </button>
          `;
        }).join('')}
      </div>
    `;
  }

  renderDashboard(modal) {
    const copy = this.getCopy();
    let bodyHTML = '';
    if (this.activeTab === 'progress') bodyHTML = this.buildProgressTabHTML(copy);
    else if (this.activeTab === 'review') bodyHTML = this.buildReviewTabHTML(copy);
    else if (this.activeTab === 'passport') bodyHTML = this.buildPassportTabHTML(copy);
    else bodyHTML = this.buildCustomWordsTabHTML(copy);

    modal.innerHTML = `
      <div class="modal-card parent-modal-card">
        <button class="modal-close-icon" id="parent-close-btn" aria-label="Close">✕</button>
        <h2 class="modal-title">${copy.title}</h2>
        <div class="parent-tabs">
          <button type="button" class="parent-tab-btn ${this.activeTab === 'progress' ? 'active' : ''}" data-ptab="progress">${copy.tabProgress}</button>
          <button type="button" class="parent-tab-btn ${this.activeTab === 'review' ? 'active' : ''}" data-ptab="review">${copy.tabReview}</button>
          <button type="button" class="parent-tab-btn ${this.activeTab === 'passport' ? 'active' : ''}" data-ptab="passport">${copy.tabPassport}</button>
          <button type="button" class="parent-tab-btn ${this.activeTab === 'words' ? 'active' : ''}" data-ptab="words">${copy.tabWords}</button>
        </div>
        <div class="parent-body">${bodyHTML}</div>
      </div>
    `;

    const closeBtn = modal.querySelector('#parent-close-btn');
    if (closeBtn) closeBtn.addEventListener('click', () => this.close());
    modal.onclick = (e) => {
      if (e.target === modal) this.close();
    };

    modal.querySelectorAll('.parent-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.playLetterClick();
        this.activeTab = btn.dataset.ptab || 'progress';
        this.cwStatus = { text: '', kind: '' };
        this.reviewStatus = '';
        this.renderDashboard(modal);
      });
    });

    modal.querySelectorAll('.parent-player-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.playLetterClick();
        this.selectedReviewPlayer = btn.dataset.rp === 'player2' ? 'player2' : 'player1';
        this.reviewStatus = '';
        this.renderDashboard(modal);
      });
    });

    const clearStatsBtn = modal.querySelector('#parent-clear-stats');
    if (clearStatsBtn) {
      clearStatsBtn.addEventListener('click', () => {
        sound.playLetterClick();
        clearLearningStats(this.selectedReviewPlayer);
        this.reviewStatus = copy.clearStatsDone;
        this.renderDashboard(modal);
      });
    }

    modal.querySelectorAll('.parent-passport-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const qid = btn.dataset.ppId;
        const pid = this.selectedReviewPlayer === 'player2' ? 'player2' : 'player1';
        const res = togglePassportStamp(qid, pid);
        if (res.stamped) sound.playSuccess();
        else sound.playLetterClick();
        if (this.app && typeof this.app.updatePetBadge === 'function') {
          this.app.updatePetBadge();
        }
        this.renderDashboard(modal);
      });
    });

    modal.querySelectorAll('.parent-emoji-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.playLetterClick();
        this.selectedEmoji = btn.dataset.cwEmoji || '⭐';
        modal.querySelectorAll('.parent-emoji-btn').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    modal.querySelectorAll('.parent-lvl-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.playLetterClick();
        this.selectedLevel = btn.dataset.cwLvl === 'hard' ? 'hard' : 'easy';
        modal.querySelectorAll('.parent-lvl-btn').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    const addBtn = modal.querySelector('#cw-add-btn');
    if (addBtn) {
      addBtn.addEventListener('click', async () => {
        const ruEl = modal.querySelector('#cw-input-ru');
        const plEl = modal.querySelector('#cw-input-pl');
        const enEl = modal.querySelector('#cw-input-en');
        const existingCount = loadCustomWords().length;
        const added = addCustomWord({
          emoji: this.selectedEmoji,
          ru: ruEl ? ruEl.value : '',
          pl: plEl ? plEl.value : '',
          en: enEl ? enEl.value : '',
          level: this.selectedLevel
        });
        if (!added) {
          sound.playError();
          this.cwStatus = {
            text: existingCount >= 60 ? copy.cwLimitErr : copy.cwEmptyErr,
            kind: 'is-err'
          };
          this.renderDashboard(modal);
          return;
        }
        sound.playSuccess();
        const code = this.app && this.app.syncManager ? this.app.syncManager.getCode() : '';
        if (code) {
          const uploaded = await uploadCustomWord(code, added);
          this.cwStatus = { text: uploaded ? copy.cwSavedSync : copy.cwSavedLocal, kind: 'is-ok' };
        } else {
          this.cwStatus = { text: copy.cwSavedLocal, kind: 'is-ok' };
        }
        this.renderDashboard(modal);
      });
    }

    const cwList = modal.querySelector('#parent-cw-list');
    if (cwList) {
      cwList.addEventListener('click', async (e) => {
        const btn = e.target.closest('button[data-cw-act]');
        if (!btn) return;
        const act = btn.dataset.cwAct;
        const id = btn.dataset.cwId;
        const item = loadCustomWords().find((w) => w.id === id);
        if (act === 'speak' && item) {
          const speakLang = item[this.app.currentLang] ? this.app.currentLang : (item.ru ? 'ru' : (item.pl ? 'pl' : 'en'));
          if (item[speakLang]) sound.speakWord(item[speakLang], speakLang);
        } else if (act === 'delete' && id) {
          sound.playLetterClick();
          const code = this.app && this.app.syncManager ? this.app.syncManager.getCode() : '';
          await deleteCustomWord(id, code);
          this.renderDashboard(modal);
        }
      });
    }
  }
}
