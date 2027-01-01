use url::Url;

#[tauri::command(async)]
pub fn open_external_link(url: String) -> Result<(), String> {
    let link = parse_external_link(&url)?;
    tauri_plugin_opener::open_url(link.as_str(), None::<&str>).map_err(|e| e.to_string())
}

fn parse_external_link(link: &str) -> Result<Url, String> {
    let url = Url::parse(link).map_err(|e| format!("not a valid link: {e}"))?;
    match url.scheme() {
        "http" | "https" | "mailto" => Ok(url),
        scheme => Err(format!("links of the type \"{scheme}\" are not opened")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_web_and_mail_links() {
        for (link, parsed) in [
            ("https://example.org/a?b=c#d", "https://example.org/a?b=c#d"),
            ("HTTP://example.org", "http://example.org/"),
            ("mailto:someone@example.org", "mailto:someone@example.org"),
            (
                "https://example.org/a b\"c",
                "https://example.org/a%20b%22c",
            ),
        ] {
            assert_eq!(parse_external_link(link).unwrap().as_str(), parsed);
        }
    }

    #[test]
    fn refuses_every_other_link() {
        for link in [
            "",
            "file:///etc/passwd",
            "javascript:alert(1)",
            "data:text/html,x",
            "leotheca://new",
            "smb://host/share",
            "//example.org",
            "/usr/bin/true",
            "--help",
            "https://",
        ] {
            assert!(parse_external_link(link).is_err(), "{link}");
        }
    }
}
