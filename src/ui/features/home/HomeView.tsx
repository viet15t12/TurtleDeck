import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertTriangle,
  Folder as FolderIcon,
  FolderOpen,
  GripVertical,
  Layers,
  Plus,
} from 'lucide-react';
import { kindOf } from '@core/deckkinds';
import type { DeckKind, Entry } from '@core/types';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { useFolderStore } from '@/stores/useFolderStore';
import { useRouterStore } from '@/stores/useRouterStore';
import { useAllDeckStats, type ComputedDeckStats } from '@/hooks/useDeckStats';
import { DeckKindBadge, DeckKindIcon } from '@/components/common/DeckKindBadge';
import { DeckActionButton, DeckContextMenu } from '@/features/home/DeckContextMenu';
import { Button } from '@/components/ui/button';
import { fileName } from '@/lib/path';
import { isTauriRuntime } from '@/lib/api';
import { cn } from '@/lib/utils';

function DeckListRow({
  entry,
  stats,
  folderName,
}: {
  entry: Entry;
  stats?: ComputedDeckStats;
  folderName?: string;
}) {
  const navigate = useRouterStore((s) => s.navigate);
  const isOk = entry.status === 'ok' && Boolean(entry.deck);
  const title = isOk ? entry.deck!.meta?.title || fileName(entry.path) : fileName(entry.path);
  const kind = isOk ? (kindOf(entry.deck!) as DeckKind) : 'quiz';
  const deckId = entry.deck?.meta?.id;

  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `deck-${entry.uid}`,
    disabled: !deckId,
    data: { type: 'deck', deckId, uid: entry.uid, title },
  });

  const style = transform
    ? { transform: CSS.Translate.toString(transform), zIndex: 30 }
    : undefined;

  return (
    <DeckContextMenu entry={entry}>
      <div
        ref={setNodeRef}
        style={style}
        role="button"
        tabIndex={0}
        onClick={() => isOk && navigate({ name: 'deck', uid: entry.uid })}
        onKeyDown={(e) => {
          if (isOk && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            navigate({ name: 'deck', uid: entry.uid });
          }
        }}
        className={cn(
          'group flex h-[44px] items-center gap-3 px-4 text-[13px] hover:bg-[var(--bg-surface-hover)]/70 cursor-pointer',
          isDragging && 'opacity-60 bg-[var(--bg-surface-hover)] rounded-[6px] shadow-lg'
        )}
      >
        {/* Drag handle */}
        <button
          type="button"
          {...listeners}
          {...attributes}
          onClick={(e) => e.stopPropagation()}
          title="Kéo vào thư mục ở thanh bên"
          className={cn(
            'flex h-5 w-4 -ml-1.5 shrink-0 items-center justify-center text-[var(--text-tertiary)] opacity-0 group-hover:opacity-60 hover:!opacity-100 cursor-grab active:cursor-grabbing',
            !deckId && 'invisible'
          )}
        >
          <GripVertical className="h-3.5 w-3.5" strokeWidth={1.6} />
        </button>

        {/* Icon + Title + Folder pill */}
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {isOk ? (
            <DeckKindIcon kind={kind} />
          ) : (
            <AlertTriangle className="h-[15px] w-[15px] shrink-0 text-[var(--warning)]" strokeWidth={1.6} />
          )}
          <span className="truncate font-medium text-[var(--text-primary)]">{title}</span>
          {(folderName || entry.group) && (
            <span className="hidden shrink-0 items-center gap-1 rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] md:inline-flex">
              <FolderIcon className="h-[10.5px] w-[10.5px] text-[var(--text-tertiary)]" strokeWidth={1.6} />
              {folderName || entry.group}
            </span>
          )}
          {!isOk && (
            <span className="truncate text-[11.5px] text-[var(--warning)]">
              {entry.error || (entry.status === 'missing' ? 'Không tìm thấy file' : 'Lỗi')}
            </span>
          )}
        </div>

        {/* Mini progress bar */}
        <div className="hidden w-[116px] items-center gap-2 sm:flex">
          <div className="h-[4px] flex-1 overflow-hidden rounded-full bg-[var(--border-subtle)]">
            <div
              className="h-full rounded-full bg-[var(--accent)]"
              style={{ width: `${stats?.masteredPct ?? 0}%` }}
            />
          </div>
          <span className="tabular-nums w-8 text-right text-[11px] text-[var(--text-tertiary)]">
            {stats?.masteredPct ?? 0}%
          </span>
        </div>

        {/* Due / New */}
        <div className="tabular-nums flex w-[96px] items-center justify-end gap-1.5 text-[12px]">
          {stats && stats.dueTotal > 0 ? (
            <span className="rounded-[4px] bg-[var(--accent-soft)] px-1.5 py-0.5 font-medium text-[var(--accent)]">
              {stats.dueTotal}
            </span>
          ) : (
            <span className="text-[var(--text-tertiary)]">0</span>
          )}
          <span className="text-[var(--text-tertiary)]">/</span>
          <span className="text-[var(--text-secondary)]">{stats?.newCount ?? 0}</span>
        </div>

        {/* Total items */}
        <div className="tabular-nums w-[56px] text-right text-[12px] text-[var(--text-secondary)]">
          {entry.deck?.items?.length ?? 0}
        </div>

        {/* Action menu */}
        <div className="w-[26px] flex justify-end">
          <DeckActionButton entry={entry} />
        </div>
      </div>
    </DeckContextMenu>
  );
}

