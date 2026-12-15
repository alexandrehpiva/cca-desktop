use tauri::image::Image;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, WebviewWindow};

use crate::features::panel;

const OPEN: &str = "open";
const QUIT: &str = "quit";
/// macOS: imagem monocromática (template) de 44 px. O Tauri a entrega ao sistema sem escala (1 px = 1 pt) e o sistema a
/// limita a 22 pt de altura, ficando a imagem em 22 pt com 44 px de dados (nítida em tela Retina). O desenho de traço
/// fino tem 28 px (14 pt) de altura dentro dessa tela, como os ícones do sistema; encher a tela o deixaria grande.
/// A fonte é `tray-template.svg`, gerada por `scripts/build-tray-icon.sh`.
#[cfg(target_os = "macos")]
const ICON: &[u8] = include_bytes!("../icons/tray-template.png");
/// Windows: 32 px (16 px a 100%), o tamanho que a bandeja do sistema usa.
#[cfg(not(target_os = "macos"))]
const ICON: &[u8] = include_bytes!("../icons/tray-windows.png");

struct Labels {
    open: &'static str,
    quit: &'static str,
}

fn labels(locale: Option<&str>) -> Labels {
    match locale {
        Some(tag) if tag.to_ascii_lowercase().starts_with("pt") => Labels {
            open: "Abrir o CCA Desktop",
            quit: "Sair",
        },
        _ => Labels {
            open: "Open CCA Desktop",
            quit: "Quit",
        },
    }
}

/// Traz a janela à frente e diz se conseguiu.
pub fn reveal(window: &WebviewWindow) -> bool {
    // Falha ao mostrar ou focar não tem o que desfazer; o próximo clique tenta de novo.
    window.show().and_then(|()| window.set_focus()).is_ok()
}

pub fn install(app: &AppHandle, locale: Option<&str>) -> tauri::Result<()> {
    let text = labels(locale);
    let open = MenuItem::with_id(app, OPEN, text.open, true, None::<&str>)?;
    let quit = MenuItem::with_id(app, QUIT, text.quit, true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;

    TrayIconBuilder::new()
        .icon_templated(Image::from_bytes(ICON)?)
        .tooltip("CCA Desktop")
        .menu(&menu)
        // Clique esquerdo abre o painel compacto; o menu (abrir, sair) fica no clique direito.
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            tauri_plugin_positioner::on_tray_event(tray.app_handle(), &event);
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                panel::toggle(tray.app_handle());
            }
        })
        .on_menu_event(|app, event| match event.id.as_ref() {
            OPEN => {
                panel::open_main(app);
            }
            QUIT => app.exit(0),
            _ => {}
        })
        .build(app)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn given_a_portuguese_system_when_labels_are_chosen_then_the_menu_is_in_portuguese() {
        assert_eq!(labels(Some("pt-BR")).quit, "Sair");
    }

    #[test]
    fn given_an_unknown_system_language_when_labels_are_chosen_then_the_menu_is_in_english() {
        assert_eq!(labels(Some("fr-FR")).quit, "Quit");
        assert_eq!(labels(None).quit, "Quit");
    }
}
