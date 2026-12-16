import { useMemo } from 'react';
import type { Entry } from '@core/types';
import { deckStats } from '@core/deckstats.js';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { useProgressStore } from '@/stores/useProgressStore';
import { useSettingsStore } from '@/stores/useSettingsStore';

export interface ComputedDeckStats {
  newCount: number;
  learning: number;
  due: number;
  mastered: number;
  newLeftToday: number;
  dueTotal: number;
  total: number;
  masteredPct: number;
}

export function computeEntryStats(
  entry: Entry,
  progress: ReturnType<typeof useProgressStore.getState>['progress'],
  settings: ReturnType<typeof useSettingsStore.getState>['settings']
): ComputedDeckStats {
  if (entry.status !== 'ok' || !entry.deck) {
    return {
      newCount: 0,
      learning: 0,
      due: 0,
      mastered: 0,
      newLeftToday: 0,
      dueTotal: 0,
      total: 0,
      masteredPct: 0,
    };
  }

  const s = deckStats(entry.deck, progress, settings) as {
    new: number;
    learning: number;
    due: number;
    mastered: number;
    newLeftToday: number;
  };
  const total = s.new + s.learning + s.due + s.mastered;
  const dueTotal = s.due + s.learning;
  const masteredPct = total > 0 ? Math.round((s.mastered / total) * 100) : 0;

  return {
    newCount: s.new,
    learning: s.learning,
    due: s.due,
    mastered: s.mastered,
    newLeftToday: s.newLeftToday,
    dueTotal,
    total,
    masteredPct,
  };
}

export function useAllDeckStats() {
  const entries = useLibraryStore((s) => s.entries);
  const progress = useProgressStore((s) => s.progress);
  const settings = useSettingsStore((s) => s.settings);

  return useMemo(() => {
    const byUid = new Map<number, ComputedDeckStats>();
    let totalDueToday = 0;

    for (const entry of entries) {
      const stats = computeEntryStats(entry, progress, settings);
      byUid.set(entry.uid, stats);
      totalDueToday += stats.dueTotal;
    }

    return { byUid, totalDueToday };
  }, [entries, progress, settings]);
}

