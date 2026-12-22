# Tài Liệu Tổng Hợp Xây Dựng `deck.json` (Turtle Deck)

Tài liệu này là đặc tả đầy đủ để tạo tệp `deck.json` cho **Turtle Deck** (viết tay, sinh bằng script hoặc nhờ AI tạo dữ liệu) và đóng gói thành tệp `.sdeck`.

> Các tệp mẫu tham khảo trong cùng thư mục:
> - Tổng hợp nhiều dạng câu: [`sample.json`](./sample.json)
> - Đa ngôn ngữ (`formatVersion: 2`): [`sample-multilingual.json`](./sample-multilingual.json)
> - Dịch câu theo từ gợi ý (`translate`): [`sample-translate.json`](./sample-translate.json)
> - Sắp xếp từ (`word-order`): [`sample-word-order.json`](./sample-word-order.json)

---

## Mục lục

1. [Cấu trúc tổng thể](#1-cấu-trúc-tổng-thể)
2. [Phần `meta` — Thông tin bộ thẻ](#2-phần-meta--thông-tin-bộ-thẻ)
3. [Các trường dùng chung cho mọi Item](#3-các-trường-dùng-chung-cho-mọi-item)
4. [Chi tiết 8 loại Item (`type`)](#4-chi-tiết-8-loại-item-type)
5. [Chế độ chấm điểm (`match`) cho `fill` và `command`](#5-chế-độ-chấm-điểm-match-cho-fill-và-command)
6. [Markdown, LaTeX và Hình ảnh (`img/`)](#6-markdown-latex-và-hình-ảnh-img)
7. [Hỗ trợ Đa ngôn ngữ (`formatVersion: 2`)](#7-hỗ-trợ-đa-ngôn-ngữ-formatversion-2)
8. [Quy tắc kiểm tra hợp lệ (Errors & Warnings)](#8-quy-tắc-kiểm-tra-hợp-lệ-errors--warnings)
9. [Đóng gói và kiểm tra `.sdeck` bằng CLI](#9-đóng-gói-và-kiểm-tra-sdeck-bằng-cli)
10. [Mẫu `deck.json` chuẩn theo từng loại bộ thẻ](#10-mẫu-deckjson-chuẩn-theo-từng-loại-bộ-thẻ)

---

## 1. Cấu trúc tổng thể

Một tệp `deck.json` hợp lệ là một đối tượng JSON gồm 2 trường gốc: `meta` và `items`.

```json
{
  "meta": {
    "id": "my-deck-id",
    "title": "Tên bộ thẻ",
    "kind": "quiz",
    "lang": "vi",
    "description": "Mô tả ngắn gọn (tối đa 200 ký tự)",
    "format": "studydeck",
    "formatVersion": 1
  },
  "items": [
    { "id": "q-001", "type": "single", "...": "..." }
  ]
}
```

- Mã hóa tệp: **UTF-8** (hỗ trợ bỏ qua BOM nếu có).
- Mỗi phần tử trong `items` đại diện cho 1 thẻ/câu hỏi và phải có `id` duy nhất.

---

## 2. Phần `meta` — Thông tin bộ thẻ

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | `string` | **Có** | Mã định danh duy nhất của bộ thẻ (dùng để lưu và gắn tiến độ học SRS). Nên dùng dạng slug không dấu, vd `"ielts-writing-b2"`. |
| `title` | `string` | Khuyến nghị | Tên hiển thị của bộ thẻ. Bỏ trống sẽ sinh cảnh báo. |
| `kind` | `"qa" \| "quiz" \| "vocab"` | Không | Loại bộ thẻ (xem bảng bên dưới). Nếu bỏ trống, app tự suy ra từ danh sách `items`. |
| `lang` | `string \| string[]` | Không | Mã ngôn ngữ (mặc định `"vi"`). Dùng chuỗi cho đơn ngữ (vd `"vi"`, `"en"`) hoặc mảng cho đa ngôn ngữ (vd `["en", "vi"]`, phần tử đầu là ngôn ngữ chính). |
| `description` | `string` | Không | Mô tả ngắn về bộ thẻ. Không nên vượt quá **200 ký tự**. |
| `format` | `"studydeck"` | Không | Nếu khai báo, bắt buộc phải đúng giá trị `"studydeck"`. |
| `formatVersion` | `1 \| 2` | Không | Phiên bản định dạng: `1` cho bộ thẻ đơn ngữ, `2` cho bộ thẻ đa ngôn ngữ. App hiện hỗ trợ tối đa phiên bản `2`. |

### Phân loại bộ thẻ (`meta.kind`)

| `kind` | Tên hiển thị | Các `type` tương thích | Chế độ học hỗ trợ |
| :--- | :--- | :--- | :--- |
| `qa` | Thẻ ghi nhớ | `card` | Ôn hôm nay (`srs`), Học tất cả (`all`), Học thích ứng (`learn`), Ghép thẻ (`match`) |
| `quiz` | Đề luyện thi | `single`, `multi`, `fill`, `command`, `word-order` *(và `translate`)* | Ôn hôm nay (`srs`), Luyện tập (`practice`), Thi thử (`exam`) |
| `vocab` | Từ vựng | `vocab` | Ôn hôm nay (`srs`), Học thích ứng (`learn`), Flashcards, Trắc nghiệm (`mc`), Gõ đáp án (`write`), Ghép thẻ (`match`), Điền chỗ trống (`cloze`), Nghe–Gõ (`listen`) |

> **Quy tắc tự suy `kind` khi không khai báo:**
> - Nếu `items` rỗng → `quiz`.
> - Nếu tất cả item đều là `card` → `qa`.
> - Nếu có ít nhất 1 item là `vocab` → `vocab`.
> - Các trường hợp còn lại → `quiz`.
>
> **Lưu ý:** Nếu đặt lẫn item không thuộc `allowedTypes` của `meta.kind` (ví dụ đặt `card` trong bộ `quiz`), bộ thẻ vẫn học được nhưng trình kiểm tra sẽ báo cảnh báo lệch loại.

---

## 3. Các trường dùng chung cho mọi Item

Mọi phần tử trong `items` đều có thể sử dụng các trường chung sau:

| Trường | Kiểu dữ liệu | Bắt buộc | Mô tả |
| :--- | :--- | :---: | :--- |
| `id` | `string` | **Có** | Mã định danh duy nhất của item trong bộ thẻ (vd `"q-001"`, `"v_01"`). Trùng `id` là lỗi nghiêm trọng. |
| `type` | `string` | **Có*** | Một trong 8 giá trị: `single`, `multi`, `fill`, `command`, `card`, `vocab`, `translate`, `word-order`. (*Có thể lược bỏ cho `vocab` nếu item có trường `term` hoặc `meta.kind === "vocab"`.) |
| `topic` | `string` | Không | Chủ đề / chương để lọc câu hỏi khi luyện tập. |
| `tags` | `string[]` | Không | Danh sách nhãn phân loại (vd `["grammar", "b2"]`). |
| `explanation` | `string` | Không | Giải thích chi tiết hiển thị sau khi trả lời (hỗ trợ Markdown & LaTeX). |
| `image` | `string` | Không | Đường dẫn ảnh gắn với câu hỏi (vd `"img/chart.png"`). |
| `imageAlt` | `string` | Không | Văn bản mô tả ảnh `image` (alt text). |
| `answerImage` | `string` | Không | Đường dẫn ảnh gắn với phần đáp án / giải thích. |
| `answerImageAlt` | `string` | Không | Văn bản mô tả ảnh `answerImage` (alt text). |
| `starred` | `boolean` | Không | Đánh dấu sao mặc định cho item. |
| `note` | `string` | Không | Ghi chú cá nhân đi kèm item. |
| `translations` | `object` | Không | Bản dịch cho các ngôn ngữ phụ (xem [Mục 7](#7-hỗ-trợ-đa-ngôn-ngữ-formatversion-2)). |

---

## 4. Chi tiết 8 loại Item (`type`)

### 4.1. `single` — Trắc nghiệm 1 đáp án đúng

| Trường | Kiểu | Bắt buộc | Quy tắc |
| :--- | :--- | :---: | :--- |
| `question` | `string` | **Có** | Nội dung câu hỏi (không rỗng). |
| `choices` | `(string \| { text?: string, image?: string })[]` | **Có** | Ít nhất **2 lựa chọn**, không rỗng và không trùng lặp. |
| `answer` | `[number]` | **Có** | Mảng gồm **đúng 1 chỉ số nguyên** (bắt đầu từ `0`, từ `0` đến `choices.length - 1`). |

```json
{
  "id": "mc-001",
  "type": "single",
  "question": "Mã trạng thái HTTP nào biểu thị **không tìm thấy** tài nguyên?",
  "choices": [
    "200 OK",
    "401 Unauthorized",
    { "text": "404 Not Found", "image": "img/404.png" }
  ],
  "answer": [2],
  "explanation": "**404 Not Found** nghĩa là máy chủ không tìm thấy URL được yêu cầu.",
  "topic": "Mạng máy tính",
  "tags": ["http", "web"]
}
```

---

### 4.2. `multi` — Trắc nghiệm nhiều đáp án đúng

Cấu trúc giống `single`, chỉ khác trường `answer` cho phép nhiều chỉ số không trùng lặp.

| Trường | Kiểu | Bắt buộc | Quy tắc |
| :--- | :--- | :---: | :--- |
| `question` | `string` | **Có** | Nội dung câu hỏi. |
| `choices` | `(string \| { text?: string, image?: string })[]` | **Có** | Ít nhất **2 lựa chọn**, không rỗng, không trùng nhau. |
| `answer` | `number[]` | **Có** | Mảng gồm **ít nhất 1 chỉ số nguyên** không trùng lặp (bắt đầu từ `0`). |

```json
{
  "id": "multi-001",
  "type": "multi",
  "question": "Trong hệ màu cộng ánh sáng (RGB), những màu nào là màu cơ bản?",
  "choices": ["Đỏ (Red)", "Lục (Green)", "Lam (Blue)", "Vàng (Yellow)"],
  "answer": [0, 1, 2],
  "explanation": "Hệ RGB gồm 3 màu cơ bản: Đỏ, Lục và Lam."
}
```

---

### 4.3. `fill` — Điền vào chỗ trống / Gõ đáp án ngắn

| Trường | Kiểu | Bắt buộc | Quy tắc |
| :--- | :--- | :---: | :--- |
| `question` | `string` | **Có** | Nội dung câu hỏi (có thể dùng `[___]` để đánh dấu chỗ trống). |
| `answer` | `string[]` | **Có** | Danh sách **ít nhất 1 chuỗi** đáp án được chấp nhận (không rỗng). |
| `match` | `string` | Không | Kiểu chấm: `"normalized"` (mặc định), `"exact"`, `"regex"`, `"number"`, `"latex"`. |
| `tolerance` | `number` | Không | Sai số cho phép không âm (`>= 0`), dùng khi `match` là `"number"` (mặc định `1e-9`). |
| `answerDisplay` | `string` | Không | Chuỗi hiển thị đáp án chuẩn đẹp hơn (ví dụ hiển thị LaTeX `"$mc^2$"` thay vì liệt kê các chuỗi thô). |

```json
{
  "id": "fill-001",
  "type": "fill",
  "question": "Hệ thức Einstein: $E =$ [___]?",
  "answer": ["mc^2", "m*c^2", "m c^2"],
  "match": "normalized",
  "answerDisplay": "$mc^2$",
  "explanation": "Năng lượng nghỉ tỉ lệ với khối lượng theo $E = mc^2$."
}
```

---

### 4.4. `command` — Luyện gõ lệnh CLI / Code

Tương tự `fill`, hiển thị giao diện chuyên biệt cho câu lệnh terminal/code.

| Trường | Kiểu | Bắt buộc | Quy tắc |
| :--- | :--- | :---: | :--- |
| `question` | `string` | **Có** | Yêu cầu bài tập gõ lệnh. |
| `answer` | `string[]` | **Có** | Danh sách các lệnh hợp lệ (ít nhất 1 chuỗi không rỗng). |
| `match` | `string` | Không | Kiểu chấm: `"normalized"` (mặc định), `"exact"`, `"regex"`, `"number"`, `"latex"`. |
| `answerDisplay` | `string` | Không | Lệnh mẫu hiển thị khi xem đáp án. |

```json
{
  "id": "cmd-001",
  "type": "command",
  "question": "Liệt kê tất cả tệp trong thư mục hiện tại (bao gồm tệp ẩn) theo định dạng chi tiết:",
  "answer": ["ls -la", "ls -al", "ls -l -a", "ls -a -l"],
  "match": "normalized",
  "explanation": "`-a` hiện tệp ẩn, `-l` hiện thông tin chi tiết."
}
```

---

### 4.5. `card` — Thẻ ghi nhớ 2 mặt (Flashcard)

Dùng cho bộ thẻ `kind: "qa"`.

| Trường | Kiểu | Bắt buộc | Quy tắc |
| :--- | :--- | :---: | :--- |
| `front` | `string` | **Có** | Nội dung mặt trước (câu hỏi / khái niệm). |
| `back` | `string` | **Có** | Nội dung mặt sau (đáp án / định nghĩa / công thức). |

```json
{
  "id": "card-001",
  "type": "card",
  "front": "Phát biểu **Định lý Pytago**?",
  "back": "Trong tam giác vuông, bình phương cạnh huyền bằng tổng bình phương hai cạnh góc vuông:\n\n$$a^2 + b^2 = c^2$$",
  "topic": "Hình học",
  "tags": ["toan_hoc"]
}
```

---

### 4.6. `vocab` — Từ vựng ngoại ngữ

Dùng cho bộ thẻ `kind: "vocab"`.

| Trường | Kiểu | Bắt buộc | Quy tắc |
| :--- | :--- | :---: | :--- |
| `term` | `string` | **Có** | Từ hoặc cụm từ vựng (không nên trùng trong cùng bộ thẻ). |
| `definition` | `string` | **Có** | Nghĩa / giải nghĩa của từ. |
| `phonetic` | `string` | Không | Phiên âm IPA (vd `"/pəˈsɪs.tənt/"`). |
| `pos` | `string` | Không | Từ loại (vd `"noun"`, `"verb"`, `"adj"`, `"adv"`, `"phrase"`). |
| `example` | `string` | Không | Câu ví dụ. **Mẹo:** Câu ví dụ nên chứa `term` hoặc ít nhất 1 biến thể trong `forms` để chế độ **Điền chỗ trống (Cloze)** hoạt động. |
| `forms` | `string[]` | Không | Các biến thể chia từ (vd `["prevented", "preventing", "prevents"]`). |
| `synonyms` | `string[]` | Không | Danh sách từ đồng nghĩa. |
| `audio` | `string` | Không | Đường dẫn tệp âm thanh phát âm (nếu có). |

```json
{
  "id": "voc-001",
  "type": "vocab",
  "term": "persistent",
  "definition": "kiên trì, bền bỉ",
  "phonetic": "/pəˈsɪs.tənt/",
  "pos": "adj",
  "example": "She was persistent in her studies and eventually passed.",
  "forms": ["persistently", "persistence"],
  "synonyms": ["determined", "tenacious"],
  "tags": ["ielts", "personality"]
}
```

---

### 4.7. `translate` — Dịch câu theo từ gợi ý (Key Word Transformation)

Dạng bài dịch câu tiếng Việt sang tiếng Anh bắt buộc dùng từ neo (`keyword`), chấm điểm phân tầng (kiểm tra từ khóa → kiểm tra regex `pattern` → so khớp `answers`, hỗ trợ chấm thêm bằng AI).

| Trường | Kiểu | Bắt buộc | Quy tắc |
| :--- | :--- | :---: | :--- |
| `vi` | `string` | **Có** | Câu nguồn tiếng Việt cần dịch. |
| `keyword` | `string` | **Có** | Từ/cụm từ bắt buộc phải sử dụng trong câu dịch. |
| `answers` | `string[]` | **Có** | Danh sách **ít nhất 1 câu mẫu** chấp nhận được (chú ý tên trường là số nhiều `answers`). |
| `pos` | `string` | Không | Từ loại của từ gợi ý (vd `"v"`, `"n"`, `"adj"`, `"phr"`). |
| `pattern` | `string` | Không | Biểu thức chính quy (Regex) kiểm tra cấu trúc ngữ pháp bắt buộc. |
| `acceptableForms` | `string[]` | Không | Các biến thể hợp lệ của `keyword`. Nếu bỏ trống, hệ thống tự sinh biến thể hình thái (morphology). |

> **Lưu ý:** `translate` là dạng ngôn ngữ-trung-lập (bản thân đã song ngữ), không áp dụng `translations`.

```json
{
  "id": "trans-001",
  "type": "translate",
  "vi": "Tôi đã ngăn anh ấy bỏ cuộc.",
  "keyword": "prevent",
  "pos": "v",
  "pattern": "prevent\\w*\\s+\\w+\\s+from\\s+\\w+ing",
  "answers": [
    "I prevented him from giving up.",
    "I prevented him from quitting."
  ],
  "acceptableForms": ["prevent", "prevents", "prevented", "preventing"],
  "explanation": "Cấu trúc: prevent someone from doing something.",
  "topic": "Collocations",
  "tags": ["writing", "b1_b2"]
}
```

---

### 4.8. `word-order` — Sắp xếp từ thành câu

| Trường | Kiểu | Bắt buộc | Quy tắc |
| :--- | :--- | :---: | :--- |
| `answer` | `string[]` | **Có** | Mảng các từ theo **đúng thứ tự** (ít nhất 1 phần tử không rỗng). Dấu câu cuối câu dính liền với từ cuối (vd `"bread."`). |
| `prompt_vi` | `string` | Không | Câu gợi ý nghĩa tiếng Việt. |
| `question` | `string` | Không | Hướng dẫn hoặc đề bài bổ sung (tùy chọn). |
| `distractors` | `string[]` | Không | Danh sách các từ gây nhiễu được trộn chung vào ngân hàng từ. |
| `alt_answers` | `string[][]` | Không | Mảng các đáp án thay thế hợp lệ (mỗi đáp án là một mảng từ `string[]`). |
| `caseSensitive` | `boolean` | Không | Có phân biệt chữ hoa/thường khi chấm hay không (mặc định `true`). |
| `audio` | `string` | Không | Đường dẫn tệp âm thanh cho câu (nếu có). |

```json
{
  "id": "wo-001",
  "type": "word-order",
  "prompt_vi": "Tôi đã đưa cuốn sách cho anh ấy.",
  "answer": ["I", "gave", "the", "book", "to", "him."],
  "alt_answers": [
    ["I", "gave", "him", "the", "book."]
  ],
  "distractors": ["gives", "her"],
  "caseSensitive": true,
  "explanation": "Cả hai cấu trúc \"give something to someone\" và \"give someone something\" đều đúng."
}
```

---

## 5. Chế độ chấm điểm (`match`) cho `fill` và `command`

| Giá trị `match` | Hành vi chấm điểm |
| :--- | :--- |
| `normalized` *(mặc định)* | Chuẩn hóa Unicode NFC, gom khoảng trắng thừa, bỏ phân biệt hoa/thường. Hỗ trợ **gần đúng** (khoảng cách Levenshtein): từ dài `5–8` ký tự cho phép sai tối đa `1` ký tự; từ dài `>= 9` ký tự cho phép sai tối đa `2` ký tự. |
| `exact` | Khớp chính xác 100% từng ký tự (kể cả hoa/thường và khoảng trắng). |
| `regex` | So khớp biểu thức chính quy (`new RegExp(pattern)`) trên chuỗi người dùng đã chuẩn hóa khoảng trắng. |
| `number` | So sánh giá trị số học trong khoảng sai số `tolerance` (mặc định `1e-9`). Hỗ trợ phân số (`"1/3"`), dấu phẩy thập phân (`"0,5"`), ký hiệu khoa học (`"1e-3"`), số âm (`"-2.5"`). |
| `latex` | Chuẩn hóa công thức toán học (bỏ `\left`, `\right`, đổi `\dfrac`/`\tfrac` thành `\frac`, bỏ khoảng trắng) rồi so sánh tương đương chuỗi. |

---

## 6. Markdown, LaTeX và Hình ảnh (`img/`)

### Markdown & LaTeX
- Hỗ trợ Markdown chuẩn (`**đậm**`, `*nghiêng*`, `` `code` ``, danh sách, xuống dòng `\n`).
- **Tô nổi từ khóa (Highlight 3 màu cố định):** dùng được trong câu hỏi, đáp án, giải thích (tự cân chỉnh tương phản trên cả 16 theme sáng/tối):
  - **Xanh lá (mặc định):** `==từ khóa==` *(cũng nhận `==g:từ khóa==` hoặc `==green:từ khóa==`)*
  - **Vàng:** `==y:từ khóa==` *(hoặc `==yellow:từ khóa==`)*
  - **Đỏ:** `==r:từ khóa==` *(hoặc `==red:từ khóa==`)*
  - Ví dụ trong JSON: `"Chọn câu lệnh ==r:không== xóa dữ liệu khi chạy với ==$HOME== và ==y:quyền root=="`
  - Lưu ý cú pháp:
    - Không để khoảng trắng ngay sau `==` mở (hoặc sau `prefix:`) và ngay trước `==` đóng; nội dung nằm trên 1 dòng (không chứa `\n`).
    - Hỗ trợ lồng định dạng inline (vd `==**đậm**==`, `` ==chú ý `a == b`== ``) và tương thích biến shell (`==$HOME==`, `==${PATH}==`, `==$?==`).
    - Khi nhắc trực tiếp toán tử `==` trong ngoặc/nháy (vd `(==)` hay `"=="`), hãy bọc trong backtick `` `==` `` để tránh bị nhận nhầm thành highlight.
- Công thức toán học KaTeX:
  - Trong dòng: `$a^2 + b^2 = c^2$`
  - Khối riêng: `$$\lim_{x \to 0} \frac{\sin x}{x} = 1$$`
- **Bắt buộc escape dấu gạch chéo ngược trong JSON:** Mọi ký tự `\` trong LaTeX hoặc Regex đều phải viết thành `\\` (ví dụ `"\\frac{1}{2}"`, `"\\sqrt{x}"`, `"\\s+"`).
- Không để lại ký tự ô trống `▢` trong công thức (hệ thống sẽ phát cảnh báo).

### Hình ảnh (`img/`)
- Định dạng hỗ trợ: `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.svg`.
- Dung lượng tối đa: **5 MB / ảnh**.
- Đường dẫn ảnh trong JSON là đường dẫn tương đối tính từ gốc gói `.sdeck` (khuyến nghị đặt trong `img/`, ví dụ `"img/diagram.png"`).
- Hai cách gắn ảnh:
  1. Qua trường dữ liệu: `image`, `answerImage`, hoặc `choices[i].image`.
  2. Nhúng trực tiếp trong chuỗi Markdown: `![Mô tả ảnh](img/diagram.png)` (nên ghi rõ mô tả trong `[...]` để tránh cảnh báo thiếu alt text).
- Khi đóng gói bằng `tools/sdeck.mjs pack`, ảnh không được tham chiếu trong `deck.json` sẽ tự động được loại bỏ (`prune: true`).

---

## 7. Hỗ trợ Đa ngôn ngữ (`formatVersion: 2`)

Bộ thẻ đa ngôn ngữ cho phép người học chuyển đổi ngôn ngữ hiển thị mà vẫn giữ chung cấu trúc câu hỏi (tiến độ SRS của ngôn ngữ phụ được lưu riêng theo khóa `<id>@<lang>`).

### Quy tắc khai báo
1. Đặt `"formatVersion": 2` trong `meta`.
2. Khai báo `meta.lang` là mảng mã ngôn ngữ, phần tử đầu tiên là **ngôn ngữ chính**:
   ```json
   "lang": ["en", "vi"]
   ```
3. Viết nội dung ngôn ngữ chính ngay ở các trường gốc của item, và thêm đối tượng `translations` chứa các trường cần dịch cho từng ngôn ngữ phụ:

```json
{
  "id": "mc-001",
  "type": "single",
  "question": "Which HTTP status code means **Not Found**?",
  "choices": ["200 OK", "401 Unauthorized", "403 Forbidden", "404 Not Found"],
  "answer": [3],
  "explanation": "**404 Not Found** means the resource does not exist.",
  "translations": {
    "vi": {
      "question": "Mã trạng thái HTTP nào biểu thị **Không tìm thấy**?",
      "explanation": "**404 Not Found** nghĩa là tài nguyên không tồn tại."
    }
  }
}
```

### Các trường hỗ trợ ghi đè trong `translations.<lang>`
- `front`, `back` (cho `card`)
- `question`, `choices`, `explanation` (cho `single`, `multi`, `fill`, `command`)
- `answer`, `answerDisplay` (cho `fill`, `command`)
- `term`, `definition`, `example`, `phonetic` (cho `vocab`)

> **Lưu ý quan trọng:**
> - Với `single`/`multi`: nếu ghi đè `choices`, mảng `translations.<lang>.choices` phải có **cùng số lượng phần tử** với `choices` gốc. Nếu không cần dịch lựa chọn (vd số, mã code), cứ bỏ qua `choices` trong `translations`.
> - Không khai báo khóa ngôn ngữ trong `translations` trùng với ngôn ngữ chính, và mọi ngôn ngữ dùng trong `translations` phải được liệt kê trong `meta.lang`.
> - Dạng `translate` không áp dụng `translations`.

---

## 8. Quy tắc kiểm tra hợp lệ (Errors & Warnings)

Hệ thống kiểm tra (`src/core/validate.ts`) phân loại vấn đề thành 2 mức:
- **Lỗi (`error`)**: Bộ thẻ không thể nạp (nếu lỗi ở cấp `deck`/`meta`), hoặc **item bị bỏ qua khi học** (nếu lỗi ở cấp `item`).
- **Cảnh báo (`warn`)**: Vẫn nạp và học được bình thường, nhưng nên khắc phục.

### Các lỗi phổ biến (`error`)
- Root JSON không phải object `{ meta, items }`, hoặc thiếu `meta` / `items`.
- Thiếu `meta.id` hoặc `meta.id` rỗng.
- `meta.format` khác `"studydeck"`, hoặc `meta.formatVersion > 2`.
- Trùng `item.id` giữa các mục trong `items`.
- Thiếu `type` (và không suy ra được `vocab`) hoặc `type` không nằm trong 8 loại hỗ trợ.
- Thiếu trường bắt buộc của từng `type` (`question`, `choices`, `answer`, `front`, `back`, `term`, `definition`, `vi`, `keyword`, `answers`).
- `choices` có ít hơn 2 phần tử, có phần tử rỗng, hoặc 2 lựa chọn trùng nội dung.
- `answer` của `single` không có đúng 1 chỉ số, hoặc chỉ số nằm ngoài `[0, choices.length - 1]`, hoặc bị lặp chỉ số.
- `match` không hợp lệ; biểu thức `regex` sai cú pháp; đáp án `number` không đọc được thành số; `tolerance < 0`.
- `translations.<lang>.choices` lệch độ dài so với `choices` gốc.

### Các cảnh báo phổ biến (`warn`)
- Thiếu `meta.title`, hoặc `meta.description` dài quá 200 ký tự.
- `items` rỗng.
- Có item lệch loại so với `meta.kind`.
- Trùng `term` trong bộ thẻ `vocab`.
- Câu `example` của `vocab` không chứa `term` hay `forms` (chế độ Cloze sẽ bỏ qua mục này).
- Ảnh có đuôi không được hỗ trợ, không tìm thấy trong gói `.sdeck`, dung lượng `> 5 MB`, hoặc thiếu `alt text`.
- Công thức còn chứa ký tự `▢`.
- `translations` dùng mã ngôn ngữ chưa khai báo trong `meta.lang`, hoặc dùng trên item `translate`.

---

## 9. Đóng gói và kiểm tra `.sdeck` bằng CLI

Tệp `.sdeck` là một gói nén ZIP chứa `deck.json` ở thư mục gốc và các tệp ảnh trong thư mục `img/`.

```text
my-deck/
├── deck.json
└── img/
    ├── diagram.png
    └── chart.svg
```

### Dùng công cụ CLI có sẵn (`tools/sdeck.mjs`) — Khuyên dùng

```bash
# Đóng gói thư mục thành .sdeck (tự kiểm tra cú pháp JSON và loại bỏ ảnh thừa)
node tools/sdeck.mjs pack my-deck/ ~/StudyDecks/my-deck.sdeck

# Kiểm tra tính hợp lệ của tệp .sdeck đã đóng gói
node tools/sdeck.mjs check ~/StudyDecks/my-deck.sdeck

# Giải nén tệp .sdeck để xem hoặc chỉnh sửa
node tools/sdeck.mjs unpack ~/StudyDecks/my-deck.sdeck my-deck-unpacked/

# Đóng gói hàng loạt mọi thư mục con có chứa deck.json
node tools/sdeck.mjs pack-all ./decks-src/ ~/StudyDecks/
```

### Hoặc nén thủ công bằng `zip`

```bash
cd my-deck
zip -r ../my-deck.sdeck deck.json img/
```

---

## 10. Mẫu `deck.json` chuẩn theo từng loại bộ thẻ

### A. Bộ thẻ Đề luyện thi (`kind: "quiz"`)

```json
{
  "meta": {
    "id": "demo-quiz-deck",
    "title": "Đề luyện tập tổng hợp",
    "kind": "quiz",
    "lang": "vi",
    "description": "Mẫu bộ đề gồm trắc nghiệm, điền từ, lệnh và sắp xếp từ",
    "format": "studydeck",
    "formatVersion": 1
  },
  "items": [
    {
      "id": "q-001",
      "type": "single",
      "question": "Thủ đô của Nhật Bản là thành phố nào?",
      "choices": ["Osaka", "Kyoto", "Tokyo", "Yokohama"],
      "answer": [2],
      "explanation": "Tokyo là thủ đô của Nhật Bản từ năm 1868.",
      "topic": "Địa lý",
      "tags": ["chau_a"]
    },
    {
      "id": "q-002",
      "type": "fill",
      "question": "Giá trị của $\\frac{1}{2} + \\frac{1}{4}$ là [___]?",
      "answer": ["0.75", "3/4"],
      "match": "number",
      "tolerance": 0.001,
      "answerDisplay": "$\\frac{3}{4}$ (hoặc `0.75`)",
      "topic": "Toán học"
    },
    {
      "id": "q-003",
      "type": "word-order",
      "prompt_vi": "Anh ấy đã mua bốn ổ bánh mì.",
      "answer": ["He", "bought", "four", "loaves", "of", "bread."],
      "distractors": ["breads.", "loaf"],
      "explanation": "\"bread\" là danh từ không đếm được.",
      "topic": "Tiếng Anh"
    }
  ]
}
```

### B. Bộ thẻ Ghi nhớ (`kind: "qa"`)

```json
{
  "meta": {
    "id": "demo-qa-deck",
    "title": "Công thức Toán cơ bản",
    "kind": "qa",
    "lang": "vi",
    "format": "studydeck",
    "formatVersion": 1
  },
  "items": [
    {
      "id": "card-001",
      "type": "card",
      "front": "Công thức diện tích hình tròn bán kính $r$?",
      "back": "$$S = \\pi r^2$$",
      "topic": "Hình học",
      "tags": ["cong_thuc"]
    }
  ]
}
```

### C. Bộ thẻ Từ vựng (`kind: "vocab"`)

```json
{
  "meta": {
    "id": "demo-vocab-deck",
    "title": "Từ vựng IELTS cơ bản",
    "kind": "vocab",
    "lang": "en",
    "format": "studydeck",
    "formatVersion": 1
  },
  "items": [
    {
      "id": "voc-001",
      "type": "vocab",
      "term": "ubiquitous",
      "definition": "có mặt ở khắp mọi nơi, phổ biến",
      "phonetic": "/juːˈbɪk.wɪ.təs/",
      "pos": "adj",
      "example": "Smartphones have become ubiquitous in modern life.",
      "forms": ["ubiquity"],
      "synonyms": ["omnipresent", "everywhere"],
      "tags": ["technology", "ielts"]
    }
  ]
}
```
