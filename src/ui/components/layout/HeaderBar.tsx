import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileUp,
  FolderOpen,
  LayoutGrid,
  List,
  PanelLeft,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { useRouterStore, type HomeKindFilter } from '@/stores/useRouterStore';
import { useFolderStore } from '@/stores/useFolderStore';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { fileName } from '@/lib/path';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

const KIND_FILTERS: Array<{ id: HomeKindFilter; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'quiz', label: 'Quiz' },
  { id: 'qa', label: 'Q&A' },
  { id: 'vocab', label: 'Vocab' },
];

export function HeaderBar() {
  const route = useRouterStore((s) => s.route);
  const goHome = useRouterStore((s) => s.goHome);
  const goBack = useRouterStore((s) => s.goBack);
  const goForward = useRouterStore((s) => s.goForward);
  const canGoBack = useRouterStore((s) => s.canGoBack());
  const canGoForward = useRouterStore((s) => s.canGoForward());
  const toggleSidebar = useRouterStore((s) => s.toggleSidebar);
  const homeViewMode = useRouterStore((s) => s.homeViewMode);
  const setHomeViewMode = useRouterStore((s) => s.setHomeViewMode);
  const homeKindFilter = useRouterStore((s) => s.homeKindFilter);
  const setHomeKindFilter = useRouterStore((s) => s.setHomeKindFilter);
  const setNewDeckModalOpen = useRouterStore((s) => s.setNewDeckModalOpen);

  const getFolderById = useFolderStore((s) => s.getFolderById);
  const entries = useLibraryStore((s) => s.entries);
  const openDecks = useLibraryStore((s) => s.openDecks);
  const importDeck = useLibraryStore((s) => s.importDeck);
  const importSdeck = useLibraryStore((s) => s.importSdeck);
  const scanLibrary = useLibraryStore((s) => s.scanLibrary);
  const isLoading = useLibraryStore((s) => s.isLoading);

  let title = 'Tất cả bộ thẻ';
  let subtitle: string | null = null;

  if (route.name === 'home') {
    if (route.folderId) {
      const folder = getFolderById(route.folderId);
      title = folder?.name ?? 'Thư mục';
      subtitle = 'Thư viện';
    } else if (route.view === 'today') {
      title = 'Hôm nay';
    } else {
      title = 'Tất cả bộ thẻ';
    }
  } else if (route.name === 'download') {
    title = 'Kho câu hỏi';
  } else if (route.name === 'deck') {
    const entry = entries.find((e) => e.uid === route.uid);
    title = entry?.deck?.meta?.title || fileName(entry?.path);
    subtitle = 'Bộ thẻ';
  } else if (route.name === 'stats') {
    title = 'Thống kê';
  } else if (route.name === 'settings') {
    title = 'Cài đặt';
  } else if (route.name === 'editor') {
    const entry = entries.find((e) => e.uid === route.uid);
    title = entry?.deck?.meta?.title || fileName(entry?.path);
    subtitle = 'Soạn thảo';
  } else if (route.name === 'learn' || route.name === 'match' || route.name === 'exam') {
    const entry = entries.find((e) => e.uid === route.uid);
    title = entry?.deck?.meta?.title || fileName(entry?.path);
    subtitle = route.name === 'learn' ? 'Học sâu' : route.name === 'match' ? 'Ghép thẻ' : 'Thi thử';
  }

  const currentFolderId = route.name === 'home' ? route.folderId : null;

  return (
    <header className="flex h-[44px] shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 select-none">
      {/* Left: Sidebar toggle + Back/Forward + Breadcrumb */}
      <div className="flex min-w-0 items-center gap-1.5">
        <Button
          variant="ghost"
          size="icon"
          onClick={toggleSidebar}
          title="Ẩn / Hiện thanh bên (Ctrl+B)"
        >
          <PanelLeft className="h-[15px] w-[15px]" strokeWidth={1.6} />
        </Button>

        <div className="flex items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon"
            onClick={goBack}
            disabled={!canGoBack}
            title="Quay lại (Alt+←)"
          >
            <ChevronLeft className="h-[15px] w-[15px]" strokeWidth={1.6} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={goForward}
            disabled={!canGoForward}
            title="Tiến tới (Alt+→)"
          >
            <ChevronRight className="h-[15px] w-[15px]" strokeWidth={1.6} />
          </Button>
        </div>

        <div className="mx-1 h-4 w-px bg-[var(--border-subtle)]" />

        <div className="flex min-w-0 items-center gap-1.5 text-[13.5px]">
          {subtitle && (
            <>
              <button
                type="button"
                onClick={() => goHome({ view: 'all', folderId: null })}
                className="truncate text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {subtitle}
              </button>
              <span className="text-[var(--text-tertiary)]">/</span>
            </>
          )}
          <h1 className="truncate font-medium text-[var(--text-primary)]">{title}</h1>
        </div>
      </div>

      {/* Right: Home controls or compact actions */}
      <div className="flex shrink-0 items-center gap-1.5">
        {route.name === 'home' && (
          <>
            {/* Kind filter */}
            <div className="hidden items-center rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 md:flex">
              {KIND_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setHomeKindFilter(f.id)}
                  className={cn(
                    'h-[22px] rounded-[4px] px-2 text-[11.5px] cursor-pointer',
                    homeKindFilter === f.id
                      ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] font-medium'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {/* List / Grid switch */}
            <div className="flex items-center rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
              <button
                type="button"
                onClick={() => setHomeViewMode('list')}
                title="Dạng danh sách"
                className={cn(
                  'flex h-[22px] w-[24px] items-center justify-center rounded-[4px] cursor-pointer',
                  homeViewMode === 'list'
                    ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
                )}
              >
                <List className="h-[13.5px] w-[13.5px]" strokeWidth={1.6} />
              </button>
              <button
                type="button"
                onClick={() => setHomeViewMode('grid')}
                title="Dạng lưới"
                className={cn(
                  'flex h-[22px] w-[24px] items-center justify-center rounded-[4px] cursor-pointer',
                  homeViewMode === 'grid'
                    ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
                )}
              >
                <LayoutGrid className="h-[13.5px] w-[13.5px]" strokeWidth={1.6} />
              </button>
            </div>

            {/* Import dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="secondary" size="sm">
                  <FileUp className="h-[13px] w-[13px]" strokeWidth={1.6} />
                  <span>Nhập</span>
                  <ChevronDown className="h-[12px] w-[12px] text-[var(--text-tertiary)]" strokeWidth={1.6} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => void openDecks()}>
                  <FolderOpen strokeWidth={1.6} />
                  <span>Mở file .sdeck…</span>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void importSdeck(currentFolderId)}>
                  <FileUp strokeWidth={1.6} />
                  <span>Nhập .sdeck vào thư mục hiện tại…</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void importDeck()}>
                  <FileUp strokeWidth={1.6} />
                  <span>Nhập từ JSON / Markdown…</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              variant="primary"
              size="sm"
              onClick={() => setNewDeckModalOpen(true)}
            >
              <Plus className="h-[13.5px] w-[13.5px]" strokeWidth={1.8} />
              <span>Tạo bộ thẻ</span>
            </Button>
          </>
        )}

        {route.name !== 'home' && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void scanLibrary()}
            disabled={isLoading}
            title="Đồng bộ thư viện"
          >
            <RefreshCw className={`h-[13.5px] w-[13.5px] ${isLoading ? 'animate-spin' : ''}`} strokeWidth={1.6} />
          </Button>
        )}
      </div>
    </header>
  );
}
