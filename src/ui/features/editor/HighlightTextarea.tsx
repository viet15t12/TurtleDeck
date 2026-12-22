import { useRef } from 'react';
import { applyHighlightTransform, type HighlightColor } from './highlightHelper';
import { cn } from '@/lib/utils';

interface HighlightTextareaProps {
  label: string;
  value: string;
  onChange: (next: string) => void;
  rows?: number;
  placeholder?: string;
  className?: string;
}

const COLOR_BUTTONS: Array<{
  color: HighlightColor;
  label: string;
  title: string;
  dotClass: string;
  btnClass: string;
}> = [
  {
    color: 'green',
    label: 'Xanh',
    title: 'Tô nổi xanh lá (==từ khóa==)',
    dotClass: 'bg-[var(--success)]',
    btnClass:
      'bg-[var(--hl-green-bg)] text-[var(--hl-green-fg)] border-[var(--hl-green-border)] hover:brightness-95',
  },
  {
    color: 'yellow',
    label: 'Vàng',
    title: 'Tô nổi vàng (==y:từ khóa==)',
    dotClass: 'bg-[var(--warning)]',
    btnClass:
      'bg-[var(--hl-yellow-bg)] text-[var(--hl-yellow-fg)] border-[var(--hl-yellow-border)] hover:brightness-95',
  },
  {
    color: 'red',
    label: 'Đỏ',
    title: 'Tô nổi đỏ (==r:từ khóa==)',
    dotClass: 'bg-[var(--danger)]',
    btnClass:
      'bg-[var(--hl-red-bg)] text-[var(--hl-red-fg)] border-[var(--hl-red-border)] hover:brightness-95',
  },
];

export function HighlightTextarea({
  label,
  value,
  onChange,
  rows = 3,
  placeholder,
  className,
}: HighlightTextareaProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const handleHighlight = (color: HighlightColor) => {
    const el = textareaRef.current;
    if (!el) return;

    const current = el.value;
    const selStart = el.selectionStart ?? current.length;
    const selEnd = el.selectionEnd ?? current.length;
    const tr = applyHighlightTransform(current, selStart, selEnd, color);

    const expected =
      current.slice(0, tr.replaceStart) + tr.replacement + current.slice(tr.replaceEnd);
    if (expected === current) return;

    el.focus();
    el.setSelectionRange(tr.replaceStart, tr.replaceEnd);

    // Ưu tiên execCommand('insertText') để giữ lịch sử hoàn tác (Ctrl+Z) của ô nhập
    let applied = false;
    try {
      applied = document.execCommand('insertText', false, tr.replacement);
    } catch {
      applied = false;
    }

    if (!applied || el.value !== expected) {
      onChange(expected);
    }

    requestAnimationFrame(() => {
      if (textareaRef.current && document.activeElement === textareaRef.current) {
        textareaRef.current.setSelectionRange(tr.nextSelStart, tr.nextSelEnd);
      }
    });
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-[11.5px] font-medium text-[var(--text-secondary)]">
          {label}
        </label>
        <div className="flex items-center gap-1" role="toolbar" aria-label="Tô nổi từ khóa">
          <span className="mr-1 hidden text-[10.5px] text-[var(--text-tertiary)] sm:inline">
            Tô nổi:
          </span>
          {COLOR_BUTTONS.map((b) => (
            <button
              key={b.color}
              type="button"
              onMouseDown={(e) => {
                // Giữ nguyên vùng bôi đen trong textarea khi bấm chuột
                e.preventDefault();
              }}
              onClick={() => handleHighlight(b.color)}
              title={b.title}
              className={cn(
                'inline-flex h-[22px] items-center gap-1 rounded-[5px] border px-1.5 text-[11px] font-medium transition-all cursor-pointer',
                b.btnClass
              )}
            >
              <span className={cn('h-[7px] w-[7px] rounded-full', b.dotClass)} />
              <span>{b.label}</span>
            </button>
          ))}
        </div>
      </div>

      <textarea
        ref={textareaRef}
        rows={rows}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          'w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-[13px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text',
          className
        )}
      />
    </div>
  );
}
