import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Languages,
  RotateCcw,
  Star,
  StickyNote,
  Terminal,
  Volume2,
} from 'lucide-react';
import { toast } from 'sonner';
import type { Rating, SessionConfig } from '@core/types';
import { planSession, reinsertWrong } from '@core/planner';
import { buildQuestion } from '@core/builder';
import { gradeShuffledChoices, shuffleQuestionChoices } from '@core/choiceshuffle';
import { gradeText } from '@core/grader';
import { buildPlacedText, gradeWordOrder } from '@core/word-order';
import { evaluateTranslation } from '@core/translate/evaluator';
import { translateText } from '@core/translate/quick-translate';
import { cardKey, newCard, previewIntervalLabel, RATING, ratingFromGrade } from '@core/srs';
import { itemTypeLabel } from '@core/deckkinds';
import { formatQuestionForCopy } from '@core/copyquestion.js';
import { toPlain } from '@core/richtext.js';
import { playSfx } from '../../../sfx.js';
import { speak } from '../../../tts.js';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { useProgressStore } from '@/stores/useProgressStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useRouterStore } from '@/stores/useRouterStore';
import { RichText } from '@/components/common/RichText';
import { ChoiceList } from '@/components/common/ChoiceList';
import { Kbd } from '@/components/common/Kbd';
import { Button } from '@/components/ui/button';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { SessionResult } from '@/features/session/SessionResult';
import { cn } from '@/lib/utils';
import { fileName } from '@/lib/path';

interface StudyQuestion {
  id: string;
  kind: string;
  prompt?: string;
  choices?: Array<string | { text?: string; image?: string }>;
  answers?: number[] | string[];
  match?: string;
  tolerance?: number;
  explanation?: string;
  topic?: string;
  back?: string;
  front?: string;
  definition?: string;
  example?: string;
  phonetic?: string;
  pos?: string;
  direction?: string;
  speak?: { text: string; lang?: string };
  bank?: Array<{ id: string; text: string }>;
  answerTokens?: string[];
  altAnswers?: string[][];
  caseSensitive?: boolean;
  keyword?: string;
  pattern?: string;
  sourceSentence?: string;
  rawItem?: Record<string, unknown>;
  card?: Record<string, unknown>;
  retryCount?: number;
}

function buildInitialQuestions(
  deck: NonNullable<ReturnType<typeof useLibraryStore.getState>['entries'][number]['deck']>,
  progress: ReturnType<typeof useProgressStore.getState>['progress'],
  settings: ReturnType<typeof useSettingsStore.getState>['settings'],
  config?: SessionConfig
): StudyQuestion[] {
  const itemFilterSet =
    Array.isArray(config?.itemIds) && config.itemIds.length > 0 ? new Set(config.itemIds) : null;

  const filteredDeck = itemFilterSet
    ? { ...deck, items: deck.items.filter((it) => itemFilterSet.has(it.id)) }
    : deck;

  if (config?.mode === 'srs' || !config?.mode) {
    const planned = planSession(filteredDeck, progress, Date.now(), {
      newCardsPerDay: settings.newCardsPerDay,
    });
    const list: StudyQuestion[] = [];
    for (const slot of Array.isArray(planned) ? planned : []) {
      const q = buildQuestion(slot.item, {
        mode: 'srs',
        direction: slot.direction,
        allItems: deck.items,
      });
      if (q) {
        list.push({
          ...(q as unknown as StudyQuestion),
          direction: slot.direction,
          card: slot.card as unknown as Record<string, unknown>,
          rawItem: slot.item as unknown as Record<string, unknown>,
          retryCount: 0,
        });
      }
    }
    if (list.length > 0) return list;
  }

  // Fallback: practice all items in filteredDeck
  const fallback: StudyQuestion[] = [];
  for (const item of filteredDeck.items) {
    const q = buildQuestion(item, { mode: 'practice', allItems: deck.items });
    if (q) {
      fallback.push({
        ...(q as unknown as StudyQuestion),
        rawItem: item as unknown as Record<string, unknown>,
        retryCount: 0,
      });
    }
  }
  return fallback;
}

