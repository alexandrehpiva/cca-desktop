//! O laço de uma conversa com o `cca` no modo do app: lê um evento por linha, avisa a janela e só responde o que
//! a pessoa decidiu, ligado ao pedido certo.
//!
//! Regras que este arquivo garante (e os testes provam):
//! - nunca se confirma sozinho: a resposta `approve` só sai de um `Command::Decide` da janela;
//! - o nonce vive só no pedido pendente; ao responder (ou ao chegar outro pedido) ele é descartado;
//! - uma decisão vale para o pedido a que se refere (`request_id`), uma vez, antes do prazo e com o método anunciado;
//! - o código do login só atravessa para a entrada do processo: não vai a evento, registro nem estado.

use std::sync::Arc;
use std::sync::mpsc::{Receiver, TryRecvError};
use std::time::{Duration, Instant};

use serde_json::{Value, json};

use super::browser::{LoginUrl, validate_login_url};
use super::operation::Operation;
use super::protocol::{Line, parse_line};
use super::{SessionEnd, UiEvent};
use crate::runner::{LineRead, SessionProcess};

/// Métodos de confirmação que este app sabe obter. Hoje só o botão; a biometria entra aqui.
pub const ACCEPTED_METHODS: [&str; 1] = ["button"];
const MAX_CODE_LENGTH: usize = 256;
const EXIT_WAIT: Duration = Duration::from_secs(2);

/// O que a janela manda para uma conversa em andamento.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Command {
    /// A pessoa decidiu sobre o pedido `request_id`, pelo método `method`.
    Decide {
        request_id: u64,
        approve: bool,
        method: String,
    },
    /// O código de confirmação que a página de login mostrou.
    Code(String),
    /// A pessoa cancelou.
    Cancel,
}

/// O que o fluxo precisa do sistema além do processo.
pub trait Effects: Send + Sync {
    /// Abre o endereço (já validado) no navegador padrão; devolve se conseguiu iniciar.
    fn open_url(&self, url: &LoginUrl) -> bool;
}

#[derive(Clone)]
pub struct FlowOptions {
    /// Passado disso, o processo é encerrado.
    pub max_duration: Duration,
    /// Depois de pedir o cancelamento do login, quanto esperar o `cca` terminar sozinho antes de encerrá-lo.
    pub cancel_grace: Duration,
    /// De quanto em quanto tempo olhar os comandos da janela.
    pub poll: Duration,
    pub now: Arc<dyn Fn() -> Instant + Send + Sync>,
}

impl FlowOptions {
    pub fn for_operation(operation: &Operation) -> Self {
        Self {
            max_duration: operation.max_duration(),
            cancel_grace: Duration::from_secs(10),
            poll: Duration::from_millis(40),
            now: Arc::new(Instant::now),
        }
    }
}

struct Pending {
    request_id: u64,
    nonce: String,
    method: String,
    deadline: Instant,
}

#[derive(Default)]
struct State {
    pending: Option<Pending>,
    /// Já houve pelo menos um pedido de confirmação.
    asked: bool,
    /// A aprovação já foi enviada (ou o `cca` já a confirmou).
    approved: bool,
    awaiting_code: bool,
    cancel_requested: bool,
    cancel_sent_at: Option<Instant>,
    result: Option<Value>,
    error: Option<(Option<String>, Option<String>, Option<String>)>,
    killed: bool,
    commands_closed: bool,
}

struct Flow<'a> {
    process: &'a mut dyn SessionProcess,
    operation: &'a Operation,
    effects: &'a dyn Effects,
    next_request_id: &'a mut dyn FnMut() -> u64,
    emit: &'a mut dyn FnMut(UiEvent),
    state: State,
}

/// Roda a conversa até o `cca` terminar, a pessoa cancelar ou o prazo do app passar.
pub fn run_flow(
    process: &mut dyn SessionProcess,
    operation: &Operation,
    commands: &Receiver<Command>,
    effects: &dyn Effects,
    next_request_id: &mut dyn FnMut() -> u64,
    emit: &mut dyn FnMut(UiEvent),
    options: &FlowOptions,
) -> SessionEnd {
    let started = (options.now)();
    let mut flow = Flow {
        process,
        operation,
        effects,
        next_request_id,
        emit,
        state: State::default(),
    };
    loop {
        let now = (options.now)();
        if now.saturating_duration_since(started) > options.max_duration {
            flow.process.kill();
            return SessionEnd::TimedOut;
        }
        if let Some(sent) = flow.state.cancel_sent_at
            && now.saturating_duration_since(sent) > options.cancel_grace
        {
            flow.process.kill();
            return SessionEnd::Cancelled;
        }
        flow.drain_commands(commands, now);
        if flow.state.killed {
            return SessionEnd::Cancelled;
        }
        match flow.process.read_line(options.poll) {
            LineRead::Line(raw) => flow.on_line(parse_line(&raw), now),
            LineRead::Idle => {}
            LineRead::Closed => return flow.finish(),
        }
    }
}

