//! Painel compacto que abre junto do ícone da barra ou da bandeja (AC-04, AC-06).

use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Window};
use tauri_plugin_positioner::{Position, WindowExt};

use crate::MAIN_WINDOW;

pub const PANEL_WINDOW: &str = "panel";
/// A tela escolhe o painel pelo trecho do endereço (`src/main.tsx`).
const PANEL_URL: &str = "index.html#/panel";
/// Largura fixa; a altura nasce do conteúdo (`panel_fit`). A altura inicial vale só até a tela medir.
const PANEL_WIDTH: f64 = 400.0;
const PANEL_INITIAL_HEIGHT: f64 = 480.0;
/// Menor altura: abaixo disso o diálogo de confirmação da troca não cabe na janela.
const MIN_HEIGHT: f64 = 360.0;
/// Folga entre o painel e a borda da área útil (abaixo da barra de menus, acima do Dock ou da barra de tarefas).
const EDGE_GAP: f64 = 8.0;
/// Clicar no ícone com o painel aberto o tira do foco antes do clique chegar; sem esta folga o
/// mesmo clique que fecha o painel o abriria de novo.
const BLUR_GRACE: Duration = Duration::from_millis(300);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Toggle {
    Open,
    Close,
    /// O clique é o que acabou de tirar o painel do foco: o painel já fechou, não reabrir.
    Ignore,
}

pub fn decide(visible: bool, since_blur_hide: Option<Duration>) -> Toggle {
    if visible {
        return Toggle::Close;
    }
    match since_blur_hide {
        Some(elapsed) if elapsed < BLUR_GRACE => Toggle::Ignore,
        _ => Toggle::Open,
    }
}

/// O painel abre abaixo do ícone na barra de menus (macOS) e acima dele na barra de tarefas (Windows).
pub fn anchor(windows: bool) -> Position {
    if windows {
        Position::TrayBottomCenter
    } else {
        Position::TrayCenter
    }
}

/// Retângulo em pixels lógicos (x, y a partir do canto superior esquerdo da tela).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// Onde o painel fica quando o conteúdo pede `wanted` de altura: cresce até caber, para na área útil da tela
/// (sem barra de menus nem Dock, menos a folga) e, se ficaria para fora, volta para dentro.
/// `grow_up`: a borda de baixo é a âncora (barra de tarefas do Windows); senão é a de cima (barra de menus).
pub fn fit(work: Rect, wanted: f64, current: Rect, grow_up: bool) -> Rect {
    let most = (work.height - 2.0 * EDGE_GAP).max(1.0);
    let height = wanted.max(MIN_HEIGHT).min(most);
    let width = current.width.min((work.width - 2.0 * EDGE_GAP).max(1.0));
    let y = if grow_up {
        current.y + current.height - height
    } else {
        current.y
    };
    let x_most = (work.x + work.width - EDGE_GAP - width).max(work.x + EDGE_GAP);
    let y_most = (work.y + work.height - EDGE_GAP - height).max(work.y + EDGE_GAP);
    Rect {
        x: current.x.max(work.x + EDGE_GAP).min(x_most),
        y: y.max(work.y + EDGE_GAP).min(y_most),
        width,
        height,
    }
}

#[derive(Default)]
pub struct PanelState {
    hidden_by_blur_at: Mutex<Option<Instant>>,
    /// Última altura que a tela pediu, para refazer o encaixe ao abrir (a tela pode ser outro monitor).
    wanted_height: Mutex<Option<f64>>,
}

impl PanelState {
    fn since_blur_hide(&self) -> Option<Duration> {
        self.hidden_by_blur_at
            .lock()
            .ok()
            .and_then(|at| at.map(|instant| instant.elapsed()))
    }

    fn wanted_height(&self) -> Option<f64> {
        self.wanted_height.lock().ok().and_then(|height| *height)
    }

    fn note_wanted_height(&self, height: f64) {
        if let Ok(mut wanted) = self.wanted_height.lock() {
            *wanted = Some(height);
        }
    }

    fn note_blur_hide(&self) {
        if let Ok(mut at) = self.hidden_by_blur_at.lock() {
            *at = Some(Instant::now());
        }
    }
}

