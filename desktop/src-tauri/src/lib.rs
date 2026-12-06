pub mod lifecycle;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use lifecycle::manager::{self, ManagerHandle, Operation, Status as DesktopStatus};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

const STUDIO_HOST: &str = "127.0.0.1";
const STUDIO_PORT: u16 = 5173;
const STUDIO_PATH: &str = "/studio";
const PREVIEW_PATH: &str = "/";
const SERVER_WAIT_SECS: u64 = 90;

struct AppState {
    lifecycle: ManagerHandle,
    exit_pending: AtomicBool,
    exit_permitted: AtomicBool,
}

async fn operation(handle: ManagerHandle, op: Operation) -> Result<DesktopStatus, String> {
    tauri::async_runtime::spawn_blocking(move || handle.operation(op)).await.map_err(|e| e.to_string())?
}

async fn status(handle: ManagerHandle) -> Result<DesktopStatus, String> {
    tauri::async_runtime::spawn_blocking(move || handle.status()).await.map_err(|e| e.to_string())?
}

fn studio_url() -> String {
    format!("http://{STUDIO_HOST}:{STUDIO_PORT}{STUDIO_PATH}")
}

fn preview_url() -> String {
    format!("http://{STUDIO_HOST}:{STUDIO_PORT}{PREVIEW_PATH}")
}

fn config_path(site_path: &Path) -> PathBuf {
    site_path.join("config/site.yaml")
}

fn is_valid_site_folder(site_path: &Path) -> bool {
    config_path(site_path).is_file()
}

fn prefs_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map_err(|error| error.to_string())
}

fn prefs_file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(prefs_dir(app)?.join("last-site-path.txt"))
}

fn load_saved_site_path(app: &AppHandle) -> Option<PathBuf> {
    let path = prefs_file(app).ok()?;
    let raw = fs::read_to_string(path).ok()?;
    let trimmed = raw.trim();

    if trimmed.is_empty() {
        return None;
    }

    let site_path = PathBuf::from(trimmed);

    if is_valid_site_folder(&site_path) {
        Some(site_path)
    } else {
        None
    }
}

fn save_site_path(app: &AppHandle, site_path: &Path) -> Result<(), String> {
    let prefs = prefs_dir(app)?;
    fs::create_dir_all(&prefs).map_err(|error| error.to_string())?;
    fs::write(prefs_file(app)?, site_path.to_string_lossy().as_bytes())
        .map_err(|error| error.to_string())
}

fn open_studio_window(app: &AppHandle) -> Result<(), String> {
    let url = Url::parse(&studio_url()).map_err(|error| error.to_string())?;

    if let Some(window) = app.get_webview_window("studio") {
        window.navigate(url).map_err(|error| error.to_string())?;
        window.set_focus().map_err(|error| error.to_string())?;
        return Ok(());
    }

    WebviewWindowBuilder::new(app, "studio", WebviewUrl::External(url))
        .title("Atelier Studio")
        .inner_size(1280.0, 860.0)
        .center()
        .build()
        .map_err(|error| error.to_string())?;

    Ok(())
}

#[tauri::command]
async fn get_status(state: State<'_, AppState>) -> Result<DesktopStatus, String> {
    status(state.lifecycle.clone()).await
}

#[tauri::command]
async fn pick_site_folder(app: AppHandle, state: State<'_, AppState>) -> Result<DesktopStatus, String> {
    let selection = app.dialog().file().set_title("Choose Atelier-Kit site folder").blocking_pick_folder();
    let Some(folder) = selection else { return status(state.lifecycle.clone()).await; };
    // Picker path conversion/cancellation and preference transactions remain DH-03.
    let site_path = PathBuf::from(folder.to_string());
    let handle = state.lifecycle.clone();
    let preferences = app.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        handle.select_with_persistence(site_path, move |path| save_site_path(&preferences, path))
    }).await.map_err(|e| e.to_string())??;
    Ok(result)
}

#[tauri::command]
async fn start_studio(app: AppHandle, state: State<'_, AppState>) -> Result<DesktopStatus, String> {
    let result = operation(state.lifecycle.clone(), Operation::Start).await?;
    open_studio_window(&app)?;
    let _ = app.emit("studio-ready", &result);
    Ok(result)
}

#[tauri::command]
async fn stop_studio(state: State<'_, AppState>) -> Result<DesktopStatus, String> {
    operation(state.lifecycle.clone(), Operation::Stop).await
}

#[tauri::command]
async fn retry_cleanup(state: State<'_, AppState>) -> Result<DesktopStatus, String> {
    operation(state.lifecycle.clone(), Operation::RetryCleanup).await
}

#[tauri::command]
async fn open_preview(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    operation(state.lifecycle.clone(), Operation::Start).await?;
    app.opener().open_url(preview_url(), None::<&str>).map_err(|error| error.to_string())
}

#[tauri::command]
async fn open_site_folder(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let site_path = status(state.lifecycle.clone()).await?.site_path
        .ok_or_else(|| "No site folder selected.".to_string())?;

    app.opener()
        .open_path(site_path, None::<&str>)
        .map_err(|error| error.to_string())
}

