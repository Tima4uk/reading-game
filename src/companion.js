// Модуль-компаньон: Растущий питомец-читатель, Мини-паспорт «Читаем в жизни», Задание дня и «Продолжить»

import { getActivePlayerId, normalizePlayerId } from './player-context.js?v=45';
import { loadLearningStats, getTodayKey, getWeakItems, getStrongItems } from './learning-store.js?v=45';
import { BUKVAR_STAGES } from './letter-lessons.js?v=45';
import { sound } from './audio.js?v=45';

export const PET_SPECIES = [
  { id: 'cat', emoji: '🐱', name: { ru: 'Котик', pl: 'Kotek', en: 'Kitty' } },
  { id: 'dog', emoji: '🐶', name: { ru: 'Щенок', pl: 'Piesek', en: 'Puppy' } },
  { id: 'fox', emoji: '🦊', name: { ru: 'Лисёнок', pl: 'Lisek', en: 'Fox' } },
  { id: 'dino', emoji: '🦖', name: { ru: 'Дино', pl: 'Dino', en: 'Dino' } },
  { id: 'owl', emoji: '🦉', name: { ru: 'Совёнок', pl: 'Sówka', en: 'Owl' } },
  { id: 'dragon', emoji: '🐉', name: { ru: 'Дракончик', pl: 'Smoczek', en: 'Dragon' } }
];

const PET_SPECIES_SET = new Set(PET_SPECIES.map(p => p.id));

