import { useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import {
  BarChart3,
  CalendarClock,
  ChevronRight,
  CloudDownload,
  Folder as FolderIcon,
  FolderOpen,
  FolderPlus,
  Layers,
  Moon,
  Pencil,
  Plus,
  Search,
  Settings,
  Sun,
  Trash2,
} from 'lucide-react';
import type { Folder } from '@core/types';
import { cn } from '@/lib/utils';
import { useRouterStore } from '@/stores/useRouterStore';
import { useFolderStore } from '@/stores/useFolderStore';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useCatalogStore } from '@/stores/useCatalogStore';
import { confirmAction } from '@/stores/useConfirmStore';
import { useAllDeckStats } from '@/hooks/useDeckStats';
import { Kbd } from '@/components/common/Kbd';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';

function FolderTreeItem({ node, depth = 0 }: { node: Folder; depth?: number }) {
  const route = useRouterStore((s) => s.route);
  const goHome = useRouterStore((s) => s.goHome);
  const expanded = useFolderStore((s) => Boolean(s.expandedIds[node.id]));
  const toggleExpand = useFolderStore((s) => s.toggleExpand);
  const createFolder = useFolderStore((s) => s.createFolder);
  const renameFolder = useFolderStore((s) => s.renameFolder);
  const deleteFolder = useFolderStore((s) => s.deleteFolder);
  const deckCount = useFolderStore((s) => s.deckIdsByFolderId.get(node.id)?.size ?? 0);

  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(node.name);
  const [addingChild, setAddingChild] = useState(false);
  const [childName, setChildName] = useState('');

  const { setNodeRef, isOver } = useDroppable({
    id: `folder-drop-${node.id}`,
    data: { type: 'folder', folderId: node.id },
  });

  const hasChildren = Array.isArray(node.children) && node.children.length > 0;
  const isActive = route.name === 'home' && route.folderId === node.id;

  const commitRename = async () => {
    const trimmed = renameValue.trim();
    setRenaming(false);
    if (trimmed && trimmed !== node.name) {
      await renameFolder(node.id, trimmed);
    } else {
      setRenameValue(node.name);
    }
  };

  const commitAddChild = async () => {
    const trimmed = childName.trim();
    setAddingChild(false);
    setChildName('');
    if (trimmed) {
      await createFolder(trimmed, node.id);
    }
  };

  const handleDelete = async () => {
    const ok = await confirmAction({
      title: 'Xoá thư mục?',
      description: `Xoá thư mục "${node.name}"?\nCác bộ thẻ bên trong sẽ được chuyển ra Thư mục gốc (không xoá file).`,
      confirmLabel: 'Xoá thư mục',
      destructive: true,
    });
    if (!ok) return;
    const deleted = await deleteFolder(node.id);
    if (deleted && isActive) {
      goHome({ view: 'all', folderId: null });
    }
  };

  return (
    <div>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div
            ref={setNodeRef}
            role="button"
            tabIndex={0}
            onClick={() => !renaming && goHome({ view: 'all', folderId: node.id })}
            onKeyDown={(e) => {
              if (!renaming && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                goHome({ view: 'all', folderId: node.id });
              }
            }}
            style={{ paddingLeft: `${8 + depth * 14}px` }}
            className={cn(
              'group flex h-[28px] items-center gap-1.5 rounded-[6px] pr-2 text-[13px] cursor-pointer',
              isOver
                ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] ring-1 ring-[var(--accent)]'
                : isActive
                  ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] font-medium'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]/70 hover:text-[var(--text-primary)]'
            )}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (hasChildren) toggleExpand(node.id);
              }}
              className={cn(
                'flex h-4 w-4 shrink-0 items-center justify-center rounded text-[var(--text-tertiary)] hover:text-[var(--text-primary)]',
                !hasChildren && 'invisible'
              )}
              aria-label={expanded ? 'Thu gọn thư mục' : 'Mở rộng thư mục'}
            >
              <ChevronRight
                className={cn('h-3 w-3 transition-transform duration-150', expanded && 'rotate-90')}
                strokeWidth={1.8}
              />
            </button>

            {isActive || isOver ? (
              <FolderOpen className="h-[14px] w-[14px] shrink-0 text-[var(--accent)]" strokeWidth={1.6} />
            ) : (
              <FolderIcon className="h-[14px] w-[14px] shrink-0 text-[var(--text-tertiary)] group-hover:text-[var(--text-secondary)]" strokeWidth={1.6} />
            )}

            {renaming ? (
              <input
                autoFocus
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') void commitRename();
                  if (e.key === 'Escape') {
                    setRenaming(false);
                    setRenameValue(node.name);
                  }
                }}
                onBlur={() => void commitRename()}
                className="h-[22px] min-w-0 flex-1 rounded-[4px] border border-[var(--accent)] bg-[var(--bg-surface)] px-1.5 text-[12.5px] text-[var(--text-primary)] focus:outline-none select-text"
              />
            ) : (
              <span className="min-w-0 flex-1 truncate">{node.name}</span>
            )}

            {!renaming && deckCount > 0 && (
              <span className="tabular-nums text-[11px] text-[var(--text-tertiary)]">
                {deckCount}
              </span>
            )}
          </div>
        </ContextMenuTrigger>

        <ContextMenuContent>
          <ContextMenuItem
            onSelect={() => {
              setAddingChild(true);
            }}
          >
            <FolderPlus strokeWidth={1.6} />
            <span>Tạo thư mục con</span>
          </ContextMenuItem>
          <ContextMenuItem
            onSelect={() => {
              setRenameValue(node.name);
              setRenaming(true);
            }}
          >
            <Pencil strokeWidth={1.6} />
            <span>Đổi tên</span>
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem destructive onSelect={() => void handleDelete()}>
            <Trash2 strokeWidth={1.6} />
            <span>Xoá thư mục</span>
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>

      {addingChild && (
        <div style={{ paddingLeft: `${22 + depth * 14}px` }} className="pr-2 py-1">
          <input
            autoFocus
            value={childName}
            onChange={(e) => setChildName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void commitAddChild();
              if (e.key === 'Escape') {
                setAddingChild(false);
                setChildName('');
              }
            }}
            onBlur={() => void commitAddChild()}
            placeholder="Tên thư mục con…"
            className="h-[26px] w-full rounded-[5px] border border-[var(--accent)] bg-[var(--bg-surface)] px-2 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none select-text"
          />
        </div>
      )}

      {hasChildren && expanded && (
        <div className="mt-0.5 space-y-0.5">
          {node.children!.map((child) => (
            <FolderTreeItem key={child.id} node={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

export function Sidebar() {
  const route = useRouterStore((s) => s.route);
  const goHome = useRouterStore((s) => s.goHome);
  const navigate = useRouterStore((s) => s.navigate);
  const setCommandOpen = useRouterStore((s) => s.setCommandOpen);

  const folderTree = useFolderStore((s) => s.folderTree);
  const createFolder = useFolderStore((s) => s.createFolder);
  const totalDecks = useLibraryStore((s) => s.entries.filter((e) => e.status === 'ok').length);
  const resolvedTheme = useSettingsStore((s) => s.resolvedTheme);
  const toggleTheme = useSettingsStore((s) => s.toggleTheme);
  const catalogUpdateCount = useCatalogStore((s) => s.updateCount);
  const { totalDueToday } = useAllDeckStats();

  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const { setNodeRef: setRootDropRef, isOver: isRootOver } = useDroppable({
    id: 'folder-drop-root',
    data: { type: 'folder', folderId: null },
  });

  const handleCreateFolder = async () => {
    const trimmed = newFolderName.trim();
    if (!trimmed) {
      setCreatingFolder(false);
      return;
    }
    const ok = await createFolder(trimmed, null);
    if (ok) {
      setNewFolderName('');
      setCreatingFolder(false);
    }
  };

  const isToday = route.name === 'home' && route.view === 'today' && !route.folderId;
  const isAllDecks = route.name === 'home' && route.view === 'all' && !route.folderId;
  const isDownload = route.name === 'download';

  return (
    <aside className="flex h-full w-[244px] shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] select-none">
      {/* Top brand + Search pill */}
      <div className="flex flex-col gap-2 px-2.5 pt-2.5 pb-2">
        <div className="flex h-[30px] items-center justify-between px-1">
          <button
            type="button"
            onClick={() => goHome({ view: 'all', folderId: null })}
            className="flex items-center gap-2 text-[14px] font-semibold tracking-[-0.01em] text-[var(--text-primary)] cursor-pointer"
          >
            <img src="/logo.svg" alt="" className="h-[18px] w-[18px] rounded-[4px]" />
            <span>Turtle Deck</span>
          </button>

          <button
            type="button"
            onClick={() => void toggleTheme()}
            title={resolvedTheme === 'dark' ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
            className="flex h-[24px] w-[24px] items-center justify-center rounded-[5px] text-[var(--text-tertiary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="h-[14px] w-[14px]" strokeWidth={1.6} />
            ) : (
              <Moon className="h-[14px] w-[14px]" strokeWidth={1.6} />
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setCommandOpen(true)}
          className="flex h-[32px] w-full items-center justify-between rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-[13px] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Search className="h-[13.5px] w-[13.5px] text-[var(--text-tertiary)]" strokeWidth={1.6} />
            <span>Tìm nhanh…</span>
          </span>
          <Kbd>Ctrl K</Kbd>
        </button>
      </div>

      {/* Main navigation */}
      <nav className="px-2 space-y-0.5">
        <button
          type="button"
          onClick={() => goHome({ view: 'today', folderId: null })}
          className={cn(
            'flex h-[32px] w-full items-center gap-2 rounded-[6px] px-2 text-[13.5px] cursor-pointer',
            isToday
              ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] font-medium'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]/70 hover:text-[var(--text-primary)]'
          )}
        >
          <CalendarClock
            className={cn('h-[15px] w-[15px]', isToday ? 'text-[var(--accent)]' : 'text-[var(--text-tertiary)]')}
            strokeWidth={1.6}
          />
          <span className="flex-1 text-left">Hôm nay</span>
          {totalDueToday > 0 && (
            <span className="tabular-nums rounded-[4px] bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent)]">
              {totalDueToday}
            </span>
          )}
        </button>

        <button
          ref={setRootDropRef}
          type="button"
          onClick={() => goHome({ view: 'all', folderId: null })}
          className={cn(
            'flex h-[32px] w-full items-center gap-2 rounded-[6px] px-2 text-[13.5px] cursor-pointer',
            isRootOver
              ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] ring-1 ring-[var(--accent)]'
              : isAllDecks
                ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] font-medium'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]/70 hover:text-[var(--text-primary)]'
          )}
        >
          <Layers
            className={cn(
              'h-[15px] w-[15px]',
              isAllDecks || isRootOver ? 'text-[var(--accent)]' : 'text-[var(--text-tertiary)]'
            )}
            strokeWidth={1.6}
          />
          <span className="flex-1 text-left">Tất cả bộ thẻ</span>
          <span className="tabular-nums text-[11px] text-[var(--text-tertiary)]">{totalDecks}</span>
        </button>

        <button
          type="button"
          onClick={() => navigate({ name: 'download' })}
          className={cn(
            'flex h-[32px] w-full items-center gap-2 rounded-[6px] px-2 text-[13.5px] cursor-pointer',
            isDownload
              ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] font-medium'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]/70 hover:text-[var(--text-primary)]'
          )}
        >
          <CloudDownload
            className={cn(
              'h-[15px] w-[15px]',
              isDownload ? 'text-[var(--accent)]' : 'text-[var(--text-tertiary)]'
            )}
            strokeWidth={1.6}
          />
          <span className="flex-1 text-left">Kho câu hỏi</span>
          {catalogUpdateCount > 0 && (
            <span
              title={`${catalogUpdateCount} bộ thẻ có bản cập nhật mới`}
              className="tabular-nums rounded-[4px] bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent)]"
            >
              {catalogUpdateCount}
            </span>
          )}
        </button>
      </nav>

      {/* Folders section */}
      <div className="mt-4 flex min-h-0 flex-1 flex-col">
        <div className="group flex items-center justify-between px-3.5 pb-1.5">
          <span className="text-[11px] font-medium tracking-[0.02em] text-[var(--text-tertiary)] uppercase">
            Thư mục
          </span>
          <button
            type="button"
            onClick={() => setCreatingFolder(true)}
            title="Tạo thư mục mới"
            className="flex h-[20px] w-[20px] items-center justify-center rounded-[4px] text-[var(--text-tertiary)] opacity-70 hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] hover:opacity-100 cursor-pointer"
          >
            <Plus className="h-[13px] w-[13px]" strokeWidth={1.8} />
          </button>
        </div>

        {creatingFolder && (
          <div className="px-2.5 pb-1.5">
            <input
              autoFocus
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleCreateFolder();
                if (e.key === 'Escape') {
                  setCreatingFolder(false);
                  setNewFolderName('');
                }
              }}
              onBlur={() => void handleCreateFolder()}
              placeholder="Tên thư mục…"
              className="h-[28px] w-full rounded-[6px] border border-[var(--accent)] bg-[var(--bg-surface)] px-2 text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none select-text"
            />
          </div>
        )}

        <ScrollArea className="flex-1 px-2">
          {folderTree.length === 0 ? (
            <div className="px-2.5 py-2 text-[12px] text-[var(--text-tertiary)]">
              Chưa có thư mục nào
            </div>
          ) : (
            <div className="space-y-0.5 pb-3">
              {folderTree.map((node) => (
                <FolderTreeItem key={node.id} node={node} />
              ))}
            </div>
          )}
        </ScrollArea>
      </div>

      {/* Footer nav */}
      <div className="border-t border-[var(--border-subtle)] p-2 space-y-0.5">
        <button
          type="button"
          onClick={() => navigate({ name: 'stats' })}
          className={cn(
            'flex h-[32px] w-full items-center gap-2 rounded-[6px] px-2 text-[13.5px] cursor-pointer',
            route.name === 'stats'
              ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] font-medium'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]/70 hover:text-[var(--text-primary)]'
          )}
        >
          <BarChart3
            className={cn(
              'h-[15px] w-[15px]',
              route.name === 'stats' ? 'text-[var(--accent)]' : 'text-[var(--text-tertiary)]'
            )}
            strokeWidth={1.6}
          />
          <span>Thống kê</span>
        </button>

        <button
          type="button"
          onClick={() => navigate({ name: 'settings' })}
          className={cn(
            'flex h-[32px] w-full items-center gap-2 rounded-[6px] px-2 text-[13.5px] cursor-pointer',
            route.name === 'settings'
              ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] font-medium'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]/70 hover:text-[var(--text-primary)]'
          )}
        >
          <Settings
            className={cn(
              'h-[15px] w-[15px]',
              route.name === 'settings' ? 'text-[var(--accent)]' : 'text-[var(--text-tertiary)]'
            )}
            strokeWidth={1.6}
          />
          <span>Cài đặt</span>
        </button>
      </div>
    </aside>
  );
}
