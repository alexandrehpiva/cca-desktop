#![allow(clippy::expect_used)]
//! O fluxo do app lido contra os eventos dos fixtures, que seguem o APP-PROTOCOL.md do `cca`.
//! A tela lê os mesmos arquivos `app-ui-*.json` (tests/accounts-contract.test.ts): as duas pontas não se afastam.

use std::collections::VecDeque;
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use cca_core::runner::{LaunchError, LineRead, SessionProcess};
use cca_core::session::browser::LoginUrl;
use cca_core::session::{Command, Effects, FlowOptions, Operation, SessionEnd, UiEvent, run_flow};
use serde_json::{Value, json};

const SWAP: &str = include_str!("../../../contracts/fixtures/app-swap.events.jsonl");
const SWAP_REFUSED: &str =
    include_str!("../../../contracts/fixtures/app-swap-refused.events.jsonl");
const ADD: &str = include_str!("../../../contracts/fixtures/app-add.events.jsonl");
const ADD_SAME: &str =
    include_str!("../../../contracts/fixtures/app-add-same-account.events.jsonl");
const PRIORITY_START: &str =
    include_str!("../../../contracts/fixtures/app-priority-start.events.jsonl");
const PRIORITY_EXTEND: &str =
    include_str!("../../../contracts/fixtures/app-priority-extend.events.jsonl");
const UI_PRIORITY_START: &str =
    include_str!("../../../contracts/fixtures/app-ui-priority-start.v1.json");
const UI_SWAP: &str = include_str!("../../../contracts/fixtures/app-ui-swap.v1.json");
const UI_ADD: &str = include_str!("../../../contracts/fixtures/app-ui-add.v1.json");
const NONCE: &str = "Zr3Nonce-9fixture";

/// Toca o arquivo de eventos linha a linha; depois de um pedido (confirmação ou código) espera a resposta.
struct FixturePlayer {
    lines: VecDeque<String>,
    written: Arc<Mutex<Vec<String>>>,
    waiting_for: Option<usize>,
}

impl SessionProcess for FixturePlayer {
    fn read_line(&mut self, wait: Duration) -> LineRead {
        let seen = self.written.lock().expect("not poisoned").len();
        if self.waiting_for.is_some_and(|needed| seen < needed) {
            std::thread::sleep(wait.min(Duration::from_millis(2)));
            return LineRead::Idle;
        }
        self.waiting_for = None;
        let Some(line) = self.lines.pop_front() else {
            return LineRead::Closed;
        };
        if line.contains("\"confirm-required\"") || line.contains("\"code-required\"") {
            self.waiting_for = Some(seen + 1);
        }
        LineRead::Line(line)
    }

    fn write_line(&mut self, line: &str) -> Result<(), LaunchError> {
        self.written
            .lock()
            .expect("not poisoned")
            .push(line.to_owned());
        Ok(())
    }

    fn close_input(&mut self) {}
    fn kill(&mut self) {}
    fn wait_exit(&mut self, _wait: Duration) -> Option<i32> {
        Some(0)
    }
}

struct Browser;

impl Effects for Browser {
    fn open_url(&self, _url: &LoginUrl) -> bool {
        true
    }
}

fn play(fixture: &str, operation: &Operation) -> (SessionEnd, Vec<Value>, Vec<String>) {
    let written = Arc::new(Mutex::new(Vec::new()));
    let mut player = FixturePlayer {
        lines: fixture.lines().map(str::to_owned).collect(),
        written: written.clone(),
        waiting_for: None,
    };
    let (sender, receiver) = mpsc::channel();
    let mut events = Vec::new();
    let mut options = FlowOptions::for_operation(operation);
    options.poll = Duration::from_millis(1);
    let end = run_flow(
        &mut player,
        operation,
        &receiver,
        &Browser,
        &mut || 1,
        &mut |event: UiEvent| {
            match &event {
                UiEvent::ConfirmRequired {
                    request_id, method, ..
                } => sender
                    .send(Command::Decide {
                        request_id: *request_id,
                        approve: true,
                        method: method.clone(),
                    })
                    .expect("flow is listening"),
                UiEvent::CodeRequired { .. } => sender
                    .send(Command::Code("123456".to_owned()))
                    .expect("flow is listening"),
                _ => {}
            }
            events.push(serde_json::to_value(&event).expect("serializable"));
        },
        &options,
    );
    let written = written.lock().expect("not poisoned").clone();
    (end, events, written)
}

