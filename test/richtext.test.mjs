import assert from 'node:assert/strict';
import test from 'node:test';
import { makeRich, toPlain, assetUrl, renderMarkdown, renderInlineMarkdown } from '../src/core/richtext.js';

test('toPlain: loại bỏ định dạng Markdown, LaTeX, ảnh để lấy văn bản thuần', () => {
  assert.equal(toPlain('**In đậm** và *nghiêng*'), 'In đậm và nghiêng');
  assert.equal(toPlain('`code` và [link](url)'), 'code và [link](url)');
  assert.equal(toPlain('![ảnh](img/a.png) văn bản'), 'văn bản');
  assert.equal(toPlain('> Trích dẫn\n## Tiêu đề'), 'Trích dẫn Tiêu đề');
  assert.equal(toPlain('Công thức $\\frac{1}{2}$ và $$\\int_0^1 x^2 dx$$'), 'Công thức và');
});

test('assetUrl: chỉ nhận đường dẫn tương đối đuôi ảnh, chặn http, file, data, //', () => {
  assert.equal(assetUrl('img/pic.png', 'key1'), 'asset://key1/img/pic.png');
  assert.equal(assetUrl('img/sub/photo.jpg', 'key1'), 'asset://key1/img/sub/photo.jpg');

  // Chặn http, https, file, data, //
  assert.equal(assetUrl('http://example.com/a.png', 'key1'), null);
  assert.equal(assetUrl('https://example.com/a.png', 'key1'), null);
  assert.equal(assetUrl('file:///etc/passwd', 'key1'), null);
  assert.equal(assetUrl('data:image/png;base64,...', 'key1'), null);
  assert.equal(assetUrl('//example.com/a.png', 'key1'), null);

  // Chặn file không phải ảnh
  assert.equal(assetUrl('deck.json', 'key1'), null);
  assert.equal(assetUrl('img/script.js', 'key1'), null);
});

test('makeRich: render Markdown và ảnh qua asset://', () => {
  const rich = makeRich('deck-abc');

  // Markdown cơ bản
  const html = rich.html('# Tiêu đề\n\nĐoạn văn với `code` và **đậm**.');
  assert.match(html, /<h1[^>]*>Tiêu đề<\/h1>/);
  assert.match(html, /<code>code<\/code>/);
  assert.match(html, /<strong>đậm<\/strong>/);

  // Ảnh hợp lệ trong gói -> src asset://...
  const imgHtml = rich.html('![Biểu đồ](img/graph.svg)');
  assert.match(imgHtml, /<img class="rich-img" loading="lazy" src="asset:\/\/deck-abc\/img\/graph\.svg" alt="Biểu đồ"/);

  // Ảnh ngoài (http) -> bị chặn thành img-bad
  const badImgHtml = rich.html('![web](https://bad.com/hack.png)');
  assert.match(badImgHtml, /<span class="img-bad">/);
});

test('makeRich: KaTeX inline $...$ và block $$...$$', () => {
  const rich = makeRich('deck-abc');

  // Inline formula
  const inline = rich.inline('Tính $\\frac{a}{b}$');
  assert.match(inline, /<span class="katex">/);
  assert.match(inline, /katex-html/);

  // Inline formula trong ngoặc đơn ($a \neq 0$)
  const parenFormula = rich.inline('Phương trình $ax^2 + bx + c = 0$ ($a \\neq 0$)?');
  const countKatex = (parenFormula.match(/class="katex"/g) || []).length;
  assert.equal(countKatex >= 2, true, 'Cả hai công thức kể cả trong ngoặc đều phải được render');

  // Block formula
  const block = rich.html('$$\\int_0^1 x^2\\,dx$$');
  assert.match(block, /<span class="katex-display">/);
  assert.match(block, /<span class="katex">/);

  // KaTeX sai cú pháp không làm crash app, hiển thị mã báo lỗi
  const badLatex = rich.inline('$\\invalidMacro{123}$');
  assert.ok(typeof badLatex === 'string');
});

