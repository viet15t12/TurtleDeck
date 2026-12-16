import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Flame, Target, TrendingUp } from 'lucide-react';
import {
  accuracyByDeck,
  heatmap,
  leeches,
  reviewsPerDay,
  summary,
} from '@core/stats';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { useProgressStore } from '@/stores/useProgressStore';
import { useRouterStore } from '@/stores/useRouterStore';
import { cn } from '@/lib/utils';

const HEATMAP_LEVEL_CLASSES = [
  'bg-[var(--bg-canvas)] border-[var(--border-subtle)]',
  'bg-[var(--accent)]/25 border-[var(--accent)]/30',
  'bg-[var(--accent)]/50 border-[var(--accent)]/50',
  'bg-[var(--accent)]/75 border-[var(--accent)]/75',
  'bg-[var(--accent)] border-[var(--accent)]',
];

export function StatsView() {
  const entries = useLibraryStore((s) => s.entries);
  const progress = useProgressStore((s) => s.progress);
  const navigate = useRouterStore((s) => s.navigate);

  const [filterDeckId, setFilterDeckId] = useState<string>('all');

  const decks = useMemo(
    () => entries.filter((e) => e.status === 'ok' && e.deck).map((e) => e.deck!),
    [entries]
  );

  const deckEntryById = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of entries) {
      const id = e.deck?.meta?.id;
      if (id) m.set(id, e.uid);
    }
    return m;
  }, [entries]);

  const itemPromptLookup = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of decks) {
      const dId = d.meta?.id;
      if (!dId) continue;
      for (const it of d.items || []) {
        const text = String(
          it.question ?? it.front ?? it.term ?? it.vi ?? it.id
        ).slice(0, 80);
        m.set(`${dId}:${it.id}`, text);
      }
    }
    return m;
  }, [decks]);

  const statsSummary = useMemo(() => summary(progress, decks), [progress, decks]);
  const heatmapDays = useMemo(() => heatmap(progress, 90), [progress]);
  const chartDays = useMemo(() => reviewsPerDay(progress, 14), [progress]);
  const deckAccuracy = useMemo(
    () =>
      accuracyByDeck(progress, decks, {
        filterDeckId: filterDeckId === 'all' ? null : filterDeckId,
      }),
    [progress, decks, filterDeckId]
  );
  const leechList = useMemo(
    () =>
      leeches(progress.cards, {
        threshold: 8,
        deckId: filterDeckId === 'all' ? null : filterDeckId,
      }),
    [progress.cards, filterDeckId]
  );

  const maxChartTotal = useMemo(
    () => Math.max(1, ...chartDays.map((d: { total: number }) => d.total)),
    [chartDays]
  );

  return (
    <div className="mx-auto w-full max-w-[980px] p-6 space-y-6">
      {/* Top filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
            Tổng quan học tập
          </h2>
          <p className="text-[12.5px] text-[var(--text-secondary)]">
            Theo dõi chuỗi ngày, tần suất ôn tập 90 ngày và các câu hay sai.
          </p>
        </div>

        <select
          value={filterDeckId}
          onChange={(e) => setFilterDeckId(e.target.value)}
          className="h-[30px] rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-[12.5px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
        >
          <option value="all">Tất cả bộ thẻ</option>
          {decks.map((d) => (
            <option key={d.meta.id} value={d.meta.id}>
              {d.meta.title}
            </option>
          ))}
        </select>
      </div>

      {/* 4 KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="flex items-center justify-between text-[12px] text-[var(--text-secondary)]">
            <span>Chuỗi ngày</span>
            <Flame className="h-4 w-4 text-[var(--warning)]" strokeWidth={1.6} />
          </div>
          <div className="tabular-nums mt-1.5 text-[22px] font-semibold text-[var(--text-primary)]">
            {statsSummary.currentStreak} ngày
          </div>
          <div className="tabular-nums mt-0.5 text-[11px] text-[var(--text-tertiary)]">
            Kỷ lục: {statsSummary.longestStreak} ngày
          </div>
        </div>

        <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="flex items-center justify-between text-[12px] text-[var(--text-secondary)]">
            <span>Hôm nay</span>
            <Target className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.6} />
          </div>
          <div className="tabular-nums mt-1.5 text-[22px] font-semibold text-[var(--text-primary)]">
            {statsSummary.todayCount} lượt
          </div>
          <div className="tabular-nums mt-0.5 text-[11px] text-[var(--text-tertiary)]">
            7 ngày qua: {statsSummary.total7d} lượt
          </div>
        </div>

        <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="flex items-center justify-between text-[12px] text-[var(--text-secondary)]">
            <span>Độ chính xác (7d)</span>
            <TrendingUp className="h-4 w-4 text-[var(--info)]" strokeWidth={1.6} />
          </div>
          <div className="tabular-nums mt-1.5 text-[22px] font-semibold text-[var(--text-primary)]">
            {statsSummary.accuracy7d}%
          </div>
          <div className="tabular-nums mt-0.5 text-[11px] text-[var(--text-tertiary)]">
            Đã học: {statsSummary.totalStudied} thẻ
          </div>
        </div>

        <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="flex items-center justify-between text-[12px] text-[var(--text-secondary)]">
            <span>Thành thạo</span>
            <CheckCircle2 className="h-4 w-4 text-[var(--success)]" strokeWidth={1.6} />
          </div>
          <div className="tabular-nums mt-1.5 text-[22px] font-semibold text-[var(--text-primary)]">
            {statsSummary.masteredCards} thẻ
          </div>
          <div className="tabular-nums mt-0.5 text-[11px] text-[var(--text-tertiary)]">
            Đang ở trạng thái Review
          </div>
        </div>
      </div>

      {/* 90-day Heatmap */}
      <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-medium text-[var(--text-primary)]">
            Hoạt động 90 ngày gần nhất
          </span>
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-tertiary)]">
            <span>Ít</span>
            {HEATMAP_LEVEL_CLASSES.map((cls, i) => (
              <span key={i} className={cn('h-2.5 w-2.5 rounded-[2px] border', cls)} />
            ))}
            <span>Nhiều</span>
          </div>
        </div>

        <div className="grid grid-cols-15 gap-1.5 sm:grid-cols-18 md:grid-cols-30">
          {heatmapDays.map((d: { date: string; count: number; level: number }) => (
            <div
              key={d.date}
              title={`${d.date}: ${d.count} lượt ôn`}
              className={cn(
                'aspect-square w-full rounded-[3px] border',
                HEATMAP_LEVEL_CLASSES[d.level] ?? HEATMAP_LEVEL_CLASSES[0]
              )}
            />
          ))}
        </div>
      </div>

      {/* 14-day bar chart + Accuracy by deck */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
          <div className="text-[13px] font-medium text-[var(--text-primary)]">
            Lượt ôn 14 ngày gần nhất
          </div>
          <div className="flex h-[132px] items-end gap-1.5 pt-2">
            {chartDays.map((d: { date: string; total: number; correct: number }) => {
              const heightPct = Math.round((d.total / maxChartTotal) * 100);
              return (
                <div
                  key={d.date}
                  title={`${d.date}: ${d.correct}/${d.total} đúng`}
                  className="flex flex-1 flex-col items-center gap-1 h-full justify-end"
                >
                  <div className="w-full flex items-end justify-center flex-1">
                    <div
                      className="w-full max-w-[18px] rounded-t-[3px] bg-[var(--accent)]/85 hover:bg-[var(--accent)] transition-all"
                      style={{ height: `${Math.max(d.total > 0 ? 6 : 2, heightPct)}%` }}
                    />
                  </div>
                  <span className="tabular-nums text-[9.5px] text-[var(--text-tertiary)]">
                    {d.date.slice(8)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
          <div className="text-[13px] font-medium text-[var(--text-primary)]">
            Độ chính xác theo bộ thẻ
          </div>
          {deckAccuracy.length === 0 ? (
            <div className="py-6 text-center text-[12.5px] text-[var(--text-tertiary)]">
              Chưa có dữ liệu ôn tập.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[140px] overflow-y-auto pr-1">
              {deckAccuracy.map(
                (row: { deckId: string; title: string; total: number; accuracy: number }) => (
                  <div key={row.deckId} className="space-y-1">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="truncate text-[var(--text-primary)]">{row.title}</span>
                      <span className="tabular-nums shrink-0 text-[var(--text-secondary)]">
                        {row.accuracy}% ({row.total})
                      </span>
                    </div>
                    <div className="h-[4px] w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
                      <div
                        className="h-full rounded-full bg-[var(--success)]"
                        style={{ width: `${row.accuracy}%` }}
                      />
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </div>
      </div>

      {/* Leeches table */}
      <div className="overflow-hidden rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
          <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-primary)]">
            <AlertTriangle className="h-4 w-4 text-[var(--warning)]" strokeWidth={1.6} />
            <span>Câu hay sai (Leeches ≥ 8 lần quên)</span>
          </div>
          <span className="tabular-nums text-[12px] text-[var(--text-tertiary)]">
            {leechList.length} thẻ
          </span>
        </div>

        {leechList.length === 0 ? (
          <div className="px-4 py-6 text-center text-[12.5px] text-[var(--text-tertiary)]">
            Tuyệt vời! Hiện chưa có thẻ nào bị quên quá nhiều lần.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {leechList.slice(0, 20).map(
              (item: {
                cardKey: string;
                deckId: string;
                itemId: string;
                lapses: number;
                reps: number;
              }) => {
                const uid = deckEntryById.get(item.deckId);
                const prompt =
                  itemPromptLookup.get(`${item.deckId}:${item.itemId}`) || item.itemId;
                return (
                  <div
                    key={item.cardKey}
                    onClick={() => uid && navigate({ name: 'deck', uid })}
                    className={cn(
                      'flex h-[40px] items-center justify-between gap-4 px-4 text-[12.5px]',
                      uid && 'hover:bg-[var(--bg-surface-hover)]/60 cursor-pointer'
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate text-[var(--text-primary)]">
                      {prompt}
                    </span>
                    <span className="tabular-nums shrink-0 rounded-[4px] bg-[var(--danger)]/15 px-1.5 py-0.5 text-[11px] font-medium text-[var(--danger)]">
                      {item.lapses} lần quên
                    </span>
                  </div>
                );
              }
            )}
          </div>
        )}
      </div>
    </div>
  );
}

