import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateDeckJson,
  formatDeckJson,
  findItemLineInJson,
  deckToJsonString,
} from '../src/views/editor/jsonvalidate.js';
import {
  findJsonMatches,
  tokenizeJson,
  highlightJsonHtml,
} from '../src/views/editor/jsonhighlight.js';
import { createEditorState } from '../src/views/editor/state.js';
import { createActions } from '../src/views/editor/actions.js';

function makeSampleDeck() {
  return {
    meta: { id: 'deck-json-1', title: 'Bộ thẻ kiểm thử JSON', kind: 'quiz', lang: 'vi' },
    items: [
      { id: 'q-001', type: 'single', question: '2 + 2 = ?', choices: ['3', '4'], answer: [1] },
      { id: 'q-002', type: 'single', question: '3 + 3 = ?', choices: ['5', '6'], answer: [1] },
    ],
  };
}

test('jsonvalidate: JSON hợp lệ vượt qua kiểm tra cú pháp và cho phép chuyển sang Thủ công', () => {
  const text = deckToJsonString(makeSampleDeck());
  const res = validateDeckJson(text);
  assert.equal(res.ok, true);
  assert.equal(res.syntaxError, null);
  assert.equal(res.canSwitchToVisual, true);
  assert.equal(res.errorCount, 0);
  assert.equal(res.warningCount, 0);
});

test('jsonvalidate: phát hiện lỗi cú pháp JSON kèm số dòng và chặn chuyển chế độ', () => {
  const broken = '{\n  "meta": { "id": "d1", "title": "Test" }\n  "items": []\n}';
  const res = validateDeckJson(broken);
  assert.equal(res.ok, false);
  assert.ok(res.syntaxError);
  assert.equal(res.canSwitchToVisual, false);
  assert.ok(res.syntaxError.line >= 2);
  assert.equal(res.diagnostics[0].scope, 'syntax');
});

test('jsonvalidate: phát hiện lỗi cấu trúc (thiếu id / trùng id / items không phải mảng)', () => {
  const dupDeck = makeSampleDeck();
  dupDeck.items[1].id = 'q-001';
  const resDup = validateDeckJson(deckToJsonString(dupDeck));
  assert.equal(resDup.canSwitchToVisual, false);
  assert.match(resDup.switchBlockReason, /Trùng id/);

  const badItems = JSON.stringify({ meta: { id: 'd1', title: 'T' }, items: 'not-array' }, null, 2);
  const resBad = validateDeckJson(badItems);
  assert.equal(resBad.canSwitchToVisual, false);
  assert.match(resBad.switchBlockReason, /items/);
});

test('jsonvalidate: mục thiếu nội dung vẫn cho phép chuyển sang Thủ công và định vị đúng dòng', () => {
  const deck = makeSampleDeck();
  deck.items[1].question = '';
  const text = deckToJsonString(deck);
  const res = validateDeckJson(text);
  assert.equal(res.canSwitchToVisual, true);
  assert.equal(res.errorCount > 0, true);
  const itemDiag = res.diagnostics.find(d => d.itemId === 'q-002');
  assert.ok(itemDiag);
  assert.equal(itemDiag.line, findItemLineInJson(text, 'q-002', 1));
  assert.ok(itemDiag.line > 5);
});

test('jsonvalidate: kiểm tra ảnh bị thiếu trong assetsMap', () => {
  const deck = makeSampleDeck();
  deck.items[0].image = 'assets/missing.png';
  const res = validateDeckJson(deckToJsonString(deck), { assetsMap: new Map() });
  assert.equal(res.canSwitchToVisual, true);
  assert.ok(res.diagnostics.some(d => d.level === 'warn' && /missing\.png/.test(d.message)));
});

test('formatDeckJson: định dạng lại JSON hợp lệ và từ chối JSON lỗi', () => {
  const compact = '{"meta":{"id":"d1"},"items":[]}';
  const ok = formatDeckJson(compact);
  assert.equal(ok.ok, true);
  assert.ok(ok.text.includes('\n'));

  const bad = formatDeckJson('{"meta": }');
  assert.equal(bad.ok, false);
  assert.ok(bad.syntaxError);
});

