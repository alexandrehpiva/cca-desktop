//! `cca usage tokens --json`, versão 1. Espelho de `src/contracts/usage.ts`; as duas pontas leem as mesmas fixtures.

use crate::contracts::UsageReport;
use crate::error::{CcaError, CcaErrorCode};

const SUPPORTED_VERSION: u32 = 1;

pub fn parse_usage(stdout: &str) -> Result<UsageReport, CcaError> {
    let report: UsageReport =
        serde_json::from_str(stdout).map_err(|_| CcaError::new(CcaErrorCode::BadOutput))?;
    if report.version != SUPPORTED_VERSION {
        return Err(CcaError::new(CcaErrorCode::Unsupported));
    }
    Ok(report)
}

/// Dia no formato `AAAA-MM-DD`. Vai como argumento do `cca`, então nada além disso passa.
pub fn is_day(text: &str) -> bool {
    let bytes = text.as_bytes();
    bytes.len() == 10
        && bytes.iter().enumerate().all(|(index, byte)| match index {
            4 | 7 => *byte == b'-',
            _ => byte.is_ascii_digit(),
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn given_days_when_checked_then_only_the_exact_format_passes() {
        assert!(is_day("2026-12-14"));
        assert!(!is_day("--json"));
        assert!(!is_day("2026-1-14"));
        assert!(!is_day("2026-12-14 "));
        assert!(!is_day(""));
    }
}
