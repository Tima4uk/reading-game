// Модуль «Умные слова»: «Найди рифму», «Лишнее слово» и «Прочитай сам (Слово ➔ Картинка)»
import { RHYMES_DATA, ODD_ONE_OUT_DATA, WORDS_DATA, WORDS_DATA_HARD, shuffleArray } from './data.js?v=47';
import { sound } from './audio.js?v=47';
import { recordAttempt, pickSmartCandidate, getCustomWordsForLang } from './learning-store.js?v=47';
import { filterWordsByBukvar } from './letter-lessons.js?v=47';

export class WordLogicGame {
  constructor(options = {}) {
    this.container = options.container;
    this.lang = options.lang || 'ru';
    this.difficulty = (typeof localStorage !== 'undefined' && localStorage.getItem('ws_difficulty') === 'hard') ? 'hard' : 'easy';
    this.onStarEarned = options.onStarEarned || (() => {});
    this.onWinEffect = options.onWinEffect || (() => {});

    this.showSubnav = options.showSubnav !== false;
    this.subMode = options.initialSubMode || 'rhyme'; // 'rhyme' | 'odd' | 'read'
    this.currentRhymeIndex = 0;
    this.currentOddIndex = 0;
    this.currentReadIndex = 0;

    this.shuffledRhymes = [];
    this.shuffledOdds = [];
    this.shuffledReadPool = [];
    this.usedReadWords = new Set();
    this.lastReadWord = '';
    this.usedRhymeWords = new Set();
    this.lastRhymeWord = '';
    this.usedOddWords = new Set();
    this.lastOddWord = '';
    this.currentReadRound = null;
    this.currentRhymeRound = null;
    this.currentOddRound = null;
    this.currentRhymeOptions = null;
    this.currentOddOptions = null;
    this.roundAnswered = false;
    this.nextTimer = null;
  }

  setDifficulty(diff, { rerender = false } = {}) {
    const cleanDiff = diff === 'hard' ? 'hard' : 'easy';
    if (this.difficulty === cleanDiff) return;
    this.difficulty = cleanDiff;
    this.usedReadWords.clear();
    this.shuffledReadPool = shuffleArray(this.getReadPool());
    this.currentReadRound = null;
    if (rerender && this.subMode === 'read' && this.container) {
      this.roundAnswered = false;
      this.render();
    }
  }

  stop() {
    if (this.nextTimer) {
      clearTimeout(this.nextTimer);
      this.nextTimer = null;
    }
  }

  setLanguage(lang) {
    this.stop();
    if (this.lang !== lang || this.shuffledRhymes.length === 0) {
      this.lang = lang;
      this.resetDecks();
    }
    this.roundAnswered = false;
    this.render();
  }

  resetDecks() {
    this.shuffledRhymes = shuffleArray(RHYMES_DATA[this.lang] || RHYMES_DATA.ru || []);
    this.shuffledOdds = shuffleArray(ODD_ONE_OUT_DATA[this.lang] || ODD_ONE_OUT_DATA.ru || []);
    this.shuffledReadPool = shuffleArray(this.getReadPool());
    this.usedReadWords.clear();
    this.usedRhymeWords.clear();
    this.usedOddWords.clear();
    this.currentRhymeIndex = 0;
    this.currentOddIndex = 0;
    this.currentReadIndex = 0;
    this.currentReadRound = null;
    this.currentRhymeRound = null;
    this.currentOddRound = null;
    this.currentRhymeOptions = null;
    this.currentOddOptions = null;
  }

  pickNextSmartItem(list, usedSet, lastKey, getKey) {
    if (!Array.isArray(list) || list.length === 0) return null;
    let avail = list.filter(x => !usedSet.has(getKey(x)) && getKey(x) !== lastKey);
    if (avail.length === 0) {
      usedSet.clear();
      avail = list.filter(x => getKey(x) !== lastKey);
      if (avail.length === 0) avail = list;
    }
    const chosen = pickSmartCandidate(avail, getKey, { kind: 'word', lang: this.lang }) || shuffleArray(avail)[0];
    if (chosen) usedSet.add(getKey(chosen));
    return chosen;
  }

