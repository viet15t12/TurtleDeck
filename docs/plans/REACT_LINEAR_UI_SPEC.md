# Spec: Chuyển đổi Frontend Turtle Deck sang Vite + React + TypeScript (Phong cách Linear Desktop)

> **Mục tiêu:** Lột xác toàn bộ lớp giao diện Turtle Deck thành một ứng dụng desktop chuẩn mực, sắc nét, tốc độ cao theo ngôn ngữ thiết kế của **Linear** kết hợp hệ sinh thái **Vite + React + TypeScript + Tailwind CSS + shadcn/ui**, đồng thời **giữ nguyên 100% lõi nghiệp vụ** (`src-tauri/`, `src/core/`, `src/platform/tauri-api.js`, 220+ unit test).

---

## 1. Triết lý thiết kế: Linear-Inspired Native Desktop

### 1.1 Khắc phục cảm giác "webby" của giao diện hiện tại
| Vấn đề hiện tại | Giải pháp theo phong cách Linear |
| :--- | :--- |
| Dùng nhiều emoji màu (`📝`, `🏆`, `🌐`, `📋`, `🔍`…) | Thay 100% bằng **icon vector đơn sắc** (`lucide-react`, kích thước `15px–16px`, `strokeWidth={1.6}`). |
| Nhiều thanh toolbar/banner chồng tầng, khoảng trống dàn trải | **Single slim HeaderBar (`44px`)** + **Sidebar cố định (`228px`)** + vùng nội dung tối đa hoá không gian làm việc. |
| Bóng đổ nặng, cảm giác trang web cuộn | Phân tầng bề mặt bằng **độ tương phản nền tinh tế + viền hairline `1px`** (`border-white/[0.08]`). |
| Cho phép bôi đen chữ trên cả nút bấm, sidebar, nhãn UI | `select-none` cho toàn bộ khung UI; chỉ bật `select-text` cho nội dung câu hỏi, giải thích, trình soạn thảo. |
| Thiếu điều hướng bàn phím toàn cục | **Command Palette (`Ctrl+K`)** kiểu Linear (`cmdk`) để nhảy nhanh tới mọi bộ thẻ, thư mục, chế độ học, cài đặt. |
| Sửa UI phải restart `tauri:dev` | Dùng **Vite HMR (`devUrl: http://localhost:5173`)** — sửa code thấy ngay trong `<100ms`. |

### 1.2 Bảng màu (Design Tokens — Dark First & Crisp Light)

#### Dark Mode (Mặc định — phong cách Linear)
- **Window / Canvas:** `#0B0C0E`
- **Sidebar:** `#111216`
- **Surface / Card:** `#16181D`
- **Surface Hover:** `#1C1F26`
- **Popover / Modal:** `#1E2028`
- **Border (hairline):** `rgba(255, 255, 255, 0.08)`
- **Border Strong / Focus:** `rgba(255, 255, 255, 0.16)`
- **Text Primary:** `#F3F4F6`
- **Text Secondary / Muted:** `#8A8F98`
- **Text Tertiary:** `#5C626E`
- **Accent Primary (Linear Indigo):** `#5E6AD2` (Hover `#6C77E0`, Soft `rgba(94, 106, 210, 0.14)`)
- **Semantic:** Success `#26B5CE` / `#22C55E`, Warning `#F59E0B`, Danger `#EF4444`

#### Light Mode (Sạch, tương phản cao)
- **Window / Canvas:** `#FAFAFB`
- **Sidebar:** `#F3F4F6`
- **Surface / Card:** `#FFFFFF`
- **Surface Hover:** `#F4F5F8`
- **Border (hairline):** `rgba(0, 0, 0, 0.08)`
- **Border Strong:** `rgba(0, 0, 0, 0.15)`
- **Text Primary:** `#111318`
- **Text Secondary:** `#646975`
- **Accent Primary:** `#5E6AD2`

