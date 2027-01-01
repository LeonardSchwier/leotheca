use crate::workspace_grants::WorkspaceGrants;
use std::collections::HashSet;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

#[derive(Clone, Debug, PartialEq, serde::Serialize)]
pub struct ExternalMarkdownFile {
    pub path: String,
    pub content: String,
}

pub fn read_markdown_file(path: String) -> Option<ExternalMarkdownFile> {
    fs::read_to_string(&path)
        .ok()
        .map(|content| ExternalMarkdownFile { path, content })
}

pub struct PendingOpenFile(pub Mutex<Option<ExternalMarkdownFile>>);

impl PendingOpenFile {
    pub fn new(initial: Option<ExternalMarkdownFile>) -> Self {
        PendingOpenFile(Mutex::new(initial))
    }
}

#[derive(Default)]
pub struct HandedOutFiles(Mutex<HashSet<String>>);

impl HandedOutFiles {
    pub fn hand_out(&self, file: ExternalMarkdownFile) -> ExternalMarkdownFile {
        if let Ok(mut paths) = self.0.lock() {
            paths.insert(file.path.clone());
        }
        file
    }

    fn contains(&self, path: &str) -> bool {
        self.0.lock().is_ok_and(|paths| paths.contains(path))
    }
}

#[tauri::command]
pub fn grant_external_file_folder(
    path: String,
    handed_out: tauri::State<'_, HandedOutFiles>,
    grants: tauri::State<'_, WorkspaceGrants>,
) -> Result<String, String> {
    if !handed_out.contains(&path) {
        return Err("that file was not opened from outside the workspace".to_string());
    }
    let folder = Path::new(&path)
        .parent()
        .ok_or_else(|| "that file has no folder".to_string())?;
    let granted = grants.grant(folder)?;
    Ok(granted.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn pick_and_read_external_markdown_file(
    app: tauri::AppHandle,
) -> Result<Option<ExternalMarkdownFile>, String> {
    let picked = app
        .dialog()
        .file()
        .add_filter("Markdown", &["md"])
        .blocking_pick_file();

    let file_path = match picked {
        Some(file_path) => file_path,
        None => return Ok(None),
    };
    let path = file_path.into_path().map_err(|e| e.to_string())?;
    let content = fs::read_to_string(&path).map_err(|e| e.to_string())?;
    let file = ExternalMarkdownFile {
        path: path.to_string_lossy().into_owned(),
        content,
    };
    Ok(Some(app.state::<HandedOutFiles>().hand_out(file)))
}

fn has_markdown_extension(path: &str) -> bool {
    path.rsplit('.')
        .next()
        .map(|ext| ext.eq_ignore_ascii_case("md"))
        .unwrap_or(false)
}

pub fn extract_markdown_path(args: &[String], cwd: &Path) -> Option<String> {
    args.iter()
        .filter(|arg| !arg.starts_with('-'))
        .filter_map(|arg| argument_path(arg, cwd))
        .find(|path| has_markdown_extension(path))
}

fn argument_path(arg: &str, cwd: &Path) -> Option<String> {
    match url::Url::parse(arg) {
        Ok(url) if url.scheme() == "file" => local_file_path(&url),
        _ => absolute_path(Path::new(arg), cwd)
            .to_str()
            .map(str::to_string),
    }
}

fn local_file_path(url: &url::Url) -> Option<String> {
    if url.scheme() != "file" || !matches!(url.host_str(), None | Some("localhost")) {
        return None;
    }
    url.to_file_path().ok()?.to_str().map(str::to_string)
}

fn absolute_path(path: &Path, cwd: &Path) -> PathBuf {
    let has_parent_segment = path
        .components()
        .any(|component| component == Component::ParentDir);
    if path.has_root() && !has_parent_segment {
        return path.to_path_buf();
    }
    let mut absolute = PathBuf::new();
    for component in cwd.join(path).components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => {
                absolute.pop();
            }
            other => absolute.push(other),
        }
    }
    absolute
}

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn markdown_path_from_urls(urls: &[url::Url]) -> Option<String> {
    urls.iter()
        .filter_map(local_file_path)
        .find(|path| has_markdown_extension(path))
}

