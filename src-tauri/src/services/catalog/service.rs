// src-tauri/src/services/catalog/service.rs — Fetch catalog.json, kiểm tra cập nhật & cài/cập nhật deck an toàn
use crate::db::repositories::deck_location::DeckLocationRepository;
use crate::db::repositories::folder::FolderRepository;
use crate::error::{AppError, AppResult};
use crate::services::catalog::content_hash::{
    compute_content_hash_and_deck_json_from_reader, compute_content_hash_from_sdeck_path,
};
use crate::services::catalog::security::{
    is_allowed_host_and_scheme, sanitize_filename, sanitize_virtual_path, validate_download_url,
};
use crate::services::catalog::store::{
    backup_existing_sdeck, list_configured_repos, load_installed_store, now_ms,
    save_installed_store,
};
use crate::services::catalog::types::{
    CatalogDeckStatus, CatalogDeckView, CatalogFetchAllResult, CatalogInstallResult,
    CatalogRepoConfig, CatalogRepoError, CatalogUpdateCheckResult, InstalledCatalogDeck,
    RemoteCatalog, RemoteCatalogDeck, RepoCacheEntry, AUTO_CHECK_CACHE_TTL_MS,
    DEFAULT_BACKUP_MAX_PER_DECK, MAX_CATALOG_JSON_BYTES, SUPPORTED_CATALOG_SCHEMA_VERSION,
};
use crate::services::library_service::scan_library_recursively;
use crate::services::package_store::{LIMITS_DECK_JSON, LIMITS_TOTAL};
use crate::services::settings_service::load_settings;
use crate::state::AppState;
use futures_util::StreamExt;
use reqwest::header::{ETAG, IF_NONE_MATCH};
use reqwest::redirect::Policy;
use reqwest::{Client, StatusCode};
use rusqlite::{params, Connection};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;
use url::Url;
use zip::ZipArchive;

const MAX_REDIRECTS: usize = 3;
const HTTP_TIMEOUT_SECS: u64 = 15;

struct TmpFileGuard {
    path: PathBuf,
    armed: bool,
}

impl TmpFileGuard {
    fn new(path: PathBuf) -> Self {
        Self { path, armed: true }
    }
    fn disarm(&mut self) {
        self.armed = false;
    }
}

impl Drop for TmpFileGuard {
    fn drop(&mut self) {
        if self.armed {
            let _ = fs::remove_file(&self.path);
        }
    }
}

fn allow_localhost_for_tests() -> bool {
    cfg!(test)
}

fn build_http_client(expected_host: String, allow_localhost: bool) -> AppResult<Client> {
    let policy = Policy::custom(move |attempt| {
        if attempt.previous().len() >= MAX_REDIRECTS {
            return attempt.error("Vượt quá giới hạn 3 lần chuyển hướng (redirect).");
        }
        if !is_allowed_host_and_scheme(attempt.url(), &expected_host, allow_localhost) {
            return attempt
                .error("Chuyển hướng (redirect) sang tên miền khác hoặc không dùng HTTPS bị từ chối.");
        }
        attempt.follow()
    });

    Client::builder()
        .timeout(Duration::from_secs(HTTP_TIMEOUT_SECS))
        .redirect(policy)
        .user_agent("TurtleDeck-Catalog/1.0")
        .build()
        .map_err(|e| AppError::Custom(format!("Không thể khởi tạo HTTP client: {e}")))
}

async fn read_response_limited(
    resp: reqwest::Response,
    max_bytes: usize,
) -> AppResult<Vec<u8>> {
    let mut out = Vec::new();
    let mut stream = resp.bytes_stream();
    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res
            .map_err(|e| AppError::Custom(format!("Lỗi đọc dữ liệu mạng: {e}")))?;
        if out.len().saturating_add(chunk.len()) > max_bytes {
            return Err(AppError::Custom(format!(
                "Dung lượng tải về vượt quá giới hạn cho phép ({max_bytes} bytes)."
            )));
        }
        out.extend_from_slice(&chunk);
    }
    Ok(out)
}

enum FetchCatalogOutcome {
    NotModified,
    Fetched {
        catalog: RemoteCatalog,
        etag: Option<String>,
    },
}

fn parse_and_validate_catalog(bytes: &[u8]) -> AppResult<RemoteCatalog> {
    let raw: serde_json::Value = serde_json::from_slice(bytes)
        .map_err(|e| AppError::Custom(format!("catalog.json không đúng định dạng JSON: {e}")))?;
    let schema_version = raw
        .get("schemaVersion")
        .and_then(|v| v.as_u64())
        .ok_or_else(|| AppError::Custom("catalog.json thiếu trường schemaVersion.".into()))?;
    if schema_version == 0 {
        return Err(AppError::Custom("catalog.json có schemaVersion không hợp lệ (0).".into()));
    }
    if schema_version > SUPPORTED_CATALOG_SCHEMA_VERSION as u64 {
        return Err(AppError::Custom(format!(
            "Kho câu hỏi này dùng schema v{schema_version}, yêu cầu phiên bản TurtleDeck mới hơn."
        )));
    }
    let catalog: RemoteCatalog = serde_json::from_value(raw)
        .map_err(|e| AppError::Custom(format!("Cấu trúc catalog.json không hợp lệ: {e}")))?;
    for deck in &catalog.decks {
        if deck.content_hash.trim().is_empty() {
            return Err(AppError::Custom(format!(
                "Bộ thẻ '{}' trong catalog.json thiếu trường bắt buộc contentHash.",
                deck.id
            )));
        }
    }
    Ok(catalog)
}

async fn fetch_remote_catalog(
    catalog_url: &str,
    etag: Option<&str>,
    allow_localhost: bool,
) -> AppResult<FetchCatalogOutcome> {
    let parsed = Url::parse(catalog_url)
        .map_err(|e| AppError::Custom(format!("catalogUrl không hợp lệ: {e}")))?;
    let host = parsed
        .host_str()
        .ok_or_else(|| AppError::Custom("catalogUrl thiếu tên miền.".into()))?
        .to_string();
    if !is_allowed_host_and_scheme(&parsed, &host, allow_localhost) {
        return Err(AppError::Custom(
            "Chỉ chấp nhận catalogUrl dùng giao thức HTTPS.".into(),
        ));
    }

    let client = build_http_client(host, allow_localhost)?;
    let mut req = client.get(parsed);
    if let Some(tag) = etag {
        req = req.header(IF_NONE_MATCH, tag);
    }

    let resp = req
        .send()
        .await
        .map_err(|e| AppError::Custom(format!("Không thể kết nối kho câu hỏi: {e}")))?;

    if resp.status() == StatusCode::NOT_MODIFIED {
        return Ok(FetchCatalogOutcome::NotModified);
    }
    if !resp.status().is_success() {
        return Err(AppError::Custom(format!(
            "Kho câu hỏi phản hồi lỗi HTTP {}.",
            resp.status().as_u16()
        )));
    }

    let new_etag = resp
        .headers()
        .get(ETAG)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());
    let bytes = read_response_limited(resp, MAX_CATALOG_JSON_BYTES).await?;
    let catalog = parse_and_validate_catalog(&bytes)?;
    Ok(FetchCatalogOutcome::Fetched {
        catalog,
        etag: new_etag,
    })
}