impl Flow<'_> {
    fn drain_commands(&mut self, commands: &Receiver<Command>, now: Instant) {
        loop {
            match commands.try_recv() {
                Ok(command) => self.on_command(command, now),
                Err(TryRecvError::Empty) => return,
                Err(TryRecvError::Disconnected) => {
                    // Ninguém mais pode responder: é como cancelar.
                    if !self.state.commands_closed {
                        self.state.commands_closed = true;
                        self.on_command(Command::Cancel, now);
                    }
                    return;
                }
            }
        }
    }

    fn send(&mut self, value: &Value) {
        // Se o processo já terminou, o fim da saída conta a história; um erro de escrita não muda nada.
        let _ = self.process.write_line(&value.to_string());
    }

    fn on_command(&mut self, command: Command, now: Instant) {
        match command {
            Command::Decide {
                request_id,
                approve,
                method,
            } => self.decide(request_id, approve, &method, now),
            Command::Code(code) => self.submit_code(&code),
            Command::Cancel => self.cancel(now),
        }
    }

    fn decide(&mut self, request_id: u64, approve: bool, method: &str, now: Instant) {
        let matches_pending = self
            .state
            .pending
            .as_ref()
            .is_some_and(|pending| pending.request_id == request_id);
        if !matches_pending {
            return;
        }
        let Some(pending) = self.state.pending.take() else {
            return;
        };
        let approved = approve
            && method == pending.method
            && ACCEPTED_METHODS.contains(&method)
            && now <= pending.deadline;
        self.answer(&pending, approved);
    }

    /// O `nonce` sai do `pending` aqui e não é guardado em lugar nenhum depois disto.
    fn answer(&mut self, pending: &Pending, approved: bool) {
        self.send(&json!({
            "event": "confirm",
            "nonce": pending.nonce,
            "method": pending.method,
            "decision": if approved { "approve" } else { "deny" },
        }));
        self.state.approved = approved;
        if !approved {
            self.state.cancel_requested = true;
        }
    }

    fn submit_code(&mut self, raw: &str) {
        let code = raw.trim();
        let valid = !code.is_empty()
            && code.chars().count() <= MAX_CODE_LENGTH
            && !code.chars().any(char::is_control);
        if !self.state.awaiting_code || !valid {
            return;
        }
        self.state.awaiting_code = false;
        self.send(&json!({ "event": "code", "value": code }));
    }

    fn cancel(&mut self, now: Instant) {
        if let Some(pending) = self.state.pending.take() {
            self.answer(&pending, false);
            return;
        }
        if !self.state.asked {
            // Nada foi pedido nem feito ainda: encerrar não deixa nada para trás.
            self.state.cancel_requested = true;
            self.process.kill();
            self.state.killed = true;
            return;
        }
        // Já confirmado: só um login em andamento pode ser interrompido; o resto termina sozinho em instantes.
        if self.state.approved && self.operation.cancellable_after_confirmation() {
            self.request_login_cancel(now);
        }
    }

    fn request_login_cancel(&mut self, now: Instant) {
        if self.state.cancel_sent_at.is_some() {
            return;
        }
        self.state.cancel_requested = true;
        self.state.cancel_sent_at = Some(now);
        self.send(&json!({ "event": "cancel" }));
    }

    fn on_line(&mut self, line: Line, now: Instant) {
        match line {
            Line::ConfirmRequired {
                nonce,
                method,
                action,
                summary,
                timeout_seconds,
            } => {
                let request_id = (self.next_request_id)();
                self.state.asked = true;
                self.state.approved = false;
                self.state.pending = Some(Pending {
                    request_id,
                    nonce,
                    method: method.clone(),
                    deadline: now + Duration::from_secs(u64::from(timeout_seconds)),
                });
                (self.emit)(UiEvent::ConfirmRequired {
                    request_id,
                    method,
                    action,
                    summary,
                    timeout_seconds,
                });
            }
            Line::Confirmed => {
                self.state.pending = None;
                self.state.approved = true;
                (self.emit)(UiEvent::Confirmed);
            }
            Line::Started {
                id,
                label,
                class,
                replace,
                steps,
            } => (self.emit)(UiEvent::Started {
                id,
                label,
                class,
                replace,
                steps,
            }),
            Line::BrowserUrl { purpose, url } => self.open_browser(purpose, &url, now),
            Line::CodeRequired { purpose, optional } => {
                self.state.awaiting_code = true;
                (self.emit)(UiEvent::CodeRequired { purpose, optional });
            }
            Line::CodeReceived { purpose } => {
                self.state.awaiting_code = false;
                (self.emit)(UiEvent::CodeReceived { purpose });
            }
            Line::MeasurementLogin => (self.emit)(UiEvent::MeasurementLogin),
            Line::Stored {
                id,
                label,
                class,
                replaced,
            } => (self.emit)(UiEvent::Stored {
                id,
                label,
                class,
                replaced,
            }),
            Line::Failed {
                stage,
                code,
                message,
            } => (self.emit)(UiEvent::Failed {
                stage,
                code,
                message,
            }),
            Line::Result(result) => self.state.result = Some(result),
            Line::Error {
                code,
                reason,
                message,
            } => self.state.error = Some((code, reason, message)),
            Line::Ignored => {}
        }
    }

    fn open_browser(&mut self, purpose: String, raw: &str, now: Instant) {
        match validate_login_url(raw) {
            Some(valid) => {
                let opened = self.effects.open_url(&valid);
                (self.emit)(UiEvent::BrowserUrl {
                    purpose,
                    url: valid.url,
                    host: valid.host,
                    opened,
                });
            }
            None => {
                // Um endereço que não é https de verdade nunca é aberto, e o login não segue às cegas.
                (self.emit)(UiEvent::BrowserUrl {
                    purpose,
                    url: String::new(),
                    host: String::new(),
                    opened: false,
                });
                self.request_login_cancel(now);
            }
        }
    }

    fn finish(&mut self) -> SessionEnd {
        self.process.close_input();
        let _ = self.process.wait_exit(EXIT_WAIT);
        let state = std::mem::take(&mut self.state);
        if let Some(result) = state.result {
            return SessionEnd::Completed { result };
        }
        let cancelled_by_cca = state
            .error
            .as_ref()
            .is_some_and(|(code, _, _)| code.as_deref() == Some("login-cancelled"));
        if state.cancel_requested || cancelled_by_cca {
            return SessionEnd::Cancelled;
        }
        match state.error {
            Some((cca_code, reason, message)) => SessionEnd::Failed {
                cca_code,
                reason,
                message,
            },
            None => SessionEnd::Failed {
                cca_code: None,
                reason: None,
                message: None,
            },
        }
    }
}

