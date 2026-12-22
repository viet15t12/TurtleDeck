# Thiết kế: Tô nổi (Highlight) từ khóa 3 màu trong câu hỏi

**Ngày:** 2026-12-22
**Quy mô:** Thay đổi nhỏ (Small change)

## Mục tiêu & Lý do
Cho phép người dùng tô nổi các từ khóa quan trọng trong nội dung câu hỏi khi soạn/chỉnh sửa bộ thẻ hoặc chỉnh sửa trực tiếp file JSON, giúp khi ôn tập dễ quét mắt và ghi nhớ hơn.

## Phạm vi
- **Mục tiêu:**
  - Hỗ trợ đúng **3 màu cố định**: **xanh lá** (mặc định), **vàng**, **đỏ**.
  - Cú pháp ngắn gọn, dễ gõ trong JSON:
    - `==từ khóa==` (hoặc `==g:từ khóa==` / `==green:từ khóa==`) → **Xanh lá**
    - `==y:từ khóa==` (hoặc `==yellow:từ khóa==`) → **Vàng**
    - `==r:từ khóa==` (hoặc `==red:từ khóa==`) → **Đỏ**
  - Tự động hiển thị ở mọi nơi dùng `RichText` (ôn bài, thi thử, học, ghép thẻ, xem trước trong Editor).
  - Độ sáng/tương phản màu highlight được cân chỉnh riêng giữa nhóm theme **sáng** (`color-scheme: light`) và **tối** (`color-scheme: dark`), được kiểm chứng toán học trong `npm run check:contrast` trên toàn bộ 16 theme.
  - Hỗ trợ 3 nút tô nhanh (Xanh / Vàng / Đỏ) trên ô nhập Câu hỏi trong `VisualEditor` với hành vi toggle/đổi màu rõ ràng và giữ được `Ctrl+Z`.
  - `toPlain()` dùng chung luật nhận diện highlight (bỏ qua code và LaTeX) để TTS đọc tự nhiên, tìm kiếm và sao chép sạch ký tự mà không làm mất `==` trong code.
- **Không làm (Non-goals):**
  - Không làm highlight tương tác trực tiếp trong màn hình ôn bài (`StudySession`) hay lưu vào `progress.meta`.
  - Không cho phép chọn màu tùy ý ngoài 3 màu cố định.
- **Tránh (Anti-goals):**
  - Không nhận nhầm `==` trong văn bản thường (`Khi a == b và c == d`), biểu thức không có khoảng trắng (`a==b && c==d`), chuỗi base64 kết thúc bằng `==`, code span/block (`` `a == b` ``), hay công thức LaTeX (`$x == y$`).
  - Không hard-code mã màu hex/rgb trong `src/ui/` (phải pass `npm run check:hex` và `npm run check:contrast`).

## Các phương án đã cân nhắc
1. **Cú pháp Markdown `==...==` trong `richtext.js` + 3 nút tô nhanh ở `VisualEditor` (Đã chọn):** Gọn khi edit JSON tay, tự động chạy ở mọi view dùng `RichText`, thuận tiện khi soạn trực quan. *(Đã quét `data/` hiện tại: 0 deck mẫu chứa `==`.)*
2. **Chỉ làm cú pháp `==...==` + CSS, không thêm nút ở `VisualEditor`:** Gọn nhất nhưng khi dùng trình soạn thảo trực quan phải gõ tay hoàn toàn.
3. **Thẻ HTML `<mark>` hoặc tách mảng `highlights` riêng trong JSON (Loại):** Rườm rà khi sửa JSON tay, dễ lệch chỉ số khi chỉnh sửa nội dung câu hỏi.

## Chi tiết thiết kế