/// Cria o painel escondido; abrir depois é só mostrar.
pub fn build(app: &AppHandle) -> tauri::Result<()> {
    WebviewWindowBuilder::new(app, PANEL_WINDOW, WebviewUrl::App(PANEL_URL.into()))
        .title("CCA Desktop")
        .inner_size(PANEL_WIDTH, PANEL_INITIAL_HEIGHT)
        .decorations(false)
        // Janela sem fundo: quem desenha o canto arredondado é o CSS do painel, e a sombra vem do sistema.
        // No macOS isso pede `macOSPrivateApi` (tauri.conf.json) e o recurso `macos-private-api` do tauri.
        .transparent(true)
        .shadow(true)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(false)
        .build()?;
    Ok(())
}

fn panel(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window(PANEL_WINDOW)
}

/// Clique no ícone: abre o painel junto dele, ou fecha se já está aberto.
pub fn toggle(app: &AppHandle) {
    let Some(window) = panel(app) else { return };
    let since = app.state::<PanelState>().since_blur_hide();
    match decide(window.is_visible().unwrap_or(false), since) {
        Toggle::Close => {
            let _ = window.hide();
        }
        Toggle::Ignore => {}
        Toggle::Open => {
            // Se o ícone ainda não informou onde está, o painel abre onde estiver; nada a desfazer.
            let _ = window.move_window_constrained(anchor(cfg!(windows)));
            // O monitor do ícone pode não ser o da última medida: refaz o encaixe antes de mostrar.
            if let Some(height) = app.state::<PanelState>().wanted_height() {
                let _ = apply_fit(&window, height);
            }
            let _ = window.show().and_then(|()| window.set_focus());
        }
    }
}

/// Perder o foco esconde o painel, como um menu.
pub fn on_blur(window: &Window) {
    if window.label() != PANEL_WINDOW {
        return;
    }
    if window.hide().is_ok() {
        window.app_handle().state::<PanelState>().note_blur_hide();
    }
}

/// Mostra a janela completa e guarda o painel.
pub fn open_main(app: &AppHandle) -> bool {
    if let Some(window) = panel(app) {
        let _ = window.hide();
    }
    match app.get_webview_window(MAIN_WINDOW) {
        Some(main) => crate::tray::reveal(&main),
        None => false,
    }
}

fn logical_rect(position: (i32, i32), size: (u32, u32), scale: f64) -> Rect {
    Rect {
        x: f64::from(position.0) / scale,
        y: f64::from(position.1) / scale,
        width: f64::from(size.0) / scale,
        height: f64::from(size.1) / scale,
    }
}

/// Muda a altura do painel para `wanted` (pixels lógicos), dentro da área útil do monitor onde ele está.
fn apply_fit(window: &WebviewWindow, wanted: f64) -> tauri::Result<()> {
    let monitor = match window.current_monitor()? {
        Some(monitor) => monitor,
        None => match window.primary_monitor()? {
            Some(monitor) => monitor,
            None => return Ok(()),
        },
    };
    let scale = monitor.scale_factor();
    let area = monitor.work_area();
    let work = logical_rect(
        (area.position.x, area.position.y),
        (area.size.width, area.size.height),
        scale,
    );
    let at = window.outer_position()?;
    let size = window.outer_size()?;
    let current = logical_rect((at.x, at.y), (size.width, size.height), scale);
    let next = fit(work, wanted, current, cfg!(windows));
    if next == current {
        return Ok(());
    }
    window.set_size(tauri::LogicalSize::new(next.width, next.height))?;
    window.set_position(tauri::LogicalPosition::new(next.x, next.y))
}

/// A tela mediu o conteúdo (pixels lógicos): o painel cresce até caber ou até o limite da tela.
/// Devolve false se o pedido não é um número útil ou se o sistema recusou.
#[tauri::command]
pub fn panel_fit(app: AppHandle, height: f64) -> bool {
    if !height.is_finite() || height <= 0.0 {
        return false;
    }
    app.state::<PanelState>().note_wanted_height(height);
    panel(&app).is_some_and(|window| apply_fit(&window, height).is_ok())
}

