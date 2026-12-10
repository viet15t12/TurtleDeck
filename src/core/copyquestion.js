// src/core/copyquestion.js — Định dạng câu hỏi để sao chép vào clipboard theo từng loại câu hỏi

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function choiceLabel(index) {
  return LETTERS[index] || String(index + 1);
}

function choiceText(c) {
  if (typeof c === 'string') return c.trim();
  if (c && typeof c === 'object') {
    const t = String(c.text || '').trim();
    if (t) return t;
    if (c.image) return `[Ảnh: ${c.image}]`;
  }
  return '';
}

function cleanText(val) {
  return String(val ?? '').trim();
}

function appendExplanation(lines, q) {
  const exp = cleanText(q.explanation ?? q.rawItem?.explanation);
  if (exp) lines.push(`Giải thích: ${exp}`);
}

/**
 * Định dạng một đối tượng câu hỏi (Question từ builder hoặc raw DeckItem)
 * thành văn bản rõ ràng theo từng loại câu hỏi.
 * @param {object} q
 * @param {{ includeAnswer?: boolean }} [opts]
 * @returns {string}
 */
export function formatQuestionForCopy(q, { includeAnswer = false } = {}) {
  if (!q || typeof q !== 'object') return '';

  const kind = q.kind || q.type || (q.term !== undefined ? 'vocab' : 'single');
  const lines = [];

  if (kind === 'single' || kind === 'multi') {
    const prompt = cleanText(q.prompt ?? q.question);
    const choices = Array.isArray(q.choices) ? q.choices : [];
    const answers = Array.isArray(q.answers) ? q.answers : (Array.isArray(q.answer) ? q.answer : []);

    lines.push(kind === 'multi' ? '[Trắc nghiệm nhiều đáp án]' : '[Trắc nghiệm]');
    if (prompt) lines.push(prompt);

    if (choices.length > 0) {
      lines.push('');
      choices.forEach((c, idx) => {
        lines.push(`${choiceLabel(idx)}. ${choiceText(c)}`);
      });
    }

    if (includeAnswer && answers.length > 0) {
      const ansParts = answers.map(idx => {
        const txt = choices[idx] !== undefined ? choiceText(choices[idx]) : '';
        return txt ? `${choiceLabel(idx)}. ${txt}` : choiceLabel(idx);
      });
      lines.push('');
      lines.push(`Đáp án đúng: ${ansParts.join(' ; ')}`);
      appendExplanation(lines, q);
    }
    return lines.join('\n').trim();
  }

  if (kind === 'fill' || kind === 'command' || kind === 'listen') {
    const header = kind === 'command'
      ? '[Gõ lệnh]'
      : (kind === 'listen' ? '[Nghe - Gõ]' : '[Điền khuyết]');
    const prompt = cleanText(q.prompt ?? q.question);
    const answers = Array.isArray(q.answers) ? q.answers : (Array.isArray(q.answer) ? q.answer : []);
    const ansDisplay = cleanText(q.answerDisplay) || answers.map(cleanText).filter(Boolean).join(' / ');

    lines.push(header);
    if (prompt) lines.push(prompt);

    if (includeAnswer && ansDisplay) {
      lines.push('');
      lines.push(`${kind === 'command' ? 'Lệnh đúng' : 'Đáp án'}: ${ansDisplay}`);
      appendExplanation(lines, q);
    }
    return lines.join('\n').trim();
  }

  if (kind === 'word-order') {
    const prompt = cleanText(q.prompt ?? q.prompt_vi);
    const bank = Array.isArray(q.bank)
      ? q.bank.map(tok => (typeof tok === 'string' ? tok : cleanText(tok?.text))).filter(Boolean)
      : [];
    const answerTokens = Array.isArray(q.answerTokens)
      ? q.answerTokens
      : (Array.isArray(q.answer) ? q.answer : []);

    lines.push('[Sắp xếp từ]');
    if (prompt) lines.push(prompt);
    if (bank.length > 0) {
      lines.push(`Các từ: ${bank.join(' | ')}`);
    }

    if (includeAnswer && answerTokens.length > 0) {
      lines.push('');
      lines.push(`Đáp án: ${answerTokens.join(' ')}`);
      appendExplanation(lines, q);
    }
    return lines.join('\n').trim();
  }

  if (kind === 'translate') {
    const vi = cleanText(q.vi ?? q.prompt);
    const keyword = cleanText(q.keyword ?? q.rawItem?.keyword);
    const answers = Array.isArray(q.answers) ? q.answers : (Array.isArray(q.rawItem?.answers) ? q.rawItem.answers : []);

    lines.push('[Dịch câu]');
    if (vi) lines.push(`Câu gốc: ${vi}`);
    if (keyword) lines.push(`Từ gợi ý: ${keyword}`);

    if (includeAnswer && answers.length > 0) {
      lines.push('');
      lines.push(`Đáp án mẫu: ${answers.map(cleanText).filter(Boolean).join(' / ')}`);
      appendExplanation(lines, q);
    }
    return lines.join('\n').trim();
  }

  if (kind === 'card') {
    const raw = q.rawItem || {};
    const isVocabCard = Boolean(raw.term && raw.definition);
    const front = cleanText(q.front ?? raw.front ?? raw.term);
    const back = cleanText(q.back ?? raw.back ?? raw.definition);

    lines.push(isVocabCard ? '[Từ vựng]' : '[Thẻ ghi nhớ]');
    if (front) lines.push(`Mặt trước: ${front}`);

    if (includeAnswer) {
      if (back) lines.push(`Mặt sau: ${back}`);
      const phonetic = cleanText(raw.phonetic);
      const example = cleanText(raw.example);
      if (phonetic) lines.push(`Phiên âm: ${phonetic}`);
      if (example) lines.push(`Ví dụ: ${example}`);
      appendExplanation(lines, q);
    }
    return lines.join('\n').trim();
  }

  if (kind === 'vocab') {
    const term = cleanText(q.term);
    const pos = cleanText(q.pos);
    const phonetic = cleanText(q.phonetic);
    const def = cleanText(q.definition);
    const example = cleanText(q.example);

    lines.push('[Từ vựng]');
    const headParts = [term, pos ? `(${pos})` : '', phonetic].filter(Boolean);
    if (headParts.length) lines.push(`Từ: ${headParts.join(' ')}`);

    if (includeAnswer) {
      if (def) lines.push(`Nghĩa: ${def}`);
      if (example) lines.push(`Ví dụ: ${example}`);
      appendExplanation(lines, q);
    }
    return lines.join('\n').trim();
  }

  // Fallback chung
  const fallback = cleanText(q.prompt ?? q.question ?? q.front ?? q.term);
  return fallback;
}

/**
 * Sao chép chuỗi văn bản vào clipboard (hỗ trợ fallback khi không có Clipboard API).
 * @param {string} text
 * @returns {Promise<boolean>}
 */
export async function copyTextToClipboard(text) {
  const str = String(text ?? '');
  if (!str) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(str);
      return true;
    }
  } catch {
    // Thử fallback bên dưới
  }
  try {
    if (typeof document !== 'undefined') {
      const ta = document.createElement('textarea');
      ta.value = str;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return Boolean(ok);
    }
  } catch {
    // Bỏ qua
  }
  return false;
}
