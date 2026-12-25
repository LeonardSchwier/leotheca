use std::sync::Mutex;

pub const CAPTURE_FLAG: &str = "--capture";

pub const QUICK_CAPTURE_EVENT: &str = "quick-capture-launch";

pub fn requests_quick_capture(args: &[String]) -> bool {
    args.iter().any(|arg| arg == CAPTURE_FLAG)
}

pub struct PendingQuickCapture(Mutex<bool>);

impl PendingQuickCapture {
    pub fn new(requested: bool) -> Self {
        PendingQuickCapture(Mutex::new(requested))
    }

    pub fn take(&self) -> bool {
        match self.0.lock() {
            Ok(mut requested) => std::mem::replace(&mut *requested, false),
            Err(_) => false,
        }
    }
}

#[tauri::command]
pub fn take_pending_quick_capture(state: tauri::State<'_, PendingQuickCapture>) -> bool {
    state.take()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn recognizes_only_the_exact_flag() {
        assert!(requests_quick_capture(&args(&["--capture"])));
        assert!(requests_quick_capture(&args(&["note.md", "--capture"])));
        assert!(!requests_quick_capture(&args(&[])));
        assert!(!requests_quick_capture(&args(&["--capture=1"])));
        assert!(!requests_quick_capture(&args(&["--Capture"])));
        assert!(!requests_quick_capture(&args(&["-capture"])));
        assert!(!requests_quick_capture(&args(&["capture"])));
        assert!(!requests_quick_capture(&args(&["leotheca://capture"])));
        assert!(!requests_quick_capture(&args(&["/tmp/--capture"])));
    }

    #[test]
    fn the_flag_does_not_disturb_markdown_file_extraction() {
        assert_eq!(
            crate::external_open::extract_markdown_path(
                &args(&["--capture"]),
                std::path::Path::new("/cwd")
            ),
            None
        );
        assert_eq!(
            crate::external_open::extract_markdown_path(
                &args(&["--capture", "a.md"]),
                std::path::Path::new("/cwd")
            ),
            Some("/cwd/a.md".to_string())
        );
    }

    #[test]
    fn the_buffered_request_is_taken_exactly_once() {
        let pending = PendingQuickCapture::new(true);
        assert!(pending.take());
        assert!(!pending.take());
        assert!(!PendingQuickCapture::new(false).take());
    }

    #[test]
    fn a_poisoned_buffer_reads_as_no_request() {
        let pending = std::sync::Arc::new(PendingQuickCapture::new(true));
        let clone = pending.clone();
        let _ = std::thread::spawn(move || {
            let _guard = clone.0.lock().unwrap();
            panic!("poison the lock");
        })
        .join();
        assert!(!pending.take());
    }
}
