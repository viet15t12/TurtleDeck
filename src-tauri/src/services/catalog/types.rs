// src-tauri/src/services/catalog/types.rs — Kiểu dữ liệu cho Kho câu hỏi (Catalog)
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

pub const SUPPORTED_CATALOG_SCHEMA_VERSION: u32 = 1;
pub const MAX_CATALOG_JSON_BYTES: usize = 5 * 1024 * 1024; // 5 MB
pub const AUTO_CHECK_CACHE_TTL_MS: u64 = 4 * 60 * 60 * 1000; // 4 giờ
pub const DEFAULT_BACKUP_MAX_PER_DECK: usize = 5;

pub const OFFICIAL_REPO_ID: &str = "official-question-bank-01";
pub const OFFICIAL_REPO_NAME: &str = "Question Bank 01 (Mặc định)";
pub const OFFICIAL_REPO_CATALOG_URL: &str =
    "https://quocviet15t12.github.io/question_bank_01/catalog.json";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogRepoConfig {
    pub id: String,
    pub name: String,
    pub catalog_url: String,
    #[serde(default)]
    pub builtin: bool,
    #[serde(default = "default_true")]
    pub enabled: bool,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteRepoMeta {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub homepage: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteCatalogDeck {
    pub id: String,
    #[serde(default)]
    pub path: String,
    pub filename: String,
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub author: String,
    #[serde(default = "default_kind")]
    pub kind: String,
    #[serde(default)]
    pub lang: Vec<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub card_count: usize,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub updated_at: String,
    #[serde(default)]
    pub size: u64,
    pub content_hash: String,
    pub sha256: String,
    pub download_url: String,
}

fn default_kind() -> String {
    "quiz".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteCatalog {
    pub schema_version: u32,
    pub repo: RemoteRepoMeta,
    #[serde(default)]
    pub generated_at: String,
    pub decks: Vec<RemoteCatalogDeck>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct RepoCacheEntry {
    pub etag: Option<String>,
    pub last_checked_at: u64,
    #[serde(default)]
    pub last_update_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledCatalogDeck {
    pub repo_id: String,
    pub catalog_url: String,
    pub deck_id: String,
    pub path: String,
    pub local_rel_path: String,
    pub installed_sha256: String,
    pub installed_content_hash: String,
    pub installed_at: u64,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogInstalledStore {
    pub version: u32,
    #[serde(default)]
    pub repos_cache: HashMap<String, RepoCacheEntry>,
    #[serde(default)]
    pub decks: HashMap<String, InstalledCatalogDeck>,
}

impl Default for CatalogInstalledStore {
    fn default() -> Self {
        Self {
            version: 1,
            repos_cache: HashMap::new(),
            decks: HashMap::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CatalogDeckStatus {
    NotInstalled,
    UpToDate,
    UpdateAvailable,
    InstalledFromOtherRepo,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogDeckView {
    pub repo_id: String,
    pub repo_name: String,
    pub id: String,
    pub path: String,
    pub filename: String,
    pub title: String,
    pub description: String,
    pub author: String,
    pub kind: String,
    pub lang: Vec<String>,
    pub tags: Vec<String>,
    pub card_count: usize,
    pub created_at: String,
    pub updated_at: String,
    pub size: u64,
    pub content_hash: String,
    pub sha256: String,
    pub download_url: String,
    pub status: CatalogDeckStatus,
    pub locally_modified: bool,
    pub installed_from_repo_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogRepoError {
    pub repo_id: String,
    pub repo_name: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogFetchAllResult {
    pub ok: bool,
    pub repos: Vec<CatalogRepoConfig>,
    pub decks: Vec<CatalogDeckView>,
    pub repo_errors: Vec<CatalogRepoError>,
    pub update_count: usize,
    pub offline: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogUpdateCheckResult {
    pub ok: bool,
    pub update_count: usize,
    pub skipped: bool,
    pub offline: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogInstallResult {
    pub ok: bool,
    pub needs_confirm: bool,
    pub reason: Option<String>,
    pub deck_id: String,
    pub repo_id: String,
    pub local_path: Option<String>,
    pub backup_path: Option<String>,
    pub error: Option<String>,
}