test('editor actions: chuyển qua lại Thủ công <-> JSON đồng bộ dữ liệu, chặn khi lỗi cú pháp và hỗ trợ Lưu', async () => {
  const entry = {
    deckKey: 'json-mode-test',
    path: '/tmp/test.sdeck',
    deck: makeSampleDeck(),
  };
  const state = createEditorState({ entry });
  assert.equal(state.editorMode, 'visual');

  let jsonBuffer = '';
  let modalErrorArgs = null;
  let savedPayload = null;
  let lastToast = '';

  const mockJsonPane = {
    loadFromDeck(d) { jsonBuffer = deckToJsonString(d); },
    markSynced() {},
    getText() { return jsonBuffer; },
    validateNow() { return validateDeckJson(jsonBuffer); },
    jumpToLine() {},
    focus() {},
    refreshAssets() {},
  };

  const mockUi = {
    renderTopbar: () => {},
    syncResponsive: () => {},
    syncPanes: () => {
      if (state.editorMode === 'json') mockJsonPane.loadFromDeck(state.getDeck());
    },
    showToast: msg => { lastToast = msg; },
  };

  const mockModals = {
    openJsonSwitchErrorModal: args => { modalErrorArgs = args; },
    openConfirmModal: () => {},
    openUnsavedModal: () => {},
  };

  const mockPanes = {
    list: { render: () => {}, scrollToItem: () => {}, patchRow: () => {}, setIncompleteFilter: () => {} },
    form: { render: () => {}, focusPrimaryField: () => {}, updateValidationUI: () => {}, restoreCursor: () => {} },
    preview: { render: () => {} },
    json: mockJsonPane,
  };

  const mockServices = {
    persistLayoutSettings: async () => {},
    refreshAssets: async () => [],
    removeAsset: async () => ({ ok: true }),
    saveDeck: async jsonText => {
      savedPayload = jsonText;
      return { ok: true, path: '/tmp/test.sdeck', deck: JSON.parse(jsonText), deckText: jsonText, issues: [], assetCount: 0 };
    },
  };

  // Mock window.api tối thiểu cho performSave
  globalThis.window = globalThis.window || {};
  globalThis.window.api = { deleteDraft: () => {} };

  const actions = createActions({
    state,
    services: mockServices,
    ui: mockUi,
    modals: mockModals,
    panes: mockPanes,
    appActions: {},
  });

  // 1. Chuyển sang JSON
  assert.equal(actions.switchEditorMode('json'), true);
  assert.equal(state.editorMode, 'json');
  assert.ok(jsonBuffer.includes('Bộ thẻ kiểm thử JSON'));

  // 2. Sửa nội dung JSON hợp lệ rồi chuyển về Thủ công -> đồng bộ vào state
  const edited = JSON.parse(jsonBuffer);
  edited.meta.title = 'Tiêu đề mới từ JSON';
  edited.items.push({ id: 'q-003', type: 'card', front: 'Mặt trước', back: 'Mặt sau' });
  jsonBuffer = JSON.stringify(edited, null, 2);

  assert.equal(actions.switchEditorMode('visual'), true);
  assert.equal(state.editorMode, 'visual');
  assert.equal(state.getDeck().meta.title, 'Tiêu đề mới từ JSON');
  assert.equal(state.getDeck().items.length, 3);
  assert.equal(state.dirty, true);

  // 3. Undo quay lại trạng thái trước khi sửa JSON
  actions.performUndo();
  assert.equal(state.getDeck().items.length, 2);
  actions.performRedo();
  assert.equal(state.getDeck().items.length, 3);

  // 4. Chuyển lại JSON, cố tình làm hỏng cú pháp -> chặn chuyển & chặn Lưu
  assert.equal(actions.switchEditorMode('json'), true);
  jsonBuffer = '{ "meta": { "id": "broken" ';
  assert.equal(actions.switchEditorMode('visual'), false);
  assert.equal(state.editorMode, 'json');
  assert.ok(modalErrorArgs && typeof modalErrorArgs.onDiscardAndSwitch === 'function');

  const saveBroken = await actions.performSave(false);
  assert.equal(saveBroken, false);
  assert.match(lastToast, /Không thể lưu/);

  // 5. Chọn "Bỏ thay đổi JSON & chuyển" -> khôi phục an toàn về Thủ công
  modalErrorArgs.onDiscardAndSwitch();
  assert.equal(state.editorMode, 'visual');
  assert.equal(state.getDeck().items.length, 3);

  // 6. Chuyển lại JSON, sửa hợp lệ và Lưu thành công ngay từ chế độ JSON
  assert.equal(actions.switchEditorMode('json'), true);
  const edited2 = JSON.parse(jsonBuffer);
  edited2.meta.title = 'Lưu từ JSON';
  jsonBuffer = JSON.stringify(edited2, null, 2);

  const saveOk = await actions.performSave(false);
  assert.equal(saveOk, true);
  assert.equal(state.dirty, false);
  assert.ok(savedPayload && JSON.parse(savedPayload).meta.title === 'Lưu từ JSON');
});

test('jsonhighlight: phân tách token key/string/number/bool/null/brace và escape HTML an toàn', () => {
  const sample = '{\n  "title": "<script>alert(1)</script>",\n  "count": 42,\n  "ok": true,\n  "empty": null\n}';
  const tokens = tokenizeJson(sample);
  const classes = new Set(tokens.map(t => t.cls).filter(Boolean));
  assert.ok(classes.has('tok-key'));
  assert.ok(classes.has('tok-str'));
  assert.ok(classes.has('tok-num'));
  assert.ok(classes.has('tok-bool'));
  assert.ok(classes.has('tok-null'));
  assert.ok(classes.has('tok-brace'));
  assert.ok(classes.has('tok-punct'));

  const html = highlightJsonHtml(sample);
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('<span class="tok-key">"title"</span>'));
});

test('jsonhighlight: tìm kiếm không phân biệt/có phân biệt hoa thường và đánh dấu active match', () => {
  const sample = '{\n  "topic": "Việt Bắc",\n  "note": "việt bắc 1947"\n}';
  const insensitive = findJsonMatches(sample, 'Việt Bắc', { caseSensitive: false });
  assert.equal(insensitive.length, 2);

  const sensitive = findJsonMatches(sample, 'Việt Bắc', { caseSensitive: true });
  assert.equal(sensitive.length, 1);

  const html = highlightJsonHtml(sample, { matches: insensitive, activeMatchIndex: 1 });
  assert.ok(html.includes('<mark class="json-find-hit">Việt Bắc</mark>'));
  assert.ok(html.includes('<mark class="json-find-hit active">việt bắc</mark>'));
});

