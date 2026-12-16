import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Group, Panel, Separator } from 'react-resizable-panels';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { foldGutter, foldKeymap, HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { json } from '@codemirror/lang-json';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { linter, lintGutter, type Diagnostic } from '@codemirror/lint';
import { tags } from '@lezer/highlight';
import { AlertCircle, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { validateDeckJson } from '../../../views/editor/jsonvalidate.js';
import { useEditorStore } from '@/stores/useEditorStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { AssetManagerPanel } from '@/features/editor/AssetManagerPanel';

interface JsonDiagItem {
  severity: 'error' | 'warning';
  line: number;
  message: string;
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
        backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.03)',
      },
      '.cm-selectionBackground, ::selection': {
        backgroundColor: 'var(--accent-soft) !important',
      },
    },
    { dark: isDark }
  );

  const highlight = HighlightStyle.define([
    { tag: tags.propertyName, color: isDark ? '#93C5FD' : '#2563EB' },
    { tag: tags.string, color: isDark ? '#86EFAC' : '#15803D' },
    { tag: tags.number, color: isDark ? '#FDBA74' : '#C2410C' },
    { tag: tags.bool, color: isDark ? '#C4B5FD' : '#7C3AED' },
    { tag: tags.null, color: isDark ? '#94A3B8' : '#64748B' },
    { tag: tags.punctuation, color: isDark ? '#64748B' : '#94A3B8' },
  ]);

  return [baseTheme, syntaxHighlighting(highlight)];
}

export function JsonEditorPane() {
  const jsonText = useEditorStore((s) => s.jsonText);
  const assets = useEditorStore((s) => s.assets);
  const setJsonText = useEditorStore((s) => s.setJsonText);
  const resolvedTheme = useSettingsStore((s) => s.resolvedTheme);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const assetsRef = useRef<string[]>(assets);
  assetsRef.current = assets;

  const diagnostics = useMemo<JsonDiagItem[]>(() => {
    const res = validateDeckJson(jsonText, assets) as {
      diagnostics?: Array<{ level?: string; line?: number; message: string }>;
    };
    return (res.diagnostics || []).map((d) => ({
      severity: d.level === 'warning' ? 'warning' : 'error',
      line: d.line || 1,
      message: d.message,
    }));
  }, [jsonText, assets]);

  useEffect(() => {
    if (!containerRef.current) return;

    const jsonLinter = linter((view) => {
      const text = view.state.doc.toString();
      const res = validateDeckJson(text, assetsRef.current) as {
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

    const state = EditorState.create({
      doc: jsonText,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        foldGutter(),
        lintGutter(),
        highlightSelectionMatches(),
        json(),
        jsonLinter,
        keymap.of([...defaultKeymap, ...historyKeymap, ...foldKeymap, ...searchKeymap]),
        ...buildLinearTheme(resolvedTheme === 'dark'),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            setJsonText(update.state.doc.toString());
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

  // Sync external jsonText updates (e.g. revert)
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

  const jumpToLine = useCallback((lineNum: number) => {
    const view = viewRef.current;
    if (!view) return;
    const safeLine = Math.max(1, Math.min(lineNum, view.state.doc.lines));
    const line = view.state.doc.line(safeLine);
    view.dispatch({
      selection: { anchor: line.from },
      scrollIntoView: true,
    });
    view.focus();
  }, []);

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

  return (
    <Group orientation="horizontal" className="h-full w-full">
      {/* Left: CodeMirror 6 + Diagnostics bar */}
      <Panel defaultSize="72%" minSize="45%" className="flex flex-col">
        <div ref={containerRef} className="min-h-0 flex-1 overflow-hidden select-text" />

        {/* Bottom Diagnostic Bar */}
        <div className="max-h-[120px] shrink-0 overflow-y-auto border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-3 py-1.5 text-[12px]">
          {diagnostics.length === 0 ? (
            <div className="flex items-center gap-1.5 text-[var(--success)]">
              <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.8} />
              <span>JSON hợp lệ — không có lỗi cấu trúc</span>
            </div>
          ) : (
            <div className="space-y-1">
              <div className="flex items-center gap-3 text-[11px] font-medium text-[var(--text-secondary)]">
                {errorCount > 0 && (
                  <span className="text-[var(--danger)]">{errorCount} lỗi</span>
                )}
                {warningCount > 0 && (
                  <span className="text-[var(--warning)]">{warningCount} cảnh báo</span>
                )}
              </div>
              {diagnostics.slice(0, 8).map((d, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => jumpToLine(d.line)}
                  className="flex w-full items-center gap-2 rounded-[4px] px-1.5 py-0.5 text-left hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                >
                  {d.severity === 'error' ? (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[var(--danger)]" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--warning)]" />
                  )}
                  <span className="tabular-nums font-mono text-[11px] text-[var(--text-tertiary)]">
                    Dòng {d.line}
                  </span>
                  <span className="truncate text-[var(--text-primary)]">{d.message}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </Panel>

      <Separator className="w-[1px] bg-[var(--border-subtle)] hover:bg-[var(--accent)] transition-colors cursor-col-resize" />

      {/* Right: Asset Manager */}
      <Panel defaultSize="28%" minSize="20%">
        <AssetManagerPanel onInsertAtCursor={insertAtCursor} />
      </Panel>
    </Group>
  );
}