  getRhymeRound() {
    if (!this.currentRhymeRound) {
      const list = this.shuffledRhymes.length ? this.shuffledRhymes : (RHYMES_DATA[this.lang] || []);
      this.currentRhymeRound = this.pickNextSmartItem(list, this.usedRhymeWords, this.lastRhymeWord, r => r.target.word);
      if (this.currentRhymeRound) {
        this.lastRhymeWord = this.currentRhymeRound.target.word;
      }
    }
    return this.currentRhymeRound;
  }

  getOddRound() {
    if (!this.currentOddRound) {
      const list = this.shuffledOdds.length ? this.shuffledOdds : (ODD_ONE_OUT_DATA[this.lang] || []);
      this.currentOddRound = this.pickNextSmartItem(list, this.usedOddWords, this.lastOddWord, r => r.oddWord);
      if (this.currentOddRound) {
        this.lastOddWord = this.currentOddRound.oddWord;
      }
    }
    return this.currentOddRound;
  }

  start() {
    this.stop();
    this.roundAnswered = false;
    if (this.shuffledRhymes.length === 0) {
      this.resetDecks();
    }
    this.render();
  }

  switchSubMode(mode) {
    this.stop();
    sound.stopSpeech();
    this.subMode = mode;
    sound.playLetterClick();
    this.roundAnswered = false;
    this.render();
  }

  openSubMode(mode) {
    this.stop();
    this.subMode = mode;
    this.roundAnswered = false;
    if (this.shuffledRhymes.length === 0) {
      this.resetDecks();
    }
    this.render();
  }

  render() {
    const isRu = this.lang === 'ru';
    const isPl = this.lang === 'pl';

    const rhymeTab = isRu ? 'Найди рифму' : (isPl ? 'Znajdź rym' : 'Find Rhyme');
    const oddTab = isRu ? 'Лишнее слово' : (isPl ? 'Co nie pasuje?' : 'Odd One Out');
    const readTab = isRu ? 'Прочитай сам' : (isPl ? 'Czytam sam' : 'Read & Match');

    this.container.innerHTML = `
      <div class="wl-wrapper">
        ${this.showSubnav ? `
          <!-- Переключатель подрежимов -->
          <div class="wl-subnav">
            <button class="wl-subnav-btn ${this.subMode === 'rhyme' ? 'active' : ''}" id="wl-btn-rhyme">
              🎵 ${rhymeTab}
            </button>
            <button class="wl-subnav-btn ${this.subMode === 'odd' ? 'active' : ''}" id="wl-btn-odd">
              🧠 ${oddTab}
            </button>
            <button class="wl-subnav-btn ${this.subMode === 'read' ? 'active' : ''}" id="wl-btn-read">
              👁️ ${readTab}
            </button>
          </div>
        ` : ''}

        <div class="wl-content">
          ${this.subMode === 'rhyme' 
            ? this.renderRhymeHTML() 
            : (this.subMode === 'odd' ? this.renderOddHTML() : this.renderReadHTML())}
        </div>
      </div>
    `;

    this.attachEvents();
  }

  // ==========================================
  // РЕЖИМ: НАЙДИ РИФМУ
  // ==========================================
  renderRhymeHTML() {
    const isRu = this.lang === 'ru';
    const isPl = this.lang === 'pl';
    const round = this.getRhymeRound();

    // Варианты ответов: 1 правильный + дистракторы (перемешиваем заново для каждого раунда)
    if (!this.currentRhymeOptions) {
      this.currentRhymeOptions = shuffleArray([round.correct, ...round.distractors]);
    }

    const promptText = isRu ? 'Подбери рифму к слову:' : (isPl ? 'Dobierz rym do słowa:' : 'Find the rhyming word for:');
    const soundTitle = isRu ? 'Послушать' : (isPl ? 'Posłuchaj' : 'Listen');
    const feedbackPrompt = isRu ? 'Что звучит складно?' : (isPl ? 'Co brzmi podobnie?' : 'Which words sound alike?');

    return `
      <div class="wl-box">
        <div class="wl-prompt">
          ${promptText}
        </div>

        <div class="wl-target-card" id="wl-target-rhyme">
          <span class="wl-target-emoji">${round.target.emoji}</span>
          <span class="wl-target-word">${round.target.word}</span>
          <span class="wl-sound-icon" title="${soundTitle}">🔊</span>
        </div>

        <div class="wl-options-grid">
          ${this.currentRhymeOptions.map((opt, i) => `
            <button class="wl-option-btn" data-word="${opt.word}" data-is-correct="${opt.word === round.correct.word}">
              <span class="wl-option-emoji">${opt.emoji}</span>
              <span class="wl-option-word">${opt.word}</span>
            </button>
          `).join('')}
        </div>

        <div class="wl-feedback" id="wl-feedback">
          ${feedbackPrompt}
        </div>
      </div>
    `;
  }