pub async fn validate_and_fetch_repo(
    catalog_url: &str,
    allow_localhost: bool,
) -> AppResult<RemoteCatalog> {
    match fetch_remote_catalog(catalog_url, None, allow_localhost).await? {
        FetchCatalogOutcome::Fetched { catalog, .. } => Ok(catalog),
        FetchCatalogOutcome::NotModified => {
            Err(AppError::Custom("Phản hồi 304 bất ngờ khi kiểm tra repo.".into()))
        }
    }
}

fn read_deck_id_from_sdeck_file(path: &Path) -> Option<String> {
    let file = File::open(path).ok()?;
    let mut archive = ZipArchive::new(file).ok()?;
    let entry = archive.by_name("deck.json").ok()?;
    let mut buf = Vec::new();
    entry
        .take(LIMITS_DECK_JSON.saturating_add(1))
        .read_to_end(&mut buf)
        .ok()?;
    if (buf.len() as u64) > LIMITS_DECK_JSON {
        return None;
    }
    let text = String::from_utf8(buf).ok()?;
    let val: serde_json::Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()?;
    val.get("meta")
        .and_then(|m| m.get("id"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
}

fn scan_local_deck_ids(library_dir: &Path) -> HashMap<String, PathBuf> {
    let mut files = Vec::new();
    scan_library_recursively(library_dir, library_dir, 0, &mut files, 2000);
    let mut by_id = HashMap::new();
    for f in files {
        if let Some(id) = read_deck_id_from_sdeck_file(&f.full_path) {
            by_id.insert(id, f.full_path);
        }
    }
    by_id
}

fn resolve_installed_file_path(
    library_dir: &Path,
    installed: &mut InstalledCatalogDeck,
    local_by_id: &HashMap<String, PathBuf>,
) -> Option<PathBuf> {
    let candidate = library_dir.join(&installed.local_rel_path);
    if candidate.exists() {
        return Some(candidate);
    }
    if let Some(found) = local_by_id.get(&installed.deck_id) {
        if let Ok(rel) = found.strip_prefix(library_dir) {
            installed.local_rel_path = rel.to_string_lossy().replace('\\', "/");
        }
        return Some(found.clone());
    }
    None
}

fn build_deck_view(
    repo: &CatalogRepoConfig,
    remote: &RemoteCatalogDeck,
    installed_entry: Option<(&mut InstalledCatalogDeck, Option<PathBuf>)>,
) -> CatalogDeckView {
    let (status, locally_modified, installed_from_repo_id) = match installed_entry {
        Some((inst, Some(local_path))) => {
            // Fail-closed: nếu file cục bộ tồn tại nhưng không đọc/hash được thì coi là đã sửa cục bộ
            let modified = match compute_content_hash_from_sdeck_path(&local_path) {
                Ok(h) => h != inst.installed_content_hash,
                Err(_) => true,
            };
            if inst.repo_id != repo.id {
                (
                    CatalogDeckStatus::InstalledFromOtherRepo,
                    modified,
                    Some(inst.repo_id.clone()),
                )
            } else if inst.installed_content_hash == remote.content_hash {
                (
                    CatalogDeckStatus::UpToDate,
                    modified,
                    Some(inst.repo_id.clone()),
                )
            } else {
                (
                    CatalogDeckStatus::UpdateAvailable,
                    modified,
                    Some(inst.repo_id.clone()),
                )
            }
        }
        _ => (CatalogDeckStatus::NotInstalled, false, None),
    };

    CatalogDeckView {
        repo_id: repo.id.clone(),
        repo_name: repo.name.clone(),
        id: remote.id.clone(),
        path: remote.path.clone(),
        filename: remote.filename.clone(),
        title: remote.title.clone(),
        description: remote.description.clone(),
        author: remote.author.clone(),
        kind: remote.kind.clone(),
        lang: remote.lang.clone(),
        tags: remote.tags.clone(),
        card_count: remote.card_count,
        created_at: remote.created_at.clone(),
        updated_at: remote.updated_at.clone(),
        size: remote.size,
        content_hash: remote.content_hash.clone(),
        sha256: remote.sha256.clone(),
        download_url: remote.download_url.clone(),
        status,
        locally_modified,
        installed_from_repo_id,
    }
}

pub async fn fetch_all_catalogs(
    state: &AppState,
    _force_refresh: bool,
) -> AppResult<CatalogFetchAllResult> {
    let repos = list_configured_repos(&state.paths.settings_file);
    let enabled_repos: Vec<CatalogRepoConfig> =
        repos.iter().filter(|r| r.enabled).cloned().collect();
    let allow_local = allow_localhost_for_tests();

    let futs = enabled_repos.iter().map(|repo| {
        let url = repo.catalog_url.clone();
        async move {
            let res = fetch_remote_catalog(&url, None, allow_local).await;
            (repo.clone(), res)
        }
    });
    let results = futures_util::future::join_all(futs).await;

    let library_dir = state.get_active_library_dir();
    let local_by_id = scan_local_deck_ids(&library_dir);
    let installed_path = state.paths.catalog_installed_file();
    let mut store = load_installed_store(&installed_path);

    let mut decks = Vec::new();
    let mut repo_errors = Vec::new();
    let mut any_success = false;
    let now = now_ms();

    for (repo, res) in results {
        match res {
            Ok(FetchCatalogOutcome::Fetched { catalog, etag }) => {
                any_success = true;
                let mut repo_updates = 0usize;
                for remote in &catalog.decks {
                    let resolved = store.decks.get_mut(&remote.id).map(|inst| {
                        let p = resolve_installed_file_path(&library_dir, inst, &local_by_id);
                        (inst, p)
                    });
                    let view = build_deck_view(&repo, remote, resolved);
                    if view.status == CatalogDeckStatus::UpdateAvailable {
                        repo_updates += 1;
                    }
                    decks.push(view);
                }
                store.repos_cache.insert(
                    repo.id.clone(),
                    RepoCacheEntry {
                        etag,
                        last_checked_at: now,
                        last_update_count: repo_updates,
                    },
                );
            }
            Ok(FetchCatalogOutcome::NotModified) => {
                // fetch_all_catalogs luôn lấy metadata đầy đủ (ETag/304 dùng trong check_updates_background)
                any_success = true;
            }
            Err(err) => {
                repo_errors.push(CatalogRepoError {
                    repo_id: repo.id,
                    repo_name: repo.name,
                    message: err.to_string(),
                });
            }
        }
    }

    let _ = save_installed_store(&installed_path, &store);
    let update_count = decks
        .iter()
        .filter(|d| d.status == CatalogDeckStatus::UpdateAvailable)
        .count();
    let offline = !enabled_repos.is_empty() && !any_success && !repo_errors.is_empty();

    Ok(CatalogFetchAllResult {
        ok: true,
        repos,
        decks,
        repo_errors,
        update_count,
        offline,
    })
}

pub async fn check_updates_background(state: &AppState) -> AppResult<CatalogUpdateCheckResult> {
    let settings = load_settings(&state.paths.settings_file);
    let auto_check = settings
        .get("autoCheckCatalogUpdates")
        .and_then(|v| v.as_bool())
        .unwrap_or(true);
    if !auto_check {
        return Ok(CatalogUpdateCheckResult {
            ok: true,
            update_count: 0,
            skipped: true,
            offline: false,
        });
    }

    let repos = list_configured_repos(&state.paths.settings_file);
    let enabled_repos: Vec<CatalogRepoConfig> =
        repos.into_iter().filter(|r| r.enabled).collect();
    if enabled_repos.is_empty() {
        return Ok(CatalogUpdateCheckResult {
            ok: true,
            update_count: 0,
            skipped: true,
            offline: false,
        });
    }

    let installed_path = state.paths.catalog_installed_file();
    let mut store = load_installed_store(&installed_path);
    let library_dir = state.get_active_library_dir();
    let mut local_by_id: Option<HashMap<String, PathBuf>> = None;
    let now = now_ms();
    let allow_local = allow_localhost_for_tests();

    let mut total_updates = 0usize;
    let mut any_fetched = false;
    let mut all_failed = true;
    let mut any_attempted = false;

    for repo in &enabled_repos {
        if let Some(cache) = store.repos_cache.get(&repo.id) {
            if now.saturating_sub(cache.last_checked_at) < AUTO_CHECK_CACHE_TTL_MS {
                total_updates += cache.last_update_count;
                all_failed = false;
                continue;
            }
        }

        any_attempted = true;
        let cached_etag = store
            .repos_cache
            .get(&repo.id)
            .and_then(|c| c.etag.clone());
        let prev_count = store
            .repos_cache
            .get(&repo.id)
            .map(|c| c.last_update_count)
            .unwrap_or(0);

        match fetch_remote_catalog(&repo.catalog_url, cached_etag.as_deref(), allow_local).await {
            Ok(FetchCatalogOutcome::NotModified) => {
                any_fetched = true;
                all_failed = false;
                total_updates += prev_count;
                store.repos_cache.insert(
                    repo.id.clone(),
                    RepoCacheEntry {
                        etag: cached_etag,
                        last_checked_at: now,
                        last_update_count: prev_count,
                    },
                );
            }
            Ok(FetchCatalogOutcome::Fetched { catalog, etag }) => {
                any_fetched = true;
                all_failed = false;
                let id_map = local_by_id.get_or_insert_with(|| scan_local_deck_ids(&library_dir));
                let mut repo_updates = 0usize;
                for remote in &catalog.decks {
                    if let Some(inst) = store.decks.get_mut(&remote.id) {
                        if inst.repo_id == repo.id {
                            if resolve_installed_file_path(&library_dir, inst, id_map).is_some()
                                && inst.installed_content_hash != remote.content_hash
                            {
                                repo_updates += 1;
                            }
                        }
                    }
                }
                total_updates += repo_updates;
                store.repos_cache.insert(
                    repo.id.clone(),
                    RepoCacheEntry {
                        etag,
                        last_checked_at: now,
                        last_update_count: repo_updates,
                    },
                );
            }
            Err(_) => {
                total_updates += prev_count;
            }
        }
    }

    if any_fetched {
        let _ = save_installed_store(&installed_path, &store);
    }

    Ok(CatalogUpdateCheckResult {
        ok: true,
        update_count: total_updates,
        skipped: !any_attempted,
        offline: any_attempted && all_failed,
    })
}

fn ensure_virtual_folder_path(conn: &Connection, segments: &[String]) -> AppResult<Option<String>> {
    if segments.is_empty() {
        return Ok(None);
    }
    let mut parent_id: Option<String> = None;
    for seg in segments {
        let existing: Option<String> = match &parent_id {
            Some(pid) => conn
                .query_row(
                    "SELECT id FROM folders WHERE parent_id = ?1 AND name = ?2 COLLATE NOCASE LIMIT 1",
                    params![pid, seg],
                    |r| r.get(0),
                )
                .ok(),
            None => conn
                .query_row(
                    "SELECT id FROM folders WHERE parent_id IS NULL AND name = ?1 COLLATE NOCASE LIMIT 1",
                    params![seg],
                    |r| r.get(0),
                )
                .ok(),
        };
        let next_id = match existing {
            Some(id) => id,
            None => FolderRepository::create_folder(conn, seg, parent_id.as_deref())?.id,
        };
        parent_id = Some(next_id);
    }
    Ok(parent_id)
}

fn ensure_deck_row_exists(
    conn: &Connection,
    deck: &RemoteCatalogDeck,
    file_path: &Path,
) -> AppResult<()> {
    let now = now_ms() as i64;
    let fp = file_path.to_string_lossy().to_string();
    let kind = match deck.kind.as_str() {
        "qa" | "quiz" | "vocab" => deck.kind.as_str(),
        _ => "quiz",
    };
    let lang = deck
        .lang
        .first()
        .map(|s| s.as_str())
        .unwrap_or("vi");
    // Tránh lỗi UNIQUE(file_path) nếu ghi đè file cùng tên nhưng khác meta.id
    conn.execute(
        "UPDATE decks SET file_path = NULL WHERE file_path = ?1 AND id <> ?2",
        params![fp, deck.id],
    )?;
    conn.execute(
        "INSERT INTO decks (id, file_path, title, kind, lang, description, version, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1, ?7, ?7)
         ON CONFLICT(id) DO UPDATE SET
           file_path = excluded.file_path,
           title = excluded.title,
           description = excluded.description,
           updated_at = excluded.updated_at",
        params![deck.id, fp, deck.title, kind, lang, deck.description, now],
    )?;
    Ok(())
}

pub async fn install_catalog_deck(
    state: &AppState,
    repo_id: &str,
    deck_id: &str,
    force_overwrite: bool,
) -> AppResult<CatalogInstallResult> {
    let repos = list_configured_repos(&state.paths.settings_file);
    let repo = repos
        .into_iter()
        .find(|r| r.id == repo_id)
        .ok_or_else(|| AppError::Custom(format!("Không tìm thấy repo '{repo_id}'.")))?;

    let allow_local = allow_localhost_for_tests();
    let catalog = validate_and_fetch_repo(&repo.catalog_url, allow_local).await?;
    let remote = catalog
        .decks
        .into_iter()
        .find(|d| d.id == deck_id)
        .ok_or_else(|| {
            AppError::Custom(format!(
                "Không tìm thấy bộ thẻ '{deck_id}' trong repo '{}'.",
                repo.name
            ))
        })?;

    let safe_filename = sanitize_filename(&remote.filename)?;
    let path_segments = sanitize_virtual_path(&remote.path)?;
    let dl_url = validate_download_url(&repo.catalog_url, &remote.download_url, allow_local)?;

    let library_dir = state.get_active_library_dir();
    fs::create_dir_all(&library_dir)?;
    let local_by_id = scan_local_deck_ids(&library_dir);

    let installed_path = state.paths.catalog_installed_file();
    let mut store = load_installed_store(&installed_path);

    let existing_record = store.decks.get_mut(deck_id).and_then(|inst| {
        let p = resolve_installed_file_path(&library_dir, inst, &local_by_id)?;
        Some((inst.clone(), p))
    });

    let mut is_update = false;
    let target_path: PathBuf;

    if let Some((inst, existing_path)) = existing_record {
        is_update = true;
        target_path = existing_path.clone();

        if inst.repo_id != repo.id && !force_overwrite {
            return Ok(CatalogInstallResult {
                ok: false,
                needs_confirm: true,
                reason: Some("other_repo_source".into()),
                deck_id: deck_id.to_string(),
                repo_id: repo_id.to_string(),
                local_path: Some(existing_path.to_string_lossy().to_string()),
                backup_path: None,
                error: None,
            });
        }

        let locally_modified = match compute_content_hash_from_sdeck_path(&existing_path) {
            Ok(h) => h != inst.installed_content_hash,
            Err(_) => true,
        };
        if locally_modified && !force_overwrite {
            return Ok(CatalogInstallResult {
                ok: false,
                needs_confirm: true,
                reason: Some("locally_modified".into()),
                deck_id: deck_id.to_string(),
                repo_id: repo_id.to_string(),
                local_path: Some(existing_path.to_string_lossy().to_string()),
                backup_path: None,
                error: None,
            });
        }
    } else {
        // Kiểm tra xem có file cục bộ cùng tên hoặc trùng meta.id chưa từng tải từ Kho không
        let by_name = library_dir.join(&safe_filename);
        let existing_untracked = if let Some(p) = local_by_id.get(deck_id) {
            Some(p.clone())
        } else if by_name.exists() {
            Some(by_name.clone())
        } else {
            None
        };

        if let Some(existing_path) = existing_untracked {
            if !force_overwrite {
                return Ok(CatalogInstallResult {
                    ok: false,
                    needs_confirm: true,
                    reason: Some("existing_local_file".into()),
                    deck_id: deck_id.to_string(),
                    repo_id: repo_id.to_string(),
                    local_path: Some(existing_path.to_string_lossy().to_string()),
                    backup_path: None,
                    error: None,
                });
            }
            target_path = existing_path;
        } else {
            target_path = by_name;
        }
    }

    // Tải file .sdeck qua stream trực tiếp ra file .tmp (không buffer 500MB trên RAM) + RAII cleanup
    let host = dl_url
        .host_str()
        .ok_or_else(|| AppError::Custom("downloadUrl thiếu tên miền.".into()))?
        .to_string();
    let client = build_http_client(host, allow_local)?;
    let resp = client
        .get(dl_url)
        .send()
        .await
        .map_err(|e| AppError::Custom(format!("Không thể tải bộ thẻ: {e}")))?;
    if !resp.status().is_success() {
        return Err(AppError::Custom(format!(
            "Tải bộ thẻ thất bại (HTTP {}).",
            resp.status().as_u16()
        )));
    }

    let tmp_path = library_dir.join(format!("{safe_filename}.tmp"));
    let mut tmp_guard = TmpFileGuard::new(tmp_path.clone());
    let mut hasher = Sha256::new();
    let mut total_written: u64 = 0;
    {
        let mut f = File::create(&tmp_path)?;
        let mut stream = resp.bytes_stream();
        while let Some(chunk_res) = stream.next().await {
            let chunk = chunk_res
                .map_err(|e| AppError::Custom(format!("Lỗi đọc dữ liệu mạng: {e}")))?;
            total_written = total_written.saturating_add(chunk.len() as u64);
            if total_written > LIMITS_TOTAL {
                return Err(AppError::Custom(format!(
                    "Dung lượng tải về vượt quá giới hạn cho phép ({LIMITS_TOTAL} bytes)."
                )));
            }
            hasher.update(&chunk);
            f.write_all(&chunk)?;
        }
        f.sync_all()?;
    }

    // Xác minh sha256
    let actual_sha = format!("{:x}", hasher.finalize());
    if !actual_sha.eq_ignore_ascii_case(remote.sha256.trim()) {
        return Err(AppError::Custom(
            "Checksum SHA-256 file tải về không khớp catalog.json.".into(),
        ));
    }

    // Xác minh cấu trúc ZIP + chống zip-bomb (LIMITS_ENTRIES, LIMITS_DECK_JSON, LIMITS_TOTAL) và tính contentHash
    let (actual_content_hash, deck_json_opt) = {
        let f = File::open(&tmp_path)?;
        compute_content_hash_and_deck_json_from_reader(f)?
    };
    let deck_json_text = deck_json_opt.ok_or_else(|| {
        AppError::Custom("File .sdeck tải về thiếu deck.json.".into())
    })?;
    serde_json::from_str::<serde_json::Value>(deck_json_text.trim_start_matches('\u{feff}'))
        .map_err(|e| AppError::Custom(format!("deck.json trong gói tải về không hợp lệ: {e}")))?;

    if !actual_content_hash.eq_ignore_ascii_case(remote.content_hash.trim()) {
        return Err(AppError::Custom(
            "contentHash của gói .sdeck tải về không khớp catalog.json.".into(),
        ));
    }

    // Sao lưu bản cũ vào backups_dir nếu đang ghi đè file có sẵn (khi force_overwrite)
    let mut backup_path_str = None;
    if force_overwrite && target_path.exists() {
        let bak = backup_existing_sdeck(
            &target_path,
            &state.paths.backups_dir,
            deck_id,
            DEFAULT_BACKUP_MAX_PER_DECK,
        )?;
        backup_path_str = Some(bak.to_string_lossy().to_string());
    }

    // Đổi tên atomic vào đích
    if let Some(parent) = target_path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::rename(&tmp_path, &target_path)?;
    tmp_guard.disarm();

    // Đảm bảo bản ghi decks trong SQLite và gắn thư mục ảo CHỈ khi tải mới (không di chuyển khi cập nhật)
    state.with_db(|conn| {
        ensure_deck_row_exists(conn, &remote, &target_path)?;
        if !is_update && !path_segments.is_empty() {
            if let Some(folder_id) = ensure_virtual_folder_path(conn, &path_segments)? {
                DeckLocationRepository::move_deck(conn, &remote.id, Some(&folder_id))?;
            }
        }
        Ok(())
    })?;

    let rel_path = target_path
        .strip_prefix(&library_dir)
        .map(|p| p.to_string_lossy().replace('\\', "/"))
        .unwrap_or_else(|_| safe_filename.clone());

    let was_outdated = store
        .decks
        .get(&remote.id)
        .map(|prev| prev.repo_id == repo.id && prev.installed_content_hash != actual_content_hash)
        .unwrap_or(false);

    store.decks.insert(
        remote.id.clone(),
        InstalledCatalogDeck {
            repo_id: repo.id.clone(),
            catalog_url: repo.catalog_url.clone(),
            deck_id: remote.id.clone(),
            path: remote.path.clone(),
            local_rel_path: rel_path,
            installed_sha256: actual_sha,
            installed_content_hash: actual_content_hash,
            installed_at: now_ms(),
            updated_at: remote.updated_at.clone(),
        },
    );
    if was_outdated {
        if let Some(cache) = store.repos_cache.get_mut(&repo.id) {
            cache.last_update_count = cache.last_update_count.saturating_sub(1);
        }
    }
    save_installed_store(&installed_path, &store)?;

    Ok(CatalogInstallResult {
        ok: true,
        needs_confirm: false,
        reason: None,
        deck_id: remote.id,
        repo_id: repo.id,
        local_path: Some(target_path.to_string_lossy().to_string()),
        backup_path: backup_path_str,
        error: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use crate::db::repositories::deck_location::DeckLocationRepository;
    use crate::db::repositories::folder::FolderRepository;
    use crate::paths::AppPaths;
    use crate::services::catalog::content_hash::compute_content_hash_from_sdeck_bytes;
    use crate::services::catalog::types::CatalogDeckStatus;
    use crate::services::settings_service::save_settings;
    use serde_json::json;
    use sha2::{Digest, Sha256};
    use std::collections::HashMap;
    use std::fs;
    use std::io::{Cursor, Write};
    use std::path::PathBuf;
    use std::sync::{Arc, Mutex};
    use std::time::{SystemTime, UNIX_EPOCH};
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;
    use zip::write::SimpleFileOptions;
    use zip::{CompressionMethod, ZipWriter};

    fn make_test_sdeck(deck_id: &str, title: &str, items_json: &str) -> (Vec<u8>, String, String) {
        let deck_json = format!(
            r#"{{"meta":{{"id":"{deck_id}","title":"{title}","kind":"quiz","lang":"vi","author":"tester","description":"Mo ta"}},"items":{items_json}}}"#
        );
        let mut cursor = Cursor::new(Vec::new());
        {
            let mut w = ZipWriter::new(&mut cursor);
            let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
            w.start_file("deck.json", opts).unwrap();
            w.write_all(deck_json.as_bytes()).unwrap();
            w.finish().unwrap();
        }
        let bytes = cursor.into_inner();
        let sha = format!("{:x}", Sha256::digest(&bytes));
        let content_hash = compute_content_hash_from_sdeck_bytes(&bytes).unwrap();
        (bytes, sha, content_hash)
    }

    #[derive(Clone)]
    struct MockRoute {
        status: u16,
        headers: Vec<(String, String)>,
        body: Vec<u8>,
    }

    async fn start_mock_server(
        routes: Arc<Mutex<HashMap<String, MockRoute>>>,
    ) -> (String, Arc<Mutex<usize>>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let hit_count = Arc::new(Mutex::new(0usize));
        let hit_clone = Arc::clone(&hit_count);

        tokio::spawn(async move {
            while let Ok((mut socket, _)) = listener.accept().await {
                let routes = Arc::clone(&routes);
                let hits = Arc::clone(&hit_clone);
                tokio::spawn(async move {
                    let mut buf = vec![0u8; 8192];
                    let n = socket.read(&mut buf).await.unwrap_or(0);
                    if n == 0 {
                        return;
                    }
                    let req_str = String::from_utf8_lossy(&buf[..n]);
                    let first_line = req_str.lines().next().unwrap_or("");
                    let path = first_line.split_whitespace().nth(1).unwrap_or("/");
                    let if_none_match = req_str
                        .lines()
                        .find(|l| l.to_ascii_lowercase().starts_with("if-none-match:"))
                        .and_then(|l| l.split_once(':'))
                        .map(|(_, v)| v.trim().to_string());

                    *hits.lock().unwrap() += 1;

                    let maybe_route = routes.lock().unwrap().get(path).cloned();
                    match maybe_route {
                        Some(route) => {
                            let server_etag = route
                                .headers
                                .iter()
                                .find(|(k, _)| k.eq_ignore_ascii_case("etag"))
                                .map(|(_, v)| v.clone());
                            if let (Some(req_e), Some(srv_e)) = (if_none_match, server_etag) {
                                if req_e == srv_e {
                                    let resp = "HTTP/1.1 304 Not Modified\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
                                    let _ = socket.write_all(resp.as_bytes()).await;
                                    return;
                                }
                            }
                            let mut head = format!(
                                "HTTP/1.1 {} OK\r\nContent-Length: {}\r\nConnection: close\r\n",
                                route.status,
                                route.body.len()
                            );
                            for (k, v) in &route.headers {
                                head.push_str(&format!("{k}: {v}\r\n"));
                            }
                            head.push_str("\r\n");
                            let _ = socket.write_all(head.as_bytes()).await;
                            let _ = socket.write_all(&route.body).await;
                        }
                        None => {
                            let resp = "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
                            let _ = socket.write_all(resp.as_bytes()).await;
                        }
                    }
                });
            }
        });

        (format!("http://127.0.0.1:{}", addr.port()), hit_count)
    }

    fn make_test_state(prefix: &str) -> (AppState, PathBuf) {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("td-cat-{prefix}-{nanos}"));
        let user_data_dir = root.join("userdata");
        let default_library_dir = root.join("StudyDecks");
        let paths = AppPaths {
            progress_file: user_data_dir.join("progress.json"),
            settings_file: user_data_dir.join("settings.json"),
            backups_dir: user_data_dir.join("backups"),
            drafts_dir: user_data_dir.join("drafts"),
            db_file: user_data_dir.join("studyapp.db"),
            user_data_dir,
            default_library_dir,
        };
        paths.ensure_dirs().unwrap();
        let conn = db::open_or_create(&paths.db_file).unwrap();
        let state = AppState {
            paths,
            db: Mutex::new(Some(conn)),
            package_store: Arc::new(crate::services::package_store::PackageStore::new()),
            library_cache: std::sync::RwLock::new(HashMap::new()),
            watcher: Mutex::new(None),
            renderer_ready: std::sync::atomic::AtomicBool::new(false),
            pending_external_files: Mutex::new(Vec::new()),
            remote_service: tokio::sync::Mutex::new(
                crate::services::remote_server::RemoteService::new(),
            ),
        };
        (state, root)
    }

    #[tokio::test]
    async fn rejects_unsupported_schema_version() {
        let routes = Arc::new(Mutex::new(HashMap::new()));
        routes.lock().unwrap().insert(
            "/catalog.json".to_string(),
            MockRoute {
                status: 200,
                headers: vec![("Content-Type".into(), "application/json".into())],
                body: serde_json::to_vec(&json!({
                    "schemaVersion": 2,
                    "repo": { "id": "r", "name": "R" },
                    "decks": []
                }))
                .unwrap(),
            },
        );
        let (base, _) = start_mock_server(routes).await;
        let err = validate_and_fetch_repo(&format!("{base}/catalog.json"), true)
            .await
            .unwrap_err();
        assert!(err.to_string().contains("TurtleDeck"));
    }

    #[tokio::test]
    async fn rejects_cross_host_redirect_during_download() {
        let (state, root) = make_test_state("redirect");
        let (bytes, sha, chash) = make_test_sdeck(
            "deck-redir",
            "Redir",
            r#"[{"id":"q1","type":"card","front":"a","back":"b"}]"#,
        );
        let routes = Arc::new(Mutex::new(HashMap::new()));
        let (base, _) = start_mock_server(Arc::clone(&routes)).await;
        routes.lock().unwrap().insert(
            "/catalog.json".into(),
            MockRoute {
                status: 200,
                headers: vec![("Content-Type".into(), "application/json".into())],
                body: serde_json::to_vec(&json!({
                    "schemaVersion": 1,
                    "repo": { "id": "r1", "name": "Repo 1" },
                    "decks": [{
                        "id": "deck-redir",
                        "path": "lpic",
                        "filename": "deck-redir.sdeck",
                        "title": "Redir",
                        "contentHash": chash,
                        "sha256": sha,
                        "size": bytes.len(),
                        "downloadUrl": format!("{base}/evil-redirect.sdeck")
                    }]
                }))
                .unwrap(),
            },
        );
        routes.lock().unwrap().insert(
            "/evil-redirect.sdeck".into(),
            MockRoute {
                status: 302,
                headers: vec![("Location".into(), "https://evil.example.com/a.sdeck".into())],
                body: Vec::new(),
            },
        );

        save_settings(
            &state.paths.settings_file,
            &json!({
                "disabledBuiltinRepos": ["official-question-bank-01"],
                "catalogRepos": [{
                    "id": "mock-r1",
                    "name": "Mock R1",
                    "catalogUrl": format!("{base}/catalog.json"),
                    "enabled": true
                }]
            }),
        )
        .unwrap();

        let err = install_catalog_deck(&state, "mock-r1", "deck-redir", false)
            .await
            .unwrap_err();
        assert!(
            err.to_string().contains("redirect") || err.to_string().contains("chuyển hướng"),
            "unexpected error: {err}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[tokio::test]
    async fn installs_reuses_virtual_folder_updates_without_moving_and_preserves_srs() {
        let (state, root) = make_test_state("e2e");
        // Pre-create ptit/lsd virtual folders
        let (ptit_id, lsd_id) = state
            .with_db(|conn| {
                let ptit = FolderRepository::create_folder(conn, "ptit", None)?;
                let lsd = FolderRepository::create_folder(conn, "lsd", Some(&ptit.id))?;
                Ok((ptit.id, lsd.id))
            })
            .unwrap();

        let (v1_bytes, v1_sha, v1_hash) = make_test_sdeck(
            "lsd-deck",
            "Lich su Dang v1",
            r#"[{"id":"q1","type":"card","front":"Q1","back":"A1"}]"#,
        );
        let routes = Arc::new(Mutex::new(HashMap::new()));
        let (base, _) = start_mock_server(Arc::clone(&routes)).await;

        let put_catalog = |sha: &str, chash: &str, bytes: &[u8], etag: &str| {
            let mut map = routes.lock().unwrap();
            map.insert(
                "/catalog.json".into(),
                MockRoute {
                    status: 200,
                    headers: vec![
                        ("Content-Type".into(), "application/json".into()),
                        ("ETag".into(), etag.into()),
                    ],
                    body: serde_json::to_vec(&json!({
                        "schemaVersion": 1,
                        "repo": { "id": "r1", "name": "Mock Bank" },
                        "decks": [{
                            "id": "lsd-deck",
                            "path": "ptit/lsd",
                            "filename": "lsd-deck.sdeck",
                            "title": "Lich su Dang",
                            "description": "Mo ta",
                            "author": "quocviet15t12",
                            "kind": "quiz",
                            "lang": ["vi"],
                            "cardCount": 1,
                            "updatedAt": "2026-12-19T10:00:00.000Z",
                            "size": bytes.len(),
                            "contentHash": chash,
                            "sha256": sha,
                            "downloadUrl": format!("{base}/lsd-deck.sdeck")
                        }]
                    }))
                    .unwrap(),
                },
            );
            map.insert(
                "/lsd-deck.sdeck".into(),
                MockRoute {
                    status: 200,
                    headers: vec![("Content-Type".into(), "application/octet-stream".into())],
                    body: bytes.to_vec(),
                },
            );
        };

        put_catalog(&v1_sha, &v1_hash, &v1_bytes, "\"v1\"");

        save_settings(
            &state.paths.settings_file,
            &json!({
                "disabledBuiltinRepos": ["official-question-bank-01"],
                "catalogRepos": [{
                    "id": "mock-r1",
                    "name": "Mock Bank",
                    "catalogUrl": format!("{base}/catalog.json"),
                    "enabled": true
                }]
            }),
        )
        .unwrap();

        // 1. Fetch -> not_installed
        let fetched = fetch_all_catalogs(&state, true).await.unwrap();
        assert_eq!(fetched.decks.len(), 1);
        assert_eq!(fetched.decks[0].status, CatalogDeckStatus::NotInstalled);

        // 2. Install -> reuses existing ptit/lsd folder (no duplicate folder)
        let inst = install_catalog_deck(&state, "mock-r1", "lsd-deck", false)
            .await
            .unwrap();
        assert!(inst.ok);
        state
            .with_db(|conn| {
                let tree = FolderRepository::get_folder_tree(conn)?;
                assert_eq!(tree.len(), 1);
                assert_eq!(tree[0].id, ptit_id);
                let loc = DeckLocationRepository::get_primary_location(conn, "lsd-deck")?.unwrap();
                assert_eq!(loc.folder_id.as_deref(), Some(lsd_id.as_str()));
                // Insert SRS progress for q1
                conn.execute(
                    "INSERT INTO srs_cards (deck_id, item_id, direction, state, reps, updated_at) VALUES ('lsd-deck', 'q1', 'fwd', 'review', 5, 1766156000000)",
                    [],
                )?;
                Ok(())
            })
            .unwrap();

        // Move deck to another folder "Custom"
        let custom_id = state
            .with_db(|conn| {
                let f = FolderRepository::create_folder(conn, "Custom", None)?;
                DeckLocationRepository::move_deck(conn, "lsd-deck", Some(&f.id))?;
                Ok(f.id)
            })
            .unwrap();

        // 3. Publish v2 (edit q1 + add q2) -> update_available
        let (v2_bytes, v2_sha, v2_hash) = make_test_sdeck(
            "lsd-deck",
            "Lich su Dang v2",
            r#"[{"id":"q1","type":"card","front":"Q1 edited","back":"A1"},{"id":"q2","type":"card","front":"Q2","back":"A2"}]"#,
        );
        put_catalog(&v2_sha, &v2_hash, &v2_bytes, "\"v2\"");

        let fetched2 = fetch_all_catalogs(&state, true).await.unwrap();
        assert_eq!(fetched2.decks[0].status, CatalogDeckStatus::UpdateAvailable);
        assert_eq!(fetched2.update_count, 1);

        // 4. Update -> stays in Custom folder AND preserves SRS reps = 5
        let upd = install_catalog_deck(&state, "mock-r1", "lsd-deck", false)
            .await
            .unwrap();
        assert!(upd.ok);
        state
            .with_db(|conn| {
                let loc = DeckLocationRepository::get_primary_location(conn, "lsd-deck")?.unwrap();
                assert_eq!(loc.folder_id.as_deref(), Some(custom_id.as_str()));
                let reps: i64 = conn.query_row(
                    "SELECT reps FROM srs_cards WHERE deck_id = 'lsd-deck' AND item_id = 'q1' AND direction = 'fwd'",
                    [],
                    |r| r.get(0),
                )?;
                assert_eq!(reps, 5);
                Ok(())
            })
            .unwrap();

        // 5. Modify local file -> locallyModified == true -> needsConfirm then backup+overwrite
        let local_file = state.get_active_library_dir().join("lsd-deck.sdeck");
        let (mod_bytes, _, _) = make_test_sdeck(
            "lsd-deck",
            "Local edit",
            r#"[{"id":"q1","type":"card","front":"USER EDIT","back":"A1"}]"#,
        );
        fs::write(&local_file, &mod_bytes).unwrap();

        let (v3_bytes, v3_sha, v3_hash) = make_test_sdeck(
            "lsd-deck",
            "Lich su Dang v3",
            r#"[{"id":"q1","type":"card","front":"Q1 v3","back":"A1"}]"#,
        );
        put_catalog(&v3_sha, &v3_hash, &v3_bytes, "\"v3\"");

        let fetched3 = fetch_all_catalogs(&state, true).await.unwrap();
        assert!(fetched3.decks[0].locally_modified);

        let blocked = install_catalog_deck(&state, "mock-r1", "lsd-deck", false)
            .await
            .unwrap();
        assert!(!blocked.ok);
        assert!(blocked.needs_confirm);
        assert_eq!(blocked.reason.as_deref(), Some("locally_modified"));

        let forced = install_catalog_deck(&state, "mock-r1", "lsd-deck", true)
            .await
            .unwrap();
        assert!(forced.ok);
        assert!(forced.backup_path.is_some());

        let _ = fs::remove_dir_all(&root);
    }

    #[tokio::test]
    async fn check_updates_preserves_count_on_304_and_isolates_repo_errors() {
        let (state, root) = make_test_state("etag");
        let (v1_bytes, v1_sha, v1_hash) = make_test_sdeck(
            "d1",
            "Deck 1",
            r#"[{"id":"q1","type":"card","front":"Q1","back":"A1"}]"#,
        );
        let routes = Arc::new(Mutex::new(HashMap::new()));
        let (base, hits) = start_mock_server(Arc::clone(&routes)).await;

        routes.lock().unwrap().insert(
            "/catalog.json".into(),
            MockRoute {
                status: 200,
                headers: vec![
                    ("Content-Type".into(), "application/json".into()),
                    ("ETag".into(), "\"etag-1\"".into()),
                ],
                body: serde_json::to_vec(&json!({
                    "schemaVersion": 1,
                    "repo": { "id": "r1", "name": "Good Repo" },
                    "decks": [{
                        "id": "d1",
                        "path": "lpic",
                        "filename": "d1.sdeck",
                        "title": "Deck 1",
                        "contentHash": v1_hash,
                        "sha256": v1_sha,
                        "size": v1_bytes.len(),
                        "downloadUrl": format!("{base}/d1.sdeck")
                    }]
                }))
                .unwrap(),
            },
        );
        routes.lock().unwrap().insert(
            "/d1.sdeck".into(),
            MockRoute {
                status: 200,
                headers: vec![],
                body: v1_bytes.clone(),
            },
        );

        save_settings(
            &state.paths.settings_file,
            &json!({
                "disabledBuiltinRepos": ["official-question-bank-01"],
                "catalogRepos": [
                    { "id": "good", "name": "Good Repo", "catalogUrl": format!("{base}/catalog.json"), "enabled": true },
                    { "id": "bad", "name": "Bad Repo", "catalogUrl": format!("{base}/missing-404.json"), "enabled": true }
                ]
            }),
        )
        .unwrap();

        let res = fetch_all_catalogs(&state, true).await.unwrap();
        assert_eq!(res.decks.len(), 1);
        assert_eq!(res.repo_errors.len(), 1);
        assert_eq!(res.repo_errors[0].repo_id, "bad");

        // Install d1, then publish v2 with ETag "etag-2"
        install_catalog_deck(&state, "good", "d1", false)
            .await
            .unwrap();
        let (v2_bytes, v2_sha, v2_hash) = make_test_sdeck(
            "d1",
            "Deck 1 v2",
            r#"[{"id":"q1","type":"card","front":"Q1 v2","back":"A1"}]"#,
        );
        routes.lock().unwrap().insert(
            "/catalog.json".into(),
            MockRoute {
                status: 200,
                headers: vec![
                    ("Content-Type".into(), "application/json".into()),
                    ("ETag".into(), "\"etag-2\"".into()),
                ],
                body: serde_json::to_vec(&json!({
                    "schemaVersion": 1,
                    "repo": { "id": "r1", "name": "Good Repo" },
                    "decks": [{
                        "id": "d1",
                        "path": "lpic",
                        "filename": "d1.sdeck",
                        "title": "Deck 1 v2",
                        "contentHash": v2_hash,
                        "sha256": v2_sha,
                        "size": v2_bytes.len(),
                        "downloadUrl": format!("{base}/d1.sdeck")
                    }]
                }))
                .unwrap(),
            },
        );

        // Force expire cache so background check hits server and gets etag-2 + update_count=1
        let mut st = crate::services::catalog::store::load_installed_store(
            &state.paths.catalog_installed_file(),
        );
        st.repos_cache.clear();
        crate::services::catalog::store::save_installed_store(
            &state.paths.catalog_installed_file(),
            &st,
        )
        .unwrap();

        let chk1 = check_updates_background(&state).await.unwrap();
        assert_eq!(chk1.update_count, 1);

        // Now expire timestamp only (keep etag) -> server returns 304 -> update_count stays 1
        let mut st2 = crate::services::catalog::store::load_installed_store(
            &state.paths.catalog_installed_file(),
        );
        if let Some(entry) = st2.repos_cache.get_mut("good") {
            entry.last_checked_at = 0;
        }
        crate::services::catalog::store::save_installed_store(
            &state.paths.catalog_installed_file(),
            &st2,
        )
        .unwrap();

        let before_hits = *hits.lock().unwrap();
        let chk2 = check_updates_background(&state).await.unwrap();
        assert!(*hits.lock().unwrap() > before_hits);
        assert_eq!(chk2.update_count, 1);

        let _ = fs::remove_dir_all(&root);
    }

    #[tokio::test]
    async fn detects_existing_local_file_and_other_repo_source_conflicts() {
        let (state, root) = make_test_state("conflicts");
        let (bytes, sha, chash) = make_test_sdeck(
            "shared-deck",
            "Shared Deck",
            r#"[{"id":"q1","type":"card","front":"Q","back":"A"}]"#,
        );
        // Pre-place untracked local file with same name
        fs::write(
            state.get_active_library_dir().join("shared-deck.sdeck"),
            &bytes,
        )
        .unwrap();

        let routes = Arc::new(Mutex::new(HashMap::new()));
        let (base, _) = start_mock_server(Arc::clone(&routes)).await;
        let cat_body = |repo_name: &str| {
            serde_json::to_vec(&json!({
                "schemaVersion": 1,
                "repo": { "id": repo_name, "name": repo_name },
                "decks": [{
                    "id": "shared-deck",
                    "path": "lpic",
                    "filename": "shared-deck.sdeck",
                    "title": "Shared Deck",
                    "contentHash": chash,
                    "sha256": sha,
                    "size": bytes.len(),
                    "downloadUrl": format!("{base}/shared-deck.sdeck")
                }]
            }))
            .unwrap()
        };
        routes.lock().unwrap().insert(
            "/r1.json".into(),
            MockRoute {
                status: 200,
                headers: vec![],
                body: cat_body("Repo 1"),
            },
        );
        routes.lock().unwrap().insert(
            "/r2.json".into(),
            MockRoute {
                status: 200,
                headers: vec![],
                body: cat_body("Repo 2"),
            },
        );
        routes.lock().unwrap().insert(
            "/shared-deck.sdeck".into(),
            MockRoute {
                status: 200,
                headers: vec![],
                body: bytes.clone(),
            },
        );

        save_settings(
            &state.paths.settings_file,
            &json!({
                "disabledBuiltinRepos": ["official-question-bank-01"],
                "catalogRepos": [
                    { "id": "r1", "name": "Repo 1", "catalogUrl": format!("{base}/r1.json"), "enabled": true },
                    { "id": "r2", "name": "Repo 2", "catalogUrl": format!("{base}/r2.json"), "enabled": true }
                ]
            }),
        )
        .unwrap();

        // 1. Existing local file -> existing_local_file
        let res1 = install_catalog_deck(&state, "r1", "shared-deck", false)
            .await
            .unwrap();
        assert!(!res1.ok);
        assert!(res1.needs_confirm);
        assert_eq!(res1.reason.as_deref(), Some("existing_local_file"));

        // Confirm overwrite -> ok + backup created
        let res2 = install_catalog_deck(&state, "r1", "shared-deck", true)
            .await
            .unwrap();
        assert!(res2.ok);
        assert!(res2.backup_path.is_some());

        // 2. Fetch -> r1 is UpToDate, r2 is InstalledFromOtherRepo
        let fetched = fetch_all_catalogs(&state, true).await.unwrap();
        let d_r1 = fetched.decks.iter().find(|d| d.repo_id == "r1").unwrap();
        let d_r2 = fetched.decks.iter().find(|d| d.repo_id == "r2").unwrap();
        assert_eq!(d_r1.status, CatalogDeckStatus::UpToDate);
        assert_eq!(d_r2.status, CatalogDeckStatus::InstalledFromOtherRepo);

        // Installing from r2 without force -> other_repo_source
        let res3 = install_catalog_deck(&state, "r2", "shared-deck", false)
            .await
            .unwrap();
        assert!(!res3.ok);
        assert!(res3.needs_confirm);
        assert_eq!(res3.reason.as_deref(), Some("other_repo_source"));

        let _ = fs::remove_dir_all(&root);
    }

    #[tokio::test]
    async fn rejects_u64_overflow_and_zero_schema_version() {
        let routes = Arc::new(Mutex::new(HashMap::new()));
        routes.lock().unwrap().insert(
            "/overflow.json".to_string(),
            MockRoute {
                status: 200,
                headers: vec![("Content-Type".into(), "application/json".into())],
                body: serde_json::to_vec(&json!({
                    "schemaVersion": 4294967297u64,
                    "repo": { "id": "r", "name": "R" },
                    "decks": []
                }))
                .unwrap(),
            },
        );
        routes.lock().unwrap().insert(
            "/zero.json".to_string(),
            MockRoute {
                status: 200,
                headers: vec![("Content-Type".into(), "application/json".into())],
                body: serde_json::to_vec(&json!({
                    "schemaVersion": 0,
                    "repo": { "id": "r", "name": "R" },
                    "decks": []
                }))
                .unwrap(),
            },
        );
        let (base, _) = start_mock_server(routes).await;
        assert!(validate_and_fetch_repo(&format!("{base}/overflow.json"), true)
            .await
            .is_err());
        assert!(validate_and_fetch_repo(&format!("{base}/zero.json"), true)
            .await
            .is_err());
    }

    #[tokio::test]
    async fn reuses_case_insensitive_virtual_folder_and_handles_same_filename_diff_id() {
        let (state, root) = make_test_state("case-folder");
        // Pre-create uppercase PTIT / LSD
        let (ptit_id, lsd_id) = state
            .with_db(|conn| {
                let ptit = FolderRepository::create_folder(conn, "PTIT", None)?;
                let lsd = FolderRepository::create_folder(conn, "LSD", Some(&ptit.id))?;
                Ok((ptit.id, lsd.id))
            })
            .unwrap();

        // Pre-place an untracked file with SAME filename but DIFFERENT meta.id already in SQLite
        let (old_bytes, _, _) = make_test_sdeck(
            "old-different-id",
            "Old Deck",
            r#"[{"id":"o1","type":"card","front":"Old","back":"Old"}]"#,
        );
        let old_path = state.get_active_library_dir().join("same-name.sdeck");
        fs::write(&old_path, &old_bytes).unwrap();
        state
            .with_db(|conn| {
                conn.execute(
                    "INSERT INTO decks (id, file_path, title, kind, lang, version, created_at, updated_at) VALUES ('old-different-id', ?1, 'Old', 'quiz', 'vi', 1, 1, 1)",
                    params![old_path.to_string_lossy().to_string()],
                )?;
                Ok(())
            })
            .unwrap();

        let (new_bytes, new_sha, new_hash) = make_test_sdeck(
            "new-catalog-id",
            "New Catalog Deck",
            r#"[{"id":"n1","type":"card","front":"New","back":"New"}]"#,
        );
        let routes = Arc::new(Mutex::new(HashMap::new()));
        let (base, _) = start_mock_server(Arc::clone(&routes)).await;
        routes.lock().unwrap().insert(
            "/catalog.json".into(),
            MockRoute {
                status: 200,
                headers: vec![],
                body: serde_json::to_vec(&json!({
                    "schemaVersion": 1,
                    "repo": { "id": "r1", "name": "R1" },
                    "decks": [{
                        "id": "new-catalog-id",
                        "path": "ptit/lsd",
                        "filename": "same-name.sdeck",
                        "title": "New Catalog Deck",
                        "contentHash": new_hash,
                        "sha256": new_sha,
                        "size": new_bytes.len(),
                        "downloadUrl": format!("{base}/same-name.sdeck")
                    }]
                }))
                .unwrap(),
            },
        );
        routes.lock().unwrap().insert(
            "/same-name.sdeck".into(),
            MockRoute {
                status: 200,
                headers: vec![],
                body: new_bytes,
            },
        );

        save_settings(
            &state.paths.settings_file,
            &json!({
                "disabledBuiltinRepos": ["official-question-bank-01"],
                "catalogRepos": [{
                    "id": "r1",
                    "name": "R1",
                    "catalogUrl": format!("{base}/catalog.json"),
                    "enabled": true
                }]
            }),
        )
        .unwrap();

        let res = install_catalog_deck(&state, "r1", "new-catalog-id", true)
            .await
            .unwrap();
        assert!(res.ok);

        state
            .with_db(|conn| {
                let tree = FolderRepository::get_folder_tree(conn)?;
                assert_eq!(tree.len(), 1);
                assert_eq!(tree[0].id, ptit_id);
                let loc = DeckLocationRepository::get_primary_location(conn, "new-catalog-id")?
                    .expect("deck must be placed in existing PTIT/LSD folder");
                assert_eq!(loc.folder_id.as_deref(), Some(lsd_id.as_str()));
                Ok(())
            })
            .unwrap();

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn rejects_zip_with_too_many_entries_in_content_hash() {
        let mut cursor = Cursor::new(Vec::new());
        {
            let mut w = ZipWriter::new(&mut cursor);
            let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
            w.start_file("deck.json", opts).unwrap();
            w.write_all(b"{}").unwrap();
            for i in 0..5005 {
                w.start_file(format!("img/f{i}.png"), opts).unwrap();
                w.write_all(b"x").unwrap();
            }
            w.finish().unwrap();
        }
        let err = compute_content_hash_from_sdeck_bytes(&cursor.into_inner()).unwrap_err();
        assert!(err.to_string().contains("giới hạn") || err.to_string().contains("entries"));
    }
}
