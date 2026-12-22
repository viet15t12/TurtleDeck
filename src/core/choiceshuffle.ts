// src/core/choiceshuffle.ts — Trộn thứ tự lựa chọn cho câu single/multi (hàm thuần, tái sử dụng shuffle từ builder.ts)

import { shuffle } from './builder.js';
import { gradeChoices } from './grader.js';
import { toPlain } from './richtext.js';

export type ChoiceValue = string | {
  text?: string;
  image?: string;
  explanation?: string;
  note?: string;
  reason?: string;
  feedback?: string;
  [key: string]: unknown;
};

export type ShuffleSkipReason =
  | 'disabled'
  | 'unsupported_kind'
  | 'too_few_choices'
  | 'true_false'
  | 'choice_cross_ref'
  | 'aggregate_not_last'
  | 'explanation_ref';

export interface ChoiceShuffleAnalysis {
  action: 'shuffle' | 'pin-last' | 'skip';
  reason?: ShuffleSkipReason;
  pinnedTailCount: number;
}

export interface ShuffledChoicesResult<T extends ChoiceValue = ChoiceValue> {
  choices: T[];
  /** `order[displayIdx] = originalIdx` */
  order: number[];
  /** `originalToDisplay[originalIdx] = displayIdx` */
  originalToDisplay: number[];
  /** Chỉ số đáp án đúng theo vị trí hiển thị mới */
  displayAnswers: number[];
  /** Chỉ số đáp án đúng theo thứ tự gốc trong deck.json */
  originalAnswers: number[];
  shuffled: boolean;
  analysis: ChoiceShuffleAnalysis;
}

export interface ShuffleQuestionInput {
  kind?: string;
  type?: string;
  choices?: ChoiceValue[];
  answers?: unknown[];
  answer?: unknown[];
  explanation?: string;
}

const TRUE_FALSE_PAIRS: Array<[string, string]> = [
  ['đúng', 'sai'],
  ['true', 'false'],
  ['có', 'không'],
  ['yes', 'no'],
];

const AGGREGATE_CHOICE_PATTERNS: RegExp[] = [
  /^tất\s+cả\s+(?:các\s+)?(?:đáp\s+án|phương\s+án|lựa\s+chọn|câu|ý)(?:\s+(?:trên|ở\s+trên|bên\s+trên))?(?:\s+đều\s+(?:đúng|sai|hợp\s+lệ))?$/i,
  /^tất\s+cả\s+(?:trên|ở\s+trên|đều\s+(?:đúng|sai|hợp\s+lệ))$/i,
  /^cả\s+\d+\s+(?:đáp\s+án|phương\s+án|lựa\s+chọn|câu|ý)(?:\s+(?:trên|ở\s+trên))?(?:\s+đều\s+(?:đúng|sai))?$/i,
  /^không\s+(?:có\s+)?(?:đáp\s+án|phương\s+án|lựa\s+chọn|câu|ý)\s+nào(?:\s+(?:ở\s+trên|trên|đúng|chính\s+xác|hợp\s+lệ))?$/i,
  /^không\s+phải\s+(?:các\s+)?(?:đáp\s+án|phương\s+án|lựa\s+chọn|câu|ý)\s+(?:trên|ở\s+trên)$/i,
  /^all\s+of\s+the\s+above$/i,
  /^none\s+of\s+the\s+above$/i,
  /^all\s+of\s+these(?:\s+are\s+(?:correct|true))?$/i,
  /^none\s+of\s+these(?:\s+are\s+(?:correct|true))?$/i,
  /^(?:all|none)\s+(?:are|is)\s+(?:correct|true|wrong|false)$/i,
];

const NON_ANSWER_PRECEDING_NOUNS = new Set([
  'vitamin',
  'nhóm',
  'máu',
  'loại',
  'loài',
  'hạng',
  'bảng',
  'mức',
  'cấp',
  'phần',
  'mục',
  'bài',
  'chương',
  'biến',
  'hàm',
  'điểm',
  'góc',
  'cạnh',
  'đoạn',
  'đường',
  'mặt',
  'tập',
  'khối',
  'lớp',
  'phòng',
  'khu',
  'tòa',
  'cổng',
  'hệ',
  'gen',
  'chuỗi',
  'mạch',
  'cực',
  'chân',
  'kênh',
  'dải',
  'khổ',
  'cỡ',
  'pin',
  'gan',
  'size',
  'type',
  'class',
  'grade',
  'level',
  'part',
  'section',
  'group',
  'blood',
  'hepatitis',
  'variable',
  'point',
  'angle',
  'node',
  'host',
  'server',
  'port',
  'drive',
]);