export const LIFE_PASSPORT_QUESTS = [
  {
    id: 'sign_street',
    emoji: '🏙️',
    title: { ru: 'Прочитай вывеску на улице', pl: 'Przeczytaj szyld na ulicy', en: 'Read a street sign' },
    hint: { ru: 'Любую вывеску магазина, кафе или остановки.', pl: 'Dowolny napis sklepu, kawiarni lub przystanku.', en: 'Any shop, cafe, or bus stop sign.' }
  },
  {
    id: 'kitchen_3',
    emoji: '🥣',
    title: { ru: 'Найди 3 слова на кухне', pl: 'Znajdź 3 słowa w kuchni', en: 'Find 3 words in the kitchen' },
    hint: { ru: 'Прочитай надписи на коробке молока, каши или чая.', pl: 'Przeczytaj napisy na mleku, płatkach lub herbacie.', en: 'Read labels on milk, cereal, or tea boxes.' }
  },
  {
    id: 'bedtime_page',
    emoji: '🌙',
    title: { ru: 'Прочитай страницу перед сном', pl: 'Przeczytaj stronę przed snem', en: 'Read a page before bed' },
    hint: { ru: 'Вместе с мамой или папой — вслух по слогам.', pl: 'Razem z mamą lub tatą — głośno sylabami.', en: 'With mom or dad — out loud word by word.' }
  },
  {
    id: 'shop_label',
    emoji: '🛒',
    title: { ru: 'Помоги в магазине по списку', pl: 'Pomóż w sklepie z listą', en: 'Help shop with the list' },
    hint: { ru: 'Прочитай 2–3 продукта из списка покупок.', pl: 'Przeczytaj 2–3 produkty z listy zakupów.', en: 'Read 2–3 items from the shopping list.' }
  },
  {
    id: 'postcard',
    emoji: '💌',
    title: { ru: 'Подпиши открытку или записку', pl: 'Podpisz kartkę lub liścik', en: 'Write a short note or card' },
    hint: { ru: 'Напиши своё имя и короткое пожелание близким.', pl: 'Napisz swoje imię i krótkie życzenie.', en: 'Write your name and a kind message.' }
  },
  {
    id: 'menu_read',
    emoji: '🍕',
    title: { ru: 'Прочитай блюдо в меню', pl: 'Przeczytaj danie w menu', en: 'Read a dish on a menu' },
    hint: { ru: 'Выбери сам пиццу, суп или мороженое по названию.', pl: 'Wybierz pizzę, zupę lub lody po nazwie.', en: 'Pick pizza, soup, or ice cream by reading.' }
  },
  {
    id: 'toy_box',
    emoji: '🧸',
    title: { ru: 'Подпиши коробку с игрушками', pl: 'Podpisz pudełko z zabawkami', en: 'Label a toy box' },
    hint: { ru: 'Придумай табличку «ЛЕГО», «МАШИНЫ» или «КНИГИ».', pl: 'Zrób napis «LEGO», «AUTA» lub «KSIĄŻKI».', en: 'Make a tag like «LEGO», «CARS», or «BOOKS».' }
  },
  {
    id: 'weather_word',
    emoji: '🌤️',
    title: { ru: 'Прочитай погоду на день', pl: 'Przeczytaj pogodę na dziś', en: 'Read today’s weather' },
    hint: { ru: 'Найди слово «СОЛНЦЕ», «ДОЖДЬ» или «ВЕТЕР».', pl: 'Znajdź słowo «SŁOŃCE», «DESZCZ» lub «WIATR».', en: 'Spot words like «SUN», «RAIN», or «WIND».' }
  },
  {
    id: 'animal_fact',
    emoji: '🦁',
    title: { ru: 'Найди слово о животном', pl: 'Znajdź słowo o zwierzęciu', en: 'Read an animal word' },
    hint: { ru: 'Прочитай название зверя в книге или зоопарке.', pl: 'Przeczytaj nazwę zwierzęcia w książce lub zoo.', en: 'Read an animal’s name in a book or zoo.' }
  },
  {
    id: 'family_names',
    emoji: '👨‍👩‍👦',
    title: { ru: 'Напиши имена всей семьи', pl: 'Napisz imiona całej rodziny', en: 'Write your family’s names' },
    hint: { ru: 'Печатными или прописными буквами на листочке.', pl: 'Drukowanymi lub pisanymi literami na kartce.', en: 'On paper using print or cursive letters.' }
  },
  {
    id: 'road_letters',
    emoji: '🚗',
    title: { ru: 'Поймай 5 букв в дороге', pl: 'Złap 5 liter w podróży', en: 'Spot 5 letters on a trip' },
    hint: { ru: 'Ищи знакомые буквы на номерах машин и щитах.', pl: 'Szukaj znanych liter na tablicach i znakach.', en: 'Find familiar letters on plates and signs.' }
  },
  {
    id: 'book_pick',
    emoji: '📚',
    title: { ru: 'Выбери книгу по обложке', pl: 'Wybierz książkę po okładce', en: 'Pick a book by its title' },
    hint: { ru: 'Прочитай название книги на полке или в библиотеке.', pl: 'Przeczytaj tytuł książki na półce.', en: 'Read a book title on a shelf or library.' }
  }
];

const PASSPORT_QUEST_SET = new Set(LIFE_PASSPORT_QUESTS.map(q => q.id));
const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function emitLocalProgress(source) {
  try {
    if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('slovo-local-progress', { detail: { source } }));
    }
  } catch (_) {}
}

export function getPetStage(xp = 0) {
  const safeXp = Math.max(0, Math.floor(Number(xp) || 0));
  if (safeXp >= 80) {
    return {
      stage: 3,
      key: 'adult',
      badge: '👑',
      minXp: 80,
      nextXp: null,
      label: { ru: 'Мастер чтения', pl: 'Mistrz czytania', en: 'Reading Pro' }
    };
  }
  if (safeXp >= 30) {
    return {
      stage: 2,
      key: 'teen',
      badge: '🐾',
      minXp: 30,
      nextXp: 80,
      label: { ru: 'Подросток', pl: 'Junior', en: 'Growing' }
    };
  }
  return {
    stage: 1,
    key: 'baby',
    badge: '🐣',
    minXp: 0,
    nextXp: 30,
    label: { ru: 'Малыш', pl: 'Maluch', en: 'Baby' }
  };
}

