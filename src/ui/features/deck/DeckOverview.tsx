import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Folder as FolderIcon,
  GraduationCap,
  Grid2x2,
  Pencil,
  Play,
  Sparkles,
} from 'lucide-react';
import type { DeckItem, DeckKind, SessionConfig } from '@core/types';
import { checkModeAvailability, kindOf } from '@core/deckkinds';
import { cardKey } from '@core/srs';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { useProgressStore } from '@/stores/useProgressStore';
import { useFolderStore } from '@/stores/useFolderStore';
import { useRouterStore } from '@/stores/useRouterStore';
import { useAllDeckStats } from '@/hooks/useDeckStats';
import { DeckKindBadge } from '@/components/common/DeckKindBadge';
import { Kbd } from '@/components/common/Kbd';
import { fileName } from '@/lib/path';
import { cn } from '@/lib/utils';

interface TopicRow {
  topic: string;
  itemIds: string[];
  total: number;
  due: number;
  mastered: number;
  masteredPct: number;
}

const UNTAGGED_TOPIC = 'Chưa phân loại';

function getItemTopic(item: DeckItem): string {
  const raw = typeof item.topic === 'string' ? item.topic.trim() : '';
  return raw || UNTAGGED_TOPIC;
}

export function DeckOverview({ uid }: { uid: number }) {
  const entry = useLibraryStore((s) => s.entries.find((e) => e.uid === uid));
  const duplicateEntry = useLibraryStore((s) => s.duplicateEntry);
  const exportCopy = useLibraryStore((s) => s.exportCopy);
  const showInFolder = useLibraryStore((s) => s.showInFolder);
  const progress = useProgressStore((s) => s.progress);
  const navigate = useRouterStore((s) => s.navigate);
  const getPrimaryFolderForDeck = useFolderStore((s) => s.getPrimaryFolderForDeck);
  const { byUid } = useAllDeckStats();

  const [selectedTopics, setSelectedTopics] = useState<Set<string>>(new Set());

  const deck = entry?.deck;
  const deckId = deck?.meta?.id || 'deck';
  const kind: DeckKind = deck ? (kindOf(deck) as DeckKind) : 'quiz';
  const stats = entry ? byUid.get(entry.uid) : undefined;
  const folder = getPrimaryFolderForDeck(deck?.meta?.id);

  // Reset topic selection when switching deck
  useEffect(() => {
    setSelectedTopics(new Set());
  }, [uid]);

  const topicRows = useMemo<TopicRow[]>(() => {
    if (!deck?.items?.length) return [];
    const now = Date.now();
    const map = new Map<string, { itemIds: string[]; due: number; mastered: number }>();

    for (const item of deck.items) {
      if (!item?.id) continue;
      const topic = getItemTopic(item);
      if (!map.has(topic)) {
        map.set(topic, { itemIds: [], due: 0, mastered: 0 });
      }
      const bucket = map.get(topic)!;
      bucket.itemIds.push(item.id);

      const card = progress.cards?.[cardKey(deckId, item.id)];
      if (card) {
        if (card.state === 'learning' || card.state === 'relearning') {
          bucket.due++;
        } else if (card.state === 'review') {
          if (card.due <= now) bucket.due++;
          else bucket.mastered++;
        }
      }
    }

    return Array.from(map.entries())
      .map(([topic, b]) => {
        const total = b.itemIds.length;
        return {
          topic,
          itemIds: b.itemIds,
          total,
          due: b.due,
          mastered: b.mastered,
          masteredPct: total > 0 ? Math.round((b.mastered / total) * 100) : 0,
        };
      })
      .sort((a, b) => {
        if (a.topic === UNTAGGED_TOPIC) return 1;
        if (b.topic === UNTAGGED_TOPIC) return -1;
        return a.topic.localeCompare(b.topic, 'vi', { numeric: true });
      });
  }, [deck, deckId, progress.cards]);

  const selectedItemIds = useMemo(() => {
    if (selectedTopics.size === 0) return undefined;
    const ids: string[] = [];
    for (const row of topicRows) {
      if (selectedTopics.has(row.topic)) ids.push(...row.itemIds);
    }
    return ids;
  }, [selectedTopics, topicRows]);

  const modeAvail = useMemo(() => {
    if (!deck) {
      return {
        srs: { available: false, reason: '' },
        learn: { available: false, reason: '' },
        match: { available: false, reason: '' },
        exam: { available: false, reason: '' },
      };
    }
    return {
      srs: checkModeAvailability('srs', deck),
      learn: checkModeAvailability('learn', deck),
      match: checkModeAvailability('match', deck),
      exam: checkModeAvailability('exam', deck),
    };
  }, [deck]);

  const launchConfig = (mode: SessionConfig['mode']): SessionConfig => ({
    mode,
    persist: true,
    ...(selectedItemIds ? { itemIds: selectedItemIds } : {}),
  });

  const startSrs = () => {
    if (!entry || !modeAvail.srs.available) return;
    navigate({ name: 'session', uid: entry.uid, config: launchConfig('srs') });
  };
  const startLearn = () => {
    if (!entry || !modeAvail.learn.available) return;
    navigate({ name: 'learn', uid: entry.uid, config: launchConfig('learn') });
  };
  const startMatch = () => {
    if (!entry || !modeAvail.match.available) return;
    navigate({ name: 'match', uid: entry.uid, config: launchConfig('match') });
  };
  const startExam = () => {
    if (!entry || !modeAvail.exam.available) return;
    navigate({ name: 'exam', uid: entry.uid, config: launchConfig('exam') });
  };

  // Keyboard shortcuts 1-4 and E on Deck Overview
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.key === '1') {
        e.preventDefault();
        startSrs();
      } else if (e.key === '2') {
        e.preventDefault();
        startLearn();
      } else if (e.key === '3') {
        e.preventDefault();
        startMatch();
      } else if (e.key === '4') {
        e.preventDefault();
        startExam();
      } else if (e.key.toLowerCase() === 'e' && entry) {
        e.preventDefault();
        navigate({ name: 'editor', uid: entry.uid });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!entry || !deck) {
    return (
      <div className="p-6 text-[13px] text-[var(--text-secondary)]">
        Không tìm thấy bộ thẻ.
      </div>
    );
  }

  const toggleTopic = (topic: string) => {
    setSelectedTopics((prev) => {
      const next = new Set(prev);
      if (next.has(topic)) next.delete(topic);
      else next.add(topic);
      return next;
    });
  };

  const allSelected = topicRows.length > 0 && selectedTopics.size === topicRows.length;
  const toggleAllTopics = () => {
    if (allSelected) setSelectedTopics(new Set());
    else setSelectedTopics(new Set(topicRows.map((r) => r.topic)));
  };

  const totalCards = stats?.total || deck.items.length || 1;
  const masteredW = ((stats?.mastered ?? 0) / totalCards) * 100;
  const dueW = ((stats?.due ?? 0) / totalCards) * 100;
  const learningW = ((stats?.learning ?? 0) / totalCards) * 100;

  return (
    <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-6 p-6 lg:flex-row lg:items-start">
      {/* Left main column */}
      <div className="min-w-0 flex-1 space-y-6">
        {/* Title & metadata */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <DeckKindBadge kind={kind} />
            {folder && (
              <span className="inline-flex items-center gap-1 rounded-[5px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]">
                <FolderIcon className="h-[11px] w-[11px] text-[var(--text-tertiary)]" strokeWidth={1.6} />
                {folder.name}
              </span>
            )}
            <span className="tabular-nums text-[12px] text-[var(--text-tertiary)]">
              {deck.items.length} thẻ
            </span>
          </div>

          <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] select-text">
            {deck.meta.title || fileName(entry.path)}
          </h2>

          {deck.meta.description && (
            <p className="text-[14px] leading-relaxed text-[var(--text-secondary)] select-text">
              {deck.meta.description}
            </p>
          )}
        </div>

        {/* SRS Progress Card */}
        <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3.5">
          <div className="flex items-center justify-between text-[12px]">
            <span className="font-medium text-[var(--text-primary)]">Tiến độ SRS</span>
            <span className="tabular-nums text-[var(--text-secondary)]">
              {stats?.masteredPct ?? 0}% thành thạo
            </span>
          </div>

          {/* Segmented progress bar */}
          <div className="flex h-[6px] w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
            {masteredW > 0 && (
              <div className="h-full bg-[var(--success)]" style={{ width: `${masteredW}%` }} />
            )}
            {dueW > 0 && (
              <div className="h-full bg-[var(--accent)]" style={{ width: `${dueW}%` }} />
            )}
            {learningW > 0 && (
              <div className="h-full bg-[var(--warning)]" style={{ width: `${learningW}%` }} />
            )}
          </div>

          {/* 4 KPI cells */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              { label: 'Mới', value: stats?.newCount ?? 0, dot: 'bg-[var(--text-tertiary)]' },
              { label: 'Đang học', value: stats?.learning ?? 0, dot: 'bg-[var(--warning)]' },
              { label: 'Đến hạn', value: stats?.due ?? 0, dot: 'bg-[var(--accent)]' },
              { label: 'Thành thạo', value: stats?.mastered ?? 0, dot: 'bg-[var(--success)]' },
            ].map((cell) => (
              <div
                key={cell.label}
                className="rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
              >
                <div className="flex items-center gap-1.5 text-[11.5px] text-[var(--text-secondary)]">
                  <span className={`h-1.5 w-1.5 rounded-full ${cell.dot}`} />
                  {cell.label}
                </div>
                <div className="tabular-nums mt-0.5 text-[17px] font-semibold text-[var(--text-primary)]">
                  {cell.value}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Topic Breakdown Table */}
        <div className="overflow-hidden rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="flex h-[38px] items-center justify-between border-b border-[var(--border-subtle)] px-3.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleAllTopics}
                className={cn(
                  'flex h-[15px] w-[15px] items-center justify-center rounded-[4px] border cursor-pointer',
                  allSelected
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'border-[var(--border-strong)] bg-transparent hover:border-[var(--text-secondary)]'
                )}
                aria-label="Chọn tất cả chủ đề"
              >
                {allSelected && <Check className="h-2.5 w-2.5" strokeWidth={2.5} />}
              </button>
              <span className="text-[12.5px] font-medium text-[var(--text-primary)]">
                Chủ đề ({topicRows.length})
              </span>
            </div>

            {selectedTopics.size > 0 ? (
              <div className="flex items-center gap-2 text-[11.5px]">
                <span className="tabular-nums rounded-[4px] bg-[var(--accent-soft)] px-1.5 py-0.5 font-medium text-[var(--accent)]">
                  Đã chọn {selectedTopics.size} chủ đề ({selectedItemIds?.length ?? 0} thẻ)
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedTopics(new Set())}
                  className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Bỏ chọn
                </button>
              </div>
            ) : (
              <span className="text-[11.5px] text-[var(--text-tertiary)]">
                Tick để lọc chủ đề khi học hoặc thi thử
              </span>
            )}
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {topicRows.map((row) => {
              const checked = selectedTopics.has(row.topic);
              return (
                <div
                  key={row.topic}
                  role="button"
                  tabIndex={0}
                  onClick={() => toggleTopic(row.topic)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleTopic(row.topic);
                    }
                  }}
                  className={cn(
                    'flex h-[40px] items-center gap-3 px-3.5 text-[12.5px] cursor-pointer',
                    checked
                      ? 'bg-[var(--accent-soft)]/50'
                      : 'hover:bg-[var(--bg-surface-hover)]/60'
                  )}
                >
                  <div
                    className={cn(
                      'flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded-[4px] border',
                      checked
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                        : 'border-[var(--border-strong)] bg-transparent'
                    )}
                  >
                    {checked && <Check className="h-2.5 w-2.5" strokeWidth={2.5} />}
                  </div>

                  <span className="min-w-0 flex-1 truncate text-[var(--text-primary)]">
                    {row.topic}
                  </span>

                  <div className="hidden w-[90px] items-center gap-2 sm:flex">
                    <div className="h-[3.5px] flex-1 overflow-hidden rounded-full bg-[var(--border-subtle)]">
                      <div
                        className="h-full rounded-full bg-[var(--success)]"
                        style={{ width: `${row.masteredPct}%` }}
                      />
                    </div>
                    <span className="tabular-nums w-7 text-right text-[11px] text-[var(--text-tertiary)]">
                      {row.masteredPct}%
                    </span>
                  </div>

                  <div className="tabular-nums w-[64px] text-right text-[11.5px]">
                    {row.due > 0 ? (
                      <span className="text-[var(--accent)] font-medium">{row.due} hạn</span>
                    ) : (
                      <span className="text-[var(--text-tertiary)]">—</span>
                    )}
                  </div>

                  <span className="tabular-nums w-[48px] text-right text-[11.5px] text-[var(--text-secondary)]">
                    {row.total} thẻ
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right action sidebar */}
      <aside className="w-full shrink-0 space-y-4 lg:w-[272px]">
        <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2">
          <div className="px-1 text-[11px] font-medium uppercase tracking-[0.02em] text-[var(--text-tertiary)]">
            Chế độ học
          </div>

          <button
            type="button"
            disabled={!modeAvail.srs.available}
            title={modeAvail.srs.reason || 'Học theo lịch lặp lại ngắt quãng SRS'}
            onClick={startSrs}
            className="flex h-[40px] w-full items-center gap-2.5 rounded-[6px] bg-[var(--accent)] px-3 text-[13.5px] font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
          >
            <Play className="h-[15px] w-[15px] shrink-0" strokeWidth={1.8} />
            <span className="flex-1 text-left">Học SRS</span>
            {stats && stats.dueTotal > 0 && (
              <span className="tabular-nums rounded-[4px] bg-[color-mix(in_srgb,var(--accent-fg)_20%,transparent)] px-1.5 py-0.5 text-[11px]">
                {stats.dueTotal}
              </span>
            )}
            <Kbd className="border-[color-mix(in_srgb,var(--accent-fg)_30%,transparent)] bg-[color-mix(in_srgb,var(--accent-fg)_15%,transparent)] text-[var(--accent-fg)]">1</Kbd>
          </button>

          <button
            type="button"
            disabled={!modeAvail.learn.available}
            title={modeAvail.learn.reason || 'Học sâu theo bậc thành thạo'}
            onClick={startLearn}
            className="flex h-[36px] w-full items-center gap-2.5 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-[13.5px] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
          >
            <Sparkles className="h-[14.5px] w-[14.5px] shrink-0 text-[var(--text-secondary)]" strokeWidth={1.6} />
            <span className="flex-1 text-left">Học sâu (Learn)</span>
            <Kbd>2</Kbd>
          </button>

          <button
            type="button"
            disabled={!modeAvail.match.available}
            title={modeAvail.match.reason || 'Ghép nhanh cặp thẻ'}
            onClick={startMatch}
            className="flex h-[36px] w-full items-center gap-2.5 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-[13.5px] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
          >
            <Grid2x2 className="h-[14.5px] w-[14.5px] shrink-0 text-[var(--text-secondary)]" strokeWidth={1.6} />
            <span className="flex-1 text-left">Ghép thẻ (Match)</span>
            <Kbd>3</Kbd>
          </button>

          <button
            type="button"
            disabled={!modeAvail.exam.available}
            title={modeAvail.exam.reason || 'Thi thử tính giờ'}
            onClick={startExam}
            className="flex h-[36px] w-full items-center gap-2.5 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-[13.5px] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
          >
            <GraduationCap className="h-[14.5px] w-[14.5px] shrink-0 text-[var(--text-secondary)]" strokeWidth={1.6} />
            <span className="flex-1 text-left">Thi thử (Exam)</span>
            <Kbd>4</Kbd>
          </button>
        </div>

        <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-1">
          <div className="px-1 pb-1 text-[11px] font-medium uppercase tracking-[0.02em] text-[var(--text-tertiary)]">
            Quản lý bộ thẻ
          </div>

          <button
            type="button"
            onClick={() => navigate({ name: 'editor', uid: entry.uid })}
            className="flex h-[32px] w-full items-center gap-2.5 rounded-[6px] px-2.5 text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
          >
            <Pencil className="h-[14px] w-[14px] text-[var(--text-secondary)]" strokeWidth={1.6} />
            <span className="flex-1 text-left">Soạn thảo</span>
            <Kbd>E</Kbd>
          </button>

          <button
            type="button"
            onClick={() => void exportCopy(entry.uid)}
            disabled={!entry.path}
            className="flex h-[32px] w-full items-center gap-2.5 rounded-[6px] px-2.5 text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
          >
            <Download className="h-[14px] w-[14px] text-[var(--text-secondary)]" strokeWidth={1.6} />
            <span className="flex-1 text-left">Xuất bản sao…</span>
          </button>

          <button
            type="button"
            onClick={() => void duplicateEntry(entry.uid)}
            className="flex h-[32px] w-full items-center gap-2.5 rounded-[6px] px-2.5 text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
          >
            <Copy className="h-[14px] w-[14px] text-[var(--text-secondary)]" strokeWidth={1.6} />
            <span className="flex-1 text-left">Nhân đôi</span>
          </button>

          {entry.path && (
            <button
              type="button"
              onClick={() => void showInFolder(entry.uid)}
              className="flex h-[32px] w-full items-center gap-2.5 rounded-[6px] px-2.5 text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
            >
              <ExternalLink className="h-[14px] w-[14px] text-[var(--text-secondary)]" strokeWidth={1.6} />
              <span className="flex-1 text-left">Mở thư mục chứa file</span>
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
