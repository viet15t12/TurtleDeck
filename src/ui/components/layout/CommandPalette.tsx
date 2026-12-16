import {
  BarChart3,
  CalendarClock,
  Folder as FolderIcon,
  FolderOpen,
  Layers,
  Moon,
  PanelLeft,
  Plus,
  RefreshCw,
  Settings,
  Sun,
} from 'lucide-react';
import { kindOf } from '@core/deckkinds';
import type { DeckKind } from '@core/types';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command';
import { DeckKindIcon } from '@/components/common/DeckKindBadge';
import { Kbd } from '@/components/common/Kbd';
import { useRouterStore } from '@/stores/useRouterStore';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { useFolderStore } from '@/stores/useFolderStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { fileName } from '@/lib/path';

export function CommandPalette() {
  const open = useRouterStore((s) => s.commandOpen);
  const setOpen = useRouterStore((s) => s.setCommandOpen);
  const navigate = useRouterStore((s) => s.navigate);
  const goHome = useRouterStore((s) => s.goHome);
  const toggleSidebar = useRouterStore((s) => s.toggleSidebar);
  const setNewDeckModalOpen = useRouterStore((s) => s.setNewDeckModalOpen);

  const entries = useLibraryStore((s) => s.entries);
  const openDecks = useLibraryStore((s) => s.openDecks);
  const scanLibrary = useLibraryStore((s) => s.scanLibrary);
  const flatFolders = useFolderStore((s) => s.flatFolders);
  const resolvedTheme = useSettingsStore((s) => s.resolvedTheme);
  const toggleTheme = useSettingsStore((s) => s.toggleTheme);

  const okEntries = entries.filter((e) => e.status === 'ok' && e.deck);

  const runAndClose = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="Tìm bộ thẻ, thư mục hoặc lệnh…" />
      <CommandList>
        <CommandEmpty>Không tìm thấy kết quả phù hợp.</CommandEmpty>

        {okEntries.length > 0 && (
          <CommandGroup heading="Bộ thẻ">
            {okEntries.map((entry) => {
              const title = entry.deck?.meta?.title || fileName(entry.path);
              const kind = kindOf(entry.deck!) as DeckKind;
              const itemCount = entry.deck?.items?.length ?? 0;
              return (
                <CommandItem
                  key={entry.uid}
                  value={`${title} ${fileName(entry.path)} ${entry.group ?? ''}`}
                  onSelect={() => runAndClose(() => navigate({ name: 'deck', uid: entry.uid }))}
                >
                  <DeckKindIcon kind={kind} />
                  <span className="min-w-0 flex-1 truncate">{title}</span>
                  <span className="tabular-nums text-[11px] text-[var(--text-tertiary)]">
                    {itemCount} thẻ
                  </span>
                </CommandItem>
              );
            })}
          </CommandGroup>
        )}

        {flatFolders.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Thư mục">
              {flatFolders.map((folder) => (
                <CommandItem
                  key={folder.id}
                  value={`folder ${folder.path} ${folder.name}`}
                  onSelect={() =>
                    runAndClose(() => goHome({ view: 'all', folderId: folder.id }))
                  }
                >
                  <FolderIcon strokeWidth={1.6} />
                  <span className="min-w-0 flex-1 truncate">{folder.path || folder.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        <CommandSeparator />
        <CommandGroup heading="Điều hướng">
          <CommandItem onSelect={() => runAndClose(() => goHome({ view: 'today', folderId: null }))}>
            <CalendarClock strokeWidth={1.6} />
            <span className="flex-1">Hôm nay</span>
          </CommandItem>
          <CommandItem onSelect={() => runAndClose(() => goHome({ view: 'all', folderId: null }))}>
            <Layers strokeWidth={1.6} />
            <span className="flex-1">Tất cả bộ thẻ</span>
          </CommandItem>
          <CommandItem onSelect={() => runAndClose(() => navigate({ name: 'stats' }))}>
            <BarChart3 strokeWidth={1.6} />
            <span className="flex-1">Thống kê</span>
          </CommandItem>
          <CommandItem onSelect={() => runAndClose(() => navigate({ name: 'settings' }))}>
            <Settings strokeWidth={1.6} />
            <span className="flex-1">Cài đặt</span>
          </CommandItem>
        </CommandGroup>

        <CommandSeparator />
        <CommandGroup heading="Hành động nhanh">
          <CommandItem onSelect={() => runAndClose(() => setNewDeckModalOpen(true))}>
            <Plus strokeWidth={1.6} />
            <span className="flex-1">Tạo bộ thẻ mới…</span>
          </CommandItem>
          <CommandItem onSelect={() => runAndClose(() => void openDecks())}>
            <FolderOpen strokeWidth={1.6} />
            <span className="flex-1">Mở bộ thẻ .sdeck…</span>
          </CommandItem>
          <CommandItem onSelect={() => runAndClose(() => void scanLibrary())}>
            <RefreshCw strokeWidth={1.6} />
            <span className="flex-1">Quét lại thư viện</span>
          </CommandItem>
          <CommandItem onSelect={() => runAndClose(() => void toggleTheme())}>
            {resolvedTheme === 'dark' ? <Sun strokeWidth={1.6} /> : <Moon strokeWidth={1.6} />}
            <span className="flex-1">
              Chuyển sang giao diện {resolvedTheme === 'dark' ? 'Sáng' : 'Tối'}
            </span>
          </CommandItem>
          <CommandItem onSelect={() => runAndClose(() => toggleSidebar())}>
            <PanelLeft strokeWidth={1.6} />
            <span className="flex-1">Ẩn / Hiện thanh bên</span>
            <Kbd>Ctrl B</Kbd>
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}