fn build_tray_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let open_folder = MenuItem::with_id(app, "open-folder", "Open site folder", true, None::<&str>)?;
    let open_preview = MenuItem::with_id(app, "open-preview", "Open preview", true, None::<&str>)?;
    let stop_server = MenuItem::with_id(app, "stop-server", "Stop dev server", true, None::<&str>)?;
    let start = MenuItem::with_id(app, "start-studio", "Open studio", true, None::<&str>)?;
    let retry = MenuItem::with_id(app, "retry-cleanup", "Retry cleanup", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;

    Menu::with_items(
        app,
        &[&open_folder, &start, &open_preview, &stop_server, &retry, &quit],
    )
}

fn handle_tray_event(app: &AppHandle, event: TrayIconEvent) {
    if let TrayIconEvent::Click {
        button: MouseButton::Left,
        button_state: MouseButtonState::Up,
        ..
    } = event
    {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.show();
            let _ = window.set_focus();
        }
    }
}

fn show_failure(app: &AppHandle, error: String) {
    let _ = app.emit("lifecycle-error", &error);
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.set_focus();
    }
    app.dialog().message(error).title("Atelier Desktop lifecycle").show(|_| {});
}

fn handle_tray_menu(app: &AppHandle, id: &str) {
    if id == "quit" { request_exit(app); return; }
    let app = app.clone(); let id = id.to_owned();
    // Menu callbacks stay responsive while the same actor handles their work.
    tauri::async_runtime::spawn(async move {
        let handle = app.state::<AppState>().lifecycle.clone();
        let result: Result<(), String> = async {
            match id.as_str() {
                "open-folder" => {
                    let path = status(handle).await?.site_path.ok_or("No site folder selected.")?;
                    app.opener().open_path(path, None::<&str>).map_err(|e| e.to_string())?;
                }
                "start-studio" => { operation(handle, Operation::Start).await?; open_studio_window(&app)?; }
                "open-preview" => {
                    operation(handle, Operation::Start).await?;
                    app.opener().open_url(preview_url(), None::<&str>).map_err(|e| e.to_string())?;
                }
                "stop-server" => { operation(handle, Operation::Stop).await?; }
                "retry-cleanup" => { operation(handle, Operation::RetryCleanup).await?; }
                _ => {}
            }
            Ok(())
        }.await;
        if let Err(error) = result { show_failure(&app, error); }
    });
}

fn request_exit(app: &AppHandle) {
    let state = app.state::<AppState>();
    if state.exit_pending.swap(true, Ordering::AcqRel) { return; }
    let pending = state.lifecycle.begin_shutdown(); let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let result = tauri::async_runtime::spawn_blocking(move || pending.recv()
            .map_err(|_| "Lifecycle manager unavailable; cleanup unverified.".to_string())?)
            .await.map_err(|e| e.to_string()).and_then(|result| result);
        let state = app.state::<AppState>();
        match result {
            Ok(_) => { state.exit_permitted.store(true, Ordering::Release); app.exit(0); }
            Err(error) => {
                state.exit_pending.store(false, Ordering::Release);
                show_failure(&app, error);
            }
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let events = app.handle().clone();
            let lifecycle = manager::spawn(std::env::current_exe()?, STUDIO_PORT, Duration::from_secs(SERVER_WAIT_SECS), move |status| {
                let _ = events.emit("lifecycle-status", &status);
            });
            if let Some(saved) = load_saved_site_path(app.handle()) { let _ = lifecycle.select(saved); }
            app.manage(AppState { lifecycle, exit_pending: AtomicBool::new(false), exit_permitted: AtomicBool::new(false) });

            let menu = build_tray_menu(app.handle())?;
            let _tray = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("Atelier Desktop")
                .on_menu_event(|app, event| handle_tray_menu(app, event.id().as_ref()))
                .on_tray_icon_event(|tray, event| handle_tray_event(tray.app_handle(), event))
                .build(app)?;

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_status,
            pick_site_folder,
            start_studio,
            stop_studio,
            retry_cleanup,
            open_preview,
            open_site_folder
        ])
        .build(tauri::generate_context!())
        .expect("error while running Atelier Desktop")
        .run(|app, event| {
            match event {
                tauri::RunEvent::ExitRequested { api, .. } => {
                    if !app.state::<AppState>().exit_permitted.load(Ordering::Acquire) {
                        api.prevent_exit();
                        request_exit(app);
                    }
                }
                tauri::RunEvent::WindowEvent { event: tauri::WindowEvent::CloseRequested { api, .. }, .. }
                    if app.webview_windows().len() == 1
                        && !app.state::<AppState>().exit_permitted.load(Ordering::Acquire) => {
                    // Defer final-window closure so failed cleanup keeps a
                    // visible control surface. Other window closures stay normal.
                    api.prevent_close();
                    request_exit(app);
                }
                _ => {}
            }
        });
}
