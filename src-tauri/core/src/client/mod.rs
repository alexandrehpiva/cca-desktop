//! Cliente do `cca`: lê o JSON versionado e devolve erros tipados. Nunca interpreta texto para pessoas.

pub mod capabilities;
pub mod claude;
mod failure;
pub mod insights;
pub mod locate;
pub mod redact;
pub mod wsl;

use std::time::Duration;

use serde::de::DeserializeOwned;

pub use capabilities::{Compatibility, feature};

use crate::contracts::UsageReport;
use crate::error::{CcaError, CcaErrorCode};
use crate::runner::{CcaOutput, CcaRunner, DEFAULT_TIMEOUT, RunOptions, SessionProcess};
use crate::status::{StatusReport, parse_status};
use crate::usage::{is_day, parse_usage};

/// Medir de novo consulta o serviço da Anthropic por conta; leva bem mais que ler o cache.
pub const LIVE_TIMEOUT: Duration = Duration::from_secs(120);

/// A primeira leitura do histórico pode ter vários gigabytes; as seguintes só leem o que mudou.
pub const USAGE_TIMEOUT: Duration = Duration::from_secs(600);

pub struct CcaClient<R: CcaRunner> {
    runner: R,
}

impl<R: CcaRunner> CcaClient<R> {
    pub fn new(runner: R) -> Self {
        Self { runner }
    }

    /// Roda o comando e devolve a saída só se terminou bem; recusa vira `CcaError`.
    pub fn execute(&self, args: &[&str], options: &RunOptions) -> Result<CcaOutput, CcaError> {
        let output = self.runner.run(args, options)?;
        if output.exit_code == 0 {
            Ok(output)
        } else {
            Err(failure::classify(&output))
        }
    }

    /// Roda um comando com `--json` e lê a saída no tipo pedido.
    pub fn run_json<T: DeserializeOwned>(
        &self,
        args: &[&str],
        options: &RunOptions,
    ) -> Result<T, CcaError> {
        let output = self.execute(args, options)?;
        serde_json::from_str(&output.stdout).map_err(|_| CcaError::new(CcaErrorCode::BadOutput))
    }

    /// `cca status --json`; com `live`, mede de novo agora.
    pub fn status(&self, live: bool) -> Result<StatusReport, CcaError> {
        let (args, timeout): (&[&str], Duration) = if live {
            (&["status", "--json", "--live"], LIVE_TIMEOUT)
        } else {
            (&["status", "--json"], DEFAULT_TIMEOUT)
        };
        let output = self.execute(args, &RunOptions::with_timeout(timeout))?;
        parse_status(&output.stdout)
    }

    /// `cca usage tokens --json` para o período; sem `refresh`, usa só o que o cca já guardou.
    /// Pergunta antes se o cca instalado tem o comando: um cca antigo é `Unsupported`, não um erro de formato.
    pub fn usage_tokens(
        &self,
        from: &str,
        to: &str,
        refresh: bool,
    ) -> Result<UsageReport, CcaError> {
        if !is_day(from) || !is_day(to) {
            return Err(CcaError::new(CcaErrorCode::CommandFailed));
        }
        self.probe()?.require(feature::USAGE_TOKENS)?;
        let mut args = vec!["usage", "tokens", "--json", "--from", from, "--to", to];
        if !refresh {
            args.push("--no-scan");
        }
        let output = self.execute(&args, &RunOptions::with_timeout(USAGE_TIMEOUT))?;
        parse_usage(&output.stdout)
    }

    /// Inicia um comando no modo do app (eventos por linha). Quem chama confere antes o que o cca oferece.
    pub fn start_session(&self, args: &[&str]) -> Result<Box<dyn SessionProcess>, CcaError> {
        self.runner.start_session(args)
    }

