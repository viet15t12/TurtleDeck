// src-tauri/src/services/catalog/content_hash.rs — Thuật toán contentHash canonical dùng chung Node/Rust
use crate::error::{AppError, AppResult};
use sha2::{Digest, Sha256};
use std::fs;
use std::io::{Cursor, Read};
use std::path::Path;
use zip::ZipArchive;

fn normalize_entry_path(raw: &str) -> Option<String> {
    let mut s = raw.replace('\\', "/");
    while let Some(stripped) = s.strip_prefix("./") {
        s = stripped.to_string();
    }
    if s.is_empty() || s.ends_with('/') {
        return None;
    }
    if s == "deck.json" || s.starts_with("img/") {
        Some(s)
    } else {
        None
    }
}

pub fn compute_content_hash_from_entries<I, P, B>(entries: I) -> String
where
    I: IntoIterator<Item = (P, B)>,
    P: AsRef<str>,
    B: AsRef<[u8]>,
{
    let mut normalized: Vec<(String, Vec<u8>)> = entries
        .into_iter()
        .filter_map(|(p, b)| normalize_entry_path(p.as_ref()).map(|np| (np, b.as_ref().to_vec())))
        .collect();

    normalized.sort_by(|a, b| a.0.as_bytes().cmp(b.0.as_bytes()));

    let mut hasher = Sha256::new();
    for (path, data) in normalized {
        hasher.update(path.as_bytes());
        hasher.update([0u8]);
        hasher.update((data.len() as u64).to_be_bytes());
        hasher.update(&data);
    }
    format!("{:x}", hasher.finalize())
}

pub fn compute_content_hash_from_sdeck_bytes(bytes: &[u8]) -> AppResult<String> {
    let cursor = Cursor::new(bytes);
    let mut archive = ZipArchive::new(cursor)
        .map_err(|e| AppError::Custom(format!("Không đọc được gói .sdeck: {e}")))?;

    let mut entries: Vec<(String, Vec<u8>)> = Vec::new();
    for i in 0..archive.len() {
        let mut file = archive
            .by_index(i)
            .map_err(|e| AppError::Custom(format!("Lỗi đọc entry trong .sdeck: {e}")))?;
        if file.is_dir() {
            continue;
        }
        let Some(norm_name) = normalize_entry_path(file.name()) else {
            continue;
        };
        let mut buf = Vec::with_capacity(file.size().min(1024 * 1024) as usize);
        file.read_to_end(&mut buf)
            .map_err(|e| AppError::Custom(format!("Lỗi giải nén {norm_name}: {e}")))?;
        entries.push((norm_name, buf));
    }

    Ok(compute_content_hash_from_entries(entries))
}

pub fn compute_content_hash_from_sdeck_path(path: &Path) -> AppResult<String> {
    let bytes = fs::read(path)
        .map_err(|e| AppError::Custom(format!("Không đọc được file .sdeck: {e}")))?;
    compute_content_hash_from_sdeck_bytes(&bytes)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde::Deserialize;
    use std::fs;
    use std::io::{Cursor, Write};
    use std::path::PathBuf;
    use zip::write::SimpleFileOptions;
    use zip::{CompressionMethod, DateTime, ZipWriter};

    #[derive(Deserialize)]
    struct Vector {
        name: String,
        #[serde(rename = "contentHash")]
        content_hash: String,
    }

    fn fixtures_root() -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("scripts/fixtures/contenthash")
    }

    fn collect_all_files(root: &Path, cur: &Path, out: &mut Vec<(String, Vec<u8>)>) {
        for entry in fs::read_dir(cur).unwrap().flatten() {
            let p = entry.path();
            if p.is_dir() {
                collect_all_files(root, &p, out);
            } else if p.is_file() {
                let rel = p
                    .strip_prefix(root)
                    .unwrap()
                    .to_string_lossy()
                    .replace('\\', "/");
                out.push((rel, fs::read(&p).unwrap()));
            }
        }
    }

    fn make_zip(files: &[(String, Vec<u8>)], year: u16) -> Vec<u8> {
        let mut cursor = Cursor::new(Vec::new());
        {
            let mut writer = ZipWriter::new(&mut cursor);
            let dt = DateTime::from_date_and_time(year, 5, 10, 12, 30, 0).unwrap();
            let opts = SimpleFileOptions::default()
                .compression_method(CompressionMethod::Deflated)
                .last_modified_time(dt);
            for (name, data) in files {
                writer.start_file(name, opts).unwrap();
                writer.write_all(data).unwrap();
            }
            writer.finish().unwrap();
        }
        cursor.into_inner()
    }

    #[test]
    fn matches_shared_contenthash_vectors() {
        let root = fixtures_root();
        let text = fs::read_to_string(root.join("vectors.json")).unwrap();
        let vectors: Vec<Vector> = serde_json::from_str(&text).unwrap();
        assert!(!vectors.is_empty());

        for vec in vectors {
            let dir = root.join(&vec.name);
            let mut files = Vec::new();
            collect_all_files(&dir, &dir, &mut files);
            // Reverse order deliberately to ensure order independence
            files.reverse();
            let zip_bytes = make_zip(&files, 2025);
            let actual = compute_content_hash_from_sdeck_bytes(&zip_bytes).unwrap();
            assert_eq!(actual, vec.content_hash, "mismatch for fixture {}", vec.name);
        }
    }

    #[test]
    fn ignores_zip_mtime_and_entry_order() {
        let files_a = vec![
            ("img/b.png".to_string(), b"BBB".to_vec()),
            ("deck.json".to_string(), b"{\"meta\":{\"id\":\"x\"}}".to_vec()),
            ("./img/a.png".to_string(), b"AAA".to_vec()),
        ];
        let files_b = vec![
            ("deck.json".to_string(), b"{\"meta\":{\"id\":\"x\"}}".to_vec()),
            ("img/a.png".to_string(), b"AAA".to_vec()),
            ("img/b.png".to_string(), b"BBB".to_vec()),
        ];
        let zip_a = make_zip(&files_a, 2020);
        let zip_b = make_zip(&files_b, 2026);
        let h_a = compute_content_hash_from_sdeck_bytes(&zip_a).unwrap();
        let h_b = compute_content_hash_from_sdeck_bytes(&zip_b).unwrap();
        assert!(!h_a.is_empty());
        assert_eq!(h_a, h_b);
    }
}
