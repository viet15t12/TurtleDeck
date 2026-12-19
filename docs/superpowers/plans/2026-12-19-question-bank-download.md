# Ngân hàng câu hỏi GitHub & Kho tải / Tự động cập nhật — Kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Xây dựng repo ngân hàng câu hỏi public `quocviet15t12/question_bank_01` (build `.sdeck` deterministic + `catalog.json` + kiểm tra bảo toàn `item.id` qua GitHub Actions) và tính năng **Kho câu hỏi (Download)** với kiểm tra cập nhật tự động (Kiểu A) bên trong TurtleDeck.

**Architecture:** Repo `question_bank_01` lưu nguồn dạng giải nén (`decks/<path>/<slug>/deck.json` + `img/`) và chạy `scripts/build-catalog.mjs` để tạo gói `.sdeck` deterministic + `catalog.json` (kèm `contentHash` canonical) deploy lên GitHub Pages. Trong TurtleDeck, module Rust `services/catalog/` dùng `reqwest` (`rustls-tls`) fetch `catalog.json` với `ETag`/cache 4 giờ, kiểm tra bảo mật HTTPS/same-host/path-sanitization/zip-bomb, tính `contentHash` khớp byte-for-byte với Node, và quản lý tải/cập nhật/sao lưu an toàn; giao diện React `features/download/` hiển thị danh sách gom nhóm theo thư mục kèm đầy đủ tác giả, ngày cập nhật, mô tả, chọn tải hàng loạt và hộp thoại xử lý xung đột.

**Tech Stack:** Node.js >= 20 (`fflate`, `node:crypto`, `node:test`), GitHub Actions + GitHub Pages, Rust (Tauri v2, `reqwest` + `rustls-tls`, `url`, `sha2`, `zip`, `rusqlite`, `tokio`), React 19 + TypeScript + Zustand + Tailwind CSS + Lucide icons.

