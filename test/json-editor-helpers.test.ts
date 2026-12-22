import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findItemsRanges,
  findItemIndexAtOffset,
  insertItemTemplateIntoJson,
} from '../src/ui/features/editor/jsonEditorHelpers.js';

test('findItemsRanges & findItemIndexAtOffset: định vị đúng câu hỏi chứa con trỏ, không nhầm chuỗi "items" trong nội dung', () => {
  const deck = {
    meta: {
      id: 'demo',
      title: 'Bộ có chữ "items": [ { "id": "fake" } ]',
      customMetaFlag: true,
    },
    items: [
      { id: 'q1', type: 'single', question: 'Câu 1 có "items": [1,2]', choices: ['A', 'B'], answer: [0] },
      { id: 'q2', type: 'card', front: 'Mặt trước', back: 'Mặt sau' },
    ],
  };
  const json = JSON.stringify(deck, null, 2);

  const ranges = findItemsRanges(json);
  assert.equal(ranges.length, 2);

  const q1Pos = json.indexOf('"q1"');
  const q2Pos = json.indexOf('"Mặt sau"');
  const metaPos = json.indexOf('"customMetaFlag"');

  assert.equal(findItemIndexAtOffset(json, q1Pos), 0);
  assert.equal(findItemIndexAtOffset(json, q2Pos), 1);
  assert.equal(findItemIndexAtOffset(json, metaPos), -1);
});

test('insertItemTemplateIntoJson: chèn câu mẫu hợp lệ, tránh trùng id và giữ nguyên mọi trường lạ', () => {
  const deck = {
    meta: { id: 'd1', title: 'Demo', unknownMeta: { nested: 123 } },
    extraRootField: 'keep-me',
    items: [
      { id: 'q1', type: 'single', question: 'Hi', choices: ['A', 'B'], answer: [0], customItemProp: 42 },
    ],
  };
  const json = JSON.stringify(deck, null, 2);

  const res = insertItemTemplateIntoJson(json, 'vocab');
  assert.equal(res.ok, true);
  if (!res.ok) return;

  assert.equal(res.insertedIndex, 1);
  const parsed = JSON.parse(res.text);
  assert.equal(parsed.extraRootField, 'keep-me');
  assert.deepEqual(parsed.meta.unknownMeta, { nested: 123 });
  assert.equal(parsed.items[0].customItemProp, 42);
  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.items[1].type, 'vocab');
  assert.notEqual(parsed.items[1].id, 'q1');
  assert.equal(findItemIndexAtOffset(res.text, res.cursorOffset), 1);
});

test('insertItemTemplateIntoJson: từ chối chèn khi JSON lỗi cú pháp và trả đúng dòng lỗi', () => {
  const broken = '{\n  "meta": { "id": "d1" },\n  "items": [\n    { "id": "q1", }\n  ]\n}';
  const res = insertItemTemplateIntoJson(broken, 'single');
  assert.equal(res.ok, false);
  if (res.ok) return;

  assert.ok(res.line >= 1);
  assert.ok(res.column >= 1);
  assert.match(res.message, /lỗi cú pháp/i);
});

test('insertItemTemplateIntoJson: từ chối chèn khi thiếu mảng items', () => {
  const noItems = JSON.stringify({ meta: { id: 'd1', title: 'Test' } }, null, 2);
  const res = insertItemTemplateIntoJson(noItems, 'fill');
  assert.equal(res.ok, false);
  if (res.ok) return;

  assert.match(res.message, /items/i);
});
