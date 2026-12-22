import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Group, Panel, Separator } from 'react-resizable-panels';
import { EditorState } from '@codemirror/state';
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  HighlightStyle,
  indentOnInput,
  syntaxHighlighting,
} from '@codemirror/language';
import { json } from '@codemirror/lang-json';
import {
  search,
  searchKeymap,
  openSearchPanel,
  highlightSelectionMatches,
} from '@codemirror/search';
import { linter, lintGutter, type Diagnostic } from '@codemirror/lint';
import { tags } from '@lezer/highlight';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  Search,
  Wand2,
} from 'lucide-react';
import { toast } from 'sonner';
import type { Deck, DeckItem } from '@core/types';
import {
  validateDeckJson,
  formatDeckJson,
} from '../../../views/editor/jsonvalidate.js';
import { useEditorStore } from '@/stores/useEditorStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { confirmAction } from '@/stores/useConfirmStore';
import { AssetManagerPanel } from '@/features/editor/AssetManagerPanel';
import { JsonItemPreview } from '@/features/editor/JsonItemPreview';
import {
  JSON_ITEM_TEMPLATES,
  findItemIndexAtOffset,
  insertItemTemplateIntoJson,
} from '@/features/editor/jsonEditorHelpers';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

interface JsonDiagItem {
  severity: 'error' | 'warning';
  line: number;
  column: number;
  message: string;
}

const AUTO_CLOSE_PAIRS: Record<string, string> = {
  '{': '}',
  '[': ']',
  '"': '"',
};

const CLOSING_CHARS = new Set(['}', ']', '"']);

/**
 * Extension tự đóng cặp `{}`, `[]`, `""` và xoá cặp rỗng bằng Backspace.
 * Dùng khi dự án không cài `@codemirror/autocomplete`.
 */
function buildAutoCloseExtension() {
  const inputExt = EditorView.inputHandler.of((view, from, to, text) => {
    if (text.length !== 1) return false;
    const doc = view.state.doc;
    const nextChar = from < doc.length ? doc.sliceString(to, to + 1) : '';
    const prevChar = from > 0 ? doc.sliceString(from - 1, from) : '';

    // Bỏ qua ký tự đóng nếu ký tự ngay sau con trỏ đã khớp
    if (from === to && CLOSING_CHARS.has(text) && nextChar === text) {
      if (text !== '"' || prevChar !== '\\') {
        view.dispatch({ selection: { anchor: from + 1 } });
        return true;
      }
    }

    const closing = AUTO_CLOSE_PAIRS[text];
    if (!closing) return false;

    // Không tự đóng dấu nháy nếu đang escape \"
    if (text === '"' && prevChar === '\\') return false;

    if (from !== to) {
      // Bọc vùng đang chọn
      const selected = doc.sliceString(from, to);
      view.dispatch({
        changes: { from, to, insert: `${text}${selected}${closing}` },
        selection: { anchor: from + 1, head: to + 1 },
      });
      return true;
    }

    view.dispatch({
      changes: { from, to, insert: `${text}${closing}` },
      selection: { anchor: from + 1 },
    });
    return true;
  });

  const backspaceExt = keymap.of([
    {
      key: 'Backspace',
      run: (view) => {
        const sel = view.state.selection.main;
        if (!sel.empty || sel.from === 0 || sel.from >= view.state.doc.length) {
          return false;
        }
        const before = view.state.doc.sliceString(sel.from - 1, sel.from);
        const after = view.state.doc.sliceString(sel.from, sel.from + 1);
        if (AUTO_CLOSE_PAIRS[before] === after) {
          view.dispatch({
            changes: { from: sel.from - 1, to: sel.from + 1, insert: '' },
            selection: { anchor: sel.from - 1 },
          });
          return true;
        }
        return false;
      },
    },
  ]);

  return [inputExt, backspaceExt];
}

