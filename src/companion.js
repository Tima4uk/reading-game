// Модуль-компаньон: SVG-питомец с 4 стадиями эволюции, Мини-паспорт «Читаем в жизни» и Модалка «Миссия дня» с градацией

import { getActivePlayerId, normalizePlayerId } from './player-context.js?v=49';
import { loadLearningStats, getTodayKey, getWeakItems, getStrongItems } from './learning-store.js?v=49';
import { BUKVAR_STAGES } from './letter-lessons.js?v=49';
import { sound } from './audio.js?v=49';

export const PET_SPECIES = [
  { id: 'cat', emoji: '🐱', body: '#fb923c', belly: '#fed7aa', accent: '#ea580c', cheek: '#fda4af', name: { ru: 'Котик', pl: 'Kotek', en: 'Kitty' } },
  { id: 'dog', emoji: '🐶', body: '#d97706', belly: '#fde68a', accent: '#92400e', cheek: '#fda4af', name: { ru: 'Щенок', pl: 'Piesek', en: 'Puppy' } },
  { id: 'fox', emoji: '🦊', body: '#ea580c', belly: '#fff7ed', accent: '#9a3412', cheek: '#fecdd3', name: { ru: 'Лисёнок', pl: 'Lisek', en: 'Fox' } },
  { id: 'dino', emoji: '🦖', body: '#22c55e', belly: '#bbf7d0', accent: '#15803d', cheek: '#fda4af', name: { ru: 'Дино', pl: 'Dino', en: 'Dino' } },
  { id: 'owl', emoji: '🦉', body: '#8b5cf6', belly: '#ede9fe', accent: '#5b21b6', cheek: '#f9a8d4', name: { ru: 'Совёнок', pl: 'Sówka', en: 'Owl' } },
  { id: 'dragon', emoji: '🐉', body: '#06b6d4', belly: '#cffafe', accent: '#0e7490', cheek: '#fda4af', name: { ru: 'Дракончик', pl: 'Smoczek', en: 'Dragon' } }
];

const PET_SPECIES_SET = new Set(PET_SPECIES.map(p => p.id));

export const PET_STAGES = [
  { stage: 1, key: 'baby', badge: '🐣', minXp: 0, nextXp: 30, label: { ru: 'Малыш', pl: 'Maluch', en: 'Baby' } },
  { stage: 2, key: 'junior', badge: '📖', minXp: 30, nextXp: 80, label: { ru: 'Ученик', pl: 'Uczeń', en: 'Learner' } },
  { stage: 3, key: 'scholar', badge: '✨', minXp: 80, nextXp: 160, label: { ru: 'Знаток', pl: 'Odkrywca', en: 'Scholar' } },
  { stage: 4, key: 'master', badge: '👑', minXp: 160, nextXp: null, label: { ru: 'Мастер чтения', pl: 'Mistrz czytania', en: 'Reading Master' } }
];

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
const DAILY_CLAIM_REGEX = /^\d{4}-\d{2}-\d{2}(:t[123])?$/;

export const DAILY_MISSION_CONFIG = {
  easy: {
    targets: { letters: 2, reading: 2, words: 2 },
    tiers: [
      { id: 't1', req: 1, stars: 1, xp: 2, badge: '🥉' },
      { id: 't2', req: 2, stars: 2, xp: 4, badge: '🥈' },
      { id: 't3', req: 3, stars: 5, xp: 10, badge: '🥇' }
    ]
  },
  hard: {
    targets: { letters: 4, reading: 4, words: 4 },
    tiers: [
      { id: 't1', req: 1, stars: 2, xp: 4, badge: '🥉' },
      { id: 't2', req: 2, stars: 3, xp: 6, badge: '🥈' },
      { id: 't3', req: 3, stars: 8, xp: 15, badge: '🥇' }
    ]
  }
};

function emitLocalProgress(source) {
  try {
    if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('slovo-local-progress', { detail: { source } }));
    }
  } catch (_) {}
}

export function getPetStage(xp = 0) {
  const safeXp = Math.max(0, Math.floor(Number(xp) || 0));
  if (safeXp >= 160) return PET_STAGES[3];
  if (safeXp >= 80) return PET_STAGES[2];
  if (safeXp >= 30) return PET_STAGES[1];
  return PET_STAGES[0];
}