  handleRhymeChoice(btn, isCorrect, chosenWord) {
    if (this.roundAnswered) return;

    const isRu = this.lang === 'ru';
    const isPl = this.lang === 'pl';
    const round = this.getRhymeRound();
    const feedbackEl = this.container.querySelector('#wl-feedback');

    recordAttempt({ kind: 'word', lang: this.lang, item: round.target.word, ok: isCorrect, mode: 'words' });

    if (isCorrect) {
      this.roundAnswered = true;
      btn.classList.add('correct');
      sound.playSuccess();
      sound.speakRhyme(round.target.word, round.correct.word, this.lang);

      const rhymeExcl = isRu ? 'В рифму!' : (isPl ? 'Rymuje się!' : 'They rhyme!');
      if (feedbackEl) {
        feedbackEl.innerHTML = `⭐ <strong>${round.target.word} — ${round.correct.word}! ${rhymeExcl}</strong>`;
        feedbackEl.style.color = '#10b981';
      }

      this.onStarEarned(2);
      this.onWinEffect();

      this.stop();
      this.nextTimer = setTimeout(() => {
        this.nextTimer = null;
        this.currentRhymeIndex++;
        this.currentRhymeRound = null;
        this.currentRhymeOptions = null;
        this.roundAnswered = false;
        this.render();
      }, 2300);

    } else {
      btn.classList.add('wrong');
      sound.playError();

      if (feedbackEl) {
        feedbackEl.textContent = isRu 
          ? `«${chosenWord}» не рифмуется с «${round.target.word}». Попробуй еще!` 
          : (isPl 
              ? `«${chosenWord}» nie rymuje się z «${round.target.word}». Spróbuj jeszcze raz!` 
              : `"${chosenWord}" does not rhyme with "${round.target.word}". Try again!`);
        feedbackEl.style.color = '#ef4444';
      }

      sound.speakWord(chosenWord, this.lang);
    }
  }

  // ==========================================
  // РЕЖИМ: ЛИШНЕЕ СЛОВО
  // ==========================================
  renderOddHTML() {
    const isRu = this.lang === 'ru';
    const isPl = this.lang === 'pl';
    const round = this.getOddRound();

    if (!this.currentOddOptions) {
      this.currentOddOptions = shuffleArray(round.items);
    }

    const promptText = isRu ? 'Какое слово здесь лишнее?' : (isPl ? 'Które słowo tu nie pasuje?' : 'Which word does not belong?');
    const feedbackPrompt = isRu 
      ? 'Прочитай слова и найди то, что не подходит к остальным!' 
      : (isPl ? 'Przeczytaj słowa i wskaż to, które nie pasuje!' : 'Read the words and find the one that doesn’t fit!');

    return `
      <div class="wl-box">
        <div class="wl-prompt">
          ${promptText}
        </div>

        <div class="wl-odd-grid">
          ${this.currentOddOptions.map(item => `
            <button class="wl-odd-btn" data-word="${item.word}" data-is-odd="${item.word === round.oddWord}">
              <span class="wl-odd-emoji">${item.emoji}</span>
              <span class="wl-odd-word">${item.word}</span>
            </button>
          `).join('')}
        </div>

        <div class="wl-feedback" id="wl-feedback">
          ${feedbackPrompt}
        </div>
      </div>
    `;
  }

