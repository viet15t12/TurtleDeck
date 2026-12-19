# Thiết kế: Ngân hàng câu hỏi trên GitHub & Tính năng Tải / Tự động cập nhật cho TurtleDeck

**Ngày:** 2026-12-19  
**Trạng thái:** Đã rà soát — Chờ duyệt cuối  
**Phạm vi:** Gồm 2 phần phối hợp chặt chẽ:
1. Khởi tạo repo ngân hàng câu hỏi public `quocviet15t12/question_bank_01` (tại `/home/viet15t12/work/01_project/question_bank_01`) với 2 bộ thẻ ban đầu (`lpic` và `ptit/lsd`) cùng GitHub Actions tự động đóng gói `.sdeck` deterministic và xuất `catalog.json`.
2. Xây dựng màn hình **Kho câu hỏi (Download)** và cơ chế kiểm tra/tải/cập nhật ngay trong ứng dụng **TurtleDeck**.

---

## 1. Mục tiêu & Lý do (Intent & Why)

Người dùng cần một quy trình bền vững để duy trì ngân hàng câu hỏi bằng Git/GitHub (dễ chỉnh sửa câu hỏi, dễ theo dõi lịch sử, dễ mở rộng thêm nhiều môn/chủ đề) và giúp người dùng TurtleDeck mở app ra là có thể duyệt, chọn tải và nhận bản cập nhật mới nhất mà không mất tiến độ ôn tập SRS.

### Mục tiêu (Goals)
- **Repo nguồn dễ bảo trì**: Lưu deck dưới dạng thư mục giải nén (`deck.json` + `img/`), không commit file `.sdeck` nhị phân lên nhánh chính `main`.
- **Tự động build deterministic & publish**: Mỗi khi push lên `main`, GitHub Actions tự validate (kể cả kiểm tra `item.id` không bị mất ngoài ý muốn), đóng gói `.sdeck` theo chuẩn deterministic, tính `sha256` & `contentHash`, trích xuất metadata (tác giả, ngày cập nhật, mô tả, số câu...) và publish lên GitHub Pages dưới dạng `catalog.json` + các file `.sdeck`.
- **Trải nghiệm kho tải mượt & an toàn trong TurtleDeck**:
  - Fix cứng sẵn repo mặc định `quocviet15t12/question_bank_01` (có thể bật/tắt).
  - Cho phép người dùng thêm/xóa các repo ngân hàng câu hỏi khác (theo chuẩn `catalog.json`).
  - Màn hình Download hiển thị đầy đủ thông tin bộ thẻ: **tiêu đề, mô tả, tác giả, ngày cập nhật, số câu, dung lượng, nhóm thư mục**, hỗ trợ tìm kiếm, chọn nhiều bộ để tải hàng loạt, và tự phát hiện **Có bản mới**.
- **Bảo toàn tiến độ học (SRS) và tránh mất dữ liệu sửa tay**: Giữ nguyên `deck.id` và `item.id` khi cập nhật; kiểm tra `sha256` file cục bộ trước khi ghi đè, cảnh báo và sao lưu `.bak` nếu người dùng đã tự sửa bộ thẻ đó.

### Ngoài phạm vi (Non-goals)
- Không hỗ trợ đăng nhập GitHub / repo private (token OAuth/PAT) ở phiên bản này.
- Không đẩy thay đổi ngược từ TurtleDeck Editor lên GitHub (chỉ 1 chiều: GitHub → TurtleDeck).
- Không đồng bộ tiến độ học SRS qua GitHub.

### Điều cần tránh (Anti-goals)
- Không gọi GitHub API quá mức khiến người dùng bị dính giới hạn 60 request/giờ.
- Không ghi đè âm thầm các bộ thẻ mà người dùng đã tự chỉnh sửa trong Editor.
- Không gây báo "Có bản mới" giả mỗi lần CI chạy lại khi nội dung bộ thẻ không đổi.
- Không làm app bị treo hoặc lỗi khi người dùng dùng offline (mọi thao tác mạng phải bất đồng bộ, có timeout và thông báo lỗi rõ ràng).

