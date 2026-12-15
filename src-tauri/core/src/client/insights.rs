//! Leituras do `cca` para configurações, histórico e saúde (todas só de leitura) e a troca de agendamentos.
//! O app pede só o que está nesta lista: a tela nunca monta um comando.

use std::collections::BTreeMap;
use std::time::Duration;

use serde::Deserialize;
use serde_json::Value;

use super::{CcaClient, failure, feature};
use crate::error::{CcaError, CcaErrorCode};
use crate::runner::{CcaOutput, CcaRunner, RunOptions};

const SUPPORTED_VERSION: u64 = 1;
/// O cca guarda até 200 decisões por consulta; 20 é o que ele devolve sem `--limit`.
pub const MAX_DECISIONS: u32 = 200;
/// Quantos `--with` uma simulação aceita: o app só simula os ajustes de uma tela.
const MAX_OVERRIDES: usize = 16;
const MAX_OVERRIDE_KEY_LENGTH: usize = 64;
const MAX_OVERRIDE_VALUE_LENGTH: usize = 40;
/// Instalar ou remover um agendamento fala com o launchd ou o systemd; leva mais que uma leitura.
const SCHEDULE_TIMEOUT: Duration = Duration::from_secs(60);

/// O que a tela pode ler. Cada item é um comando fixo do `cca`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Reading {
    SettingsSchema,
    SettingsGet,
    Policy,
    SwapLog,
    GuardStatus,
    RouterStatus,
    AutoStatus,
    NotifyStatus,
    /// `notify test`: manda um aviso de teste pelo caminho de verdade. Não troca nada e não pede confirmação.
    NotifyTest,
    /// `priority status`: sem prioridade também é um estado (`active: false`), não uma falha.
    PriorityStatus,
}

impl Reading {
    fn args(self) -> &'static [&'static str] {
        match self {
            Self::SettingsSchema => &["settings", "schema", "--json"],
            Self::SettingsGet => &["settings", "get", "--json"],
            Self::Policy => &["policy", "show", "--json"],
            Self::SwapLog => &["swap-log", "--json"],
            Self::GuardStatus => &["guard", "status", "--json"],
            Self::RouterStatus => &["router", "status", "--json"],
            Self::AutoStatus => &["auto", "status", "--json"],
            Self::NotifyStatus => &["notify", "status", "--json"],
            Self::NotifyTest => &["notify", "test", "--json"],
            Self::PriorityStatus => &["priority", "status", "--json"],
        }
    }

    /// Função que o `cca` precisa oferecer; sem ela o comando nem existe (AC-31).
    fn requires(self) -> Option<&'static str> {
        match self {
            Self::SettingsSchema | Self::SettingsGet => Some(feature::SETTINGS_JSON),
            Self::PriorityStatus => Some(feature::PRIORITY),
            Self::NotifyTest => Some(feature::NOTIFY_CONFIG),
            _ => None,
        }
    }

    /// O `swap-log` é uma lista; os demais, um objeto versionado.
    fn is_list(self) -> bool {
        self == Self::SwapLog
    }

    /// O roteador parado também responde em JSON, com código de saída 1.
    fn answers_when_failing(self) -> bool {
        // `notify test` sai com 1 quando o programa da pessoa falhou, e o JSON diz qual foi a falha.
        matches!(
            self,
            Self::RouterStatus | Self::GuardStatus | Self::AutoStatus | Self::NotifyTest
        )
    }
}

/// Valor de um ajuste simulado como a tela o manda: booleano, número ou nome de opção.
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(untagged)]
pub enum OverrideValue {
    Flag(bool),
    Number(serde_json::Number),
    Text(String),
}