export function StudySession({ uid, config }: { uid: number; config?: SessionConfig }) {
  const entry = useLibraryStore((s) => s.entries.find((e) => e.uid === uid));
  const progress = useProgressStore((s) => s.progress);
  const recordReview = useProgressStore((s) => s.recordReview);
  const toggleStarred = useProgressStore((s) => s.toggleStarred);
  const setItemNote = useProgressStore((s) => s.setItemNote);
  const settings = useSettingsStore((s) => s.settings);
  const navigate = useRouterStore((s) => s.navigate);

  const deck = entry?.deck;
  const deckId = deck?.meta?.id || 'deck';
  const deckKey = entry?.deckKey || '';
  const persist = config?.persist !== false;

  const [sessionSeed, setSessionSeed] = useState(0);
  const [questions, setQuestions] = useState<StudyQuestion[]>(() =>
    deck ? buildInitialQuestions(deck, progress, settings, config) : []
  );
  const [index, setIndex] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [grade, setGrade] = useState<{ ok: boolean; near?: boolean; feedback?: string } | null>(
    null
  );
  const [nextInterval, setNextInterval] = useState<string>('');

  // Per-question answer states
  const [singleChoice, setSingleChoice] = useState<number | null>(null);
  const [multiChoices, setMultiChoices] = useState<number[]>([]);
  const [textInput, setTextInput] = useState('');
  const [placedWordIds, setPlacedWordIds] = useState<string[]>([]);

  // Auxiliary UI
  const [translation, setTranslation] = useState<string | null>(null);
  const [translating, setTranslating] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');

  // Stats
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongIds, setWrongIds] = useState<Set<string>>(new Set());
  const [finished, setFinished] = useState(false);
  const startedAtRef = useRef<number>(Date.now());
  const questionStartRef = useRef<number>(Date.now());
  const textInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  // Reset when deck or seed changes
  useEffect(() => {
    if (!deck) return;
    const qs = buildInitialQuestions(deck, progress, settings, config);
    setQuestions(qs);
    setIndex(0);
    setSubmitted(false);
    setFlipped(false);
    setGrade(null);
    setSingleChoice(null);
    setMultiChoices([]);
    setTextInput('');
    setPlacedWordIds([]);
    setTranslation(null);
    setNoteOpen(false);
    setCorrectCount(0);
    setWrongIds(new Set());
    setFinished(false);
    startedAtRef.current = Date.now();
    questionStartRef.current = Date.now();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, sessionSeed]);

  const q = questions[index];
  const itemMetaKey = q ? cardKey(deckId, q.id) : '';
  const itemMeta = itemMetaKey ? progress.meta?.[itemMetaKey] : undefined;
  const isStarred = Boolean(itemMeta?.starred);

  // Trộn thứ tự lựa chọn cho câu single/multi theo từng lần xuất hiện (index + sessionSeed).
  // Giữ nguyên thứ tự trong suốt một lần hiển thị (kể cả sau khi nộp bài & xem giải thích).
  const shuffledView = useMemo(() => {
    if (!q || (q.kind !== 'single' && q.kind !== 'multi')) return null;
    return shuffleQuestionChoices(q, {
      enabled: settings.shuffleChoices !== false,
    });
    // Chỉ trộn lại khi sang lần xuất hiện mới (index), phiên mới (sessionSeed), đổi câu hoặc đổi cài đặt
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, sessionSeed, q?.id, q?.kind, settings.shuffleChoices]);

  useEffect(() => {
    setNoteDraft(itemMeta?.note || '');
  }, [itemMetaKey, itemMeta?.note]);

  const resetQuestionInputs = () => {
    setSubmitted(false);
    setFlipped(false);
    setGrade(null);
    setNextInterval('');
    setSingleChoice(null);
    setMultiChoices([]);
    setTextInput('');
    setPlacedWordIds([]);
    setTranslation(null);
    setNoteOpen(false);
    questionStartRef.current = Date.now();
  };

  const handleAdvance = useCallback(() => {
    if (index + 1 >= questions.length) {
      playSfx('complete');
      setFinished(true);
      return;
    }
    setIndex((i) => i + 1);
    resetQuestionInputs();
  }, [index, questions.length]);

  const finalizeSubmission = useCallback(
    (
      result: { ok: boolean; near?: boolean; feedback?: string },
      explicitRating?: Rating
    ) => {
      if (!q || submitted) return;
      const rating = (explicitRating ?? ratingFromGrade(result as never)) as Rating;
      const now = Date.now();
      const ms = Math.max(0, now - questionStartRef.current);

      const key = cardKey(deckId, q.id, (q.direction as string) || 'fwd');
      const prevCard = progress.cards?.[key] || (q.card as never) || newCard();
      setNextInterval(previewIntervalLabel(prevCard as never, rating, now, { learnSteps: settings.learnSteps }));

      recordReview({
        deckId,
        itemId: q.id,
        direction: q.direction || 'fwd',
        rating,
        ms,
        now,
        learnSteps: settings.learnSteps,
        persist,
      });

      setGrade(result);
      setSubmitted(true);

      if (result.ok) {
        playSfx('correct');
        setCorrectCount((c) => c + 1);
      } else {
        playSfx('wrong');
        setWrongIds((prev) => new Set(prev).add(q.id));
        if ((q.retryCount || 0) < 3) {
          setQuestions((prev) => {
            const copy = [...prev];
            reinsertWrong(copy, index);
            return copy;
          });
        }
      }
    },
    [q, submitted, deckId, progress.cards, settings.learnSteps, recordReview, persist, index]
  );

  const handleSubmit = useCallback(
    (explicitRating?: Rating) => {
      if (!q || submitted) return;

      if (q.kind === 'single') {
        if (singleChoice === null) return;
        const g = shuffledView
          ? gradeShuffledChoices([singleChoice], shuffledView.originalAnswers, shuffledView.order)
          : gradeShuffledChoices([singleChoice], (q.answers as number[]) || [], (q.choices || []).map((_, i) => i));
        finalizeSubmission(g);
      } else if (q.kind === 'multi') {
        if (multiChoices.length === 0) return;
        const g = shuffledView
          ? gradeShuffledChoices(multiChoices, shuffledView.originalAnswers, shuffledView.order)
          : gradeShuffledChoices(multiChoices, (q.answers as number[]) || [], (q.choices || []).map((_, i) => i));
        finalizeSubmission(g);
      } else if (q.kind === 'fill' || q.kind === 'command' || q.kind === 'listen') {
        if (!textInput.trim()) return;
        const g = gradeText(textInput, (q.answers as string[]) || [], q.match || 'text', {
          tolerance: q.tolerance,
        });
        finalizeSubmission(g);
      } else if (q.kind === 'word-order') {
        if (placedWordIds.length === 0) return;
        const userText = buildPlacedText(q.bank || [], placedWordIds);
        const g = gradeWordOrder(userText, q.answerTokens || [], q.altAnswers || [], {
          caseSensitive: q.caseSensitive !== false,
        });
        finalizeSubmission(g);
      } else if (q.kind === 'translate') {
        if (!textInput.trim()) return;
        const raw = q.rawItem || {};
        const evalRes = evaluateTranslation(textInput, {
          id: q.id,
          type: 'translate',
          vi: String(q.sourceSentence || q.prompt || raw.vi || raw.source || ''),
          keyword: String(q.keyword || raw.keyword || ''),
          pattern: (q.pattern || raw.pattern) as string | undefined,
          answers: (q.answers as string[]) || (raw.answers as string[]) || [],
          acceptableForms: raw.acceptableForms as string[] | undefined,
          pos: raw.pos as string | undefined,
        });
        finalizeSubmission({
          ok: evalRes.status !== 'incorrect',
          near: evalRes.status === 'needs_review',
          feedback: evalRes.feedback,
        });
      } else if (q.kind === 'card') {
        const rating = explicitRating ?? RATING.GOOD;
        finalizeSubmission({ ok: rating !== RATING.AGAIN }, rating as Rating);
      }
    },
    [q, submitted, singleChoice, multiChoices, shuffledView, textInput, placedWordIds, finalizeSubmission]
  );

  const handleCopy = useCallback(async () => {
    if (!q) return;
    const questionForCopy = shuffledView
      ? { ...q, choices: shuffledView.choices, answers: shuffledView.displayAnswers }
      : q;
    const text = formatQuestionForCopy(questionForCopy, { includeAnswer: submitted });
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Đã sao chép câu hỏi');
    } catch {
      toast.error('Không sao chép được vào clipboard');
    }
  }, [q, submitted, shuffledView]);

  const handleTranslate = useCallback(async () => {
    if (!q || translating) return;
    if (translation) {
      setTranslation(null);
      return;
    }
    const source = toPlain(q.prompt || q.front || '');
    if (!source) return;
    setTranslating(true);
    try {
      const res = await translateText(source, { to: 'vi' });
      setTranslation(res);
    } catch (err) {
      toast.error(`Không dịch được: ${err instanceof Error ? err.message : 'Lỗi mạng'}`);
    } finally {
      setTranslating(false);
    }
  }, [q, translating, translation]);

  // Global session keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (finished) return;
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if (e.key === 'Escape') {
        e.preventDefault();
        navigate({ name: 'deck', uid });
        return;
      }

      if (e.altKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        void handleTranslate();
        return;
      }

      if (isInput) {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          if (submitted) handleAdvance();
          else handleSubmit();
        }
        return;
      }

      if (!q) return;

      if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        void toggleStarred(deckId, q.id);
        return;
      }

      if (submitted) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleAdvance();
        }
        return;
      }

      if (q.kind === 'card') {
        if (!flipped && (e.key === ' ' || e.key === 'Enter')) {
          e.preventDefault();
          playSfx('flip');
          setFlipped(true);
        } else if (flipped && ['1', '2', '3', '4'].includes(e.key)) {
          e.preventDefault();
          handleSubmit(Number(e.key) as Rating);
        }
        return;
      }

      if ((q.kind === 'single' || q.kind === 'multi') && /^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        if (q.choices && idx < q.choices.length) {
          e.preventDefault();
          playSfx('select');
          if (q.kind === 'single') {
            setSingleChoice(idx);
          } else {
            setMultiChoices((prev) =>
              prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]
            );
          }
        }
        return;
      }

      if (e.key === 'Enter') {
        e.preventDefault();
        handleSubmit();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    finished,
    q,
    submitted,
    flipped,
    uid,
    deckId,
    navigate,
    handleTranslate,
    handleSubmit,
    handleAdvance,
    toggleStarred,
  ]);

  const cardIntervalPreviews = useMemo(() => {
    if (!q || q.kind !== 'card') return {};
    const now = Date.now();
    const key = cardKey(deckId, q.id, (q.direction as string) || 'fwd');
    const prevCard = progress.cards?.[key] || (q.card as never) || newCard();
    return {
      1: previewIntervalLabel(prevCard as never, RATING.AGAIN, now, { learnSteps: settings.learnSteps }),
      2: previewIntervalLabel(prevCard as never, RATING.HARD, now, { learnSteps: settings.learnSteps }),
      3: previewIntervalLabel(prevCard as never, RATING.GOOD, now, { learnSteps: settings.learnSteps }),
      4: previewIntervalLabel(prevCard as never, RATING.EASY, now, { learnSteps: settings.learnSteps }),
    };
  }, [q, deckId, progress.cards, settings.learnSteps]);

  if (!entry || !deck) {
    return (
      <div className="p-6 text-[13px] text-[var(--text-secondary)]">Không tìm thấy bộ thẻ.</div>
    );
  }

  if (finished || questions.length === 0) {
    return (
      <SessionResult
        title={deck.meta.title || fileName(entry.path)}
        subtitle={questions.length === 0 ? 'Không còn thẻ nào cần ôn hôm nay.' : undefined}
        total={questions.length}
        correct={correctCount}
        wrongCount={wrongIds.size}
        elapsedMs={Date.now() - startedAtRef.current}
        onRetryWrong={
          wrongIds.size > 0
            ? () => {
                navigate({
                  name: 'session',
                  uid,
                  config: { mode: 'custom', persist, itemIds: Array.from(wrongIds) },
                });
                setSessionSeed((s) => s + 1);
              }
            : undefined
        }
        onRestart={() => setSessionSeed((s) => s + 1)}
        onBackToDeck={() => navigate({ name: 'deck', uid })}
      />
    );
  }

  const pct = Math.round(((index + (submitted ? 1 : 0)) / Math.max(1, questions.length)) * 100);
  const availableBankWords = (q.bank || []).filter((w) => !placedWordIds.includes(w.id));

  return (
    <div className="flex h-full flex-col bg-[var(--bg-canvas)]">
      {/* Minimalist Focus Header */}
      <header className="flex h-[44px] shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4 select-none">
        <div className="flex items-center gap-2.5 min-w-0">
          <Button variant="ghost" size="sm" onClick={() => navigate({ name: 'deck', uid })}>
            <ArrowLeft className="h-[14px] w-[14px]" strokeWidth={1.6} />
            <span>Thoát</span>
            <Kbd>Esc</Kbd>
          </Button>
          <div className="h-3.5 w-px bg-[var(--border-subtle)]" />
          <span className="truncate text-[13.5px] font-medium text-[var(--text-primary)]">
            {deck.meta.title || fileName(entry.path)}
          </span>
        </div>

        <div className="tabular-nums text-[13px] font-medium text-[var(--text-secondary)]">
          {index + 1} / {questions.length}
        </div>
      </header>

      {/* Clear 3px progress bar directly below header */}
      <div className="h-[3px] w-full shrink-0 bg-[var(--border-subtle)]">
        <div
          className="h-full bg-[var(--accent)] transition-all duration-200"
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* Main centered study area (positioned ~35-40% from top on tall screens) */}
      <div className="flex-1 overflow-y-auto px-6">
        <div className="mx-auto flex min-h-full w-full max-w-[780px] flex-col justify-center pt-8 pb-[14vh]">
          <div className="w-full space-y-5">
          {/* Metadata + utility row */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  'rounded-[5px] border px-2.5 py-0.5 text-[12px] font-medium',
                  q.kind === 'multi'
                    ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                )}
              >
                {q.kind === 'single'
                  ? 'Trắc nghiệm · 1 đáp án'
                  : q.kind === 'multi'
                    ? 'Trắc nghiệm · Nhiều đáp án'
                    : itemTypeLabel(q.kind)}
              </span>
              {q.topic && (
                <span className="rounded-[5px] bg-[var(--bg-surface)] px-2.5 py-0.5 text-[12px] text-[var(--text-tertiary)]">
                  {q.topic}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              {q.speak && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => speak(q.speak!.text, q.speak!.lang || 'en-US')}
                  title="Đọc phát âm"
                >
                  <Volume2 className="h-[15px] w-[15px]" strokeWidth={1.6} />
                </Button>
              )}
              <Button variant="ghost" size="icon" onClick={() => void handleCopy()} title="Sao chép câu hỏi">
                <Copy className="h-[15px] w-[15px]" strokeWidth={1.6} />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => void handleTranslate()}
                disabled={translating}
                title="Dịch nhanh (Alt+T)"
              >
                <Languages className="h-[15px] w-[15px]" strokeWidth={1.6} />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => void toggleStarred(deckId, q.id)}
                title="Đánh dấu sao (S)"
              >
                <Star
                  className={cn(
                    'h-[15px] w-[15px]',
                    isStarred ? 'fill-[var(--warning)] text-[var(--warning)]' : ''
                  )}
                  strokeWidth={1.6}
                />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setNoteOpen((o) => !o)}
                title="Ghi chú cá nhân"
              >
                <StickyNote
                  className={cn('h-[15px] w-[15px]', itemMeta?.note && 'text-[var(--accent)]')}
                  strokeWidth={1.6}
                />
              </Button>
            </div>
          </div>

          {/* Optional Note drawer */}
          {noteOpen && (
            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2">
              <textarea
                rows={2}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Ghi chú riêng cho thẻ này…"
                className="w-full resize-none rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2 text-[12.5px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text"
              />
              <div className="flex justify-end gap-1.5">
                <Button variant="ghost" size="sm" onClick={() => setNoteOpen(false)}>
                  Đóng
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    void setItemNote(deckId, q.id, noteDraft);
                    setNoteOpen(false);
                    toast.success('Đã lưu ghi chú');
                  }}
                >
                  Lưu ghi chú
                </Button>
              </div>
            </div>
          )}

          {/* Question Prompt Card with ContextMenu */}
          <ContextMenu>
            <ContextMenuTrigger asChild>
              <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
                {q.kind === 'listen' ? (
                  <div className="flex items-center gap-3">
                    <Button
                      variant="secondary"
                      onClick={() => q.speak && speak(q.speak.text, q.speak.lang || 'en-US')}
                    >
                      <Volume2 className="h-[15px] w-[15px]" strokeWidth={1.6} />
                      Nghe lại phát âm
                    </Button>
                    <span className="text-[13.5px] text-[var(--text-secondary)]">
                      Nghe và gõ lại chính xác từ/câu
                    </span>
                  </div>
                ) : (
                  <RichText
                    text={q.prompt || q.front || ''}
                    deckKey={deckKey}
                    className="text-[17.5px] leading-[1.6] text-[var(--text-primary)]"
                  />
                )}

                {q.keyword && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-[12.5px]">
                    <span className="text-[var(--text-secondary)]">Từ gợi ý bắt buộc:</span>
                    <span className="rounded-[5px] bg-[var(--accent-soft)] px-2 py-0.5 font-mono font-semibold text-[var(--accent)]">
                      {q.keyword}
                    </span>
                    {q.pattern && (
                      <span className="text-[var(--text-tertiary)]">({q.pattern})</span>
                    )}
                  </div>
                )}

                {translation && (
                  <div className="rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px] text-[var(--text-secondary)] select-text">
                    {translation}
                  </div>
                )}
              </div>
            </ContextMenuTrigger>
            <ContextMenuContent>
              <ContextMenuItem onSelect={() => void handleCopy()}>
                <Copy strokeWidth={1.6} />
                <span>Sao chép câu hỏi</span>
              </ContextMenuItem>
              <ContextMenuItem onSelect={() => void handleTranslate()}>
                <Languages strokeWidth={1.6} />
                <span>{translation ? 'Ẩn bản dịch' : 'Dịch nhanh câu hỏi'}</span>
              </ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem onSelect={() => void toggleStarred(deckId, q.id)}>
                <Star strokeWidth={1.6} />
                <span>{isStarred ? 'Bỏ đánh dấu sao' : 'Đánh dấu sao'}</span>
              </ContextMenuItem>
              <ContextMenuItem onSelect={() => setNoteOpen((o) => !o)}>
                <StickyNote strokeWidth={1.6} />
                <span>{noteOpen ? 'Đóng ghi chú' : 'Thêm / Sửa ghi chú'}</span>
              </ContextMenuItem>
            </ContextMenuContent>
          </ContextMenu>

          {/* Answer Controls by Question Kind */}
          {(q.kind === 'single' || q.kind === 'multi') && q.choices && (
            <ChoiceList
              choices={shuffledView ? shuffledView.choices : q.choices}
              deckKey={deckKey}
              multiple={q.kind === 'multi'}
              selectedIndices={
                q.kind === 'single'
                  ? singleChoice !== null
                    ? [singleChoice]
                    : []
                  : multiChoices
              }
              correctIndices={
                shuffledView ? shuffledView.displayAnswers : ((q.answers as number[]) || [])
              }
              submitted={submitted}
              onCopyQuestion={() => void handleCopy()}
              onSelect={(idx) => {
                playSfx('select');
                if (q.kind === 'single') {
                  setSingleChoice(idx);
                } else {
                  setMultiChoices((prev) =>
                    prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]
                  );
                }
              }}
            />
          )}

          {(q.kind === 'fill' || q.kind === 'command' || q.kind === 'listen') && (
            <div className="space-y-2">
              <div
                className={cn(
                  'flex items-center gap-2 rounded-[6px] border px-3 py-2',
                  q.kind === 'command'
                    ? 'bg-[var(--bg-sidebar)] font-mono'
                    : 'bg-[var(--bg-surface)]',
                  submitted
                    ? grade?.ok
                      ? 'border-[var(--success)]'
                      : 'border-[var(--danger)]'
                    : 'border-[var(--border-subtle)] focus-within:border-[var(--accent)]'
                )}
              >
                {q.kind === 'command' && (
                  <Terminal className="h-[14px] w-[14px] shrink-0 text-[var(--accent)]" strokeWidth={1.7} />
                )}
                <input
                  ref={textInputRef as React.RefObject<HTMLInputElement>}
                  autoFocus
                  disabled={submitted}
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder={
                    q.kind === 'command' ? 'Nhập câu lệnh…' : 'Nhập đáp án của bạn…'
                  }
                  className={cn(
                    'w-full bg-transparent text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none select-text',
                    q.kind === 'command' && 'font-mono text-[13.5px]'
                  )}
                />
              </div>
              {submitted && !grade?.ok && Array.isArray(q.answers) && q.answers.length > 0 && (
                <div className="rounded-[6px] border border-[var(--success)]/40 bg-[var(--success)]/10 px-3 py-2 text-[13px] text-[var(--text-primary)] select-text">
                  <span className="text-[var(--text-secondary)]">Đáp án đúng: </span>
                  <span className={cn('font-medium', q.kind === 'command' && 'font-mono')}>
                    {String(q.answers[0])}
                  </span>
                </div>
              )}
            </div>
          )}

          {q.kind === 'translate' && (
            <div className="space-y-2">
              <textarea
                ref={textInputRef as React.RefObject<HTMLTextAreaElement>}
                autoFocus
                rows={3}
                disabled={submitted}
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder="Nhập câu dịch / viết lại câu hoàn chỉnh…"
                className={cn(
                  'w-full resize-none rounded-[6px] border bg-[var(--bg-surface)] px-3 py-2.5 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none select-text',
                  submitted
                    ? grade?.ok
                      ? 'border-[var(--success)]'
                      : 'border-[var(--danger)]'
                    : 'border-[var(--border-subtle)] focus:border-[var(--accent)]'
                )}
              />
              {submitted && Array.isArray(q.answers) && q.answers.length > 0 && (
                <div className="rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[13px] select-text">
                  <div className="text-[11.5px] font-medium text-[var(--text-secondary)]">
                    Đáp án mẫu:
                  </div>
                  <div className="mt-1 text-[var(--text-primary)]">{String(q.answers[0])}</div>
                </div>
              )}
            </div>
          )}

          {q.kind === 'word-order' && (
            <div className="space-y-3">
              {/* Placed words tray */}
              <div className="min-h-[56px] rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 flex flex-wrap gap-1.5">
                {placedWordIds.length === 0 ? (
                  <span className="text-[12.5px] text-[var(--text-tertiary)]">
                    Bấm các từ bên dưới để sắp xếp thành câu đúng…
                  </span>
                ) : (
                  placedWordIds.map((wid) => {
                    const token = q.bank?.find((w) => w.id === wid);
                    if (!token) return null;
                    return (
                      <button
                        key={wid}
                        type="button"
                        disabled={submitted}
                        onClick={() =>
                          setPlacedWordIds((prev) => prev.filter((id) => id !== wid))
                        }
                        className="rounded-[5px] border border-[var(--accent)]/50 bg-[var(--accent-soft)] px-2.5 py-1 text-[13px] text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer disabled:cursor-default"
                      >
                        {token.text}
                      </button>
                    );
                  })
                )}
              </div>

              {/* Word bank */}
              <div className="flex flex-wrap gap-1.5">
                {availableBankWords.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    disabled={submitted}
                    onClick={() => {
                      playSfx('select');
                      setPlacedWordIds((prev) => [...prev, w.id]);
                    }}
                    className="rounded-[5px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[13px] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] cursor-pointer disabled:opacity-40"
                  >
                    {w.text}
                  </button>
                ))}
                {placedWordIds.length > 0 && !submitted && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setPlacedWordIds([])}
                    className="ml-auto"
                  >
                    <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.6} />
                    Xếp lại
                  </Button>
                )}
              </div>

              {submitted && !grade?.ok && q.answerTokens && (
                <div className="rounded-[6px] border border-[var(--success)]/40 bg-[var(--success)]/10 px-3 py-2 text-[13px] select-text">
                  <span className="text-[var(--text-secondary)]">Đáp án đúng: </span>
                  <span className="font-medium text-[var(--text-primary)]">
                    {q.answerTokens.join(' ')}
                  </span>
                </div>
              )}
            </div>
          )}

          {q.kind === 'card' && (
            <div className="space-y-3">
              {!flipped ? (
                <Button
                  variant="secondary"
                  size="lg"
                  className="w-full"
                  onClick={() => {
                    playSfx('flip');
                    setFlipped(true);
                  }}
                >
                  Hiện đáp án <Kbd>Space</Kbd>
                </Button>
              ) : (
                <>
                  <div className="rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 space-y-2">
                    <div className="text-[11px] font-medium uppercase tracking-[0.02em] text-[var(--text-tertiary)]">
                      Mặt sau
                    </div>
                    <RichText
                      text={q.back || q.definition || ''}
                      deckKey={deckKey}
                      className="text-[15px] leading-relaxed text-[var(--text-primary)]"
                    />
                    {q.example && (
                      <div className="pt-2 text-[13px] italic text-[var(--text-secondary)] select-text">
                        {q.example}
                      </div>
                    )}
                  </div>

                  {!submitted && (
                    <div className="grid grid-cols-4 gap-2">
                      {(
                        [
                          { r: RATING.AGAIN, label: 'Quên', cls: 'hover:border-[var(--danger)]' },
                          { r: RATING.HARD, label: 'Khó', cls: 'hover:border-[var(--warning)]' },
                          { r: RATING.GOOD, label: 'Nhớ', cls: 'hover:border-[var(--accent)]' },
                          { r: RATING.EASY, label: 'Dễ', cls: 'hover:border-[var(--success)]' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.r}
                          type="button"
                          onClick={() => handleSubmit(opt.r as Rating)}
                          className={cn(
                            'flex flex-col items-center gap-0.5 rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2.5 text-[12.5px] cursor-pointer',
                            opt.cls
                          )}
                        >
                          <div className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                            <Kbd>{opt.r}</Kbd>
                            <span>{opt.label}</span>
                          </div>
                          <span className="tabular-nums text-[11px] text-[var(--text-tertiary)]">
                            {cardIntervalPreviews[opt.r as 1 | 2 | 3 | 4] || ''}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Feedback & Explanation */}
          {submitted && (
            <div
              className={cn(
                'rounded-[8px] border p-4 space-y-2',
                grade?.ok
                  ? 'border-[var(--success)]/40 bg-[var(--success)]/8'
                  : 'border-[var(--danger)]/40 bg-[var(--danger)]/8'
              )}
            >
              <div className="flex items-center justify-between text-[13px] font-medium">
                <span className={grade?.ok ? 'text-[var(--success)]' : 'text-[var(--danger)]'}>
                  {grade?.feedback || (grade?.ok ? 'Chính xác!' : 'Chưa chính xác')}
                </span>
                {nextInterval && (
                  <span className="tabular-nums text-[11.5px] text-[var(--text-secondary)]">
                    Ôn lại: {nextInterval}
                  </span>
                )}
              </div>
              {q.explanation && (
                <RichText
                  text={q.explanation}
                  deckKey={deckKey}
                  className="text-[14.5px] leading-relaxed text-[var(--text-secondary)]"
                />
              )}
            </div>
          )}

          {/* Full-width sticky submit / continue bar directly under choices */}
          {(q.kind !== 'card' || submitted) && (
            <div className="sticky bottom-0 z-10 pt-2 pb-3 bg-gradient-to-t from-[var(--bg-canvas)] via-[var(--bg-canvas)]/95 to-transparent">
              {q.kind !== 'card' && !submitted ? (
                <Button
                  variant="primary"
                  className="h-[42px] w-full text-[14.5px] font-medium"
                  onClick={() => handleSubmit()}
                >
                  <span>Kiểm tra</span>
                  <Kbd className="border-[color-mix(in_srgb,var(--accent-fg)_30%,transparent)] bg-[color-mix(in_srgb,var(--accent-fg)_15%,transparent)] text-[var(--accent-fg)]">Enter</Kbd>
                </Button>
              ) : (
                <Button
                  variant="primary"
                  className="h-[42px] w-full text-[14.5px] font-medium"
                  onClick={handleAdvance}
                >
                  <span>
                    {index + 1 >= questions.length
                      ? 'Xem kết quả'
                      : q.kind === 'card'
                        ? 'Thẻ tiếp theo'
                        : 'Câu tiếp theo'}
                  </span>
                  <ArrowRight className="h-[15px] w-[15px]" strokeWidth={1.8} />
                </Button>
              )}
            </div>
          )}
          </div>
        </div>
      </div>
    </div>
  );
}
