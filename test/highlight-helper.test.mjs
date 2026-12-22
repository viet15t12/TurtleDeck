import assert from 'node:assert/strict';
import test from 'node:test';
import { applyHighlightTransform } from '../src/ui/features/editor/highlightHelper.ts';

function apply(text, start, end, color) {
  const t = applyHighlightTransform(text, start, end, color);
  const nextText = text.slice(0, t.replaceStart) + t.replacement + text.slice(t.replaceEnd);
  return { ...t, nextText, selected: nextText.slice(t.nextSelStart, t.nextSelEnd) };
}

test('applyHighlightTransform: bọc vùng chữ đang chọn theo 3 màu', () => {
  const g = apply('Chọn lệnh không xóa', 10, 15, 'green');
  assert.equal(g.nextText, 'Chọn lệnh ==không== xóa');
  assert.equal(g.selected, 'không');

  const y = apply('Chọn lệnh không xóa', 10, 15, 'yellow');
  assert.equal(y.nextText, 'Chọn lệnh ==y:không== xóa');
  assert.equal(y.selected, 'không');

  const r = apply('Chọn lệnh không xóa', 10, 15, 'red');
  assert.equal(r.nextText, 'Chọn lệnh ==r:không== xóa');
  assert.equal(r.selected, 'không');
});

test('applyHighlightTransform: không chọn chữ sẽ chèn mẫu và chọn sẵn phần nội dung', () => {
  const g = apply('Câu hỏi ', 8, 8, 'green');
  assert.equal(g.nextText, 'Câu hỏi ==từ khóa==');
  assert.equal(g.selected, 'từ khóa');

  const r = apply('Câu hỏi ', 8, 8, 'red');
  assert.equal(r.nextText, 'Câu hỏi ==r:từ khóa==');
  assert.equal(r.selected, 'từ khóa');
});

test('applyHighlightTransform: bấm cùng màu trên đoạn đã highlight sẽ gỡ highlight', () => {
  const g = apply('Chọn ==không== xóa', 7, 12, 'green');
  assert.equal(g.nextText, 'Chọn không xóa');
  assert.equal(g.selected, 'không');

  const r = apply('Chọn ==r:không== xóa', 5, 16, 'red');
  assert.equal(r.nextText, 'Chọn không xóa');
  assert.equal(r.selected, 'không');

  // Con trỏ nằm bên trong highlight (không bôi đen) vẫn gỡ được
  const cursorInside = apply('Chọn ==y:không== xóa', 11, 11, 'yellow');
  assert.equal(cursorInside.nextText, 'Chọn không xóa');
  assert.equal(cursorInside.selected, 'không');
});

test('applyHighlightTransform: bấm khác màu trên đoạn đã highlight sẽ đổi màu (không lồng ====)', () => {
  const gToR = apply('Chọn ==không== xóa', 7, 12, 'red');
  assert.equal(gToR.nextText, 'Chọn ==r:không== xóa');
  assert.equal(gToR.selected, 'không');

  const rToY = apply('Chọn ==r:không== xóa', 9, 14, 'yellow');
  assert.equal(rToY.nextText, 'Chọn ==y:không== xóa');
  assert.equal(rToY.selected, 'không');

  const yToG = apply('Chọn ==y:không== xóa', 9, 14, 'green');
  assert.equal(yToG.nextText, 'Chọn ==không== xóa');
  assert.equal(yToG.selected, 'không');

  // Đổi màu khi dùng alias dài ==red:...==
  const aliasSwap = apply('Chọn ==red:không== xóa', 11, 16, 'green');
  assert.equal(aliasSwap.nextText, 'Chọn ==không== xóa');
  assert.equal(aliasSwap.selected, 'không');
});

test('applyHighlightTransform: tránh sinh ==== lồng khi chọn dư khoảng trắng, xuống dòng hoặc chồng nhiều highlight', () => {
  // Chọn dư dấu cách quanh highlight cùng màu -> gỡ highlight
  const straySpace = apply('Chọn ==không== xóa', 4, 15, 'green');
  assert.equal(straySpace.nextText, 'Chọn không xóa');

  // Chọn dính \n đầu -> vẫn nhận ra ==x== và gỡ
  const strayNewline = apply('\n==x==', 0, 6, 'green');
  assert.equal(strayNewline.nextText, '\nx');

  // Chọn lấn 1 phần highlight sang khoảng trắng -> đổi màu gọn, không lồng ====
  const partialOverlap = apply('Chọn ==không== xóa', 7, 15, 'red');
  assert.equal(partialOverlap.nextText, 'Chọn ==r:không== xóa');

  // Chọn bao trùm nhiều highlight -> gộp gọn thành 1 highlight, không lồng ====
  const multiSpan = apply('Chọn ==một== và ==hai==', 0, 23, 'red');
  assert.equal(multiSpan.nextText, '==r:Chọn một và hai==');

  // Chọn vắt qua nhiều dòng -> không bọc vỡ cú pháp
  const multiLine = apply('dòng1\ndòng2', 3, 8, 'green');
  assert.equal(multiLine.nextText, 'dòng1\ndòng2');
});