impl OverrideValue {
    /// O texto que vai depois do `=` em `--with chave=valor` (ainda por conferir em `auto_simulate`).
    pub fn as_text(&self) -> String {
        match self {
            Self::Flag(flag) => flag.to_string(),
            Self::Number(number) => number.to_string(),
            Self::Text(text) => text.clone(),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ScheduleTarget {
    Auto,
    Guard,
    Router,
}

fn schedule_args(target: ScheduleTarget, install: bool) -> &'static [&'static str] {
    match (target, install) {
        (ScheduleTarget::Auto, true) => &["auto", "install-schedule", "--json"],
        (ScheduleTarget::Auto, false) => &["auto", "uninstall-schedule", "--json"],
        (ScheduleTarget::Guard, true) => &["guard", "install-schedule", "--json"],
        (ScheduleTarget::Guard, false) => &["guard", "uninstall-schedule", "--json"],
        (ScheduleTarget::Router, true) => &["router", "install", "--json"],
        (ScheduleTarget::Router, false) => &["router", "uninstall", "--json"],
    }
}

fn parse(stdout: &str, list: bool) -> Result<Value, CcaError> {
    let bad = || CcaError::new(CcaErrorCode::BadOutput);
    let value: Value = serde_json::from_str(stdout).map_err(|_| bad())?;
    if list {
        return value.is_array().then_some(value).ok_or_else(bad);
    }
    match value.get("version").and_then(Value::as_u64) {
        Some(SUPPORTED_VERSION) => Ok(value),
        Some(_) => Err(CcaError::new(CcaErrorCode::Unsupported)),
        None => Err(bad()),
    }
}

impl<R: CcaRunner> CcaClient<R> {
    /// Roda a leitura e devolve o JSON já conferido (versão). A tela valida o formato por campo.
    pub fn read(&self, reading: Reading) -> Result<Value, CcaError> {
        if let Some(needed) = reading.requires() {
            self.probe()?.require(needed)?;
        }
        let output = self.runner.run(reading.args(), &RunOptions::default())?;
        let answered = output.exit_code == 0
            || (reading.answers_when_failing()
                && output.exit_code == 1
                && is_not_an_error(&output));
        if !answered {
            return Err(failure::classify(&output));
        }
        parse(&output.stdout, reading.is_list())
    }

    /// `auto decisions --json --limit N`: o histórico de decisões, da mais nova para a mais antiga.
    /// `limit` de 1 a 200; sem a função `auto-explain` no cca, é `Unsupported` e nada roda.
    pub fn auto_decisions(&self, limit: u32) -> Result<Value, CcaError> {
        if limit == 0 || limit > MAX_DECISIONS {
            return Err(invalid_input());
        }
        self.probe()?.require(feature::AUTO_EXPLAIN)?;
        let limit = limit.to_string();
        let output = self.execute(
            &["auto", "decisions", "--json", "--limit", &limit],
            &RunOptions::default(),
        )?;
        parse(&output.stdout, false)
    }

    /// `auto simulate --json [--with chave=valor ...]`: o que a regra faria agora, sem medir de novo.
    /// Os ajustes simulados são conferidos aqui (chave e valor de formato seguro) e o cca os valida de novo.
    /// Sem ajustes o comando já existia; com eles, o cca precisa oferecer `auto-explain`.
    pub fn auto_simulate(&self, overrides: &BTreeMap<String, String>) -> Result<Value, CcaError> {
        let pairs = simulation_pairs(overrides)?;
        if !pairs.is_empty() {
            self.probe()?.require(feature::AUTO_EXPLAIN)?;
        }
        let mut args: Vec<&str> = vec!["auto", "simulate", "--json"];
        for pair in &pairs {
            args.push("--with");
            args.push(pair);
        }
        let output = self.execute(&args, &RunOptions::default())?;
        parse(&output.stdout, false)
    }

    /// Instala ou remove um agendamento (`--json`). Sem a função no `cca`, é `Unsupported`.
    pub fn change_schedule(
        &self,
        target: ScheduleTarget,
        install: bool,
    ) -> Result<Value, CcaError> {
        self.probe()?.require(feature::SCHEDULER_JSON)?;
        let output = self.execute(
            schedule_args(target, install),
            &RunOptions::with_timeout(SCHEDULE_TIMEOUT),
        )?;
        parse(&output.stdout, false)
    }
}

fn invalid_input() -> CcaError {
    CcaError {
        code: CcaErrorCode::CommandFailed,
        detail: None,
        cca_code: Some("invalid-input".to_owned()),
    }
}

/// Chave de ajuste simulado: o formato das chaves do `cca` (letra e depois letras, números e pontos).
fn valid_override_key(key: &str) -> bool {
    key.len() <= MAX_OVERRIDE_KEY_LENGTH
        && key.starts_with(|c: char| c.is_ascii_alphabetic())
        && key.chars().all(|c| c.is_ascii_alphanumeric() || c == '.')
}

/// Valor de ajuste simulado: número, `true`/`false` ou nome de opção. Letras, números, ponto, hífen e sublinhado,
/// começando por letra ou número (nunca lido como opção), sem espaço, `=` nem aspas.
fn valid_override_value(value: &str) -> bool {
    value.len() <= MAX_OVERRIDE_VALUE_LENGTH
        && value.starts_with(|c: char| c.is_ascii_alphanumeric())
        && value
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
}

/// Os pares `chave=valor` da simulação, em ordem de chave; qualquer par fora do formato recusa o conjunto todo.
fn simulation_pairs(overrides: &BTreeMap<String, String>) -> Result<Vec<String>, CcaError> {
    if overrides.len() > MAX_OVERRIDES {
        return Err(invalid_input());
    }
    overrides
        .iter()
        .map(|(key, value)| {
            if valid_override_key(key) && valid_override_value(value) {
                Ok(format!("{key}={value}"))
            } else {
                Err(invalid_input())
            }
        })
        .collect()
}

/// Saída que é JSON sem o envelope de erro: o estado, mesmo quando o código de saída avisa que algo está parado.
fn is_not_an_error(output: &CcaOutput) -> bool {
    serde_json::from_str::<Value>(output.stdout.trim())
        .is_ok_and(|value| value.is_object() && value.get("error").is_none())
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use super::*;

    const SETTINGS_SCHEMA: &str =
        include_str!("../../../../contracts/fixtures/settings-schema.v1.json");
    const ROUTER_DOWN: &str =
        include_str!("../../../../contracts/fixtures/router-status-down.v1.json");
    const SWAP_LOG: &str = include_str!("../../../../contracts/fixtures/swap-log.v1.json");
    const DECISIONS: &str = include_str!("../../../../contracts/fixtures/auto-decisions.v1.json");
    const SIMULATE_SWAP: &str =
        include_str!("../../../../contracts/fixtures/auto-simulate-swap.v1.json");
    const SIMULATE_WITH: &str =
        include_str!("../../../../contracts/fixtures/auto-simulate-with.v1.json");
    const SIMULATE_KEEP: &str =
        include_str!("../../../../contracts/fixtures/auto-simulate-keep-burn-expiring.v1.json");
    const AUTO_STATUS_DEFAULT: &str =
        include_str!("../../../../contracts/fixtures/auto-status-default-mode.v1.json");
    const PRIORITY_HOLDING: &str =
        include_str!("../../../../contracts/fixtures/priority-status-holding.v1.json");
    const PRIORITY_RELAYING: &str =
        include_str!("../../../../contracts/fixtures/priority-status-relaying.v1.json");
    const PRIORITY_WAITING: &str =
        include_str!("../../../../contracts/fixtures/priority-status-waiting.v1.json");
    const NOTIFY_TEST_OS: &str =
        include_str!("../../../../contracts/fixtures/notify-test-os.v1.json");
    const NOTIFY_TEST_FAILED: &str =
        include_str!("../../../../contracts/fixtures/notify-test-command-failed.v1.json");
    const NOTIFY_TEST_FALLBACK: &str =
        include_str!("../../../../contracts/fixtures/notify-test-fallback-not-delivered.v1.json");
    const PRIORITY_NONE: &str =
        include_str!("../../../../contracts/fixtures/priority-status-none.v1.json");
    const CAPABILITIES: &str =
        r#"{"version":1,"cca":"0.6.0","protocol":1,"features":["settings-json","scheduler-json"]}"#;
    const CAPABILITIES_NEW: &str = r#"{"version":1,"cca":"0.7.0","protocol":1,"features":["settings-json","auto-explain","priority"]}"#;

    /// Responde por comando e guarda o que foi pedido.
    struct ByCommand {
        calls: Mutex<Vec<Vec<String>>>,
        capabilities: Result<&'static str, i32>,
        answer: (i32, &'static str),
    }

    impl ByCommand {
        fn new(answer: (i32, &'static str)) -> Self {
            Self {
                calls: Mutex::new(Vec::new()),
                capabilities: Ok(CAPABILITIES),
                answer,
            }
        }
    }

    impl CcaRunner for &ByCommand {
        fn run(&self, args: &[&str], _options: &RunOptions) -> Result<CcaOutput, CcaError> {
            self.calls
                .lock()
                .expect("not poisoned")
                .push(args.iter().map(|a| (*a).to_owned()).collect());
            let (exit_code, stdout) = if args[0] == "capabilities" {
                match self.capabilities {
                    Ok(text) => (0, text),
                    Err(code) => (code, ""),
                }
            } else {
                self.answer
            };
            Ok(CcaOutput {
                exit_code,
                stdout: stdout.to_owned(),
                stderr: String::new(),
            })
        }
    }

    #[test]
    fn given_a_cca_with_settings_json_when_the_schema_is_read_then_the_versioned_object_comes_back()
    {
        let runner = ByCommand::new((0, SETTINGS_SCHEMA));

        let schema = CcaClient::new(&runner)
            .read(Reading::SettingsSchema)
            .expect("valid");

        assert!(
            schema["settings"]
                .as_array()
                .is_some_and(|list| !list.is_empty())
        );
        let calls = runner.calls.lock().expect("not poisoned");
        assert_eq!(calls[1], ["settings", "schema", "--json"]);
    }

    #[test]
    fn given_a_cca_without_settings_json_when_the_schema_is_read_then_it_is_unsupported_and_nothing_runs()
     {
        let mut runner = ByCommand::new((0, SETTINGS_SCHEMA));
        runner.capabilities = Ok(r#"{"version":1,"cca":"0.6.0","features":["usage-tokens"]}"#);

        let error = CcaClient::new(&runner)
            .read(Reading::SettingsGet)
            .expect_err("missing feature");

        assert_eq!(error.code, CcaErrorCode::Unsupported);
        assert_eq!(runner.calls.lock().expect("not poisoned").len(), 1);
    }

    #[test]
    fn given_an_installed_cca_that_does_not_know_capabilities_when_settings_are_read_then_it_is_unsupported()
     {
        let mut runner = ByCommand::new((0, SETTINGS_SCHEMA));
        runner.capabilities = Err(1);

        let error = CcaClient::new(&runner)
            .read(Reading::SettingsSchema)
            .expect_err("legacy");

        assert_eq!(error.code, CcaErrorCode::Unsupported);
    }

    #[test]
    fn given_the_router_is_down_when_read_then_the_state_is_returned_even_with_exit_code_one() {
        let runner = ByCommand::new((1, ROUTER_DOWN));

        let router = CcaClient::new(&runner)
            .read(Reading::RouterStatus)
            .expect("a stopped router is a state, not a failure");

        assert_eq!(router["up"], false);
        assert_eq!(router["scheduled"], true);
    }

    #[test]
    fn given_an_error_envelope_with_exit_code_one_when_the_router_is_read_then_it_is_still_a_failure()
     {
        let runner = ByCommand::new((
            1,
            r#"{"version":1,"error":{"code":"config-invalid","message":"x"}}"#,
        ));

        let error = CcaClient::new(&runner)
            .read(Reading::RouterStatus)
            .expect_err("envelope");

        assert_eq!(error.cca_code.as_deref(), Some("config-invalid"));
    }

    #[test]
    fn given_a_failing_exit_code_when_the_history_is_read_then_it_is_a_failure() {
        let runner = ByCommand::new((1, SWAP_LOG));

        let error = CcaClient::new(&runner)
            .read(Reading::SwapLog)
            .expect_err("not lenient");

        assert_eq!(error.code, CcaErrorCode::CommandFailed);
    }

    #[test]
    fn given_the_swap_log_when_read_then_it_is_a_list_and_a_plain_object_is_refused() {
        let list = ByCommand::new((0, SWAP_LOG));
        let object = ByCommand::new((0, r#"{"version":1}"#));

        let entries = CcaClient::new(&list).read(Reading::SwapLog).expect("list");
        let error = CcaClient::new(&object)
            .read(Reading::SwapLog)
            .expect_err("not a list");

        assert!(entries.as_array().is_some_and(|items| items.len() == 10));
        assert_eq!(error.code, CcaErrorCode::BadOutput);
    }

    #[test]
    fn given_another_protocol_version_when_read_then_it_is_unsupported() {
        let runner = ByCommand::new((0, r#"{"version":2}"#));

        let error = CcaClient::new(&runner)
            .read(Reading::GuardStatus)
            .expect_err("version");

        assert_eq!(error.code, CcaErrorCode::Unsupported);
    }

    #[test]
    fn given_each_schedule_when_installed_or_removed_then_the_command_is_the_fixed_one_with_json() {
        let runner = ByCommand::new((0, r#"{"version":1,"ok":true,"messages":[]}"#));
        let client = CcaClient::new(&runner);

        client
            .change_schedule(ScheduleTarget::Auto, true)
            .expect("ok");
        client
            .change_schedule(ScheduleTarget::Guard, false)
            .expect("ok");
        client
            .change_schedule(ScheduleTarget::Router, true)
            .expect("ok");
        client
            .change_schedule(ScheduleTarget::Router, false)
            .expect("ok");

        let calls = runner.calls.lock().expect("not poisoned");
        let ran: Vec<&Vec<String>> = calls
            .iter()
            .filter(|call| call[0] != "capabilities")
            .collect();
        assert_eq!(ran[0], &["auto", "install-schedule", "--json"]);
        assert_eq!(ran[1], &["guard", "uninstall-schedule", "--json"]);
        assert_eq!(ran[2], &["router", "install", "--json"]);
        assert_eq!(ran[3], &["router", "uninstall", "--json"]);
    }

    #[test]
    fn given_a_cca_without_scheduler_json_when_a_schedule_changes_then_it_is_unsupported_and_nothing_is_installed()
     {
        let mut runner = ByCommand::new((0, r#"{"version":1,"ok":true,"messages":[]}"#));
        runner.capabilities = Ok(r#"{"version":1,"cca":"0.6.0","features":[]}"#);

        let error = CcaClient::new(&runner)
            .change_schedule(ScheduleTarget::Auto, true)
            .expect_err("missing feature");

        assert_eq!(error.code, CcaErrorCode::Unsupported);
        assert_eq!(runner.calls.lock().expect("not poisoned").len(), 1);
    }

    fn with_new_features(answer: (i32, &'static str)) -> ByCommand {
        let mut runner = ByCommand::new(answer);
        runner.capabilities = Ok(CAPABILITIES_NEW);
        runner
    }

    fn ran(runner: &ByCommand) -> Vec<Vec<String>> {
        runner
            .calls
            .lock()
            .expect("not poisoned")
            .iter()
            .filter(|call| call[0] != "capabilities")
            .cloned()
            .collect()
    }

    fn overrides(pairs: &[(&str, &str)]) -> BTreeMap<String, String> {
        pairs
            .iter()
            .map(|(key, value)| ((*key).to_owned(), (*value).to_owned()))
            .collect()
    }

    #[test]
    fn given_a_cca_with_auto_explain_when_the_decisions_are_read_then_the_command_is_fixed_and_the_json_comes_back()
     {
        let runner = with_new_features((0, DECISIONS));

        let report = CcaClient::new(&runner).auto_decisions(30).expect("valid");

        assert_eq!(report["decisions"].as_array().map(Vec::len), Some(11));
        assert_eq!(report["decisions"][0]["reason"], "exit-threshold");
        assert_eq!(
            ran(&runner),
            [["auto", "decisions", "--json", "--limit", "30"]]
        );
    }

    #[test]
    fn given_a_cca_without_auto_explain_when_the_decisions_are_read_then_it_is_unsupported_and_nothing_runs()
     {
        let runner = ByCommand::new((0, DECISIONS));

        let error = CcaClient::new(&runner)
            .auto_decisions(20)
            .expect_err("missing feature");

        assert_eq!(error.code, CcaErrorCode::Unsupported);
        assert!(ran(&runner).is_empty());
    }

    #[test]
    fn given_a_limit_outside_one_to_two_hundred_when_the_decisions_are_read_then_it_is_refused_before_anything_runs()
     {
        let runner = with_new_features((0, DECISIONS));
        let client = CcaClient::new(&runner);

        for limit in [0, 201, u32::MAX] {
            let error = client.auto_decisions(limit).expect_err("out of range");
            assert_eq!(error.cca_code.as_deref(), Some("invalid-input"), "{limit}");
        }
        assert!(client.auto_decisions(200).is_ok());
        assert!(client.auto_decisions(1).is_ok());
        assert_eq!(runner.calls.lock().expect("not poisoned").len(), 4);
    }

    #[test]
    fn given_a_live_simulation_without_settings_when_run_then_the_plain_command_runs_even_on_an_old_cca()
     {
        let runner = ByCommand::new((0, SIMULATE_KEEP));

        let report = CcaClient::new(&runner)
            .auto_simulate(&BTreeMap::new())
            .expect("valid");

        assert_eq!(report["decision"]["reason"], "burn-expiring");
        assert_eq!(ran(&runner), [["auto", "simulate", "--json"]]);
        assert_eq!(runner.calls.lock().expect("not poisoned").len(), 1);
    }

    #[test]
    fn given_settings_to_simulate_when_run_then_each_becomes_its_own_with_argument_in_key_order() {
        let runner = with_new_features((0, SIMULATE_WITH));

        let report = CcaClient::new(&runner)
            .auto_simulate(&overrides(&[
                ("weekExpiryEnabled", "false"),
                ("autoMode", "balance"),
                ("balance.spreadPoints", "27.5"),
            ]))
            .expect("valid");

        assert_eq!(report["with"]["autoMode"], "balance");
        assert_eq!(
            ran(&runner),
            [[
                "auto",
                "simulate",
                "--json",
                "--with",
                "autoMode=balance",
                "--with",
                "balance.spreadPoints=27.5",
                "--with",
                "weekExpiryEnabled=false",
            ]]
        );
    }

    #[test]
    fn given_settings_to_simulate_when_the_cca_lacks_auto_explain_then_it_is_unsupported_and_nothing_runs()
     {
        let runner = ByCommand::new((0, SIMULATE_SWAP));

        let error = CcaClient::new(&runner)
            .auto_simulate(&overrides(&[("autoMode", "balance")]))
            .expect_err("missing feature");

        assert_eq!(error.code, CcaErrorCode::Unsupported);
        assert!(ran(&runner).is_empty());
    }

    #[test]
    fn given_an_unsafe_key_or_value_when_simulating_then_it_is_refused_and_nothing_runs() {
        let runner = with_new_features((0, SIMULATE_SWAP));
        let client = CcaClient::new(&runner);
        let bad_keys = [
            "",
            "--live",
            "-x",
            "a b",
            "a=b",
            "a;b",
            "1abc",
            ".a",
            "a/b",
            "a$b",
            "a\nb",
            "chave\u{e7}",
        ];
        let bad_values = [
            "",
            "-5",
            "--apply",
            "a b",
            "a=b",
            "a;rm",
            "$(x)",
            "a\nb",
            "a\0b",
            "\"q\"",
            "a/b",
            &"9".repeat(41),
        ];

        for key in bad_keys {
            let error = client
                .auto_simulate(&overrides(&[(key, "5")]))
                .expect_err(key);
            assert_eq!(error.cca_code.as_deref(), Some("invalid-input"), "{key:?}");
        }
        for value in bad_values {
            let error = client
                .auto_simulate(&overrides(&[("harvestWeekHours", value)]))
                .expect_err(value);
            assert_eq!(
                error.cca_code.as_deref(),
                Some("invalid-input"),
                "{value:?}"
            );
        }
        assert!(ran(&runner).is_empty());
    }

    #[test]
    fn given_one_bad_pair_among_good_ones_when_simulating_then_the_whole_set_is_refused() {
        let runner = with_new_features((0, SIMULATE_SWAP));

        let error = CcaClient::new(&runner)
            .auto_simulate(&overrides(&[("autoMode", "balance"), ("x y", "1")]))
            .expect_err("one bad key");

        assert_eq!(error.cca_code.as_deref(), Some("invalid-input"));
        assert!(ran(&runner).is_empty());
    }

    #[test]
    fn given_too_many_settings_when_simulating_then_it_is_refused() {
        let runner = with_new_features((0, SIMULATE_SWAP));
        let many: BTreeMap<String, String> = (0..17)
            .map(|n| (format!("key{n}"), "1".to_owned()))
            .collect();

        let error = CcaClient::new(&runner)
            .auto_simulate(&many)
            .expect_err("too many");

        assert_eq!(error.cca_code.as_deref(), Some("invalid-input"));
    }

    #[test]
    fn given_safe_values_when_simulating_then_numbers_booleans_and_option_names_pass() {
        let runner = with_new_features((0, SIMULATE_SWAP));
        let client = CcaClient::new(&runner);

        for value in [
            "20",
            "27.5",
            "0",
            "true",
            "false",
            "balance",
            "notify-only",
            "a_b",
        ] {
            client
                .auto_simulate(&overrides(&[("harvestWeekHours", value)]))
                .expect(value);
        }
    }

    #[test]
    fn given_the_values_the_screen_sends_when_converted_then_booleans_numbers_and_names_become_text()
     {
        let values: BTreeMap<String, OverrideValue> = serde_json::from_str(
            r#"{"weekExpiryEnabled":false,"harvestWeekHours":20,"balance.weekWeight":1.5,"autoMode":"balance"}"#,
        )
        .expect("valid");

        let text: BTreeMap<String, String> = values
            .iter()
            .map(|(key, value)| (key.clone(), value.as_text()))
            .collect();

        assert_eq!(text["weekExpiryEnabled"], "false");
        assert_eq!(text["harvestWeekHours"], "20");
        assert_eq!(text["balance.weekWeight"], "1.5");
        assert_eq!(text["autoMode"], "balance");
        assert!(serde_json::from_str::<BTreeMap<String, OverrideValue>>(r#"{"a":[1]}"#).is_err());
        assert!(serde_json::from_str::<BTreeMap<String, OverrideValue>>(r#"{"a":null}"#).is_err());
    }

    #[test]
    fn given_a_failing_simulation_when_run_then_the_failure_of_cca_is_kept() {
        let runner = with_new_features((
            2,
            r#"{"version":1,"error":{"code":"invalid-value","message":"x"}}"#,
        ));

        let error = CcaClient::new(&runner)
            .auto_simulate(&overrides(&[("harvestWeekHours", "13")]))
            .expect_err("refused by cca");

        assert_eq!(error.cca_code.as_deref(), Some("invalid-value"));
    }

    #[test]
    fn given_each_priority_state_when_read_then_the_versioned_object_comes_back() {
        for (fixture, phase) in [
            (PRIORITY_HOLDING, "holding"),
            (PRIORITY_RELAYING, "relaying"),
            (PRIORITY_WAITING, "waiting"),
        ] {
            let runner = with_new_features((0, fixture));

            let status = CcaClient::new(&runner)
                .read(Reading::PriorityStatus)
                .expect("valid");

            assert_eq!(status["active"], true);
            assert_eq!(status["priority"]["phase"], phase);
            assert_eq!(ran(&runner), [["priority", "status", "--json"]]);
        }
    }

    #[test]
    fn given_no_priority_when_read_then_it_is_a_state_with_a_null_priority() {
        let runner = with_new_features((0, PRIORITY_NONE));

        let status = CcaClient::new(&runner)
            .read(Reading::PriorityStatus)
            .expect("valid");

        assert_eq!(status["active"], false);
        assert!(status["priority"].is_null());
    }

    #[test]
    fn given_a_cca_without_priority_when_the_status_is_read_then_it_is_unsupported_and_nothing_runs()
     {
        let runner = ByCommand::new((0, PRIORITY_HOLDING));

        let error = CcaClient::new(&runner)
            .read(Reading::PriorityStatus)
            .expect_err("missing feature");

        assert_eq!(error.code, CcaErrorCode::Unsupported);
        assert!(ran(&runner).is_empty());
    }

    fn with_notify_config(answer: (i32, &'static str)) -> ByCommand {
        let mut runner = ByCommand::new(answer);
        runner.capabilities = Ok(
            r#"{"version":1,"cca":"0.8.0","protocol":1,"features":["settings-json","notify-config"]}"#,
        );
        runner
    }

    #[test]
    fn given_a_cca_with_notify_config_when_the_test_is_read_then_the_versioned_object_comes_back() {
        let runner = with_notify_config((0, NOTIFY_TEST_OS));

        let report = CcaClient::new(&runner)
            .read(Reading::NotifyTest)
            .expect("valid");

        assert_eq!(report["sentThrough"], "os");
        assert_eq!(report["delivered"], true);
        assert_eq!(ran(&runner), [["notify", "test", "--json"]]);
    }

    #[test]
    fn given_a_program_that_failed_when_the_test_is_read_then_exit_code_1_still_gives_the_answer() {
        let runner = with_notify_config((1, NOTIFY_TEST_FAILED));

        let report = CcaClient::new(&runner)
            .read(Reading::NotifyTest)
            .expect("the failure is the answer");

        assert_eq!(report["failed"], true);
        assert_eq!(report["errorCode"], "command-failed");
    }

    #[test]
    fn given_no_channel_delivered_when_the_test_is_read_then_it_is_an_answer_and_not_an_error() {
        let runner = with_notify_config((0, NOTIFY_TEST_FALLBACK));

        let report = CcaClient::new(&runner)
            .read(Reading::NotifyTest)
            .expect("valid");

        assert_eq!(report["errorCode"], "not-delivered");
        assert_eq!(report["sentThrough"], "fallback");
    }

    #[test]
    fn given_a_cca_without_notify_config_when_the_test_is_read_then_it_is_unsupported_and_nothing_runs()
     {
        let runner = ByCommand::new((0, NOTIFY_TEST_OS));

        let error = CcaClient::new(&runner)
            .read(Reading::NotifyTest)
            .expect_err("missing feature");

        assert_eq!(error.code, CcaErrorCode::Unsupported);
        assert!(ran(&runner).is_empty());
    }

    #[test]
    fn given_an_error_envelope_when_the_test_exits_with_1_then_it_is_a_failure_and_not_an_answer() {
        let runner = with_notify_config((
            1,
            r#"{"version":1,"error":{"code":"internal","message":"x"}}"#,
        ));

        let error = CcaClient::new(&runner)
            .read(Reading::NotifyTest)
            .expect_err("an error envelope is not a test result");

        assert_ne!(error.code, CcaErrorCode::Unsupported);
    }

    #[test]
    fn given_the_screen_name_of_the_test_when_deserialized_then_it_is_the_fixed_reading() {
        let reading: Reading = serde_json::from_str(r#""notify-test""#).expect("valid");

        assert_eq!(reading, Reading::NotifyTest);
    }

    #[test]
    fn given_the_new_priority_reading_when_deserialized_from_the_screen_name_then_it_is_the_fixed_reading()
     {
        let reading: Reading = serde_json::from_str(r#""priority-status""#).expect("valid");

        assert_eq!(reading, Reading::PriorityStatus);
        assert!(serde_json::from_str::<Reading>(r#""priority-start""#).is_err());
    }

    #[test]
    fn given_the_auto_status_with_the_new_fields_when_read_then_they_pass_through_untouched() {
        let runner = ByCommand::new((0, AUTO_STATUS_DEFAULT));

        let status = CcaClient::new(&runner)
            .read(Reading::AutoStatus)
            .expect("valid");

        assert_eq!(status["mode"], "default");
        assert_eq!(status["weekExpiry"]["harvestWeekHours"], 15);
        assert_eq!(status["notices"][0]["code"], "week-window-migrated");
    }

    #[test]
    fn given_the_priority_fixtures_when_parsed_by_the_core_then_the_shape_has_the_fields_the_screen_reads()
     {
        for fixture in [PRIORITY_HOLDING, PRIORITY_RELAYING, PRIORITY_WAITING] {
            let value = parse(fixture, false).expect("valid");

            for field in [
                "accountId",
                "label",
                "startedAt",
                "until",
                "remainingSeconds",
                "stopAtPercent",
                "phase",
                "phaseSince",
                "waiting",
                "relayingTo",
                "returnAt",
                "origin",
            ] {
                assert!(value["priority"].get(field).is_some(), "{field}");
            }
        }
    }
}
