import { Check, Copy, MousePointerClick, X } from 'lucide-react';
import { toast } from 'sonner';
import { toPlain } from '@core/richtext.js';
import { RichText } from '@/components/common/RichText';
import { Kbd } from '@/components/common/Kbd';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { cn } from '@/lib/utils';

export type ChoiceItem = string | { text?: string; image?: string };

export function getChoiceText(c: ChoiceItem): string {
  if (typeof c === 'string') return c;
  return c?.text || '';
}

/**
 * Use a 2x2 grid only when there are 2–4 choices and every choice is short
 * (e.g., years, numbers, single words). Any single long choice falls back to vertical list.
 */
export function shouldUseChoiceGrid(choices: ChoiceItem[], maxChars = 28): boolean {
  if (!Array.isArray(choices) || choices.length < 2 || choices.length > 4) {
    return false;
  }
  return choices.every((c) => {
    if (typeof c === 'object' && c?.image) return false;
    const raw = getChoiceText(c);
    if (raw.includes('\n') || raw.includes('```')) return false;
    const plain = toPlain(raw).trim();
    return plain.length > 0 && plain.length <= maxChars;
  });
}

interface ChoiceListProps {
  choices: ChoiceItem[];
  deckKey?: string;
  multiple?: boolean;
  selectedIndices: number[];
  correctIndices?: number[];
  submitted?: boolean;
  onSelect: (index: number) => void;
  onCopyQuestion?: () => void;
}

