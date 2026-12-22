import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Braces,
  LayoutList,
  Play,
  Redo2,
  Save,
  Undo2,
} from 'lucide-react';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { useRouterStore } from '@/stores/useRouterStore';
import { useEditorStore } from '@/stores/useEditorStore';
import { confirmAction } from '@/stores/useConfirmStore';
import { VisualEditor } from '@/features/editor/VisualEditor';
import { JsonEditorPane } from '@/features/editor/JsonEditorPane';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Kbd } from '@/components/common/Kbd';
import { cn } from '@/lib/utils';

export function DeckEditor({ uid }: { uid: number }) {
  const entry = useLibraryStore((s) => s.entries.find((e) => e.uid === uid));
  const navigate = useRouterStore((s) => s.navigate);

  const deck = useEditorStore((s) => s.deck);
  const mode = useEditorStore((s) => s.mode);
  const dirty = useEditorStore((s) => s.dirty);
  const saving = useEditorStore((s) => s.saving);
  const canUndo = useEditorStore((s) => s.past.length > 0);
  const canRedo = useEditorStore((s) => s.future.length > 0);
  const openEditor = useEditorStore((s) => s.openEditor);
  const setTitle = useEditorStore((s) => s.setTitle);
  const switchMode = useEditorStore((s) => s.switchMode);
  const revertJsonToValidDeck = useEditorStore((s) => s.revertJsonToValidDeck);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const save = useEditorStore((s) => s.save);

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [switchError, setSwitchError] = useState<string | null>(null);

  useEffect(() => {
    if (entry) {
      openEditor(entry);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  const handleModeSwitch = (nextMode: 'visual' | 'json') => {
    const res = switchMode(nextMode);
    if (!res.ok) {
      setSwitchError(res.error || 'JSON có lỗi cú pháp.');
    }
  };

  // Global editor shortcuts: Ctrl+S, Ctrl+Shift+J, Ctrl+Z/Y (when in visual mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === 's') {
        e.preventDefault();
        void save(false);
        return;
      }

      if (mod && e.shiftKey && key === 'j') {
        e.preventDefault();
        handleModeSwitch(mode === 'visual' ? 'json' : 'visual');
        return;
      }

      if (mode === 'visual' && mod && !e.shiftKey && key === 'z') {
        const target = e.target as HTMLElement | null;
        const isInput =
          target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');
        if (!isInput) {
          e.preventDefault();
          undo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, save, undo]);

  if (!entry || !deck) {
    return (
      <div className="p-6 text-[13px] text-[var(--text-secondary)]">
        Không tìm thấy bộ thẻ để soạn thảo.
      </div>
    );
  }

  const handleBack = async () => {
    if (dirty) {
      const ok = await confirmAction({
        title: 'Rời khỏi trình soạn thảo?',
        description:
          'Bạn có thay đổi chưa lưu. Nếu rời khỏi bây giờ, các thay đổi này sẽ bị mất.',
        confirmLabel: 'Rời khỏi',
        destructive: true,
      });
      if (!ok) return;
    }
    navigate({ name: 'deck', uid });
  };

  const commitTitle = () => {
    setEditingTitle(false);
    if (titleDraft.trim() && titleDraft.trim() !== deck.meta.title) {
      setTitle(titleDraft.trim());
    }
  };

  return (
    <div className="flex h-full w-full flex-col bg-[var(--bg-canvas)]">
      {/* Editor HeaderBar (44px) */}
      <header className="flex h-[44px] shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 select-none">
        {/* Left: Back + Inline Title + Dirty badge */}
        <div className="flex min-w-0 items-center gap-2">
          <Button variant="ghost" size="sm" onClick={handleBack}>
            <ArrowLeft className="h-[14px] w-[14px]" strokeWidth={1.6} />
            <span>Quay lại</span>
          </Button>

          <div className="h-4 w-px bg-[var(--border-subtle)]" />

          {editingTitle ? (
            <input
              autoFocus
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitTitle();
                if (e.key === 'Escape') setEditingTitle(false);
              }}
              className="h-[26px] w-[240px] rounded-[5px] border border-[var(--accent)] bg-[var(--bg-surface)] px-2 text-[13px] font-medium text-[var(--text-primary)] focus:outline-none select-text"
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                setTitleDraft(deck.meta.title || '');
                setEditingTitle(true);
              }}
              title="Bấm để đổi tên bộ thẻ"
              className="max-w-[260px] truncate rounded-[5px] px-1.5 py-0.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
            >
              {deck.meta.title || 'Chưa đặt tên'}
            </button>
          )}

          <span
            className={cn(
              'shrink-0 rounded-[4px] px-1.5 py-0.5 text-[11px]',
              dirty
                ? 'bg-[var(--warning)]/15 text-[var(--warning)]'
                : 'text-[var(--text-tertiary)]'
            )}
          >
            {dirty ? 'Chưa lưu' : 'Đã lưu'}
          </span>
        </div>

        {/* Center: Visual | JSON mode toggle */}
        <div className="flex items-center rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
          <button
            type="button"
            onClick={() => handleModeSwitch('visual')}
            className={cn(
              'flex h-[24px] items-center gap-1.5 rounded-[4px] px-2.5 text-[12px] cursor-pointer',
              mode === 'visual'
                ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] font-medium'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <LayoutList className="h-[13px] w-[13px]" strokeWidth={1.6} />
            <span>Thủ công</span>
          </button>
          <button
            type="button"
            onClick={() => handleModeSwitch('json')}
            title="Chế độ JSON (Ctrl+Shift+J)"
            className={cn(
              'flex h-[24px] items-center gap-1.5 rounded-[4px] px-2.5 text-[12px] cursor-pointer',
              mode === 'json'
                ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] font-medium'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <Braces className="h-[13px] w-[13px]" strokeWidth={1.6} />
            <span>JSON</span>
          </button>
        </div>

        {/* Right: Undo/Redo + Trial + Save */}
        <div className="flex shrink-0 items-center gap-1.5">
          {mode === 'visual' && (
            <div className="flex items-center gap-0.5">
              <Button variant="ghost" size="icon" onClick={undo} disabled={!canUndo} title="Hoàn tác">
                <Undo2 className="h-[14px] w-[14px]" strokeWidth={1.6} />
              </Button>
              <Button variant="ghost" size="icon" onClick={redo} disabled={!canRedo} title="Làm lại">
                <Redo2 className="h-[14px] w-[14px]" strokeWidth={1.6} />
              </Button>
            </div>
          )}

          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              navigate({
                name: 'session',
                uid,
                config: { mode: 'trial', persist: false },
              })
            }
            title="Học thử (không ghi nhận tiến trình SRS)"
          >
            <Play className="h-[13px] w-[13px]" strokeWidth={1.6} />
            <span className="hidden sm:inline">Học thử</span>
          </Button>

          <Button
            variant="primary"
            size="sm"
            disabled={saving}
            onClick={() => void save(false)}
            title="Lưu bộ thẻ (Ctrl+S)"
          >
            <Save className="h-[13.5px] w-[13.5px]" strokeWidth={1.7} />
            <span>{saving ? 'Đang lưu…' : 'Lưu'}</span>
            <Kbd className="hidden border-[color-mix(in_srgb,var(--accent-fg)_30%,transparent)] bg-[color-mix(in_srgb,var(--accent-fg)_15%,transparent)] text-[var(--accent-fg)] md:inline-flex">
              Ctrl S
            </Kbd>
          </Button>
        </div>
      </header>

      {/* Editor Body */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {mode === 'visual' ? <VisualEditor /> : <JsonEditorPane />}
      </div>

      {/* JSON syntax error modal when trying to switch back to Visual */}
      <Dialog open={Boolean(switchError)} onOpenChange={(o) => !o && setSwitchError(null)}>
        <DialogContent aria-describedby={undefined} className="max-w-[440px] p-5 space-y-4">
          <DialogTitle className="text-[14.5px] font-semibold text-[var(--text-primary)]">
            Không thể chuyển sang chế độ Thủ công
          </DialogTitle>
          <p className="text-[13px] text-[var(--text-secondary)] select-text">
            {switchError}
          </p>
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setSwitchError(null);
                revertJsonToValidDeck();
              }}
            >
              Khôi phục bản hợp lệ gần nhất
            </Button>
            <Button variant="primary" size="sm" onClick={() => setSwitchError(null)}>
              Tiếp tục sửa JSON
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

