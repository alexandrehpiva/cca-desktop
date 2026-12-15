//! Configurações, histórico e saúde (AC-14 a AC-16): leituras do `cca` e troca de agendamentos.
//!
//! A tela só pede itens de uma lista fixa; nenhum comando é montado a partir do que ela envia. Mudar ajuste
//! ou política passa pela conversa de contas (`account_session_start`, operações `settings-set` e
//! `policy-set`), que é quem leva a confirmação até a pessoa e guarda o nonce só no Rust.

use cca_core::client::insights::{Reading, ScheduleTarget};
use cca_core::error::CcaError;
use serde_json::Value;
use tauri::State;

use super::cca::{CcaState, client_for, off_the_ui_thread};

#[tauri::command]
pub async fn cca_read(state: State<'_, CcaState>, reading: Reading) -> Result<Value, CcaError> {
    let choice = state.choice();
    off_the_ui_thread(move || client_for(&choice).read(reading)).await
}

#[tauri::command]
pub async fn cca_schedule(
    state: State<'_, CcaState>,
    target: ScheduleTarget,
    install: bool,
) -> Result<Value, CcaError> {
    let choice = state.choice();
    off_the_ui_thread(move || client_for(&choice).change_schedule(target, install)).await
}
