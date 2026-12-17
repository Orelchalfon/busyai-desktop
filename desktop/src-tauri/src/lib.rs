//! BusyAI Desktop: a tray app for Windows on the Freefall client core.
//!
//! The window is a small popover: type a request, watch what the agent does,
//! approve or refuse each risky step. Ctrl+Shift+Space shows and hides it;
//! closing it keeps the app in the tray.

mod bridge;
mod events;
mod session;
mod task;

use std::sync::Arc;

use serde::Serialize;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, RunEvent, State, WindowEvent};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

use events::CHANNEL;
use session::{Emit, Worker};
use task::TaskRequest;

/// Shown in the UI; the shortcut itself is registered in `setup`.
const SHORTCUT_LABEL: &str = "Ctrl+Shift+Space";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    version: &'static str,
    platform: &'static str,
    /// True when the fake backends run: nothing on this computer is captured.
    fake: bool,
    shortcut: &'static str,
}

#[tauri::command]
fn app_info(worker: State<'_, Worker>) -> AppInfo {
    AppInfo {
        version: env!("CARGO_PKG_VERSION"),
        platform: std::env::consts::OS,
        fake: worker.fake(),
        shortcut: SHORTCUT_LABEL,
    }
}

#[tauri::command]
fn start_task(
    app: AppHandle,
    worker: State<'_, Worker>,
    request: TaskRequest,
) -> Result<(), String> {
    let emit: Emit = Arc::new(move |event| {
        // A closed webview cannot be told; the session goes on regardless.
        let _ = app.emit(CHANNEL, event);
    });
    worker.start(request, emit)
}

#[tauri::command]
fn stop_task(worker: State<'_, Worker>) {
    worker.stop();
}

#[tauri::command]
fn answer(worker: State<'_, Worker>, id: u64, yes: bool) -> bool {
    worker.answer(id, yes)
}

fn show(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

fn toggle(app: &AppHandle) {
    let Some(w) = app.get_webview_window("main") else {
        return;
    };
    let shown = w.is_visible().unwrap_or(false) && w.is_focused().unwrap_or(false);
    if shown {
        let _ = w.hide();
    } else {
        show(app);
    }
}

fn tray(app: &tauri::App) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "פתיחה · Open", true, None::<&str>)?;
    let stop = MenuItem::with_id(app, "stop", "עצירה · Stop", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "יציאה · Quit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &stop, &quit])?;
    let mut builder = TrayIconBuilder::with_id("main")
        .tooltip("BusyAI")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show(app),
            "stop" => app.state::<Worker>().stop(),
            "quit" => {
                app.state::<Worker>().shutdown();
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

pub fn run() {
    let shortcut = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::Space);
    let app = tauri::Builder::default()
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, pressed, event| {
                    if *pressed == shortcut && event.state() == ShortcutState::Pressed {
                        toggle(app);
                    }
                })
                .build(),
        )
        .setup(move |app| {
            let python = session::brain_python(app.path().resource_dir().ok());
            app.manage(Worker::new(python, session::use_fakes()));
            // Another program may hold the shortcut: the tray still works.
            if let Err(e) = app.global_shortcut().register(shortcut) {
                eprintln!("cannot register {SHORTCUT_LABEL}: {e}");
            }
            tray(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the window keeps the app in the tray.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            app_info, start_task, stop_task, answer
        ])
        .build(tauri::generate_context!())
        .expect("error while building BusyAI Desktop");
    app.run(|app, event| {
        if let RunEvent::ExitRequested { .. } | RunEvent::Exit = event {
            app.state::<Worker>().shutdown();
        }
    });
}
