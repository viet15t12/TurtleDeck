// src-tauri/src/services/catalog/store.rs — Lưu trạng thái catalog_installed.json, dọn .tmp và backup
use crate::error::{AppError, AppResult};
use crate::services::catalog::types::{
    CatalogInstalledStore, CatalogRepoConfig, OFFICIAL_REPO_CATALOG_URL, OFFICIAL_REPO_ID,
    OFFICIAL_REPO_NAME,
};
use crate::services::settings_service::load_settings;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn builtin_repos() -> Vec<CatalogRepoConfig> {
    vec![CatalogRepoConfig {
        id: OFFICIAL_REPO_ID.to_string(),
        name: OFFICIAL_REPO_NAME.to_string(),
        catalog_url: OFFICIAL_REPO_CATALOG_URL.to_string(),
        builtin: true,
        enabled: true,
    }]
}

pub fn list_configured_repos(settings_file: &Path) -> Vec<CatalogRepoConfig> {
    let settings = load_settings(settings_file);
    let disabled_builtin: Vec<String> = settings
        .get("disabledBuiltinRepos")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|v| v.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default();

    let mut repos: Vec<CatalogRepoConfig> = builtin_repos()
        .into_iter()
        .map(|mut r| {
            if disabled_builtin.iter().any(|id| id == &r.id) {
                r.enabled = false;
            }
            r
        })
        .collect();

    if let Some(custom_arr) = settings.get("catalogRepos").and_then(|v| v.as_array()) {
        for item in custom_arr {
            if let Ok(mut repo) = serde_json::from_value::<CatalogRepoConfig>(item.clone()) {
                repo.builtin = false;
                if !repos.iter().any(|r| r.id == repo.id) {
                    repos.push(repo);
                }
            }
        }
    }

    repos
}

pub fn load_installed_store(path: &Path) -> CatalogInstalledStore {
    if !path.exists() {
        return CatalogInstalledStore::default();
    }
    match fs::read_to_string(path) {
        Ok(text) => serde_json::from_str(&text).unwrap_or_default(),
        Err(_) => CatalogInstalledStore::default(),
    }
}

pub fn save_installed_store(path: &Path, store: &CatalogInstalledStore) -> AppResult<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let content = serde_json::to_string_pretty(store)?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, content)?;
    fs::rename(&tmp, path)?;
    Ok(())
}

pub fn cleanup_orphan_tmp_files(library_dir: &Path) -> usize {
    let Ok(entries) = fs::read_dir(library_dir) else {
        return 0;
    };
    let mut removed = 0;
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_file() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.ends_with(".sdeck.tmp") && fs::remove_file(&p).is_ok() {
                removed += 1;
            }
        }
    }
    removed
}

pub fn backup_existing_sdeck(
    src: &Path,
    backups_dir: &Path,
    deck_id: &str,
    max_per_deck: usize,
) -> AppResult<PathBuf> {
    if !src.exists() {
        return Err(AppError::Custom(
            "File nguồn để sao lưu không tồn tại.".into(),
        ));
    }
    fs::create_dir_all(backups_dir)?;

    let safe_id: String = deck_id
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let prefix = format!("catalog-{safe_id}-");
    let ts = now_ms();
    let dest = backups_dir.join(format!("{prefix}{ts}.sdeck"));
    fs::copy(src, &dest)?;

    // Xoay vòng backup giữ tối đa max_per_deck bản mới nhất
    if max_per_deck > 0 {
        let mut matches: Vec<(String, PathBuf)> = fs::read_dir(backups_dir)?
            .flatten()
            .filter_map(|e| {
                let name = e.file_name().to_string_lossy().to_string();
                if name.starts_with(&prefix) && name.ends_with(".sdeck") {
                    Some((name, e.path()))
                } else {
                    None
                }
            })
            .collect();
        matches.sort_by(|a, b| a.0.cmp(&b.0));
        if matches.len() > max_per_deck {
            let to_remove = matches.len() - max_per_deck;
            for (_, old_path) in matches.into_iter().take(to_remove) {
                let _ = fs::remove_file(old_path);
            }
        }
    }

    Ok(dest)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn tmp_dir(prefix: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let d = std::env::temp_dir().join(format!("td-{prefix}-{nanos}"));
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn cleans_up_orphan_tmp_files_only() {
        let dir = tmp_dir("cleanup");
        let tmp1 = dir.join("deck-a.sdeck.tmp");
        let keep = dir.join("deck-a.sdeck");
        fs::write(&tmp1, b"partial").unwrap();
        fs::write(&keep, b"good").unwrap();

        let removed = cleanup_orphan_tmp_files(&dir);
        assert_eq!(removed, 1);
        assert!(!tmp1.exists());
        assert!(keep.exists());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rotates_backups_per_deck() {
        let dir = tmp_dir("backup");
        let src = dir.join("my-deck.sdeck");
        let backups = dir.join("backups");
        fs::write(&src, b"v1").unwrap();

        for i in 0..4 {
            fs::write(&src, format!("v{i}")).unwrap();
            let p = backup_existing_sdeck(&src, &backups, "my-deck", 2).unwrap();
            assert!(p.exists());
            std::thread::sleep(std::time::Duration::from_millis(5));
        }

        let count = fs::read_dir(&backups)
            .unwrap()
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().contains("my-deck"))
            .count();
        assert_eq!(count, 2);

        let _ = fs::remove_dir_all(&dir);
    }
}