### 1.3 Typography, Density & Motion
- **Font UI:** `Inter`, `-apple-system`, `system-ui`, `sans-serif` (bật `tabular-nums` cho mọi bộ đếm, đồng hồ, thống kê).
- **Font Code / Command / JSON:** `JetBrains Mono`, `Fira Code`, `ui-monospace`, `monospace`.
- **Mật độ chuẩn Desktop:**
  - Chiều cao nút chuẩn: `30px` (`sm: 26px`, `lg: 36px`).
  - Bo góc gọn sắc: `6px` cho nút/input, `8px` cho card/popover, `10px` cho modal.
  - Cỡ chữ: `13px` UI chrome, `14px–15px` nội dung học, `11px–12px` metadata/kbd.
- **Chuyển động:** Nhanh, dứt khoát (`120ms–160ms cubic-bezier(0.2, 0, 0, 1)`), không hiệu ứng nảy thừa.

---

## 2. Kiến trúc kỹ thuật & Stack

### 2.1 Phần giữ nguyên 100% (không viết lại)
- **`src-tauri/`**: Toàn bộ backend Rust, SQLite, SRS/FSRS, đọc/ghi `.sdeck`, file watcher, backup.
- **`src/core/`**: Toàn bộ logic thuần (`srs.ts`, `planner.ts`, `learnplanner.ts`, `grader.ts`, `builder.ts`, `validate.ts`, `deckmodel.ts`, `deckkinds.ts`, `deckstats.js`, `exam.js`, `matchgame.js`, `word-order.ts`, `copyquestion.js`, `richtext.js`, `translate/`…) và **toàn bộ 220+ unit tests**.
- **`src/platform/tauri-api.js`**, **`src/sfx.js`**, **`src/tts.js`**.

### 2.2 Stack Frontend mới
| Lớp | Thư viện | Vai trò |
| :--- | :--- | :--- |
| Build & Dev | **Vite 6** + **React 19** + **TypeScript** | HMR tức thì với Tauri `devUrl`, đóng gói `dist/` gọn nhẹ |
| Styling | **Tailwind CSS v4** + CSS Tokens | Utility-first chuẩn Linear, đồng bộ Light/Dark |
| UI Primitives | **shadcn/ui** (Radix UI) | `Dialog`, `DropdownMenu`, `ContextMenu`, `Popover`, `Tabs`, `Tooltip`, `Switch`, `Slider`, `Select`, `Command (cmdk)`, `ScrollArea` |
| Icons | **lucide-react** | Hệ icon đơn sắc thống nhất toàn app |
| State | **Zustand** | Store tập trung bất biến (`useAppStore`, `useFolderStore`, `useEditorStore`) — loại bỏ hoàn toàn lỗi shallow-clone & sync DOM |
| Toast | **sonner** | Thông báo gọn kiểu Linear ở góc dưới phải (hỗ trợ nút Hoàn tác) |
| Split Panes | **react-resizable-panels** | Kéo thả độ rộng 3 cột trong Deck Editor mượt, lưu layout |
| JSON Editor | **CodeMirror 6** (`@codemirror/lang-json`, `@codemirror/search`, `@codemirror/lint`) | Chế độ `{ } JSON` đẳng cấp VS Code: tô màu, gấp khối, `Ctrl+F`/`Ctrl+H`, gạch chân đỏ trực tiếp tại dòng lỗi |
| Drag & Drop | **@dnd-kit/core** | Kéo thả bộ thẻ vào thư mục & sắp xếp câu hỏi trong Editor |

