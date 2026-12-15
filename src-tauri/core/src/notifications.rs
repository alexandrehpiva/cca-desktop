//! Quando o app avisa (AC-17): conta ativa trocou, todas ficaram bloqueadas ou uma voltou.
//!
//! Tudo aqui é regra pura: o detector compara duas leituras do `status`, a seleção aplica as escolhas da
//! pessoa e o que o próprio `cca` já avisa, e o texto sai na língua do computador. Quem envia a notificação
//! do sistema é a casca (`src-tauri/src/features/notifications.rs`).

use std::collections::{HashSet, VecDeque};
use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::status::{AccountState, StatusReport};

/// Quantas chaves de aviso já entregue o detector lembra; o suficiente para vários dias de uso.
const REMEMBERED: usize = 200;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum NoticeKind {
    ActiveChanged,
    AllBlocked,
    AccountReturned,
}

/// Quais avisos a pessoa quer; tudo ligado até ela desligar.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Prefs {
    pub active_changed: bool,
    pub all_blocked: bool,
    pub account_returned: bool,
}

impl Default for Prefs {
    fn default() -> Self {
        Self {
            active_changed: true,
            all_blocked: true,
            account_returned: true,
        }
    }
}

impl Prefs {
    pub fn allows(&self, kind: NoticeKind) -> bool {
        match kind {
            NoticeKind::ActiveChanged => self.active_changed,
            NoticeKind::AllBlocked => self.all_blocked,
            NoticeKind::AccountReturned => self.account_returned,
        }
    }
}

/// Lê as escolhas; arquivo ausente ou ilegível volta ao padrão em vez de impedir o app de abrir.
pub fn load_prefs(path: &Path) -> Prefs {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

pub fn save_prefs(path: &Path, prefs: &Prefs) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let temporary = path.with_extension("tmp");
    let text = serde_json::to_string_pretty(prefs).map_err(std::io::Error::other)?;
    std::fs::write(&temporary, text)?;
    std::fs::rename(&temporary, path)
}