### 1. Luật nhận diện & Parser (`src/core/richtext.js`)
Dùng chung một hàm quét `matchHighlight(src, prevChar)` cho cả `marked` inline extension và `toPlain()`:
- **Ranh giới mở:** ký tự ngay trước `==` mở (`prevChar`, lấy từ cuối token inline trước đó trong `marked` hoặc ký tự `i - 1` trong `toPlain`) **không** được là chữ, số hoặc `=` (`!/[\p{L}\p{N}=]/u`). Nhờ đó `a==b && c==d` và chuỗi base64 kết thúc bằng `==` bị loại ngay.
- **Tiền tố màu tùy chọn:** ngay sau `==` mở có thể có `(g|green|y|yellow|r|red):` (không phân biệt hoa thường); nếu không có thì mặc định `green`.
- **Không có khoảng trắng cạnh dấu mở/đóng:** ký tự đầu tiên của nội dung (ngay sau `==` hoặc ngay sau `prefix:`) và ký tự cuối cùng của nội dung (ngay trước `==` đóng) không được là khoảng trắng (`\s`) và không được là `=`. Nội dung không chứa xuống dòng `\n`.
- **Quét tìm `==` đóng an toàn với code & LaTeX:** khi duyệt từ sau `==` mở để tìm `==` đóng:
  - Gặp backtick `` `+ ``: nhảy qua toàn bộ code span khớp cặp backtick; nếu không có backtick đóng trong cùng dòng thì dừng (không khớp vượt qua backtick lẻ như ``==x `==``).
  - Gặp `$`: dùng cùng mẫu nhận diện math của `marked-katex` (`inlineRuleNonStandard`), kèm kiểm tra tránh nhận nhầm biến shell (như `==$HOME== khác gì $PATH` hoặc `==$HOME== và ==$PATH==`): chỉ coi là cặp math đóng khi ký tự ngay trước `$` đóng không phải khoảng trắng và ký tự ngay sau `$` đóng không phải chữ/số (`[\p{L}\p{N}]`).
  - Chỉ chấp nhận `==` đóng khi ký tự trước nó không phải `\s` hay `=` và ký tự ngay sau nó không phải `[\p{L}\p{N}=]` (nhờ đó `==a == b==` bỏ qua ` == ` ở giữa và đóng đúng ở `==` cuối).
- **Extension `start()` trong `marked`:** bắt buộc khai báo hàm `start(src)` tìm vị trí `==` hợp lệ để highlight ở giữa câu không bị token `text` mặc định của `marked` nuốt mất.
- **Giới hạn đã biết:** nhắc trực tiếp toán tử `==` trong ngoặc/nháy mà không bọc backtick (như `(==) và (==)` hoặc `"==" và "=="`) vẫn thỏa điều kiện ranh giới; quy ước toán tử cần viết trong backtick `` `==` ``.
- **Render:** `<mark class="hl hl-green|hl-yellow|hl-red">...</mark>`, gọi `this.lexer.inlineTokens(content)` để vẫn hỗ trợ định dạng inline lồng bên trong (như `==**đậm**==`, `==`code`==`). DOMPurify giữ thẻ `<mark>` và thuộc tính `class`.
- **`toPlain()`:** duyệt ngoài code block / inline code / LaTeX rồi dùng chung `matchHighlight` để thay `==[prefix:]text==` bằng `text` (giữ nguyên `==` bên trong `` `if (a==b || c==d)` `` và văn bản thường `a == b và c == d`).

### 2. Theme, Màu sắc & Kiểm tra tương phản (`tokens.css`, `globals.css`, `scripts/check-contrast.ts`)
- Khai báo token dẫn xuất trong `src/styles/themes/tokens.css`:
  - `--hl-green-bg`, `--hl-green-fg`, `--hl-green-border` (từ `--success`)
  - `--hl-yellow-bg`, `--hl-yellow-fg`, `--hl-yellow-border` (từ `--warning`)
  - `--hl-red-bg`, `--hl-red-fg`, `--hl-red-border` (từ `--danger`)