export function renderPetSVG(speciesId = 'cat', stage = 1, { size = 120, silhouette = false } = {}) {
  const spec = PET_SPECIES.find(s => s.id === speciesId) || PET_SPECIES[0];
  const st = Math.min(4, Math.max(1, Math.floor(Number(stage) || 1)));
  const body = silhouette ? '#cbd5e1' : spec.body;
  const belly = silhouette ? '#e2e8f0' : spec.belly;
  const accent = silhouette ? '#94a3b8' : spec.accent;
  const cheek = silhouette ? '#cbd5e1' : spec.cheek;
  const eyeColor = silhouette ? '#94a3b8' : '#1e293b';

  const auraColors = ['#dbeafe', '#d1fae5', '#ede9fe', '#fef3c7'];
  const auraRing = silhouette ? '#e2e8f0' : auraColors[st - 1];
  const scaleAttr = st === 1 ? 'scale(0.92)' : (st === 2 ? 'scale(0.97)' : (st === 3 ? 'scale(1.02)' : 'scale(1.05)'));

  // Уши / крылья / гребень по виду питомца
  let headBack = '';
  let faceExtra = '';

  if (spec.id === 'cat') {
    headBack = `
      <polygon points="36,48 44,18 62,38" fill="${body}" stroke="${accent}" stroke-width="2.5" stroke-linejoin="round"/>
      <polygon points="104,48 96,18 78,38" fill="${body}" stroke="${accent}" stroke-width="2.5" stroke-linejoin="round"/>
      <polygon points="41,44 46,25 57,38" fill="${cheek}"/>
      <polygon points="99,44 94,25 83,38" fill="${cheek}"/>
      <path d="M98,106 Q124,96 116,74" fill="none" stroke="${body}" stroke-width="9" stroke-linecap="round"/>
    `;
    faceExtra = silhouette ? '' : `
      <polygon points="67,69 73,69 70,73" fill="#f43f5e"/>
      <path d="M62,76 Q66,80 70,75 Q74,80 78,76" fill="none" stroke="${eyeColor}" stroke-width="2.2" stroke-linecap="round"/>
      <line x1="36" y1="68" x2="49" y2="70" stroke="${accent}" stroke-width="1.8" stroke-linecap="round"/>
      <line x1="35" y1="74" x2="49" y2="74" stroke="${accent}" stroke-width="1.8" stroke-linecap="round"/>
      <line x1="104" y1="68" x2="91" y2="70" stroke="${accent}" stroke-width="1.8" stroke-linecap="round"/>
      <line x1="105" y1="74" x2="91" y2="74" stroke="${accent}" stroke-width="1.8" stroke-linecap="round"/>
    `;
  } else if (spec.id === 'dog') {
    headBack = `
      <ellipse cx="35" cy="60" rx="11" ry="22" transform="rotate(14 35 60)" fill="${accent}"/>
      <ellipse cx="105" cy="60" rx="11" ry="22" transform="rotate(-14 105 60)" fill="${accent}"/>
      <path d="M96,108 Q120,104 114,82" fill="none" stroke="${accent}" stroke-width="8" stroke-linecap="round"/>
    `;
    faceExtra = silhouette ? '' : `
      <ellipse cx="70" cy="70" rx="12" ry="9" fill="${belly}"/>
      <ellipse cx="70" cy="67" rx="5.5" ry="4" fill="#1e293b"/>
      <path d="M64,74 Q70,80 76,74" fill="none" stroke="${eyeColor}" stroke-width="2.2" stroke-linecap="round"/>
    `;
  } else if (spec.id === 'fox') {
    headBack = `
      <polygon points="34,48 40,14 63,36" fill="${body}" stroke="${accent}" stroke-width="2.5" stroke-linejoin="round"/>
      <polygon points="106,48 100,14 77,36" fill="${body}" stroke="${accent}" stroke-width="2.5" stroke-linejoin="round"/>
      <polygon points="40,42 43,21 57,36" fill="#1e293b" opacity="${silhouette ? 0.35 : 0.85}"/>
      <polygon points="100,42 97,21 83,36" fill="#1e293b" opacity="${silhouette ? 0.35 : 0.85}"/>
      <path d="M95,108 Q128,104 122,74 Q112,86 98,98 Z" fill="${body}"/>
      <circle cx="120" cy="76" r="7" fill="${belly}"/>
    `;
    faceExtra = silhouette ? '' : `
      <path d="M44,68 Q70,86 96,68 Q84,84 70,84 Q56,84 44,68 Z" fill="${belly}"/>
      <circle cx="70" cy="72" r="4" fill="#1e293b"/>
      <path d="M65,78 Q70,81 75,78" fill="none" stroke="${eyeColor}" stroke-width="2" stroke-linecap="round"/>
    `;
  } else if (spec.id === 'dino') {
    headBack = `
      <polygon points="62,32 70,18 78,32" fill="${accent}"/>
      <polygon points="48,38 52,24 61,34" fill="${accent}"/>
      <polygon points="92,38 88,24 79,34" fill="${accent}"/>
      <path d="M95,106 Q124,110 120,88" fill="none" stroke="${body}" stroke-width="10" stroke-linecap="round"/>
    `;
    faceExtra = silhouette ? '' : `
      <circle cx="64" cy="68" r="2" fill="${accent}"/>
      <circle cx="76" cy="68" r="2" fill="${accent}"/>
      <path d="M60,75 Q70,83 80,75" fill="none" stroke="${eyeColor}" stroke-width="2.3" stroke-linecap="round"/>
    `;
  } else if (spec.id === 'owl') {
    headBack = `
      <polygon points="39,40 44,20 58,36" fill="${accent}"/>
      <polygon points="101,40 96,20 82,36" fill="${accent}"/>
      <ellipse cx="38" cy="96" rx="12" ry="20" transform="rotate(16 38 96)" fill="${accent}"/>
      <ellipse cx="102" cy="96" rx="12" ry="20" transform="rotate(-16 102 96)" fill="${accent}"/>
    `;
    faceExtra = silhouette ? '' : `
      <circle cx="57" cy="60" r="11" fill="#ffffff"/>
      <circle cx="83" cy="60" r="11" fill="#ffffff"/>
      <polygon points="66,66 74,66 70,75" fill="#f59e0b"/>
    `;
  } else {
    // dragon
    headBack = `
      <path d="M44,38 Q38,16 54,28" fill="#fbbf24" stroke="${accent}" stroke-width="2"/>
      <path d="M96,38 Q102,16 86,28" fill="#fbbf24" stroke="${accent}" stroke-width="2"/>
      <path d="M40,86 Q14,68 24,50 Q38,60 44,74 Z" fill="${st >= 3 ? '#f59e0b' : accent}" opacity="0.88"/>
      <path d="M100,86 Q126,68 116,50 Q102,60 96,74 Z" fill="${st >= 3 ? '#f59e0b' : accent}" opacity="0.88"/>
    `;
    faceExtra = silhouette ? '' : `
      <circle cx="65" cy="69" r="2.2" fill="${accent}"/>
      <circle cx="75" cy="69" r="2.2" fill="${accent}"/>
      <path d="M61,76 Q70,83 79,76" fill="none" stroke="${eyeColor}" stroke-width="2.3" stroke-linecap="round"/>
    `;
  }

  // Эволюционные атрибуты по стадиям 1–4
  let stageGear = '';
  if (!silhouette) {
    if (st === 1) {
      // Стадия 1: милый росток на макушке
      stageGear = `
        <path d="M70,34 Q70,21 78,17 Q82,25 70,30" fill="#4ade80" stroke="#15803d" stroke-width="1.8"/>
        <path d="M70,30 Q60,21 63,16 Q72,19 70,30" fill="#86efac" stroke="#15803d" stroke-width="1.6"/>
      `;
    } else if (st === 2) {
      // Стадия 2: очки-читалки и маленькая книга
      stageGear = `
        <circle cx="57" cy="60" r="9.5" fill="none" stroke="#1e293b" stroke-width="2.3"/>
        <circle cx="83" cy="60" r="9.5" fill="none" stroke="#1e293b" stroke-width="2.3"/>
        <line x1="66.5" y1="60" x2="73.5" y2="60" stroke="#1e293b" stroke-width="2.2"/>
        <g transform="translate(46,96)">
          <path d="M0,4 L24,0 L24,20 L0,23 Z" fill="#fef3c7" stroke="#d97706" stroke-width="2"/>
          <path d="M48,4 L24,0 L24,20 L48,23 Z" fill="#ffffff" stroke="#d97706" stroke-width="2"/>
          <line x1="6" y1="9" x2="18" y2="7" stroke="#94a3b8" stroke-width="1.6"/>
          <line x1="30" y1="7" x2="42" y2="9" stroke="#94a3b8" stroke-width="1.6"/>
        </g>
      `;
    } else if (st === 3) {
      // Стадия 3: плащ знатока, звёздочка и искры
      stageGear = `
        <path d="M42,84 Q70,96 98,84 L108,118 Q70,126 32,118 Z" fill="#4f46e5" opacity="0.22"/>
        <polygon points="70,84 73,90 80,91 75,95 76,102 70,98 64,102 65,95 60,91 67,90" fill="#fbbf24" stroke="#d97706" stroke-width="1.5"/>
        <text x="20" y="34" font-size="14">✨</text>
        <text x="108" y="34" font-size="14">✨</text>
      `;
    } else {
      // Стадия 4: золотая корона, волшебная книга и звёздная аура
      stageGear = `
        <circle cx="70" cy="70" r="61" fill="none" stroke="#fbbf24" stroke-width="2.5" stroke-dasharray="6 5" opacity="0.8"/>
        <polygon points="50,35 55,15 65,28 70,11 75,28 85,15 90,35" fill="#fbbf24" stroke="#b45309" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="70" cy="24" r="2.8" fill="#ef4444"/>
        <g transform="translate(42,95)">
          <path d="M0,5 L28,0 L28,22 L0,26 Z" fill="#fde68a" stroke="#b45309" stroke-width="2"/>
          <path d="M56,5 L28,0 L28,22 L56,26 Z" fill="#fef3c7" stroke="#b45309" stroke-width="2"/>
          <text x="20" y="16" font-size="11">⭐</text>
        </g>
        <text x="14" y="32" font-size="14">✨</text>
        <text x="110" y="32" font-size="14">🌟</text>
      `;
    }
  }

  return `
    <svg class="pet-svg-graphic stage-${st} ${silhouette ? 'is-silhouette' : ''}" width="${size}" height="${size}" viewBox="0 0 140 140" role="img" aria-label="${spec.id}">
      <circle cx="70" cy="72" r="56" fill="${auraRing}" opacity="${silhouette ? 0.55 : 0.72}"/>
      <g transform="translate(70 72) ${scaleAttr} translate(-70 -72)">
        ${headBack}
        <ellipse cx="70" cy="100" rx="28" ry="24" fill="${body}" stroke="${accent}" stroke-width="2.5"/>
        <ellipse cx="70" cy="103" rx="17" ry="15" fill="${belly}"/>
        <circle cx="70" cy="62" r="30" fill="${body}" stroke="${accent}" stroke-width="2.5"/>
        <circle cx="57" cy="60" r="5.2" fill="${eyeColor}"/>
        <circle cx="83" cy="60" r="5.2" fill="${eyeColor}"/>
        ${silhouette ? '' : `
          <circle cx="58.8" cy="58.2" r="1.8" fill="#ffffff"/>
          <circle cx="84.8" cy="58.2" r="1.8" fill="#ffffff"/>
          <ellipse cx="47" cy="69" rx="5.5" ry="3.2" fill="${cheek}" opacity="0.85"/>
          <ellipse cx="93" cy="69" rx="5.5" ry="3.2" fill="${cheek}" opacity="0.85"/>
        `}
        ${faceExtra}
        <ellipse cx="52" cy="119" rx="8" ry="5.5" fill="${accent}"/>
        <ellipse cx="88" cy="119" rx="8" ry="5.5" fill="${accent}"/>
        ${stageGear}
      </g>
      ${silhouette ? `<text x="70" y="79" text-anchor="middle" font-size="28" font-weight="900" fill="#64748b">?</text>` : ''}
    </svg>
  `;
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
  const pid = normalizePlayerId(playerId);
  const amount = Math.max(0, Math.floor(Number(delta) || 0));
  const cur = loadPetState(pid);
  if (amount <= 0 && !isTreat) return cur;
  const prevStage = getPetStage(cur.xp).stage;
  const next = {
    ...cur,
    xp: Math.min(99999, cur.xp + amount),
    treatsGiven: cur.treatsGiven + (isTreat ? 1 : 0),
    updatedAt: Date.now()
  };
  const saved = savePetState(next, pid, { notify });
  const nextStageObj = getPetStage(saved.xp);
  if (nextStageObj.stage > prevStage && typeof window !== 'undefined') {
    const detail = { playerId: pid, species: saved.species, stage: nextStageObj.stage, stageObj: nextStageObj };
    window.__slovoLastPetLevelUp = { ...detail, at: Date.now() };
    if (typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('slovo-pet-levelup', { detail }));
    }
  }
  return saved;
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

