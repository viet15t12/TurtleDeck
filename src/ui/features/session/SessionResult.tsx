import { ArrowLeft, CheckCircle2, RotateCcw, Trophy, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface SessionResultProps {
  title: string;
  subtitle?: string;
  total: number;
  correct: number;
  elapsedMs: number;
  wrongCount?: number;
  extraBadge?: string;
  onRetryWrong?: () => void;
  onRestart: () => void;
  onBackToDeck: () => void;
}

function formatDuration(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}p ${s < 10 ? '0' : ''}${s}s`;
}

export function SessionResult({
  title,
  subtitle,
  total,
  correct,
  elapsedMs,
  wrongCount = Math.max(0, total - correct),
  extraBadge,
  onRetryWrong,
  onRestart,
  onBackToDeck,
}: SessionResultProps) {
  const pct = total > 0 ? Math.round((correct / total) * 100) : 100;

  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <div className="w-full max-w-[540px] rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--accent)]">
              <Trophy className="h-[14px] w-[14px]" strokeWidth={1.7} />
              <span>Hoàn thành phiên học</span>
            </div>
            <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
              {title}
            </h2>
            {subtitle && <p className="text-[12.5px] text-[var(--text-secondary)]">{subtitle}</p>}
          </div>
          {extraBadge && (
            <span className="rounded-[5px] bg-[var(--accent-soft)] px-2 py-1 text-[11.5px] font-medium text-[var(--accent)]">
              {extraBadge}
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
            <div className="text-[11.5px] text-[var(--text-secondary)]">Độ chính xác</div>
            <div className="tabular-nums mt-1 text-[22px] font-semibold text-[var(--text-primary)]">
              {pct}%
            </div>
          </div>

          <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
            <div className="text-[11.5px] text-[var(--text-secondary)]">Đúng / Sai</div>
            <div className="tabular-nums mt-1 flex items-baseline gap-1.5 text-[18px] font-semibold">
              <span className="inline-flex items-center gap-1 text-[var(--success)]">
                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                {correct}
              </span>
              <span className="text-[var(--text-tertiary)]">/</span>
              <span className="inline-flex items-center gap-1 text-[var(--danger)]">
                <XCircle className="h-3.5 w-3.5" strokeWidth={1.8} />
                {wrongCount}
              </span>
            </div>
          </div>

          <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
            <div className="text-[11.5px] text-[var(--text-secondary)]">Thời gian</div>
            <div className="tabular-nums mt-1 text-[18px] font-semibold text-[var(--text-primary)]">
              {formatDuration(elapsedMs)}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onBackToDeck}>
            <ArrowLeft className="h-[14px] w-[14px]" strokeWidth={1.6} />
            Về bộ thẻ
          </Button>
          {onRetryWrong && wrongCount > 0 && (
            <Button variant="secondary" onClick={onRetryWrong}>
              <RotateCcw className="h-[14px] w-[14px]" strokeWidth={1.6} />
              Ôn lại {wrongCount} câu sai
            </Button>
          )}
          <Button variant="primary" onClick={onRestart}>
            Học tiếp
          </Button>
        </div>
      </div>
    </div>
  );
}

