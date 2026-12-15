//! Casca do app: janela, ícone na barra ou bandeja e composição das funcionalidades.

mod features;
mod tray;

use tauri::{Manager, WindowEvent};
use tauri_plugin_autostart::MacosLauncher;

pub const MAIN_WINDOW: &str = "main";

pub fn run() -> tauri::Result<()> {
    tauri::Builder::default()
        // Instância única: abrir de novo traz a primeira à frente. Precisa ser o primeiro plugin.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            features::panel::open_main(app);
        }))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_positioner::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec![features::startup::HIDDEN_ARG]),
        ))
        .manage(features::cca::CcaState::default())
        .manage(features::accounts::AccountSessions::default())
        .manage(features::panel::PanelState::default())
        .manage(features::notifications::NotificationsState::default())
        .invoke_handler(tauri::generate_handler![
            features::cca::cca_status,
            features::cca::cca_probe,
            features::cca::cca_usage_tokens,
            features::cca::cca_auto_decisions,
            features::cca::cca_auto_simulate,
            features::cca::cca_list_distributions,
            features::cca::cca_choose_environment,
            features::accounts::account_session_start,
            features::accounts::account_session_decide,
            features::accounts::account_session_code,
            features::accounts::account_session_cancel,
            features::accounts::account_open_browser,
            features::accounts::claude_probe,
            features::settings::cca_read,
            features::settings::cca_schedule,
            features::notifications::notifications_state,
            features::notifications::notifications_set,
            features::panel::panel_open_main,
            features::panel::panel_fit,
            features::startup::startup_status,
            features::startup::startup_set,
        ])
        .setup(|app| {
            let locale = sys_locale::get_locale();
            tray::install(app.handle(), locale.as_deref())?;
            features::panel::build(app.handle())?;
            features::notifications::start(app.handle());
            // Aberto pelo início automático: sobe só no ícone, sem janela.
            if !features::startup::launched_hidden(std::env::args())
                && let Some(window) = app.get_webview_window(MAIN_WINDOW)
            {
                tray::reveal(&window);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            match event {
                // Fechar a janela só esconde: o app continua no ícone até "Sair".
                WindowEvent::CloseRequested { api, .. } if window.hide().is_ok() => {
                    api.prevent_close();
                }
                WindowEvent::Focused(false) => features::panel::on_blur(window),
                _ => {}
            }
        })
        .build(tauri::generate_context!())?
        .run(on_run_event);
    Ok(())
}

/// Clicar no ícone do Dock volta a mostrar a janela escondida.
#[cfg(target_os = "macos")]
fn on_run_event(app: &tauri::AppHandle, event: tauri::RunEvent) {
    if let tauri::RunEvent::Reopen { .. } = event
        && let Some(window) = app.get_webview_window(MAIN_WINDOW)
    {
        tray::reveal(&window);
    }
}

#[cfg(not(target_os = "macos"))]
fn on_run_event(_app: &tauri::AppHandle, _event: tauri::RunEvent) {}
