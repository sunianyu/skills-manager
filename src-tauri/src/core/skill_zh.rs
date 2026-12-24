//! Chinese skill description cache (fork addition).
//!
//! `<library>/skill-descriptions.zh.json` maps skill names to a Chinese
//! description that the desktop UI and the CLI's `description_zh` field show.
//! The file is produced outside the app; a missing, unreadable or malformed
//! file simply means "no Chinese descriptions" and never surfaces an error.
//!
//! Expected shape:
//!
//! ```json
//! {
//!   "version": 1,
//!   "source": "google-gtx",
//!   "updated": "2026-12-24 16:00:00",
//!   "descriptions": {
//!     "docx": { "zh": "Word 文档处理", "en_sha1": "…" }
//!   }
//! }
//! ```

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde_json::Value;

/// File name inside the library folder.
pub const ZH_FILE: &str = "skill-descriptions.zh.json";

/// Path of the cache inside `base_dir` (the library folder).
pub fn zh_path(base_dir: &Path) -> PathBuf {
    base_dir.join(ZH_FILE)
}

/// Parse the cache text into `skill name -> zh description`.
///
/// Entries without a non-blank `zh` string are skipped; a plain string entry
/// (`"name": "中文"`) is accepted as well. Anything that is not the expected
/// JSON shape yields an empty map.
pub fn parse_skill_zh(text: &str) -> HashMap<String, String> {
    let Ok(root) = serde_json::from_str::<Value>(text) else {
        return HashMap::new();
    };
    let Some(descriptions) = root.get("descriptions").and_then(Value::as_object) else {
        return HashMap::new();
    };
    descriptions
        .iter()
        .filter_map(|(name, entry)| {
            let zh = entry
                .get("zh")
                .and_then(Value::as_str)
                .or_else(|| entry.as_str())?;
            let zh = zh.trim();
            if zh.is_empty() {
                None
            } else {
                Some((name.clone(), zh.to_string()))
            }
        })
        .collect()
}

/// Load the cache from an explicit file path. Never fails.
pub fn load_skill_zh_from(path: &Path) -> HashMap<String, String> {
    match fs::read_to_string(path) {
        Ok(text) => parse_skill_zh(&text),
        Err(_) => HashMap::new(),
    }
}

/// Load `<base_dir>/skill-descriptions.zh.json`. Never fails.
pub fn load_skill_zh(base_dir: &Path) -> HashMap<String, String> {
    load_skill_zh_from(&zh_path(base_dir))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn parses_entries_and_skips_blank_zh() {
        let map = parse_skill_zh(
            r#"{
              "version": 1,
              "source": "google-gtx",
              "updated": "2026-12-24 16:00:00",
              "descriptions": {
                "ckw-design": {"zh": " 前端设计入口 ", "en_sha1": "abc"},
                "docx": {"zh": "Word 文档处理"},
                "blank": {"zh": "   "},
                "empty": {},
                "number": {"zh": 42},
                "plain": "纯字符串条目"
              }
            }"#,
        );
        assert_eq!(map.get("ckw-design").map(String::as_str), Some("前端设计入口"));
        assert_eq!(map.get("docx").map(String::as_str), Some("Word 文档处理"));
        assert_eq!(map.get("plain").map(String::as_str), Some("纯字符串条目"));
        assert!(!map.contains_key("blank"));
        assert!(!map.contains_key("empty"));
        assert!(!map.contains_key("number"));
        assert_eq!(map.len(), 3);
    }

    #[test]
    fn missing_file_is_an_empty_map() {
        let dir = tempdir().unwrap();
        assert!(load_skill_zh(dir.path()).is_empty());
        assert!(load_skill_zh_from(&dir.path().join("nope.json")).is_empty());
    }

    #[test]
    fn broken_or_unexpected_json_is_an_empty_map() {
        assert!(parse_skill_zh("{ not json").is_empty());
        assert!(parse_skill_zh("[]").is_empty());
        assert!(parse_skill_zh(r#"{"version": 1}"#).is_empty());
        assert!(parse_skill_zh(r#"{"descriptions": []}"#).is_empty());
        assert!(parse_skill_zh("").is_empty());
    }

    #[test]
    fn loads_the_cache_from_the_library_folder() {
        let dir = tempdir().unwrap();
        fs::write(
            zh_path(dir.path()),
            r#"{"descriptions": {"docx": {"zh": "文档处理"}}}"#,
        )
        .unwrap();
        let map = load_skill_zh(dir.path());
        assert_eq!(map.get("docx").map(String::as_str), Some("文档处理"));
    }
}