function buildLinearTheme(isDark: boolean) {
  const baseTheme = EditorView.theme(
    {
      '&': {
        height: '100%',
        backgroundColor: 'var(--bg-canvas)',
        color: 'var(--text-primary)',
        fontFamily: 'var(--font-mono)',
        fontSize: '12.5px',
      },
      '.cm-scroller': {
        overflow: 'auto',
        fontFamily: 'var(--font-mono)',
      },
      '.cm-content': {
        caretColor: 'var(--accent)',
        padding: '8px 0',
      },
      '.cm-gutters': {
        backgroundColor: 'var(--bg-sidebar)',
        color: 'var(--text-tertiary)',
        borderRight: '1px solid var(--border-subtle)',
      },
      '.cm-activeLineGutter': {
        backgroundColor: 'var(--bg-surface-hover)',
        color: 'var(--text-primary)',
      },
      '.cm-activeLine': {
        backgroundColor: 'color-mix(in srgb, var(--text) 4%, transparent)',
      },
      '.cm-selectionBackground, ::selection': {
        backgroundColor: 'var(--accent-soft) !important',
      },
      '.cm-matchingBracket': {
        backgroundColor: 'var(--accent-soft)',
        outline: '1px solid var(--accent)',
        borderRadius: '2px',
      },
      '.cm-panels': {
        backgroundColor: 'var(--bg-sidebar)',
        color: 'var(--text-primary)',
        borderColor: 'var(--border-subtle)',
      },
      '.cm-panels.cm-panels-top': {
        borderBottom: '1px solid var(--border-subtle)',
      },
      '.cm-search': {
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '6px',
        padding: '6px 10px',
        fontFamily: 'var(--font-sans)',
        fontSize: '12px',
      },
      '.cm-search input.cm-textfield': {
        backgroundColor: 'var(--bg-surface)',
        color: 'var(--text-primary)',
        border: '1px solid var(--border-subtle)',
        borderRadius: '5px',
        padding: '3px 8px',
        fontSize: '12px',
        outline: 'none',
      },
      '.cm-search input.cm-textfield:focus': {
        borderColor: 'var(--accent)',
      },
      '.cm-search button.cm-button': {
        backgroundImage: 'none',
        backgroundColor: 'var(--bg-surface)',
        color: 'var(--text-primary)',
        border: '1px solid var(--border-subtle)',
        borderRadius: '5px',
        padding: '2px 8px',
        fontSize: '11.5px',
        cursor: 'pointer',
      },
      '.cm-search button.cm-button:hover': {
        backgroundColor: 'var(--bg-surface-hover)',
        borderColor: 'var(--border-strong)',
      },
      '.cm-search label': {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        color: 'var(--text-secondary)',
        fontSize: '11.5px',
      },
      '.cm-search button[name="close"]': {
        color: 'var(--text-secondary)',
        cursor: 'pointer',
      },
    },
    { dark: isDark }
  );

  const highlight = HighlightStyle.define([
    { tag: tags.propertyName, color: 'var(--accent)' },
    { tag: tags.string, color: 'var(--success)' },
    { tag: tags.number, color: 'var(--warning)' },
    { tag: tags.bool, color: 'var(--danger)' },
    { tag: tags.null, color: 'var(--text-muted)' },
    { tag: tags.punctuation, color: 'var(--text-tertiary)' },
  ]);

  return [baseTheme, syntaxHighlighting(highlight)];
}

