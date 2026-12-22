import { newItem } from '../../../core/deckmodel.js';
// @ts-ignore — jsonvalidate.js chưa có file .d.ts
import { offsetToLineCol, parseJsonSyntaxError } from '../../../views/editor/jsonvalidate.js';

export interface ItemRange {
  index: number;
  start: number;
  end: number;
}

export const JSON_ITEM_TEMPLATES: Array<{ id: string; label: string }> = [
  { id: 'single', label: 'Trắc nghiệm (1 đáp án)' },
  { id: 'multi', label: 'Trắc nghiệm (nhiều đáp án)' },
  { id: 'fill', label: 'Điền đáp án' },
  { id: 'command', label: 'Gõ câu lệnh' },
  { id: 'card', label: 'Thẻ hai mặt (Q&A)' },
  { id: 'vocab', label: 'Từ vựng (Vocab)' },
  { id: 'word-order', label: 'Sắp xếp từ' },
  { id: 'translate', label: 'Dịch / Biến đổi câu' },
];

/**
 * Quét chuỗi JSON để tìm vị trí (offset) của từng phần tử object trong mảng gốc `"items": [...]`.
 * Không dùng regex thô để tránh khớp nhầm chuỗi `"items"` nằm bên trong nội dung câu hỏi.
 */
export function findItemsRanges(text: string): ItemRange[] {
  const src = String(text ?? '');
  const len = src.length;
  let i = 0;

  const skipWs = () => {
    while (i < len && /\s/.test(src[i])) i++;
  };

  const readString = (): { value: string; start: number; end: number } | null => {
    if (src[i] !== '"') return null;
    const start = i;
    i++; // skip opening "
    let out = '';
    while (i < len) {
      const ch = src[i];
      if (ch === '\\') {
        if (i + 1 < len) {
          out += src[i + 1];
          i += 2;
        } else {
          i++;
        }
        continue;
      }
      if (ch === '"') {
        const end = i;
        i++;
        return { value: out, start, end };
      }
      out += ch;
      i++;
    }
    return { value: out, start, end: len - 1 };
  };

  const skipValue = () => {
    skipWs();
    if (i >= len) return;
    const ch = src[i];
    if (ch === '"') {
      readString();
      return;
    }
    if (ch === '{' || ch === '[') {
      const open = ch;
      const close = ch === '{' ? '}' : ']';
      let depth = 0;
      let inStr = false;
      let esc = false;
      while (i < len) {
        const c = src[i];
        i++;
        if (inStr) {
          if (esc) {
            esc = false;
            continue;
          }
          if (c === '\\') {
            esc = true;
            continue;
          }
          if (c === '"') inStr = false;
          continue;
        }
        if (c === '"') {
          inStr = true;
        } else if (c === open) {
          depth++;
        } else if (c === close) {
          depth--;
          if (depth === 0) return;
        }
      }
      return;
    }
    while (i < len && !/[\s,}\]]/.test(src[i])) i++;
  };

  skipWs();
  if (src[i] !== '{') return [];
  i++; // enter root object

  // Duyệt các key cấp 1 của object gốc để tìm đúng key "items"
  while (i < len) {
    skipWs();
    if (i >= len || src[i] === '}') return [];
    if (src[i] === ',') {
      i++;
      continue;
    }
    const key = readString();
    if (!key) return [];
    skipWs();
    if (src[i] !== ':') return [];
    i++;
    skipWs();

    if (key.value === 'items') {
      if (src[i] !== '[') return [];
      i++; // enter items array
      const ranges: ItemRange[] = [];
      let idx = 0;
      while (i < len) {
        skipWs();
        if (i >= len || src[i] === ']') break;
        if (src[i] === ',') {
          i++;
          continue;
        }
        const elemStart = i;
        skipValue();
        const elemEnd = Math.max(elemStart, i - 1);
        ranges.push({ index: idx, start: elemStart, end: elemEnd });
        idx++;
      }
      return ranges;
    }

    skipValue();
  }

  return [];
}

/**
 * Tìm chỉ số phần tử trong `items` đang chứa vị trí con trỏ `offset`.
 * Trả về -1 nếu con trỏ không nằm trên phần tử nào trong `items`.
 */
export function findItemIndexAtOffset(text: string, offset: number): number {
  const ranges = findItemsRanges(text);
  for (const r of ranges) {
    if (offset >= r.start && offset <= r.end + 1) {
      return r.index;
    }
  }
  return -1;
}

export type InsertTemplateResult =
  | {
      ok: true;
      text: string;
      insertedIndex: number;
      cursorOffset: number;
    }
  | {
      ok: false;
      line: number;
      column: number;
      message: string;
    };

/**
 * Chèn một câu hỏi mẫu mới theo `itemType` vào cuối mảng `items`.
 * - Nếu JSON đang lỗi cú pháp hoặc thiếu mảng `items`: KHÔNG chèn, trả về vị trí lỗi để nhảy tới.
 * - Giữ nguyên toàn bộ trường lạ (unknown fields) ở cấp bộ thẻ và ở các câu hỏi hiện có.
 */
export function insertItemTemplateIntoJson(
  text: string,
  itemType: string
): InsertTemplateResult {
  const src = String(text ?? '');
  let parsed: unknown;
  try {
    parsed = JSON.parse(src);
  } catch (err) {
    const syntaxErr = parseJsonSyntaxError(src, err);
    return {
      ok: false,
      line: syntaxErr.line,
      column: syntaxErr.column,
      message: `JSON đang có lỗi cú pháp ở dòng ${syntaxErr.line}, cột ${syntaxErr.column}. Hãy sửa lỗi trước khi chèn câu mẫu.`,
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      line: 1,
      column: 1,
      message: 'JSON gốc phải là một object chứa mảng "items".',
    };
  }

  const deckObj = parsed as Record<string, unknown>;
  if (!Array.isArray(deckObj.items)) {
    const itemsKeyMatch = /"items"\s*:/.exec(src);
    const lc = itemsKeyMatch ? offsetToLineCol(src, itemsKeyMatch.index) : { line: 1, column: 1 };
    return {
      ok: false,
      line: lc.line,
      column: lc.column,
      message: 'Thiếu hoặc sai kiểu mảng "items" trong JSON. Hãy sửa trước khi chèn câu mẫu.',
    };
  }

  const templateItem = newItem(itemType as never, deckObj as never);
  const nextDeck = {
    ...deckObj,
    items: [...deckObj.items, templateItem],
  };

  const nextText = JSON.stringify(nextDeck, null, 2);
  const ranges = findItemsRanges(nextText);
  const insertedIndex = nextDeck.items.length - 1;
  const lastRange = ranges[insertedIndex];
  const cursorOffset = lastRange ? lastRange.start : nextText.length;

  return {
    ok: true,
    text: nextText,
    insertedIndex,
    cursorOffset,
  };
}
