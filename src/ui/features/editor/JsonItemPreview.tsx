import { AlertTriangle, CheckCircle2, Eye } from 'lucide-react';
import type { DeckItem } from '@core/types';
import { detectItemType, itemTypeLabel } from '@core/deckkinds';
import { assetUrl } from '@core/richtext.js';
import { RichText } from '@/components/common/RichText';
import { cn } from '@/lib/utils';

interface JsonItemPreviewProps {
  item: DeckItem | null;
  itemIndex: number;
  totalItems: number;
  deckKey: string;
  deckKind?: string;
  isStale: boolean;
}

function choiceLabel(choice: unknown): string {
  if (typeof choice === 'string') return choice;
  if (choice && typeof choice === 'object' && 'text' in choice) {
    return String((choice as { text?: string }).text || '');
  }
  return '';
}

function choiceImage(choice: unknown): string | null {
  if (choice && typeof choice === 'object' && 'image' in choice) {
    const img = (choice as { image?: string }).image;
    return typeof img === 'string' && img.trim() ? img : null;
  }
  return null;
}

export function JsonItemPreview({
  item,
  itemIndex,
  totalItems,
  deckKey,
  deckKind,
  isStale,
}: JsonItemPreviewProps) {
  return (
    <div className="flex h-full flex-col bg-[var(--bg-sidebar)]">
      {isStale && (
        <div className="flex items-start gap-2 border-b border-[var(--warning)]/30 bg-[var(--warning)]/12 px-3 py-2 text-[11.5px] text-[var(--warning)]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
          <span>Đang hiện bản xem trước hợp lệ gần nhất (JSON hiện tại đang lỗi cú pháp).</span>
        </div>
      )}

      {!item ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-[12px] text-[var(--text-tertiary)]">
          <Eye className="h-5 w-5" strokeWidth={1.5} />
          <span>
            {totalItems === 0
              ? 'Bộ thẻ chưa có câu hỏi nào trong mảng "items".'
              : 'Đặt con trỏ vào một câu hỏi trong mảng "items" để xem trước.'}
          </span>
        </div>
      ) : (
        <PreviewBody
          item={item}
          itemIndex={itemIndex}
          totalItems={totalItems}
          deckKey={deckKey}
          deckKind={deckKind}
        />
      )}
    </div>
  );
}