#[tauri::command]
pub fn take_pending_open_file(
    state: tauri::State<PendingOpenFile>,
) -> Option<ExternalMarkdownFile> {
    state.0.lock().unwrap().take()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_external_file_dialog_command_is_async() {
        fn is_async<R: std::future::Future>(_: fn(tauri::AppHandle) -> R) {}
        is_async(pick_and_read_external_markdown_file);
    }

    #[test]
    fn extract_finds_a_markdown_path_among_args() {
        let args = vec!["/home/user/notes/todo.md".to_string()];
        assert_eq!(
            extract_markdown_path(&args, Path::new("/cwd")),
            Some("/home/user/notes/todo.md".to_string())
        );
    }

    #[test]
    fn extract_is_case_insensitive_about_the_extension() {
        let args = vec!["/home/user/notes/todo.MD".to_string()];
        assert_eq!(
            extract_markdown_path(&args, Path::new("/cwd")),
            Some("/home/user/notes/todo.MD".to_string())
        );
    }

    #[test]
    fn extract_ignores_flags_and_non_markdown_arguments() {
        let args = vec!["--flag".to_string(), "/home/user/image.png".to_string()];
        assert_eq!(extract_markdown_path(&args, Path::new("/cwd")), None);
    }

    #[test]
    fn extract_returns_none_for_an_empty_argument_list() {
        assert_eq!(extract_markdown_path(&[], Path::new("/cwd")), None);
    }

    #[test]
    fn extract_returns_none_when_nothing_matches() {
        let args = vec!["--flag".to_string(), "-v".to_string()];
        assert_eq!(extract_markdown_path(&args, Path::new("/cwd")), None);
    }

    #[test]
    fn extract_picks_the_first_matching_argument_when_several_are_present() {
        let args = vec!["/a/first.md".to_string(), "/a/second.md".to_string()];
        assert_eq!(
            extract_markdown_path(&args, Path::new("/cwd")),
            Some("/a/first.md".to_string())
        );
    }

    #[test]
    fn extract_skips_a_leading_flag_shaped_argument_with_an_md_suffix() {
        let args = vec!["-.md".to_string(), "/a/real.md".to_string()];
        assert_eq!(
            extract_markdown_path(&args, Path::new("/cwd")),
            Some("/a/real.md".to_string())
        );
    }

    #[test]
    fn urls_finds_a_file_url_markdown_path() {
        let urls = vec![url::Url::parse("file:///home/user/notes/todo.md").unwrap()];
        assert_eq!(
            markdown_path_from_urls(&urls),
            Some("/home/user/notes/todo.md".to_string())
        );
    }

    #[test]
    fn urls_ignores_a_non_file_scheme() {
        let urls = vec![url::Url::parse("https://example.com/todo.md").unwrap()];
        assert_eq!(markdown_path_from_urls(&urls), None);
    }

    #[test]
    fn urls_ignores_a_file_url_with_the_wrong_extension() {
        let urls = vec![url::Url::parse("file:///home/user/image.png").unwrap()];
        assert_eq!(markdown_path_from_urls(&urls), None);
    }

    #[test]
    fn urls_returns_none_for_an_empty_list() {
        assert_eq!(markdown_path_from_urls(&[]), None);
    }

    #[test]
    fn urls_skips_a_leading_non_markdown_url_and_finds_a_later_one() {
        let urls = vec![
            url::Url::parse("file:///home/user/image.png").unwrap(),
            url::Url::parse("file:///home/user/notes/todo.md").unwrap(),
        ];
        assert_eq!(
            markdown_path_from_urls(&urls),
            Some("/home/user/notes/todo.md".to_string())
        );
    }

    #[test]
    fn take_pending_open_file_consumes_the_value_once() {
        let state = PendingOpenFile::new(Some(ExternalMarkdownFile {
            path: "/a/note.md".to_string(),
            content: "hello".to_string(),
        }));
        assert_eq!(
            state.0.lock().unwrap().take(),
            Some(ExternalMarkdownFile {
                path: "/a/note.md".to_string(),
                content: "hello".to_string(),
            })
        );
        assert_eq!(*state.0.lock().unwrap(), None);
    }

    #[test]
    fn read_markdown_file_reads_content_from_a_path_outside_every_known_root() {
        let dir = std::env::temp_dir().join(format!(
            "leotheca-test-external-open-{}",
            std::process::id()
        ));
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("outside.md");
        fs::write(&file, "# hello from outside every workspace").unwrap();

        let result = read_markdown_file(file.to_string_lossy().into_owned());

        assert_eq!(
            result,
            Some(ExternalMarkdownFile {
                path: file.to_string_lossy().into_owned(),
                content: "# hello from outside every workspace".to_string(),
            })
        );
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn read_markdown_file_returns_none_for_a_path_that_does_not_exist() {
        let missing = std::env::temp_dir().join(format!(
            "leotheca-test-external-open-missing-{}.md",
            std::process::id()
        ));
        let _ = fs::remove_file(&missing);

        assert_eq!(
            read_markdown_file(missing.to_string_lossy().into_owned()),
            None
        );
    }

    fn extract_one(arg: &str) -> Option<String> {
        extract_markdown_path(&[arg.to_string()], Path::new("/home/user/notes"))
    }

    #[cfg(unix)]
    #[test]
    fn extract_resolves_a_relative_path_against_the_working_directory_of_the_start() {
        for (arg, expected) in [
            ("todo.md", "/home/user/notes/todo.md"),
            ("./sub/todo.md", "/home/user/notes/sub/todo.md"),
            ("../todo.md", "/home/user/todo.md"),
            ("/srv/a/../todo.md", "/srv/todo.md"),
        ] {
            assert_eq!(extract_one(arg), Some(expected.to_string()), "{arg}");
        }
    }

    #[cfg(unix)]
    #[test]
    fn extract_accepts_a_local_file_url() {
        for (arg, expected) in [
            ("file:///home/user/todo.md", "/home/user/todo.md"),
            ("file://localhost/home/user/todo.md", "/home/user/todo.md"),
            (
                "file:///home/user/Meine%20Notizen/Gr%C3%B6%C3%9Fe.md",
                "/home/user/Meine Notizen/Größe.md",
            ),
            ("file:///home/user/100%25%23.md", "/home/user/100%#.md"),
        ] {
            assert_eq!(extract_one(arg), Some(expected.to_string()), "{arg}");
        }
    }

    #[test]
    fn extract_refuses_a_file_url_on_another_host_and_other_urls() {
        for arg in [
            "file://server/share/todo.md",
            "file:///home/user/image.png",
            "file:///home/user/%FF.md",
        ] {
            assert_eq!(extract_one(arg), None, "{arg}");
        }
    }

    #[test]
    fn only_the_folder_of_a_handed_out_file_can_be_granted() {
        let base =
            std::env::temp_dir().join(format!("leotheca-test-handed-out-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let folder = base.join("notes");
        fs::create_dir_all(&folder).unwrap();
        let note = folder.join("a.md");
        fs::write(&note, "x").unwrap();
        let note = note.to_string_lossy().into_owned();
        let app = crate::commands::mock_app_with_active_root(None);
        app.manage(HandedOutFiles::default());
        app.manage(WorkspaceGrants::default());
        let grant = |path: String| {
            grant_external_file_folder(
                path,
                app.state::<HandedOutFiles>(),
                app.state::<WorkspaceGrants>(),
            )
        };

        assert!(grant(note.clone()).is_err());
        assert!(!app.state::<WorkspaceGrants>().is_granted(&folder));

        app.state::<HandedOutFiles>()
            .hand_out(read_markdown_file(note.clone()).unwrap());
        for other in [
            folder.join("b.md"),
            base.join("c.md"),
            folder.join("..").join("a.md"),
            PathBuf::from("/etc/x.md"),
        ] {
            assert!(grant(other.to_string_lossy().into_owned()).is_err());
        }
        let granted = grant(note).unwrap();
        assert_eq!(
            Path::new(&granted),
            fs::canonicalize(&folder).unwrap().as_path()
        );
        assert!(app.state::<WorkspaceGrants>().is_granted(&folder));
        assert!(!app.state::<WorkspaceGrants>().is_granted(&base));
        fs::remove_dir_all(&base).unwrap();
    }
}