#[tauri::command]
pub fn panel_open_main(app: AppHandle) -> bool {
    open_main(&app)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn given_a_visible_panel_when_the_icon_is_clicked_then_it_closes() {
        assert_eq!(decide(true, None), Toggle::Close);
    }

    #[test]
    fn given_a_hidden_panel_when_the_icon_is_clicked_then_it_opens() {
        assert_eq!(decide(false, None), Toggle::Open);
        assert_eq!(decide(false, Some(Duration::from_secs(5))), Toggle::Open);
    }

    #[test]
    fn given_the_panel_just_lost_focus_when_the_same_click_arrives_then_it_does_not_reopen() {
        assert_eq!(
            decide(false, Some(Duration::from_millis(40))),
            Toggle::Ignore
        );
    }

    #[test]
    fn given_the_platform_when_anchoring_then_the_panel_opens_away_from_the_screen_edge() {
        assert!(matches!(anchor(true), Position::TrayBottomCenter));
        assert!(matches!(anchor(false), Position::TrayCenter));
    }

    const SCREEN: Rect = Rect {
        x: 0.0,
        y: 25.0,
        width: 1440.0,
        height: 800.0,
    };

    fn panel_at(y: f64, height: f64) -> Rect {
        Rect {
            x: 1000.0,
            y,
            width: PANEL_WIDTH,
            height,
        }
    }

    #[test]
    fn given_content_that_fits_when_fitting_then_the_panel_grows_to_it_and_keeps_its_top() {
        let next = fit(SCREEN, 600.0, panel_at(40.0, 480.0), false);
        assert_eq!((next.height, next.y, next.x), (600.0, 40.0, 1000.0));
    }

    #[test]
    fn given_content_taller_than_the_screen_when_fitting_then_it_stops_at_the_work_area_with_a_gap()
    {
        let next = fit(SCREEN, 5000.0, panel_at(40.0, 480.0), false);
        assert_eq!(next.height, SCREEN.height - 2.0 * EDGE_GAP);
        assert_eq!(next.y, SCREEN.y + EDGE_GAP);
        assert!(next.y + next.height <= SCREEN.y + SCREEN.height - EDGE_GAP);
    }

    #[test]
    fn given_little_content_when_fitting_then_it_never_goes_below_the_minimum() {
        assert_eq!(
            fit(SCREEN, 90.0, panel_at(40.0, 480.0), false).height,
            MIN_HEIGHT
        );
    }

    #[test]
    fn given_a_panel_near_the_bottom_when_it_grows_then_it_moves_up_to_stay_inside() {
        let next = fit(SCREEN, 600.0, panel_at(500.0, 300.0), false);
        assert_eq!(next.y + next.height, SCREEN.y + SCREEN.height - EDGE_GAP);
    }

    #[test]
    fn given_a_bottom_anchored_panel_when_it_grows_then_the_bottom_edge_stays() {
        let next = fit(SCREEN, 600.0, panel_at(400.0, 400.0), true);
        assert_eq!(next.y + next.height, 800.0);
    }

    #[test]
    fn given_a_panel_past_the_right_edge_when_fitting_then_it_comes_back_inside() {
        let current = Rect {
            x: 1300.0,
            ..panel_at(40.0, 480.0)
        };
        let next = fit(SCREEN, 480.0, current, false);
        assert_eq!(next.x + next.width, SCREEN.width - EDGE_GAP);
    }

    #[test]
    fn given_a_hidpi_monitor_when_converting_then_pixels_become_logical() {
        let rect = logical_rect((100, 50), (2880, 1600), 2.0);
        assert_eq!(
            rect,
            Rect {
                x: 50.0,
                y: 25.0,
                width: 1440.0,
                height: 800.0
            }
        );
    }

    #[test]
    fn given_no_blur_yet_when_asked_then_there_is_no_recent_hide() {
        let state = PanelState::default();
        assert_eq!(state.since_blur_hide(), None);
        state.note_blur_hide();
        assert!(state.since_blur_hide().is_some_and(|d| d < BLUR_GRACE));
    }
}
