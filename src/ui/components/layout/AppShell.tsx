import { useEffect, useState, type ReactNode } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { Toaster } from 'sonner';
import { Layers } from 'lucide-react';
import { Sidebar } from '@/components/layout/Sidebar';
import { HeaderBar } from '@/components/layout/HeaderBar';
import { CommandPalette } from '@/components/layout/CommandPalette';
import { NewDeckDialog } from '@/features/home/NewDeckDialog';
import { ConfirmDialogHost } from '@/components/common/ConfirmDialog';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useRouterStore } from '@/stores/useRouterStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useFolderStore } from '@/stores/useFolderStore';

export function AppShell({ children }: { children: ReactNode }) {
  const route = useRouterStore((s) => s.route);
  const sidebarCollapsed = useRouterStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useRouterStore((s) => s.toggleSidebar);
  const toggleCommand = useRouterStore((s) => s.toggleCommand);
  const goBack = useRouterStore((s) => s.goBack);
  const goForward = useRouterStore((s) => s.goForward);
  const resolvedTheme = useSettingsStore((s) => s.resolvedTheme);

  const [draggingTitle, setDraggingTitle] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as { title?: string } | undefined;
    setDraggingTitle(data?.title || 'Bộ thẻ');
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setDraggingTitle(null);
    const { active, over } = event;
    if (!over) return;
    const activeData = active.data.current as { type?: string; deckId?: string } | undefined;
    const overData = over.data.current as { type?: string; folderId?: string | null } | undefined;

    if (activeData?.type === 'deck' && activeData.deckId && overData?.type === 'folder') {
      void useFolderStore.getState().moveDeckToFolder(activeData.deckId, overData.folderId ?? null);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'k') {
        e.preventDefault();
        toggleCommand();
        return;
      }

      if (mod && key === 'b') {
        const target = e.target as HTMLElement | null;
        const isEditable =
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable);
        if (!isEditable) {
          e.preventDefault();
          toggleSidebar();
        }
        return;
      }

      if (mod && e.shiftKey && (e.code === 'BracketRight' || e.code === 'BracketLeft')) {
        e.preventDefault();
        void useSettingsStore.getState().cycleTheme(e.code === 'BracketRight' ? 1 : -1);
        return;
      }

      if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        goBack();
        return;
      }

      if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        goForward();
      }
    };

    window.addEventListener('keydown', onKeyDown);

    // Block default browser context menu (Reload, Inspect, etc.) outside editable inputs or selected text
    const onContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          Boolean(target.closest('.cm-editor')));
      const hasSelection = Boolean(window.getSelection()?.toString().trim());
      if (!isEditable && !hasSelection) {
        e.preventDefault();
      }
    };
    window.addEventListener('contextmenu', onContextMenu);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('contextmenu', onContextMenu);
    };
  }, [toggleCommand, toggleSidebar, goBack, goForward]);

  const hideChrome = route.name === 'session' || route.name === 'editor';

  return (
    <TooltipProvider delayDuration={300}>
      <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        <div className="flex h-full w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
          {!hideChrome && !sidebarCollapsed && <Sidebar />}

          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {!hideChrome && <HeaderBar />}
            <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
          </div>
        </div>

        <DragOverlay dropAnimation={null}>
          {draggingTitle && (
            <div className="flex items-center gap-2 rounded-[6px] border border-[var(--accent)] bg-[var(--bg-popover)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] shadow-2xl">
              <Layers className="h-[14px] w-[14px] text-[var(--accent)]" strokeWidth={1.6} />
              <span className="max-w-[220px] truncate">{draggingTitle}</span>
            </div>
          )}
        </DragOverlay>
      </DndContext>

      <CommandPalette />
      <NewDeckDialog />
      <ConfirmDialogHost />
      <Toaster
        position="bottom-right"
        theme={resolvedTheme}
        toastOptions={{
          style: {
            background: 'var(--bg-popover)',
            border: '1px solid var(--border-strong)',
            color: 'var(--text-primary)',
            fontSize: '12.5px',
            borderRadius: '8px',
          },
        }}
      />
    </TooltipProvider>
  );
}
