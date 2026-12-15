//! Comandos de conta e troca (cadastro, troca, gerência) e o assistente de primeiro uso.
//!
//! A janela escolhe uma `Operation` validada pelo núcleo e recebe os eventos por um canal; ela nunca monta
//! um argumento, nunca vê o nonce da confirmação e só pode responder ao pedido que está na tela.

use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{Sender, channel};
use std::sync::{Arc, Mutex};

use cca_core::client::claude::{ClaudeProbe, probe_claude};
use cca_core::error::{CcaError, CcaErrorCode};
use cca_core::session::browser::{LoginUrl, OpenerPlatform, opener_invocation, validate_login_url};
use cca_core::session::{
    Command as SessionCommand, Effects, FlowOptions, Operation, SessionEnd, UiEvent, run_flow,
};
use tauri::State;
use tauri::ipc::Channel;

use super::cca::{CcaState, client_for, environment_for, off_the_ui_thread};

/// Uma conversa por vez: cadastrar, trocar e remover mexem no mesmo login.
#[derive(Default)]
pub struct AccountSessions {
    current: Mutex<Option<Sender<SessionCommand>>>,
    /// Números de pedido de confirmação, crescentes na vida do app: uma janela velha nunca responde a um pedido novo.
    request_seq: Arc<AtomicU64>,
}

impl AccountSessions {
    fn send(&self, command: SessionCommand) -> bool {
        self.current
            .lock()
            .ok()
            .and_then(|current| current.as_ref().map(|sender| sender.send(command).is_ok()))
            .unwrap_or(false)
    }

    fn begin(&self) -> Option<std::sync::mpsc::Receiver<SessionCommand>> {
        let mut current = self.current.lock().ok()?;
        if current.is_some() {
            return None;
        }
        let (sender, receiver) = channel();
        *current = Some(sender);
        Some(receiver)
    }

    fn end(&self) {
        if let Ok(mut current) = self.current.lock() {
            *current = None;
        }
    }
}

/// Abre o endereço no navegador padrão, sem shell.
struct SystemBrowser;

impl Effects for SystemBrowser {
    fn open_url(&self, url: &LoginUrl) -> bool {
        let invocation = opener_invocation(OpenerPlatform::current(), url);
        let Ok(mut child) = Command::new(&invocation.program)
            .args(&invocation.args)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
        else {
            return false;
        };
        // Recolhe o processo do abridor sem prender quem chamou.
        std::thread::spawn(move || child.wait());
        true
    }
}

fn refused(cca_code: &str) -> CcaError {
    CcaError {
        code: CcaErrorCode::CommandFailed,
        detail: None,
        cca_code: Some(cca_code.to_owned()),
    }
}

/// Roda uma operação de conta no modo do app e devolve como terminou. Os eventos (confirmação, etapas do
/// cadastro) vão pelo canal enquanto o comando roda.
#[tauri::command]
pub async fn account_session_start(
    cca: State<'_, CcaState>,
    sessions: State<'_, AccountSessions>,
    operation: Operation,
    on_event: Channel<UiEvent>,
) -> Result<SessionEnd, CcaError> {
    let choice = cca.choice();
    let request_seq = sessions.request_seq.clone();
    let receiver = sessions.begin().ok_or_else(|| refused("busy"))?;
    let result = off_the_ui_thread(move || {
        let args = operation.args().map_err(|_| refused("invalid-input"))?;
        let client = client_for(&choice);
        let compatibility = client.probe()?;
        for feature in operation.required_features() {
            compatibility.require(feature)?;
        }
        let arguments: Vec<&str> = args.iter().map(String::as_str).collect();
        let mut process = client.start_session(&arguments)?;
        let options = FlowOptions::for_operation(&operation);
        Ok(run_flow(
            process.as_mut(),
            &operation,
            &receiver,
            &SystemBrowser,
            &mut || request_seq.fetch_add(1, Ordering::SeqCst) + 1,
            &mut |event| {
                let _ = on_event.send(event);
            },
            &options,
        ))
    })
    .await;
    // A vaga é liberada qualquer que tenha sido o fim: recusa, falha ao iniciar ou conclusão.
    sessions.end();
    result
}

#[tauri::command]
pub fn account_session_decide(
    sessions: State<'_, AccountSessions>,
    request_id: u64,
    approve: bool,
    method: String,
) -> bool {
    sessions.send(SessionCommand::Decide {
        request_id,
        approve,
        method,
    })
}

/// O código que a página de login mostrou. Passa direto para a entrada do `cca`; nada o guarda.
#[tauri::command]
pub fn account_session_code(sessions: State<'_, AccountSessions>, code: String) -> bool {
    sessions.send(SessionCommand::Code(code))
}

#[tauri::command]
pub fn account_session_cancel(sessions: State<'_, AccountSessions>) -> bool {
    sessions.send(SessionCommand::Cancel)
}

/// Abre de novo o endereço de login (só https), para quem fechou a aba sem querer.
#[tauri::command]
pub fn account_open_browser(url: String) -> bool {
    validate_login_url(&url).is_some_and(|valid| SystemBrowser.open_url(&valid))
}

/// Confere se o Claude Code está instalado onde o `cca` roda (assistente de primeiro uso).
#[tauri::command]
pub async fn claude_probe(cca: State<'_, CcaState>) -> Result<ClaudeProbe, CcaError> {
    let choice = cca.choice();
    off_the_ui_thread(move || {
        let (environment, launcher) = environment_for(&choice);
        Ok(probe_claude(&environment, &launcher))
    })
    .await
}
