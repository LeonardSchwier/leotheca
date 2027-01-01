use crate::commands::{active_workspace_root_snapshot, ActiveWorkspaceRoot};
use crate::workspace_grants::is_grant_store_name;
use std::fs::{self, File};
use std::io::{self, Read, Seek, SeekFrom};
use std::path::{Component, Path, PathBuf};
use tauri::http::{header, Method, Request, Response, StatusCode};
use tauri::utils::mime_type::MimeType;
use tauri::Manager;

pub const SCHEME: &str = "asset";
const OPEN_RANGE_BYTES: u64 = 1024 * 1024;
const SNIFFED_BYTES: u64 = 8192;

pub fn handle<R: tauri::Runtime>(
    context: tauri::UriSchemeContext<'_, R>,
    request: Request<Vec<u8>>,
    responder: tauri::UriSchemeResponder,
) {
    let app = context.app_handle().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let root = active_workspace_root_snapshot(&app.state::<ActiveWorkspaceRoot>());
        responder.respond(respond(
            &request,
            root.as_deref(),
            &app_origin(app.config()),
        ));
    });
}

fn app_origin(config: &tauri::Config) -> String {
    match &config.build.dev_url {
        Some(url) if tauri::is_dev() => url.origin().ascii_serialization(),
        _ if cfg!(any(windows, target_os = "android")) => "http://tauri.localhost".to_string(),
        _ => "tauri://localhost".to_string(),
    }
}

fn respond(
    request: &Request<Vec<u8>>,
    active_root: Option<&Path>,
    origin: &str,
) -> Response<Vec<u8>> {
    let mut response = if matches!(*request.method(), Method::GET | Method::HEAD) {
        active_root
            .and_then(|root| resolve(&decode_path(request.uri().path())?, root))
            .and_then(|file| serve(request, &file).ok())
            .unwrap_or_else(|| empty(StatusCode::NOT_FOUND))
    } else {
        empty(StatusCode::METHOD_NOT_ALLOWED)
    };
    if let Ok(origin) = origin.parse() {
        response
            .headers_mut()
            .insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, origin);
    }
    if request.method() == Method::HEAD {
        response.body_mut().clear();
    }
    response
}

fn empty(status: StatusCode) -> Response<Vec<u8>> {
    let mut response = Response::new(Vec::new());
    *response.status_mut() = status;
    response
}

fn decode_path(uri_path: &str) -> Option<PathBuf> {
    let encoded = uri_path.strip_prefix('/')?.as_bytes();
    let mut decoded = Vec::with_capacity(encoded.len());
    let mut index = 0;
    while index < encoded.len() {
        if encoded[index] == b'%' {
            let digits = std::str::from_utf8(encoded.get(index + 1..index + 3)?).ok()?;
            decoded.push(u8::from_str_radix(digits, 16).ok()?);
            index += 3;
        } else {
            decoded.push(encoded[index]);
            index += 1;
        }
    }
    String::from_utf8(decoded).ok().map(PathBuf::from)
}

fn resolve(requested: &Path, active_root: &Path) -> Option<PathBuf> {
    if !requested.is_absolute()
        || requested
            .components()
            .any(|component| component == Component::ParentDir)
    {
        return None;
    }
    let root = fs::canonicalize(active_root).ok()?;
    let file = fs::canonicalize(requested).ok()?;
    let hidden = file
        .strip_prefix(&root)
        .ok()?
        .components()
        .any(|component| component.as_os_str().to_string_lossy().starts_with('.'));
    (!hidden && !is_grant_store_name(&file) && file.is_file()).then_some(file)
}

