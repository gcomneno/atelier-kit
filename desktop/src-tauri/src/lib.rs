// DH-01-LINUX: native lifecycle authority is compiled only on Linux.
#[cfg(target_os = "linux")]
pub mod lifecycle;

#[cfg(target_os = "linux")]
mod linux_backend {
use crate::lifecycle;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use lifecycle::manager::{self, ManagerHandle, Operation, Status as DesktopStatus};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, Url, WebviewUrl, WebviewWindowBuilder};
use tauri::webview::NewWindowResponse;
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

// Studio is a remote-origin webview. Its preview requests must not acquire
// general opener IPC authority; only these existing local Visitor links qualify.
fn valid_studio_preview(url: &Url) -> bool {
    if url.scheme() != "http" || url.host_str() != Some(STUDIO_HOST)
        || url.port() != Some(STUDIO_PORT) || !url.username().is_empty()
        || url.password().is_some() || url.query().is_some() || url.fragment().is_some()
    {
        return false;
    }
    if url.path() == PREVIEW_PATH { return true; }
    let Some(id) = url.path().strip_prefix("/items/")
        .or_else(|| url.path().strip_prefix("/news/")) else { return false; };
    // Match Studio's existing ID syntax: lowercase alphanumeric segments.
    id.split('-').all(|segment| !segment.is_empty()
        && segment.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()))
}

fn open_studio_preview(
    url: &Url,
    server_running: bool,
    closing: bool,
    opener: impl FnOnce(&str) -> Result<(), String>,
) -> Result<(), String> {
    if !valid_studio_preview(url) {
        return Err("Only local Visitor previews can be opened from Atelier Studio. Open other links in your browser.".into());
    }
    if !server_running || closing {
        return Err("The selected site's preview server is not running. Reopen Studio from Atelier Desktop and retry.".into());
    }
    opener(url.as_str()).map_err(|error| {
        format!("Could not open the preview in your default browser. Check the browser and retry. {error}")
    })
}

#[cfg(test)]
mod preview_tests {
    use super::*;
    use std::cell::Cell;

    #[test]
    fn only_existing_visitor_preview_routes_at_the_exact_loopback_origin_are_allowed() {
        for target in [
            "http://127.0.0.1:5173/",
            "http://127.0.0.1:5173/items/first-draft",
            "http://127.0.0.1:5173/news/spring-announcement",
            "http://127.0.0.1:5173/items/a1-b2",
        ] {
            let url = Url::parse(target).unwrap();
            let called = Cell::new(false);
            open_studio_preview(&url, true, false, |value| {
                assert_eq!(value, target);
                called.set(true);
                Ok(())
            }).unwrap();
            assert!(called.get());
        }
        for target in [
            "https://127.0.0.1:5173/",
            "http://localhost:5173/",
            "http://127.0.0.2:5173/",
            "http://[::1]:5173/",
            "http://127.0.0.1:5174/",
            "http://127.0.0.1.example.org:5173/",
            "http://127.0.0.1:5173@evil.example/",
            "http://user:pass@127.0.0.1:5173/",
            "http://127.0.0.1:5173/studio",
            "http://127.0.0.1:5173/items/",
            "http://127.0.0.1:5173/news/other/more",
            "http://127.0.0.1:5173/items/A",
            "http://127.0.0.1:5173/items/a--b",
            "http://127.0.0.1:5173/items/a%2Fb",
            "http://127.0.0.1:5173/?redirect=https://evil.example",
            "http://127.0.0.1:5173/#fragment",
            "file:///tmp/other",
            "javascript:alert(1)",
        ] {
            let url = Url::parse(target).unwrap();
            let err = open_studio_preview(&url, true, false, |_| {
                panic!("unexpected opener call for {target}")
            }).unwrap_err();
            assert!(err.contains("Only local Visitor previews"), "{target}: {err}");
        }
    }

    #[test]
    fn stopped_or_closing_server_cannot_open_and_opener_failure_is_actionable() {
        let url = Url::parse("http://127.0.0.1:5173/").unwrap();
        for (running, closing) in [(false, false), (true, true), (false, true)] {
            let error = open_studio_preview(&url, running, closing, |_| {
                panic!("preview must not open when the server is stopped or closing")
            }).unwrap_err();
            assert!(error.contains("Reopen Studio"));
        }
        let error = open_studio_preview(&url, true, false, |_| {
            Err("Synthetic browser launch failure".into())
        }).unwrap_err();
        assert!(error.contains("Check the browser and retry"));
        assert!(error.contains("Synthetic browser launch failure"));
    }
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

