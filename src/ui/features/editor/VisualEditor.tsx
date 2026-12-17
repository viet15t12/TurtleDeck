import { useState } from 'react';
import { Group, Panel, Separator } from 'react-resizable-panels';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Eye,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type { DeckItem } from '@core/types';
import { detectItemType, itemTypeLabel } from '@core/deckkinds';
import { useEditorStore } from '@/stores/useEditorStore';
import { RichText } from '@/components/common/RichText';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const ITEM_TYPES = [
  { id: 'single', label: 'Trắc nghiệm (1 đáp án)' },
  { id: 'multi', label: 'Trắc nghiệm (nhiều đáp án)' },
  { id: 'fill', label: 'Điền đáp án' },
  { id: 'command', label: 'Gõ câu lệnh' },
  { id: 'card', label: 'Thẻ hai mặt (Q&A)' },
  { id: 'vocab', label: 'Từ vựng (Vocab)' },
  { id: 'word-order', label: 'Sắp xếp từ' },
  { id: 'translate', label: 'Dịch / Biến đổi câu' },
];

function getItemSummary(item: DeckItem): string {
  const raw =
    item.question ??
    item.front ??
    item.term ??
    item.vi ??
    item.prompt ??
    '';
  const s = String(raw).replace(/\s+/g, ' ').trim();
  return s || '(Chưa có nội dung)';
}

function choiceText(c: unknown): string {
  if (typeof c === 'string') return c;
  if (c && typeof c === 'object' && 'text' in c) return String((c as { text?: string }).text || '');
  return '';
}