fn serve(request: &Request<Vec<u8>>, path: &Path) -> io::Result<Response<Vec<u8>>> {
    let mut file = File::open(path)?;
    let len = file.metadata()?.len();
    let mut start_of_file = Vec::new();
    (&mut file)
        .take(SNIFFED_BYTES)
        .read_to_end(&mut start_of_file)?;
    let name = path
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .to_lowercase();
    let mime = MimeType::parse_with_fallback(&start_of_file, &name, MimeType::OctetStream);

    let range = request
        .headers()
        .get(header::RANGE)
        .and_then(|value| value.to_str().ok())
        .map_or(ByteRange::Whole, |value| parse_range(value, len));
    let mut builder = Response::builder()
        .header(header::CONTENT_TYPE, mime)
        .header(header::ACCEPT_RANGES, "bytes");
    let mut body = Vec::new();
    match range {
        ByteRange::Whole => {
            file.rewind()?;
            file.read_to_end(&mut body)?;
        }
        ByteRange::Part { first, last } => {
            file.seek(SeekFrom::Start(first))?;
            file.take(last - first + 1).read_to_end(&mut body)?;
            builder = builder
                .status(StatusCode::PARTIAL_CONTENT)
                .header(header::ACCESS_CONTROL_EXPOSE_HEADERS, "content-range")
                .header(header::CONTENT_RANGE, format!("bytes {first}-{last}/{len}"));
        }
        ByteRange::Unsatisfiable => {
            builder = builder
                .status(StatusCode::RANGE_NOT_SATISFIABLE)
                .header(header::CONTENT_RANGE, format!("bytes */{len}"));
        }
    }
    builder
        .header(header::CONTENT_LENGTH, body.len())
        .body(body)
        .map_err(io::Error::other)
}

#[derive(Debug, PartialEq)]
enum ByteRange {
    Whole,
    Part { first: u64, last: u64 },
    Unsatisfiable,
}

