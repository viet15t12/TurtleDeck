// src/core/planner.ts — Chọn câu hỏi cho phiên học SRS (due → learning → new) và chèn lại câu sai.
// Theo study-app.md mục 4.4 và study-app-phases.md GĐ3. Hàm thuần, ES module, nhận `now` để test.

import { validateItem, hasError } from './validate.js';
import { buildQuestion, applyQuestionSpacing } from './builder.js';
import { cardKey, newCard } from './srs.js';
import { getItemForLanguage, getPrimaryLanguage } from './deckmodel.js';
import type { DeckItem } from './types/item.types.js';
import type { DeckKind, DeckData } from './types/deck.types.js';
import type { SrsCard, SrsDirection, LegacyProgressData, LegacyReviewLog } from './types/srs.types.js';

export const DEFAULT_NEW_CARDS_PER_DAY = 20;

// Tính chuỗi ngày địa phương 'YYYY-MM-DD' từ timestamp ms.
export function localDayKey(now = Date.now(), timeZone?: string): string {
  const d = new Date(now);
  if (timeZone) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(d);
    const y = parts.find(p => p.type === 'year')?.value;
    const m = parts.find(p => p.type === 'month')?.value;
    const day = parts.find(p => p.type === 'day')?.value;
    return `${y}-${m}-${day}`;
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export interface CountNewOptions {
  deckId?: string;
  cards?: Record<string, SrsCard>;
  timeZone?: string;
}

// Đếm số thẻ mới đã bắt đầu học trong ngày địa phương của `now` dựa trên `log`.
export function countNewStudiedToday(
  log: (LegacyReviewLog & { isNew?: boolean })[] = [],
  now = Date.now(),
  { deckId, cards, timeZone }: CountNewOptions = {}
): number {
  if (!Array.isArray(log) || log.length === 0) return 0;
  const today = localDayKey(now, timeZone);
  const seenBeforeToday = new Set<string>();
  const studiedToday = new Set<string>();

  const sorted = [...log]
    .filter(e => e && typeof e.t === 'number' && typeof e.card === 'string')
    .sort((a, b) => a.t - b.t);

  for (const entry of sorted) {
    if (deckId && entry.card.includes(':') && !entry.card.startsWith(`${deckId}:`)) continue;
    const day = localDayKey(entry.t, timeZone);
    if (day === today) {
      if (entry.isNew === false) continue;
      if (!seenBeforeToday.has(entry.card)) {
        studiedToday.add(entry.card);
      }
    } else if (day < today) {
      seenBeforeToday.add(entry.card);
    }
  }

  if (cards && typeof cards === 'object') {
    for (const cKey of [...studiedToday]) {
      const c = cards[cKey];
      const todayLogs = sorted.filter(e => e.card === cKey && localDayKey(e.t, timeZone) === today);
      const explicitNew = todayLogs.some(e => e.isNew === true);
      if (!explicitNew && c && ((c.reps || 0) > 1 || (c.lapses || 0) > 0 || (c.interval || 0) > 4) && todayLogs.length === 1) {
        studiedToday.delete(cKey);
      }
    }
  }

  return studiedToday.size;
}

export interface PlanOptions {
  deckId?: string;
  deckKind?: DeckKind;
  newCardsPerDay?: number;
  direction?: SrsDirection;
  timeZone?: string;
  count?: number;
  mode?: string;
  log?: (LegacyReviewLog & { isNew?: boolean })[];
  [key: string]: any;
}

function normalizePlanArgs(
  deckOrItems: any,
  progress: any = {},
  now = Date.now(),
  opts: PlanOptions = {}
) {
  if (deckOrItems && typeof deckOrItems === 'object' && !Array.isArray(deckOrItems) && ('deck' in deckOrItems || (!('items' in deckOrItems) && !('meta' in deckOrItems)))) {
    const cfg = deckOrItems;
    return normalizePlanArgs(
      cfg.deck || cfg.items || [],
      cfg.progress || { cards: cfg.cards || {}, log: cfg.log || [] },
      cfg.now ?? Date.now(),
      cfg
    );
  }

  const isDeckObj = deckOrItems && typeof deckOrItems === 'object' && !Array.isArray(deckOrItems);
  const items: DeckItem[] = isDeckObj ? (deckOrItems.items || []) : (Array.isArray(deckOrItems) ? deckOrItems : []);
  const deckId = opts.deckId ?? (isDeckObj ? deckOrItems.meta?.id : undefined) ?? 'deck';
  const deckKind: DeckKind | undefined = opts.deckKind ?? (isDeckObj ? deckOrItems.meta?.kind : undefined);

  const cards: Record<string, SrsCard> = (progress && typeof progress === 'object' && 'cards' in progress)
    ? (progress.cards || {})
    : (progress || {});
  const log: (LegacyReviewLog & { isNew?: boolean })[] = opts.log ?? (progress && Array.isArray(progress.log) ? progress.log : []);

  const rawLimit = opts.newCardsPerDay ?? DEFAULT_NEW_CARDS_PER_DAY;
  const newCardsPerDay = Number.isFinite(Number(rawLimit)) && Number(rawLimit) >= 0
    ? Math.floor(Number(rawLimit))
    : DEFAULT_NEW_CARDS_PER_DAY;

  const defaultDir = deckKind === 'vocab' ? 'both' : 'fwd';
  const direction = opts.direction || defaultDir;
  const timeZone = opts.timeZone;

  return {
    items,
    deckId,
    deckKind,
    cards,
    log,
    now,
    newCardsPerDay,
    direction,
    timeZone,
    count: opts.count,
    mode: opts.mode,
  };
}

// Lọc các item hợp lệ trong deck (bỏ qua item có lỗi validateItem)
export function getValidDeckItems(deckOrItems: any, deckKind?: DeckKind): DeckItem[] {
  const isDeckObj = deckOrItems && typeof deckOrItems === 'object' && !Array.isArray(deckOrItems);
  const items: DeckItem[] = isDeckObj ? (deckOrItems.items || []) : (Array.isArray(deckOrItems) ? deckOrItems : []);
  const kind = deckKind ?? (isDeckObj ? deckOrItems.meta?.kind : undefined);
  return items.filter(it => !hasError(validateItem(it, { deckKind: kind })));
}

// Tính thống kê số thẻ đến hạn hôm nay / thẻ mới của một bộ thẻ (dùng cho Home & Deck view)
export function deckDueCounts(deckOrItems: any, progress: any = {}, now = Date.now(), opts: PlanOptions = {}) {
  const {
    items,
    deckId,
    deckKind,
    cards,
    log,
    newCardsPerDay,
    direction,
    timeZone,
  } = normalizePlanArgs(deckOrItems, progress, now, opts);

  const validItems = getValidDeckItems(items, deckKind);
  let due = 0;
  let learning = 0;
  let newAvailable = 0;

  const directions = deckKind === 'vocab'
    ? (direction === 'fwd' || direction === 'rev' ? [direction] : ['fwd', 'rev'])
    : ['fwd'];

  const selectedLangs = Array.isArray(opts.selectedLangs) && opts.selectedLangs.length > 0
    ? opts.selectedLangs.map((s: string) => String(s).trim().toLowerCase())
    : null;
  const primaryLang = getPrimaryLanguage(deckOrItems?.meta || { lang: 'vi' }, validItems);

  let targetCards: { cardId: string; rootId: string }[] = [];
  if (selectedLangs) {
    for (const item of validItems) {
      if (item.type === 'translate') {
        targetCards.push({ cardId: item.id, rootId: item.id });
      } else {
        for (const l of selectedLangs) {
          const itL = getItemForLanguage(item, l, primaryLang);
          if (itL) targetCards.push({ cardId: itL.cardId, rootId: item.id });
        }
      }
    }
  } else {
    targetCards = validItems.map(it => ({ cardId: it.id, rootId: it.id }));
  }

  for (const tc of targetCards) {
    for (const d of directions) {
      const key = cardKey(deckId, tc.cardId, d);
      const card = cards[key] || (d === 'fwd' && tc.cardId === tc.rootId && cards[tc.rootId] ? cards[tc.rootId] : newCard());
      if (card.state === 'review') {
        if (card.due <= now) due++;
      } else if (card.state === 'learning' || card.state === 'relearning') {
        learning++;
      } else {
        newAvailable++;
      }
    }
  }

  const newStudiedToday = countNewStudiedToday(log, now, { deckId, cards, timeZone });
  const remainingQuota = Math.max(0, newCardsPerDay - newStudiedToday);
  const newToday = Math.min(newAvailable, remainingQuota);

  return {
    due,
    learning,
    dueToday: due + learning,
    newAvailable,
    newStudiedToday,
    newToday,
    total: targetCards.length * directions.length,
  };
}

export function planSession(deckOrItems: any, progress: any = {}, now = Date.now(), opts: PlanOptions = {}) {
  const {
    items,
    deckId,
    deckKind,
    cards,
    log,
    newCardsPerDay,
    direction,
    timeZone,
    count,
  } = normalizePlanArgs(deckOrItems, progress, now, opts);

  const validItems = getValidDeckItems(items, deckKind);

  const dueBucket: any[] = [];
  const learningBucket: any[] = [];
  const newBucket: any[] = [];

  const today = localDayKey(now, timeZone);
  const loggedTodayKeys = new Set(
    (log || [])
      .filter(e => e && typeof e.t === 'number' && typeof e.card === 'string' && localDayKey(e.t, timeZone) === today)
      .map(e => e.card)
  );

  const directions = deckKind === 'vocab'
    ? (direction === 'fwd' || direction === 'rev' ? [direction] : ['fwd', 'rev'])
    : ['fwd'];

  const selectedLangs = Array.isArray(opts.selectedLangs) && opts.selectedLangs.length > 0
    ? opts.selectedLangs.map((s: string) => String(s).trim().toLowerCase())
    : null;
  const primaryLang = getPrimaryLanguage(deckOrItems?.meta || { lang: 'vi' }, validItems);

  let targetItems: any[] = [];
  if (selectedLangs) {
    for (const item of validItems) {
      if (item.type === 'translate') {
        targetItems.push({ ...item, cardId: item.id, rootId: item.id, lang: primaryLang });
      } else {
        for (const l of selectedLangs) {
          const itL = getItemForLanguage(item, l, primaryLang);
          if (itL) targetItems.push(itL);
        }
      }
    }
  } else {
    targetItems = validItems.map(it => ({ ...it, cardId: it.id, rootId: it.id, lang: primaryLang }));
  }

  targetItems.forEach((item, index) => {
    for (const d of directions) {
      const q = buildQuestion(item, { mode: opts.mode, dir: d, allItems: targetItems });
      if (!q) continue;
      const cardId = item.cardId || item.id;
      const rootId = item.rootId || item.id;
      const key = cardKey(deckId, cardId, d);
      const rawCard = cards[key] || (d === 'fwd' && cardId === rootId && cards[rootId] ? cards[rootId] : null);
      const card = rawCard ? { ...newCard(), ...rawCard } : newCard();

      const entry = {
        ...q,
        item,
        itemId: rootId,
        cardId,
        rootId,
        lang: item.lang,
        deckId,
        direction: d,
        key,
        card,
        due: card.due,
        _order: index * 2 + (d === 'rev' ? 1 : 0),
      };

      if (card.state === 'review') {
        if (card.due <= now) {
          dueBucket.push({ ...entry, category: 'due' });
        }
      } else if (card.state === 'learning' || card.state === 'relearning') {
        learningBucket.push({ ...entry, category: 'learning' });
      } else if (!rawCard && loggedTodayKeys.has(key)) {
        // Đã được học hôm nay trong log
      } else {
        newBucket.push({ ...entry, category: 'new' });
      }
    }
  });

  dueBucket.sort((a, b) => (a.card.due - b.card.due) || (a._order - b._order));
  learningBucket.sort((a, b) => ((a.card.due || 0) - (b.card.due || 0)) || (a._order - b._order));

  const studiedToday = countNewStudiedToday(log, now, { deckId, cards, timeZone });
  const remainingNew = Math.max(0, newCardsPerDay - studiedToday);
  const selectedNew = newBucket.slice(0, remainingNew);

  let planned = [...dueBucket, ...learningBucket, ...selectedNew].map(e => {
    const copy = { ...e };
    delete copy._order;
    return copy;
  });

  const minSep = opts.minSeparation ?? 5;
  planned = applyQuestionSpacing(planned, minSep);

  const maxCount = Number(count);
  if (maxCount > 0 && maxCount < planned.length) {
    planned = planned.slice(0, maxCount);
  }

  return planned;
}

export interface ReinsertWrongOptions {
  minGap?: number;
  maxGap?: number;
  rand?: () => number;
}

export function reinsertWrong(queue: any[], currentIndexOrItem: any, opts: ReinsertWrongOptions = {}): any[] {
  if (!Array.isArray(queue)) return [];
  const minGap: number = typeof opts.minGap === 'number' && Number.isInteger(opts.minGap) ? opts.minGap : 3;
  const maxGap: number = typeof opts.maxGap === 'number' && Number.isInteger(opts.maxGap) ? opts.maxGap : 6;
  const rand = typeof opts.rand === 'function' ? opts.rand : Math.random;

  const span = Math.max(0, maxGap - minGap);
  const gap = minGap + Math.min(span, Math.floor(rand() * (span + 1)));

  let wrongItem: any;
  let baseIndex: number;
  if (typeof currentIndexOrItem === 'number') {
    baseIndex = currentIndexOrItem;
    wrongItem = queue[baseIndex];
    if (!wrongItem) return queue;
  } else {
    baseIndex = -1;
    wrongItem = currentIndexOrItem;
    if (!wrongItem) return queue;
  }

  const clone = typeof wrongItem === 'object' && wrongItem !== null
    ? { ...wrongItem, retry: true, retryCount: (wrongItem.retryCount || 0) + 1 }
    : wrongItem;

  const targetIndex = Math.min(queue.length, baseIndex + 1 + gap);
  queue.splice(targetIndex, 0, clone);
  return queue;
}

export {
  LEARN_STAGES,
  QUIZ_LEARN_STAGES,
  getStagesForKind,
  nextStage,
  pickNext,
  initLearnQueue,
  buildLearnQuestion,
  graduateToSRS,
} from './learnplanner.js';

