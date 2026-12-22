import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, Flag, RotateCcw, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import type { SessionConfig } from '@core/types';
import {
  applyExamWrongToSRS,
  createExam,
  getExamRemainingSeconds,
  gradeExam,
} from '@core/exam.js';
import { playSfx } from '../../../sfx.js';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { useProgressStore } from '@/stores/useProgressStore';
import { useRouterStore } from '@/stores/useRouterStore';
import { confirmAction } from '@/stores/useConfirmStore';
import { RichText } from '@/components/common/RichText';
import { ChoiceList } from '@/components/common/ChoiceList';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { fileName } from '@/lib/path';

interface ExamQuestion {
  id: string;
  kind?: string;
  type?: string;
  prompt?: string;
  choices?: Array<string | { text?: string }>;
  answers?: number[] | string[];
  explanation?: string;
}

interface ExamInstance {
  deckId: string;
  deckTitle: string;
  durationSeconds: number;
  startedAt: number;
  questions: ExamQuestion[];
  answers: Record<number, unknown>;
}

interface ExamGradeResult {
  total: number;
  correctCount: number;
  wrongCount: number;
  score: number;
  passed: boolean;
  results: Array<{
    index: number;
    question: ExamQuestion;
    userAnswer: unknown;
    isCorrect: boolean;
    explanation: string;
  }>;
  wrongItems: unknown[];
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
}

