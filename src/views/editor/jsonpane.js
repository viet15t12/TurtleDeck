// src/views/editor/jsonpane.js — Trình soạn thảo JSON trực tiếp kèm kiểm tra cú pháp & quản trị hình ảnh
import { h, fileName } from '../dom.js';
import { imageRefs, unusedAssets } from '../../core/deckmodel.js';
import {
  validateDeckJson,
  formatDeckJson,
  deckToJsonString,
  offsetToLineCol,
  lineColToOffset,
} from './jsonvalidate.js';

export function createJsonPane({
  container,
  deckKey,
  getDeck,
  getAssets,
  onDirtyChange,
  onAddImages,
  onUploadFile,
  onRemoveAsset,
  onRemoveUnusedAssets,
  showToast,
}) {
  let lastSyncedText = '';
  let lastValidation = null;
  let debounceTimer = null;
  let diagnosticsExpanded = true;
  let assetsPanelOpen = typeof window === 'undefined' ? true : window.innerWidth >= 1024;
  let assetSearch = '';

  const toolbarHost = h('div', { class: 'json-pane-toolbar' });
  const gutterEl = h('div', { class: 'json-gutter', 'aria-hidden': 'true' });
  const textareaEl = h('textarea', {
    class: 'json-textarea',
    spellcheck: 'false',
    autocomplete: 'off',
    autocapitalize: 'off',
    autocorrect: 'off',
    wrap: 'off',
    'aria-label': 'Trình soạn thảo JSON bộ thẻ',
  });
  const diagnosticsHost = h('div', { class: 'json-diagnostics' });
  const assetsColEl = h('aside', { class: 'json-assets-col' });

  const codeWrapEl = h('div', { class: 'json-code-wrap' }, gutterEl, textareaEl);
  const editorColEl = h('div', { class: 'json-editor-col' }, codeWrapEl, diagnosticsHost);
  const bodyEl = h('div', { class: 'json-pane-body' }, editorColEl, assetsColEl);

  container.replaceChildren(toolbarHost, bodyEl);

  let cursorLine = 1;
  let cursorCol = 1;

  function getAssetsMap() {
    const list = getAssets ? getAssets() : [];
    return new Map(list.map(a => [a.name, a]));
  }

  function updateCursorInfo() {
    const pos = typeof textareaEl.selectionStart === 'number' ? textareaEl.selectionStart : 0;
    const lc = offsetToLineCol(textareaEl.value, pos);
    cursorLine = lc.line;
    cursorCol = lc.column;
    const posEl = toolbarHost.querySelector('.json-cursor-pos');
    if (posEl) posEl.textContent = `Dòng ${cursorLine}, Cột ${cursorCol}`;
  }

  function renderGutter() {
    const lines = textareaEl.value.split('\n').length;
    const errorLines = new Set();
    const warnLines = new Set();
    if (lastValidation?.diagnostics) {
      for (const d of lastValidation.diagnostics) {
        if (!d.line) continue;
        if (d.level === 'error') errorLines.add(d.line);
        else warnLines.add(d.line);
      }
    }
    const frag = document.createDocumentFragment();
    for (let i = 1; i <= lines; i++) {
      const div = document.createElement('div');
      div.className = 'json-gutter-line'
        + (errorLines.has(i) ? ' is-error' : (warnLines.has(i) ? ' is-warn' : ''));
      div.textContent = String(i);
      frag.appendChild(div);
    }
    gutterEl.replaceChildren(frag);
    gutterEl.scrollTop = textareaEl.scrollTop;
  }

  function jumpToLine(line, column = 1) {
    const src = textareaEl.value;
    const offset = lineColToOffset(src, line, column);
    textareaEl.focus();
    try {
      textareaEl.setSelectionRange(offset, offset);
    } catch {
      // Bỏ qua nếu trình duyệt không hỗ trợ
    }
    const lineHeight = parseFloat(getComputedStyle(textareaEl).lineHeight) || 20;
    const targetTop = Math.max(0, (Math.max(1, line) - 4) * lineHeight);
    textareaEl.scrollTop = targetTop;
    gutterEl.scrollTop = targetTop;
    updateCursorInfo();
  }

  function insertAtCursor(snippet) {
    const start = typeof textareaEl.selectionStart === 'number' ? textareaEl.selectionStart : textareaEl.value.length;
    const end = typeof textareaEl.selectionEnd === 'number' ? textareaEl.selectionEnd : start;
    const val = textareaEl.value;
    textareaEl.value = val.slice(0, start) + snippet + val.slice(end);
    const nextPos = start + snippet.length;
    textareaEl.focus();
    try {
      textareaEl.setSelectionRange(nextPos, nextPos);
    } catch {
      // Bỏ qua
    }
    handleTextInput();
  }

  function insertAssetPath(relPath) {
    const start = typeof textareaEl.selectionStart === 'number' ? textareaEl.selectionStart : textareaEl.value.length;
    const end = typeof textareaEl.selectionEnd === 'number' ? textareaEl.selectionEnd : start;
    const beforeChar = start > 0 ? textareaEl.value[start - 1] : '';
    const afterChar = end < textareaEl.value.length ? textareaEl.value[end] : '';
    const insideQuotes = beforeChar === '"' || afterChar === '"';
    insertAtCursor(insideQuotes ? relPath : JSON.stringify(relPath));
    if (showToast) showToast(`Đã chèn đường dẫn "${relPath}".`);
  }

  function insertAssetMarkdown(relPath) {
    const alt = fileName(relPath).replace(/\.[^.]+$/, '').replace(/["\\]/g, '');
    insertAtCursor(`![${alt}](${relPath})`);
    if (showToast) showToast(`Đã chèn Markdown ảnh "${fileName(relPath)}".`);
  }

  function renderToolbar() {
    const v = lastValidation;
    const assetsCount = (getAssets ? getAssets() : []).length;
    const itemCount = Array.isArray(v?.deck?.items) ? v.deck.items.length : null;
    const modified = textareaEl.value !== lastSyncedText;

    let statusBadge;
    if (!v) {
      statusBadge = h('span', { class: 'json-status-pill' }, 'Đang kiểm tra…');
    } else if (v.syntaxError) {
      statusBadge = h('button', {
        type: 'button',
        class: 'json-status-pill error',
        title: 'Bấm để nhảy tới dòng lỗi cú pháp',
        onclick: () => {
          diagnosticsExpanded = true;
          renderDiagnostics();
          jumpToLine(v.syntaxError.line, v.syntaxError.column);
        },
      }, `✕ Lỗi cú pháp (dòng ${v.syntaxError.line})`);
    } else if (v.errorCount > 0) {
      statusBadge = h('button', {
        type: 'button',
        class: 'json-status-pill error',
        title: 'Bấm để mở/thu gọn danh sách lỗi',
        onclick: () => {
          diagnosticsExpanded = !diagnosticsExpanded;
          renderDiagnostics();
        },
      }, `✕ ${v.errorCount} lỗi${v.warningCount ? ` · ${v.warningCount} cảnh báo` : ''}`);
    } else if (v.warningCount > 0) {
      statusBadge = h('button', {
        type: 'button',
        class: 'json-status-pill warn',
        title: 'Bấm để mở/thu gọn cảnh báo',
        onclick: () => {
          diagnosticsExpanded = !diagnosticsExpanded;
          renderDiagnostics();
        },
      }, `⚠ Hợp lệ · ${v.warningCount} cảnh báo`);
    } else {
      statusBadge = h('span', { class: 'json-status-pill ok' }, '✓ JSON hợp lệ');
    }

    toolbarHost.replaceChildren(
      h('div', { class: 'json-toolbar-left' },
        statusBadge,
        h('span', { class: 'json-meta-info json-cursor-pos' }, `Dòng ${cursorLine}, Cột ${cursorCol}`),
        itemCount !== null ? h('span', { class: 'json-meta-info' }, `${itemCount} mục`) : null),
      h('div', { class: 'json-toolbar-right' },
        h('button', {
          type: 'button',
          class: 'ux-btn ghost sm',
          title: 'Định dạng lại JSON chuẩn (2 dấu cách)',
          onclick: () => {
            const formatted = formatDeckJson(textareaEl.value);
            if (!formatted.ok) {
              if (showToast) {
                showToast(`Không thể định dạng do lỗi cú pháp ở dòng ${formatted.syntaxError.line}.`);
              }
              jumpToLine(formatted.syntaxError.line, formatted.syntaxError.column);
              return;
            }
            if (formatted.text !== textareaEl.value) {
              textareaEl.value = formatted.text;
              handleTextInput();
            }
            if (showToast) showToast('Đã định dạng JSON.');
          },
        }, 'Định dạng'),
        h('button', {
          type: 'button',
          class: 'ux-btn ghost sm',
          title: 'Sao chép toàn bộ JSON vào clipboard',
          onclick: async () => {
            try {
              await navigator.clipboard.writeText(textareaEl.value);
              if (showToast) showToast('Đã sao chép JSON.');
            } catch {
              if (showToast) showToast('Không sao chép được vào clipboard.');
            }
          },
        }, 'Sao chép'),
        h('button', {
          type: 'button',
          class: 'ux-btn ghost sm',
          disabled: !modified,
          title: 'Khôi phục nội dung JSON về trạng thái bộ thẻ gần nhất',
          onclick: () => {
            textareaEl.value = lastSyncedText;
            validateNow();
            if (showToast) showToast('Đã khôi phục JSON về bản đồng bộ gần nhất.');
          },
        }, 'Khôi phục'),
        h('button', {
          type: 'button',
          class: `ux-btn sm ${assetsPanelOpen ? 'active-toggle' : 'ghost'}`,
          title: 'Ẩn/hiện bảng Quản trị hình ảnh',
          onclick: () => {
            assetsPanelOpen = !assetsPanelOpen;
            renderAssetsPanel();
            renderToolbar();
          },
        }, `🖼 Ảnh (${assetsCount})`))
    );
  }

  function renderDiagnostics() {
    const v = lastValidation;
    if (!v || (v.diagnostics.length === 0 && !v.syntaxError)) {
      diagnosticsHost.className = 'json-diagnostics is-clean';
      diagnosticsHost.replaceChildren(
        h('div', { class: 'json-diag-head' },
          h('span', { class: 'json-diag-title ok' }, '✓ Không có lỗi cú pháp hay cấu trúc'))
      );
      return;
    }

    const total = v.diagnostics.length;
    diagnosticsHost.className = `json-diagnostics ${diagnosticsExpanded ? 'expanded' : 'collapsed'}`;

    const head = h('div', {
      class: 'json-diag-head',
      onclick: () => {
        diagnosticsExpanded = !diagnosticsExpanded;
        renderDiagnostics();
      },
    },
      h('span', { class: 'json-diag-title' },
        `${diagnosticsExpanded ? '▾' : '▸'} Kiểm tra cú pháp & cấu trúc (${v.errorCount} lỗi, ${v.warningCount} cảnh báo)`),
      !v.canSwitchToVisual ? h('span', { class: 'json-diag-lock-note' }, 'Cần sửa lỗi cấu trúc trước khi chuyển sang chế độ Thủ công') : null);

    const list = diagnosticsExpanded ? h('div', { class: 'json-diag-list' },
      v.diagnostics.slice(0, 80).map(d => h('button', {
        type: 'button',
        class: `json-diag-row ${d.level}`,
        onclick: () => jumpToLine(d.line || 1, d.column || 1),
      },
        h('span', { class: `json-diag-badge ${d.level}` }, d.level === 'error' ? 'Lỗi' : 'Cảnh báo'),
        h('span', { class: 'json-diag-loc' }, d.column ? `Dòng ${d.line}:${d.column}` : `Dòng ${d.line || 1}`),
        h('span', { class: 'json-diag-msg' }, d.message))),
      total > 80 ? h('div', { class: 'json-diag-more muted' }, `… và ${total - 80} vấn đề khác.`) : null
    ) : null;

    diagnosticsHost.replaceChildren(head, list);
  }

  function renderAssetsPanel() {
    assetsColEl.classList.toggle('collapsed', !assetsPanelOpen);
    if (!assetsPanelOpen) {
      assetsColEl.replaceChildren();
      return;
    }

    const assetsList = getAssets ? getAssets() : [];
    const activeDeck = (lastValidation && lastValidation.deck && Array.isArray(lastValidation.deck.items))
      ? lastValidation.deck
      : (getDeck ? getDeck() : { items: [] });

    const assetsMap = new Map(assetsList.map(a => [a.name, a]));
    const unused = unusedAssets(activeDeck, assetsMap);

    const usageCount = new Map();
    for (const a of assetsList) usageCount.set(a.name, 0);
    for (const it of (activeDeck.items || [])) {
      if (!it || typeof it !== 'object') continue;
      for (const ref of imageRefs(it)) {
        if (usageCount.has(ref)) {
          usageCount.set(ref, usageCount.get(ref) + 1);
        }
      }
    }

    const q = assetSearch.trim().toLowerCase();
    const filtered = q
      ? assetsList.filter(a => a.name.toLowerCase().includes(q))
      : assetsList;

    const head = h('div', { class: 'json-assets-head' },
      h('span', { class: 'json-assets-title' }, `Quản trị hình ảnh (${assetsList.length})`),
      h('button', {
        type: 'button',
        class: 'ux-icon-btn',
        title: 'Đóng bảng ảnh',
        onclick: () => {
          assetsPanelOpen = false;
          renderAssetsPanel();
          renderToolbar();
        },
      }, '✕'));

    const actionsBar = h('div', { class: 'json-assets-actions' },
      h('button', {
        type: 'button',
        class: 'ux-btn primary sm',
        onclick: async () => {
          if (onAddImages) await onAddImages();
        },
      }, '+ Thêm ảnh…'),
      unused.length > 0 ? h('button', {
        type: 'button',
        class: 'ux-btn sm danger-hover',
        title: 'Xoá toàn bộ ảnh không được mục nào tham chiếu',
        onclick: async () => {
          if (onRemoveUnusedAssets) await onRemoveUnusedAssets(unused);
        },
      }, `Xoá dư (${unused.length})`) : null);

    const searchBox = assetsList.length > 5 ? h('input', {
      type: 'search',
      class: 'ux-input json-assets-search',
      placeholder: 'Lọc theo tên ảnh…',
      value: assetSearch,
      oninput: ev => {
        assetSearch = ev.target.value;
        renderAssetsListOnly();
      },
    }) : null;

    const listEl = h('div', { class: 'json-assets-list' });

    function renderAssetsListOnly() {
      const term = assetSearch.trim().toLowerCase();
      const items = term ? assetsList.filter(a => a.name.toLowerCase().includes(term)) : assetsList;

      if (items.length === 0) {
        listEl.replaceChildren(
          h('div', { class: 'json-assets-empty muted' },
            assetsList.length === 0
              ? 'Chưa có ảnh nào. Bấm "+ Thêm ảnh…" hoặc kéo thả file ảnh vào đây.'
              : 'Không tìm thấy ảnh khớp bộ lọc.')
        );
        return;
      }

      listEl.replaceChildren(
        ...items.map(asset => {
          const count = usageCount.get(asset.name) || 0;
          const isUnused = count === 0;
          const sizeKb = Math.max(1, Math.round((asset.size || 0) / 1024));

          return h('div', { class: `json-asset-item ${isUnused ? 'unused' : ''}` },
            h('div', { class: 'json-asset-thumb' },
              h('img', {
                src: `asset://${deckKey}/${asset.name}`,
                alt: fileName(asset.name),
                onerror: ev => { ev.target.style.display = 'none'; },
              })),
            h('div', { class: 'json-asset-body' },
              h('div', { class: 'json-asset-name', title: asset.name }, fileName(asset.name)),
              h('div', { class: 'json-asset-meta' },
                h('span', { class: 'muted' }, `${sizeKb} KB`),
                h('span', { class: `json-asset-usage ${isUnused ? 'warn' : 'ok'}` },
                  isUnused ? 'Không dùng' : `Dùng ở ${count} mục`)),
              h('div', { class: 'json-asset-btns' },
                h('button', {
                  type: 'button',
                  class: 'ux-btn sm',
                  title: `Chèn đường dẫn "${asset.name}" vào vị trí con trỏ JSON`,
                  onclick: () => insertAssetPath(asset.name),
                }, 'Chèn path'),
                h('button', {
                  type: 'button',
                  class: 'ux-btn ghost sm',
                  title: `Chèn Markdown ảnh vào vị trí con trỏ JSON`,
                  onclick: () => insertAssetMarkdown(asset.name),
                }, 'MD'),
                h('button', {
                  type: 'button',
                  class: 'ux-btn ghost sm',
                  title: `Sao chép "${asset.name}"`,
                  onclick: async () => {
                    try {
                      await navigator.clipboard.writeText(asset.name);
                      if (showToast) showToast(`Đã sao chép "${asset.name}".`);
                    } catch {
                      if (showToast) showToast('Không sao chép được.');
                    }
                  },
                }, 'Copy'),
                h('button', {
                  type: 'button',
                  class: 'ux-btn ghost sm danger-hover',
                  title: isUnused ? 'Xoá ảnh không dùng' : 'Ảnh đang được dùng — bấm để xoá khỏi gói bộ thẻ',
                  onclick: async () => {
                    if (!isUnused) {
                      const ok = window.confirm(`Ảnh "${fileName(asset.name)}" đang được dùng ở ${count} mục. Bạn vẫn muốn xoá?`);
                      if (!ok) return;
                    }
                    if (onRemoveAsset) await onRemoveAsset(asset.name);
                  },
                }, 'Xoá'))));
        })
      );
    }

    renderAssetsListOnly();
    assetsColEl.replaceChildren(head, actionsBar, searchBox, listEl);
  }

  // Hỗ trợ kéo thả ảnh trực tiếp vào bảng Quản trị hình ảnh
  assetsColEl.addEventListener('dragover', ev => {
    ev.preventDefault();
    assetsColEl.classList.add('drag-over');
  });
  assetsColEl.addEventListener('dragleave', () => {
    assetsColEl.classList.remove('drag-over');
  });
  assetsColEl.addEventListener('drop', async ev => {
    ev.preventDefault();
    assetsColEl.classList.remove('drag-over');
    if (!onUploadFile) return;
    const files = Array.from(ev.dataTransfer?.files || []).filter(f => f.type?.startsWith('image/'));
    if (files.length === 0) return;
    for (const f of files) {
      await onUploadFile(f);
    }
  });

  function validateNow() {
    lastValidation = validateDeckJson(textareaEl.value, { assetsMap: getAssetsMap() });
    if (lastValidation.syntaxError) {
      diagnosticsExpanded = true;
    }
    renderGutter();
    renderToolbar();
    renderDiagnostics();
    renderAssetsPanel();
    return lastValidation;
  }

  function handleTextInput() {
    updateCursorInfo();
    renderGutter();
    if (onDirtyChange) onDirtyChange();
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      validateNow();
    }, 180);
  }

  textareaEl.addEventListener('input', handleTextInput);
  textareaEl.addEventListener('scroll', () => {
    gutterEl.scrollTop = textareaEl.scrollTop;
  });
  textareaEl.addEventListener('keyup', updateCursorInfo);
  textareaEl.addEventListener('click', updateCursorInfo);
  textareaEl.addEventListener('keydown', ev => {
    // Hỗ trợ phím Tab / Shift+Tab thụt lề 2 dấu cách trong JSON
    if (ev.key === 'Tab') {
      ev.preventDefault();
      const start = textareaEl.selectionStart;
      const end = textareaEl.selectionEnd;
      const val = textareaEl.value;
      if (!ev.shiftKey) {
        textareaEl.value = val.slice(0, start) + '  ' + val.slice(end);
        textareaEl.setSelectionRange(start + 2, start + 2);
      } else {
        const lineStart = val.lastIndexOf('\n', start - 1) + 1;
        if (val.slice(lineStart, lineStart + 2) === '  ') {
          textareaEl.value = val.slice(0, lineStart) + val.slice(lineStart + 2);
          const nextPos = Math.max(lineStart, start - 2);
          textareaEl.setSelectionRange(nextPos, nextPos);
        }
      }
      handleTextInput();
    }
  });

  return {
    loadFromDeck(deck) {
      const jsonText = deckToJsonString(deck);
      lastSyncedText = jsonText;
      textareaEl.value = jsonText;
      cursorLine = 1;
      cursorCol = 1;
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      validateNow();
    },
    markSynced() {
      lastSyncedText = textareaEl.value;
      renderToolbar();
    },
    getText() {
      return textareaEl.value;
    },
    isModifiedFromDeck() {
      return textareaEl.value !== lastSyncedText;
    },
    validateNow,
    jumpToLine,
    refreshAssets() {
      validateNow();
    },
    focus() {
      textareaEl.focus();
    },
    isTextareaFocused() {
      return document.activeElement === textareaEl;
    },
    dispose() {
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
    },
  };
}

