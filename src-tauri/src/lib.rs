mod commands;
mod default_handler;
mod external_open;
mod markdown_import;
mod quick_capture_launch;
mod workspace_grants;
mod workspace_mutations;

use external_open::{ExternalMarkdownFile, PendingOpenFile};
use tauri::Emitter;

fn emit_open_external_file(app: &tauri::AppHandle, file: ExternalMarkdownFile) {
    let _ = app.emit("open-external-file", file);
}

#[cfg(desktop)]
fn raise_main_window(app: &tauri::AppHandle) {
    use tauri::Manager;
    if let Some(window) = app.webview_windows().into_values().next() {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();
    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let relaunch_args = argv.get(1..).unwrap_or(&[]);
            if let Some(file) = external_open::extract_markdown_path(relaunch_args)
                .and_then(external_open::read_markdown_file)
            {
                emit_open_external_file(app, file);
            }
            if quick_capture_launch::requests_quick_capture(relaunch_args) {
                raise_main_window(app);
                let _ = app.emit(quick_capture_launch::QUICK_CAPTURE_EVENT, ());
            }
        }));
    }

    builder = builder.manage(commands::ActiveWorkspaceRoot::default());
    builder = builder.manage(markdown_import::MarkdownImportState::default());

    let cold_start_args: Vec<String> = std::env::args().skip(1).collect();
    let initial_pending_open_file = external_open::extract_markdown_path(&cold_start_args)
        .and_then(external_open::read_markdown_file);
    builder = builder.manage(PendingOpenFile::new(initial_pending_open_file));
    builder = builder.manage(quick_capture_launch::PendingQuickCapture::new(
        quick_capture_launch::requests_quick_capture(&cold_start_args),
    ));

    builder = builder.setup(|app| {
        use tauri::Manager;
        let data_dir = app.path().app_data_dir()?;
        let legacy_config = app
            .path()
            .app_config_dir()
            .ok()
            .map(|d| d.join("config.json"));
        app.manage(workspace_grants::WorkspaceGrants::load(
            data_dir.join(workspace_grants::GRANTS_FILE_NAME),
            legacy_config.as_deref(),
        ));
        Ok(())
    });

    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .invoke_handler(tauri::generate_handler![
            commands::list_dir,
            commands::find_markdown_files,
            commands::find_all_files,
            commands::find_all_entries,
            commands::read_text_file,
            commands::read_binary_file,
            commands::read_text_files_batch,
            commands::write_text_file,
            commands::write_binary_file,
            commands::set_active_workspace_root,
            commands::pick_workspace_folder,
            commands::export_text_file_via_dialog,
            commands::create_dir,
            commands::rename_path,
            commands::trash_path,
            commands::delete_path_permanent,
            commands::write_workspace_text_file,
            commands::write_workspace_binary_file,
            commands::create_workspace_dir,
            commands::rename_workspace_path,
            commands::delete_workspace_path_permanent,
            workspace_mutations::create_workspace_text_file_new,
            workspace_mutations::create_workspace_binary_file_new,
            workspace_mutations::create_workspace_dir_new,
            workspace_mutations::rename_workspace_path_no_replace,
            commands::workspace_stats,
            markdown_import::import_markdown_vault,
            markdown_import::cancel_markdown_import,
            external_open::take_pending_open_file,
            quick_capture_launch::take_pending_quick_capture,
            external_open::pick_and_read_external_markdown_file,
            default_handler::detect_platform,
            default_handler::default_handler_for_platform,
        ])
        .build(tauri::generate_context!())
        .expect("error while building the Leotheca application")
        .run(|_app_handle, _event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = &_event {
                if let Some(file) = external_open::markdown_path_from_urls(urls)
                    .and_then(external_open::read_markdown_file)
                {
                    emit_open_external_file(_app_handle, file);
                }
            }
        });
}