// Миссия дня с градацией по уровню (easy / hard) и ступенями прохождения (t1 / t2 / t3)
function getDailyClaimsKey(playerId = getActivePlayerId()) {
  return `reading_game_${normalizePlayerId(playerId)}_daily_claims_v1`;
}

export function mergeDailyQuestClaims(aArr, bArr) {
  const tokens = [];
  const seen = new Set();
  for (const raw of [...(Array.isArray(aArr) ? aArr : []), ...(Array.isArray(bArr) ? bArr : [])]) {
    const d = String(raw || '').trim();
    if (DAILY_CLAIM_REGEX.test(d) && !seen.has(d)) {
      seen.add(d);
      tokens.push(d);
    }
  }
  tokens.sort((x, y) => y.localeCompare(x));
  return tokens.slice(0, 90);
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

export function saveDailyQuestClaims(tokens, playerId = getActivePlayerId(), { notify = true } = {}) {
  const clean = mergeDailyQuestClaims(tokens, []);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(getDailyClaimsKey(playerId), JSON.stringify(clean));
    }
  } catch (_) {}
  if (notify) emitLocalProgress('daily-claim');
  return clean;
}

export function computeDailyQuestState(dailyMap, claimedTokens = [], opts = {}) {
  const isDateObj = opts instanceof Date;
  const todayDate = isDateObj ? opts : (opts && opts.todayDate instanceof Date ? opts.todayDate : new Date());
  const difficulty = (!isDateObj && opts && opts.difficulty === 'hard') ? 'hard' : 'easy';
  const cfg = DAILY_MISSION_CONFIG[difficulty] || DAILY_MISSION_CONFIG.easy;

  const todayKey = getTodayKey(todayDate);
  const rec = dailyMap && typeof dailyMap === 'object' ? dailyMap[todayKey] : null;
  const modes = (rec && rec.modes && typeof rec.modes === 'object') ? rec.modes : {};

  const lettersCount = Number(modes.letters) || 0;
  const readingCount = (Number(modes.reading) || 0) + (Number(modes.books) || 0);
  const wordsCount = (Number(modes.words) || 0) + (Number(modes.translate) || 0);

  const steps = [
    {
      id: 'letters',
      icon: '📕',
      count: lettersCount,
      target: cfg.targets.letters,
      done: lettersCount >= cfg.targets.letters
    },
    {
      id: 'reading',
      icon: '📖',
      count: readingCount,
      target: cfg.targets.reading,
      done: readingCount >= cfg.targets.reading
    },
    {
      id: 'words',
      icon: '🧩',
      count: wordsCount,
      target: cfg.targets.words,
      done: wordsCount >= cfg.targets.words
    }
  ];
  const doneCount = steps.filter(s => s.done).length;
  const allDone = doneCount === steps.length;
  const claimedArr = Array.isArray(claimedTokens) ? claimedTokens : [];
  const legacyFullClaimed = claimedArr.includes(todayKey);

  const tiers = cfg.tiers.map(t => {
    const token = `${todayKey}:${t.id}`;
    const isClaimed = claimedArr.includes(token) || (t.id === 't3' && legacyFullClaimed);
    const unlocked = doneCount >= t.req;
    return {
      ...t,
      token,
      unlocked,
      claimed: isClaimed,
      canClaim: unlocked && !isClaimed
    };
  });

  const t3 = tiers.find(t => t.id === 't3');
  const nextClaimableTier = tiers.find(t => t.canClaim) || null;

  return {
    todayKey,
    difficulty,
    steps,
    doneCount,
    total: steps.length,
    allDone,
    tiers,
    claimed: Boolean(t3 && t3.claimed),
    canClaim: Boolean(t3 && t3.canClaim),
    anyClaimable: Boolean(nextClaimableTier),
    nextClaimableTier
  };
}