test('makeRich: bảo mật (loại bỏ script, onerror, href javascript)', () => {
  const rich = makeRich('deck-abc');

  // Script tag bị loại bỏ
  const dangerous = rich.html('<script>alert("xss")</script>Nội dung');
  assert.doesNotMatch(dangerous, /<script>/i);

  // onerror trong thẻ img bị loại
  const imgXss = rich.html('<img src="x" onerror="alert(1)">');
  assert.doesNotMatch(imgXss, /onerror/i);

  // KaTeX href javascript không sinh link javascript:
  const katexXss = rich.html('$\\href{javascript:alert(1)}{Click}$');
  assert.doesNotMatch(katexXss, /<a\s[^>]*href=["']?javascript:/i);
});

test('renderMarkdown và renderInlineMarkdown xuất HTML an toàn', () => {
  const html = renderMarkdown('**Chữ đậm**', 'deck-1');
  assert.match(html, /<strong>Chữ đậm<\/strong>/);

  const inline = renderInlineMarkdown('*Chữ nghiêng*', 'deck-1');
  assert.match(inline, /<em>Chữ nghiêng<\/em>/);
});

test('highlight: hỗ trợ 3 màu cố định, mặc định xanh lá, giữa câu và nhiều cụm trên 1 dòng', () => {
  const rich = makeRich('deck-1');

  assert.match(rich.inline('==xanh=='), /<mark class="hl hl-green">xanh<\/mark>/);
  assert.match(rich.inline('==g:xanh=='), /<mark class="hl hl-green">xanh<\/mark>/);
  assert.match(rich.inline('==green:xanh=='), /<mark class="hl hl-green">xanh<\/mark>/);
  assert.match(rich.inline('==y:vàng=='), /<mark class="hl hl-yellow">vàng<\/mark>/);
  assert.match(rich.inline('==yellow:vàng=='), /<mark class="hl hl-yellow">vàng<\/mark>/);
  assert.match(rich.inline('==r:đỏ=='), /<mark class="hl hl-red">đỏ<\/mark>/);
  assert.match(rich.inline('==red:đỏ=='), /<mark class="hl hl-red">đỏ<\/mark>/);
  assert.match(rich.inline('==R:ĐỎ=='), /<mark class="hl hl-red">ĐỎ<\/mark>/);

  const multi = rich.html('Chọn ==một== và ==y:hai== và ==r:ba== nhất.');
  assert.match(multi, /Chọn <mark class="hl hl-green">một<\/mark> và <mark class="hl hl-yellow">hai<\/mark> và <mark class="hl hl-red">ba<\/mark> nhất\./);
});

test('highlight: hỗ trợ markdown lồng bên trong và dấu == ở giữa nội dung', () => {
  const rich = makeRich('deck-1');

  assert.match(rich.inline('==**đậm**=='), /<mark class="hl hl-green"><strong>đậm<\/strong><\/mark>/);
  assert.match(rich.inline('==a == b=='), /<mark class="hl hl-green">a == b<\/mark>/);
  assert.match(rich.inline('==chú ý `a == b` nhé=='), /<mark class="hl hl-green">chú ý <code>a == b<\/code> nhé<\/mark>/);
});

test('highlight: tương thích biến shell có $ và công thức LaTeX', () => {
  const rich = makeRich('deck-1');

  const shell1 = rich.inline('==$HOME== khác gì $PATH');
  assert.match(shell1, /<mark class="hl hl-green">\$HOME<\/mark> khác gì \$PATH/);

  const shell2 = rich.inline('==$HOME== và ==$PATH==');
  assert.match(shell2, /<mark class="hl hl-green">\$HOME<\/mark> và <mark class="hl hl-green">\$PATH<\/mark>/);

  const shell3 = rich.inline('==$HOME== và ==${PATH}==');
  assert.match(shell3, /<mark class="hl hl-green">\$HOME<\/mark> và <mark class="hl hl-green">\$\{PATH\}<\/mark>/);

  const shell4 = rich.inline('==$HOME== và ==$?==');
  assert.match(shell4, /<mark class="hl hl-green">\$HOME<\/mark> và <mark class="hl hl-green">\$\?<\/mark>/);

  const shell5 = rich.inline('==$HOME== khác gì "$(pwd)"');
  assert.match(shell5, /<mark class="hl hl-green">\$HOME<\/mark> khác gì (&quot;|")\$\(pwd\)(&quot;|")/);

  const mathInside = rich.inline('==$a == b$==');
  assert.match(mathInside, /<mark class="hl hl-green"><span class="katex">/);
});

test('highlight: không nhận nhầm so sánh ==, biểu thức, base64, code span hay LaTeX', () => {
  const rich = makeRich('deck-1');

  for (const sample of [
    'Khi a == b và c == d thì sao?',
    'a==b && c==d',
    '==x `==',
    '==x `==`',
    '==x $a==b$',
    'Chuỗi base64 YWJj== kết thúc',
    '`==not highlighted==`',
    '== không khớp vì có dấu cách ==',
  ]) {
    const out = rich.html(sample);
    assert.doesNotMatch(out, /<mark\b/, `Không được highlight: ${sample}`);
  }
});

test('toPlain: gỡ cú pháp highlight nhưng giữ nguyên == trong code và văn bản thường', () => {
  assert.equal(toPlain('Chọn ==r:không== đúng và ==xanh=='), 'Chọn không đúng và xanh');
  assert.equal(toPlain('==y:lưu ý== khi dùng ==$HOME== khác gì $PATH'), 'lưu ý khi dùng $HOME khác gì $PATH');
  assert.equal(toPlain('==$HOME== và ==${PATH}=='), '$HOME và ${PATH}');
  assert.equal(toPlain('==$HOME== và ==$?=='), '$HOME và $?');
  assert.equal(toPlain('==$HOME== khác gì "$(pwd)"'), '$HOME khác gì "$(pwd)"');
  assert.equal(toPlain('Khi a == b và c == d'), 'Khi a == b và c == d');
  assert.equal(toPlain('Chạy `if (a==b || c==d)` nhé'), 'Chạy if (a==b || c==d) nhé');
  assert.equal(toPlain('```\nif (a==b || c==d)\n```\nChọn ==r:đúng=='), 'if (a==b || c==d) Chọn đúng');
  // Các biến thể fenced code & inline code nhiều dòng chuẩn CommonMark
  assert.equal(toPlain('   ```js\nif (a == b) { "==x==" }\n   ```'), 'js if (a == b) { "==x==" }');
  assert.equal(toPlain('~~~\nif (a == b) { "==x==" }\n~~~'), 'if (a == b) { "==x==" }');
  assert.equal(toPlain('````md\n```\n==keep==\n```\n````'), 'md ==keep==');
  assert.equal(toPlain('```js\n// unclosed\n==keep=='), 'js // unclosed ==keep==');
  assert.equal(toPlain('Inline `a\n==keep==` end'), 'Inline a ==keep== end');
});