fn add_personal_b() -> Operation {
    serde_json::from_value(json!({
        "kind": "add", "id": "personal-b", "label": "Personal B", "class": "personal", "replace": false
    }))
    .expect("valid operation")
}

#[test]
fn given_the_swap_events_of_the_protocol_when_played_then_the_window_gets_the_expected_events_and_the_result()
 {
    let operation = Operation::Swap {
        id: "work-b".to_owned(),
    };

    let (end, events, written) = play(SWAP, &operation);

    let expected: Vec<Value> = serde_json::from_str(UI_SWAP).expect("fixture");
    assert_eq!(events, expected);
    assert!(matches!(end, SessionEnd::Completed { ref result } if result["to"] == "work-b"));
    assert_eq!(written.len(), 1);
    assert!(
        written[0].contains(NONCE),
        "the answer is bound to the nonce of the request"
    );
}

#[test]
fn given_the_add_events_of_the_protocol_when_played_then_every_step_reaches_the_window_in_order() {
    let (end, events, written) = play(ADD, &add_personal_b());

    let expected: Vec<Value> = serde_json::from_str(UI_ADD).expect("fixture");
    assert_eq!(events, expected);
    assert!(matches!(end, SessionEnd::Completed { ref result } if result["id"] == "personal-b"));
    assert_eq!(
        written.len(),
        2,
        "one confirmation and one code, nothing else"
    );
    let everything = serde_json::to_string(&events).expect("serializable");
    assert!(!everything.contains(NONCE));
    assert!(!everything.contains("123456"));
}

#[test]
fn given_a_refusal_of_the_protocol_when_played_then_the_end_carries_the_stable_code() {
    let operation = Operation::Swap {
        id: "work-b".to_owned(),
    };

    let (end, _, _) = play(SWAP_REFUSED, &operation);

    assert!(matches!(
        end,
        SessionEnd::Failed { cca_code: Some(ref code), .. } if code == "recent-write"
    ));
}

#[test]
fn given_a_login_in_an_account_already_registered_when_played_then_the_failure_names_the_same_real_account()
 {
    let (end, events, _) = play(ADD_SAME, &add_personal_b());

    assert!(matches!(
        end,
        SessionEnd::Failed { cca_code: Some(ref code), .. } if code == "same-real-account"
    ));
    assert!(
        events
            .iter()
            .any(|event| event["kind"] == "failed" && event["stage"] == "verify")
    );
}

#[test]
fn given_the_priority_start_events_of_the_protocol_when_played_then_the_window_asks_with_the_start_action_and_the_answer_carries_the_nonce()
 {
    let operation = Operation::PriorityStart {
        id: "work-b".to_owned(),
        minutes: 300,
        stop_at_percent: None,
    };

    let (end, events, written) = play(PRIORITY_START, &operation);

    let expected: Vec<Value> = serde_json::from_str(UI_PRIORITY_START).expect("fixture");
    assert_eq!(events, expected);
    assert!(matches!(
        end,
        SessionEnd::Completed { ref result } if result["priority"]["accountId"] == "work-b"
    ));
    assert_eq!(written.len(), 1);
    assert!(written[0].contains(NONCE));
    assert!(written[0].contains(r#""decision":"approve""#));
}

#[test]
fn given_the_priority_extend_events_of_the_protocol_when_played_then_nothing_is_asked_and_nothing_is_written()
 {
    let operation = Operation::PriorityExtend { minutes: 360 };

    let (end, events, written) = play(PRIORITY_EXTEND, &operation);

    assert!(events.is_empty());
    assert!(written.is_empty());
    assert!(matches!(
        end,
        SessionEnd::Completed { ref result } if result["priority"]["remainingSeconds"] == 19471
    ));
}
