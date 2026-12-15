//! O que o `cca` instalado oferece (G1: `cca capabilities --json`). Um cca que ainda não responde a isso
//! é antigo: o app mantém a leitura do painel e não tenta adivinhar o formato do resto (AC-31).

use serde::{Deserialize, Serialize};

use crate::error::{CcaError, CcaErrorCode};

const SUPPORTED_VERSION: u32 = 1;

/// Funções que o app pede ao cca, pelos nomes que o `capabilities` devolve.
pub mod feature {
    pub const ACCOUNT_EVENTS: &str = "account-events";
    pub const ACCOUNT_MANAGE: &str = "account-manage";
    pub const APP_CONFIRM: &str = "app-confirm";
    pub const SWAP_JSON: &str = "swap-json";
    pub const USAGE_TOKENS: &str = "usage-tokens";
    pub const SETTINGS_JSON: &str = "settings-json";
    pub const SCHEDULER_JSON: &str = "scheduler-json";
    /// `auto decisions`, os campos novos de `auto status`, `reasonCode` no diário e `auto simulate --with`.
    pub const AUTO_EXPLAIN: &str = "auto-explain";
    /// O ajuste `weekExpiryEnabled` e o passo de 5 horas das janelas da semana.
    pub const WEEK_EXPIRY: &str = "week-expiry";
    /// Os ajustes `autoMode`, `notifyOnly`, `respectManualMinutes` e `balance.*`.
    pub const AUTO_MODES: &str = "auto-modes";
    /// `priority start`, `stop`, `extend` e `status`.
    pub const PRIORITY: &str = "priority";
    /// O ajuste `notify.command` e os comandos `notify status` e `notify test`.
    pub const NOTIFY_CONFIG: &str = "notify-config";
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub(super) struct Capabilities {
    pub version: u32,
    pub cca: String,
    pub features: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum Compatibility {
    /// O cca respondeu ao `capabilities`.
    Current {
        cca_version: String,
        features: Vec<String>,
    },
    /// O cca não conhece o `capabilities`: só a leitura do painel é segura.
    Legacy,
}

impl Compatibility {
    pub fn offers(&self, name: &str) -> bool {
        match self {
            Self::Current { features, .. } => features.iter().any(|known| known == name),
            Self::Legacy => false,
        }
    }

    /// Falha com `Unsupported` quando o cca instalado não oferece o que a função precisa.
    pub fn require(&self, name: &str) -> Result<(), CcaError> {
        if self.offers(name) {
            Ok(())
        } else {
            Err(CcaError::with_detail(
                CcaErrorCode::Unsupported,
                format!("missing feature: {name}"),
            ))
        }
    }
}

pub(super) fn parse(stdout: &str) -> Result<Compatibility, CcaError> {
    let capabilities: Capabilities =
        serde_json::from_str(stdout).map_err(|_| CcaError::new(CcaErrorCode::BadOutput))?;
    if capabilities.version != SUPPORTED_VERSION {
        return Err(CcaError::new(CcaErrorCode::Unsupported));
    }
    Ok(Compatibility::Current {
        cca_version: capabilities.cca,
        features: capabilities.features,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const ANSWER: &str =
        r#"{"version":1,"cca":"0.6.0","features":["account-events","usage-tokens"]}"#;

    #[test]
    fn given_the_capabilities_answer_when_parsed_then_lists_the_version_and_features() {
        let compatibility = parse(ANSWER).expect("valid answer");

        assert!(compatibility.offers(feature::ACCOUNT_EVENTS));
        assert!(compatibility.offers(feature::USAGE_TOKENS));
        assert!(!compatibility.offers("something-else"));
    }

    #[test]
    fn given_another_protocol_version_when_parsed_then_it_is_unsupported() {
        let answer = ANSWER.replace("\"version\":1", "\"version\":2");

        assert_eq!(
            parse(&answer).map_err(|e| e.code),
            Err(CcaErrorCode::Unsupported)
        );
    }

    #[test]
    fn given_garbage_when_parsed_then_it_is_bad_output() {
        assert_eq!(
            parse("cca 0.5.0").map_err(|e| e.code),
            Err(CcaErrorCode::BadOutput)
        );
    }

    #[test]
    fn given_a_legacy_cca_when_a_feature_is_required_then_it_is_unsupported() {
        let error = Compatibility::Legacy.require(feature::ACCOUNT_EVENTS);

        assert_eq!(error.map_err(|e| e.code), Err(CcaErrorCode::Unsupported));
    }

    #[test]
    fn given_the_compatibility_when_serialized_then_the_screen_gets_a_tagged_object() {
        let current = serde_json::to_value(parse(ANSWER).expect("valid")).expect("serializable");

        assert_eq!(current["kind"], "current");
        assert_eq!(current["ccaVersion"], "0.6.0");
        assert_eq!(
            serde_json::to_value(Compatibility::Legacy).expect("serializable")["kind"],
            "legacy"
        );
    }
}
