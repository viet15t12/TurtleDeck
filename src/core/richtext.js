// src/core/richtext.js — hiển thị Markdown + LaTeX + ảnh an toàn qua marked, KaTeX và DOMPurify (ES module).
import { Marked } from '../vendor/marked.esm.js';
import markedKatex from '../vendor/marked-katex.js';
import DOMPurify from '../vendor/purify.es.mjs';

const esc = s => String(s).replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const IMG_EXT = /\.(png|jpe?g|gif|webp|svg)$/i;
const BOUNDARY_CHAR = /[\p{L}\p{N}=]/u;
const WORD_CHAR = /[\p{L}\p{N}]/u;
const COLOR_PREFIX = /^(green|yellow|red|g|y|r):/i;
// Khớp luật inlineRuleNonStandard của marked-katex.js
const INLINE_MATH_RULE = /^(\${1,2})(?!\$)((?:\\.|[^\\\n])*?(?:\\.|[^\\\n\$]))\1/;

function normalizeColor(prefix) {
  const p = prefix.toLowerCase();
  if (p === 'y' || p === 'yellow') return 'yellow';
  if (p === 'r' || p === 'red') return 'red';
  return 'green';
}

function matchMathSpan(str) {
  const m = str.match(INLINE_MATH_RULE);
  if (!m) return null;
  const inner = m[2];
  // Tránh nhận nhầm biến shell (VD: "$HOME khác gì $PATH", "${PATH}", "$(pwd)", "==$HOME== và ==$?==") là LaTeX
  if (/\s$/.test(inner)) return null;
  if (/==(?:(?:green|yellow|red|g|y|r):)?$/i.test(inner)) return null;
  const after = str[m[0].length] || '';
  if (after && (WORD_CHAR.test(after) || after === '{' || after === '(')) return null;
  return m[0];
}

function findBacktickSpanEnd(str, start, allowNewline = false) {
  let ticks = 0;
  while (start + ticks < str.length && str[start + ticks] === '`') ticks++;
  let j = start + ticks;
  while (j < str.length && (allowNewline || str[j] !== '\n')) {
    if (str[j] === '`') {
      let closeTicks = 0;
      while (j + closeTicks < str.length && str[j + closeTicks] === '`') closeTicks++;
      if (closeTicks === ticks) return j + closeTicks;
      j += closeTicks;
      continue;
    }
    j++;
  }
  return -1;
}

/**
 * Quét cú pháp highlight ==[g|green|y|yellow|r|red:]nội dung== ở đầu chuỗi src.
 * Dùng chung cho cả marked inline extension và toPlain().
 */
export function matchHighlight(src, prevChar = '') {
  if (!src || !src.startsWith('==')) return null;
  if (prevChar && BOUNDARY_CHAR.test(prevChar)) return null;

  let pos = 2;
  let color = 'green';
  const rest = src.slice(2);
  const pm = rest.match(COLOR_PREFIX);
  if (pm) {
    color = normalizeColor(pm[1]);
    pos += pm[0].length;
  }

  const contentStart = pos;
  const firstChar = src[contentStart];
  if (!firstChar || /\s/.test(firstChar) || firstChar === '=') return null;

  let i = contentStart;
  while (i < src.length && src[i] !== '\n') {
    const ch = src[i];

    // Nhảy qua code span khớp backtick; nếu backtick lẻ thì không cho khớp vượt qua
    if (ch === '`') {
      const end = findBacktickSpanEnd(src, i);
      if (end === -1) return null;
      i = end;
      continue;
    }

    // Nhảy qua cặp LaTeX hợp lệ (bỏ qua biến shell như $HOME ... $PATH)
    if (ch === '$') {
      const mathRaw = matchMathSpan(src.slice(i));
      if (mathRaw) {
        i += mathRaw.length;
        continue;
      }
    }

    // Kiểm tra == đóng
    if (ch === '=' && src[i + 1] === '=' && i > contentStart) {
      const beforeClose = src[i - 1];
      const afterClose = src[i + 2] || '';
      if (!/\s/.test(beforeClose) && beforeClose !== '=' && !(afterClose && BOUNDARY_CHAR.test(afterClose))) {
        return {
          raw: src.slice(0, i + 2),
          color,
          content: src.slice(contentStart, i),
        };
      }
    }

    i++;
  }

  return null;
}