export function claimDailyQuestTier(tierId, playerId = getActivePlayerId(), opts = {}) {
  const pid = normalizePlayerId(playerId);
  const stats = loadLearningStats(pid);
  const claims = loadDailyQuestClaims(pid);
  const state = computeDailyQuestState(stats.daily, claims, opts);
  const tier = state.tiers.find(t => t.id === tierId);
  if (!tier || !tier.canClaim) return null;
  saveDailyQuestClaims([tier.token, ...claims], pid, { notify: true });
  addPetXp(tier.xp, pid, { isTreat: false, notify: false });
  return { claimed: true, tierId: tier.id, stars: tier.stars, xp: tier.xp };
}

export function claimDailyQuestReward(playerId = getActivePlayerId(), opts = {}) {
  const res = claimDailyQuestTier('t3', playerId, opts);
  return Boolean(res && res.claimed);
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
    xpLabel: (xp, next) => next ? `Опыт: ${xp} / ${next} XP` : `Макс. стадия · ${xp} XP`,
    autoGrowHint: 'Питомец растёт за звёздочки в играх, миссии дня и штампы паспорта!',
    evoTitle: 'Рост и эволюция:',
    levelUpTitle: (st) => `🎉 Новый уровень! Стадия ${st.stage}: ${st.label.ru}`,
    talkBtn: '🗣️ Поговорить',
    feedBtn: '🍎 Покормить (3 ⭐ → +10 XP)',
    needStars: (n) => `Нужно ещё ${n} ⭐ для угощения`,
    sayPrefix: (w) => `Я уже знаю слово «${w}»!`,
    petPraise: ['Мурр! Читаем дальше! ❤️', 'Ты супер-читатель! ⭐', 'Обожаю книги! 📚'],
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
    autoGrowHint: 'Zwierzak rośnie za gwiazdki z gier, misje dnia i pieczątki w paszporcie!',
    evoTitle: 'Rozwój i ewolucja:',
    levelUpTitle: (st) => `🎉 Nowy poziom! Etap ${st.stage}: ${st.label.pl}`,
    talkBtn: '🗣️ Porozmawiaj',
    feedBtn: '🍎 Nakarm (3 ⭐ → +10 XP)',
    needStars: (n) => `Brakuje ${n} ⭐ na przysmak`,
    sayPrefix: (w) => `Znam już słowo «${w}»!`,
    petPraise: ['Miau! Czytamy dalej! ❤️', 'Super czytelnik! ⭐', 'Uwielbiam książki! 📚'],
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
    autoGrowHint: 'Your buddy grows from stars, daily missions, and passport stamps!',
    evoTitle: 'Growth & Evolution:',
    levelUpTitle: (st) => `🎉 Level Up! Stage ${st.stage}: ${st.label.en}`,
    talkBtn: '🗣️ Chat',
    feedBtn: '🍎 Feed treat (3 ⭐ → +10 XP)',
    needStars: (n) => `Need ${n} more ⭐ for a treat`,
    sayPrefix: (w) => `I know the word "${w}"!`,
    petPraise: ['Yay! Keep reading! ❤️', 'Super reader! ⭐', 'I love books! 📚'],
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
    this.levelUpBanner = null;
  }

  get lang() {
    return (this.app && this.app.currentLang) || 'ru';
  }

  open(tab = null) {
    if (tab === 'pet' || tab === 'passport') this.activeTab = tab;
    this.speechBubble = '';
    const pid = (this.app && this.app.activePlayerId) || getActivePlayerId();
    const recent = typeof window !== 'undefined' ? window.__slovoLastPetLevelUp : null;
    if (recent && recent.playerId === normalizePlayerId(pid) && Date.now() - recent.at < 30000) {
      this.levelUpBanner = recent.stageObj;
      window.__slovoLastPetLevelUp = null;
    } else {
      this.levelUpBanner = null;
    }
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
        ${this.levelUpBanner ? `
          <div class="pet-levelup-banner" id="pet-levelup-banner">
            ${escHtml(copy.levelUpTitle(this.levelUpBanner))}
          </div>
        ` : ''}

        <div class="pet-stage-box pet-svg-stage stage-${stageInfo.stage}" id="pet-stage-box">
          ${this.speechBubble ? `<div class="pet-speech-bubble">${escHtml(this.speechBubble)}</div>` : ''}
          <button type="button" class="pet-hero-tap-btn" id="btn-pet-hero" title="Погладить питомца">
            ${renderPetSVG(pet.species, stageInfo.stage, { size: 132 })}
          </button>
          <div class="pet-name-row">
            <strong>${escHtml(spec.name[lang] || spec.name.ru)}</strong>
            <span class="pet-stage-pill">${stageInfo.badge} ${escHtml(stageInfo.label[lang] || stageInfo.label.ru)}</span>
          </div>
          <div class="pet-xp-meta">${copy.xpLabel(pet.xp, stageInfo.nextXp)}</div>
          <div class="pet-xp-bar"><div class="pet-xp-fill" style="width:${pct}%"></div></div>
          <p class="pet-grow-hint">${copy.autoGrowHint}</p>
        </div>

        <div class="pet-evo-section">
          <div class="pet-evo-title">${copy.evoTitle}</div>
          <div class="pet-evo-track">
            ${PET_STAGES.map(st => {
              const unlocked = stageInfo.stage >= st.stage;
              const isCurrent = stageInfo.stage === st.stage;
              return `
                <div class="pet-evo-node ${unlocked ? 'is-unlocked' : 'is-locked'} ${isCurrent ? 'is-current' : ''}">
                  <div class="pet-evo-thumb">
                    ${renderPetSVG(pet.species, st.stage, { size: 48, silhouette: !unlocked })}
                  </div>
                  <div class="pet-evo-lbl">${escHtml(st.label[lang] || st.label.ru)}</div>
                  <div class="pet-evo-xp">${st.minXp} XP</div>
                </div>
              `;
            }).join('')}
          </div>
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
              ${renderPetSVG(sp.id, stageInfo.stage, { size: 44 })}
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

    const heroBtn = this.modalEl.querySelector('#btn-pet-hero');
    if (heroBtn) {
      heroBtn.addEventListener('click', () => {
        sound.playLetterClick();
        const phrases = copy.petPraise || ['❤️'];
        this.speechBubble = phrases[Math.floor(Math.random() * phrases.length)];
        this.render();
      });
    }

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
        const prevSt = getPetStage(loadPetState(pid).xp).stage;
        if (!this.app.spendStars(3)) {
          sound.playError();
          return;
        }
        const updatedPet = addPetXp(10, pid, { isTreat: true, notify: true });
        const nextStObj = getPetStage(updatedPet.xp);
        sound.playSuccess();
        if (nextStObj.stage > prevSt) {
          this.levelUpBanner = nextStObj;
          this.speechBubble = `🎉 ${nextStObj.badge} +10 XP!`;
          if (typeof this.app.launchMiniConfetti === 'function') this.app.launchMiniConfetti();
        } else {
          this.speechBubble = '❤️ +10 XP!';
        }
        if (typeof this.app.updatePetBadge === 'function') this.app.updatePetBadge();
        this.render();
      });
    }

    this.modalEl.querySelectorAll('.pet-species-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        sound.playLetterClick();
        selectPetSpecies(btn.dataset.species, pid);
        this.speechBubble = '';
        if (typeof this.app.updatePetBadge === 'function') this.app.updatePetBadge();
        this.render();
      });
    });
  }
}

