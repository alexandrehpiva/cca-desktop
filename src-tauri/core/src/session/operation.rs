//! As operações de conta que a janela pode pedir. Cada uma vira argumentos do `cca` aqui, depois de validada:
//! a janela nunca escreve um argumento, e nenhum valor pode ser lido como opção.

use std::time::Duration;

use serde::Deserialize;
use serde_json::Value;

use crate::client::feature;

const MAX_ID_LENGTH: usize = 40;
const MAX_LABEL_LENGTH: usize = 80;
const MAX_SETTING_KEY_LENGTH: usize = 64;
const MAX_SETTING_VALUE_LENGTH: usize = 4096;
/// Uma prioridade dura de 15 minutos a 72 horas (`--for hh:mm`); `extend` não passa de 72 horas.
const MIN_PRIORITY_MINUTES: u32 = 15;
const MAX_PRIORITY_MINUTES: u32 = 72 * 60;
const MINUTES_PER_HOUR: u32 = 60;
const MAX_STOP_AT_PERCENT: u32 = 100;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AccountClass {
    Work,
    Personal,
}

impl AccountClass {
    const fn as_arg(self) -> &'static str {
        match self {
            Self::Work => "work",
            Self::Personal => "personal",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Operation {
    Swap {
        id: String,
    },
    Undo,
    /// Conta nova (`replace` falso: nome e classe obrigatórios) ou novo login de uma conta que já existe.
    Add {
        id: String,
        label: Option<String>,
        class: Option<AccountClass>,
        replace: bool,
    },
    Rename {
        id: String,
        label: String,
    },
    SetClass {
        id: String,
        class: AccountClass,
    },
    Remove {
        id: String,
    },
    /// Liga ou desliga o uso da conta nas trocas automáticas (`excludedFromAuto`). O `cca` não pede confirmação.
    #[serde(rename = "set-auto-swap")]
    AccountSetAutoSwap {
        id: String,
        enabled: bool,
    },
    /// Muda um ajuste do `cca`. O `cca` valida o valor e, se o ajuste dá mais poder a ele, pede confirmação.
    SettingsSet {
        key: String,
        value: String,
    },
    /// Troca a política de pastas inteira. O `cca` confere o formato e, se não servir, não grava nada.
    PolicySet {
        policy: Value,
    },
    /// Prioriza uma conta por `minutes` (15 a 4320). Pede a confirmação por botão, como a troca (`priority-start`).
    /// `stop_at_percent` é o percentual da janela de 5 h em que a prioridade solta a conta; vazio deixa o do `cca`.
    PriorityStart {
        id: String,
        minutes: u32,
        #[serde(default, rename = "stopAtPercent")]
        stop_at_percent: Option<u32>,
    },
    /// Encerra a prioridade que está rodando. O `cca` não pede confirmação.
    PriorityStop,
    /// Estende a prioridade em `minutes`; o `cca` recusa o que passar de 72 horas a partir de agora.
    PriorityExtend {
        minutes: u32,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OperationError {
    InvalidSettingKey,
    InvalidSettingValue,
    InvalidPolicy,
    InvalidId,
    InvalidLabel,
    /// Duração fora de 15 minutos a 72 horas (ou de 1 minuto a 72 horas, ao estender).
    InvalidDuration,
    /// Percentual de soltar a conta fora de 1 a 100.
    InvalidStopAt,
    /// Conta nova sem nome ou sem classe.
    MissingField,
}

/// Mesma regra do `cca`: minúsculas, números, `-` e `_`, até 40; e nunca começando por `-` (leria como opção).
fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= MAX_ID_LENGTH
        && !id.starts_with('-')
        && id
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_')
}

/// Chave de ajuste: o formato das chaves do `cca` (letras, números e pontos), nada que pareça opção.
fn valid_setting_key(key: &str) -> bool {
    !key.is_empty()
        && key.len() <= MAX_SETTING_KEY_LENGTH
        && key.starts_with(|c: char| c.is_ascii_alphabetic())
        && key.chars().all(|c| c.is_ascii_alphanumeric() || c == '.')
}

/// `hh:mm` como o `cca` lê: horas com ao menos dois dígitos (`05:00`, `72:00`), minutos de 00 a 59.
fn hours_minutes(total: u32) -> String {
    format!(
        "{:02}:{:02}",
        total / MINUTES_PER_HOUR,
        total % MINUTES_PER_HOUR
    )
}

/// Nome mostrado: sem caracteres de controle e sem começar por `-` (o `cca` leria como opção).
fn clean_label(label: &str) -> Option<String> {
    let trimmed = label.trim();
    let valid = !trimmed.is_empty()
        && trimmed.chars().count() <= MAX_LABEL_LENGTH
        && !trimmed.starts_with('-')
        && !trimmed.chars().any(char::is_control);
    valid.then(|| trimmed.to_owned())
}

impl Operation {
    fn id(&self) -> Option<&str> {
        match self {
            Self::Swap { id }
            | Self::Add { id, .. }
            | Self::Rename { id, .. }
            | Self::SetClass { id, .. }
            | Self::AccountSetAutoSwap { id, .. }
            | Self::Remove { id }
            | Self::PriorityStart { id, .. } => Some(id),
            Self::Undo
            | Self::SettingsSet { .. }
            | Self::PolicySet { .. }
            | Self::PriorityStop
            | Self::PriorityExtend { .. } => None,
        }
    }

    /// Argumentos do `cca`, um por item, sempre no modo do app.
    pub fn args(&self) -> Result<Vec<String>, OperationError> {
        if self.id().is_some_and(|id| !valid_id(id)) {
            return Err(OperationError::InvalidId);
        }
        match self {
            // O `--` faz um valor que comece com `-` ser valor, não opção.
            Self::SettingsSet { key, value } => {
                let valid = valid_setting_key(key);
                if !valid {
                    return Err(OperationError::InvalidSettingKey);
                }
                if value.len() > MAX_SETTING_VALUE_LENGTH || value.contains('\0') {
                    return Err(OperationError::InvalidSettingValue);
                }
                return Ok(["settings", "set", "--events", "jsonl", "--", key, value]
                    .map(str::to_owned)
                    .to_vec());
            }
            Self::PolicySet { policy } => {
                if !policy.is_object() {
                    return Err(OperationError::InvalidPolicy);
                }
                return Ok(vec![
                    "policy".to_owned(),
                    "set".to_owned(),
                    "--events".to_owned(),
                    "jsonl".to_owned(),
                    "--policy".to_owned(),
                    policy.to_string(),
                ]);
            }
            Self::PriorityStart {
                id,
                minutes,
                stop_at_percent,
            } => {
                if !(MIN_PRIORITY_MINUTES..=MAX_PRIORITY_MINUTES).contains(minutes) {
                    return Err(OperationError::InvalidDuration);
                }
                let mut args = ["priority", "start", id, "--for", &hours_minutes(*minutes)]
                    .map(str::to_owned)
                    .to_vec();
                if let Some(percent) = stop_at_percent {
                    if !(1..=MAX_STOP_AT_PERCENT).contains(percent) {
                        return Err(OperationError::InvalidStopAt);
                    }
                    args.extend(["--stop-at".to_owned(), percent.to_string()]);
                }
                args.extend(["--events".to_owned(), "jsonl".to_owned()]);
                return Ok(args);
            }
            Self::PriorityStop => {
                return Ok(["priority", "stop", "--events", "jsonl"]
                    .map(str::to_owned)
                    .to_vec());
            }
            Self::PriorityExtend { minutes } => {
                if !(1..=MAX_PRIORITY_MINUTES).contains(minutes) {
                    return Err(OperationError::InvalidDuration);
                }
                return Ok([
                    "priority",
                    "extend",
                    "--by",
                    &hours_minutes(*minutes),
                    "--events",
                    "jsonl",
                ]
                .map(str::to_owned)
                .to_vec());
            }
            _ => {}
        }
        let mut args: Vec<String> = Vec::new();
        let mut push = |items: &[&str]| args.extend(items.iter().map(|item| (*item).to_owned()));
        match self {
            Self::Swap { id } => push(&["swap", id]),
            Self::Undo => push(&["swap", "--undo"]),
            Self::Add {
                id,
                label,
                class,
                replace,
            } => {
                push(&["account", "add", id]);
                let label = label
                    .as_deref()
                    .map(|text| clean_label(text).ok_or(OperationError::InvalidLabel))
                    .transpose()?;
                if !replace && (label.is_none() || class.is_none()) {
                    return Err(OperationError::MissingField);
                }
                if let Some(class) = class {
                    push(&["--class", class.as_arg()]);
                }
                if let Some(label) = &label {
                    push(&["--label", label]);
                }
                if *replace {
                    push(&["--replace"]);
                }
            }
            Self::Rename { id, label } => {
                let label = clean_label(label).ok_or(OperationError::InvalidLabel)?;
                push(&["account", "rename", id, &label]);
            }
            Self::SetClass { id, class } => push(&["account", "set-class", id, class.as_arg()]),
            Self::Remove { id } => push(&["account", "remove", id]),
            Self::AccountSetAutoSwap { id, enabled } => push(&[
                "account",
                "set-auto-swap",
                id,
                if *enabled { "on" } else { "off" },
            ]),
            Self::SettingsSet { .. }
            | Self::PolicySet { .. }
            | Self::PriorityStart { .. }
            | Self::PriorityStop
            | Self::PriorityExtend { .. } => {}
        }
        push(&["--events", "jsonl"]);
        Ok(args)
    }

    /// O que o `cca` instalado precisa oferecer (nomes de `cca capabilities`).
    pub fn required_features(&self) -> Vec<&'static str> {
        match self {
            Self::Swap { .. } | Self::Undo => vec![feature::SWAP_JSON, feature::APP_CONFIRM],
            Self::Add { replace: false, .. } => {
                vec![feature::ACCOUNT_EVENTS, feature::APP_CONFIRM]
            }
            Self::Add { replace: true, .. } => vec![
                feature::ACCOUNT_EVENTS,
                feature::ACCOUNT_MANAGE,
                feature::APP_CONFIRM,
            ],
            Self::Rename { .. } | Self::SetClass { .. } => vec![feature::ACCOUNT_MANAGE],
            Self::Remove { .. } => vec![feature::ACCOUNT_MANAGE, feature::APP_CONFIRM],
            Self::AccountSetAutoSwap { .. } => vec![feature::AUTO_MODES],
            // O `cca` só pergunta quando o ajuste dá mais poder a ele; sem a pergunta, nada a confirmar.
            Self::SettingsSet { .. } | Self::PolicySet { .. } => vec![feature::SETTINGS_JSON],
            // Iniciar uma prioridade dá ao `cca` o poder de manter uma conta no slot: pede o botão, como a troca.
            Self::PriorityStart { .. } => vec![feature::PRIORITY, feature::APP_CONFIRM],
            Self::PriorityStop | Self::PriorityExtend { .. } => vec![feature::PRIORITY],
        }
    }

    /// O cadastro tem dois logins no navegador (até 10 minutos cada); o resto é rápido depois da confirmação.
    pub const fn max_duration(&self) -> Duration {
        match self {
            Self::Add { .. } => Duration::from_secs(30 * 60),
            _ => Duration::from_secs(5 * 60),
        }
    }

    /// Só o cadastro tem um login em andamento que pode ser cancelado depois da confirmação.
    pub const fn cancellable_after_confirmation(&self) -> bool {
        matches!(self, Self::Add { .. })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn add(label: Option<&str>, class: Option<AccountClass>, replace: bool) -> Operation {
        Operation::Add {
            id: "conta-a".to_owned(),
            label: label.map(str::to_owned),
            class,
            replace,
        }
    }

    #[test]
    fn given_a_new_account_when_building_arguments_then_the_app_mode_command_has_one_item_per_value()
     {
        let operation = add(Some("Conta A"), Some(AccountClass::Work), false);

        assert_eq!(
            operation.args().expect("valid"),
            [
                "account", "add", "conta-a", "--class", "work", "--label", "Conta A", "--events",
                "jsonl"
            ]
        );
    }

    #[test]
    fn given_a_swap_and_an_undo_when_building_arguments_then_both_use_the_app_mode() {
        let swap = Operation::Swap {
            id: "conta-b".to_owned(),
        };

        assert_eq!(
            swap.args().expect("valid"),
            ["swap", "conta-b", "--events", "jsonl"]
        );
        assert_eq!(
            Operation::Undo.args().expect("valid"),
            ["swap", "--undo", "--events", "jsonl"]
        );
    }

    #[test]
    fn given_a_new_account_without_name_or_class_when_building_arguments_then_it_is_refused() {
        assert_eq!(
            add(None, Some(AccountClass::Work), false).args(),
            Err(OperationError::MissingField)
        );
        assert_eq!(
            add(Some("Conta A"), None, false).args(),
            Err(OperationError::MissingField)
        );
    }

    #[test]
    fn given_a_new_login_for_an_existing_account_when_building_arguments_then_name_and_class_stay_optional()
     {
        let operation = add(None, None, true);

        assert_eq!(
            operation.args().expect("valid"),
            [
                "account",
                "add",
                "conta-a",
                "--replace",
                "--events",
                "jsonl"
            ]
        );
    }

    #[test]
    fn given_an_id_or_a_name_that_could_be_read_as_an_option_when_building_arguments_then_it_is_refused()
     {
        let option_id = Operation::Swap {
            id: "--live".to_owned(),
        };
        let option_label = Operation::Rename {
            id: "conta-a".to_owned(),
            label: "--confirm".to_owned(),
        };

        assert_eq!(option_id.args(), Err(OperationError::InvalidId));
        assert_eq!(option_label.args(), Err(OperationError::InvalidLabel));
    }

    #[test]
    fn given_ids_outside_the_rule_of_cca_when_building_arguments_then_they_are_refused() {
        for id in ["", "Conta A", "conta/a", "a;b", &"x".repeat(41), "conta\n"] {
            let operation = Operation::Remove { id: id.to_owned() };

            assert_eq!(operation.args(), Err(OperationError::InvalidId), "{id:?}");
        }
    }

    #[test]
    fn given_a_name_with_control_characters_or_too_long_when_building_arguments_then_it_is_refused()
    {
        for label in ["", "   ", "a\nb", &"n".repeat(81)] {
            let operation = Operation::Rename {
                id: "conta-a".to_owned(),
                label: label.to_owned(),
            };

            assert_eq!(
                operation.args(),
                Err(OperationError::InvalidLabel),
                "{label:?}"
            );
        }
    }

    #[test]
    fn given_each_operation_when_asking_for_features_then_it_names_what_cca_must_offer() {
        let remove = Operation::Remove {
            id: "conta-a".to_owned(),
        };

        assert_eq!(
            Operation::Undo.required_features(),
            ["swap-json", "app-confirm"]
        );
        assert_eq!(
            remove.required_features(),
            ["account-manage", "app-confirm"]
        );
        assert!(
            add(None, None, true)
                .required_features()
                .contains(&"account-manage")
        );
    }

    #[test]
    fn given_a_setting_value_that_looks_like_an_option_when_building_arguments_then_it_comes_after_the_separator()
     {
        let operation = Operation::SettingsSet {
            key: "wake.prompt".to_owned(),
            value: "-x continue".to_owned(),
        };

        let args = operation.args().expect("valid");

        let separator = args.iter().position(|arg| arg == "--").expect("separator");
        assert_eq!(&args[separator + 1..], ["wake.prompt", "-x continue"]);
        assert_eq!(&args[..4], ["settings", "set", "--events", "jsonl"]);
    }

    #[test]
    fn given_setting_keys_when_checked_then_only_the_cca_format_passes() {
        for good in [
            "autoSwap",
            "wake.mode",
            "notify.kinds.swap",
            "thresholdPercent",
        ] {
            let operation = Operation::SettingsSet {
                key: good.to_owned(),
                value: "true".to_owned(),
            };
            assert!(operation.args().is_ok(), "{good}");
        }
        for bad in [
            "",
            "-x",
            "--events",
            "a b",
            "a;b",
            "1abc",
            "a/b",
            &"k".repeat(65),
        ] {
            let operation = Operation::SettingsSet {
                key: bad.to_owned(),
                value: "true".to_owned(),
            };
            assert_eq!(
                operation.args(),
                Err(OperationError::InvalidSettingKey),
                "{bad}"
            );
        }
    }

    #[test]
    fn given_the_notify_program_as_json_or_null_when_building_arguments_then_it_is_one_item_after_the_separator()
     {
        for value in [
            r#"["/usr/local/bin/send-notice","--topic","accounts"]"#,
            "null",
        ] {
            let operation = Operation::SettingsSet {
                key: "notify.command".to_owned(),
                value: value.to_owned(),
            };

            let args = operation.args().expect("valid");

            let separator = args.iter().position(|arg| arg == "--").expect("separator");
            assert_eq!(&args[separator + 1..], ["notify.command", value]);
            assert_eq!(&args[..4], ["settings", "set", "--events", "jsonl"]);
        }
    }

    #[test]
    fn given_a_setting_value_with_a_nul_or_too_long_when_building_arguments_then_it_is_refused() {
        for value in ["a\0b".to_owned(), "v".repeat(4097)] {
            let operation = Operation::SettingsSet {
                key: "wake.prompt".to_owned(),
                value,
            };
            assert_eq!(operation.args(), Err(OperationError::InvalidSettingValue));
        }
    }

    #[test]
    fn given_a_policy_when_building_arguments_then_it_is_one_json_item_and_only_an_object_passes() {
        let policy = serde_json::json!({"folderRules": []});
        let operation = Operation::PolicySet {
            policy: policy.clone(),
        };

        assert_eq!(
            operation.args().expect("valid"),
            [
                "policy",
                "set",
                "--events",
                "jsonl",
                "--policy",
                &policy.to_string()
            ]
        );
        assert_eq!(
            Operation::PolicySet {
                policy: serde_json::json!([1])
            }
            .args(),
            Err(OperationError::InvalidPolicy)
        );
    }

    #[test]
    fn given_settings_operations_when_asking_for_features_then_settings_json_is_required() {
        let operation = Operation::SettingsSet {
            key: "autoSwap".to_owned(),
            value: "true".to_owned(),
        };

        assert_eq!(operation.required_features(), ["settings-json"]);
    }

    #[test]
    fn given_the_window_request_as_json_when_deserialized_then_it_becomes_an_operation() {
        let operation: Operation =
            serde_json::from_str(r#"{"kind":"set-class","id":"conta-a","class":"personal"}"#)
                .expect("valid");

        assert_eq!(
            operation,
            Operation::SetClass {
                id: "conta-a".to_owned(),
                class: AccountClass::Personal
            }
        );
        assert!(serde_json::from_str::<Operation>(r#"{"kind":"run","args":["x"]}"#).is_err());
    }

    #[test]
    fn given_the_auto_swap_toggle_when_building_arguments_then_on_and_off_are_one_item_each_in_the_app_mode()
     {
        let off = Operation::AccountSetAutoSwap {
            id: "conta-a".to_owned(),
            enabled: false,
        };
        let on = Operation::AccountSetAutoSwap {
            id: "conta-a".to_owned(),
            enabled: true,
        };

        assert_eq!(
            off.args().expect("valid"),
            [
                "account",
                "set-auto-swap",
                "conta-a",
                "off",
                "--events",
                "jsonl"
            ]
        );
        assert_eq!(on.args().expect("valid")[3], "on");
    }

    #[test]
    fn given_the_auto_swap_toggle_when_asking_for_features_then_only_auto_modes_is_required() {
        let operation = Operation::AccountSetAutoSwap {
            id: "conta-a".to_owned(),
            enabled: true,
        };

        assert_eq!(operation.required_features(), ["auto-modes"]);
    }

    #[test]
    fn given_the_auto_swap_toggle_with_an_id_read_as_an_option_when_building_arguments_then_it_is_refused()
     {
        let operation = Operation::AccountSetAutoSwap {
            id: "--live".to_owned(),
            enabled: true,
        };

        assert_eq!(operation.args(), Err(OperationError::InvalidId));
    }

    #[test]
    fn given_the_window_request_for_the_auto_swap_toggle_when_deserialized_then_it_becomes_an_operation()
     {
        let operation: Operation =
            serde_json::from_str(r#"{"kind":"set-auto-swap","id":"conta-a","enabled":false}"#)
                .expect("valid");

        assert_eq!(
            operation,
            Operation::AccountSetAutoSwap {
                id: "conta-a".to_owned(),
                enabled: false
            }
        );
    }

    fn priority_start(minutes: u32, stop_at_percent: Option<u32>) -> Operation {
        Operation::PriorityStart {
            id: "conta-b".to_owned(),
            minutes,
            stop_at_percent,
        }
    }

    #[test]
    fn given_a_priority_start_when_building_arguments_then_the_duration_is_hh_mm_and_the_app_mode_is_used()
     {
        assert_eq!(
            priority_start(300, None).args().expect("valid"),
            [
                "priority", "start", "conta-b", "--for", "05:00", "--events", "jsonl"
            ]
        );
        assert_eq!(
            priority_start(135, Some(90)).args().expect("valid"),
            [
                "priority",
                "start",
                "conta-b",
                "--for",
                "02:15",
                "--stop-at",
                "90",
                "--events",
                "jsonl"
            ]
        );
    }

    #[test]
    fn given_the_limits_of_a_priority_when_building_arguments_then_00_15_and_72_00_pass_and_the_next_ones_do_not()
     {
        assert!(priority_start(15, None).args().is_ok());
        assert!(priority_start(4320, None).args().is_ok());
        assert_eq!(
            priority_start(4320, None).args().expect("valid")[4],
            "72:00"
        );
        for minutes in [0, 14, 4321, u32::MAX] {
            assert_eq!(
                priority_start(minutes, None).args(),
                Err(OperationError::InvalidDuration),
                "{minutes}"
            );
        }
    }

    #[test]
    fn given_a_stop_at_percent_outside_one_to_one_hundred_when_building_arguments_then_it_is_refused()
     {
        for percent in [0, 101, 1000] {
            assert_eq!(
                priority_start(60, Some(percent)).args(),
                Err(OperationError::InvalidStopAt),
                "{percent}"
            );
        }
        assert!(priority_start(60, Some(1)).args().is_ok());
        assert!(priority_start(60, Some(100)).args().is_ok());
    }

    #[test]
    fn given_an_account_id_that_could_be_read_as_an_option_when_starting_a_priority_then_it_is_refused()
     {
        for id in ["--live", "", "Conta B", "a;b"] {
            let operation = Operation::PriorityStart {
                id: id.to_owned(),
                minutes: 60,
                stop_at_percent: None,
            };

            assert_eq!(operation.args(), Err(OperationError::InvalidId), "{id:?}");
        }
    }

    #[test]
    fn given_stop_and_extend_when_building_arguments_then_both_use_the_app_mode() {
        assert_eq!(
            Operation::PriorityStop.args().expect("valid"),
            ["priority", "stop", "--events", "jsonl"]
        );
        assert_eq!(
            Operation::PriorityExtend { minutes: 90 }
                .args()
                .expect("valid"),
            ["priority", "extend", "--by", "01:30", "--events", "jsonl"]
        );
        for minutes in [0, 4321] {
            assert_eq!(
                Operation::PriorityExtend { minutes }.args(),
                Err(OperationError::InvalidDuration),
                "{minutes}"
            );
        }
    }

    #[test]
    fn given_the_priority_operations_when_asking_for_features_then_only_the_start_needs_the_button()
    {
        assert_eq!(
            priority_start(60, None).required_features(),
            ["priority", "app-confirm"]
        );
        assert_eq!(Operation::PriorityStop.required_features(), ["priority"]);
        assert_eq!(
            Operation::PriorityExtend { minutes: 30 }.required_features(),
            ["priority"]
        );
    }

    #[test]
    fn given_the_priority_requests_as_json_when_deserialized_then_they_become_operations() {
        let start: Operation = serde_json::from_str(
            r#"{"kind":"priority-start","id":"conta-b","minutes":300,"stopAtPercent":null}"#,
        )
        .expect("valid");
        let bare: Operation =
            serde_json::from_str(r#"{"kind":"priority-start","id":"conta-b","minutes":15}"#)
                .expect("valid");
        let stop: Operation = serde_json::from_str(r#"{"kind":"priority-stop"}"#).expect("valid");
        let extend: Operation =
            serde_json::from_str(r#"{"kind":"priority-extend","minutes":30}"#).expect("valid");

        assert_eq!(start, priority_start(300, None));
        assert_eq!(bare, priority_start(15, None));
        assert_eq!(stop, Operation::PriorityStop);
        assert_eq!(extend, Operation::PriorityExtend { minutes: 30 });
        assert!(
            serde_json::from_str::<Operation>(
                r#"{"kind":"priority-start","id":"conta-b","minutes":-5}"#
            )
            .is_err()
        );
    }
}
