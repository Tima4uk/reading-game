import { WORDS_DATA, WORDS_DATA_HARD, POLISH_ALPHABET, RUSSIAN_ALPHABET, ENGLISH_ALPHABET, VOWELS, shuffleArray } from './data.js?v=43';
import { sound } from './audio.js?v=43';
import { recordAttempt, getWeakItems, getCustomWordsForLang } from './learning-store.js?v=43';

export class WordSearchGame {
  constructor(options = {}) {
    this.container = options.container;
    this.lang = options.lang || 'ru';
    this.difficulty = localStorage.getItem('ws_difficulty') || 'easy'; // 'easy' (6x6) | 'hard' (8x8)
    this.hideIcons = localStorage.getItem('ws_hide_icons') === 'true';
    this.gridSize = this.difficulty === 'hard' ? 8 : 6;
    this.onWordFound = options.onWordFound || (() => { });
    this.onGameComplete = options.onGameComplete || (() => { });

    this.wordsToFind = [];
    this.foundWords = new Set();
    this.usedWords = new Set();
    this.grid = []; // 2D массив { letter, row, col, foundColor }
    this.selectedCells = [];
    this.isSelecting = false;
    this.selectionStart = null;
    this.autoClearTimer = null;
    this.winTimer = null;
    this._onPointerMove = null;
    this._onPointerUp = null;

    // Палитра мягких цветов для выделения найденных слов
    this.colors = [
      '#FFD166', // солнечный желтый
      '#06D6A0', // мятный
      '#118AB2', // небесный
      '#FF6B6B', // коралловый
      '#B388FF', // лавандовый
      '#FFA07A', // персиковый
      '#4ADE80', // светло-зеленый
      '#F472B6'  // розовый
    ];
  }

  setLanguage(lang) {
    if (this.lang !== lang) {
      this.lang = lang;
      this.usedWords.clear();
    }
    this.startNewGame();
  }

  setDifficulty(diff) {
    if (this.difficulty === diff) return;
    this.difficulty = diff;
    this.gridSize = diff === 'hard' ? 8 : 6;
    localStorage.setItem('ws_difficulty', diff);
    this.usedWords.clear();
    sound.playLetterClick();
    this.startNewGame();
  }

  toggleIcons() {
    this.hideIcons = !this.hideIcons;
    localStorage.setItem('ws_hide_icons', this.hideIcons ? 'true' : 'false');
    sound.playLetterClick();
    this.render();
  }

  cleanupListeners() {
    if (this.autoClearTimer) {
      clearTimeout(this.autoClearTimer);
      this.autoClearTimer = null;
    }
    if (this._onPointerMove) {
      window.removeEventListener('pointermove', this._onPointerMove);
      this._onPointerMove = null;
    }
    if (this._onPointerUp) {
      window.removeEventListener('pointerup', this._onPointerUp);
      window.removeEventListener('pointercancel', this._onPointerUp);
      this._onPointerUp = null;
    }
  }

  stop() {
    this.cleanupListeners();
    if (this.winTimer) {
      clearTimeout(this.winTimer);
      this.winTimer = null;
    }
  }