    let preview_app = app.clone();
    WebviewWindowBuilder::new(app, "studio", WebviewUrl::External(url))
        .on_new_window(move |url, _features| {
            let app = preview_app.clone();
            // The callback must return immediately; querying the lifecycle and
            // launching the default browser happen outside the webview thread.
            tauri::async_runtime::spawn(async move {
                let handle = app.state::<AppState>().lifecycle.clone();
                let result = match status(handle).await {
                    Ok(current) => open_studio_preview(
                        &url, current.server_running, current.closing,
                        |target| app.opener().open_url(target, None::<&str>).map_err(|e| e.to_string()),
                    ),
                    Err(error) => Err(format!("Preview is unavailable. Reopen Studio and retry. {error}")),
                };
                if let Err(error) = result {
                    app.dialog().message(error).title("Atelier Studio preview").show(|_| {});
                }
            });
            // No embedded popup or remote IPC is needed. The validated native
            // opener handles the one allowed destination instead.
            NewWindowResponse::Deny
        })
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

#[tauri::command]
fn get_backend_protocol() -> &'static str { "linux-lifecycle-v1" }

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        // The default injected click handler prevents _blank navigation and
        // invokes opener IPC, which is intentionally unavailable to remote Studio.
        .plugin(tauri_plugin_opener::Builder::new().open_js_links_on_click(false).build())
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
            get_backend_protocol,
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
}

// Preserve the baseline backend on all other targets.
#[cfg(not(target_os = "linux"))]
mod baseline_backend {
use std::fs;
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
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
    site_path: Mutex<Option<PathBuf>>,
    dev_server: Mutex<Option<Child>>,
    dev_server_site: Mutex<Option<PathBuf>>,
}

#[derive(Serialize)]
struct DesktopStatus {
    site_path: Option<String>,
    site_valid: bool,
    server_running: bool,
    studio_url: String,
    preview_url: String,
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

fn npm_command() -> &'static str {
    if cfg!(target_os = "windows") {
        "npm.cmd"
    } else {
        "npm"
    }
}

fn server_addr() -> SocketAddr {
    format!("{STUDIO_HOST}:{STUDIO_PORT}")
        .parse()
        .expect("valid studio address")
}

fn server_ready() -> bool {
    TcpStream::connect_timeout(&server_addr(), Duration::from_millis(400)).is_ok()
}

fn wait_for_server() -> Result<(), String> {
    let deadline = Instant::now() + Duration::from_secs(SERVER_WAIT_SECS);

    while Instant::now() < deadline {
        if server_ready() {
            return Ok(());
        }

        std::thread::sleep(Duration::from_millis(250));
    }

    Err(format!(
        "Timed out waiting for dev server at {STUDIO_HOST}:{STUDIO_PORT}."
    ))
}

fn same_site_path(a: &Path, b: &Path) -> bool {
    match (a.canonicalize(), b.canonicalize()) {
        (Ok(a_path), Ok(b_path)) => a_path == b_path,
        _ => a == b,
    }
}

fn dev_server_serves_site(state: &AppState, site_path: &Path) -> bool {
    server_ready()
        && state
            .dev_server_site
            .lock()
            .expect("dev server site lock")
            .as_ref()
            .is_some_and(|active| same_site_path(active, site_path))
}

fn stop_dev_server_state(state: &AppState) {
    let mut guard = state.dev_server.lock().expect("dev server lock");

    if let Some(mut child) = guard.take() {
        let _ = child.kill();
        let _ = child.wait();
    }

    *state
        .dev_server_site
        .lock()
        .expect("dev server site lock") = None;
}

fn stop_dev_server(state: &State<'_, AppState>) {
    stop_dev_server_state(state.inner());
}

fn start_dev_server_state(state: &AppState, site_path: &Path) -> Result<(), String> {
    stop_dev_server_state(state);

    if !is_valid_site_folder(site_path) {
        return Err("config/site.yaml not found in the selected folder.".into());
    }

    let child = Command::new(npm_command())
        .args([
            "run",
            "dev",
            "--",
            "--host",
            STUDIO_HOST,
            "--port",
            &STUDIO_PORT.to_string(),
        ])
        .current_dir(site_path)
        .env("ATELIER_STUDIO", "1")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|error| {
            format!(
                "Could not start npm run dev. Is Node.js installed? ({error})"
            )
        })?;

    *state.dev_server.lock().expect("dev server lock") = Some(child);
    *state
        .dev_server_site
        .lock()
        .expect("dev server site lock") = Some(site_path.to_path_buf());

    wait_for_server()
}

fn ensure_dev_server_for_site(state: &AppState, site_path: &Path) -> Result<(), String> {
    if dev_server_serves_site(state, site_path) {
        return Ok(());
    }

    stop_dev_server_state(state);

    if server_ready() {
        return Err(format!(
            "Port {STUDIO_PORT} is already in use by another dev server (for example a previous site or a terminal session). \
             Use Stop dev server, close the other terminal, or run: fuser -k {STUDIO_PORT}/tcp"
        ));
    }

    start_dev_server_state(state, site_path)
}

