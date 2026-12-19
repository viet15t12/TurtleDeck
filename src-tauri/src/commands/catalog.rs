// src-tauri/src/commands/catalog.rs — IPC commands cho Kho câu hỏi (Catalog)
use crate::error::{AppError, AppResult};
use crate::services::catalog::security::normalize_repo_url;
use crate::services::catalog::service::{
    check_updates_background, fetch_all_catalogs, install_catalog_deck, validate_and_fetch_repo,
};
use crate::services::catalog::store::{builtin_repos, list_configured_repos};
use crate::services::catalog::types::{
    CatalogFetchAllResult, CatalogInstallResult, CatalogRepoConfig, CatalogUpdateCheckResult,
};
use crate::services::settings_service::{load_settings, save_settings};
use crate::state::AppState;
use serde_json::{json, Value};
use tauri::State;
use uuid::Uuid;

#[tauri::command]
pub fn catalog_list_repos(state: State<'_, AppState>) -> AppResult<Vec<CatalogRepoConfig>> {
    Ok(list_configured_repos(&state.paths.settings_file))
}

#[tauri::command]
pub async fn catalog_add_repo(
    state: State<'_, AppState>,
    url: String,
    name: Option<String>,
) -> AppResult<Value> {
    let catalog_url = normalize_repo_url(&url, false)?;
    let existing = list_configured_repos(&state.paths.settings_file);
    if existing
        .iter()
        .any(|r| r.catalog_url.eq_ignore_ascii_case(&catalog_url))
    {
        return Err(AppError::Custom("Nguồn kho câu hỏi này đã tồn tại.".into()));
    }

    // Kiểm tra kết nối và validate catalog.json trước khi lưu
    let remote = validate_and_fetch_repo(&catalog_url, false).await?;

    let display_name = name
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| {
            let rn = remote.repo.name.trim();
            if rn.is_empty() {
                None
            } else {
                Some(rn.to_string())
            }
        })
        .unwrap_or_else(|| remote.repo.id.clone());

    let new_repo = CatalogRepoConfig {
        id: format!("custom-{}", &Uuid::new_v4().to_string()[..8]),
        name: display_name,
        catalog_url,
        builtin: false,
        enabled: true,
    };

    let settings = load_settings(&state.paths.settings_file);
    let mut custom: Vec<CatalogRepoConfig> = settings
        .get("catalogRepos")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| serde_json::from_value(item.clone()).ok())
                .collect()
        })
        .unwrap_or_default();
    custom.push(new_repo.clone());

    save_settings(
        &state.paths.settings_file,
        &json!({ "catalogRepos": custom }),
    )?;

    Ok(json!({
        "ok": true,
        "repo": new_repo,
        "deckCount": remote.decks.len(),
    }))
}

#[tauri::command]
pub fn catalog_remove_repo(state: State<'_, AppState>, repo_id: String) -> AppResult<Value> {
    if builtin_repos().iter().any(|r| r.id == repo_id) {
        return Err(AppError::Custom(
            "Không thể xóa kho câu hỏi mặc định; bạn có thể tắt nó đi.".into(),
        ));
    }

    let settings = load_settings(&state.paths.settings_file);
    let mut custom: Vec<CatalogRepoConfig> = settings
        .get("catalogRepos")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| serde_json::from_value(item.clone()).ok())
                .collect()
        })
        .unwrap_or_default();

    let before = custom.len();
    custom.retain(|r| r.id != repo_id);
    if custom.len() == before {
        return Err(AppError::Custom("Không tìm thấy kho cần xóa.".into()));
    }

    save_settings(
        &state.paths.settings_file,
        &json!({ "catalogRepos": custom }),
    )?;

    Ok(json!({ "ok": true }))
}

#[tauri::command]
pub fn catalog_toggle_repo(
    state: State<'_, AppState>,
    repo_id: String,
    enabled: bool,
) -> AppResult<Value> {
    let settings = load_settings(&state.paths.settings_file);

    if builtin_repos().iter().any(|r| r.id == repo_id) {
        let mut disabled: Vec<String> = settings
            .get("disabledBuiltinRepos")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|v| v.as_str().map(|s| s.to_string()))
                    .collect()
            })
            .unwrap_or_default();

        if enabled {
            disabled.retain(|id| id != &repo_id);
        } else if !disabled.iter().any(|id| id == &repo_id) {
            disabled.push(repo_id);
        }

        save_settings(
            &state.paths.settings_file,
            &json!({ "disabledBuiltinRepos": disabled }),
        )?;
        return Ok(json!({ "ok": true }));
    }

    let mut custom: Vec<CatalogRepoConfig> = settings
        .get("catalogRepos")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| serde_json::from_value(item.clone()).ok())
                .collect()
        })
        .unwrap_or_default();

    let Some(target) = custom.iter_mut().find(|r| r.id == repo_id) else {
        return Err(AppError::Custom("Không tìm thấy kho câu hỏi.".into()));
    };
    target.enabled = enabled;

    save_settings(
        &state.paths.settings_file,
        &json!({ "catalogRepos": custom }),
    )?;
    Ok(json!({ "ok": true }))
}

#[tauri::command]
pub async fn catalog_fetch_all(
    state: State<'_, AppState>,
    force_refresh: Option<bool>,
) -> AppResult<CatalogFetchAllResult> {
    fetch_all_catalogs(&state, force_refresh.unwrap_or(false)).await
}

#[tauri::command]
pub async fn catalog_check_updates(
    state: State<'_, AppState>,
) -> AppResult<CatalogUpdateCheckResult> {
    check_updates_background(&state).await
}

#[tauri::command]
pub async fn catalog_install_deck(
    state: State<'_, AppState>,
    repo_id: String,
    deck_id: String,
    force_overwrite: Option<bool>,
) -> AppResult<CatalogInstallResult> {
    install_catalog_deck(&state, &repo_id, &deck_id, force_overwrite.unwrap_or(false)).await
}