export function ExamView({ uid, config }: { uid: number; config?: SessionConfig }) {
  const entry = useLibraryStore((s) => s.entries.find((e) => e.uid === uid));
  const progress = useProgressStore((s) => s.progress);
  const saveProgress = useProgressStore((s) => s.saveProgress);
  const navigate = useRouterStore((s) => s.navigate);

  const deck = entry?.deck;
  const deckId = deck?.meta?.id || 'deck';
  const deckKey = entry?.deckKey || '';

  const [seed, setSeed] = useState(0);
  const [exam, setExam] = useState<ExamInstance | null>(null);
  const [answers, setAnswers] = useState<Record<number, unknown>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [remaining, setRemaining] = useState(1800);
  const [report, setReport] = useState<ExamGradeResult | null>(null);
  const [filterWrongOnly, setFilterWrongOnly] = useState(false);
  const submittedRef = useRef(false);

  useEffect(() => {
    if (!deck) return;
    const itemSet =
      Array.isArray(config?.itemIds) && config.itemIds.length > 0 ? new Set(config.itemIds) : null;
    const filteredDeck = itemSet
      ? { ...deck, items: deck.items.filter((it) => itemSet.has(it.id)) }
      : deck;

    const ex = createExam({
      deck: filteredDeck,
      durationMinutes: Math.max(5, Math.min(60, Math.ceil(filteredDeck.items.length * 0.75))),
    } as never) as ExamInstance;

    setExam(ex);
    setAnswers({});
    setCurrentIdx(0);
    setRemaining(ex.durationSeconds);
    setReport(null);
    setFilterWrongOnly(false);
    submittedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, seed]);

  const finishExam = (currentAnswers: Record<number, unknown>) => {
    if (!exam || submittedRef.current) return;
    submittedRef.current = true;
    const graded = gradeExam({ ...exam, answers: currentAnswers }) as ExamGradeResult;
    setReport(graded);
    playSfx(graded.passed ? 'complete' : 'fail');

    if (graded.wrongItems.length > 0) {
      const applied = applyExamWrongToSRS(graded, progress, { deckId });
      void saveProgress(applied.progress as never);
      toast.info(`Đã đưa ${applied.scheduledCount} câu sai vào lịch ôn SRS.`);
    }
  };

  useEffect(() => {
    if (!exam || report) return;
    const timer = window.setInterval(() => {
      const status = getExamRemainingSeconds(exam);
      setRemaining(status.remainingSeconds);
      if (status.isExpired) {
        finishExam(answers);
      }
    }, 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exam, report, answers]);

  if (!entry || !deck || !exam) {
    return <div className="p-6 text-[13px] text-[var(--text-secondary)]">Không tìm thấy bộ thẻ.</div>;
  }

  // Review screen after exam submission
  if (report) {
    const visibleResults = filterWrongOnly
      ? report.results.filter((r) => !r.isCorrect)
      : report.results;

    return (
      <div className="mx-auto w-full max-w-[820px] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="space-y-1">
            <div className="text-[12px] text-[var(--text-secondary)]">
              Kết quả thi thử — {deck.meta.title || fileName(entry.path)}
            </div>
            <div className="flex items-baseline gap-3">
              <span
                className={cn(
                  'tabular-nums text-[28px] font-semibold',
                  report.passed ? 'text-[var(--success)]' : 'text-[var(--danger)]'
                )}
              >
                {report.score}%
              </span>
              <span className="tabular-nums text-[13px] text-[var(--text-secondary)]">
                {report.correctCount} đúng / {report.wrongCount} sai (tổng {report.total} câu)
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => navigate({ name: 'deck', uid })}>
              <ArrowLeft className="h-[14px] w-[14px]" strokeWidth={1.6} />
              Về bộ thẻ
            </Button>
            <Button variant="primary" size="sm" onClick={() => setSeed((s) => s + 1)}>
              <RotateCcw className="h-[14px] w-[14px]" strokeWidth={1.6} />
              Thi lại
            </Button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant={!filterWrongOnly ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setFilterWrongOnly(false)}
          >
            Tất cả ({report.total})
          </Button>
          <Button
            variant={filterWrongOnly ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setFilterWrongOnly(true)}
          >
            Chỉ câu sai ({report.wrongCount})
          </Button>
        </div>

        <div className="space-y-3">
          {visibleResults.map((r) => (
            <div
              key={r.index}
              className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 text-[12px]">
                <span className="tabular-nums font-medium text-[var(--text-secondary)]">
                  Câu {r.index + 1}
                </span>
                {r.isCorrect ? (
                  <span className="inline-flex items-center gap-1 text-[var(--success)]">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Đúng
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[var(--danger)]">
                    <XCircle className="h-3.5 w-3.5" /> Sai
                  </span>
                )}
              </div>
              <RichText
                text={r.question.prompt}
                deckKey={deckKey}
                className="text-[14px] text-[var(--text-primary)]"
              />
              {r.explanation && (
                <RichText
                  text={r.explanation}
                  deckKey={deckKey}
                  className="text-[12.5px] text-[var(--text-secondary)] pt-1 border-t border-[var(--border-subtle)]"
                />
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  const q = exam.questions[currentIdx];
  const qType = q?.kind || q?.type || 'single';
  const curAns = answers[currentIdx];
  const answeredCount = Object.keys(answers).length;

  return (
    <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-5 p-6 lg:flex-row lg:items-start">
      {/* Main question area */}
      <div className="min-w-0 flex-1 space-y-4">
        <div className="flex items-center justify-between text-[12.5px] text-[var(--text-secondary)]">
          <span className="tabular-nums font-medium text-[var(--text-primary)]">
            Câu {currentIdx + 1} / {exam.questions.length}
          </span>
          <span
            className={cn(
              'tabular-nums inline-flex items-center gap-1.5 font-mono font-medium',
              remaining <= 60 ? 'text-[var(--danger)]' : 'text-[var(--text-primary)]'
            )}
          >
            <Clock className="h-[14px] w-[14px]" strokeWidth={1.6} />
            {formatClock(remaining)}
          </span>
        </div>

        <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <RichText
            text={q?.prompt}
            deckKey={deckKey}
            className="text-[17px] leading-[1.6] text-[var(--text-primary)]"
          />
        </div>

        {(qType === 'single' || qType === 'multi' || qType === 'mc') && q?.choices ? (
          <ChoiceList
            choices={q.choices}
            deckKey={deckKey}
            multiple={qType === 'multi'}
            selectedIndices={
              qType === 'multi'
                ? Array.isArray(curAns)
                  ? (curAns as number[])
                  : []
                : typeof curAns === 'number'
                  ? [curAns]
                  : []
            }
            onSelect={(idx) => {
              playSfx('select');
              if (qType === 'multi') {
                const prev = Array.isArray(curAns) ? (curAns as number[]) : [];
                const next = prev.includes(idx)
                  ? prev.filter((x) => x !== idx)
                  : [...prev, idx];
                setAnswers((a) => ({ ...a, [currentIdx]: next }));
              } else {
                setAnswers((a) => ({ ...a, [currentIdx]: idx }));
              }
            }}
          />
        ) : (
          <input
            value={typeof curAns === 'string' ? curAns : ''}
            onChange={(e) => setAnswers((a) => ({ ...a, [currentIdx]: e.target.value }))}
            placeholder="Nhập đáp án…"
            className="h-[38px] w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text"
          />
        )}

        <div className="flex items-center justify-between pt-2">
          <Button
            variant="secondary"
            disabled={currentIdx === 0}
            onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
          >
            Câu trước
          </Button>
          <Button
            variant="secondary"
            disabled={currentIdx + 1 >= exam.questions.length}
            onClick={() => setCurrentIdx((i) => Math.min(exam.questions.length - 1, i + 1))}
          >
            Câu sau
          </Button>
        </div>
      </div>

      {/* Right navigator & submit sidebar */}
      <aside className="w-full shrink-0 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 space-y-4 lg:w-[240px]">
        <div className="flex items-center justify-between text-[12px]">
          <span className="font-medium text-[var(--text-primary)]">Danh sách câu</span>
          <span className="tabular-nums text-[var(--text-secondary)]">
            {answeredCount}/{exam.questions.length}
          </span>
        </div>

        <div className="grid grid-cols-5 gap-1.5">
          {exam.questions.map((_, idx) => {
            const hasAns = answers[idx] !== undefined && answers[idx] !== '';
            const active = idx === currentIdx;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => setCurrentIdx(idx)}
                className={cn(
                  'tabular-nums flex h-[28px] items-center justify-center rounded-[5px] border text-[12px] cursor-pointer',
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)] font-medium'
                    : hasAns
                      ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                )}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>

        <Button
          variant="primary"
          className="w-full"
          onClick={async () => {
            const ok = await confirmAction({
              title: 'Nộp bài thi?',
              description: `Bạn đã trả lời ${answeredCount}/${exam.questions.length} câu. Xác nhận nộp bài và chấm điểm?`,
              confirmLabel: 'Nộp bài',
              destructive: false,
            });
            if (ok) finishExam(answers);
          }}
        >
          <Flag className="h-[14px] w-[14px]" strokeWidth={1.7} />
          Nộp bài thi
        </Button>

        <Button
          variant="ghost"
          className="w-full text-[var(--text-secondary)] hover:text-[var(--danger)]"
          onClick={async () => {
            const ok = await confirmAction({
              title: 'Thoát thi thử?',
              description:
                'Bài thi đang làm dở sẽ không được lưu hay chấm điểm. Bạn có chắc muốn thoát?',
              confirmLabel: 'Thoát thi thử',
              destructive: true,
            });
            if (ok) navigate({ name: 'deck', uid });
          }}
        >
          <ArrowLeft className="h-[14px] w-[14px]" strokeWidth={1.6} />
          Thoát thi thử
        </Button>
      </aside>
    </div>
  );
}