const DAILY_MODAL_COPY = {
  ru: {
    title: '🎯 Миссия дня',
    diffEasy: '🐣 Уровень: Лёгкий (3–4 года)',
    diffHard: '🚀 Уровень: Мастер (5+ лет)',
    summary: (d, t) => `Выполнено этапов: ${d} из ${t}`,
    stepInfo: {
      letters: { title: 'Буквы и Букварь', desc: 'Учи буквы, звуки и обводи прописи', mode: 'letters' },
      reading: { title: 'Чтение и Книжки', desc: 'Тяни слог, читай тетради или сказку', mode: 'reading' },
      words: { title: 'Слова и Перевод', desc: 'Собирай слова и отгадывай значения', mode: 'words' }
    },
    playBtn: 'Играть ▶',
    doneTag: 'Готово ✓',
    tiersTitle: 'Награды за прохождение дня:',
    tierLabels: { t1: 'Разминка (1/3)', t2: 'Половина пути (2/3)', t3: 'Полная миссия (3/3)' },
    claimBtn: (s, x) => `Забрать +${s} ⭐ (+${x} XP)`,
    claimedTag: 'Получено ✅',
    lockedTag: (req) => `Ещё ${req} шаг`,
    quickTitle: 'Быстрый старт на сегодня:'
  },
  pl: {
    title: '🎯 Misja dnia',
    diffEasy: '🐣 Poziom: Łatwy (3–4 lata)',
    diffHard: '🚀 Poziom: Mistrz (5+ lat)',
    summary: (d, t) => `Ukończone etapy: ${d} z ${t}`,
    stepInfo: {
      letters: { title: 'Litery i Elementarz', desc: 'Poznawaj litery, głoski i pisz po śladzie', mode: 'letters' },
      reading: { title: 'Czytanie i Książki', desc: 'Łącz sylaby, czytaj zeszyty lub bajkę', mode: 'reading' },
      words: { title: 'Słowa i Tłumacz', desc: 'Układaj słowa i dopasuj znaczenia', mode: 'words' }
    },
    playBtn: 'Graj ▶',
    doneTag: 'Gotowe ✓',
    tiersTitle: 'Nagrody za postępy dnia:',
    tierLabels: { t1: 'Rozgrzewka (1/3)', t2: 'Połowa drogi (2/3)', t3: 'Pełna misja (3/3)' },
    claimBtn: (s, x) => `Odbierz +${s} ⭐ (+${x} XP)`,
    claimedTag: 'Odebrane ✅',
    lockedTag: (req) => `Jeszcze ${req}`,
    quickTitle: 'Szybki start na dziś:'
  },
  en: {
    title: '🎯 Daily Mission',
    diffEasy: '🐣 Level: Easy (ages 3–4)',
    diffHard: '🚀 Level: Master (ages 5+)',
    summary: (d, t) => `Stages completed: ${d} of ${t}`,
    stepInfo: {
      letters: { title: 'Letters & Primer', desc: 'Learn sounds, letters, and tracing', mode: 'letters' },
      reading: { title: 'Reading & Books', desc: 'Blend syllables, workbooks, or stories', mode: 'reading' },
      words: { title: 'Words & Translate', desc: 'Build words and match translations', mode: 'words' }
    },
    playBtn: 'Play ▶',
    doneTag: 'Done ✓',
    tiersTitle: 'Daily completion rewards:',
    tierLabels: { t1: 'Warm-up (1/3)', t2: 'Halfway (2/3)', t3: 'Full Mission (3/3)' },
    claimBtn: (s, x) => `Claim +${s} ⭐ (+${x} XP)`,
    claimedTag: 'Claimed ✅',
    lockedTag: (req) => `${req} more`,
    quickTitle: 'Quick jump for today:'
  }
};