export function VisualEditor() {
  const deck = useEditorStore((s) => s.deck);
  const deckKey = useEditorStore((s) => s.deckKey);
  const selectedItemId = useEditorStore((s) => s.selectedItemId);
  const selectItem = useEditorStore((s) => s.selectItem);
  const addNewItem = useEditorStore((s) => s.addNewItem);
  const duplicateSelectedItem = useEditorStore((s) => s.duplicateSelectedItem);
  const deleteItemById = useEditorStore((s) => s.deleteItemById);
  const moveItemByDelta = useEditorStore((s) => s.moveItemByDelta);
  const updateItemFields = useEditorStore((s) => s.updateItemFields);
  const changeItemTypeById = useEditorStore((s) => s.changeItemTypeById);

  const [search, setSearch] = useState('');

  if (!deck) {
    return (
      <div className="flex h-full items-center justify-center text-[13px] text-[var(--text-secondary)]">
        Không có dữ liệu bộ thẻ.
      </div>
    );
  }

  const items = deck.items || [];
  const filteredItems = search.trim()
    ? items.filter((it) => {
        const q = search.toLowerCase();
        return (
          getItemSummary(it).toLowerCase().includes(q) ||
          String(it.topic || '').toLowerCase().includes(q) ||
          String(it.id || '').toLowerCase().includes(q)
        );
      })
    : items;

  const selected = items.find((it) => it.id === selectedItemId) ?? items[0] ?? null;
  const selectedType = selected ? detectItemType(selected, deck.meta?.kind) || 'single' : 'single';

  return (
    <Group orientation="horizontal" className="h-full w-full">
      {/* Pane 1: Item List */}
      <Panel defaultSize="24%" minSize="18%" className="flex flex-col bg-[var(--bg-sidebar)]">
        <div className="flex items-center gap-1.5 border-b border-[var(--border-subtle)] p-2">
          <div className="flex h-[28px] flex-1 items-center gap-1.5 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2">
            <Search className="h-[13px] w-[13px] text-[var(--text-tertiary)]" strokeWidth={1.6} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Lọc ${items.length} thẻ…`}
              className="w-full bg-transparent text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none select-text"
            />
          </div>
          <Button variant="primary" size="icon" onClick={() => addNewItem()} title="Thêm câu mới">
            <Plus className="h-[14px] w-[14px]" strokeWidth={1.8} />
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
          {filteredItems.map((item) => {
            const realIdx = items.indexOf(item);
            const isActive = selected?.id === item.id;
            const t = detectItemType(item, deck.meta?.kind) || 'single';

            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => selectItem(item.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    selectItem(item.id);
                  }
                }}
                className={cn(
                  'group flex flex-col gap-1 rounded-[6px] px-2.5 py-2 text-left cursor-pointer',
                  isActive
                    ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]/60'
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1.5">
                    <span className="tabular-nums font-mono text-[10.5px] text-[var(--text-tertiary)]">
                      #{realIdx + 1}
                    </span>
                    <span className="rounded-[4px] bg-[var(--bg-canvas)] px-1 py-0.5 text-[10px] text-[var(--text-tertiary)]">
                      {itemTypeLabel(t)}
                    </span>
                  </div>
                  <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        moveItemByDelta(item.id, -1);
                      }}
                      title="Lên"
                      className="p-0.5 text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        moveItemByDelta(item.id, 1);
                      }}
                      title="Xuống"
                      className="p-0.5 text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        duplicateSelectedItem(item.id);
                      }}
                      title="Nhân đôi"
                      className="p-0.5 text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteItemById(item.id);
                      }}
                      title="Xoá"
                      className="p-0.5 text-[var(--text-tertiary)] hover:text-[var(--danger)] cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                <div className="line-clamp-2 text-[12px] leading-snug text-[var(--text-primary)]">
                  {getItemSummary(item)}
                </div>
              </div>
            );
          })}
        </div>
      </Panel>

      <Separator className="w-[1px] bg-[var(--border-subtle)] hover:bg-[var(--accent)] transition-colors cursor-col-resize" />

      {/* Pane 2: Item Form */}
      <Panel defaultSize="44%" minSize="30%" className="flex flex-col bg-[var(--bg-canvas)]">
        {!selected ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-[13px] text-[var(--text-secondary)]">
            <span>Chưa có thẻ nào.</span>
            <Button variant="primary" size="sm" onClick={() => addNewItem()}>
              <Plus className="h-3.5 w-3.5" /> Thêm thẻ đầu tiên
            </Button>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {/* Top metadata row */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                  Dạng câu hỏi
                </label>
                <select
                  value={selectedType}
                  onChange={(e) => changeItemTypeById(selected.id, e.target.value)}
                  className="h-[32px] w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-[12.5px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                >
                  {ITEM_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                  Chủ đề (Topic)
                </label>
                <input
                  value={String(selected.topic || '')}
                  onChange={(e) => updateItemFields(selected.id, { topic: e.target.value })}
                  placeholder="VD: Topic 101"
                  className="h-[32px] w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-[12.5px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text"
                />
              </div>
            </div>

            {/* Single / Multi */}
            {(selectedType === 'single' || selectedType === 'multi') && (
              <>
                <div className="space-y-1">
                  <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                    Câu hỏi (hỗ trợ Markdown & LaTeX `$...$`)
                  </label>
                  <textarea
                    rows={3}
                    value={String(selected.question || '')}
                    onChange={(e) => updateItemFields(selected.id, { question: e.target.value })}
                    className="w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-[13px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[11.5px] font-medium text-[var(--text-secondary)]">
                      Các lựa chọn (bấm tích để chọn đáp án đúng)
                    </label>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        const prev = Array.isArray(selected.choices) ? [...selected.choices] : [];
                        prev.push('');
                        updateItemFields(selected.id, { choices: prev });
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" /> Thêm lựa chọn
                    </Button>
                  </div>

                  {(Array.isArray(selected.choices) ? selected.choices : []).map((c, idx) => {
                    const ansArr = Array.isArray(selected.answer) ? (selected.answer as number[]) : [];
                    const isCorrect = ansArr.includes(idx);

                    return (
                      <div key={idx} className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const nextAns =
                              selectedType === 'single'
                                ? [idx]
                                : isCorrect
                                  ? ansArr.filter((x) => x !== idx)
                                  : [...ansArr, idx].sort((a, b) => a - b);
                            updateItemFields(selected.id, { answer: nextAns });
                          }}
                          className={cn(
                            'flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded-[5px] border cursor-pointer',
                            isCorrect
                              ? 'border-[var(--success)] bg-[var(--success)] text-[var(--bg)]'
                              : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-transparent hover:border-[var(--text-secondary)]'
                          )}
                          title="Đánh dấu đáp án đúng"
                        >
                          <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                        </button>

                        <input
                          value={choiceText(c)}
                          onChange={(e) => {
                            const next = [...(selected.choices as unknown[])];
                            next[idx] = e.target.value;
                            updateItemFields(selected.id, { choices: next });
                          }}
                          placeholder={`Lựa chọn ${idx + 1}…`}
                          className="h-[32px] flex-1 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-[13px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text"
                        />

                        <button
                          type="button"
                          onClick={() => {
                            const next = (selected.choices as unknown[]).filter((_, i) => i !== idx);
                            const nextAns = ansArr
                              .filter((x) => x !== idx)
                              .map((x) => (x > idx ? x - 1 : x));
                            updateItemFields(selected.id, { choices: next, answer: nextAns });
                          }}
                          className="p-1 text-[var(--text-tertiary)] hover:text-[var(--danger)] cursor-pointer"
                          title="Xoá lựa chọn"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {/* Fill / Command */}
            {(selectedType === 'fill' || selectedType === 'command') && (
              <>
                <div className="space-y-1">
                  <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                    Câu hỏi
                  </label>
                  <textarea
                    rows={3}
                    value={String(selected.question || '')}
                    onChange={(e) => updateItemFields(selected.id, { question: e.target.value })}
                    className="w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-[13px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                    Đáp án chấp nhận (mỗi dòng 1 đáp án)
                  </label>
                  <textarea
                    rows={3}
                    value={
                      Array.isArray(selected.answers)
                        ? selected.answers.join('\n')
                        : String(selected.answer || '')
                    }
                    onChange={(e) => {
                      const lines = e.target.value.split('\n').filter((l) => l.trim().length > 0);
                      updateItemFields(selected.id, { answers: lines });
                    }}
                    className={cn(
                      'w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-[13px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text',
                      selectedType === 'command' && 'font-mono'
                    )}
                  />
                </div>
              </>
            )}

            {/* Card (Q&A) */}
            {selectedType === 'card' && (
              <>
                <div className="space-y-1">
                  <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                    Mặt trước (Front)
                  </label>
                  <textarea
                    rows={3}
                    value={String(selected.front || '')}
                    onChange={(e) => updateItemFields(selected.id, { front: e.target.value })}
                    className="w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-[13px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                    Mặt sau (Back)
                  </label>
                  <textarea
                    rows={4}
                    value={String(selected.back || '')}
                    onChange={(e) => updateItemFields(selected.id, { back: e.target.value })}
                    className="w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-[13px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text"
                  />
                </div>
              </>
            )}

            {/* Vocab */}
            {selectedType === 'vocab' && (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                      Từ vựng (Term)
                    </label>
                    <input
                      value={String(selected.term || '')}
                      onChange={(e) => updateItemFields(selected.id, { term: e.target.value })}
                      className="h-[32px] w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-[13px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                      Phiên âm (Phonetic)
                    </label>
                    <input
                      value={String(selected.phonetic || '')}
                      onChange={(e) => updateItemFields(selected.id, { phonetic: e.target.value })}
                      placeholder="/.../"
                      className="h-[32px] w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 font-mono text-[12.5px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                    Nghĩa (Definition)
                  </label>
                  <input
                    value={String(selected.definition || '')}
                    onChange={(e) => updateItemFields(selected.id, { definition: e.target.value })}
                    className="h-[32px] w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-[13px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                    Câu ví dụ (Example)
                  </label>
                  <textarea
                    rows={2}
                    value={String(selected.example || '')}
                    onChange={(e) => updateItemFields(selected.id, { example: e.target.value })}
                    className="w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-[13px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text"
                  />
                </div>
              </>
            )}

            {/* Word-order */}
            {selectedType === 'word-order' && (
              <>
                <div className="space-y-1">
                  <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                    Yêu cầu / Câu gợi ý
                  </label>
                  <textarea
                    rows={2}
                    value={String(selected.question || '')}
                    onChange={(e) => updateItemFields(selected.id, { question: e.target.value })}
                    className="w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-[13px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                    Câu đáp án đúng (các từ cách nhau bởi dấu cách)
                  </label>
                  <input
                    value={
                      Array.isArray(selected.answer)
                        ? selected.answer.join(' ')
                        : String(selected.answer || '')
                    }
                    onChange={(e) => {
                      const tokens = e.target.value.trim().split(/\s+/).filter(Boolean);
                      updateItemFields(selected.id, { answer: tokens });
                    }}
                    className="h-[32px] w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-[13px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text"
                  />
                </div>
              </>
            )}

            {/* Translate */}
            {selectedType === 'translate' && (
              <>
                <div className="space-y-1">
                  <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                    Câu gốc (Tiếng Việt / Nguồn)
                  </label>
                  <textarea
                    rows={2}
                    value={String(selected.vi || '')}
                    onChange={(e) => updateItemFields(selected.id, { vi: e.target.value })}
                    className="w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-[13px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                      Từ neo bắt buộc (Keyword)
                    </label>
                    <input
                      value={String(selected.keyword || '')}
                      onChange={(e) => updateItemFields(selected.id, { keyword: e.target.value })}
                      className="h-[32px] w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 font-mono text-[12.5px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                      Cấu trúc (Pattern)
                    </label>
                    <input
                      value={String(selected.pattern || '')}
                      onChange={(e) => updateItemFields(selected.id, { pattern: e.target.value })}
                      className="h-[32px] w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-[12.5px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                    Đáp án mẫu (mỗi dòng 1 câu)
                  </label>
                  <textarea
                    rows={3}
                    value={Array.isArray(selected.answers) ? selected.answers.join('\n') : ''}
                    onChange={(e) =>
                      updateItemFields(selected.id, {
                        answers: e.target.value.split('\n').filter((l) => l.trim().length > 0),
                      })
                    }
                    className="w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-[13px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text"
                  />
                </div>
              </>
            )}

            {/* Common Explanation */}
            <div className="space-y-1">
              <label className="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                Giải thích (tuỳ chọn)
              </label>
              <textarea
                rows={3}
                value={String(selected.explanation || '')}
                onChange={(e) => updateItemFields(selected.id, { explanation: e.target.value })}
                placeholder="Giải thích chi tiết hiển thị sau khi trả lời…"
                className="w-full rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-[13px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none select-text"
              />
            </div>
          </div>
        )}
      </Panel>

      <Separator className="w-[1px] bg-[var(--border-subtle)] hover:bg-[var(--accent)] transition-colors cursor-col-resize" />

      {/* Pane 3: Live Preview */}
      <Panel defaultSize="32%" minSize="22%" className="flex flex-col bg-[var(--bg-sidebar)]/50">
        <div className="flex h-[36px] items-center gap-1.5 border-b border-[var(--border-subtle)] px-3.5 text-[11.5px] font-medium text-[var(--text-secondary)]">
          <Eye className="h-[13.5px] w-[13.5px] text-[var(--text-tertiary)]" strokeWidth={1.6} />
          <span>Xem trước thời gian thực</span>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {selected && (
            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
              <div className="flex items-center gap-2 text-[11px] text-[var(--text-tertiary)]">
                <span className="rounded-[4px] border border-[var(--border-subtle)] px-1.5 py-0.5">
                  {itemTypeLabel(selectedType)}
                </span>
                {selected.topic ? <span>{String(selected.topic)}</span> : null}
              </div>

              <RichText
                text={String(
                  selected.question ?? selected.front ?? selected.term ?? selected.vi ?? ''
                )}
                deckKey={deckKey}
                className="text-[14px] leading-relaxed text-[var(--text-primary)]"
              />

              {Array.isArray(selected.choices) && selected.choices.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {selected.choices.map((c, idx) => {
                    const isAns =
                      Array.isArray(selected.answer) && (selected.answer as number[]).includes(idx);
                    return (
                      <div
                        key={idx}
                        className={cn(
                          'flex items-start gap-2 rounded-[6px] border px-2.5 py-1.5 text-[12.5px]',
                          isAns
                            ? 'border-[var(--success)]/50 bg-[var(--success)]/10 text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                        )}
                      >
                        <span className="font-mono text-[11px] text-[var(--text-tertiary)]">
                          {idx + 1}.
                        </span>
                        <RichText text={choiceText(c)} deckKey={deckKey} inline />
                      </div>
                    );
                  })}
                </div>
              )}

              {(selected.back || selected.definition) ? (
                <div className="border-t border-[var(--border-subtle)] pt-3">
                  <div className="text-[10.5px] uppercase text-[var(--text-tertiary)] mb-1">
                    Đáp án / Mặt sau
                  </div>
                  <RichText
                    text={String(selected.back ?? selected.definition ?? '')}
                    deckKey={deckKey}
                    className="text-[13.5px] text-[var(--text-primary)]"
                  />
                </div>
              ) : null}

              {selected.explanation ? (
                <div className="border-t border-[var(--border-subtle)] pt-3">
                  <div className="text-[10.5px] uppercase text-[var(--text-tertiary)] mb-1">
                    Giải thích
                  </div>
                  <RichText
                    text={String(selected.explanation)}
                    deckKey={deckKey}
                    className="text-[12.5px] text-[var(--text-secondary)]"
                  />
                </div>
              ) : null}
            </div>
          )}
        </div>
      </Panel>
    </Group>
  );
}

