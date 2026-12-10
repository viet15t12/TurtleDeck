// src/views/editor/jsonhighlight.js — Tô màu cú pháp JSON chuẩn VS Code + tìm kiếm khớp chuỗi (Ctrl+F)

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function findJsonMatches(text, query, { caseSensitive = false } = {}) {
  const src = String(text ?? '');
  const q = String(query ?? '');
  if (!q) return [];

  const haystack = caseSensitive ? src : src.toLowerCase();
  const needle = caseSensitive ? q : q.toLowerCase();
  const len = needle.length;
  const out = [];

  let pos = 0;
  while (pos <= haystack.length - len) {
    const idx = haystack.indexOf(needle, pos);
    if (idx === -1) break;
    out.push({ start: idx, end: idx + len });
    pos = idx + len;
  }
  return out;
}

// Tokenizer 1 lượt cho JSON: key, string, number, boolean, null, brace/bracket, punctuation
const JSON_TOKEN_RE = /"(?:\\.|[^"\\])*"(?=\s*:)|"(?:\\.|[^"\\])*"|\b(?:true|false)\b|\bnull\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}[\]]|[:,]/g;

function classifyToken(tok) {
  const ch = tok[0];
  if (ch === '"') return 'tok-str'; // key được phân biệt riêng ở vòng lặp
  if (ch === 't' || ch === 'f') return 'tok-bool';
  if (ch === 'n') return 'tok-null';
  if (ch === '{' || ch === '}' || ch === '[' || ch === ']') return 'tok-brace';
  if (ch === ':' || ch === ',') return 'tok-punct';
  return 'tok-num';
}

export function tokenizeJson(text) {
  const src = String(text ?? '');
  const tokens = [];
  JSON_TOKEN_RE.lastIndex = 0;

  let last = 0;
  let m;
  while ((m = JSON_TOKEN_RE.exec(src)) !== null) {
    const start = m.index;
    const tok = m[0];
    const end = start + tok.length;

    if (start > last) {
      tokens.push({ start: last, end: start, cls: null });
    }

    let cls = classifyToken(tok);
    if (cls === 'tok-str') {
      // Kiểm tra xem ngay sau chuỗi (bỏ qua khoảng trắng) có dấu ':' không -> property key
      let j = end;
      while (j < src.length && (src[j] === ' ' || src[j] === '\t' || src[j] === '\r' || src[j] === '\n')) {
        j++;
      }
      if (src[j] === ':') cls = 'tok-key';
    }

    tokens.push({ start, end, cls });
    last = end;
  }

  if (last < src.length) {
    tokens.push({ start: last, end: src.length, cls: null });
  }
  return tokens;
}

/**
 * Chuyển văn bản JSON thành HTML đã tô màu cú pháp + đánh dấu kết quả tìm kiếm.
 * Luôn thêm '\n' ở cuối để chiều cao cuộn khớp 100% với <textarea>.
 */
export function highlightJsonHtml(text, { matches = [], activeMatchIndex = -1 } = {}) {
  const src = String(text ?? '');
  if (!src) return '\n';

  const tokens = tokenizeJson(src);
  const parts = [];
  let mi = 0;

  for (let ti = 0; ti < tokens.length; ti++) {
    const { start, end, cls } = tokens[ti];
    while (mi < matches.length && matches[mi].end <= start) {
      mi++;
    }

    if (cls) parts.push(`<span class="${cls}">`);

    let cur = start;
    let k = mi;
    while (cur < end && k < matches.length && matches[k].start < end) {
      const hit = matches[k];
      const hitStart = Math.max(cur, hit.start);
      const hitEnd = Math.min(end, hit.end);

      if (hitStart > cur) {
        parts.push(escapeHtml(src.slice(cur, hitStart)));
      }
      if (hitEnd > hitStart) {
        const isActive = k === activeMatchIndex;
        parts.push(`<mark class="json-find-hit${isActive ? ' active' : ''}">${escapeHtml(src.slice(hitStart, hitEnd))}</mark>`);
      }
      cur = hitEnd;
      if (hit.end <= end) k++;
      else break;
    }

    if (cur < end) {
      parts.push(escapeHtml(src.slice(cur, end)));
    }

    if (cls) parts.push('</span>');
  }

  parts.push('\n');
  return parts.join('');
}

