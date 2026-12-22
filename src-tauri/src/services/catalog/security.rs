// src-tauri/src/services/catalog/security.rs — Chuẩn hóa URL repo & kiểm tra bảo mật tải về
use crate::error::{AppError, AppResult};
use crate::services::folder_service::validate_folder_name;
use url::Url;

fn is_localhost_host(host: &str) -> bool {
    host == "127.0.0.1" || host.eq_ignore_ascii_case("localhost")
}

pub fn is_allowed_host_and_scheme(url: &Url, expected_host: &str, allow_localhost: bool) -> bool {
    let Some(host) = url.host_str() else {
        return false;
    };
    if !host.eq_ignore_ascii_case(expected_host) {
        return false;
    }
    match url.scheme() {
        "https" => true,
        "http" if allow_localhost && is_localhost_host(host) => true,
        _ => false,
    }
}

fn github_pages_catalog_url(owner: &str, repo: &str) -> AppResult<String> {
    let clean_owner = owner.trim();
    let clean_repo = repo.trim().trim_end_matches(".git");
    if clean_owner.is_empty()
        || clean_repo.is_empty()
        || !clean_owner
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
        || !clean_repo
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
    {
        return Err(AppError::Custom("Tên repo GitHub không hợp lệ.".into()));
    }
    let owner_lower = clean_owner.to_ascii_lowercase();
    let user_pages = format!("{owner_lower}.github.io");
    if clean_repo.eq_ignore_ascii_case(&user_pages) {
        Ok(format!("https://{user_pages}/catalog.json"))
    } else {
        Ok(format!("https://{user_pages}/{clean_repo}/catalog.json"))
    }
}

pub fn normalize_repo_url(input: &str, allow_localhost: bool) -> AppResult<String> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Err(AppError::Custom(
            "Vui lòng nhập URL hoặc owner/repo.".into(),
        ));
    }

    // Dạng SSH git@github.com:owner/repo.git
    if let Some(rest) = trimmed.strip_prefix("git@github.com:") {
        let parts: Vec<&str> = rest.trim_matches('/').split('/').collect();
        if parts.len() == 2 {
            return github_pages_catalog_url(parts[0], parts[1]);
        }
        return Err(AppError::Custom("URL GitHub SSH không hợp lệ.".into()));
    }

    // Dạng URL đầy đủ
    if trimmed.contains("://") {
        let parsed = Url::parse(trimmed)
            .map_err(|e| AppError::Custom(format!("URL kho câu hỏi không hợp lệ: {e}")))?;
        let host = parsed
            .host_str()
            .ok_or_else(|| AppError::Custom("URL không có tên miền hợp lệ.".into()))?;

        if parsed.scheme() != "https"
            && !(allow_localhost && parsed.scheme() == "http" && is_localhost_host(host))
        {
            return Err(AppError::Custom(
                "Chỉ chấp nhận nguồn kho câu hỏi dùng giao thức HTTPS.".into(),
            ));
        }

        // Nếu là link https://github.com/owner/repo
        if host.eq_ignore_ascii_case("github.com") {
            let segs: Vec<&str> = parsed
                .path()
                .trim_matches('/')
                .split('/')
                .filter(|s| !s.is_empty())
                .collect();
            if segs.len() >= 2 {
                return github_pages_catalog_url(segs[0], segs[1]);
            }
            return Err(AppError::Custom(
                "Link GitHub cần có dạng github.com/owner/repo.".into(),
            ));
        }

        return Ok(parsed.to_string());
    }

    // Dạng rút gọn owner/repo
    let parts: Vec<&str> = trimmed.trim_matches('/').split('/').collect();
    if parts.len() == 2 {
        return github_pages_catalog_url(parts[0], parts[1]);
    }

    Err(AppError::Custom(
        "Định dạng nguồn không hợp lệ. Hãy nhập owner/repo hoặc URL HTTPS tới catalog.json.".into(),
    ))
}