fn parse_range(value: &str, len: u64) -> ByteRange {
    let Some((first, last)) = value
        .trim()
        .strip_prefix("bytes=")
        .and_then(|range| range.split_once('-'))
    else {
        return ByteRange::Whole;
    };
    let (first, last) = match (first.parse::<u64>(), last.parse::<u64>()) {
        (Ok(first), Ok(last)) if first <= last => (first, last),
        (Ok(first), Err(_)) if last.is_empty() => {
            (first, first.saturating_add(OPEN_RANGE_BYTES - 1))
        }
        (Err(_), Ok(0)) if first.is_empty() => return ByteRange::Unsatisfiable,
        (Err(_), Ok(suffix)) if first.is_empty() => (len.saturating_sub(suffix), u64::MAX),
        _ => return ByteRange::Whole,
    };
    if first >= len {
        return ByteRange::Unsatisfiable;
    }
    ByteRange::Part {
        first,
        last: last.min(len - 1),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ORIGIN: &str = "tauri://localhost";

    fn temp_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "leotheca-workspace-files-{label}-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        fs::canonicalize(dir).unwrap()
    }

    fn encode(path: &Path) -> String {
        path.to_string_lossy()
            .bytes()
            .map(|byte| format!("%{byte:02X}"))
            .collect()
    }

    fn request(path: &Path, range: Option<&str>) -> Request<Vec<u8>> {
        let mut builder = Request::builder().uri(format!("{SCHEME}://localhost/{}", encode(path)));
        if let Some(range) = range {
            builder = builder.header(header::RANGE, range);
        }
        builder.body(Vec::new()).unwrap()
    }

    fn get(path: &Path, root: Option<&Path>) -> Response<Vec<u8>> {
        respond(&request(path, None), root, ORIGIN)
    }

    fn header_of(response: &Response<Vec<u8>>, name: header::HeaderName) -> &str {
        response.headers()[name].to_str().unwrap()
    }

    #[test]
    fn serves_a_workspace_file_with_its_type_to_the_app_origin_only() {
        let root = temp_dir("serve");
        let png = root.join("Größe & 100%.png");
        fs::write(&png, b"\x89PNG\r\n\x1a\nrest").unwrap();
        let svg = root.join("a.SVG");
        fs::write(&svg, "<svg xmlns=\"http://www.w3.org/2000/svg\"/>").unwrap();
        let unknown = root.join("a.unknown");
        fs::write(&unknown, "<html></html>x").unwrap();

        let response = get(&png, Some(&root));
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(response.body(), b"\x89PNG\r\n\x1a\nrest");
        assert_eq!(header_of(&response, header::CONTENT_TYPE), "image/png");
        assert_eq!(header_of(&response, header::ACCEPT_RANGES), "bytes");
        assert_eq!(
            header_of(&response, header::ACCESS_CONTROL_ALLOW_ORIGIN),
            ORIGIN
        );
        assert_eq!(
            header_of(&get(&svg, Some(&root)), header::CONTENT_TYPE),
            "image/svg+xml"
        );
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn refuses_everything_outside_the_active_root() {
        let base = temp_dir("outside");
        let root = base.join("vault");
        let sibling = base.join("vault-2");
        fs::create_dir_all(root.join("sub")).unwrap();
        fs::create_dir_all(&sibling).unwrap();
        fs::write(root.join("in.png"), "in").unwrap();
        fs::write(sibling.join("out.png"), "out").unwrap();

        assert_eq!(get(&root.join("in.png"), None).status(), 404);
        for refused in [
            sibling.join("out.png"),
            root.join("..").join("vault-2").join("out.png"),
            root.join("sub").join("..").join("in.png"),
            root.join("missing.png"),
            root.clone(),
            root.join("sub"),
            PathBuf::from("in.png"),
            PathBuf::new(),
        ] {
            let response = get(&refused, Some(&root));
            assert_eq!(response.status(), 404, "{}", refused.display());
            assert!(response.body().is_empty());
        }
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn refuses_hidden_files_and_the_grant_store() {
        let root = temp_dir("hidden");
        fs::create_dir_all(root.join(".git")).unwrap();
        for name in [".git/config", ".env", "workspace-grants.json"] {
            fs::write(root.join(name), "secret").unwrap();
            assert_eq!(get(&root.join(name), Some(&root)).status(), 404, "{name}");
        }
        fs::remove_dir_all(&root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn follows_symlinks_only_inside_the_active_root() {
        use std::os::unix::fs::symlink;
        let base = temp_dir("symlink");
        let root = base.join("vault");
        let secret = base.join("secret");
        fs::create_dir_all(&root).unwrap();
        fs::create_dir_all(&secret).unwrap();
        fs::write(root.join("real.png"), "in").unwrap();
        fs::write(secret.join("s.png"), "out").unwrap();
        symlink(root.join("real.png"), root.join("alias.png")).unwrap();
        symlink(secret.join("s.png"), root.join("file-link.png")).unwrap();
        symlink(&secret, root.join("dir-link")).unwrap();
        let root_link = base.join("vault-link");
        symlink(&root, &root_link).unwrap();

        assert_eq!(get(&root.join("alias.png"), Some(&root)).status(), 200);
        assert_eq!(
            get(&root_link.join("real.png"), Some(&root_link)).status(),
            200
        );
        assert_eq!(get(&root.join("file-link.png"), Some(&root)).status(), 404);
        assert_eq!(get(&root.join("dir-link/s.png"), Some(&root)).status(), 404);
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn answers_byte_ranges() {
        let root = temp_dir("range");
        let file = root.join("clip.mp4");
        fs::write(&file, "0123456789").unwrap();
        let ranged = |range| respond(&request(&file, Some(range)), Some(&root), ORIGIN);

        for (range, body, content_range) in [
            ("bytes=2-4", "234", "bytes 2-4/10"),
            ("bytes=7-", "789", "bytes 7-9/10"),
            ("bytes=8-99", "89", "bytes 8-9/10"),
            ("bytes=-3", "789", "bytes 7-9/10"),
            ("bytes=-99", "0123456789", "bytes 0-9/10"),
        ] {
            let response = ranged(range);
            assert_eq!(response.status(), 206, "{range}");
            assert_eq!(response.body(), body.as_bytes(), "{range}");
            assert_eq!(header_of(&response, header::CONTENT_RANGE), content_range);
            assert_eq!(
                header_of(&response, header::CONTENT_LENGTH),
                body.len().to_string()
            );
        }
        for range in ["bytes=10-", "bytes=-0"] {
            let response = ranged(range);
            assert_eq!(response.status(), 416, "{range}");
            assert_eq!(header_of(&response, header::CONTENT_RANGE), "bytes */10");
        }
        for range in ["bytes=4-2", "bytes=0-1,4-5", "lines=1-2", "bytes=x-"] {
            let response = ranged(range);
            assert_eq!(response.status(), 200, "{range}");
            assert_eq!(response.body(), b"0123456789");
        }
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn limits_an_open_range_and_handles_extreme_values() {
        assert_eq!(
            parse_range("bytes=0-", u64::MAX),
            ByteRange::Part {
                first: 0,
                last: OPEN_RANGE_BYTES - 1
            }
        );
        assert_eq!(parse_range("bytes=0-", 0), ByteRange::Unsatisfiable);
        assert_eq!(parse_range("bytes=-5", 0), ByteRange::Unsatisfiable);
        assert_eq!(
            parse_range(&format!("bytes={}-", u64::MAX), 10),
            ByteRange::Unsatisfiable
        );
    }

    #[test]
    fn answers_head_without_a_body_and_refuses_other_methods() {
        let root = temp_dir("method");
        let file = root.join("a.txt");
        fs::write(&file, "text").unwrap();
        let mut head = request(&file, None);
        *head.method_mut() = Method::HEAD;
        let response = respond(&head, Some(&root), ORIGIN);
        assert_eq!(response.status(), 200);
        assert_eq!(header_of(&response, header::CONTENT_LENGTH), "4");
        assert!(response.body().is_empty());

        let mut post = request(&file, None);
        *post.method_mut() = Method::POST;
        assert_eq!(respond(&post, Some(&root), ORIGIN).status(), 405);
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn refuses_broken_percent_encoding() {
        for path in ["/%2", "/%zz", "/%ff", "no-slash"] {
            assert_eq!(decode_path(path), None, "{path}");
        }
        assert_eq!(decode_path("/%2Fa%20b"), Some(PathBuf::from("/a b")));
    }

    #[test]
    fn follows_the_active_root_across_workspace_switches() {
        use crate::commands::set_active_workspace_root;
        use crate::workspace_grants::WorkspaceGrants;

        let app = crate::commands::mock_app_with_active_root(None);
        app.manage(WorkspaceGrants::default());
        let a = temp_dir("switch-a");
        let b = temp_dir("switch-b");
        for root in [&a, &b] {
            fs::write(root.join("image.png"), "x").unwrap();
            app.state::<WorkspaceGrants>().grant(root).unwrap();
        }
        let readable = |root: &Path| {
            let active = active_workspace_root_snapshot(&app.state::<ActiveWorkspaceRoot>());
            get(&root.join("image.png"), active.as_deref()).status() == 200
        };
        let activate = |root: Option<&Path>| {
            set_active_workspace_root(
                root.map(|root| root.to_string_lossy().into_owned()),
                app.state::<ActiveWorkspaceRoot>(),
                app.state::<WorkspaceGrants>(),
            )
            .unwrap();
        };

        assert!(!readable(&a));
        for (active, expected) in [
            (Some(&a), (true, false)),
            (Some(&b), (false, true)),
            (Some(&a), (true, false)),
            (None, (false, false)),
            (Some(&a), (true, false)),
        ] {
            activate(active.map(PathBuf::as_path));
            assert_eq!((readable(&a), readable(&b)), expected);
        }
        fs::remove_dir_all(&a).unwrap();
        fs::remove_dir_all(&b).unwrap();
    }
}