#[cfg(test)]
mod tests {
    use std::collections::VecDeque;
    use std::sync::Mutex;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::sync::mpsc::{self, Sender};
    use std::thread;

    use super::*;

    const NONCE: &str = "Zr3Nonce-9";
    const CODE: &str = "654321";

    /// Uma etapa do roteiro do `cca`: as linhas só saem depois que a entrada recebeu o texto pedido.
    struct Turn {
        after_written: Option<&'static str>,
        lines: Vec<String>,
    }

    fn say(lines: &[&str]) -> Turn {
        Turn {
            after_written: None,
            lines: lines.iter().map(|line| (*line).to_owned()).collect(),
        }
    }

    fn then_say(after_written: &'static str, lines: &[&str]) -> Turn {
        Turn {
            after_written: Some(after_written),
            lines: lines.iter().map(|line| (*line).to_owned()).collect(),
        }
    }

    /// O `cca` simulado: repete os eventos do APP-PROTOCOL.md e guarda o que a entrada recebeu.
    struct ScriptedCca {
        turns: VecDeque<Turn>,
        written: Arc<Mutex<Vec<String>>>,
        killed: Arc<Mutex<bool>>,
    }

    impl SessionProcess for ScriptedCca {
        fn read_line(&mut self, wait: Duration) -> LineRead {
            let ready = match self.turns.front() {
                None => return LineRead::Closed,
                Some(turn) => turn.after_written.is_none_or(|needle| {
                    self.written
                        .lock()
                        .expect("not poisoned")
                        .iter()
                        .any(|line| line.contains(needle))
                }),
            };
            if !ready {
                thread::sleep(wait.min(Duration::from_millis(2)));
                return LineRead::Idle;
            }
            let turn = self.turns.front_mut().expect("front exists");
            if turn.lines.is_empty() {
                self.turns.pop_front();
                return LineRead::Idle;
            }
            LineRead::Line(turn.lines.remove(0))
        }

        fn write_line(&mut self, line: &str) -> Result<(), crate::runner::LaunchError> {
            self.written
                .lock()
                .expect("not poisoned")
                .push(line.to_owned());
            Ok(())
        }

        fn close_input(&mut self) {}

        fn kill(&mut self) {
            *self.killed.lock().expect("not poisoned") = true;
        }

        fn wait_exit(&mut self, _wait: Duration) -> Option<i32> {
            Some(0)
        }
    }

    struct OpenedUrls(Mutex<Vec<String>>);

    impl Effects for OpenedUrls {
        fn open_url(&self, url: &LoginUrl) -> bool {
            self.0.lock().expect("not poisoned").push(url.url.clone());
            true
        }
    }

    struct Outcome {
        end: SessionEnd,
        events: Vec<UiEvent>,
        written: Vec<String>,
        killed: bool,
        opened: Vec<String>,
    }

    fn confirm_line(action: &str, method: &str) -> String {
        json!({
            "version": 1, "event": "confirm-required", "at": "2026-01-10T12:00:00.000Z",
            "nonce": NONCE, "method": method, "action": action,
            "summary": "Switch to the account Conta B",
            "expiresAt": "2026-01-10T12:02:00.000Z", "timeoutSeconds": 120
        })
        .to_string()
    }

    const CONFIRMED: &str = r#"{"version":1,"event":"confirmed","at":"t","method":"button"}"#;
    const SWAP_RESULT: &str = r#"{"version":1,"event":"result","at":"t","result":{"version":1,"outcome":"committed","from":"conta-a","to":"conta-b","journalId":"j1","messages":["Switched."]}}"#;

    /// Roda a conversa. `react` vê cada evento que a janela receberia e responde pelos comandos.
    fn run(
        turns: Vec<Turn>,
        operation: &Operation,
        mut options: FlowOptions,
        mut react: impl FnMut(&UiEvent, &Sender<Command>),
    ) -> Outcome {
        let written = Arc::new(Mutex::new(Vec::new()));
        let killed = Arc::new(Mutex::new(false));
        let mut process = ScriptedCca {
            turns: turns.into(),
            written: written.clone(),
            killed: killed.clone(),
        };
        let (sender, receiver) = mpsc::channel();
        let effects = OpenedUrls(Mutex::new(Vec::new()));
        let mut events = Vec::new();
        let counter = AtomicU64::new(7);
        let mut next_id = || counter.fetch_add(1, Ordering::SeqCst);
        options.poll = Duration::from_millis(1);
        let end = run_flow(
            &mut process,
            operation,
            &receiver,
            &effects,
            &mut next_id,
            &mut |event| {
                react(&event, &sender);
                events.push(event);
            },
            &options,
        );
        let written = written.lock().expect("not poisoned").clone();
        let killed = *killed.lock().expect("not poisoned");
        let opened = effects.0.lock().expect("not poisoned").clone();
        Outcome {
            end,
            events,
            written,
            killed,
            opened,
        }
    }

