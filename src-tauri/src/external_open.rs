use std::fs;
use std::sync::Mutex;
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
    Ok(Some(ExternalMarkdownFile {
        path: path.to_string_lossy().into_owned(),
        content,
    }))
}

fn has_markdown_extension(path: &str) -> bool {
    path.rsplit('.')
        .next()
        .map(|ext| ext.eq_ignore_ascii_case("md"))
        .unwrap_or(false)
}

pub fn extract_markdown_path(args: &[String]) -> Option<String> {
    args.iter()
        .find(|arg| !arg.starts_with('-') && has_markdown_extension(arg))
        .cloned()
}

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn markdown_path_from_urls(urls: &[url::Url]) -> Option<String> {
    urls.iter().find_map(|url| {
        if url.scheme() != "file" {
            return None;
        }
        let path = url.to_file_path().ok()?;
        let path_str = path.to_str()?.to_string();
        has_markdown_extension(&path_str).then_some(path_str)
    })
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
            extract_markdown_path(&args),
            Some("/home/user/notes/todo.md".to_string())
        );
    }

    #[test]
    fn extract_is_case_insensitive_about_the_extension() {
        let args = vec!["/home/user/notes/todo.MD".to_string()];
        assert_eq!(
            extract_markdown_path(&args),
            Some("/home/user/notes/todo.MD".to_string())
        );
    }

    #[test]
    fn extract_ignores_flags_and_non_markdown_arguments() {
        let args = vec!["--flag".to_string(), "/home/user/image.png".to_string()];
        assert_eq!(extract_markdown_path(&args), None);
    }

    #[test]
    fn extract_returns_none_for_an_empty_argument_list() {
        assert_eq!(extract_markdown_path(&[]), None);
    }

    #[test]
    fn extract_returns_none_when_nothing_matches() {
        let args = vec!["--flag".to_string(), "-v".to_string()];
        assert_eq!(extract_markdown_path(&args), None);
    }

    #[test]
    fn extract_picks_the_first_matching_argument_when_several_are_present() {
        let args = vec!["/a/first.md".to_string(), "/a/second.md".to_string()];
        assert_eq!(
            extract_markdown_path(&args),
            Some("/a/first.md".to_string())
        );
    }

    #[test]
    fn extract_skips_a_leading_flag_shaped_argument_with_an_md_suffix() {
        let args = vec!["-.md".to_string(), "/a/real.md".to_string()];
        assert_eq!(extract_markdown_path(&args), Some("/a/real.md".to_string()));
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
}
