//! `cca status --json`, versão 1. Espelho de `src/contracts/status.ts`; as duas pontas leem as mesmas fixtures.

use serde::{Deserialize, Serialize};

use crate::error::{CcaError, CcaErrorCode};

const SUPPORTED_VERSION: u32 = 1;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AccountClass {
    Work,
    Personal,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AccountState {
    Available,
    Blocked,
    Unmeasured,
    NoLogin,
    IdentityMismatch,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountUsage {
    pub measured: bool,
    pub measured_at: String,
    pub five_hour_percent: Option<f64>,
    pub five_hour_resets_at: Option<String>,
    pub weekly_percent: Option<f64>,
    pub weekly_resets_at: Option<String>,
    pub blocked: bool,
    pub blocked_until: Option<String>,
    pub headroom_percent: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountStatus {
    pub id: String,
    pub label: String,
    pub class: AccountClass,
    pub org_name: Option<String>,
    pub email_masked: Option<String>,
    pub account_hash: Option<String>,
    pub same_real_account_as: Vec<String>,
    pub state: AccountState,
    pub in_slot: bool,
    pub blocked_reason: Option<String>,
    pub usage: AccountUsage,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Slot {
    pub active_account_id: Option<String>,
    pub changed_at: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatusReport {
    pub version: u32,
    pub generated_at: String,
    pub live: bool,
    pub accounts: Vec<AccountStatus>,
    pub slot: Option<Slot>,
}

pub fn parse_status(stdout: &str) -> Result<StatusReport, CcaError> {
    let report: StatusReport =
        serde_json::from_str(stdout).map_err(|_| CcaError::new(CcaErrorCode::BadOutput))?;
    if report.version != SUPPORTED_VERSION {
        return Err(CcaError::new(CcaErrorCode::Unsupported));
    }
    Ok(report)
}
