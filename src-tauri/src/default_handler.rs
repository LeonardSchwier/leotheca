use serde::Serialize;

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct FileAssociation {
    pub ext: String,
    pub description: String,
    pub mime_type: String,
    pub role: String,
}

pub fn markdown_association() -> FileAssociation {
    FileAssociation {
        ext: "md".to_string(),
        description: "Markdown Document".to_string(),
        mime_type: "text/markdown".to_string(),
        role: "Editor".to_string(),
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, serde::Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Platform {
    Windows,
    #[allow(non_camel_case_types)]
    macOS,
    Linux,
    Android,
    Other,
}

pub fn platform_from_string(input: &str) -> Platform {
    let lower = input.to_ascii_lowercase();
    if lower.contains("windows") {
        Platform::Windows
    } else if lower.contains("android") {
        Platform::Android
    } else if lower.contains("macos")
        || lower.contains("darwin")
        || lower.contains("iphone")
        || lower.contains("ipad")
        || lower.contains("ipod")
        || lower.contains("ios")
    {
        Platform::macOS
    } else if lower.contains("linux") || lower.contains("x11") || lower.contains("gtk") {
        Platform::Linux
    } else {
        Platform::Other
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct DefaultStep {
    pub target: String,
    pub summary: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct DefaultHandlerContract {
    pub platform: Platform,
    pub association: FileAssociation,
    pub open_with_target: String,
    pub steps: Vec<DefaultStep>,
    pub is_settable: bool,
}

pub fn default_handler_contract(platform: Platform) -> DefaultHandlerContract {
    let steps = match platform {
        Platform::Windows => vec![
            DefaultStep {
                target: "windows-default-apps".to_string(),
                summary: "Open Windows Settings > Apps > Default apps.".to_string(),
            },
            DefaultStep {
                target: "windows-extension-pick".to_string(),
                summary: "Find the .md extension and choose Leotheca.".to_string(),
            },
        ],
        Platform::macOS => vec![
            DefaultStep {
                target: "macos-get-info".to_string(),
                summary: "Select a .md file in Finder and choose File > Get Info.".to_string(),
            },
            DefaultStep {
                target: "macos-open-with".to_string(),
                summary: "Open with: pick Leotheca, then click Change All….".to_string(),
            },
        ],
        Platform::Linux => vec![
            DefaultStep {
                target: "linux-properties".to_string(),
                summary: "Right-click a .md file > Properties > Open With.".to_string(),
            },
            DefaultStep {
                target: "linux-set-default".to_string(),
                summary: "Choose Leotheca and set it as the default application.".to_string(),
            },
        ],
        Platform::Android => vec![
            DefaultStep {
                target: "android-open-with".to_string(),
                summary: "Open a .md file and choose Leotheca from the picker.".to_string(),
            },
            DefaultStep {
                target: "android-always".to_string(),
                summary: "Select Always so Leotheca becomes the default.".to_string(),
            },
        ],
        Platform::Other => vec![DefaultStep {
            target: "generic-open-with".to_string(),
            summary: "Use your OS's default-application or Open-with setting for .md files to choose Leotheca.".to_string(),
        }],
    };
    let (open_with_target, is_settable) = match platform {
        Platform::Windows => ("windows-default-apps", true),
        Platform::macOS => ("macos-get-info", true),
        Platform::Linux => ("linux-properties", false),
        Platform::Android => ("android-open-with", false),
        Platform::Other => ("generic-open-with", false),
    };
    DefaultHandlerContract {
        platform,
        association: markdown_association(),
        open_with_target: open_with_target.to_string(),
        steps,
        is_settable,
    }
}

#[tauri::command]
pub fn detect_platform(user_agent: String) -> Platform {
    platform_from_string(&user_agent)
}

#[tauri::command]
pub fn default_handler_for_platform(platform: Platform) -> DefaultHandlerContract {
    default_handler_contract(platform)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bundled_association_matches_tauri_conf() {
        let assoc = markdown_association();
        assert_eq!(assoc.ext, "md");
        assert_eq!(assoc.description, "Markdown Document");
        assert_eq!(assoc.mime_type, "text/markdown");
        assert_eq!(assoc.role, "Editor");
    }

    #[test]
    fn platform_detection_from_capacitor_and_ua_strings() {
        assert_eq!(platform_from_string("android"), Platform::Android);
        assert_eq!(platform_from_string("ios"), Platform::macOS);
        assert_eq!(
            platform_from_string("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"),
            Platform::Windows
        );
        assert_eq!(
            platform_from_string("Mozilla/5.0 (X11; Linux x86_64)"),
            Platform::Linux
        );
        assert_eq!(
            platform_from_string("Mozilla/5.0 (Linux; Android 14; Pixel 8)"),
            Platform::Android
        );
    }

    #[test]
    fn platform_detection_is_case_insensitive_and_unknown_is_other() {
        assert_eq!(platform_from_string("WINDOWS"), Platform::Windows);
        assert_eq!(platform_from_string("AndrOid"), Platform::Android);
        assert_eq!(platform_from_string(""), Platform::Other);
        assert_eq!(
            platform_from_string("something/unknown 9.9"),
            Platform::Other
        );
    }

    #[test]
    fn contract_is_total_and_nonempty_for_every_platform() {
        for platform in [
            Platform::Windows,
            Platform::macOS,
            Platform::Linux,
            Platform::Android,
            Platform::Other,
        ] {
            let contract = default_handler_contract(platform);
            assert_eq!(contract.platform, platform);
            assert_eq!(contract.association, markdown_association());
            assert!(!contract.steps.is_empty(), "{platform:?} must have steps");
            assert_eq!(contract.open_with_target, contract.steps[0].target);
        }
    }

    #[test]
    fn settable_only_on_desktop_default_app_platforms() {
        assert!(default_handler_contract(Platform::Windows).is_settable);
        assert!(default_handler_contract(Platform::macOS).is_settable);
        assert!(!default_handler_contract(Platform::Linux).is_settable);
        assert!(!default_handler_contract(Platform::Android).is_settable);
        assert!(!default_handler_contract(Platform::Other).is_settable);
    }

    #[test]
    fn every_step_has_a_target_and_summary() {
        for platform in [
            Platform::Windows,
            Platform::macOS,
            Platform::Linux,
            Platform::Android,
            Platform::Other,
        ] {
            for step in default_handler_contract(platform).steps {
                assert!(!step.target.is_empty(), "{platform:?} step target empty");
                assert!(!step.summary.is_empty(), "{platform:?} step summary empty");
            }
        }
    }

    #[test]
    fn command_surface_matches_pure_functions() {
        let ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";
        assert_eq!(detect_platform(ua.to_string()), Platform::Windows);
        assert_eq!(
            default_handler_for_platform(Platform::Linux),
            default_handler_contract(Platform::Linux)
        );
    }
}
