import { useState } from 'react';
import { BookOpen, CheckSquare, Languages, X } from 'lucide-react';
import type { DeckKind } from '@core/types';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useRouterStore } from '@/stores/useRouterStore';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { cn } from '@/lib/utils';

const KIND_OPTIONS: Array<{
  id: DeckKind;
  label: string;
  desc: string;
  icon: typeof CheckSquare;
}> = [
  {
    id: 'quiz',
    label: 'Đề luyện thi (Quiz)',
    desc: 'Trắc nghiệm, điền từ, gõ lệnh, sắp xếp từ',
    icon: CheckSquare,
  },
  {
    id: 'qa',
    label: 'Thẻ ghi nhớ (Q&A)',
    desc: 'Flashcard lật hai mặt, công thức, khái niệm',
    icon: BookOpen,
  },
  {
    id: 'vocab',
    label: 'Từ vựng (Vocab)',
    desc: 'Phiên âm, nghĩa, ví dụ, nghe-gõ, Cloze',
    icon: Languages,
  },
];

export function NewDeckDialog() {
  const open = useRouterStore((s) => s.newDeckModalOpen);
  const setOpen = useRouterStore((s) => s.setNewDeckModalOpen);
  const route = useRouterStore((s) => s.route);
  const createNewDeck = useLibraryStore((s) => s.createNewDeck);

  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<DeckKind>('quiz');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const currentFolderId = route.name === 'home' ? route.folderId : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    try {
      const created = await createNewDeck({
        title: title.trim(),
        kind,
        description: description.trim() || undefined,
        lang: 'vi',
        folderId: currentFolderId,
      });
      if (created) {
        setTitle('');
        setDescription('');
        setKind('quiz');
        setOpen(false);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent aria-describedby={undefined} className="max-w-[460px] p-0 overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
          <DialogTitle className="text-[14px] font-semibold text-[var(--text-primary)]">
            Tạo bộ thẻ mới
          </DialogTitle>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="flex h-6 w-6 items-center justify-center rounded-[5px] text-[var(--text-tertiary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.6} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
              Tên bộ thẻ
            </label>
            <input
              autoFocus
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: LPIC-1 101 — System Architecture"
              className="h-[34px] w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none select-text"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
              Loại bộ thẻ
            </label>
            <div className="space-y-1.5">
              {KIND_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const selected = kind === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setKind(opt.id)}
                    className={cn(
                      'flex w-full items-start gap-2.5 rounded-[7px] border p-2.5 text-left cursor-pointer',
                      selected
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                    )}
                  >
                    <Icon
                      className={cn(
                        'mt-0.5 h-[15px] w-[15px] shrink-0',
                        selected ? 'text-[var(--accent)]' : 'text-[var(--text-tertiary)]'
                      )}
                      strokeWidth={1.6}
                    />
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-[var(--text-primary)]">
                        {opt.label}
                      </div>
                      <div className="text-[11.5px] text-[var(--text-secondary)]">{opt.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[12px] font-medium text-[var(--text-secondary)]">
              Mô tả (tuỳ chọn)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ghi chú ngắn về mục tiêu hoặc nguồn tài liệu…"
              className="w-full resize-none rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none select-text"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Huỷ
            </Button>
            <Button type="submit" variant="primary" disabled={!title.trim() || submitting}>
              {submitting ? 'Đang tạo…' : 'Tạo bộ thẻ'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