fn build_status(state: &State<'_, AppState>) -> DesktopStatus {
    let site_path = state.site_path.lock().expect("site path lock").clone();
    let site_valid = site_path
        .as_ref()
        .map(|path| is_valid_site_folder(path))
        .unwrap_or(false);
    let server_running = server_ready();

    DesktopStatus {
        site_path: site_path.map(|path| path.to_string_lossy().to_string()),
        site_valid,
        server_running,
        studio_url: studio_url(),
        preview_url: preview_url(),
    }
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
fn get_status(state: State<'_, AppState>) -> DesktopStatus {
    build_status(&state)
}

#[tauri::command]
async fn pick_site_folder(app: AppHandle, state: State<'_, AppState>) -> Result<DesktopStatus, String> {
    let selection = app
        .dialog()
        .file()
        .set_title("Choose Atelier-Kit site folder")
        .blocking_pick_folder();

    let Some(folder) = selection else {
        return Ok(build_status(&state));
    };

    let site_path = PathBuf::from(folder.to_string());

    if !is_valid_site_folder(&site_path) {
        return Err(
            "This folder is not an Atelier-Kit site (missing config/site.yaml).".into(),
        );
    }

    let path_changed = state
        .site_path
        .lock()
        .expect("site path lock")
        .as_ref()
        .map(|current| !same_site_path(current, &site_path))
        .unwrap_or(true);

    if path_changed {
        stop_dev_server_state(state.inner());
    }

    save_site_path(&app, &site_path)?;
    *state.site_path.lock().expect("site path lock") = Some(site_path);

    Ok(build_status(&state))
}

#[tauri::command]
async fn start_studio(app: AppHandle, state: State<'_, AppState>) -> Result<DesktopStatus, String> {
    let site_path = state
        .site_path
        .lock()
        .expect("site path lock")
        .clone()
        .ok_or_else(|| "Choose a site folder first.".to_string())?;

    ensure_dev_server_for_site(state.inner(), &site_path)?;

    open_studio_window(&app)?;
    let status = build_status(&state);
    let _ = app.emit("studio-ready", &status);

    Ok(status)
}

#[tauri::command]
fn stop_studio(state: State<'_, AppState>) -> DesktopStatus {
    stop_dev_server(&state);
    build_status(&state)
}

#[tauri::command]
async fn open_preview(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let site_path = state
        .site_path
        .lock()
        .expect("site path lock")
        .clone()
        .ok_or_else(|| "Choose a site folder and start the studio first.".to_string())?;

    ensure_dev_server_for_site(state.inner(), &site_path)?;

    app.opener()
        .open_url(preview_url(), None::<&str>)
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn open_site_folder(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let site_path = state
        .site_path
        .lock()
        .expect("site path lock")
        .clone()
        .ok_or_else(|| "No site folder selected.".to_string())?;

    app.opener()
        .open_path(site_path.to_string_lossy(), None::<&str>)
        .map_err(|error| error.to_string())
}

fn build_tray_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let open_folder = MenuItem::with_id(app, "open-folder", "Open site folder", true, None::<&str>)?;
    let open_preview = MenuItem::with_id(app, "open-preview", "Open preview", true, None::<&str>)?;
    let stop_server = MenuItem::with_id(app, "stop-server", "Stop dev server", true, None::<&str>)?;
    let quit = PredefinedMenuItem::quit(app, Some("Quit"))?;

    Menu::with_items(
        app,
        &[&open_folder, &open_preview, &stop_server, &quit],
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

fn handle_tray_menu(app: &AppHandle, id: &str) {
    let state = app.state::<AppState>();

    match id {
        "open-folder" => {
            if let Some(site_path) = state.site_path.lock().expect("site path lock").clone() {
                let _ = app
                    .opener()
                    .open_path(site_path.to_string_lossy(), None::<&str>);
            }
        }
        "open-preview" => {
            if let Some(site_path) = state.site_path.lock().expect("site path lock").clone() {
                if ensure_dev_server_for_site(state.inner(), &site_path).is_ok() {
                    let _ = app
                        .opener()
                        .open_url(preview_url(), None::<&str>);
                }
            }
        }
        "stop-server" => {
            stop_dev_server_state(state.inner());
        }
        _ => {}
    }
}

#[tauri::command]
fn get_backend_protocol() -> &'static str { "baseline-v1" }

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppState {
            site_path: Mutex::new(None),
            dev_server: Mutex::new(None),
            dev_server_site: Mutex::new(None),
        })
        .setup(|app| {
            if let Some(saved) = load_saved_site_path(app.handle()) {
                *app
                    .state::<AppState>()
                    .site_path
                    .lock()
                    .expect("site path lock") = Some(saved);
            }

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
            get_backend_protocol,
            get_status,
            pick_site_folder,
            start_studio,
            stop_studio,
            open_preview,
            open_site_folder
        ])
        .build(tauri::generate_context!())
        .expect("error while running Atelier Desktop")
        .run(|app, event| {
            if let tauri::RunEvent::ExitRequested { .. } = event {
                stop_dev_server_state(app.state::<AppState>().inner());
            }
        });
}
}

#[cfg(target_os = "linux")]
pub use linux_backend::run;
#[cfg(not(target_os = "linux"))]
pub use baseline_backend::run;