export function ChoiceList({
  choices,
  deckKey,
  multiple = false,
  selectedIndices,
  correctIndices = [],
  submitted = false,
  onSelect,
  onCopyQuestion,
}: ChoiceListProps) {
  const useGrid = shouldUseChoiceGrid(choices);

  const copyChoice = async (choice: ChoiceItem) => {
    const raw = getChoiceText(choice).trim();
    const text = raw || toPlain(getChoiceText(choice)).trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Đã sao chép nội dung đáp án');
    } catch {
      toast.error('Không sao chép được vào clipboard');
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between px-0.5 text-[12px] text-[var(--text-tertiary)] select-none">
        <span className="inline-flex items-center gap-1.5">
          {multiple ? (
            <>
              <span className="inline-flex h-[13px] w-[13px] items-center justify-center rounded-[3px] border border-[var(--accent)]/70 bg-[var(--accent-soft)]">
                <Check className="h-2.5 w-2.5 text-[var(--accent)]" strokeWidth={2.5} />
              </span>
              <span className="font-medium text-[var(--accent)]">
                Chọn nhiều đáp án
              </span>
            </>
          ) : (
            <>
              <span className="inline-flex h-[13px] w-[13px] items-center justify-center rounded-full border border-[var(--border-strong)]">
                <span className="h-[5px] w-[5px] rounded-full bg-[var(--text-tertiary)]" />
              </span>
              <span>Chọn 1 đáp án</span>
            </>
          )}
        </span>
        {multiple && selectedIndices.length > 0 && !submitted && (
          <span className="tabular-nums text-[11.5px] text-[var(--text-secondary)]">
            Đã chọn {selectedIndices.length}
          </span>
        )}
      </div>

      <div
        className={cn(
          useGrid ? 'grid grid-cols-1 gap-2.5 sm:grid-cols-2' : 'flex flex-col gap-2.5'
        )}
      >
        {choices.map((choice, idx) => {
          const isSelected = selectedIndices.includes(idx);
          const isCorrectAnswer = correctIndices.includes(idx);

          let stateClass = 'border-[var(--border-subtle)] bg-[var(--bg-surface)]';
          if (submitted) {
            if (isCorrectAnswer) {
              stateClass =
                'border-[var(--success)] bg-[var(--success-soft)] text-[var(--text-primary)]';
            } else if (isSelected && !isCorrectAnswer) {
              stateClass =
                'border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--text-primary)]';
            } else {
              stateClass = 'border-[var(--border-subtle)] bg-[var(--bg-surface)] opacity-55';
            }
          } else if (isSelected) {
            stateClass =
              'border-[var(--accent)] ring-1 ring-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--text-primary)]';
          }

          return (
            <ContextMenu key={idx}>
              <ContextMenuTrigger asChild>
                <button
                  type="button"
                  disabled={submitted}
                  data-selected={isSelected && !submitted ? 'true' : undefined}
                  onClick={() => onSelect(idx)}
                  className={cn(
                    'choice-option flex min-h-[50px] w-full items-start gap-3.5 rounded-[7px] border px-4 py-3.5 text-left text-[16.5px] font-medium leading-[1.55] whitespace-normal break-words cursor-pointer disabled:cursor-default',
                    stateClass
                  )}
                >
                  {/* Radio (circle) for single vs Checkbox (square) for multi */}
                  <span
                    className={cn(
                      'mt-[4px] flex h-[18px] w-[18px] shrink-0 items-center justify-center border transition-colors',
                      multiple ? 'rounded-[4px]' : 'rounded-full',
                      submitted
                        ? isCorrectAnswer
                          ? 'border-[var(--success)] bg-[var(--success)] text-[var(--bg)]'
                          : isSelected && !isCorrectAnswer
                            ? 'border-[var(--danger)] bg-[var(--danger)] text-[var(--bg)]'
                            : 'border-[var(--border-strong)] bg-transparent'
                        : isSelected
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                          : 'border-[var(--border-strong)] bg-transparent'
                    )}
                  >
                    {multiple ? (
                      (isSelected || (submitted && isCorrectAnswer)) && (
                        <Check className="h-3 w-3" strokeWidth={2.8} />
                      )
                    ) : (
                      (isSelected || (submitted && isCorrectAnswer)) && (
                        <span className="h-[7px] w-[7px] rounded-full bg-current" />
                      )
                    )}
                  </span>

                  <Kbd className="mt-[2px] h-[22px] min-w-[22px] shrink-0 text-[12px] font-semibold">
                    {idx + 1}
                  </Kbd>
                  <span className="mt-[1px] shrink-0 font-mono text-[14px] font-semibold text-[var(--text-secondary)] select-none">
                    {String.fromCharCode(65 + idx)}.
                  </span>
                  <div className="min-w-0 flex-1">
                    <RichText text={getChoiceText(choice)} deckKey={deckKey} inline />
                  </div>
                  {submitted && isCorrectAnswer && (
                    <Check
                      className="mt-[3px] h-4 w-4 shrink-0 text-[var(--success)]"
                      strokeWidth={2.2}
                    />
                  )}
                  {submitted && isSelected && !isCorrectAnswer && (
                    <X
                      className="mt-[3px] h-4 w-4 shrink-0 text-[var(--danger)]"
                      strokeWidth={2.2}
                    />
                  )}
                </button>
              </ContextMenuTrigger>
              <ContextMenuContent>
                {!submitted && (
                  <ContextMenuItem onSelect={() => onSelect(idx)}>
                    <MousePointerClick strokeWidth={1.6} />
                    <span>Chọn đáp án {String.fromCharCode(65 + idx)} ({idx + 1})</span>
                  </ContextMenuItem>
                )}
                <ContextMenuItem onSelect={() => void copyChoice(choice)}>
                  <Copy strokeWidth={1.6} />
                  <span>Sao chép đáp án này</span>
                </ContextMenuItem>
                {onCopyQuestion && (
                  <>
                    <ContextMenuSeparator />
                    <ContextMenuItem onSelect={onCopyQuestion}>
                      <Copy strokeWidth={1.6} />
                      <span>Sao chép toàn bộ câu hỏi</span>
                    </ContextMenuItem>
                  </>
                )}
              </ContextMenuContent>
            </ContextMenu>
          );
        })}
      </div>
    </div>
  );
}