pub fn validate_download_url(
    catalog_url: &str,
    download_url: &str,
    allow_localhost: bool,
) -> AppResult<Url> {
    let cat = Url::parse(catalog_url)
        .map_err(|e| AppError::Custom(format!("catalogUrl không hợp lệ: {e}")))?;
    let expected_host = cat
        .host_str()
        .ok_or_else(|| AppError::Custom("catalogUrl thiếu host.".into()))?;
    let dl = Url::parse(download_url)
        .map_err(|e| AppError::Custom(format!("downloadUrl không hợp lệ: {e}")))?;

    if !is_allowed_host_and_scheme(&dl, expected_host, allow_localhost) {
        return Err(AppError::Custom(
            "downloadUrl bị từ chối: phải dùng HTTPS và cùng tên miền với catalogUrl.".into(),
        ));
    }
    Ok(dl)
}

pub fn sanitize_filename(name: &str) -> AppResult<String> {
    let trimmed = name.trim();
    if trimmed.is_empty()
        || trimmed.contains("..")
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || !trimmed.to_ascii_lowercase().ends_with(".sdeck")
    {
        return Err(AppError::Custom(format!(
            "Tên file .sdeck không an toàn: {trimmed}"
        )));
    }
    if !trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-')
    {
        return Err(AppError::Custom(format!(
            "Tên file chứa ký tự không được phép: {trimmed}"
        )));
    }
    Ok(trimmed.to_string())
}

pub fn sanitize_virtual_path(path: &str) -> AppResult<Vec<String>> {
    let trimmed = path.trim().trim_matches('/');
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }
    if trimmed.contains('\\') {
        return Err(AppError::Custom(
            "Đường dẫn nhóm không được chứa '\\'.".into(),
        ));
    }
    let mut segments = Vec::new();
    for seg in trimmed.split('/') {
        let s = seg.trim();
        if s.is_empty() || s == "." || s == ".." || s.contains("..") || !validate_folder_name(s) {
            return Err(AppError::Custom(format!(
                "Phân đoạn thư mục không hợp lệ: {seg}"
            )));
        }
        segments.push(s.to_string());
    }
    if segments.len() > 5 {
        return Err(AppError::Custom(
            "Đường dẫn nhóm vượt quá giới hạn 5 cấp thư mục.".into(),
        ));
    }
    Ok(segments)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_github_shorthand_and_project_pages() {
        assert_eq!(
            normalize_repo_url("quocviet15t12/question_bank_01", false).unwrap(),
            "https://quocviet15t12.github.io/question_bank_01/catalog.json"
        );
        assert_eq!(
            normalize_repo_url(
                "https://github.com/quocviet15t12/question_bank_01.git",
                false
            )
            .unwrap(),
            "https://quocviet15t12.github.io/question_bank_01/catalog.json"
        );
        assert_eq!(
            normalize_repo_url("quocviet15t12/quocviet15t12.github.io", false).unwrap(),
            "https://quocviet15t12.github.io/catalog.json"
        );
        assert_eq!(
            normalize_repo_url("https://example.com/custom/catalog.json", false).unwrap(),
            "https://example.com/custom/catalog.json"
        );
        assert!(normalize_repo_url("http://evil.com/catalog.json", false).is_err());
    }

    #[test]
    fn validates_download_url_https_and_same_host() {
        let cat = "https://quocviet15t12.github.io/question_bank_01/catalog.json";
        assert!(validate_download_url(
            cat,
            "https://quocviet15t12.github.io/question_bank_01/decks/lpic/a.sdeck",
            false
        )
        .is_ok());
        assert!(validate_download_url(cat, "https://evil.com/a.sdeck", false).is_err());
        assert!(
            validate_download_url(cat, "http://quocviet15t12.github.io/a.sdeck", false).is_err()
        );
    }

    #[test]
    fn sanitizes_filename_and_virtual_path() {
        assert_eq!(
            sanitize_filename("lich-su-dang-csvn.sdeck").unwrap(),
            "lich-su-dang-csvn.sdeck"
        );
        assert!(sanitize_filename("../evil.sdeck").is_err());
        assert!(sanitize_filename("sub/a.sdeck").is_err());
        assert!(sanitize_filename("foo.zip").is_err());

        assert_eq!(
            sanitize_virtual_path("ptit/lsd").unwrap(),
            vec!["ptit", "lsd"]
        );
        assert_eq!(sanitize_virtual_path("").unwrap(), Vec::<String>::new());
        assert!(sanitize_virtual_path("../etc").is_err());
        assert!(sanitize_virtual_path("a/b/c/d/e/f").is_err());
    }
}