export function normalizePetState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const species = PET_SPECIES_SET.has(src.species) ? src.species : 'cat';
  const xpRaw = Number(src.xp);
  const xp = Number.isFinite(xpRaw) ? Math.min(99999, Math.max(0, Math.floor(xpRaw))) : 0;
  const treatsRaw = Number(src.treatsGiven);
  const treatsGiven = Number.isFinite(treatsRaw) ? Math.min(9999, Math.max(0, Math.floor(treatsRaw))) : 0;
  const updatedRaw = Number(src.updatedAt);
  const updatedAt = Number.isFinite(updatedRaw) && updatedRaw > 0 ? Math.floor(updatedRaw) : 0;
  return { species, xp, treatsGiven, updatedAt };
}

export function mergePetState(aRaw, bRaw) {
  const a = normalizePetState(aRaw);
  const b = normalizePetState(bRaw);
  const species = b.updatedAt > a.updatedAt
    ? b.species
    : (a.updatedAt > b.updatedAt ? a.species : (b.species !== 'cat' ? b.species : a.species));
  return {
    species,
    xp: Math.max(a.xp, b.xp),
    treatsGiven: Math.max(a.treatsGiven, b.treatsGiven),
    updatedAt: Math.max(a.updatedAt, b.updatedAt)
  };
}

function getPetKey(playerId = getActivePlayerId()) {
  return `reading_game_${normalizePlayerId(playerId)}_pet_v1`;
}

export function loadPetState(playerId = getActivePlayerId()) {
  try {
    if (typeof localStorage === 'undefined') return normalizePetState(null);
    const raw = localStorage.getItem(getPetKey(playerId));
    return normalizePetState(raw ? JSON.parse(raw) : null);
  } catch (_) {
    return normalizePetState(null);
  }
}

export function savePetState(state, playerId = getActivePlayerId(), { notify = true } = {}) {
  const clean = normalizePetState(state);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(getPetKey(playerId), JSON.stringify(clean));
    }
  } catch (_) {}
  if (notify) emitLocalProgress('pet');
  return clean;
}

export function addPetXp(delta, playerId = getActivePlayerId(), { isTreat = false, notify = false } = {}) {
  const amount = Math.max(0, Math.floor(Number(delta) || 0));
  const cur = loadPetState(playerId);
  if (amount <= 0 && !isTreat) return cur;
  const next = {
    ...cur,
    xp: Math.min(99999, cur.xp + amount),
    treatsGiven: cur.treatsGiven + (isTreat ? 1 : 0),
    updatedAt: Date.now()
  };
  return savePetState(next, playerId, { notify });
}

export function selectPetSpecies(speciesId, playerId = getActivePlayerId()) {
  if (!PET_SPECIES_SET.has(speciesId)) return loadPetState(playerId);
  const cur = loadPetState(playerId);
  return savePetState({ ...cur, species: speciesId, updatedAt: Date.now() }, playerId, { notify: true });
}

export function pickPetSpokenWord(lang = 'ru', playerId = getActivePlayerId()) {
  const pid = normalizePlayerId(playerId);
  const strong = getStrongItems(pid, { limit: 12 })
    .filter(x => x.lang === lang && (x.kind === 'word' || x.kind === 'translate'))
    .map(x => x.item);
  if (strong.length > 0) {
    return strong[Math.floor(Math.random() * strong.length)];
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(`reading_game_${pid}_bukvar_mastered_${lang}`);
      const mastered = raw ? JSON.parse(raw) : [];
      if (Array.isArray(mastered) && mastered.length > 0) {
        return String(mastered[Math.floor(Math.random() * mastered.length)]);
      }
    }
  } catch (_) {}
  const fallbacks = {
    ru: ['МАМА', 'КОТ', 'СОЛНЦЕ', 'СПАСИБО'],
    pl: ['MAMA', 'KOT', 'SŁOŃCE', 'BRAWO'],
    en: ['CAT', 'SUN', 'BOOK', 'STAR']
  };
  const pool = fallbacks[lang] || fallbacks.ru;
  return pool[Math.floor(Math.random() * pool.length)];
}