  startNewGame() {
    this.stop();
    this.foundWords.clear();
    this.selectedCells = [];
    this.isSelecting = false;

    let candidateWords = [];
    let targetCount = 4;

    if (this.difficulty === 'hard') {
      this.gridSize = 8;
      targetCount = 5;
      const hardPool = WORDS_DATA_HARD[this.lang] || [];
      const normalPool = WORDS_DATA[this.lang] || [];
      candidateWords = [...hardPool, ...normalPool.filter(w => w.word.length >= 5 && w.word.length <= 8)];
    } else {
      this.gridSize = 6;
      targetCount = 4;
      const normalPool = WORDS_DATA[this.lang] || [];
      candidateWords = normalPool.filter(w => w.word.length <= 6);
    }

    const customWords = getCustomWordsForLang(this.lang, this.difficulty, { maxLen: this.gridSize, allowSpaces: false });
    if (customWords.length > 0) {
      const seen = new Set(candidateWords.map(w => w.word));
      candidateWords = [...candidateWords, ...customWords.filter(c => !seen.has(c.word))];
    }

    // Делим слова на еще не показанные в недавних раундах и уже показанные
    const freshWords = candidateWords.filter(w => !this.usedWords.has(w.word));
    if (freshWords.length < targetCount * 2) {
      this.usedWords.clear();
    }
    const weakSet = new Set(getWeakItems(undefined, { kind: 'word', lang: this.lang, limit: 12 }).map(w => w.item));
    const unusedRaw = shuffleArray(candidateWords.filter(w => !this.usedWords.has(w.word)));
    const priorityPool = unusedRaw.filter(w => w.isCustom || weakSet.has(w.word)).slice(0, 2);
    const priorityWordsSet = new Set(priorityPool.map(w => w.word));
    const unusedPool = [...priorityPool, ...unusedRaw.filter(w => !priorityWordsSet.has(w.word))];
    const usedPool = shuffleArray(candidateWords.filter(w => this.usedWords.has(w.word)));
    const shuffled = [...unusedPool, ...usedPool];
    this.wordsToFind = [];

    // Генерируем поле и размещаем слова
    this.generateBoard(shuffled, targetCount);
    this.wordsToFind.forEach(w => this.usedWords.add(w.word));
    this.render();
  }