**Spec:** [2026-12-19-question-bank-download-design.md](file:///home/viet15t12/work/01_project/TurtleDeck/docs/superpowers/specs/2026-12-19-question-bank-download-design.md)

## Global Constraints

- `SUPPORTED_CATALOG_SCHEMA_VERSION = 1`; từ chối bất kỳ `catalog.json` nào có `schemaVersion > 1` với thông báo yêu cầu cập nhật TurtleDeck.
- `contentHash` là trường bắt buộc trong schema v1 và là **căn cứ duy nhất** xác định `update_available` và `locallyModified`; `sha256` chỉ dùng xác minh toàn vẹn file `.sdeck` tải về.
- Thuật toán `contentHash` (Node & Rust giống hệt nhau): chỉ lấy `deck.json` và mọi file dưới `img/` (bỏ qua entry thư mục & file khác), chuẩn hóa path POSIX không có `./` đầu, sắp xếp theo thứ tự byte UTF-8, đưa vào SHA-256 theo thứ tự `bytes(path) || 0x00 || u64_be(len) || bytes(content)`, xuất hex thường.
- Repo mặc định fix cứng: `id = "official-question-bank-01"`, `catalogUrl = "https://quocviet15t12.github.io/question_bank_01/catalog.json"`, `builtin = true`.
- Bảo mật tải về: bắt buộc `https://` (chỉ ngoại lệ `127.0.0.1`/`localhost` trong test), `downloadUrl` cùng host `catalogUrl`, tối đa 3 redirect và redirect phải giữ nguyên HTTPS + cùng host, giới hạn dung lượng theo byte thực nhận (`<= 5 MB` cho `catalog.json`, `<= LIMITS_TOTAL` cho `.sdeck`), làm sạch `filename` (`[a-zA-Z0-9._-]+`, đuôi `.sdeck`) và `path` (qua `validate_folder_name`, tối đa 5 cấp), kiểm tra zip-bomb qua `package_store::read_package_meta`.
- Không dùng mã màu hex cứng trong frontend (phải pass `npm run check:hex`).
- Kiểm tra cập nhật lúc mở app theo Kiểu A: chỉ đọc, bỏ qua êm khi offline (không toast lỗi), cache 4 giờ + `ETag`/`If-None-Match` (`lastUpdateCount` khi `304`), có công tắc `autoCheckCatalogUpdates` (mặc định `true`).

## Review Focus

- **Thư mục ảo trùng tên khi tải mới & không di chuyển khi cập nhật:** Nếu người dùng đã có sẵn thư mục `ptit/lsd` trong SQLite, tải mới phải tái sử dụng thư mục đó (không tạo bản trùng), còn khi cập nhật bộ thẻ đã bị người dùng di chuyển sang thư mục khác thì không kéo ngược về `ptit/lsd` (pinned in Task 4).
- **Redirect sang host khác hoặc hạ cấp HTTP:** Một repo độc hại trả `302` từ `https://trusted.github.io/...` sang `https://evil.com/...` hoặc `http://...` phải bị chặn ngay ở tầng HTTP client trước khi tải body (pinned in Task 4).
- **Trùng `deck.id` giữa 2 repo hoặc trùng file cục bộ chưa từng tải từ Kho:** Tải bộ thẻ có `meta.id` đã tồn tại từ nguồn khác phải trả `needsConfirm: true` (`other_repo_source` hoặc `existing_local_file`) và chỉ ghi đè + backup khi `force_overwrite = true` (pinned in Task 4).
- **File `catalog.json` trả `304 Not Modified` hoặc 1 trong 2 repo lỗi mạng:** Repo trả `304` phải giữ nguyên `lastUpdateCount` cho badge Sidebar; repo lỗi mạng phải trả về trong `repoErrors` mà không làm trắng danh sách deck của repo còn lại (pinned in Task 4).
- **Xóa `item.id` so với bản đã publish vs. khai báo trong `retired-ids.json`:** `build-catalog.mjs` phải fail build (exit code != 0) khi thiếu `item.id`, nhưng phải pass khi ID đó nằm trong `retired-ids.json` (pinned in Task 2).

---

## Cấu trúc file dự kiến

### Trong repo `/home/viet15t12/work/01_project/question_bank_01`
- Create: `package.json`, `package-lock.json`, `.gitignore`, `README.md`
- Create: `scripts/build-catalog.mjs` — validate schema, kiểm tra `item.id`, tính `contentHash`, đóng gói ZIP deterministic, xuất `dist/catalog.json` + `dist/decks/.../*.sdeck`
- Create: `scripts/build-catalog.test.mjs` — unit/integration test cho `build-catalog.mjs` (dùng chung test vector `contentHash`)
- Create: `.github/workflows/publish.yml` — CI validate + build + deploy GitHub Pages
- Create: `decks/lpic/lpic-1-101-500-topic-101-system-architecture-vi-en/` & `decks/ptit/lsd/lich-su-dang-csvn/` (giải nén từ 2 file `.sdeck` hiện có của người dùng)

### Trong repo `/home/viet15t12/work/01_project/TurtleDeck`
- Create: `scripts/fixtures/contenthash/` — bộ test vector chuẩn dùng chung giữa Node và Rust
- Modify: `src-tauri/Cargo.toml` — thêm `reqwest` (`rustls-tls`, `json`, `stream`), `url`, `futures-util`
- Create: `src-tauri/src/services/catalog/mod.rs` — module export
- Create: `src-tauri/src/services/catalog/types.rs` — struct serde cho catalog, repo, installed state, kết quả tải/xung đột
- Create: `src-tauri/src/services/catalog/content_hash.rs` — thuật toán `contentHash` canonical cho `.sdeck`
- Create: `src-tauri/src/services/catalog/security.rs` — chuẩn hóa URL repo, kiểm tra HTTPS/same-host, làm sạch `filename`/`path`, chính sách redirect
- Create: `src-tauri/src/services/catalog/store.rs` — đọc/ghi `catalog_installed.json`, dọn `.tmp` mồ côi, backup rotation trong `backups_dir`
- Create: `src-tauri/src/services/catalog/service.rs` — `fetch_all`, `check_updates`, `install_deck`, tạo/tái sử dụng thư mục ảo SQLite
- Create: `src-tauri/src/commands/catalog.rs` — các Tauri command `catalog_*`
- Modify: `src-tauri/src/services/mod.rs`, `src-tauri/src/commands/mod.rs`, `src-tauri/src/services/settings_service.rs`, `src-tauri/src/paths.rs`, `src-tauri/src/lib.rs`
- Modify: `src/platform/channels.js`, `src/platform/tauri-api.js`, `src/core/types.ts`, `src/ui/lib/api.ts`
- Create: `src/ui/stores/useCatalogStore.ts` — Zustand store quản lý kho, badge cập nhật, chọn hàng loạt, trạng thái tải & xung đột
- Modify: `src/ui/stores/useRouterStore.ts`, `src/ui/App.tsx`, `src/ui/components/layout/Sidebar.tsx`, `src/ui/features/settings/SettingsView.tsx`
- Create: `src/ui/features/download/DownloadView.tsx`, `DeckCatalogCard.tsx`, `AddRepoDialog.tsx`, `ConflictConfirmDialog.tsx`

---

### Task 1: Bộ test vector `contentHash` chung & module Rust `content_hash.rs`

**Files:**
- Create: `scripts/fixtures/contenthash/vectors.json` + các thư mục mẫu (`minimal/`, `with-images/`, `with-ignored-files/`)
- Modify: `src-tauri/Cargo.toml`
- Create: `src-tauri/src/services/catalog/mod.rs`
- Create: `src-tauri/src/services/catalog/content_hash.rs`
- Modify: `src-tauri/src/services/mod.rs`

**Interfaces:**
- Consumes: `sha2::Sha256`, `zip::ZipArchive`
- Produces:
  - `pub fn compute_content_hash_from_entries<I, P, B>(entries: I) -> String`
  - `pub fn compute_content_hash_from_sdeck_bytes(bytes: &[u8]) -> AppResult<String>`
  - `pub fn compute_content_hash_from_sdeck_path(path: &Path) -> AppResult<String>`
  - Shared fixture vectors tại `scripts/fixtures/contenthash/vectors.json` (dùng lại ở Task 2).

- [ ] **Step 1: Thêm dependencies mạng vào `src-tauri/Cargo.toml`**

Thêm `reqwest = { version = "0.12", default-features = false, features = ["rustls-tls", "json", "stream"] }`, `url = "2"`, `futures-util = "0.3"` vào `[dependencies]`.

- [ ] **Step 2: Tạo bộ test vector chung tại `scripts/fixtures/contenthash/`**

Tạo 3 thư mục fixture (`minimal/deck.json`, `with-images/deck.json` + `img/b.png` + `img/a.png`, `with-ignored-files/deck.json` + `img/x.png` + `README.md` + `retired-ids.json`) và file `vectors.json` ghi sẵn `contentHash` kỳ vọng tính theo đúng thuật toán mục 4.3 (`bytes(path) || 0x00 || u64_be(len) || bytes(content)`).

- [ ] **Step 3: Viết unit test Rust fail trước trong `src-tauri/src/services/catalog/content_hash.rs`**

```rust
#[test]
fn matches_shared_contenthash_vectors() {
    // Đọc scripts/fixtures/contenthash/vectors.json, nén từng thư mục thành ZIP (cố tình đảo thứ tự entry & đổi mtime),
    // gọi compute_content_hash_from_sdeck_bytes(&zip_bytes) và assert_eq! với expected hash.
}

#[test]
fn ignores_zip_mtime_and_entry_order() {
    // Hai ZIP khác thứ tự entry và khác timestamp nhưng cùng nội dung deck.json + img/* phải ra cùng contentHash.
}
```

- [ ] **Step 4: Chạy `cargo test content_hash` để xác nhận test fail**

Run: `cargo test --manifest-path src-tauri/Cargo.toml content_hash`
Expected: FAIL (chưa implement).

- [ ] **Step 5: Cài đặt `content_hash.rs` và export trong `services/catalog/mod.rs` & `services/mod.rs`**

Lọc entry `deck.json` hoặc `img/*` (bỏ qua entry thư mục `ends_with('/')` và các file ngoài), chuẩn hóa `\` → `/`, bỏ tiền tố `./`, sắp xếp bằng `.sort_by(|a, b| a.0.as_bytes().cmp(b.0.as_bytes()))`, hash `path.as_bytes()`, `&[0u8]`, `(data.len() as u64).to_be_bytes()`, `data`.

- [ ] **Step 6: Chạy test xác nhận pass**

Run: `cargo test --manifest-path src-tauri/Cargo.toml content_hash`
Expected: PASS (2 tests passed).

- [ ] **Step 7: Commit**

```bash
git add scripts/fixtures/contenthash src-tauri/Cargo.toml src-tauri/Cargo.lock src-tauri/src/services/mod.rs src-tauri/src/services/catalog/
git commit -m "feat(catalog): add canonical contentHash algorithm and shared test vectors"
```

---

### Task 2: Khởi tạo repo `question_bank_01` (`build-catalog.mjs`, GitHub Actions & 2 bộ thẻ đầu tiên)

**Files:**
- Create (trong `/home/viet15t12/work/01_project/question_bank_01/`):
  - `package.json`, `.gitignore`, `README.md`
  - `scripts/build-catalog.mjs`
  - `scripts/build-catalog.test.mjs`
  - `.github/workflows/publish.yml`
  - `decks/lpic/lpic-1-101-500-topic-101-system-architecture-vi-en/`
  - `decks/ptit/lsd/lich-su-dang-csvn/`

**Interfaces:**
- Consumes: Bộ test vector `TurtleDeck/scripts/fixtures/contenthash/vectors.json` (copy/tham chiếu khi test), 2 file `.sdeck` nguồn của người dùng.
- Produces:
  - CLI `node scripts/build-catalog.mjs [--check-only] [--compare-ref <ref>] [--published-url <url>] [--base-url <url>] [--out <dir>]`
  - Output `dist/catalog.json` (schema v1 đúng mục 4.2) và `dist/decks/<path>/<filename>` (ZIP deterministic).

- [ ] **Step 1: Khởi tạo `package.json` (ghim `fflate`) và cài dependencies trong `/home/viet15t12/work/01_project/question_bank_01`**

Tạo `package.json` với `"type": "module"`, scripts `"build"`, `"check"`, `"test"`, dependency `fflate` (cố định phiên bản, sinh `package-lock.json`), và `.gitignore` bỏ qua `node_modules/`, `dist/`.

- [ ] **Step 2: Viết test fail trước tại `scripts/build-catalog.test.mjs`**

Các test cases bắt buộc (dùng `node:test`):
1. `contentHash` khớp 100% với bộ vector chung từ `scripts/fixtures/contenthash/vectors.json`.
2. Build 2 lần liên tiếp trên cùng thư mục nguồn cho ra cùng `sha256` và cùng `contentHash` (deterministic ZIP).
3. Validation từ chối `meta.kind` không hợp lệ, `meta.lang` rỗng, trùng `item.id`, đường dẫn ảnh chứa `..` hoặc file ảnh không tồn tại.
4. **Review Focus — Bảo toàn `item.id`**: so sánh với tập ID cũ có `q2` bị xóa → trả lỗi (fail); thêm `"q2"` vào `retired-ids.json` → pass; thêm `q3` mới → pass.
5. Giữ nguyên `updatedAt` cũ từ catalog đã publish nếu `contentHash` không đổi.

- [ ] **Step 3: Chạy `npm test` để xác nhận fail**

Run: `cd /home/viet15t12/work/01_project/question_bank_01 && npm test`
Expected: FAIL (chưa có `build-catalog.mjs`).

- [ ] **Step 4: Cài đặt `scripts/build-catalog.mjs`**

Xuất các hàm testable (`computeContentHash`, `packDeterministicSdeck`, `validateDeckDir`, `checkRetiredIds`, `buildCatalog`) và entrypoint CLI:
- Quét đệ quy `decks/`, validate schema (`meta.id`, `meta.title`, `meta.kind ∈ {quiz,vocab,qa}`, `meta.lang`, `items` không rỗng, không trùng `item.id` / `meta.id`, kiểm tra ảnh tồn tại).
- Đóng gói ZIP bằng `fflate.zipSync` với entry sắp xếp theo byte UTF-8, `mtime: new Date(Date.UTC(1980, 0, 1, 0, 0, 0))`, `level: 9`.
- Kiểm tra `item.id`: tải `.sdeck` hiện tại từ GitHub Pages (khi có `--published-url`) hoặc đọc từ git ref (`--compare-ref`, mặc định `origin/main` ở chế độ `--check-only`); thiếu ID chưa có trong `retired-ids.json` → fail build; lỗi mạng/lần đầu → in cảnh báo và bỏ qua.
- Trích xuất `author`, `createdAt`, `updatedAt` (giữ `updatedAt` cũ nếu `contentHash` không đổi), ghi `dist/catalog.json` + `dist/decks/.../*.sdeck`.

- [ ] **Step 5: Chạy `npm test` xác nhận pass**

Run: `cd /home/viet15t12/work/01_project/question_bank_01 && npm test`
Expected: PASS (5/5 tests passed).

- [ ] **Step 6: Giải nén 2 bộ thẻ hiện có vào `decks/lpic/` và `decks/ptit/lsd/`, viết `.github/workflows/publish.yml` và `README.md`**

Tìm 2 file `lich-su-dang-csvn.sdeck` và `lpic-1-101-500-topic-101-system-architecture-vi-en.sdeck` trong thư viện cục bộ của người dùng, giải nén vào đúng vị trí (nếu môi trường sandbox không truy cập được ngoài workspace, báo người dùng hoặc chạy bước copy ngoài sandbox để giải nén), viết `.github/workflows/publish.yml` (`fetch-depth: 0` → `npm ci` → `npm run build` → `upload-pages-artifact` + `deploy-pages`) và `README.md` (ghi rõ quy ước giữ `item.id`, `retired-ids.json`, lệnh `npm run check` / `npm run build`).

- [ ] **Step 7: Chạy `npm run check` và `npm run build` 2 lần liên tiếp để kiểm tra deterministic + commit trong `question_bank_01`**

Run: `cd /home/viet15t12/work/01_project/question_bank_01 && npm run check && npm run build`
Expected: PASS, `dist/catalog.json` chứa đủ 2 deck `lpic` và `ptit/lsd` với đầy đủ `author`, `createdAt`, `updatedAt`, `description`, `cardCount`, `contentHash`, `sha256`.

---

### Task 3: Rust Catalog Domain — Cấu hình repo, bảo mật URL/đường dẫn & lưu trữ trạng thái

**Files:**
- Create: `src-tauri/src/services/catalog/types.rs`
- Create: `src-tauri/src/services/catalog/security.rs`
- Create: `src-tauri/src/services/catalog/store.rs`
- Modify: `src-tauri/src/services/catalog/mod.rs`
- Modify: `src-tauri/src/services/settings_service.rs`
- Modify: `src-tauri/src/paths.rs`

**Interfaces:**
- Consumes: `crate::paths::AppPaths`, `crate::services::folder_service::validate_folder_name`
- Produces:
  - `SUPPORTED_CATALOG_SCHEMA_VERSION: u32 = 1`
  - `BUILTIN_REPOS` (`official-question-bank-01`)
  - `normalize_repo_url(input: &str, allow_localhost: bool) -> AppResult<String>`
  - `validate_download_url(catalog_url: &str, download_url: &str, allow_localhost: bool) -> AppResult<Url>`
  - `sanitize_filename(name: &str) -> AppResult<String>`
  - `sanitize_virtual_path(path: &str) -> AppResult<Vec<String>>`
  - `load_installed_store(path: &Path) -> CatalogInstalledStore` / `save_installed_store(path: &Path, store: &CatalogInstalledStore) -> AppResult<()>`
  - `cleanup_orphan_tmp_files(library_dir: &Path)`
  - `backup_existing_sdeck(src: &Path, backups_dir: &Path, deck_id: &str, max_per_deck: usize) -> AppResult<PathBuf>`
  - `settings_service::normalize_settings` giữ nguyên và chuẩn hóa `catalogRepos` + `autoCheckCatalogUpdates` (mặc định `true`).

- [ ] **Step 1: Viết unit test fail trước trong `security.rs` và `store.rs`**

Kiểm tra:
- `normalize_repo_url`: `quocviet15t12/question_bank_01` → `https://quocviet15t12.github.io/question_bank_01/catalog.json`; `quocviet15t12/quocviet15t12.github.io` → `https://quocviet15t12.github.io/catalog.json`; `https://example.com/custom/catalog.json` → giữ nguyên; `http://evil.com/catalog.json` → Err.
- `validate_download_url`: cùng host HTTPS → Ok; khác host → Err; `http://` → Err.
- `sanitize_filename`: `lich-su-dang-csvn.sdeck` → Ok; `../evil.sdeck`, `a/b.sdeck`, `foo.zip` → Err.
- `sanitize_virtual_path`: `ptit/lsd` → `["ptit", "lsd"]`; `../etc`, `a/b/c/d/e/f` (>5 cấp) → Err.
- `cleanup_orphan_tmp_files`: xóa file `*.sdeck.tmp` cũ, giữ nguyên file `.sdeck`.
- `backup_existing_sdeck`: tạo bản sao trong `backups_dir` và xoay vòng giữ tối đa 5 bản cho mỗi `deck_id`.

- [ ] **Step 2: Chạy `cargo test catalog::` xác nhận fail**

Run: `cargo test --manifest-path src-tauri/Cargo.toml catalog::`
Expected: FAIL.

- [ ] **Step 3: Cài đặt `types.rs`, `security.rs`, `store.rs`, thêm `catalog_installed_file` vào `paths.rs`, và cập nhật `settings_service.rs`**

- [ ] **Step 4: Chạy test xác nhận pass**

Run: `cargo test --manifest-path src-tauri/Cargo.toml catalog::`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src-tauri/src/paths.rs src-tauri/src/services/settings_service.rs src-tauri/src/services/catalog/
git commit -m "feat(catalog): add catalog types, security validators, and installed store"
```

---

### Task 4: Rust Catalog Network & Install Service (`fetch_all`, `check_updates`, `install_deck`)

**Files:**
- Create: `src-tauri/src/services/catalog/service.rs`
- Modify: `src-tauri/src/services/catalog/mod.rs`

**Interfaces:**
- Consumes: `content_hash.rs`, `security.rs`, `store.rs`, `package_store::read_package_meta`, `FolderRepository`, `DeckLocationRepository`, `library_service::scan_library_recursively`
- Produces:
  - `pub async fn validate_and_fetch_repo(catalog_url: &str, allow_localhost: bool) -> AppResult<RemoteCatalog>`
  - `pub async fn fetch_all_catalogs(state: &AppState, force_refresh: bool) -> AppResult<CatalogFetchAllResult>`
  - `pub async fn check_updates_background(state: &AppState) -> AppResult<CatalogUpdateCheckResult>`
  - `pub async fn install_catalog_deck(state: &AppState, repo_id: &str, deck_id: &str, force_overwrite: bool) -> AppResult<CatalogInstallResult>`

- [ ] **Step 1: Viết integration tests fail trước trong `service.rs` dùng `tokio::net::TcpListener` mock server trên `127.0.0.1`**

Các test bắt buộc (bao phủ toàn bộ Review Focus & Acceptance Criteria):
1. `fetch_all` đọc thành công `catalog.json`, trả `not_installed`, sau khi cài trả `up_to_date`, khi `contentHash` đổi trả `update_available`; nếu 1 repo lỗi mạng thì repo còn lại vẫn trả deck bình thường + có `repoErrors`.
2. `check_updates` dùng `ETag` / `If-None-Match`: khi server trả `304 Not Modified`, vẫn trả đúng `lastUpdateCount` từ `reposCache`; khi trong cửa sổ cache 4 giờ thì không gọi mạng.
3. Từ chối `schemaVersion: 2` với thông báo yêu cầu cập nhật TurtleDeck.
4. **Review Focus — Redirect khác host & quá dung lượng**: server trả `302` sang host khác bị từ chối; stream vượt giới hạn bị ngắt và xóa `.tmp`.
5. **Review Focus — Tải mới tái sử dụng thư mục ảo & cập nhật không di chuyển thư mục**: tạo sẵn thư mục `ptit/lsd` trong SQLite, tải deck `path = "ptit/lsd"` → không tạo thư mục trùng; sau đó di chuyển deck sang thư mục `Khác`, cập nhật bản mới → deck vẫn nằm trong `Khác` và **tiến độ SRS trong SQLite của các `item.id` giữ nguyên vẫn còn nguyên vẹn**.
6. **Review Focus — Xung đột sửa cục bộ, file có sẵn, và nguồn repo khác**:
   - Sửa nội dung file `.sdeck` cục bộ → `locallyModified == true`, gọi `install_deck(..., false)` trả `{ needsConfirm: true, reason: "locally_modified" }` và không ghi đè; gọi với `true` thì backup vào `backups_dir` rồi ghi đè.
   - File `.sdeck` cùng tên hoặc cùng `meta.id` đã có sẵn chưa từng tải từ Kho → trả `existing_local_file`.
   - Cùng `deckId` ở repo thứ 2 → trạng thái `installed_from_other_repo`, gọi cài trả `other_repo_source`.

- [ ] **Step 2: Chạy `cargo test catalog::service` xác nhận fail**

Run: `cargo test --manifest-path src-tauri/Cargo.toml catalog::service`
Expected: FAIL.

- [ ] **Step 3: Cài đặt `service.rs`**

Dùng `reqwest::Client::builder().timeout(Duration::from_secs(15)).redirect(redirect::Policy::custom(...))` kiểm tra tối đa 3 lần chuyển hướng và bắt buộc giữ nguyên scheme + host của `catalogUrl`; đọc response theo stream chunk có giới hạn byte thực nhận; tính `sha256` đồng thời khi ghi `.tmp`; gọi `read_package_meta` xác minh zip & chống zip-bomb; tính `contentHash` xác minh khớp `remote.contentHash`; cập nhật `catalog_installed.json` atomic.

- [ ] **Step 4: Chạy test xác nhận pass**

Run: `cargo test --manifest-path src-tauri/Cargo.toml catalog::service`
Expected: PASS (toàn bộ integration tests).

- [ ] **Step 5: Commit**

```bash
git add src-tauri/src/services/catalog/
git commit -m "feat(catalog): implement secure catalog fetch, ETag cache, and atomic deck install/update"
```

---

### Task 5: Tauri Commands, Startup Cleanup & Frontend IPC Bridge

**Files:**
- Create: `src-tauri/src/commands/catalog.rs`
- Modify: `src-tauri/src/commands/mod.rs`
- Modify: `src-tauri/src/lib.rs`
- Modify: `src/platform/channels.js`
- Modify: `src/platform/tauri-api.js`
- Modify: `src/core/types.ts`
- Modify: `src/ui/lib/api.ts`

**Interfaces:**
- Consumes: `crate::services::catalog::*`
- Produces:
  - Tauri commands: `catalog_list_repos`, `catalog_add_repo`, `catalog_remove_repo`, `catalog_toggle_repo`, `catalog_fetch_all`, `catalog_check_updates`, `catalog_install_deck`
  - `api.catalogListRepos()`, `api.catalogAddRepo(url, name?)`, `api.catalogRemoveRepo(repoId)`, `api.catalogToggleRepo(repoId, enabled)`, `api.catalogFetchAll(forceRefresh?)`, `api.catalogCheckUpdates()`, `api.catalogInstallDeck(repoId, deckId, forceOverwrite?)`
  - TypeScript types trong `src/core/types.ts`: `CatalogRepo`, `CatalogDeckItem`, `CatalogFetchAllResult`, `CatalogInstallResult`, `Settings.catalogRepos`, `Settings.autoCheckCatalogUpdates`.

- [ ] **Step 1: Tạo `src-tauri/src/commands/catalog.rs` và đăng ký trong `commands/mod.rs` + `lib.rs`**

Trong `.setup()` của `lib.rs`, gọi `services::catalog::store::cleanup_orphan_tmp_files(&lib_dir);` để dọn file `.tmp` mồ côi lúc khởi động.

- [ ] **Step 2: Map kênh IPC trong `src/platform/channels.js`, expose trong `src/platform/tauri-api.js`, định nghĩa types trong `src/core/types.ts` và `src/ui/lib/api.ts`**

- [ ] **Step 3: Kiểm tra biên dịch Rust + TypeScript**

Run: `cargo test --manifest-path src-tauri/Cargo.toml && npm run typecheck`
Expected: PASS (không lỗi biên dịch hay typecheck).

- [ ] **Step 4: Commit**

```bash
git add src-tauri/src/commands/ src-tauri/src/lib.rs src/platform/ src/core/types.ts src/ui/lib/api.ts
git commit -m "feat(catalog): wire Tauri commands, startup tmp cleanup, and IPC bridge"
```

---

### Task 6: Zustand Store (`useCatalogStore`), Sidebar Badge & Settings Toggle

**Files:**
- Create: `src/ui/stores/useCatalogStore.ts`
- Modify: `src/ui/stores/useRouterStore.ts`
- Modify: `src/ui/App.tsx`
- Modify: `src/ui/components/layout/Sidebar.tsx`
- Modify: `src/ui/features/settings/SettingsView.tsx`

**Interfaces:**
- Consumes: `api.catalog*`, `useRouterStore`, `useSettingsStore`
- Produces:
  - `useCatalogStore` với state (`repos`, `decks`, `repoErrors`, `updateCount`, `loading`, `offline`, `installingIds`, `selectedKeys`, `pendingConflict`) và actions (`loadRepos`, `fetchAll`, `checkUpdatesBackground`, `addRepo`, `removeRepo`, `toggleRepo`, `installDeck`, `installSelected`, `updateAll`, `resolveConflict`, `toggleSelect`, `clearSelection`).
  - Route `{ name: 'download' }` trên `useRouterStore` & mục **Kho câu hỏi** trên `Sidebar.tsx` có badge số bản cập nhật.

- [ ] **Step 1: Tạo `src/ui/stores/useCatalogStore.ts`**

`checkUpdatesBackground()` chạy êm (không throw, không toast lỗi khi offline), chỉ cập nhật `updateCount`. `installDeck()` khi nhận `needsConfirm: true` sẽ lưu vào `pendingConflict` để UI hiện hộp thoại xác nhận; khi hoàn tất tải/cập nhật sẽ cập nhật lại `updateCount` và trạng thái deck.

- [ ] **Step 2: Thêm route `download` vào `useRouterStore.ts`, mục **Kho câu hỏi** (icon `CloudDownload` + badge `updateCount`) vào `Sidebar.tsx`, và gọi `checkUpdatesBackground()` trong `App.tsx` khi khởi động**

- [ ] **Step 3: Thêm công tắc **Tự động kiểm tra cập nhật kho câu hỏi khi mở app** (`autoCheckCatalogUpdates`) vào `SettingsView.tsx`**

- [ ] **Step 4: Chạy `npm run typecheck` và `npm run check:hex`**

Run: `npm run typecheck && npm run check:hex`
Expected: PASS (placeholder `DownloadView` sẽ được tạo ở Task 7, hoặc tạo khung rỗng tạm để typecheck xanh).

- [ ] **Step 5: Commit**

```bash
git add src/ui/stores/ src/ui/App.tsx src/ui/components/layout/Sidebar.tsx src/ui/features/settings/SettingsView.tsx
git commit -m "feat(ui): add catalog store, sidebar download nav badge, and settings toggle"
```

---

### Task 7: Giao diện màn hình Kho câu hỏi (`DownloadView`) & Xác minh toàn bộ

**Files:**
- Create: `src/ui/features/download/DownloadView.tsx`
- Create: `src/ui/features/download/DeckCatalogCard.tsx`
- Create: `src/ui/features/download/AddRepoDialog.tsx`
- Create: `src/ui/features/download/ConflictConfirmDialog.tsx`

**Interfaces:**
- Consumes: `useCatalogStore`, các primitive UI sẵn có (`Dialog`, `ScrollArea`, CSS tokens `var(--bg-*)`, `var(--text-*)`, `var(--accent*)`, không dùng mã màu hex cứng).
- Produces: Màn hình Kho câu hỏi hoàn chỉnh đáp ứng toàn bộ mục 5.4 và Tiêu chí hoàn thành mục 6.

- [ ] **Step 1: Tạo `DeckCatalogCard.tsx`**

Hiển thị: checkbox chọn nhiều, tiêu đề, badge trạng thái (`Chưa tải` / `Đã cài` / `Có bản mới` / `Từ kho khác` + dấu hiệu `Đã sửa cục bộ`), mô tả thu gọn 2 dòng có nút mở rộng, dòng metadata đầy đủ (**Tác giả**, **Ngày cập nhật** định dạng `DD/MM/YYYY`, **Số câu**, **Dung lượng**, **Loại thẻ**), và nút hành động đơn lẻ (**Tải về** / **Cập nhật** / spinner đang tải).

- [ ] **Step 2: Tạo `AddRepoDialog.tsx` và `ConflictConfirmDialog.tsx`**

- `AddRepoDialog`: nhập URL `catalog.json` hoặc `owner/repo` + tên tùy chọn, hiển thị lỗi kết nối/schema trực tiếp trong dialog.
- `ConflictConfirmDialog`: giải thích rõ từng lý do (`locally_modified`, `existing_local_file`, `other_repo_source`), nhấn mạnh bản cũ sẽ được sao lưu vào thư mục backups trước khi ghi đè.

- [ ] **Step 3: Tạo `DownloadView.tsx`**

- Header: tiêu đề "Kho câu hỏi", nút `+ Thêm repo`, `Quét lại` (`forceRefresh = true`), `Cập nhật tất cả (N)`.
- Dải chip nguồn repo (bật/tắt, xóa repo tự thêm, banner lỗi riêng cho từng repo lỗi).
- Trạng thái offline rõ ràng kèm nút **Thử lại** khi không có mạng.
- Ô tìm kiếm (tên, mô tả, tác giả, thư mục) + bộ lọc trạng thái (`Tất cả`, `Chưa tải`, `Có bản mới`, `Đã cài`).
- Nhóm danh sách theo `path` (`lpic`, `ptit / lsd`...), thanh hành động nổi phía dưới khi đang chọn nhiều bộ (`Tải / Cập nhật đã chọn (N)`).

- [ ] **Step 4: Chạy toàn bộ kiểm tra tự động của dự án**

Run: `npm run check:hex && npm run build && npm test && cargo test --manifest-path src-tauri/Cargo.toml`
Expected: Tất cả PASS (0 lỗi hex, 0 lỗi TS/Vite build, toàn bộ unit & integration test Node + Rust PASS).

- [ ] **Step 5: Commit**

```bash
git add src/ui/features/download/
git commit -m "feat(ui): implement DownloadView with metadata cards, batch download, and conflict dialog"
```