    fn swap() -> Operation {
        Operation::Swap {
            id: "conta-b".to_owned(),
        }
    }

    fn priority_start() -> Operation {
        Operation::PriorityStart {
            id: "conta-b".to_owned(),
            minutes: 300,
            stop_at_percent: None,
        }
    }

    const PRIORITY_RESULT: &str = r#"{"version":1,"event":"result","at":"t","result":{"version":1,"active":true,"priority":{"accountId":"conta-b","phase":"holding"}}}"#;

    fn add() -> Operation {
        Operation::Add {
            id: "conta-c".to_owned(),
            label: Some("Conta C".to_owned()),
            class: Some(super::super::AccountClass::Work),
            replace: false,
        }
    }

    fn approve_the_request(event: &UiEvent, to: &Sender<Command>) {
        if let UiEvent::ConfirmRequired {
            request_id, method, ..
        } = event
        {
            to.send(Command::Decide {
                request_id: *request_id,
                approve: true,
                method: method.clone(),
            })
            .expect("flow is listening");
        }
    }

    fn swap_script(decision_marker: &'static str) -> Vec<Turn> {
        vec![
            say(&[&confirm_line("swap", "button")]),
            then_say(decision_marker, &[CONFIRMED, SWAP_RESULT]),
        ]
    }

    const SETTINGS_CONFIRMED: &str =
        include_str!("../../../../contracts/fixtures/settings-set-confirmed.v1.jsonl");
    const SETTINGS_DENIED: &str =
        include_str!("../../../../contracts/fixtures/settings-set-denied.v1.jsonl");

    fn settings_set() -> Operation {
        Operation::SettingsSet {
            key: "autoSwap".to_owned(),
            value: "true".to_owned(),
        }
    }