### 2.3 Cấu trúc thư mục đề xuất
```text
src/
├── core/                  # GIỮ NGUYÊN 100% (pure TS/JS + tests)
├── platform/              # GIỮ NGUYÊN (tauri-api.js, channels.js)
├── sfx.js, tts.js         # GIỮ NGUYÊN
└── ui/                    # MỚI: React + TypeScript + shadcn/ui
    ├── main.tsx           # Entry point Vite
    ├── App.tsx            # Shell + Router + CommandPalette + Toaster
    ├── styles/
    │   └── globals.css    # Tailwind v4 + Linear Dark/Light tokens
    ├── components/
    │   ├── ui/            # shadcn/ui primitives (button, dialog, command, context-menu...)
    │   ├── layout/        # AppShell, Sidebar, HeaderBar, CommandPalette
    │   └── common/        # Kbd, RichText (Marked+KaTeX), EmptyState, DeckKindBadge
    ├── stores/
    │   ├── useLibraryStore.ts   # entries, open/save/reload/remove, sync events
    │   ├── useFolderStore.ts    # folder tree, locations, links, DnD
    │   ├── useProgressStore.ts  # SRS progress, review recording
    │   ├── useSettingsStore.ts  # theme, SFX, TTS, learnSteps
    │   └── useRouterStore.ts    # route state + history back/forward
    └── features/
        ├── home/          # Linear Issue-list & Grid view, filter bar, folder tree
        ├── deck/          # Deck overview, topic breakdown, session launcher
        ├── session/       # Focus study mode (7 dạng câu + shortcuts + Copy + Translate)
        ├── learn/         # Chế độ Học (mastery stages)
        ├── match/         # Chế độ Ghép thẻ
        ├── exam/          # Chế độ Thi thử & xem lại câu sai
        ├── editor/        # 3-pane Visual Editor + CodeMirror 6 JSON + Asset Manager
        ├── stats/         # KPI strip, 90-day heatmap, leeches table
        └── settings/      # Linear Preferences page
```

### 2.4 Cấu hình Tauri + Vite HMR
Trong `src-tauri/tauri.conf.json`:
```json
"build": {
  "devUrl": "http://localhost:5173",
  "frontendDist": "../dist",
  "beforeDevCommand": "npm run dev:vite",
  "beforeBuildCommand": "npm run build:vite"
}
```
→ `npm run tauri:dev` sẽ khởi chạy Vite dev server và mở cửa sổ Tauri trỏ thẳng vào `localhost:5173` với **HMR tức thì**.

---

## 3. Đặc tả giao diện từng màn hình (Linear Style)

### 3.1 App Shell & Command Palette (`Ctrl+K`)
- **Left Sidebar (`228px`, có thể thu gọn bằng `Ctrl+B`)**:
  - Header nhỏ gọn: Logo Turtle Deck + nút `Search / Ctrl+K` dạng pill.
  - Nhóm chính: `Hôm nay` (hiện badge số thẻ đến hạn), `Tất cả bộ thẻ`.
  - Nhóm `Thư mục`: cây thư mục thu gọn/mở rộng, nút `+` tạo thư mục khi hover, hỗ trợ kéo thả thẻ vào thư mục và chuột phải (Đổi tên / Tạo thư mục con / Xoá).
  - Chân sidebar: `Thống kê`, `Cài đặt`.
- **Global Command Palette (`Ctrl+K`)**:
  - Tìm nhanh bộ thẻ theo tên/topic, mở chế độ học ngay, tạo bộ thẻ mới, chuyển sáng/tối, nhảy tới Cài đặt/Thống kê.

### 3.2 Home (Thư viện bộ thẻ)
- **HeaderBar (`44px`)**: Back/Forward + Breadcrumb thư mục | Bên phải: chuyển chế độ **List (mặc định kiểu Linear)** / **Grid**, lọc loại thẻ (`Quiz`, `Q&A`, `Vocab`), nút `+ Tạo bộ thẻ` (`primary`) và menu `Nhập…`.
- **List View (kiểu bảng Issue của Linear)**:
  - Mỗi dòng cao `44px`, ngăn bằng viền `1px`: `[Icon loại] [Tên bộ thẻ] [Folder pill] [Tiến độ mini bar] [Đến hạn / Mới] [Số câu] [Menu ⋯]`.
  - Chuột phải lên dòng mở `ContextMenu`: Học ngay, Thi thử, Chỉnh sửa, Đưa vào thư mục, Nhân đôi, Mở thư mục chứa file, Gỡ.