// Мини-паспорт «Читаем в жизни»
function getPassportKey(playerId = getActivePlayerId()) {
  return `reading_game_${normalizePlayerId(playerId)}_passport_v1`;
}

export function mergeLifePassport(aArr, bArr) {
  const out = [];
  const seen = new Set();
  for (const raw of [...(Array.isArray(aArr) ? aArr : []), ...(Array.isArray(bArr) ? bArr : [])]) {
    const id = String(raw || '').trim();
    if (PASSPORT_QUEST_SET.has(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

export function loadLifePassport(playerId = getActivePlayerId()) {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(getPassportKey(playerId));
    return mergeLifePassport(raw ? JSON.parse(raw) : [], []);
  } catch (_) {
    return [];
  }
}

export function saveLifePassport(ids, playerId = getActivePlayerId(), { notify = true } = {}) {
  const clean = mergeLifePassport(ids, []);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(getPassportKey(playerId), JSON.stringify(clean));
    }
  } catch (_) {}
  if (notify) emitLocalProgress('passport');
  return clean;
}

export function togglePassportStamp(questId, playerId = getActivePlayerId()) {
  if (!PASSPORT_QUEST_SET.has(questId)) return { stamped: false, isNew: false, ids: loadLifePassport(playerId) };
  const current = new Set(loadLifePassport(playerId));
  let isNew = false;
  let stamped = false;
  if (current.has(questId)) {
    current.delete(questId);
  } else {
    current.add(questId);
    isNew = true;
    stamped = true;
  }
  const ids = saveLifePassport([...current], playerId, { notify: true });
  if (isNew) {
    addPetXp(15, playerId, { isTreat: true, notify: false });
  }
  return { stamped, isNew, ids };
}

// Задание дня и «Продолжить»
function getDailyClaimsKey(playerId = getActivePlayerId()) {
  return `reading_game_${normalizePlayerId(playerId)}_daily_claims_v1`;
}

export function mergeDailyQuestClaims(aArr, bArr) {
  const dates = [];
  const seen = new Set();
  for (const raw of [...(Array.isArray(aArr) ? aArr : []), ...(Array.isArray(bArr) ? bArr : [])]) {
    const d = String(raw || '').trim();
    if (DATE_KEY_REGEX.test(d) && !seen.has(d)) {
      seen.add(d);
      dates.push(d);
    }
  }
  dates.sort((x, y) => y.localeCompare(x));
  return dates.slice(0, 30);
}

export function loadDailyQuestClaims(playerId = getActivePlayerId()) {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(getDailyClaimsKey(playerId));
    return mergeDailyQuestClaims(raw ? JSON.parse(raw) : [], []);
  } catch (_) {
    return [];
  }
}

export function saveDailyQuestClaims(dates, playerId = getActivePlayerId(), { notify = true } = {}) {
  const clean = mergeDailyQuestClaims(dates, []);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(getDailyClaimsKey(playerId), JSON.stringify(clean));
    }
  } catch (_) {}
  if (notify) emitLocalProgress('daily-claim');
  return clean;
}

export function computeDailyQuestState(dailyMap, claimedDates = [], todayDate = new Date()) {
  const todayKey = getTodayKey(todayDate);
  const rec = dailyMap && typeof dailyMap === 'object' ? dailyMap[todayKey] : null;
  const modes = (rec && rec.modes && typeof rec.modes === 'object') ? rec.modes : {};

  const steps = [
    { id: 'letters', icon: '📕', done: (Number(modes.letters) || 0) >= 1 },
    { id: 'reading', icon: '📖', done: (Number(modes.reading) || 0) >= 1 },
    { id: 'words', icon: '🧩', done: ((Number(modes.words) || 0) + (Number(modes.translate) || 0)) >= 1 }
  ];
  const doneCount = steps.filter(s => s.done).length;
  const allDone = doneCount === steps.length;
  const claimed = Array.isArray(claimedDates) && claimedDates.includes(todayKey);

  return {
    todayKey,
    steps,
    doneCount,
    total: steps.length,
    allDone,
    claimed,
    canClaim: allDone && !claimed
  };
}

