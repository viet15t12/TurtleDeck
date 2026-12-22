import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CloudDownload,
  CloudOff,
  Download,
  Folder,
  LayoutGrid,
  List,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type { CatalogDeckStatus } from '@core/types';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { deckSelectionKey, useCatalogStore } from '@/stores/useCatalogStore';
import { confirmAction } from '@/stores/useConfirmStore';
import { DeckCatalogCard } from './DeckCatalogCard';
import { AddRepoDialog } from './AddRepoDialog';
import { ConflictConfirmDialog } from './ConflictConfirmDialog';

type StatusFilter = 'all' | CatalogDeckStatus;

const STATUS_TABS: Array<{ id: StatusFilter; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'not_installed', label: 'Chưa tải' },
  { id: 'update_available', label: 'Có bản mới' },
  { id: 'up_to_date', label: 'Đã cài' },
];

export function DownloadView() {
  const repos = useCatalogStore((s) => s.repos);
  const decks = useCatalogStore((s) => s.decks);
  const repoErrors = useCatalogStore((s) => s.repoErrors);
  const updateCount = useCatalogStore((s) => s.updateCount);
  const loading = useCatalogStore((s) => s.loading);
  const offline = useCatalogStore((s) => s.offline);
  const loadedOnce = useCatalogStore((s) => s.loadedOnce);
  const installingKeys = useCatalogStore((s) => s.installingKeys);
  const selectedKeys = useCatalogStore((s) => s.selectedKeys);
  const pendingConflict = useCatalogStore((s) => s.pendingConflict);

  const fetchAll = useCatalogStore((s) => s.fetchAll);
  const addRepo = useCatalogStore((s) => s.addRepo);
  const removeRepo = useCatalogStore((s) => s.removeRepo);
  const toggleRepo = useCatalogStore((s) => s.toggleRepo);
  const installDeck = useCatalogStore((s) => s.installDeck);
  const installSelected = useCatalogStore((s) => s.installSelected);
  const updateAll = useCatalogStore((s) => s.updateAll);
  const resolveConflict = useCatalogStore((s) => s.resolveConflict);
  const toggleSelect = useCatalogStore((s) => s.toggleSelect);
  const clearSelection = useCatalogStore((s) => s.clearSelection);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [repoFilter, setRepoFilter] = useState<string | null>(null);
  const [folderFilter, setFolderFilter] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [addRepoOpen, setAddRepoOpen] = useState(false);

  useEffect(() => {
    if (!loadedOnce) {
      void fetchAll(false);
    }
  }, [loadedOnce, fetchAll]);

  const availableFolders = useMemo(() => {
    const set = new Set<string>();
    for (const d of decks) {
      if (repoFilter && d.repoId !== repoFilter) continue;
      if (d.path?.trim()) set.add(d.path.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [decks, repoFilter]);

  const filteredDecks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return decks.filter((d) => {
      if (repoFilter && d.repoId !== repoFilter) return false;
      if (folderFilter && (d.path?.trim() || '') !== folderFilter) return false;
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (!q) return true;
      const haystack = [d.title, d.description, d.author, d.path, d.id, ...(d.tags || [])]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [decks, repoFilter, folderFilter, statusFilter, search]);

  const selectedCount = Object.keys(selectedKeys).length;
  const anyInstalling = Object.keys(installingKeys).length > 0;

  return (
    <div className="relative flex h-full flex-col">
      <div className="mx-auto w-full max-w-[1440px] flex-1 space-y-5 px-6 py-5 pb-24">
        {/* Header toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-[18px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
              <CloudDownload className="h-5 w-5 text-[var(--accent)]" strokeWidth={1.7} />
              <span>Kho câu hỏi</span>
            </h1>
            <p className="mt-0.5 text-[12.5px] text-[var(--text-secondary)]">
              Duyệt, chọn tải và cập nhật bộ thẻ từ các kho GitHub theo chuẩn{' '}
              <code className="font-mono text-[11.5px]">catalog.json</code>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {updateCount > 0 && (
              <Button
                variant="primary"
                size="sm"
                disabled={loading || anyInstalling}
                onClick={() => void updateAll()}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Cập nhật tất cả ({updateCount})
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              disabled={loading}
              onClick={() => void fetchAll(true)}
            >
              <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
              Quét lại
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setAddRepoOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              Thêm repo
            </Button>
          </div>
        </div>

        {/* Repo sources bar */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRepoFilter(null)}
            className={cn(
              'h-[28px] rounded-[6px] border px-2.5 text-[12px] font-medium cursor-pointer',
              repoFilter === null
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            Tất cả nguồn ({repos.filter((r) => r.enabled).length})
          </button>

          {repos.map((repo) => {
            const activeFilter = repoFilter === repo.id;
            return (
              <div
                key={repo.id}
                className={cn(
                  'inline-flex h-[28px] items-center gap-1.5 rounded-[6px] border px-2 text-[12px]',
                  activeFilter
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]',
                  !repo.enabled && 'opacity-55'
                )}
              >
                <input
                  type="checkbox"
                  checked={repo.enabled}
                  onChange={(e) => void toggleRepo(repo.id, e.target.checked)}
                  title={repo.enabled ? 'Tắt nguồn này' : 'Bật nguồn này'}
                  className="h-3.5 w-3.5 accent-[var(--accent)] cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => setRepoFilter(activeFilter ? null : repo.id)}
                  className="max-w-[200px] truncate font-medium hover:text-[var(--text-primary)] cursor-pointer"
                  title={repo.catalogUrl}
                >
                  {repo.name}
                </button>
                {!repo.builtin && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await confirmAction({
                        title: 'Xoá kho câu hỏi?',
                        description: `Xoá kho "${repo.name}" khỏi danh sách?`,
                        confirmLabel: 'Xoá kho',
                        destructive: true,
                      });
                      if (ok) {
                        if (activeFilter) setRepoFilter(null);
                        void removeRepo(repo.id);
                      }
                    }}
                    title="Xóa kho này"
                    className="rounded p-0.5 text-[var(--text-tertiary)] hover:text-[var(--danger)] cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Search & status filter bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[240px] flex-1">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-tertiary)]"
              strokeWidth={1.6}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo tên bộ thẻ, mô tả, tác giả, chủ đề…"
              className="h-[32px] w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-8 pr-3 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none select-text"
            />
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
              {STATUS_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={cn(
                    'h-[26px] rounded-[4px] px-2.5 text-[12px] font-medium cursor-pointer',
                    statusFilter === tab.id
                      ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                title="Dạng lưới (ô thẻ)"
                className={cn(
                  'flex h-[26px] w-[28px] items-center justify-center rounded-[4px] cursor-pointer',
                  viewMode === 'grid'
                    ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
                )}
              >
                <LayoutGrid className="h-3.5 w-3.5" strokeWidth={1.7} />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                title="Dạng danh sách"
                className={cn(
                  'flex h-[26px] w-[28px] items-center justify-center rounded-[4px] cursor-pointer',
                  viewMode === 'list'
                    ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
                )}
              >
                <List className="h-3.5 w-3.5" strokeWidth={1.7} />
              </button>
            </div>
          </div>
        </div>

        {/* Folder quick filter pills */}
        {availableFolders.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFolderFilter(null)}
              className={cn(
                'inline-flex h-[26px] items-center gap-1 rounded-[6px] border px-2.5 text-[12px] font-medium cursor-pointer',
                folderFilter === null
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              Tất cả nhóm
            </button>
            {availableFolders.map((folder) => {
              const active = folderFilter === folder;
              return (
                <button
                  key={folder}
                  type="button"
                  onClick={() => setFolderFilter(active ? null : folder)}
                  className={cn(
                    'inline-flex h-[26px] items-center gap-1.5 rounded-[6px] border px-2.5 text-[12px] font-medium cursor-pointer',
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  )}
                >
                  <Folder className="h-3 w-3" strokeWidth={1.7} />
                  <span>{folder.split('/').join(' / ')}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Offline banner when stale decks are still displayed */}
        {offline && decks.length > 0 && (
          <div className="flex items-center justify-between gap-3 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-[12px] text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-2">
              <CloudOff className="h-4 w-4 shrink-0 text-[var(--text-tertiary)]" />
              Đang ngoại tuyến — hiển thị danh sách từ lần quét trước.
            </span>
            <Button variant="secondary" size="sm" onClick={() => void fetchAll(true)}>
              Thử lại
            </Button>
          </div>
        )}

        {/* Per-repo error banners (when at least one repo failed while others may still work) */}
        {!offline && repoErrors.length > 0 && (
          <div className="space-y-1.5">
            {repoErrors.map((err) => (
              <div
                key={err.repoId}
                className="flex items-center gap-2 rounded-[6px] border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3 py-2 text-[12px] text-[var(--danger)]"
              >
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>
                  <strong>{err.repoName}:</strong> {err.message}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Main states: Loading / Offline / Empty / Grouped deck cards */}
        {loading && decks.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-14 text-[var(--text-secondary)]">
            <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" />
            <span className="text-[13px]">Đang quét danh sách bộ thẻ từ các kho…</span>
          </div>
        ) : offline && decks.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-14 text-center">
            <CloudOff className="h-7 w-7 text-[var(--text-tertiary)]" strokeWidth={1.6} />
            <div className="space-y-1">
              <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                Không thể kết nối tới kho câu hỏi
              </div>
              <div className="text-[12.5px] text-[var(--text-secondary)]">
                Kiểm tra kết nối mạng rồi bấm Thử lại. Các bộ thẻ đã tải vẫn học offline bình thường.
              </div>
            </div>
            <Button variant="primary" size="sm" onClick={() => void fetchAll(true)}>
              <RefreshCw className="h-3.5 w-3.5" />
              Thử lại
            </Button>
          </div>
        ) : filteredDecks.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-14 text-[var(--text-secondary)]">
            <span className="text-[13px]">Không có bộ thẻ nào phù hợp bộ lọc hiện tại.</span>
          </div>
        ) : (
          <div
            className={cn(
              viewMode === 'grid'
                ? 'grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
                : 'space-y-2'
            )}
          >
            {filteredDecks.map((deck) => {
              const key = deckSelectionKey(deck.repoId, deck.id);
              return (
                <DeckCatalogCard
                  key={key}
                  deck={deck}
                  viewMode={viewMode}
                  selected={Boolean(selectedKeys[key])}
                  installing={Boolean(installingKeys[key])}
                  onToggleSelect={() => toggleSelect(deck.repoId, deck.id)}
                  onInstall={() => void installDeck(deck.repoId, deck.id, false)}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Floating batch action bar */}
      {selectedCount > 0 && (
        <div className="sticky bottom-0 border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/95 px-6 py-3 backdrop-blur-sm">
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3">
            <span className="text-[13px] font-medium text-[var(--text-primary)]">
              Đã chọn {selectedCount} bộ thẻ
            </span>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" disabled={anyInstalling} onClick={clearSelection}>
                Bỏ chọn
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={anyInstalling}
                onClick={() => void installSelected()}
              >
                <Download className="h-3.5 w-3.5" />
                Tải / Cập nhật đã chọn ({selectedCount})
              </Button>
            </div>
          </div>
        </div>
      )}

      <AddRepoDialog
        open={addRepoOpen}
        onOpenChange={setAddRepoOpen}
        onSubmit={addRepo}
      />

      <ConflictConfirmDialog
        conflict={pendingConflict}
        onResolve={(confirm) => void resolveConflict(confirm)}
      />
    </div>
  );
}