export function extractChoiceText(choice: ChoiceValue): string {
  const raw = typeof choice === 'string' ? choice : (choice?.text ?? '');
  return toPlain(String(raw ?? '')).normalize('NFC').replace(/\s+/g, ' ').trim();
}

export function extractChoiceExplanation(choice: ChoiceValue): string {
  if (!choice || typeof choice !== 'object') return '';
  const parts = [choice.explanation, choice.note, choice.reason, choice.feedback]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
  return parts.join('\n');
}

function normalizeLabelText(text: string): string {
  return text
    .normalize('NFC')
    .trim()
    .replace(/^[("'«\[]+|[)"'»\].,;:!?]+$/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function isValidChoiceLetter(letter: string, choiceCount: number): boolean {
  if (!letter || letter.length !== 1) return false;
  const code = letter.charCodeAt(0);
  const limit = Math.min(Math.max(choiceCount, 2), 26);
  return code >= 65 && code < 65 + limit;
}

function getPrecedingWord(text: string, index: number): string {
  const before = text.slice(Math.max(0, index - 32), index).trimEnd();
  const match = /([A-Za-zÀ-ỹ0-9]+)$/.exec(before);
  return match ? match[1].toLowerCase() : '';
}

export function isTrueFalseChoices(choices: ChoiceValue[]): boolean {
  if (!Array.isArray(choices) || choices.length !== 2) return false;
  const a = normalizeLabelText(extractChoiceText(choices[0]));
  const b = normalizeLabelText(extractChoiceText(choices[1]));
  if (!a || !b) return false;
  return TRUE_FALSE_PAIRS.some(([x, y]) => (a === x && b === y) || (a === y && b === x));
}

export function isAggregateChoice(text: string): boolean {
  const norm = normalizeLabelText(text);
  if (!norm) return false;
  return AGGREGATE_CHOICE_PATTERNS.some((re) => re.test(norm));
}

/**
 * Kiểm tra xem văn bản giải thích (hoặc ghi chú lựa chọn) có nhắc tới chữ cái đáp án A/B/C/D hay không.
 * - Bắt các dạng: "đáp án A", "đáp án A, C", "phương án B và D", "lựa chọn C", "chọn A, B",
 *   "option A", "answer B", "(B)", "A đúng", "B sai", "A, C đúng".
 * - Không bắt nhầm các cụm thuật ngữ như "Vitamin A", "nhóm máu A", "biến A", "f(A)".
 */
export function hasAnswerLetterReference(text: string, choiceCount = 4): boolean {
  const plain = toPlain(String(text ?? '')).normalize('NFC');
  if (!plain.trim()) return false;

  // 1. Từ khoá đáp án + chữ cái in hoa (kể cả dạng liệt kê "đáp án A, C", "chọn A và B", "đáp án (B)")
  const keywordRe =
    /(?:[Đđ]áp\s*án|[Pp]hương\s*án|[Ll]ựa\s*chọn|[Cc]họn|[Cc]âu|[Ýý]|[Oo]ptions?|[Cc]hoices?|[Aa]nswers?)\s+\(?([A-Z])\)?(?![A-Za-zÀ-ỹ0-9])/g;
  let m: RegExpExecArray | null;
  while ((m = keywordRe.exec(plain)) !== null) {
    if (isValidChoiceLetter(m[1], choiceCount)) {
      return true;
    }
  }

  // 2. Chữ cái đơn trong ngoặc đơn: "(A)", "(B)", "(C)" — loại trừ lời gọi hàm như "f(A)"
  const parenRe = /(?<![A-Za-zÀ-ỹ0-9])\(([A-Z])\)(?![A-Za-zÀ-ỹ0-9])/g;
  while ((m = parenRe.exec(plain)) !== null) {
    if (isValidChoiceLetter(m[1], choiceCount)) {
      return true;
    }
  }

  // 3. Chữ cái đứng trước vị ngữ đúng/sai: "A đúng", "B sai", "A, C đúng", "A và B sai"
  const predRe =
    /(?<![A-Za-zÀ-ỹ0-9])([A-Z])(?:(?:\s*(?:,|\/|&)\s*|\s+(?:và|and|hoặc|or)\s+)([A-Z]))*\s+(?:đúng|sai|là\s+đáp\s+án|không\s+đúng|chính\s+xác|không\s+chính\s+xác|bị\s+loại|is\s+correct|is\s+wrong|is\s+incorrect|are\s+correct|are\s+wrong)(?![A-Za-zÀ-ỹ0-9])/g;
  while ((m = predRe.exec(plain)) !== null) {
    const prevWord = getPrecedingWord(plain, m.index);
    if (NON_ANSWER_PRECEDING_NOUNS.has(prevWord)) continue;
    if (isValidChoiceLetter(m[1], choiceCount)) {
      return true;
    }
  }

  return false;
}

/**
 * Kiểm tra xem một lựa chọn có tham chiếu chéo chữ cái lựa chọn khác không
 * (vd: "Cả A và B", "A và C", "Chỉ B và D", "Both A and B", "A, B và C").
 */
export function hasChoiceCrossReference(text: string, choiceCount = 4): boolean {
  const plain = toPlain(String(text ?? '')).normalize('NFC').trim();
  if (!plain) return false;

  if (hasAnswerLetterReference(plain, choiceCount)) return true;

  // Dạng "Cả A và B", "Both A and B", "A và C", "A & B", "Chỉ A, B và C"
  const pairRe =
    /(?<![A-Za-zÀ-ỹ0-9])(?:(?:[Cc]ả|[Cc]hỉ|[Bb]oth|[Oo]nly)\s+)?([A-Z])(?:(?:\s*(?:,|\/|&)\s*|\s+(?:và|and|hoặc|or)\s+)([A-Z]))+(?![A-Za-zÀ-ỹ0-9])/g;
  let m: RegExpExecArray | null;
  while ((m = pairRe.exec(plain)) !== null) {
    const prevWord = getPrecedingWord(plain, m.index);
    if (NON_ANSWER_PRECEDING_NOUNS.has(prevWord)) continue;
    if (isValidChoiceLetter(m[1], choiceCount) && isValidChoiceLetter(m[2], choiceCount)) {
      return true;
    }
  }

  return false;
}

/**
 * Phân tích xem câu hỏi có nên trộn lựa chọn, ghim lựa chọn cuối, hay giữ nguyên thứ tự gốc.
 */
export function analyzeChoiceShuffle(
  q: ShuffleQuestionInput,
  { enabled = true }: { enabled?: boolean } = {}
): ChoiceShuffleAnalysis {
  if (!enabled) {
    return { action: 'skip', reason: 'disabled', pinnedTailCount: 0 };
  }

  const kind = q?.kind || q?.type || '';
  if (kind !== 'single' && kind !== 'multi') {
    return { action: 'skip', reason: 'unsupported_kind', pinnedTailCount: 0 };
  }

  const choices = Array.isArray(q.choices) ? q.choices : [];
  if (choices.length < 2) {
    return { action: 'skip', reason: 'too_few_choices', pinnedTailCount: 0 };
  }

  // 1. Không trộn câu Đúng/Sai
  if (isTrueFalseChoices(choices)) {
    return { action: 'skip', reason: 'true_false', pinnedTailCount: 0 };
  }

  // 2. Kiểm tra lời giải thích chung và lời giải thích riêng của từng lựa chọn
  if (q.explanation && hasAnswerLetterReference(q.explanation, choices.length)) {
    return { action: 'skip', reason: 'explanation_ref', pinnedTailCount: 0 };
  }
  for (const c of choices) {
    const choiceExp = extractChoiceExplanation(c);
    if (choiceExp && hasAnswerLetterReference(choiceExp, choices.length)) {
      return { action: 'skip', reason: 'explanation_ref', pinnedTailCount: 0 };
    }
  }

  // 3. Kiểm tra lựa chọn tham chiếu chéo chữ cái ("Cả A và B", "A và C"...)
  for (const c of choices) {
    const cText = extractChoiceText(c);
    if (hasChoiceCrossReference(cText, choices.length)) {
      return { action: 'skip', reason: 'choice_cross_ref', pinnedTailCount: 0 };
    }
  }

  // 4. Kiểm tra lựa chọn tổng hợp ("Tất cả đáp án trên", "Không có đáp án nào trên"...)
  const aggIndices: number[] = [];
  for (let i = 0; i < choices.length; i++) {
    if (isAggregateChoice(extractChoiceText(choices[i]))) {
      aggIndices.push(i);
    }
  }

  if (aggIndices.length > 0) {
    // Kiểm tra xem tất cả lựa chọn tổng hợp có nằm liên tiếp ở cuối danh sách không
    const firstAgg = aggIndices[0];
    const allAtTail =
      aggIndices.length === choices.length - firstAgg &&
      aggIndices.every((idx, pos) => idx === firstAgg + pos);

    if (!allAtTail) {
      return { action: 'skip', reason: 'aggregate_not_last', pinnedTailCount: 0 };
    }

    const shuffleableCount = firstAgg;
    if (shuffleableCount < 2) {
      return { action: 'skip', reason: 'too_few_choices', pinnedTailCount: 0 };
    }

    return {
      action: 'pin-last',
      pinnedTailCount: aggIndices.length,
    };
  }

  return { action: 'shuffle', pinnedTailCount: 0 };
}

/**
 * Trộn lựa chọn cho câu `single`/`multi` và trả về bảng ánh xạ chỉ số gốc ↔ hiển thị.
 */
export function shuffleQuestionChoices<T extends ChoiceValue = ChoiceValue>(
  q: ShuffleQuestionInput & { choices?: T[] },
  {
    enabled = true,
    rand = Math.random,
  }: { enabled?: boolean; rand?: () => number } = {}
): ShuffledChoicesResult<T> {
  const choices = Array.isArray(q?.choices) ? [...q.choices] : [];
  const rawAnswers = Array.isArray(q?.answers)
    ? q.answers
    : Array.isArray(q?.answer)
      ? q.answer
      : [];
  const originalAnswers = rawAnswers
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n >= 0 && n < choices.length);

  const identityOrder = choices.map((_, i) => i);
  const analysis = analyzeChoiceShuffle(q, { enabled });

  if (analysis.action === 'skip') {
    return {
      choices,
      order: identityOrder,
      originalToDisplay: [...identityOrder],
      displayAnswers: [...originalAnswers],
      originalAnswers,
      shuffled: false,
      analysis,
    };
  }

  const headCount = choices.length - analysis.pinnedTailCount;
  const headIndices = identityOrder.slice(0, headCount);
  const tailIndices = identityOrder.slice(headCount);
  const order = [...shuffle(headIndices, rand), ...tailIndices];

  const originalToDisplay = new Array<number>(choices.length);
  for (let displayIdx = 0; displayIdx < order.length; displayIdx++) {
    originalToDisplay[order[displayIdx]] = displayIdx;
  }

  const reorderedChoices = order.map((origIdx) => choices[origIdx]);
  const displayAnswers = originalAnswers.map((origIdx) => originalToDisplay[origIdx]);

  return {
    choices: reorderedChoices,
    order,
    originalToDisplay,
    displayAnswers,
    originalAnswers,
    shuffled: true,
    analysis,
  };
}

/**
 * Quy đổi danh sách chỉ số hiển thị người dùng chọn sang chỉ số lựa chọn gốc.
 */
export function mapDisplayToOriginalIndices(
  selectedDisplayIndices: number[],
  order: number[]
): number[] {
  return selectedDisplayIndices
    .filter((d) => Number.isInteger(d) && d >= 0 && d < order.length)
    .map((d) => order[d]);
}

/**
 * Chấm điểm dựa trên lựa chọn gốc (không chấm theo vị trí hiển thị).
 */
export function gradeShuffledChoices(
  selectedDisplayIndices: number[],
  originalAnswers: number[],
  order: number[]
) {
  const selectedOriginal = mapDisplayToOriginalIndices(selectedDisplayIndices, order);
  return gradeChoices(selectedOriginal, originalAnswers);
}
