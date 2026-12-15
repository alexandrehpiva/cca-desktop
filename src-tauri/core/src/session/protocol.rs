//! Leitura das linhas que o `cca` escreve no modo do app. Tolerante com o que não conhece (campos novos,
//! eventos novos) e rígido com o que usa: nada aqui interpreta texto para pessoas.

use serde_json::Value;

use crate::client::redact::{sanitize, sanitize_up_to};

/// Uma linha da saída do `cca`, já separada pelo tipo.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Line {
    ConfirmRequired {
        nonce: String,
        method: String,
        action: String,
        summary: String,
        timeout_seconds: u32,
    },
    Confirmed,
    Started {
        id: String,
        label: String,
        class: Option<String>,
        replace: bool,
        steps: Vec<String>,
    },
    BrowserUrl {
        purpose: String,
        url: String,
    },
    CodeRequired {
        purpose: String,
        optional: bool,
    },
    CodeReceived {
        purpose: String,
    },
    MeasurementLogin,
    Stored {
        id: String,
        label: String,
        class: Option<String>,
        replaced: bool,
    },
    Failed {
        stage: String,
        code: String,
        message: String,
    },
    Result(Value),
    /// O envelope de erro: `{"version":1,"error":{"code","message","detail"?}}`.
    Error {
        code: Option<String>,
        reason: Option<String>,
        message: Option<String>,
    },
    /// Linha que não é JSON, evento desconhecido ou fora do formato: ignorada.
    Ignored,
}

pub const MIN_CONFIRM_SECONDS: u32 = 5;
pub const MAX_CONFIRM_SECONDS: u32 = 600;
const DEFAULT_CONFIRM_SECONDS: u32 = 120;
/// O que o cca aceita mostrar na janela (2000): cortar antes disso deixaria a pessoa aprovar o que não leu.
const MAX_SUMMARY: usize = 2000;
const MAX_NONCE: usize = 128;

fn text(value: &Value, key: &str) -> Option<String> {
    value.get(key)?.as_str().map(str::to_owned)
}

/// Códigos e etapas viram chaves de tradução: só identificadores estáveis passam.
fn identifier(value: Option<String>) -> Option<String> {
    value.filter(|text| {
        !text.is_empty()
            && text.len() <= 64
            && text
                .chars()
                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_')
    })
}

