// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    #[cfg(target_os = "linux")]
    if let Some(code) = atelier_desktop_lib::lifecycle::linux::private_entry() {
        std::process::exit(code);
    }
    #[cfg(target_os = "windows")]
    if let Some(code) = atelier_desktop_lib::lifecycle::windows::private_entry() {
        std::process::exit(code);
    }
    atelier_desktop_lib::run()
}