    /// Pergunta ao cca o que ele oferece. Um cca que não conhece o comando é `Legacy`, não um erro.
    pub fn probe(&self) -> Result<Compatibility, CcaError> {
        match self.execute(&["capabilities", "--json"], &RunOptions::default()) {
            Ok(output) => capabilities::parse(&output.stdout),
            Err(error) if error.code == CcaErrorCode::CommandFailed => Ok(Compatibility::Legacy),
            Err(error) => Err(error),
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use super::*;

    const STATUS: &str = include_str!("../../../../contracts/fixtures/status.v1.json");

    /// Runner injetado: devolve a resposta combinada e guarda os argumentos recebidos.
    struct Scripted {
        calls: Mutex<Vec<(Vec<String>, Duration)>>,
        answer: Result<CcaOutput, CcaError>,
    }

    impl Scripted {
        fn new(answer: Result<CcaOutput, CcaError>) -> Self {
            Self {
                calls: Mutex::new(Vec::new()),
                answer,
            }
        }
    }

    impl CcaRunner for &Scripted {
        fn run(&self, args: &[&str], options: &RunOptions) -> Result<CcaOutput, CcaError> {
            self.calls.lock().expect("not poisoned").push((
                args.iter().map(|a| (*a).to_owned()).collect(),
                options.timeout,
            ));
            self.answer.clone()
        }
    }

    fn output(exit_code: i32, stdout: &str, stderr: &str) -> Result<CcaOutput, CcaError> {
        Ok(CcaOutput {
            exit_code,
            stdout: stdout.to_owned(),
            stderr: stderr.to_owned(),
        })
    }

    #[test]
    fn given_the_status_fixture_when_read_then_returns_the_report_from_the_cached_command() {
        let runner = Scripted::new(output(0, STATUS, ""));

        let report = CcaClient::new(&runner)
            .status(false)
            .expect("fixture is valid");

        assert_eq!(report.accounts.len(), 3);
        let calls = runner.calls.lock().expect("not poisoned");
        assert_eq!(calls[0].0, ["status", "--json"]);
        assert_eq!(calls[0].1, DEFAULT_TIMEOUT);
    }

    #[test]
    fn given_a_live_read_when_run_then_it_uses_the_live_flag_and_the_longer_deadline() {
        let runner = Scripted::new(output(0, STATUS, ""));

        CcaClient::new(&runner)
            .status(true)
            .expect("fixture is valid");

        let calls = runner.calls.lock().expect("not poisoned");
        assert_eq!(calls[0].0, ["status", "--json", "--live"]);
        assert_eq!(calls[0].1, LIVE_TIMEOUT);
    }

    #[test]
    fn given_cca_refuses_in_json_when_read_then_the_error_carries_the_refusal_code() {
        let body =
            r#"{"version":1,"error":{"code":"recent-write","message":"Login written 1 min ago"}}"#;
        let runner = Scripted::new(output(1, body, ""));

        let error = CcaClient::new(&runner).status(false).expect_err("refused");

        assert_eq!(error.code, CcaErrorCode::CommandFailed);
        assert_eq!(error.cca_code.as_deref(), Some("recent-write"));
    }

    #[test]
    fn given_output_that_is_not_the_contract_when_read_then_it_is_bad_output_and_nothing_is_guessed()
     {
        let runner = Scripted::new(output(0, "Work A  42%  available", ""));

        let error = CcaClient::new(&runner).status(false).expect_err("not json");

        assert_eq!(error.code, CcaErrorCode::BadOutput);
        assert_eq!(error.detail, None);
    }

    #[test]
    fn given_a_runner_failure_when_read_then_the_typed_error_is_passed_on() {
        let runner = Scripted::new(Err(CcaError::new(CcaErrorCode::TimedOut)));

        let error = CcaClient::new(&runner)
            .status(false)
            .expect_err("timed out");

        assert_eq!(error.code, CcaErrorCode::TimedOut);
    }

    #[test]
    fn given_a_cca_that_does_not_know_capabilities_when_probed_then_it_is_legacy() {
        let runner = Scripted::new(output(1, "", "error: unknown command 'capabilities'"));

        let compatibility = CcaClient::new(&runner)
            .probe()
            .expect("legacy is not an error");

        assert_eq!(compatibility, Compatibility::Legacy);
    }

    #[test]
    fn given_a_current_cca_when_probed_then_lists_what_it_offers() {
        let body = r#"{"version":1,"cca":"0.6.0","features":["account-events"]}"#;
        let runner = Scripted::new(output(0, body, ""));

        let compatibility = CcaClient::new(&runner).probe().expect("valid");

        assert!(compatibility.offers(feature::ACCOUNT_EVENTS));
        assert!(!compatibility.offers(feature::USAGE_TOKENS));
    }

    #[test]
    fn given_cca_is_not_installed_when_probed_then_the_error_is_not_hidden_as_legacy() {
        let runner = Scripted::new(Err(CcaError::new(CcaErrorCode::NotInstalled)));

        let error = CcaClient::new(&runner).probe().expect_err("not installed");

        assert_eq!(error.code, CcaErrorCode::NotInstalled);
    }

    /// Responde por comando: o `capabilities` com a lista dada e o `usage` com o relatório dado.
    struct ByCommand {
        calls: Mutex<Vec<Vec<String>>>,
        features: &'static str,
    }

    impl CcaRunner for &ByCommand {
        fn run(&self, args: &[&str], _options: &RunOptions) -> Result<CcaOutput, CcaError> {
            self.calls
                .lock()
                .expect("not poisoned")
                .push(args.iter().map(|a| (*a).to_owned()).collect());
            let stdout = if args[0] == "capabilities" {
                format!(
                    r#"{{"version":1,"cca":"0.6.0","features":{}}}"#,
                    self.features
                )
            } else {
                USAGE.to_owned()
            };
            Ok(CcaOutput {
                exit_code: 0,
                stdout,
                stderr: String::new(),
            })
        }
    }

    const USAGE: &str = include_str!("../../../../contracts/fixtures/usage.v1.json");

    #[test]
    fn given_a_cca_with_the_usage_command_when_read_then_asks_for_the_period_and_parses_the_report()
    {
        let runner = ByCommand {
            calls: Mutex::new(Vec::new()),
            features: r#"["usage-tokens"]"#,
        };

        let report = CcaClient::new(&runner)
            .usage_tokens("2026-12-01", "2026-12-14", false)
            .expect("valid");

        assert_eq!(report.to, "2026-12-14");
        let calls = runner.calls.lock().expect("not poisoned");
        assert_eq!(
            calls[1],
            [
                "usage",
                "tokens",
                "--json",
                "--from",
                "2026-12-01",
                "--to",
                "2026-12-14",
                "--no-scan"
            ]
        );
    }

    #[test]
    fn given_a_cca_without_the_usage_command_when_read_then_it_is_unsupported_and_the_command_never_runs()
     {
        let runner = ByCommand {
            calls: Mutex::new(Vec::new()),
            features: r#"["account-events"]"#,
        };

        let error = CcaClient::new(&runner)
            .usage_tokens("2026-12-01", "2026-12-14", true)
            .expect_err("missing feature");

        assert_eq!(error.code, CcaErrorCode::Unsupported);
        assert_eq!(runner.calls.lock().expect("not poisoned").len(), 1);
    }

    #[test]
    fn given_a_period_that_is_not_two_days_when_read_then_nothing_is_run() {
        let runner = ByCommand {
            calls: Mutex::new(Vec::new()),
            features: r#"["usage-tokens"]"#,
        };

        let error = CcaClient::new(&runner)
            .usage_tokens("--help", "2026-12-14", true)
            .expect_err("bad day");

        assert_eq!(error.code, CcaErrorCode::CommandFailed);
        assert!(runner.calls.lock().expect("not poisoned").is_empty());
    }

    #[test]
    fn given_a_generic_json_command_when_run_then_parses_the_requested_type() {
        let runner = Scripted::new(output(0, r#"{"n":3}"#, ""));

        let value: serde_json::Value = CcaClient::new(&runner)
            .run_json(&["swap-log", "--json"], &RunOptions::default())
            .expect("valid");

        assert_eq!(value["n"], 3);
    }
}
