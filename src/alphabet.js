// Модуль «Буквы» (для 4–6 лет): Букварь, Прописи, Собери букву, Где буква?, Буквы-шалунишки
import { shuffleArray } from './data.js?v=49';
import { sound } from './audio.js?v=49';
import { LetterPuzzleGame } from './letter-puzzle.js?v=49';
import { getLetterLesson, BUKVAR_STAGES, getOrderedAlphabetData, filterLettersByBukvar } from './letter-lessons.js?v=49';
import { PHONICS_DIGRAPHS, getLetterPhonics, getDigraphPhonics } from './phonics.js?v=49';
import { PracticeLabGame } from './practice-lab.js?v=49';
import { LetterTracer } from './letter-tracer.js?v=49';
import { recordAttempt, pickSmartCandidate } from './learning-store.js?v=49';
import { getActivePlayerId } from './player-context.js?v=49';
import { addPetXp } from './companion.js?v=49';

export class AlphabetGame {
  constructor(options = {}) {
    this.container = options.container;
    this.lang = options.lang || 'ru';
    this.onStarEarned = options.onStarEarned || (() => {});
    this.onWinEffect = options.onWinEffect || (() => {});

    this.subMode = 'explore'; // 'explore' | 'trace' | 'puzzle' | 'quiz' | 'mirror'
    this.orderMode = 'bukvar'; // 'bukvar' | 'alphabet'
    this.phonicsMode = true; // true = чистый звук (фонема), false = название буквы
    this.masteredLetters = this.loadMasteredLetters(this.lang);
    this.selectedLetterItem = null;
    this.selectedDigraph = null;
    this.currentLesson = null;
    this.lessonState = null;

    // Состояние викторины (Quiz)
    this.quizTarget = null;
    this.quizOptions = [];
    this.quizAnswered = false;
    this.usedQuizLetters = new Set();
    this.lastQuizLetter = null;

    // Конструктор букв и тренажёры (Прописи, Шалунишки)
    this.practiceGame = null;
    this.modalTracer = null;
    this.puzzleGame = null;
    this.quizTimer = null;
    this.speakTimer = null;
  }

  getActivePlayerId() {
    return getActivePlayerId();
  }

  getMasteredStorageKey(lang = this.lang, playerId = this.getActivePlayerId()) {
    return `reading_game_${playerId}_bukvar_mastered_${lang}`;
  }

  getLetterStepsStorageKey(lang = this.lang, playerId = this.getActivePlayerId()) {
    return `reading_game_${playerId}_letter_steps_${lang}`;
  }

  loadLetterStepsMap(lang = this.lang) {
    try {
      const raw = localStorage.getItem(this.getLetterStepsStorageKey(lang));
      const parsed = raw ? JSON.parse(raw) : {};
      return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  saveLetterStepsMap(map, lang = this.lang) {
    try {
      localStorage.setItem(this.getLetterStepsStorageKey(lang), JSON.stringify(map || {}));
      if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('slovo-local-progress', {
          detail: { source: 'alphabet-steps', lang }
        }));
      }
    } catch (_) {}
  }

  loadCompletedStepsForLetter(letter, lang = this.lang) {
    if (!letter) return new Set();
    const map = this.loadLetterStepsMap(lang);
    const arr = map[String(letter).toUpperCase()];
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  }

  saveCompletedStepsForLetter(letter, stepSet, lang = this.lang) {
    if (!letter) return;
    const upper = String(letter).toUpperCase();
    const map = this.loadLetterStepsMap(lang);
    map[upper] = [...stepSet];
    this.saveLetterStepsMap(map, lang);
  }

  buildLessonSteps(lesson) {
    if (!lesson) return [];
    const steps = [
      { id: 'intro', icon: '📖', isExercise: false, label: { ru: 'Комикс и слова', pl: 'Komiks i słowa', en: 'Story & Words' } }
    ];
    if (Array.isArray(lesson.syllables) && lesson.syllables.length > 0) {
      steps.push({ id: 'syllables', icon: '👣', isExercise: true, label: { ru: 'Слоги', pl: 'Sylaby', en: 'Syllables' } });
    }
    steps.push({ id: 'trace', icon: '✏️', isExercise: true, label: { ru: 'Прописи', pl: 'Pisanie', en: 'Tracing' } });
    if (lesson.targetBubblesCount > 0) {
      steps.push({ id: 'detective', icon: '🔎', isExercise: true, label: { ru: 'Сыщик', pl: 'Detektyw', en: 'Detective' } });
    }
    if (lesson.targetWordsCount > 0) {
      steps.push({ id: 'words', icon: '🎯', isExercise: true, label: { ru: 'Слова', pl: 'Słowa', en: 'Words' } });
    }
    if (Array.isArray(lesson.positionRounds) && lesson.positionRounds.length > 0) {
      steps.push({ id: 'pos', icon: '🚂', isExercise: true, label: { ru: 'Где буква?', pl: 'Gdzie litera?', en: 'Position' } });
    }
    if (Array.isArray(lesson.missingLetterRounds) && lesson.missingLetterRounds.length > 0) {
      steps.push({ id: 'missing', icon: '🧩', isExercise: true, label: { ru: 'Почини слово', pl: 'Napraw słowo', en: 'Fix Word' } });
    }
    return steps;
  }

