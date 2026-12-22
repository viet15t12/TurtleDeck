import type { ReactNode } from 'react';
import {
  Copy,
  Download,
  ExternalLink,
  Folder as FolderIcon,
  FolderInput,
  GraduationCap,
  MoreHorizontal,
  Pencil,
  Play,
  Trash2,
} from 'lucide-react';
import type { Entry } from '@core/types';
import { kindOf } from '@core/deckkinds';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useRouterStore } from '@/stores/useRouterStore';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { useFolderStore } from '@/stores/useFolderStore';
import { confirmAction } from '@/stores/useConfirmStore';
import { fileName } from '@/lib/path';

function useDeckActions(entry: Entry) {
  const navigate = useRouterStore((s) => s.navigate);
  const duplicateEntry = useLibraryStore((s) => s.duplicateEntry);
  const exportCopy = useLibraryStore((s) => s.exportCopy);
  const showInFolder = useLibraryStore((s) => s.showInFolder);
  const removeEntry = useLibraryStore((s) => s.removeEntry);
  const flatFolders = useFolderStore((s) => s.flatFolders);
  const moveDeckToFolder = useFolderStore((s) => s.moveDeckToFolder);

  const isOk = entry.status === 'ok' && Boolean(entry.deck);
  const deckId = entry.deck?.meta?.id;
  const kind = isOk ? kindOf(entry.deck!) : 'quiz';
  const title = entry.deck?.meta?.title || fileName(entry.path);

  const handleRemove = async () => {
    const ok = await confirmAction({
      title: 'Gỡ bộ thẻ?',
      description: `Bạn có chắc muốn gỡ "${title}"?\nToàn bộ tiến trình học của bộ thẻ này cũng sẽ bị xoá.`,
      confirmLabel: 'Gỡ bộ thẻ',
      destructive: true,
    });
    if (ok) void removeEntry(entry.uid);
  };

  return {
    isOk,
    deckId,
    kind,
    flatFolders,
    studyNow: () => navigate({ name: 'session', uid: entry.uid, config: { mode: 'srs', persist: true } }),
    examNow: () => navigate({ name: 'exam', uid: entry.uid }),
    editNow: () => navigate({ name: 'editor', uid: entry.uid }),
    moveToFolder: (folderId: string | null) => deckId && void moveDeckToFolder(deckId, folderId),
    duplicate: () => void duplicateEntry(entry.uid),
    exportCopy: () => void exportCopy(entry.uid),
    showInFolder: () => void showInFolder(entry.uid),
    remove: handleRemove,
  };
}

export function DeckContextMenu({ entry, children }: { entry: Entry; children: ReactNode }) {
  const act = useDeckActions(entry);

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent>
        {act.isOk && (
          <>
            <ContextMenuItem onSelect={act.studyNow}>
              <Play strokeWidth={1.6} />
              <span>Học ngay</span>
            </ContextMenuItem>
            {act.kind === 'quiz' && (
              <ContextMenuItem onSelect={act.examNow}>
                <GraduationCap strokeWidth={1.6} />
                <span>Thi thử</span>
              </ContextMenuItem>
            )}
            <ContextMenuItem onSelect={act.editNow}>
              <Pencil strokeWidth={1.6} />
              <span>Chỉnh sửa</span>
            </ContextMenuItem>
            <ContextMenuSeparator />
          </>
        )}

        {act.deckId && (
          <ContextMenuSub>
            <ContextMenuSubTrigger>
              <FolderInput strokeWidth={1.6} />
              <span>Đưa vào thư mục</span>
            </ContextMenuSubTrigger>
            <ContextMenuSubContent>
              <ContextMenuItem onSelect={() => act.moveToFolder(null)}>
                <FolderIcon strokeWidth={1.6} />
                <span>Thư mục gốc</span>
              </ContextMenuItem>
              {act.flatFolders.length > 0 && <ContextMenuSeparator />}
              {act.flatFolders.map((f) => (
                <ContextMenuItem key={f.id} onSelect={() => act.moveToFolder(f.id)}>
                  <FolderIcon strokeWidth={1.6} />
                  <span className="truncate">{f.path || f.name}</span>
                </ContextMenuItem>
              ))}
            </ContextMenuSubContent>
          </ContextMenuSub>
        )}

        {act.isOk && (
          <ContextMenuItem onSelect={act.duplicate}>
            <Copy strokeWidth={1.6} />
            <span>Nhân đôi</span>
          </ContextMenuItem>
        )}

        {entry.path && (
          <>
            <ContextMenuItem onSelect={act.exportCopy}>
              <Download strokeWidth={1.6} />
              <span>Xuất bản sao…</span>
            </ContextMenuItem>
            <ContextMenuItem onSelect={act.showInFolder}>
              <ExternalLink strokeWidth={1.6} />
              <span>Mở thư mục chứa file</span>
            </ContextMenuItem>
          </>
        )}

        <ContextMenuSeparator />
        <ContextMenuItem destructive onSelect={act.remove}>
          <Trash2 strokeWidth={1.6} />
          <span>Gỡ bộ thẻ</span>
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

export function DeckActionButton({ entry }: { entry: Entry }) {
  const act = useDeckActions(entry);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          title="Tuỳ chọn"
          className="flex h-[26px] w-[26px] items-center justify-center rounded-[5px] text-[var(--text-tertiary)] opacity-0 group-hover:opacity-100 data-[state=open]:opacity-100 hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <MoreHorizontal className="h-[15px] w-[15px]" strokeWidth={1.6} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        {act.isOk && (
          <>
            <DropdownMenuItem onSelect={act.studyNow}>
              <Play strokeWidth={1.6} />
              <span>Học ngay</span>
            </DropdownMenuItem>
            {act.kind === 'quiz' && (
              <DropdownMenuItem onSelect={act.examNow}>
                <GraduationCap strokeWidth={1.6} />
                <span>Thi thử</span>
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={act.editNow}>
              <Pencil strokeWidth={1.6} />
              <span>Chỉnh sửa</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={act.duplicate}>
              <Copy strokeWidth={1.6} />
              <span>Nhân đôi</span>
            </DropdownMenuItem>
          </>
        )}
        {entry.path && (
          <>
            <DropdownMenuItem onSelect={act.exportCopy}>
              <Download strokeWidth={1.6} />
              <span>Xuất bản sao…</span>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={act.showInFolder}>
              <ExternalLink strokeWidth={1.6} />
              <span>Mở thư mục chứa file</span>
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={act.remove}
          className="text-[var(--danger)] focus:bg-[var(--danger)]/15 [&_svg]:text-[var(--danger)]"
        >
          <Trash2 strokeWidth={1.6} />
          <span>Gỡ bộ thẻ</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