function createHighlightExtension() {
  return {
    name: 'highlight',
    level: 'inline',
    start(src) {
      let pos = 0;
      while (pos < src.length) {
        const idx = src.indexOf('==', pos);
        if (idx === -1) return;
        const prev = idx > 0 ? src[idx - 1] : '';
        if (matchHighlight(src.slice(idx), prev)) return idx;
        pos = idx + 2;
      }
    },
    tokenizer(src, tokens) {
      let prev = '';
      if (Array.isArray(tokens) && tokens.length > 0) {
        const lastRaw = tokens[tokens.length - 1]?.raw || '';
        if (lastRaw) prev = lastRaw[lastRaw.length - 1];
      }
      const m = matchHighlight(src, prev);
      if (!m) return;
      return {
        type: 'highlight',
        raw: m.raw,
        color: m.color,
        tokens: this.lexer.inlineTokens(m.content),
      };
    },
    renderer(token) {
      return `<mark class="hl hl-${token.color}">${this.parser.parseInline(token.tokens)}</mark>`;
    },
  };
}

// Tìm hết fenced code block chuẩn CommonMark (0–3 dấu cách, 3+ ` hoặc ~, đóng cùng ký tự dài >= mở, chưa đóng thì tới EOF)
function findFencedBlockEnd(str, start) {
  const lineEnd = str.indexOf('\n', start);
  const firstLine = lineEnd === -1 ? str.slice(start) : str.slice(start, lineEnd);
  const openMatch = firstLine.match(/^ {0,3}(`{3,}|~{3,})/);
  if (!openMatch) return -1;
  const fenceChar = openMatch[1][0];
  const fenceLen = openMatch[1].length;
  // Backtick info string không được chứa backtick theo CommonMark
  if (fenceChar === '`' && firstLine.slice(openMatch[0].length).includes('`')) return -1;
  if (lineEnd === -1) return str.length;

  let pos = lineEnd + 1;
  const closeRe = new RegExp(`^ {0,3}${fenceChar}{${fenceLen},}[ \\t]*$`);
  while (pos <= str.length) {
    const nextNl = str.indexOf('\n', pos);
    const line = nextNl === -1 ? str.slice(pos) : str.slice(pos, nextNl);
    if (closeRe.test(line)) {
      return nextNl === -1 ? str.length : nextNl;
    }
    if (nextNl === -1) break;
    pos = nextNl + 1;
  }
  return str.length;
}

// Gỡ highlight ngoài code block, code span và LaTeX để toPlain giữ nguyên == trong code
function stripHighlightsSafe(str) {
  let out = '';
  let i = 0;
  while (i < str.length) {
    // Fenced code block chuẩn CommonMark
    if (i === 0 || str[i - 1] === '\n') {
      const fenceEnd = findFencedBlockEnd(str, i);
      if (fenceEnd !== -1) {
        out += str.slice(i, fenceEnd);
        i = fenceEnd;
        continue;
      }
    }

    // Inline code span `...` (CommonMark cho phép trải nhiều dòng)
    if (str[i] === '`') {
      const end = findBacktickSpanEnd(str, i, true);
      if (end !== -1) {
        out += str.slice(i, end);
        i = end;
        continue;
      }
    }

    // LaTeX span
    if (str[i] === '$') {
      const mathRaw = matchMathSpan(str.slice(i));
      if (mathRaw) {
        out += mathRaw;
        i += mathRaw.length;
        continue;
      }
    }

    // Highlight ==...==
    if (str[i] === '=' && str[i + 1] === '=') {
      const prev = i > 0 ? str[i - 1] : '';
      const m = matchHighlight(str.slice(i), prev);
      if (m) {
        out += stripHighlightsSafe(m.content);
        i += m.raw.length;
        continue;
      }
    }

    out += str[i];
    i++;
  }
  return out;
}