  generateBoard(candidateWords, targetCount = 4) {
    const size = this.gridSize;
    let placedWords = [];

    // Пробуем сгенерировать поле (до 30 попыток при коллизиях)
    for (let attempt = 0; attempt < 30; attempt++) {
      this.grid = Array.from({ length: size }, (_, r) =>
        Array.from({ length: size }, (_, c) => ({
          letter: '',
          row: r,
          col: c,
          foundColor: null
        }))
      );

      placedWords = [];
      const attemptCandidates = attempt === 0 ? candidateWords : shuffleArray(candidateWords);
      for (const item of attemptCandidates) {
        if (placedWords.length >= targetCount) break;
        // Избегаем дубликатов одинаковых слов
        if (placedWords.some(p => p.word === item.word)) continue;

        if (this.placeWord(item.word, item)) {
          placedWords.push(item);
        }
      }

      if (placedWords.length >= targetCount) break;
    }

    this.wordsToFind = placedWords;

    // Заполняем пустые клетки равномерно перемешанными буквами алфавита (без повторов соседних клеток)
    const alphabet = this.lang === 'ru' 
      ? RUSSIAN_ALPHABET 
      : (this.lang === 'pl' ? POLISH_ALPHABET : ENGLISH_ALPHABET);
    let letterBag = shuffleArray(alphabet);
    let bagIdx = 0;

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!this.grid[r][c].letter) {
          if (bagIdx >= letterBag.length) {
            letterBag = shuffleArray(alphabet);
            bagIdx = 0;
          }
          let chosenChar = letterBag[bagIdx++];
          const upChar = r > 0 ? this.grid[r - 1][c].letter : '';
          const leftChar = c > 0 ? this.grid[r][c - 1].letter : '';
          if (chosenChar === upChar || chosenChar === leftChar) {
            const alt = letterBag.find(ch => ch !== upChar && ch !== leftChar);
            if (alt) chosenChar = alt;
          }
          this.grid[r][c].letter = chosenChar;
        }
      }
    }
  }

  placeWord(word, meta) {
    const size = this.gridSize;
    const len = word.length;

    // Направления: в простом режиме только → и ↓. В сложном режиме: диагонали и назад!
    let directions = [
      { dr: 0, dc: 1 }, // вправо ->
      { dr: 1, dc: 0 }  // вниз |
    ];

    if (this.difficulty === 'hard') {
      directions.push(
        { dr: 1, dc: 1 },  // диагональ вправо-вниз ↘
        { dr: 1, dc: -1 }, // диагональ влево-вниз ↙
        { dr: 0, dc: -1 }  // назад влево <-
      );
    }

    directions = shuffleArray(directions);

    let positions = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        positions.push({ r, c });
      }
    }
    positions = shuffleArray(positions);

    for (const dir of directions) {
      for (const pos of positions) {
        const endR = pos.r + dir.dr * (len - 1);
        const endC = pos.c + dir.dc * (len - 1);

        if (endR >= 0 && endR < size && endC >= 0 && endC < size) {
          // Проверяем, можно ли положить слово
          let canPlace = true;
          for (let i = 0; i < len; i++) {
            const curR = pos.r + dir.dr * i;
            const curC = pos.c + dir.dc * i;
            const curCell = this.grid[curR][curC];
            if (curCell.letter !== '' && curCell.letter !== word[i]) {
              canPlace = false;
              break;
            }
          }

          if (canPlace) {
            // Размещаем слово
            for (let i = 0; i < len; i++) {
              const curR = pos.r + dir.dr * i;
              const curC = pos.c + dir.dc * i;
              this.grid[curR][curC].letter = word[i];
            }
            return true;
          }
        }
      }
    }

    return false;
  }

  render() {
    const isRu = this.lang === 'ru';
    const isPl = this.lang === 'pl';
    const isHard = this.difficulty === 'hard';

    const easyLabel = isRu ? 'Легкий 6×6' : (isPl ? 'Łatwy 6×6' : 'Easy 6×6');
    const hardLabel = isRu ? 'Мастер 8×8' : (isPl ? 'Mistrz 8×8' : 'Master 8×8');
    const noIconsLabel = isRu ? 'Без картинок' : (isPl ? 'Bez obrazków' : 'No icons');
    const soundTitle = isRu ? 'Послушать' : (isPl ? 'Posłuchaj' : 'Listen');

    this.container.innerHTML = `
      <div class="ws-game ${isHard ? 'ws-hard-mode' : ''}">
        <!-- Компактная панель управления сетки: Сложность + Слова для поиска -->
        <div class="ws-toolbar">
          <div class="ws-diff-bar">
            <button class="ws-diff-btn ${!isHard ? 'active' : ''}" id="ws-diff-easy">
              🐣 ${easyLabel}
            </button>
            <button class="ws-diff-btn ${isHard ? 'active' : ''}" id="ws-diff-hard">
              🚀 ${hardLabel}
            </button>
            <button class="ws-diff-btn ws-toggle-icons-btn ${this.hideIcons ? 'active' : ''}" id="ws-toggle-icons">
              ${this.hideIcons ? '🙈' : '🖼️'} ${noIconsLabel}
            </button>
          </div>

          <div class="ws-words-list">
            ${this.wordsToFind.map((item, idx) => {
              const isFound = this.foundWords.has(item.word);
              const showEmoji = !this.hideIcons || isFound;
              const color = isFound ? this.colors[idx % this.colors.length] : 'transparent';
              return `
                <button class="ws-word-badge ${isFound ? 'found' : ''}" 
                        data-word="${item.word}"
                        style="${isFound ? `background-color: ${color}; border-color: ${color};` : ''}">
                  ${showEmoji ? `<span class="ws-word-emoji">${item.emoji}</span>` : ''}
                  <div class="ws-word-text-group">
                    <span class="ws-word-text">${item.word}</span>
                    ${item.hint ? `<span class="ws-word-subhint">(${item.hint})</span>` : ''}
                  </div>
                  <span class="ws-sound-icon" title="${soundTitle}">🔊</span>
                </button>
              `;
            }).join('')}
          </div>
        </div>

        <div class="ws-grid-container">
          <div class="ws-grid ws-grid-${this.gridSize}" 
               style="grid-template-columns: repeat(${this.gridSize}, 1fr);" 
               id="ws-grid-board">
            ${this.grid.flatMap((row, r) =>
              row.map((cell, c) => {
                const bg = cell.foundColor ? `background-color: ${cell.foundColor};` : '';
                const foundCls = cell.foundColor ? 'cell-found' : '';
                return `
                  <div class="ws-cell ${foundCls}" 
                       data-r="${r}" data-c="${c}" 
                       style="${bg}">
                    ${cell.letter}
                  </div>
                `;
              })
            ).join('')}
          </div>
        </div>
      </div>
    `;

    this.attachEvents();
  }

  attachEvents() {
    this.cleanupListeners();

    // Переключение уровня сложности и отображения картинок
    const btnEasy = this.container.querySelector('#ws-diff-easy');
    const btnHard = this.container.querySelector('#ws-diff-hard');
    const btnToggleIcons = this.container.querySelector('#ws-toggle-icons');
    if (btnEasy) btnEasy.addEventListener('click', () => this.setDifficulty('easy'));
    if (btnHard) btnHard.addEventListener('click', () => this.setDifficulty('hard'));
    if (btnToggleIcons) btnToggleIcons.addEventListener('click', () => this.toggleIcons());

    const gridEl = this.container.querySelector('#ws-grid-board');
    const wordBadges = this.container.querySelectorAll('.ws-word-badge');

    // Клик на карточку слова в списке (произносит слово)
    wordBadges.forEach(badge => {
      badge.addEventListener('click', () => {
        const word = badge.dataset.word;
        sound.speakWord(word, this.lang);
        sound.playLetterClick();
      });
    });

    // Оптимизация для планшета: поддержка как свайпа, так и последовательных тапов
    let didMove = false;

    const resetAutoClear = () => {
      if (this.autoClearTimer) clearTimeout(this.autoClearTimer);
      this.autoClearTimer = setTimeout(() => {
        if (!this.isSelecting && this.selectedCells.length > 0) {
          this.selectedCells = [];
          this.updateSelectionVisuals();
        }
      }, 4000);
    };

    const onPointerDown = (e) => {
      e.preventDefault();
      const cell = this.getCellFromEvent(e);
      if (!cell) return;

      const r = parseInt(cell.dataset.r);
      const c = parseInt(cell.dataset.c);
      didMove = false;

      // Если уже была начата пошаговая цепочка тапов (без перетаскивания)
      if (this.selectedCells.length >= 1 && !this.isSelecting) {
        // Проверяем линию от первого элемента к текущему
        const line = this.getLineCells(this.selectedCells[0], { r, c });
        if (line && line.length > 1) {
          this.selectedCells = line;
          this.updateSelectionVisuals();
          sound.playLetterClick();
          const matched = this.checkSelectedWord(true); // true = сохранять подсветку при неудаче ненадолго
          if (!matched) {
            const letter = this.grid[r][c].letter;
            sound.speakLetter(letter, this.lang);
          }
          resetAutoClear();
          return;
        }
      }

      // Начинаем новое выделение
      this.isSelecting = true;
      this.selectionStart = { r, c };
      this.selectedCells = [this.selectionStart];
      this.updateSelectionVisuals();

      const letter = this.grid[r][c].letter;
      sound.playLetterClick();
      sound.speakLetter(letter, this.lang);
      resetAutoClear();
    };

    this._onPointerMove = (e) => {
      if (!this.isSelecting) return;
      e.preventDefault();

      const cell = this.getCellFromEvent(e);
      if (!cell) return;

      const r = parseInt(cell.dataset.r);
      const c = parseInt(cell.dataset.c);

      if (r !== this.selectionStart.r || c !== this.selectionStart.c) {
        didMove = true;
      }

      const lineCells = this.getLineCells(this.selectionStart, { r, c });
      if (lineCells) {
        if (lineCells.length !== this.selectedCells.length ||
          !lineCells.every((pt, i) => pt.r === this.selectedCells[i]?.r && pt.c === this.selectedCells[i]?.c)) {
          this.selectedCells = lineCells;
          this.updateSelectionVisuals();

          const lastPt = lineCells[lineCells.length - 1];
          const curLetter = this.grid[lastPt.r][lastPt.c].letter;
          sound.speakLetter(curLetter, this.lang);
        }
      }
    };

    this._onPointerUp = () => {
      if (!this.isSelecting) return;
      this.isSelecting = false;

      // Если было реальное движение пальцем/мышкой (свайп)
      if (didMove) {
        this.checkSelectedWord(false);
        this.selectedCells = [];
        this.updateSelectionVisuals();
      } else {
        // Одиночный тап: оставляем ячейку выбранной, ребенок может нажать следующую
        resetAutoClear();
      }
    };

    if (gridEl) {
      gridEl.addEventListener('pointerdown', onPointerDown);
    }
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
  }

  getCellFromEvent(e) {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (el && el.classList.contains('ws-cell')) {
      return el;
    }
    return null;
  }

  // Расчет прямой линии (горизонталь, вертикаль или диагональ)
  getLineCells(start, end) {
    const dr = end.r - start.r;
    const dc = end.c - start.c;

    // Горизонтально (слева направо или справа налево)
    if (dr === 0) {
      const step = dc > 0 ? 1 : -1;
      const count = Math.abs(dc) + 1;
      return Array.from({ length: count }, (_, i) => ({ r: start.r, c: start.c + i * step }));
    }

    // Вертикально (сверху вниз или снизу вверх)
    if (dc === 0) {
      const step = dr > 0 ? 1 : -1;
      const count = Math.abs(dr) + 1;
      return Array.from({ length: count }, (_, i) => ({ r: start.r + i * step, c: start.c }));
    }

    // Диагональ 45 градусов
    if (Math.abs(dr) === Math.abs(dc)) {
      const stepR = dr > 0 ? 1 : -1;
      const stepC = dc > 0 ? 1 : -1;
      const count = Math.abs(dr) + 1;
      return Array.from({ length: count }, (_, i) => ({ r: start.r + i * stepR, c: start.c + i * stepC }));
    }

    return null;
  }

  updateSelectionVisuals() {
    const gridEl = this.container.querySelector('#ws-grid-board');
    if (!gridEl) return;

    const allCells = gridEl.querySelectorAll('.ws-cell');
    allCells.forEach(cell => cell.classList.remove('selecting'));

    this.selectedCells.forEach(pt => {
      const el = gridEl.querySelector(`.ws-cell[data-r="${pt.r}"][data-c="${pt.c}"]`);
      if (el) el.classList.add('selecting');
    });

    // Обновляем текущее читаемое слово в статусе
    const statusEl = this.container.querySelector('#ws-status');
    if (statusEl && this.selectedCells.length > 0) {
      const curWord = this.selectedCells.map(pt => this.grid[pt.r][pt.c].letter).join('');
      statusEl.textContent = curWord;
    }
  }

  checkSelectedWord(fromTap = false) {
    if (this.selectedCells.length < 2) return false;

    const selectedWord = this.selectedCells.map(pt => this.grid[pt.r][pt.c].letter).join('');
    const reversedWord = [...this.selectedCells].reverse().map(pt => this.grid[pt.r][pt.c].letter).join('');

    // Ищем совпадение
    const matchedIdx = this.wordsToFind.findIndex(item =>
      !this.foundWords.has(item.word) && (item.word === selectedWord || item.word === reversedWord)
    );
    const matchedItem = matchedIdx !== -1 ? this.wordsToFind[matchedIdx] : null;

    if (matchedItem) {
      // УРА! Слово найдено!
      recordAttempt({ kind: 'word', lang: this.lang, item: matchedItem.word, ok: true, mode: 'words' });
      this.foundWords.add(matchedItem.word);
      const colorIndex = matchedIdx % this.colors.length;
      const highlightColor = this.colors[colorIndex];

      // Закрепляем цвет за ячейками
      this.selectedCells.forEach(pt => {
        this.grid[pt.r][pt.c].foundColor = highlightColor;
      });

      this.selectedCells = [];

      sound.playSuccess();
      sound.speakWord(matchedItem.word, this.lang);

      this.onWordFound(matchedItem.word);

      // Перерисовываем
      this.render();

      // Проверка на победу в раунде
      if (this.foundWords.size === this.wordsToFind.length) {
        if (this.winTimer) clearTimeout(this.winTimer);
        this.winTimer = setTimeout(() => {
          this.winTimer = null;
          sound.playVictory();
          this.onGameComplete();
        }, 900);
      }
      return true;
    } else {
      sound.playError();
      const statusEl = this.container.querySelector('#ws-status');
      if (statusEl) {
        statusEl.textContent = this.lang === 'ru' 
          ? 'Попробуй еще раз!' 
          : (this.lang === 'pl' ? 'Spróbuj jeszcze raz!' : 'Try again!');
      }
      if (fromTap) {
        setTimeout(() => {
          this.selectedCells = [];
          this.updateSelectionVisuals();
        }, 700);
      }
      return false;
    }
  }
}