function DeckGridCard({
  entry,
  stats,
  folderName,
}: {
  entry: Entry;
  stats?: ComputedDeckStats;
  folderName?: string;
}) {
  const navigate = useRouterStore((s) => s.navigate);
  const isOk = entry.status === 'ok' && Boolean(entry.deck);
  const title = isOk ? entry.deck!.meta?.title || fileName(entry.path) : fileName(entry.path);
  const kind = isOk ? (kindOf(entry.deck!) as DeckKind) : 'quiz';
  const deckId = entry.deck?.meta?.id;

  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `deck-card-${entry.uid}`,
    disabled: !deckId,
    data: { type: 'deck', deckId, uid: entry.uid, title },
  });

  const style = transform
    ? { transform: CSS.Translate.toString(transform), zIndex: 30 }
    : undefined;

  return (
    <DeckContextMenu entry={entry}>
      <div
        ref={setNodeRef}
        style={style}
        role="button"
        tabIndex={0}
        onClick={() => isOk && navigate({ name: 'deck', uid: entry.uid })}
        onKeyDown={(e) => {
          if (isOk && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            navigate({ name: 'deck', uid: entry.uid });
          }
        }}
        className={cn(
          'group flex flex-col justify-between gap-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]/50 cursor-pointer',
          isDragging && 'opacity-60 shadow-xl'
        )}
      >
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {isOk ? (
                <DeckKindBadge kind={kind} />
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] text-[var(--warning)]">
                  <AlertTriangle className="h-3 w-3" /> Lỗi
                </span>
              )}
              {folderName && (
                <span className="max-w-[110px] truncate rounded-[4px] border border-[var(--border-subtle)] px-1.5 py-0.5 text-[10.5px] text-[var(--text-tertiary)]">
                  {folderName}
                </span>
              )}
            </div>

            <div className="flex items-center gap-0.5">
              {deckId && (
                <button
                  type="button"
                  {...listeners}
                  {...attributes}
                  onClick={(e) => e.stopPropagation()}
                  className="flex h-[24px] w-[24px] items-center justify-center rounded text-[var(--text-tertiary)] opacity-0 group-hover:opacity-60 hover:!opacity-100 cursor-grab active:cursor-grabbing"
                >
                  <GripVertical className="h-3.5 w-3.5" strokeWidth={1.6} />
                </button>
              )}
              <DeckActionButton entry={entry} />
            </div>
          </div>

          <h3 className="line-clamp-2 text-[13.5px] font-medium leading-snug text-[var(--text-primary)]">
            {title}
          </h3>
        </div>

        <div className="space-y-2 pt-1">
          <div className="h-[4px] w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
            <div
              className="h-full rounded-full bg-[var(--accent)]"
              style={{ width: `${stats?.masteredPct ?? 0}%` }}
            />
          </div>

          <div className="tabular-nums flex items-center justify-between text-[11.5px]">
            <div className="flex items-center gap-2">
              {stats && stats.dueTotal > 0 ? (
                <span className="rounded-[4px] bg-[var(--accent-soft)] px-1.5 py-0.5 font-medium text-[var(--accent)]">
                  {stats.dueTotal} đến hạn
                </span>
              ) : (
                <span className="text-[var(--text-tertiary)]">Đã xong hôm nay</span>
              )}
            </div>
            <span className="text-[var(--text-secondary)]">
              {entry.deck?.items?.length ?? 0} thẻ
            </span>
          </div>
        </div>
      </div>
    </DeckContextMenu>
  );
}

