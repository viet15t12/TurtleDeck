import { useRef } from 'react';
import { AlertCircle, AlertTriangle } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useConfirmStore, type ConfirmOptions } from '@/stores/useConfirmStore';

export interface ConfirmDialogProps extends ConfirmOptions {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Xác nhận',
  cancelLabel = 'Huỷ',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onCancel();
      }}
    >
      <DialogContent
        className="max-w-[440px] p-5"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          cancelRef.current?.focus();
        }}
      >
        <div className="flex items-start gap-3">
          <div
            className={
              destructive
                ? 'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--danger)]/15 text-[var(--danger)]'
                : 'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]'
            }
          >
            {destructive ? (
              <AlertTriangle className="h-4 w-4" strokeWidth={1.8} />
            ) : (
              <AlertCircle className="h-4 w-4" strokeWidth={1.8} />
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <DialogTitle className="text-[15px] font-semibold text-[var(--text-primary)]">
              {title}
            </DialogTitle>
            <DialogDescription className="whitespace-pre-line break-words text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
              {description}
            </DialogDescription>
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <Button ref={cancelRef} variant="secondary" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button
            variant={destructive ? 'danger' : 'primary'}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function ConfirmDialogHost() {
  const pending = useConfirmStore((s) => s.pending);
  const respond = useConfirmStore((s) => s.respond);

  if (!pending) return null;

  return (
    <ConfirmDialog
      open
      title={pending.title}
      description={pending.description}
      confirmLabel={pending.confirmLabel}
      cancelLabel={pending.cancelLabel}
      destructive={pending.destructive}
      onCancel={() => respond(false)}
      onConfirm={() => respond(true)}
    />
  );
}
