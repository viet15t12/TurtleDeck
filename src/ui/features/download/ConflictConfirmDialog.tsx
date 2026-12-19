import { AlertTriangle } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import type { PendingCatalogConflict } from '@/stores/useCatalogStore';

interface ConflictConfirmDialogProps {
  conflict: PendingCatalogConflict | null;
  onResolve: (confirm: boolean) => void;
}

const REASON_COPY: Record<
  PendingCatalogConflict['reason'],
  { title: string; body: string; action: string }
> = {
  locally_modified: {
    title: 'Bộ thẻ đã bị chỉnh sửa cục bộ',
    body: 'Bạn đã tự chỉnh sửa bộ thẻ này trong Editor so với lần tải trước. Nếu tiếp tục cập nhật, TurtleDeck sẽ tự động sao lưu bản hiện tại vào thư mục sao lưu (backups) trước khi ghi đè bản mới.',
    action: 'Sao lưu & Cập nhật',
  },
  existing_local_file: {
    title: 'Đã có bộ thẻ trùng tên / ID trên máy',
    body: 'Thư viện của bạn đã có sẵn một bộ thẻ cục bộ cùng tên hoặc cùng ID nhưng chưa được tải từ Kho. Nếu tiếp tục, TurtleDeck sẽ sao lưu bản hiện có vào thư mục backups rồi thay bằng bản từ Kho (tiến độ SRS theo item.id vẫn được giữ nguyên).',
    action: 'Sao lưu & Tải đè',
  },
  other_repo_source: {
    title: 'Chuyển nguồn cập nhật bộ thẻ',
    body: 'Bộ thẻ này hiện đang gắn với một kho câu hỏi khác. Nếu tiếp tục, TurtleDeck sẽ sao lưu bản hiện tại vào thư mục backups và chuyển nguồn cập nhật sang kho mới.',
    action: 'Sao lưu & Chuyển nguồn',
  },
};

export function ConflictConfirmDialog({ conflict, onResolve }: ConflictConfirmDialogProps) {
  if (!conflict) return null;
  const copy = REASON_COPY[conflict.reason];

  return (
    <Dialog open={Boolean(conflict)} onOpenChange={(open) => !open && onResolve(false)}>
      <DialogContent className="p-5">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--danger)]/15 text-[var(--danger)]">
            <AlertTriangle className="h-4 w-4" strokeWidth={1.8} />
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <DialogTitle className="text-[15px] font-semibold text-[var(--text-primary)]">
              {copy.title}
            </DialogTitle>
            <DialogDescription className="break-words text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
              <span className="font-medium text-[var(--text-primary)]">{conflict.title}</span> — {copy.body}
            </DialogDescription>
            {conflict.localPath && (
              <p
                title={conflict.localPath}
                className="truncate rounded-[5px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-[11px] text-[var(--text-tertiary)] select-text"
              >
                {conflict.localPath}
              </p>
            )}
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onResolve(false)}>
            Hủy
          </Button>
          <Button variant="primary" onClick={() => onResolve(true)}>
            {copy.action}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