    /// A conversa de `settings set` das fixtures do contrato: a pergunta primeiro, o resto só depois da resposta.
    fn settings_script(fixture: &str) -> Vec<Turn> {
        let lines: Vec<&str> = fixture.lines().collect();
        vec![say(&lines[..1]), then_say(r#""decision":""#, &lines[1..])]
    }

    #[test]
    fn given_a_settings_change_that_asks_when_the_person_approves_then_the_result_of_the_cca_comes_back()
     {
        let outcome = run(
            settings_script(SETTINGS_CONFIRMED),
            &settings_set(),
            FlowOptions::for_operation(&settings_set()),
            approve_the_request,
        );

        assert!(matches!(
            outcome.end,
            SessionEnd::Completed { ref result } if result["key"] == "autoSwap" && result["changed"] == true
        ));
        let answer: Value = serde_json::from_str(&outcome.written[0]).expect("json");
        assert_eq!(answer["decision"], "approve");
        assert_eq!(answer["nonce"], "LSnxDJ5QS1GzTR1VLu1qHg");
        let shown = serde_json::to_string(&outcome.events).expect("serializable");
        assert!(
            !shown.contains("LSnxDJ5QS1GzTR1VLu1qHg"),
            "the nonce stays in Rust"
        );
    }

    #[test]
    fn given_a_settings_change_that_asks_when_the_person_denies_then_deny_is_sent_and_nothing_is_changed()
     {
        let outcome = run(
            settings_script(SETTINGS_DENIED),
            &settings_set(),
            FlowOptions::for_operation(&settings_set()),
            |event, to| {
                if let UiEvent::ConfirmRequired {
                    request_id, method, ..
                } = event
                {
                    to.send(Command::Decide {
                        request_id: *request_id,
                        approve: false,
                        method: method.clone(),
                    })
                    .expect("flow is listening");
                }
            },
        );

        assert_eq!(outcome.end, SessionEnd::Cancelled);
        assert!(outcome.written[0].contains(r#""decision":"deny""#));
    }

    #[test]
    fn given_a_swap_when_the_person_approves_then_the_answer_carries_the_nonce_of_that_request_and_the_swap_completes()
     {
        let outcome = run(
            swap_script(r#""decision":"approve""#),
            &swap(),
            FlowOptions::for_operation(&swap()),
            approve_the_request,
        );

        assert!(
            matches!(outcome.end, SessionEnd::Completed { ref result } if result["outcome"] == "committed")
        );
        assert_eq!(outcome.written.len(), 1);
        let answer: Value = serde_json::from_str(&outcome.written[0]).expect("json");
        assert_eq!(answer["event"], "confirm");
        assert_eq!(answer["nonce"], NONCE);
        assert_eq!(answer["method"], "button");
        assert_eq!(answer["decision"], "approve");
    }

    #[test]
    fn given_a_confirmation_request_when_the_window_is_told_then_it_gets_a_request_number_and_never_the_nonce()
     {
        let outcome = run(
            swap_script(r#""decision":"approve""#),
            &swap(),
            FlowOptions::for_operation(&swap()),
            approve_the_request,
        );

        let shown = serde_json::to_string(&outcome.events).expect("serializable");
        assert!(!shown.contains(NONCE));
        assert!(matches!(
            outcome.events[0],
            UiEvent::ConfirmRequired {
                request_id: 7,
                timeout_seconds: 120,
                ..
            }
        ));
    }

    #[test]
    fn given_nobody_decides_when_the_confirmation_is_pending_then_nothing_is_ever_approved() {
        let turns = vec![say(&[&confirm_line("swap", "button")])];

        let outcome = run(
            turns,
            &swap(),
            FlowOptions::for_operation(&swap()),
            |_, _| {},
        );

        assert!(outcome.written.is_empty());
    }

    #[test]
    fn given_the_person_denies_when_answered_then_a_deny_is_sent_and_the_end_is_a_cancellation() {
        let turns = vec![
            say(&[&confirm_line("swap", "button")]),
            then_say(
                r#""decision":"deny""#,
                &[
                    r#"{"version":1,"error":{"code":"not-confirmed","message":"The owner did not allow it. Nothing was changed.","detail":{"reason":"denied"}}}"#,
                ],
            ),
        ];

        let outcome = run(
            turns,
            &swap(),
            FlowOptions::for_operation(&swap()),
            |event, to| {
                if let UiEvent::ConfirmRequired {
                    request_id, method, ..
                } = event
                {
                    to.send(Command::Decide {
                        request_id: *request_id,
                        approve: false,
                        method: method.clone(),
                    })
                    .expect("flow is listening");
                }
            },
        );

        assert!(outcome.written[0].contains(r#""decision":"deny""#));
        assert_eq!(outcome.end, SessionEnd::Cancelled);
    }

    #[test]
    fn given_a_decision_for_another_request_when_received_then_nothing_is_written() {
        let turns = vec![say(&[&confirm_line("swap", "button")])];

        let outcome = run(
            turns,
            &swap(),
            FlowOptions::for_operation(&swap()),
            |event, to| {
                if matches!(event, UiEvent::ConfirmRequired { .. }) {
                    to.send(Command::Decide {
                        request_id: 6,
                        approve: true,
                        method: "button".to_owned(),
                    })
                    .expect("flow is listening");
                }
            },
        );

        assert!(outcome.written.is_empty());
    }

    #[test]
    fn given_an_approval_already_sent_when_the_same_request_is_approved_again_then_only_one_answer_is_written()
     {
        let outcome = run(
            swap_script(r#""decision":"approve""#),
            &swap(),
            FlowOptions::for_operation(&swap()),
            |event, to| {
                approve_the_request(event, to);
                approve_the_request(event, to);
            },
        );

        assert_eq!(outcome.written.len(), 1);
    }

    #[test]
    fn given_the_deadline_passed_when_the_person_approves_late_then_a_deny_is_sent_instead() {
        let base = Instant::now();
        let offset = Arc::new(AtomicU64::new(0));
        let clock = offset.clone();
        let mut options = FlowOptions::for_operation(&swap());
        options.now = Arc::new(move || base + Duration::from_secs(clock.load(Ordering::SeqCst)));
        let turns = vec![
            say(&[&confirm_line("swap", "button")]),
            then_say(r#""decision":"deny""#, &[]),
        ];

        let outcome = run(turns, &swap(), options, |event, to| {
            if let UiEvent::ConfirmRequired {
                request_id, method, ..
            } = event
            {
                offset.store(121, Ordering::SeqCst);
                to.send(Command::Decide {
                    request_id: *request_id,
                    approve: true,
                    method: method.clone(),
                })
                .expect("flow is listening");
            }
        });

        assert!(outcome.written[0].contains(r#""decision":"deny""#));
    }

    #[test]
    fn given_a_method_this_app_cannot_obtain_when_approved_then_a_deny_is_sent() {
        let turns = vec![
            say(&[&confirm_line("swap", "touch-id")]),
            then_say(r#""decision":"deny""#, &[]),
        ];

        let outcome = run(
            turns,
            &swap(),
            FlowOptions::for_operation(&swap()),
            approve_the_request,
        );

        let answer: Value = serde_json::from_str(&outcome.written[0]).expect("json");
        assert_eq!(answer["decision"], "deny");
        assert_eq!(answer["method"], "touch-id");
    }

    #[test]
    fn given_the_window_says_another_method_than_the_announced_one_when_approved_then_a_deny_is_sent()
     {
        let outcome = run(
            vec![
                say(&[&confirm_line("swap", "button")]),
                then_say(r#""decision":"deny""#, &[]),
            ],
            &swap(),
            FlowOptions::for_operation(&swap()),
            |event, to| {
                if let UiEvent::ConfirmRequired { request_id, .. } = event {
                    to.send(Command::Decide {
                        request_id: *request_id,
                        approve: true,
                        method: "other".to_owned(),
                    })
                    .expect("flow is listening");
                }
            },
        );

        assert!(outcome.written[0].contains(r#""decision":"deny""#));
    }

    #[test]
    fn given_cancel_before_any_request_when_received_then_the_process_is_stopped_and_nothing_is_written()
     {
        let turns = vec![then_say("never", &[CONFIRMED])];
        let (sender, receiver) = mpsc::channel();
        sender.send(Command::Cancel).expect("open");
        let written = Arc::new(Mutex::new(Vec::new()));
        let killed = Arc::new(Mutex::new(false));
        let mut process = ScriptedCca {
            turns: turns.into(),
            written: written.clone(),
            killed: killed.clone(),
        };
        let effects = OpenedUrls(Mutex::new(Vec::new()));
        let mut options = FlowOptions::for_operation(&swap());
        options.poll = Duration::from_millis(1);

        let end = run_flow(
            &mut process,
            &swap(),
            &receiver,
            &effects,
            &mut || 1,
            &mut |_| {},
            &options,
        );

        assert_eq!(end, SessionEnd::Cancelled);
        assert!(*killed.lock().expect("not poisoned"));
        assert!(written.lock().expect("not poisoned").is_empty());
    }

    #[test]
    fn given_a_swap_already_confirmed_when_cancel_arrives_then_it_is_not_interrupted() {
        let outcome = run(
            swap_script(r#""decision":"approve""#),
            &swap(),
            FlowOptions::for_operation(&swap()),
            |event, to| {
                approve_the_request(event, to);
                if matches!(event, UiEvent::Confirmed) {
                    to.send(Command::Cancel).expect("flow is listening");
                }
            },
        );

        assert!(matches!(outcome.end, SessionEnd::Completed { .. }));
        assert!(!outcome.killed);
    }

    #[test]
    fn given_a_swap_refused_by_cca_when_it_ends_then_the_failure_keeps_the_stable_code() {
        let turns = vec![
            say(&[&confirm_line("swap", "button")]),
            then_say(
                r#""decision":"approve""#,
                &[
                    CONFIRMED,
                    r#"{"version":1,"error":{"code":"recent-write","message":"Something wrote the login a few seconds ago. Retry soon."}}"#,
                ],
            ),
        ];

        let outcome = run(
            turns,
            &swap(),
            FlowOptions::for_operation(&swap()),
            approve_the_request,
        );

        assert_eq!(
            outcome.end,
            SessionEnd::Failed {
                cca_code: Some("recent-write".to_owned()),
                reason: None,
                message: Some(
                    "Something wrote the login a few seconds ago. Retry soon.".to_owned()
                ),
            }
        );
    }

    #[test]
    fn given_cca_ends_without_a_result_or_an_error_when_finished_then_it_is_a_failure_without_a_code()
     {
        let outcome = run(
            vec![say(&[])],
            &swap(),
            FlowOptions::for_operation(&swap()),
            |_, _| {},
        );

        assert_eq!(
            outcome.end,
            SessionEnd::Failed {
                cca_code: None,
                reason: None,
                message: None
            }
        );
    }

    fn add_turns() -> Vec<Turn> {
        vec![
            say(&[&confirm_line("account-add", "button")]),
            then_say(
                r#""decision":"approve""#,
                &[
                    CONFIRMED,
                    r#"{"version":1,"event":"started","at":"t","id":"conta-c","label":"Conta C","class":"work","replace":false,"steps":["vault-login","measurement-login"]}"#,
                    r#"{"version":1,"event":"browser-url","at":"t","purpose":"vault","url":"https://login.example.com/authorize?state=s1"}"#,
                    r#"{"version":1,"event":"code-required","at":"t","purpose":"vault","optional":true}"#,
                ],
            ),
            then_say(
                r#""event":"code""#,
                &[
                    r#"{"version":1,"event":"code-received","at":"t","purpose":"vault"}"#,
                    r#"{"version":1,"event":"measurement-login","at":"t","state":"started"}"#,
                    r#"{"version":1,"event":"browser-url","at":"t","purpose":"measurement","url":"https://login.example.com/authorize?state=s2"}"#,
                    r#"{"version":1,"event":"stored","at":"t","id":"conta-c","label":"Conta C","class":"work","accountHash":"0a1b2c","measurementId":"conta-c-measure","replaced":false}"#,
                    r#"{"version":1,"event":"result","at":"t","result":{"version":1,"id":"conta-c","label":"Conta C","class":"work","accountHash":"0a1b2c","measurementId":"conta-c-measure","replaced":false}}"#,
                ],
            ),
        ]
    }

    #[test]
    fn given_a_new_account_when_the_sign_in_asks_for_a_code_then_the_code_goes_only_to_the_process_input()
     {
        let outcome = run(
            add_turns(),
            &add(),
            FlowOptions::for_operation(&add()),
            |event, to| {
                approve_the_request(event, to);
                if matches!(event, UiEvent::CodeRequired { .. }) {
                    to.send(Command::Code(format!("  {CODE} ")))
                        .expect("flow is listening");
                }
            },
        );

        assert!(matches!(outcome.end, SessionEnd::Completed { .. }));
        assert_eq!(outcome.written.len(), 2);
        let sent: Value = serde_json::from_str(&outcome.written[1]).expect("json");
        assert_eq!(sent, json!({"event": "code", "value": CODE}));
        let shown = serde_json::to_string(&outcome.events).expect("serializable");
        assert!(!shown.contains(CODE), "the code never reaches an event");
        assert!(!shown.contains(NONCE));
    }

    #[test]
    fn given_the_sign_in_urls_when_received_then_each_is_opened_in_the_browser_and_shown_with_its_host()
     {
        let outcome = run(
            add_turns(),
            &add(),
            FlowOptions::for_operation(&add()),
            |event, to| {
                approve_the_request(event, to);
                if matches!(event, UiEvent::CodeRequired { .. }) {
                    to.send(Command::Code(CODE.to_owned()))
                        .expect("flow is listening");
                }
            },
        );

        assert_eq!(
            outcome.opened,
            [
                "https://login.example.com/authorize?state=s1",
                "https://login.example.com/authorize?state=s2"
            ]
        );
        assert!(outcome.events.iter().any(|event| matches!(
            event,
            UiEvent::BrowserUrl { purpose, host, opened: true, .. }
                if purpose == "measurement" && host == "login.example.com"
        )));
        assert!(
            outcome
                .events
                .iter()
                .any(|event| matches!(event, UiEvent::MeasurementLogin))
        );
        assert!(
            outcome
                .events
                .iter()
                .any(|event| matches!(event, UiEvent::Stored { id, .. } if id == "conta-c"))
        );
    }

    #[test]
    fn given_no_code_was_asked_when_a_code_arrives_then_nothing_is_written() {
        let turns = vec![say(&[&confirm_line("account-add", "button")])];

        let outcome = run(
            turns,
            &add(),
            FlowOptions::for_operation(&add()),
            |event, to| {
                if matches!(event, UiEvent::ConfirmRequired { .. }) {
                    to.send(Command::Code(CODE.to_owned()))
                        .expect("flow is listening");
                }
            },
        );

        assert!(outcome.written.is_empty());
    }

    #[test]
    fn given_a_code_with_control_characters_or_empty_when_asked_for_then_it_is_not_sent() {
        for bad in ["", "   ", "12\n34"] {
            let turns = vec![say(&[
                r#"{"event":"code-required","purpose":"vault","optional":true}"#,
            ])];

            let outcome = run(
                turns,
                &add(),
                FlowOptions::for_operation(&add()),
                |event, to| {
                    if matches!(event, UiEvent::CodeRequired { .. }) {
                        to.send(Command::Code(bad.to_owned()))
                            .expect("flow is listening");
                    }
                },
            );

            assert!(outcome.written.is_empty(), "{bad:?}");
        }
    }

    #[test]
    fn given_a_login_address_that_is_not_https_when_received_then_it_is_not_opened_and_the_login_is_cancelled()
     {
        let turns = vec![
            say(&[&confirm_line("account-add", "button")]),
            then_say(
                r#""decision":"approve""#,
                &[
                    CONFIRMED,
                    r#"{"event":"browser-url","purpose":"vault","url":"http://login.example.com/authorize"}"#,
                ],
            ),
            then_say(
                r#""event":"cancel""#,
                &[
                    r#"{"event":"failed","stage":"vault-login","code":"login-cancelled","message":"The sign-in was cancelled."}"#,
                    r#"{"version":1,"error":{"code":"login-cancelled","message":"The sign-in was cancelled. Nothing was stored."}}"#,
                ],
            ),
        ];

        let outcome = run(
            turns,
            &add(),
            FlowOptions::for_operation(&add()),
            approve_the_request,
        );

        assert!(outcome.opened.is_empty());
        assert!(
            outcome
                .written
                .iter()
                .any(|line| line.contains(r#""event":"cancel""#))
        );
        assert_eq!(outcome.end, SessionEnd::Cancelled);
        assert!(outcome.events.iter().any(|event| matches!(
            event,
            UiEvent::BrowserUrl { opened: false, url, .. } if url.is_empty()
        )));
    }

    #[test]
    fn given_a_sign_in_in_progress_when_the_person_cancels_then_cca_is_asked_to_cancel_and_ends_with_nothing_stored()
     {
        let turns = vec![
            say(&[&confirm_line("account-add", "button")]),
            then_say(
                r#""decision":"approve""#,
                &[
                    CONFIRMED,
                    r#"{"event":"browser-url","purpose":"vault","url":"https://login.example.com/authorize"}"#,
                ],
            ),
            then_say(
                r#""event":"cancel""#,
                &[
                    r#"{"event":"failed","stage":"vault-login","code":"login-cancelled","message":"The sign-in was cancelled."}"#,
                    r#"{"version":1,"error":{"code":"login-cancelled","message":"The sign-in was cancelled. Nothing was stored."}}"#,
                ],
            ),
        ];

        let outcome = run(
            turns,
            &add(),
            FlowOptions::for_operation(&add()),
            |event, to| {
                approve_the_request(event, to);
                if matches!(event, UiEvent::BrowserUrl { .. }) {
                    to.send(Command::Cancel).expect("flow is listening");
                }
            },
        );

        assert_eq!(outcome.end, SessionEnd::Cancelled);
        assert!(!outcome.killed);
        assert!(
            !outcome
                .events
                .iter()
                .any(|event| matches!(event, UiEvent::Stored { .. }))
        );
    }

    #[test]
    fn given_cca_does_not_end_after_a_cancel_request_when_the_grace_runs_out_then_the_process_is_stopped()
     {
        let base = Instant::now();
        let offset = Arc::new(AtomicU64::new(0));
        let step = Arc::new(AtomicU64::new(0));
        let (clock, tick) = (offset.clone(), step.clone());
        let mut options = FlowOptions::for_operation(&add());
        // O tempo só anda depois do pedido de cancelamento: seis segundos a cada leitura do relógio.
        options.now = Arc::new(move || {
            base + Duration::from_secs(
                clock.fetch_add(tick.load(Ordering::SeqCst), Ordering::SeqCst),
            )
        });
        let turns = vec![
            say(&[&confirm_line("account-add", "button")]),
            then_say(
                r#""decision":"approve""#,
                &[
                    CONFIRMED,
                    r#"{"event":"browser-url","purpose":"vault","url":"https://login.example.com/a"}"#,
                ],
            ),
            then_say("never-written", &[]),
        ];

        let outcome = run(turns, &add(), options, |event, to| {
            approve_the_request(event, to);
            if matches!(event, UiEvent::BrowserUrl { .. }) {
                to.send(Command::Cancel).expect("flow is listening");
                step.store(6, Ordering::SeqCst);
            }
        });

        assert_eq!(outcome.end, SessionEnd::Cancelled);
        assert!(outcome.killed);
    }

    #[test]
    fn given_a_login_that_ends_in_the_same_real_account_when_finished_then_the_failure_event_and_code_are_kept()
     {
        let turns = vec![
            say(&[&confirm_line("account-add", "button")]),
            then_say(
                r#""decision":"approve""#,
                &[
                    CONFIRMED,
                    r#"{"event":"failed","stage":"verify","code":"same-real-account","message":"This is the same real account as conta-a. Nothing was stored; an account has a single id."}"#,
                    r#"{"version":1,"error":{"code":"same-real-account","message":"This is the same real account as conta-a. Nothing was stored; an account has a single id."}}"#,
                ],
            ),
        ];

        let outcome = run(
            turns,
            &add(),
            FlowOptions::for_operation(&add()),
            approve_the_request,
        );

        assert!(matches!(
            outcome.end,
            SessionEnd::Failed { cca_code: Some(ref code), .. } if code == "same-real-account"
        ));
        assert!(outcome.events.iter().any(|event| matches!(
            event,
            UiEvent::Failed { stage, code, .. } if stage == "verify" && code == "same-real-account"
        )));
    }

    #[test]
    fn given_the_app_deadline_passes_when_cca_is_still_running_then_it_is_stopped_with_timed_out() {
        let base = Instant::now();
        let offset = Arc::new(AtomicU64::new(0));
        let clock = offset.clone();
        let mut options = FlowOptions::for_operation(&swap());
        options.now = Arc::new(move || base + Duration::from_secs(clock.load(Ordering::SeqCst)));
        let turns = vec![
            say(&[&confirm_line("swap", "button")]),
            then_say("never", &[]),
        ];

        let outcome = run(turns, &swap(), options, |_, _| {
            offset.store(301, Ordering::SeqCst);
        });

        assert_eq!(outcome.end, SessionEnd::TimedOut);
        assert!(outcome.killed);
    }

    #[test]
    fn given_the_window_stops_listening_when_the_commands_end_then_a_pending_request_is_denied() {
        let turns = vec![
            say(&[&confirm_line("swap", "button")]),
            then_say(r#""decision":"deny""#, &[]),
        ];
        let written = Arc::new(Mutex::new(Vec::new()));
        let mut process = ScriptedCca {
            turns: turns.into(),
            written: written.clone(),
            killed: Arc::new(Mutex::new(false)),
        };
        let (sender, receiver) = mpsc::channel::<Command>();
        let effects = OpenedUrls(Mutex::new(Vec::new()));
        let mut options = FlowOptions::for_operation(&swap());
        options.poll = Duration::from_millis(1);
        let mut sender = Some(sender);

        let end = run_flow(
            &mut process,
            &swap(),
            &receiver,
            &effects,
            &mut || 1,
            &mut |_| drop(sender.take()),
            &options,
        );

        assert_eq!(end, SessionEnd::Cancelled);
        assert!(written.lock().expect("not poisoned")[0].contains(r#""decision":"deny""#));
    }

    #[test]
    fn given_a_priority_start_when_nobody_decides_then_nothing_is_approved_and_the_window_is_asked_with_the_start_action()
     {
        let turns = vec![say(&[&confirm_line("priority-start", "button")])];

        let outcome = run(
            turns,
            &priority_start(),
            FlowOptions::for_operation(&priority_start()),
            |_, _| {},
        );

        assert!(outcome.written.is_empty());
        assert!(matches!(
            outcome.events[0],
            UiEvent::ConfirmRequired { ref action, .. } if action == "priority-start"
        ));
    }

    #[test]
    fn given_a_priority_start_when_the_person_denies_then_a_deny_is_sent_and_the_end_is_a_cancellation()
     {
        let turns = vec![
            say(&[&confirm_line("priority-start", "button")]),
            then_say(
                r#""decision":"deny""#,
                &[
                    r#"{"version":1,"error":{"code":"not-confirmed","message":"The owner did not allow it. Nothing was changed.","detail":{"reason":"denied"}}}"#,
                ],
            ),
        ];

        let outcome = run(
            turns,
            &priority_start(),
            FlowOptions::for_operation(&priority_start()),
            |event, to| {
                if let UiEvent::ConfirmRequired {
                    request_id, method, ..
                } = event
                {
                    to.send(Command::Decide {
                        request_id: *request_id,
                        approve: false,
                        method: method.clone(),
                    })
                    .expect("flow is listening");
                }
            },
        );

        assert_eq!(outcome.end, SessionEnd::Cancelled);
        assert_eq!(outcome.written.len(), 1);
        assert!(outcome.written[0].contains(r#""decision":"deny""#));
        assert!(!outcome.written[0].contains("approve"));
    }

    #[test]
    fn given_a_priority_start_when_the_person_approves_then_the_answer_carries_the_nonce_and_the_priority_comes_back()
     {
        let turns = vec![
            say(&[&confirm_line("priority-start", "button")]),
            then_say(r#""decision":"approve""#, &[CONFIRMED, PRIORITY_RESULT]),
        ];

        let outcome = run(
            turns,
            &priority_start(),
            FlowOptions::for_operation(&priority_start()),
            approve_the_request,
        );

        assert!(matches!(
            outcome.end,
            SessionEnd::Completed { ref result } if result["priority"]["accountId"] == "conta-b"
        ));
        let answer: Value = serde_json::from_str(&outcome.written[0]).expect("json");
        assert_eq!(answer["nonce"], NONCE);
        assert_eq!(answer["decision"], "approve");
    }

    #[test]
    fn given_a_priority_start_when_the_window_names_another_request_then_nothing_is_written() {
        let turns = vec![say(&[&confirm_line("priority-start", "button")])];

        let outcome = run(
            turns,
            &priority_start(),
            FlowOptions::for_operation(&priority_start()),
            |_, to| {
                to.send(Command::Decide {
                    request_id: 9999,
                    approve: true,
                    method: "button".to_owned(),
                })
                .expect("flow is listening");
            },
        );

        assert!(outcome.written.is_empty());
    }
}
