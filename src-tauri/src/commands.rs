use crate::workspace_grants::{is_grant_store_name, WorkspaceGrants};
use serde::Serialize;
use std::fs;
use std::io::{self, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

#[derive(Serialize)]
pub struct FsEntry {
    pub name: String,
    pub path: String,
    #[serde(rename = "isDir")]
    pub is_dir: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mtime: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size: Option<u64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceStats {
    pub folder_count: usize,
    pub note_count: usize,
    pub image_count: usize,
    pub average_lines_per_note: f64,
    pub oldest_note_date: Option<u64>,
    pub newest_note_date: Option<u64>,
}

fn path_to_string(path: &Path) -> String {
    normalize_separators_for_platform(path.to_string_lossy().into_owned(), cfg!(windows))
}

fn normalize_separators_for_platform(path: String, is_windows: bool) -> String {
    if is_windows {
        path.replace('\\', "/")
    } else {
        path
    }
}

fn is_symlink_escaping_workspace(entry_path: &Path, canonical_root: &Path) -> bool {
    match fs::symlink_metadata(entry_path) {
        Ok(metadata) if metadata.file_type().is_symlink() => match fs::canonicalize(entry_path) {
            Ok(target) => !target.starts_with(canonical_root),
            Err(_) => true,
        },
        _ => false,
    }
}

fn is_image_path(path: &Path) -> bool {
    matches!(
        path.extension()
            .and_then(|extension| extension.to_str())
            .map(str::to_ascii_lowercase)
            .as_deref(),
        Some("png" | "jpg" | "jpeg" | "gif" | "webp" | "svg" | "bmp" | "ico")
    )
}

fn note_timestamp(path: &Path) -> Option<u64> {
    let metadata = fs::metadata(path).ok()?;
    metadata
        .modified()
        .or_else(|_| metadata.created())
        .ok()?
        .duration_since(UNIX_EPOCH)
        .ok()
        .map(|duration| duration.as_secs())
}

fn entry_mtime_ms(path: &Path) -> Option<u64> {
    fs::metadata(path)
        .ok()?
        .modified()
        .ok()?
        .duration_since(UNIX_EPOCH)
        .ok()
        .map(|duration| duration.as_millis() as u64)
}

fn entry_mtime_ms_and_size(path: &Path) -> (Option<u64>, Option<u64>) {
    match fs::metadata(path) {
        Ok(metadata) => {
            let mtime = metadata
                .modified()
                .ok()
                .and_then(|modified| modified.duration_since(UNIX_EPOCH).ok())
                .map(|duration| duration.as_millis() as u64);
            (mtime, Some(metadata.len()))
        }
        Err(_) => (None, None),
    }
}

const MAX_WALK_DEPTH: usize = 40;

fn walk_workspace(path: &Path, visit: &mut dyn FnMut(&Path, String, bool)) -> Result<(), String> {
    fn walk(
        read_dir: fs::ReadDir,
        depth: usize,
        canonical_root: &Path,
        visit: &mut dyn FnMut(&Path, String, bool),
    ) {
        for entry in read_dir.flatten() {
            let entry_path = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with('.') || is_symlink_escaping_workspace(&entry_path, canonical_root) {
                continue;
            }

            let is_dir = entry_path.is_dir();
            visit(&entry_path, name, is_dir);

            let is_link = entry.file_type().is_ok_and(|kind| kind.is_symlink());
            if is_dir && !is_link && depth < MAX_WALK_DEPTH {
                if let Ok(children) = fs::read_dir(&entry_path) {
                    walk(children, depth + 1, canonical_root, visit);
                }
            }
        }
    }

    let canonical_root = fs::canonicalize(path).map_err(|error| error.to_string())?;
    let read_dir = fs::read_dir(&canonical_root).map_err(|error| error.to_string())?;
    walk(read_dir, 0, &canonical_root, visit);
    Ok(())
}

fn workspace_stats_core(path: &Path) -> Result<WorkspaceStats, String> {
    #[derive(Default)]
    struct Accumulator {
        folder_count: usize,
        note_count: usize,
        image_count: usize,
        total_note_lines: usize,
        oldest_note_date: Option<u64>,
        newest_note_date: Option<u64>,
    }

    let mut stats = Accumulator::default();
    walk_workspace(path, &mut |entry_path, _, is_dir| {
        if is_dir {
            stats.folder_count += 1;
        } else if entry_path
            .extension()
            .and_then(|extension| extension.to_str())
            .is_some_and(|extension| extension.eq_ignore_ascii_case("md"))
        {
            stats.note_count += 1;
            if let Ok(contents) = fs::read_to_string(entry_path) {
                stats.total_note_lines += contents.lines().count();
            }
            if let Some(timestamp) = note_timestamp(entry_path) {
                stats.oldest_note_date = Some(
                    stats
                        .oldest_note_date
                        .map_or(timestamp, |oldest| oldest.min(timestamp)),
                );
                stats.newest_note_date = Some(
                    stats
                        .newest_note_date
                        .map_or(timestamp, |newest| newest.max(timestamp)),
                );
            }
        } else if is_image_path(entry_path) {
            stats.image_count += 1;
        }
    })?;

    Ok(WorkspaceStats {
        folder_count: stats.folder_count,
        note_count: stats.note_count,
        image_count: stats.image_count,
        average_lines_per_note: if stats.note_count == 0 {
            0.0
        } else {
            stats.total_note_lines as f64 / stats.note_count as f64
        },
        oldest_note_date: stats.oldest_note_date,
        newest_note_date: stats.newest_note_date,
    })
}

struct UnscopedRoots {
    workspace: Option<PathBuf>,
    config_dir: Option<PathBuf>,
}

impl UnscopedRoots {
    fn current(app: &tauri::AppHandle, workspace_root: &ActiveWorkspaceRoot) -> Self {
        UnscopedRoots {
            workspace: active_workspace_root_snapshot(workspace_root),
            config_dir: app.path().app_config_dir().ok(),
        }
    }

    fn save_target(&self, target: &Path) -> Result<PathBuf, String> {
        self.check(target)?;
        let destination = canonicalize_existing_or_ancestor(target)
            .ok_or_else(|| "Cannot resolve the save destination".to_string())?;
        self.check(&destination)?;
        Ok(destination)
    }

    fn check(&self, target: &Path) -> Result<(), String> {
        check_unscoped_path_allowed(
            target,
            self.workspace.as_deref(),
            self.config_dir.as_deref(),
        )
    }

    fn check_entry(&self, target: &Path) -> Result<(), String> {
        self.check(target)?;
        let Ok(target) = fs::canonicalize(target) else {
            return Ok(());
        };
        let holds_a_root = [&self.workspace, &self.config_dir]
            .into_iter()
            .flatten()
            .filter_map(|root| fs::canonicalize(root).ok())
            .any(|root| root.starts_with(&target));
        if holds_a_root {
            return Err(
                "the workspace root itself cannot be renamed, trashed or deleted".to_string(),
            );
        }
        Ok(())
    }
}

async fn run_blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn workspace_stats(
    path: String,
    app: tauri::AppHandle,
    workspace_root: tauri::State<'_, ActiveWorkspaceRoot>,
) -> Result<WorkspaceStats, String> {
    let roots = UnscopedRoots::current(&app, &workspace_root);
    run_blocking(move || {
        roots.check(Path::new(&path))?;
        workspace_stats_core(Path::new(&path))
    })
    .await
}

fn find_markdown_files_core(path: &Path) -> Result<Vec<FsEntry>, String> {
    let mut files = Vec::new();
    walk_workspace(path, &mut |entry_path, name, is_dir| {
        let is_markdown = entry_path
            .extension()
            .and_then(|extension| extension.to_str())
            .is_some_and(|extension| extension.eq_ignore_ascii_case("md"));
        if !is_dir && is_markdown {
            let (mtime, size) = entry_mtime_ms_and_size(entry_path);
            files.push(FsEntry {
                name,
                path: path_to_string(entry_path),
                is_dir: false,
                mtime,
                size,
            });
        }
    })?;
    Ok(files)
}

#[tauri::command]
pub async fn find_markdown_files(
    path: String,
    app: tauri::AppHandle,
    workspace_root: tauri::State<'_, ActiveWorkspaceRoot>,
) -> Result<Vec<FsEntry>, String> {
    let roots = UnscopedRoots::current(&app, &workspace_root);
    run_blocking(move || {
        roots.check(Path::new(&path))?;
        find_markdown_files_core(Path::new(&path))
    })
    .await
}

fn find_all_files_core(path: &Path) -> Result<Vec<FsEntry>, String> {
    let mut files = Vec::new();
    walk_workspace(path, &mut |entry_path, name, is_dir| {
        if !is_dir {
            let (mtime, size) = entry_mtime_ms_and_size(entry_path);
            files.push(FsEntry {
                name,
                path: path_to_string(entry_path),
                is_dir: false,
                mtime,
                size,
            });
        }
    })?;
    Ok(files)
}

#[tauri::command]
pub async fn find_all_files(
    path: String,
    app: tauri::AppHandle,
    workspace_root: tauri::State<'_, ActiveWorkspaceRoot>,
) -> Result<Vec<FsEntry>, String> {
    let roots = UnscopedRoots::current(&app, &workspace_root);
    run_blocking(move || {
        roots.check(Path::new(&path))?;
        find_all_files_core(Path::new(&path))
    })
    .await
}

fn find_all_entries_core(path: &Path) -> Result<Vec<FsEntry>, String> {
    let mut entries = Vec::new();
    walk_workspace(path, &mut |entry_path, name, is_dir| {
        let mtime = if is_dir {
            None
        } else {
            entry_mtime_ms(entry_path)
        };
        entries.push(FsEntry {
            name,
            path: path_to_string(entry_path),
            is_dir,
            mtime,
            size: None,
        });
    })?;
    Ok(entries)
}

#[tauri::command]
pub async fn find_all_entries(
    path: String,
    app: tauri::AppHandle,
    workspace_root: tauri::State<'_, ActiveWorkspaceRoot>,
) -> Result<Vec<FsEntry>, String> {
    let roots = UnscopedRoots::current(&app, &workspace_root);
    run_blocking(move || {
        roots.check(Path::new(&path))?;
        find_all_entries_core(Path::new(&path))
    })
    .await
}

fn check_list_dir_allowed(
    path: &Path,
    workspace_root: &Path,
    active_workspace_root: Option<&Path>,
    app_config_dir: Option<&Path>,
) -> Result<(), String> {
    check_unscoped_path_allowed(workspace_root, active_workspace_root, app_config_dir)?;
    check_unscoped_path_allowed(path, active_workspace_root, app_config_dir)
}

#[tauri::command]
pub async fn list_dir(
    path: String,
    workspace_root: String,
    app: tauri::AppHandle,
    active_root: tauri::State<'_, ActiveWorkspaceRoot>,
) -> Result<Vec<FsEntry>, String> {
    let roots = UnscopedRoots::current(&app, &active_root);
    run_blocking(move || {
        check_list_dir_allowed(
            Path::new(&path),
            Path::new(&workspace_root),
            roots.workspace.as_deref(),
            roots.config_dir.as_deref(),
        )?;
        list_dir_core(path, workspace_root)
    })
    .await
}

fn list_dir_core(path: String, workspace_root: String) -> Result<Vec<FsEntry>, String> {
    let canonical_root = fs::canonicalize(&workspace_root)
        .map_err(|e| format!("workspace root \"{workspace_root}\" is not accessible: {e}"))?;
    let dir = Path::new(&path);
    let canonical_dir = fs::canonicalize(dir).map_err(|e| e.to_string())?;
    if !canonical_dir.starts_with(&canonical_root) {
        return Err(format!("\"{path}\" resolves outside the workspace root"));
    }
    let read_dir = fs::read_dir(dir).map_err(|e| e.to_string())?;

    let mut dirs = Vec::new();
    let mut files = Vec::new();

    for entry in read_dir {
        let entry = entry.map_err(|e| e.to_string())?;
        let file_name = entry.file_name();
        let name = file_name.to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        let entry_path = entry.path();
        if is_symlink_escaping_workspace(&entry_path, &canonical_root) {
            continue;
        }
        let is_dir = entry_path.is_dir();
        let mtime = if is_dir {
            None
        } else {
            entry_mtime_ms(&entry_path)
        };
        let fs_entry = FsEntry {
            name,
            path: path_to_string(&entry_path),
            is_dir,
            mtime,
            size: None,
        };
        if is_dir {
            dirs.push(fs_entry);
        } else {
            files.push(fs_entry);
        }
    }

    dirs.sort_by_key(|entry| entry.name.to_lowercase());
    files.sort_by_key(|entry| entry.name.to_lowercase());
    dirs.extend(files);
    Ok(dirs)
}

#[tauri::command]
pub async fn read_text_file(
    path: String,
    app: tauri::AppHandle,
    workspace_root: tauri::State<'_, ActiveWorkspaceRoot>,
) -> Result<String, String> {
    let roots = UnscopedRoots::current(&app, &workspace_root);
    run_blocking(move || {
        roots.check(Path::new(&path))?;
        fs::read_to_string(&path).map_err(|e| e.to_string())
    })
    .await
}

#[tauri::command]
pub async fn read_binary_file(
    path: String,
    app: tauri::AppHandle,
    workspace_root: tauri::State<'_, ActiveWorkspaceRoot>,
) -> Result<tauri::ipc::Response, String> {
    let roots = UnscopedRoots::current(&app, &workspace_root);
    run_blocking(move || {
        roots.check(Path::new(&path))?;
        fs::read(&path)
            .map(tauri::ipc::Response::new)
            .map_err(|e| e.to_string())
    })
    .await
}

fn read_text_files_batch_core(
    paths: &[String],
    active_workspace_root: Option<&Path>,
    app_config_dir: Option<&Path>,
) -> Vec<Option<String>> {
    paths
        .iter()
        .map(|path| {
            let target = Path::new(path);
            check_unscoped_path_allowed(target, active_workspace_root, app_config_dir)
                .ok()
                .and_then(|_| fs::read_to_string(target).ok())
        })
        .collect()
}

#[tauri::command]
pub async fn read_text_files_batch(
    paths: Vec<String>,
    app: tauri::AppHandle,
    workspace_root: tauri::State<'_, ActiveWorkspaceRoot>,
) -> Result<Vec<Option<String>>, String> {
    let roots = UnscopedRoots::current(&app, &workspace_root);
    run_blocking(move || {
        Ok(read_text_files_batch_core(
            &paths,
            roots.workspace.as_deref(),
            roots.config_dir.as_deref(),
        ))
    })
    .await
}

fn nearest_existing_ancestor(path: &Path) -> (PathBuf, PathBuf) {
    let mut existing = path.to_path_buf();
    let mut suffix_components: Vec<std::ffi::OsString> = Vec::new();
    while !existing.exists() {
        let name = existing.file_name().map(|name| name.to_os_string());
        match existing.parent() {
            Some(parent) => {
                if let Some(name) = name {
                    suffix_components.push(name);
                }
                existing = parent.to_path_buf();
            }
            None => break,
        }
    }
    suffix_components.reverse();
    let mut suffix = PathBuf::new();
    for component in suffix_components {
        suffix.push(component);
    }
    (existing, suffix)
}

fn resolve_within_workspace(workspace_root: &str, relative_path: &str) -> Result<PathBuf, String> {
    let resolved = resolve_within_workspace_unchecked(workspace_root, relative_path)?;
    if is_grant_store_name(&resolved) {
        return Err("that file is reserved for the application".to_string());
    }
    Ok(resolved)
}

fn resolve_within_workspace_unchecked(
    workspace_root: &str,
    relative_path: &str,
) -> Result<PathBuf, String> {
    let relative = Path::new(relative_path);
    if relative.as_os_str().is_empty() {
        return Err("a workspace-relative path may not be empty".to_string());
    }
    if is_grant_store_name(relative) {
        return Err("that file is reserved for the application".to_string());
    }
    if relative.is_absolute()
        || relative
            .components()
            .any(|component| matches!(component, Component::RootDir | Component::Prefix(_)))
    {
        return Err(format!(
            "\"{relative_path}\" must be relative to the workspace, not an absolute path"
        ));
    }
    if relative
        .components()
        .any(|component| matches!(component, Component::ParentDir))
    {
        return Err(format!(
            "\"{relative_path}\" may not contain \"..\" path segments"
        ));
    }

    let root = Path::new(workspace_root);
    let canonical_root = fs::canonicalize(root)
        .map_err(|e| format!("workspace root \"{workspace_root}\" is not accessible: {e}"))?;

    let joined = root.join(relative);

    if let Ok(link_metadata) = fs::symlink_metadata(&joined) {
        if link_metadata.file_type().is_symlink() {
            let canonical_target = fs::canonicalize(&joined).map_err(|_| {
                format!("\"{relative_path}\" is a symlink that does not resolve to a real location")
            })?;
            return if canonical_target.starts_with(&canonical_root) {
                Ok(canonical_target)
            } else {
                Err(format!(
                    "\"{relative_path}\" is a symlink resolving outside the workspace"
                ))
            };
        }
    }

    let (existing_ancestor, remaining_suffix) = nearest_existing_ancestor(&joined);
    let canonical_ancestor = fs::canonicalize(&existing_ancestor)
        .map_err(|e| format!("\"{relative_path}\" is not accessible: {e}"))?;
    if !canonical_ancestor.starts_with(&canonical_root) {
        return Err(format!(
            "\"{relative_path}\" resolves outside the workspace root"
        ));
    }

    if remaining_suffix.as_os_str().is_empty() {
        Ok(canonical_ancestor)
    } else {
        Ok(canonical_ancestor.join(remaining_suffix))
    }
}

fn resolve_entry_within_workspace(
    workspace_root: &str,
    relative_path: &str,
) -> Result<PathBuf, String> {
    resolve_within_workspace(workspace_root, relative_path)?;
    let relative = Path::new(relative_path);
    let name = relative.file_name().ok_or_else(|| {
        "the workspace root itself cannot be renamed, trashed or deleted".to_string()
    })?;
    let parent = match relative.parent() {
        Some(parent) if !parent.as_os_str().is_empty() => {
            resolve_within_workspace(workspace_root, &parent.to_string_lossy())?
        }
        _ => fs::canonicalize(workspace_root).map_err(|e| e.to_string())?,
    };
    Ok(parent.join(name))
}

#[derive(Default)]
pub struct ActiveWorkspaceRoot(pub Mutex<Option<PathBuf>>);

#[tauri::command]
pub fn set_active_workspace_root(
    path: Option<String>,
    state: tauri::State<'_, ActiveWorkspaceRoot>,
    grants: tauri::State<'_, WorkspaceGrants>,
) -> Result<(), String> {
    if let Some(requested) = &path {
        if !grants.is_granted(Path::new(requested)) {
            return Err("that folder has not been granted as a workspace".to_string());
        }
    }
    let mut guard = state
        .0
        .lock()
        .map_err(|_| "active workspace root state is poisoned".to_string())?;
    *guard = path.map(PathBuf::from);
    Ok(())
}

#[tauri::command]
pub async fn pick_workspace_folder(
    app: tauri::AppHandle,
    grants: tauri::State<'_, WorkspaceGrants>,
) -> Result<Option<String>, String> {
    let Some(picked) = app.dialog().file().blocking_pick_folder() else {
        return Ok(None);
    };
    let folder = picked.into_path().map_err(|e| e.to_string())?;
    let granted = grants.grant(&folder)?;
    Ok(Some(granted.to_string_lossy().into_owned()))
}

pub(crate) fn active_workspace_root_snapshot(state: &ActiveWorkspaceRoot) -> Option<PathBuf> {
    state.0.lock().ok().and_then(|guard| guard.clone())
}

fn canonicalize_existing_or_ancestor(target: &Path) -> Option<PathBuf> {
    if let Ok(link_metadata) = fs::symlink_metadata(target) {
        if link_metadata.file_type().is_symlink() {
            return fs::canonicalize(target).ok();
        }
    }
    let (existing_ancestor, remaining_suffix) = nearest_existing_ancestor(target);
    let canonical_ancestor = fs::canonicalize(&existing_ancestor).ok()?;
    if remaining_suffix.as_os_str().is_empty() {
        Some(canonical_ancestor)
    } else {
        Some(canonical_ancestor.join(remaining_suffix))
    }
}

fn is_within_canonical_root(target: &Path, canonical_root: &Path) -> bool {
    canonicalize_existing_or_ancestor(target)
        .map(|canonical_target| canonical_target.starts_with(canonical_root))
        .unwrap_or(false)
}

fn check_unscoped_path_allowed(
    target: &Path,
    active_workspace_root: Option<&Path>,
    app_config_dir: Option<&Path>,
) -> Result<(), String> {
    if target
        .components()
        .any(|component| matches!(component, Component::ParentDir))
    {
        return Err(format!(
            "\"{}\" may not contain \"..\" path segments",
            target.display()
        ));
    }
    if is_grant_store_name(target)
        || canonicalize_existing_or_ancestor(target)
            .map(|resolved| is_grant_store_name(&resolved))
            .unwrap_or(false)
    {
        return Err("that file is reserved for the application".to_string());
    }
    if let Some(root) = active_workspace_root {
        if let Ok(canonical_root) = fs::canonicalize(root) {
            if is_within_canonical_root(target, &canonical_root) {
                return Ok(());
            }
        }
    }
    if let Some(config_dir) = app_config_dir {
        let canonical_config_dir =
            fs::canonicalize(config_dir).unwrap_or_else(|_| config_dir.to_path_buf());
        if is_within_canonical_root(target, &canonical_config_dir) {
            return Ok(());
        }
    }
    Err(format!(
        "\"{}\" is outside both the active workspace and the app config directory",
        target.display()
    ))
}

static TEMP_FILE_SEQUENCE: AtomicU64 = AtomicU64::new(0);

const MAX_FILE_NAME_BYTES: usize = 255;

fn temp_file_path(target: &Path, stamp_millis: u128, pid: u32, sequence: u64) -> Option<PathBuf> {
    let parent = target.parent().unwrap_or_else(|| Path::new("."));
    let file_name = target.file_name()?.to_string_lossy().into_owned();
    let suffix = format!(".leotheca-tmp-{stamp_millis}-{pid}-{sequence}");
    let mut kept_bytes = file_name.len().min(MAX_FILE_NAME_BYTES - 1 - suffix.len());
    while !file_name.is_char_boundary(kept_bytes) {
        kept_bytes -= 1;
    }
    Some(parent.join(format!(".{}{suffix}", &file_name[..kept_bytes])))
}

fn keep_existing_permissions(temp_file: &fs::File, target: &Path) {
    if !cfg!(unix) {
        return;
    }
    if let Ok(metadata) = fs::metadata(target) {
        if metadata.is_file() {
            let _ = temp_file.set_permissions(metadata.permissions());
        }
    }
}

fn replace_through_temp_file(
    temp_path: &Path,
    target: &Path,
    fill: impl FnOnce(&mut fs::File) -> io::Result<()>,
) -> io::Result<()> {
    let mut temp_file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(temp_path)?;
    keep_existing_permissions(&temp_file, target);
    let filled = fill(&mut temp_file).and_then(|()| temp_file.sync_all());
    drop(temp_file);
    filled
        .and_then(|()| fs::rename(temp_path, target))
        .inspect_err(|_| {
            let _ = fs::remove_file(temp_path);
        })
}

fn write_file_atomically(target: &Path, bytes: &[u8]) -> Result<(), String> {
    let stamp = std::time::SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let sequence = TEMP_FILE_SEQUENCE.fetch_add(1, Ordering::Relaxed);
    if fs::symlink_metadata(target).is_ok_and(|meta| meta.file_type().is_symlink()) {
        return Err("The save destination changed. Reopen the file.".to_string());
    }
    let destination = target;
    let temp_path = temp_file_path(destination, stamp, std::process::id(), sequence)
        .ok_or_else(|| "target has no file name".to_string())?;

    replace_through_temp_file(&temp_path, destination, |file| file.write_all(bytes))
        .map_err(|e| e.to_string())
}

pub(crate) fn require_active_workspace_root(
    workspace_root: &str,
    active_workspace_root: Option<&Path>,
) -> Result<(), String> {
    let Some(active) = active_workspace_root else {
        return Err("no workspace is open".to_string());
    };
    let requested = fs::canonicalize(workspace_root)
        .map_err(|e| format!("workspace root \"{workspace_root}\" is not accessible: {e}"))?;
    let active = fs::canonicalize(active)
        .map_err(|e| format!("the active workspace root is not accessible: {e}"))?;
    if requested == active {
        Ok(())
    } else {
        Err(format!(
            "\"{workspace_root}\" is not the active workspace root"
        ))
    }
}

#[tauri::command(async)]
pub fn write_workspace_text_file(
    workspace_root: String,
    relative_path: String,
    contents: String,
    active_root: tauri::State<'_, ActiveWorkspaceRoot>,
) -> Result<(), String> {
    require_active_workspace_root(
        &workspace_root,
        active_workspace_root_snapshot(&active_root).as_deref(),
    )?;
    write_workspace_text_file_core(workspace_root, relative_path, contents)
}

fn write_workspace_text_file_core(
    workspace_root: String,
    relative_path: String,
    contents: String,
) -> Result<(), String> {
    let target = resolve_within_workspace(&workspace_root, &relative_path)?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    write_file_atomically(&target, contents.as_bytes())
}

#[tauri::command(async)]
pub fn write_workspace_binary_file(
    workspace_root: String,
    relative_path: String,
    data: Vec<u8>,
    active_root: tauri::State<'_, ActiveWorkspaceRoot>,
) -> Result<(), String> {
    require_active_workspace_root(
        &workspace_root,
        active_workspace_root_snapshot(&active_root).as_deref(),
    )?;
    write_workspace_binary_file_core(workspace_root, relative_path, data)
}

fn write_workspace_binary_file_core(
    workspace_root: String,
    relative_path: String,
    data: Vec<u8>,
) -> Result<(), String> {
    let target = resolve_within_workspace(&workspace_root, &relative_path)?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    write_file_atomically(&target, &data)
}

#[tauri::command(async)]
pub fn create_workspace_dir(
    workspace_root: String,
    relative_path: String,
    active_root: tauri::State<'_, ActiveWorkspaceRoot>,
) -> Result<(), String> {
    require_active_workspace_root(
        &workspace_root,
        active_workspace_root_snapshot(&active_root).as_deref(),
    )?;
    create_workspace_dir_core(workspace_root, relative_path)
}

fn create_workspace_dir_core(workspace_root: String, relative_path: String) -> Result<(), String> {
    let target = resolve_within_workspace(&workspace_root, &relative_path)?;
    fs::create_dir_all(&target).map_err(|e| e.to_string())
}

#[tauri::command(async)]
pub fn rename_workspace_path(
    workspace_root: String,
    from: String,
    to: String,
    active_root: tauri::State<'_, ActiveWorkspaceRoot>,
) -> Result<(), String> {
    require_active_workspace_root(
        &workspace_root,
        active_workspace_root_snapshot(&active_root).as_deref(),
    )?;
    rename_workspace_path_core(workspace_root, from, to)
}

fn rename_workspace_path_core(
    workspace_root: String,
    from: String,
    to: String,
) -> Result<(), String> {
    let from_target = resolve_entry_within_workspace(&workspace_root, &from)?;
    let to_target = resolve_entry_within_workspace(&workspace_root, &to)?;
    if let Some(parent) = to_target.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::rename(&from_target, &to_target).map_err(|e| e.to_string())
}

fn delete_path(target: &Path) -> Result<(), String> {
    if target.is_dir() {
        fs::remove_dir_all(target).map_err(|e| e.to_string())
    } else {
        fs::remove_file(target).map_err(|e| e.to_string())
    }
}

#[tauri::command(async)]
pub fn delete_workspace_path_permanent(
    workspace_root: String,
    relative_path: String,
    active_root: tauri::State<'_, ActiveWorkspaceRoot>,
) -> Result<(), String> {
    require_active_workspace_root(
        &workspace_root,
        active_workspace_root_snapshot(&active_root).as_deref(),
    )?;
    delete_workspace_path_permanent_core(workspace_root, relative_path)
}

fn delete_workspace_path_permanent_core(
    workspace_root: String,
    relative_path: String,
) -> Result<(), String> {
    let target = resolve_entry_within_workspace(&workspace_root, &relative_path)?;
    delete_path(&target)
}

fn write_unscoped_file(target: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    write_file_atomically(target, bytes)
}

#[tauri::command(async)]
pub fn write_text_file(
    path: String,
    contents: String,
    app: tauri::AppHandle,
    workspace_root: tauri::State<'_, ActiveWorkspaceRoot>,
) -> Result<(), String> {
    let target = Path::new(&path);
    let destination = UnscopedRoots::current(&app, &workspace_root).save_target(target)?;
    write_unscoped_file(&destination, contents.as_bytes())
}

#[tauri::command(async)]
pub fn write_binary_file(
    path: String,
    data: Vec<u8>,
    app: tauri::AppHandle,
    workspace_root: tauri::State<'_, ActiveWorkspaceRoot>,
) -> Result<(), String> {
    let target = Path::new(&path);
    let destination = UnscopedRoots::current(&app, &workspace_root).save_target(target)?;
    write_unscoped_file(&destination, &data)
}

fn write_dialog_export(target: &Path, contents: &str) -> Result<(), String> {
    let destination = canonicalize_existing_or_ancestor(target)
        .ok_or_else(|| "Cannot resolve the export destination".to_string())?;
    write_unscoped_file(&destination, contents.as_bytes())
}

#[tauri::command]
pub async fn export_text_file_via_dialog(
    default_file_name: String,
    contents: String,
    app: tauri::AppHandle,
) -> Result<bool, String> {
    let picked = app
        .dialog()
        .file()
        .set_file_name(&default_file_name)
        .add_filter("HTML", &["html"])
        .blocking_save_file();

    let file_path = match picked {
        Some(file_path) => file_path,
        None => return Ok(false),
    };
    let target = file_path.into_path().map_err(|e| e.to_string())?;
    write_dialog_export(&target, &contents)?;
    Ok(true)
}

#[tauri::command(async)]
pub fn create_dir(
    path: String,
    app: tauri::AppHandle,
    workspace_root: tauri::State<'_, ActiveWorkspaceRoot>,
) -> Result<(), String> {
    let target = Path::new(&path);
    UnscopedRoots::current(&app, &workspace_root).check(target)?;
    fs::create_dir_all(target).map_err(|e| e.to_string())
}

#[tauri::command(async)]
pub fn rename_path(
    from: String,
    to: String,
    app: tauri::AppHandle,
    workspace_root: tauri::State<'_, ActiveWorkspaceRoot>,
) -> Result<(), String> {
    rename_path_core(
        Path::new(&from),
        Path::new(&to),
        &UnscopedRoots::current(&app, &workspace_root),
    )
}

fn rename_path_core(from: &Path, to: &Path, roots: &UnscopedRoots) -> Result<(), String> {
    roots.check_entry(from)?;
    roots.check_entry(to)?;
    fs::rename(from, to).map_err(|e| e.to_string())
}

#[tauri::command(async)]
pub fn trash_path(
    workspace_root: String,
    path: String,
    active_root: tauri::State<'_, ActiveWorkspaceRoot>,
) -> Result<(), String> {
    require_active_workspace_root(
        &workspace_root,
        active_workspace_root_snapshot(&active_root).as_deref(),
    )?;
    trash_path_core(workspace_root, path)
}

fn trash_path_core(workspace_root: String, path: String) -> Result<(), String> {
    let root = Path::new(&workspace_root);
    let target = Path::new(&path);
    let relative = target.strip_prefix(root).map_err(|e| e.to_string())?;
    let resolved = resolve_entry_within_workspace(&workspace_root, &relative.to_string_lossy())?;

    let canonical_root = fs::canonicalize(root).map_err(|e| e.to_string())?;
    let trash_root = canonical_root.join(".trash");
    fs::create_dir_all(&trash_root).map_err(|e| e.to_string())?;
    let mut dest = trash_root.join(relative);
    if let Some(parent) = dest.parent() {
        if !is_within_canonical_root(&trash_root, &canonical_root)
            || !is_within_canonical_root(parent, &canonical_root)
        {
            return Err("the .trash folder resolves outside the workspace".to_string());
        }
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    if fs::symlink_metadata(&dest).is_ok() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let file_name = dest
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();
        dest = dest.with_file_name(format!("{stamp}-{file_name}"));
    }

    fs::rename(&resolved, &dest).map_err(|e| e.to_string())
}

#[tauri::command(async)]
pub fn delete_path_permanent(
    path: String,
    app: tauri::AppHandle,
    workspace_root: tauri::State<'_, ActiveWorkspaceRoot>,
) -> Result<(), String> {
    delete_path_permanent_core(
        Path::new(&path),
        &UnscopedRoots::current(&app, &workspace_root),
    )
}

fn delete_path_permanent_core(target: &Path, roots: &UnscopedRoots) -> Result<(), String> {
    roots.check_entry(target)?;
    delete_path(target)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::File;

    #[test]
    fn check_list_dir_allowed_rejects_the_same_outside_directory_passed_as_path_and_root() {
        let base =
            std::env::temp_dir().join(format!("leotheca-test-listdir-gate-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let workspace = base.join("workspace");
        let outside = base.join("outside");
        fs::create_dir_all(&workspace).unwrap();
        fs::create_dir_all(&outside).unwrap();

        let result = check_list_dir_allowed(&outside, &outside, Some(&workspace), None);

        assert!(result.is_err(), "{result:?}");
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn check_list_dir_allowed_rejects_an_outside_path_under_a_valid_workspace_root() {
        let base = std::env::temp_dir().join(format!(
            "leotheca-test-listdir-gate2-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&base);
        let workspace = base.join("workspace");
        let outside = base.join("outside");
        fs::create_dir_all(&workspace).unwrap();
        fs::create_dir_all(&outside).unwrap();

        let result = check_list_dir_allowed(&outside, &workspace, Some(&workspace), None);

        assert!(result.is_err(), "{result:?}");
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn check_list_dir_allowed_rejects_everything_when_no_workspace_is_active() {
        let base = std::env::temp_dir().join(format!(
            "leotheca-test-listdir-gate3-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&base).unwrap();

        let result = check_list_dir_allowed(&base, &base, None, None);

        assert!(result.is_err(), "{result:?}");
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn check_list_dir_allowed_accepts_a_subfolder_of_the_active_workspace() {
        let base = std::env::temp_dir().join(format!(
            "leotheca-test-listdir-gate4-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&base);
        let workspace = base.join("workspace");
        let sub = workspace.join("notes");
        fs::create_dir_all(&sub).unwrap();

        let result = check_list_dir_allowed(&sub, &workspace, Some(&workspace), None);

        assert!(result.is_ok(), "{result:?}");
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn normalize_separators_for_platform_rewrites_backslashes_only_when_windows() {
        assert_eq!(
            normalize_separators_for_platform("C:\\Users\\a\\vault\\notes\\b.md".to_string(), true),
            "C:/Users/a/vault/notes/b.md",
        );
        assert_eq!(
            normalize_separators_for_platform("/home/a/vault/weird\\name.md".to_string(), false),
            "/home/a/vault/weird\\name.md",
        );
    }

    #[test]
    fn list_dir_sorts_directories_before_files_and_skips_dotfiles() {
        let tmp = std::env::temp_dir().join(format!("leotheca-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        fs::create_dir_all(tmp.join("zzz-folder")).unwrap();
        File::create(tmp.join("aaa-file.md")).unwrap();
        File::create(tmp.join(".hidden")).unwrap();

        let entries = list_dir_core(
            tmp.to_string_lossy().to_string(),
            tmp.to_string_lossy().to_string(),
        )
        .unwrap();

        assert_eq!(entries.len(), 2);
        assert!(entries[0].is_dir);
        assert_eq!(entries[0].name, "zzz-folder");
        assert!(!entries[1].is_dir);
        assert_eq!(entries[1].name, "aaa-file.md");

        fs::remove_dir_all(&tmp).unwrap();
    }

    #[test]
    fn list_dir_reports_mtime_for_files_but_not_directories() {
        let tmp = std::env::temp_dir().join(format!("leotheca-test-mtime-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        fs::create_dir_all(tmp.join("a-folder")).unwrap();
        File::create(tmp.join("a-file.md")).unwrap();

        let entries = list_dir_core(
            tmp.to_string_lossy().to_string(),
            tmp.to_string_lossy().to_string(),
        )
        .unwrap();

        let folder = entries.iter().find(|e| e.name == "a-folder").unwrap();
        let file = entries.iter().find(|e| e.name == "a-file.md").unwrap();
        assert_eq!(folder.mtime, None);
        assert!(file.mtime.is_some());
        let now_ms = std::time::SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_millis() as u64;
        let file_mtime = file.mtime.unwrap();
        assert!(file_mtime > now_ms - 60_000);
        assert!(file_mtime < now_ms + 60_000);

        fs::remove_dir_all(&tmp).unwrap();
    }

    #[test]
    fn set_active_workspace_root_refuses_an_ungranted_root_and_keeps_the_previous_one() {
        let app = tauri::test::mock_builder()
            .manage(ActiveWorkspaceRoot::default())
            .manage(WorkspaceGrants::default())
            .build(tauri::generate_context!())
            .expect("failed to build mock app");
        let base = std::env::temp_dir().join(format!(
            "leotheca-test-ungranted-root-{}",
            std::process::id()
        ));
        let granted = base.join("granted");
        let ungranted = base.join("ungranted");
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&granted).unwrap();
        fs::create_dir_all(&ungranted).unwrap();
        app.state::<WorkspaceGrants>().grant(&granted).unwrap();
        let call = |path: Option<String>| {
            set_active_workspace_root(
                path,
                app.state::<ActiveWorkspaceRoot>(),
                app.state::<WorkspaceGrants>(),
            )
        };

        call(Some(granted.to_string_lossy().to_string())).unwrap();

        for bad in [
            ungranted.to_string_lossy().to_string(),
            base.to_string_lossy().to_string(),
            base.join("missing").to_string_lossy().to_string(),
            granted
                .join("..")
                .join("ungranted")
                .to_string_lossy()
                .to_string(),
            "/etc".to_string(),
        ] {
            assert!(call(Some(bad)).is_err());
        }

        let active = active_workspace_root_snapshot(&app.state::<ActiveWorkspaceRoot>());
        assert_eq!(active, Some(granted.clone()));

        call(None).unwrap();
        assert_eq!(
            active_workspace_root_snapshot(&app.state::<ActiveWorkspaceRoot>()),
            None
        );
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn the_unscoped_rename_and_delete_refuse_every_root_and_its_ancestors() {
        let base = std::env::temp_dir().join(format!(
            "leotheca-test-unscoped-roots-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&base);
        let config = base.join("config");
        let workspace = config.join("group").join("vault");
        fs::create_dir_all(workspace.join("sub")).unwrap();
        fs::write(workspace.join("note.md"), "keep").unwrap();
        let roots = UnscopedRoots {
            workspace: Some(workspace.clone()),
            config_dir: Some(config.clone()),
        };

        for protected in [
            workspace.clone(),
            workspace.join("."),
            config.join("group"),
            config.clone(),
            base.clone(),
        ] {
            assert!(delete_path_permanent_core(&protected, &roots).is_err());
            assert!(rename_path_core(&protected, &config.join("moved"), &roots).is_err());
            assert!(rename_path_core(&workspace.join("sub"), &protected, &roots).is_err());
        }
        assert_eq!(
            fs::read_to_string(workspace.join("note.md")).unwrap(),
            "keep"
        );

        rename_path_core(&workspace.join("sub"), &workspace.join("new"), &roots).unwrap();
        delete_path_permanent_core(&workspace.join("new"), &roots).unwrap();
        delete_path_permanent_core(&workspace.join("note.md"), &roots).unwrap();
        assert!(!workspace.join("note.md").exists());
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn write_then_read_round_trips_contents() {
        let tmp = std::env::temp_dir().join(format!("leotheca-test-file-{}", std::process::id()));

        write_unscoped_file(&tmp, "# Hello\n\nBody text.".as_bytes()).unwrap();
        let contents = fs::read_to_string(&tmp).unwrap();

        assert_eq!(contents, "# Hello\n\nBody text.");
        fs::remove_file(&tmp).unwrap();
    }

    #[test]
    fn read_binary_file_round_trips_bytes_write_binary_file_wrote() {
        let tmp =
            std::env::temp_dir().join(format!("leotheca-test-readbinfile-{}", std::process::id()));
        let bytes: Vec<u8> = vec![0, 1, 2, 0xff, 0xfe, 0xfd, 137, 80, 78, 71];

        write_unscoped_file(&tmp, &bytes).unwrap();
        let read_back = fs::read(&tmp).unwrap();

        assert_eq!(read_back, bytes);
        fs::remove_file(&tmp).unwrap();
    }

    #[test]
    fn read_binary_file_errors_on_a_missing_file() {
        let tmp = std::env::temp_dir().join(format!(
            "leotheca-test-readbinfile-missing-{}",
            std::process::id()
        ));
        let _ = fs::remove_file(&tmp);

        assert!(fs::read(&tmp).is_err());
    }

    #[test]
    fn read_text_files_batch_reads_every_file_and_maps_a_missing_one_to_none() {
        let root =
            std::env::temp_dir().join(format!("leotheca-test-batchread-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("a.md"), "content a").unwrap();
        fs::write(root.join("b.md"), "content b").unwrap();
        let missing = root.join("does-not-exist.md");

        let results = read_text_files_batch_core(
            &[
                root.join("a.md").to_string_lossy().to_string(),
                missing.to_string_lossy().to_string(),
                root.join("b.md").to_string_lossy().to_string(),
            ],
            Some(&root),
            None,
        );

        assert_eq!(
            results,
            vec![
                Some("content a".to_string()),
                None,
                Some("content b".to_string())
            ],
            "one missing file yields None in its own position, not a failure for the whole batch"
        );
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn read_text_files_batch_maps_a_path_outside_the_allowed_roots_to_none_not_an_error() {
        let root = std::env::temp_dir().join(format!(
            "leotheca-test-batchread-outside-{}",
            std::process::id()
        ));
        let outside = std::env::temp_dir().join(format!(
            "leotheca-test-batchread-outside-secret-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&outside);
        fs::create_dir_all(&root).unwrap();
        fs::create_dir_all(&outside).unwrap();
        fs::write(root.join("a.md"), "content a").unwrap();
        fs::write(outside.join("secret.md"), "top secret").unwrap();

        let results = read_text_files_batch_core(
            &[
                root.join("a.md").to_string_lossy().to_string(),
                outside.join("secret.md").to_string_lossy().to_string(),
            ],
            Some(&root),
            None,
        );

        assert_eq!(
            results,
            vec![Some("content a".to_string()), None],
            "a path outside the active workspace/config dir must not leak its contents, \
             and must fail the same way a missing file does -- not distinguishably"
        );
        fs::remove_dir_all(&root).unwrap();
        fs::remove_dir_all(&outside).unwrap();
    }

    #[test]
    fn write_unscoped_file_creates_missing_parent_directories() {
        let base =
            std::env::temp_dir().join(format!("leotheca-test-mkdirp-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let nested = base.join("nested").join("dir").join("settings.json");

        write_unscoped_file(&nested, b"{}").unwrap();

        assert_eq!(fs::read_to_string(&nested).unwrap(), "{}");
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn write_unscoped_file_round_trips_bytes() {
        let tmp =
            std::env::temp_dir().join(format!("leotheca-test-binfile-{}", std::process::id()));
        let bytes: Vec<u8> = vec![0, 1, 2, 255, 254, 253];

        write_unscoped_file(&tmp, &bytes).unwrap();

        assert_eq!(fs::read(&tmp).unwrap(), bytes);
        fs::remove_file(&tmp).unwrap();
    }

    #[test]
    fn write_unscoped_file_overwrites_an_existing_file() {
        let tmp = std::env::temp_dir().join(format!(
            "leotheca-test-binfile-overwrite-{}",
            std::process::id()
        ));

        write_unscoped_file(&tmp, &[1, 2, 3, 4, 5]).unwrap();
        write_unscoped_file(&tmp, &[9, 9]).unwrap();

        assert_eq!(fs::read(&tmp).unwrap(), vec![9, 9]);
        fs::remove_file(&tmp).unwrap();
    }

    #[test]
    fn check_unscoped_path_allowed_accepts_a_target_inside_the_active_workspace() {
        let root = std::env::temp_dir().join(format!(
            "leotheca-test-unscoped-workspace-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        let target = root.join("note.md");

        let result = check_unscoped_path_allowed(&target, Some(&root), None);

        assert!(result.is_ok(), "{result:?}");
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn check_unscoped_path_allowed_accepts_a_target_inside_the_app_config_dir() {
        let config_dir = std::env::temp_dir().join(format!(
            "leotheca-test-unscoped-config-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&config_dir);
        fs::create_dir_all(&config_dir).unwrap();
        let target = config_dir.join("config.json");

        let result = check_unscoped_path_allowed(&target, None, Some(&config_dir));

        assert!(result.is_ok(), "{result:?}");
        fs::remove_dir_all(&config_dir).unwrap();
    }

    #[test]
    fn check_unscoped_path_allowed_accepts_a_target_inside_the_app_config_dir_before_it_exists() {
        let config_dir = std::env::temp_dir().join(format!(
            "leotheca-test-unscoped-config-missing-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&config_dir);
        let target = config_dir.join("config.json");

        let result = check_unscoped_path_allowed(&target, None, Some(&config_dir));

        assert!(result.is_ok(), "{result:?}");
    }

    #[test]
    fn check_unscoped_path_allowed_rejects_a_target_outside_both_roots() {
        let root = std::env::temp_dir().join(format!(
            "leotheca-test-unscoped-workspace-reject-{}",
            std::process::id()
        ));
        let config_dir = std::env::temp_dir().join(format!(
            "leotheca-test-unscoped-config-reject-{}",
            std::process::id()
        ));
        fs::create_dir_all(&root).unwrap();
        fs::create_dir_all(&config_dir).unwrap();
        let outside = std::env::temp_dir().join(format!(
            "leotheca-test-unscoped-outside-{}",
            std::process::id()
        ));

        let result = check_unscoped_path_allowed(&outside, Some(&root), Some(&config_dir));

        assert!(result.is_err());
        fs::remove_dir_all(&root).unwrap();
        fs::remove_dir_all(&config_dir).unwrap();
    }

    #[test]
    fn check_unscoped_path_allowed_rejects_everything_when_no_root_is_known() {
        let outside = std::env::temp_dir().join(format!(
            "leotheca-test-unscoped-no-root-{}",
            std::process::id()
        ));

        let result = check_unscoped_path_allowed(&outside, None, None);

        assert!(result.is_err());
    }

    #[test]
    fn check_unscoped_path_allowed_rejects_a_sibling_directory_sharing_a_name_prefix() {
        let root = std::env::temp_dir().join(format!(
            "leotheca-test-unscoped-prefix-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        let sibling = std::env::temp_dir().join(format!(
            "{}-evil",
            root.file_name().unwrap().to_string_lossy()
        ));
        fs::create_dir_all(&sibling).unwrap();
        let target = sibling.join("note.md");

        let result = check_unscoped_path_allowed(&target, Some(&root), None);

        assert!(result.is_err());
        fs::remove_dir_all(&root).unwrap();
        fs::remove_dir_all(&sibling).unwrap();
    }

    #[test]
    #[cfg(unix)]
    fn check_unscoped_path_allowed_rejects_a_symlink_escaping_the_active_workspace() {
        let root = std::env::temp_dir().join(format!(
            "leotheca-test-unscoped-symlink-workspace-{}",
            std::process::id()
        ));
        let outside = std::env::temp_dir().join(format!(
            "leotheca-test-unscoped-symlink-outside-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&outside);
        fs::create_dir_all(&root).unwrap();
        fs::create_dir_all(&outside).unwrap();
        let evil_target = outside.join("evil.txt");
        let link = root.join("escape.txt");
        std::os::unix::fs::symlink(&evil_target, &link).unwrap();

        let result = check_unscoped_path_allowed(&link, Some(&root), None);

        assert!(result.is_err());
        assert!(!evil_target.exists());
        fs::remove_dir_all(&root).unwrap();
        fs::remove_dir_all(&outside).unwrap();
    }

    #[test]
    fn write_file_atomically_leaves_no_temp_file_behind_after_a_successful_write() {
        let base = std::env::temp_dir().join(format!(
            "leotheca-test-atomicwrite-cleanup-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&base).unwrap();
        let target = base.join("note.md");

        write_file_atomically(&target, b"hello").unwrap();
        write_file_atomically(&target, b"updated").unwrap();

        assert_eq!(fs::read(&target).unwrap(), b"updated");
        let remaining: Vec<_> = fs::read_dir(&base)
            .unwrap()
            .map(|entry| entry.unwrap().file_name())
            .collect();
        assert_eq!(remaining, vec![std::ffi::OsString::from("note.md")]);
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn write_file_atomically_creates_nothing_when_the_temp_write_itself_fails() {
        let base = std::env::temp_dir().join(format!(
            "leotheca-test-atomicwrite-nopath-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&base);
        let target = base.join("missing-parent").join("note.md");

        let result = write_file_atomically(&target, b"data");

        assert!(result.is_err());
        assert!(!target.exists());
    }

    #[test]
    fn write_file_atomically_leaves_the_original_target_untouched_when_the_final_rename_fails() {
        let base = std::env::temp_dir().join(format!(
            "leotheca-test-atomicwrite-renamefails-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&base);
        let target = base.join("existing-dir");
        fs::create_dir_all(&target).unwrap();
        fs::write(target.join("keep.txt"), b"original").unwrap();

        let result = write_file_atomically(&target, b"new content");

        assert!(result.is_err());
        assert!(target.is_dir());
        assert_eq!(fs::read(target.join("keep.txt")).unwrap(), b"original");
        let leftover_temp_files: Vec<_> = fs::read_dir(&base)
            .unwrap()
            .filter(|entry| {
                entry
                    .as_ref()
                    .unwrap()
                    .file_name()
                    .to_string_lossy()
                    .contains("leotheca-tmp")
            })
            .collect();
        assert!(leftover_temp_files.is_empty());
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn temp_file_path_is_unique_even_with_the_same_timestamp_and_pid() {
        let target = Path::new("/tmp/leotheca-example-workspace/note.md");
        let same_stamp = 1_700_000_000_000u128;
        let same_pid = 4242u32;

        let first = temp_file_path(target, same_stamp, same_pid, 0).unwrap();
        let second = temp_file_path(target, same_stamp, same_pid, 1).unwrap();

        assert_ne!(
            first, second,
            "two writers active in the same millisecond must not share a temp file"
        );
    }

    #[test]
    fn concurrent_writes_to_the_same_target_never_lose_or_corrupt_content() {
        use std::sync::{Arc, Barrier};
        use std::thread;

        let base = std::env::temp_dir().join(format!(
            "leotheca-test-atomicwrite-concurrent-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&base).unwrap();
        let target = base.join("note.md");
        fs::write(&target, b"initial").unwrap();

        const WRITERS: usize = 24;
        let barrier = Arc::new(Barrier::new(WRITERS));
        let payloads: Vec<String> = (0..WRITERS)
            .map(|index| format!("content-from-writer-{index}"))
            .collect();

        let handles: Vec<_> = payloads
            .iter()
            .cloned()
            .map(|payload| {
                let barrier = Arc::clone(&barrier);
                let target = target.clone();
                thread::spawn(move || {
                    barrier.wait();
                    write_file_atomically(&target, payload.as_bytes())
                })
            })
            .collect();

        for handle in handles {
            let result = handle.join().expect("writer thread panicked");
            assert!(
                result.is_ok(),
                "every concurrent writer must succeed: {result:?}"
            );
        }

        let final_content = fs::read_to_string(&target).unwrap();
        assert!(
            payloads.iter().any(|payload| payload == &final_content),
            "final content must be exactly one writer's complete payload, got {final_content:?}"
        );

        let leftover_temp_files: Vec<_> = fs::read_dir(&base)
            .unwrap()
            .filter(|entry| {
                entry
                    .as_ref()
                    .unwrap()
                    .file_name()
                    .to_string_lossy()
                    .contains("leotheca-tmp")
            })
            .collect();
        assert!(
            leftover_temp_files.is_empty(),
            "no writer's temp file should outlive its own write"
        );

        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn create_dir_creates_nested_directories_and_is_idempotent() {
        let base =
            std::env::temp_dir().join(format!("leotheca-test-createdir-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let nested = base.join("a").join("b");

        fs::create_dir_all(&nested).unwrap();
        assert!(nested.is_dir());

        fs::create_dir_all(&nested).unwrap();

        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn rename_path_moves_a_file() {
        let base =
            std::env::temp_dir().join(format!("leotheca-test-rename-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&base).unwrap();
        let from = base.join("old.md");
        let to = base.join("new.md");
        File::create(&from).unwrap();

        fs::rename(&from, &to).unwrap();

        assert!(!from.exists());
        assert!(to.exists());
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn trash_path_moves_entry_under_dot_trash_preserving_relative_position() {
        let root = std::env::temp_dir().join(format!("leotheca-test-trash-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("notes")).unwrap();
        let target = root.join("notes").join("draft.md");
        File::create(&target).unwrap();

        trash_path_core(
            root.to_string_lossy().to_string(),
            target.to_string_lossy().to_string(),
        )
        .unwrap();

        assert!(!target.exists());
        assert!(root.join(".trash").join("notes").join("draft.md").exists());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn delete_path_permanent_removes_a_file_and_a_directory_outright() {
        let root = std::env::temp_dir().join(format!(
            "leotheca-test-delete-permanent-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("notes")).unwrap();
        let file = root.join("notes").join("draft.md");
        File::create(&file).unwrap();

        delete_path(&file).unwrap();
        assert!(!file.exists());
        assert!(!root.join(".trash").exists());

        delete_path(&root.join("notes")).unwrap();
        assert!(!root.join("notes").exists());

        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn trash_path_avoids_collision_with_an_existing_trashed_entry() {
        let root = std::env::temp_dir().join(format!(
            "leotheca-test-trash-collide-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        fs::create_dir_all(root.join(".trash")).unwrap();
        File::create(root.join(".trash").join("dup.md")).unwrap();
        File::create(root.join("dup.md")).unwrap();

        trash_path_core(
            root.to_string_lossy().to_string(),
            root.join("dup.md").to_string_lossy().to_string(),
        )
        .unwrap();

        assert!(!root.join("dup.md").exists());
        let trashed: Vec<_> = fs::read_dir(root.join(".trash")).unwrap().collect();
        assert_eq!(
            trashed.len(),
            2,
            "original plus the newly trashed, timestamp-prefixed copy"
        );
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn workspace_stats_counts_notes_images_and_visible_folders() {
        let root = std::env::temp_dir().join(format!("leotheca-test-stats-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("notes")).unwrap();
        fs::create_dir_all(root.join(".leotheca")).unwrap();
        fs::write(root.join("first.md"), "one\ntwo\n").unwrap();
        fs::write(root.join("notes").join("second.MD"), "three").unwrap();
        File::create(root.join("notes").join("image.PNG")).unwrap();
        File::create(root.join(".leotheca").join("ignored.md")).unwrap();

        let stats = workspace_stats_core(&root).unwrap();

        assert_eq!(stats.folder_count, 1);
        assert_eq!(stats.note_count, 2);
        assert_eq!(stats.image_count, 1);
        assert_eq!(stats.average_lines_per_note, 1.5);
        assert!(stats.oldest_note_date.is_some());
        assert!(stats.newest_note_date.is_some());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn workspace_stats_skips_unreadable_note_content_without_failing_the_whole_computation() {
        let root = std::env::temp_dir().join(format!(
            "leotheca-test-stats-unreadable-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("good.md"), "one\ntwo\nthree\n").unwrap();
        fs::write(root.join("bad.md"), [0xff, 0xfe, 0xfd]).unwrap();

        let stats = workspace_stats_core(&root).unwrap();

        assert_eq!(
            stats.note_count, 2,
            "the unreadable file still counts as a note"
        );
        assert_eq!(
            stats.average_lines_per_note, 1.5,
            "3 lines from the readable file, averaged over both notes"
        );
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn find_markdown_files_collects_md_files_recursively_and_skips_others() {
        let root =
            std::env::temp_dir().join(format!("leotheca-test-findmd-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("notes")).unwrap();
        fs::create_dir_all(root.join(".leotheca")).unwrap();
        fs::write(root.join("a.md"), "a").unwrap();
        fs::write(root.join("notes").join("b.MD"), "b").unwrap();
        fs::write(root.join("notes").join("c.txt"), "not markdown").unwrap();
        File::create(root.join(".leotheca").join("ignored.md")).unwrap();
        File::create(root.join(".hidden.md")).unwrap();

        let files = find_markdown_files_core(&root).unwrap();
        let mut names: Vec<_> = files.iter().map(|f| f.name.clone()).collect();
        names.sort();

        assert_eq!(
            names,
            vec!["a.md", "b.MD"],
            "only .md files outside hidden directories, case-insensitively"
        );
        assert!(files.iter().all(|f| !f.is_dir));
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn find_markdown_files_reports_each_file_size_from_the_same_metadata_call_as_mtime() {
        let root =
            std::env::temp_dir().join(format!("leotheca-test-findmd-size-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("a.md"), "hello").unwrap();
        fs::write(
            root.join("b.md"),
            "a much longer body of text than a.md has",
        )
        .unwrap();

        let files = find_markdown_files_core(&root).unwrap();
        let a = files.iter().find(|f| f.name == "a.md").unwrap();
        let b = files.iter().find(|f| f.name == "b.md").unwrap();

        assert_eq!(
            a.size,
            Some(5),
            "size must be populated (audit follow-up F-012's link-index cache identity needs it alongside mtime)"
        );
        assert_eq!(b.size, Some(40));
        assert!(
            a.mtime.is_some(),
            "mtime must still be populated alongside size"
        );
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn find_all_files_collects_every_extension_but_still_skips_hidden_entries() {
        let root =
            std::env::temp_dir().join(format!("leotheca-test-findall-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("notes")).unwrap();
        fs::create_dir_all(root.join(".leotheca")).unwrap();
        fs::write(root.join("a.md"), "a").unwrap();
        fs::write(root.join("notes").join("photo.png"), "not really a png").unwrap();
        fs::write(root.join("notes").join("c.txt"), "plain text").unwrap();
        File::create(root.join(".leotheca").join("ignored.md")).unwrap();
        File::create(root.join(".hidden.md")).unwrap();

        let files = find_all_files_core(&root).unwrap();
        let mut names: Vec<_> = files.iter().map(|f| f.name.clone()).collect();
        names.sort();

        assert_eq!(
            names,
            vec!["a.md", "c.txt", "photo.png"],
            "every extension outside hidden directories, unlike find_markdown_files"
        );
        assert!(files.iter().all(|f| !f.is_dir));
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    #[cfg(unix)]
    fn find_all_files_stops_at_a_bounded_depth_instead_of_recursing_forever_through_a_symlink_cycle(
    ) {
        let root = std::env::temp_dir().join(format!(
            "leotheca-test-findall-cycle-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("a.md"), "a").unwrap();
        std::os::unix::fs::symlink(&root, root.join("loop")).unwrap();

        let files = find_all_files_core(&root).unwrap();

        assert!(
            !files.is_empty(),
            "the walk should have found a.md at least once"
        );
        assert!(
            files.len() <= MAX_WALK_DEPTH + 2,
            "MAX_WALK_DEPTH should cap how many times a.md is rediscovered through the cycle \
             (plus at most one misclassified \"loop\" pseudo-file at the OS's own ELOOP boundary), got {}",
            files.len()
        );

        fs::remove_file(root.join("loop")).unwrap();
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn find_all_entries_includes_directories_even_when_empty() {
        let root = std::env::temp_dir().join(format!(
            "leotheca-test-findallentries-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("notes")).unwrap();
        fs::create_dir_all(root.join("empty")).unwrap();
        fs::create_dir_all(root.join(".leotheca")).unwrap();
        fs::write(root.join("a.md"), "a").unwrap();
        fs::write(root.join("notes").join("b.md"), "b").unwrap();
        File::create(root.join(".leotheca").join("ignored.md")).unwrap();
        File::create(root.join(".hidden.md")).unwrap();

        let entries = find_all_entries_core(&root).unwrap();
        let mut names: Vec<_> = entries.iter().map(|f| f.name.clone()).collect();
        names.sort();

        assert_eq!(
            names,
            vec!["a.md", "b.md", "empty", "notes"],
            "both files and directories, including one with nothing inside it, outside hidden directories"
        );
        let empty_entry = entries.iter().find(|e| e.name == "empty").unwrap();
        assert!(empty_entry.is_dir);
        assert!(
            empty_entry.mtime.is_none(),
            "mtime is only meaningful for files, same as list_dir"
        );
        let notes_entry = entries.iter().find(|e| e.name == "notes").unwrap();
        assert!(notes_entry.is_dir);
        let a_entry = entries.iter().find(|e| e.name == "a.md").unwrap();
        assert!(!a_entry.is_dir);
        assert!(a_entry.mtime.is_some());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    #[cfg(unix)]
    fn find_all_entries_stops_at_a_bounded_depth_instead_of_recursing_forever_through_a_symlink_cycle(
    ) {
        let root = std::env::temp_dir().join(format!(
            "leotheca-test-findallentries-cycle-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("a.md"), "a").unwrap();
        std::os::unix::fs::symlink(&root, root.join("loop")).unwrap();

        let entries = find_all_entries_core(&root).unwrap();

        assert!(
            !entries.is_empty(),
            "the walk should have found a.md and loop at least once"
        );
        assert!(
            entries.len() <= (MAX_WALK_DEPTH + 2) * 2,
            "MAX_WALK_DEPTH should cap how many times a.md and loop are rediscovered through the cycle \
             (same +2 slack as find_all_files's own version of this test, for the OS's own ELOOP boundary), got {}",
            entries.len()
        );

        fs::remove_file(root.join("loop")).unwrap();
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn find_markdown_files_reports_a_real_mtime_for_every_file() {
        let root =
            std::env::temp_dir().join(format!("leotheca-test-findmd-mtime-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("a.md"), "a").unwrap();

        let files = find_markdown_files_core(&root).unwrap();

        assert_eq!(files.len(), 1);
        assert!(files[0].mtime.is_some());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn find_all_files_reports_a_real_size_for_every_file() {
        let root =
            std::env::temp_dir().join(format!("leotheca-test-findall-size-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("a.md"), "twelve bytes").unwrap();

        let files = find_all_files_core(&root).unwrap();

        assert_eq!(files.len(), 1);
        assert_eq!(
            files[0].size,
            Some(12),
            "size should be the real byte length, for runSearch's content-read batching"
        );
        assert!(
            files[0].mtime.is_some(),
            "size shouldn't come at the cost of losing mtime"
        );
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn find_markdown_files_returns_an_empty_list_for_a_workspace_with_no_notes() {
        let root =
            std::env::temp_dir().join(format!("leotheca-test-findmd-empty-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("not-a-note.txt"), "x").unwrap();

        let files = find_markdown_files_core(&root).unwrap();

        assert!(files.is_empty());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    #[cfg(unix)]
    fn find_markdown_files_stops_at_a_bounded_depth_instead_of_recursing_forever_through_a_symlink_cycle(
    ) {
        let root =
            std::env::temp_dir().join(format!("leotheca-test-findmd-cycle-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("a.md"), "a").unwrap();
        std::os::unix::fs::symlink(&root, root.join("loop")).unwrap();

        let files = find_markdown_files_core(&root).unwrap();

        assert!(
            !files.is_empty(),
            "the walk should have found a.md at least once"
        );
        assert!(
            files.len() <= MAX_WALK_DEPTH + 1,
            "MAX_WALK_DEPTH should cap how many times a.md is rediscovered through the cycle, got {}",
            files.len()
        );

        fs::remove_file(root.join("loop")).unwrap();
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    #[cfg(unix)]
    fn workspace_stats_stops_at_a_bounded_depth_instead_of_recursing_forever_through_a_symlink_cycle(
    ) {
        let root =
            std::env::temp_dir().join(format!("leotheca-test-stats-cycle-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        std::os::unix::fs::symlink(&root, root.join("loop")).unwrap();

        let stats = workspace_stats_core(&root).unwrap();

        assert!(
            stats.folder_count > 0,
            "the walk should have descended at least once"
        );
        assert!(
            stats.folder_count <= MAX_WALK_DEPTH + 1,
            "MAX_WALK_DEPTH should cap this walk even if the OS's own symlink-loop \
             protection doesn't kick in first, got {}",
            stats.folder_count
        );

        fs::remove_file(root.join("loop")).unwrap();
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    #[cfg(unix)]
    fn read_traversals_do_not_follow_a_directory_symlink_escaping_the_workspace() {
        let root = std::env::temp_dir().join(format!(
            "leotheca-test-readside-escape-{}",
            std::process::id()
        ));
        let outside = std::env::temp_dir().join(format!(
            "leotheca-test-readside-escape-outside-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&outside);
        fs::create_dir_all(&root).unwrap();
        fs::create_dir_all(&outside).unwrap();
        fs::write(root.join("a.md"), "a").unwrap();
        fs::write(outside.join("secret.md"), "TOP SECRET").unwrap();
        std::os::unix::fs::symlink(&outside, root.join("escape")).unwrap();

        let markdown_files = find_markdown_files_core(&root).unwrap();
        assert!(
            markdown_files.iter().all(|f| f.name != "secret.md"),
            "find_markdown_files must not walk through a symlink escaping the workspace"
        );

        let all_files = find_all_files_core(&root).unwrap();
        assert!(
            all_files.iter().all(|f| f.name != "secret.md"),
            "find_all_files must not walk through a symlink escaping the workspace"
        );

        let all_entries = find_all_entries_core(&root).unwrap();
        assert!(
            all_entries.iter().all(|e| e.name != "secret.md"),
            "find_all_entries must not walk through a symlink escaping the workspace"
        );
        assert!(
            all_entries.iter().all(|e| e.name != "escape"),
            "the escaping symlink itself must not be surfaced as a browsable entry"
        );

        let stats = workspace_stats_core(&root).unwrap();
        assert_eq!(
            stats.note_count, 1,
            "workspace_stats must not count the note reachable only through the escaping symlink"
        );
        assert_eq!(
            stats.folder_count, 0,
            "workspace_stats must not count the escaping symlink itself as a folder"
        );

        fs::remove_file(root.join("escape")).unwrap();
        fs::remove_dir_all(&root).unwrap();
        fs::remove_dir_all(&outside).unwrap();
    }

    #[test]
    #[cfg(unix)]
    fn list_dir_does_not_surface_a_symlink_escaping_the_workspace() {
        let root = std::env::temp_dir().join(format!(
            "leotheca-test-listdir-escape-{}",
            std::process::id()
        ));
        let outside = std::env::temp_dir().join(format!(
            "leotheca-test-listdir-escape-outside-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&outside);
        fs::create_dir_all(&root).unwrap();
        fs::create_dir_all(&outside).unwrap();
        fs::write(root.join("a.md"), "a").unwrap();
        fs::write(outside.join("secret.md"), "TOP SECRET").unwrap();
        std::os::unix::fs::symlink(&outside, root.join("escape-dir")).unwrap();
        std::os::unix::fs::symlink(outside.join("secret.md"), root.join("escape-file.md")).unwrap();

        let entries = list_dir_core(
            root.to_string_lossy().to_string(),
            root.to_string_lossy().to_string(),
        )
        .unwrap();

        assert_eq!(
            entries.iter().map(|e| e.name.as_str()).collect::<Vec<_>>(),
            vec!["a.md"],
            "an escaping directory symlink and an escaping file symlink must both be skipped, \
             leaving only the real, contained file"
        );

        fs::remove_file(root.join("escape-dir")).unwrap();
        fs::remove_file(root.join("escape-file.md")).unwrap();
        fs::remove_dir_all(&root).unwrap();
        fs::remove_dir_all(&outside).unwrap();
    }

    #[test]
    #[cfg(unix)]
    fn list_dir_rejects_a_target_that_is_itself_a_symlink_escaping_the_workspace() {
        let root = std::env::temp_dir().join(format!(
            "leotheca-test-listdir-escape-target-{}",
            std::process::id()
        ));
        let outside = std::env::temp_dir().join(format!(
            "leotheca-test-listdir-escape-target-outside-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&outside);
        fs::create_dir_all(&root).unwrap();
        fs::create_dir_all(&outside).unwrap();
        fs::write(outside.join("secret.md"), "TOP SECRET").unwrap();
        std::os::unix::fs::symlink(&outside, root.join("escape-dir")).unwrap();

        let result = list_dir_core(
            root.join("escape-dir").to_string_lossy().to_string(),
            root.to_string_lossy().to_string(),
        );

        assert!(
            result.is_err(),
            "list_dir must refuse to read a target resolving outside the workspace root, \
             not just omit it from its parent's listing"
        );

        fs::remove_file(root.join("escape-dir")).unwrap();
        fs::remove_dir_all(&root).unwrap();
        fs::remove_dir_all(&outside).unwrap();
    }

    fn make_workspace(name: &str) -> PathBuf {
        let root =
            std::env::temp_dir().join(format!("leotheca-test-f004-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        root
    }

    #[test]
    fn resolve_within_workspace_rejects_an_empty_path() {
        let root = make_workspace("empty");
        assert!(resolve_within_workspace(&root.to_string_lossy(), "").is_err());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn resolve_within_workspace_rejects_an_absolute_relative_path() {
        let root = make_workspace("absolute");
        let err = resolve_within_workspace(&root.to_string_lossy(), "/etc/passwd").unwrap_err();
        assert!(err.contains("absolute"), "unexpected error: {err}");
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn resolve_within_workspace_rejects_lexical_parent_traversal() {
        let root = make_workspace("traversal");
        fs::write(root.join("note.md"), "hi").unwrap();
        let err = resolve_within_workspace(&root.to_string_lossy(), "../outside.md").unwrap_err();
        assert!(err.contains(".."), "unexpected error: {err}");
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn resolve_within_workspace_rejects_traversal_hidden_in_the_middle_of_the_path() {
        let root = make_workspace("mid-traversal");
        fs::create_dir_all(root.join("notes")).unwrap();
        let err = resolve_within_workspace(&root.to_string_lossy(), "notes/../../outside.md")
            .unwrap_err();
        assert!(err.contains(".."), "unexpected error: {err}");
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn resolve_within_workspace_accepts_a_not_yet_existing_nested_path() {
        let root = make_workspace("new-nested");
        let resolved =
            resolve_within_workspace(&root.to_string_lossy(), "folder/sub/new-note.md").unwrap();
        let canonical_root = fs::canonicalize(&root).unwrap();
        assert_eq!(resolved, canonical_root.join("folder/sub/new-note.md"));
        assert!(!root.join("folder").exists());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn resolve_within_workspace_accepts_an_existing_nested_file() {
        let root = make_workspace("existing-nested");
        fs::create_dir_all(root.join("folder")).unwrap();
        fs::write(root.join("folder/note.md"), "hi").unwrap();
        let resolved = resolve_within_workspace(&root.to_string_lossy(), "folder/note.md").unwrap();
        let canonical_root = fs::canonicalize(&root).unwrap();
        assert_eq!(resolved, canonical_root.join("folder/note.md"));
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn resolve_within_workspace_rejects_a_sibling_directory_that_merely_shares_a_name_prefix() {
        let parent = std::env::temp_dir().join(format!(
            "leotheca-test-f004-prefix-parent-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&parent);
        let root = parent.join("vault");
        let evil = parent.join("vault-evil");
        fs::create_dir_all(&root).unwrap();
        fs::create_dir_all(&evil).unwrap();
        fs::write(evil.join("secret.md"), "top secret").unwrap();
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(&evil, root.join("escape")).unwrap();
            let err =
                resolve_within_workspace(&root.to_string_lossy(), "escape/secret.md").unwrap_err();
            assert!(err.contains("outside"), "unexpected error: {err}");
        }
        fs::remove_dir_all(&parent).unwrap();
    }

    #[test]
    #[cfg(unix)]
    fn resolve_within_workspace_rejects_a_symlinked_parent_directory_escaping_the_workspace() {
        let root = make_workspace("symlink-parent");
        let outside = std::env::temp_dir().join(format!(
            "leotheca-test-f004-symlink-parent-outside-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&outside);
        fs::create_dir_all(&outside).unwrap();
        std::os::unix::fs::symlink(&outside, root.join("escape")).unwrap();

        let err = resolve_within_workspace(&root.to_string_lossy(), "escape/note.md").unwrap_err();
        assert!(err.contains("outside"), "unexpected error: {err}");

        fs::remove_dir_all(&root).unwrap();
        fs::remove_dir_all(&outside).unwrap();
    }

    #[test]
    #[cfg(unix)]
    fn resolve_within_workspace_rejects_a_symlink_at_the_exact_target_escaping_the_workspace() {
        let root = make_workspace("symlink-target");
        let outside_file = std::env::temp_dir().join(format!(
            "leotheca-test-f004-symlink-target-outside-{}.md",
            std::process::id()
        ));
        fs::write(&outside_file, "outside content").unwrap();
        std::os::unix::fs::symlink(&outside_file, root.join("note.md")).unwrap();

        let err = resolve_within_workspace(&root.to_string_lossy(), "note.md").unwrap_err();
        assert!(err.contains("outside"), "unexpected error: {err}");

        fs::remove_dir_all(&root).unwrap();
        fs::remove_file(&outside_file).unwrap();
    }

    #[test]
    #[cfg(unix)]
    fn resolve_within_workspace_rejects_a_dangling_symlink_at_the_exact_target() {
        let root = make_workspace("dangling-symlink");
        let nonexistent = root.join("this-does-not-exist.md");
        std::os::unix::fs::symlink(&nonexistent, root.join("note.md")).unwrap();

        assert!(resolve_within_workspace(&root.to_string_lossy(), "note.md").is_err());

        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    #[cfg(unix)]
    fn resolve_within_workspace_allows_a_symlink_that_stays_inside_the_workspace() {
        let root = make_workspace("symlink-internal");
        fs::create_dir_all(root.join("real")).unwrap();
        fs::write(root.join("real/note.md"), "hi").unwrap();
        std::os::unix::fs::symlink(root.join("real/note.md"), root.join("linked.md")).unwrap();

        let resolved = resolve_within_workspace(&root.to_string_lossy(), "linked.md").unwrap();
        let canonical_root = fs::canonicalize(&root).unwrap();
        assert_eq!(resolved, canonical_root.join("real/note.md"));

        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn write_workspace_text_file_writes_within_the_workspace_and_creates_missing_directories() {
        let root = make_workspace("write-ok");
        write_workspace_text_file_core(
            root.to_string_lossy().to_string(),
            "notes/new/hello.md".to_string(),
            "# Hello".to_string(),
        )
        .unwrap();
        assert_eq!(
            fs::read_to_string(root.join("notes/new/hello.md")).unwrap(),
            "# Hello"
        );
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn write_workspace_text_file_rejects_traversal_and_writes_nothing() {
        let root = make_workspace("write-traversal");
        let result = write_workspace_text_file_core(
            root.to_string_lossy().to_string(),
            "../escape.md".to_string(),
            "malicious".to_string(),
        );
        assert!(result.is_err());
        let outside = root.parent().unwrap().join("escape.md");
        assert!(
            !outside.exists(),
            "a rejected write must not touch the filesystem at all"
        );
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn write_workspace_binary_file_rejects_an_absolute_path() {
        let root = make_workspace("write-binary-absolute");
        let result = write_workspace_binary_file_core(
            root.to_string_lossy().to_string(),
            "/tmp/should-not-be-written.bin".to_string(),
            vec![1, 2, 3],
        );
        assert!(result.is_err());
        assert!(!Path::new("/tmp/should-not-be-written.bin").exists());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn create_workspace_dir_creates_nested_directories_within_the_workspace() {
        let root = make_workspace("create-dir-ok");
        create_workspace_dir_core(root.to_string_lossy().to_string(), "a/b/c".to_string()).unwrap();
        assert!(root.join("a/b/c").is_dir());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn create_workspace_dir_rejects_traversal() {
        let root = make_workspace("create-dir-traversal");
        let result =
            create_workspace_dir_core(root.to_string_lossy().to_string(), "../evil".to_string());
        assert!(result.is_err());
        assert!(!root.parent().unwrap().join("evil").exists());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn rename_workspace_path_moves_a_file_within_the_workspace() {
        let root = make_workspace("rename-ok");
        fs::write(root.join("old.md"), "content").unwrap();
        rename_workspace_path_core(
            root.to_string_lossy().to_string(),
            "old.md".to_string(),
            "renamed/new.md".to_string(),
        )
        .unwrap();
        assert!(!root.join("old.md").exists());
        assert_eq!(
            fs::read_to_string(root.join("renamed/new.md")).unwrap(),
            "content"
        );
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn rename_workspace_path_rejects_a_destination_that_escapes_the_workspace() {
        let root = make_workspace("rename-traversal");
        fs::write(root.join("old.md"), "content").unwrap();
        let result = rename_workspace_path_core(
            root.to_string_lossy().to_string(),
            "old.md".to_string(),
            "../escaped.md".to_string(),
        );
        assert!(result.is_err());
        assert!(
            root.join("old.md").exists(),
            "the source must be untouched on rejection"
        );
        assert!(!root.parent().unwrap().join("escaped.md").exists());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn delete_workspace_path_permanent_removes_a_contained_file() {
        let root = make_workspace("delete-ok");
        fs::write(root.join("gone.md"), "bye").unwrap();
        delete_workspace_path_permanent_core(
            root.to_string_lossy().to_string(),
            "gone.md".to_string(),
        )
        .unwrap();
        assert!(!root.join("gone.md").exists());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn delete_workspace_path_permanent_rejects_traversal_and_deletes_nothing() {
        let root = make_workspace("delete-traversal");
        let sibling = root.parent().unwrap().join(format!(
            "leotheca-test-f004-delete-traversal-victim-{}",
            std::process::id()
        ));
        fs::write(&sibling, "do not delete me").unwrap();
        let relative = format!("../{}", sibling.file_name().unwrap().to_string_lossy());
        let result =
            delete_workspace_path_permanent_core(root.to_string_lossy().to_string(), relative);
        assert!(result.is_err());
        assert!(
            sibling.exists(),
            "a rejected delete must not touch the filesystem"
        );
        fs::remove_dir_all(&root).unwrap();
        fs::remove_file(&sibling).unwrap();
    }

    #[test]
    #[cfg(unix)]
    fn trash_path_rejects_a_symlinked_target_escaping_the_workspace() {
        let root = make_workspace("trash-symlink-escape");
        let outside_file = std::env::temp_dir().join(format!(
            "leotheca-test-f004-trash-symlink-outside-{}.md",
            std::process::id()
        ));
        fs::write(&outside_file, "outside content").unwrap();
        let link = root.join("note.md");
        std::os::unix::fs::symlink(&outside_file, &link).unwrap();

        let result = trash_path_core(
            root.to_string_lossy().to_string(),
            link.to_string_lossy().to_string(),
        );

        assert!(result.is_err());
        assert!(
            outside_file.exists(),
            "a rejected trash must not move the real file it points to"
        );
        fs::remove_dir_all(&root).unwrap();
        fs::remove_file(&outside_file).unwrap();
    }

    #[test]
    fn trash_path_still_moves_an_ordinary_contained_file() {
        let root = make_workspace("trash-ok");
        fs::write(root.join("note.md"), "content").unwrap();
        trash_path_core(
            root.to_string_lossy().to_string(),
            root.join("note.md").to_string_lossy().to_string(),
        )
        .unwrap();
        assert!(!root.join("note.md").exists());
        assert!(root.join(".trash/note.md").exists());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_failed_write_removes_its_temp_file_and_keeps_the_target() {
        let base = make_workspace("atomicwrite-failed-fill");
        let target = base.join("note.md");
        fs::write(&target, "old").unwrap();
        let temp_path = temp_file_path(&target, 1, 2, 3).unwrap();

        let result = replace_through_temp_file(&temp_path, &target, |file| {
            file.write_all(b"partial")?;
            Err(io::Error::other("disk full"))
        });

        assert!(result.is_err());
        assert!(!temp_path.exists());
        assert_eq!(fs::read_to_string(&target).unwrap(), "old");
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn the_export_dialog_command_is_async() {
        fn is_async<R: std::future::Future>(_: fn(String, String, tauri::AppHandle) -> R) {}
        is_async(export_text_file_via_dialog);
    }

    fn check_then_write(workspace: &Path, target: &Path) -> Result<(), String> {
        check_unscoped_path_allowed(target, Some(workspace), None)?;
        write_unscoped_file(target, b"escaped")
    }

    #[test]
    fn the_unscoped_gate_refuses_parent_segments_behind_a_missing_directory() {
        let base = make_workspace("dotdot-gate");
        let workspace = base.join("workspace");
        fs::create_dir_all(&workspace).unwrap();

        let escape = workspace.join("zz/../../escaped/x.txt");
        let result = check_then_write(&workspace, &escape);

        assert!(result.is_err(), "{result:?}");
        assert!(!base.join("escaped").exists());
        assert!(!workspace.join("zz").exists());
        assert!(!workspace.join("escaped").exists());
        fs::remove_dir_all(&base).unwrap();
    }

    #[cfg(unix)]
    fn workspace_with_internal_link(name: &str) -> PathBuf {
        let root = make_workspace(name);
        fs::create_dir_all(root.join("notes")).unwrap();
        fs::write(root.join("notes/real.md"), "real").unwrap();
        std::os::unix::fs::symlink(root.join("notes/real.md"), root.join("link.md")).unwrap();
        root
    }

    #[cfg(unix)]
    fn assert_target_kept_and_link_gone(root: &Path) {
        assert_eq!(
            fs::read_to_string(root.join("notes/real.md")).unwrap(),
            "real"
        );
        assert!(fs::symlink_metadata(root.join("link.md")).is_err());
    }

    #[test]
    #[cfg(unix)]
    fn trash_path_trashes_an_internal_symlink_and_not_its_target() {
        let root = workspace_with_internal_link("trash-link");

        trash_path_core(
            root.to_string_lossy().to_string(),
            root.join("link.md").to_string_lossy().to_string(),
        )
        .unwrap();

        assert_target_kept_and_link_gone(&root);
        assert!(fs::symlink_metadata(root.join(".trash/link.md"))
            .unwrap()
            .file_type()
            .is_symlink());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    #[cfg(unix)]
    fn rename_workspace_path_renames_an_internal_symlink_and_not_its_target() {
        let root = workspace_with_internal_link("rename-link");

        rename_workspace_path_core(
            root.to_string_lossy().to_string(),
            "link.md".to_string(),
            "moved.md".to_string(),
        )
        .unwrap();

        assert_target_kept_and_link_gone(&root);
        assert!(fs::symlink_metadata(root.join("moved.md"))
            .unwrap()
            .file_type()
            .is_symlink());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    #[cfg(unix)]
    fn delete_workspace_path_permanent_deletes_an_internal_symlink_and_not_its_target() {
        let root = workspace_with_internal_link("delete-link");

        delete_workspace_path_permanent_core(
            root.to_string_lossy().to_string(),
            "link.md".to_string(),
        )
        .unwrap();

        assert_target_kept_and_link_gone(&root);
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn delete_and_rename_refuse_the_workspace_root_itself() {
        let root = make_workspace("root-refusal");
        fs::write(root.join("note.md"), "keep").unwrap();
        let root_string = root.to_string_lossy().to_string();

        for spelling in [".", "./"] {
            assert!(delete_workspace_path_permanent_core(
                root_string.clone(),
                spelling.to_string()
            )
            .is_err());
            assert!(rename_workspace_path_core(
                root_string.clone(),
                spelling.to_string(),
                "elsewhere".to_string()
            )
            .is_err());
        }

        assert!(root.join("note.md").exists());
        fs::remove_dir_all(&root).unwrap();
    }

    #[cfg(unix)]
    fn assert_trash_refused_through_link(name: &str, link_path: &str) {
        let base = make_workspace(name);
        let workspace = base.join("workspace");
        let outside = base.join("outside");
        fs::create_dir_all(workspace.join("notes")).unwrap();
        fs::create_dir_all(&outside).unwrap();
        fs::write(workspace.join("notes/a.md"), "keep").unwrap();
        if let Some(parent) = workspace.join(link_path).parent() {
            fs::create_dir_all(parent).unwrap();
        }
        std::os::unix::fs::symlink(&outside, workspace.join(link_path)).unwrap();

        let result = trash_path_core(
            workspace.to_string_lossy().to_string(),
            workspace.join("notes/a.md").to_string_lossy().to_string(),
        );

        assert!(result.is_err(), "{result:?}");
        assert!(workspace.join("notes/a.md").exists());
        assert_eq!(fs::read_dir(&outside).unwrap().count(), 0);
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    #[cfg(unix)]
    fn trash_path_refuses_a_dot_trash_that_links_outside_the_workspace() {
        assert_trash_refused_through_link("trash-dir-escape", ".trash");
    }

    #[test]
    #[cfg(unix)]
    fn trash_path_refuses_a_folder_inside_dot_trash_that_links_outside_the_workspace() {
        assert_trash_refused_through_link("trash-subdir-escape", ".trash/notes");
    }

    #[test]
    #[cfg(unix)]
    fn write_file_atomically_keeps_the_permissions_of_the_replaced_file() {
        use std::os::unix::fs::PermissionsExt;
        let base = make_workspace("atomicwrite-mode");
        let target = base.join("note.md");
        fs::write(&target, "old").unwrap();
        fs::set_permissions(&target, fs::Permissions::from_mode(0o600)).unwrap();

        write_file_atomically(&target, b"new").unwrap();

        let mode = fs::metadata(&target).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o600);
        assert_eq!(fs::read(&target).unwrap(), b"new");
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    #[cfg(unix)]
    fn dialog_export_preserves_an_existing_link() {
        let root = workspace_with_internal_link("export-link");
        let link = root.join("link.md");
        write_dialog_export(&link, "html").unwrap();
        assert!(link.is_symlink());
        assert_eq!(fs::read(root.join("notes/real.md")).unwrap(), b"html");
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    #[cfg(unix)]
    fn write_file_atomically_updates_the_target_of_a_symlinked_destination() {
        let root = workspace_with_internal_link("atomicwrite-link");

        let roots = UnscopedRoots {
            workspace: Some(root.clone()),
            config_dir: None,
        };
        let destination = roots.save_target(&root.join("link.md")).unwrap();
        assert_eq!(
            destination,
            fs::canonicalize(root.join("notes/real.md")).unwrap()
        );
        assert!(write_file_atomically(&root.join("link.md"), b"unresolved").is_err());
        write_file_atomically(&destination, b"updated").unwrap();

        assert!(fs::symlink_metadata(root.join("link.md"))
            .unwrap()
            .file_type()
            .is_symlink());
        assert_eq!(
            fs::read_to_string(root.join("notes/real.md")).unwrap(),
            "updated"
        );
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn write_file_atomically_saves_a_file_whose_name_is_near_the_length_limit() {
        let base = make_workspace("atomicwrite-longname");
        for name in [
            format!("{}.md", "a".repeat(250)),
            format!("{}.md", "\u{e9}".repeat(126)),
        ] {
            let target = base.join(name);
            write_file_atomically(&target, b"long").unwrap();
            assert_eq!(fs::read(&target).unwrap(), b"long");
        }
        fs::remove_dir_all(&base).unwrap();
    }

    fn walked_note_counts(root: &Path) -> [usize; 4] {
        [
            find_markdown_files_core(root).unwrap().len(),
            find_all_files_core(root).unwrap().len(),
            find_all_entries_core(root)
                .unwrap()
                .iter()
                .filter(|entry| !entry.is_dir)
                .count(),
            workspace_stats_core(root).unwrap().note_count,
        ]
    }

    #[test]
    #[cfg(unix)]
    fn walkers_do_not_descend_into_a_symlinked_directory() {
        let root = make_workspace("walk-dirlink");
        fs::create_dir_all(root.join("real")).unwrap();
        fs::write(root.join("real/a.md"), "a").unwrap();
        std::os::unix::fs::symlink(root.join("real"), root.join("alias")).unwrap();

        assert_eq!(walked_note_counts(&root), [1, 1, 1, 1]);
        assert!(find_all_entries_core(&root)
            .unwrap()
            .iter()
            .any(|entry| entry.name == "alias" && entry.is_dir));
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    #[cfg(unix)]
    fn walkers_skip_an_unreadable_subdirectory_instead_of_failing() {
        use std::os::unix::fs::PermissionsExt;
        let root = make_workspace("walk-eacces");
        let locked = root.join("locked");
        fs::create_dir_all(&locked).unwrap();
        fs::write(root.join("a.md"), "a").unwrap();
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o000)).unwrap();

        let counts = std::panic::catch_unwind(|| walked_note_counts(&root));

        fs::set_permissions(&locked, fs::Permissions::from_mode(0o755)).unwrap();
        fs::remove_dir_all(&root).unwrap();
        assert_eq!(counts.unwrap(), [1, 1, 1, 1]);
    }
}

#[cfg(test)]
pub(crate) fn mock_app_with_active_root(
    active: Option<&Path>,
) -> tauri::App<tauri::test::MockRuntime> {
    let app = tauri::test::mock_builder()
        .manage(ActiveWorkspaceRoot::default())
        .build(tauri::generate_context!())
        .expect("failed to build mock app");
    *app.state::<ActiveWorkspaceRoot>().0.lock().unwrap() = active.map(Path::to_path_buf);
    app
}

#[cfg(test)]
mod active_root_binding_tests {
    use super::*;

    fn dir(name: &str) -> PathBuf {
        let root =
            std::env::temp_dir().join(format!("leotheca-test-f1-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        root
    }

    fn s(path: &Path) -> String {
        path.to_string_lossy().to_string()
    }

    fn two_roots(name: &str) -> (PathBuf, PathBuf) {
        (
            dir(&format!("{name}-active")),
            dir(&format!("{name}-other")),
        )
    }

    fn cleanup(roots: &[&PathBuf]) {
        for root in roots {
            let _ = fs::remove_dir_all(root);
        }
    }

    #[test]
    fn write_workspace_text_file_refuses_a_root_that_is_not_active() {
        let (active, other) = two_roots("write-text");
        let app = mock_app_with_active_root(Some(&active));
        let result = write_workspace_text_file(
            s(&other),
            "x.md".to_string(),
            "evil".to_string(),
            app.state::<ActiveWorkspaceRoot>(),
        );
        assert!(result.is_err(), "{result:?}");
        assert!(!other.join("x.md").exists());
        cleanup(&[&active, &other]);
    }

    #[test]
    fn write_workspace_binary_file_refuses_a_root_that_is_not_active() {
        let (active, other) = two_roots("write-bin");
        let app = mock_app_with_active_root(Some(&active));
        let result = write_workspace_binary_file(
            s(&other),
            "x.bin".to_string(),
            vec![1, 2, 3],
            app.state::<ActiveWorkspaceRoot>(),
        );
        assert!(result.is_err(), "{result:?}");
        assert!(!other.join("x.bin").exists());
        cleanup(&[&active, &other]);
    }

    #[test]
    fn create_workspace_dir_refuses_a_root_that_is_not_active() {
        let (active, other) = two_roots("mkdir");
        let app = mock_app_with_active_root(Some(&active));
        let result = create_workspace_dir(
            s(&other),
            "made".to_string(),
            app.state::<ActiveWorkspaceRoot>(),
        );
        assert!(result.is_err(), "{result:?}");
        assert!(!other.join("made").exists());
        cleanup(&[&active, &other]);
    }

    #[test]
    fn rename_workspace_path_refuses_a_root_that_is_not_active() {
        let (active, other) = two_roots("rename");
        fs::write(other.join("a.md"), "keep").unwrap();
        let app = mock_app_with_active_root(Some(&active));
        let result = rename_workspace_path(
            s(&other),
            "a.md".to_string(),
            "b.md".to_string(),
            app.state::<ActiveWorkspaceRoot>(),
        );
        assert!(result.is_err(), "{result:?}");
        assert!(other.join("a.md").exists());
        assert!(!other.join("b.md").exists());
        cleanup(&[&active, &other]);
    }

    #[test]
    fn delete_workspace_path_permanent_refuses_a_root_that_is_not_active() {
        let (active, other) = two_roots("delete");
        fs::write(other.join("keep.md"), "keep").unwrap();
        let app = mock_app_with_active_root(Some(&active));
        let result = delete_workspace_path_permanent(
            s(&other),
            "keep.md".to_string(),
            app.state::<ActiveWorkspaceRoot>(),
        );
        assert!(result.is_err(), "{result:?}");
        assert!(other.join("keep.md").exists());
        cleanup(&[&active, &other]);
    }

    #[test]
    fn trash_path_refuses_a_root_that_is_not_active() {
        let (active, other) = two_roots("trash");
        fs::write(other.join("note.md"), "keep").unwrap();
        let app = mock_app_with_active_root(Some(&active));
        let result = trash_path(
            s(&other),
            s(&other.join("note.md")),
            app.state::<ActiveWorkspaceRoot>(),
        );
        assert!(result.is_err(), "{result:?}");
        assert!(other.join("note.md").exists());
        assert!(!other.join(".trash").exists());
        cleanup(&[&active, &other]);
    }

    #[test]
    fn no_scoped_command_works_while_no_workspace_is_active() {
        let root = dir("none-active");
        fs::write(root.join("a.md"), "keep").unwrap();
        let app = mock_app_with_active_root(None);
        let state = || app.state::<ActiveWorkspaceRoot>();
        assert!(write_workspace_text_file(s(&root), "x.md".into(), "t".into(), state()).is_err());
        assert!(write_workspace_binary_file(s(&root), "x.bin".into(), vec![1], state()).is_err());
        assert!(create_workspace_dir(s(&root), "d".into(), state()).is_err());
        assert!(rename_workspace_path(s(&root), "a.md".into(), "b.md".into(), state()).is_err());
        assert!(delete_workspace_path_permanent(s(&root), "a.md".into(), state()).is_err());
        assert!(trash_path(s(&root), s(&root.join("a.md")), state()).is_err());
        assert!(crate::workspace_mutations::create_workspace_text_file_new(
            s(&root),
            "n.md".into(),
            "t".into(),
            state()
        )
        .is_err());
        assert!(
            crate::workspace_mutations::create_workspace_binary_file_new(
                s(&root),
                "n.bin".into(),
                vec![1],
                state()
            )
            .is_err()
        );
        assert!(crate::workspace_mutations::create_workspace_dir_new(
            s(&root),
            "nd".into(),
            state()
        )
        .is_err());
        assert!(
            crate::workspace_mutations::rename_workspace_path_no_replace(
                s(&root),
                "a.md".into(),
                "c.md".into(),
                state()
            )
            .is_err()
        );
        for name in [
            "x.md", "x.bin", "d", "b.md", "n.md", "n.bin", "nd", "c.md", ".trash",
        ] {
            assert!(!root.join(name).exists(), "{name} was created");
        }
        assert!(root.join("a.md").exists());
        cleanup(&[&root]);
    }

    #[test]
    fn an_equivalent_spelling_of_the_active_root_is_accepted() {
        let root = dir("spelling");
        fs::create_dir_all(root.join("sub")).unwrap();
        let app = mock_app_with_active_root(Some(&root));
        for (i, spelling) in [
            format!("{}/", root.display()),
            format!("{}/sub/..", root.display()),
            format!("{}/./", root.display()),
        ]
        .into_iter()
        .enumerate()
        {
            write_workspace_text_file(
                spelling,
                format!("ok{i}.md"),
                "fine".to_string(),
                app.state::<ActiveWorkspaceRoot>(),
            )
            .unwrap();
            assert!(root.join(format!("ok{i}.md")).exists());
        }
        #[cfg(unix)]
        {
            let link = std::env::temp_dir().join(format!(
                "leotheca-test-f1-spelling-link-{}",
                std::process::id()
            ));
            let _ = fs::remove_file(&link);
            std::os::unix::fs::symlink(&root, &link).unwrap();
            write_workspace_text_file(
                s(&link),
                "via-link.md".to_string(),
                "fine".to_string(),
                app.state::<ActiveWorkspaceRoot>(),
            )
            .unwrap();
            assert!(root.join("via-link.md").exists());
            fs::remove_file(&link).unwrap();
        }
        cleanup(&[&root]);
    }

    #[test]
    fn the_guard_refuses_a_missing_root_and_a_parent_of_the_active_root() {
        let (active, other) = two_roots("guard");
        let parent = std::env::temp_dir();
        assert!(require_active_workspace_root(&s(&other), Some(&active)).is_err());
        assert!(require_active_workspace_root(&s(&parent), Some(&active)).is_err());
        assert!(require_active_workspace_root(&s(&active.join("missing")), Some(&active)).is_err());
        assert!(require_active_workspace_root(&s(&active), None).is_err());
        assert!(require_active_workspace_root(&s(&active), Some(&active)).is_ok());
        cleanup(&[&active, &other]);
    }
}

#[cfg(test)]
mod grant_store_protection_tests {
    use super::*;
    use crate::workspace_grants::GRANTS_FILE_NAME;

    fn dir(name: &str) -> PathBuf {
        let root =
            std::env::temp_dir().join(format!("leotheca-test-f2-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        root
    }

    #[test]
    fn the_capability_file_grants_no_fs_permission() {
        let text = include_str!("../capabilities/default.json");
        let value: serde_json::Value = serde_json::from_str(text).unwrap();
        let permissions: Vec<String> = value["permissions"]
            .as_array()
            .unwrap()
            .iter()
            .map(|p| p.as_str().unwrap().to_string())
            .collect();
        assert!(
            permissions.iter().all(|p| !p.starts_with("fs:")),
            "the frontend calls no fs plugin command: {permissions:?}"
        );
        let allowed = [
            "core:event:default",
            "core:window:default",
            "core:webview:default",
            "core:app:default",
            "core:image:default",
            "core:resources:default",
            "core:menu:default",
            "core:path:allow-resolve-directory",
            "core:path:allow-resolve",
            "core:path:allow-normalize",
            "core:path:allow-join",
            "core:path:allow-dirname",
            "core:path:allow-extname",
            "core:path:allow-basename",
            "core:path:allow-is-absolute",
            "core:tray:allow-new",
            "core:tray:allow-get-by-id",
            "core:tray:allow-remove-by-id",
            "core:tray:allow-set-icon",
            "core:tray:allow-set-menu",
            "core:tray:allow-set-tooltip",
            "core:tray:allow-set-title",
            "core:tray:allow-set-visible",
            "core:tray:allow-set-temp-dir-path",
            "core:tray:allow-set-icon-as-template",
            "core:tray:allow-set-icon-with-as-template",
            "core:tray:allow-set-show-menu-on-left-click",
            "core:window:allow-destroy",
            "dialog:default",
            "deep-link:default",
            "clipboard-manager:allow-write-text",
        ];
        for permission in &permissions {
            assert!(
                allowed.contains(&permission.as_str()),
                "unreviewed permission {permission}"
            );
        }
    }

    #[test]
    fn the_unscoped_gate_refuses_the_registry_file_inside_the_config_dir() {
        let config = dir("gate-config");
        let registry = config.join(GRANTS_FILE_NAME);
        fs::write(&registry, "{}").unwrap();
        assert!(check_unscoped_path_allowed(&registry, None, Some(&config)).is_err());
        assert!(
            check_unscoped_path_allowed(&config.join("config.json"), None, Some(&config)).is_ok()
        );
        let _ = fs::remove_dir_all(config);
    }

    #[test]
    fn the_unscoped_gate_refuses_the_registry_even_inside_the_active_workspace() {
        let workspace = dir("gate-workspace");
        let registry = workspace.join("appdata").join(GRANTS_FILE_NAME);
        fs::create_dir_all(registry.parent().unwrap()).unwrap();
        fs::write(&registry, "{}").unwrap();
        assert!(check_unscoped_path_allowed(&registry, Some(&workspace), None).is_err());
        assert!(
            check_unscoped_path_allowed(&workspace.join("note.md"), Some(&workspace), None).is_ok()
        );
        let _ = fs::remove_dir_all(workspace);
    }

    #[test]
    fn the_unscoped_gate_refuses_registry_spellings_and_a_missing_registry() {
        let config = dir("gate-spellings");
        for name in [
            "WORKSPACE-GRANTS.JSON",
            "workspace-grants.json.tmp",
            "workspace-grants.json.",
            "workspace-grants.json::$DATA",
        ] {
            assert!(
                check_unscoped_path_allowed(&config.join(name), None, Some(&config)).is_err(),
                "{name} must be refused"
            );
        }
        assert!(!config.join(GRANTS_FILE_NAME).exists());
        assert!(
            check_unscoped_path_allowed(&config.join(GRANTS_FILE_NAME), None, Some(&config))
                .is_err()
        );
        let _ = fs::remove_dir_all(config);
    }

    #[cfg(unix)]
    #[test]
    fn the_unscoped_gate_refuses_a_symlink_to_the_registry() {
        let config = dir("gate-symlink");
        let registry = config.join(GRANTS_FILE_NAME);
        fs::write(&registry, "{}").unwrap();
        let link = config.join("innocent.json");
        std::os::unix::fs::symlink(&registry, &link).unwrap();
        assert!(check_unscoped_path_allowed(&link, None, Some(&config)).is_err());
        let _ = fs::remove_dir_all(config);
    }

    #[test]
    fn the_scoped_gate_refuses_the_registry_name_inside_a_workspace() {
        let workspace = dir("scoped");
        let root = workspace.to_string_lossy().to_string();
        assert!(resolve_within_workspace(&root, GRANTS_FILE_NAME).is_err());
        assert!(resolve_within_workspace(&root, "data/Workspace-Grants.json").is_err());
        assert!(resolve_within_workspace(&root, "note.md").is_ok());
        let _ = fs::remove_dir_all(workspace);
    }
}
