// Раздел «Книжки»: Тетради (Kocham Czytać) и Сказки (После Букваря)
import { sound } from './audio.js?v=46';

export class BooksHubGame {
  constructor(options = {}) {
    this.container = options.container;
    this.lang = options.lang || 'ru';
    this.onStarEarned = options.onStarEarned || (() => {});
    this.onWinEffect = options.onWinEffect || (() => {});

    this.subMode = 'workbooks'; // 'workbooks' | 'after_primer'
    this.workbooksGame = null;
    this.afterPrimerGame = null;
    this._mountToken = 0;
  }

  stop() {
    if (this.workbooksGame && this.workbooksGame.stop) {
      this.workbooksGame.stop();
    }
    if (this.afterPrimerGame && this.afterPrimerGame.stop) {
      this.afterPrimerGame.stop();
    }
  }

  setLanguage(lang) {
    this.stop();
    this.lang = lang;
    this.start();
  }

  start() {
    this.stop();
    this.renderShell();
    this.mountActiveSubMode();
  }

  switchSubMode(mode) {
    const safeMode = mode === 'after_primer' ? 'after_primer' : 'workbooks';
    if (this.subMode === safeMode && this.container && this.container.querySelector('#bh-content-area')) {
      return;
    }
    this.stop();
    sound.stopSpeech();
    sound.playLetterClick();
    this.subMode = safeMode;
    this.renderShell();
    this.mountActiveSubMode();
  }

  getSubnavItems() {
    const isRu = this.lang === 'ru';
    const isPl = this.lang === 'pl';
    return [
      { id: 'workbooks', icon: '📚', label: isRu ? 'Тетради' : (isPl ? 'Zeszyty' : 'Workbooks') },
      { id: 'after_primer', icon: '🦉', label: isRu ? 'Сказки' : (isPl ? 'Bajki' : 'Stories') }
    ];
  }

  renderShell() {
    if (!this.container) return;
    const items = this.getSubnavItems();

    this.container.innerHTML = `
      <div class="ab-wrapper">
        <div class="ab-subnav">
          ${items.map(item => `
            <button type="button"
                    class="ab-subnav-btn ${this.subMode === item.id ? 'active' : ''}"
                    id="bh-btn-${item.id}"
                    data-submode="${item.id}">
              ${item.icon} ${item.label}
            </button>
          `).join('')}
        </div>
        <div class="ab-content" id="bh-content-area"></div>
      </div>
    `;

    this.container.querySelectorAll('.ab-subnav-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.switchSubMode(btn.dataset.submode);
      });
    });
  }

  async mountActiveSubMode() {
    const contentArea = this.container && this.container.querySelector('#bh-content-area');
    if (!contentArea) return;
    const token = ++this._mountToken;
    const loadingText = this.lang === 'ru' ? '⏳ Загрузка...' : (this.lang === 'pl' ? '⏳ Ładowanie...' : '⏳ Loading...');

    if (this.subMode === 'workbooks') {
      if (!this.workbooksGame) {
        contentArea.innerHTML = `<div class="lazy-loading-note">${loadingText}</div>`;
        const { KochamCzytacGame } = await import('./kocham-czytac.js?v=46');
        if (token !== this._mountToken) return;
        this.workbooksGame = new KochamCzytacGame({
          container: contentArea,
          lang: this.lang,
          onStarEarned: this.onStarEarned,
          onWinEffect: this.onWinEffect
        });
        this.workbooksGame.start();
      } else {
        this.workbooksGame.container = contentArea;
        if (this.workbooksGame.lang !== this.lang) {
          this.workbooksGame.setLanguage(this.lang);
        } else {
          this.workbooksGame.start();
        }
      }
      return;
    }

    if (this.subMode === 'after_primer') {
      if (!this.afterPrimerGame) {
        contentArea.innerHTML = `<div class="lazy-loading-note">${loadingText}</div>`;
        const { AfterPrimerGame } = await import('./after-primer.js?v=46');
        if (token !== this._mountToken) return;
        this.afterPrimerGame = new AfterPrimerGame({
          container: contentArea,
          lang: this.lang,
          onStarEarned: this.onStarEarned,
          onWinEffect: this.onWinEffect
        });
        this.afterPrimerGame.start();
      } else {
        this.afterPrimerGame.container = contentArea;
        if (this.afterPrimerGame.lang !== this.lang) {
          this.afterPrimerGame.setLanguage(this.lang);
        } else {
          this.afterPrimerGame.start();
        }
      }
    }
  }
}
