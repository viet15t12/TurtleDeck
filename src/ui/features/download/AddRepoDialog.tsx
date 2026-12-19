import { useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

interface AddRepoDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (url: string, name?: string) => Promise<{ ok: boolean; error?: string }>;
}

export function AddRepoDialog({ open, onOpenChange, onSubmit }: AddRepoDialogProps) {
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      setError(null);
      setUrl('');
      setName('');
    }
    onOpenChange(nextOpen);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) {
      setError('Vui lòng nhập URL catalog.json hoặc owner/repo.');
      return;
    }
    setSubmitting(true);
    setError(null);
    const res = await onSubmit(url.trim(), name.trim() || undefined);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Không thể kết nối tới kho câu hỏi.');
      return;
    }
    handleClose(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="p-5">
        <DialogTitle className="text-[15px] font-semibold text-[var(--text-primary)]">
          Thêm kho câu hỏi GitHub
        </DialogTitle>
        <DialogDescription className="mt-1 text-[12.5px] text-[var(--text-secondary)]">
          Nhập dạng rút gọn <code className="font-mono text-[var(--text-primary)]">owner/repo</code>, link GitHub, hoặc URL HTTPS trực tiếp tới file{' '}
          <code className="font-mono text-[var(--text-primary)]">catalog.json</code>.
        </DialogDescription>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
          <div className="space-y-1">
            <label className="text-[12px] font-medium text-[var(--text-secondary)]">
              Địa chỉ kho câu hỏi *
            </label>
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="vd: quocviet15t12/question_bank_01 hoặc https://.../catalog.json"
              autoFocus
              className="h-[34px] w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none select-text"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[12px] font-medium text-[var(--text-secondary)]">
              Tên hiển thị (tùy chọn)
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Để trống để tự lấy tên từ catalog.json"
              className="h-[34px] w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none select-text"
            />
          </div>

          {error && (
            <div className="rounded-[6px] border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3 py-2 text-[12px] text-[var(--danger)]">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="ghost"
              disabled={submitting}
              onClick={() => handleClose(false)}
            >
              Hủy
            </Button>
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Đang kiểm tra…
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5" />
                  Thêm kho
                </>
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
