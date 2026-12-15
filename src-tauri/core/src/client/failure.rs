//! Traduz a saída de um `cca` que terminou com erro em um `CcaError` tipado.
//! Prefere o erro em JSON (G8 do contrato); sem ele, só o que é certo: o resto vira `CommandFailed`.

use serde::Deserialize;

use super::redact::sanitize;
use crate::error::{CcaError, CcaErrorCode};
use crate::runner::{CcaOutput, EXIT_COMMAND_NOT_FOUND};

const SUPPORTED_VERSION: u32 = 1;

#[derive(Deserialize)]
struct ErrorEnvelope {
    version: u32,
    error: ErrorBody,
}

#[derive(Deserialize)]
struct ErrorBody {
    code: String,
    message: String,
}

/// O código do `cca` vira chave de tradução na tela: só entra se for um identificador estável.
fn is_stable_code(code: &str) -> bool {
    !code.is_empty()
        && code.len() <= 64
        && code
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

pub fn classify(output: &CcaOutput) -> CcaError {
    if let Ok(envelope) = serde_json::from_str::<ErrorEnvelope>(output.stdout.trim()) {
        if envelope.version != SUPPORTED_VERSION {
            return CcaError::new(CcaErrorCode::Unsupported);
        }
        return CcaError {
            code: CcaErrorCode::CommandFailed,
            detail: Some(sanitize(&envelope.error.message)).filter(|text| !text.is_empty()),
            cca_code: Some(envelope.error.code).filter(|code| is_stable_code(code)),
        };
    }
    if output.exit_code == EXIT_COMMAND_NOT_FOUND {
        return CcaError::new(CcaErrorCode::NotInstalled);
    }
    CcaError {
        code: CcaErrorCode::CommandFailed,
        detail: Some(sanitize(&output.stderr)).filter(|text| !text.is_empty()),
        cca_code: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn failed(exit_code: i32, stdout: &str, stderr: &str) -> CcaOutput {
        CcaOutput {
            exit_code,
            stdout: stdout.to_owned(),
            stderr: stderr.to_owned(),
        }
    }

    #[test]
    fn given_a_refusal_in_json_when_classified_then_keeps_the_stable_code_and_a_clean_message() {
        let body = r#"{"version":1,"error":{"code":"recent-write","message":"Login changed 2 min ago for a@example.com"}}"#;

        let error = classify(&failed(1, body, ""));

        assert_eq!(error.code, CcaErrorCode::CommandFailed);
        assert_eq!(error.cca_code.as_deref(), Some("recent-write"));
        assert_eq!(
            error.detail.as_deref(),
            Some("Login changed 2 min ago for [email]")
        );
    }

    #[test]
    fn given_an_error_in_a_newer_protocol_version_when_classified_then_it_is_unsupported() {
        let body = r#"{"version":2,"error":{"code":"x","message":"y"}}"#;

        assert_eq!(
            classify(&failed(1, body, "")).code,
            CcaErrorCode::Unsupported
        );
    }

    #[test]
    fn given_an_unstable_code_when_classified_then_it_is_not_passed_on() {
        let body = r#"{"version":1,"error":{"code":"Some Free Text!","message":"m"}}"#;

        assert_eq!(classify(&failed(1, body, "")).cca_code, None);
    }

    #[test]
    fn given_the_shell_cannot_find_cca_when_classified_then_it_is_not_installed() {
        let error = classify(&failed(127, "", "bash: cca: command not found"));

        assert_eq!(error.code, CcaErrorCode::NotInstalled);
    }

    #[test]
    fn given_a_plain_text_failure_when_classified_then_the_detail_is_the_sanitized_stderr() {
        let error = classify(&failed(1, "", "error: boom for owner@example.com\n"));

        assert_eq!(error.code, CcaErrorCode::CommandFailed);
        assert_eq!(error.detail.as_deref(), Some("error: boom for [email]"));
        assert_eq!(error.cca_code, None);
    }
}
