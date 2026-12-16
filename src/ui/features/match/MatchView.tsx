import { useEffect, useRef, useState } from 'react';
import { Clock, RotateCcw, Trophy } from 'lucide-react';
import type { SessionConfig } from '@core/types';
import {
  checkMatch,
  createMatchGame,
  formatMatchTime,
  getMatchRecord,
  updateMatchRecord,
} from '@core/matchgame.js';
import { playSfx } from '../../../sfx.js';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { useProgressStore } from '@/stores/useProgressStore';
import { useRouterStore } from '@/stores/useRouterStore';
import { RichText } from '@/components/common/RichText';
import { Button } from '@/components/ui/button';
import { SessionResult } from '@/features/session/SessionResult';
import { cn } from '@/lib/utils';
import { fileName } from '@/lib/path';

interface MatchCard {
  id: string;
  itemId: string;
  side: 'left' | 'right';
  text: string;
  matched: boolean;
}

export function MatchView({ uid, config }: { uid: number; config?: SessionConfig }) {
  const entry = useLibraryStore((s) => s.entries.find((e) => e.uid === uid));
  const progress = useProgressStore((s) => s.progress);
  const saveProgress = useProgressStore((s) => s.saveProgress);
  const navigate = useRouterStore((s) => s.navigate);

  const deck = entry?.deck;
  const deckId = deck?.meta?.id || 'deck';
  const deckKey = entry?.deckKey || '';

  const [seed, setSeed] = useState(0);
  const [cards, setCards] = useState<MatchCard[]>([]);
  const [pairsCount, setPairsCount] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [wrongIds, setWrongIds] = useState<string[]>([]);
  const [mistakes, setMistakes] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [finished, setFinished] = useState(false);
  const [isNewRecord, setIsNewRecord] = useState(false);
  const startedAtRef = useRef<number>(Date.now());

  const bestRecord = getMatchRecord(progress, deckId);

  useEffect(() => {
    if (!deck) return;
    const itemSet =
      Array.isArray(config?.itemIds) && config.itemIds.length > 0 ? new Set(config.itemIds) : null;
    const filteredDeck = itemSet
      ? { ...deck, items: deck.items.filter((it) => itemSet.has(it.id)) }
      : deck;

    const game = createMatchGame(filteredDeck, { maxPairs: 6 }) as {
      pairsCount: number;
      cards: MatchCard[];
    };
    setCards(game.cards);
    setPairsCount(game.pairsCount);
    setSelectedId(null);
    setWrongIds([]);
    setMistakes(0);
    setElapsedMs(0);
    setFinished(false);
    setIsNewRecord(false);
    startedAtRef.current = Date.now();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, seed]);

  useEffect(() => {
    if (finished || cards.length === 0) return;
    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - startedAtRef.current);
    }, 100);
    return () => window.clearInterval(timer);
  }, [finished, cards.length]);

  const handleCardClick = (card: MatchCard) => {
    if (card.matched || wrongIds.length > 0) return;
    if (!selectedId) {
      playSfx('select');
      setSelectedId(card.id);
      return;
    }
    if (selectedId === card.id) {
      setSelectedId(null);
      return;
    }

    const first = cards.find((c) => c.id === selectedId);
    if (!first) return;

    const res = checkMatch(first, card);
    if (res.ok) {
      playSfx('match');
      const nextCards = cards.map((c) =>
        c.id === first.id || c.id === card.id ? { ...c, matched: true } : c
      );
      setCards(nextCards);
      setSelectedId(null);

      if (nextCards.every((c) => c.matched)) {
        const finalMs = Date.now() - startedAtRef.current;
        setElapsedMs(finalMs);
        setFinished(true);
        playSfx('complete');
        const updated = updateMatchRecord(progress, deckId, finalMs);
        setIsNewRecord(Boolean(updated.isNewRecord));
        if (updated.isNewRecord) {
          void saveProgress(updated.progress as never);
        }
      }
    } else {
      playSfx('wrong');
      setMistakes((m) => m + 1);
      setWrongIds([first.id, card.id]);
      setSelectedId(null);
      window.setTimeout(() => setWrongIds([]), 420);
    }
  };

  if (!entry || !deck) {
    return <div className="p-6 text-[13px] text-[var(--text-secondary)]">Không tìm thấy bộ thẻ.</div>;
  }

  if (finished) {
    return (
      <SessionResult
        title={`Ghép thẻ — ${deck.meta.title || fileName(entry.path)}`}
        subtitle={`Hoàn thành ${pairsCount} cặp trong ${formatMatchTime(elapsedMs)}`}
        total={pairsCount + mistakes}
        correct={pairsCount}
        wrongCount={mistakes}
        elapsedMs={elapsedMs}
        extraBadge={isNewRecord ? 'Kỷ lục mới' : undefined}
        onRestart={() => setSeed((s) => s + 1)}
        onBackToDeck={() => navigate({ name: 'deck', uid })}
      />
    );
  }

  return (
    <div className="mx-auto w-full max-w-[860px] p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4 text-[13px]">
          <span className="tabular-nums inline-flex items-center gap-1.5 font-mono font-medium text-[var(--text-primary)]">
            <Clock className="h-[14px] w-[14px] text-[var(--accent)]" strokeWidth={1.6} />
            {formatMatchTime(elapsedMs)}
          </span>
          {bestRecord !== null && (
            <span className="tabular-nums inline-flex items-center gap-1 text-[12px] text-[var(--text-secondary)]">
              <Trophy className="h-[13px] w-[13px] text-[var(--warning)]" strokeWidth={1.6} />
              Kỷ lục: {formatMatchTime(bestRecord)}
            </span>
          )}
        </div>

        <Button variant="ghost" size="sm" onClick={() => setSeed((s) => s + 1)}>
          <RotateCcw className="h-[13.5px] w-[13.5px]" strokeWidth={1.6} />
          Chơi lại
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {cards.map((card) => {
          const isSelected = selectedId === card.id;
          const isWrong = wrongIds.includes(card.id);
          return (
            <button
              key={card.id}
              type="button"
              disabled={card.matched}
              onClick={() => handleCardClick(card)}
              className={cn(
                'flex min-h-[104px] items-center justify-center rounded-[8px] border p-3.5 text-center text-[13.5px] cursor-pointer transition-all duration-150',
                card.matched
                  ? 'border-transparent bg-transparent opacity-0 pointer-events-none'
                  : isWrong
                    ? 'border-[var(--danger)] bg-[var(--danger)]/15 text-[var(--text-primary)]'
                    : isSelected
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]'
              )}
            >
              <RichText text={card.text} deckKey={deckKey} inline className="line-clamp-4" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

