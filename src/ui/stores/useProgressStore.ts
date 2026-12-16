import { create } from 'zustand';
import { toast } from 'sonner';
import type { Progress, Rating } from '@core/types';
import { cardKey, recordReview as coreRecordReview } from '@core/srs';
import { api, isTauriRuntime } from '@/lib/api';

const EMPTY_PROGRESS: Progress = {
  version: 1,
  cards: {},
  meta: {},
  log: [],
};

export interface RecordReviewParams {
  deckId: string;
  itemId: string;
  direction?: string;
  rating: Rating;
  ms?: number;
  now?: number;
  learnSteps?: number[];
  persist?: boolean;
}

interface ProgressState {
  progress: Progress;
  isLoaded: boolean;

  loadProgress: () => Promise<Progress>;
  saveProgress: (next: Progress) => Promise<void>;
  recordReview: (params: RecordReviewParams) => { card?: unknown };
  toggleStarred: (deckId: string, itemId: string) => Promise<boolean>;
  setItemNote: (deckId: string, itemId: string, note: string) => Promise<void>;
}

export const useProgressStore = create<ProgressState>((set, get) => ({
  progress: EMPTY_PROGRESS,
  isLoaded: false,

  loadProgress: async () => {
    if (!isTauriRuntime()) {
      set({ isLoaded: true });
      return EMPTY_PROGRESS;
    }

    const loaded = await api.loadProgress();
    const normalized: Progress =
      loaded && typeof loaded === 'object'
        ? {
            version: loaded.version ?? 1,
            cards: loaded.cards || {},
            meta: loaded.meta || {},
            log: Array.isArray(loaded.log) ? loaded.log : [],
          }
        : EMPTY_PROGRESS;

    set({ progress: normalized, isLoaded: true });
    return normalized;
  },

  saveProgress: async (next) => {
    set({ progress: next });
    if (!isTauriRuntime()) return;
    const res = await api.saveProgress(next);
    if (res && res.ok === false) {
      toast.error(`Không lưu được tiến trình: ${res.error || 'Lỗi không xác định'}`);
    }
  },

  recordReview: ({
    deckId,
    itemId,
    direction = 'fwd',
    rating,
    ms = 0,
    now = Date.now(),
    learnSteps,
    persist = true,
  }) => {
    const prev = get().progress;
    const cloned: Progress = {
      ...prev,
      cards: { ...prev.cards },
      meta: { ...prev.meta },
      log: [...prev.log],
    };

    const res = coreRecordReview(cloned as never, {
      deckId,
      itemId,
      direction,
      rating,
      ms,
      now,
      learnSteps,
      persist,
    });

    if (persist) {
      const updated = (res?.progress as unknown as Progress) || cloned;
      void get().saveProgress(updated);
    }

    return { card: res?.card };
  },

  toggleStarred: async (deckId, itemId) => {
    const prev = get().progress;
    const key = cardKey(deckId, itemId);
    const cur = prev.meta?.[key] || {};
    const nextStarred = !cur.starred;
    const next: Progress = {
      ...prev,
      meta: {
        ...prev.meta,
        [key]: { ...cur, starred: nextStarred },
      },
    };
    await get().saveProgress(next);
    return nextStarred;
  },

  setItemNote: async (deckId, itemId, note) => {
    const prev = get().progress;
    const key = cardKey(deckId, itemId);
    const cur = prev.meta?.[key] || {};
    const next: Progress = {
      ...prev,
      meta: {
        ...prev.meta,
        [key]: { ...cur, note: note.trim() },
      },
    };
    await get().saveProgress(next);
  },
}));