- Tách tỉ lệ `color-mix(in srgb, ...)` riêng giữa nhóm **theme sáng** (nền pastel vừa phải + chữ pha đậm với `--text` để sắc nét, không chói) và **theme tối** (nền dịu pha đặc với `--surface` + chữ pha sáng với `--text` để dễ đọc). Nền highlight pha đặc với `--surface` (không dùng `transparent`) để đảm bảo độ tương phản ổn định ngay cả khi `RichText` nằm trên nền khác `--surface` (như đáp án đang chọn hoặc ô phản hồi).
- Phân biệt thị giác với trạng thái đúng/sai: `.rich-text mark.hl` dùng nền highlight inline nhẹ, bo góc nhỏ (`4px`), viền mảnh tinh tế thay vì khung viền đậm hay màu nền đặc của banner đúng/sai.
- Mở rộng `scripts/check-contrast.ts` để pha màu trong cùng không gian `srgb` giống CSS và đo trực tiếp tỉ lệ tương phản của 3 cặp `--hl-*-fg / --hl-*-bg` trên toàn bộ 16 theme (ngưỡng ≥ 4.5:1 cho Soft và ≥ 7:1 cho Focus).

### 3. Visual Editor (`src/ui/features/editor/VisualEditor.tsx`)
- Tạo helper/component `HighlightTextarea` dùng cho các ô câu hỏi (`single`/`multi`, `fill`/`command`, `card` front, `word-order`, `translate` vi) với 3 nút màu nhỏ (Xanh lá / Vàng / Đỏ) và chú thích cú pháp ngắn gọn (`==xanh==`, `==y:vàng==`, `==r:đỏ==`).
- **Hành vi khi bấm nút màu (chống lồng `====`):**
  - Nếu vùng chọn (hoặc đoạn `==...==` bao quanh vùng chọn) **đã cùng màu** → **gỡ** highlight.
  - Nếu **khác màu** → **đổi** tiền tố sang màu mới.
  - Nếu chưa bọc → bọc bằng cú pháp màu đã chọn (nếu không bôi đen chữ nào thì chèn mẫu `==từ khóa==` / `==y:từ khóa==` / `==r:từ khóa==` và chọn sẵn phần chữ để gõ đè).
- **Giữ `Ctrl+Z`:** thao tác chèn/thay thế văn bản qua `textarea.focus()` + `document.execCommand('insertText', false, replacement)` (fallback `setRangeText` + sync state nếu môi trường không hỗ trợ) để giữ undo stack gốc của ô nhập.

## Lưu ý tương thích phát hành
- Các bản TurtleDeck cũ hơn sẽ hiển thị nguyên chuỗi `==...==` nếu tải deck có highlight từ repo ngoài (như `question_bank_01`). Vì bản app cũ chưa đọc trường phiên bản tối thiểu trong `catalog.json`, tạm thời cần ghi chú trong mô tả deck hoặc chấp nhận hiển thị nguyên văn trên bản cũ.

## Kiểm thử bắt buộc
- Unit test trong `test/richtext.test.mjs` cho đầy đủ các ca:
  - 3 màu chuẩn (`==xanh==`, `==g:xanh==`, `==green:xanh==`, `==y:vàng==`, `==yellow:vàng==`, `==r:đỏ==`, `==red:đỏ==`) và highlight nằm ở **giữa câu**
  - `==$HOME== khác gì $PATH` và `==$HOME== và ==$PATH==` (biến shell có `$` không bị nuốt thành LaTeX)
  - `a == b và c == d` (không highlight)
  - `a==b && c==d` (không highlight)
  - `==**đậm**==` (highlight lồng markdown inline)
  - `==a == b==` (highlight chứa ` == ` ở giữa)
  - ``==x `==`` và ``==x `==` `` và `==x $a==b$` (không đóng nhầm vào code/LaTeX)
  - Chuỗi base64 kết thúc bằng `==` (VD: `YWJj==`, không highlight)
  - `toPlain()` giữ nguyên `==` trong `` `if (a==b || c==d)` `` và `a == b và c == d`, nhưng lọc sạch `==r:từ khóa==`
- Chạy `npm test`, `npm run typecheck`, `npm run check:hex`, `npm run check:contrast`.