- **Grid View**: Card tối giản nền `#16181D`, viền `1px`, hover sáng viền nhẹ, hiển thị tiến độ và badge đến hạn gọn gàng.

### 3.3 Deck Overview (Chi tiết bộ thẻ)
- Bố cục 2 cột (trên màn hình rộng):
  - **Cột trái (chính)**: Thanh tiến độ SRS (Mới / Đang học / Đến hạn / Thành thạo), bảng phân rã theo **Chủ đề (`topic`)** cho phép tick chọn chủ đề để học/thi ngay.
  - **Cột phải (sidebar hành động)**: 4 chế độ học dạng danh sách nút sắc nét (**Học SRS**, **Học sâu Learn**, **Ghép thẻ Match**, **Thi thử Exam**) kèm phím tắt, cộng với nút **Soạn thảo**, **Xuất bản sao**.

### 3.4 Study Session (Chế độ tập trung)
- Ẩn sidebar khi vào phiên học để tối đa hoá sự tập trung.
- Thanh tiến độ mảnh `2px` chạy sát mép trên; Header tối giản (`Esc` thoát, tên bộ thẻ, bộ chọn ngôn ngữ `EN+VI` nếu đa ngôn ngữ, `12 / 40`).
- Khung câu hỏi căn giữa (`max-w-[740px]`):
  - Hàng metadata gọn: badge dạng câu, topic, nút icon **`Copy`** (sao chép đúng định dạng từng loại câu), **`Translate`** (`Alt+T`), **`Star`** (`S`), **`Note`**.
  - Các lựa chọn dạng hàng bo `6px` có phím số `<Kbd>1</Kbd>–<Kbd>4</Kbd>` ở đầu dòng, phản hồi màu sắc + âm thanh SFX tức thì.
  - Đủ 7 dạng câu: `single`, `multi`, `fill`, `command` (ô nhập kiểu terminal), `card` (flashcard lật mượt), `word-order`, `translate`.

### 3.5 Deck Editor (Không gian soạn thảo chuyên nghiệp)
- HeaderBar: Quay lại, tên bộ thẻ (click để đổi tên inline), trạng thái `Chưa lưu / Đã lưu`, nút chuyển chế độ **`Thủ công` | `JSON`** (`Ctrl+Shift+J`), `Học thử`, Undo/Redo, `Lưu` (`Ctrl+S`).
- **Chế độ Thủ công**: 3 cột kéo thả được bằng `react-resizable-panels` (Danh sách câu | Form soạn | Xem trước thời gian thực).
- **Chế độ JSON + Quản trị hình ảnh**:
  - Trái: **CodeMirror 6** với theme Linear Dark/Light, số dòng, gấp khối JSON, `Ctrl+F` / `Ctrl+H`, báo lỗi đỏ ngay dòng vi phạm `validateDeckJson`, thanh chẩn đoán dưới đáy click nhảy tới dòng.
  - Phải: Panel **Quản trị hình ảnh** (kéo thả ảnh, chèn path/Markdown tại con trỏ CodeMirror, copy path, xoá ảnh dư thừa).
  - Đồng bộ 2 chiều qua `useEditorStore` (chặn chuyển nếu JSON lỗi cú pháp, có hộp thoại sửa hoặc khôi phục).

