import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeChoiceShuffle,
  gradeShuffledChoices,
  hasAnswerLetterReference,
  shuffleQuestionChoices,
} from '../src/core/choiceshuffle.js';

// RNG xác định để test trộn có thể lặp lại
function seededRand(seed = 42) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

test('shuffleQuestionChoices + gradeShuffledChoices: chấm đúng theo lựa chọn gốc sau khi trộn (single)', () => {
  const q = {
    kind: 'single',
    choices: ['Hà Nội', 'Đà Nẵng', 'Huế', 'Cần Thơ'],
    answers: [0], // Gốc là "Hà Nội"
    explanation: 'Hà Nội là thủ đô của Việt Nam.',
  };

  const res = shuffleQuestionChoices(q, { enabled: true, rand: seededRand(7) });
  assert.equal(res.shuffled, true);
  assert.equal(res.choices.length, 4);
  assert.equal(res.displayAnswers.length, 1);

  const newCorrectIdx = res.displayAnswers[0];
  assert.equal(res.choices[newCorrectIdx], 'Hà Nội');
  assert.equal(res.order[newCorrectIdx], 0);

  // Chọn đúng vị trí mới của "Hà Nội" -> đúng
  assert.equal(gradeShuffledChoices([newCorrectIdx], res.originalAnswers, res.order).ok, true);

  // Chọn một vị trí sai khác -> sai
  const wrongIdx = (newCorrectIdx + 1) % 4;
  assert.equal(gradeShuffledChoices([wrongIdx], res.originalAnswers, res.order).ok, false);
});

test('shuffleQuestionChoices + gradeShuffledChoices: chấm đúng sau khi trộn (multi)', () => {
  const q = {
    kind: 'multi',
    choices: ['TCP', 'UDP', 'HTTP', 'DNS'],
    answers: [0, 1], // TCP & UDP ở tầng Transport
    explanation: 'TCP và UDP đều thuộc tầng Transport.',
  };

  const res = shuffleQuestionChoices(q, { enabled: true, rand: seededRand(19) });
  assert.equal(res.shuffled, true);
  assert.equal(res.displayAnswers.length, 2);

  const pickedTexts = res.displayAnswers.map((idx) => res.choices[idx]).sort();
  assert.deepEqual(pickedTexts, ['TCP', 'UDP']);

  // Chọn đủ 2 đáp án đúng theo vị trí hiển thị mới (không phụ thuộc thứ tự click)
  assert.equal(
    gradeShuffledChoices([...res.displayAnswers].reverse(), res.originalAnswers, res.order).ok,
    true
  );

  // Chọn thiếu 1 đáp án -> sai
  assert.equal(
    gradeShuffledChoices([res.displayAnswers[0]], res.originalAnswers, res.order).ok,
    false
  );
});

test('không trộn khi tắt cấu hình enabled=false', () => {
  const q = {
    kind: 'single',
    choices: ['Một', 'Hai', 'Ba', 'Bốn'],
    answers: [2],
  };
  const res = shuffleQuestionChoices(q, { enabled: false });
  assert.equal(res.shuffled, false);
  assert.equal(res.analysis.reason, 'disabled');
  assert.deepEqual(res.order, [0, 1, 2, 3]);
  assert.deepEqual(res.displayAnswers, [2]);
});

test('không trộn câu Đúng/Sai (tiếng Việt và tiếng Anh)', () => {
  for (const pair of [
    ['Đúng', 'Sai'],
    ['True', 'False'],
    ['Có', 'Không'],
    ['Yes', 'No'],
  ]) {
    const a = analyzeChoiceShuffle({ kind: 'single', choices: pair, answers: [0] });
    assert.equal(a.action, 'skip');
    assert.equal(a.reason, 'true_false');
  }
});

test('không trộn lựa chọn tham chiếu chéo chữ cái ("Cả A và B", "Chỉ B và C")', () => {
  const q1 = {
    kind: 'single',
    choices: ['RAM', 'ROM', 'Cả A và B', 'CPU'],
    answers: [2],
  };
  const a1 = analyzeChoiceShuffle(q1);
  assert.equal(a1.action, 'skip');
  assert.equal(a1.reason, 'choice_cross_ref');

  const q2 = {
    kind: 'single',
    choices: ['X', 'Y', 'Z', 'Chỉ A và C'],
    answers: [3],
  };
  const a2 = analyzeChoiceShuffle(q2);
  assert.equal(a2.action, 'skip');
  assert.equal(a2.reason, 'choice_cross_ref');
});