---

## 2. Ràng buộc kỹ thuật hiện tại (Constraints)

- **Backend**: Tauri v2 (Rust), hiện tại [Cargo.toml](file:///home/viet15t12/work/01_project/TurtleDeck/src-tauri/Cargo.toml) chưa có HTTP client (`reqwest`), đã có `sha2`, `zip`, `rusqlite`, `tokio`, `serde`, `serde_json`.
- **Thư viện & Thư mục ảo**:
  - File `.sdeck` lưu vật lý trong `active_library_dir` (mặc định `~/StudyDecks`), được theo dõi bởi [watcher.rs](file:///home/viet15t12/work/01_project/TurtleDeck/src-tauri/src/services/watcher.rs).
  - Cây thư mục trên Sidebar là **thư mục ảo trong SQLite** ([folder_service.rs](file:///home/viet15t12/work/01_project/TurtleDeck/src-tauri/src/services/folder_service.rs), [deck_location_service.rs](file:///home/viet15t12/work/01_project/TurtleDeck/src-tauri/src/services/deck_location_service.rs)).
- **An toàn gói `.sdeck`**: Phải tuân thủ các giới hạn dung lượng và kiểm tra zip hợp lệ (kể cả chống zip-bomb) như [package_store.rs](file:///home/viet15t12/work/01_project/TurtleDeck/src-tauri/src/services/package_store.rs).
- **2 bộ thẻ ban đầu**: `lich-su-dang-csvn.sdeck` và `lpic-1-101-500-topic-101-system-architecture-vi-en.sdeck` nằm trong thư viện cục bộ của người dùng (`~/StudyDecks` hoặc `libraryDir` trong `settings.json`), sẽ được giải nén sang repo cục bộ tại `/home/viet15t12/work/01_project/question_bank_01`.

---

## 3. Các hướng tiếp cận đã cân nhắc (Approaches)

| Hướng tiếp cận | Cách hoạt động | Đánh đổi (Trade-offs) |
|---|---|---|
| **Cách 1: Chuẩn `catalog.json` qua GitHub Pages (Đã chọn)** | Mỗi repo build sẵn `catalog.json` + `.sdeck` bằng GitHub Actions và host trên GitHub Pages. App chỉ fetch 1 file JSON/repo. | **Ưu:** Siêu nhanh, giàu metadata (tác giả, ngày, mô tả, số câu, `contentHash`, `sha256`), không bị rate-limit GitHub API, phát hiện bản mới chính xác.<br>**Nhược:** Repo ngoài muốn dùng phải theo chuẩn `catalog.json` (khắc phục bằng template + workflow sẵn). |
| Cách 2: Quét trực tiếp `.sdeck` qua GitHub API | Dùng GitHub Trees/Releases API tìm file `.sdeck`. | Dễ tạo repo nhưng chậm, không có mô tả/tác giả/số câu trước khi tải, dễ dính rate-limit 60 req/giờ. |
| Cách 3: Hybrid (`catalog.json` + fallback API) | Thử đọc `catalog.json`, không có thì fallback API. | Hỗ trợ cả repo tự phát nhưng tăng độ phức tạp backend và 2 luồng cập nhật không đồng nhất. |

**Lựa chọn:** **Cách 1** — phù hợp nhất với repo public `quocviet15t12/question_bank_01` và yêu cầu hiển thị đầy đủ tác giả, ngày, mô tả, cập nhật chính xác.

---

## 4. Thiết kế Phần 1 — Repo `quocviet15t12/question_bank_01`

### 4.1 Cấu trúc thư mục
```text
/home/viet15t12/work/01_project/question_bank_01/
├── decks/
│   ├── lpic/
│   │   └── lpic-1-101-500-topic-101-system-architecture-vi-en/
│   │       ├── deck.json
│   │       └── img/                # (nếu có ảnh)
│   └── ptit/
│       └── lsd/
│           └── lich-su-dang-csvn/
│               ├── deck.json
│               └── img/
├── scripts/
│   └── build-catalog.mjs           # Validate, nén .sdeck deterministic, tính hash, sinh catalog.json
├── package.json                    # Dependencies tối thiểu (fflate) + script `npm run build` / `npm run check`
├── README.md                       # Hướng dẫn thêm/sửa câu hỏi, test cục bộ trước khi push, gắn vào TurtleDeck
└── .github/
    └── workflows/
        └── publish.yml             # Validate, build & deploy lên GitHub Pages khi push lên main
```

### 4.2 Định dạng `catalog.json` (Schema v1)
File được xuất tại gốc trang GitHub Pages: `https://quocviet15t12.github.io/question_bank_01/catalog.json`. Trong schema v1, `contentHash` là trường **bắt buộc** cho mọi deck.

```json
{
  "schemaVersion": 1,
  "repo": {
    "id": "quocviet15t12/question_bank_01",
    "name": "Question Bank 01",
    "description": "Ngân hàng câu hỏi LPIC và PTIT cho TurtleDeck",
    "homepage": "https://github.com/quocviet15t12/question_bank_01"
  },
  "generatedAt": "2026-12-19T16:15:00.000Z",
  "decks": [
    {
      "id": "lich-su-dang-csvn",
      "path": "ptit/lsd",
      "filename": "lich-su-dang-csvn.sdeck",
      "title": "Lịch sử Đảng Cộng sản Việt Nam",
      "description": "Ngân hàng câu hỏi ôn tập môn Lịch sử Đảng...",
      "author": "quocviet15t12",
      "kind": "quiz",
      "lang": ["vi"],
      "tags": ["ptit", "lsd"],
      "cardCount": 250,
      "createdAt": "2026-12-19T10:00:00.000Z",
      "updatedAt": "2026-12-19T16:00:00.000Z",
      "size": 870400,
      "contentHash": "9f8e7d...",
      "sha256": "a1b2c3...",
      "downloadUrl": "https://quocviet15t12.github.io/question_bank_01/decks/ptit/lsd/lich-su-dang-csvn.sdeck"
    }
  ]
}
```

### 4.3 Validate, đóng gói deterministic & bảo toàn `item.id`

#### Validate cấu trúc & schema
- Quét đệ quy `decks/`, mỗi thư mục chứa `deck.json` là một deck.
- Bắt buộc: `meta.id` hợp lệ, `meta.title` không rỗng, `items` không rỗng, không trùng `item.id` trong một deck, không trùng `meta.id` giữa các deck trong repo.
- `meta.kind` thuộc `quiz | vocab | qa`; `meta.lang` là chuỗi hoặc mảng mã ngôn ngữ không rỗng.
- Mọi đường dẫn ảnh trong `deck.json` phải tồn tại trong thư mục deck và không chứa `..` hoặc đường dẫn tuyệt đối.

#### Thuật toán `contentHash` (dùng chung Node và Rust)
Đây là hợp đồng giữa CI và app, hai bên phải cài giống hệt nhau:
1. Lấy các entry gồm `deck.json` và mọi file dưới `img/`. Bỏ qua entry thư mục và mọi file khác.
2. Chuẩn hóa đường dẫn: dấu `/`, không có `./` ở đầu.
3. Sắp xếp theo thứ tự byte của chuỗi đường dẫn UTF-8.
4. Với mỗi entry, đưa vào một luồng SHA-256 theo thứ tự: `bytes(path)` → `0x00` → độ dài nội dung (`u64` big-endian, 8 byte) → `bytes` nội dung.
5. `contentHash` = hex thường của SHA-256 trên luồng đó.

> **Ghi chú:** Hash tính trên byte nguyên văn của `deck.json`, không parse lại JSON (tránh lệch cách ghi số và khóa giữa hai ngôn ngữ). Vì vậy Editor của TurtleDeck không được ghi lại `deck.json` khi nội dung không đổi. Khi chỉ ghi lại ZIP với timestamp khác thì `contentHash` vẫn giữ nguyên.

Bộ test vector chung (đặt ở `scripts/fixtures/contenthash/`): vài thư mục mẫu kèm `contentHash` mong đợi, cả `build-catalog.mjs` và `cargo test` đều kiểm tra với cùng bộ này.

#### ZIP deterministic và vai trò của `sha256`
- Sắp xếp entry như trên; cố định `mtime = 1980-01-01T00:00:00Z`, DEFLATE `level: 9`, ghim phiên bản `fflate` trong `package-lock.json`.
- `contentHash` là **căn cứ duy nhất** để báo "Có bản mới" và "đã sửa cục bộ".
- `sha256` của file `.sdeck` chỉ dùng để xác minh toàn vẹn khi tải. Nâng phiên bản `fflate` làm `sha256` đổi nhưng không gây báo cập nhật giả.

#### Bảo toàn `item.id` (bảo toàn SRS)
- Quy ước trong `README.md`: sửa nội dung thì giữ `item.id`; thêm câu mới thì tạo `item.id` mới; không đổi `item.id` cũ.
- Mốc so sánh là bản đã publish, vì đó là thứ người dùng đang có:
  - Trong CI: tải `.sdeck` hiện tại từ GitHub Pages (nếu có) và đọc tập `item.id` cũ.
  - Chạy cục bộ (`npm run check`): mặc định so với `origin/main`; cho phép `--compare-ref <ref>` để chọn mốc khác.
- `item.id` có trong bản cũ mà không còn trong bản mới → **build thất bại**, trừ khi được khai báo có chủ đích trong `retired-ids.json` (mảng ID) đặt cạnh `deck.json`. Thêm ID mới thì luôn hợp lệ.
- Nếu không tải được bản đã publish (lần đầu, hoặc lỗi mạng) → in cảnh báo và bỏ qua bước so sánh, không làm hỏng build.

#### Trích xuất `author`, `createdAt`, `updatedAt`
- `author`: `meta.author` → tác giả commit gần nhất của thư mục deck → chủ repo.
- `createdAt` / `updatedAt`: `meta.created` / `meta.updated` → git (`git log --follow` cho ngày tạo, `git log -1 --format=%cI` cho ngày cập nhật). Git chỉ là phương án dự phòng, nên ghi `meta.created` khi đổi tên hoặc di chuyển thư mục deck.
- `updatedAt` chỉ thay đổi khi `contentHash` thay đổi (CI giữ lại `updatedAt` cũ nếu hash không đổi).

#### Kiểm tra cục bộ & GitHub Actions
- `npm run check`: validate schema + kiểm tra `item.id`. `npm run build`: tạo `dist/` + `catalog.json`.
- `publish.yml`: `actions/checkout@v4` (`fetch-depth: 0`) → cài Node → `npm ci` → `npm run build` → `actions/upload-pages-artifact` + `actions/deploy-pages`.

---

## 5. Thiết kế Phần 2 — Tính năng Kho câu hỏi & Tự động cập nhật trong TurtleDeck

### 5.1 Quản lý danh sách repo & tương thích `schemaVersion`
- **Repo mặc định (fix cứng trong backend)**:
  - `id`: `"official-question-bank-01"`
  - `name`: `"Question Bank 01 (Mặc định)"`
  - `catalogUrl`: `"https://quocviet15t12.github.io/question_bank_01/catalog.json"`
  - `builtin`: `true`, `enabled`: `true` (người dùng có thể tắt/bật, không thể xóa vĩnh viễn).
- **Repo người dùng tự thêm**: Lưu trong `settings.json` ([settings_service.rs](file:///home/viet15t12/work/01_project/TurtleDeck/src-tauri/src/services/settings_service.rs)) dưới trường `catalogRepos`, kèm tùy chọn `autoCheckCatalogUpdates` (mặc định `true`).
- **Chuẩn hóa URL khi thêm repo**:
  - Cho phép dán trực tiếp URL `https://.../catalog.json` (hỗ trợ cả custom domain).
  - Nếu dán `owner/repo` hoặc `https://github.com/owner/repo`:
    - Nếu `repo` trùng `owner.github.io` (user/org pages) → `https://<owner>.github.io/catalog.json`.
    - Ngược lại (project pages) → `https://<owner>.github.io/<repo>/catalog.json`.
  - Luôn kiểm tra kết nối + validate `catalog.json` trước khi lưu; báo lỗi rõ nếu không truy cập được hoặc sai định dạng.
- **Kiểm tra `schemaVersion`**: Hằng số `SUPPORTED_CATALOG_SCHEMA_VERSION = 1`. Nếu repo trả về `schemaVersion > 1`, từ chối đọc với thông báo rõ: *"Kho câu hỏi này yêu cầu phiên bản TurtleDeck mới hơn"*.

### 5.2 Theo dõi trạng thái đã cài & quy tắc một nguồn

#### Quy tắc một nguồn
Mỗi `deck.id` chỉ thuộc tối đa **một repo** tại một thời điểm (khớp mô hình SRS trong SQLite). `catalog_installed.json` dùng `deckId` làm khóa, và đổi nguồn phải qua xác nhận `other_repo_source`.

#### `catalog_installed.json`
Lưu tại `user_data_dir/catalog_installed.json` (cùng thư mục với `settings.json` trong [paths.rs](file:///home/viet15t12/work/01_project/TurtleDeck/src-tauri/src/paths.rs)):
```json
{
  "version": 1,
  "reposCache": {
    "official-question-bank-01": {
      "etag": "\"abc123\"",
      "lastCheckedAt": 1766156000000,
      "lastUpdateCount": 0
    }
  },
  "decks": {
    "lich-su-dang-csvn": {
      "repoId": "official-question-bank-01",
      "catalogUrl": "https://quocviet15t12.github.io/question_bank_01/catalog.json",
      "deckId": "lich-su-dang-csvn",
      "path": "ptit/lsd",
      "localRelPath": "lich-su-dang-csvn.sdeck",
      "installedSha256": "a1b2c3...",
      "installedContentHash": "9f8e7d...",
      "installedAt": 1766156000000,
      "updatedAt": "2026-12-19T16:00:00.000Z"
    }
  }
}
```
- `localRelPath` là đường dẫn tương đối so với `active_library_dir`. Nếu file không còn ở đó, backend đối chiếu trong thư viện theo `meta.id`: thấy thì cập nhật `localRelPath`, không thấy thì coi là `not_installed`.
- `lastUpdateCount` được giữ lại để khi server trả `304 Not Modified` thì badge vẫn đúng mà không cần tải lại `catalog.json`.

#### Trạng thái trên màn hình Kho câu hỏi
- `not_installed`: chưa có bản ghi, hoặc file không còn trong thư viện.
- `up_to_date`: cùng `repoId`, file tồn tại, `installedContentHash === remote.contentHash`.
- `update_available`: cùng `repoId`, file tồn tại, `installedContentHash !== remote.contentHash`.
- `installed_from_other_repo`: `deckId` đang gắn với repo khác; khi bấm tải, trả `{ needsConfirm: true, reason: "other_repo_source" }`.
- Cờ `locallyModified`: Rust tính `contentHash` (cùng thuật toán ở 4.3) trên file `.sdeck` cục bộ; khác `installedContentHash` thì là đã sửa. Không dùng `sha256` cả file, nên ghi lại ZIP không gây báo nhầm.
- File cục bộ có sẵn chưa từng tải từ Kho: nếu trùng tên file hoặc `meta.id` và `force_overwrite == false`, trả `{ needsConfirm: true, reason: "existing_local_file" }`; đồng ý thì sao lưu bản cũ vào `backups_dir` rồi ghi đè.

#### Thư mục ảo khi tải mới và khi cập nhật
- **Tải mới**: tái sử dụng thư mục ảo đã có cùng đường dẫn `path`, chỉ tạo phần còn thiếu, không tạo bản trùng.
- **Cập nhật**: chỉ thay file, không di chuyển deck về thư mục theo `path` nếu người dùng đã tự chuyển sang thư mục khác.

### 5.3 Bảo mật tải về & Luồng Backend Rust (`catalog_service.rs`)
- Thêm `reqwest = { version = "0.12", default-features = false, features = ["rustls-tls", "json"] }` vào [Cargo.toml](file:///home/viet15t12/work/01_project/TurtleDeck/src-tauri/Cargo.toml).
- **Ràng buộc bảo mật bắt buộc**:
  1. **HTTPS & Same-Host**: `catalogUrl` và `downloadUrl` bắt buộc dùng `https://` (chỉ ngoại lệ `http://127.0.0.1` / `http://localhost` trong unit test). `downloadUrl` phải có **cùng host** với `catalogUrl`.
  2. **Giới hạn redirect**: Tối đa 3 lần chuyển hướng; redirect cũng phải về **cùng host** với `catalogUrl` và tuân thủ HTTPS, khác host thì từ chối.
  3. **Giới hạn dung lượng thực nhận**: Không tin trường `size` trong JSON — đọc stream byte từng chunk và ngắt ngay nếu tổng byte thực nhận vượt quá `LIMITS_TOTAL` (hoặc `5 MB` cho `catalog.json`).
  4. **Làm sạch đường dẫn (chống path traversal)**:
     - `filename` chỉ chấp nhận ký tự `[a-zA-Z0-9._-]`, bắt buộc kết thúc bằng `.sdeck`, không chứa `/`, `\`, `..`.
     - Mỗi phân đoạn của `path` (dùng tạo thư mục ảo) phải qua `validate_folder_name`, cấm `..`, rỗng, tối đa 5 cấp.
  5. **Xác minh toàn vẹn, chống zip-bomb & dọn `.tmp` mồ côi**:
     - Tải về file `.tmp` → kiểm tra `sha256` khớp `catalog.json` → chạy kiểm tra zip + tổng dung lượng giải nén (`LIMITS_TOTAL` và `read_package_meta` trong [package_store.rs](file:///home/viet15t12/work/01_project/TurtleDeck/src-tauri/src/services/package_store.rs)) → mới đổi tên atomic sang vị trí đích.
     - Lúc khởi động, quét và xóa file `.tmp` mồ côi trong `active_library_dir` (do app bị tắt giữa lúc tải).
- **Commands Tauri mới (`src-tauri/src/commands/catalog.rs`)**:
  - `catalog_list_repos`, `catalog_add_repo`, `catalog_remove_repo`, `catalog_toggle_repo`
  - `catalog_fetch_all(force_refresh: bool)`: fetch song song các repo đang bật (timeout 15s, hỗ trợ `ETag` / `If-None-Match` để tiết kiệm băng thông), trả về danh sách deck kèm trạng thái + danh sách lỗi riêng theo từng repo (lỗi 1 repo không làm hỏng repo khác).
  - `catalog_check_updates()`: chạy ngầm lúc mở app (chỉ chạy khi `autoCheckCatalogUpdates == true` và đã quá 4 giờ từ lần kiểm tra trước; bỏ qua êm nếu offline), trả về `{ updateCount }` để hiện badge ở Sidebar.
  - `catalog_install_deck(repo_id, deck_id, force_overwrite: bool)`: thực thi luồng tải/cập nhật an toàn ở trên; khi tải mới sẽ tự tạo cây thư mục ảo tương ứng `path` (vd: `ptit` → `lsd`) trong SQLite nếu chưa có và gắn `deck_id` qua `FolderRepository` + `DeckLocationRepository`.

### 5.4 Giao diện màn hình Kho câu hỏi (`DownloadView`)
- Thêm route `{ name: 'download' }` vào [useRouterStore.ts](file:///home/viet15t12/work/01_project/TurtleDeck/src/ui/stores/useRouterStore.ts), render trong [App.tsx](file:///home/viet15t12/work/01_project/TurtleDeck/src/ui/App.tsx) và thêm mục **Kho câu hỏi** (kèm badge số bản cập nhật nếu > 0) trên [Sidebar.tsx](file:///home/viet15t12/work/01_project/TurtleDeck/src/ui/components/layout/Sidebar.tsx).
- Thêm công tắc **Tự động kiểm tra cập nhật kho câu hỏi khi mở app** trong màn hình Cài đặt (`SettingsView`).
- Trong `src/ui/features/download/`:
  - Thanh đầu trang: tiêu đề, nút **+ Thêm repo**, nút **Quét lại** (bỏ qua cache thời gian), nút **Cập nhật tất cả (N)** khi có bản mới.
  - Dải chip nguồn repo (lọc/bật/tắt theo repo, xóa repo tự thêm, hiển thị trạng thái lỗi riêng nếu 1 repo không tải được).
  - Ô tìm kiếm (tên, mô tả, tác giả, thư mục) + bộ lọc trạng thái (`Tất cả`, `Chưa tải`, `Có bản mới`, `Đã cài`).
  - Danh sách gom nhóm theo `path` (`lpic`, `ptit / lsd`...), mỗi thẻ hiển thị:
    - Checkbox chọn nhiều + tiêu đề + badge trạng thái (`Chưa tải` / `Đã cài` / `Có bản mới` / `Từ kho khác`).
    - Mô tả (thu gọn 2 dòng, bấm mở rộng nếu dài).
    - Dòng metadata: **Tác giả**, **Ngày cập nhật**, **Số câu**, **Dung lượng**, **Loại thẻ**.
    - Nút hành động đơn lẻ (**Tải về** / **Cập nhật** / đang tải).
  - Thanh hành động phía dưới khi đang chọn nhiều bộ: **Tải / Cập nhật đã chọn (N)**.
  - Hộp thoại xác nhận rõ ràng cho 3 tình huống xung đột (`locally_modified`, `existing_local_file`, `other_repo_source`), thông báo rõ việc sao lưu bản cũ vào `backups_dir`.

---

## 6. Tiêu chí hoàn thành (Acceptance Criteria)

1. **Deterministic build**: chạy `node scripts/build-catalog.mjs` hai lần liên tiếp trên cùng nội dung cho cùng `sha256` và `contentHash` ở mọi deck.
2. **`contentHash` khớp Node/Rust**: bộ test vector chung (`scripts/fixtures/contenthash/`) cho kết quả giống nhau ở `build-catalog.mjs` và `cargo test`.
3. **Bảo toàn `item.id`**: xóa một `item.id` so với bản đã publish thì build thất bại; thêm vào `retired-ids.json` thì build qua.
4. **Không báo cập nhật giả**: push commit không đổi nội dung deck thì app không hiện "Có bản mới".
5. **Giữ nguyên tiến độ SRS**: học vài thẻ của một deck, cập nhật deck từ Kho (nội dung có sửa và có thêm thẻ), tiến độ của các thẻ giữ nguyên `item.id` vẫn còn.
6. **Hiển thị đầy đủ metadata**: màn Kho hiện đúng tác giả, ngày cập nhật, mô tả, số câu, dung lượng, nhóm thư mục cho cả `lpic` và `ptit/lsd`.
7. **Offline**: mở app khi không có mạng thì không hiện toast lỗi lúc khởi động, không treo UI; màn Kho hiện trạng thái offline kèm nút **Thử lại**; vẫn học bình thường.
8. **Chống ghi đè**: deck bị sửa trong Editor không bị ghi đè khi chưa xác nhận; khi xác nhận, bản cũ được sao lưu vào `backups_dir`.
9. **Bảo mật đầu vào**: từ chối URL không phải HTTPS, `downloadUrl` khác host `catalogUrl`, redirect sang host khác, `filename`/`path` chứa `..`, và `schemaVersion > 1`.
10. **Tuân thủ kiểm tra dự án**: pass `cargo test`, typecheck/build frontend, và `scripts/check-no-hex.mjs`.

---

## 7. Phần để người thực thi quyết định (Left to the Builder)

- Cách chia nhỏ các component React bên trong `src/ui/features/download/` và styling bám theo token CSS hiện tại của TurtleDeck (không dùng mã hex cứng).
- Chi tiết bố cục test fixtures HTTP cục bộ (mock server trên `127.0.0.1`) cho unit/integration test `catalog_service.rs`.
- Chính sách giới hạn `backups_dir` (số bản mỗi deck hoặc tổng dung lượng).