/// Um aviso a mostrar. `key` identifica o acontecimento: o mesmo `key` nunca é entregue duas vezes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Notice {
    pub kind: NoticeKind,
    pub key: String,
    /// Nome da conta de que o aviso fala (a nova ativa, ou a que voltou).
    pub account: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct AccountView {
    id: String,
    label: String,
    state: AccountState,
    blocked_until: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct Snapshot {
    active: Option<(String, String)>,
    changed_at: Option<String>,
    accounts: Vec<AccountView>,
}

impl Snapshot {
    fn of(report: &StatusReport) -> Self {
        let active_id = report
            .slot
            .as_ref()
            .and_then(|slot| slot.active_account_id.clone());
        let label_of = |id: &str| {
            report
                .accounts
                .iter()
                .find(|account| account.id == id)
                .map_or_else(|| id.to_owned(), |account| account.label.clone())
        };
        Self {
            active: active_id.map(|id| {
                let label = label_of(&id);
                (id, label)
            }),
            changed_at: report
                .slot
                .as_ref()
                .and_then(|slot| slot.changed_at.clone()),
            accounts: report
                .accounts
                .iter()
                .map(|account| AccountView {
                    id: account.id.clone(),
                    label: account.label.clone(),
                    state: account.state,
                    blocked_until: account.usage.blocked_until.clone(),
                })
                .collect(),
        }
    }

    /// Todas as contas que se pode usar estão bloqueadas (sem login ou outra identidade não contam).
    fn all_blocked(&self) -> bool {
        let mut usable = self
            .accounts
            .iter()
            .filter(|account| {
                !matches!(
                    account.state,
                    AccountState::NoLogin | AccountState::IdentityMismatch
                )
            })
            .peekable();
        usable.peek().is_some() && usable.all(|account| account.state == AccountState::Blocked)
    }

    fn latest_block_end(&self) -> String {
        self.accounts
            .iter()
            .filter_map(|account| account.blocked_until.as_deref())
            .max()
            .unwrap_or_default()
            .to_owned()
    }
}

/// Compara leituras seguidas do `status` e diz o que mudou. A primeira leitura só define o ponto de
/// partida: abrir o app com tudo bloqueado não é um acontecimento novo.
#[derive(Debug, Default)]
pub struct Detector {
    previous: Option<Snapshot>,
    delivered: HashSet<String>,
    order: VecDeque<String>,
}

impl Detector {
    pub fn observe(&mut self, report: &StatusReport) -> Vec<Notice> {
        let now = Snapshot::of(report);
        let found = self
            .previous
            .as_ref()
            .map(|before| changes(before, &now))
            .unwrap_or_default();
        self.previous = Some(now);
        found
            .into_iter()
            .filter(|notice| self.remember(&notice.key))
            .collect()
    }

    /// `true` quando o aviso é novo; guarda a chave e esquece as mais antigas.
    fn remember(&mut self, key: &str) -> bool {
        if !self.delivered.insert(key.to_owned()) {
            return false;
        }
        self.order.push_back(key.to_owned());
        while self.order.len() > REMEMBERED {
            if let Some(old) = self.order.pop_front() {
                self.delivered.remove(&old);
            }
        }
        true
    }
}

fn changes(before: &Snapshot, now: &Snapshot) -> Vec<Notice> {
    let mut found = Vec::new();

    if let (Some((from, _)), Some((to, label))) = (&before.active, &now.active)
        && from != to
    {
        found.push(Notice {
            kind: NoticeKind::ActiveChanged,
            key: format!(
                "active:{from}>{to}@{}",
                now.changed_at.as_deref().unwrap_or_default()
            ),
            account: Some(label.clone()),
        });
    }

    if !before.all_blocked() && now.all_blocked() {
        found.push(Notice {
            kind: NoticeKind::AllBlocked,
            key: format!("all-blocked@{}", now.latest_block_end()),
            account: None,
        });
    }

    for earlier in before
        .accounts
        .iter()
        .filter(|account| account.state == AccountState::Blocked)
    {
        let back = now
            .accounts
            .iter()
            .find(|account| account.id == earlier.id)
            .is_some_and(|account| account.state == AccountState::Available);
        if back {
            found.push(Notice {
                kind: NoticeKind::AccountReturned,
                key: format!(
                    "returned:{}@{}",
                    earlier.id,
                    earlier.blocked_until.as_deref().unwrap_or_default()
                ),
                account: Some(earlier.label.clone()),
            });
        }
    }
    found
}

/// Avisos que o `cca` já manda pelo sistema ou pelo WhatsApp, lidos de `cca notify status --json`.
/// A troca de conta é o único aviso do app que o `cca` também envia (o tipo `swap`); os outros dois
/// o `cca` não manda. Se o `cca` só escreve no terminal, não há aviso para pessoa nenhuma: o app avisa.
pub fn covered_by_cca(notify_status: &Value) -> Vec<NoticeKind> {
    let settings = &notify_status["settings"];
    let swap_on = settings["kinds"]["swap"].as_bool().unwrap_or(false);
    let channel_off = settings["channel"].as_str() == Some("none");
    let reaches_a_person = matches!(
        notify_status["wouldUse"].as_str(),
        Some("whatsapp" | "os" | "command")
    );
    if swap_on && !channel_off && reaches_a_person {
        vec![NoticeKind::ActiveChanged]
    } else {
        Vec::new()
    }
}

/// O que de fato vai para a tela do sistema: respeita as escolhas, o que o `cca` já avisa e a janela
/// à frente (quem está olhando o app não precisa de aviso).
pub fn select(
    notices: Vec<Notice>,
    prefs: &Prefs,
    covered: &[NoticeKind],
    app_in_front: bool,
) -> Vec<Notice> {
    if app_in_front {
        return Vec::new();
    }
    notices
        .into_iter()
        .filter(|notice| prefs.allows(notice.kind) && !covered.contains(&notice.kind))
        .collect()
}

/// Título e corpo na língua do computador (pt-BR quando a etiqueta começa com "pt"; senão inglês).
pub fn text(notice: &Notice, locale: Option<&str>) -> (String, String) {
    let portuguese = locale.is_some_and(|tag| tag.to_ascii_lowercase().starts_with("pt"));
    let name = notice.account.as_deref().unwrap_or_default();
    let (title, body) = match (notice.kind, portuguese) {
        (NoticeKind::ActiveChanged, true) => (
            "Conta ativa trocada".to_owned(),
            format!("Agora você está usando {name}."),
        ),
        (NoticeKind::ActiveChanged, false) => (
            "Active account switched".to_owned(),
            format!("You are now using {name}."),
        ),
        (NoticeKind::AllBlocked, true) => (
            "Todas as contas estão bloqueadas".to_owned(),
            "Todas chegaram ao limite. O app avisa quando uma voltar.".to_owned(),
        ),
        (NoticeKind::AllBlocked, false) => (
            "All accounts are blocked".to_owned(),
            "Every account reached its limit. You will be told when one is back.".to_owned(),
        ),
        (NoticeKind::AccountReturned, true) => (
            format!("{name} voltou"),
            "Esta conta está disponível de novo.".to_owned(),
        ),
        (NoticeKind::AccountReturned, false) => (
            format!("{name} is back"),
            "This account is available again.".to_owned(),
        ),
    };
    (title, body)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::status::{AccountClass, AccountStatus, AccountUsage, Slot};

    const NOTIFY_WHATSAPP: &str =
        include_str!("../../../contracts/fixtures/notify-status-whatsapp.v1.json");
    const NOTIFY_OS: &str = include_str!("../../../contracts/fixtures/notify-status-os.v1.json");
    const NOTIFY_TERMINAL: &str =
        include_str!("../../../contracts/fixtures/notify-status-terminal.v1.json");

    fn account(id: &str, state: AccountState, blocked_until: Option<&str>) -> AccountStatus {
        AccountStatus {
            id: id.to_owned(),
            label: format!("Label {id}"),
            class: AccountClass::Work,
            org_name: None,
            email_masked: None,
            account_hash: None,
            same_real_account_as: Vec::new(),
            state,
            in_slot: false,
            blocked_reason: None,
            usage: AccountUsage {
                measured: true,
                measured_at: "2026-12-14T09:00:00.000Z".to_owned(),
                five_hour_percent: None,
                five_hour_resets_at: None,
                weekly_percent: None,
                weekly_resets_at: None,
                blocked: state == AccountState::Blocked,
                blocked_until: blocked_until.map(str::to_owned),
                headroom_percent: None,
            },
        }
    }

    fn report(active: &str, changed_at: &str, accounts: Vec<AccountStatus>) -> StatusReport {
        StatusReport {
            version: 1,
            generated_at: "2026-12-14T09:00:00.000Z".to_owned(),
            live: false,
            accounts,
            slot: Some(Slot {
                active_account_id: Some(active.to_owned()),
                changed_at: Some(changed_at.to_owned()),
            }),
        }
    }

    fn available_pair(active: &str, changed_at: &str) -> StatusReport {
        report(
            active,
            changed_at,
            vec![
                account("a", AccountState::Available, None),
                account("b", AccountState::Available, None),
            ],
        )
    }

    fn kinds(notices: &[Notice]) -> Vec<NoticeKind> {
        notices.iter().map(|notice| notice.kind).collect()
    }

    #[test]
    fn given_the_first_reading_when_observed_then_nothing_is_announced() {
        let mut detector = Detector::default();
        let all_blocked = report(
            "a",
            "t1",
            vec![
                account("a", AccountState::Blocked, Some("2026-12-14T12:00:00.000Z")),
                account("b", AccountState::Blocked, Some("2026-12-14T13:00:00.000Z")),
            ],
        );

        assert!(detector.observe(&all_blocked).is_empty());
    }

    #[test]
    fn given_the_active_account_changed_when_observed_then_one_notice_names_the_new_account() {
        let mut detector = Detector::default();
        detector.observe(&available_pair("a", "t1"));

        let found = detector.observe(&available_pair("b", "t2"));

        assert_eq!(kinds(&found), [NoticeKind::ActiveChanged]);
        assert_eq!(found[0].account.as_deref(), Some("Label b"));
    }

    #[test]
    fn given_the_same_reading_again_when_observed_then_the_same_notice_is_not_repeated() {
        let mut detector = Detector::default();
        detector.observe(&available_pair("a", "t1"));
        detector.observe(&available_pair("b", "t2"));

        let again = detector.observe(&available_pair("b", "t2"));

        assert!(again.is_empty());
    }

    #[test]
    fn given_a_flapping_reading_with_the_same_change_time_when_observed_then_the_event_is_announced_once()
     {
        let mut detector = Detector::default();
        detector.observe(&available_pair("a", "t1"));
        let first = detector.observe(&available_pair("b", "t2"));
        detector.observe(&available_pair("a", "t1"));

        let replay = detector.observe(&available_pair("b", "t2"));

        assert_eq!(first.len(), 1);
        // A volta para "a" é outro acontecimento (outro horário); a repetição de "b" com o mesmo horário não é.
        assert!(replay.is_empty());
    }

    #[test]
    fn given_a_later_switch_to_the_same_account_when_observed_then_it_is_a_new_notice() {
        let mut detector = Detector::default();
        detector.observe(&available_pair("a", "t1"));
        detector.observe(&available_pair("b", "t2"));
        detector.observe(&available_pair("a", "t3"));

        let found = detector.observe(&available_pair("b", "t4"));

        assert_eq!(kinds(&found), [NoticeKind::ActiveChanged]);
    }

    #[test]
    fn given_the_last_free_account_got_blocked_when_observed_then_all_blocked_is_announced_once() {
        let mut detector = Detector::default();
        detector.observe(&report(
            "a",
            "t1",
            vec![
                account("a", AccountState::Available, None),
                account("b", AccountState::Blocked, Some("2026-12-14T13:00:00.000Z")),
            ],
        ));
        let blocked = report(
            "a",
            "t1",
            vec![
                account("a", AccountState::Blocked, Some("2026-12-14T12:00:00.000Z")),
                account("b", AccountState::Blocked, Some("2026-12-14T13:00:00.000Z")),
            ],
        );

        let found = detector.observe(&blocked);
        let again = detector.observe(&blocked);

        assert_eq!(kinds(&found), [NoticeKind::AllBlocked]);
        assert!(again.is_empty());
    }

    #[test]
    fn given_accounts_without_login_when_the_rest_is_blocked_then_it_counts_as_all_blocked() {
        let mut detector = Detector::default();
        detector.observe(&report(
            "a",
            "t1",
            vec![
                account("a", AccountState::Available, None),
                account("c", AccountState::NoLogin, None),
            ],
        ));

        let found = detector.observe(&report(
            "a",
            "t1",
            vec![
                account("a", AccountState::Blocked, Some("2026-12-14T12:00:00.000Z")),
                account("c", AccountState::NoLogin, None),
            ],
        ));

        assert_eq!(kinds(&found), [NoticeKind::AllBlocked]);
    }

    #[test]
    fn given_an_unmeasured_account_when_the_others_are_blocked_then_it_is_not_all_blocked() {
        let mut detector = Detector::default();
        detector.observe(&available_pair("a", "t1"));

        let found = detector.observe(&report(
            "a",
            "t1",
            vec![
                account("a", AccountState::Blocked, Some("2026-12-14T12:00:00.000Z")),
                account("b", AccountState::Unmeasured, None),
            ],
        ));

        assert!(found.is_empty());
    }

    #[test]
    fn given_a_blocked_account_became_available_when_observed_then_its_return_is_announced_once() {
        let mut detector = Detector::default();
        detector.observe(&report(
            "a",
            "t1",
            vec![
                account("a", AccountState::Available, None),
                account("b", AccountState::Blocked, Some("2026-12-14T13:00:00.000Z")),
            ],
        ));
        let back = available_pair("a", "t1");

        let found = detector.observe(&back);
        let again = detector.observe(&back);

        assert_eq!(kinds(&found), [NoticeKind::AccountReturned]);
        assert_eq!(found[0].account.as_deref(), Some("Label b"));
        assert!(again.is_empty());
    }

    #[test]
    fn given_the_app_is_in_front_when_selected_then_nothing_is_shown() {
        let notice = Notice {
            kind: NoticeKind::AllBlocked,
            key: "k".to_owned(),
            account: None,
        };

        assert!(select(vec![notice], &Prefs::default(), &[], true).is_empty());
    }

    #[test]
    fn given_a_type_turned_off_when_selected_then_only_the_other_types_remain() {
        let notices = vec![
            Notice {
                kind: NoticeKind::AllBlocked,
                key: "1".to_owned(),
                account: None,
            },
            Notice {
                kind: NoticeKind::AccountReturned,
                key: "2".to_owned(),
                account: Some("x".to_owned()),
            },
        ];
        let prefs = Prefs {
            all_blocked: false,
            ..Prefs::default()
        };

        let shown = select(notices, &prefs, &[], false);

        assert_eq!(kinds(&shown), [NoticeKind::AccountReturned]);
    }

    #[test]
    fn given_cca_sends_swap_notices_by_whatsapp_or_the_system_when_selected_then_the_app_does_not_repeat_them()
     {
        let whatsapp: Value = serde_json::from_str(NOTIFY_WHATSAPP).expect("fixture");
        let system: Value = serde_json::from_str(NOTIFY_OS).expect("fixture");
        let notice = Notice {
            kind: NoticeKind::ActiveChanged,
            key: "k".to_owned(),
            account: Some("x".to_owned()),
        };

        for status in [&whatsapp, &system] {
            let covered = covered_by_cca(status);
            assert_eq!(covered, [NoticeKind::ActiveChanged]);
            assert!(select(vec![notice.clone()], &Prefs::default(), &covered, false).is_empty());
        }
    }

    #[test]
    fn given_cca_only_writes_to_the_terminal_when_selected_then_the_app_still_announces_the_switch()
    {
        let terminal: Value = serde_json::from_str(NOTIFY_TERMINAL).expect("fixture");
        let notice = Notice {
            kind: NoticeKind::ActiveChanged,
            key: "k".to_owned(),
            account: Some("x".to_owned()),
        };

        let covered = covered_by_cca(&terminal);

        assert!(covered.is_empty());
        assert_eq!(
            select(vec![notice], &Prefs::default(), &covered, false).len(),
            1
        );
    }

    #[test]
    fn given_cca_has_swap_notices_turned_off_or_the_channel_none_when_checked_then_nothing_is_covered()
     {
        let mut off: Value = serde_json::from_str(NOTIFY_WHATSAPP).expect("fixture");
        off["settings"]["kinds"]["swap"] = Value::Bool(false);
        let mut none: Value = serde_json::from_str(NOTIFY_WHATSAPP).expect("fixture");
        none["settings"]["channel"] = Value::String("none".to_owned());

        assert!(covered_by_cca(&off).is_empty());
        assert!(covered_by_cca(&none).is_empty());
    }

    #[test]
    fn given_a_portuguese_or_english_locale_when_texts_are_built_then_each_speaks_its_language() {
        let notice = Notice {
            kind: NoticeKind::ActiveChanged,
            key: "k".to_owned(),
            account: Some("Trabalho".to_owned()),
        };

        let (pt_title, pt_body) = text(&notice, Some("pt-BR"));
        let (en_title, en_body) = text(&notice, Some("en-US"));
        let (fallback_title, _) = text(&notice, None);

        assert_eq!(pt_title, "Conta ativa trocada");
        assert!(pt_body.contains("Trabalho"));
        assert_eq!(en_title, "Active account switched");
        assert!(en_body.contains("Trabalho"));
        assert_eq!(fallback_title, en_title);
    }

    #[test]
    fn given_prefs_saved_when_loaded_then_they_come_back_and_a_missing_or_broken_file_means_all_on()
    {
        let directory = std::env::temp_dir().join(format!("cca-prefs-test-{}", std::process::id()));
        let file = directory.join("notifications.json");
        let chosen = Prefs {
            active_changed: false,
            ..Prefs::default()
        };

        assert_eq!(load_prefs(&file), Prefs::default());
        save_prefs(&file, &chosen).expect("writable temp dir");
        assert_eq!(load_prefs(&file), chosen);
        std::fs::write(&file, "not json").expect("writable temp dir");
        assert_eq!(load_prefs(&file), Prefs::default());
        let _ = std::fs::remove_dir_all(&directory);
    }
}
