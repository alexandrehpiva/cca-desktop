use cca_core::contracts::UsageBucket;
use cca_core::error::CcaErrorCode;
use cca_core::status::{AccountState, parse_status};
use cca_core::usage::parse_usage;

const FULL: &str = include_str!("../../../contracts/fixtures/status.v1.json");
const USAGE: &str = include_str!("../../../contracts/fixtures/usage.v1.json");
const USAGE_EMPTY: &str = include_str!("../../../contracts/fixtures/usage-empty.v1.json");
const EMPTY: &str = include_str!("../../../contracts/fixtures/status-empty.v1.json");

#[test]
fn given_the_status_fixture_when_parsed_then_keeps_accounts_and_the_active_one() {
    let report = parse_status(FULL).expect("fixture is valid");

    assert_eq!(report.accounts.len(), 3);
    assert_eq!(report.accounts[1].state, AccountState::Blocked);
    let slot = report.slot.expect("fixture has a slot");
    assert_eq!(slot.active_account_id.as_deref(), Some("work-a"));
}

#[test]
fn given_no_accounts_when_parsed_then_the_report_is_empty() {
    assert!(
        parse_status(EMPTY)
            .expect("fixture is valid")
            .accounts
            .is_empty()
    );
}

#[test]
fn given_another_version_when_parsed_then_reports_unsupported() {
    let other = EMPTY.replacen("\"version\": 1", "\"version\": 2", 1);

    assert_eq!(
        parse_status(&other).map_err(|e| e.code),
        Err(CcaErrorCode::Unsupported)
    );
}

#[test]
fn given_text_that_is_not_json_when_parsed_then_reports_bad_output() {
    assert_eq!(
        parse_status("error: boom").map_err(|e| e.code),
        Err(CcaErrorCode::BadOutput)
    );
}

#[test]
fn given_names_shared_with_the_screen_when_serialized_then_they_match() {
    let bucket: UsageBucket = serde_json::from_value(serde_json::json!({
        "day": "2026-01-10", "accountId": null, "model": "m", "fast": false, "inferenceGeo": null,
        "attribution": "unknown", "responses": 1,
        "inputTokens": 1, "outputTokens": 2, "cacheWrite5mTokens": 3, "cacheWrite1hTokens": 4,
        "cacheReadTokens": 5, "webSearchRequests": 0
    }))
    .expect("same names as the screen contract");
    assert_eq!(bucket.cache_write_1h_tokens, 4);
}

#[test]
fn given_the_usage_fixture_when_parsed_then_keeps_the_extra_fields_of_the_real_output() {
    let report = parse_usage(USAGE).expect("fixture is valid");

    assert_eq!(report.time_zone, "America/Sao_Paulo");
    assert_eq!(report.scan.files_read, 4);
    assert!(
        report
            .buckets
            .iter()
            .any(|bucket| bucket.account_id.is_none())
    );
    assert!(
        report
            .buckets
            .iter()
            .any(|bucket| bucket.fast && bucket.inference_geo.as_deref() == Some("us"))
    );
}

#[test]
fn given_no_history_when_parsed_then_the_usage_report_is_empty() {
    let report = parse_usage(USAGE_EMPTY).expect("fixture is valid");

    assert!(report.buckets.is_empty());
    assert_eq!(report.covered_since, None);
}

#[test]
fn given_another_usage_version_when_parsed_then_reports_unsupported() {
    let other = USAGE_EMPTY.replacen("\"version\": 1", "\"version\": 2", 1);

    assert_eq!(
        parse_usage(&other).map_err(|e| e.code),
        Err(CcaErrorCode::Unsupported)
    );
}