export function JsonEditorPane() {
  const jsonText = useEditorStore((s) => s.jsonText);
  const savedJsonText = useEditorStore((s) => s.savedJsonText);
  const deckKey = useEditorStore((s) => s.deckKey);
  const assets = useEditorStore((s) => s.assets);
  const setJsonText = useEditorStore((s) => s.setJsonText);
  const resolvedTheme = useSettingsStore((s) => s.resolvedTheme);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const assetsRef = useRef<string[]>(assets);
  assetsRef.current = assets;

  const [cursor, setCursor] = useState({ line: 1, column: 1, offset: 0 });
  const [diagExpanded, setDiagExpanded] = useState(true);
  const [rightTab, setRightTab] = useState<'preview' | 'assets'>('preview');

  const assetsMap = useMemo(() => new Map(assets.map((a) => [a, true])), [assets]);

  const validation = useMemo(() => {
    const res = validateDeckJson(jsonText, { assetsMap }) as {
      ok?: boolean;
      deck?: Deck | null;
      syntaxError?: { line: number; column: number; message: string } | null;
      diagnostics?: Array<{ level?: string; line?: number; column?: number; message: string }>;
    };
    const diagnostics: JsonDiagItem[] = (res.diagnostics || []).map((d) => ({
      severity: d.level === 'warning' ? 'warning' : 'error',
      line: d.line || 1,
      column: d.column || 1,
      message: d.message,
    }));
    return {
      deck: res.deck ?? null,
      syntaxError: res.syntaxError ?? null,
      diagnostics,
    };
  }, [jsonText, assetsMap]);

  const diagnostics = validation.diagnostics;

  // Giữ bản xem trước hợp lệ gần nhất khi người dùng đang gõ dở (JSON bị lỗi cú pháp)
  const lastValidPreviewRef = useRef<{
    item: DeckItem | null;
    itemIndex: number;
    totalItems: number;
    deckKind?: string;
  }>({
    item: null,
    itemIndex: -1,
    totalItems: 0,
  });

  const previewState = useMemo(() => {
    if (validation.deck && Array.isArray(validation.deck.items)) {
      const items = validation.deck.items;
      const idx = findItemIndexAtOffset(jsonText, cursor.offset);
      const item = idx >= 0 && idx < items.length ? items[idx] : null;
      const snapshot = {
        item,
        itemIndex: idx,
        totalItems: items.length,
        deckKind: validation.deck.meta?.kind,
      };
      lastValidPreviewRef.current = snapshot;
      return { ...snapshot, isStale: false };
    }
    return {
      ...lastValidPreviewRef.current,
      isStale: true,
    };
  }, [validation.deck, jsonText, cursor.offset]);

  const jumpToLineCol = useCallback((lineNum: number, colNum = 1) => {
    const view = viewRef.current;
    if (!view) return;
    const safeLine = Math.max(1, Math.min(lineNum, view.state.doc.lines));
    const line = view.state.doc.line(safeLine);
    const maxColOffset = line.to - line.from;
    const colOffset = Math.max(0, Math.min(colNum - 1, maxColOffset));
    const pos = line.from + colOffset;
    view.dispatch({
      selection: { anchor: pos },
      effects: EditorView.scrollIntoView(pos, { y: 'center' }),
    });
    view.focus();
  }, []);

  const handleFormat = useCallback(() => {
    const view = viewRef.current;
    if (!view) return;
    const curText = view.state.doc.toString();
    const res = formatDeckJson(curText) as {
      ok: boolean;
      text?: string;
      syntaxError?: { line: number; column: number; message: string };
    };
    if (!res.ok || typeof res.text !== 'string') {
      const line = res.syntaxError?.line ?? 1;
      const col = res.syntaxError?.column ?? 1;
      toast.error(`Không thể định dạng vì JSON lỗi ở dòng ${line}, cột ${col}.`);
      jumpToLineCol(line, col);
      return;
    }
    if (res.text === curText) {
      toast.info('JSON đã ở định dạng chuẩn.');
      return;
    }
    const prevAnchor = Math.min(view.state.selection.main.anchor, res.text.length);
    view.dispatch({
      changes: { from: 0, to: curText.length, insert: res.text },
      selection: { anchor: prevAnchor },
    });
    view.focus();
    toast.success('Đã định dạng JSON.');
  }, [jumpToLineCol]);

  const handleFormatRef = useRef(handleFormat);
  handleFormatRef.current = handleFormat;

  const handleInsertTemplate = useCallback(
    (itemType: string) => {
      const view = viewRef.current;
      if (!view) return;
      const curText = view.state.doc.toString();
      const res = insertItemTemplateIntoJson(curText, itemType);
      if (!res.ok) {
        toast.error(res.message);
        jumpToLineCol(res.line, res.column);
        return;
      }
      view.dispatch({
        changes: { from: 0, to: curText.length, insert: res.text },
        selection: { anchor: res.cursorOffset },
        effects: EditorView.scrollIntoView(res.cursorOffset, { y: 'center' }),
      });
      view.focus();
      setRightTab('preview');
      toast.success(`Đã chèn câu mẫu #${res.insertedIndex + 1}.`);
    },
    [jumpToLineCol]
  );

  const handleCopyJson = useCallback(async () => {
    const text = viewRef.current ? viewRef.current.state.doc.toString() : jsonText;
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Đã sao chép toàn bộ JSON.');
    } catch {
      toast.error('Không sao chép được vào clipboard.');
    }
  }, [jsonText]);

  const handleRevertToSaved = useCallback(async () => {
    const view = viewRef.current;
    const curText = view ? view.state.doc.toString() : jsonText;
    if (curText === savedJsonText) return;

    const ok = await confirmAction({
      title: 'Khôi phục JSON về bản đã lưu?',
      description:
        'Toàn bộ thay đổi chưa lưu trong trình soạn thảo JSON sẽ được hoàn nguyên về bản đã lưu gần nhất (bạn vẫn có thể bấm Ctrl+Z nếu đổi ý).',
      confirmLabel: 'Khôi phục',
      destructive: true,
    });
    if (!ok) return;

    if (view) {
      view.dispatch({
        changes: { from: 0, to: curText.length, insert: savedJsonText },
        selection: { anchor: 0 },
      });
      view.focus();
    } else {
      setJsonText(savedJsonText);
    }
    toast.info('Đã khôi phục JSON về bản đã lưu gần nhất.');
  }, [jsonText, savedJsonText, setJsonText]);

  const handleOpenSearch = useCallback(() => {
    const view = viewRef.current;
    if (!view) return;
    openSearchPanel(view);
  }, []);

  useEffect(() => {
    if (!containerRef.current) return;

    const jsonLinter = linter((view) => {
      const text = view.state.doc.toString();
      const map = new Map(assetsRef.current.map((a) => [a, true]));
      const res = validateDeckJson(text, { assetsMap: map }) as {
        diagnostics?: Array<{ level?: string; line?: number; message: string }>;
      };
      const diags: Diagnostic[] = [];
      for (const d of res.diagnostics || []) {
        const safeLine = Math.max(1, Math.min(d.line || 1, view.state.doc.lines));
        const lineObj = view.state.doc.line(safeLine);
        diags.push({
          from: lineObj.from,
          to: lineObj.to,
          severity: d.level === 'warning' ? 'warning' : 'error',
          message: d.message,
        });
      }
      return diags;
    });

    const formatKeymap = keymap.of([
      {
        key: 'Shift-Alt-f',
        run: () => {
          handleFormatRef.current();
          return true;
        },
      },
    ]);

    const state = EditorState.create({
      doc: jsonText,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        foldGutter(),
        lintGutter(),
        bracketMatching(),
        indentOnInput(),
        highlightSelectionMatches(),
        search({ top: true }),
        json(),
        jsonLinter,
        ...buildAutoCloseExtension(),
        formatKeymap,
        keymap.of([...defaultKeymap, ...historyKeymap, ...foldKeymap, ...searchKeymap]),
        ...buildLinearTheme(resolvedTheme === 'dark'),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            setJsonText(update.state.doc.toString());
          }
          if (update.selectionSet || update.docChanged) {
            const head = update.state.selection.main.head;
            const lineObj = update.state.doc.lineAt(head);
            setCursor({
              line: lineObj.number,
              column: head - lineObj.from + 1,
              offset: head,
            });
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent: containerRef.current });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Recreate editor when theme switches
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedTheme]);

  // Sync external jsonText updates (e.g. switchMode / revertJsonToValidDeck)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const cur = view.state.doc.toString();
    if (cur !== jsonText) {
      view.dispatch({
        changes: { from: 0, to: cur.length, insert: jsonText },
      });
    }
  }, [jsonText]);

  const insertAtCursor = useCallback((snippet: string) => {
    const view = viewRef.current;
    if (!view) return;
    const { from, to } = view.state.selection.main;
    view.dispatch({
      changes: { from, to, insert: snippet },
      selection: { anchor: from + snippet.length },
    });
    view.focus();
  }, []);

  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warningCount = diagnostics.filter((d) => d.severity === 'warning').length;
  const itemCount = validation.deck?.items?.length ?? null;
  const canRevert = jsonText !== savedJsonText;

  return (
    <Group orientation="horizontal" className="h-full w-full">
      {/* Left: Toolbar + CodeMirror 6 + Diagnostics bar */}
      <Panel defaultSize="68%" minSize="45%" className="flex flex-col">
        {/* JSON Editor Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-3 py-1.5 select-none">
          <div className="flex items-center gap-2.5 text-[11.5px]">
            {errorCount > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setDiagExpanded(true);
                  const firstErr = diagnostics.find((d) => d.severity === 'error') ?? diagnostics[0];
                  if (firstErr) jumpToLineCol(firstErr.line, firstErr.column);
                }}
                className="inline-flex items-center gap-1 rounded-[4px] bg-[var(--danger)]/15 px-1.5 py-0.5 font-medium text-[var(--danger)] hover:bg-[var(--danger)]/25 cursor-pointer"
                title="Bấm để nhảy tới lỗi đầu tiên"
              >
                <AlertCircle className="h-3 w-3" strokeWidth={2} />
                <span>{errorCount} lỗi</span>
              </button>
            ) : warningCount > 0 ? (
              <button
                type="button"
                onClick={() => setDiagExpanded((v) => !v)}
                className="inline-flex items-center gap-1 rounded-[4px] bg-[var(--warning)]/15 px-1.5 py-0.5 font-medium text-[var(--warning)] hover:bg-[var(--warning)]/25 cursor-pointer"
              >
                <AlertTriangle className="h-3 w-3" strokeWidth={2} />
                <span>{warningCount} cảnh báo</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-[4px] bg-[var(--success)]/12 px-1.5 py-0.5 font-medium text-[var(--success)]">
                <CheckCircle2 className="h-3 w-3" strokeWidth={2} />
                <span>Hợp lệ</span>
              </span>
            )}

            <span className="tabular-nums font-mono text-[var(--text-secondary)]">
              Dòng {cursor.line}, Cột {cursor.column}
            </span>

            {itemCount !== null && (
              <span className="tabular-nums text-[var(--text-tertiary)]">
                · {itemCount} câu
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleOpenSearch}
              title="Tìm kiếm & Thay thế (Ctrl+F / Ctrl+H)"
            >
              <Search className="h-3.5 w-3.5" strokeWidth={1.6} />
              <span>Tìm / Thay thế</span>
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={handleFormat}
              title="Định dạng JSON chuẩn 2 dấu cách (Shift+Alt+F)"
            >
              <Wand2 className="h-3.5 w-3.5" strokeWidth={1.6} />
              <span>Định dạng</span>
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="secondary" size="sm" title="Chèn câu hỏi mẫu mới vào mảng items">
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.8} />
                  <span>Chèn mẫu</span>
                  <ChevronDown className="h-3 w-3 text-[var(--text-tertiary)]" strokeWidth={1.8} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {JSON_ITEM_TEMPLATES.map((tpl) => (
                  <DropdownMenuItem
                    key={tpl.id}
                    onSelect={() => handleInsertTemplate(tpl.id)}
                  >
                    <span className="font-mono text-[11px] text-[var(--text-tertiary)] w-[72px]">
                      {tpl.id}
                    </span>
                    <span>{tpl.label}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => void handleCopyJson()}
              title="Sao chép toàn bộ JSON"
            >
              <Copy className="h-3.5 w-3.5" strokeWidth={1.6} />
              <span className="hidden xl:inline">Sao chép</span>
            </Button>

            <Button
              variant="ghost"
              size="sm"
              disabled={!canRevert}
              onClick={() => void handleRevertToSaved()}
              title="Khôi phục JSON về bản đã lưu gần nhất"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.6} />
              <span className="hidden xl:inline">Khôi phục</span>
            </Button>
          </div>
        </div>

        {/* CodeMirror container */}
        <div ref={containerRef} className="min-h-0 flex-1 overflow-hidden select-text" />

        {/* Bottom Diagnostic Bar */}
        <div className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] text-[12px]">
          {diagnostics.length === 0 ? (
            <div className="flex items-center gap-1.5 px-3 py-1.5 text-[var(--success)]">
              <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.8} />
              <span>JSON hợp lệ — không có lỗi cấu trúc</span>
            </div>
          ) : (
            <div>
              <button
                type="button"
                onClick={() => setDiagExpanded((v) => !v)}
                className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-[var(--bg-surface-hover)]/60 cursor-pointer"
              >
                <div className="flex items-center gap-2 text-[11.5px] font-medium text-[var(--text-secondary)]">
                  {diagExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                  <span>Kiểm tra cú pháp & cấu trúc</span>
                  {errorCount > 0 && (
                    <span className="text-[var(--danger)]">{errorCount} lỗi</span>
                  )}
                  {warningCount > 0 && (
                    <span className="text-[var(--warning)]">{warningCount} cảnh báo</span>
                  )}
                </div>
                <span className="text-[11px] text-[var(--text-tertiary)]">
                  Bấm vào dòng lỗi để nhảy tới vị trí
                </span>
              </button>

              {diagExpanded && (
                <div className="max-h-[140px] overflow-y-auto border-t border-[var(--border-subtle)] px-2 py-1 space-y-0.5">
                  {diagnostics.slice(0, 50).map((d, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => jumpToLineCol(d.line, d.column)}
                      className="flex w-full items-center gap-2 rounded-[4px] px-1.5 py-0.5 text-left hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                    >
                      {d.severity === 'error' ? (
                        <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[var(--danger)]" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--warning)]" />
                      )}
                      <span className="tabular-nums shrink-0 font-mono text-[11px] text-[var(--text-tertiary)]">
                        Dòng {d.line}:{d.column}
                      </span>
                      <span className="truncate text-[var(--text-primary)]">{d.message}</span>
                    </button>
                  ))}
                  {diagnostics.length > 50 && (
                    <div className="px-2 py-0.5 text-[11px] text-[var(--text-tertiary)]">
                      … và {diagnostics.length - 50} mục khác.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </Panel>

      <Separator className="w-[1px] bg-[var(--border-subtle)] hover:bg-[var(--accent)] transition-colors cursor-col-resize" />

      {/* Right: Preview | Asset Manager tabs */}
      <Panel defaultSize="32%" minSize="22%" className="flex flex-col bg-[var(--bg-sidebar)]">
        <div className="flex h-[38px] shrink-0 items-center gap-1 border-b border-[var(--border-subtle)] px-2 select-none">
          <button
            type="button"
            onClick={() => setRightTab('preview')}
            className={cn(
              'flex h-[26px] flex-1 items-center justify-center gap-1.5 rounded-[5px] text-[12px] cursor-pointer',
              rightTab === 'preview'
                ? 'bg-[var(--bg-surface-hover)] font-medium text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <Eye className="h-3.5 w-3.5" strokeWidth={1.6} />
            <span>Xem trước</span>
          </button>
          <button
            type="button"
            onClick={() => setRightTab('assets')}
            className={cn(
              'flex h-[26px] flex-1 items-center justify-center gap-1.5 rounded-[5px] text-[12px] cursor-pointer',
              rightTab === 'assets'
                ? 'bg-[var(--bg-surface-hover)] font-medium text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <ImageIcon className="h-3.5 w-3.5" strokeWidth={1.6} />
            <span>Hình ảnh ({assets.length})</span>
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-hidden">
          {rightTab === 'preview' ? (
            <JsonItemPreview
              item={previewState.item}
              itemIndex={previewState.itemIndex}
              totalItems={previewState.totalItems}
              deckKey={deckKey}
              deckKind={previewState.deckKind}
              isStale={previewState.isStale}
            />
          ) : (
            <AssetManagerPanel onInsertAtCursor={insertAtCursor} />
          )}
        </div>
      </Panel>
    </Group>
  );
}
