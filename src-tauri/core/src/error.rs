use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum CcaErrorCode {
    #[serde(rename = "cca-not-installed")]
    NotInstalled,
    #[serde(rename = "cca-version-unsupported")]
    Unsupported,
    EnvironmentUnavailable,
    TimedOut,
    Cancelled,
    CommandFailed,
    BadOutput,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, thiserror::Error)]
#[error("{code:?}")]
#[serde(rename_all = "camelCase")]
pub struct CcaError {
    pub code: CcaErrorCode,
    /// Frase do próprio cca, já sem segredo nem e-mail; só para o detalhe expansível.
    pub detail: Option<String>,
    /// Código estável que o cca devolve quando recusa (por exemplo `recent-write`); a tela o traduz.
    pub cca_code: Option<String>,
}

impl CcaError {
    pub fn new(code: CcaErrorCode) -> Self {
        Self {
            code,
            detail: None,
            cca_code: None,
        }
    }

    pub fn with_detail(code: CcaErrorCode, detail: String) -> Self {
        Self {
            code,
            detail: Some(detail),
            cca_code: None,
        }
    }
}