  handleOddChoice(btn, isOdd, chosenWord) {
    if (this.roundAnswered) return;

    const isRu = this.lang === 'ru';
    const isPl = this.lang === 'pl';
    const round = this.getOddRound();
    const feedbackEl = this.container.querySelector('#wl-feedback');

    recordAttempt({ kind: 'word', lang: this.lang, item: round.oddWord, ok: isOdd, mode: 'words' });

    if (isOdd) {
      this.roundAnswered = true;
      btn.classList.add('correct');
      sound.playSuccess();
      sound.speakExplanation(round.explanation, this.lang);

      if (feedbackEl) {
        feedbackEl.innerHTML = `⭐ <strong>${round.explanation}</strong>`;
        feedbackEl.style.color = '#10b981';
      }

      this.onStarEarned(2);
      this.onWinEffect();

      this.stop();
      this.nextTimer = setTimeout(() => {
        this.nextTimer = null;
        this.currentOddIndex++;
        this.currentOddRound = null;
        this.currentOddOptions = null;
        this.roundAnswered = false;
        this.render();
      }, 3000);

    } else {
      btn.classList.add('wrong');
      sound.playError();

      if (feedbackEl) {
        feedbackEl.textContent = isRu 
          ? `«${chosenWord}» подходит к группе. Ищи другое!` 
          : (isPl
              ? `«${chosenWord}» pasuje do reszty. Szukaj dalej!`
              : `"${chosenWord}" fits with the group. Look for another!`);
        feedbackEl.style.color = '#ef4444';
      }

      sound.speakWord(chosenWord, this.lang);
    }
  }

  // ==========================================
  // РЕЖИМ: ПРОЧИТАЙ САМ (СЛОВО ➔ КАРТИНКА)
  // ==========================================
  getReadPool() {
    let list = [];
    if (this.difficulty === 'hard') {
      const hardPool = WORDS_DATA_HARD[this.lang] || [];
      const normalPool = WORDS_DATA[this.lang] || [];
      list = [...hardPool, ...normalPool.filter(w => w.word && w.word.length >= 5)];
    } else {
      const normalPool = WORDS_DATA[this.lang] || [];
      list = normalPool.filter(w => w.word && w.word.length <= 5);
    }
    if (list.length === 0) {
      list = WORDS_DATA[this.lang] || WORDS_DATA.ru || [];
    }

    const custom = getCustomWordsForLang(this.lang, this.difficulty, { maxLen: 12, allowSpaces: false });
    if (custom.length > 0) {
      list = [...list, ...custom];
    }

    const seenWords = new Set();
    const seenEmojis = new Set();
    const pool = [];
    for (const item of list) {
      if (!item || !item.word || !item.emoji) continue;
      const wKey = String(item.word).toUpperCase();
      if (seenWords.has(wKey) || seenEmojis.has(item.emoji)) continue;
      seenWords.add(wKey);
      seenEmojis.add(item.emoji);
      pool.push(item);
    }
    return filterWordsByBukvar(pool, w => w.word, this.lang, { minCount: 4 });
  }

  getReadRound() {
    if (this.currentReadRound) {
      return this.currentReadRound;
    }
    const pool = this.getReadPool();
    this.shuffledReadPool = pool;

    let available = pool.filter(w => !this.usedReadWords.has(w.word) && w.word !== this.lastReadWord);
    if (available.length === 0) {
      this.usedReadWords.clear();
      available = pool.filter(w => w.word !== this.lastReadWord);
      if (available.length === 0) available = pool;
    }

    const customAvail = available.filter(w => w.isCustom);
    const target = (customAvail.length > 0 && Math.random() < 0.3)
      ? shuffleArray(customAvail)[0]
      : (pickSmartCandidate(available, w => w.word, { kind: 'word', lang: this.lang }) || shuffleArray(available)[0]);

    this.lastReadWord = target.word;
    this.usedReadWords.add(target.word);

    // 3 случайных дистрактора с другими словами и эмодзи
    const otherItems = shuffleArray(pool.filter(w => w.word !== target.word && w.emoji !== target.emoji));
    const distractors = otherItems.slice(0, 3);

    const options = shuffleArray([target, ...distractors]);

    this.currentReadRound = { target, options };
    return this.currentReadRound;
  }

