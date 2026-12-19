import { useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  HardDrive,
  Layers,
  Loader2,
  RefreshCw,
  User,
} from 'lucide-react';
import type { CatalogDeckItem } from '@core/types';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateVi(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

const KIND_LABELS: Record<string, string> = {
  quiz: 'Quiz',
  vocab: 'Vocab',
  qa: 'Q&A',
};

interface DeckCatalogCardProps {
  deck: CatalogDeckItem;
  selected: boolean;
  installing: boolean;
  onToggleSelect: () => void;
  onInstall: () => void;
}

export function DeckCatalogCard({
  deck,
  selected,
  installing,
  onToggleSelect,
  onInstall,
}: DeckCatalogCardProps) {
  const [expanded, setExpanded] = useState(false);
  const desc = deck.description?.trim() || '';
  const isLongDesc = desc.length > 130;

  const isUpdate = deck.status === 'update_available';
  const isInstalled = deck.status === 'up_to_date';
  const isOtherRepo = deck.status === 'installed_from_other_repo';

  return (
    <div
      className={cn(
        'rounded-[8px] border bg-[var(--bg-surface)] p-3.5 transition-colors',
        selected
          ? 'border-[var(--accent)] bg-[var(--accent-soft)]/25'
          : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
      )}
    >
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={selected}
          disabled={installing}
          onChange={onToggleSelect}
          aria-label={`Chọn ${deck.title}`}
          className="mt-1 h-4 w-4 shrink-0 accent-[var(--accent)] cursor-pointer"
        />

        <div className="min-w-0 flex-1 space-y-1.5">
          {/* Row 1: Title + Status badges */}
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[14px] font-semibold text-[var(--text-primary)] leading-snug">
              {deck.title}
            </h3>

            <span className="rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
              {KIND_LABELS[deck.kind] || deck.kind}
            </span>

            {isUpdate && (
              <span className="rounded-[4px] bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent)]">
                Có bản mới
              </span>
            )}
            {isInstalled && (
              <span className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                <Check className="h-3 w-3 text-[var(--accent)]" strokeWidth={2} />
                Đã cài
              </span>
            )}
            {isOtherRepo && (
              <span className="rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                Từ kho khác
              </span>
            )}
            {deck.locallyModified && (
              <span
                title="Bộ thẻ trên máy đã được chỉnh sửa cục bộ"
                className="inline-flex items-center gap-1 rounded-[4px] bg-[var(--danger)]/10 px-1.5 py-0.5 text-[11px] font-medium text-[var(--danger)]"
              >
                <AlertTriangle className="h-3 w-3" strokeWidth={1.8} />
                Đã sửa cục bộ
              </span>
            )}
          </div>

          {/* Row 2: Description */}
          {desc && (
            <div className="text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
              <p className={cn(!expanded && 'line-clamp-2')}>{desc}</p>
              {isLongDesc && (
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  className="mt-0.5 inline-flex items-center gap-0.5 text-[11.5px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
                >
                  {expanded ? (
                    <>
                      Thu gọn <ChevronUp className="h-3 w-3" />
                    </>
                  ) : (
                    <>
                      Xem thêm <ChevronDown className="h-3 w-3" />
                    </>
                  )}
                </button>
              )}
            </div>
          )}

          {/* Row 3: Metadata (Author, Updated date, Card count, Size) */}
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 pt-0.5 text-[11.5px] text-[var(--text-tertiary)]">
            <span className="inline-flex items-center gap-1" title="Tác giả">
              <User className="h-3.5 w-3.5" strokeWidth={1.6} />
              <span>{deck.author || 'Không rõ'}</span>
            </span>
            <span className="inline-flex items-center gap-1 tabular-nums" title="Ngày cập nhật">
              <Calendar className="h-3.5 w-3.5" strokeWidth={1.6} />
              <span>{formatDateVi(deck.updatedAt || deck.createdAt)}</span>
            </span>
            <span className="inline-flex items-center gap-1 tabular-nums" title="Số câu hỏi">
              <Layers className="h-3.5 w-3.5" strokeWidth={1.6} />
              <span>{deck.cardCount} câu</span>
            </span>
            <span className="inline-flex items-center gap-1 tabular-nums" title="Dung lượng gói .sdeck">
              <HardDrive className="h-3.5 w-3.5" strokeWidth={1.6} />
              <span>{formatBytes(deck.size)}</span>
            </span>
          </div>
        </div>

        {/* Right action button */}
        <div className="shrink-0">
          <Button
            variant={isUpdate || deck.status === 'not_installed' ? 'primary' : 'secondary'}
            size="sm"
            disabled={installing}
            onClick={onInstall}
          >
            {installing ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Đang tải…
              </>
            ) : isUpdate ? (
              <>
                <RefreshCw className="h-3.5 w-3.5" />
                Cập nhật
              </>
            ) : isInstalled ? (
              <>
                <Download className="h-3.5 w-3.5" />
                Tải lại
              </>
            ) : isOtherRepo ? (
              <>
                <RefreshCw className="h-3.5 w-3.5" />
                Chuyển nguồn
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" />
                Tải về
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
