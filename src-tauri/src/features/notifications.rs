//! Avisos do sistema quando o app está no ícone (AC-17): a conta ativa trocou, todas ficaram bloqueadas
//! ou uma voltou. A regra (o que mudou, sem repetir, sem duplicar o `cca`) é de `cca_core::notifications`;
//! aqui ficam a leitura periódica do `status`, as escolhas da pessoa guardadas em arquivo e o envio.

use std::path::PathBuf;
use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use cca_core::client::insights::Reading;
use cca_core::notifications::{
    Detector, NoticeKind, Prefs, covered_by_cca, load_prefs, save_prefs, select, text,
};
use cca_core::status::StatusReport;
use serde::Serialize;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_notification::{NotificationExt, PermissionState};

use super::cca::{CcaState, client_for, off_the_ui_thread};
use super::panel::PANEL_WINDOW;
use crate::MAIN_WINDOW;

/// O `status` vem do cache do `cca` (cerca de 0,2 s): ler a cada minuto não pesa.
const POLL: Duration = Duration::from_secs(60);
const PREFS_FILE: &str = "notifications.json";

#[derive(Default)]
pub struct NotificationsState {
    prefs: Mutex<Prefs>,
    file: Mutex<Option<PathBuf>>,
}

impl NotificationsState {
    fn prefs(&self) -> Prefs {
        self.prefs.lock().map(|prefs| *prefs).unwrap_or_default()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Permission {
    Granted,
    Denied,
    /// Ainda não foi pedida: o sistema pergunta na primeira vez.
    Prompt,
}

impl From<PermissionState> for Permission {
    fn from(state: PermissionState) -> Self {
        match state {
            PermissionState::Granted => Self::Granted,
            PermissionState::Denied => Self::Denied,
            PermissionState::Prompt | PermissionState::PromptWithRationale => Self::Prompt,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NotificationsView {
    prefs: Prefs,
    /// Avisos que o `cca` já manda pelo sistema ou pelo WhatsApp; o app não os repete.
    covered_by_cca: Vec<NoticeKind>,
    permission: Permission,
}

/// Carrega as escolhas guardadas e começa a olhar o `status` em segundo plano.
pub fn start(app: &AppHandle) {
    let state = app.state::<NotificationsState>();
    if let Ok(directory) = app.path().app_config_dir() {
        let file = directory.join(PREFS_FILE);
        if let Ok(mut prefs) = state.prefs.lock() {
            *prefs = load_prefs(&file);
        }
        if let Ok(mut slot) = state.file.lock() {
            *slot = Some(file);
        }
    }
    let app = app.clone();
    thread::spawn(move || watch(&app));
}

/// Alguma janela do app está visível e com o foco: quem olha o app não precisa de aviso.
fn app_in_front(app: &AppHandle) -> bool {
    [MAIN_WINDOW, PANEL_WINDOW].iter().any(|label| {
        app.get_webview_window(label).is_some_and(|window| {
            window.is_visible().unwrap_or(false)
                && window.is_focused().unwrap_or(false)
                && !window.is_minimized().unwrap_or(false)
        })
    })
}

/// Textos (título, corpo) dos avisos devidos para esta leitura do `status`.
fn due_texts(
    detector: &mut Detector,
    report: &StatusReport,
    prefs: &Prefs,
    covered: impl FnOnce() -> Vec<NoticeKind>,
    app_in_front: bool,
    locale: Option<&str>,
) -> Vec<(String, String)> {
    let found = detector.observe(report);
    if found.is_empty() {
        return Vec::new();
    }
    select(found, prefs, &covered(), app_in_front)
        .iter()
        .map(|notice| text(notice, locale))
        .collect()
}

fn watch(app: &AppHandle) {
    let mut detector = Detector::default();
    let locale = sys_locale::get_locale();
    loop {
        thread::sleep(POLL);
        let choice = app.state::<CcaState>().choice();
        let client = client_for(&choice);
        let Ok(report) = client.status(false) else {
            continue;
        };
        let prefs = app.state::<NotificationsState>().prefs();
        let due = due_texts(
            &mut detector,
            &report,
            &prefs,
            // Sem conseguir ler o que o `cca` avisa, o app avisa: a pessoa pode desligar o tipo.
            || {
                client
                    .read(Reading::NotifyStatus)
                    .map(|status| covered_by_cca(&status))
                    .unwrap_or_default()
            },
            app_in_front(app),
            locale.as_deref(),
        );
        if due.is_empty() || permission(app) != Permission::Granted {
            continue;
        }
        for (title, body) in due {
            // Falhar ao mostrar um aviso não tem o que desfazer; o próximo acontecimento tenta de novo.
            let _ = app.notification().builder().title(title).body(body).show();
        }
    }
}

fn permission(app: &AppHandle) -> Permission {
    app.notification()
        .permission_state()
        .map_or(Permission::Denied, Permission::from)
}

async fn view(app: AppHandle, choice: super::cca::EnvironmentChoice) -> NotificationsView {
    let prefs = app.state::<NotificationsState>().prefs();
    let covered = off_the_ui_thread(move || client_for(&choice).read(Reading::NotifyStatus))
        .await
        .map(|status| covered_by_cca(&status))
        .unwrap_or_default();
    NotificationsView {
        prefs,
        covered_by_cca: covered,
        permission: permission(&app),
    }
}

#[tauri::command]
pub async fn notifications_state(
    app: AppHandle,
    cca: State<'_, CcaState>,
) -> Result<NotificationsView, &'static str> {
    Ok(view(app, cca.choice()).await)
}

/// Guarda as escolhas. Ligar um tipo pela primeira vez pede a permissão do sistema.
#[tauri::command]
pub async fn notifications_set(
    app: AppHandle,
    cca: State<'_, CcaState>,
    prefs: Prefs,
) -> Result<NotificationsView, &'static str> {
    let state = app.state::<NotificationsState>();
    let file = state.file.lock().ok().and_then(|slot| slot.clone());
    if let Some(file) = file {
        save_prefs(&file, &prefs).map_err(|_| "notifications-unavailable")?;
    }
    if let Ok(mut current) = state.prefs.lock() {
        *current = prefs;
    }
    let any_on = prefs.active_changed || prefs.all_blocked || prefs.account_returned;
    if any_on && permission(&app) == Permission::Prompt {
        // A resposta aparece em `permission` na próxima leitura; recusar não é erro do app.
        let _ = app.notification().request_permission();
    }
    Ok(view(app, cca.choice()).await)
}

#[cfg(test)]
mod tests {
    use cca_core::status::{
        AccountClass, AccountState, AccountStatus, AccountUsage, Slot, StatusReport,
    };

    use super::*;

    fn account(id: &str) -> AccountStatus {
        AccountStatus {
            id: id.to_owned(),
            label: id.to_uppercase(),
            class: AccountClass::Work,
            org_name: None,
            email_masked: None,
            account_hash: None,
            same_real_account_as: Vec::new(),
            state: AccountState::Available,
            in_slot: false,
            blocked_reason: None,
            usage: AccountUsage {
                measured: true,
                measured_at: "2026-12-14T09:00:00.000Z".to_owned(),
                five_hour_percent: None,
                five_hour_resets_at: None,
                weekly_percent: None,
                weekly_resets_at: None,
                blocked: false,
                blocked_until: None,
                headroom_percent: None,
            },
        }
    }

    fn report(active: &str, changed_at: &str) -> StatusReport {
        StatusReport {
            version: 1,
            generated_at: "2026-12-14T09:00:00.000Z".to_owned(),
            live: false,
            accounts: vec![account("a"), account("b")],
            slot: Some(Slot {
                active_account_id: Some(active.to_owned()),
                changed_at: Some(changed_at.to_owned()),
            }),
        }
    }

    #[test]
    fn given_a_switch_with_the_app_in_the_icon_when_due_then_one_text_in_the_computer_language() {
        let mut detector = Detector::default();
        due_texts(
            &mut detector,
            &report("a", "t1"),
            &Prefs::default(),
            Vec::new,
            false,
            None,
        );

        let shown = due_texts(
            &mut detector,
            &report("b", "t2"),
            &Prefs::default(),
            Vec::new,
            false,
            Some("pt-BR"),
        );

        assert_eq!(shown.len(), 1);
        assert_eq!(shown[0].0, "Conta ativa trocada");
        assert!(shown[0].1.contains('B'));
    }

    #[test]
    fn given_cca_already_notifies_swaps_when_due_then_the_app_stays_quiet() {
        let mut detector = Detector::default();
        due_texts(
            &mut detector,
            &report("a", "t1"),
            &Prefs::default(),
            Vec::new,
            false,
            None,
        );

        let shown = due_texts(
            &mut detector,
            &report("b", "t2"),
            &Prefs::default(),
            || vec![NoticeKind::ActiveChanged],
            false,
            None,
        );

        assert!(shown.is_empty());
    }

    #[test]
    fn given_the_app_in_front_when_due_then_nothing_is_shown_and_the_event_is_not_replayed_later() {
        let mut detector = Detector::default();
        due_texts(
            &mut detector,
            &report("a", "t1"),
            &Prefs::default(),
            Vec::new,
            false,
            None,
        );
        let in_front = due_texts(
            &mut detector,
            &report("b", "t2"),
            &Prefs::default(),
            Vec::new,
            true,
            None,
        );

        let later = due_texts(
            &mut detector,
            &report("b", "t2"),
            &Prefs::default(),
            Vec::new,
            false,
            None,
        );

        assert!(in_front.is_empty());
        assert!(later.is_empty());
    }

    #[test]
    fn given_the_switch_type_turned_off_when_due_then_nothing_is_shown() {
        let mut detector = Detector::default();
        let prefs = Prefs {
            active_changed: false,
            ..Prefs::default()
        };
        due_texts(
            &mut detector,
            &report("a", "t1"),
            &prefs,
            Vec::new,
            false,
            None,
        );

        let shown = due_texts(
            &mut detector,
            &report("b", "t2"),
            &prefs,
            Vec::new,
            false,
            None,
        );

        assert!(shown.is_empty());
    }

    #[test]
    fn given_the_system_permission_states_when_mapped_then_both_prompt_kinds_mean_not_asked_yet() {
        assert_eq!(
            Permission::from(PermissionState::Granted),
            Permission::Granted
        );
        assert_eq!(
            Permission::from(PermissionState::Denied),
            Permission::Denied
        );
        assert_eq!(
            Permission::from(PermissionState::PromptWithRationale),
            Permission::Prompt
        );
    }
}