### 3.6 Stats & Settings
- **Stats**: Dải 4 thẻ KPI (`Chuỗi ngày`, `Hôm nay`, `Độ chính xác`, `Thành thạo`), Heatmap 90 ngày chuẩn Linear/GitHub, biểu đồ ôn tập và danh sách câu hay sai (Leeches).
- **Settings**: Bố cục 2 cột (menu mục bên trái, danh sách tuỳ chọn dạng nhóm viền `1px` bên phải): Giao diện (Dark/Light/System), Lịch học SRS, Âm thanh & Giọng đọc (TTS + SFX slider + nút nghe thử), Sao lưu & Thư mục thư viện, Đặt lại tiến trình.

---

## 4. Lộ trình chuyển đổi 5 chặng (An toàn, không gián đoạn)

Làm việc trên nhánh riêng **`feat/react-linear-ui`** (giữ nguyên `main` ổn định ở `v0.4.3` cho tới khi hoàn tất):

| Chặng | Phạm vi bàn giao | Tiêu chí nghiệm thu |
| :--- | :--- | :--- |
| **Chặng 1: Foundation** | Cài Vite 6 + React 19 + TS + Tailwind v4 + shadcn/ui + Zustand + Lucide; cấu hình Tauri `devUrl` HMR; dựng `AppShell` (Sidebar, HeaderBar, CommandPalette, Theme Dark/Light, Toast) và nối toàn bộ IPC `window.api` + sự kiện watcher. | `npm run tauri:dev` mở app với HMR, đọc được danh sách bộ thẻ & thư mục thật từ Rust backend, `Ctrl+K` hoạt động, 220+ test `src/core/` pass. |
| **Chặng 2: Home & Deck** | Hoàn thiện màn hình **Home** (List & Grid view, cây thư mục, kéo thả `@dnd-kit`, context menu, import/export, tạo bộ thẻ mới) và **Deck Overview** (phân rã topic, khởi chạy phiên học). | Thao tác thêm/mở/di chuyển/xoá bộ thẻ & thư mục mượt, không lỗi shallow-clone. |
| **Chặng 3: Study Modes** | Chuyển đổi **Session** (7 dạng câu, phím tắt, `Copy`, `Translate`, `SFX`, Remote controller), **Learn**, **Match**, **Exam**, **Result**. | Học, chấm điểm, ghi nhận SRS, phát âm thanh & sao chép câu hỏi hoạt động khớp 100% logic cũ. |
| **Chặng 4: Editor Pro** | Chuyển đổi **Deck Editor** (3 cột `react-resizable-panels`, Math popover, Bulk Import) + **CodeMirror 6 JSON mode** + **Quản trị hình ảnh**. | Chuyển qua lại Thủ công ↔ JSON mượt, kiểm tra cú pháp trực tiếp, lưu `.sdeck` và ảnh không lỗi. |
| **Chặng 5: Stats, Settings & Release** | Hoàn thiện **Stats** & **Settings**, rà soát phím tắt, test E2E / visual QA Light & Dark, xoá code view Vanilla cũ, merge vào `main` và phát hành **`v0.5.0`**. | `npm test` + `npm run build` + `cargo test` xanh 100%, đóng gói thành công. |

---chuyển sang Chặng 4: Editor Pro (3-pane react-resizable-panels + CodeMirror 6 JSON + Asset Manager)

## 5. Rủi ro cần kiểm soát
1. **CSP trong Tauri**: Khi dùng Vite dev (`http://localhost:5173`), cần đảm bảo CSP trong `tauri.conf.json` tương thích với dev mode (Tauri v2 tự nới CSP dev cho `devUrl`, còn bản build production vẫn giữ nguyên CSP chặt).
2. **KaTeX & Marked RichText**: Tái sử dụng `src/core/richtext.js` và bộ CSS `src/vendor/katex/` để công thức toán học và `asset://` protocol cho ảnh trong `.sdeck` hoạt động y hệt bản cũ.
3. **Phím tắt toàn cục**: Quản lý scope phím tắt rõ ràng bằng hook `useHotkeys` theo route/modal đang mở để không xung đột với `Ctrl+K` hoặc khi đang gõ trong input/CodeMirror.

