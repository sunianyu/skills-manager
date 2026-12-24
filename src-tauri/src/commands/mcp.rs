//! Tauri commands for the fork's MCP management subsystem (`core::mcp`).
//!
//! The CLI exposes the same operations under `skills-manager-cli mcp …`; these
//! commands feed the MCP page in the desktop UI. Reads are cheap (small JSON /
//! TOML config files); writes go through `spawn_blocking` so the webview stays
//! responsive while a config is backed up and rewritten.

use std::path::{Path, PathBuf};

use serde_json::Value;

use crate::core::{
    central_repo,
    error::AppError,
    mcp::{self, AgentOpReport, McpCatalog},
};

/// Map an `anyhow` error from `core::mcp` into the structured `AppError` the
/// frontend understands. `{:#}` keeps the whole context chain in the message.
fn mcp_error(err: anyhow::Error) -> AppError {
    AppError::internal(format!("{err:#}"))
}

fn catalog_path() -> PathBuf {
    mcp::catalog_path(&central_repo::base_dir(), None)
}

/// Load the catalog, falling back to an empty one when the file does not exist
/// yet so the page can still show the catalog path and per-agent status.
/// A file that exists but cannot be parsed is an error, not an empty catalog.
fn catalog_or_empty(path: &Path) -> Result<McpCatalog, AppError> {
    if path.exists() {
        mcp::load_catalog(path).map_err(mcp_error)
    } else {
        Ok(McpCatalog::default())
    }
}

/// Attach where the catalog lives (and whether it exists) to the payload
/// `mcp::list_payload` returns. The CLI output stays untouched; the GUI needs
/// the path to tell the user what file to create or edit.
fn with_catalog_info(mut payload: Value, path: &Path) -> Value {
    if let Some(obj) = payload.as_object_mut() {
        obj.insert(
            "catalog_path".into(),
            Value::String(path.to_string_lossy().into_owned()),
        );
        obj.insert("catalog_exists".into(), Value::Bool(path.exists()));
    }
    payload
}

/// `mcp list`: the whole catalog plus per-agent status. When the catalog file
/// is missing this returns `count: 0` with `catalog_exists: false`.
#[tauri::command]
pub fn mcp_list() -> Result<Value, AppError> {
    let path = catalog_path();
    let catalog = catalog_or_empty(&path)?;
    Ok(with_catalog_info(mcp::list_payload(&catalog), &path))
}

/// `mcp status`: config path, present servers and enabled servers per agent
/// (all agents when `agent` is omitted).
#[tauri::command]
pub fn mcp_status(agent: Option<String>) -> Result<Value, AppError> {
    let catalog = catalog_or_empty(&catalog_path())?;
    mcp::status_payload(&catalog, agent.as_deref()).map_err(mcp_error)
}

/// `mcp show`: one catalog entry. `env` values and URL tokens are masked
/// unless `reveal` is true.
#[tauri::command]
pub fn mcp_show(name: String, reveal: Option<bool>) -> Result<Value, AppError> {
    let catalog = catalog_or_empty(&catalog_path())?;
    if !catalog.servers.contains_key(&name) {
        return Err(AppError::not_found(format!(
            "MCP server `{name}` is not in the catalog"
        )));
    }
    mcp::show_payload(&catalog, &name, reveal.unwrap_or(false)).map_err(mcp_error)
}

async fn run_agent_op(
    agent: String,
    names: Vec<String>,
    dry_run: Option<bool>,
    remove: bool,
) -> Result<AgentOpReport, AppError> {
    let dry_run = dry_run.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || {
        let base_dir = central_repo::base_dir();
        let path = mcp::catalog_path(&base_dir, None);
        if remove {
            // Removing must still work after the catalog shrank or vanished:
            // Codex native entries only need the server name.
            let catalog = catalog_or_empty(&path)?;
            mcp::remove(&base_dir, &catalog, &agent, &names, dry_run).map_err(mcp_error)
        } else {
            let catalog = mcp::load_catalog(&path).map_err(mcp_error)?;
            mcp::apply(&base_dir, &catalog, &agent, &names, dry_run).map_err(mcp_error)
        }
    })
    .await?
}

/// `mcp apply`: write catalog servers into one agent's MCP config (idempotent,
/// backs the config up first). `dry_run` reports what would change.
#[tauri::command]
pub async fn mcp_apply(
    agent: String,
    names: Vec<String>,
    dry_run: Option<bool>,
) -> Result<AgentOpReport, AppError> {
    run_agent_op(agent, names, dry_run, false).await
}

/// `mcp remove`: take servers out of one agent's config. Codex native entries
/// are toggled `enabled = false` instead of being deleted.
#[tauri::command]
pub async fn mcp_remove(
    agent: String,
    names: Vec<String>,
    dry_run: Option<bool>,
) -> Result<AgentOpReport, AppError> {
    run_agent_op(agent, names, dry_run, true).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::error::ErrorKind;
    use std::fs;
    use tempfile::tempdir;

    #[test]
    fn missing_catalog_loads_as_empty() {
        let dir = tempdir().unwrap();
        let path = dir.path().join(mcp::CATALOG_FILE);
        let catalog = catalog_or_empty(&path).unwrap();
        assert!(catalog.servers.is_empty());
    }

    #[test]
    fn existing_catalog_is_parsed() {
        let dir = tempdir().unwrap();
        let path = dir.path().join(mcp::CATALOG_FILE);
        fs::write(
            &path,
            r#"{"version":1,"servers":{"figma":{"name":"figma","transport":"http","url":"https://mcp.figma.com/mcp"}}}"#,
        )
        .unwrap();
        let catalog = catalog_or_empty(&path).unwrap();
        assert!(catalog.servers.contains_key("figma"));
    }

    #[test]
    fn broken_catalog_is_an_error_not_an_empty_catalog() {
        let dir = tempdir().unwrap();
        let path = dir.path().join(mcp::CATALOG_FILE);
        fs::write(&path, "{ not json").unwrap();
        let err = catalog_or_empty(&path).unwrap_err();
        assert_eq!(err.kind, ErrorKind::Internal);
        assert!(
            err.message.contains("parse"),
            "message should name the failure: {}",
            err.message
        );
    }

    #[test]
    fn catalog_info_records_path_and_existence() {
        let dir = tempdir().unwrap();
        let path = dir.path().join(mcp::CATALOG_FILE);
        let payload = with_catalog_info(
            serde_json::json!({"count": 0, "servers": [], "agents": []}),
            &path,
        );
        assert_eq!(payload["catalog_exists"], serde_json::json!(false));
        assert_eq!(
            payload["catalog_path"],
            serde_json::json!(path.to_string_lossy().into_owned())
        );
        // Existing keys are kept as they were.
        assert_eq!(payload["count"], serde_json::json!(0));

        fs::write(&path, "{}").unwrap();
        let payload = with_catalog_info(serde_json::json!({}), &path);
        assert_eq!(payload["catalog_exists"], serde_json::json!(true));
    }
}