fn nonce_is_valid(nonce: &str) -> bool {
    !nonce.is_empty()
        && nonce.len() <= MAX_NONCE
        && nonce
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn flag(value: &Value, key: &str) -> bool {
    value.get(key).and_then(Value::as_bool).unwrap_or(false)
}

pub fn parse_line(raw: &str) -> Line {
    let Ok(value) = serde_json::from_str::<Value>(raw) else {
        return Line::Ignored;
    };
    if !value.is_object() {
        return Line::Ignored;
    }
    if value.get("event").is_none() {
        return parse_error(&value);
    }
    match text(&value, "event").as_deref() {
        Some("confirm-required") => parse_confirm(&value),
        Some("confirmed") => Line::Confirmed,
        Some("started") => parse_started(&value),
        Some("browser-url") => match (identifier(text(&value, "purpose")), text(&value, "url")) {
            (Some(purpose), Some(url)) => Line::BrowserUrl { purpose, url },
            _ => Line::Ignored,
        },
        Some("code-required") => {
            identifier(text(&value, "purpose")).map_or(Line::Ignored, |purpose| {
                Line::CodeRequired {
                    purpose,
                    optional: flag(&value, "optional"),
                }
            })
        }
        Some("code-received") => identifier(text(&value, "purpose"))
            .map_or(Line::Ignored, |purpose| Line::CodeReceived { purpose }),
        Some("measurement-login") => Line::MeasurementLogin,
        Some("stored") => Line::Stored {
            id: sanitize(&text(&value, "id").unwrap_or_default()),
            label: sanitize(&text(&value, "label").unwrap_or_default()),
            class: identifier(text(&value, "class")),
            replaced: flag(&value, "replaced"),
        },
        Some("failed") => Line::Failed {
            stage: identifier(text(&value, "stage")).unwrap_or_else(|| "unknown".to_owned()),
            code: identifier(text(&value, "code")).unwrap_or_else(|| "failed".to_owned()),
            message: sanitize(&text(&value, "message").unwrap_or_default()),
        },
        Some("result") => value
            .get("result")
            .map_or(Line::Ignored, |result| Line::Result(sanitized(result))),
        _ => Line::Ignored,
    }
}

fn parse_error(value: &Value) -> Line {
    let Some(error) = value.get("error").filter(|error| error.is_object()) else {
        return Line::Ignored;
    };
    Line::Error {
        code: identifier(text(error, "code")),
        reason: error
            .get("detail")
            .and_then(|detail| identifier(text(detail, "reason"))),
        message: text(error, "message")
            .map(|message| sanitize(&message))
            .filter(|message| !message.is_empty()),
    }
}

fn parse_confirm(value: &Value) -> Line {
    let (Some(nonce), Some(method)) = (text(value, "nonce"), identifier(text(value, "method")))
    else {
        return Line::Ignored;
    };
    if !nonce_is_valid(&nonce) {
        return Line::Ignored;
    }
    let seconds = value
        .get("timeoutSeconds")
        .and_then(Value::as_u64)
        .and_then(|seconds| u32::try_from(seconds).ok())
        .unwrap_or(DEFAULT_CONFIRM_SECONDS)
        .clamp(MIN_CONFIRM_SECONDS, MAX_CONFIRM_SECONDS);
    let summary = sanitize_up_to(&text(value, "summary").unwrap_or_default(), MAX_SUMMARY);
    Line::ConfirmRequired {
        nonce,
        method,
        action: identifier(text(value, "action")).unwrap_or_else(|| "unknown".to_owned()),
        summary,
        timeout_seconds: seconds,
    }
}

fn parse_started(value: &Value) -> Line {
    let steps = value
        .get("steps")
        .and_then(Value::as_array)
        .map(|steps| {
            steps
                .iter()
                .filter_map(|step| identifier(step.as_str().map(str::to_owned)))
                .collect()
        })
        .unwrap_or_default();
    Line::Started {
        id: sanitize(&text(value, "id").unwrap_or_default()),
        label: sanitize(&text(value, "label").unwrap_or_default()),
        class: identifier(text(value, "class")),
        replace: flag(value, "replace"),
        steps,
    }
}

/// Todo texto do resultado passa pela limpeza (e-mail e segredo) antes de chegar à tela.
fn sanitized(value: &Value) -> Value {
    match value {
        Value::String(text) => Value::String(sanitize(text)),
        Value::Array(items) => Value::Array(items.iter().map(sanitized).collect()),
        Value::Object(map) => Value::Object(
            map.iter()
                .map(|(key, item)| (key.clone(), sanitized(item)))
                .collect(),
        ),
        other => other.clone(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn given_a_confirmation_request_when_parsed_then_keeps_nonce_method_action_and_the_deadline() {
        let line = parse_line(
            r#"{"version":1,"event":"confirm-required","at":"2026-01-10T12:00:00.000Z","nonce":"Zr3_abc-9","method":"button","action":"swap","summary":"Switch to the account Work B","expiresAt":"2026-01-10T12:02:00.000Z","timeoutSeconds":120}"#,
        );

        assert_eq!(
            line,
            Line::ConfirmRequired {
                nonce: "Zr3_abc-9".to_owned(),
                method: "button".to_owned(),
                action: "swap".to_owned(),
                summary: "Switch to the account Work B".to_owned(),
                timeout_seconds: 120,
            }
        );
    }

    #[test]
    fn given_the_notify_command_summary_at_the_limit_when_parsed_then_it_arrives_whole() {
        let summary = "word ".repeat(399) + "end";
        let raw = serde_json::json!({"event":"confirm-required","nonce":"Zr3_abc-9","method":"button","action":"notify-command","summary":summary,"timeoutSeconds":120}).to_string();

        match parse_line(&raw) {
            Line::ConfirmRequired {
                action, summary, ..
            } => {
                assert_eq!(action, "notify-command");
                assert_eq!(summary.chars().count(), 399 * 5 + 3);
            }
            other => panic!("expected a confirmation, got {other:?}"),
        }
    }

    #[test]
    fn given_the_priority_start_confirmation_when_parsed_then_the_action_keeps_its_hyphen() {
        let line = parse_line(
            r#"{"version":1,"event":"confirm-required","at":"2026-12-15T14:02:00.000Z","nonce":"Zr3_abc-9","method":"button","action":"priority-start","summary":"Keep the account Work B in the slot for 05:00.","expiresAt":"2026-12-15T14:04:00.000Z","timeoutSeconds":120}"#,
        );

        assert!(matches!(
            line,
            Line::ConfirmRequired { ref action, ref method, .. }
                if action == "priority-start" && method == "button"
        ));
    }

    #[test]
    fn given_a_deadline_outside_the_documented_range_when_parsed_then_it_is_clamped() {
        let short = parse_line(
            r#"{"event":"confirm-required","nonce":"n","method":"button","action":"swap","timeoutSeconds":1}"#,
        );
        let long = parse_line(
            r#"{"event":"confirm-required","nonce":"n","method":"button","action":"swap","timeoutSeconds":99999}"#,
        );

        assert!(matches!(
            short,
            Line::ConfirmRequired {
                timeout_seconds: 5,
                ..
            }
        ));
        assert!(matches!(
            long,
            Line::ConfirmRequired {
                timeout_seconds: 600,
                ..
            }
        ));
    }

    #[test]
    fn given_a_request_with_a_malformed_nonce_when_parsed_then_it_is_ignored() {
        for nonce in ["", "has space", "a\"b", &"x".repeat(200)] {
            let raw = serde_json::json!({"event":"confirm-required","nonce":nonce,"method":"button","action":"swap"}).to_string();

            assert_eq!(parse_line(&raw), Line::Ignored, "{nonce:?}");
        }
    }

    #[test]
    fn given_the_error_envelope_when_parsed_then_keeps_the_stable_code_and_the_reason() {
        let line = parse_line(
            r#"{"version":1,"error":{"code":"not-confirmed","message":"The owner did not allow it. Nothing was changed.","detail":{"reason":"denied"}}}"#,
        );

        assert_eq!(
            line,
            Line::Error {
                code: Some("not-confirmed".to_owned()),
                reason: Some("denied".to_owned()),
                message: Some("The owner did not allow it. Nothing was changed.".to_owned()),
            }
        );
    }

    #[test]
    fn given_text_that_is_not_an_event_when_parsed_then_it_is_ignored() {
        for raw in [
            "",
            "hello",
            "[1,2]",
            "{\"event\":\"future-event\"}",
            "{\"foo\":1}",
        ] {
            assert_eq!(parse_line(raw), Line::Ignored, "{raw:?}");
        }
    }

    #[test]
    fn given_an_email_in_a_message_when_parsed_then_it_is_hidden() {
        let line = parse_line(
            r#"{"event":"failed","stage":"verify","code":"same-real-account","message":"Same account as someone@example.com"}"#,
        );

        assert_eq!(
            line,
            Line::Failed {
                stage: "verify".to_owned(),
                code: "same-real-account".to_owned(),
                message: "Same account as [email]".to_owned(),
            }
        );
    }

    #[test]
    fn given_the_result_event_when_parsed_then_the_texts_inside_are_cleaned() {
        let line = parse_line(
            r#"{"event":"result","result":{"outcome":"committed","from":"a","to":"b","messages":["done for someone@example.com"]}}"#,
        );

        let Line::Result(value) = line else {
            panic!("expected a result");
        };
        assert_eq!(value["messages"][0], "done for [email]");
        assert_eq!(value["outcome"], "committed");
    }
}
