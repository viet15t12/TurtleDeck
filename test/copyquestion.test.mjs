import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatQuestionForCopy } from '../src/core/copyquestion.js';

test('copyquestion: định dạng câu trắc nghiệm single & multi', () => {
  const qSingle = {
    kind: 'single',
    prompt: 'Thủ đô của Việt Nam là gì?',
    choices: ['TP.HCM', 'Hà Nội', 'Đà Nẵng'],
    answers: [1],
    explanation: 'Hà Nội là thủ đô từ năm 1945.',
  };

  const before = formatQuestionForCopy(qSingle, { includeAnswer: false });
  assert.match(before, /\[Trắc nghiệm\]/);
  assert.match(before, /A\. TP\.HCM/);
  assert.match(before, /B\. Hà Nội/);
  assert.doesNotMatch(before, /Đáp án đúng/);

  const after = formatQuestionForCopy(qSingle, { includeAnswer: true });
  assert.match(after, /Đáp án đúng: B\. Hà Nội/);
  assert.match(after, /Giải thích: Hà Nội là thủ đô/);

  const qMulti = {
    kind: 'multi',
    prompt: 'Chọn các số chẵn:',
    choices: [{ text: '2' }, { text: '3' }, { text: '4' }],
    answers: [0, 2],
  };
  const multiOut = formatQuestionForCopy(qMulti, { includeAnswer: true });
  assert.match(multiOut, /\[Trắc nghiệm nhiều đáp án\]/);
  assert.match(multiOut, /Đáp án đúng: A\. 2 ; C\. 4/);
});

test('copyquestion: định dạng fill, command, listen', () => {
  const qCmd = {
    kind: 'command',
    prompt: 'Lệnh xem thư mục hiện tại trên Linux?',
    answers: ['pwd'],
    explanation: 'Print Working Directory.',
  };
  const out = formatQuestionForCopy(qCmd, { includeAnswer: true });
  assert.match(out, /\[Gõ lệnh\]/);
  assert.match(out, /Lệnh đúng: pwd/);
  assert.match(out, /Giải thích: Print Working Directory\./);

  const qFill = { kind: 'fill', prompt: '2 + 2 = ___', answers: ['4'] };
  assert.match(formatQuestionForCopy(qFill, { includeAnswer: true }), /\[Điền khuyết\][\s\S]*Đáp án: 4/);
});

test('copyquestion: định dạng card & vocab flashcard', () => {
  const qCard = {
    kind: 'card',
    front: 'Resilient',
    back: 'Kiên cường, có khả năng phục hồi nhanh',
    rawItem: {
      term: 'Resilient',
      definition: 'Kiên cường, có khả năng phục hồi nhanh',
      phonetic: '/rɪˈzɪljənt/',
      example: 'She is very resilient.',
    },
  };
  const before = formatQuestionForCopy(qCard, { includeAnswer: false });
  assert.match(before, /\[Từ vựng\]/);
  assert.match(before, /Mặt trước: Resilient/);
  assert.doesNotMatch(before, /Mặt sau:/);

  const after = formatQuestionForCopy(qCard, { includeAnswer: true });
  assert.match(after, /Mặt sau: Kiên cường/);
  assert.match(after, /Phiên âm: \/rɪˈzɪljənt\//);
  assert.match(after, /Ví dụ: She is very resilient\./);
});

test('copyquestion: định dạng word-order và translate', () => {
  const qWord = {
    kind: 'word-order',
    prompt: 'Tôi thích học lập trình',
    bank: [{ id: '1', text: 'coding' }, { id: '2', text: 'I' }, { id: '3', text: 'love' }],
    answerTokens: ['I', 'love', 'coding'],
  };
  const outWord = formatQuestionForCopy(qWord, { includeAnswer: true });
  assert.match(outWord, /\[Sắp xếp từ\]/);
  assert.match(outWord, /Các từ: coding \| I \| love/);
  assert.match(outWord, /Đáp án: I love coding/);

  const qTrans = {
    kind: 'translate',
    vi: 'Anh ấy đã từ bỏ hút thuốc.',
    keyword: 'UP',
    answers: ['He gave up smoking.'],
  };
  const outTrans = formatQuestionForCopy(qTrans, { includeAnswer: true });
  assert.match(outTrans, /\[Dịch câu\]/);
  assert.match(outTrans, /Từ gợi ý: UP/);
  assert.match(outTrans, /Đáp án mẫu: He gave up smoking\./);
});