test('ghim cố định "Tất cả đáp án trên" ở cuối và vẫn trộn các lựa chọn phía trên', () => {
  const q = {
    kind: 'single',
    choices: ['Lựa chọn 1', 'Lựa chọn 2', 'Lựa chọn 3', 'Tất cả đáp án trên'],
    answers: [3],
  };
  const res = shuffleQuestionChoices(q, { enabled: true, rand: seededRand(3) });
  assert.equal(res.shuffled, true);
  assert.equal(res.analysis.action, 'pin-last');
  assert.equal(res.analysis.pinnedTailCount, 1);
  assert.equal(res.choices[3], 'Tất cả đáp án trên');
  assert.equal(res.order[3], 3);
  assert.deepEqual(res.displayAnswers, [3]);
  assert.equal(gradeShuffledChoices([3], res.originalAnswers, res.order).ok, true);
});

test('không trộn nếu "Tất cả đáp án trên" không nằm ở cuối', () => {
  const q = {
    kind: 'single',
    choices: ['Lựa chọn 1', 'Tất cả đáp án trên', 'Lựa chọn 2', 'Lựa chọn 3'],
    answers: [1],
  };
  const a = analyzeChoiceShuffle(q);
  assert.equal(a.action, 'skip');
  assert.equal(a.reason, 'aggregate_not_last');
});

test('không trộn khi explanation nhắc chữ cái đáp án (gồm dạng liệt kê "đáp án A, C" và "(B)")', () => {
  const cases = [
    'Vì đáp án A là chính xác nhất.',
    'Cần chọn đáp án A, C vì cả hai đều đúng.',
    'Phương án B và D không thỏa mãn điều kiện.',
    'Xem giải thích ở (B) để hiểu thêm.',
    'A đúng vì giá trị luôn dương.',
    'Option C is the standard port.',
  ];
  for (const exp of cases) {
    assert.equal(hasAnswerLetterReference(exp, 4), true, `Phải bắt được: "${exp}"`);
    const a = analyzeChoiceShuffle({
      kind: 'single',
      choices: ['1', '2', '3', '4'],
      answers: [0],
      explanation: exp,
    });
    assert.equal(a.action, 'skip');
    assert.equal(a.reason, 'explanation_ref');
  }
});

test('kiểm tra cả lời giải thích riêng của từng lựa chọn', () => {
  const q = {
    kind: 'single',
    choices: [
      { text: 'Phương án một', explanation: 'Giống với (B) nhưng sai đơn vị.' },
      { text: 'Phương án hai' },
      { text: 'Phương án ba' },
    ],
    answers: [1],
    explanation: 'Giải thích chung không nhắc chữ cái.',
  };
  const a = analyzeChoiceShuffle(q);
  assert.equal(a.action, 'skip');
  assert.equal(a.reason, 'explanation_ref');
});

test('KHÔNG nhận nhầm thuật ngữ bình thường như "Vitamin A", "nhóm máu A", "f(A)", "đáp án đúng"', () => {
  const safeExplanations = [
    'Vitamin A giúp tăng cường thị lực và bảo vệ giác mạc.',
    'Người có nhóm máu A và B đều có kháng nguyên tương ứng.',
    'Biến A đúng là hằng số trong phương trình f(A) = 2x.',
    'Đáp án đúng là 42 vì 6 × 7 = 42.',
    'Hãy chọn cách tối ưu nhất về bộ nhớ.',
  ];
  for (const exp of safeExplanations) {
    assert.equal(hasAnswerLetterReference(exp, 4), false, `Không được nhận nhầm: "${exp}"`);
    const a = analyzeChoiceShuffle({
      kind: 'single',
      choices: ['10', '20', '42', '50'],
      answers: [2],
      explanation: exp,
    });
    assert.equal(a.action, 'shuffle', `Phải cho phép trộn với giải thích: "${exp}"`);
  }
});