export function claimDailyQuestReward(playerId = getActivePlayerId(), todayDate = new Date()) {
  const stats = loadLearningStats(playerId);
  const claims = loadDailyQuestClaims(playerId);
  const state = computeDailyQuestState(stats.daily, claims, todayDate);
  if (!state.canClaim) return false;
  saveDailyQuestClaims([state.todayKey, ...claims], playerId, { notify: true });
  addPetXp(10, playerId, { isTreat: false, notify: false });
  return true;
}

export function getTodayContinueRecommendation(lang = 'ru', playerId = getActivePlayerId()) {
  const pid = normalizePlayerId(playerId);
  const mastered = new Set();
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(`reading_game_${pid}_bukvar_mastered_${lang}`);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) parsed.forEach(ch => mastered.add(String(ch).toUpperCase()));
    }
  } catch (_) {}

  const stages = BUKVAR_STAGES[lang] || BUKVAR_STAGES.ru;
  let nextLetter = null;
  for (const st of stages) {
    for (const ch of st.letters) {
      if (!mastered.has(String(ch).toUpperCase())) {
        nextLetter = ch;
        break;
      }
    }
    if (nextLetter) break;
  }

  const weakList = getWeakItems(pid, { lang, limit: 1 });
  const weakItem = weakList.length > 0 ? weakList[0] : null;
  return {
    continueTarget: nextLetter ? { kind: 'bukvar', letter: nextLetter } : { kind: 'stories' },
    weakItem
  };
}

function escHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const MODAL_COPY = {
  ru: {
    tabPet: '🐾 Питомец',
    tabPassport: '🛂 Паспорт',
    chooseFriend: 'Выбери друга:',
    xpLabel: (xp, next) => next ? `Опыт: ${xp} / ${next} XP` : `Макс. уровень · ${xp} XP`,
    autoGrowHint: 'Питомец растёт за звёздочки в играх и штампы паспорта!',
    talkBtn: '🗣️ Поговорить',
    feedBtn: '🍎 Покормить (3 ⭐ → +10 XP)',
    needStars: (n) => `Нужно ещё ${n} ⭐ для угощения`,
    sayPrefix: (w) => `Я уже знаю слово «${w}»!`,
    passportTitle: 'Читаем в жизни',
    passportSub: (done, total) => `Выполнено заданий: ${done} из ${total}`,
    passportParentHint: 'Родитель ставит штамп в Кабинете родителя (⚙️ → Кабинет родителя → 🛂 Паспорт) и угощает питомца (+15 XP)!',
    stampedLabel: 'Штамп ✓'
  },
  pl: {
    tabPet: '🐾 Zwierzak',
    tabPassport: '🛂 Paszport',
    chooseFriend: 'Wybierz przyjaciela:',
    xpLabel: (xp, next) => next ? `Doświadczenie: ${xp} / ${next} XP` : `Maks. poziom · ${xp} XP`,
    autoGrowHint: 'Zwierzak rośnie za gwiazdki z gier i pieczątki w paszporcie!',
    talkBtn: '🗣️ Porozmawiaj',
    feedBtn: '🍎 Nakarm (3 ⭐ → +10 XP)',
    needStars: (n) => `Brakuje ${n} ⭐ na przysmak`,
    sayPrefix: (w) => `Znam już słowo «${w}»!`,
    passportTitle: 'Czytamy w życiu',
    passportSub: (done, total) => `Zdobyte pieczątki: ${done} z ${total}`,
    passportParentHint: 'Rodzic stawia pieczątkę w Panelu rodzica (⚙️ → Panel rodzica → 🛂 Paszport) i daje przysmak (+15 XP)!',
    stampedLabel: 'Pieczątka ✓'
  },
  en: {
    tabPet: '🐾 Reading Pet',
    tabPassport: '🛂 Passport',
    chooseFriend: 'Pick your buddy:',
    xpLabel: (xp, next) => next ? `XP: ${xp} / ${next}` : `Max stage · ${xp} XP`,
    autoGrowHint: 'Your buddy grows from stars you earn and passport stamps!',
    talkBtn: '🗣️ Chat',
    feedBtn: '🍎 Feed treat (3 ⭐ → +10 XP)',
    needStars: (n) => `Need ${n} more ⭐ for a treat`,
    sayPrefix: (w) => `I know the word "${w}"!`,
    passportTitle: 'Real-Life Reading Passport',
    passportSub: (done, total) => `Completed quests: ${done} of ${total}`,
    passportParentHint: 'Parents stamp quests in Parent Dashboard (⚙️ → Parent Dashboard → 🛂 Passport) for +15 pet XP!',
    stampedLabel: 'Stamped ✓'
  }
};

