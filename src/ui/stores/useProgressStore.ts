import { create } from 'zustand';
import { toast } from 'sonner';
import type { Progress } from '@core/types';
import { api, isTauriRuntime } from '@/lib/api';

const EMPTY_PROGRESS: Progress = {
  version: 1,
  cards: {},
  meta: {},
  log: [],
};

interface ProgressState {
  progress: Progress;
  isLoaded: boolean;

  loadProgress: () => Promise<Progress>;
  saveProgress: (next: Progress) => Promise<void>;
}

export const useProgressStore = create<ProgressState>((set) => ({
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
}));

