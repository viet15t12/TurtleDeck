import { BookOpen, CheckSquare, Languages } from 'lucide-react';
import type { DeckKind } from '@core/types';
import { cn } from '@/lib/utils';

const KIND_META: Record<
  DeckKind,
  { label: string; icon: typeof CheckSquare; colorClass: string }
> = {
  quiz: {
    label: 'Quiz',
    icon: CheckSquare,
    colorClass: 'text-[var(--accent)]',
  },
  qa: {
    label: 'Q&A',
    icon: BookOpen,
    colorClass: 'text-[var(--info)]',
  },
  vocab: {
    label: 'Vocab',
    icon: Languages,
    colorClass: 'text-[var(--success)]',
  },
};

export function DeckKindIcon({ kind = 'quiz', className }: { kind?: DeckKind; className?: string }) {
  const meta = KIND_META[kind] ?? KIND_META.quiz;
  const Icon = meta.icon;
  return <Icon className={cn('h-[15px] w-[15px] shrink-0', meta.colorClass, className)} strokeWidth={1.6} />;
}

export function DeckKindBadge({ kind = 'quiz', className }: { kind?: DeckKind; className?: string }) {
  const meta = KIND_META[kind] ?? KIND_META.quiz;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-[5px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]',
        className
      )}
    >
      <DeckKindIcon kind={kind} className="h-[12px] w-[12px]" />
      {meta.label}
    </span>
  );
}