function stripInlineMath(str, formula) {
  let out = '';
  let i = 0;
  while (i < str.length) {
    if (str[i] === '$') {
      const mathRaw = matchMathSpan(str.slice(i));
      if (mathRaw) {
        out += formula;
        i += mathRaw.length;
        continue;
      }
    }
    out += str[i];
    i++;
  }
  return out;
}

// chỉ nhận đường dẫn tương đối trong gói deck (img/...); chặn http:, file:, data:, //...
export function assetUrl(href, deckKey) {
  if (!href || /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) return null;
  if (!IMG_EXT.test(href)) return null;
  return `asset://${deckKey}/${href.split('/').map(encodeURIComponent).join('/')}`;
}

function getPurifier() {
  if (DOMPurify && typeof DOMPurify.sanitize === 'function') {
    return DOMPurify;
  }
  if (typeof DOMPurify === 'function' && typeof globalThis.window !== 'undefined') {
    return DOMPurify(globalThis.window);
  }
  return null;
}

// Fallback làm sạch HTML khi chạy trong môi trường thuần Node.js không có DOM
function sanitizeFallback(html) {
  return String(html ?? '')
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
    .replace(/\s*on\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/href\s*=\s*["']?javascript:[^"'>\s]*/gi, '');
}

export function makeRich(deckKey) {
  const m = new Marked({ gfm: true, breaks: true });

  // KaTeX giữ mặc định an toàn (không bật trust) → \href{javascript:...} không chạy; nonStandard: true cho phép công thức trong ngoặc ($...$)
  m.use(markedKatex({ throwOnError: false, output: 'htmlAndMathml', nonStandard: true }));
  m.use({ extensions: [createHighlightExtension()] });
  m.use({
    renderer: {
      image({ href, title, text }) {
        const src = assetUrl(href, deckKey);
        if (!src) return `<span class="img-bad">[ảnh không hợp lệ: ${esc(text)}]</span>`;
        return `<img class="rich-img" loading="lazy" src="${src}" alt="${esc(text)}"` +
               `${title ? ` title="${esc(title)}"` : ''}>`;
      },
    },
  });

  // DOMPurify mặc định chặn scheme lạ như asset: → phải cho phép tường minh
  const CFG = {
    ADD_ATTR: ['loading'],
    ALLOWED_URI_REGEXP: /^(?:asset:|#)/i,
    ADD_TAGS: ['semantics', 'annotation', 'mark'],
  };

  const purifier = getPurifier();

  return {
    html: md => {
      const raw = m.parse(String(md ?? ''));
      return purifier ? purifier.sanitize(raw, CFG) : sanitizeFallback(raw);
    },
    inline: md => {
      const raw = m.parseInline(String(md ?? ''));
      return purifier ? purifier.sanitize(raw, CFG) : sanitizeFallback(raw);
    },
  };
}

// văn bản thuần cho TTS, tìm kiếm, xem trước: bỏ LaTeX, ảnh, highlight, ký hiệu Markdown
export function toPlain(md, formula = ' ') {
  const stripped = stripHighlightsSafe(String(md ?? ''));
  const withoutBlockMath = stripped.replace(/\$\$[\s\S]*?\$\$/g, formula);
  return stripInlineMath(withoutBlockMath, formula)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/[`*_>#~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Tiện ích render Markdown nhanh
export function renderMarkdown(md, deckKey = '') {
  return makeRich(deckKey).html(md);
}

export function renderInlineMarkdown(md, deckKey = '') {
  return makeRich(deckKey).inline(md);
}