function PreviewBody({
  item,
  itemIndex,
  totalItems,
  deckKey,
  deckKind,
}: {
  item: DeckItem;
  itemIndex: number;
  totalItems: number;
  deckKey: string;
  deckKind?: string;
}) {
  const type = detectItemType(item, deckKind) || 'single';
  const raw = item as unknown as Record<string, unknown>;
  const imgSrc = typeof item.image === 'string' && item.image ? assetUrl(item.image, deckKey) : '';

  const promptText =
    type === 'card'
      ? item.front
      : type === 'vocab'
        ? item.term
        : type === 'translate'
          ? item.vi
          : type === 'word-order'
            ? (raw.prompt_vi as string | undefined) ?? item.prompt ?? item.question
            : item.question ?? item.prompt;

  const correctIndices = new Set(
    Array.isArray(item.answer)
      ? (item.answer as unknown[]).filter((x): x is number => typeof x === 'number')
      : []
  );

  const textAnswers = Array.isArray(item.answer)
    ? (item.answer as unknown[]).map(String).filter(Boolean)
    : Array.isArray(raw.answers)
      ? (raw.answers as unknown[]).map(String).filter(Boolean)
      : [];

  return (
    <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5 select-text">
      {/* Meta badges */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="tabular-nums rounded-[4px] bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono font-medium text-[var(--accent)]">
          #{itemIndex + 1}/{totalItems}
        </span>
        <span className="rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[var(--text-secondary)]">
          {itemTypeLabel(type)}
        </span>
        {item.id && (
          <span className="truncate max-w-[140px] rounded-[4px] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--text-tertiary)]">
            {item.id}
          </span>
        )}
        {typeof item.topic === 'string' && item.topic.trim() && (
          <span className="truncate max-w-[150px] rounded-[4px] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[var(--text-secondary)]">
            {item.topic}
          </span>
        )}
      </div>

      {/* Main Prompt / Term / Front */}
      <div className="rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2">
        <div className="text-[10.5px] font-medium uppercase tracking-[0.03em] text-[var(--text-tertiary)]">
          {type === 'card'
            ? 'Mặt trước'
            : type === 'vocab'
              ? 'Từ vựng'
              : type === 'translate'
                ? 'Câu gốc / Yêu cầu'
                : 'Câu hỏi'}
        </div>
        {promptText ? (
          <RichText
            text={String(promptText)}
            deckKey={deckKey}
            className="text-[13.5px] leading-relaxed text-[var(--text-primary)]"
          />
        ) : (
          <div className="text-[12px] italic text-[var(--text-tertiary)]">(Chưa có nội dung)</div>
        )}

        {type === 'vocab' && (Boolean(raw.phonetic) || Boolean(raw.ipa) || Boolean(raw.partOfSpeech)) && (
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--text-secondary)]">
            {typeof (raw.phonetic ?? raw.ipa) === 'string' && (
              <span className="font-mono">{String(raw.phonetic ?? raw.ipa)}</span>
            )}
            {typeof raw.partOfSpeech === 'string' && (
              <span className="rounded-[4px] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px]">
                {raw.partOfSpeech}
              </span>
            )}
          </div>
        )}

        {type === 'translate' && typeof raw.keyword === 'string' && raw.keyword.trim() && (
          <div className="pt-1">
            <span className="inline-block rounded-[4px] bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[12px] font-semibold text-[var(--accent)]">
              {raw.keyword}
            </span>
          </div>
        )}

        {imgSrc && (
          <img
            src={imgSrc}
            alt={typeof item.imageAlt === 'string' ? item.imageAlt : ''}
            className="mt-2 max-h-[160px] rounded-[5px] border border-[var(--border-subtle)] object-contain bg-[var(--bg-canvas)]"
          />
        )}
      </div>

      {/* Choices (single / multi) */}
      {(type === 'single' || type === 'multi') && Array.isArray(item.choices) && (
        <div className="space-y-1.5">
          <div className="text-[10.5px] font-medium uppercase tracking-[0.03em] text-[var(--text-tertiary)]">
            Lựa chọn ({item.choices.length})
          </div>
          {item.choices.map((c, idx) => {
            const isCorrect = correctIndices.has(idx);
            const cImg = choiceImage(c);
            const cImgSrc = cImg ? assetUrl(cImg, deckKey) : '';
            return (
              <div
                key={idx}
                className={cn(
                  'flex items-start gap-2 rounded-[6px] border px-2.5 py-2 text-[12.5px]',
                  isCorrect
                    ? 'border-[var(--success)]/45 bg-[var(--success)]/10 text-[var(--text-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                )}
              >
                <span className="mt-0.5 shrink-0 font-mono text-[11px] font-medium text-[var(--text-tertiary)]">
                  {String.fromCharCode(65 + idx)}.
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <RichText text={choiceLabel(c) || '(Trống)'} deckKey={deckKey} />
                  {cImgSrc && (
                    <img
                      src={cImgSrc}
                      alt=""
                      className="max-h-[100px] rounded-[4px] border border-[var(--border-subtle)] object-contain"
                    />
                  )}
                </div>
                {isCorrect && (
                  <CheckCircle2
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]"
                    strokeWidth={2}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Card back */}
      {type === 'card' && (
        <div className="rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-1.5">
          <div className="text-[10.5px] font-medium uppercase tracking-[0.03em] text-[var(--text-tertiary)]">
            Mặt sau
          </div>
          {typeof item.back === 'string' && item.back ? (
            <RichText
              text={item.back}
              deckKey={deckKey}
              className="text-[13px] leading-relaxed text-[var(--text-primary)]"
            />
          ) : (
            <div className="text-[12px] italic text-[var(--text-tertiary)]">(Chưa có nội dung)</div>
          )}
        </div>
      )}

      {/* Vocab definition & example */}
      {type === 'vocab' && (
        <div className="rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2">
          <div className="text-[10.5px] font-medium uppercase tracking-[0.03em] text-[var(--text-tertiary)]">
            Nghĩa
          </div>
          <RichText
            text={String(item.definition || '(Chưa có nghĩa)')}
            deckKey={deckKey}
            className="text-[13px] text-[var(--text-primary)]"
          />
          {typeof raw.example === 'string' && raw.example.trim() && (
            <div className="border-t border-[var(--border-subtle)] pt-2">
              <div className="mb-1 text-[10.5px] text-[var(--text-tertiary)]">Ví dụ</div>
              <RichText
                text={raw.example}
                deckKey={deckKey}
                className="text-[12.5px] text-[var(--text-secondary)]"
              />
            </div>
          )}
        </div>
      )}

      {/* Fill / Command / Translate / Word-order answers */}
      {(type === 'fill' ||
        type === 'command' ||
        type === 'translate' ||
        type === 'word-order') && (
        <div className="rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-1.5">
          <div className="flex items-center justify-between text-[10.5px] font-medium uppercase tracking-[0.03em] text-[var(--text-tertiary)]">
            <span>Đáp án</span>
            {typeof raw.match === 'string' && (
              <span className="font-mono lowercase text-[var(--text-tertiary)]">{raw.match}</span>
            )}
          </div>
          {type === 'word-order' ? (
            <div className="space-y-1.5 text-[12.5px]">
              <div className="font-medium text-[var(--success)]">
                {textAnswers.join(' ') || '(Chưa có đáp án)'}
              </div>
              {Array.isArray(raw.distractors) && raw.distractors.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {(raw.distractors as unknown[]).map((d, idx) => (
                    <span
                      key={idx}
                      className="rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]"
                    >
                      {String(d)}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ) : textAnswers.length > 0 ? (
            <div className="space-y-1">
              {textAnswers.map((ans, idx) => (
                <div
                  key={idx}
                  className={cn(
                    'rounded-[5px] border border-[var(--success)]/35 bg-[var(--success)]/10 px-2 py-1 text-[12.5px] text-[var(--text-primary)]',
                    type === 'command' && 'font-mono text-[12px]'
                  )}
                >
                  {ans}
                </div>
              ))}
            </div>
          ) : (
            <div className="text-[12px] italic text-[var(--text-tertiary)]">(Chưa có đáp án)</div>
          )}
        </div>
      )}

      {/* Explanation */}
      {typeof item.explanation === 'string' && item.explanation.trim() && (
        <div className="rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-1">
          <div className="text-[10.5px] font-medium uppercase tracking-[0.03em] text-[var(--text-tertiary)]">
            Giải thích
          </div>
          <RichText
            text={item.explanation}
            deckKey={deckKey}
            className="text-[12.5px] leading-relaxed text-[var(--text-secondary)]"
          />
        </div>
      )}
    </div>
  );
}