export class DailyMissionModal {
  constructor({ app, modalEl } = {}) {
    this.app = app;
    this.modalEl = modalEl;
  }

  get lang() {
    return (this.app && this.app.currentLang) || 'ru';
  }

  open() {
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
    const isRu = lang === 'ru';
    const isPl = lang === 'pl';
    const copy = DAILY_MODAL_COPY[lang] || DAILY_MODAL_COPY.ru;
    const pid = this.app.activePlayerId || getActivePlayerId();
    const profile = (this.app.profiles && this.app.profiles[pid]) || {};
    const difficulty = profile.difficulty === 'hard' ? 'hard' : 'easy';
    const stats = loadLearningStats(pid);
    const claims = loadDailyQuestClaims(pid);
    const quest = computeDailyQuestState(stats.daily, claims, { difficulty });
    const rec = getTodayContinueRecommendation(lang, pid);

    const contLabel = rec.continueTarget.kind === 'bukvar'
      ? (isRu ? `▶ Буква «${rec.continueTarget.letter}»` : (isPl ? `▶ Litera «${rec.continueTarget.letter}»` : `▶ Letter "${rec.continueTarget.letter}"`))
      : (isRu ? '▶ Читать сказку' : (isPl ? '▶ Czytaj bajkę' : '▶ Read a story'));

    const revLabel = rec.weakItem
      ? (isRu ? `🎯 Повторить «${rec.weakItem.item}»` : (isPl ? `🎯 Powtórz «${rec.weakItem.item}»` : `🎯 Review "${rec.weakItem.item}"`))
      : (isRu ? '👁️ Прочитай сам' : (isPl ? '👁️ Czytam sam' : '👁️ Read & Match'));

    const pct = Math.round((quest.doneCount / quest.total) * 100);

    this.modalEl.innerHTML = `
      <div class="modal-card daily-mission-modal-card">
        <button class="modal-close-icon" id="btn-close-daily-mission" aria-label="Close">✕</button>

        <div class="dm-header">
          <h2 class="dm-title">${copy.title}</h2>
          <div class="dm-meta-row">
            <span class="dm-diff-pill">${difficulty === 'hard' ? copy.diffHard : copy.diffEasy}</span>
            <span class="dm-summary-txt">${copy.summary(quest.doneCount, quest.total)}</span>
          </div>
          <div class="dm-progress-track">
            <div class="dm-progress-fill" style="width:${pct}%"></div>
          </div>
        </div>

        <div class="dm-steps-grid">
          ${quest.steps.map(s => {
            const info = copy.stepInfo[s.id];
            const sPct = Math.min(100, Math.round((s.count / Math.max(1, s.target)) * 100));
            return `
              <div class="dm-step-card ${s.done ? 'is-done' : ''}">
                <div class="dm-step-top">
                  <span class="dm-step-icon">${s.icon}</span>
                  <div class="dm-step-copy">
                    <div class="dm-step-title">${info.title}</div>
                    <div class="dm-step-desc">${info.desc}</div>
                  </div>
                  <span class="dm-step-count">${Math.min(s.count, s.target)}/${s.target}</span>
                </div>
                <div class="dm-step-bar"><div class="dm-step-bar-fill" style="width:${sPct}%"></div></div>
                <div class="dm-step-actions">
                  ${s.done ? `<span class="dm-done-badge">${copy.doneTag}</span>` : ''}
                  <button type="button" class="dm-play-btn" data-dm-mode="${info.mode}">${copy.playBtn}</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <div class="dm-tiers-section">
          <div class="dm-sec-label">${copy.tiersTitle}</div>
          <div class="dm-tiers-grid">
            ${quest.tiers.map(t => `
              <div class="dm-tier-card ${t.claimed ? 'is-claimed' : (t.canClaim ? 'is-ready' : 'is-locked')}">
                <div class="dm-tier-badge">${t.badge}</div>
                <div class="dm-tier-name">${copy.tierLabels[t.id]}</div>
                ${t.canClaim
                  ? `<button type="button" class="dm-chest-btn" data-claim-tier="${t.id}">${copy.claimBtn(t.stars, t.xp)}</button>`
                  : (t.claimed
                    ? `<span class="dm-tier-status is-ok">${copy.claimedTag}</span>`
                    : `<span class="dm-tier-status">${copy.lockedTag(Math.max(1, t.req - quest.doneCount))} · +${t.stars}⭐</span>`)}
              </div>
            `).join('')}
          </div>
        </div>

        <div class="dm-quick-section">
          <div class="dm-sec-label">${copy.quickTitle}</div>
          <div class="dm-quick-row">
            <button type="button" class="dm-quick-btn primary" id="dm-btn-continue">${contLabel}</button>
            <button type="button" class="dm-quick-btn" id="dm-btn-review">${revLabel}</button>
          </div>
        </div>
      </div>
    `;

    const closeBtn = this.modalEl.querySelector('#btn-close-daily-mission');
    if (closeBtn) closeBtn.addEventListener('click', () => this.close());
    this.modalEl.onclick = (e) => {
      if (e.target === this.modalEl) this.close();
    };

    this.modalEl.querySelectorAll('[data-dm-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.dmMode;
        this.close();
        if (mode) this.app.switchMode(mode);
      });
    });

    this.modalEl.querySelectorAll('[data-claim-tier]').forEach(btn => {
      btn.addEventListener('click', () => {
        const res = claimDailyQuestTier(btn.dataset.claimTier, pid, { difficulty });
        if (res && res.claimed) {
          sound.playSuccess();
          this.app.addStars(res.stars);
          if (typeof this.app.launchMiniConfetti === 'function') this.app.launchMiniConfetti();
          if (typeof this.app.renderDailyHubBar === 'function') this.app.renderDailyHubBar();
          this.render();
        }
      });
    });

    const contBtn = this.modalEl.querySelector('#dm-btn-continue');
    if (contBtn) {
      contBtn.addEventListener('click', () => {
        this.close();
        if (rec.continueTarget.kind === 'bukvar') {
          this.app.openBukvarLetter(rec.continueTarget.letter);
        } else {
          this.app.switchMode('books');
          if (this.app.booksHub) this.app.booksHub.switchSubMode('after_primer');
        }
      });
    }

    const revBtn = this.modalEl.querySelector('#dm-btn-review');
    if (revBtn) {
      revBtn.addEventListener('click', () => {
        this.close();
        this.app.openReviewTarget(rec.weakItem);
      });
    }
  }
}
