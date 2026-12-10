// src/views/editor/jsonvalidate.js — Kiểm tra cú pháp JSON, cấu trúc bộ thẻ và định vị dòng lỗi
import { validateDeck } from '../../core/validate.js';
import { kindOf } from '../../core/deckkinds.js';

const isPlainObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);

export function offsetToLineCol(text, offset) {
  const safeOffset = Math.max(0, Math.min(Number(offset) || 0, text.length));
  let line = 1;
  let lastNl = -1;
  for (let i = 0; i < safeOffset; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
      lastNl = i;
    }
  }
  return { line, column: safeOffset - lastNl, offset: safeOffset };
}

export function lineColToOffset(text, line, column = 1) {
  const targetLine = Math.max(1, Number(line) || 1);
  const targetCol = Math.max(1, Number(column) || 1);
  let curLine = 1;
  let i = 0;
  while (i < text.length && curLine < targetLine) {
    if (text.charCodeAt(i) === 10) curLine++;
    i++;
  }
  return Math.min(text.length, i + targetCol - 1);
}

export function parseJsonSyntaxError(text, err) {
  const rawMsg = err?.message || String(err || 'Lỗi cú pháp JSON');
  const src = String(text ?? '');

  // Dạng Chromium / Node 20+: "... at position 123 (line 5 column 10)"
  const lineColMatch = /line\s+(\d+)\s+column\s+(\d+)/i.exec(rawMsg);
  if (lineColMatch) {
    const line = Number(lineColMatch[1]);
    const column = Number(lineColMatch[2]);
    return {
      message: rawMsg,
      line,
      column,
      offset: lineColToOffset(src, line, column),
    };
  }

  // Dạng V8 cũ: "... at position 123"
  const posMatch = /position\s+(\d+)/i.exec(rawMsg);
  if (posMatch) {
    const offset = Number(posMatch[1]);
    const lc = offsetToLineCol(src, offset);
    return {
      message: rawMsg,
      line: lc.line,
      column: lc.column,
      offset: lc.offset,
    };
  }

  // Dạng kết thúc sớm (Unexpected end of JSON input)
  if (/unexpected end/i.test(rawMsg)) {
    const lc = offsetToLineCol(src, src.length);
    return {
      message: rawMsg,
      line: lc.line,
      column: lc.column,
      offset: lc.offset,
    };
  }

  return {
    message: rawMsg,
    line: 1,
    column: 1,
    offset: 0,
  };
}

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function findItemLineInJson(text, itemId, itemIndex = -1) {
  const src = String(text ?? '');
  if (itemId) {
    const escaped = escapeRegExp(JSON.stringify(String(itemId)));
    const re = new RegExp(`"id"\\s*:\\s*${escaped}`);
    const m = re.exec(src);
    if (m) {
      return offsetToLineCol(src, m.index).line;
    }
  }
  if (itemIndex >= 0) {
    const itemsMatch = /"items"\s*:\s*\[/.exec(src);
    if (itemsMatch) {
      let depth = 0;
      let inStr = false;
      let esc = false;
      let count = -1;
      for (let i = itemsMatch.index + itemsMatch[0].length; i < src.length; i++) {
        const ch = src[i];
        if (inStr) {
          if (esc) { esc = false; continue; }
          if (ch === '\\') { esc = true; continue; }
          if (ch === '"') inStr = false;
          continue;
        }
        if (ch === '"') { inStr = true; continue; }
        if (ch === '{') {
          if (depth === 0) {
            count++;
            if (count === itemIndex) return offsetToLineCol(src, i).line;
          }
          depth++;
        } else if (ch === '}') {
          depth--;
        } else if (ch === ']' && depth === 0) {
          break;
        }
      }
    }
  }
  return 1;
}

export function deckToJsonString(deck) {
  return JSON.stringify(deck, null, 2);
}

export function formatDeckJson(text) {
  try {
    const parsed = JSON.parse(text);
    return { ok: true, text: JSON.stringify(parsed, null, 2), deck: parsed };
  } catch (err) {
    return { ok: false, syntaxError: parseJsonSyntaxError(text, err) };
  }
}

export function normalizeDeckFromJson(parsed) {
  const clone = JSON.parse(JSON.stringify(parsed));
  clone.meta = {
    ...(isPlainObj(clone.meta) ? clone.meta : {}),
    kind: kindOf(clone),
  };
  if (!Array.isArray(clone.items)) {
    clone.items = [];
  }
  return clone;
}

export function validateDeckJson(text, { assetsMap } = {}) {
  const src = String(text ?? '');
  let parsed;
  try {
    parsed = JSON.parse(src);
  } catch (err) {
    const syntaxError = parseJsonSyntaxError(src, err);
    const msg = `Lỗi cú pháp JSON (dòng ${syntaxError.line}, cột ${syntaxError.column}): ${syntaxError.message}`;
    return {
      ok: false,
      syntaxError,
      canSwitchToVisual: false,
      switchBlockReason: msg,
      deck: null,
      errors: [msg],
      warnings: [],
      itemIssues: [],
      diagnostics: [{
        level: 'error',
        scope: 'syntax',
        message: syntaxError.message,
        line: syntaxError.line,
        column: syntaxError.column,
      }],
      errorCount: 1,
      warningCount: 0,
    };
  }

  const res = validateDeck(parsed, { assets: assetsMap });
  const diagnostics = [];

  for (const msg of res.errors) {
    let line = 1;
    if (/meta/i.test(msg)) {
      const m = /"meta"\s*:/.exec(src);
      if (m) line = offsetToLineCol(src, m.index).line;
    } else if (/items/i.test(msg)) {
      const m = /"items"\s*:/.exec(src);
      if (m) line = offsetToLineCol(src, m.index).line;
    }
    diagnostics.push({ level: 'error', scope: 'deck', message: msg, line });
  }

  for (const msg of res.warnings) {
    let line = 1;
    if (/meta/i.test(msg)) {
      const m = /"meta"\s*:/.exec(src);
      if (m) line = offsetToLineCol(src, m.index).line;
    }
    diagnostics.push({ level: 'warn', scope: 'deck', message: msg, line });
  }

  for (const entry of res.items) {
    if (!entry.issues || entry.issues.length === 0) continue;
    const line = findItemLineInJson(src, entry.id, entry.index);
    for (const iss of entry.issues) {
      diagnostics.push({
        level: iss.level === 'warn' ? 'warn' : 'error',
        scope: 'item',
        itemIndex: entry.index,
        itemId: entry.id,
        field: iss.field,
        message: `Mục #${entry.index + 1}${entry.id ? ` (${entry.id})` : ''}: ${iss.msg}`,
        line,
      });
    }
  }

  // Kiểm tra các bất biến cấu trúc tối thiểu để chuyển sang chế độ Thủ công không lỗi
  let canSwitchToVisual = true;
  let switchBlockReason = null;

  if (!isPlainObj(parsed)) {
    canSwitchToVisual = false;
    switchBlockReason = 'Nội dung JSON phải là một đối tượng { "meta": ..., "items": [...] }.';
  } else if (!isPlainObj(parsed.meta)) {
    canSwitchToVisual = false;
    switchBlockReason = 'Thiếu hoặc sai định dạng phần "meta" (phải là đối tượng JSON).';
  } else if (!Array.isArray(parsed.items)) {
    canSwitchToVisual = false;
    switchBlockReason = 'Thiếu hoặc sai định dạng danh sách "items" (phải là mảng JSON).';
  } else {
    const seenIds = new Set();
    for (let i = 0; i < parsed.items.length; i++) {
      const it = parsed.items[i];
      if (!isPlainObj(it)) {
        canSwitchToVisual = false;
        switchBlockReason = `Mục #${i + 1} trong "items" phải là một đối tượng JSON.`;
        break;
      }
      if (typeof it.id !== 'string' || it.id.trim() === '') {
        canSwitchToVisual = false;
        switchBlockReason = `Mục #${i + 1} đang thiếu "id" hợp lệ (chuỗi khác rỗng).`;
        break;
      }
      if (seenIds.has(it.id)) {
        canSwitchToVisual = false;
        switchBlockReason = `Trùng id "${it.id}" ở mục #${i + 1}. Mỗi mục cần có một id riêng.`;
        break;
      }
      seenIds.add(it.id);
    }
  }

  const errorCount = diagnostics.filter(d => d.level === 'error').length;
  const warningCount = diagnostics.filter(d => d.level === 'warn').length;

  return {
    ok: errorCount === 0,
    syntaxError: null,
    canSwitchToVisual,
    switchBlockReason,
    deck: parsed,
    errors: res.errors,
    warnings: res.warnings,
    itemIssues: res.items,
    diagnostics,
    errorCount,
    warningCount,
  };
}