  renderReadHTML() {
    const isRu = this.lang === 'ru';
    const isPl = this.lang === 'pl';

    const round = this.getReadRound();

    const promptText = isRu 
      ? 'Прочитай слово и выбери картинку:' 
      : (isPl ? 'Przeczytaj słowo i wybierz obrazek:' : 'Read the word and pick the picture:');

    const readSelfBadge = isRu ? 'Читай сам 👁️' : (isPl ? 'Czytaj sam 👁️' : 'Read yourself 👁️');
    const feedbackPrompt = isRu 
      ? 'Какая картинка подходит к слову?' 
      : (isPl ? 'Który obrazek pasuje do słowa?' : 'Which picture matches the word?');

    return `
      <div class="wl-box">
        <div class="wl-prompt">
          ${promptText}
        </div>

        <div class="wl-read-card">
          <span class="wl-read-word">${round.target.word}</span>
          <span class="wl-read-badge">${readSelfBadge}</span>
        </div>

        <div class="wl-read-grid">
          ${round.options.map(opt => `
            <button class="wl-read-btn" data-word="${opt.word}" data-is-correct="${opt.word === round.target.word}" title="${round.target.word}">
              <span class="wl-read-emoji">${opt.emoji}</span>
            </button>
          `).join('')}
        </div>

        <div class="wl-feedback" id="wl-feedback">
          ${feedbackPrompt}
        </div>
      </div>
    `;
  }

  handleReadChoice(btn, isCorrect, chosenWord) {
    if (this.roundAnswered) return;

    const isRu = this.lang === 'ru';
    const isPl = this.lang === 'pl';
    const round = this.currentReadRound;
    const feedbackEl = this.container.querySelector('#wl-feedback');

    recordAttempt({ kind: 'word', lang: this.lang, item: round.target.word, ok: isCorrect, mode: 'words' });

    if (isCorrect) {
      this.roundAnswered = true;
      btn.classList.add('correct');
      sound.playSuccess();
      // Озвучиваем слово в награду! Ребёнок услышит правильное произношение
      sound.speakWord(round.target.word, this.lang);

      if (feedbackEl) {
        const correctPraise = isRu ? 'Правильно!' : (isPl ? 'Wspaniale!' : 'Correct!');
        feedbackEl.innerHTML = `⭐ <strong>${correctPraise} «${round.target.word}» ${round.target.emoji}</strong>`;
        feedbackEl.style.color = '#10b981';
      }

      this.onStarEarned(1);
      this.onWinEffect();

      this.stop();
      this.nextTimer = setTimeout(() => {
        this.nextTimer = null;
        this.currentReadIndex++;
        this.currentReadRound = null;
        this.roundAnswered = false;
        this.render();
      }, 1500);

    } else {
      btn.classList.add('wrong');
      sound.playError();

      if (feedbackEl) {
        feedbackEl.textContent = isRu 
          ? 'Попробуй еще раз! Прочитай слово внимательно.' 
          : (isPl 
              ? 'Spróbuj jeszcze raz! Przeczytaj słowo uważnie.' 
              : 'Try again! Read the word carefully.');
        feedbackEl.style.color = '#ef4444';
      }
    }
  }

  attachEvents() {
    const btnRhyme = this.container.querySelector('#wl-btn-rhyme');
    const btnOdd = this.container.querySelector('#wl-btn-odd');
    const btnRead = this.container.querySelector('#wl-btn-read');

    if (btnRhyme) btnRhyme.addEventListener('click', () => this.switchSubMode('rhyme'));
    if (btnOdd) btnOdd.addEventListener('click', () => this.switchSubMode('odd'));
    if (btnRead) btnRead.addEventListener('click', () => this.switchSubMode('read'));

    if (this.subMode === 'rhyme') {
      const targetCard = this.container.querySelector('#wl-target-rhyme');
      const round = this.getRhymeRound();

      if (targetCard) {
        targetCard.addEventListener('click', () => {
          sound.playLetterClick();
          sound.speakWord(round.target.word, this.lang);
        });
      }

      const optBtns = this.container.querySelectorAll('.wl-option-btn');
      optBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          const isCorrect = btn.dataset.isCorrect === 'true';
          const word = btn.dataset.word;
          this.handleRhymeChoice(btn, isCorrect, word);
        });
      });

    } else if (this.subMode === 'odd') {
      // Режим «Лишнее слово»
      const oddBtns = this.container.querySelectorAll('.wl-odd-btn');
      oddBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          const isOdd = btn.dataset.isOdd === 'true';
          const word = btn.dataset.word;
          this.handleOddChoice(btn, isOdd, word);
        });
      });
    } else if (this.subMode === 'read') {
      // Режим «Прочитай сам (Слово ➔ Картинка)»
      const readBtns = this.container.querySelectorAll('.wl-read-btn');
      readBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          const isCorrect = btn.dataset.isCorrect === 'true';
          const word = btn.dataset.word;
          this.handleReadChoice(btn, isCorrect, word);
        });
      });
    }
  }
}