export class CompanionModal {
  constructor({ app, modalEl } = {}) {
    this.app = app;
    this.modalEl = modalEl;
    this.activeTab = 'pet';
    this.speechBubble = '';
  }

  get lang() {
    return (this.app && this.app.currentLang) || 'ru';
  }

  open(tab = null) {
    if (tab === 'pet' || tab === 'passport') this.activeTab = tab;
    this.speechBubble = '';
    sound.playLetterClick();
    this.render();
    if (this.modalEl) this.modalEl.classList.remove('hidden');
  }

  close() {
    if (this.modalEl) this.modalEl.classList.add('hidden');
  }

  render() {
    if (!this.modalEl || !this.app) return;
    const lang = this.lang;
    const copy = MODAL_COPY[lang] || MODAL_COPY.ru;
    const pid = this.app.activePlayerId || getActivePlayerId();
    const pet = loadPetState(pid);
    const stageInfo = getPetStage(pet.xp);
    const spec = PET_SPECIES.find(s => s.id === pet.species) || PET_SPECIES[0];
    const pct = stageInfo.nextXp
      ? Math.min(100, Math.round(((pet.xp - stageInfo.minXp) / (stageInfo.nextXp - stageInfo.minXp)) * 100))
      : 100;
    const passportIds = new Set(loadLifePassport(pid));
    const stars = this.app.stars || 0;
    const canFeed = stars >= 3;

    let bodyHTML = '';
    if (this.activeTab === 'pet') {
      bodyHTML = `
        <div class="pet-stage-box stage-${stageInfo.stage}" id="pet-stage-box">
          ${this.speechBubble ? `<div class="pet-speech-bubble">${escHtml(this.speechBubble)}</div>` : ''}
          <div class="pet-avatar-big">${spec.emoji}</div>
          <div class="pet-name-row">
            <strong>${escHtml(spec.name[lang] || spec.name.ru)}</strong>
            <span class="pet-stage-pill">${stageInfo.badge} ${escHtml(stageInfo.label[lang] || stageInfo.label.ru)}</span>
          </div>
          <div class="pet-xp-meta">${copy.xpLabel(pet.xp, stageInfo.nextXp)}</div>
          <div class="pet-xp-bar"><div class="pet-xp-fill" style="width:${pct}%"></div></div>
          <p class="pet-grow-hint">${copy.autoGrowHint}</p>
        </div>

        <div class="pet-action-row">
          <button type="button" class="pet-action-btn talk" id="btn-pet-talk">${copy.talkBtn}</button>
          <button type="button" class="pet-action-btn feed ${canFeed ? '' : 'disabled'}" id="btn-pet-feed" ${canFeed ? '' : 'disabled'}>${copy.feedBtn}</button>
        </div>
        ${!canFeed ? `<div class="pet-need-hint">${copy.needStars(3 - stars)}</div>` : ''}

        <div class="pet-species-label">${copy.chooseFriend}</div>
        <div class="pet-species-grid">
          ${PET_SPECIES.map(sp => `
            <button type="button" class="pet-species-btn ${sp.id === pet.species ? 'active' : ''}" data-species="${sp.id}">
              <span>${sp.emoji}</span>
              <small>${escHtml(sp.name[lang] || sp.name.ru)}</small>
            </button>
          `).join('')}
        </div>
      `;
    } else {
      bodyHTML = `
        <div class="passport-summary">
          <strong>${copy.passportTitle}</strong>
          <span>${copy.passportSub(passportIds.size, LIFE_PASSPORT_QUESTS.length)}</span>
        </div>
        <p class="passport-parent-hint">${copy.passportParentHint}</p>
        <div class="passport-grid">
          ${LIFE_PASSPORT_QUESTS.map(q => {
            const stamped = passportIds.has(q.id);
            return `
              <div class="passport-card ${stamped ? 'is-stamped' : ''}">
                <div class="passport-card-top">
                  <span class="passport-emoji">${q.emoji}</span>
                  ${stamped ? `<span class="passport-stamp-badge">${copy.stampedLabel}</span>` : ''}
                </div>
                <div class="passport-title">${escHtml(q.title[lang] || q.title.ru)}</div>
                <div class="passport-hint">${escHtml(q.hint[lang] || q.hint.ru)}</div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    this.modalEl.innerHTML = `
      <div class="modal-card pet-modal-card">
        <button class="modal-close-icon" id="btn-close-pet" aria-label="Close">✕</button>
        <div class="pet-tabs">
          <button type="button" class="pet-tab-btn ${this.activeTab === 'pet' ? 'active' : ''}" data-pet-tab="pet">${copy.tabPet}</button>
          <button type="button" class="pet-tab-btn ${this.activeTab === 'passport' ? 'active' : ''}" data-pet-tab="passport">${copy.tabPassport} (${passportIds.size}/${LIFE_PASSPORT_QUESTS.length})</button>
        </div>
        <div class="pet-modal-body">${bodyHTML}</div>
      </div>
    `;

    const closeBtn = this.modalEl.querySelector('#btn-close-pet');
    if (closeBtn) closeBtn.addEventListener('click', () => this.close());
    this.modalEl.onclick = (e) => {
      if (e.target === this.modalEl) this.close();
    };

    this.modalEl.querySelectorAll('.pet-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        sound.playLetterClick();
        this.activeTab = btn.dataset.petTab === 'passport' ? 'passport' : 'pet';
        this.render();
      });
    });

    const talkBtn = this.modalEl.querySelector('#btn-pet-talk');
    if (talkBtn) {
      talkBtn.addEventListener('click', () => {
        const word = pickPetSpokenWord(lang, pid);
        this.speechBubble = copy.sayPrefix(word);
        sound.playLetterClick();
        sound.speakWord(word, lang);
        this.render();
      });
    }

    const feedBtn = this.modalEl.querySelector('#btn-pet-feed');
    if (feedBtn) {
      feedBtn.addEventListener('click', () => {
        if (!this.app.spendStars(3)) {
          sound.playError();
          return;
        }
        addPetXp(10, pid, { isTreat: true, notify: true });
        sound.playSuccess();
        this.speechBubble = '❤️ +10 XP!';
        if (typeof this.app.updatePetBadge === 'function') this.app.updatePetBadge();
        this.render();
      });
    }

    this.modalEl.querySelectorAll('.pet-species-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        sound.playLetterClick();
        selectPetSpecies(btn.dataset.species, pid);
        if (typeof this.app.updatePetBadge === 'function') this.app.updatePetBadge();
        this.render();
      });
    });
  }
}