  loadMasteredLetters(lang = this.lang) {
    try {
      const raw = localStorage.getItem(this.getMasteredStorageKey(lang));
      const parsed = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(parsed) ? parsed.map(ch => String(ch).toUpperCase()) : []);
    } catch (_) {
      return new Set();
    }
  }

  saveMasteredLetters() {
    try {
      localStorage.setItem(this.getMasteredStorageKey(this.lang), JSON.stringify([...this.masteredLetters]));
      if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('slovo-local-progress', {
          detail: { source: 'alphabet', lang: this.lang }
        }));
      }
    } catch (_) {}
  }

  markLetterMastered(letter) {
    if (!letter) return false;
    const upper = String(letter).toUpperCase();
    if (this.masteredLetters.has(upper)) return false;
    this.masteredLetters.add(upper);
    this.saveMasteredLetters();
    return true;
  }

  getActiveAlphabetList() {
    return getOrderedAlphabetData(this.lang, this.orderMode);
  }

  speakReadableText(rawText) {
    if (!rawText) return;
    const cleanedForSpeech = String(rawText).replace(/-/g, '').trim();
    const lettersOnly = cleanedForSpeech.replace(/[!?.…,\s—]/g, '').toUpperCase();
    if (lettersOnly.length >= 1 && new Set(lettersOnly.split('')).size === 1) {
      const ch = lettersOnly[0];
      if (ch === 'Ъ' || ch === 'Ь') {
        sound.speakLetter(ch, this.lang);
      } else {
        sound.speakPhoneme(ch, this.lang);
      }
      return;
    }
    const plainWord = cleanedForSpeech.replace(/[!?.…]/g, '');
    if (!plainWord.includes(' ')) {
      sound.speakWord(plainWord, this.lang);
    } else {
      sound.speakPhrase(cleanedForSpeech, this.lang);
    }
  }

  destroyModalTracer() {
    if (this.modalTracer) {
      this.modalTracer.destroy();
      this.modalTracer = null;
    }
  }

  stop() {
    this.destroyModalTracer();
    if (this.quizTimer) {
      clearTimeout(this.quizTimer);
      this.quizTimer = null;
    }
    if (this.speakTimer) {
      clearTimeout(this.speakTimer);
      this.speakTimer = null;
    }
    if (this.lessonVictoryTimer) {
      clearTimeout(this.lessonVictoryTimer);
      this.lessonVictoryTimer = null;
    }
    if (this.practiceGame && this.practiceGame.stop) {
      this.practiceGame.stop();
    }
    if (this.puzzleGame && this.puzzleGame.destroy) {
      this.puzzleGame.destroy();
    }
  }

  setLanguage(lang) {
    this.stop();
    if (this.lang !== lang) {
      this.lang = lang;
      this.masteredLetters = this.loadMasteredLetters(lang);
      this.usedQuizLetters.clear();
      this.lastQuizLetter = null;
    }
    this.selectedLetterItem = null;
    this.selectedDigraph = null;
    if (this.subMode === 'trace' || this.subMode === 'mirror') {
      this.startPracticeTool(this.subMode);
    } else if (this.subMode === 'quiz') {
      this.startNewQuizRound();
    } else if (this.subMode === 'puzzle') {
      this.startPuzzleMode();
    } else {
      this.render();
    }
  }

  start() {
    this.stop();
    this.masteredLetters = this.loadMasteredLetters(this.lang);
    this.selectedLetterItem = null;
    this.selectedDigraph = null;
    if (this.subMode === 'trace' || this.subMode === 'mirror') {
      this.startPracticeTool(this.subMode);
    } else if (this.subMode === 'quiz') {
      this.startNewQuizRound();
    } else if (this.subMode === 'puzzle') {
      this.startPuzzleMode();
    } else {
      this.render();
    }
  }

  switchSubMode(mode) {
    this.stop();
    sound.stopSpeech();
    this.subMode = mode;
    sound.playLetterClick();
    if (mode === 'trace' || mode === 'mirror') {
      this.startPracticeTool(mode);
    } else if (mode === 'quiz') {
      this.startNewQuizRound();
    } else if (mode === 'puzzle') {
      this.startPuzzleMode();
    } else {
      this.render();
    }
  }

  startPracticeTool(toolMode) {
    this.render();
    const contentArea = this.container.querySelector('#ab-content-area');
    if (contentArea) {
      if (!this.practiceGame) {
        this.practiceGame = new PracticeLabGame({
          container: contentArea,
          lang: this.lang,
          showTabs: false,
          initialMode: toolMode,
          onStarEarned: this.onStarEarned,
          onWinEffect: this.onWinEffect
        });
        this.practiceGame.start();
      } else {
        this.practiceGame.container = contentArea;
        if (this.practiceGame.lang !== this.lang) {
          this.practiceGame.gameMode = toolMode;
          this.practiceGame.setLanguage(this.lang);
        } else {
          this.practiceGame.openMode(toolMode);
        }
      }
    }
  }

  startPuzzleMode() {
    this.render();
    const contentArea = this.container.querySelector('#ab-content-area');
    if (contentArea) {
      if (!this.puzzleGame || this.puzzleGame.lang !== this.lang) {
        if (this.puzzleGame && this.puzzleGame.destroy) {
          this.puzzleGame.destroy();
        }
        this.puzzleGame = new LetterPuzzleGame({
          container: contentArea,
          lang: this.lang,
          onStarEarned: this.onStarEarned,
          onWinEffect: this.onWinEffect
        });
        this.puzzleGame.start();
      } else {
        this.puzzleGame.container = contentArea;
        this.puzzleGame.loadPuzzle();
      }
    }
  }

  render() {
    const isRu = this.lang === 'ru';
    const isPl = this.lang === 'pl';
    const data = this.getActiveAlphabetList();

    const exploreTab = isRu ? 'Букварь' : (isPl ? 'Elementarz' : 'Primer');
    const traceTab = isRu ? 'Прописи' : (isPl ? 'Pisanie' : 'Tracing');
    const puzzleTab = isRu ? 'Собери букву' : (isPl ? 'Złóż literkę' : 'Build Letter');
    const quizTab = isRu ? 'Где буква?' : (isPl ? 'Gdzie litera?' : 'Find Letter');
    const mirrorTab = isRu ? 'Шалунишки' : (isPl ? 'Lustrzane' : 'Mirror Fix');

    this.container.innerHTML = `
      <div class="ab-wrapper">
        <!-- Переключатель режимов раздела Буквы -->
        <div class="ab-subnav">
          <button class="ab-subnav-btn ${this.subMode === 'explore' ? 'active' : ''}" id="ab-btn-explore">
            📕 ${exploreTab}
          </button>
          <button class="ab-subnav-btn ${this.subMode === 'trace' ? 'active' : ''}" id="ab-btn-trace">
            ✏️ ${traceTab}
          </button>
          <button class="ab-subnav-btn ${this.subMode === 'puzzle' ? 'active' : ''}" id="ab-btn-puzzle">
            🧩 ${puzzleTab}
          </button>
          <button class="ab-subnav-btn ${this.subMode === 'quiz' ? 'active' : ''}" id="ab-btn-quiz">
            🎯 ${quizTab}
          </button>
          <button class="ab-subnav-btn ${this.subMode === 'mirror' ? 'active' : ''}" id="ab-btn-mirror">
            🪞 ${mirrorTab}
          </button>
        </div>

        <!-- Контент режима -->
        <div class="ab-content" id="ab-content-area">
          ${this.subMode === 'explore' 
            ? this.renderExploreHTML(data) 
            : (this.subMode === 'quiz' ? this.renderQuizHTML() : '')}
        </div>

        <!-- Большое модальное окно для детального просмотра буквы или диграфа -->
        <div class="ab-card-modal ${(this.selectedLetterItem || this.selectedDigraph) ? '' : 'hidden'}" id="ab-modal">
          ${this.selectedLetterItem
            ? this.renderLetterModalContent(this.selectedLetterItem)
            : (this.selectedDigraph ? this.renderDigraphModalContent(this.selectedDigraph) : '')}
        </div>
      </div>
    `;

    this.attachEvents();
  }

  renderLetterCardHTML(item, index) {
    const ph = getLetterPhonics(item.letter, this.lang);
    const isMastered = this.masteredLetters.has(item.letter.toUpperCase());
    return `
      <button class="ab-letter-card sound-${item.soundType} ${isMastered ? 'is-mastered' : ''}" data-index="${index}">
        <span class="ab-card-step">#${item.stepNumber}</span>
        ${isMastered ? '<span class="ab-card-done" title="✓">✓</span>' : ''}
        <span class="ab-card-letter">${item.letter}</span>
        <span class="ab-card-emoji">${item.emoji}</span>
        ${ph ? `<span class="ab-card-phoneme">${ph.soundLabel}</span>` : ''}
      </button>
    `;
  }

  // ==========================================
  // РЕЖИМ 1: Букварь по методике (по ступеням + Phonics + Диграфы)
  // ==========================================
  renderExploreHTML(data) {
    const isRu = this.lang === 'ru';
    const isPl = this.lang === 'pl';

    const orderBukvarLabel = isRu
      ? '📕 По методике Букваря (шаг за шагом)'
      : (isPl ? '📕 Kolejność Elementarza (krok po kroku)' : '📕 Primer Order (Step by Step)');
    const orderAlphabetLabel = isRu
      ? '🔤 По алфавиту (А–Я)'
      : (isPl ? '🔤 Alfabetycznie (A–Ż)' : '🔤 Alphabetical (A–Z)');

    const phonicsLabel = isRu ? '🗣️ Звуки (фонемы)' : (isPl ? '🗣️ Głoski (dźwięki)' : '🗣️ Sounds (Phonics)');
    const namesLabel = isRu ? '🔤 Названия букв' : (isPl ? '🔤 Nazwy liter' : '🔤 Letter Names');

    const totalCount = data.length;
    const masteredCount = data.filter(item => this.masteredLetters.has(item.letter.toUpperCase())).length;
    const progressPct = totalCount > 0 ? Math.round((masteredCount / totalCount) * 100) : 0;
    const progressLabel = isRu
      ? `Пройдено шагов Букваря: <strong>${masteredCount}</strong> из <strong>${totalCount}</strong> ⭐`
      : (isPl
        ? `Ukończone kroki Elementarza: <strong>${masteredCount}</strong> z <strong>${totalCount}</strong> ⭐`
        : `Primer steps completed: <strong>${masteredCount}</strong> of <strong>${totalCount}</strong> ⭐`);

    const milestoneHeader = isRu
      ? '📖 Читаем сами после этой ступени:'
      : (isPl ? '📖 Czytamy sami po tym etapie:' : '📖 Read on your own after this stage:');

    const digraphsTitle = isRu
      ? '✨ Буквосочетания и особые звуки (как карточки Phonics)'
      : (isPl ? '✨ Dwuznaki i połączenia (karty Phonics)' : '✨ Phonics Digraphs & Teams (Science of Reading)');
    const digraphs = PHONICS_DIGRAPHS[this.lang] || [];

    let gridHTML = '';
    if (this.orderMode === 'bukvar') {
      const stages = BUKVAR_STAGES[this.lang] || BUKVAR_STAGES.ru;
      const indexByLetter = new Map(data.map((item, idx) => [item.letter.toUpperCase(), idx]));
      const stageRows = stages.map((stage, idx) => {
        const stageItems = stage.letters
          .map(l => {
            const foundIdx = indexByLetter.get(l.toUpperCase());
            return foundIdx !== undefined ? { item: data[foundIdx], index: foundIdx } : null;
          })
          .filter(Boolean);
        const stageMastered = stageItems.filter(entry =>
          this.masteredLetters.has(entry.item.letter.toUpperCase())
        ).length;
        const isStageComplete = stageItems.length > 0 && stageMastered >= stageItems.length;
        return { stage, idx, stageItems, stageMastered, isStageComplete };
      });

      const firstIncomplete = stageRows.findIndex(r => !r.isStageComplete);
      const currentStageIdx = firstIncomplete === -1 ? Math.max(0, stageRows.length - 1) : firstIncomplete;
      const trailTitle = isRu
        ? '🗺️ Тропинка Букваря'
        : (isPl ? '🗺️ Ścieżka Elementarza' : '🗺️ Primer Learning Path');

      gridHTML = `
        <div class="bukvar-trail-card">
          <div class="bukvar-trail-title">${trailTitle}</div>
          <div class="bukvar-trail-track">
            ${stageRows.map((row, idx) => {
              const cls = row.isStageComplete
                ? 'is-done'
                : (idx === currentStageIdx ? 'is-current' : 'is-upcoming');
              const nodeIcon = row.isStageComplete ? '✓' : String(idx + 1);
              return `
                ${idx > 0 ? `<span class="bukvar-trail-connector ${row.isStageComplete || idx <= currentStageIdx ? 'is-active' : ''}" aria-hidden="true"></span>` : ''}
                <button type="button"
                        class="bukvar-trail-node ${cls}"
                        data-stage-target="${row.stage.id}"
                        title="${row.stage.title}">
                  <span class="bukvar-trail-circle">${nodeIcon}</span>
                  <span class="bukvar-trail-label">${row.stageMastered}/${row.stageItems.length}</span>
                </button>
              `;
            }).join('')}
          </div>
        </div>
        <div class="bukvar-stages-list">
          ${stageRows.map(({ stage, idx, stageItems, stageMastered, isStageComplete }) => {
            const isCurrent = idx === currentStageIdx && !isStageComplete;
            return `
              <section class="bukvar-stage-card ${isStageComplete ? 'stage-completed' : ''} ${isCurrent ? 'stage-current' : ''}" data-stage-id="${stage.id}">
                <div class="bukvar-stage-header">
                  <div class="bukvar-stage-meta">
                    <span class="bukvar-stage-badge">${stage.badge}</span>
                    <h3 class="bukvar-stage-title">${stage.title}</h3>
                    <p class="bukvar-stage-goal">${stage.goal}</p>
                  </div>
                  <div class="bukvar-stage-counter">${stageMastered}/${stageItems.length} ✓</div>
                </div>

                <div class="ab-grid bukvar-stage-grid">
                  ${stageItems.map(entry => this.renderLetterCardHTML(entry.item, entry.index)).join('')}
                </div>

                ${stage.milestones && stage.milestones.length ? `
                  <div class="bukvar-milestone-box">
                    <div class="bukvar-milestone-title">${milestoneHeader}</div>
                    <div class="bukvar-milestone-chips">
                      ${stage.milestones.map(ms => `
                        <button class="bukvar-milestone-chip" data-read="${ms}">
                          <span>${ms}</span>
                          <span class="bukvar-chip-audio">🔊</span>
                        </button>
                      `).join('')}
                    </div>
                  </div>
                ` : ''}
              </section>
            `;
          }).join('')}
        </div>
      `;
    } else {
      gridHTML = `
        <div class="ab-grid">
          ${data.map((item, index) => this.renderLetterCardHTML(item, index)).join('')}
        </div>
      `;
    }

    return `
      <div class="ab-controls-bar">
        <div class="ab-order-toggle" role="group" aria-label="Order mode">
          <button class="ab-order-btn ${this.orderMode === 'bukvar' ? 'active' : ''}" id="ab-order-bukvar">${orderBukvarLabel}</button>
          <button class="ab-order-btn ${this.orderMode === 'alphabet' ? 'active' : ''}" id="ab-order-alphabet">${orderAlphabetLabel}</button>
        </div>

        <div class="ab-sound-toggle" role="group" aria-label="Phonics sound mode">
          <button class="ab-sound-btn ${this.phonicsMode ? 'active' : ''}" id="ab-mode-phonics">${phonicsLabel}</button>
          <button class="ab-sound-btn ${!this.phonicsMode ? 'active' : ''}" id="ab-mode-names">${namesLabel}</button>
        </div>

        <div class="bukvar-progress-card">
          <div class="bukvar-progress-label">${progressLabel}</div>
          <div class="bukvar-progress-bar">
            <div class="bukvar-progress-fill" style="width: ${progressPct}%"></div>
          </div>
        </div>
      </div>

      ${gridHTML}

      ${digraphs.length ? `
        <div class="ab-digraphs-section">
          <div class="ab-digraphs-title">${digraphsTitle}</div>
          <div class="ab-digraphs-grid">
            ${digraphs.map(dg => `
              <button class="ab-digraph-card" data-code="${dg.code}">
                <span class="ab-digraph-code">${dg.code}</span>
                <span class="ab-digraph-sound">${dg.soundLabel}</span>
                <span class="ab-digraph-word">${dg.emoji} ${dg.word}</span>
              </button>
            `).join('')}
          </div>
        </div>
      ` : ''}
    `;
  }

  renderMissingWordHTML(roundObj, revealed = false) {
    if (!roundObj) return '';
    return roundObj.word
      .split('')
      .map((ch, idx) => {
        if (idx === roundObj.maskIndex) {
          return revealed
            ? `<span class="primer-word-hl">${ch}</span>`
            : `<span class="primer-missing-slot">?</span>`;
        }
        return ch;
      })
      .join('');
  }

  renderPosBodyHTML(lesson, state) {
    const isRu = this.lang === 'ru';
    const isPl = this.lang === 'pl';
    const rounds = lesson.positionRounds || [];
    if (state.posRewarded || state.posRoundIdx >= rounds.length) {
      const doneMsg = isRu ? '🎉 Отлично! Все позиции найдены!' : (isPl ? '🎉 Brawo! Wszystkie pozycje znalezione!' : '🎉 Great! All positions found!');
      return `<div class="primer-mini-done">${doneMsg}</div>`;
    }
    const r = rounds[state.posRoundIdx];
    const labels = isRu
      ? { start: '🚂 В начале', middle: '🚃 В середине', end: '🚋 В конце' }
      : (isPl
        ? { start: '🚂 Na początku', middle: '🚃 W środku', end: '🚋 Na końcu' }
        : { start: '🚂 Beginning', middle: '🚃 Middle', end: '🚋 End' });
    return `
      <button class="primer-pos-word-card" id="primer-pos-word-speak" data-word="${r.word}">
        <span class="primer-pos-emoji">${r.emoji}</span>
        <span class="primer-pos-word">${r.word}</span>
        <span class="primer-pos-audio">🔊</span>
      </button>
      <div class="primer-pos-btns">
        <button class="primer-pos-btn" data-pos="start">${labels.start}</button>
        <button class="primer-pos-btn" data-pos="middle">${labels.middle}</button>
        <button class="primer-pos-btn" data-pos="end">${labels.end}</button>
      </div>
    `;
  }

  renderMissingBodyHTML(lesson, state) {
    const isRu = this.lang === 'ru';
    const isPl = this.lang === 'pl';
    const rounds = lesson.missingLetterRounds || [];
    if (state.missingRewarded || state.missingRoundIdx >= rounds.length) {
      const doneMsg = isRu ? '🎉 Супер! Все слова починены!' : (isPl ? '🎉 Super! Wszystkie słowa naprawione!' : '🎉 Awesome! All words fixed!');
      return `<div class="primer-mini-done">${doneMsg}</div>`;
    }
    const r = rounds[state.missingRoundIdx];
    return `
      <button class="primer-missing-card" id="primer-missing-word-speak" data-word="${r.word}">
        <span class="primer-missing-emoji">${r.emoji}</span>
        <span class="primer-missing-word" id="primer-missing-word">${this.renderMissingWordHTML(r, false)}</span>
        <span class="primer-pos-audio">🔊</span>
      </button>
      <div class="primer-missing-options">
        ${r.options.map(opt => `
          <button class="primer-missing-btn" data-letter="${opt}">${opt}</button>
        `).join('')}
      </div>
    `;
  }

  getLessonExerciseSteps(steps = this.lessonSteps) {
    return (steps || []).filter(s => s.isExercise);
  }

  getMaxUnlockedStepIdx(steps = this.lessonSteps, state = this.lessonState) {
    if (!steps || steps.length === 0) return 0;
    if (this.currentLesson && this.masteredLetters.has(this.currentLesson.letter.toUpperCase())) {
      return steps.length - 1;
    }
    const done = (state && state.completedSteps) ? state.completedSteps : new Set();
    for (let i = 0; i < steps.length; i++) {
      if (!done.has(steps[i].id)) {
        return i;
      }
    }
    return steps.length - 1;
  }

  renderActiveStepHTML(lesson, state, step) {
    if (!step) return '';
    const isRu = this.lang === 'ru';
    const isPl = this.lang === 'pl';
    const phonics = getLetterPhonics(lesson.letter, this.lang);
    const speakText = isRu ? 'Буква' : (isPl ? 'Litera' : 'Letter');
    const tipTitle = isRu ? 'Совет логопеда:' : (isPl ? 'Wskazówka logopedy:' : 'Speech tip:');

    const highlightLetterInWord = (word, targetLetter, isFound) => {
      if (!isFound) return word;
      return word
        .split('')
        .map(ch => ch.toUpperCase() === targetLetter.toUpperCase()
          ? `<span class="primer-word-hl">${ch}</span>`
          : ch)
        .join('');
    };

    if (step.id === 'intro') {
      const comicTitle = isRu ? '📖 Комикс: нажми на облачко со словами!' : (isPl ? '📖 Komiks: kliknij dymek!' : '📖 Comic: tap the speech bubble!');
      const cumulativeTitle = isRu
        ? '📖 Читаем первые слова и фразы по Букварю (из изученных букв):'
        : (isPl
          ? '📖 Czytamy pierwsze słowa i zdania (ze znanych liter):'
          : '📖 Read words & phrases (using letters learned so far!):');
      return `
        <div class="primer-tip-box" id="primer-tip-box">
          <span class="primer-tip-icon">👩‍⚕️</span>
          <div class="primer-tip-content">
            <strong>${tipTitle}</strong> ${lesson.tipText}
            ${phonics ? `<div class="primer-phoneme-cue">🎯 ${phonics.cue}</div>` : ''}
          </div>
          <button class="primer-tip-audio-btn" id="primer-btn-tip-speak" title="${speakText}">🔊</button>
        </div>

        <div class="primer-section primer-comic-section">
          <div class="primer-section-title">${comicTitle}</div>
          <div class="primer-comic-panels">
            ${lesson.comic.map((panel, idx) => `
              <div class="primer-comic-panel" data-panel-idx="${idx}">
                <div class="primer-comic-caption">${panel.caption}</div>
                <div class="primer-comic-stage">
                  <div class="primer-comic-avatars">
                    <span class="primer-comic-avatar">${panel.avatar}</span>
                    <span class="primer-comic-scene">${panel.scene}</span>
                  </div>
                  <button class="primer-speech-bubble" data-spoken="${panel.spoken}">
                    <span class="primer-bubble-text">${panel.bubble}</span>
                    <span class="primer-bubble-sound">🔊</span>
                  </button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>

        ${lesson.cumulativeWords && lesson.cumulativeWords.length ? `
          <div class="primer-section primer-cumulative-section">
            <div class="primer-section-title">${cumulativeTitle}</div>
            <div class="bukvar-milestone-chips">
              ${lesson.cumulativeWords.map(cw => `
                <button class="bukvar-milestone-chip" data-read="${cw}">
                  <span>${cw}</span>
                  <span class="bukvar-chip-audio">🔊</span>
                </button>
              `).join('')}
            </div>
          </div>
        ` : ''}
      `;
    }

    if (step.id === 'syllables') {
      const syllablesTitle = isRu ? '👣 Дорожка слогов: прошагай и прочитай все!' : (isPl ? '👣 Ścieżka sylab: przeczytaj wszystkie!' : '👣 Syllable track: tap & read all!');
      return `
        <div class="primer-section primer-syllables-section ${state.syllablesRewarded ? 'section-completed' : ''}">
          <div class="primer-section-title">
            <span>${syllablesTitle}</span>
            ${state.syllablesRewarded ? '<span class="primer-done-badge">⭐ +1</span>' : ''}
          </div>
          <div class="primer-syllable-track">
            ${lesson.syllables.map((syl, idx) => {
              const isRead = state.readSyllables.has(idx);
              const isWalkerHere = state.activeSyllableIdx === idx;
              return `
                <button class="primer-syllable-stone ${isRead ? 'read' : ''} ${isWalkerHere ? 'active-walker' : ''}" data-syl="${syl}" data-idx="${idx}">
                  <span class="primer-walker-icon">${isWalkerHere ? '🐾' : (isRead ? '✓' : '•')}</span>
                  <span class="primer-syllable-text">${syl}</span>
                </button>
              `;
            }).join('<span class="primer-track-arrow">➔</span>')}
          </div>
        </div>
      `;
    }

    if (step.id === 'trace') {
      const traceTitle = isRu
        ? `✏️ Прописи: обведи букву «${lesson.letter}» пальцем или мышкой!`
        : (isPl
          ? `✏️ Pisanie: obrysuj literę «${lesson.letter}» palcem lub myszką!`
          : `✏️ Tracing: trace the letter "${lesson.letter}"!`);
      return `
        <div class="primer-section primer-trace-section ${state.tracedRewarded ? 'section-completed' : ''}">
          <div class="primer-section-title">
            <span>${traceTitle}</span>
            ${state.tracedRewarded ? '<span class="primer-done-badge">⭐ +1</span>' : ''}
          </div>
          <div id="primer-trace-host"></div>
        </div>
      `;
    }

    if (step.id === 'detective') {
      const detectiveTitle = isRu
        ? `🔎 Сыщик: найди все буквы «${lesson.letter}» (${state.foundBubbles.size}/${lesson.targetBubblesCount})`
        : (isPl
          ? `🔎 Detektyw: znajdź wszystkie litery «${lesson.letter}» (${state.foundBubbles.size}/${lesson.targetBubblesCount})`
          : `🔎 Detective: find all "${lesson.letter}" letters (${state.foundBubbles.size}/${lesson.targetBubblesCount})`);
      return `
        <div class="primer-section primer-detective-section ${state.bubblesRewarded ? 'section-completed' : ''}">
          <div class="primer-section-title">
            <span id="primer-detective-title">${detectiveTitle}</span>
            ${state.bubblesRewarded ? '<span class="primer-done-badge">⭐ +1</span>' : ''}
          </div>
          <div class="primer-detective-grid">
            ${lesson.detectiveBubbles.map((b) => {
              const isFound = state.foundBubbles.has(b.id);
              return `
                <button class="primer-bubble-btn ${isFound ? 'found' : ''}"
                        data-bubble-id="${b.id}"
                        data-letter="${b.letter}"
                        data-is-target="${b.isTarget}">
                  ${b.letter}
                </button>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }

    if (step.id === 'words') {
      const wordsTaskTitle = isRu
        ? `🎯 В каких словах спряталась буква «${lesson.letter}»? (${state.foundWords.size}/${lesson.targetWordsCount})`
        : (isPl
          ? `🎯 W których słowach kryje się litera «${lesson.letter}»? (${state.foundWords.size}/${lesson.targetWordsCount})`
          : `🎯 Which words have the letter "${lesson.letter}"? (${state.foundWords.size}/${lesson.targetWordsCount})`);
      return `
        <div class="primer-section primer-words-section ${state.wordsRewarded ? 'section-completed' : ''}">
          <div class="primer-section-title">
            <span id="primer-words-title">${wordsTaskTitle}</span>
            ${state.wordsRewarded ? '<span class="primer-done-badge">⭐ +1</span>' : ''}
          </div>
          <div class="primer-words-grid">
            ${lesson.wordChoices.map((w, idx) => {
              const isFound = state.foundWords.has(idx);
              return `
                <button class="primer-word-card ${isFound ? 'found' : ''}"
                        data-word-idx="${idx}"
                        data-word="${w.word}"
                        data-has-letter="${w.hasLetter}">
                  <span class="primer-word-emoji">${w.emoji}</span>
                  <span class="primer-word-label">${highlightLetterInWord(w.word, lesson.letter, isFound)}</span>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }

    if (step.id === 'pos') {
      const posDoneCount = Math.min(state.posRoundIdx, (lesson.positionRounds || []).length);
      const posTaskTitle = isRu
        ? `🚂 Где стоит буква «${lesson.letter}» в слове? (${posDoneCount}/${(lesson.positionRounds || []).length})`
        : (isPl
          ? `🚂 Gdzie jest litera «${lesson.letter}» w słowie? (${posDoneCount}/${(lesson.positionRounds || []).length})`
          : `🚂 Where is "${lesson.letter}" in the word? (${posDoneCount}/${(lesson.positionRounds || []).length})`);
      return `
        <div class="primer-section primer-pos-section ${state.posRewarded ? 'section-completed' : ''}">
          <div class="primer-section-title">
            <span id="primer-pos-title">${posTaskTitle}</span>
            ${state.posRewarded ? '<span class="primer-done-badge">⭐ +1</span>' : ''}
          </div>
          <div id="primer-pos-body">
            ${this.renderPosBodyHTML(lesson, state)}
          </div>
        </div>
      `;
    }

    if (step.id === 'missing') {
      const missDoneCount = Math.min(state.missingRoundIdx, (lesson.missingLetterRounds || []).length);
      const missTaskTitle = isRu
        ? `🧩 Почини слово: вставь букву! (${missDoneCount}/${(lesson.missingLetterRounds || []).length})`
        : (isPl
          ? `🧩 Napraw słowo: wstaw literę! (${missDoneCount}/${(lesson.missingLetterRounds || []).length})`
          : `🧩 Fix the word: pick the missing letter! (${missDoneCount}/${(lesson.missingLetterRounds || []).length})`);
      return `
        <div class="primer-section primer-missing-section ${state.missingRewarded ? 'section-completed' : ''}">
          <div class="primer-section-title">
            <span id="primer-missing-title">${missTaskTitle}</span>
            ${state.missingRewarded ? '<span class="primer-done-badge">⭐ +1</span>' : ''}
          </div>
          <div id="primer-missing-body">
            ${this.renderMissingBodyHTML(lesson, state)}
          </div>
        </div>
      `;
    }

    return '';
  }

  renderStepFooterHTML(lesson, state, steps) {
    const isRu = this.lang === 'ru';
    const isPl = this.lang === 'pl';
    const step = steps[state.currentStepIdx];
    if (!step) return '';

    const exerciseSteps = this.getLessonExerciseSteps(steps);
    const allExDone = exerciseSteps.length > 0 && exerciseSteps.every(s => state.completedSteps.has(s.id));

    if (step.id === 'intro') {
      const startLbl = isRu ? 'Начать задания ➔' : (isPl ? 'Zacznij zadania ➔' : 'Start exercises ➔');
      return `
        <div class="primer-step-footer-inner">
          <button type="button" class="primer-step-next-btn" id="primer-step-next-btn">${startLbl}</button>
        </div>
      `;
    }

    const isStepDone = state.completedSteps.has(step.id);
    if (!isStepDone) {
      const waitHint = isRu
        ? 'Выполни это задание, чтобы открыть следующее ⭐'
        : (isPl ? 'Wykonaj to zadanie, aby odblokować kolejne ⭐' : 'Complete this exercise to unlock the next one ⭐');
      return `<div class="primer-step-wait-hint">${waitHint}</div>`;
    }

    const doneBadge = isRu ? '🎉 Задание выполнено! +1 ⭐' : (isPl ? '🎉 Zadanie ukończone! +1 ⭐' : '🎉 Exercise complete! +1 ⭐');
    const nextLbl = allExDone
      ? (isRu ? 'Забрать награду за букву 🏆' : (isPl ? 'Odbierz nagrodę za literę 🏆' : 'Claim letter reward 🏆'))
      : (isRu ? 'Следующее задание ➔' : (isPl ? 'Następne zadanie ➔' : 'Next exercise ➔'));

    return `
      <div class="primer-step-footer-inner is-done">
        <span class="primer-step-done-note">${doneBadge}</span>
        <button type="button" class="primer-step-next-btn" id="primer-step-next-btn">${nextLbl}</button>
      </div>
    `;
  }

  renderLessonVictoryHTML(lesson) {
    const isRu = this.lang === 'ru';
    const isPl = this.lang === 'pl';
    const data = this.getActiveAlphabetList();
    const nextIndex = (this.selectedLetterIndex + 1) % data.length;
    const nextItem = data[nextIndex] || data[0];
    const totalCount = data.length;
    const masteredCount = data.filter(d => this.masteredLetters.has(d.letter.toUpperCase())).length;
    const newlyAwarded = Boolean(this.lessonState && this.lessonState.justEarnedMasteryBonus);

    const title = isRu
      ? `🎉 Буква «${lesson.letter}» выучена!`
      : (isPl ? `🎉 Litera «${lesson.letter}» opanowana!` : `🎉 Letter "${lesson.letter}" learned!`);
    const sub = newlyAwarded
      ? (isRu ? 'Все задания урока выполнены! Заслуженная награда:' : (isPl ? 'Wszystkie zadania ukończone! Oto nagroda:' : 'All lesson exercises completed! Here is your reward:'))
      : (isRu ? 'Ты отлично повторил(а) все задания этой буквы!' : (isPl ? 'Świetnie powtórzyłeś wszystkie zadania tej litery!' : 'Awesome review of all exercises for this letter!'));
    const nextLbl = isRu
      ? `Следующая буква «${nextItem.letter}» ➔`
      : (isPl ? `Następna litera «${nextItem.letter}» ➔` : `Next letter "${nextItem.letter}" ➔`);
    const mapLbl = isRu ? 'К карте Букваря' : (isPl ? 'Do mapy Elementarza' : 'Back to Primer');
    const replayLbl = isRu ? 'Повторить ↺' : (isPl ? 'Powtórz ↺' : 'Replay ↺');
    const progressTxt = isRu
      ? `Изучено букв: ${masteredCount} из ${totalCount}`
      : (isPl ? `Poznane litery: ${masteredCount} z ${totalCount}` : `Letters learned: ${masteredCount} of ${totalCount}`);

    return `
      <div class="primer-victory-card">
        <div class="primer-victory-trophy">🏆✨</div>
        <h3 class="primer-victory-title">${title}</h3>
        <p class="primer-victory-sub">${sub}</p>
        <div class="primer-victory-rewards">
          ${newlyAwarded
            ? `<span class="primer-reward-pill">⭐ +3</span><span class="primer-reward-pill pet">🐾 +10 XP</span>`
            : `<span class="primer-reward-pill">✅ 100%</span>`}
        </div>
        <div class="primer-victory-progress">${progressTxt}</div>
        <div class="primer-victory-actions">
          <button type="button" class="primer-victory-next-btn" id="ab-victory-next">${nextLbl}</button>
          <div class="primer-victory-sub-actions">
            <button type="button" class="primer-victory-sec-btn" id="ab-victory-close">${mapLbl}</button>
            <button type="button" class="primer-victory-sec-btn" id="ab-victory-replay">${replayLbl}</button>
          </div>
        </div>
      </div>
    `;
  }

  renderLetterModalBodyHTML(lesson, state, steps) {
    const isMastered = this.masteredLetters.has(lesson.letter.toUpperCase());
    const maxUnlockedIdx = this.getMaxUnlockedStepIdx(steps, state);
    const activeStep = steps[state.currentStepIdx] || steps[0];

    return `
      <!-- Полоса шагов урока (по 1 заданию на экране) -->
      <div class="primer-stepper-bar" id="primer-stepper-bar" role="tablist">
        ${steps.map((st, idx) => {
          const isDone = state.completedSteps.has(st.id);
          const isCurrent = !state.showVictory && state.currentStepIdx === idx;
          const isLocked = !isMastered && idx > maxUnlockedIdx;
          const lbl = st.label[this.lang] || st.label.ru;
          return `
            <button type="button"
                    class="primer-stepper-pill ${isCurrent ? 'is-current' : ''} ${isDone ? 'is-done' : ''} ${isLocked ? 'is-locked' : ''}"
                    data-step-idx="${idx}"
                    ${isLocked ? 'disabled' : ''}>
              <span class="primer-stepper-num">${isDone ? '✓' : (isLocked ? '🔒' : st.icon)}</span>
              <span class="primer-stepper-txt">${lbl}</span>
            </button>
          `;
        }).join('')}
      </div>

      ${state.showVictory
        ? this.renderLessonVictoryHTML(lesson)
        : `
          <div class="primer-step-stage" id="primer-step-stage">
            ${this.renderActiveStepHTML(lesson, state, activeStep)}
          </div>
          <div class="primer-step-footer" id="primer-step-footer">
            ${this.renderStepFooterHTML(lesson, state, steps)}
          </div>
        `}
    `;
  }

  renderLetterModalInnerHTML(item) {
    const isRu = this.lang === 'ru';
    const isPl = this.lang === 'pl';
    const lesson = this.currentLesson || getLetterLesson(item.letter, this.lang);
    const steps = this.lessonSteps && this.lessonSteps.length ? this.lessonSteps : this.buildLessonSteps(lesson);
    const state = this.lessonState || {
      readSyllables: new Set(),
      syllablesRewarded: false,
      tracedRewarded: false,
      foundBubbles: new Set(),
      bubblesRewarded: false,
      foundWords: new Set(),
      wordsRewarded: false,
      activeSyllableIdx: -1,
      posRoundIdx: 0,
      posRewarded: false,
      missingRoundIdx: 0,
      missingRewarded: false,
      completedSteps: new Set(),
      currentStepIdx: 0,
      showVictory: false,
      justEarnedMasteryBonus: false
    };

    const speakText = isRu ? 'Буква' : (isPl ? 'Litera' : 'Letter');
    const phonemeBtnLabel = isRu ? 'Звук' : (isPl ? 'Głoska' : 'Sound');
    const isMastered = this.masteredLetters.has(lesson.letter.toUpperCase());
    const exerciseSteps = this.getLessonExerciseSteps(steps);
    const exerciseDoneCount = exerciseSteps.filter(s => state.completedSteps.has(s.id)).length;
    const masterPillLabel = isMastered
      ? (isRu ? '✅ Выучена!' : (isPl ? '✅ Umiem!' : '✅ Learned!'))
      : `${exerciseDoneCount}/${exerciseSteps.length}`;

    const stepBadgeText = isRu
      ? `📕 Шаг ${lesson.stepNumber} из ${lesson.totalSteps}`
      : (isPl ? `📕 Krok ${lesson.stepNumber} z ${lesson.totalSteps}` : `📕 Step ${lesson.stepNumber} of ${lesson.totalSteps}`);
    const phonics = getLetterPhonics(lesson.letter, this.lang);

    return `
      <button class="ab-modal-close" id="ab-modal-btn-close" title="Закрыть">✖</button>

      <!-- Шапка разворота Букваря -->
      <div class="primer-header">
        <button class="ab-action-btn" id="ab-btn-prev" title="Предыдущая буква">◀</button>

        <div class="primer-hero-card sound-${lesson.soundType}">
          <div class="primer-letter-big">${lesson.letter}</div>
          <div class="primer-hero-info">
            <div class="primer-badges-row">
              <span class="primer-step-badge">${stepBadgeText}${lesson.stageBadge ? ` • ${lesson.stageBadge}` : ''}</span>
              <span class="primer-sound-badge ${lesson.soundType}">${lesson.badgeText}</span>
              ${phonics ? `<span class="primer-phoneme-pill">🗣️ ${phonics.soundLabel}</span>` : ''}
            </div>
            <div class="primer-key-word">
              <span class="primer-key-emoji">${lesson.emoji}</span>
              <span class="primer-key-text">${lesson.word}</span>
            </div>
          </div>
          <div class="primer-hero-actions">
            <button class="primer-phoneme-btn" id="ab-btn-phoneme" title="${phonemeBtnLabel}">
              🗣️ ${phonemeBtnLabel}
            </button>
            <button class="primer-listen-btn" id="ab-btn-speak" title="${speakText}">
              🔊 ${speakText}
            </button>
            <span class="primer-master-pill ${isMastered ? 'is-mastered' : ''}" id="ab-btn-master-letter">
              ${masterPillLabel}
            </span>
          </div>
        </div>

        <button class="ab-action-btn" id="ab-btn-next" title="Следующая буква">▶</button>
      </div>

      <div class="primer-modal-body" id="primer-modal-body">
        ${this.renderLetterModalBodyHTML(lesson, state, steps)}
      </div>
    `;
  }

  renderLetterModalContent(item) {
    return `
      <div class="ab-modal-backdrop" id="ab-modal-close-bg"></div>
      <div class="ab-modal-box primer-modal-box">
        ${this.renderLetterModalInnerHTML(item)}
      </div>
    `;
  }

  openLetterModal(index) {
    if (this.lessonVictoryTimer) {
      clearTimeout(this.lessonVictoryTimer);
      this.lessonVictoryTimer = null;
    }
    this.destroyModalTracer();
    const data = this.getActiveAlphabetList();
    this.selectedDigraph = null;
    this.selectedLetterItem = data[index];
    this.selectedLetterIndex = index;
    this.currentLesson = getLetterLesson(this.selectedLetterItem.letter, this.lang);
    this.lessonSteps = this.buildLessonSteps(this.currentLesson);

    const savedCompleted = this.loadCompletedStepsForLetter(this.currentLesson.letter, this.lang);
    const lesson = this.currentLesson;
    const isSyllDone = savedCompleted.has('syllables');
    const isDetDone = savedCompleted.has('detective');
    const isWordsDone = savedCompleted.has('words');
    const isPosDone = savedCompleted.has('pos');
    const isMissDone = savedCompleted.has('missing');

    const firstIncompleteIdx = this.lessonSteps.findIndex(s => !savedCompleted.has(s.id));
    const startIdx = (savedCompleted.size > 0 && firstIncompleteIdx >= 0) ? firstIncompleteIdx : 0;

    this.lessonState = {
      readSyllables: isSyllDone ? new Set(lesson.syllables.map((_, i) => i)) : new Set(),
      syllablesRewarded: isSyllDone,
      tracedRewarded: savedCompleted.has('trace'),
      foundBubbles: isDetDone ? new Set(lesson.detectiveBubbles.filter(b => b.isTarget).map(b => b.id)) : new Set(),
      bubblesRewarded: isDetDone,
      foundWords: isWordsDone ? new Set(lesson.wordChoices.map((w, i) => w.hasLetter ? i : -1).filter(i => i >= 0)) : new Set(),
      wordsRewarded: isWordsDone,
      activeSyllableIdx: -1,
      posRoundIdx: isPosDone ? (lesson.positionRounds || []).length : 0,
      posRewarded: isPosDone,
      missingRoundIdx: isMissDone ? (lesson.missingLetterRounds || []).length : 0,
      missingRewarded: isMissDone,
      completedSteps: savedCompleted,
      currentStepIdx: startIdx,
      showVictory: false,
      justEarnedMasteryBonus: false
    };

    sound.playLetterClick();
    if (this.phonicsMode) {
      sound.speakPhoneme(this.selectedLetterItem.letter, this.lang);
    } else {
      sound.speakLetterAndWord(this.selectedLetterItem.letter, this.selectedLetterItem.word, this.lang);
    }

    const modal = this.container.querySelector('#ab-modal');
    if (modal) {
      const wasOpen = !modal.classList.contains('hidden');
      const existingBox = wasOpen ? modal.querySelector('.primer-modal-box') : null;
      if (existingBox) {
        existingBox.classList.add('no-pop');
        existingBox.innerHTML = this.renderLetterModalInnerHTML(this.selectedLetterItem);
        existingBox.scrollTop = 0;
        this.attachModalEvents();
      } else {
        modal.innerHTML = this.renderLetterModalContent(this.selectedLetterItem);
        if (wasOpen) {
          const box = modal.querySelector('.primer-modal-box');
          if (box) box.classList.add('no-pop');
        }
        modal.classList.remove('hidden');
        this.attachModalEvents();
      }
    }
  }

  openDigraphModal(code) {
    const digraph = getDigraphPhonics(code, this.lang);
    if (!digraph) return;
    this.destroyModalTracer();
    this.selectedLetterItem = null;
    this.currentLesson = null;
    this.lessonState = null;
    this.selectedDigraph = digraph;

    sound.playLetterClick();
    sound.speakDigraph(digraph.code, this.lang);

    const modal = this.container.querySelector('#ab-modal');
    if (modal) {
      modal.innerHTML = this.renderDigraphModalContent(digraph);
      modal.classList.remove('hidden');
      this.attachDigraphModalEvents();
    }
  }

  renderDigraphModalContent(dg) {
    const isRu = this.lang === 'ru';
    const isPl = this.lang === 'pl';
    const badgeLabel = isRu ? '✨ Буквосочетание' : (isPl ? '✨ Dwuznak' : '✨ Digraph');
    const soundBtnLbl = isRu ? 'Звук' : (isPl ? 'Dźwięk' : 'Sound');
    const wordBtnLbl = isRu ? 'Слово' : (isPl ? 'Słowo' : 'Word');
    const examplesTitle = isRu
      ? '🎯 Нажми на слово и послушай этот звук:'
      : (isPl ? '🎯 Kliknij słowo i posłuchaj tego dźwięku:' : '🎯 Tap a word to hear this sound:');

    return `
      <div class="ab-modal-backdrop" id="ab-modal-close-bg"></div>
      <div class="ab-modal-box primer-modal-box digraph-modal-box">
        <button class="ab-modal-close" id="ab-modal-btn-close" title="Закрыть">✖</button>

        <div class="primer-header">
          <div class="primer-hero-card digraph-hero-card">
            <div class="primer-letter-big digraph-big-code">${dg.code}</div>
            <div class="primer-hero-info">
              <div class="primer-badges-row">
                <span class="primer-sound-badge">${badgeLabel}</span>
                <span class="primer-phoneme-pill">🗣️ ${dg.soundLabel}</span>
              </div>
              <div class="primer-key-word">
                <span class="primer-key-emoji">${dg.emoji}</span>
                <span class="primer-key-text">${dg.word}</span>
              </div>
            </div>
            <div class="primer-hero-actions">
              <button class="primer-phoneme-btn" id="dg-btn-phoneme">🗣️ ${soundBtnLbl}</button>
              <button class="primer-listen-btn" id="dg-btn-word">🔊 ${wordBtnLbl}</button>
            </div>
          </div>
        </div>

        <div class="primer-tip-box">
          <span class="primer-tip-icon">👩‍🏫</span>
          <div class="primer-tip-content">${dg.cue}</div>
          <button class="primer-tip-audio-btn" id="dg-btn-cue-speak">🔊</button>
        </div>

        <div class="primer-section">
          <div class="primer-section-title">${examplesTitle}</div>
          <div class="digraph-examples-grid">
            ${dg.examples.map(ex => `
              <button class="digraph-example-btn" data-word="${ex.word}">
                <span class="digraph-ex-emoji">${ex.emoji}</span>
                <span class="digraph-ex-word">${ex.word}</span>
                <span class="digraph-ex-audio">🔊</span>
              </button>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  attachDigraphModalEvents() {
    const closeBtn = this.container.querySelector('#ab-modal-btn-close');
    const closeBg = this.container.querySelector('#ab-modal-close-bg');
    const phBtn = this.container.querySelector('#dg-btn-phoneme');
    const wdBtn = this.container.querySelector('#dg-btn-word');
    const cueBtn = this.container.querySelector('#dg-btn-cue-speak');

    if (closeBtn) closeBtn.addEventListener('click', () => this.closeLetterModal());
    if (closeBg) closeBg.addEventListener('click', () => this.closeLetterModal());
    if (phBtn && this.selectedDigraph) {
      phBtn.addEventListener('click', () => {
        sound.playLetterClick();
        sound.speakDigraph(this.selectedDigraph.code, this.lang);
      });
    }
    if (wdBtn && this.selectedDigraph) {
      wdBtn.addEventListener('click', () => {
        sound.playLetterClick();
        sound.speakWord(this.selectedDigraph.word, this.lang);
      });
    }
    if (cueBtn && this.selectedDigraph) {
      cueBtn.addEventListener('click', () => {
        sound.playLetterClick();
        sound.speakExplanation(this.selectedDigraph.cue, this.lang);
      });
    }
    this.container.querySelectorAll('.digraph-example-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        sound.playLetterClick();
        sound.speakWord(btn.dataset.word, this.lang);
      });
    });
  }

  highlightLetterInWord(word, targetLetter, isFound) {
    if (!isFound) return word;
    return word
      .split('')
      .map(ch => ch.toUpperCase() === targetLetter.toUpperCase()
        ? `<span class="primer-word-hl">${ch}</span>`
        : ch)
      .join('');
  }

  closeLetterModal() {
    if (this.lessonVictoryTimer) {
      clearTimeout(this.lessonVictoryTimer);
      this.lessonVictoryTimer = null;
    }
    this.destroyModalTracer();
    this.selectedLetterItem = null;
    this.selectedDigraph = null;
    this.currentLesson = null;
    this.lessonState = null;
    this.lessonSteps = [];
    sound.stopSpeech();
    const modal = this.container.querySelector('#ab-modal');
    if (modal) {
      modal.classList.add('hidden');
      modal.innerHTML = '';
    }
    if (this.subMode === 'explore') {
      this.render();
    }
  }

  navigateLetter(offset) {
    const data = this.getActiveAlphabetList();
    let nextIndex = this.selectedLetterIndex + offset;
    if (nextIndex < 0) nextIndex = data.length - 1;
    if (nextIndex >= data.length) nextIndex = 0;
    this.openLetterModal(nextIndex);
  }

  updateMasterButtonUI(isMastered) {
    const pill = this.container.querySelector('#ab-btn-master-letter');
    if (!pill) return;
    const isRu = this.lang === 'ru';
    const isPl = this.lang === 'pl';
    const steps = this.lessonSteps || [];
    const exSteps = this.getLessonExerciseSteps(steps);
    const done = this.lessonState ? exSteps.filter(s => this.lessonState.completedSteps.has(s.id)).length : 0;
    pill.classList.toggle('is-mastered', isMastered);
    pill.textContent = isMastered
      ? (isRu ? '✅ Выучена!' : (isPl ? '✅ Umiem!' : '✅ Learned!'))
      : `${done}/${exSteps.length}`;
  }

  refreshStepChromeUI() {
    if (!this.lessonState || !this.currentLesson) return;
    const isMastered = this.masteredLetters.has(this.currentLesson.letter.toUpperCase());
    this.updateMasterButtonUI(isMastered);

    const steps = this.lessonSteps || [];
    const maxUnlockedIdx = this.getMaxUnlockedStepIdx(steps, this.lessonState);
    const bar = this.container.querySelector('#primer-stepper-bar');
    if (bar) {
      bar.querySelectorAll('.primer-stepper-pill').forEach((btn) => {
        const idx = parseInt(btn.dataset.stepIdx, 10);
        const st = steps[idx];
        if (!st) return;
        const isDone = this.lessonState.completedSteps.has(st.id);
        const isCurrent = !this.lessonState.showVictory && this.lessonState.currentStepIdx === idx;
        const isLocked = !isMastered && idx > maxUnlockedIdx;
        btn.classList.toggle('is-done', isDone);
        btn.classList.toggle('is-current', isCurrent);
        btn.classList.toggle('is-locked', isLocked);
        btn.disabled = isLocked;
        const numEl = btn.querySelector('.primer-stepper-num');
        if (numEl) numEl.textContent = isDone ? '✓' : (isLocked ? '🔒' : st.icon);
      });
    }

    const footerEl = this.container.querySelector('#primer-step-footer');
    if (footerEl && !this.lessonState.showVictory) {
      footerEl.innerHTML = this.renderStepFooterHTML(this.currentLesson, this.lessonState, steps);
      this.attachStepFooterEvents();
    }
  }

  goToLessonStep(stepIdx) {
    if (!this.lessonState || !this.currentLesson) return;
    const steps = this.lessonSteps || [];
    if (stepIdx < 0 || stepIdx >= steps.length) return;
    const maxUnlockedIdx = this.getMaxUnlockedStepIdx(steps, this.lessonState);
    if (stepIdx > maxUnlockedIdx) return;

    if (this.lessonVictoryTimer) {
      clearTimeout(this.lessonVictoryTimer);
      this.lessonVictoryTimer = null;
    }
    this.destroyModalTracer();
    this.lessonState.showVictory = false;
    this.lessonState.currentStepIdx = stepIdx;

    const modal = this.container.querySelector('#ab-modal');
    if (modal && this.selectedLetterItem) {
      const bodyEl = modal.querySelector('#primer-modal-body');
      const box = modal.querySelector('.primer-modal-box');
      if (bodyEl) {
        bodyEl.innerHTML = this.renderLetterModalBodyHTML(this.currentLesson, this.lessonState, steps);
        const isMastered = this.masteredLetters.has(this.currentLesson.letter.toUpperCase());
        this.updateMasterButtonUI(isMastered);
        if (box) {
          box.classList.add('no-pop');
          box.scrollTop = 0;
        }
        this.attachModalBodyEvents();
      } else {
        modal.innerHTML = this.renderLetterModalContent(this.selectedLetterItem);
        const newBox = modal.querySelector('.primer-modal-box');
        if (newBox) {
          newBox.classList.add('no-pop');
          newBox.scrollTop = 0;
        }
        this.attachModalEvents();
      }
    }
  }

  showLessonVictory() {
    if (!this.lessonState || !this.currentLesson || !this.selectedLetterItem) return;
    if (this.lessonVictoryTimer) {
      clearTimeout(this.lessonVictoryTimer);
      this.lessonVictoryTimer = null;
    }
    this.destroyModalTracer();
    this.lessonState.showVictory = true;
    const steps = this.lessonSteps || [];
    const modal = this.container.querySelector('#ab-modal');
    if (modal) {
      const bodyEl = modal.querySelector('#primer-modal-body');
      const box = modal.querySelector('.primer-modal-box');
      if (bodyEl) {
        bodyEl.innerHTML = this.renderLetterModalBodyHTML(this.currentLesson, this.lessonState, steps);
        const isMastered = this.masteredLetters.has(this.currentLesson.letter.toUpperCase());
        this.updateMasterButtonUI(isMastered);
        if (box) {
          box.classList.add('no-pop');
          box.scrollTop = 0;
        }
        this.attachModalBodyEvents();
      } else {
        modal.innerHTML = this.renderLetterModalContent(this.selectedLetterItem);
        const newBox = modal.querySelector('.primer-modal-box');
        if (newBox) {
          newBox.classList.add('no-pop');
          newBox.scrollTop = 0;
        }
        this.attachModalEvents();
      }
    }
  }

  markStepDone(stepId, { autoAdvanceVictory = false } = {}) {
    if (!this.lessonState || !this.currentLesson || !stepId) return false;
    const wasAlreadyDone = this.lessonState.completedSteps.has(stepId);
    if (!wasAlreadyDone) {
      this.lessonState.completedSteps.add(stepId);
      if (stepId !== 'intro') {
        this.lessonState.completedSteps.add('intro');
      }
      this.saveCompletedStepsForLetter(this.currentLesson.letter, this.lessonState.completedSteps, this.lang);
    }

    const exerciseSteps = this.getLessonExerciseSteps(this.lessonSteps);
    const allDone = exerciseSteps.length > 0 && exerciseSteps.every(s => this.lessonState.completedSteps.has(s.id));

    if (allDone) {
      const newlyMastered = this.markLetterMastered(this.currentLesson.letter);
      if (newlyMastered) {
        this.lessonState.justEarnedMasteryBonus = true;
        this.onStarEarned(3);
        addPetXp(10, this.getActivePlayerId(), { isTreat: false, notify: false });
        recordAttempt({ kind: 'letter', lang: this.lang, item: this.currentLesson.letter, ok: true, mode: 'letters' });
        if (!autoAdvanceVictory) {
          sound.playSuccess();
          this.onWinEffect();
        }
      }
      this.refreshStepChromeUI();
      if (autoAdvanceVictory && !wasAlreadyDone) {
        const savedIdx = this.selectedLetterIndex;
        if (this.lessonVictoryTimer) clearTimeout(this.lessonVictoryTimer);
        this.lessonVictoryTimer = setTimeout(() => {
          this.lessonVictoryTimer = null;
          if (!this.lessonState || this.selectedLetterIndex !== savedIdx) return;
          this.showLessonVictory();
          if (newlyMastered) {
            sound.playSuccess();
            this.onWinEffect();
          }
        }, 850);
      }
      return true;
    }

    this.refreshStepChromeUI();
    return false;
  }

  attachStepFooterEvents() {
    const nextStepBtn = this.container.querySelector('#primer-step-next-btn');
    if (!nextStepBtn || !this.lessonState) return;
    nextStepBtn.addEventListener('click', () => {
      sound.playLetterClick();
      const steps = this.lessonSteps || [];
      const curStep = steps[this.lessonState.currentStepIdx];
      if (curStep && curStep.id === 'intro') {
        if (!this.lessonState.completedSteps.has('intro')) {
          this.lessonState.completedSteps.add('intro');
          this.saveCompletedStepsForLetter(this.currentLesson.letter, this.lessonState.completedSteps, this.lang);
        }
        if (steps.length > 1) {
          this.goToLessonStep(1);
        }
        return;
      }

      const exerciseSteps = this.getLessonExerciseSteps(steps);
      const allExDone = exerciseSteps.length > 0 && exerciseSteps.every(s => this.lessonState.completedSteps.has(s.id));
      if (allExDone) {
        this.showLessonVictory();
        return;
      }

      const nextIncomplete = steps.findIndex((s, i) => i > this.lessonState.currentStepIdx && !this.lessonState.completedSteps.has(s.id));
      const fallbackFirst = steps.findIndex(s => s.isExercise && !this.lessonState.completedSteps.has(s.id));
      const targetIdx = nextIncomplete >= 0
        ? nextIncomplete
        : (fallbackFirst >= 0 ? fallbackFirst : Math.min(steps.length - 1, this.lessonState.currentStepIdx + 1));
      this.goToLessonStep(targetIdx);
    });
  }

  attachModalEvents() {
    this.attachModalHeaderEvents();
    this.attachModalBodyEvents();
  }

  attachModalHeaderEvents() {
    const closeBtn = this.container.querySelector('#ab-modal-btn-close');
    const closeBg = this.container.querySelector('#ab-modal-close-bg');
    const phonemeBtn = this.container.querySelector('#ab-btn-phoneme');
    const speakBtn = this.container.querySelector('#ab-btn-speak');
    const prevBtn = this.container.querySelector('#ab-btn-prev');
    const nextBtn = this.container.querySelector('#ab-btn-next');

    if (closeBtn) closeBtn.addEventListener('click', () => this.closeLetterModal());
    if (closeBg) closeBg.addEventListener('click', () => this.closeLetterModal());

    if (phonemeBtn && this.selectedLetterItem) {
      phonemeBtn.addEventListener('click', () => {
        sound.playLetterClick();
        sound.speakPhoneme(this.selectedLetterItem.letter, this.lang);
      });
    }

    if (speakBtn && this.selectedLetterItem) {
      speakBtn.addEventListener('click', () => {
        sound.playLetterClick();
        sound.speakLetterAndWord(this.selectedLetterItem.letter, this.selectedLetterItem.word, this.lang);
      });
    }

    if (prevBtn) prevBtn.addEventListener('click', () => this.navigateLetter(-1));
    if (nextBtn) nextBtn.addEventListener('click', () => this.navigateLetter(1));
  }

  attachModalBodyEvents() {
    const modalEl = this.container.querySelector('#ab-modal');
    const tipSpeakBtn = this.container.querySelector('#primer-btn-tip-speak');
    if (tipSpeakBtn && this.currentLesson) {
      tipSpeakBtn.addEventListener('click', () => {
        sound.playLetterClick();
        const cleanTip = this.currentLesson.tipText.replace(/[🔴🔵⚪]/g, '');
        sound.speakExplanation(cleanTip, this.lang);
      });
    }

    // Навигация по полосе шагов
    if (modalEl) {
      modalEl.querySelectorAll('.primer-stepper-pill').forEach(btn => {
        btn.addEventListener('click', () => {
          const idx = parseInt(btn.dataset.stepIdx, 10);
          if (!Number.isNaN(idx)) {
            sound.playLetterClick();
            this.goToLessonStep(idx);
          }
        });
      });
    }

    if (this.lessonState && this.lessonState.showVictory) {
      const vicNext = this.container.querySelector('#ab-victory-next');
      const vicClose = this.container.querySelector('#ab-victory-close');
      const vicReplay = this.container.querySelector('#ab-victory-replay');
      if (vicNext) vicNext.addEventListener('click', () => this.navigateLetter(1));
      if (vicClose) vicClose.addEventListener('click', () => this.closeLetterModal());
      if (vicReplay) vicReplay.addEventListener('click', () => {
        sound.playLetterClick();
        this.lessonState.justEarnedMasteryBonus = false;
        this.goToLessonStep(0);
      });
      return;
    }

    this.attachStepFooterEvents();

    // Первые слова и фразы по Букварю внутри урока
    if (modalEl) {
      modalEl.querySelectorAll('.bukvar-milestone-chip').forEach(chip => {
        chip.addEventListener('click', () => {
          sound.playLetterClick();
          this.speakReadableText(chip.dataset.read);
        });
      });
    }

    // 1. Облачка комикса (Speech Bubbles)
    const comicBubbles = this.container.querySelectorAll('.primer-speech-bubble');
    comicBubbles.forEach(bubble => {
      bubble.addEventListener('click', () => {
        sound.playLetterClick();
        bubble.classList.remove('bubble-pop');
        void bubble.offsetWidth;
        bubble.classList.add('bubble-pop');
        const text = bubble.dataset.spoken || '';
        sound.speakPhrase(text, this.lang);
        if (this.lessonState && this.currentLesson && !this.lessonState.completedSteps.has('intro')) {
          this.lessonState.completedSteps.add('intro');
          this.saveCompletedStepsForLetter(this.currentLesson.letter, this.lessonState.completedSteps, this.lang);
          this.refreshStepChromeUI();
        }
      });
    });

    // 2. Дорожка слогов
    const syllableStones = this.container.querySelectorAll('.primer-syllable-stone');
    syllableStones.forEach(stone => {
      stone.addEventListener('click', () => {
        if (!this.lessonState || !this.currentLesson) return;
        const idx = parseInt(stone.dataset.idx, 10);
        const syl = stone.dataset.syl;

        sound.playLetterClick();
        this.speakReadableText(syl);

        this.lessonState.activeSyllableIdx = idx;
        this.lessonState.readSyllables.add(idx);

        // Обновляем кочки на месте без перерисовки модалки
        syllableStones.forEach(s => {
          const sIdx = parseInt(s.dataset.idx, 10);
          const isRead = this.lessonState.readSyllables.has(sIdx);
          const isWalker = this.lessonState.activeSyllableIdx === sIdx;
          s.classList.toggle('read', isRead);
          s.classList.toggle('active-walker', isWalker);
          const iconEl = s.querySelector('.primer-walker-icon');
          if (iconEl) {
            iconEl.textContent = isWalker ? '🐾' : (isRead ? '✓' : '•');
          }
        });

        if (!this.lessonState.syllablesRewarded &&
            this.lessonState.readSyllables.size >= this.currentLesson.syllables.length) {
          this.lessonState.syllablesRewarded = true;
          sound.playSuccess();
          this.onStarEarned(1);
          this.onWinEffect();

          const sec = this.container.querySelector('.primer-syllables-section');
          if (sec) {
            sec.classList.add('section-completed');
            const titleEl = sec.querySelector('.primer-section-title');
            if (titleEl && !titleEl.querySelector('.primer-done-badge')) {
              titleEl.insertAdjacentHTML('beforeend', '<span class="primer-done-badge">⭐ +1</span>');
            }
          }
          this.markStepDone('syllables', { autoAdvanceVictory: true });
        }
      });
    });

    // 2.8 Прописи: обвести букву внутри урока Букваря
    this.destroyModalTracer();
    const traceHost = this.container.querySelector('#primer-trace-host');
    if (traceHost && this.currentLesson) {
      const lessonRef = this.currentLesson;
      this.modalTracer = new LetterTracer({
        container: traceHost,
        letter: lessonRef.letter,
        lang: this.lang,
        compact: true,
        soundType: lessonRef.soundType,
        onComplete: () => {
          if (!this.lessonState || this.currentLesson !== lessonRef) return;
          if (!this.lessonState.tracedRewarded) {
            this.lessonState.tracedRewarded = true;
            this.onStarEarned(1);
            this.onWinEffect();
            const sec = this.container.querySelector('.primer-trace-section');
            if (sec) {
              sec.classList.add('section-completed');
              const titleEl = sec.querySelector('.primer-section-title');
              if (titleEl && !titleEl.querySelector('.primer-done-badge')) {
                titleEl.insertAdjacentHTML('beforeend', '<span class="primer-done-badge">⭐ +1</span>');
              }
            }
            this.markStepDone('trace', { autoAdvanceVictory: true });
          }
        }
      });
    }

    // 3. Задание 1: Буквенный сыщик
    const detectiveBtns = this.container.querySelectorAll('.primer-bubble-btn');
    detectiveBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        if (!this.lessonState || !this.currentLesson) return;
        const bId = btn.dataset.bubbleId;
        const isTarget = btn.dataset.isTarget === 'true';
        const clickedLetter = btn.dataset.letter;

        if (this.lessonState.foundBubbles.has(bId)) {
          sound.speakLetter(clickedLetter, this.lang);
          return;
        }

        if (isTarget) {
          this.lessonState.foundBubbles.add(bId);
          btn.classList.add('found');
          sound.playSuccess();
          sound.speakLetter(clickedLetter, this.lang);

          const isRu = this.lang === 'ru';
          const isPl = this.lang === 'pl';
          const lesson = this.currentLesson;
          const titleSpan = this.container.querySelector('#primer-detective-title');
          if (titleSpan) {
            titleSpan.textContent = isRu
              ? `🔎 Сыщик: найди все буквы «${lesson.letter}» (${this.lessonState.foundBubbles.size}/${lesson.targetBubblesCount})`
              : (isPl
                ? `🔎 Detektyw: znajdź wszystkie litery «${lesson.letter}» (${this.lessonState.foundBubbles.size}/${lesson.targetBubblesCount})`
                : `🔎 Detective: find all "${lesson.letter}" letters (${this.lessonState.foundBubbles.size}/${lesson.targetBubblesCount})`);
          }

          if (!this.lessonState.bubblesRewarded &&
              this.lessonState.foundBubbles.size >= this.currentLesson.targetBubblesCount) {
            this.lessonState.bubblesRewarded = true;
            this.onStarEarned(1);
            this.onWinEffect();

            const sec = this.container.querySelector('.primer-detective-section');
            if (sec) {
              sec.classList.add('section-completed');
              const titleEl = sec.querySelector('.primer-section-title');
              if (titleEl && !titleEl.querySelector('.primer-done-badge')) {
                titleEl.insertAdjacentHTML('beforeend', '<span class="primer-done-badge">⭐ +1</span>');
              }
            }
            this.markStepDone('detective', { autoAdvanceVictory: true });
          }
        } else {
          btn.classList.add('wrong');
          sound.playError();
          sound.speakLetter(clickedLetter, this.lang);
          setTimeout(() => btn.classList.remove('wrong'), 450);
        }
      });
    });

    // 4. Задание 2: Слова с изучаемой буквой
    const wordCards = this.container.querySelectorAll('.primer-word-card');
    wordCards.forEach(card => {
      card.addEventListener('click', () => {
        if (!this.lessonState || !this.currentLesson) return;
        const idx = parseInt(card.dataset.wordIdx, 10);
        const word = card.dataset.word;
        const hasLetter = card.dataset.hasLetter === 'true';

        if (this.lessonState.foundWords.has(idx)) {
          sound.speakWord(word, this.lang);
          return;
        }

        if (hasLetter) {
          this.lessonState.foundWords.add(idx);
          card.classList.add('found');
          const labelEl = card.querySelector('.primer-word-label');
          if (labelEl) {
            labelEl.innerHTML = this.highlightLetterInWord(word, this.currentLesson.letter, true);
          }

          sound.playSuccess();
          sound.speakWord(word, this.lang);

          const isRu = this.lang === 'ru';
          const isPl = this.lang === 'pl';
          const lesson = this.currentLesson;
          const titleSpan = this.container.querySelector('#primer-words-title');
          if (titleSpan) {
            titleSpan.textContent = isRu
              ? `🎯 В каких словах спряталась буква «${lesson.letter}»? (${this.lessonState.foundWords.size}/${lesson.targetWordsCount})`
              : (isPl
                ? `🎯 W których słowach kryje się litera «${lesson.letter}»? (${this.lessonState.foundWords.size}/${lesson.targetWordsCount})`
                : `🎯 Which words have the letter "${lesson.letter}"? (${this.lessonState.foundWords.size}/${lesson.targetWordsCount})`);
          }

          if (!this.lessonState.wordsRewarded &&
              this.lessonState.foundWords.size >= this.currentLesson.targetWordsCount) {
            this.lessonState.wordsRewarded = true;
            this.onStarEarned(1);
            this.onWinEffect();

            const sec = this.container.querySelector('.primer-words-section');
            if (sec) {
              sec.classList.add('section-completed');
              const titleEl = sec.querySelector('.primer-section-title');
              if (titleEl && !titleEl.querySelector('.primer-done-badge')) {
                titleEl.insertAdjacentHTML('beforeend', '<span class="primer-done-badge">⭐ +1</span>');
              }
            }
            this.markStepDone('words', { autoAdvanceVictory: true });
          }
        } else {
          card.classList.add('wrong');
          sound.playError();
          sound.speakWord(word, this.lang);
          setTimeout(() => card.classList.remove('wrong'), 450);
        }
      });
    });

    // 5 и 6. Задания 3 (Позиция буквы) и 4 (Вставь букву)
    this.attachPosEvents();
    this.attachMissingEvents();
  }

  attachPosEvents() {
    const body = this.container.querySelector('#primer-pos-body');
    if (!body || !this.lessonState || !this.currentLesson) return;

    const speakWordBtn = body.querySelector('#primer-pos-word-speak');
    if (speakWordBtn) {
      speakWordBtn.addEventListener('click', () => {
        sound.playLetterClick();
        sound.speakWord(speakWordBtn.dataset.word, this.lang);
      });
    }

    let locked = false;
    body.querySelectorAll('.primer-pos-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        if (locked || !this.lessonState || !this.currentLesson || this.lessonState.posRewarded) return;
        const rounds = this.currentLesson.positionRounds || [];
        const curRound = rounds[this.lessonState.posRoundIdx];
        if (!curRound) return;

        if (btn.dataset.pos === curRound.pos) {
          locked = true;
          btn.classList.add('found');
          sound.playSuccess();
          sound.speakWord(curRound.word, this.lang);

          const savedIdx = this.selectedLetterIndex;
          setTimeout(() => {
            if (!this.lessonState || this.selectedLetterIndex !== savedIdx) return;
            this.lessonState.posRoundIdx += 1;
            const total = rounds.length;
            const isRu = this.lang === 'ru';
            const isPl = this.lang === 'pl';
            const titleEl = this.container.querySelector('#primer-pos-title');
            if (titleEl) {
              const done = Math.min(this.lessonState.posRoundIdx, total);
              titleEl.textContent = isRu
                ? `🚂 Где стоит буква «${this.currentLesson.letter}» в слове? (${done}/${total})`
                : (isPl
                  ? `🚂 Gdzie jest litera «${this.currentLesson.letter}» w słowie? (${done}/${total})`
                  : `🚂 Where is "${this.currentLesson.letter}" in the word? (${done}/${total})`);
            }
            if (this.lessonState.posRoundIdx >= total && !this.lessonState.posRewarded) {
              this.lessonState.posRewarded = true;
              this.onStarEarned(1);
              this.onWinEffect();
              const sec = this.container.querySelector('.primer-pos-section');
              if (sec) {
                sec.classList.add('section-completed');
                const st = sec.querySelector('.primer-section-title');
                if (st && !st.querySelector('.primer-done-badge')) {
                  st.insertAdjacentHTML('beforeend', '<span class="primer-done-badge">⭐ +1</span>');
                }
              }
              this.markStepDone('pos', { autoAdvanceVictory: true });
            }
            const curBody = this.container.querySelector('#primer-pos-body');
            if (curBody) {
              curBody.innerHTML = this.renderPosBodyHTML(this.currentLesson, this.lessonState);
              this.attachPosEvents();
            }
          }, 700);
        } else {
          btn.classList.add('wrong');
          sound.playError();
          setTimeout(() => btn.classList.remove('wrong'), 450);
        }
      });
    });
  }

  attachMissingEvents() {
    const body = this.container.querySelector('#primer-missing-body');
    if (!body || !this.lessonState || !this.currentLesson) return;

    const speakWordBtn = body.querySelector('#primer-missing-word-speak');
    if (speakWordBtn) {
      speakWordBtn.addEventListener('click', () => {
        sound.playLetterClick();
        sound.speakWord(speakWordBtn.dataset.word, this.lang);
      });
    }

    let locked = false;
    body.querySelectorAll('.primer-missing-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        if (locked || !this.lessonState || !this.currentLesson || this.lessonState.missingRewarded) return;
        const rounds = this.currentLesson.missingLetterRounds || [];
        const curRound = rounds[this.lessonState.missingRoundIdx];
        if (!curRound) return;

        const chosen = btn.dataset.letter;
        if (chosen === curRound.correctLetter) {
          locked = true;
          btn.classList.add('found');
          const wordEl = body.querySelector('#primer-missing-word');
          if (wordEl) {
            wordEl.innerHTML = this.renderMissingWordHTML(curRound, true);
          }
          sound.playSuccess();
          sound.speakWord(curRound.word, this.lang);

          const savedIdx = this.selectedLetterIndex;
          setTimeout(() => {
            if (!this.lessonState || this.selectedLetterIndex !== savedIdx) return;
            this.lessonState.missingRoundIdx += 1;
            const total = rounds.length;
            const isRu = this.lang === 'ru';
            const isPl = this.lang === 'pl';
            const titleEl = this.container.querySelector('#primer-missing-title');
            if (titleEl) {
              const done = Math.min(this.lessonState.missingRoundIdx, total);
              titleEl.textContent = isRu
                ? `🧩 Почини слово: вставь букву! (${done}/${total})`
                : (isPl
                  ? `🧩 Napraw słowo: wstaw literę! (${done}/${total})`
                  : `🧩 Fix the word: pick the missing letter! (${done}/${total})`);
            }
            if (this.lessonState.missingRoundIdx >= total && !this.lessonState.missingRewarded) {
              this.lessonState.missingRewarded = true;
              this.onStarEarned(1);
              this.onWinEffect();
              const sec = this.container.querySelector('.primer-missing-section');
              if (sec) {
                sec.classList.add('section-completed');
                const st = sec.querySelector('.primer-section-title');
                if (st && !st.querySelector('.primer-done-badge')) {
                  st.insertAdjacentHTML('beforeend', '<span class="primer-done-badge">⭐ +1</span>');
                }
              }
              this.markStepDone('missing', { autoAdvanceVictory: true });
            }
            const curBody = this.container.querySelector('#primer-missing-body');
            if (curBody) {
              curBody.innerHTML = this.renderMissingBodyHTML(this.currentLesson, this.lessonState);
              this.attachMissingEvents();
            }
          }, 800);
        } else {
          btn.classList.add('wrong');
          sound.playError();
          sound.speakLetter(chosen, this.lang);
          setTimeout(() => btn.classList.remove('wrong'), 450);
        }
      });
    });
  }

  // ==========================================
  // РЕЖИМ 2: Викторина «Где буква?»
  // ==========================================
  startNewQuizRound() {
    if (this.quizTimer) {
      clearTimeout(this.quizTimer);
      this.quizTimer = null;
    }
    if (this.speakTimer) {
      clearTimeout(this.speakTimer);
      this.speakTimer = null;
    }
    if (this.lessonVictoryTimer) {
      clearTimeout(this.lessonVictoryTimer);
      this.lessonVictoryTimer = null;
    }
    this.quizAnswered = false;
    const rawData = this.getActiveAlphabetList();
    const data = filterLettersByBukvar(rawData, (d) => d.letter, this.lang, {
      masteredSet: this.masteredLetters,
      minCount: 3
    });

    // Выбираем неиспользованную целевую букву (без повторов подряд)
    let available = data.filter(d => !this.usedQuizLetters.has(d.letter) && d.letter !== this.lastQuizLetter);
    if (available.length === 0) {
      this.usedQuizLetters.clear();
      available = data.filter(d => d.letter !== this.lastQuizLetter);
      if (available.length === 0) available = data;
    }

    const target = pickSmartCandidate(available, (d) => d.letter, {
      kind: 'letter',
      lang: this.lang
    }) || shuffleArray(available)[0];
    this.quizTarget = target;
    this.lastQuizLetter = target.letter;
    this.usedQuizLetters.add(target.letter);

    // Выбираем 2 других случайных буквы в качестве дистракторов
    const otherLetters = data.filter(d => d.letter !== target.letter);
    const shuffledOthers = shuffleArray(otherLetters);
    const distractors = shuffledOthers.slice(0, 2);

    // Перемешиваем варианты ответов (3 больших варианта)
    this.quizOptions = shuffleArray([target, ...distractors]);

    this.render();

    // Озвучиваем вопрос: "Где буква М?"
    this.speakTimer = setTimeout(() => {
      this.speakTimer = null;
      sound.speakQuestion(this.quizTarget.letter, this.lang);
    }, 300);
  }

  renderQuizHTML() {
    const isRu = this.lang === 'ru';
    const isPl = this.lang === 'pl';
    const promptText = isRu ? 'Где буква' : (isPl ? 'Gdzie jest litera' : 'Where is letter');
    const repeatText = isRu ? 'Повторить' : (isPl ? 'Powtórz' : 'Repeat');
    const repeatTitle = isRu ? 'Повторить вопрос' : (isPl ? 'Powtórz pytanie' : 'Repeat question');
    const feedbackDefault = isRu 
      ? 'Нажми на правильную букву!' 
      : (isPl ? 'Kliknij na odpowiednią literę!' : 'Tap the correct letter!');

    return `
      <div class="ab-quiz-box">
        <div class="ab-quiz-header">
          <div class="ab-quiz-prompt">
            ${promptText} 
            <span class="ab-target-letter-badge">${this.quizTarget.letter}</span> ?
          </div>
          <button class="ab-quiz-repeat-btn" id="ab-quiz-repeat" title="${repeatTitle}">
            🔊 ${repeatText}
          </button>
        </div>

        <div class="ab-quiz-options">
          ${this.quizOptions.map((opt, i) => `
            <button class="ab-quiz-btn" data-letter="${opt.letter}" data-idx="${i}">
              <span class="ab-quiz-btn-letter">${opt.letter}</span>
              <span class="ab-quiz-btn-emoji">${opt.emoji}</span>
              <span class="ab-quiz-btn-word">${opt.word}</span>
            </button>
          `).join('')}
        </div>

        <div class="ab-quiz-feedback" id="ab-quiz-feedback">
          ${feedbackDefault}
        </div>
      </div>
    `;
  }

  handleQuizChoice(btn, letter) {
    if (this.quizAnswered) return;

    const isRu = this.lang === 'ru';
    const isPl = this.lang === 'pl';
    const feedbackEl = this.container.querySelector('#ab-quiz-feedback');

    if (letter === this.quizTarget.letter) {
      // ПРАВИЛЬНО!
      recordAttempt({ kind: 'letter', lang: this.lang, item: this.quizTarget.letter, ok: true, mode: 'letters' });
      this.quizAnswered = true;
      btn.classList.add('correct');
      sound.playSuccess();
      sound.speakLetterAndWord(this.quizTarget.letter, this.quizTarget.word, this.lang);

      const successExcl = isRu ? 'Ура! Правильно!' : (isPl ? 'Brawo! Dobrze!' : 'Great job! Correct!');
      if (feedbackEl) {
        feedbackEl.innerHTML = `⭐ <strong>${successExcl}</strong>`;
        feedbackEl.style.color = '#10b981';
      }

      this.onStarEarned(1);
      this.onWinEffect();

      // Переход к следующему вопросу
      if (this.quizTimer) clearTimeout(this.quizTimer);
      this.quizTimer = setTimeout(() => {
        this.quizTimer = null;
        this.startNewQuizRound();
      }, 2000);

    } else {
      // НЕПРАВИЛЬНО (мягкая подсказка без штрафа)
      recordAttempt({ kind: 'letter', lang: this.lang, item: this.quizTarget.letter, ok: false, mode: 'letters' });
      btn.classList.add('wrong');
      sound.playError();

      const chosenItem = this.quizOptions.find(o => o.letter === letter);
      const chosenWord = chosenItem ? chosenItem.word : '';

      if (feedbackEl) {
        feedbackEl.textContent = isRu 
          ? `Это буква ${letter} (${chosenWord}). Попробуй еще!` 
          : (isPl
              ? `To jest litera ${letter} (${chosenWord}). Spróbuj jeszcze raz!`
              : `That is letter ${letter} (${chosenWord}). Try again!`);
        feedbackEl.style.color = '#ef4444';
      }

      // Голосовая подсказка
      if (this.speakTimer) clearTimeout(this.speakTimer);
      this.speakTimer = setTimeout(() => {
        this.speakTimer = null;
        sound.speakLetterAndWord(letter, chosenWord, this.lang);
      }, 250);
    }
  }

  attachEvents() {
    // Переключение подрежимов
    const btnExplore = this.container.querySelector('#ab-btn-explore');
    const btnTrace = this.container.querySelector('#ab-btn-trace');
    const btnPuzzle = this.container.querySelector('#ab-btn-puzzle');
    const btnQuiz = this.container.querySelector('#ab-btn-quiz');
    const btnMirror = this.container.querySelector('#ab-btn-mirror');

    if (btnExplore) btnExplore.addEventListener('click', () => this.switchSubMode('explore'));
    if (btnTrace) btnTrace.addEventListener('click', () => this.switchSubMode('trace'));
    if (btnPuzzle) btnPuzzle.addEventListener('click', () => this.switchSubMode('puzzle'));
    if (btnQuiz) btnQuiz.addEventListener('click', () => this.switchSubMode('quiz'));
    if (btnMirror) btnMirror.addEventListener('click', () => this.switchSubMode('mirror'));

    if (this.subMode === 'explore') {
      const contentArea = this.container.querySelector('#ab-content-area');
      const btnOrderBukvar = this.container.querySelector('#ab-order-bukvar');
      const btnOrderAlphabet = this.container.querySelector('#ab-order-alphabet');
      if (btnOrderBukvar) {
        btnOrderBukvar.addEventListener('click', () => {
          if (this.orderMode === 'bukvar') return;
          this.orderMode = 'bukvar';
          sound.playLetterClick();
          this.render();
        });
      }
      if (btnOrderAlphabet) {
        btnOrderAlphabet.addEventListener('click', () => {
          if (this.orderMode === 'alphabet') return;
          this.orderMode = 'alphabet';
          sound.playLetterClick();
          this.render();
        });
      }

      const btnPhonics = this.container.querySelector('#ab-mode-phonics');
      const btnNames = this.container.querySelector('#ab-mode-names');
      if (btnPhonics) {
        btnPhonics.addEventListener('click', () => {
          if (this.phonicsMode) return;
          this.phonicsMode = true;
          sound.playLetterClick();
          this.render();
        });
      }
      if (btnNames) {
        btnNames.addEventListener('click', () => {
          if (!this.phonicsMode) return;
          this.phonicsMode = false;
          sound.playLetterClick();
          this.render();
        });
      }

      if (contentArea) {
        contentArea.querySelectorAll('.bukvar-trail-node').forEach(node => {
          node.addEventListener('click', () => {
            sound.playLetterClick();
            const targetId = node.dataset.stageTarget;
            const sec = targetId ? contentArea.querySelector(`section[data-stage-id="${targetId}"]`) : null;
            if (sec && typeof sec.scrollIntoView === 'function') {
              sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
          });
        });
        contentArea.querySelectorAll('.bukvar-milestone-chip').forEach(chip => {
          chip.addEventListener('click', () => {
            sound.playLetterClick();
            this.speakReadableText(chip.dataset.read);
          });
        });
      }

      const cards = this.container.querySelectorAll('.ab-letter-card');
      cards.forEach(card => {
        card.addEventListener('click', () => {
          const idx = parseInt(card.dataset.index);
          this.openLetterModal(idx);
        });
      });

      const digraphCards = this.container.querySelectorAll('.ab-digraph-card');
      digraphCards.forEach(card => {
        card.addEventListener('click', () => {
          this.openDigraphModal(card.dataset.code);
        });
      });

      if (this.selectedLetterItem) {
        this.attachModalEvents();
      } else if (this.selectedDigraph) {
        this.attachDigraphModalEvents();
      }
    } else if (this.subMode === 'quiz') {
      // Викторина
      const repeatBtn = this.container.querySelector('#ab-quiz-repeat');
      if (repeatBtn) {
        repeatBtn.addEventListener('click', () => {
          sound.playLetterClick();
          sound.speakQuestion(this.quizTarget.letter, this.lang);
        });
      }

      const choiceBtns = this.container.querySelectorAll('.ab-quiz-btn');
      choiceBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          const letter = btn.dataset.letter;
          this.handleQuizChoice(btn, letter);
        });
      });
    }
  }
}
