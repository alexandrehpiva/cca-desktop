//! Espelho dos demais contratos de `src/contracts` (formatos em docs/contract-cca.md).

use serde::{Deserialize, Serialize};

/// Os mesmos termos do diário do `cca` (`snake_case`: `rolled_back`, `restore_failed`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SwapOutcome {
    Committed,
    Noop,
    Refused,
    RolledBack,
    RestoreFailed,
    Restored,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SwapResult {
    pub outcome: SwapOutcome,
    pub from: Option<String>,
    pub to: Option<String>,
    pub journal_id: Option<String>,
    pub messages: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Attribution {
    Recorded,
    Timeline,
    Unknown,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageBucket {
    pub day: String,
    pub account_id: Option<String>,
    pub model: String,
    pub fast: bool,
    pub inference_geo: Option<String>,
    pub attribution: Attribution,
    pub responses: u64,
    pub input_tokens: u64,
    pub output_tokens: u64,
    // O serde não põe maiúscula depois de dígito como o cca: os nomes vão explícitos.
    #[serde(rename = "cacheWrite5mTokens")]
    pub cache_write_5m_tokens: u64,
    #[serde(rename = "cacheWrite1hTokens")]
    pub cache_write_1h_tokens: u64,
    pub cache_read_tokens: u64,
    pub web_search_requests: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttributionShare {
    pub responses: u64,
    pub tokens: u64,
    pub percent: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageAttribution {
    pub recorded: AttributionShare,
    pub timeline: AttributionShare,
    pub unknown: AttributionShare,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageScan {
    pub files_total: u64,
    pub files_read: u64,
    pub new_responses: u64,
    pub duplicate_responses: u64,
    pub skipped_lines: u64,
    pub refreshed: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageReport {
    pub version: u32,
    pub generated_at: String,
    pub from: String,
    pub to: String,
    pub time_zone: String,
    pub covered_since: Option<String>,
    pub attribution: UsageAttribution,
    pub scan: UsageScan,
    pub buckets: Vec<UsageBucket>,
}