export function HomeView() {
  const route = useRouterStore((s) => s.route);
  const goHome = useRouterStore((s) => s.goHome);
  const homeViewMode = useRouterStore((s) => s.homeViewMode);
  const homeKindFilter = useRouterStore((s) => s.homeKindFilter);
  const setNewDeckModalOpen = useRouterStore((s) => s.setNewDeckModalOpen);

  const entries = useLibraryStore((s) => s.entries);
  const isLoading = useLibraryStore((s) => s.isLoading);
  const openDecks = useLibraryStore((s) => s.openDecks);

  const deckIdsByFolderId = useFolderStore((s) => s.deckIdsByFolderId);
  const flatFolders = useFolderStore((s) => s.flatFolders);
  const getPrimaryFolderForDeck = useFolderStore((s) => s.getPrimaryFolderForDeck);
  const { byUid } = useAllDeckStats();

  const view = route.name === 'home' ? route.view : 'all';
  const folderId = route.name === 'home' ? route.folderId : null;

  const subfolders = folderId
    ? flatFolders.filter((f) => f.parentId === folderId)
    : [];

  const filtered = entries.filter((entry) => {
    if (folderId) {
      const deckId = entry.deck?.meta?.id;
      const folderSet = deckIdsByFolderId.get(folderId);
      if (!deckId || !folderSet || !folderSet.has(deckId)) return false;
    }
    if (view === 'today') {
      const s = byUid.get(entry.uid);
      if (!s || (s.dueTotal === 0 && s.newLeftToday === 0)) return false;
    }
    if (homeKindFilter !== 'all') {
      if (entry.status !== 'ok' || !entry.deck) return false;
      if (kindOf(entry.deck) !== homeKindFilter) return false;
    }
    return true;
  });

  if (isLoading && entries.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-[13px] text-[var(--text-secondary)]">
        Đang tải thư viện bộ thẻ…
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {/* Subfolders strip when inside a folder */}
      {subfolders.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5">
          {subfolders.map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => goHome({ view: 'all', folderId: sub.id })}
              className="flex h-[30px] items-center gap-2 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-[12.5px] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
            >
              <FolderIcon className="h-[14px] w-[14px] text-[var(--text-tertiary)]" strokeWidth={1.6} />
              <span>{sub.name}</span>
              <span className="tabular-nums text-[11px] text-[var(--text-tertiary)]">
                {deckIdsByFolderId.get(sub.id)?.size ?? 0}
              </span>
            </button>
          ))}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-tertiary)]">
            <Layers className="h-5 w-5" strokeWidth={1.5} />
          </div>
          <div className="space-y-1">
            <p className="text-[14px] font-medium text-[var(--text-primary)]">
              {view === 'today'
                ? 'Không có thẻ cần ôn hôm nay'
                : homeKindFilter !== 'all'
                  ? 'Không có bộ thẻ nào khớp bộ lọc'
                  : folderId
                    ? 'Thư mục này chưa có bộ thẻ nào'
                    : 'Chưa có bộ thẻ nào trong thư viện'}
            </p>
            <p className="max-w-[380px] text-[12.5px] text-[var(--text-secondary)]">
              {isTauriRuntime()
                ? 'Tạo bộ thẻ mới, mở file .sdeck có sẵn hoặc kéo thả bộ thẻ vào thư mục.'
                : 'Đang chạy ở chế độ trình duyệt độc lập. Chạy `npm run tauri:dev` để kết nối thư viện thật từ Rust backend.'}
            </p>
          </div>
          {isTauriRuntime() && (
            <div className="flex items-center gap-2">
              <Button variant="primary" onClick={() => setNewDeckModalOpen(true)}>
                <Plus className="h-[14px] w-[14px]" strokeWidth={1.7} />
                Tạo bộ thẻ
              </Button>
              <Button variant="secondary" onClick={() => void openDecks()}>
                <FolderOpen className="h-[14px] w-[14px]" strokeWidth={1.6} />
                Mở .sdeck
              </Button>
            </div>
          )}
        </div>
      ) : homeViewMode === 'list' ? (
        <div className="flex flex-col">
          <div className="flex h-[32px] items-center gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 text-[11px] font-medium text-[var(--text-tertiary)] select-none">
            <span className="w-4 -ml-1.5 shrink-0" />
            <span className="min-w-0 flex-1">Bộ thẻ</span>
            <span className="hidden w-[116px] sm:block">Tiến độ</span>
            <span className="w-[96px] text-right">Đến hạn / Mới</span>
            <span className="w-[56px] text-right">Số thẻ</span>
            <span className="w-[26px]" />
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {filtered.map((entry) => {
              const primaryFolder = getPrimaryFolderForDeck(entry.deck?.meta?.id);
              return (
                <DeckListRow
                  key={entry.uid}
                  entry={entry}
                  stats={byUid.get(entry.uid)}
                  folderName={primaryFolder?.name}
                />
              );
            })}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((entry) => {
            const primaryFolder = getPrimaryFolderForDeck(entry.deck?.meta?.id);
            return (
              <DeckGridCard
                key={entry.uid}
                entry={entry}
                stats={byUid.get(entry.uid)}
                folderName={primaryFolder?.name}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

