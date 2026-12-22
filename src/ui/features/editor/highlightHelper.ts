import { matchHighlight, type HighlightColor } from '../../../core/richtext.js';

export type { HighlightColor };

export interface HighlightTransformResult {
  replaceStart: number;
  replaceEnd: number;
  replacement: string;
  nextSelStart: number;
  nextSelEnd: number;
}

const DEFAULT_PLACEHOLDER = 'từ khóa';

function colorPrefix(color: HighlightColor): string {
  if (color === 'yellow') return 'y:';
  if (color === 'red') return 'r:';
  return '';
}

function wrapText(content: string, color: HighlightColor): { wrapped: string; innerOffset: number } {
  const prefix = colorPrefix(color);
  return {
    wrapped: `==${prefix}${content}==`,
    innerOffset: 2 + prefix.length,
  };
}

interface FoundSpan {
  start: number;
  end: number;
  color: HighlightColor;
  content: string;
}

function findLineHighlights(text: string, lineStart: number, lineEnd: number): FoundSpan[] {
  const spans: FoundSpan[] = [];
  let i = lineStart;
  while (i < lineEnd) {
    const idx = text.indexOf('==', i);
    if (idx === -1 || idx >= lineEnd) break;
    const prev = idx > lineStart ? text[idx - 1] : '';
    const m = matchHighlight(text.slice(idx, lineEnd), prev);
    if (m) {
      const spanEnd = idx + m.raw.length;
      spans.push({ start: idx, end: spanEnd, color: m.color, content: m.content });
      i = spanEnd;
      continue;
    }
    i = idx + 2;
  }
  return spans;
}

function stripInlineHighlights(lineSlice: string): string {
  let out = '';
  let i = 0;
  while (i < lineSlice.length) {
    if (lineSlice[i] === '=' && lineSlice[i + 1] === '=') {
      const prev = i > 0 ? lineSlice[i - 1] : '';
      const m = matchHighlight(lineSlice.slice(i), prev);
      if (m) {
        out += m.content;
        i += m.raw.length;
        continue;
      }
    }
    out += lineSlice[i];
    i++;
  }
  return out;
}

/**
 * Tính phép biến đổi text khi bấm nút highlight màu `color` trên vùng chọn [selStart, selEnd].
 * - Bỏ qua khoảng trắng / xuống dòng thừa ở hai đầu vùng chọn trước khi đối chiếu.
 * - Đã nằm trong highlight cùng màu → gỡ highlight.
 * - Đã nằm trong highlight khác màu → đổi màu (không sinh ==== lồng nhau).
 * - Chồng lấn hoặc bao trùm nhiều highlight trên cùng dòng → gộp gọn không lồng ====.
 * - Vùng chọn vắt qua nhiều dòng → giữ nguyên (no-op) vì cú pháp highlight chỉ hỗ trợ trên 1 dòng.
 * - Chưa highlight → bọc vùng chọn (hoặc chèn mẫu nếu chưa bôi đen).
 */
export function applyHighlightTransform(
  text: string,
  selStart: number,
  selEnd: number,
  color: HighlightColor
): HighlightTransformResult {
  const rawStart = Math.max(0, Math.min(selStart, selEnd));
  const rawEnd = Math.max(rawStart, Math.max(selStart, selEnd));

  // Tách khoảng trắng/xuống dòng thừa ở hai đầu vùng chọn trước khi tìm highlight bao quanh
  let start = rawStart;
  let end = rawEnd;
  if (end > start) {
    const selected = text.slice(start, end);
    const leadWs = selected.match(/^\s*/)?.[0].length ?? 0;
    const trailWs = selected.match(/\s*$/)?.[0].length ?? 0;
    if (leadWs + trailWs < selected.length) {
      start += leadWs;
      end -= trailWs;
    } else {
      start = rawStart;
      end = rawEnd;
    }
  }

  // Không bọc vắt qua nhiều dòng
  if (end > start && text.slice(start, end).includes('\n')) {
    return {
      replaceStart: rawStart,
      replaceEnd: rawStart,
      replacement: '',
      nextSelStart: rawStart,
      nextSelEnd: rawEnd,
    };
  }

  const lineStart = text.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  const lineEndIdx = text.indexOf('\n', end);
  const lineEnd = lineEndIdx === -1 ? text.length : lineEndIdx;
  const spans = findLineHighlights(text, lineStart, lineEnd);

  // 1) Nằm trọn trong 1 highlight duy nhất -> toggle hoặc đổi màu
  const enclosing = spans.find((s) => start >= s.start && end <= s.end);
  if (enclosing) {
    if (enclosing.color === color) {
      return {
        replaceStart: enclosing.start,
        replaceEnd: enclosing.end,
        replacement: enclosing.content,
        nextSelStart: enclosing.start,
        nextSelEnd: enclosing.start + enclosing.content.length,
      };
    }
    const { wrapped, innerOffset } = wrapText(enclosing.content, color);
    return {
      replaceStart: enclosing.start,
      replaceEnd: enclosing.end,
      replacement: wrapped,
      nextSelStart: enclosing.start + innerOffset,
      nextSelEnd: enclosing.start + innerOffset + enclosing.content.length,
    };
  }

  // 2) Vùng chọn có nội dung trên 1 dòng
  const trimmed = text.slice(start, end).trim();
  if (end > start && trimmed.length > 0) {
    // Mở rộng để không cắt đôi highlight đang chồng lấn và gỡ mọi ==...== bên trong
    let replaceStart = start;
    let replaceEnd = end;
    for (const s of spans) {
      if (s.start < replaceEnd && s.end > replaceStart) {
        if (s.start < replaceStart) replaceStart = s.start;
        if (s.end > replaceEnd) replaceEnd = s.end;
      }
    }
    const cleanContent = stripInlineHighlights(text.slice(replaceStart, replaceEnd)).trim();
    const { wrapped, innerOffset } = wrapText(cleanContent, color);
    return {
      replaceStart,
      replaceEnd,
      replacement: wrapped,
      nextSelStart: replaceStart + innerOffset,
      nextSelEnd: replaceStart + innerOffset + cleanContent.length,
    };
  }

  // 3) Không bôi đen chữ nào -> chèn mẫu
  const { wrapped, innerOffset } = wrapText(DEFAULT_PLACEHOLDER, color);
  return {
    replaceStart: rawStart,
    replaceEnd: rawEnd,
    replacement: wrapped,
    nextSelStart: rawStart + innerOffset,
    nextSelEnd: rawStart + innerOffset + DEFAULT_PLACEHOLDER.length,
  };
}
