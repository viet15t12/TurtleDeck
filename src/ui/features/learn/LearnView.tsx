import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Sparkles, X } from 'lucide-react';
import type { SessionConfig } from '@core/types';
import { kindOf } from '@core/deckkinds';
import {
  buildLearnQuestion,
  initLearnQueue,
  nextStage,
  pickNext,
} from '@core/learnplanner';
import { gradeChoices, gradeText } from '@core/grader';
import { playSfx } from '../../../sfx.js';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { useRouterStore } from '@/stores/useRouterStore';
import { RichText } from '@/components/common/RichText';
import { Kbd } from '@/components/common/Kbd';
import { Button } from '@/components/ui/button';
import { SessionResult } from '@/features/session/SessionResult';
import { cn } from '@/lib/utils';
import { fileName } from '@/lib/path';

interface LearnEntry {
  itemId: string;
  item: Record<string, unknown>;
  mastery: number;
  stages: string[];
  completed: boolean;
}

interface LearnQuestion {
  type?: string;
  kind?: string;
  stage: string;
  itemId: string;
  prompt?: string;
  definition?: string;
  example?: string;
  phonetic?: string;
  choices?: Array<string | { text?: string }>;
  answers?: number[] | string[];
  match?: string;
  explanation?: string;
}

export function LearnView({ uid, config }: { uid: number; config?: SessionConfig }) {
  const entry = useLibraryStore((s) => s.entries.find((e) => e.uid === uid));
  const navigate = useRouterStore((s) => s.navigate);

  const deck = entry?.deck;
  const deckKey = entry?.deckKey || '';

  const [seed, setSeed] = useState(0);
  const queueRef = useRef<LearnEntry[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [masteredCount, setMasteredCount] = useState(0);
  const [currentEntry, setCurrentEntry] = useState<LearnEntry | null>(null);
  const [question, setQuestion] = useState<LearnQuestion | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [textInput, setTextInput] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [correctAttempts, setCorrectAttempts] = useState(0);
  const [finished, setFinished] = useState(false);
  const startedAtRef = useRef<number>(Date.now());
  const lastIdRef = useRef<string | undefined>(undefined);

  const loadNext = useCallback(
    (allItems: unknown[]) => {
      const next = pickNext(queueRef.current, lastIdRef.current) as LearnEntry | null;
      if (!next) {
        playSfx('complete');
        setCurrentEntry(null);
        setQuestion(null);
        setFinished(true);
        return;
      }
      lastIdRef.current = next.itemId;
      const q = buildLearnQuestion(next, allItems as never[]) as LearnQuestion | null;
      setCurrentEntry(next);
      setQuestion(q);
      setSelectedIdx(null);
      setTextInput('');
      setSubmitted(false);
      setIsCorrect(null);
    },
    []
  );

  useEffect(() => {
    if (!deck) return;
    const itemSet =
      Array.isArray(config?.itemIds) && config.itemIds.length > 0 ? new Set(config.itemIds) : null;
    const targetItems = itemSet
      ? deck.items.filter((it) => itemSet.has(it.id))
      : deck.items;

    const q = initLearnQueue(targetItems as never[], { deckKind: kindOf(deck) }) as LearnEntry[];
    queueRef.current = q;
    setTotalItems(q.length);
    setMasteredCount(0);
    setAttempts(0);
    setCorrectAttempts(0);
    setFinished(false);
    startedAtRef.current = Date.now();
    lastIdRef.current = undefined;
    loadNext(deck.items);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, seed]);

  const advanceAfterAnswer = useCallback(
    (ok: boolean) => {
      if (!currentEntry || !deck) return;
      const nextSt = nextStage(currentEntry, ok, currentEntry.stages);
      if (nextSt === null) {
        currentEntry.completed = true;
        setMasteredCount((c) => c + 1);
      } else {
        queueRef.current.push(currentEntry);
      }
      loadNext(deck.items);
    },
    [currentEntry, deck, loadNext]
  );

  const handleSubmit = useCallback(() => {
    if (!question || !currentEntry || submitted) return;

    if (question.stage === 'preview' || question.type === 'preview') {
      playSfx('select');
      advanceAfterAnswer(true);
      return;
    }

    const qKind = question.kind || question.type;
    let ok = false;

    if (qKind === 'single' || qKind === 'mc' || question.choices) {
      if (selectedIdx === null) return;
      ok = gradeChoices([selectedIdx], (question.answers as number[]) || []).ok;
    } else {
      if (!textInput.trim()) return;
      ok = gradeText(textInput, (question.answers as string[]) || [], question.match || 'normalized').ok;
    }

    setAttempts((a) => a + 1);
    if (ok) {
      playSfx('correct');
      setCorrectAttempts((c) => c + 1);
    } else {
      playSfx('wrong');
    }
    setIsCorrect(ok);
    setSubmitted(true);
  }, [question, currentEntry, submitted, selectedIdx, textInput, advanceAfterAnswer]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (finished || !question) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        navigate({ name: 'deck', uid });
        return;
      }
      const target = e.target as HTMLElement | null;
      const isInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

      if (e.key === 'Enter') {
        e.preventDefault();
        if (submitted) advanceAfterAnswer(Boolean(isCorrect));
        else handleSubmit();
        return;
      }

      if (!isInput && !submitted && question.choices && /^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        if (idx < question.choices.length) {
          e.preventDefault();
          playSfx('select');
          setSelectedIdx(idx);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finished, question, submitted, isCorrect, uid, navigate, handleSubmit, advanceAfterAnswer]);

  if (!entry || !deck) {
    return <div className="p-6 text-[13px] text-[var(--text-secondary)]">Không tìm thấy bộ thẻ.</div>;
  }

  if (finished || !question || !currentEntry) {
    return (
      <SessionResult
        title={`Học sâu — ${deck.meta.title || fileName(entry.path)}`}
        subtitle={`Đã thành thạo ${masteredCount}/${totalItems} mục.`}
        total={Math.max(1, attempts)}
        correct={correctAttempts}
        elapsedMs={Date.now() - startedAtRef.current}
        onRestart={() => setSeed((s) => s + 1)}
        onBackToDeck={() => navigate({ name: 'deck', uid })}
      />
    );
  }

  const pct = totalItems > 0 ? Math.round((masteredCount / totalItems) * 100) : 0;

  return (
    <div className="mx-auto w-full max-w-[740px] p-6 space-y-5">
      {/* Progress strip */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[12px]">
          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
            <Sparkles className="h-[14px] w-[14px] text-[var(--accent)]" strokeWidth={1.6} />
            Bậc {currentEntry.mastery + 1} / {currentEntry.stages.length} ({question.stage})
          </span>
          <span className="tabular-nums text-[var(--text-secondary)]">
            Thành thạo {masteredCount} / {totalItems}
          </span>
        </div>
        <div className="h-[4px] w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
          <div
            className="h-full rounded-full bg-[var(--accent)] transition-all duration-200"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Preview stage */}
      {question.stage === 'preview' ? (
        <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4">
          <div className="text-[11px] font-medium uppercase tracking-[0.03em] text-[var(--accent)]">
            Làm quen thẻ mới
          </div>
          <RichText
            text={question.prompt}
            deckKey={deckKey}
            className="text-[18px] font-semibold text-[var(--text-primary)]"
          />
          {question.phonetic && (
            <div className="font-mono text-[13px] text-[var(--text-tertiary)]">
              {question.phonetic}
            </div>
          )}
          <div className="h-px bg-[var(--border-subtle)]" />
          <RichText
            text={question.definition}
            deckKey={deckKey}
            className="text-[14.5px] text-[var(--text-primary)]"
          />
          {question.example && (
            <div className="text-[13px] italic text-[var(--text-secondary)] select-text">
              {question.example}
            </div>
          )}
          <div className="flex justify-end pt-2">
            <Button variant="primary" size="lg" onClick={() => advanceAfterAnswer(true)}>
              Đã nhớ, tiếp tục <Kbd className="border-white/25 bg-white/15 text-white">Enter</Kbd>
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <RichText
              text={question.prompt}
              deckKey={deckKey}
              className="text-[17px] leading-[1.6] text-[var(--text-primary)]"
            />
          </div>

          {question.choices ? (
            <div className="space-y-2">
              {question.choices.map((c, idx) => {
                const text = typeof c === 'string' ? c : c?.text || '';
                const isAnswer = ((question.answers as number[]) || []).includes(idx);
                const selected = selectedIdx === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={submitted}
                    data-selected={selected && !submitted ? 'true' : undefined}
                    onClick={() => {
                      playSfx('select');
                      setSelectedIdx(idx);
                    }}
                    className={cn(
                      'choice-option flex w-full items-start gap-3 rounded-[7px] border px-4 py-3 text-left text-[15.5px] leading-snug cursor-pointer',
                      submitted
                        ? isAnswer
                          ? 'border-[var(--success)] bg-[var(--success)]/14 text-[var(--text-primary)]'
                          : selected
                            ? 'border-[var(--danger)] bg-[var(--danger)]/14 text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] opacity-55'
                        : selected
                          ? 'border-[var(--text-primary)]/45 bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                    )}
                  >
                    <Kbd className="mt-0.5 shrink-0">{idx + 1}</Kbd>
                    <RichText text={text} deckKey={deckKey} inline className="flex-1" />
                    {submitted && isAnswer && <Check className="h-4 w-4 text-[var(--success)]" />}
                    {submitted && selected && !isAnswer && <X className="h-4 w-4 text-[var(--danger)]" />}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2">
              <input
                autoFocus
                disabled={submitted}
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder="Gõ câu trả lời…"
                className="h-[38px] w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text"
              />
              {submitted && !isCorrect && Array.isArray(question.answers) && question.answers.length > 0 && (
                <div className="rounded-[6px] border border-[var(--success)]/40 bg-[var(--success)]/10 px-3 py-2 text-[13px] select-text">
                  Đáp án đúng: <strong>{String(question.answers[0])}</strong>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end">
            {!submitted ? (
              <Button variant="primary" size="lg" onClick={handleSubmit}>
                Kiểm tra
              </Button>
            ) : (
              <Button
                variant="primary"
                size="lg"
                onClick={() => advanceAfterAnswer(Boolean(isCorrect))}
              >
                Tiếp theo <ArrowRight className="h-[14px] w-[14px]" strokeWidth={1.7} />
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

